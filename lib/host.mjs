import { readConfig } from './config.mjs';
import { evaluateDshPreExecute } from './engine.mjs';
import { installWebServerRoutes } from './http.mjs';
import { PLUGIN_CORDIS_ID } from './paths.mjs';
import { CodexGuardianClient } from './reviewer-codex.mjs';

export const name = PLUGIN_CORDIS_ID;

// Only require `tools` unconditionally so CLI/minimal profiles never deadlock waiting on
// optional services like `webServer`, `llm`, `approval`, or `workingDirectory`.
export const inject = ['tools'];

function safeGetService(ctx, serviceName) {
  try {
    if (ctx && typeof ctx.get === 'function') {
      return ctx.get(serviceName);
    }
    return ctx?.[serviceName];
  } catch {
    return undefined;
  }
}

export function apply(ctx, _pluginConfig, { env = process.env, codexClient: injectedCodex = null } = {}) {
  const lifecycle = new AbortController();
  const codexClient = injectedCodex || new CodexGuardianClient({ env });

  // Track optional services dynamically so hot-reloading `llm` or `approval` never goes stale.
  let liveLlm = safeGetService(ctx, 'llm') || null;
  let liveApproval = safeGetService(ctx, 'approval') || null;
  let liveWorkingDirectory = safeGetService(ctx, 'workingDirectory') || null;

  if (typeof ctx.inject === 'function') {
    ctx.inject(['llm'], (scope) => {
      liveLlm = scope.llm;
      return () => {
        if (liveLlm === scope.llm) liveLlm = null;
      };
    });
    ctx.inject(['approval'], (scope) => {
      liveApproval = scope.approval;
      return () => {
        if (liveApproval === scope.approval) liveApproval = null;
      };
    });
    ctx.inject(['workingDirectory'], (scope) => {
      liveWorkingDirectory = scope.workingDirectory;
      return () => {
        if (liveWorkingDirectory === scope.workingDirectory) liveWorkingDirectory = null;
      };
    });
  }

  installWebServerRoutes(ctx, {
    env,
    getLlm: () => liveLlm || safeGetService(ctx, 'llm') || null,
    codexClient,
  });

  ctx.effect(() => {
    const stopPreExecute = ctx.on('tools/pre-execute', async (exec, next) => {
      if (!exec || exec.agent === undefined) {
        return next();
      }
      // Exclude outer PTC transport `run_code`; inner tool calls are reviewed individually.
      if (exec.parent === undefined && exec.name === 'run_code') {
        return next();
      }
      if (lifecycle.signal.aborted) {
        return { kind: 'cancel' };
      }

      const signal = exec.signal
        ? AbortSignal.any([exec.signal, lifecycle.signal])
        : lifecycle.signal;

      let cwd = '';
      const wd = liveWorkingDirectory || safeGetService(ctx, 'workingDirectory');
      if (wd && typeof wd.ensure === 'function') {
        try {
          cwd = await wd.ensure(exec.agent, signal);
        } catch {
          cwd = '';
        }
      }

      const approval = liveApproval || safeGetService(ctx, 'approval');
      const sessionNeverAsk = Boolean(
        approval
        && typeof approval.overrideOf === 'function'
        && approval.overrideOf(exec.agent.session) === 'never'
      );

      return evaluateDshPreExecute({
        exec,
        next,
        llm: liveLlm || safeGetService(ctx, 'llm') || null,
        codexClient,
        cwd,
        sessionNeverAsk,
        env,
        configOverride: readConfig(env),
        signal,
      });
    }, { prepend: true });

    return () => {
      lifecycle.abort();
      try { stopPreExecute(); } catch {}
      void codexClient.stop().catch(() => {});
    };
  }, 'dsh-delete-guard: tools/pre-execute gate');
}
