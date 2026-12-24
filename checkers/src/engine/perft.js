/**
 * Royal Checkers Arena — Perft & Divide for Mathematical MoveGen Verification
 */

import { applyMove } from './rules.js';

/**
 * Counts leaf nodes at given depth from state.
 */
export function perft(state, depth) {
  if (depth <= 0) return 1;
  if (state.status !== 'IN_PROGRESS') return 0;

  const moves = state.legalMoves;
  if (depth === 1) return moves.length;

  let nodes = 0;
  for (let i = 0; i < moves.length; i++) {
    const nextState = applyMove(state, moves[i]);
    nodes += perft(nextState, depth - 1);
  }
  return nodes;
}

/**
 * Returns per-move node breakdown at depth.
 */
export function divide(state, depth) {
  if (depth <= 0) {
    return { total: 1, moves: [] };
  }
  const moves = state.legalMoves;
  const breakdown = [];
  let total = 0;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const nextState = applyMove(state, move);
    const nodes = depth === 1 ? 1 : perft(nextState, depth - 1);
    total += nodes;
    breakdown.push({
      notation: move.notation,
      from: move.from,
      to: move.to,
      nodes,
    });
  }

  return { total, moves: breakdown };
}
