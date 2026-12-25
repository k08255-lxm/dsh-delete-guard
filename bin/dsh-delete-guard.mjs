#!/usr/bin/env node
import { clearAuditLog, readAuditSummary } from '../lib/audit.mjs';
import { readConfig, updateConfig } from '../lib/config.mjs';
import { inspectDshExecution } from '../lib/detector.mjs';
import { PLUGIN_ID, PLUGIN_VERSION, resolvePaths } from '../lib/paths.mjs';
import { checkCodexAuth } from '../lib/reviewer-codex.mjs';
import { checkForUpdate } from '../lib/updater.mjs';

function parseBool(value, name) {
  const s = String(value ?? '').trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'on' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
  throw new Error(`${name} 参数无效: ${value}（请使用 true 或 false）`);
}

function getFlag(args, flag) {
  const idx = args.indexOf(flag);
  if (idx < 0 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'status';

  if (cmd === 'status') {
    const config = readConfig();
    const audit = readAuditSummary(10);
    const paths = resolvePaths(process.env, config);
    console.log(JSON.stringify({
      ok: true,
      pluginId: PLUGIN_ID,
      version: PLUGIN_VERSION,
      config,
      stats: audit.stats,
      recent: audit.recent,
      codexBinary: paths.codexBinary,
      paths: { dataDir: paths.dataDir, configPath: paths.configPath, eventsLogPath: paths.eventsLogPath },
    }, null, 2));
    return;
  }

  if (cmd === 'check-auth') {
    const config = readConfig();
    const codexAuth = await checkCodexAuth(process.env, config);
    console.log(JSON.stringify({ ok: codexAuth.ok, codexAuth }, null, 2));
    process.exitCode = codexAuth.ok ? 0 : 1;
    return;
  }

  if (cmd === 'set') {
    const patch = {};
    const fuse = getFlag(args, '--fuse');
    const reviewDelete = getFlag(args, '--review-delete');
    const unattended = getFlag(args, '--unattended');
    const backend = getFlag(args, '--backend');
    const dshMode = getFlag(args, '--dsh-mode');
    const dshProvider = getFlag(args, '--dsh-provider');
    const dshModel = getFlag(args, '--dsh-model');
    const dshEffort = getFlag(args, '--dsh-effort');
    const codexModel = getFlag(args, '--codex-model');
    const codexEffort = getFlag(args, '--codex-effort');
    const codexPath = getFlag(args, '--codex-path');
    const fallbackCodex = getFlag(args, '--fallback-codex');
    const timeout = getFlag(args, '--timeout');
    const proxy = getFlag(args, '--proxy');

    if (fuse !== undefined) patch.enableDestructiveFuse = parseBool(fuse, '--fuse');
    if (reviewDelete !== undefined) patch.reviewOnAnyDelete = parseBool(reviewDelete, '--review-delete');
    if (unattended !== undefined) patch.unattendedMode = parseBool(unattended, '--unattended');
    if (backend !== undefined) patch.reviewerBackend = backend;
    if (dshMode !== undefined) patch.dshModelMode = dshMode;
    if (dshProvider !== undefined) patch.dshProvider = dshProvider;
    if (dshModel !== undefined) patch.dshModel = dshModel;
    if (dshEffort !== undefined) patch.dshReasoningEffort = dshEffort;
    if (codexModel !== undefined) patch.codexModel = codexModel;
    if (codexEffort !== undefined) patch.codexEffort = codexEffort;
    if (codexPath !== undefined) patch.codexGuardianPath = codexPath;
    if (fallbackCodex !== undefined) patch.fallbackToCodex = parseBool(fallbackCodex, '--fallback-codex');
    if (timeout !== undefined) patch.reviewTimeoutSeconds = Number(timeout);
    if (proxy !== undefined) patch.proxy = proxy;

    const saved = updateConfig(patch);
    console.log(JSON.stringify({ ok: true, config: saved }, null, 2));
    return;
  }

  if (cmd === 'test') {
    const tool = getFlag(args, '--tool') || 'pwsh';
    const filtered = [];
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--tool') { i++; continue; }
      filtered.push(args[i]);
    }
    const command = filtered.join(' ');
    if (!command.trim()) {
      throw new Error('用法: dsh-delete-guard test [--tool pwsh|bash|terminal_send|apply_patch] "<命令>"');
    }
    const config = readConfig();
    const exec = tool === 'apply_patch'
      ? { name: 'apply_patch', arguments: { input: command } }
      : (tool === 'terminal_send'
        ? { name: 'terminal_send', arguments: { text: command } }
        : { name: tool, arguments: { command } });
    const result = inspectDshExecution(exec, config);
    console.log(JSON.stringify({ ok: true, tool, command, config, result }, null, 2));
    return;
  }

  if (cmd === 'clear-logs') {
    clearAuditLog();
    console.log(JSON.stringify({ ok: true, cleared: true }, null, 2));
    return;
  }

  if (cmd === 'check-update') {
    const res = await checkForUpdate({ currentVersion: PLUGIN_VERSION });
    console.log(JSON.stringify({ ok: res.status === 'current' || res.status === 'available', update: res }, null, 2));
    return;
  }

  console.error('用法: dsh-delete-guard <status|check-auth|check-update|set|test|clear-logs>');
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }));
  process.exitCode = 1;
});
