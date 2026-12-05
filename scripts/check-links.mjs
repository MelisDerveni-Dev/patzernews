// Usage: node scripts/check-links.mjs <issue.json>
// Every link in the issue must load. Lecture slide 20: "a page that no longer loads".
// BROKEN (fails the check): 404/410, other 4xx, 5xx, DNS or connection errors.
// BLOCKED (warning only): 401/403/429 mean the server is there but refused a bot. Which sites
// do this depends on the network: chess.com blocks GitHub's servers, Lichess rate-limits a
// laptop after many requests. Treating these as broken gave false failures.
import { readFile } from 'node:fs/promises';
import { citedUrls } from '../src/validate.mjs';
import { classify } from '../src/links.mjs';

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
const label = { ok: ' ok ', blocked: 'WARN', broken: 'FAIL' };
for (const [u, s] of results) console.log(`${label[classify(s)]} ${s}  ${u}`);
const broken = results.filter(([, s]) => classify(s) === 'broken').length;
const blocked = results.filter(([, s]) => classify(s) === 'blocked').length;
console.log(`\n${results.length - broken - blocked} load, ${blocked} blocked a bot (check by hand), ${broken} broken`);
process.exit(broken ? 1 : 0);
