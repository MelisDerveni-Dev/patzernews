import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, standingsFromPgn, decisiveGames } from '../src/collect-lib.mjs';

const PGN = `[Event "T"]
[Round "1.1"]
[White "Alpha"]
[Black "Bravo"]
[Result "1-0"]
[GameURL "https://lichess.org/broadcast/t/r1/g1"]

1. e4 1-0

[Event "T"]
[Round "1.2"]
[White "Charlie"]
[Black "Delta"]
[Result "1/2-1/2"]

1. d4 1/2-1/2

[Event "T"]
[Round "2.1"]
[White "Bravo"]
[Black "Charlie"]
[Result "0-1"]

1. c4 0-1

[Event "T"]
[Round "2.2"]
[White "Delta"]
[Black "Alpha"]
[Result "*"]

1. Nf3 *`;

test('standings are computed from results, unfinished games ignored', () => {
  const s = standingsFromPgn(PGN);
  assert.deepEqual(s.map((r) => [r.player, r.score]), [
    ['Charlie', 1.5], ['Alpha', 1], ['Delta', 0.5], ['Bravo', 0],
  ]);
  assert.equal(s.find((r) => r.player === 'Alpha').games, 1);
});

test('decisive games keep their URL', () => {
  const d = decisiveGames(PGN);
  assert.equal(d.length, 2);
  assert.equal(d[0].url, 'https://lichess.org/broadcast/t/r1/g1');
});

test('RSS items are parsed, CDATA and entities decoded', () => {
  const xml = `<rss><channel><item><title><![CDATA[Gukesh &amp; Sindarov draw]]></title>
  <link>https://ex.com/a</link><pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate>
  <description>&lt;p&gt;Game 9&lt;/p&gt;</description></item></channel></rss>`;
  const [i] = parseFeed(xml);
  assert.equal(i.title, 'Gukesh & Sindarov draw');
  assert.equal(i.link, 'https://ex.com/a');
  assert.equal(i.date, '2026-12-04T10:00:00.000Z');
});

test('Atom entries with href links are parsed', () => {
  const xml = `<feed><entry><title>Broadcast news</title><link href="https://lichess.org/x"/>
  <published>2026-12-01T00:00:00Z</published><summary>s</summary></entry></feed>`;
  assert.equal(parseFeed(xml)[0].link, 'https://lichess.org/x');
});
