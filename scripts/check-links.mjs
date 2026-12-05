// Usage: node scripts/check-links.mjs <issue.json>
// Every link in the issue must load (HTTP < 400). Lecture slide 20: "a page that no longer loads".
import { readFile } from 'node:fs/promises';
import { citedUrls } from '../src/validate.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: check-links.mjs <issue.json>'); process.exit(2); }
const issue = JSON.parse(await readFile(file, 'utf8'));
const urls = [...new Set(citedUrls(issue))];
// Sites disagree about bots: Lichess answers 403 to a bot that asks for HTML, while
// sunwaychessfestival.com answers 400 unless the request asks for HTML. So a link counts as
// broken only if it fails with BOTH header sets, each tried with HEAD then GET.
const UA = 'Mozilla/5.0 (PatzerNews link checker)';
const HEADER_SETS = [
  { 'User-Agent': UA },
  { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en' },
];

async function status(url) {
  let last;
  for (const headers of HEADER_SETS) {
    for (const method of ['HEAD', 'GET']) {
      try {
        const r = await fetch(url, { method, headers, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
        if (r.status < 400) return r.status;
        last = r.status;
      } catch (e) { last = `error: ${e.cause?.code || e.message}`; }
    }
  }
  return last;
}

const results = await Promise.all(urls.map(async (u) => [u, await status(u)]));
const bad = results.filter(([, s]) => typeof s !== 'number' || s >= 400);
for (const [u, s] of results) console.log(`${typeof s === 'number' && s < 400 ? ' ok ' : 'FAIL'} ${s}  ${u}`);
console.log(bad.length ? `\n${bad.length} broken link(s)` : `\nall ${urls.length} links load`);
process.exit(bad.length ? 1 : 0);
