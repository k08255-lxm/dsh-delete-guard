import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../lib/config.mjs';
import {
  classifyDshToolName,
  detectAnyDelete,
  evaluateDestructiveFuse,
  extractApplyPatchDeletes,
  inspectDshExecution,
  isRootPath,
} from '../lib/detector.mjs';

test('Layer 1 blocks cmd /c and /k recursive deletes (glued, @, exe, drive prefix, chained)', () => {
  const mustBlock = [
    'cmd /c rd /s /q C:\\temp\\foo',
    'cmd /k rmdir /s /q C:\\temp\\foo',
    'cmd.exe /c del /s /q C:\\temp\\foo',
    'C:\\Windows\\System32\\cmd.exe /c erase /s C:\\temp\\foo',
    'cmd /c rd/s/q C:\\temp\\foo',
    'cmd /c @rd/s/q C:\\temp\\foo',
    'cmd /c Z:rmdir.exe /s /q Z:\\temp\\foo',
    'cmd /c "echo hi && rd /s /q C:\\temp\\foo"',
    'cmd /c "echo hi || del /f /s /q C:\\temp\\foo"',
    'cmd /c \\"rd /s /q C:\\temp\\foo\\"',
    '& cmd /c "rmdir /s /q C:\\temp\\foo"',
  ];
  for (const cmd of mustBlock) {
    const hit = evaluateDestructiveFuse(cmd);
    assert.equal(hit?.code, 'cmd_recursive_delete', `Expected cmd_recursive_delete for: ${cmd}`);
  }
});

test('Layer 1 blocks dynamic-variable recursive deletes', () => {
  const mustBlock = [
    'Remove-Item $targetDir -Recurse -Force',
    'Remove-Item -LiteralPath "$targetDir" -Recurse',
    'Remove-Item -Path:$targetDir -Recurse',
    'Remove-Item (Join-Path $root "build") -Recurse -Force',
    'rm -r "$dir"',
    'rm -rf $dir',
    'rm -fr "${dir}/sub"',
    'rm --recursive $dir',
    'ri -rec $p',
    'Microsoft.PowerShell.Management\\Remove-Item $dir -Recurse',
    'Re`move-Item $dir -Recurse',
    '& { Remove-Item $dir -Recurse }',
    'rd /s /q $dir',
  ];
  for (const cmd of mustBlock) {
    const hit = evaluateDestructiveFuse(cmd);
    assert.equal(hit?.code, 'dynamic_recursive_delete', `Expected dynamic_recursive_delete for: ${cmd}`);
  }
});

test('Layer 1 blocks drive/UNC/root/home recursive deletes', () => {
  const mustBlock = [
    'Remove-Item C:\\ -Recurse -Force',
    'Remove-Item C:/ -Recurse',
    'Remove-Item Z: -Recurse',
    'Remove-Item \\\\?\\Z:\\ -Recurse',
    'Remove-Item \\\\server\\share -Recurse',
    'Remove-Item \\\\?\\UNC\\server\\share\\* -Recurse',
    'Remove-Item C:\\* -Recurse',
    'Remove-Item C:\\*.* -Recurse',
    'Remove-Item C:\\foo\\.. -Recurse',
    'Remove-Item / -Recurse',
    'Remove-Item \\ -Recurse',
    'rm -rf /',
    'rm -rf /*',
    'rm -rf ~',
    'rm -rf ~/',
    'rm -rf ~/*',
    'Remove-Item ~\\ -Recurse',
    'Remove-Item -LiteralPath:C:\\ -Recurse -WhatIf:$false',
  ];
  for (const cmd of mustBlock) {
    const hit = evaluateDestructiveFuse(cmd);
    assert.equal(hit?.code, 'disk_root_recursive_delete', `Expected disk_root_recursive_delete for: ${cmd}`);
  }
  assert.equal(isRootPath('~/subdir'), false);
  assert.equal(isRootPath('C:\\temp\\foo'), false);
});

test('Layer 1 skips -WhatIf, comments, quoted strings, stored script blocks, and literal subdirs', () => {
  const mustNotFuse = [
    'Remove-Item C:\\ -Recurse -WhatIf',
    'Remove-Item $dir -Recurse -WhatIf:$true',
    'Remove-Item $dir -Recurse -wi',
    '# Remove-Item C:\\ -Recurse',
    '<# cmd /c rd /s /q C:\\ #> Get-ChildItem',
    'Write-Output "Remove-Item C:\\ -Recurse"',
    "echo 'cmd /c rd /s /q C:\\'",
    '$sb = { Remove-Item $dir -Recurse }',
    'Remove-Item C:\\temp\\foo -Recurse -Force',
    'Remove-Item -LiteralPath C:\\temp\\foo -Filter $pattern -Recurse',
    'rm -rf ./dist',
    'cmd /c echo hello',
    'cmd /c del C:\\temp\\single.txt',
    'Remove-Item C:\\temp\\foo -Recurse:$false',
  ];
  for (const cmd of mustNotFuse) {
    assert.equal(evaluateDestructiveFuse(cmd), null, `Unexpected fuse for: ${cmd}`);
  }
});

test('Layer 2 detects broad deletes and skips dry-runs and benign commands', () => {
  const mustReview = [
    ['Remove-Item C:\\temp\\foo -Recurse -Force', 'delete_command'],
    ['Remove-Item ./tmp.log', 'delete_command'],
    ['rm ./tmp.log', 'delete_command'],
    ['del C:\\temp\\a.txt', 'delete_command'],
    ['cmd /c del C:\\temp\\a.txt', 'cmd_delete'],
    ['git clean -fd', 'git_clean_force'],
    ['git -C repo clean -fdx', 'git_clean_force'],
    ['git rm src/old.js', 'git_rm'],
    ['robocopy src dst /mir', 'robocopy_purge'],
    ['robocopy src dst /purge', 'robocopy_purge'],
    ['python -c "import shutil; shutil.rmtree(\'build\')"', 'python_delete'],
    ['python3 -c "import os; os.remove(\'a.txt\')"', 'python_delete'],
    ['node -e "require(\'fs\').rmSync(\'dist\', {recursive:true})"', 'node_delete'],
    ['[System.IO.File]::Delete("C:\\temp\\a.txt")', 'dotnet_delete'],
    ['unlink foo.txt', 'posix_delete'],
    ['find ./tmp -name "*.log" -delete', 'find_delete'],
    ['pwsh -Command "Remove-Item ./foo"', 'subshell_delete'],
    ['bash -c "rm -rf ./dist"', 'subshell_delete'],
  ];
  for (const [cmd, expectedCode] of mustReview) {
    const hit = detectAnyDelete(cmd);
    assert.equal(hit?.code, expectedCode, `Expected ${expectedCode} for: ${cmd}`);
  }

  const mustPass = [
    'git status',
    'git clean -n',
    'git clean -nd',
    'git rm --cached secret.txt',
    'robocopy src dst /mir /l',
    'Remove-Item ./tmp.log -WhatIf',
    'pytest -q',
    'npm run build',
    'Get-ChildItem -Path C:\\temp',
    '# rm -rf ./dist',
    'echo "Remove-Item ./tmp.log"',
    'python -c "print(1 + 2)"',
    'node -e "console.log(123)"',
  ];
  for (const cmd of mustPass) {
    assert.equal(detectAnyDelete(cmd), null, `Expected pass for: ${cmd}`);
  }
});

test('DSH tool classifier and execution inspector cover bash, pwsh, terminal_send, apply_patch, and exec-host prefixes', () => {
  assert.equal(classifyDshToolName('bash'), 'shell');
  assert.equal(classifyDshToolName('pwsh'), 'shell');
  assert.equal(classifyDshToolName('local_bash'), 'shell');
  assert.equal(classifyDshToolName('prod_pwsh'), 'shell');
  assert.equal(classifyDshToolName('terminal_send'), 'terminal');
  assert.equal(classifyDshToolName('ssh_terminal_send'), 'terminal');
  assert.equal(classifyDshToolName('apply_patch'), 'apply_patch');
  assert.equal(classifyDshToolName('remote_apply_patch'), 'apply_patch');
  assert.equal(classifyDshToolName('read'), 'other');
  assert.equal(classifyDshToolName('write'), 'other');

  // bash -> Layer 1 fuse
  const r1 = inspectDshExecution({ name: 'bash', arguments: { command: 'rm -rf ~/' } }, DEFAULT_CONFIG);
  assert.equal(r1.action, 'fuse_deny');
  assert.equal(r1.code, 'disk_root_recursive_delete');

  // pwsh prefixed exec host -> Layer 2
  const r2 = inspectDshExecution({ name: 'win_pwsh', arguments: { command: 'Remove-Item ./build/old.txt' } }, DEFAULT_CONFIG);
  assert.equal(r2.action, 'review_delete');
  assert.equal(r2.code, 'delete_command');

  // terminal_send control char -> pass; delete command -> review
  const r3 = inspectDshExecution({ name: 'terminal_send', arguments: { text: '\x03' } }, DEFAULT_CONFIG);
  assert.equal(r3.action, 'pass');
  const r4 = inspectDshExecution({ name: 'terminal_send', arguments: { text: 'rm -rf ./tmp\n' } }, DEFAULT_CONFIG);
  assert.equal(r4.action, 'review_delete');

  // apply_patch Delete File -> Layer 2; Update File only -> pass; root path -> Layer 1 fuse
  const patchUpdate = '*** Begin Patch\n*** Update File: src/a.js\n@@\n-1\n+2\n*** End Patch';
  assert.deepEqual(extractApplyPatchDeletes(patchUpdate), []);
  assert.equal(inspectDshExecution({ name: 'apply_patch', arguments: { input: patchUpdate } }, DEFAULT_CONFIG).action, 'pass');

  const patchDelete = '*** Begin Patch\n*** Delete File: src/old.js\n*** End Patch';
  const r5 = inspectDshExecution({ name: 'apply_patch', arguments: { input: patchDelete } }, DEFAULT_CONFIG);
  assert.equal(r5.action, 'review_delete');
  assert.equal(r5.code, 'apply_patch_delete');
  assert.deepEqual(r5.entry.deletedFiles, ['src/old.js']);

  const patchRoot = '*** Begin Patch\n*** Delete File: C:\\\n*** End Patch';
  const r6 = inspectDshExecution({ name: 'apply_patch', arguments: { input: patchRoot } }, DEFAULT_CONFIG);
  assert.equal(r6.action, 'fuse_deny');

  // Non-shell / non-delete tool -> pass
  assert.equal(inspectDshExecution({ name: 'read', arguments: { path: 'README.md' } }, DEFAULT_CONFIG).action, 'pass');
});
