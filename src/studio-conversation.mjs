// Turns a newsroom's hand-in files into "the conversation" (who handed what to whom) and a
// "step by step" timeline, for Studio's activity screen. Pure functions: the server reads the files.

const ROLE = {
  '01': { who: 'Scout', agent: 'scout', to: 'editor', tag: 'Pitches' },
  '02': { who: 'Editor', agent: 'editor', to: 'everyone', tag: 'The line-up' },
  '03': { who: 'Researcher', agent: 'researcher', to: 'writer', tag: 'Research' },
  '04': { who: 'Writer', agent: 'writer', to: 'critic', tag: 'First draft' },
  '05': { who: 'Critic', agent: 'critic', to: 'writer', tag: 'Review of the draft' },
  '06': { who: 'Test reader', agent: 'test-reader', to: 'writer', tag: 'Reader test' },
  '07': { who: 'Fact-checker', agent: 'fact-checker', to: 'writer', tag: 'Fact-check' },
  '08': { who: 'Voice editor', agent: 'voice-editor', to: 'everyone', tag: 'Polish' },
  '09': { who: 'You', agent: null, to: 'the writer', tag: 'Your edits' },
};

const json = (t) => { try { return JSON.parse(t); } catch { return null; } };
const numbered = (t) => (t.match(/^\d+\.\s/gm) || []).length;
const firstLines = (t, n = 6) => t.split('\n').filter((l) => /^\d+\.\s/.test(l)).slice(0, n).map((l) => l.replace(/^\d+\.\s*/, '').replace(/\*\*/g, '').replace(/`/g, '').slice(0, 170));
const pretty = (slug) => slug.replace(/-/g, ' ');
const plural = (n, w) => `${n} ${n === 1 ? w : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`}`;

// files: [{ name, text, mtime }] from drafts/NNN/ ; briefs: { agentName: one-line description }
export function conversation(files, { briefs = {}, final = null } = {}) {
  const msgs = [];
  // Researchers' notes are named by slug; the editor's plan says which tournament each slug is.
  const plan = json(files.find((f) => f.name === '02-plan.json')?.text || '') || {};
  const names = Object.fromEntries((plan.stories || []).map((s) => [s.slug, s.tournament]));
  for (const f of [...files].sort((a, b) => a.name.localeCompare(b.name))) {
    const r = ROLE[f.name.slice(0, 2)];
    if (!r) continue;
    const m = { who: r.who, to: r.to, tag: r.tag, time: f.mtime, file: f.name, brief: r.agent ? briefs[r.agent] || '' : '', text: '', details: [] };
    const t = f.text || '';
    if (f.name === '01-pitches.json') {
      const p = json(t)?.pitches || [];
      m.text = `Pitched ${plural(p.length, 'possible story')}.`;
      m.details = p.map((x) => `${x.tournament}: ${String(x.angle || '').slice(0, 150)}`);
    } else if (f.name === '02-plan.json') {
      const p = json(t) || {};
      const s = p.stories || [];
      m.text = `Picked ${plural(s.length, 'story')}${p.move ? ' and the Move to remember' : ''}.`;
      m.details = [...s.map((x) => x.tournament), ...(p.issue_angle ? [`Angle: ${p.issue_angle}`] : [])];
    } else if (f.name.startsWith('03-research-')) {
      const slug = f.name.slice(12, -3);
      const verdict = (t.match(/^VERDICT:\s*(\w+)/m) || [])[1] || 'done';
      const facts = (t.match(/^- /gm) || []).length;
      m.text = `Checked ${names[slug] || `"${pretty(slug)}"`}: ${verdict}, ${plural(facts, 'fact')} tied to sources.`;
      m.details = t.split('\n').filter((l) => l.startsWith('- ')).slice(0, 5).map((l) => l.slice(2, 200));
      m.verdict = verdict;
    } else if (f.name === '04-draft.json') {
      const d = json(t) || {};
      m.text = `Wrote a draft: "${d.subject || '?'}", ${plural((d.stories || []).length, 'story')}.`;
      m.details = (d.stories || []).map((s) => s.headline);
    } else if (f.name === '05-critique.md') {
      const n = numbered(t);
      m.text = n ? `Sent the draft back with ${plural(n, 'note')}.` : 'Passed the draft.';
      m.details = firstLines(t);
    } else if (f.name === '06-reader.md') {
      const n = numbered(t);
      m.text = n ? `Read it as a subscriber: ${plural(n, 'note')}.` : 'Read it as a subscriber: no problems.';
      m.details = firstLines(t);
    } else if (f.name.startsWith('07-factcheck')) {
      const result = (t.match(/^RESULT:\s*(\w+)/m) || [])[1] || '?';
      const bad = (t.match(/\|\s*(WRONG|UNSUPPORTED)\s*\|/g) || []).length;
      const round = f.name.includes('round1') ? ' (round 1)' : '';
      if (result === 'PASS') { m.to = 'everyone'; m.text = `Passed the draft${round}: every claim matches its source.`; }
      else m.text = `Found ${plural(bad, 'claim')} to fix${round}.`;
      m.details = t.split('\n').filter((l) => /\|\s*(WRONG|UNSUPPORTED)\s*\|/.test(l)).slice(0, 6).map((l) => l.split('|').map((c) => c.trim()).filter(Boolean).slice(1, 4).join(' · ').slice(0, 200));
      m.result = result;
    } else if (f.name === '08-final.json') {
      m.text = 'Polished the wording. Code checked that it added no number or link.';
    } else if (f.name === '09-human-edits.md') {
      const rounds = (t.match(/^## /gm) || []).length;
      const fields = (t.match(/^- \*\*/gm) || []).length;
      m.text = `${plural(rounds, 'round')} of edits${fields ? `, ${plural(fields, 'field')} changed` : ''}.`;
      m.details = t.split('\n').filter((l) => /^- \*\*|^> /.test(l)).slice(0, 6).map((l) => l.replace(/^- \*\*|\*\*$|^> /g, ''));
    } else continue;
    msgs.push(m);
  }
  if (final) msgs.push({ who: 'Code checks', to: 'you', tag: 'Final checks', time: final.mtime, file: final.name, brief: 'Shape, voice, audience, sources, links: the rules that live in code.', text: final.errors?.length ? `${plural(final.errors.length, 'problem')} left before it can be approved.` : 'Every check passes. The draft is ready for you.', details: final.errors || [] });
  return msgs;
}

// The run log of one newsroom job (activity() lines) → steps. Agent hand-offs are headings,
// files and pages are normal lines, commands and raw output are the "technical log".
export function stepsFromRun(lines) {
  return lines.map((l) => {
    if (l.kind === 'agent') return { t: l.t, level: 'head', text: `${cap(l.who)} · ${l.text}` };
    if (l.kind === 'done' || l.kind === 'start') return { t: l.t, level: 'head', text: l.text };
    if (l.kind === 'error') return { t: l.t, level: 'error', text: l.text };
    if (['file', 'fetch', 'search'].includes(l.kind)) return { t: l.t, level: 'line', text: `${cap(l.who || '')} ${l.text}`.trim() };
    return { t: l.t, level: 'tech', text: l.text };
  });
}

// Without a run log (e.g. a newsroom run outside Studio), the hand-ins give the timeline.
export function stepsFromMessages(msgs) {
  return msgs.map((m) => [{ t: m.time, level: 'head', text: `${m.who} · ${m.tag}` }, { t: m.time, level: 'line', text: m.text }]).flat();
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1).replace(/-/g, ' ') : s);

export function ago(date, now = new Date()) {
  if (!date) return '';
  const s = Math.max(0, (now - new Date(date)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
