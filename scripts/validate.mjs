// Usage: node scripts/validate.mjs <issue.json> [--before <draft-before-voice-edit.json>] [--no-sources]
// Exit code 0 = passes every check. 1 = problems printed, one per line.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { validateIssue } from '../src/validate.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--before');
if (!file) { console.error('usage: validate.mjs <issue.json> [--before file] [--no-sources]'); process.exit(2); }
const beforeFile = args.includes('--before') ? args[args.indexOf('--before') + 1] : null;

// URLs that code saw: everything in the collector pools + every URL the WebFetch hook logged.
export async function openedUrls() {
  const urls = new Set();
  if (existsSync('data/pool')) {
    for (const f of await readdir('data/pool')) {
      const pool = JSON.parse(await readFile(`data/pool/${f}`, 'utf8'));
      for (const t of pool.tournaments || []) {
        [t.url, t.website, t.pgn_url, ...(t.decisive_games || []).map((g) => g.url)].forEach((u) => u && urls.add(u));
      }
      for (const n of pool.news || []) urls.add(n.link);
    }
  }
  if (existsSync('data/fetched.log')) {
    for (const line of (await readFile('data/fetched.log', 'utf8')).split('\n')) {
      const u = line.split('\t')[1]; if (u) urls.add(u.trim());
    }
  }
  return urls;
}

const issue = JSON.parse(await readFile(file, 'utf8'));
const before = beforeFile ? JSON.parse(await readFile(beforeFile, 'utf8')) : undefined;
const opened = args.includes('--no-sources') ? undefined : await openedUrls();
const errs = validateIssue(issue, { opened, before });

if (errs.length) {
  console.log(`FAIL ${file}: ${errs.length} problem(s)`);
  for (const e of errs) console.log(`  - ${e}`);
  process.exit(1);
}
console.log(`PASS ${file}${opened ? ` (${opened.size} opened URLs known)` : ' (sources not checked)'}`);
