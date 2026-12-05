// A small, dependency-free chess move replayer.
// Purpose: turn an official PGN (fetched by code) into the FEN of a position, so the
// "Move to remember" board is computed from the game record, never typed by a model.
// It understands standard algebraic notation (SAN): piece moves with disambiguation,
// captures, castling, en passant, promotion, and it rejects illegal moves.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FILES = 'abcdefgh';
const sq = (name) => (Number(name[1]) - 1) * 8 + FILES.indexOf(name[0]);
const sqName = (i) => FILES[i % 8] + (Math.floor(i / 8) + 1);
const fileOf = (i) => i % 8, rankOf = (i) => Math.floor(i / 8);
const colorOf = (p) => (p === p.toUpperCase() ? 'w' : 'b');
const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;

const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const KING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

export function parseFen(fen) {
  const [placement, turn = 'w', castling = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
  const board = Array(64).fill(null);
  placement.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else board[(7 - i) * 8 + f++] = ch;
    }
  });
  return { board, turn, castling: castling === '-' ? '' : castling, ep: ep === '-' ? null : sq(ep), half: Number(half), full: Number(full) };
}

export function toFen(pos) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = '', empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.board[r * 8 + f];
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += p;
    }
    rows.push(row + (empty || ''));
  }
  return `${rows.join('/')} ${pos.turn} ${pos.castling || '-'} ${pos.ep === null ? '-' : sqName(pos.ep)} ${pos.half} ${pos.full}`;
}

// Can a piece standing on `from` reach `to` by its movement pattern (ignoring pins)?
function reaches(board, from, to, type) {
  const df = fileOf(to) - fileOf(from), dr = rankOf(to) - rankOf(from);
  if (type === 'N') return KNIGHT.some(([a, b]) => a === df && b === dr);
  if (type === 'K') return Math.max(Math.abs(df), Math.abs(dr)) === 1;
  const straight = df === 0 || dr === 0, diagonal = Math.abs(df) === Math.abs(dr);
  if ((type === 'R' && !straight) || (type === 'B' && !diagonal) || (type === 'Q' && !straight && !diagonal) || (df === 0 && dr === 0)) return false;
  const sf = Math.sign(df), sr = Math.sign(dr);
  for (let f = fileOf(from) + sf, r = rankOf(from) + sr; f !== fileOf(to) || r !== rankOf(to); f += sf, r += sr) {
    if (board[r * 8 + f]) return false;
  }
  return true;
}

function attacked(board, target, byColor) {
  const tf = fileOf(target), tr = rankOf(target);
  const at = (f, r) => (onBoard(f, r) ? board[r * 8 + f] : null);
  const own = (p, t) => p && colorOf(p) === byColor && p.toUpperCase() === t;
  const pawnRank = byColor === 'w' ? tr - 1 : tr + 1;
  if (own(at(tf - 1, pawnRank), 'P') || own(at(tf + 1, pawnRank), 'P')) return true;
  if (KNIGHT.some(([a, b]) => own(at(tf + a, tr + b), 'N'))) return true;
  if (KING.some(([a, b]) => own(at(tf + a, tr + b), 'K'))) return true;
  const slide = (dirs, types) => dirs.some(([a, b]) => {
    for (let f = tf + a, r = tr + b; onBoard(f, r); f += a, r += b) {
      const p = board[r * 8 + f];
      if (p) return colorOf(p) === byColor && types.includes(p.toUpperCase());
    }
    return false;
  });
  return slide(ROOK_DIRS, 'RQ') || slide(BISHOP_DIRS, 'BQ');
}

const kingSquare = (board, color) => board.findIndex((p) => p === (color === 'w' ? 'K' : 'k'));

function makeMove(pos, from, to, promo) {
  const board = pos.board.slice();
  const piece = board[from], type = piece.toUpperCase(), color = pos.turn;
  const capture = board[to] !== null || (type === 'P' && to === pos.ep);
  if (type === 'P' && to === pos.ep) board[to + (color === 'w' ? -8 : 8)] = null;
  board[to] = promo ? (color === 'w' ? promo : promo.toLowerCase()) : piece;
  board[from] = null;
  if (type === 'K' && Math.abs(fileOf(to) - fileOf(from)) === 2) {
    const kingside = fileOf(to) === 6, r = rankOf(from);
    board[r * 8 + (kingside ? 5 : 3)] = board[r * 8 + (kingside ? 7 : 0)];
    board[r * 8 + (kingside ? 7 : 0)] = null;
  }
  let castling = pos.castling;
  const drop = (chars) => { for (const c of chars) castling = castling.replace(c, ''); };
  if (type === 'K') drop(color === 'w' ? 'KQ' : 'kq');
  for (const s of [from, to]) drop({ 0: 'Q', 7: 'K', 56: 'q', 63: 'k' }[s] || '');
  return {
    board, castling,
    turn: color === 'w' ? 'b' : 'w',
    ep: type === 'P' && Math.abs(to - from) === 16 ? (from + to) / 2 : null,
    half: type === 'P' || capture ? 0 : pos.half + 1,
    full: color === 'b' ? pos.full + 1 : pos.full,
  };
}

const legal = (pos, next) => !attacked(next.board, kingSquare(next.board, pos.turn), next.turn);

export function applySan(pos, sanIn) {
  const san = sanIn.replace(/[+#!?]+$/g, '').replace(/^0-0/, 'O-O');
  const color = pos.turn, enemy = color === 'w' ? 'b' : 'w';
  const fail = (why) => { throw new Error(`illegal move ${sanIn} (${color === 'w' ? 'White' : 'Black'}, move ${pos.full}): ${why}`); };

  if (san === 'O-O' || san === 'O-O-O') {
    const kingside = san === 'O-O', r = color === 'w' ? 0 : 7, from = r * 8 + 4, to = r * 8 + (kingside ? 6 : 2);
    const right = kingside ? (color === 'w' ? 'K' : 'k') : (color === 'w' ? 'Q' : 'q');
    if (!pos.castling.includes(right)) fail('no castling right');
    const between = kingside ? [5, 6] : [1, 2, 3];
    if (between.some((f) => pos.board[r * 8 + f])) fail('pieces in the way');
    if ([4, kingside ? 5 : 3, kingside ? 6 : 2].some((f) => attacked(pos.board, r * 8 + f, enemy))) fail('king passes through check');
    return makeMove(pos, from, to);
  }

  const m = san.match(/^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=?([NBRQ]))?$/);
  if (!m) fail('unreadable');
  const [, pieceType = 'P', fromFile, fromRank, isCapture, target, promo] = m;
  const to = sq(target);
  const dest = pos.board[to];
  if (dest && colorOf(dest) === color) fail('own piece on target');

  const candidates = [];
  for (let from = 0; from < 64; from++) {
    const p = pos.board[from];
    if (!p || colorOf(p) !== color || p.toUpperCase() !== pieceType) continue;
    if (fromFile && fileOf(from) !== FILES.indexOf(fromFile)) continue;
    if (fromRank && rankOf(from) !== Number(fromRank) - 1) continue;
    if (pieceType === 'P') {
      const dir = color === 'w' ? 1 : -1, dr = rankOf(to) - rankOf(from), df = fileOf(to) - fileOf(from);
      if (isCapture) {
        if (!(Math.abs(df) === 1 && dr === dir && (dest || to === pos.ep))) continue;
      } else {
        const start = color === 'w' ? 1 : 6;
        const single = df === 0 && dr === dir && !dest;
        const double = df === 0 && dr === 2 * dir && rankOf(from) === start && !dest && !pos.board[from + 8 * dir];
        if (!single && !double) continue;
      }
      const lastRank = color === 'w' ? 7 : 0;
      if ((rankOf(to) === lastRank) !== Boolean(promo)) continue;
    } else if (!reaches(pos.board, from, to, pieceType)) continue;
    const next = makeMove(pos, from, to, promo);
    if (legal(pos, next)) candidates.push(next);
  }
  if (candidates.length === 0) fail('no piece can make it');
  if (candidates.length > 1) fail('ambiguous');
  return candidates[0];
}

// Replays SAN moves from a FEN. `plies` stops early (1 = after White's first move).
export function replay(fen, moves, { plies = moves.length } = {}) {
  let pos = parseFen(fen);
  for (const san of moves.slice(0, plies)) pos = applySan(pos, san);
  return { fen: toFen(pos), pos };
}

// Splits a multi-game PGN into { headers, moves[] }, dropping comments, variations, NAGs,
// move numbers and the result token.
export function parsePgnGames(pgn) {
  return pgn.split(/\r?\n\s*\r?\n(?=\[)/).map((block) => {
    const headers = {};
    for (const h of block.matchAll(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) headers[h[1]] = h[2];
    let text = block.replace(/^\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    let prev;
    do { prev = text; text = text.replace(/\([^()]*\)/g, ' '); } while (text !== prev);
    const moves = text.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/)
      .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
    return { headers, moves };
  }).filter((g) => g.moves.length || Object.keys(g.headers).length);
}
