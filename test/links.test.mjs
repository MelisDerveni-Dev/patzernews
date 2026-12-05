import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../src/links.mjs';

test('2xx and 3xx load', () => {
  for (const s of [200, 204, 301, 304]) assert.equal(classify(s), 'ok', String(s));
});

test('a bot refusal is a warning, not a broken link', () => {
  for (const s of [401, 403, 429]) assert.equal(classify(s), 'blocked', String(s));
});

test('missing pages, server errors and dead hosts are broken', () => {
  for (const s of [400, 404, 410, 500, 503, 'error: ENOTFOUND', undefined]) assert.equal(classify(s), 'broken', String(s));
});
