/**
 * Royal Checkers Arena — Algebraic Notation & PDN Export
 */

import { sqToAlgebraic, algebraicToSq } from './constants.js';

/**
 * Formats a move path and capture array into algebraic notation.
 * Simple move: "c3-d4"
 * Capture / chain: "c3xe5" or "c3xe5xg7"
 */
export function formatMoveNotation(path, captures = []) {
  if (!Array.isArray(path) || path.length < 2) {
    throw new Error('Caminho de lance inválido para notação');
  }
  if (captures.length > 0) {
    return path.map((sq) => sqToAlgebraic(sq)).join('x');
  }
  return `${sqToAlgebraic(path[0])}-${sqToAlgebraic(path[path.length - 1])}`;
}

/**
 * Parses algebraic move string ("c3-d4" or "c3xe5xg7") into { from, to, path, isCapture }.
 */
export function parseMoveNotation(notation) {
  if (typeof notation !== 'string') {
    throw new Error('Notação inválida');
  }
  const trimmed = notation.trim().toLowerCase();
  if (trimmed.includes('x')) {
    const parts = trimmed.split('x');
    if (parts.length < 2) {
      throw new Error(`Notação de captura inválida: ${notation}`);
    }
    const path = parts.map((p) => algebraicToSq(p));
    return {
      from: path[0],
      to: path[path.length - 1],
      path,
      isCapture: true,
    };
  }
  if (trimmed.includes('-')) {
    const parts = trimmed.split('-');
    if (parts.length !== 2) {
      throw new Error(`Notação de lance inválida: ${notation}`);
    }
    const path = parts.map((p) => algebraicToSq(p));
    return {
      from: path[0],
      to: path[1],
      path,
      isCapture: false,
    };
  }
  throw new Error(`Formato de notação desconhecido: ${notation}`);
}

/**
 * Exports game history as Portable Draughts Notation (PDN).
 */
export function exportPdn(state, meta = {}) {
  const resultMap = {
    w: '1-0',
    b: '0-1',
    DRAW: '1/2-1/2',
  };
  const result = state.status === 'FINISHED' ? (resultMap[state.winner] || '*') : '*';
  const headers = [
    `[Event "${meta.event || 'Royal Checkers Arena'}"]`,
    `[Variant "${state.variant}"]`,
    `[White "${meta.white || 'Brancas'}"]`,
    `[Black "${meta.black || 'Pretas'}"]`,
    `[Result "${result}"]`,
  ];

  const moves = [];
  const history = state.history || [];
  for (let i = 0; i < history.length; i += 2) {
    const num = Math.floor(i / 2) + 1;
    const wMove = history[i]?.notation || '';
    const bMove = history[i + 1]?.notation || '';
    moves.push(bMove ? `${num}. ${wMove} ${bMove}` : `${num}. ${wMove}`);
  }

  return `${headers.join('\n')}\n\n${moves.join(' ')} ${result}`.trim();
}
