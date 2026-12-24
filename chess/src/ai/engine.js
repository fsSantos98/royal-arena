/**
 * @fileoverview API pública principal da Engine de Xadrez Grandmaster.
 * Aceita FEN + opções e retorna lances UCI 100% legais.
 */

import { Board, uciToLegalMove } from './board.js';
import { evaluatePosition as evalPos } from './eval.js';
import { searchPosition, MATE_THRESHOLD } from './search.js';
import { lookupBook, detectOpening } from './openings.js';
import { getPersonality, getStyleProfile } from './personalities.js';

/**
 * Encontra o melhor lance para a posição FEN informada.
 *
 * @param {string} fen - Posição em notação FEN.
 * @param {object} [options]
 * @param {string} [options.personalityId='GRANDMASTER_2400']
 * @param {string} [options.style]
 * @param {number} [options.maxDepth]
 * @param {number} [options.maxTimeMs]
 * @param {string[]} [options.moveHistoryUci=[]]
 * @param {boolean} [options.useBook=true]
 * @param {number} [options.multiPv]
 * @returns {{
 *   bestMoveUci: string | null,
 *   evalCp: number,
 *   mateIn: number | null,
 *   depth: number,
 *   nodes: number,
 *   pv: string[],
 *   bookMove: boolean,
 *   opening: { eco: string, name: string, family: string } | null
 * }}
 */
export function findBestMove(fen, options = {}) {
  const personality = getPersonality(options.personalityId);
  const styleProfile = getStyleProfile(options.style || personality.style);
  const moveHistoryUci = options.moveHistoryUci || [];
  const useBook = options.useBook !== false;

  const board = new Board(fen);
  const opening = detectOpening(moveHistoryUci, fen);

  // 1. Consulta Livro de Aberturas ECO
  if (useBook && personality.bookDepth > 0) {
    const book = lookupBook(fen, moveHistoryUci, {
      maxBookDepth: personality.bookDepth,
    });
    if (book) {
      const legal = uciToLegalMove(board, book.moveUci);
      if (legal) {
        return {
          bestMoveUci: book.moveUci,
          evalCp: 0,
          mateIn: null,
          depth: 0,
          nodes: 0,
          pv: [book.moveUci],
          bookMove: true,
          opening: {
            eco: book.eco,
            name: book.name,
            family: book.family,
          },
        };
      }
    }
  }

  // 2. Busca da Engine
  const maxDepth = options.maxDepth ?? personality.maxDepth;
  const maxTimeMs = options.maxTimeMs ?? personality.maxTimeMs;
  const multiPv = options.multiPv ?? personality.multiPv ?? 1;

  const result = searchPosition(board, {
    maxDepth,
    maxTimeMs,
    styleWeights: styleProfile.weights,
    multiPv,
  });

  let chosenMoveUci = result.bestMoveUci;
  let chosenEvalCp = result.evalCp;

  // 3. Calibração de Elo (ruído humano / MultiPV para níveis abaixo de Master)
  if (
    chosenMoveUci &&
    personality.noiseCp > 0 &&
    result.topMoves.length > 1 &&
    Math.abs(result.evalCp) < MATE_THRESHOLD &&
    Math.random() < (personality.suboptimalChance ?? 0)
  ) {
    const noisy = result.topMoves.map((cand) => ({
      ...cand,
      noisyScore: cand.evalCp + (Math.random() * 2 - 1) * personality.noiseCp,
    }));
    noisy.sort((a, b) => b.noisyScore - a.noisyScore);
    chosenMoveUci = noisy[0].moveUci;
    chosenEvalCp = noisy[0].evalCp;
  }

  return {
    bestMoveUci: chosenMoveUci,
    evalCp: chosenEvalCp,
    mateIn: result.mateIn,
    depth: result.depth,
    nodes: result.nodes,
    pv: result.pv,
    bookMove: false,
    opening,
  };
}

/**
 * Avalia estaticamente uma posição FEN.
 */
export function evaluatePosition(fen, options = {}) {
  return evalPos(fen, options);
}
