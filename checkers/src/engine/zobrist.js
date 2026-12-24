/**
 * Royal Checkers Arena — 64-bit Zobrist Hashing (BigInt + 16-char Hex)
 */

import {
  ZOBRIST_PIECE_KEYS,
  ZOBRIST_TURN_KEY,
  ZOBRIST_VARIANT_KEY,
  createSplitMix64,
} from './constants.js';

export {
  ZOBRIST_PIECE_KEYS,
  ZOBRIST_TURN_KEY,
  ZOBRIST_VARIANT_KEY,
  createSplitMix64,
};

/**
 * Computes raw 64-bit BigInt Zobrist hash for a board, active turn and variant.
 */
export function computeZobristBigInt(board, turn = 'w', variant = 'BRAZILIAN') {
  let hash = 0n;
  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (piece !== null && piece !== undefined) {
      hash ^= ZOBRIST_PIECE_KEYS[piece][sq];
    }
  }
  hash ^= ZOBRIST_TURN_KEY[turn];
  hash ^= ZOBRIST_VARIANT_KEY[variant] ?? ZOBRIST_VARIANT_KEY.BRAZILIAN;
  return BigInt.asUintN(64, hash);
}

/**
 * Formats a 64-bit BigInt Zobrist hash as a 16-char lowercase hex string.
 */
export function formatZobristHex(hashBigInt) {
  return BigInt.asUintN(64, hashBigInt).toString(16).padStart(16, '0');
}

/**
 * Computes 16-character hex Zobrist hash string for CheckersState.
 */
export function computeZobristHash(board, turn = 'w', variant = 'BRAZILIAN') {
  return formatZobristHex(computeZobristBigInt(board, turn, variant));
}
