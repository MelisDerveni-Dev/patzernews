import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START_FEN, replay, parsePgnGames } from '../src/chess.mjs';

const after = (moves, fen = START_FEN) => replay(fen, moves.split(/\s+/)).fen;

test('Ruy Lopez: board, castling rights, clocks', () => {
  assert.equal(after('e4 e5 Nf3 Nc6 Bb5 a6'),
    'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4');
});

test('kingside castling moves king and rook and drops both white rights', () => {
  assert.equal(after('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6'),
    'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 w kq - 6 5');
});

test('queenside castling', () => {
  assert.equal(after('O-O-O', 'r3k3/8/8/8/8/8/8/R3K2R w KQq - 0 1'),
    'r3k3/8/8/8/8/8/8/2KR3R b q - 1 1');
});

test('double pawn push sets the en passant square, and en passant captures', () => {
  assert.equal(after('e4 a6 e5 d5'), 'rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
  assert.equal(after('e4 a6 e5 d5 exd6'), 'rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3');
});

test('promotion', () => {
  assert.equal(after('a8=Q', '8/P7/8/8/8/8/8/k6K w - - 0 1'), 'Q7/8/8/8/8/8/8/k6K b - - 0 1');
});

test('file disambiguation', () => {
  assert.equal(after('Nf3 a6 d3 a5 Nbd2'), 'rnbqkbnr/1ppppppp/8/p7/8/3P1N2/PPPNPPPP/R1BQKB1R b KQkq - 1 3');
});

test('a pinned piece cannot move, so "Ne4" means the unpinned knight', () => {
  assert.equal(after('Ne4', '4k3/8/8/8/1b6/8/3N1N2/4K3 w - - 0 1'), '4k3/8/8/8/1b2N3/8/3N4/4K3 b - - 1 1');
});

test('check and annotation marks are ignored', () => {
  assert.equal(after('e4!? e5 Qh5 Nc6 Bc4 Nf6?? Qxf7#'),
    'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4');
});

test('an illegal or impossible move throws with its move number', () => {
  assert.throws(() => after('e4 e5 Ke3'), /Ke3/);
  assert.throws(() => after('Nf6'), /Nf6/);
});

test('replay can stop after a given ply and reports the move number', () => {
  const r = replay(START_FEN, 'e4 e5 Nf3 Nc6'.split(' '), { plies: 3 });
  assert.equal(r.fen, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
});

test('PGN parsing: headers, moves, comments, variations, NAGs and results stripped', () => {
  const pgn = `[Event "T"]
[White "A"]
[Black "B"]
[GameURL "https://lichess.org/x"]

1. e4 { [%clk 1:59:00] } e5 2. Nf3 (2. f4 exf4) Nc6 $1 3. Bb5 1-0

[Event "T"]
[White "C"]
[Black "D"]

1. d4 d5 *`;
  const games = parsePgnGames(pgn);
  assert.equal(games.length, 2);
  assert.equal(games[0].headers.GameURL, 'https://lichess.org/x');
  assert.deepEqual(games[0].moves, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  assert.deepEqual(games[1].moves, ['d4', 'd5']);
});
