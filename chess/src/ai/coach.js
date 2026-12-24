/**
 * @fileoverview Módulo Chess Coach & Aprendizado:
 * Conversão CP -> Win% (Lichess), Classificação de Lances, Setas Visuais,
 * Explicações Didáticas em Português e Sistema de Dicas.
 */

import {
  Board, WHITE, BLACK, EMPTY, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  uciToSq, sqToUci,
} from './board.js';
import { countMaterial } from './eval.js';
import { searchPosition, MATE_THRESHOLD } from './search.js';

const PIECE_NAMES_PT = {
  [PAWN]: 'peão',
  [KNIGHT]: 'cavalo',
  [BISHOP]: 'bispo',
  [ROOK]: 'torre',
  [QUEEN]: 'dama',
  [KING]: 'rei',
};

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);

export const CLASSIFICATION_META = {
  BRILLIANT: { id: 'BRILLIANT', symbol: '!!', label: 'Brilhante', color: '#1baca6' },
  GREAT: { id: 'GREAT', symbol: '!', label: 'Ótimo', color: '#5c8bb0' },
  BEST: { id: 'BEST', symbol: '★', label: 'Melhor Lance', color: '#81b64c' },
  EXCELLENT: { id: 'EXCELLENT', symbol: '✓', label: 'Excelente', color: '#96bc4b' },
  GOOD: { id: 'GOOD', symbol: '•', label: 'Bom', color: '#95af8a' },
  INACCURACY: { id: 'INACCURACY', symbol: '?!', label: 'Imprecisão', color: '#f0c15c' },
  MISTAKE: { id: 'MISTAKE', symbol: '?', label: 'Erro', color: '#e6912c' },
  BLUNDER: { id: 'BLUNDER', symbol: '??', label: 'Erro Grave', color: '#ca3431' },
};

/**
 * Converte centipawns (do ponto de vista do jogador) para Win% (fórmula Lichess).
 */
export function cpToWinPct(cp) {
  const clamped = Math.max(-10000, Math.min(10000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Calcula ACPL (Average Centipawn Loss).
 */
export function calculateAcpl(cpLosses) {
  if (!cpLosses || cpLosses.length === 0) return 0;
  const sum = cpLosses.reduce((acc, v) => acc + Math.max(0, v), 0);
  return Math.round((sum / cpLosses.length) * 10) / 10;
}

/**
 * Calcula Precisão % baseada na perda média de Win% (estilo Lichess).
 */
export function calculateAccuracy(winLosses) {
  if (!winLosses || winLosses.length === 0) return 100;
  const avgLoss = winLosses.reduce((acc, v) => acc + Math.max(0, v), 0) / winLosses.length;
  const raw = 103.1668 * Math.exp(-0.04354 * avgLoss) - 3.1669;
  return Math.round(Math.max(0, Math.min(100, raw)) * 10) / 10;
}

function makeArrow(moveUci, color) {
  if (!moveUci || moveUci.length < 4) return null;
  return {
    from: moveUci.slice(0, 2),
    to: moveUci.slice(2, 4),
    color,
  };
}

function buildMoveExplanation({
  classification,
  moveUci,
  bestMoveUci,
  threatMoveUci,
  boardBefore,
  boardAfter,
  playerColor,
  evalAfterCp,
  winPctLoss,
}) {
  const fromSq = uciToSq(moveUci.slice(0, 2));
  const toStr = moveUci.slice(2, 4);
  const movedPiece = fromSq >= 0 ? (boardBefore.squares[fromSq] & 7) : PAWN;
  const pieceName = PIECE_NAMES_PT[movedPiece] || 'peça';
  const isCheckmate = boardAfter.generateLegalMoves().length === 0 && boardAfter.inCheck();
  const givesCheck = boardAfter.inCheck();

  if (isCheckmate) {
    return 'Xeque-mate! Excelente finalização que encerra a partida imediatamente.';
  }

  if (classification === 'BRILLIANT') {
    return `Lance brilhante (!!)! Você sacrificou material com ${pieceName} em ${toStr} para criar uma iniciativa vencedora.`;
  }

  if (classification === 'BLUNDER') {
    if (evalAfterCp < -MATE_THRESHOLD) {
      return `Erro grave (??): ${moveUci} permite um xeque-mate forçado do adversário! O melhor lance era ${bestMoveUci}.`;
    }
    if (threatMoveUci) {
      return `Erro grave (??): ${moveUci} deixa uma fraqueza tática explorável por ${threatMoveUci}. Considere jogar ${bestMoveUci}.`;
    }
    return `Erro grave (??): você perdeu vantagem decisiva (${winPctLoss.toFixed(1)}% de chance de vitória). O lance recomendado era ${bestMoveUci}.`;
  }

  if (classification === 'MISTAKE') {
    if (threatMoveUci) {
      return `Erro (?): ${moveUci} permite contra-jogo forte com ${threatMoveUci}. O lance ${bestMoveUci} mantinha o controle da posição.`;
    }
    return `Erro (?): você deixou escapar uma continuação mais forte com ${bestMoveUci}.`;
  }

  if (classification === 'INACCURACY') {
    if (boardBefore.fullMoveNumber <= 10 && movedPiece === QUEEN) {
      return `Imprecisão (?!): na abertura, evite expor a Dama cedo; priorize desenvolver cavalos e bispos ou jogar ${bestMoveUci}.`;
    }
    return `Imprecisão (?!): ${moveUci} cede parte da iniciativa. ${bestMoveUci} era mais preciso.`;
  }

  // Elogios contextuais para BEST / GREAT / EXCELLENT / GOOD
  if (movedPiece === KING && Math.abs((uciToSq(toStr) & 7) - (fromSq & 7)) === 2) {
    return 'Excelente roque! Você protegeu seu Rei e conectou as torres para o meio-jogo.';
  }

  if (CENTER_SQUARES.has(toStr) && (movedPiece === PAWN || movedPiece === KNIGHT || movedPiece === BISHOP)) {
    return `Ótimo controle do centro com ${pieceName} em ${toStr}, restringindo as peças adversárias.`;
  }

  if (givesCheck) {
    return `Bom lance com xeque em ${toStr}, ganhando tempo e pressionando o Rei adversário.`;
  }

  if (boardBefore.fullMoveNumber <= 10 && (movedPiece === KNIGHT || movedPiece === BISHOP)) {
    return `Bom desenvolvimento na abertura levando o ${pieceName} para ${toStr}.`;
  }

  if (classification === 'GREAT') {
    return `Ótimo lance (!)! ${moveUci} foi a única jogada que manteve ou ampliou a vantagem na posição.`;
  }

  if (classification === 'BEST') {
    return `Melhor lance da posição! ${moveUci} maximiza sua atividade e precisão.`;
  }

  return `Lance sólido (${CLASSIFICATION_META[classification].label.toLowerCase()}) mantendo boa estrutura e coordenação.`;
}

/**
 * Analisa um lance jogado pelo usuário comparando a posição antes e depois.
 *
 * @param {object} params
 * @param {string} params.fenBefore
 * @param {string} params.fenAfter
 * @param {string} params.moveUci
 * @param {'w'|'b'} [params.playerColor]
 * @param {number} [params.depth=6]
 */
export function analyzeMove({ fenBefore, fenAfter, moveUci, playerColor, depth = 6 }) {
  const boardBefore = new Board(fenBefore);
  const boardAfter = new Board(fenAfter);
  const color = playerColor || (boardBefore.turn === WHITE ? 'w' : 'b');

  // 1. Busca na posição anterior (multiPv=2 para detectar lances GREAT únicos)
  const beforeRes = searchPosition(boardBefore, {
    maxDepth: depth,
    maxTimeMs: 1200,
    multiPv: 2,
  });

  // 2. Busca na posição resultante (vez do adversário)
  const afterRes = searchPosition(boardAfter, {
    maxDepth: Math.max(2, depth - 1),
    maxTimeMs: 900,
    multiPv: 1,
  });

  const evalBeforeCp = beforeRes.evalCp;
  // afterRes.evalCp é da perspectiva de quem joga em fenAfter (adversário), logo invertemos
  const evalAfterCp = -afterRes.evalCp;

  const winPctBefore = Math.round(cpToWinPct(evalBeforeCp) * 10) / 10;
  const winPctAfter = Math.round(cpToWinPct(evalAfterCp) * 10) / 10;
  const winPctLoss = Math.round(Math.max(0, winPctBefore - winPctAfter) * 10) / 10;
  const cpLoss = Math.max(0, evalBeforeCp - evalAfterCp);

  // Verifica sacrifício de material para BRILLIANT
  const matBefore = countMaterial(boardBefore);
  const matAfter = countMaterial(boardAfter);
  const playerMatBefore = color === 'w' ? matBefore.white : matBefore.black;
  const playerMatAfter = color === 'w' ? matAfter.white : matAfter.black;
  const oppMatBefore = color === 'w' ? matBefore.black : matBefore.white;
  const oppMatAfter = color === 'w' ? matAfter.black : matAfter.white;
  const netMatChange = (playerMatAfter - playerMatBefore) - (oppMatAfter - oppMatBefore);

  // Verifica se era lance único (GREAT)
  let isUniqueGreat = false;
  if (beforeRes.topMoves && beforeRes.topMoves.length >= 2) {
    const secondWin = cpToWinPct(beforeRes.topMoves[1].evalCp);
    if (winPctBefore - secondWin >= 8) {
      isUniqueGreat = true;
    }
  }

  let classification = 'GOOD';
  const bestMoveUci = beforeRes.bestMoveUci;

  if (evalAfterCp < -MATE_THRESHOLD && evalBeforeCp > -MATE_THRESHOLD) {
    classification = 'BLUNDER';
  } else if (winPctLoss <= 0.5 && netMatChange <= -100 && evalAfterCp >= 100 && moveUci === bestMoveUci) {
    classification = 'BRILLIANT';
  } else if (winPctLoss <= 0.5 && isUniqueGreat && moveUci === bestMoveUci) {
    classification = 'GREAT';
  } else if (moveUci === bestMoveUci || winPctLoss <= 0.2) {
    classification = 'BEST';
  } else if (winPctLoss <= 2.0) {
    classification = 'EXCELLENT';
  } else if (winPctLoss <= 5.0) {
    classification = 'GOOD';
  } else if (winPctLoss <= 10.0) {
    classification = 'INACCURACY';
  } else if (winPctLoss <= 15.0) {
    classification = 'MISTAKE';
  } else {
    classification = 'BLUNDER';
  }

  const meta = CLASSIFICATION_META[classification];
  const bestMoveArrow =
    bestMoveUci && (moveUci !== bestMoveUci || winPctLoss > 2.0)
      ? makeArrow(bestMoveUci, 'green')
      : null;

  const threatMoveUci = afterRes.bestMoveUci;
  const threatArrow =
    threatMoveUci && (winPctLoss > 5.0 || afterRes.evalCp > 150)
      ? makeArrow(threatMoveUci, 'red')
      : null;

  const explanation = buildMoveExplanation({
    classification,
    moveUci,
    bestMoveUci,
    threatMoveUci,
    boardBefore,
    boardAfter,
    playerColor: color,
    evalAfterCp,
    winPctLoss,
  });

  return {
    evalBeforeCp,
    evalAfterCp,
    winPctBefore,
    winPctAfter,
    winPctLoss,
    cpLoss,
    classification,
    symbol: meta.symbol,
    label: meta.label,
    color: meta.color,
    bestMoveUci,
    bestMoveArrow,
    threatArrow,
    explanation,
  };
}

/**
 * Gera uma dica estratégica e tática para a posição FEN atual.
 */
export function getHint(fen, options = {}) {
  const depth = options.depth ?? 6;
  const maxTimeMs = options.maxTimeMs ?? 1200;
  const board = new Board(fen);

  const res = searchPosition(board, {
    maxDepth: depth,
    maxTimeMs,
    multiPv: 1,
  });

  if (!res.bestMoveUci) {
    return {
      bestMoveUci: null,
      evalCp: res.evalCp,
      mateIn: res.mateIn,
      bestMoveArrow: null,
      threatArrow: null,
      explanation: 'Não há lances legais disponíveis nesta posição.',
      pv: [],
    };
  }

  const fromSq = uciToSq(res.bestMoveUci.slice(0, 2));
  const toSq = uciToSq(res.bestMoveUci.slice(2, 4));
  const toStr = res.bestMoveUci.slice(2, 4);
  const pieceType = fromSq >= 0 ? (board.squares[fromSq] & 7) : PAWN;
  const pieceName = PIECE_NAMES_PT[pieceType] || 'peça';
  const isCapture = toSq >= 0 && board.squares[toSq] !== EMPTY;

  let explanation = `Considere jogar ${res.bestMoveUci} com seu ${pieceName}`;
  if (res.mateIn !== null && res.mateIn > 0) {
    explanation = `Dica decisiva: jogue ${res.bestMoveUci} para forçar xeque-mate em ${res.mateIn} lance(s)!`;
  } else if (pieceType === KING && Math.abs((toSq & 7) - (fromSq & 7)) === 2) {
    explanation = `Faça o roque (${res.bestMoveUci}) para colocar seu Rei em segurança e ativar a torre.`;
  } else if (isCapture) {
    explanation = `Capture em ${toStr} com ${res.bestMoveUci} para ganhar material ou iniciativa.`;
  } else if (CENTER_SQUARES.has(toStr)) {
    explanation = `Domine o centro jogando ${res.bestMoveUci} com seu ${pieceName}.`;
  } else {
    explanation += ` rumo à casa ${toStr}, melhorando a coordenação das suas peças.`;
  }

  return {
    bestMoveUci: res.bestMoveUci,
    evalCp: res.evalCp,
    mateIn: res.mateIn,
    bestMoveArrow: makeArrow(res.bestMoveUci, 'green'),
    threatArrow: null,
    explanation,
    pv: res.pv,
  };
}
