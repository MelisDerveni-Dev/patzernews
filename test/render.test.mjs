import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseFen, boardSvg, renderIssue, renderIndex, renderEmail } from '../src/render.mjs';
import { validateShape } from '../src/validate.mjs';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sample = JSON.parse(await readFile(new URL('./fixtures/sample/000.json', import.meta.url), 'utf8'));
const cfg = { title: 'PatzerNews', tagline: 'Elite chess.', site_url: 'https://example.com', base: '', buttondown_username: '' };

// ---------- FEN parsing ----------
test('parseFen reads the start position square by square', () => {
  const p = parseFen(START);
  assert.equal(p.turn, 'w');
  assert.equal(p.board.length, 8);
  assert.deepEqual(p.board[0], ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r']); // rank 8, a to h
  assert.deepEqual(p.board[7], ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R']); // rank 1
  assert.deepEqual(p.board[4], Array(8).fill(null));
});

test('parseFen accepts a bare placement field and defaults to white to move', () => {
  const p = parseFen('8/8/8/4k3/8/8/8/4K3');
  assert.equal(p.turn, 'w');
  assert.equal(p.board[3][4], 'k');
});

test('parseFen returns null for malformed input', () => {
  for (const bad of ['', 'not a fen', '8/8/8/8/8/8/8 w', '9/8/8/8/8/8/8/8 w', 'rnbqkbnr/ppppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w', '8/8/8/8/8/8/8/7X w', '8/8/8/8/8/8/8/8 x']) {
    assert.equal(parseFen(bad), null, bad);
  }
});

// ---------- Board SVG ----------
const count = (s, re) => (s.match(re) || []).length;

test('boardSvg draws 64 squares, every piece and the coordinates', () => {
  const svg = boardSvg(START);
  assert.match(svg, /^<svg[^>]+viewBox="-?\d+ -?\d+ \d+ \d+"/);
  assert.equal(count(svg, /<rect class="sq (?:light|dark)"/g), 64);
  assert.equal(count(svg, /class="pc /g), 32);
  for (const c of 'abcdefgh12345678') assert.match(svg, new RegExp(`class="coord[^"]*">${c}<`));
});

test('boardSvg puts the coordinates in a gutter outside the 8x8 squares', () => {
  const svg = boardSvg(START);
  const coords = [...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"[^>]*class="coord">(.)</g)];
  assert.equal(coords.length, 16);
  for (const [, x, y, c] of coords) {
    if (/\d/.test(c)) assert.ok(+x < 0, `rank ${c} is left of the board`);
    else assert.ok(+y > 360, `file ${c} is below the board`);
  }
  const [x0, y0, w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  assert.ok(x0 < -10 && y0 + h > 370 && w === h, 'the viewBox includes the gutter and stays square');
});

test('boardSvg is accessible: role img, a title and an aria-label that lists the pieces and side to move', () => {
  const svg = boardSvg('8/8/8/4k3/8/8/4P3/4K3 b - - 0 1');
  assert.match(svg, /role="img"/);
  assert.match(svg, /<title>[^<]+<\/title>/);
  const label = svg.match(/aria-label="([^"]+)"/)[1];
  assert.match(label, /White: king e1, pawn e2/);
  assert.match(label, /Black: king e5/);
  assert.match(label, /Black to move/);
});

test('boardSvg shows the board from the side to move', () => {
  // White to move: a8 is top-left, so the e1 king sits in file 5, bottom row.
  const w = boardSvg('8/8/8/8/8/8/8/4K2k w - - 0 1');
  // Black to move: h1 is top-left, so the e1 king sits in file 4, top row.
  const b = boardSvg('8/8/8/8/8/8/8/4K2k b - - 0 1');
  const at = (svg) => svg.match(/data-sq="e1"[^>]*transform="translate\((\d+) (\d+)\)"/).slice(1).map(Number);
  const [wx, wy] = at(w), [bx, by] = at(b);
  assert.ok(wx > bx, 'e1 is further right from white’s side');
  assert.ok(wy > by, 'e1 is at the bottom from white’s side, at the top from black’s');
});

test('boardSvg escapes the caller-supplied label and rejects bad FEN', () => {
  assert.match(boardSvg(START, { label: 'A <b> & "c"' }), /A &lt;b&gt; &amp; &quot;c&quot;/);
  assert.throws(() => boardSvg('nonsense'), /FEN/);
});

// ---------- Pages ----------
test('the sample fixture passes the shape checks and carries a FEN', () => {
  assert.deepEqual(validateShape(sample), []);
  assert.ok(parseFen(sample.move.fen));
});

test('renderIssue draws the board only when the move has a FEN', () => {
  assert.match(renderIssue(sample, cfg), /<svg[^>]+class="board"/);
  const noFen = structuredClone(sample);
  delete noFen.move.fen;
  const html = renderIssue(noFen, cfg);
  assert.doesNotMatch(html, /class="board"/);
  assert.match(html, /Move to remember/);
});

test('long standings tables run full width; short ones float beside the text', () => {
  assert.match(renderIssue(sample, cfg), /class="story-body has-table"/);
  const long = structuredClone(sample);
  long.stories[0].standings = Array.from({ length: 6 }, (_, i) => ({ player: `Player ${i}`, score: 6 - i }));
  assert.doesNotMatch(renderIssue(long, cfg), /class="story-body has-table"/);
  assert.equal((renderIssue(long, cfg).match(/<tr[ >]/g) || []).length, 7); // header + 6 rows
  assert.match(renderEmail(long, cfg), /Player 5 1/); // the email keeps every row
});

test('renderIndex and renderEmail still work with and without issues', () => {
  assert.match(renderIndex([sample], cfg), /SAMPLE: Varga takes Riverside/);
  assert.match(renderIndex([], cfg), /first issue/i);
  const md = renderEmail(sample, cfg);
  assert.match(md, /\*\*Move to remember\*\*/);
  assert.doesNotMatch(md, /<svg/);
});

// ---------- Real-content layout ----------
test('a full-width standings table comes after the story text, not before it', () => {
  const long = structuredClone(sample);
  long.stories[0].standings = Array.from({ length: 6 }, (_, i) => ({ player: `Player ${i}`, score: 6 - i }));
  const html = renderIssue(long, cfg);
  const story = html.slice(html.indexOf('id="riverside-invitational"'));
  assert.ok(story.indexOf('<table') > story.indexOf('Anna Varga trailed'), 'table after the body');
  assert.ok(story.indexOf('<table') < story.indexOf('class="why"'), 'table before Why it matters');
});

test('long official tournament names are trimmed in labels and kept whole in a title', () => {
  const long = structuredClone(sample);
  long.stories[0].tournament = 'FIDE World Chess Championship 2026 (Gukesh vs Sindarov)';
  long.stories[1].tournament = 'FIDE World Junior Chess Championship 2026 | Open';
  const html = renderIssue(long, cfg);
  assert.match(html, /title="FIDE World Chess Championship 2026 \(Gukesh vs Sindarov\)">FIDE World Chess Championship 2026</);
  assert.match(html, />FIDE World Junior Chess Championship 2026</);
  // "In this issue" lists the headlines
  assert.match(html, /<a href="#northport-open"><span class="n">02<\/span><span>Fifteen-year-old Mira Sato/);
});

test('without a FEN the home hero shows the lead story standings, not a filler board', () => {
  const noFen = structuredClone(sample);
  delete noFen.move.fen;
  const html = renderIndex([noFen], cfg);
  assert.doesNotMatch(html, /class="board"/);
  assert.match(html, /class="hero-card"[\s\S]*Varga, Anna/);
  noFen.stories.forEach((s) => delete s.standings);
  assert.match(renderIndex([noFen], cfg), /class="hero-card move-card"[\s\S]*Ortiz–Varga, move 41/);
  assert.match(renderIndex([sample], cfg), /<svg[^>]+class="board"/);
});
