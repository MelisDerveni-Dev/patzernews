// PatzerNews Studio: the local control panel (lecture slide 11).
// It runs the newsroom and the collector, keeps the schedule, shows what the agents are doing,
// lets a person edit, preview, test and approve an issue, builds the website and sends the email.
//
// Usage: npm run studio            (then open the sign-in link it prints)
//
// Safety, in code rather than in a prompt:
//  - It listens on 127.0.0.1 only and needs a one-time sign-in link printed in this terminal.
//  - Approve is the only route to subscribers, and src/studio-lib.mjs sendGate() decides if it may.
//  - Practice mode is set in studio.config.json by hand; Studio can read it but has no switch for it.
//  - Agents it starts may not merge, force-push or send email (their tool list leaves those out).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, readdir, mkdir, appendFile, stat } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderIssue, renderEmail, esc, fmtDate } from '../src/render.mjs';
import { validateIssue } from '../src/validate.mjs';
import { pad3, pipeline, nextSlot, dueNow, issueState, sendGate, bd, emailSubject, editableFields, applyEdits, activity, parseEnv, mdToHtml } from '../src/studio-lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const readJson = async (p, fallback) => { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return fallback; } };
const cfg = await readJson('site.config.json', {});
const scfg = await readJson('studio.config.json', {});
const env = { ...parseEnv(existsSync('.env') ? await readFile('.env', 'utf8') : ''), ...process.env };
const PORT = Number(env.STUDIO_PORT || scfg.port || 4321);
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const PRACTICE = scfg.practice_mode !== false; // only an explicit false in the file turns it off
const APPROVE_BY = scfg.schedule?.approve_by || '14:00';

// ---------------------------------------------------------------- State on disk (.studio/, gitignored)
await mkdir('.studio/runs', { recursive: true });
let state = await readJson('.studio/state.json', { issues: {}, schedule: {} });
const saveState = () => writeFile('.studio/state.json', JSON.stringify(state, null, 2));
const rec = (n) => (state.issues[n] ||= {});
const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------- Processes
function run(cmd, args, { onLine } = {}) {
  return new Promise((resolve) => {
    let out = '', buf = '';
    let p;
    try { p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env, FORCE_COLOR: '0' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { resolve({ code: 127, out: String(e.message) }); return; }
    const take = (d) => {
      const s = d.toString(); out += s; buf += s;
      const lines = buf.split(/\r?\n/); buf = lines.pop();
      if (onLine) lines.forEach((l) => l.trim() && onLine(l));
    };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('error', (e) => { out += `\n${e.message}`; });
    p.on('close', (code) => { if (onLine && buf.trim()) onLine(buf); resolve({ code: code ?? 1, out }); });
  });
}
const node = (script, args = [], o) => run(process.execPath, [script, ...args], o);

// The Claude Code CLI: CLAUDE_BIN, then studio.config.json, then PATH, then the VS Code extension's copy.
function findClaude() {
  if (env.CLAUDE_BIN) return env.CLAUDE_BIN;
  if (scfg.claude_bin) return scfg.claude_bin;
  const home = env.USERPROFILE || env.HOME || '';
  for (const dir of [join(home, '.vscode', 'extensions'), join(home, '.cursor', 'extensions')]) {
    if (!existsSync(dir)) continue;
    const found = readdirSync(dir).filter((d) => d.startsWith('anthropic.claude-code-')).sort().reverse();
    for (const d of found) {
      for (const exe of ['claude.exe', 'claude']) {
        const p = join(dir, d, 'resources', 'native-binary', exe);
        if (existsSync(p)) return p;
      }
    }
  }
  return 'claude';
}
const CLAUDE = findClaude();

// What a newsroom agent may do when Studio starts it. Merging, force-pushing and sending are not on
// the list, so in non-interactive mode they are refused.
const NEWSROOM_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Agent', 'WebFetch', 'WebSearch',
  'Bash(npm run *)', 'Bash(npm test*)', 'Bash(node scripts/*)', 'Bash(git status*)', 'Bash(git switch*)', 'Bash(git checkout -b *)',
  'Bash(git add *)', 'Bash(git commit *)', 'Bash(git push -u origin issue-*)', 'Bash(git push origin issue-*)', 'Bash(gh pr create *)',
  'Bash(cp *)', 'Bash(mkdir *)', 'Bash(ls *)'];
const REWRITE_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Agent', 'Bash(node scripts/validate.mjs *)'];
const NEVER = ['Bash(gh pr merge*)', 'Bash(git push --force*)', 'Bash(git push -f*)', 'Bash(npm run email*)', 'Bash(node scripts/email.mjs*)'];
const claudeArgs = (prompt, tools) => ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', ...tools, '--disallowedTools', ...NEVER];

// ---------------------------------------------------------------- Jobs and the activity feed
const jobs = new Map();
let history = (await readJson('.studio/runs/index.json', [])).slice(0, 40);
const clients = new Map(); // job id -> Set(res)

function emit(job, line) {
  const l = { t: new Date().toISOString().slice(11, 19), ...line };
  job.lines.push(l);
  appendFile(`.studio/runs/${job.id}.jsonl`, `${JSON.stringify(l)}\n`).catch(() => {});
  for (const res of clients.get(job.id) || []) res.write(`data: ${JSON.stringify(l)}\n\n`);
}

function startJob({ kind, label, issue = null, work }) {
  const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${kind}`;
  const job = { id, kind, label, issue, status: 'running', started: nowIso(), ended: null, lines: [] };
  jobs.set(id, job);
  (async () => {
    let ok = false;
    try { ok = await work((line) => emit(job, typeof line === 'string' ? { kind: 'out', text: line } : line)); }
    catch (e) { emit(job, { kind: 'error', text: e.message }); }
    job.status = ok ? 'ok' : 'failed'; job.ended = nowIso();
    emit(job, { kind: ok ? 'done' : 'error', text: ok ? 'Done' : 'Failed', end: true });
    history = [{ id, kind, label, issue, status: job.status, started: job.started, ended: job.ended }, ...history].slice(0, 40);
    await writeFile('.studio/runs/index.json', JSON.stringify(history, null, 2));
    for (const res of clients.get(id) || []) res.end();
    clients.delete(id);
  })();
  return job;
}
const running = (kind) => [...jobs.values()].find((j) => j.status === 'running' && (!kind || j.kind === kind));

async function claudeJob(prompt, tools, log) {
  log({ kind: 'say', text: `Starting Claude Code (${CLAUDE.split(/[\\/]/).pop()})` });
  const r = await run(CLAUDE, claudeArgs(prompt, tools), {
    onLine: (l) => {
      let evt; try { evt = JSON.parse(l); } catch { log(l); return; }
      const a = activity(evt); if (a) log(a);
    },
  });
  return r.code === 0;
}

// ---------------------------------------------------------------- Git and GitHub
const git = async (...a) => (await run('git', a)).out.trim();
async function repoStatus() {
  const branch = await git('rev-parse', '--abbrev-ref', 'HEAD');
  const dirty = (await git('status', '--porcelain')).split('\n').filter(Boolean);
  return { branch, dirty };
}
const prCache = new Map();
async function prFor(n) {
  const hit = prCache.get(n);
  if (hit && Date.now() - hit.at < 60_000) return hit.pr;
  const r = await run('gh', ['pr', 'view', `issue-${pad3(n)}`, '--json', 'number,state,url,title,mergedAt']);
  let pr = null;
  if (r.code === 0) try { pr = JSON.parse(r.out); } catch {}
  prCache.set(n, { at: Date.now(), pr });
  return pr;
}

// ---------------------------------------------------------------- Issues
async function listIssueNumbers() {
  const nums = new Set();
  for (const f of await readdir('issues').catch(() => [])) if (/^\d{3}\.json$/.test(f)) nums.add(Number(f.slice(0, 3)));
  for (const d of await readdir('drafts').catch(() => [])) if (/^\d{3}$/.test(d)) nums.add(Number(d));
  for (const n of Object.keys(state.issues)) nums.add(Number(n));
  return [...nums].sort((a, b) => b - a);
}
async function remoteIssueNumbers() {
  const out = await git('branch', '-a', '--list', '*issue-*');
  return out.split('\n').map((b) => b.match(/issue-(\d{3})/)?.[1]).filter(Boolean).map(Number);
}
async function nextIssueNumber() {
  const all = [...await listIssueNumbers(), ...await remoteIssueNumbers()];
  return all.length ? Math.max(...all) + 1 : 1;
}

async function loadIssue(n) {
  const N = pad3(n);
  const drafts = await readdir(`drafts/${N}`).catch(() => []);
  const file = existsSync(`issues/${N}.json`) ? `issues/${N}.json`
    : drafts.includes('08-final.json') ? `drafts/${N}/08-final.json`
    : drafts.includes('04-draft.json') ? `drafts/${N}/04-draft.json` : null;
  const issue = file ? await readJson(file, null) : null;
  const editable = file === `issues/${N}.json`;
  const errors = issue ? validateIssue(issue) : [];
  // An issue whose PR was merged on GitHub was approved there: count it, so it never shows as expired.
  if (editable && !rec(n).approved_at) {
    const pr = await prFor(n);
    if (pr?.state === 'MERGED') { Object.assign(rec(n), { approved_at: pr.mergedAt || nowIso(), mode: 'merged on GitHub' }); await saveState(); }
  }
  return { n, N, file, issue, editable, drafts: drafts.sort(), errors, record: rec(n), progress: pipeline(drafts, { issueExists: editable }) };
}

// Full check, including "every source was opened": the same command CI runs.
async function fullCheck(file) {
  const r = await node('scripts/validate.mjs', [file]);
  return { ok: r.code === 0, errors: r.out.split('\n').filter((l) => l.startsWith('  - ')).map((l) => l.slice(4)), out: r.out.trim() };
}

// ---------------------------------------------------------------- Buttondown
async function buttondown({ method, path, body }) {
  if (!env.BUTTONDOWN_API_KEY) throw new Error('BUTTONDOWN_API_KEY is not set (put it in .env)');
  const r = await fetch(`https://api.buttondown.com${path}`, {
    method, headers: { Authorization: `Token ${env.BUTTONDOWN_API_KEY}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Buttondown ${method} ${path.split('?')[0]}: HTTP ${r.status} ${text.slice(0, 240)}`);
  try { return JSON.parse(text); } catch { return {}; }
}
let subCount = { at: 0, value: null, error: null };
async function subscribers() {
  if (!env.BUTTONDOWN_API_KEY) return null;
  if (Date.now() - subCount.at < 5 * 60_000) return subCount;
  try { const r = await buttondown(bd.countSubscribers()); subCount = { at: Date.now(), value: r.count ?? r.results?.length ?? 0, error: null }; }
  catch (e) { subCount = { at: Date.now(), value: null, error: e.message }; }
  return subCount;
}
// Create the Buttondown draft, or bring the existing one up to date with the current text.
async function syncDraft(issue, log) {
  const r = rec(issue.number);
  const subject = emailSubject(issue), body = renderEmail(issue, cfg);
  if (r.buttondown_id) {
    await buttondown(bd.updateDraft(r.buttondown_id, subject, body));
    log(`Updated Buttondown draft ${r.buttondown_id}`);
  } else {
    const e = await buttondown(bd.createDraft(subject, body));
    r.buttondown_id = e.id; await saveState();
    log(`Created Buttondown draft ${e.id}`);
  }
  return r.buttondown_id;
}

// ---------------------------------------------------------------- Actions
async function actCollect() {
  if (running('collect')) return running('collect');
  return startJob({ kind: 'collect', label: 'Collector', work: async (log) => (await node('scripts/collect.mjs', [], { onLine: log })).code === 0 });
}

async function actNewsroom(n, why = 'started by hand') {
  if (running('newsroom')) throw new Error('The newsroom is already running.');
  const { branch, dirty } = await repoStatus();
  if (branch !== 'main' || dirty.length) throw new Error(`The newsroom starts from a clean main branch. Now: branch ${branch}, ${dirty.length} changed file(s). Commit or merge first.`);
  return startJob({ kind: 'newsroom', label: `Newsroom: issue ${pad3(n)}`, issue: n, work: async (log) => {
    log({ kind: 'say', text: `Issue ${pad3(n)}, ${why}` });
    return claudeJob(`/new-issue ${n}`, NEWSROOM_TOOLS, log);
  } });
}

async function actRewrite(n, slug, note) {
  const N = pad3(n);
  const prompt = `You are revising PatzerNews issue ${N} because the human editor asked for it in Studio.
Use the writer subagent. Give it issues/${N}.json, the story with slug "${slug}", and this note from the editor:
"""${note}"""
The writer changes only that story, follows STYLE.md and CONTRACT.md, uses only facts and URLs from drafts/${N}/03-research-*.md, and saves issues/${N}.json.
Then run \`node scripts/validate.mjs issues/${N}.json\`. If it fails, send the errors to the writer once more.
Do not commit, push, merge or send anything. End with one line saying what changed.`;
  await appendFile(`drafts/${N}/09-human-edits.md`, `\n## ${nowIso()} · rewrite requested for ${slug}\n\n> ${note.replace(/\n/g, '\n> ')}\n`);
  return startJob({ kind: 'rewrite', label: `Rewrite: ${slug}`, issue: n, work: async (log) => {
    const ok = await claudeJob(prompt, REWRITE_TOOLS, log);
    rec(n).edited_at = nowIso(); await saveState();
    return ok;
  } });
}

async function actSave(n, form) {
  const N = pad3(n), file = `issues/${N}.json`;
  const issue = await readJson(file, null);
  if (!issue) throw new Error(`${file} is not in this checkout`);
  const { issue: next, changes } = applyEdits(issue, form);
  if (!changes.length) return 0;
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`);
  const log = changes.map((c) => `- **${c.path}**\n  - before: ${c.before.replace(/\n/g, ' ')}\n  - after: ${c.after.replace(/\n/g, ' ')}`).join('\n');
  await mkdir(`drafts/${N}`, { recursive: true });
  await appendFile(`drafts/${N}/09-human-edits.md`, `${existsSync(`drafts/${N}/09-human-edits.md`) ? '' : `# Human edits to issue ${N}\n\nWhat the editor changed in Studio. The writer reads these to learn the house rules.\n`}\n## ${nowIso()}\n\n${log}\n`);
  rec(n).edited_at = nowIso(); await saveState();
  return changes.length;
}

async function actLinks(n) {
  return startJob({ kind: 'links', label: `Link check: issue ${pad3(n)}`, issue: n, work: async (log) => {
    const r = await node('scripts/check-links.mjs', [`issues/${pad3(n)}.json`], { onLine: log });
    rec(n).links = { ok: r.code === 0, at: nowIso(), summary: r.out.trim().split('\n').at(-1) }; await saveState();
    return r.code === 0;
  } });
}

async function actTest(n) {
  return startJob({ kind: 'test', label: `Test email: issue ${pad3(n)}`, issue: n, work: async (log) => {
    const to = env.STUDIO_TEST_EMAIL;
    if (!to) throw new Error('STUDIO_TEST_EMAIL is not set (put your own address in .env)');
    const issue = await readJson(`issues/${pad3(n)}.json`, null);
    const chk = await fullCheck(`issues/${pad3(n)}.json`);
    if (!chk.ok) { chk.errors.forEach((e) => log({ kind: 'error', text: e })); throw new Error('Fix the code checks before sending a test'); }
    const id = await syncDraft(issue, log);
    await buttondown(bd.sendTest(id, to));
    rec(n).test = { at: nowIso(), to }; await saveState();
    log({ kind: 'done', text: `Test sent to ${to}. Check it in your inbox before approving.` });
    return true;
  } });
}

// Approve: the only way out. Re-checks everything at the moment of the click.
async function actApprove(n, confirm) {
  const N = pad3(n), file = `issues/${N}.json`;
  const issue = await readJson(file, null);
  if (!issue) throw new Error(`${file} is not in this checkout`);
  const chk = await fullCheck(file);
  const gate = sendGate({ issue, record: rec(n), errors: chk.errors, practiceMode: PRACTICE, confirm, approveBy: APPROVE_BY });
  if (!gate.ok) throw new Error(`Not approved: ${gate.reasons.join('; ')}`);
  return startJob({ kind: 'approve', label: `Approve: issue ${N} (${gate.mode})`, issue: n, work: async (log) => {
    // 1. Put the approved text on GitHub, then publish it on the website by merging its PR.
    const { branch, dirty } = await repoStatus();
    const mine = dirty.filter((l) => l.includes(`issues/${N}.json`) || l.includes(`drafts/${N}/`));
    if (mine.length) {
      if (branch !== `issue-${N}`) throw new Error(`Edits to issue ${N} are on branch ${branch}, not issue-${N}`);
      await git('add', file, `drafts/${N}`);
      const c = await run('git', ['commit', '-m', `Issue #${n}: editor's changes in Studio`]); log(c.out.trim().split('\n')[0]);
      const p = await run('git', ['push', 'origin', `issue-${N}`]); if (p.code) throw new Error(`push failed: ${p.out}`);
      log('Pushed the edits');
    }
    const pr = await prFor(n);
    if (pr?.state === 'OPEN') {
      log(`Merging PR #${pr.number} (the website deploys from main)`);
      const m = await run('gh', ['pr', 'merge', String(pr.number), '--merge']);
      if (m.code) throw new Error(`merge failed: ${m.out.trim()}`);
      log({ kind: 'done', text: `Merged ${pr.url}` });
    } else log(pr ? `PR #${pr.number} is ${pr.state}` : 'No open PR for this issue: the website already has it or it was never pushed');
    rec(n).approved_at = nowIso(); rec(n).mode = gate.mode; await saveState();
    // 2. Email.
    if (gate.mode === 'practice') {
      log({ kind: 'done', text: 'Practice: nothing sent to subscribers. Your test email was the send.' });
      return true;
    }
    const id = await syncDraft(issue, log);
    await buttondown(bd.sendToList(id));
    rec(n).sent_at = nowIso(); await saveState();
    log({ kind: 'done', text: 'Sent to the list through Buttondown.' });
    return true;
  } });
}

async function actBuild() {
  return startJob({ kind: 'build', label: 'Build the website', work: async (log) => (await node('scripts/build.mjs', [], { onLine: log })).code === 0 });
}

// ---------------------------------------------------------------- Scheduler (lecture slide 23)
async function tick() {
  try {
    const slot = dueNow(scfg.schedule, new Date(), state.schedule.last_slot);
    if (!slot) return;
    state.schedule.last_slot = slot.issueDate;
    const n = await nextIssueNumber();
    try {
      await actNewsroom(n, `scheduled for ${slot.issueDate}`);
      state.schedule.last_result = `started issue ${pad3(n)} at ${new Date().toLocaleString('en-GB')}`;
    } catch (e) { state.schedule.last_result = `skipped ${slot.issueDate}: ${e.message.split('. ')[0]}`; }
    await saveState();
  } catch (e) { console.error('scheduler:', e.message); }
}
setInterval(tick, 60_000);

// ---------------------------------------------------------------- Pages
const VS = '︎';
const two = (x) => String(x).padStart(2, '0');
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const STATE_LABEL = { ready: 'Ready for review', 'needs-fixes': 'Needs fixes', approved: 'Published', sent: 'Sent', expired: 'Expired', discarded: 'Thrown away', drafting: 'In the newsroom' };

function shell(title, body, { active = '', flash = '' } = {}) {
  const slot = scfg.schedule?.first_issue_date ? nextSlot(scfg.schedule) : null;
  const nav = [['/', 'Newsroom'], ['/pool', 'Story pool'], ['/site/index.html', 'Website']].map(([h, l]) => `<a href="${h}"${active === h ? ' aria-current="page"' : ''}>${l}</a>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${esc(title)} · Studio</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' fill='%231e4a38'/><rect width='8' height='8' fill='%23f5f0e6'/><rect x='8' y='8' width='8' height='8' fill='%23f5f0e6'/></svg>">
<link rel="stylesheet" href="/assets/style.css"><link rel="stylesheet" href="/assets/studio.css"></head>
<body class="studio"><a class="skip" href="#main">Skip to content</a>
<header class="masthead st-mast"><div class="wrap">
  <div class="mast-bar"><p class="mast-motto">Studio · local only · 127.0.0.1</p><nav aria-label="Studio">${nav}</nav></div>
  <div class="mast-flag st-flag"><a class="wordmark" href="/"><span class="wm-knight" aria-hidden="true">♞${VS}</span>Patzer<em>News</em></a><span class="st-badge">Studio</span></div>
  <p class="mast-dateline">${PRACTICE ? '<span class="st-practice">Practice mode: nothing reaches subscribers</span>' : '<span class="st-live">Live mode: approve sends to the list</span>'}${slot ? `<span>Next issue ${esc(fmtDate(slot.issueDate))}</span><span>Newsroom ${esc(when(slot.runAt.toISOString()))}</span>` : ''}</p>
</div></header>
<main id="main">${flash ? `<div class="wrap"><p class="st-flash" role="status">${flash}</p></div>` : ''}${body}</main>
<footer class="site-foot"><div class="wrap foot-grid"><p class="foot-brand"><span>Agents write, code checks, a human approves. Studio only runs on this computer.</span></p>
<p class="foot-links"><a href="${esc(cfg.site_url)}/">Live site</a><a href="https://github.com/MelisDerveni-Dev/patzernews/pulls">Pull requests</a></p></div></footer>
<script src="/assets/studio.js" defer></script></body></html>`;
}

const steps = (p) => `<span class="st-steps" title="${p.done} of ${p.total} newsroom steps">${p.steps.map((s) => `<span class="${s.done ? 'on' : ''}" title="${esc(s.label)}"></span>`).join('')}</span>`;
const tag = (st) => `<span class="st-tag st-${st}">${esc(STATE_LABEL[st] || st)}</span>`;
const btn = (action, label, { cls = '', fields = '', disabled = false, title = '' } = {}) =>
  `<form method="post" action="${action}" class="st-inline">${fields}<button class="st-btn ${cls}"${disabled ? ' disabled' : ''}${title ? ` title="${esc(title)}"` : ''}>${label}</button></form>`;

function feed(job, { live = false } = {}) {
  const items = job.lines.slice(-400).map((l) => `<li class="k-${esc(l.kind)}"><span class="t">${esc(l.t)}</span><span class="w">${esc(l.who || '')}</span><span class="x">${esc(l.text)}</span></li>`).join('');
  return `<ol class="st-feed"${live ? ` data-live="${esc(job.id)}"` : ''} aria-live="polite">${items || '<li class="k-say"><span class="t"></span><span class="w"></span><span class="x">Waiting for the first event…</span></li>'}</ol>`;
}

async function homePage(flash) {
  const nums = await listIssueNumbers();
  const issues = await Promise.all(nums.map(loadIssue));
  const rows = issues.map((x) => {
    const st = x.editable ? issueState(x.issue, x.record, { errors: x.errors, approveBy: APPROVE_BY }) : x.record.discarded_at ? 'discarded' : 'drafting';
    return `<li><a class="st-issue" href="/issue/${x.n}">
  <span class="no dark">${x.N}</span>
  <span class="st-i-main"><span class="st-i-sub">${esc(x.issue?.subject || 'Newsroom at work…')}</span>
  <span class="st-i-meta">${x.issue ? esc(fmtDate(x.issue.date)) : ''}${x.issue?.practice ? ' · practice' : ''}</span></span>
  ${steps(x.progress)}${tag(st)}</a></li>`;
  }).join('') || '<li class="st-empty">No issues yet. Start the newsroom on the right.</li>';

  const cur = running('newsroom') || running();
  const last = cur || (history[0] && (jobs.get(history[0].id) || await loadRun(history[0])));
  const recent = history.slice(0, 8).map((h) => `<tr><td><a href="/run/${esc(h.id)}">${esc(h.label)}</a></td><td class="m">${esc(when(h.started))}</td><td><span class="st-tag st-${h.status === 'ok' ? 'approved' : 'needs-fixes'}">${h.status === 'ok' ? 'OK' : 'Failed'}</span></td></tr>`).join('');

  const pool = await latestPool();
  const subs = await subscribers();
  const slot = scfg.schedule?.first_issue_date ? nextSlot(scfg.schedule) : null;
  const n = await nextIssueNumber();
  const card = (label, inner) => `<section class="st-card"><p class="sub-kicker">${label}</p>${inner}</section>`;

  return shell('Newsroom', `<div class="wrap st-grid">
<div class="st-main">
  <h1 class="st-h1">Newsroom</h1>
  <h2 class="section-label st-label">Issues</h2>
  <ol class="st-issues">${rows}</ol>
  <h2 class="section-label st-label">${cur ? 'Live: ' + esc(cur.label) : 'Newsroom activity'}</h2>
  ${last ? `${cur ? '' : `<p class="st-note">Last run: <a href="/run/${esc(last.id)}">${esc(last.label)}</a>, ${esc(when(last.started))}</p>`}${feed(last, { live: Boolean(cur) })}` : '<p class="st-note">Nothing has run yet.</p>'}
  ${recent ? `<table class="standings st-runs"><caption>Recent runs</caption><tbody>${recent}</tbody></table>` : ''}
</div>
<aside class="st-rail">
  ${card('Start the newsroom', `<form method="post" action="/actions/newsroom" class="st-form"><label for="n">Issue number</label><div class="row"><input id="n" name="n" type="number" min="1" value="${n}"><button class="st-btn"${running('newsroom') ? ' disabled' : ''}>Run</button></div>
  <p class="fine">Runs <code>/new-issue</code> with Claude Code: scout, editor, researchers, writer, critic, test reader, fact-checker, voice editor, then the code checks and a pull request. About 30–60 minutes.</p></form>`)}
  ${card('Schedule', slot ? `<dl class="st-dl"><dt>Next issue</dt><dd>${esc(fmtDate(slot.issueDate))}</dd><dt>Newsroom starts</dt><dd>${esc(when(slot.runAt.toISOString()))}${state.schedule.last_slot === slot.issueDate ? ' (done)' : ''}</dd><dt>Approve by</dt><dd>${esc(when(slot.approveBy.toISOString()))}</dd><dt>Status</dt><dd>${scfg.schedule.enabled ? 'On, while Studio is open' : 'Off'}</dd>${state.schedule.last_result ? `<dt>Last</dt><dd>${esc(state.schedule.last_result.split('. ')[0])}</dd>` : ''}</dl>
  <p class="fine">Every ${scfg.schedule.every_days} days. A draft nobody approves by the deadline is thrown away. Change it in <code>studio.config.json</code>.</p>` : '<p class="fine">No schedule in studio.config.json.</p>')}
  ${card('Story pool', `${pool ? `<p class="st-big">${pool.tournaments.length}<small> elite events</small> · ${pool.news.length}<small> news items</small></p><p class="fine">Collected ${esc(when(pool.collected_at))}. <a href="/pool">Open the pool</a></p>` : '<p class="fine">No pool yet.</p>'}
  ${btn('/actions/collect', 'Run the collector', { cls: 'ghost', disabled: Boolean(running('collect')) })}`)}
  ${card('Mailing list', `<dl class="st-dl"><dt>Buttondown</dt><dd>${env.BUTTONDOWN_API_KEY ? 'API key set' : '<span class="st-warn">No API key in .env</span>'}</dd>
  <dt>Subscribers</dt><dd>${subs ? (subs.value ?? `<span class="st-warn">${esc(subs.error)}</span>`) : '–'}</dd>
  <dt>Test address</dt><dd>${env.STUDIO_TEST_EMAIL ? esc(env.STUDIO_TEST_EMAIL) : '<span class="st-warn">STUDIO_TEST_EMAIL not set</span>'}</dd>
  <dt>Sign-up form</dt><dd>${cfg.buttondown_username ? 'On the website' : '<span class="st-warn">Off until buttondown_username is set</span>'}</dd></dl>`)}
  ${card('Website', `<p class="fine">Studio builds the site from the issues in this checkout. GitHub publishes it when an issue is merged.</p>${btn('/actions/build', 'Build the site', { cls: 'ghost' })} <a class="st-link" href="/site/index.html">Preview the build</a>`)}
</aside></div>`, { active: '/', flash });
}

async function loadRun(h) {
  const lines = (await readFile(`.studio/runs/${h.id}.jsonl`, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { ...h, lines };
}

async function latestPool() {
  const files = (await readdir('data/pool').catch(() => [])).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  return files.length ? readJson(`data/pool/${files.at(-1)}`, null) : null;
}

const LIMITS = { subject: [10, 70, 'chars'], preheader: [10, 110, 'chars'], intro: [10, 60, 'words'], headline: [10, 90, 'chars'], body: [40, 130, 'words'], why: [10, 45, 'words'], title: [5, 80, 'chars'], text: [20, 80, 'words'], hwhy: [5, 30, 'words'] };
function field(path, value, label, kind, rows = 2) {
  const [min, max, unit] = LIMITS[kind];
  const big = unit === 'words' && max > 45;
  return `<label class="st-field"><span class="st-fl">${esc(label)}<span class="st-count" data-min="${min}" data-max="${max}" data-unit="${unit}"></span></span>
<textarea name="${esc(path)}" rows="${big ? 7 : rows}">${esc(value)}</textarea></label>`;
}

async function issuePage(n, flash) {
  const x = await loadIssue(n);
  if (!x.issue) {
    const job = running('newsroom');
    return shell(`Issue ${x.N}`, `<div class="wrap st-narrow"><p class="kicker">No. ${x.N}</p><h1 class="st-h1">The newsroom is working on this issue</h1>
${steps(x.progress)}<ul class="st-handins">${x.drafts.map((f) => `<li><a href="/file/${x.N}/${esc(f)}">${esc(f)}</a></li>`).join('')}</ul>${job ? feed(job, { live: true }) : ''}</div>`, { flash });
  }
  const { issue, record } = x;
  const chk = x.editable ? await fullCheck(x.file) : { ok: !x.errors.length, errors: x.errors };
  const st = x.editable ? issueState(issue, record, { errors: chk.errors, approveBy: APPROVE_BY }) : 'drafting';
  // Readiness ignores the typed confirmation: that is checked when the button is pressed.
  const gate = sendGate({ issue, record, errors: chk.errors, practiceMode: PRACTICE, confirm: 'SEND TO LIST', approveBy: APPROVE_BY });
  const pr = x.editable ? await prFor(n) : null;
  const after = (t) => t && (!record.edited_at || t >= record.edited_at);
  const check = (ok, label, detail, action) => `<li class="${ok ? 'ok' : 'todo'}"><span class="st-mark" aria-hidden="true">${ok ? '✓' : '·'}</span><span class="st-cl">${label}<small>${detail}</small></span>${action || ''}</li>`;
  const ro = !x.editable || ['sent', 'discarded', 'approved'].includes(st);

  const gatePanel = `<section class="st-card st-gate" aria-labelledby="gate-h"><p class="sub-kicker" id="gate-h">Approval</p>
<ol class="st-checks">
${check(chk.ok, 'Code checks', chk.ok ? 'Shape, voice, audience, sources: all pass' : `${chk.errors.length} problem(s), listed below`)}
${check(record.links?.ok && after(record.links.at), 'Link check', record.links ? `${esc(record.links.summary || '')} · ${esc(when(record.links.at))}${after(record.links.at) ? '' : ' · before your last edit'}` : 'Not run yet', ro ? '' : btn(`/issue/${n}/links`, 'Run', { cls: 'ghost small' }))}
${check(after(record.test?.at), 'Test email to yourself', record.test ? `${esc(record.test.to)} · ${esc(when(record.test.at))}${after(record.test.at) ? '' : ' · before your last edit'}` : 'Not sent yet', ro ? '' : btn(`/issue/${n}/test`, 'Send', { cls: 'ghost small', disabled: !chk.ok }))}
${check(['approved', 'sent'].includes(st), 'Approve', record.approved_at ? `${esc(when(record.approved_at))} · ${esc(record.mode)}` : gate.mode === 'practice' ? 'Practice: merges the PR, sends nothing to the list' : 'Merges the PR and sends to every subscriber')}
</ol>
${ro || ['approved'].includes(st) ? '' : `<form method="post" action="/issue/${n}/approve" class="st-form st-approve">
${gate.mode === 'list' ? '<label for="confirm">Type <strong>SEND TO LIST</strong> to confirm</label><input id="confirm" name="confirm" autocomplete="off" required>' : ''}
<button class="st-btn"${gate.ok ? '' : ' disabled'}>${gate.mode === 'practice' ? 'Approve (practice)' : 'Approve and send'}</button>
${gate.ok ? '' : `<p class="fine st-reasons">${gate.reasons.map(esc).join(' · ')}</p>`}</form>
${btn(`/issue/${n}/discard`, 'Throw this draft away', { cls: 'quiet' })}`}
${pr ? `<p class="fine">Pull request <a href="${esc(pr.url)}">#${pr.number}</a> · ${esc(pr.state.toLowerCase())}</p>` : ''}
</section>`;

  const storyForms = issue.stories.map((s, i) => `<fieldset class="st-story"><legend><span class="no ${i % 2 ? 'light' : 'dark'}">${two(i + 1)}</span>${esc(s.tournament)}</legend>
${field(`stories.${i}.headline`, s.headline, 'Headline', 'headline')}
${field(`stories.${i}.body`, s.body, 'Body', 'body')}
${field(`stories.${i}.why`, s.why, 'Why it matters', 'why', 3)}
<p class="fine">Sources: ${s.sources.map((u) => `<a href="${esc(u)}">${esc(new URL(u).hostname.replace(/^www\./, ''))}</a>`).join(' · ')}</p>
</fieldset>`).join('');

  const rewrite = ro ? '' : `<section class="st-card"><p class="sub-kicker">Ask for a rewrite</p><form method="post" action="/issue/${n}/rewrite" class="st-form">
<label for="slug">Story</label><select id="slug" name="slug">${issue.stories.map((s) => `<option value="${esc(s.slug)}">${esc(s.headline)}</option>`).join('')}</select>
<label for="note">What is weak</label><textarea id="note" name="note" rows="3" required placeholder="e.g. Lead with the result, not the venue."></textarea>
<button class="st-btn ghost"${running('rewrite') ? ' disabled' : ''}>Send to the writer</button><p class="fine">The writer agent rewrites that story from the research notes, then the checks run again.</p></form></section>`;

  return shell(`Issue ${x.N}`, `<div class="wrap st-issuehead">
  <p class="kicker"><span class="no dark">${x.N}</span>${esc(fmtDate(issue.date))}${issue.practice ? ' · practice issue' : ''} ${tag(st)}</p>
  <h1 class="st-h1">${esc(issue.subject)}</h1>
  ${steps(x.progress)}
</div>
<div class="wrap st-review">
  <div class="st-edit">
    ${chk.ok ? '' : `<div class="st-errors" role="alert"><p class="sub-kicker">Code checks</p><ul>${chk.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`}
    <form method="post" action="/issue/${n}/save" class="st-form st-editor">
    <fieldset${ro ? ' disabled' : ''}><legend class="vh">Edit the issue</legend>
    <div class="st-story st-top">${field('subject', issue.subject, 'Subject line', 'subject', 1)}${field('preheader', issue.preheader, 'Preheader (inbox preview)', 'preheader')}${field('intro', issue.intro, 'Intro', 'intro', 4)}</div>
    ${storyForms}
    <fieldset class="st-story"><legend><span class="no glyph">♘${VS}</span>Move to remember</legend>${field('move.title', issue.move.title, 'Title', 'title', 1)}${field('move.text', issue.move.text, 'Text', 'text', 5)}</fieldset>
    <fieldset class="st-story"><legend><span class="no light">→</span>On the horizon</legend>${issue.horizon.map((h, i) => field(`horizon.${i}.why`, h.why, h.name, 'hwhy')).join('')}</fieldset>
    ${ro ? '' : '<div class="st-savebar"><button class="st-btn">Save and check</button><span class="fine">Saving re-runs the code checks. A link check and a test email are needed again after any edit.</span></div>'}
    </fieldset></form>
    ${x.editable ? '' : '<p class="st-note">This is the newsroom\'s draft. It becomes editable when the pipeline writes <code>issues/' + x.N + '.json</code>.</p>'}
  </div>
  <aside class="st-side">
    ${gatePanel}
    <section class="st-card st-preview"><p class="sub-kicker">Preview</p><nav class="st-tabs"><a href="/preview/${n}" target="pv">Web page</a><a href="/preview/${n}/email" target="pv">Email</a><a href="/preview/${n}" target="_blank">Open ↗</a></nav>
    <iframe name="pv" src="/preview/${n}/email" title="Preview of issue ${x.N}"></iframe></section>
    ${rewrite}
    <section class="st-card"><p class="sub-kicker">Newsroom hand-ins</p><ul class="st-handins">${x.drafts.map((f) => `<li><a href="/file/${x.N}/${esc(f)}">${esc(f)}</a></li>`).join('') || '<li>None</li>'}</ul></section>
  </aside>
</div>`, { flash });
}

function emailPreview(issue) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><link rel="stylesheet" href="/assets/style.css"><link rel="stylesheet" href="/assets/studio.css"></head>
<body class="st-mail"><div class="st-inbox"><p><span>From</span>PatzerNews</p><p><span>Subject</span><strong>${esc(emailSubject(issue))}</strong></p><p><span>Preview</span>${esc(issue.preheader)}</p></div>
<article class="st-mailbody">${mdToHtml(renderEmail(issue, cfg))}</article></body></html>`;
}

async function poolPage() {
  const pool = await latestPool();
  if (!pool) return shell('Story pool', '<div class="wrap"><h1 class="st-h1">Story pool</h1><p>No pool yet. Run the collector.</p></div>', { active: '/pool' });
  const t = pool.tournaments.map((e) => `<tr><th scope="row"><a href="${esc(e.url)}">${esc(e.name)}</a><small>${esc([e.format, e.timeControl, e.location].filter(Boolean).join(' · '))}</small></th><td>${esc(e.status)}</td><td class="pts">t${esc(e.tier)}</td><td class="m">${esc(e.start || '')}${e.end ? ` → ${esc(e.end)}` : ''}</td><td>${e.standings?.[0] ? `${esc(e.standings[0].player)} <span class="m">${esc(e.standings[0].score)}/${esc(e.standings[0].games)}</span>` : esc(e.error ? 'no games yet' : '')}</td></tr>`).join('');
  const news = pool.news.slice(0, 120).map((i) => `<li><span class="when">${esc((i.date || '').slice(0, 10))}</span><span class="what"><a href="${esc(i.link)}">${esc(i.title)}</a><span class="hwhy">${esc(i.source)}</span></span></li>`).join('');
  return shell('Story pool', `<div class="wrap"><h1 class="st-h1">Story pool</h1><p class="st-note">Collected by code at ${esc(when(pool.collected_at))}, last ${esc(pool.window_days)} days. Only links in a pool (or opened by an agent) may be cited.</p>
${btn('/actions/collect', 'Run the collector again', { cls: 'ghost', disabled: Boolean(running('collect')) })}
<table class="standings st-pool"><caption>Elite events (Lichess broadcasts, tier 4+)</caption><thead><tr><th scope="col">Event</th><th scope="col">Status</th><th scope="col" class="pts">Tier</th><th scope="col">Dates</th><th scope="col">Leader</th></tr></thead><tbody>${t}</tbody></table>
<section class="horizon st-news"><h2 class="section-label">News feeds</h2><ul>${news}</ul></section></div>`, { active: '/pool' });
}

// ---------------------------------------------------------------- HTTP
const SESSIONS = new Set();
let loginToken = randomBytes(24).toString('hex');
const loginExpires = Date.now() + 30 * 60_000;
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]));
const authed = (req) => SESSIONS.has(cookies(req).st_session);
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.html': 'text/html; charset=utf-8', '.xml': 'application/xml', '.json': 'application/json; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
async function sendFile(res, base, rel) {
  const p = normalize(join(base, rel));
  if (!p.startsWith(normalize(base) + sep) && p !== normalize(base)) return notFound(res);
  try { const s = await stat(p); if (!s.isFile()) return notFound(res); } catch { return notFound(res); }
  res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(await readFile(p));
}
const html = (res, body, code = 200) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN' }); res.end(body); };
const notFound = (res) => html(res, shell('Not found', '<div class="wrap"><h1 class="st-h1">That square is empty.</h1></div>'), 404);
const back = (res, to, msg) => { res.writeHead(303, { Location: `${to}${msg ? `${to.includes('?') ? '&' : '?'}m=${encodeURIComponent(msg)}` : ''}` }); res.end(); };
async function form(req) {
  let b = ''; for await (const c of req) { b += c; if (b.length > 1e6) throw new Error('too large'); }
  return Object.fromEntries(new URLSearchParams(b));
}

const server = http.createServer(async (req, res) => {
  try {
    // Only this computer: refuse other Host names (DNS rebinding) and cross-site posts.
    if (!HOSTS.has(req.headers.host || '')) { res.writeHead(421); res.end('wrong host'); return; }
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = url.pathname;
    if (p.startsWith('/assets/fonts/')) return sendFile(res, join(ROOT, 'pages', 'fonts'), p.slice('/assets/fonts/'.length));
    if (p === '/assets/style.css') return sendFile(res, join(ROOT, 'pages'), 'style.css');
    if (p === '/assets/studio.css' || p === '/assets/studio.js') return sendFile(res, join(ROOT, 'pages', 'studio'), p.slice(8));
    // Previews link to the site's other pages through /assets/: serve them from the last build.
    if (p.startsWith('/assets/') && authed(req)) return sendFile(res, join(ROOT, 'site'), decodeURIComponent(p.slice(8)) || 'index.html');

    if (p === '/login') {
      const t = url.searchParams.get('token') || '';
      if (loginToken && Date.now() < loginExpires && same(t, loginToken)) {
        const sid = randomBytes(32).toString('hex'); SESSIONS.add(sid); loginToken = null; // one use only
        res.writeHead(303, { 'Set-Cookie': `st_session=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`, Location: '/' }); res.end(); return;
      }
      return html(res, shell('Sign in', `<div class="wrap st-narrow"><h1 class="st-h1">Sign in</h1><p>Use the one-time link printed in the terminal where you ran <code>npm run studio</code>. Restart Studio for a new link.</p></div>`), 401);
    }
    if (!authed(req)) { res.writeHead(303, { Location: '/login' }); res.end(); return; }

    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && !HOSTS.has(origin.replace(/^https?:\/\//, ''))) { res.writeHead(403); res.end('cross-site'); return; }
      const f = await form(req);
      let m;
      try {
        if (p === '/actions/collect') { const j = await actCollect(); return back(res, `/run/${j.id}`); }
        if (p === '/actions/build') { const j = await actBuild(); return back(res, `/run/${j.id}`); }
        if (p === '/actions/newsroom') { const j = await actNewsroom(Number(f.n)); return back(res, `/run/${j.id}`); }
        if ((m = p.match(/^\/issue\/(\d+)\/(save|links|test|approve|rewrite|discard)$/))) {
          const n = Number(m[1]);
          // A published, sent or thrown-away issue is closed: the page hides its buttons, and this enforces it.
          const r = rec(n);
          if (r.sent_at || r.approved_at || r.discarded_at) throw new Error(`Issue ${pad3(n)} is closed (${r.sent_at ? 'sent' : r.approved_at ? 'published' : 'thrown away'}). Start a new issue instead.`);
          if (m[2] === 'save') { const c = await actSave(n, f); return back(res, `/issue/${n}`, c ? `Saved ${c} change(s). Checks ran again.` : 'Nothing changed.'); }
          if (m[2] === 'links') { const j = await actLinks(n); return back(res, `/run/${j.id}`); }
          if (m[2] === 'test') { const j = await actTest(n); return back(res, `/run/${j.id}`); }
          if (m[2] === 'approve') { const j = await actApprove(n, f.confirm || ''); return back(res, `/run/${j.id}`); }
          if (m[2] === 'rewrite') { const j = await actRewrite(n, f.slug, String(f.note || '').trim()); return back(res, `/run/${j.id}`); }
          if (m[2] === 'discard') { rec(n).discarded_at = nowIso(); await saveState(); return back(res, `/issue/${n}`, 'Draft thrown away. It will not be sent.'); }
        }
      } catch (e) { return back(res, req.headers.referer ? new URL(req.headers.referer).pathname : '/', e.message); }
      return notFound(res);
    }

    const flash = esc(url.searchParams.get('m') || '');
    if (p === '/') return html(res, await homePage(flash));
    if (p === '/pool') return html(res, await poolPage());
    let m;
    if ((m = p.match(/^\/issue\/(\d+)$/))) return html(res, await issuePage(Number(m[1]), flash));
    if ((m = p.match(/^\/preview\/(\d+)(\/email)?$/))) {
      const x = await loadIssue(Number(m[1]));
      if (!x.issue) return notFound(res);
      return html(res, m[2] ? emailPreview(x.issue) : renderIssue(x.issue, { ...cfg, base: '/assets/' }));
    }
    if ((m = p.match(/^\/file\/(\d{3})\/([\w.-]+)$/))) {
      const body = await readFile(join('drafts', m[1], m[2]), 'utf8').catch(() => null);
      if (body === null) return notFound(res);
      return html(res, shell(m[2], `<div class="wrap"><p class="kicker"><a href="/issue/${Number(m[1])}">Issue ${m[1]}</a></p><h1 class="st-h1">${esc(m[2])}</h1><pre class="st-pre">${esc(body)}</pre></div>`));
    }
    if ((m = p.match(/^\/run\/([\w-]+)$/))) {
      const job = jobs.get(m[1]) || (history.find((h) => h.id === m[1]) && await loadRun(history.find((h) => h.id === m[1])));
      if (!job) return notFound(res);
      const live = job.status === 'running';
      return html(res, shell(job.label, `<div class="wrap st-narrow"><p class="kicker">${live ? 'Running' : job.status === 'ok' ? 'Finished' : 'Failed'} · started ${esc(when(job.started))}</p><h1 class="st-h1">${esc(job.label)}</h1>
${feed(job, { live })}<p>${job.issue ? `<a class="st-btn ghost" href="/issue/${job.issue}">Back to issue ${pad3(job.issue)}</a> ` : ''}<a class="st-link" href="/">Newsroom</a></p></div>`, { flash }));
    }
    if ((m = p.match(/^\/events\/([\w-]+)$/))) {
      const job = jobs.get(m[1]);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      if (!job || job.status !== 'running') { res.end('event: end\ndata: {}\n\n'); return; }
      if (!clients.has(job.id)) clients.set(job.id, new Set());
      clients.get(job.id).add(res);
      req.on('close', () => clients.get(job.id)?.delete(res));
      return;
    }
    if (p.startsWith('/site/')) return sendFile(res, join(ROOT, 'site'), decodeURIComponent(p.slice(6)) || 'index.html');
    return notFound(res);
  } catch (e) {
    console.error(e);
    html(res, shell('Error', `<div class="wrap"><h1 class="st-h1">Something broke</h1><pre class="st-pre">${esc(e.stack || e.message)}</pre></div>`), 500);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\nPatzerNews Studio is running on this computer only.`);
  console.log(`Sign in (one-time link, valid 30 minutes):\n\n  http://127.0.0.1:${PORT}/login?token=${loginToken}\n`);
  console.log(`Practice mode: ${PRACTICE ? 'ON (nothing reaches subscribers)' : 'OFF (approve sends to the list)'}`);
  console.log(`Claude Code: ${CLAUDE}`);
  if (process.argv.includes('--open')) spawn(process.platform === 'win32' ? 'cmd' : 'open', process.platform === 'win32' ? ['/c', 'start', '', `http://127.0.0.1:${PORT}/login?token=${loginToken}`] : [`http://127.0.0.1:${PORT}/login?token=${loginToken}`], { detached: true, stdio: 'ignore' }).unref();
  tick();
});
