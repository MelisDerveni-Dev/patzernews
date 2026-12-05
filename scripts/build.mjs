// Builds the static site into site/. Refuses to build if any issue fails the shape/voice checks.
// Usage: node scripts/build.mjs
import { readFile, writeFile, readdir, mkdir, rm, copyFile, cp } from 'node:fs/promises';
import { validateIssue } from '../src/validate.mjs';
import { renderIssue, renderIndex, renderArchive, renderFeed, page, issuePath, esc } from '../src/render.mjs';

const cfg = JSON.parse(await readFile('site.config.json', 'utf8'));
const DIR = process.env.ISSUES_DIR || 'issues';
const files = (await readdir(DIR).catch(() => [])).filter((f) => /^\d{3}\.json$/.test(f));
const issues = [];
let failed = false;
for (const f of files) {
  const issue = JSON.parse(await readFile(`${DIR}/${f}`, 'utf8'));
  const errs = validateIssue(issue);
  if (Number(f.slice(0, 3)) !== issue.number) errs.push(`file name ${f} does not match number ${issue.number}`);
  if (errs.length) { failed = true; console.error(`FAIL ${DIR}/${f}\n  - ${errs.join('\n  - ')}`); }
  issues.push(issue);
}
if (failed) process.exit(1);
issues.sort((a, b) => b.number - a.number);

await rm('site', { recursive: true, force: true });
await mkdir('site/issues', { recursive: true });
const root = { ...cfg, base: '' }, sub = { ...cfg, base: '../' };

for (const i of issues) await writeFile(`site/${issuePath(i)}`, renderIssue(i, sub));
await writeFile('site/index.html', renderIndex(issues, root));
await writeFile('site/archive.html', renderArchive(issues, root));
await writeFile('site/feed.xml', renderFeed(issues, root));

for (const name of ['about', 'privacy']) {
  const md = await readFile(`pages/${name}.html`, 'utf8');
  const title = (md.match(/<h1>(.*?)<\/h1>/) || [, name])[1];
  // No mailbox yet: point contact links at the project's GitHub page instead of a dead address.
  const contact = cfg.contact_email
    ? `<a href="mailto:${esc(cfg.contact_email)}">${esc(cfg.contact_email)}</a>`
    : `<a href="${esc(cfg.contact_url)}">the project's GitHub page</a>`;
  const body = md.replaceAll('<a href="mailto:{{contact}}">{{contact}}</a>', contact);
  await writeFile(`site/${name}.html`, page(root, { title: `${title} · ${cfg.title}`, description: title, body, path: `${name}.html` }));
}
// The 404 page is served at any depth, so it uses absolute links.
const abs = { ...cfg, base: `${cfg.site_url}/` };
await writeFile('site/404.html', page(abs, { title: `Not found · ${cfg.title}`, description: 'Not found', body: `<article class="prose notfound"><h1>That square is empty.</h1><p class="lede">The page you asked for is not on the board.</p><p><a href="${esc(cfg.site_url)}/">Back to the latest issue</a></p></article>` }));
await copyFile('pages/style.css', 'site/style.css');
// Self-hosted OFL fonts (with their licence files): no third-party requests from the site.
await cp('pages/fonts', 'site/fonts', { recursive: true });
if (cfg.domain) await writeFile('site/CNAME', `${cfg.domain}\n`);
await writeFile('site/.nojekyll', '');
console.log(`built site/ with ${issues.length} issue(s)`);
