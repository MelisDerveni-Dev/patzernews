import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateShape, validateVoice, validateSources, diffNewFacts, validateIssue } from '../src/validate.mjs';

const words = (n, w = 'move') => Array(n).fill(w).join(' ');

function goodIssue() {
  const story = (slug) => ({
    slug,
    tournament: 'Some Tournament 2026',
    headline: 'A clear headline about the event',
    body: words(60, 'played'),
    why: 'This result decides who qualifies for the Candidates next year.',
    watch_url: `https://lichess.org/broadcast/${slug}`,
    sources: [`https://example.com/${slug}`],
  });
  return {
    number: 1,
    date: '2026-12-07',
    practice: true,
    subject: 'Gukesh holds, Carlsen wins London',
    preheader: 'Two weeks of elite chess in four minutes.',
    intro: words(30, 'chess'),
    stories: [story('a-one'), story('b-two'), story('c-three')],
    move: { story: 'a-one', title: 'The quiet rook move', text: words(40, 'rook'), url: 'https://lichess.org/abc' },
    horizon: [
      { name: 'Event One', start: '2026-12-10', end: '2026-12-12', why: 'The last rated event of the year.', url: 'https://example.com/h1' },
      { name: 'Event Two', start: '2026-12-14', end: '2026-12-20', why: 'Rapid and blitz world titles at stake.', url: 'https://example.com/h2' },
    ],
  };
}

const allUrls = (issue) => new Set([
  ...issue.stories.flatMap((s) => [s.watch_url, ...s.sources]),
  issue.move.url,
  ...issue.horizon.map((h) => h.url),
]);

// ---------- Shape ----------
test('a good issue has no shape errors', () => {
  assert.deepEqual(validateShape(goodIssue()), []);
});

test('missing "why" is caught', () => {
  const i = goodIssue(); delete i.stories[0].why;
  assert.ok(validateShape(i).some((e) => e.includes('stories[0].why')));
});

test('too few stories is caught', () => {
  const i = goodIssue(); i.stories = i.stories.slice(0, 2);
  assert.ok(validateShape(i).some((e) => e.includes('stories')));
});

test('story body over 130 words is caught', () => {
  const i = goodIssue(); i.stories[1].body = words(131);
  assert.ok(validateShape(i).some((e) => e.includes('stories[1].body')));
});

test('move pointing at an unknown story is caught', () => {
  const i = goodIssue(); i.move.story = 'nope';
  assert.ok(validateShape(i).some((e) => e.includes('move.story')));
});

test('duplicate slugs are caught', () => {
  const i = goodIssue(); i.stories[1].slug = 'a-one';
  assert.ok(validateShape(i).some((e) => e.includes('slug')));
});

test('non-https URL is caught', () => {
  const i = goodIssue(); i.stories[0].sources = ['ftp://x.y'];
  assert.ok(validateShape(i).some((e) => e.includes('sources')));
});

// ---------- Voice ----------
test('emoji is caught', () => {
  assert.ok(validateVoice('What a game 🔥').length > 0);
});

test('first person singular is caught', () => {
  assert.ok(validateVoice('I think this was the best game.').length > 0);
  assert.ok(validateVoice("I'm sure he wins.").length > 0);
});

test('hype words are caught', () => {
  assert.ok(validateVoice('An absolutely insane finish.').length > 0);
  assert.ok(validateVoice('A game-changer for the title race.').length > 0);
});

// ---------- Audience: don't talk down (lecture slide 21) ----------
test('defining known terms is caught', () => {
  for (const bad of [
    'Blitz is a fast form of chess.',
    'A tiebreak is when players are tied and play faster games.',
    'The Elo rating is a number that measures strength.',
    'Castling is a special move.',
  ]) assert.ok(validateVoice(bad).length > 0, bad);
});

test('good sentences that mention known terms pass', () => {
  for (const good of [
    'Blitz decided the title after four drawn classical games.',
    'The tiebreak went to Armageddon, where Black had draw odds.',
    'His rating crossed 2800 for the first time.',
    'We think the endgame was lost long before move 60.',
  ]) assert.deepEqual(validateVoice(good), [], good);
});

// ---------- Sources ----------
test('all URLs opened = no source errors', () => {
  const i = goodIssue();
  assert.deepEqual(validateSources(i, allUrls(i)), []);
});

test('a made-up link nobody opened is rejected', () => {
  const i = goodIssue();
  const opened = allUrls(i);
  i.stories[2].sources.push('https://made-up.example/never-opened');
  const errs = validateSources(i, opened);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /never-opened/);
});

test('URL matching ignores trailing slash and fragment', () => {
  const i = goodIssue();
  const opened = new Set([...allUrls(i)].map((u) => u + '/#top'));
  assert.deepEqual(validateSources(i, opened), []);
});

// ---------- Voice editor added nothing ----------
test('voice editor adding a number is caught', () => {
  const before = goodIssue();
  const after = structuredClone(before);
  after.stories[0].body = before.stories[0].body + ' He scored 7.5 points.';
  assert.ok(diffNewFacts(before, after).some((e) => e.includes('7.5')));
});

test('voice editor adding a URL is caught', () => {
  const before = goodIssue();
  const after = structuredClone(before);
  after.stories[0].sources.push('https://new.example/x');
  assert.ok(diffNewFacts(before, after).length > 0);
});

test('pure rewording passes the added-nothing check', () => {
  const before = goodIssue();
  const after = structuredClone(before);
  after.stories[0].headline = 'A sharper headline about the same event';
  assert.deepEqual(diffNewFacts(before, after), []);
});

// ---------- All together ----------
test('validateIssue combines every check', () => {
  const i = goodIssue();
  i.intro = 'I loved this 🔥 ' + words(10);
  const errs = validateIssue(i, { opened: allUrls(i) });
  assert.ok(errs.length >= 2);
});

// ---------- Optional FEN on the move ----------
test('move.fen is optional: an issue without it still passes', () => {
  const issue = goodIssue();
  assert.equal(issue.move.fen, undefined);
  assert.deepEqual(validateShape(issue), []);
});

test('a valid move.fen passes, full or placement only', () => {
  for (const fen of ['1r6/5p2/5kp1/7p/1p5P/6P1/5PK1/3R4 w - - 0 41', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', '8/8/8/4k3/8/8/8/4K3 b']) {
    const issue = goodIssue();
    issue.move.fen = fen;
    assert.deepEqual(validateShape(issue), [], fen);
  }
});

test('a malformed move.fen is caught', () => {
  for (const fen of ['', 'hello', '8/8/8/8/8/8/8/8 w', '9/8/8/4k3/8/8/8/4K3 w', '8/8/8/4k3/8/8/8/4K3 x', '8/8/8/4k3/8/8/8/4KK2 w', 42]) {
    const issue = goodIssue();
    issue.move.fen = fen;
    assert.ok(validateShape(issue).some((e) => e.startsWith('move.fen')), String(fen));
  }
});
