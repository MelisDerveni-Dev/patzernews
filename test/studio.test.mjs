import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pipeline, nextSlot, dueNow, issueState, sendGate, bd, applyEdits, activity, parseEnv, mdToHtml, emailSubject } from '../src/studio-lib.mjs';

const sample = JSON.parse(readFileSync(new URL('./fixtures/sample/000.json', import.meta.url), 'utf8'));
const SCHED = { enabled: true, first_issue_date: '2026-12-07', every_days: 14, lead_days: 1, start_time: '02:30', approve_by: '14:00' };
const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

test('pipeline progress is read from the hand-in files', () => {
  assert.equal(pipeline([]).done, 0);
  const p = pipeline(['01-pitches.json', '02-plan.json', '03-research-x.md', '04-draft.json']);
  assert.equal(p.done, 4);
  assert.deepEqual(p.steps.filter((s) => s.done).map((s) => s.key), ['scout', 'edit', 'research', 'write']);
  assert.equal(pipeline([], { issueExists: true }).steps.at(-1).done, true);
});

test('schedule: run the day before at 02:30, every 14 days', () => {
  const s = nextSlot(SCHED, local(2026, 12, 1));
  assert.equal(s.issueDate, '2026-12-07');
  assert.deepEqual(s.runAt, local(2026, 12, 6, 2, 30));
  // after the deadline on issue day, the next slot is two weeks later
  assert.equal(nextSlot(SCHED, local(2026, 12, 7, 15)).issueDate, '2026-12-21');
  // still on issue day before the deadline: same slot
  assert.equal(nextSlot(SCHED, local(2026, 12, 7, 9)).issueDate, '2026-12-07');
});

test('scheduler fires once per slot, only after the run time', () => {
  assert.equal(dueNow(SCHED, local(2026, 12, 6, 2, 0), null), null);
  assert.equal(dueNow(SCHED, local(2026, 12, 6, 2, 31), null).issueDate, '2026-12-07');
  assert.equal(dueNow(SCHED, local(2026, 12, 6, 2, 31), '2026-12-07'), null);
  assert.equal(dueNow({ ...SCHED, enabled: false }, local(2026, 12, 6, 3), null), null);
});

test('a draft nobody approves by the deadline expires', () => {
  const issue = { date: '2026-12-07' };
  assert.equal(issueState(issue, {}, { now: local(2026, 12, 7, 13) }), 'ready');
  assert.equal(issueState(issue, {}, { now: local(2026, 12, 7, 14, 1) }), 'expired');
  assert.equal(issueState(issue, { approved_at: 'x' }, { now: local(2026, 12, 8) }), 'approved');
  assert.equal(issueState(issue, {}, { errors: ['bad'], now: local(2026, 12, 7, 9) }), 'needs-fixes');
});

test('send gate: blocks until checks, link check and a test after the last edit', () => {
  const issue = { date: '2026-12-07', practice: false };
  const now = local(2026, 12, 7, 9);
  const ready = { edited_at: '2026-12-07T05:00:00Z', links: { ok: true, at: '2026-12-07T06:00:00Z' }, test: { at: '2026-12-07T06:30:00Z' } };
  assert.deepEqual(sendGate({ issue, record: ready, practiceMode: false, confirm: 'SEND TO LIST', now }), { ok: true, mode: 'list', reasons: [] });
  assert.equal(sendGate({ issue, record: ready, errors: ['x'], practiceMode: false, confirm: 'SEND TO LIST', now }).ok, false);
  assert.equal(sendGate({ issue, record: ready, practiceMode: false, confirm: 'yes', now }).ok, false);
  // a test sent BEFORE the last edit does not count
  const stale = { ...ready, edited_at: '2026-12-07T07:00:00Z' };
  assert.match(sendGate({ issue, record: stale, practiceMode: false, confirm: 'SEND TO LIST', now }).reasons.join(), /test after your last edit/);
  assert.equal(sendGate({ issue, record: { ...ready, sent_at: 'x' }, practiceMode: false, confirm: 'SEND TO LIST', now }).ok, false);
  assert.equal(sendGate({ issue, record: ready, practiceMode: false, confirm: 'SEND TO LIST', now: local(2026, 12, 7, 15) }).ok, false);
});

test('practice mode or a practice issue never sends to the list', () => {
  const now = local(2026, 12, 7, 9);
  const ready = { links: { ok: true, at: 'b' }, test: { at: 'b' } };
  assert.equal(sendGate({ issue: { date: '2026-12-07', practice: false }, record: ready, practiceMode: true, now }).mode, 'practice');
  assert.equal(sendGate({ issue: { date: '2026-12-07', practice: true }, record: ready, practiceMode: false, now }).mode, 'practice');
  assert.equal(sendGate({ issue: { date: '2026-12-07', practice: true }, record: ready, practiceMode: false, now }).ok, true);
});

test('Buttondown: drafts always say status "draft"; only sendToList changes that', () => {
  assert.equal(bd.createDraft('s', 'b').body.status, 'draft');
  assert.equal(bd.updateDraft('em_1', 's', 'b').body.status, 'draft');
  assert.deepEqual(bd.sendTest('em_1', 'me@example.com'), { method: 'POST', path: '/v1/emails/em_1/send-draft', body: { recipients: ['me@example.com'] } });
  assert.deepEqual(bd.sendToList('em_1').body, { status: 'about_to_send' });
  assert.equal(emailSubject({ practice: true, subject: 'X' }), '[PRACTICE] X');
});

test('edits change only the named fields and are logged', () => {
  const { issue, changes } = applyEdits(sample, { subject: `${sample.subject}!`, 'stories.0.why': sample.stories[0].why, 'move.title': 'New title for the move' });
  assert.equal(issue.subject, `${sample.subject}!`);
  assert.equal(issue.move.title, 'New title for the move');
  assert.deepEqual(changes.map((c) => c.path), ['subject', 'move.title']);
  assert.equal(sample.move.title === 'New title for the move', false, 'original untouched');
  // fields that are not editable are ignored
  assert.equal(applyEdits(sample, { 'stories.0.sources': 'x' }).changes.length, 0);
});

test('a draft that lands after the day deadline still gets 24 hours', () => {
  const issue = { date: '2026-12-08' };
  const late = { ready_at: local(2026, 12, 8, 14, 10).toISOString() };
  assert.equal(issueState(issue, late, { now: local(2026, 12, 8, 16, 45) }), 'ready');
  assert.equal(issueState(issue, late, { now: local(2026, 12, 9, 14, 0) }), 'ready');
  assert.equal(issueState(issue, late, { now: local(2026, 12, 9, 14, 11) }), 'expired');
  // an early draft keeps the normal deadline: approve_by on the issue date
  const early = { ready_at: local(2026, 12, 6, 3).toISOString() };
  assert.equal(issueState(issue, early, { now: local(2026, 12, 8, 14, 1) }), 'expired');
});

test('the issue date can be moved (an expired draft gets a new day)', () => {
  const { issue, changes } = applyEdits(sample, { date: '2030-01-07' });
  assert.equal(issue.date, '2030-01-07');
  assert.deepEqual(changes.map((c) => c.path), ['date']);
  assert.equal(issueState(issue, {}, { errors: [], now: new Date('2030-01-07T09:00:00'), approveBy: '14:00' }), 'ready');
});

test('activity lines from claude stream-json events', () => {
  assert.equal(activity({ type: 'system', subtype: 'init', model: 'm' }).kind, 'start');
  assert.deepEqual(activity({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: 'scout', description: 'Find stories' } }] } }),
    { kind: 'agent', who: 'scout', text: 'Find stories' });
  assert.equal(activity({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'C:\\x\\Newsletter\\drafts\\002\\01-pitches.json' } }] } }).text, 'wrote drafts/002/01-pitches.json');
  assert.equal(activity({ type: 'result', is_error: false, duration_ms: 120000, result: 'ok' }).text, 'Finished in 2 min');
  assert.equal(activity({ type: 'user', message: { content: [{ type: 'tool_result', content: 'fine' }] } }), null);
});

test('.env parsing and the email preview', () => {
  assert.deepEqual(parseEnv('# c\nBUTTONDOWN_API_KEY="abc"\nSTUDIO_TEST_EMAIL=me@x.org\n'), { BUTTONDOWN_API_KEY: 'abc', STUDIO_TEST_EMAIL: 'me@x.org' });
  const h = mdToHtml('*pre*\n\n## Head\n\n**Why:** it [src](https://a.b/c)\n\n---\n\n- one\n- two');
  assert.match(h, /<em>pre<\/em>/);
  assert.match(h, /<h3>Head<\/h3>/);
  assert.match(h, /<a href="https:\/\/a.b\/c">src<\/a>/);
  assert.match(h, /<hr>/);
  assert.match(h, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.doesNotMatch(mdToHtml('<script>x</script>'), /<script>/);
});
