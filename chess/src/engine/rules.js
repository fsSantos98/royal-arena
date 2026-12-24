import {
  EMPTY, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  TYPE_TO_CHAR, pieceType, pieceColor, sqToAlgebraic,
} from './constants.js';
import { generateLegalMoves, isInCheck } from './movegen.js';

export function isFiftyMoveDraw(board) {
  return board.halfmoveClock >= 100;
}

export function isThreefoldRepetition(board) {
  const hist = board.positionHistory;
  const current = board.zobristKey;
  if (hist.length < 5) return false;
  const limit = Math.max(0, hist.length - 1 - board.halfmoveClock);
  let count = 0;
  for (let i = hist.length - 1; i >= limit; i--) {
    if (hist[i] === current) {
      count++;
      if (count >= 3) return true;
    }
  }
  return false;
}

export function isInsufficientMaterial(board) {
  const pieces = board.pieces;
  const minors = { w: [], b: [] };

  for (let sq = 0; sq < 64; sq++) {
    const p = pieces[sq];
    if (p === EMPTY) continue;
    const type = pieceType(p);
    if (type === PAWN || type === ROOK || type === QUEEN) {
      return false;
    }
    if (type === KNIGHT || type === BISHOP) {
      const color = pieceColor(p);
      minors[color].push({ type, sq });
    }
  }

  const wCount = minors.w.length;
  const bCount = minors.b.length;

  // K vs K
  if (wCount === 0 && bCount === 0) return true;
  // K+N vs K or K+B vs K
  if (wCount === 1 && bCount === 0) return true;
  if (bCount === 1 && wCount === 0) return true;
  // K+B vs K+B with same-colored bishops
  if (wCount === 1 && bCount === 1 && minors.w[0].type === BISHOP && minors.b[0].type === BISHOP) {
    const wSqColor = ((minors.w[0].sq >> 3) + (minors.w[0].sq & 7)) & 1;
    const bSqColor = ((minors.b[0].sq >> 3) + (minors.b[0].sq & 7)) & 1;
    return wSqColor === bSqColor;
  }

  return false;
}

export function getGameStatus(board, legalMoves = null) {
  const moves = legalMoves ?? generateLegalMoves(board);
  const inCheck = isInCheck(board, board.turn);

  if (moves.length === 0) {
    if (inCheck) {
      const winner = board.turn === 'w' ? 'b' : 'w';
      return {
        status: 'CHECKMATE',
        winner,
        score: winner === 'w' ? '1-0' : '0-1',
        reason: 'Xeque-mate',
      };
    }
    return {
      status: 'STALEMATE',
      winner: 'draw',
      score: '1/2-1/2',
      reason: 'Empate por afogamento',
    };
  }

  if (isInsufficientMaterial(board)) {
    return {
      status: 'DRAW_INSUFFICIENT',
      winner: 'draw',
      score: '1/2-1/2',
      reason: 'Empate por material insuficiente',
    };
  }

  if (isThreefoldRepetition(board)) {
    return {
      status: 'DRAW_REPETITION',
      winner: 'draw',
      score: '1/2-1/2',
      reason: 'Empate por repetição tripla',
    };
  }

  if (isFiftyMoveDraw(board)) {
    return {
      status: 'DRAW_FIFTY_MOVES',
      winner: 'draw',
      score: '1/2-1/2',
      reason: 'Empate pela regra dos 50 lances',
    };
  }

  return {
    status: 'ACTIVE',
    winner: null,
    score: null,
    reason: null,
  };
}

/**
 * Formats legal moves into the canonical `legalMoves` map for ChessState:
 * Record<fromSq, Array<{ to, promotion?: ('q'|'r'|'b'|'n')[], flags }>>
 */
export function buildLegalMovesMap(legalMoves) {
  const map = {};
  const byFromTo = new Map();

  for (const m of legalMoves) {
    const fromAlg = sqToAlgebraic(m.from);
    const toAlg = sqToAlgebraic(m.to);
    const key = `${fromAlg}:${toAlg}`;

    if (m.promotion) {
      let entry = byFromTo.get(key);
      if (!entry) {
        entry = { to: toAlg, promotion: [], flags: m.flags === 'promotion' ? 'promotion' : m.flags };
        byFromTo.set(key, entry);
        if (!map[fromAlg]) map[fromAlg] = [];
        map[fromAlg].push(entry);
      }
      entry.promotion.push(TYPE_TO_CHAR[m.promotion]);
    } else {
      const normalizedFlag = m.flags === 'double_push' ? 'normal' : m.flags;
      const entry = { to: toAlg, flags: normalizedFlag };
      if (!map[fromAlg]) map[fromAlg] = [];
      map[fromAlg].push(entry);
    }
  }

  return map;
}
