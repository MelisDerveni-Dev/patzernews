// Usage: node scripts/email.mjs issues/001.json [--draft]
// Writes out/email-001.md (paste into Buttondown). With --draft and BUTTONDOWN_API_KEY set,
// creates a Buttondown DRAFT. This script can never send: sending is a human click in Buttondown.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { renderEmail } from '../src/render.mjs';
import { validateIssue } from '../src/validate.mjs';

const [file] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!file) { console.error('usage: email.mjs <issue.json> [--draft]'); process.exit(2); }
const cfg = JSON.parse(await readFile('site.config.json', 'utf8'));
const issue = JSON.parse(await readFile(file, 'utf8'));
const errs = validateIssue(issue);
if (errs.length) { console.error(`refusing: ${file} fails checks\n  - ${errs.join('\n  - ')}`); process.exit(1); }

const md = renderEmail(issue, cfg);
await mkdir('out', { recursive: true });
const out = `out/email-${String(issue.number).padStart(3, '0')}.md`;
await writeFile(out, `Subject: ${issue.subject}\n\n${md}\n`);
console.log(`wrote ${out}`);

if (process.argv.includes('--draft')) {
  const key = process.env.BUTTONDOWN_API_KEY;
  if (!key) { console.error('BUTTONDOWN_API_KEY not set; skipped creating a draft'); process.exit(1); }
  const r = await fetch('https://api.buttondown.com/v1/emails', {
    method: 'POST',
    headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject: issue.practice ? `[PRACTICE] ${issue.subject}` : issue.subject, body: md, status: 'draft' }),
  });
  const text = await r.text();
  if (!r.ok) { console.error(`Buttondown said ${r.status}: ${text.slice(0, 300)}`); process.exit(1); }
  console.log('Buttondown draft created. Review it there, send a test to yourself, then send.');
}
