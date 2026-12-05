// Usage: node scripts/fen.mjs <lichess broadcast game URL> <move, e.g. 14...d4 or 13.Be3>
// Fetches the round's official PGN (code, not a model), finds the game by its GameURL,
// replays it to just after the named move, checks that move really is the one played there,
// and prints the position as FEN, ready for "move.fen" in an issue.
import { START_FEN, parsePgnGames, replay } from '../src/chess.mjs';

const [gameUrl, moveArg] = process.argv.slice(2);
const m = moveArg?.match(/^(\d+)(\.\.\.|\.)(\S+)$/);
const ids = gameUrl?.match(/lichess\.org\/broadcast\/[^/]+\/[^/]+\/([A-Za-z0-9]{8})\/([A-Za-z0-9]{8})/);
if (!ids || !m) {
  console.error('usage: node scripts/fen.mjs <https://lichess.org/broadcast/<tour>/<round>/<roundId>/<gameId>> <14...d4 | 13.Be3>');
  process.exit(2);
}
const [, roundId, gameId] = ids;
const [, num, dots, san] = m;
const plies = (Number(num) - 1) * 2 + (dots === '...' ? 2 : 1);

const url = `https://lichess.org/api/broadcast/round/${roundId}.pgn`;
const res = await fetch(url, { headers: { 'User-Agent': 'PatzerNews-fen/0.1 (student newsletter project)' } });
if (!res.ok) { console.error(`could not fetch ${url}: HTTP ${res.status}`); process.exit(1); }
const games = parsePgnGames(await res.text());
const game = games.find((g) => (g.headers.GameURL || g.headers.ChapterURL || '').includes(gameId));
if (!game) { console.error(`game ${gameId} not found in round ${roundId} (${games.length} games)`); process.exit(1); }

const played = game.moves[plies - 1];
const strip = (s) => s?.replace(/[+#!?]+$/, '');
if (strip(played) !== strip(san)) {
  console.error(`move ${num}${dots} in ${game.headers.White}–${game.headers.Black} is ${played}, not ${san}`);
  process.exit(1);
}
const { fen } = replay(game.headers.FEN || START_FEN, game.moves, { plies });
console.log(`${game.headers.White} – ${game.headers.Black}, after ${num}${dots}${played}`);
console.log(`source: ${url}`);
console.log(fen);
