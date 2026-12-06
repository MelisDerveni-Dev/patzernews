import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { conversation, stepsFromRun, stepsFromMessages, ago } from '../src/studio-conversation.mjs';

// The real hand-ins of issue 001.
const dir = new URL('../drafts/001/', import.meta.url);
const files = readdirSync(dir).map((name) => ({ name, text: readFileSync(new URL(name, dir), 'utf8'), mtime: new Date('2026-12-05T10:00:00Z') }));

test('issue 001 hand-ins become a conversation in pipeline order', () => {
  const msgs = conversation(files, { briefs: { critic: 'Reads the draft like a tough editor.' } });
  assert.deepEqual(msgs.map((m) => m.who), ['Scout', 'Editor', 'Researcher', 'Researcher', 'Researcher', 'Researcher', 'Writer', 'Critic', 'Test reader', 'Fact-checker', 'Fact-checker', 'Voice editor']);
  const by = (file) => msgs.find((m) => m.file === file);
  assert.match(by('02-plan.json').text, /^Picked 4 stories and the Move to remember\.$/);
  assert.match(by('04-draft.json').text, /^Wrote a draft: ".+", 4 stories\.$/);
  assert.equal(by('05-critique.md').text, 'Sent the draft back with 8 notes.');
  assert.equal(by('05-critique.md').brief, 'Reads the draft like a tough editor.');
  assert.equal(by('07-factcheck-round1.md').result, 'FIX');
  assert.match(by('07-factcheck.md').text, /^Passed the draft/);
  assert.equal(by('07-factcheck.md').to, 'everyone');
  assert.match(by('03-research-sindarov-leads-gukesh-geneva.md').text, /: OK, \d+ facts tied to sources\.$/);
});

test('final checks and unknown files', () => {
  const msgs = conversation([{ name: 'notes.txt', text: 'x' }], { final: { name: '001.json', errors: ['a', 'b'] } });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].text, '2 problems left before it can be approved.');
  assert.equal(conversation([], { final: { name: 'x', errors: [] } })[0].text, 'Every check passes. The draft is ready for you.');
});

test('a broken hand-in does not crash the screen', () => {
  const msgs = conversation([{ name: '01-pitches.json', text: '{not json' }, { name: '04-draft.json', text: '' }]);
  assert.equal(msgs[0].text, 'Pitched 0 possible stories.');
  assert.match(msgs[1].text, /^Wrote a draft: "\?"/);
});

test('steps: agent hand-offs are headings, commands are the technical log', () => {
  const s = stepsFromRun([
    { t: '06:01', kind: 'agent', who: 'scout', text: 'Find stories' },
    { t: '06:02', kind: 'file', who: 'agent', text: 'wrote drafts/002/01-pitches.json' },
    { t: '06:03', kind: 'command', who: 'orchestrator', text: 'npm run collect' },
    { t: '06:04', kind: 'error', text: 'boom' },
  ]);
  assert.deepEqual(s.map((x) => x.level), ['head', 'line', 'tech', 'error']);
  assert.equal(s[0].text, 'Scout · Find stories');
  assert.equal(stepsFromMessages([{ who: 'Critic', tag: 'Review of the draft', text: 'ok', time: 1 }]).length, 2);
});

test('relative times', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  assert.equal(ago('2026-12-06T11:59:30Z', now), 'just now');
  assert.equal(ago('2026-12-06T11:30:00Z', now), '30 min ago');
  assert.equal(ago('2026-12-06T08:00:00Z', now), '4 h ago');
  assert.equal(ago('2026-12-04T12:00:00Z', now), '2 d ago');
});
