/**
 * Royal Checkers Arena — Rule Application, Promotion, Draw & Win Detection
 */

import {
  VARIANTS,
  QUEEN_DRAW_PLIES,
  isKing,
  opponentOf,
  promotePiece,
} from './constants.js';
import { countPieces, cloneMove } from './board.js';
import { computeZobristHash } from './zobrist.js';
import { generateLegalMoves, generateUnfilteredCaptures } from './movegen.js';
import { parseMoveNotation } from './notation.js';

function createRuleError(code, message) {
  const err = new Error(message);
  err.statusCode = 400;
  err.code = code;
  return err;
}

function pathsEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Matches a move input ({ from, to, path } or notation string) against state.legalMoves.
 * Returns { move, errorCode, errorMessage }.
 */
export function resolveMove(state, moveInput) {
  if (!state || state.status !== 'IN_PROGRESS') {
    return {
      move: null,
      errorCode: 'GAME_FINISHED',
      errorMessage: 'A partida já foi encerrada.',
    };
  }

  let from;
  let to;
  let path = null;

  if (typeof moveInput === 'string') {
    try {
      const parsed = parseMoveNotation(moveInput);
      from = parsed.from;
      to = parsed.to;
      path = parsed.path;
    } catch (err) {
      return {
        move: null,
        errorCode: 'INVALID_NOTATION',
        errorMessage: err.message,
      };
    }
  } else if (moveInput && typeof moveInput === 'object') {
    if (typeof moveInput.notation === 'string' && moveInput.from === undefined) {
      return resolveMove(state, moveInput.notation);
    }
    from = Number(moveInput.from);
    to = Number(moveInput.to);
    if (Array.isArray(moveInput.path) && moveInput.path.length >= 2) {
      path = moveInput.path.map(Number);
      if (Number.isNaN(from)) from = path[0];
      if (Number.isNaN(to)) to = path[path.length - 1];
    }
  }

  if (!Number.isInteger(from) || !Number.isInteger(to)) {
    return {
      move: null,
      errorCode: 'INVALID_MOVE_FORMAT',
      errorMessage: 'Lance inválido: informe índices from e to válidos.',
    };
  }

  const legalMoves = state.legalMoves || [];

  // Exact path match if path provided
  if (path) {
    const exact = legalMoves.find((m) => pathsEqual(m.path, path));
    if (exact) return { move: exact, errorCode: null, errorMessage: null };
  }

  // Match by from + to
  const matchingByFromTo = legalMoves.filter((m) => m.from === from && m.to === to);
  if (matchingByFromTo.length === 1 && !path) {
    return { move: matchingByFromTo[0], errorCode: null, errorMessage: null };
  }

  if (matchingByFromTo.length > 1) {
    return {
      move: null,
      errorCode: 'AMBIGUOUS_MOVE',
      errorMessage: 'Múltiplos caminhos de captura possíveis para este destino. Especifique o trajeto completo.',
    };
  }

  // Diagnose illegal move reason (mandatory capture vs majority rule)
  const hasMandatoryCaptures = legalMoves.length > 0 && legalMoves[0].captures.length > 0;
  if (hasMandatoryCaptures) {
    if (state.variant === VARIANTS.BRAZILIAN) {
      const allCaptures = generateUnfilteredCaptures(state.board, state.turn, state.variant);
      const attemptedSmallerCapture = allCaptures.find((m) =>
        path ? pathsEqual(m.path, path) : (m.from === from && m.to === to)
      );
      if (attemptedSmallerCapture) {
        return {
          move: null,
          errorCode: 'ILLEGAL_MOVE_MAJORITY',
          errorMessage: 'Você deve realizar a captura de maior número de peças.',
        };
      }
    }
    return {
      move: null,
      errorCode: 'ILLEGAL_MOVE_CAPTURE_REQUIRED',
      errorMessage: 'Captura obrigatória disponível na posição.',
    };
  }

  return {
    move: null,
    errorCode: 'ILLEGAL_MOVE',
    errorMessage: 'Lance ilegal para a posição atual.',
  };
}

/**
 * Finds a matching legal move or throws a structured rule error.
 */
export function findLegalMove(state, moveInput) {
  const { move, errorCode, errorMessage } = resolveMove(state, moveInput);
  if (!move) {
    throw createRuleError(errorCode, errorMessage);
  }
  return move;
}

/**
 * Applies a legal move to a CheckersState and returns the next immutable CheckersState.
 */
export function applyMove(state, moveInput) {
  const move = findLegalMove(state, moveInput);
  const nextBoard = state.board.slice();
  const movingPiece = nextBoard[move.from];

  nextBoard[move.from] = null;
  for (let i = 0; i < move.captures.length; i++) {
    nextBoard[move.captures[i]] = null;
  }
  nextBoard[move.to] = move.promoted ? promotePiece(state.turn) : movingPiece;

  const nextTurn = opponentOf(state.turn);
  const nextPly = state.ply + 1;
  const nextMoveNumber = state.turn === 'b' ? state.moveNumber + 1 : state.moveNumber;

  const isQuietQueenMove = isKing(movingPiece) && move.captures.length === 0;
  const nextQueenMovesWithoutAction = isQuietQueenMove ? state.queenMovesWithoutAction + 1 : 0;

  const counts = countPieces(nextBoard);
  const zobristHash = computeZobristHash(nextBoard, nextTurn, state.variant);
  const positionCounts = { ...state.positionCounts };
  positionCounts[zobristHash] = (positionCounts[zobristHash] || 0) + 1;

  const nextLegalMoves = generateLegalMoves({
    board: nextBoard,
    turn: nextTurn,
    variant: state.variant,
  });

  const oppPieces = nextTurn === 'w' ? counts.wMen + counts.wQueens : counts.bMen + counts.bQueens;
  const drawLimit = QUEEN_DRAW_PLIES[state.variant] || 40;

  let status = 'IN_PROGRESS';
  let winner = null;
  let termination = null;

  if (oppPieces === 0) {
    status = 'FINISHED';
    winner = state.turn;
    termination = 'ELIMINATION';
  } else if (nextLegalMoves.length === 0) {
    status = 'FINISHED';
    winner = state.turn;
    termination = 'NO_LEGAL_MOVES';
  } else if (nextQueenMovesWithoutAction >= drawLimit) {
    status = 'FINISHED';
    winner = 'DRAW';
    termination = 'TWENTY_MOVE_RULE';
  } else if (positionCounts[zobristHash] >= 3) {
    status = 'FINISHED';
    winner = 'DRAW';
    termination = 'THREEFOLD_REPETITION';
  }

  const appliedMove = cloneMove(move);
  const history = state.history.map(cloneMove);
  history.push(appliedMove);

  return {
    variant: state.variant,
    board: nextBoard,
    turn: nextTurn,
    moveNumber: nextMoveNumber,
    ply: nextPly,
    queenMovesWithoutAction: nextQueenMovesWithoutAction,
    zobristHash,
    positionCounts,
    legalMoves: status === 'FINISHED' ? [] : nextLegalMoves,
    lastMove: appliedMove,
    status,
    winner,
    termination,
    counts,
    history,
  };
}
