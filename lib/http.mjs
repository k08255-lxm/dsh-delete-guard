import { clearAuditLog, readAuditSummary } from './audit.mjs';
import { CODEX_ALLOWED_EFFORTS, CODEX_PRESET_MODELS, readConfig, updateConfig } from './config.mjs';
import { inspectDshExecution } from './detector.mjs';
import { PLUGIN_ID, PLUGIN_VERSION, resolvePaths } from './paths.mjs';
import { checkCodexAuth } from './reviewer-codex.mjs';
import { listDshProviderCatalog } from './reviewer-dsh.mjs';
import { createUpdater } from './updater.mjs';

const ownerScopes = new WeakMap();

function pickConnection(candidate) {
  if (!candidate) return undefined;
  try {
    if (candidate.connection) return candidate.connection;
  } catch {}
  try {
    if (typeof candidate.get === 'function') {
      const found = candidate.get('connection');
      if (found) return found;
    }
  } catch {}
  return undefined;
}

function scopeOf(ctx) {
  if (!ctx || typeof ctx.inject !== 'function') return undefined;
  const cached = ownerScopes.get(ctx);
  if (cached) return cached.colonChild || cached.dotChild;
  const state = { colonChild: undefined, dotChild: undefined };
  ownerScopes.set(ctx, state);
  const watch = (deps, field) => {
    try {
      ctx.inject(deps, (child) => {
        state[field] = child;
        return () => {
          if (state[field] === child) state[field] = undefined;
        };
      });
    } catch {}
  };
  // Support both DSH 0.4.0+ colon-associated service keys (`connection:authentication`)
  // and DSH 0.2.x-0.3.x dotted keys (`connection.authentication`).
  watch(['connection', 'connection:authentication'], 'colonChild');
  watch(['connection', 'connection.authentication'], 'dotChild');
  return state.colonChild || state.dotChild;
}

export function primeOwnerScope(ctx) {
  scopeOf(ctx);
}

export function sendJson(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

export function allowOwnerRequest(ctx, request, response) {
  try {
    const connection = pickConnection(scopeOf(ctx)) || pickConnection(ctx);
    if (!connection || typeof connection.admit !== 'function') {
      sendJson(response, 503, { ok: false, error: 'Host owner authentication is unavailable.' });
      return false;
    }
    const admission = connection.admit(request);
    if (typeof admission?.then === 'function') {
      Promise.resolve(admission).catch(() => {});
      sendJson(response, 503, { ok: false, error: 'Host owner authentication is unavailable.' });
      return false;
    }
    if (!admission || typeof admission !== 'object') {
      sendJson(response, 503, { ok: false, error: 'Host owner authentication is unavailable.' });
      return false;
    }
    if ('rejection' in admission) {
      const status = admission.rejection === 401 || admission.rejection === 403 ? admission.rejection : 503;
      sendJson(response, status, { ok: false, error: 'Host owner authentication required.' });
      return false;
    }
    if (admission.peer?.principal?.kind !== 'owner') {
      sendJson(response, 403, { ok: false, error: 'Host owner access required.' });
      return false;
    }
    return true;
  } catch {
    sendJson(response, 503, { ok: false, error: 'Host owner authentication is unavailable.' });
    return false;
  }
}

export function readJsonBody(request, maxBytes = 64 * 1024) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    let total = 0;
    request.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        rejectPromise(new Error('请求体过大'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolvePromise({});
        return;
      }
      try {
        resolvePromise(JSON.parse(text));
      } catch {
        rejectPromise(new Error('JSON 格式无效'));
      }
    });
    request.on('error', rejectPromise);
  });
}

export function createDeleteGuardApiHandlers({
  env = process.env,
  getLlm = () => null,
  codexClient = null,
  onConfigUpdated = null,
  updaterOverride = null,
} = {}) {
  let cachedCodexAuth = null;
  const updater = updaterOverride || createUpdater({ env, currentVersion: PLUGIN_VERSION });

  const refreshCodexAuth = async () => {
    cachedCodexAuth = await checkCodexAuth(env, readConfig(env));
    return cachedCodexAuth;
  };

  return {
    async status(request, response) {
      if (request.method !== 'GET') {
        response.writeHead(405, { allow: 'GET' });
        response.end();
        return;
      }
      const config = readConfig(env);
      const audit = readAuditSummary(40, env);
      const paths = resolvePaths(env, config);
      const providers = await listDshProviderCatalog(getLlm());
      if (!cachedCodexAuth) {
        void refreshCodexAuth().catch(() => {});
      }
      sendJson(response, 200, {
        ok: true,
        pluginId: PLUGIN_ID,
        version: PLUGIN_VERSION,
        config,
        stats: audit.stats,
        recent: audit.recent,
        providers,
        codexAuth: cachedCodexAuth,
        codexBinary: paths.codexBinary,
        codexPresets: CODEX_PRESET_MODELS,
        codexEfforts: CODEX_ALLOWED_EFFORTS,
        guardianRunning: Boolean(codexClient?.isRunning?.()),
        update: updater.getStatus(),
        paths: {
          dataDir: paths.dataDir,
          configPath: paths.configPath,
          eventsLogPath: paths.eventsLogPath,
        },
      });
    },

    async config(request, response) {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' });
        response.end();
        return;
      }
      try {
        const body = await readJsonBody(request, 32 * 1024);
        const saved = updateConfig(body, env);
        if (typeof onConfigUpdated === 'function') {
          onConfigUpdated(saved);
        }
        sendJson(response, 200, { ok: true, config: saved });
      } catch (error) {
        sendJson(response, 400, { ok: false, error: error?.message || String(error) });
      }
    },

    async test(request, response) {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' });
        response.end();
        return;
      }
      try {
        const body = await readJsonBody(request, 32 * 1024);
        const tool = typeof body?.tool === 'string' && body.tool.trim() ? body.tool.trim() : 'pwsh';
        const command = typeof body?.command === 'string' ? body.command : '';
        const exec = tool === 'apply_patch'
          ? { name: 'apply_patch', arguments: { input: command } }
          : (tool === 'terminal_send'
            ? { name: 'terminal_send', arguments: { text: command } }
            : { name: tool, arguments: { command } });
        const result = inspectDshExecution(exec, readConfig(env));
        sendJson(response, 200, { ok: true, result });
      } catch (error) {
        sendJson(response, 400, { ok: false, error: error?.message || String(error) });
      }
    },

    async checkAuth(request, response) {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' });
        response.end();
        return;
      }
      const codexAuth = await refreshCodexAuth();
      const providers = await listDshProviderCatalog(getLlm());
      sendJson(response, 200, { ok: true, codexAuth, providers });
    },

    async clearLogs(request, response) {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' });
        response.end();
        return;
      }
      clearAuditLog(env);
      sendJson(response, 200, { ok: true });
    },

    async updateStatus(request, response) {
      if (request.method !== 'GET') {
        response.writeHead(405, { allow: 'GET' });
        response.end();
        return;
      }
      sendJson(response, 200, updater.getStatus());
    },

    async updateCheck(request, response) {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' });
        response.end();
        return;
      }
      try {
        const result = await updater.check();
        sendJson(response, 200, result);
      } catch (error) {
        sendJson(response, 500, { status: 'error', error: error?.message || String(error) });
      }
    },

    async updateInstall(request, response) {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' });
        response.end();
        return;
      }
      try {
        const body = await readJsonBody(request, 8 * 1024);
        const result = await updater.install({ tag: body?.tag, version: body?.version });
        sendJson(response, 200, {
          ok: result.ok,
          status: result.status,
          targetVersion: result.targetVersion,
          tag: result.tag,
          error: result.error,
        });
      } catch (error) {
        sendJson(response, 400, { ok: false, error: error?.message || String(error) });
      }
    },
  };
}

export function installWebServerRoutes(ctx, deps) {
  primeOwnerScope(ctx);
  const handlers = createDeleteGuardApiHandlers(deps);

  ctx.inject(['webServer'], (host) => {
    host.effect(() => {
      const disposers = [];
      const mount = (path, handler, label) => {
        const d = host.webServer.register({
          kind: 'exact',
          path,
          handler: async (request, response) => {
            if (!allowOwnerRequest(host, request, response)) return;
            return handler(request, response);
          },
        }, label);
        if (typeof d === 'function') disposers.push(d);
      };

      mount('/dsh-delete-guard/status', handlers.status, 'dsh-delete-guard: status');
      mount('/dsh-delete-guard/config', handlers.config, 'dsh-delete-guard: config');
      mount('/dsh-delete-guard/test', handlers.test, 'dsh-delete-guard: test');
      mount('/dsh-delete-guard/check-auth', handlers.checkAuth, 'dsh-delete-guard: check-auth');
      mount('/dsh-delete-guard/logs/clear', handlers.clearLogs, 'dsh-delete-guard: clear-logs');
      mount('/dsh-delete-guard/update/status', handlers.updateStatus, 'dsh-delete-guard: update-status');
      mount('/dsh-delete-guard/update/check', handlers.updateCheck, 'dsh-delete-guard: update-check');
      mount('/dsh-delete-guard/update/install', handlers.updateInstall, 'dsh-delete-guard: update-install');

      return () => {
        while (disposers.length > 0) {
          try { disposers.pop()(); } catch {}
        }
      };
    }, 'dsh-delete-guard: http routes');
  });
}
