import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { isProtected } from '../scripts/guard-data.mjs';

test('writes into data/ are protected (Windows and POSIX paths)', () => {
  assert.ok(isProtected('C:\\Users\\me\\Newsletter\\data\\fetched.log'));
  assert.ok(isProtected('/home/me/Newsletter/data/pool/2026-12-05.json'));
  assert.ok(isProtected('data/fetched.log'));
});

test('other paths are allowed', () => {
  assert.ok(!isProtected('drafts/001/draft.json'));
  assert.ok(!isProtected('C:\\x\\metadata\\file.json'));
});

test('hook process exits 2 for a data/ write and 0 otherwise', () => {
  const run = (file_path) => spawnSync(process.execPath, ['scripts/guard-data.mjs'],
    { input: JSON.stringify({ tool_input: { file_path } }) }).status;
  assert.equal(run('C:\\proj\\data\\fetched.log'), 2);
  assert.equal(run('C:\\proj\\drafts\\x.json'), 0);
});
