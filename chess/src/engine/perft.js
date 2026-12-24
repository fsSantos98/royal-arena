import { START_FEN } from './constants.js';
import { parseFen } from './fen.js';
import { generateLegalMoves } from './movegen.js';
import { moveToUci } from './pgn.js';

function perftInternal(board, depth) {
  if (depth === 0) return 1;
  const moves = generateLegalMoves(board);
  if (depth === 1) return moves.length;

  let nodes = 0;
  for (let i = 0; i < moves.length; i++) {
    board.makeMove(moves[i]);
    nodes += perftInternal(board, depth - 1);
    board.unmakeMove();
  }
  return nodes;
}

/**
 * Computes exact legal move tree leaf node count for a FEN (or Board) at `depth`.
 */
export function perft(fenOrBoard = START_FEN, depth = 1) {
  const board = typeof fenOrBoard === 'string' ? parseFen(fenOrBoard) : fenOrBoard.clone();
  return perftInternal(board, depth);
}

/**
 * Returns per-move node counts at `depth` for debugging/verification.
 */
export function divide(fenOrBoard = START_FEN, depth = 1) {
  const board = typeof fenOrBoard === 'string' ? parseFen(fenOrBoard) : fenOrBoard.clone();
  const moves = generateLegalMoves(board);
  const results = {};
  let total = 0;

  for (const m of moves) {
    const uci = moveToUci(m);
    let count = 1;
    if (depth > 1) {
      board.makeMove(m);
      count = perftInternal(board, depth - 1);
      board.unmakeMove();
    }
    results[uci] = count;
    total += count;
  }

  return { total, moves: results };
}
