import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { resolvePaths } from './paths.mjs';

export const REVIEWER_BACKENDS = Object.freeze(['dsh', 'codex']);
export const DSH_MODEL_MODES = Object.freeze(['follow_session', 'custom']);
export const CODEX_ALLOWED_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);

export const CODEX_PRESET_MODELS = Object.freeze([
  { id: 'codex-auto-review', label: 'codex-auto-review（默认轻量审查）' },
  { id: 'gpt-6-luna', label: 'gpt-6-luna' },
  { id: 'gpt-5.4-mini', label: 'gpt-5.4-mini' },
]);

export const DEFAULT_CONFIG = Object.freeze({
  version: 2,
  enableDestructiveFuse: true,
  reviewOnAnyDelete: true,
  unattendedMode: false,
  // Layer 2 reviewer backend: 'dsh' (DSH configured providers via ctx.llm) or 'codex' (ag-guardian-host.exe)
  reviewerBackend: 'dsh',
  // When reviewerBackend === 'dsh': 'follow_session' reuses active session route; 'custom' uses dshProvider + dshModel
  dshModelMode: 'follow_session',
  dshProvider: '',
  dshModel: '',
  dshReasoningEffort: '',
  // When reviewerBackend === 'codex'
  codexModel: 'codex-auto-review',
  codexEffort: 'low',
  codexGuardianPath: '',
  // Optional fallback: if primary reviewer fails, do not silently bypass; fail closed or optionally fall back to the other backend
  fallbackToCodex: false,
  reviewTimeoutSeconds: 60,
  proxy: '',
});

const IDENTIFIER_RE = /^[A-Za-z0-9._:/@-]{1,160}$/;
const EFFORT_RE = /^[A-Za-z0-9._-]{1,48}$/;

function cleanOptionalId(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return IDENTIFIER_RE.test(trimmed) ? trimmed : '';
}

function cleanOptionalEffort(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return EFFORT_RE.test(trimmed) ? trimmed : '';
}

export function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const reviewerBackend = REVIEWER_BACKENDS.includes(src.reviewerBackend)
    ? src.reviewerBackend
    : DEFAULT_CONFIG.reviewerBackend;

  const dshModelMode = DSH_MODEL_MODES.includes(src.dshModelMode)
    ? src.dshModelMode
    : DEFAULT_CONFIG.dshModelMode;

  const dshProvider = cleanOptionalId(src.dshProvider);
  const dshModel = cleanOptionalId(src.dshModel);
  const dshReasoningEffort = cleanOptionalEffort(src.dshReasoningEffort);

  const codexModelRaw = typeof src.codexModel === 'string' ? src.codexModel.trim()
    : (typeof src.model === 'string' ? src.model.trim() : '');
  const codexModel = IDENTIFIER_RE.test(codexModelRaw) ? codexModelRaw : DEFAULT_CONFIG.codexModel;

  const codexEffortRaw = typeof src.codexEffort === 'string'
    ? src.codexEffort.trim().toLowerCase()
    : (typeof src.effort === 'string' ? src.effort.trim().toLowerCase() : '');
  const codexEffort = CODEX_ALLOWED_EFFORTS.includes(codexEffortRaw)
    ? codexEffortRaw
    : DEFAULT_CONFIG.codexEffort;

  const codexGuardianPath = typeof src.codexGuardianPath === 'string'
    ? src.codexGuardianPath.trim()
    : '';

  const timeoutNum = Number(src.reviewTimeoutSeconds);
  const reviewTimeoutSeconds = Number.isFinite(timeoutNum)
    ? Math.max(10, Math.min(90, Math.round(timeoutNum)))
    : DEFAULT_CONFIG.reviewTimeoutSeconds;

  const proxy = typeof src.proxy === 'string' ? src.proxy.trim() : '';

  return {
    version: 2,
    enableDestructiveFuse: typeof src.enableDestructiveFuse === 'boolean'
      ? src.enableDestructiveFuse
      : DEFAULT_CONFIG.enableDestructiveFuse,
    reviewOnAnyDelete: typeof src.reviewOnAnyDelete === 'boolean'
      ? src.reviewOnAnyDelete
      : DEFAULT_CONFIG.reviewOnAnyDelete,
    unattendedMode: typeof src.unattendedMode === 'boolean'
      ? src.unattendedMode
      : DEFAULT_CONFIG.unattendedMode,
    reviewerBackend,
    dshModelMode,
    dshProvider,
    dshModel,
    dshReasoningEffort,
    codexModel,
    codexEffort,
    codexGuardianPath,
    fallbackToCodex: typeof src.fallbackToCodex === 'boolean'
      ? src.fallbackToCodex
      : DEFAULT_CONFIG.fallbackToCodex,
    reviewTimeoutSeconds,
    proxy,
  };
}

export function validatePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new Error('配置补丁必须是 JSON 对象');
  }
  const clean = {};
  for (const [key, value] of Object.entries(patch)) {
    if (
      key === 'enableDestructiveFuse'
      || key === 'reviewOnAnyDelete'
      || key === 'unattendedMode'
      || key === 'fallbackToCodex'
    ) {
      if (typeof value !== 'boolean') throw new Error(`${key} 必须是布尔值`);
      clean[key] = value;
    } else if (key === 'reviewerBackend') {
      if (!REVIEWER_BACKENDS.includes(value)) {
        throw new Error(`reviewerBackend 必须是 ${REVIEWER_BACKENDS.join(' / ')} 之一`);
      }
      clean.reviewerBackend = value;
    } else if (key === 'dshModelMode') {
      if (!DSH_MODEL_MODES.includes(value)) {
        throw new Error(`dshModelMode 必须是 ${DSH_MODEL_MODES.join(' / ')} 之一`);
      }
      clean.dshModelMode = value;
    } else if (key === 'dshProvider' || key === 'dshModel') {
      if (typeof value !== 'string') throw new Error(`${key} 必须是字符串`);
      const trimmed = value.trim();
      if (trimmed && !IDENTIFIER_RE.test(trimmed)) {
        throw new Error(`${key} 格式无效（仅允许 1-160 位字母、数字及 - _ . : / @）`);
      }
      clean[key] = trimmed;
    } else if (key === 'dshReasoningEffort') {
      if (typeof value !== 'string') throw new Error('dshReasoningEffort 必须是字符串');
      const trimmed = value.trim();
      if (trimmed && !EFFORT_RE.test(trimmed)) {
        throw new Error('dshReasoningEffort 格式无效');
      }
      clean.dshReasoningEffort = trimmed;
    } else if (key === 'codexModel') {
      if (typeof value !== 'string' || !IDENTIFIER_RE.test(value.trim())) {
        throw new Error('codexModel 格式无效（仅允许 1-160 位字母、数字及 - _ . : / @）');
      }
      clean.codexModel = value.trim();
    } else if (key === 'codexEffort') {
      const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
      if (!CODEX_ALLOWED_EFFORTS.includes(normalized)) {
        throw new Error(`codexEffort 必须是 ${CODEX_ALLOWED_EFFORTS.join(' / ')} 之一`);
      }
      clean.codexEffort = normalized;
    } else if (key === 'codexGuardianPath') {
      if (typeof value !== 'string') throw new Error('codexGuardianPath 必须是字符串');
      clean.codexGuardianPath = value.trim();
    } else if (key === 'reviewTimeoutSeconds') {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 10 || n > 90) {
        throw new Error('reviewTimeoutSeconds 必须在 10 到 90 之间');
      }
      clean.reviewTimeoutSeconds = Math.round(n);
    } else if (key === 'proxy') {
      if (typeof value !== 'string') throw new Error('proxy 必须是字符串');
      clean.proxy = value.trim();
    } else {
      throw new Error(`未知配置项: ${key}`);
    }
  }
  if (Object.keys(clean).length === 0) {
    throw new Error('配置补丁不能为空');
  }
  return clean;
}

export function readConfig(env = process.env) {
  const { configPath } = resolvePaths(env);
  try {
    const text = readFileSync(configPath, 'utf8');
    return normalizeConfig(JSON.parse(text));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function writeConfig(nextConfig, env = process.env) {
  const { configPath } = resolvePaths(env);
  const normalized = normalizeConfig(nextConfig);
  mkdirSync(dirname(configPath), { recursive: true });
  const tmpPath = `${configPath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmpPath, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
    renameSync(tmpPath, configPath);
  } catch (error) {
    try { unlinkSync(tmpPath); } catch {}
    throw error;
  }
  return normalized;
}

export function updateConfig(patch, env = process.env) {
  const clean = validatePatch(patch);
  const current = readConfig(env);
  const merged = { ...current, ...clean };
  if (merged.reviewerBackend === 'dsh' && merged.dshModelMode === 'custom') {
    if (!merged.dshProvider || !merged.dshModel) {
      throw new Error('选择指定 DSH 模型时必须同时提供 dshProvider 与 dshModel');
    }
  }
  return writeConfig(merged, env);
}
