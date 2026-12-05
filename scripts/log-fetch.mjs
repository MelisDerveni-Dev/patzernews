// Claude Code PostToolUse hook for WebFetch.
// Appends every URL an agent actually opened to data/fetched.log.
// The validator only accepts citations found here or in the collector's pool,
// so an agent cannot cite a page it never opened (lecture slide 36).
// Agents cannot write this log themselves: scripts/guard-data.mjs blocks Write/Edit into data/.
import { appendFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

let input = '';
process.stdin.on('data', (c) => (input += c)).on('end', () => {
  try {
    const ev = JSON.parse(input);
    const url = ev?.tool_input?.url;
    const failed = ev?.tool_response?.is_error || /^(?:Error|Request failed)/i.test(String(ev?.tool_response ?? ''));
    if (url && !failed) {
      mkdirSync(DATA, { recursive: true });
      appendFileSync(join(DATA, 'fetched.log'), `${new Date().toISOString()}\t${url}\n`);
    }
  } catch { /* never block the agent because of logging */ }
});
