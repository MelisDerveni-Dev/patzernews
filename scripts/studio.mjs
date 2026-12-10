// PatzerNews Studio: the local control panel (lecture slide 11).
// It runs the newsroom and the collector, keeps the schedule, shows what the agents are doing,
// lets a person edit, preview, test and approve an issue, builds the website and sends the email.
//
// Usage: npm run studio            (opens http://127.0.0.1:4321 in your browser)
//
// Safety, in code rather than in a prompt:
//  - It listens on 127.0.0.1 only, answers only to localhost, and refuses posts from other sites.
//  - Approve is the only route to subscribers, and src/studio-lib.mjs sendGate() decides if it may.
//  - Practice mode is set in studio.config.json by hand; Studio can read it but has no switch for it.
//  - Agents it starts may not merge, force-push or send email (their tool list leaves those out).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, readdir, mkdir, appendFile, stat, rm } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderIssue, renderEmail, esc, fmtDate } from '../src/render.mjs';
import { validateIssue } from '../src/validate.mjs';
import { conversation, stepsFromRun, stepsFromMessages, ago } from '../src/studio-conversation.mjs';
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
  // data/fetched.log is appended by the WebFetch hook on every fetch; it travels with the next issue branch.
  const dirty = (await git('status', '--porcelain')).split('\n').filter((l) => l && !l.endsWith('data/fetched.log'));
  return { branch, dirty };
}
// Studio moves between branches itself, so the editor never touches git: main for the newsroom,
// issue-NNN for reviewing a draft. data/fetched.log is append-only, so its lines from both sides are kept.
const LOG = 'data/fetched.log';
async function switchTo(target, { pull = false, fromJob = false } = {}) {
  const busy = fromJob ? null : ['newsroom', 'rewrite', 'approve'].map(running).find(Boolean);
  if (busy) throw new Error(`Wait for "${busy.label}" to finish first.`);
  const { branch, dirty } = await repoStatus();
  if (branch === target && !pull) return;
  if (branch !== target && dirty.length) throw new Error(`Branch ${branch} has unsaved changes in ${dirty.length} file(s) (${dirty.map((l) => l.slice(3)).join(', ')}). Approve or throw away that draft first.`);
  const mine = await readFile(LOG, 'utf8').catch(() => '');
  await run('git', ['checkout', '--', LOG]);
  await run('git', ['fetch', '--quiet', 'origin']);
  if (branch !== target) {
    const s = await run('git', ['switch', target]);
    if (s.code) { await writeFile(LOG, mine); throw new Error(`git switch ${target} failed: ${s.out.trim()}`); }
  }
  if (pull) await run('git', ['pull', '--ff-only', '--quiet']);
  const now = await readFile(LOG, 'utf8').catch(() => '');
  const have = new Set(now.split('\n'));
  const extra = mine.split('\n').filter((l) => l && !have.has(l));
  if (extra.length) await writeFile(LOG, `${now.replace(/\n?$/, '\n')}${extra.join('\n')}\n`);
  prCache.clear();
}
async function issueBranchExists(n) {
  return (await git('branch', '-a', '--list', `issue-${pad3(n)}`, `origin/issue-${pad3(n)}`)).trim().length > 0;
}
// Before working on issue n: if its draft lives on issue-NNN and isn't on disk, switch there.
async function openIssue(n) {
  const { branch } = await repoStatus();
  if (branch === `issue-${pad3(n)}`) return;
  if (existsSync(`issues/${pad3(n)}.json`) && branch === 'main') return;
  if (await issueBranchExists(n)) await switchTo(`issue-${pad3(n)}`);
}
const prCache = new Map();
async function prFor(n) {
  const hit = prCache.get(n);
  if (hit && Date.now() - hit.at < 60_000) return hit.pr;
  const r = await run('gh', ['pr', 'view', `issue-${pad3(n)}`, '--json', 'number,state,url,title,mergedAt,createdAt']);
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
  for (const n of await remoteIssueNumbers()) nums.add(n);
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
  let issue = file ? await readJson(file, null) : null;
  let editable = file === `issues/${N}.json`;
  // A draft on another branch (issue-NNN): read it from git so lists show it; opening it switches there.
  if (!issue) {
    for (const ref of [`issue-${N}`, `origin/issue-${N}`]) {
      const r = await run('git', ['show', `${ref}:issues/${N}.json`]);
      if (r.code === 0) { try { issue = JSON.parse(r.out); editable = true; break; } catch {} }
    }
  }
  const errors = issue ? validateIssue(issue) : [];
  // An issue whose PR was merged on GitHub was approved there: count it, so it never shows as expired.
  if (editable && !rec(n).approved_at) {
    const pr = await prFor(n);
    if (pr?.state === 'MERGED') { Object.assign(rec(n), { approved_at: pr.mergedAt || nowIso(), mode: 'merged on GitHub' }); delete rec(n).discarded_at; await saveState(); }
    // When the draft became ready (its PR was opened): the approval clock starts here.
    else if (!rec(n).ready_at) { rec(n).ready_at = pr?.createdAt || nowIso(); await saveState(); }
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
  // The newsroom starts from the latest main; Studio switches there itself (refusing only over unsaved edits).
  await switchTo('main', { pull: true });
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
    if (pr?.state === 'OPEN') { await switchTo('main', { pull: true, fromJob: true }); log('Back on main, with the published issue'); }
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

// Delete a thrown-away draft completely, so issue numbers stay 1, 2, 3 with no gaps.
// Only a draft that was thrown away and never published can be deleted.
async function actDelete(n) {
  const N = pad3(n), r = rec(n);
  if (!r.discarded_at) throw new Error(`Throw issue ${N} away first; only thrown-away drafts can be deleted.`);
  if (r.approved_at || r.sent_at) throw new Error(`Issue ${N} was published; it cannot be deleted.`);
  const { branch } = await repoStatus();
  if (branch === `issue-${N}`) { await run('git', ['checkout', '--', `issues/${N}.json`, `drafts/${N}`]); await switchTo('main', { pull: true }); }
  if (!(await git('ls-files', `issues/${N}.json`))) await rm(`issues/${N}.json`, { force: true });
  if (!(await git('ls-files', `drafts/${N}`))) await rm(`drafts/${N}`, { recursive: true, force: true });
  const pr = await prFor(n);
  if (pr?.state === 'OPEN') await run('gh', ['pr', 'close', String(pr.number), '--comment', 'Thrown away and deleted in Studio.']);
  await run('git', ['branch', '-D', `issue-${N}`]);
  await run('git', ['push', 'origin', '--delete', `issue-${N}`]);
  await run('git', ['fetch', '--prune', '--quiet', 'origin']);
  delete state.issues[n]; prCache.clear(); await saveState();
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
// An app layout (sidebar + panel), not the newsletter's newspaper look: this is a tool for the editor.
const two = (x) => String(x).padStart(2, '0');
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const hhmm = (d) => (d ? new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
// Run-log times are "HH:MM:SS" (from today's run); file times are dates and get a weekday when not today.
const stepTime = (t) => {
  if (!t) return '';
  if (typeof t === 'string' && /^\d\d:\d\d/.test(t)) return t.slice(0, 5);
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString() ? hhmm(d) : `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${hhmm(d)}`;
};
const dur = (a, b) => { const m = Math.round((new Date(b || Date.now()) - new Date(a)) / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim(); };
const STATE_LABEL = { ready: 'Ready for review', 'needs-fixes': 'Needs fixes', approved: 'Published', sent: 'Sent', expired: 'Expired', discarded: 'Thrown away', drafting: 'In the newsroom' };
const BELL = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 1.8a4 4 0 0 0-4 4v2.4L2.8 10.6v.9h10.4v-.9L12 8.2V5.8a4 4 0 0 0-4-4Zm-1.6 11a1.6 1.6 0 0 0 3.2 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
let unread = 0;

const NAV = [
  ['Newsletter', [['/', 'Home'], ['/issues', 'Drafts and issues'], ['/activity', 'Newsroom activity']]],
  ['Research', [['/pool', 'Story pool'], ['/sources', 'Sources']]],
  ['Publishing', [['/site/index.html', 'Website preview'], ['/settings#mailing', 'Mailing list']]],
];

function shell(title, body, { active = '', flash = '' } = {}) {
  const nav = NAV.map(([g, items]) => `<p class="sb-group">${g}</p><nav aria-label="${g}">${items.map(([h, l]) => `<a href="${h}"${active === h ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · PatzerNews Studio</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' rx='3' fill='%231e4a38'/><rect x='3' y='3' width='5' height='5' fill='%23f5f0e6'/><rect x='8' y='8' width='5' height='5' fill='%23f5f0e6'/></svg>">
<script>try{const t=localStorage.getItem('st-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
<link rel="stylesheet" href="/assets/studio.css"></head>
<body><a class="skip" href="#main">Skip to content</a><div class="app">
<aside class="sb">
  <a class="brand" href="/"><span class="brand-k" aria-hidden="true">♞&#xFE0E;</span><span class="brand-w">Patzer<i>News</i></span><span class="brand-s">Studio</span></a>
  <a class="notif${active === '/notifications' ? ' on' : ''}" href="/notifications">${BELL}<span>Notifications</span>${unread ? `<span class="badge">${unread}</span>` : ''}</a>
  ${nav}
  <div class="sb-foot">
    <a class="mode ${PRACTICE ? '' : 'live'}" href="/settings#practice">${PRACTICE ? 'Practice mode' : 'Live mode'}</a>
    <a href="/settings"${active === '/settings' ? ' aria-current="page"' : ''}>Settings</a>
    <button type="button" class="sb-btn" data-theme-toggle>Dark</button>
  </div>
</aside>
<main class="main" id="main"><div class="panel">${flash ? `<p class="flash" role="status">${flash}</p>` : ''}${body}</div></main>
</div><script src="/assets/studio.js" defer></script></body></html>`;
}

const head = ({ crumb, href = '#', title, sub = '', actions = '' }) => `<header class="ph"><div class="ph-text">${crumb ? `<a class="crumb" href="${href}">${esc(crumb)}</a>` : ''}<h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${actions ? `<div class="ph-actions">${actions}</div>` : ''}</header>`;
const pill = (text, cls = '') => `<span class="pill ${cls}">${esc(text)}</span>`;
const statePill = (st) => pill(STATE_LABEL[st] || st, `s-${st}`);
const btn = (action, label, { cls = '', fields = '', disabled = false } = {}) =>
  `<form method="post" action="${action}" class="inline">${fields}<button class="btn ${cls}"${disabled ? ' disabled' : ''}>${label}</button></form>`;
const seg = (p) => `<span class="seg" title="${p.done} of ${p.total} newsroom steps">${p.steps.map((s) => `<i class="${s.done ? 'on' : ''}" title="${esc(s.label)}"></i>`).join('')}</span><span class="seg-n">${p.done}/${p.total}</span>`;
const card = (title, inner, { sub = '', id = '', cls = '' } = {}) => `<section class="card ${cls}"${id ? ` id="${id}"` : ''}>${title ? `<h2>${title}</h2>` : ''}${sub ? `<p class="card-sub">${sub}</p>` : ''}${inner}</section>`;
const dl = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const warn = (t) => `<span class="warn">${esc(t)}</span>`;

async function issuesWithState() {
  const list = await Promise.all((await listIssueNumbers()).map(loadIssue));
  return list.map((x) => ({ ...x, st: x.editable ? issueState(x.issue, x.record, { errors: x.errors, approveBy: APPROVE_BY }) : x.record.discarded_at ? 'discarded' : 'drafting' }));
}

function issueRows(list) {
  if (!list.length) return '<p class="empty">No issues yet. Start the newsroom to write the first one.</p>';
  return `<table class="tbl"><thead><tr><th>No.</th><th>Subject</th><th>Date</th><th>Newsroom</th><th>Checks</th><th>State</th><th><span class="vh">Open</span></th></tr></thead><tbody>
${list.map((x) => `<tr><td class="mono">${x.N}</td><td class="strong"><a href="/issue/${x.n}">${esc(x.issue?.subject || 'Newsroom at work…')}</a></td><td class="nowrap">${x.issue ? esc(fmtDate(x.issue.date)) : ''}</td><td class="nowrap">${seg(x.progress)}</td><td>${x.issue ? (x.errors.length ? pill(`${x.errors.length} failing`, 's-needs-fixes') : pill('Pass', 's-ok')) : ''}</td><td>${statePill(x.st)}</td><td class="nowrap right"><a href="/activity/${x.n}">Activity</a></td></tr>`).join('')}
</tbody></table>`;
}

async function homePage(flash) {
  const list = await issuesWithState();
  const latest = list[0];
  const pool = await latestPool();
  const subs = await subscribers();
  const slot = scfg.schedule?.first_issue_date ? nextSlot(scfg.schedule) : null;
  const n = await nextIssueNumber();
  const job = running('newsroom');
  const practiceDone = list.filter((x) => x.issue?.practice && ['approved', 'sent'].includes(x.st)).length;
  const tested = Object.values(state.issues).some((r) => r.test?.at);
  const check = (ok, label, detail) => `<li class="${ok ? 'ok' : ''}"><span class="tick" aria-hidden="true">${ok ? '✓' : ''}</span><span><b>${label}</b><small>${detail}</small></span></li>`;
  const recent = history.slice(0, 6).map((h) => `<li><a href="/run/${esc(h.id)}">${esc(h.label)}</a><span class="muted">${esc(ago(h.started))}</span>${pill(h.status === 'ok' ? 'Finished' : h.status === 'running' ? 'Running' : 'Failed', h.status === 'ok' ? 's-ok' : 's-needs-fixes')}</li>`).join('');

  return shell('Home', `${head({ title: 'Home', sub: slot ? `Next issue ${esc(fmtDate(slot.issueDate))}. The newsroom starts ${esc(when(slot.runAt.toISOString()))}; approve by ${esc(when(slot.approveBy.toISOString()))}.` : 'No schedule set.',
    actions: btn('/actions/newsroom', `Start issue ${pad3(n)}`, { cls: 'primary', fields: `<input type="hidden" name="n" value="${n}">`, disabled: Boolean(job) }) })}
${job ? `<a class="live-banner" href="/activity/${job.issue}"><span class="dot"></span><b>The newsroom is writing issue ${pad3(job.issue)}</b><span>${esc(job.lines.filter((l) => l.kind === 'agent').at(-1)?.text || 'Starting')} · ${esc(dur(job.started))}</span><span class="go">Watch →</span></a>` : ''}
<div class="stats">
  <div class="stat"><p>Next issue</p><b>${slot ? esc(new Date(`${slot.issueDate}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : '–'}</b><small>every ${esc(scfg.schedule?.every_days || 14)} days${scfg.schedule?.enabled ? '' : ' · schedule off'}</small></div>
  <div class="stat"><p>Latest issue</p><b>${latest ? `No. ${latest.N}` : '–'}</b><small>${latest ? statePill(latest.st) : 'none yet'}</small></div>
  <div class="stat"><p>Story pool</p><b>${pool ? `${pool.tournaments.length} <span>events</span> · ${pool.news.length} <span>news</span>` : '–'}</b><small>${pool ? `collected ${esc(ago(pool.collected_at))}` : 'run the collector'}</small></div>
  <div class="stat"><p>Subscribers</p><b>${subs?.value ?? '–'}</b><small>${env.BUTTONDOWN_API_KEY ? (subs?.error ? 'Buttondown error' : 'confirmed, on Buttondown') : 'Buttondown not connected'}</small></div>
</div>
<div class="cols">
  <div>
    ${card('Issues', issueRows(list.slice(0, 5)), { sub: 'Every draft the newsroom has written, newest first.' })}
    ${card('Recent runs', recent ? `<ul class="runs">${recent}</ul>` : '<p class="empty">Nothing has run from Studio yet.</p>')}
  </div>
  <div>
    ${card('Launch checklist', `<ul class="checklist">
      ${check(true, 'Reader in one sentence', 'SPEC.md: a club player, 1200–2000, who follows elite chess')}
      ${check(list.some((x) => x.issue && !x.errors.length), 'Agents write, code checks', 'Eight agents, six code checks')}
      ${check(true, 'You approve every issue', 'Studio approval gate, practice mode by default')}
      ${check(practiceDone >= 3, 'Three practice issues', `${practiceDone} of 3 reviewed`)}
      ${check(Boolean(env.BUTTONDOWN_API_KEY && cfg.buttondown_username), 'List with double opt-in', cfg.buttondown_username ? 'Buttondown username set' : 'Create Buttondown, set buttondown_username and the API key')}
      ${check(tested, 'A test email lands in the inbox', tested ? 'Sent from Studio' : 'Send a test from an issue')}
      ${check(Boolean(cfg.domain), 'Your own domain', cfg.domain ? esc(cfg.domain) : 'Claim the .me domain, set DNS')}
      ${check(!PRACTICE, 'Launch', PRACTICE ? 'Practice mode is on' : 'Live')}
    </ul>`, { sub: 'The assignment, from the lecture (slides 41–42).' })}
  </div>
</div>`, { active: '/', flash });
}

async function issuesPage(flash) {
  return shell('Drafts and issues', `${head({ title: 'Drafts and issues', sub: 'Open one to edit, preview, test and approve it.' })}${card('', issueRows(await issuesWithState()))}`, { active: '/issues', flash });
}

// ---- Newsroom activity: the conversation and the step-by-step timeline
async function readHandins(N) {
  const names = await readdir(`drafts/${N}`).catch(() => []);
  return Promise.all(names.map(async (name) => ({ name, text: await readFile(`drafts/${N}/${name}`, 'utf8').catch(() => ''), mtime: (await stat(`drafts/${N}/${name}`).catch(() => null))?.mtime })));
}
let briefs = null;
async function agentBriefs() {
  if (briefs) return briefs;
  briefs = {};
  for (const f of await readdir('.claude/agents').catch(() => [])) {
    const d = (await readFile(`.claude/agents/${f}`, 'utf8')).match(/^description:\s*(.+)$/m)?.[1] || '';
    briefs[f.replace(/\.md$/, '')] = d.replace(/^PatzerNews [\w -]+?\.\s*/, '');
  }
  return briefs;
}
function convHtml(msgs, N) {
  if (!msgs.length) return '<p class="empty">No hand-ins yet. The scout is first.</p>';
  return msgs.map((m) => `<article class="msg">
  <header><b>${esc(m.who)}</b><span class="to">to ${esc(m.to)}</span>${pill(m.tag)}<time>${esc(ago(m.time))}</time></header>
  ${m.brief ? `<p class="brief">${esc(m.brief)}</p>` : ''}
  <p class="say">${esc(m.text)}</p>
  ${m.details.length || m.file ? `<details><summary>Show details</summary>${m.details.length ? `<ul>${m.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}${m.file && /^\d\d-/.test(m.file) ? `<a class="file" href="/file/${N}/${esc(m.file)}">${esc(m.file)}</a>` : ''}</details>` : ''}
</article>`).join('');
}
function stepsHtml(steps, { live = '' } = {}) {
  return `<label class="techtoggle"><input type="checkbox" data-tech-toggle> Show the technical log too</label>
<ol class="steps"${live ? ` data-live="${esc(live)}"` : ''}>${steps.map((s) => `<li class="l-${s.level}"><time>${esc(stepTime(s.t))}</time><span>${esc(s.text)}</span></li>`).join('') || '<li class="l-line"><time></time><span>Waiting for the first step…</span></li>'}</ol>`;
}

async function activityPage(n, { part = '' } = {}) {
  if (!n) {
    const nums = await listIssueNumbers();
    n = running('newsroom')?.issue || nums[0];
    if (!n) return shell('Newsroom activity', `${head({ title: 'Newsroom activity', sub: 'Nothing has run yet.' })}`, { active: '/activity' });
  }
  const x = await loadIssue(n);
  const files = await readHandins(x.N);
  const final = x.editable ? { name: `${x.N}.json`, mtime: (await stat(`issues/${x.N}.json`).catch(() => null))?.mtime, errors: (await fullCheck(x.file)).errors } : null;
  const msgs = conversation(files, { briefs: await agentBriefs(), final });
  if (part === 'conv') return convHtml(msgs, x.N);
  const job = [...jobs.values()].filter((j) => j.kind === 'newsroom' && j.issue === n).at(-1)
    || await (async () => { const h = history.find((r) => r.kind === 'newsroom' && r.issue === n); return h ? loadRun(h) : null; })();
  const live = job?.status === 'running';
  const steps = job ? stepsFromRun(job.lines) : stepsFromMessages(msgs);
  const today = x.issue?.date === new Date().toISOString().slice(0, 10);
  const status = live ? 'Newsroom at work' : !x.issue ? 'Not started' : x.errors.length || final?.errors?.length ? 'Draft needs fixes' : 'Draft ready';
  const times = msgs.map((m) => m.time).filter(Boolean).map((t) => new Date(t));
  const meta = job ? `Job ${esc(job.id.slice(0, 8))} · started ${esc(ago(job.started))}${job.ended ? ` · took ${esc(dur(job.started, job.ended))}` : ''}`
    : times.length ? `Run outside Studio · last hand-in ${esc(ago(new Date(Math.max(...times))))}` : '';
  return shell(`Activity: ${x.N}`, `${head({ crumb: 'Newsroom activity', href: '/activity', title: live ? 'The newsroom is writing' : today ? 'Today\'s issue' : `Issue ${x.N}`,
    sub: live ? 'This page follows the agents as they hand in their work.' : 'This job is over. Below is everything that was said and done.',
    actions: x.issue ? `<a class="btn primary" href="/issue/${n}">Review the draft</a>` : '' })}
<div class="runline"><b>${status}</b>${pill(live ? 'Running' : job?.status === 'failed' ? 'Failed' : 'Finished', live ? 's-drafting' : job?.status === 'failed' ? 's-needs-fixes' : 's-ok')}<span class="muted">${meta}</span></div>
<div class="act">
  <section><h2>The conversation</h2><p class="card-sub">What the members of the newsroom told each other and handed in.</p><div class="conv"${live ? ` data-refresh="/activity/${n}?part=conv"` : ''}>${convHtml(msgs, x.N)}</div></section>
  <section><h2>Step by step</h2><p class="card-sub">What each one did, in order.</p>${stepsHtml(steps, { live: live ? job.id : '' })}</section>
</div>`, { active: '/activity' });
}

async function loadRun(h) {
  const lines = (await readFile(`.studio/runs/${h.id}.jsonl`, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { ...h, lines };
}

async function latestPool() {
  const files = (await readdir('data/pool').catch(() => [])).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  return files.length ? readJson(`data/pool/${files.at(-1)}`, null) : null;
}

// ---- Review
const LIMITS = { subject: [10, 70, 'chars'], preheader: [10, 110, 'chars'], intro: [10, 60, 'words'], headline: [10, 90, 'chars'], body: [40, 130, 'words'], why: [10, 45, 'words'], title: [5, 80, 'chars'], text: [20, 80, 'words'], hwhy: [5, 30, 'words'] };
function field(path, value, label, kind) {
  const [min, max, unit] = LIMITS[kind];
  return `<label class="field"><span class="fl">${esc(label)}<span class="count" data-min="${min}" data-max="${max}" data-unit="${unit}"></span></span><textarea name="${esc(path)}" rows="1" class="k-${kind}">${esc(value)}</textarea></label>`;
}

async function issuePage(n, flash) {
  const x = await loadIssue(n);
  if (!x.issue) return activityPage(n);
  const { issue, record } = x;
  const chk = x.editable ? await fullCheck(x.file) : { ok: !x.errors.length, errors: x.errors };
  const st = x.editable ? issueState(issue, record, { errors: chk.errors, approveBy: APPROVE_BY }) : 'drafting';
  // Readiness ignores the typed confirmation: that is checked when the button is pressed.
  const gate = sendGate({ issue, record, errors: chk.errors, practiceMode: PRACTICE, confirm: 'SEND TO LIST', approveBy: APPROVE_BY });
  const pr = x.editable ? await prFor(n) : null;
  const after = (t) => t && (!record.edited_at || t >= record.edited_at);
  const ro = !x.editable || ['sent', 'discarded', 'approved'].includes(st);
  const row = (ok, label, detail, action = '') => `<li class="${ok ? 'ok' : ''}"><span class="tick" aria-hidden="true">${ok ? '✓' : ''}</span><span><b>${label}</b><small>${detail}</small></span>${ro ? '' : action}</li>`;

  const approval = card('Approval', `<ul class="checklist">
${row(chk.ok, 'Code checks', chk.ok ? 'Shape, voice, audience, sources: all pass' : `${chk.errors.length} problem(s), listed on the left`)}
${row(record.links?.ok && after(record.links.at), 'Link check', record.links ? `${esc(record.links.summary || '')} · ${esc(ago(record.links.at))}${after(record.links.at) ? '' : ' · before your last edit'}` : 'Not run yet', btn(`/issue/${n}/links`, 'Run', { cls: 'sm' }))}
${row(after(record.test?.at), 'Test email to yourself', record.test ? `${esc(record.test.to)} · ${esc(ago(record.test.at))}${after(record.test.at) ? '' : ' · before your last edit'}` : 'Not sent yet', btn(`/issue/${n}/test`, 'Send', { cls: 'sm', disabled: !chk.ok }))}
${row(['approved', 'sent'].includes(st), 'Approve', record.approved_at ? `${esc(when(record.approved_at))} · ${esc(record.mode)}` : gate.mode === 'practice' ? 'Practice: merges the pull request, sends nothing to the list' : 'Merges the pull request and sends to every subscriber')}
</ul>
${ro || st === 'approved' ? '' : `<form method="post" action="/issue/${n}/approve" class="approve">
${gate.mode === 'list' ? '<label class="fl" for="confirm">Type SEND TO LIST to confirm</label><input id="confirm" name="confirm" autocomplete="off" required>' : ''}
<button class="btn primary wide"${gate.ok ? '' : ' disabled'}>${gate.mode === 'practice' ? 'Approve (practice)' : 'Approve and send'}</button>
${gate.ok ? '' : `<p class="reasons">${gate.reasons.map(esc).join(' · ')}</p>`}</form>
${btn(`/issue/${n}/discard`, 'Throw this draft away', { cls: 'link' })}`}
${st === 'discarded' ? `${btn(`/issue/${n}/delete`, `Delete issue ${x.N}`, { cls: 'wide' })}<p class="card-sub">Removes its branch, pull request and drafts, so the next issue gets number ${n} again and the numbering has no gaps.</p>` : ''}
${pr ? `<p class="card-sub">Pull request <a href="${esc(pr.url)}">#${pr.number}</a> · ${esc(pr.state.toLowerCase())}</p>` : ''}`);

  const story = (s, i) => `<section class="card"><h2><span class="num">${two(i + 1)}</span>${esc(s.tournament)}</h2>
${field(`stories.${i}.headline`, s.headline, 'Headline', 'headline')}${field(`stories.${i}.body`, s.body, 'Body', 'body')}${field(`stories.${i}.why`, s.why, 'Why it matters', 'why')}
<p class="card-sub">Sources ${s.sources.map((u) => `<a href="${esc(u)}">${esc(new URL(u).hostname.replace(/^www\./, ''))}</a>`).join(' · ')}</p></section>`;

  return shell(`Issue ${x.N}`, `${head({ crumb: 'Drafts and issues', href: '/issues', title: esc(issue.subject),
    sub: `No. ${x.N} · ${esc(fmtDate(issue.date))}${issue.practice ? ' · practice issue' : ''} &nbsp;${statePill(st)}`,
    actions: `<a class="btn" href="/activity/${n}">Activity</a><a class="btn" href="/preview/${n}" target="_blank">Open web page</a>` })}
<div class="review">
  <div>
    ${chk.ok ? '' : `<div class="alert"><b>Code checks</b><ul>${chk.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`}
    <form method="post" action="/issue/${n}/save" class="editor"><fieldset${ro ? ' disabled' : ''}><legend class="vh">Edit the issue</legend>
    <section class="card"><label class="field"><span class="fl">Issue date<span class="muted"> · approve by ${esc(APPROVE_BY)} that day, or it expires</span></span><input type="date" name="date" value="${esc(issue.date)}"></label>${field('subject', issue.subject, 'Subject line', 'subject')}${field('preheader', issue.preheader, 'Preheader (inbox preview)', 'preheader')}${field('intro', issue.intro, 'Intro', 'intro')}</section>
    ${issue.stories.map(story).join('')}
    <section class="card"><h2><span class="num">♘&#xFE0E;</span>Move to remember</h2>${field('move.title', issue.move.title, 'Title', 'title')}${field('move.text', issue.move.text, 'Text', 'text')}</section>
    <section class="card"><h2><span class="num">→</span>On the horizon</h2>${issue.horizon.map((h, i) => field(`horizon.${i}.why`, h.why, h.name, 'hwhy')).join('')}</section>
    ${ro ? `<p class="card-sub">${st === 'approved' || st === 'sent' ? 'This issue is published. It can no longer be edited.' : 'Read only.'}</p>` : '<div class="savebar"><button class="btn primary">Save and check</button><span class="muted">Saving re-runs the code checks. A link check and a test email are needed again after any edit.</span></div>'}
    </fieldset></form>
  </div>
  <aside class="side">
    ${approval}
    ${card('Preview', `<nav class="tabs"><a href="/preview/${n}/email" target="pv" class="on">Email</a><a href="/preview/${n}" target="pv">Web page</a></nav><iframe name="pv" src="/preview/${n}/email" title="Preview of issue ${x.N}"></iframe>`)}
    ${ro ? '' : card('Ask for a rewrite', `<form method="post" action="/issue/${n}/rewrite" class="stack">
      <label class="fl" for="slug">Story</label><select id="slug" name="slug">${issue.stories.map((s) => `<option value="${esc(s.slug)}">${esc(s.headline)}</option>`).join('')}</select>
      <label class="fl" for="note">What is weak</label><textarea id="note" name="note" rows="3" required placeholder="Lead with the result, not the venue."></textarea>
      <button class="btn"${running('rewrite') ? ' disabled' : ''}>Send to the writer</button></form>`, { sub: 'The writer agent redoes that story from the research notes; the checks run again.' })}
    ${card('Hand-ins', `<ul class="files">${x.drafts.map((f) => `<li><a href="/file/${x.N}/${esc(f)}">${esc(f)}</a></li>`).join('') || '<li>None</li>'}</ul>`)}
  </aside>
</div>`, { active: '/issues', flash });
}

function emailPreview(issue) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/studio.css"></head>
<body class="st-mail"><div class="st-inbox"><p><span>From</span>PatzerNews</p><p><span>Subject</span><strong>${esc(emailSubject(issue))}</strong></p><p><span>Preview</span>${esc(issue.preheader)}</p></div>
<article class="st-mailbody">${mdToHtml(renderEmail(issue, cfg))}</article></body></html>`;
}

// ---- Research
async function poolPage(flash) {
  const pool = await latestPool();
  const action = btn('/actions/collect', 'Run the collector', { disabled: Boolean(running('collect')) });
  if (!pool) return shell('Story pool', `${head({ title: 'Story pool', sub: 'Nothing collected yet.', actions: action })}`, { active: '/pool', flash });
  const t = pool.tournaments.map((e) => `<tr><td class="strong"><a href="${esc(e.url)}">${esc(e.name)}</a><small>${esc([e.format, e.timeControl, e.location].filter(Boolean).join(' · '))}</small></td><td>${pill(e.status, e.status === 'active' ? 's-drafting' : '')}</td><td class="mono">t${esc(e.tier)}</td><td class="nowrap mono">${esc(e.start || '')}${e.end ? ` → ${esc(e.end)}` : ''}</td><td>${e.standings?.[0] ? `${esc(e.standings[0].player)} <span class="mono muted">${esc(e.standings[0].score)}/${esc(e.standings[0].games)}</span>` : '<span class="muted">no games yet</span>'}</td></tr>`).join('');
  const news = pool.news.slice(0, 150).map((i) => `<tr><td class="nowrap mono muted">${esc((i.date || '').slice(5, 10))}</td><td><a href="${esc(i.link)}">${esc(i.title)}</a></td><td class="muted nowrap">${esc(i.source)}</td></tr>`).join('');
  return shell('Story pool', `${head({ title: 'Story pool', sub: `Collected by code ${esc(ago(pool.collected_at))}, covering the last ${esc(pool.window_days)} days. The scout picks from here.`, actions: action })}
${card(`Elite events <span class="count-pill">${pool.tournaments.length}</span>`, `<table class="tbl"><thead><tr><th>Event</th><th>Status</th><th>Tier</th><th>Dates</th><th>Leader</th></tr></thead><tbody>${t}</tbody></table>`, { sub: 'Lichess broadcasts, tier 4 and up. Standings are computed from the official PGN.' })}
${card(`News <span class="count-pill">${pool.news.length}</span>`, `<table class="tbl"><tbody>${news}</tbody></table>`, { sub: 'ChessBase, Chess.com, FIDE, TWIC, Lichess blog, Chessdom.' })}`, { active: '/pool', flash });
}

async function sourcesPage() {
  const opened = new Map(); // url -> how
  for (const f of (await readdir('data/pool').catch(() => [])).sort()) {
    const p = await readJson(`data/pool/${f}`, {});
    for (const t of p.tournaments || []) for (const u of [t.url, t.website, t.pgn_url]) if (u) opened.set(u, { how: 'Collector', at: p.collected_at });
    for (const i of p.news || []) opened.set(i.link, { how: 'Collector', at: p.collected_at });
  }
  for (const line of (await readFile('data/fetched.log', 'utf8').catch(() => '')).split('\n')) {
    const [at, u] = line.split('\t'); if (u?.trim()) opened.set(u.trim(), { how: 'Agent (WebFetch)', at });
  }
  const cited = new Map();
  for (const x of await Promise.all((await listIssueNumbers()).map(loadIssue))) {
    if (!x.issue) continue;
    for (const u of [...x.issue.stories.flatMap((s) => [...s.sources, s.watch_url]), x.issue.move.url, ...x.issue.horizon.map((h) => h.url)]) {
      if (!cited.has(u)) cited.set(u, new Set()); cited.get(u).add(x.N);
    }
  }
  const rows = [...opened.entries()].sort((a, b) => (cited.has(b[0]) - cited.has(a[0])) || String(b[1].at).localeCompare(String(a[1].at))).slice(0, 400);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  return shell('Sources', `${head({ title: 'Sources', sub: `${opened.size} pages that code opened: the collector, or the WebFetch hook when an agent read a page. An issue may cite only these.` })}
${card('', `<table class="tbl"><thead><tr><th>Page</th><th>Opened by</th><th>When</th><th>Cited in</th></tr></thead><tbody>
${rows.map(([u, o]) => `<tr><td><a href="${esc(u)}" class="strong">${esc(host(u))}</a><small class="url">${esc(u.replace(/^https?:\/\/[^/]+/, '').slice(0, 90))}</small></td><td class="nowrap">${esc(o.how)}</td><td class="nowrap muted">${esc(o.at ? ago(o.at) : '')}</td><td>${cited.has(u) ? [...cited.get(u)].map((N) => `<a class="pill s-ok" href="/issue/${Number(N)}">No. ${N}</a>`).join(' ') : ''}</td></tr>`).join('')}
</tbody></table>`)}`, { active: '/sources' });
}

// ---- Settings and notifications
async function settingsPage() {
  const s = scfg.schedule || {};
  const slot = s.first_issue_date ? nextSlot(s) : null;
  const subs = await subscribers();
  return shell('Settings', `${head({ title: 'Settings', sub: 'Studio reads studio.config.json, site.config.json and .env. Change them in the files; Studio has no switches for them on purpose.' })}
<div class="cols even">
${card('Practice mode', `${dl([['Now', PRACTICE ? pill('On', 's-drafting') : pill('Off: approve sends to the list', 's-needs-fixes')], ['Means', PRACTICE ? 'Approve merges the pull request; nothing is sent to subscribers. Your test email is the only send.' : 'Approve sends to every subscriber.'], ['Change', 'Edit <code>practice_mode</code> in <code>studio.config.json</code> and restart Studio. Only a person does this.']])}`, { id: 'practice' })}
${card('Schedule', dl([['Status', s.enabled ? 'On while Studio is open' : 'Off'], ['Every', `${esc(s.every_days)} days from ${esc(s.first_issue_date ? fmtDate(s.first_issue_date) : '–')}`], ['Newsroom starts', `${esc(s.start_time)}, ${esc(s.lead_days)} day(s) before the issue`], ['Approve by', `${esc(s.approve_by)} on issue day, or the draft is thrown away`], ['Next run', slot ? esc(when(slot.runAt.toISOString())) : '–'], ['Last', esc(state.schedule.last_result || '–')]]))}
${card('Mailing list', dl([['Buttondown API key', env.BUTTONDOWN_API_KEY ? 'Set in .env' : warn('Not set: add BUTTONDOWN_API_KEY to .env')], ['Subscribers', subs ? esc(subs.value ?? subs.error) : '–'], ['Test address', env.STUDIO_TEST_EMAIL ? esc(env.STUDIO_TEST_EMAIL) : warn('Not set: add STUDIO_TEST_EMAIL to .env')], ['Sign-up form', cfg.buttondown_username ? `On the website (${esc(cfg.buttondown_username)})` : warn('Off until buttondown_username is set in site.config.json')], ['Opt-in', 'Double opt-in: a confirmation email before anyone is added']]), { id: 'mailing' })}
${card('Website', `${dl([['Address', `<a href="${esc(cfg.site_url)}/">${esc(cfg.site_url)}</a>`], ['Own domain', cfg.domain ? esc(cfg.domain) : warn('Not set')], ['Publishing', 'GitHub Pages, on every merge to main']])}${btn('/actions/build', 'Build the site locally')} <a class="btn" href="/site/index.html">Preview the build</a>`)}
${card('Newsroom', dl([['Claude Code', `<code>${esc(CLAUDE)}</code>`], ['Agents may', esc(NEWSROOM_TOOLS.join(', '))], ['Agents may never', esc(NEVER.join(', '))]]), { cls: 'span2' })}
</div>`, { active: '/settings' });
}

async function notifications() {
  const items = [];
  for (const h of history) items.push({ at: h.ended || h.started, text: `${h.label}: ${h.status === 'ok' ? 'finished' : 'failed'}`, href: `/run/${h.id}`, bad: h.status !== 'ok' });
  for (const x of await issuesWithState()) {
    if (x.st === 'ready') items.push({ at: (await stat(x.file).catch(() => null))?.mtime?.toISOString(), text: `Issue ${x.N} is ready for your review`, href: `/issue/${x.n}` });
    if (x.st === 'expired') items.push({ at: x.issue.date, text: `Issue ${x.N} expired without approval`, href: `/issue/${x.n}`, bad: true });
  }
  if (state.schedule.last_result) items.push({ at: state.schedule.last_slot, text: `Schedule: ${state.schedule.last_result}`, href: '/settings' });
  return items.filter((i) => i.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
async function countUnread() {
  const seen = state.notif_seen || '';
  unread = (await notifications()).filter((i) => String(i.at) > seen).length;
}
async function notificationsPage() {
  const items = await notifications();
  const seen = state.notif_seen || '';
  state.notif_seen = nowIso(); await saveState(); unread = 0;
  return shell('Notifications', `${head({ title: 'Notifications', sub: 'Runs, drafts ready for review, and anything that went wrong.' })}
${card('', items.length ? `<ul class="notes">${items.map((i) => `<li class="${String(i.at) > seen ? 'new' : ''}${i.bad ? ' bad' : ''}"><a href="${esc(i.href)}">${esc(i.text)}</a><span class="muted">${esc(ago(i.at))}</span></li>`).join('')}</ul>` : '<p class="empty">Nothing yet.</p>')}`, { active: '/notifications' });
}

async function runPage(job, flash) {
  const live = job.status === 'running';
  return shell(job.label, `${head({ crumb: 'Newsroom activity', href: job.issue ? `/activity/${job.issue}` : '/activity', title: esc(job.label),
    sub: `${live ? 'Running' : job.status === 'ok' ? 'Finished' : 'Failed'} · started ${esc(ago(job.started))}${job.ended ? ` · took ${esc(dur(job.started, job.ended))}` : ''}`,
    actions: job.issue ? `<a class="btn" href="/issue/${job.issue}">Open issue ${pad3(job.issue)}</a>` : '' })}
${card('Step by step', stepsHtml(stepsFromRun(job.lines), { live: live ? job.id : '' }))}`, { active: '/activity', flash });
}

// ---------------------------------------------------------------- HTTP
const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.html': 'text/html; charset=utf-8', '.xml': 'application/xml', '.json': 'application/json; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
async function sendFile(res, base, rel) {
  const p = normalize(join(base, rel));
  if (!p.startsWith(normalize(base) + sep) && p !== normalize(base)) return notFound(res);
  try { const s = await stat(p); if (!s.isFile()) return notFound(res); } catch { return notFound(res); }
  res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(await readFile(p));
}
const html = (res, body, code = 200) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN' }); res.end(body); };
const notFound = (res) => html(res, shell('Not found', head({ title: 'That square is empty.', sub: 'Nothing lives at this address.' })), 404);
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
    if (p.startsWith('/assets/')) return sendFile(res, join(ROOT, 'site'), decodeURIComponent(p.slice(8)) || 'index.html');

    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && !HOSTS.has(origin.replace(/^https?:\/\//, ''))) { res.writeHead(403); res.end('cross-site'); return; }
      const f = await form(req);
      let m;
      try {
        if (p === '/actions/collect') { const j = await actCollect(); return back(res, `/run/${j.id}`); }
        if (p === '/actions/build') { const j = await actBuild(); return back(res, `/run/${j.id}`); }
        if (p === '/actions/newsroom') { const j = await actNewsroom(Number(f.n)); return back(res, `/run/${j.id}`); }
        if ((m = p.match(/^\/issue\/(\d+)\/delete$/))) { const n = Number(m[1]); await actDelete(n); return back(res, '/issues', `Issue ${pad3(n)} deleted. The next issue will be number ${await nextIssueNumber()}.`); }
        if ((m = p.match(/^\/issue\/(\d+)\/(save|links|test|approve|rewrite|discard)$/))) {
          const n = Number(m[1]);
          // A published, sent or thrown-away issue is closed: the page hides its buttons, and this enforces it.
          const r = rec(n);
          if (r.sent_at || r.approved_at || r.discarded_at) throw new Error(`Issue ${pad3(n)} is closed (${r.sent_at ? 'sent' : r.approved_at ? 'published' : 'thrown away'}). Start a new issue instead.`);
          if (m[2] !== 'discard') await openIssue(n);
          if (m[2] === 'save') { const c = await actSave(n, f); return back(res, `/issue/${n}`, c ? `Saved ${c} change(s). Checks ran again.` : 'Nothing changed.'); }
          if (m[2] === 'links') { const j = await actLinks(n); return back(res, `/run/${j.id}`); }
          if (m[2] === 'test') { const j = await actTest(n); return back(res, `/run/${j.id}`); }
          if (m[2] === 'approve') { const j = await actApprove(n, f.confirm || ''); return back(res, `/run/${j.id}`); }
          if (m[2] === 'rewrite') { const j = await actRewrite(n, f.slug, String(f.note || '').trim()); return back(res, `/run/${j.id}`); }
          if (m[2] === 'discard') {
            rec(n).discarded_at = nowIso(); await saveState();
            const { branch } = await repoStatus();
            if (branch === `issue-${pad3(n)}`) { await run('git', ['checkout', '--', `issues/${pad3(n)}.json`, `drafts/${pad3(n)}`]); await switchTo('main', { pull: true }); }
            const pr = await prFor(n);
            if (pr?.state === 'OPEN') await run('gh', ['pr', 'close', String(pr.number), '--comment', 'Thrown away in Studio.']);
            return back(res, `/issue/${n}`, 'Draft thrown away. It will not be sent; its PR is closed.');
          }
        }
      } catch (e) { return back(res, req.headers.referer ? new URL(req.headers.referer).pathname : '/', e.message); }
      return notFound(res);
    }

    await countUnread();
    const flash = esc(url.searchParams.get('m') || '');
    let m;
    if (p === '/') return html(res, await homePage(flash));
    if (p === '/issues') return html(res, await issuesPage(flash));
    if (p === '/activity') return html(res, await activityPage(null));
    if ((m = p.match(/^\/activity\/(\d+)$/))) return html(res, await activityPage(Number(m[1]), { part: url.searchParams.get('part') || '' }));
    if (p === '/pool') return html(res, await poolPage(flash));
    if (p === '/sources') return html(res, await sourcesPage());
    if (p === '/settings') return html(res, await settingsPage());
    if (p === '/notifications') return html(res, await notificationsPage());
    if ((m = p.match(/^\/issue\/(\d+)$/))) {
      const n = Number(m[1]), r = rec(n);
      // Opening a draft for review puts this checkout on its branch (unless it is closed).
      let note = flash;
      if (!r.discarded_at && !r.approved_at && !r.sent_at) await openIssue(n).catch((e) => { note = esc(e.message); });
      return html(res, await issuePage(n, note));
    }
    if ((m = p.match(/^\/preview\/(\d+)(\/email)?$/))) {
      const x = await loadIssue(Number(m[1]));
      if (!x.issue) return notFound(res);
      return html(res, m[2] ? emailPreview(x.issue) : renderIssue(x.issue, { ...cfg, base: '/assets/' }));
    }
    if ((m = p.match(/^\/file\/(\d{3})\/([\w.-]+)$/))) {
      const body = await readFile(join('drafts', m[1], m[2]), 'utf8').catch(() => null);
      if (body === null) return notFound(res);
      return html(res, shell(m[2], `${head({ crumb: `Issue ${m[1]} · activity`, href: `/activity/${Number(m[1])}`, title: esc(m[2]), sub: 'A hand-in file, exactly as the agent wrote it.' })}<pre class="pre">${esc(body)}</pre>`, { active: '/activity' }));
    }
    if ((m = p.match(/^\/run\/([\w-]+)$/))) {
      const job = jobs.get(m[1]) || (history.find((h) => h.id === m[1]) && await loadRun(history.find((h) => h.id === m[1])));
      if (!job) return notFound(res);
      return html(res, await runPage(job, flash));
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
    html(res, shell('Error', `${head({ title: 'Something broke', sub: 'The error is below and in the terminal.' })}<pre class="pre">${esc(e.stack || e.message)}</pre>`), 500);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\nPatzerNews Studio is running on this computer only.`);
  console.log(`Open http://127.0.0.1:${PORT}\n`);
  console.log(`Practice mode: ${PRACTICE ? 'ON (nothing reaches subscribers)' : 'OFF (approve sends to the list)'}`);
  console.log(`Claude Code: ${CLAUDE}`);
  if (process.argv.includes('--open')) spawn(process.platform === 'win32' ? 'cmd' : 'open', process.platform === 'win32' ? ['/c', 'start', '', `http://127.0.0.1:${PORT}/`] : [`http://127.0.0.1:${PORT}/`], { detached: true, stdio: 'ignore' }).unref();
  tick();
});
