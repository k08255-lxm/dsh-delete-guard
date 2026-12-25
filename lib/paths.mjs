import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ID = 'dsh-delete-guard';
export const PLUGIN_CORDIS_ID = 'delete-guard';
export const PLUGIN_VERSION = '1.0.0';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const PLUGIN_ROOT = resolve(__dirname, '..');

export function resolveHomeDir(env = process.env) {
  return (env.USERPROFILE && env.USERPROFILE.trim())
    || (env.HOME && env.HOME.trim())
    || homedir();
}

export function resolveDshHome(env = process.env) {
  if (env.DSH_HOME && env.DSH_HOME.trim()) {
    return resolve(env.DSH_HOME.trim());
  }
  return join(resolveHomeDir(env), '.dsh');
}

export function resolveDataDir(env = process.env) {
  if (env.DSH_DELETE_GUARD_DATA_DIR && env.DSH_DELETE_GUARD_DATA_DIR.trim()) {
    return resolve(env.DSH_DELETE_GUARD_DATA_DIR.trim());
  }
  return join(resolveDshHome(env), PLUGIN_ID);
}

export function resolveCodexHome(env = process.env) {
  if (env.DSH_DELETE_GUARD_CODEX_HOME && env.DSH_DELETE_GUARD_CODEX_HOME.trim()) {
    return resolve(env.DSH_DELETE_GUARD_CODEX_HOME.trim());
  }
  if (env.CODEX_HOME && env.CODEX_HOME.trim()) {
    return resolve(env.CODEX_HOME.trim());
  }
  return join(resolveHomeDir(env), '.codex');
}

/**
 * Locate an installed `ag-guardian-host.exe` (and its sibling `SOURCE.json`) for the optional
 * Codex Native Guardian reviewer backend. Checks explicit override first, then bundled `native/`,
 * then existing local Antigravity plugin installs so users do not need duplicate 45 MB binaries.
 */
export function discoverCodexGuardianBinary(env = process.env, customPath = '') {
  const home = resolveHomeDir(env);
  const candidates = [];

  if (typeof customPath === 'string' && customPath.trim()) {
    const p = resolve(customPath.trim());
    candidates.push({ exePath: p, sourcePath: join(dirname(p), 'SOURCE.json'), origin: 'custom' });
  }
  if (env.DSH_DELETE_GUARD_CODEX_BIN && env.DSH_DELETE_GUARD_CODEX_BIN.trim()) {
    const p = resolve(env.DSH_DELETE_GUARD_CODEX_BIN.trim());
    candidates.push({ exePath: p, sourcePath: join(dirname(p), 'SOURCE.json'), origin: 'env' });
  }

  candidates.push(
    {
      exePath: join(PLUGIN_ROOT, 'native', 'ag-guardian-host.exe'),
      sourcePath: join(PLUGIN_ROOT, 'native', 'SOURCE.json'),
      origin: 'bundled',
    },
    {
      exePath: join(home, '.gemini', 'config', 'plugins', 'agy-powertools-mods-delete-guard', 'native', 'ag-guardian-host.exe'),
      sourcePath: join(home, '.gemini', 'config', 'plugins', 'agy-powertools-mods-delete-guard', 'native', 'SOURCE.json'),
      origin: 'agy-delete-guard',
    },
    {
      exePath: join(home, '.gemini', 'config', 'plugins', 'gravity-guardian', 'native', 'ag-guardian-host.exe'),
      sourcePath: join(home, '.gemini', 'config', 'plugins', 'gravity-guardian', 'native', 'SOURCE.json'),
      origin: 'gravity-guardian',
    },
  );

  for (const item of candidates) {
    if (existsSync(item.exePath)) {
      return {
        found: true,
        exePath: item.exePath,
        sourcePath: existsSync(item.sourcePath) ? item.sourcePath : null,
        origin: item.origin,
      };
    }
  }

  return {
    found: false,
    exePath: candidates[0]?.exePath || join(PLUGIN_ROOT, 'native', 'ag-guardian-host.exe'),
    sourcePath: null,
    origin: 'missing',
  };
}

export function resolvePaths(env = process.env, config = null) {
  const dataDir = resolveDataDir(env);
  const logsDir = join(dataDir, 'logs');
  const codexBinary = discoverCodexGuardianBinary(env, config?.codexGuardianPath || '');
  return {
    pluginId: PLUGIN_ID,
    cordisId: PLUGIN_CORDIS_ID,
    pluginRoot: PLUGIN_ROOT,
    dshHome: resolveDshHome(env),
    dataDir,
    configPath: join(dataDir, 'config.json'),
    logsDir,
    eventsLogPath: join(logsDir, 'events.jsonl'),
    guardianWorkspaceDir: join(dataDir, 'guardian-workspace'),
    codexHome: resolveCodexHome(env),
    codexBinary,
  };
}
