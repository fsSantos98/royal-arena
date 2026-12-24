import {
  PAWN, KING, TYPE_TO_CHAR, CHAR_TO_TYPE,
  fileOf, rankOf, sqToAlgebraic, algebraicToSq,
} from './constants.js';
import { generateLegalMoves, isInCheck } from './movegen.js';

export function moveToUci(move) {
  let uci = sqToAlgebraic(move.from) + sqToAlgebraic(move.to);
  if (move.promotion) {
    uci += TYPE_TO_CHAR[move.promotion];
  }
  return uci;
}

export function findLegalMove(board, { from, to, promotion = null }, legalMoves = null) {
  const fromSq = typeof from === 'number' ? from : algebraicToSq(from);
  const toSq = typeof to === 'number' ? to : algebraicToSq(to);
  const promoType = typeof promotion === 'string' && promotion.length > 0
    ? (CHAR_TO_TYPE[promotion.toLowerCase()] || 0)
    : (typeof promotion === 'number' ? promotion : 0);

  const moves = legalMoves ?? generateLegalMoves(board);
  return moves.find((m) =>
    m.from === fromSq &&
    m.to === toSq &&
    (m.promotion === 0 ? promoType === 0 : m.promotion === (promoType || 5))
  ) || null;
}

export function uciToMove(board, uci, legalMoves = null) {
  if (!uci || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length >= 5 ? uci[4].toLowerCase() : null;
  return findLegalMove(board, { from, to, promotion }, legalMoves);
}

export function moveToSan(board, move, legalMoves = null) {
  if (move.flags === 'castle_k') {
    board.makeMove(move);
    const suffix = getCheckSuffix(board);
    board.unmakeMove();
    return `O-O${suffix}`;
  }
  if (move.flags === 'castle_q') {
    board.makeMove(move);
    const suffix = getCheckSuffix(board);
    board.unmakeMove();
    return `O-O-O${suffix}`;
  }

  const moves = legalMoves ?? generateLegalMoves(board);
  let san = '';

  if (move.piece === PAWN) {
    if (move.captured > 0 || move.flags === 'en_passant') {
      san += 'abcdefgh'[fileOf(move.from)] + 'x';
    }
    san += sqToAlgebraic(move.to);
    if (move.promotion) {
      san += '=' + TYPE_TO_CHAR[move.promotion].toUpperCase();
    }
  } else {
    san += TYPE_TO_CHAR[move.piece].toUpperCase();
    const ambiguous = moves.filter(
      (m) => m.piece === move.piece && m.to === move.to && m.from !== move.from
    );
    if (ambiguous.length > 0) {
      const sameFile = ambiguous.some((m) => fileOf(m.from) === fileOf(move.from));
      const sameRank = ambiguous.some((m) => rankOf(m.from) === rankOf(move.from));
      if (!sameFile) {
        san += 'abcdefgh'[fileOf(move.from)];
      } else if (!sameRank) {
        san += String(8 - rankOf(move.from));
      } else {
        san += sqToAlgebraic(move.from);
      }
    }
    if (move.captured > 0) {
      san += 'x';
    }
    san += sqToAlgebraic(move.to);
  }

  board.makeMove(move);
  san += getCheckSuffix(board);
  board.unmakeMove();

  return san;
}

function getCheckSuffix(board) {
  if (!isInCheck(board, board.turn)) return '';
  const replies = generateLegalMoves(board);
  return replies.length === 0 ? '#' : '+';
}

export function sanToMove(board, san, legalMoves = null) {
  const clean = san.trim().replace(/[+#!?]+$/g, '');
  const moves = legalMoves ?? generateLegalMoves(board);
  for (const m of moves) {
    const candidate = moveToSan(board, m, moves).replace(/[+#!?]+$/g, '');
    if (candidate === clean) return m;
  }
  return null;
}

export function exportPgn({ tags = {}, sanMoves = [], result = '*' }) {
  const defaultTags = {
    Event: 'Royal Chess Arena',
    Site: 'Local Arena',
    Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    Round: '1',
    White: 'White',
    Black: 'Black',
    Result: result,
    ...tags,
  };

  const headerLines = Object.entries(defaultTags).map(
    ([k, v]) => `[${k} "${String(v).replace(/"/g, '\\"')}"]`
  );

  const tokens = [];
  for (let i = 0; i < sanMoves.length; i++) {
    if (i % 2 === 0) {
      tokens.push(`${Math.floor(i / 2) + 1}.`);
    }
    tokens.push(sanMoves[i]);
  }
  tokens.push(result);

  // Wrap lines at ~80 chars
  const moveLines = [];
  let line = '';
  for (const tok of tokens) {
    if (line.length + tok.length + 1 > 80) {
      moveLines.push(line);
      line = tok;
    } else {
      line = line ? `${line} ${tok}` : tok;
    }
  }
  if (line) moveLines.push(line);

  return `${headerLines.join('\n')}\n\n${moveLines.join('\n')}\n`;
}
