import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  compareSemver,
  createUpdater,
  isSafeDownloadUrl,
  parseSha256Sums,
} from '../lib/updater.mjs';

test('Updater enforces allowlist, dual SHA-256 verification, client syntax check, and preserves config/data', async () => {
  assert.equal(compareSemver('1.1.0', '1.0.0'), 1);
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0', '1.0.1'), -1);

  assert.equal(
    isSafeDownloadUrl('https://github.com/k08255-lxm/dsh-delete-guard/releases/download/v1.0.1/dsh-delete-guard-v1.0.1.zip', 'v1.0.1'),
    true,
  );
  assert.equal(isSafeDownloadUrl('https://evil.example/pkg.zip', 'v1.0.1'), false);
  assert.equal(isSafeDownloadUrl('https://github.com/k08255-lxm/dsh-delete-guard/releases/download/v1.0.1/pkg.zip?x=1', 'v1.0.1'), false);

  const sums = parseSha256Sums('\uFEFF' + 'a'.repeat(64) + '  dsh-delete-guard-v1.0.1.zip\n');
  assert.equal(sums.get('dsh-delete-guard-v1.0.1.zip'), 'a'.repeat(64));

  const tempData = mkdtempSync(join(tmpdir(), 'dsh-dg-upd-data-'));
  const tempRoot = mkdtempSync(join(tmpdir(), 'dsh-dg-upd-root-'));
  try {
    writeFileSync(join(tempRoot, 'package.json'), JSON.stringify({ name: 'dsh-delete-guard', version: '1.0.0' }));
    writeFileSync(join(tempRoot, 'client.js'), '/* v1.0.0 */');
    mkdirSync(join(tempRoot, '.git'), { recursive: true });
    writeFileSync(join(tempRoot, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    writeFileSync(join(tempData, 'config.json'), JSON.stringify({ unattendedMode: true }));

    const zipBytes = Buffer.from('fake-dsh-delete-guard-zip');
    const zipSha = createHash('sha256').update(zipBytes).digest('hex');
    const tag = 'v1.0.1';
    const assetName = `dsh-delete-guard-${tag}.zip`;
    const baseDl = `https://github.com/k08255-lxm/dsh-delete-guard/releases/download/${tag}`;

    const makeFetch = (sumsHash, apiDigest) => async (url) => {
      if (url.includes('/releases/latest') || url.includes(`/releases/tags/${tag}`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            tag_name: tag,
            html_url: `https://github.com/k08255-lxm/dsh-delete-guard/releases/tag/${tag}`,
            body: 'Release v1.0.1 notes',
            assets: [
              { name: 'SHA256SUMS.txt', browser_download_url: `${baseDl}/SHA256SUMS.txt`, size: 96 },
              {
                name: assetName,
                browser_download_url: `${baseDl}/${assetName}`,
                size: zipBytes.length,
                digest: `sha256:${apiDigest}`,
              },
            ],
          }),
        };
      }
      if (url.endsWith('/SHA256SUMS.txt')) {
        return { ok: true, status: 200, arrayBuffer: async () => Buffer.from(`${sumsHash}  ${assetName}\n`, 'utf8') };
      }
      if (url.endsWith(`/${assetName}`)) {
        return { ok: true, status: 200, arrayBuffer: async () => zipBytes };
      }
      return { ok: false, status: 404 };
    };

    const mockExtract = async (_zipPath, destDir) => {
      writeFileSync(join(destDir, 'package.json'), JSON.stringify({ name: 'dsh-delete-guard', version: '1.0.1' }));
      writeFileSync(join(destDir, 'client.js'), 'const updated = "1.0.1";');
    };

    // Case A: Bad SHA256SUMS aborts cleanly without touching v1.0.0
    const bad = createUpdater({
      env: { ...process.env, DSH_DELETE_GUARD_DATA_DIR: tempData },
      currentVersion: '1.0.0',
      pluginRootOverride: tempRoot,
      fetchImpl: makeFetch('0'.repeat(64), zipSha),
      extractZipFn: mockExtract,
    });
    const badRun = await bad.install({ tag, version: '1.0.1' });
    await badRun._done;
    assert.equal(bad.getStatus().status, 'failed');
    assert.equal(JSON.parse(readFileSync(join(tempRoot, 'package.json'), 'utf8')).version, '1.0.0');

    // Case B: Good dual digest updates files while preserving `.git` and `config.json`
    const good = createUpdater({
      env: { ...process.env, DSH_DELETE_GUARD_DATA_DIR: tempData },
      currentVersion: '1.0.0',
      pluginRootOverride: tempRoot,
      fetchImpl: makeFetch(zipSha, zipSha),
      extractZipFn: mockExtract,
    });
    const chk = await good.check();
    assert.equal(chk.status, 'available');
    assert.equal(chk.canInstall, true);

    const okRun = await good.install({ tag, version: '1.0.1' });
    await okRun._done;
    assert.equal(good.getStatus().status, 'completed');
    assert.equal(JSON.parse(readFileSync(join(tempRoot, 'package.json'), 'utf8')).version, '1.0.1');
    assert.equal(readFileSync(join(tempRoot, '.git', 'HEAD'), 'utf8'), 'ref: refs/heads/main\n');
    assert.equal(JSON.parse(readFileSync(join(tempData, 'config.json'), 'utf8')).unattendedMode, true);
  } finally {
    rmSync(tempData, { recursive: true, force: true });
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
