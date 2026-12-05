// Usage: node scripts/check-links.mjs <issue.json>
// Every link in the issue must load (HTTP < 400). Lecture slide 20: "a page that no longer loads".
import { readFile } from 'node:fs/promises';
import { citedUrls } from '../src/validate.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: check-links.mjs <issue.json>'); process.exit(2); }
const issue = JSON.parse(await readFile(file, 'utf8'));
const urls = [...new Set(citedUrls(issue))];
const UA = { 'User-Agent': 'Mozilla/5.0 (PatzerNews link checker)' };

async function status(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      if (r.status < 400 || method === 'GET') return r.status;
    } catch (e) { if (method === 'GET') return `error: ${e.cause?.code || e.message}`; }
  }
}

const results = await Promise.all(urls.map(async (u) => [u, await status(u)]));
const bad = results.filter(([, s]) => typeof s !== 'number' || s >= 400);
for (const [u, s] of results) console.log(`${typeof s === 'number' && s < 400 ? ' ok ' : 'FAIL'} ${s}  ${u}`);
console.log(bad.length ? `\n${bad.length} broken link(s)` : `\nall ${urls.length} links load`);
process.exit(bad.length ? 1 : 0);
