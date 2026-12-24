/**
 * Royal Checkers Arena — Engine Constants, Coordinates & Deterministic Zobrist Keys
 */

export const WHITE = 'w';
export const BLACK = 'b';

export const PIECES = Object.freeze({
  W_MAN: 'w',
  W_KING: 'W',
  B_MAN: 'b',
  B_KING: 'B',
});

export const PIECE_LIST = Object.freeze(['w', 'W', 'b', 'B']);

export const VARIANTS = Object.freeze({
  BRAZILIAN: 'BRAZILIAN',
  CLASSIC: 'CLASSIC',
});

export const BOARD_SIZE = 8;
export const NUM_SQUARES = 64;

export const FILES = 'abcdefgh';

// All 4 diagonal directions: [dRow, dCol]
export const DIAG_DIRS = Object.freeze([
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
]);

// Forward movement directions per color
export const FORWARD_DIRS = Object.freeze({
  w: Object.freeze([
    [-1, -1],
    [-1, 1],
  ]),
  b: Object.freeze([
    [1, -1],
    [1, 1],
  ]),
});

// Promotion row per color (row 0 = rank 8 for White, row 7 = rank 1 for Black)
export const PROMOTION_ROW = Object.freeze({
  w: 0,
  b: 7,
});

// Draw rule thresholds in plies (half-moves)
export const QUEEN_DRAW_PLIES = Object.freeze({
  BRAZILIAN: 40, // 20 full moves
  CLASSIC: 80,   // 40 full moves
});

export function rowOf(sq) {
  return sq >> 3;
}

export function colOf(sq) {
  return sq & 7;
}

export function sqOf(row, col) {
  return (row << 3) | col;
}

export function inBounds(row, col) {
  return row >= 0 && row < 8 && col >= 0 && col < 8;
}

export function isDarkSquare(sq) {
  const r = sq >> 3;
  const c = sq & 7;
  return ((r + c) & 1) === 1;
}

export const DARK_SQUARES = Object.freeze(
  Array.from({ length: 64 }, (_, sq) => sq).filter((sq) => isDarkSquare(sq))
);

export const DARK_SQUARE_MASK = Object.freeze(
  Array.from({ length: 64 }, (_, sq) => isDarkSquare(sq))
);

export function sqToAlgebraic(sq) {
  if (sq < 0 || sq >= 64) {
    throw new RangeError(`Square index out of range: ${sq}`);
  }
  const r = sq >> 3;
  const c = sq & 7;
  return `${FILES[c]}${8 - r}`;
}

export function algebraicToSq(notation) {
  if (typeof notation !== 'string' || notation.length !== 2) {
    throw new Error(`Notação de casa inválida: ${notation}`);
  }
  const col = FILES.indexOf(notation[0].toLowerCase());
  const rank = Number(notation[1]);
  if (col === -1 || !Number.isInteger(rank) || rank < 1 || rank > 8) {
    throw new Error(`Notação de casa inválida: ${notation}`);
  }
  const row = 8 - rank;
  return (row << 3) | col;
}

export function pieceColor(piece) {
  if (piece === 'w' || piece === 'W') return 'w';
  if (piece === 'b' || piece === 'B') return 'b';
  return null;
}

export function isKing(piece) {
  return piece === 'W' || piece === 'B';
}

export function isMan(piece) {
  return piece === 'w' || piece === 'b';
}

export function opponentOf(color) {
  return color === 'w' ? 'b' : 'w';
}

export function promotePiece(color) {
  return color === 'w' ? 'W' : 'B';
}

/**
 * Deterministic SplitMix64 PRNG returning unsigned 64-bit BigInt values.
 */
export function createSplitMix64(seed = 0x9e3779b97f4a7c15n) {
  let state = BigInt.asUintN(64, BigInt(seed));
  return function next() {
    state = BigInt.asUintN(64, state + 0x9e3779b97f4a7c15n);
    let z = state;
    z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n);
    z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94d049bb133111ebn);
    z = BigInt.asUintN(64, z ^ (z >> 31n));
    return z;
  };
}

// Precomputed deterministic Zobrist keys
const nextRand = createSplitMix64(0x2026c4ec4e95a811n);

export const ZOBRIST_PIECE_KEYS = Object.freeze({
  w: Object.freeze(Array.from({ length: 64 }, () => nextRand())),
  W: Object.freeze(Array.from({ length: 64 }, () => nextRand())),
  b: Object.freeze(Array.from({ length: 64 }, () => nextRand())),
  B: Object.freeze(Array.from({ length: 64 }, () => nextRand())),
});

export const ZOBRIST_TURN_KEY = Object.freeze({
  w: nextRand(),
  b: nextRand(),
});

export const ZOBRIST_VARIANT_KEY = Object.freeze({
  BRAZILIAN: nextRand(),
  CLASSIC: nextRand(),
});
