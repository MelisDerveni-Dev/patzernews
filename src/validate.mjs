// Code checks for a PatzerNews issue. See CONTRACT.md.
// Rules live here, in code, not only in the agents' prompts (lecture slide 20).

const wordCount = (s) => (typeof s === 'string' ? s.trim().split(/\s+/).filter(Boolean).length : 0);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isHttps = (v) => typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v);
// Optional diagram position: placement, then optionally side to move and the remaining FEN fields.
const isFen = (v) => {
  if (typeof v !== 'string') return false;
  const [place, turn, ...rest] = v.trim().split(/\s+/);
  const ranks = (place || '').split('/');
  if (ranks.length !== 8 || (turn !== undefined && !/^[wb]$/.test(turn)) || rest.length > 4) return false;
  if (!ranks.every((r) => /^[pnbrqkPNBRQK1-8]+$/.test(r) && [...r].reduce((n, c) => n + (/\d/.test(c) ? +c : 1), 0) === 8)) return false;
  return (place.match(/K/g) || []).length === 1 && (place.match(/k/g) || []).length === 1;
};

// ---------------------------------------------------------------- Shape
export function validateShape(issue) {
  const errs = [];
  const need = (cond, msg) => { if (!cond) errs.push(msg); };
  const chars = (path, v, min, max) => {
    if (!isStr(v)) return errs.push(`${path}: missing or not text`);
    need(v.length >= min && v.length <= max, `${path}: ${v.length} chars, must be ${min}-${max}`);
  };
  const wordsIn = (path, v, min, max) => {
    if (!isStr(v)) return errs.push(`${path}: missing or not text`);
    const n = wordCount(v);
    need(n >= min && n <= max, `${path}: ${n} words, must be ${min}-${max}`);
  };
  const url = (path, v) => need(isHttps(v), `${path}: must be an https URL`);

  if (!issue || typeof issue !== 'object') return ['issue: not an object'];
  need(Number.isInteger(issue.number) && issue.number >= 0, 'number: must be an integer >= 0');
  need(isDate(issue.date), 'date: must be YYYY-MM-DD');
  need(typeof issue.practice === 'boolean', 'practice: must be true or false');
  chars('subject', issue.subject, 10, 70);
  chars('preheader', issue.preheader, 10, 110);
  wordsIn('intro', issue.intro, 10, 60);

  const stories = Array.isArray(issue.stories) ? issue.stories : [];
  need(stories.length >= 3 && stories.length <= 4, `stories: ${stories.length} items, must be 3-4`);
  const slugs = new Set();
  stories.forEach((s, i) => {
    const p = `stories[${i}]`;
    if (!s || typeof s !== 'object') return errs.push(`${p}: not an object`);
    need(typeof s.slug === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.slug), `${p}.slug: must be kebab-case`);
    need(!slugs.has(s.slug), `${p}.slug: duplicate "${s.slug}"`);
    slugs.add(s.slug);
    chars(`${p}.tournament`, s.tournament, 3, 100);
    chars(`${p}.headline`, s.headline, 10, 90);
    wordsIn(`${p}.body`, s.body, 40, 130);
    wordsIn(`${p}.why`, s.why, 10, 45);
    url(`${p}.watch_url`, s.watch_url);
    const src = Array.isArray(s.sources) ? s.sources : [];
    need(src.length >= 1 && src.length <= 4, `${p}.sources: ${src.length} items, must be 1-4`);
    src.forEach((u, j) => url(`${p}.sources[${j}]`, u));
    if (s.standings !== undefined) {
      need(Array.isArray(s.standings) && s.standings.length <= 8, `${p}.standings: must be a list of at most 8 rows`);
      (Array.isArray(s.standings) ? s.standings : []).forEach((r, j) =>
        need(r && isStr(r.player) && typeof r.score === 'number', `${p}.standings[${j}]: needs player and numeric score`));
    }
  });

  const m = issue.move;
  if (!m || typeof m !== 'object') errs.push('move: missing');
  else {
    need(slugs.has(m.story), `move.story: "${m.story}" is not a story slug`);
    chars('move.title', m.title, 5, 80);
    wordsIn('move.text', m.text, 20, 80);
    url('move.url', m.url);
    if (m.fen !== undefined) need(isFen(m.fen), 'move.fen: must be a valid FEN (8 ranks of 8 squares, one king each, w or b to move)');
  }

  const hz = Array.isArray(issue.horizon) ? issue.horizon : [];
  need(hz.length >= 2 && hz.length <= 5, `horizon: ${hz.length} items, must be 2-5`);
  hz.forEach((h, i) => {
    const p = `horizon[${i}]`;
    chars(`${p}.name`, h?.name, 3, 100);
    need(isDate(h?.start) && isDate(h?.end), `${p}: start and end must be YYYY-MM-DD`);
    wordsIn(`${p}.why`, h?.why, 5, 30);
    url(`${p}.url`, h?.url);
  });
  return errs;
}

// ---------------------------------------------------------------- Voice + audience
const HYPE = ['insane', 'incredible', 'unbelievable', 'mind-blowing', 'jaw-dropping', 'game-changer', 'game changer',
  'epic', 'legendary', 'must-see', "you won't believe", 'shocking', 'literally'];

// Terms our reader (a 1200-2000 club player) already knows. Defining them talks down to them.
const KNOWN_TERMS = '(?:elo\\s+)?(?:rating|blitz|rapid|bullet|classical|tiebreaks?|tie-breaks?|armageddon|swiss|round[- ]robin|' +
  'grandmasters?|gm|fide|stalemate|castling|en passant|checkmate|zugzwang|opening|endgame|fen|pgn|norm|candidates)';
const TALK_DOWN = new RegExp(`\\b(?:a|an|the)?\\s*${KNOWN_TERMS}\\s+(?:is|are|means|refers to)\\s+(?:a|an|the|when|where|how|what)\\b`, 'i');

export function validateVoice(text, where = 'text') {
  const errs = [];
  if (!isStr(text)) return errs;
  if (/\p{Extended_Pictographic}/u.test(text)) errs.push(`${where}: no emoji`);
  if (/\bI(?:['’](?:m|ve|d|ll))?\b/.test(text) || /\b(?:me|my|mine)\b/i.test(text))
    errs.push(`${where}: no first person singular ("we" is fine)`);
  const low = text.toLowerCase();
  for (const w of HYPE) if (low.includes(w)) errs.push(`${where}: hype word "${w}"`);
  const m = text.match(TALK_DOWN);
  if (m) errs.push(`${where}: explains something the reader already knows ("${m[0].trim()}…")`);
  return errs;
}

function proseFields(issue) {
  const out = [['subject', issue.subject], ['preheader', issue.preheader], ['intro', issue.intro]];
  (issue.stories || []).forEach((s, i) => {
    out.push([`stories[${i}].headline`, s?.headline], [`stories[${i}].body`, s?.body], [`stories[${i}].why`, s?.why]);
  });
  if (issue.move) out.push(['move.title', issue.move.title], ['move.text', issue.move.text]);
  (issue.horizon || []).forEach((h, i) => out.push([`horizon[${i}].why`, h?.why]));
  return out;
}

// ---------------------------------------------------------------- Sources
export function normalizeUrl(u) {
  try {
    const x = new URL(String(u).trim());
    x.hash = '';
    for (const k of [...x.searchParams.keys()]) if (k.startsWith('utm_')) x.searchParams.delete(k);
    let s = `${x.protocol}//${x.host.toLowerCase()}${x.pathname.replace(/\/+$/, '')}${x.search}`;
    return s.replace(/^http:/, 'https:');
  } catch { return String(u); }
}

export function citedUrls(issue) {
  const urls = [];
  (issue.stories || []).forEach((s) => { urls.push(s.watch_url, ...(s.sources || [])); });
  if (issue.move) urls.push(issue.move.url);
  (issue.horizon || []).forEach((h) => urls.push(h.url));
  return urls.filter(isStr);
}

// `opened` = URLs that code saw being fetched: the collector's pool + the WebFetch hook log.
export function validateSources(issue, opened) {
  const ok = new Set([...opened].map(normalizeUrl));
  return [...new Set(citedUrls(issue))]
    .filter((u) => !ok.has(normalizeUrl(u)))
    .map((u) => `sources: ${u} was never opened by the collector or an agent`);
}

// ---------------------------------------------------------------- Voice editor added nothing
function collectFacts(obj, acc = { urls: new Set(), nums: new Set() }) {
  if (typeof obj === 'string') {
    for (const u of obj.match(/https?:\/\/\S+/g) || []) acc.urls.add(normalizeUrl(u));
    const prose = obj.replace(/https?:\/\/\S+/g, ' ');
    for (const n of prose.match(/\d+(?:[.,]\d+)?|½/g) || []) acc.nums.add(n.replace(',', '.'));
  } else if (typeof obj === 'number') acc.nums.add(String(obj));
  else if (obj && typeof obj === 'object') for (const v of Object.values(obj)) collectFacts(v, acc);
  return acc;
}

export function diffNewFacts(before, after) {
  const a = collectFacts(before), b = collectFacts(after);
  const errs = [];
  for (const u of b.urls) if (!a.urls.has(u)) errs.push(`voice edit added a URL: ${u}`);
  for (const n of b.nums) if (!a.nums.has(n)) errs.push(`voice edit added a number: ${n}`);
  return errs;
}

// ---------------------------------------------------------------- All checks
export function validateIssue(issue, { opened, before } = {}) {
  const errs = validateShape(issue);
  for (const [where, text] of proseFields(issue)) errs.push(...validateVoice(text, where));
  if (opened) errs.push(...validateSources(issue, opened));
  if (before) errs.push(...diffNewFacts(before, issue));
  return errs;
}
