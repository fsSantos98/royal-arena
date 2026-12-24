/**
 * Royal Checkers Arena — Legal Move Generator (BRAZILIAN & CLASSIC)
 *
 * Implements:
 * - Mandatory captures in both variants
 * - BRAZILIAN: backward & forward man captures, flying queen captures/moves,
 *   majority rule (lei da maioria), promotion only when stopping on back rank
 * - CLASSIC: forward-only man captures, short queen (1 square),
 *   immediate promotion ending the turn, no majority rule
 * - Virtual obstacles: captured pieces stay on board until chain completes
 */

import {
  VARIANTS,
  DIAG_DIRS,
  FORWARD_DIRS,
  PROMOTION_ROW,
  NUM_SQUARES,
  rowOf,
  colOf,
  sqOf,
  inBounds,
  isDarkSquare,
  pieceColor,
  isKing,
  opponentOf,
} from './constants.js';
import { formatMoveNotation } from './notation.js';

function makeMoveObject(from, path, captures, promoted) {
  const to = path[path.length - 1];
  return {
    from,
    to,
    path,
    captures,
    promoted,
    notation: formatMoveNotation(path, captures),
  };
}

/**
 * Recursive DFS for Man captures.
 */
function findManCaptures({
  workBoard,
  startSq,
  sq,
  turn,
  opp,
  variant,
  promoRow,
  capturedSet,
  path,
  captures,
  results,
}) {
  const r = rowOf(sq);
  const c = colOf(sq);
  const dirs = variant === VARIANTS.BRAZILIAN ? DIAG_DIRS : FORWARD_DIRS[turn];
  let foundContinuation = false;

  for (let i = 0; i < dirs.length; i++) {
    const [dr, dc] = dirs[i];
    const mr = r + dr;
    const mc = c + dc;
    const lr = r + 2 * dr;
    const lc = c + 2 * dc;

    if (!inBounds(lr, lc)) continue;

    const midSq = sqOf(mr, mc);
    const midPiece = workBoard[midSq];
    if (!midPiece || pieceColor(midPiece) !== opp || capturedSet.has(midSq)) continue;

    const landSq = sqOf(lr, lc);
    if (workBoard[landSq] !== null) continue;

    foundContinuation = true;
    capturedSet.add(midSq);
    path.push(landSq);
    captures.push(midSq);

    // CLASSIC: landing on promotion row crowns immediately and terminates the capture chain
    if (variant === VARIANTS.CLASSIC && lr === promoRow) {
      results.push(makeMoveObject(startSq, path.slice(), captures.slice(), true));
    } else {
      findManCaptures({
        workBoard,
        startSq,
        sq: landSq,
        turn,
        opp,
        variant,
        promoRow,
        capturedSet,
        path,
        captures,
        results,
      });
    }

    path.pop();
    captures.pop();
    capturedSet.delete(midSq);
  }

  if (!foundContinuation && captures.length > 0) {
    const finalRow = rowOf(sq);
    const promoted = finalRow === promoRow;
    results.push(makeMoveObject(startSq, path.slice(), captures.slice(), promoted));
  }
}

/**
 * Recursive DFS for Flying Queen captures (BRAZILIAN).
 */
function findFlyingQueenCaptures({
  workBoard,
  startSq,
  sq,
  turn,
  opp,
  capturedSet,
  path,
  captures,
  results,
}) {
  const r = rowOf(sq);
  const c = colOf(sq);
  let foundContinuation = false;

  for (let i = 0; i < DIAG_DIRS.length; i++) {
    const [dr, dc] = DIAG_DIRS[i];
    let step = 1;

    while (true) {
      const sr = r + step * dr;
      const sc = c + step * dc;
      if (!inBounds(sr, sc)) break;

      const scanSq = sqOf(sr, sc);
      const scanPiece = workBoard[scanSq];

      if (scanPiece === null) {
        step++;
        continue;
      }

      // Blocked by own piece or already-captured virtual obstacle
      if (pieceColor(scanPiece) !== opp || capturedSet.has(scanSq)) {
        break;
      }

      // Found an uncaptured enemy piece at scanSq; collect consecutive empty landing squares beyond it
      const enemySq = scanSq;
      const landings = [];
      let landStep = step + 1;
      while (true) {
        const lr = r + landStep * dr;
        const lc = c + landStep * dc;
        if (!inBounds(lr, lc)) break;
        const landSq = sqOf(lr, lc);
        if (workBoard[landSq] !== null) break;
        landings.push(landSq);
        landStep++;
      }

      if (landings.length > 0) {
        foundContinuation = true;
        capturedSet.add(enemySq);
        captures.push(enemySq);

        for (let j = 0; j < landings.length; j++) {
          const landSq = landings[j];
          path.push(landSq);
          findFlyingQueenCaptures({
            workBoard,
            startSq,
            sq: landSq,
            turn,
            opp,
            capturedSet,
            path,
            captures,
            results,
          });
          path.pop();
        }

        captures.pop();
        capturedSet.delete(enemySq);
      }

      // Cannot jump over two pieces in a single straight segment
      break;
    }
  }

  if (!foundContinuation && captures.length > 0) {
    results.push(makeMoveObject(startSq, path.slice(), captures.slice(), false));
  }
}

/**
 * Recursive DFS for Short Queen captures (CLASSIC).
 */
function findShortQueenCaptures({
  workBoard,
  startSq,
  sq,
  opp,
  capturedSet,
  path,
  captures,
  results,
}) {
  const r = rowOf(sq);
  const c = colOf(sq);
  let foundContinuation = false;

  for (let i = 0; i < DIAG_DIRS.length; i++) {
    const [dr, dc] = DIAG_DIRS[i];
    const mr = r + dr;
    const mc = c + dc;
    const lr = r + 2 * dr;
    const lc = c + 2 * dc;

    if (!inBounds(lr, lc)) continue;

    const midSq = sqOf(mr, mc);
    const midPiece = workBoard[midSq];
    if (!midPiece || pieceColor(midPiece) !== opp || capturedSet.has(midSq)) continue;

    const landSq = sqOf(lr, lc);
    if (workBoard[landSq] !== null) continue;

    foundContinuation = true;
    capturedSet.add(midSq);
    path.push(landSq);
    captures.push(midSq);

    findShortQueenCaptures({
      workBoard,
      startSq,
      sq: landSq,
      opp,
      capturedSet,
      path,
      captures,
      results,
    });

    path.pop();
    captures.pop();
    capturedSet.delete(midSq);
  }

  if (!foundContinuation && captures.length > 0) {
    results.push(makeMoveObject(startSq, path.slice(), captures.slice(), false));
  }
}

function generateAllCaptures(board, turn, variant) {
  const opp = opponentOf(turn);
  const promoRow = PROMOTION_ROW[turn];
  const rawCaptures = [];

  for (let sq = 0; sq < NUM_SQUARES; sq++) {
    if (!isDarkSquare(sq)) continue;
    const piece = board[sq];
    if (!piece || pieceColor(piece) !== turn) continue;

    // Lift moving piece from origin so multi-jump cycles back to startSq are permitted,
    // while keeping enemy pieces on workBoard as virtual obstacles until end of chain.
    const workBoard = board.slice();
    workBoard[sq] = null;
    const capturedSet = new Set();
    const path = [sq];
    const captures = [];

    if (!isKing(piece)) {
      findManCaptures({
        workBoard,
        startSq: sq,
        sq,
        turn,
        opp,
        variant,
        promoRow,
        capturedSet,
        path,
        captures,
        results: rawCaptures,
      });
    } else if (variant === VARIANTS.BRAZILIAN) {
      findFlyingQueenCaptures({
        workBoard,
        startSq: sq,
        sq,
        turn,
        opp,
        capturedSet,
        path,
        captures,
        results: rawCaptures,
      });
    } else {
      findShortQueenCaptures({
        workBoard,
        startSq: sq,
        sq,
        opp,
        capturedSet,
        path,
        captures,
        results: rawCaptures,
      });
    }
  }

  if (rawCaptures.length === 0) return [];

  // Deduplicate by exact path + capture sequence
  const seen = new Set();
  const deduped = [];
  for (let i = 0; i < rawCaptures.length; i++) {
    const m = rawCaptures[i];
    const key = `${m.path.join(',')}|${m.captures.join(',')}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(m);
    }
  }

  if (variant === VARIANTS.BRAZILIAN) {
    let maxCap = 0;
    for (let i = 0; i < deduped.length; i++) {
      if (deduped[i].captures.length > maxCap) {
        maxCap = deduped[i].captures.length;
      }
    }
    return deduped.filter((m) => m.captures.length === maxCap);
  }

  return deduped;
}

function generateQuietMoves(board, turn, variant) {
  const promoRow = PROMOTION_ROW[turn];
  const moves = [];

  for (let sq = 0; sq < NUM_SQUARES; sq++) {
    if (!isDarkSquare(sq)) continue;
    const piece = board[sq];
    if (!piece || pieceColor(piece) !== turn) continue;

    const r = rowOf(sq);
    const c = colOf(sq);

    if (!isKing(piece)) {
      const dirs = FORWARD_DIRS[turn];
      for (let i = 0; i < dirs.length; i++) {
        const [dr, dc] = dirs[i];
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const to = sqOf(nr, nc);
        if (board[to] === null) {
          moves.push(makeMoveObject(sq, [sq, to], [], nr === promoRow));
        }
      }
    } else if (variant === VARIANTS.BRAZILIAN) {
      for (let i = 0; i < DIAG_DIRS.length; i++) {
        const [dr, dc] = DIAG_DIRS[i];
        let step = 1;
        while (true) {
          const nr = r + step * dr;
          const nc = c + step * dc;
          if (!inBounds(nr, nc)) break;
          const to = sqOf(nr, nc);
          if (board[to] !== null) break;
          moves.push(makeMoveObject(sq, [sq, to], [], false));
          step++;
        }
      }
    } else {
      for (let i = 0; i < DIAG_DIRS.length; i++) {
        const [dr, dc] = DIAG_DIRS[i];
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const to = sqOf(nr, nc);
        if (board[to] === null) {
          moves.push(makeMoveObject(sq, [sq, to], [], false));
        }
      }
    }
  }

  return moves;
}

/**
 * Generates all legal moves for the current position.
 * Accepts either a CheckersState object or (board, turn, variant).
 */
export function generateLegalMoves(stateOrBoard, turnOverride, variantOverride) {
  const board = Array.isArray(stateOrBoard) ? stateOrBoard : stateOrBoard.board;
  const turn = turnOverride || stateOrBoard.turn;
  const variant = (variantOverride || stateOrBoard.variant || VARIANTS.BRAZILIAN).toUpperCase();

  const captures = generateAllCaptures(board, turn, variant);
  if (captures.length > 0) {
    return captures;
  }
  return generateQuietMoves(board, turn, variant);
}

/**
 * Helper for UI / validation: returns all legal capture moves (without majority filter)
 * so rules.js can diagnose ILLEGAL_MOVE_MAJORITY accurately.
 */
export function generateUnfilteredCaptures(board, turn, variant = VARIANTS.BRAZILIAN) {
  const opp = opponentOf(turn);
  const promoRow = PROMOTION_ROW[turn];
  const rawCaptures = [];

  for (let sq = 0; sq < NUM_SQUARES; sq++) {
    if (!isDarkSquare(sq)) continue;
    const piece = board[sq];
    if (!piece || pieceColor(piece) !== turn) continue;

    const workBoard = board.slice();
    workBoard[sq] = null;
    const capturedSet = new Set();

    if (!isKing(piece)) {
      findManCaptures({
        workBoard,
        startSq: sq,
        sq,
        turn,
        opp,
        variant,
        promoRow,
        capturedSet,
        path: [sq],
        captures: [],
        results: rawCaptures,
      });
    } else if (variant === VARIANTS.BRAZILIAN) {
      findFlyingQueenCaptures({
        workBoard,
        startSq: sq,
        sq,
        turn,
        opp,
        capturedSet,
        path: [sq],
        captures: [],
        results: rawCaptures,
      });
    } else {
      findShortQueenCaptures({
        workBoard,
        startSq: sq,
        sq,
        opp,
        capturedSet,
        path: [sq],
        captures: [],
        results: rawCaptures,
      });
    }
  }

  return rawCaptures;
}
