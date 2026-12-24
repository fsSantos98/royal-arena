/**
 * Constants, piece encodings, coordinate helpers, and deterministic Zobrist keys.
 */

export const EMPTY = 0;

// Piece types (bits 0..2)
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

// Color bit (bit 3)
export const WHITE_BIT = 0;
export const BLACK_BIT = 8;

// Encoded pieces
export const WP = PAWN;
export const WN = KNIGHT;
export const WB = BISHOP;
export const WR = ROOK;
export const WQ = QUEEN;
export const WK = KING;

export const BP = BLACK_BIT | PAWN;
export const BN = BLACK_BIT | KNIGHT;
export const BB = BLACK_BIT | BISHOP;
export const BR = BLACK_BIT | ROOK;
export const BQ = BLACK_BIT | QUEEN;
export const BK = BLACK_BIT | KING;

export const PIECE_CHARS = {
  [WP]: 'P', [WN]: 'N', [WB]: 'B', [WR]: 'R', [WQ]: 'Q', [WK]: 'K',
  [BP]: 'p', [BN]: 'n', [BB]: 'b', [BR]: 'r', [BQ]: 'q', [BK]: 'k',
};

export const CHAR_TO_PIECE = {
  P: WP, N: WN, B: WB, R: WR, Q: WQ, K: WK,
  p: BP, n: BN, b: BB, r: BR, q: BQ, k: BK,
};

export const TYPE_TO_CHAR = {
  [PAWN]: 'p',
  [KNIGHT]: 'n',
  [BISHOP]: 'b',
  [ROOK]: 'r',
  [QUEEN]: 'q',
  [KING]: 'k',
};

export const CHAR_TO_TYPE = {
  p: PAWN,
  n: KNIGHT,
  b: BISHOP,
  r: ROOK,
  q: QUEEN,
  k: KING,
};

export const PIECE_VALUES = {
  [PAWN]: 100,
  [KNIGHT]: 320,
  [BISHOP]: 330,
  [ROOK]: 500,
  [QUEEN]: 900,
  [KING]: 0,
};

// Castling bitmasks
export const CASTLE_WK = 1;
export const CASTLE_WQ = 2;
export const CASTLE_BK = 4;
export const CASTLE_BQ = 8;

// Castling mask per square to clear rights on move/capture
export const CASTLING_MASK = new Uint8Array(64).fill(15);
CASTLING_MASK[60] = 15 ^ (CASTLE_WK | CASTLE_WQ); // e1
CASTLING_MASK[63] = 15 ^ CASTLE_WK;               // h1
CASTLING_MASK[56] = 15 ^ CASTLE_WQ;               // a1
CASTLING_MASK[4] = 15 ^ (CASTLE_BK | CASTLE_BQ);  // e8
CASTLING_MASK[7] = 15 ^ CASTLE_BK;                // h8
CASTLING_MASK[0] = 15 ^ CASTLE_BQ;                // a8

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function pieceType(piece) {
  return piece & 7;
}

export function pieceColor(piece) {
  if (piece === 0) return null;
  return (piece & BLACK_BIT) ? 'b' : 'w';
}

export function makePiece(color, type) {
  return (color === 'b' ? BLACK_BIT : WHITE_BIT) | type;
}

export function fileOf(sq) {
  return sq & 7;
}

export function rankOf(sq) {
  return sq >> 3; // 0 = rank 8, 7 = rank 1
}

export function sqToAlgebraic(sq) {
  if (sq < 0 || sq > 63) return '-';
  return 'abcdefgh'[sq & 7] + (8 - (sq >> 3));
}

export function algebraicToSq(str) {
  if (!str || str === '-' || str.length < 2) return -1;
  const f = str.charCodeAt(0) - 97;
  const r = 8 - (str.charCodeAt(1) - 48);
  if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
  return (r << 3) | f;
}

// Precomputed attack tables for Knights and Kings
export const KNIGHT_ATTACKS = Array.from({ length: 64 }, () => []);
export const KING_ATTACKS = Array.from({ length: 64 }, () => []);

const KNIGHT_DELTAS = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];

const KING_DELTAS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

for (let sq = 0; sq < 64; sq++) {
  const r = sq >> 3;
  const f = sq & 7;
  for (const [dr, df] of KNIGHT_DELTAS) {
    const nr = r + dr;
    const nf = f + df;
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      KNIGHT_ATTACKS[sq].push((nr << 3) | nf);
    }
  }
  for (const [dr, df] of KING_DELTAS) {
    const nr = r + dr;
    const nf = f + df;
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      KING_ATTACKS[sq].push((nr << 3) | nf);
    }
  }
}

export const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
export const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
export const QUEEN_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS];

// Deterministic 64-bit Zobrist keys (SplitMix64)
function createSplitMix64(seed) {
  let state = BigInt(seed);
  const mask64 = 0xFFFFFFFFFFFFFFFFn;
  return function next() {
    state = (state + 0x9E3779B97F4A7C15n) & mask64;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & mask64;
    z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & mask64;
    return (z ^ (z >> 31n)) & mask64;
  };
}

const nextRand64 = createSplitMix64(0x123456789ABCDEF0n);

// Indexed by [piece (0..15)][sq (0..63)]
export const ZOBRIST_PIECES = Array.from({ length: 16 }, () => {
  const arr = new BigUint64Array(64);
  for (let i = 0; i < 64; i++) arr[i] = nextRand64();
  return arr;
});

export const ZOBRIST_SIDE = nextRand64();
export const ZOBRIST_CASTLING = new BigUint64Array(16);
for (let i = 0; i < 16; i++) ZOBRIST_CASTLING[i] = nextRand64();

export const ZOBRIST_EP = new BigUint64Array(8);
for (let i = 0; i < 8; i++) ZOBRIST_EP[i] = nextRand64();
