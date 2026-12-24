/**
 * Royal Checkers Arena — Board State Management & Cloning
 */

import {
  VARIANTS,
  NUM_SQUARES,
  isDarkSquare,
  rowOf,
  colOf,
  sqOf,
  sqToAlgebraic,
  algebraicToSq,
} from './constants.js';
import { computeZobristHash } from './zobrist.js';
import { generateLegalMoves } from './movegen.js';

export { rowOf, colOf, sqOf, isDarkSquare, sqToAlgebraic, algebraicToSq };

export function normalizeVariant(variant = VARIANTS.BRAZILIAN) {
  const v = String(variant || VARIANTS.BRAZILIAN).toUpperCase();
  if (v !== VARIANTS.BRAZILIAN && v !== VARIANTS.CLASSIC) {
    throw new Error(`Variante inválida: ${variant}. Use BRAZILIAN ou CLASSIC.`);
  }
  return v;
}

export function createEmptyBoard() {
  return Array(NUM_SQUARES).fill(null);
}

/**
 * Standard 8x8 initial board:
 * - Black men ('b') on dark squares of rows 0, 1, 2 (ranks 8, 7, 6)
 * - White men ('w') on dark squares of rows 5, 6, 7 (ranks 3, 2, 1)
 */
export function createInitialBoard() {
  const board = createEmptyBoard();
  for (let sq = 0; sq < NUM_SQUARES; sq++) {
    if (!isDarkSquare(sq)) continue;
    const r = rowOf(sq);
    if (r <= 2) board[sq] = 'b';
    else if (r >= 5) board[sq] = 'w';
  }
  return board;
}

export function countPieces(board) {
  let wMen = 0;
  let wQueens = 0;
  let bMen = 0;
  let bQueens = 0;
  for (let sq = 0; sq < NUM_SQUARES; sq++) {
    const p = board[sq];
    if (p === 'w') wMen++;
    else if (p === 'W') wQueens++;
    else if (p === 'b') bMen++;
    else if (p === 'B') bQueens++;
  }
  return { wMen, wQueens, bMen, bQueens };
}

export function cloneBoard(board) {
  return board.slice();
}

export function cloneMove(move) {
  if (!move) return null;
  return {
    from: move.from,
    to: move.to,
    path: move.path.slice(),
    captures: move.captures.slice(),
    promoted: Boolean(move.promoted),
    notation: move.notation,
  };
}

export function cloneState(state) {
  return {
    variant: state.variant,
    board: state.board.slice(),
    turn: state.turn,
    moveNumber: state.moveNumber,
    ply: state.ply,
    queenMovesWithoutAction: state.queenMovesWithoutAction,
    zobristHash: state.zobristHash,
    positionCounts: { ...state.positionCounts },
    legalMoves: state.legalMoves.map(cloneMove),
    lastMove: cloneMove(state.lastMove),
    status: state.status,
    winner: state.winner,
    termination: state.termination,
    counts: { ...state.counts },
    history: state.history.map(cloneMove),
  };
}

/**
 * Builds a complete CheckersState from custom board/turn/variant (used for puzzles, tests, initial state).
 */
export function createStateFromPosition({
  variant = VARIANTS.BRAZILIAN,
  board,
  turn = 'w',
  moveNumber = 1,
  ply = 0,
  queenMovesWithoutAction = 0,
  positionCounts = null,
  lastMove = null,
  history = [],
} = {}) {
  const normVariant = normalizeVariant(variant);
  if (!Array.isArray(board) || board.length !== NUM_SQUARES) {
    throw new Error('Board deve ter exatamente 64 posições');
  }
  if (turn !== 'w' && turn !== 'b') {
    throw new Error(`Turno inválido: ${turn}`);
  }

  const nextBoard = board.slice();
  const counts = countPieces(nextBoard);
  const zobristHash = computeZobristHash(nextBoard, turn, normVariant);
  const nextPositionCounts = positionCounts ? { ...positionCounts } : { [zobristHash]: 1 };
  const legalMoves = generateLegalMoves({ board: nextBoard, turn, variant: normVariant });

  let status = 'IN_PROGRESS';
  let winner = null;
  let termination = null;

  const turnPieces = turn === 'w' ? counts.wMen + counts.wQueens : counts.bMen + counts.bQueens;
  if (turnPieces === 0) {
    status = 'FINISHED';
    winner = turn === 'w' ? 'b' : 'w';
    termination = 'ELIMINATION';
  } else if (legalMoves.length === 0) {
    status = 'FINISHED';
    winner = turn === 'w' ? 'b' : 'w';
    termination = 'NO_LEGAL_MOVES';
  }

  return {
    variant: normVariant,
    board: nextBoard,
    turn,
    moveNumber,
    ply,
    queenMovesWithoutAction,
    zobristHash,
    positionCounts: nextPositionCounts,
    legalMoves,
    lastMove: cloneMove(lastMove),
    status,
    winner,
    termination,
    counts,
    history: history.map(cloneMove),
  };
}

/**
 * Creates the standard initial CheckersState for BRAZILIAN or CLASSIC variant.
 */
export function createInitialState(variant = VARIANTS.BRAZILIAN) {
  return createStateFromPosition({
    variant,
    board: createInitialBoard(),
    turn: 'w',
    moveNumber: 1,
    ply: 0,
    queenMovesWithoutAction: 0,
  });
}
