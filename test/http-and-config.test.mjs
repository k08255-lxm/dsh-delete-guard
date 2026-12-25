import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CONFIG, readConfig, updateConfig } from '../lib/config.mjs';
import { allowOwnerRequest, createDeleteGuardApiHandlers } from '../lib/http.mjs';

function makeMockReq(method, bodyObj = null) {
  const req = new EventEmitter();
  req.method = method;
  req.destroy = () => {};
  queueMicrotask(() => {
    if (bodyObj !== null) {
      req.emit('data', Buffer.from(JSON.stringify(bodyObj), 'utf8'));
    }
    req.emit('end');
  });
  return req;
}

function makeMockRes() {
  let status = 0;
  let headers = {};
  let raw = '';
  return {
    writeHead(code, hdrs) { status = code; headers = hdrs || {}; },
    end(chunk = '') { raw += String(chunk || ''); },
    get status() { return status; },
    get headers() { return headers; },
    json() { return raw ? JSON.parse(raw) : null; },
  };
}

test('Config validation enforces DSH custom provider/model completeness and rejects invalid fields', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'dsh-dg-cfg-'));
  const env = { ...process.env, DSH_DELETE_GUARD_DATA_DIR: tempDir };
  try {
    assert.deepEqual(readConfig(env), DEFAULT_CONFIG);
    assert.throws(() => updateConfig({ reviewerBackend: 'invalid' }, env));
    assert.throws(() => updateConfig({ dshModelMode: 'custom', dshProvider: 'openai', dshModel: '' }, env));
    assert.throws(() => updateConfig({ reviewTimeoutSeconds: 999 }, env));
    assert.throws(() => updateConfig({ unknownKey: true }, env));

    const saved = updateConfig({
      reviewerBackend: 'dsh',
      dshModelMode: 'custom',
      dshProvider: 'deepseek-official',
      dshModel: 'deepseek-v4-flash',
      dshReasoningEffort: 'low',
      unattendedMode: true,
    }, env);
    assert.equal(saved.dshProvider, 'deepseek-official');
    assert.equal(saved.dshModel, 'deepseek-v4-flash');
    assert.equal(saved.unattendedMode, true);
    assert.deepEqual(readConfig(env), saved);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('HTTP owner admission fails closed on missing/non-owner/rejected credentials and admits owner', () => {
  const r503 = makeMockRes();
  assert.equal(allowOwnerRequest({}, {}, r503), false);
  assert.equal(r503.status, 503);

  const r401 = makeMockRes();
  assert.equal(allowOwnerRequest({ connection: { admit: () => ({ rejection: 401 }) } }, {}, r401), false);
  assert.equal(r401.status, 401);

  const r403 = makeMockRes();
  assert.equal(allowOwnerRequest({ connection: { admit: () => ({ peer: { principal: { kind: 'guest' } } }) } }, {}, r403), false);
  assert.equal(r403.status, 403);

  const rOk = makeMockRes();
  assert.equal(allowOwnerRequest({ connection: { admit: () => ({ peer: { principal: { kind: 'owner' } } }) } }, {}, rOk), true);

  // Verify DSH 0.4.0+ colon key (`connection:authentication`) and 0.2.x-0.3.x dotted key (`connection.authentication`)
  for (const authKey of ['connection:authentication', 'connection.authentication']) {
    const mockCtx = {
      inject(deps, cb) {
        if (Array.isArray(deps) && deps.includes(authKey)) {
          cb({ connection: { admit: () => ({ peer: { principal: { kind: 'owner' } } }) } });
        }
      },
    };
    const resScoped = makeMockRes();
    assert.equal(allowOwnerRequest(mockCtx, {}, resScoped), true, `Expected admission via ${authKey}`);
  }
});

test('HTTP API handlers serve status, config update, dry-run rule tester, and log clear', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'dsh-dg-http-'));
  const env = { ...process.env, DSH_DELETE_GUARD_DATA_DIR: tempDir };
  const handlers = createDeleteGuardApiHandlers({
    env,
    getLlm: () => ({
      listProviders: () => ['deepseek-official'],
      providerInfo: () => ({ name: 'DeepSeek' }),
      listModels: async () => [{ id: 'deepseek-v4-flash', name: 'V4 Flash' }],
    }),
  });
  try {
    const res1 = makeMockRes();
    await handlers.status(makeMockReq('GET'), res1);
    assert.equal(res1.status, 200);
    assert.equal(res1.json().providers.groups.length, 1);

    const res2 = makeMockRes();
    await handlers.config(makeMockReq('POST', { unattendedMode: true }), res2);
    assert.equal(res2.status, 200);
    assert.equal(res2.json().config.unattendedMode, true);

    const res3 = makeMockRes();
    await handlers.test(makeMockReq('POST', { tool: 'pwsh', command: 'cmd /c rd /s /q C:\\temp\\a' }), res3);
    assert.equal(res3.status, 200);
    assert.equal(res3.json().result.action, 'fuse_deny');

    const res4 = makeMockRes();
    await handlers.clearLogs(makeMockReq('POST', {}), res4);
    assert.equal(res4.status, 200);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('CLI smoke test (status, set, test, clear-logs)', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'dsh-dg-cli-'));
  const cli = resolve('bin/dsh-delete-guard.mjs');
  const env = { ...process.env, DSH_DELETE_GUARD_DATA_DIR: tempDir };
  try {
    const setOut = JSON.parse(execFileSync(process.execPath, [
      cli, 'set', '--backend', 'dsh', '--dsh-mode', 'custom',
      '--dsh-provider', 'deepseek-official', '--dsh-model', 'deepseek-v4-flash', '--unattended', 'true',
    ], { env, encoding: 'utf8' }));
    assert.equal(setOut.ok, true);
    assert.equal(setOut.config.dshModel, 'deepseek-v4-flash');

    const testOut = JSON.parse(execFileSync(process.execPath, [
      cli, 'test', '--tool', 'apply_patch', '*** Delete File: src/a.ts',
    ], { env, encoding: 'utf8' }));
    assert.equal(testOut.result.action, 'review_delete');
    assert.equal(testOut.result.code, 'apply_patch_delete');
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
