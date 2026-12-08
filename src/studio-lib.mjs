// Studio logic that does not touch the network or the disk, so it can be tested.
// The server (scripts/studio.mjs) calls these; every rule that decides what may be sent lives here.

export const pad3 = (n) => String(n).padStart(3, '0');

// ---------------------------------------------------------------- Pipeline progress
// Each newsroom step leaves a hand-in file (see .claude/commands/new-issue.md), so progress is read
// from the files that exist, not from what an agent says.
export const STEPS = [
  { key: 'scout', label: 'Scout', who: 'scout', test: (f) => f.has('01-pitches.json') },
  { key: 'edit', label: 'Editor', who: 'editor', test: (f) => f.has('02-plan.json') },
  { key: 'research', label: 'Research', who: 'researcher', test: (f) => [...f].some((x) => x.startsWith('03-research-')) },
  { key: 'write', label: 'Writer', who: 'writer', test: (f) => f.has('04-draft.json') },
  { key: 'critique', label: 'Critic', who: 'critic', test: (f) => f.has('05-critique.md') },
  { key: 'read', label: 'Test reader', who: 'test-reader', test: (f) => f.has('06-reader.md') },
  { key: 'factcheck', label: 'Fact-check', who: 'fact-checker', test: (f) => f.has('07-factcheck.md') },
  { key: 'voice', label: 'Voice editor', who: 'voice-editor', test: (f) => f.has('08-final.json') },
  { key: 'final', label: 'Final checks', who: 'code', test: (f, o) => o.issueExists },
];

export function pipeline(draftFiles, { issueExists = false } = {}) {
  const f = new Set(draftFiles);
  const steps = STEPS.map((s) => ({ key: s.key, label: s.label, who: s.who, done: Boolean(s.test(f, { issueExists })) }));
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length };
}

// ---------------------------------------------------------------- Schedule
// An issue goes out every `every_days` days from `first_issue_date`. The newsroom starts `lead_days`
// before that at `start_time`; a draft nobody approves by `approve_by` on its issue day is thrown away
// (lecture slide 4). All times are local to the machine running Studio.
const atLocal = (ymd, hhmm) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};
const ymdLocal = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const addDays = (ymd, n) => { const d = atLocal(ymd, '12:00'); d.setDate(d.getDate() + n); return ymdLocal(d); };

// The schedule slot whose newsroom run is the next one at or after `now` (or the current one if its
// issue day has not ended): { issueDate, runAt, approveBy }.
export function nextSlot(schedule, now = new Date()) {
  const { first_issue_date: first, every_days: every = 14, lead_days: lead = 1, start_time: start = '02:30', approve_by: by = '14:00' } = schedule;
  let k = 0;
  const today = ymdLocal(now);
  if (today > first) {
    const days = Math.round((atLocal(today, '12:00') - atLocal(first, '12:00')) / 864e5);
    k = Math.floor(days / every);
  }
  for (;; k++) {
    const issueDate = addDays(first, k * every);
    const approveBy = atLocal(issueDate, by);
    if (approveBy > now) return { issueDate, runAt: atLocal(addDays(issueDate, -lead), start), approveBy };
  }
}

// Should the scheduler start the newsroom now? Only once per slot, and only inside the window
// between the run time and the approval deadline.
export function dueNow(schedule, now, lastSlotRun) {
  if (!schedule?.enabled) return null;
  const slot = nextSlot(schedule, now);
  if (now < slot.runAt || lastSlotRun === slot.issueDate) return null;
  return slot;
}

// ---------------------------------------------------------------- Issue state
// record: what Studio has done with the issue (.studio/state.json). Times are ISO strings.
// The approval deadline: approve_by on the issue date, but never less than graceHours after the
// draft became ready (record.ready_at), so a draft that lands late still gets a full day.
export function approvalDeadline(issue, record = {}, { approveBy = '14:00', graceHours = 24 } = {}) {
  const day = atLocal(issue.date, approveBy);
  const ready = record.ready_at ? new Date(new Date(record.ready_at).getTime() + graceHours * 3600_000) : null;
  return ready && ready > day ? ready : day;
}

export function issueState(issue, record = {}, { errors = [], now = new Date(), approveBy = '14:00', graceHours = 24 } = {}) {
  if (record.sent_at) return 'sent';
  if (record.discarded_at) return 'discarded';
  if (record.approved_at) return 'approved';
  if (issue && approvalDeadline(issue, record, { approveBy, graceHours }) < now) return 'expired';
  if (errors.length) return 'needs-fixes';
  return 'ready';
}

// The send gate. Approving is the only way anything reaches subscribers, and it needs, in order:
// a draft that passes every code check, a link check and a test email to yourself that both came
// AFTER the last edit, and (outside practice) the typed confirmation. In practice mode, or for a
// practice issue, approval never sends to the list.
export function sendGate({ issue, record = {}, errors = [], practiceMode = true, confirm = '', now = new Date(), approveBy = '14:00', graceHours = 24 }) {
  const reasons = [];
  const after = (t) => t && (!record.edited_at || t >= record.edited_at);
  const state = issueState(issue, record, { errors: [], now, approveBy, graceHours });
  if (state === 'sent') reasons.push('already sent');
  if (state === 'discarded') reasons.push('this draft was thrown away');
  if (state === 'expired') reasons.push(`not approved by ${approvalDeadline(issue, record, { approveBy, graceHours }).toLocaleString('en-GB')}: the draft has expired`);
  if (errors.length) reasons.push(`${errors.length} code check(s) fail`);
  if (!(record.links?.ok && after(record.links.at))) reasons.push('run the link check after your last edit');
  if (!after(record.test?.at)) reasons.push('send yourself a test after your last edit');
  const practice = practiceMode || Boolean(issue?.practice);
  if (!practice && confirm !== 'SEND TO LIST') reasons.push('type SEND TO LIST to confirm');
  return { ok: reasons.length === 0, mode: practice ? 'practice' : 'list', reasons };
}

// ---------------------------------------------------------------- Buttondown requests
// POST /v1/emails sends at once if no status is given (its default is "about_to_send"), so every
// draft request states status "draft" explicitly. Sending to the list is a separate PATCH.
export const bd = {
  createDraft: (subject, body) => ({ method: 'POST', path: '/v1/emails', body: { subject, body, status: 'draft' } }),
  updateDraft: (id, subject, body) => ({ method: 'PATCH', path: `/v1/emails/${encodeURIComponent(id)}`, body: { subject, body, status: 'draft' } }),
  sendTest: (id, to) => ({ method: 'POST', path: `/v1/emails/${encodeURIComponent(id)}/send-draft`, body: { recipients: [to] } }),
  sendToList: (id) => ({ method: 'PATCH', path: `/v1/emails/${encodeURIComponent(id)}`, body: { status: 'about_to_send' } }),
  countSubscribers: () => ({ method: 'GET', path: '/v1/subscribers?type=regular' }),
};
export const emailSubject = (issue) => (issue.practice ? `[PRACTICE] ${issue.subject}` : issue.subject);

// ---------------------------------------------------------------- Human edits
// The text fields a person can change in Studio. Edits are logged per issue so the writer can learn
// the house rules from them (lecture slide 23, step 7).
export function editableFields(issue) {
  const f = [['date', issue.date], ['subject', issue.subject], ['preheader', issue.preheader], ['intro', issue.intro]];
  issue.stories.forEach((s, i) => { f.push([`stories.${i}.headline`, s.headline], [`stories.${i}.body`, s.body], [`stories.${i}.why`, s.why]); });
  f.push(['move.title', issue.move.title], ['move.text', issue.move.text]);
  issue.horizon.forEach((h, i) => f.push([`horizon.${i}.why`, h.why]));
  return f;
}

export function applyEdits(issue, form) {
  const next = structuredClone(issue);
  const changes = [];
  for (const [path, before] of editableFields(issue)) {
    if (!(path in form)) continue;
    const after = String(form[path]).replace(/\r\n/g, '\n').trim();
    if (after === before) continue;
    const keys = path.split('.');
    let o = next;
    for (const k of keys.slice(0, -1)) o = o[k];
    o[keys.at(-1)] = after;
    changes.push({ path, before, after });
  }
  return { issue: next, changes };
}

// ---------------------------------------------------------------- Newsroom activity
// `claude -p --output-format stream-json` prints one JSON event per line. This turns each into a
// short line for the activity screen, or null for events nobody needs to see.
export function activity(evt) {
  if (!evt || typeof evt !== 'object') return null;
  if (evt.type === 'system' && evt.subtype === 'init') return { kind: 'start', text: `Newsroom started (${evt.model || 'model'})` };
  if (evt.type === 'result') {
    const mins = evt.duration_ms ? ` in ${Math.round(evt.duration_ms / 60000)} min` : '';
    return { kind: evt.is_error ? 'error' : 'done', text: `${evt.is_error ? 'Stopped with an error' : 'Finished'}${mins}`, detail: typeof evt.result === 'string' ? evt.result : '' };
  }
  const blocks = evt.message?.content;
  if (!Array.isArray(blocks)) return null;
  const who = evt.parent_tool_use_id ? 'agent' : 'orchestrator';
  for (const b of blocks) {
    if (b.type === 'tool_use') {
      const i = b.input || {};
      if (b.name === 'Agent' || b.name === 'Task') return { kind: 'agent', who: i.subagent_type || 'agent', text: i.description || 'subagent' };
      if (b.name === 'Bash') return { kind: 'command', who, text: String(i.command || '').split('\n')[0].slice(0, 160) };
      if (b.name === 'Write' || b.name === 'Edit') return { kind: 'file', who, text: `${b.name === 'Write' ? 'wrote' : 'edited'} ${relPath(i.file_path)}` };
      if (b.name === 'WebFetch') return { kind: 'fetch', who, text: `opened ${i.url}` };
      if (b.name === 'WebSearch') return { kind: 'search', who, text: `searched "${i.query}"` };
      return null;
    }
    if (b.type === 'tool_result' && b.is_error) {
      const t = Array.isArray(b.content) ? b.content.map((c) => c.text || '').join(' ') : String(b.content || '');
      return { kind: 'error', who, text: t.split('\n')[0].slice(0, 200) };
    }
    if (b.type === 'text' && who === 'orchestrator' && b.text.trim()) return { kind: 'say', who, text: b.text.trim().split('\n')[0].slice(0, 220) };
  }
  return null;
}
const relPath = (p = '') => String(p).replace(/\\/g, '/').replace(/^.*?\/(drafts|issues|data|src|scripts|pages|test)\//, '$1/');

// ---------------------------------------------------------------- Small helpers
export function parseEnv(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

// Just enough Markdown for the email preview: the subset renderEmail() writes.
export function mdToHtml(md) {
  const e = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inl = (s) => e(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
  const out = [];
  for (const block of md.split(/\n\s*\n/)) {
    const lines = block.split('\n');
    if (lines.every((l) => l.startsWith('- '))) { out.push(`<ul>${lines.map((l) => `<li>${inl(l.slice(2))}</li>`).join('')}</ul>`); continue; }
    if (block.trim() === '---') { out.push('<hr>'); continue; }
    const h = block.match(/^(#{1,3}) (.*)$/);
    if (h) { out.push(`<h${h[1].length + 1}>${inl(h[2])}</h${h[1].length + 1}>`); continue; }
    if (block.trim()) out.push(`<p>${inl(block.trim()).replace(/\n/g, '<br>')}</p>`);
  }
  return out.join('\n');
}
