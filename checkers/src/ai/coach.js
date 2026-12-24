/**
 * Royal Checkers Arena — Real-time Chess/Checkers Coach (coach.js)
 * Provides Win%, move classification (BRILLIANT..BLUNDER), tactical SVG arrows,
 * hints, and didactic PT-BR explanations tailored to Brazilian & Classic Checkers.
 */

import {
  WHITE,
  BLACK,
  VARIANT_BRAZILIAN,
  generateLegalMoves,
  applyMovePure,
  resolveLegalMove,
  sqToAlg
} from './movegenCore.js';
import { analyzeBoardFeatures } from './eval.js';
import { searchPosition } from './search.js';
import { cpToWinPct } from './engine.js';
import { computeBotReaction } from './personalities.js';

export { cpToWinPct };

export const CLASSIFICATIONS = Object.freeze({
  BRILLIANT: Object.freeze({ code: 'BRILLIANT', label: 'Brilhante', color: '#00f5d4' }),
  GREAT: Object.freeze({ code: 'GREAT', label: 'Ótimo', color: '#38bdf8' }),
  BEST: Object.freeze({ code: 'BEST', label: 'Melhor Lance', color: '#22c55e' }),
  EXCELLENT: Object.freeze({ code: 'EXCELLENT', label: 'Excelente', color: '#10b981' }),
  GOOD: Object.freeze({ code: 'GOOD', label: 'Bom', color: '#84cc16' }),
  INACCURACY: Object.freeze({ code: 'INACCURACY', label: 'Imprecisão', color: '#facc15' }),
  MISTAKE: Object.freeze({ code: 'MISTAKE', label: 'Erro', color: '#fb923c' }),
  BLUNDER: Object.freeze({ code: 'BLUNDER', label: 'Erro Grave', color: '#ef4444' })
});

const CENTER_SQUARES = new Set([19, 21, 26, 28, 35, 37, 42, 44]);
const MAIN_DIAG_SQUARES = new Set([7, 14, 21, 28, 35, 42, 49, 56]);
const WHITE_BASE = new Set([56, 58, 60, 62]);
const BLACK_BASE = new Set([1, 3, 5, 7]);

function isSameMove(a, b) {
  if (!a || !b) return false;
  if (a.from !== b.from || a.to !== b.to) return false;
  if (a.path.length !== b.path.length) return false;
  for (let i = 0; i < a.path.length; i++) {
    if (a.path[i] !== b.path[i]) return false;
  }
  return true;
}

function classifyMove({ cpLoss, isBest, gapToSecond, isSacrifice, legalCount, bestScore }) {
  if (cpLoss <= 15 && isSacrifice && legalCount >= 2 && bestScore >= -50) {
    return 'BRILLIANT';
  }
  if (cpLoss <= 15 && legalCount >= 2 && gapToSecond >= 120 && bestScore > -150) {
    return 'GREAT';
  }
  if (isBest || cpLoss <= 10) {
    return 'BEST';
  }
  if (cpLoss <= 25) return 'EXCELLENT';
  if (cpLoss <= 55) return 'GOOD';
  if (cpLoss <= 110) return 'INACCURACY';
  if (cpLoss <= 240) return 'MISTAKE';
  return 'BLUNDER';
}

function buildMoveExplanation({
  classification,
  move,
  bestMove,
  threatMove,
  playerColor,
  variant,
  legalCount,
  cpLoss,
  isSacrifice
}) {
  const isBrazilian = variant !== 'CLASSIC';
  const baseSquares = playerColor === WHITE ? WHITE_BASE : BLACK_BASE;
  const colTo = move.to & 7;
  const moveNot = move.notation || `${sqToAlg(move.from)}-${sqToAlg(move.to)}`;
  const bestNot = bestMove?.notation || '';

  if (classification === 'BRILLIANT') {
    if (move.promoted) {
      return `Lance brilhante (${moveNot})! Você entrega material calculadamente para alcançar a coroação com vantagem decisiva.`;
    }
    return `Lance brilhante (${moveNot})! Sacrifício tático preciso que força a resposta adversária pela captura obrigatória e abre um golpe vencedor.`;
  }

  if (classification === 'GREAT') {
    if (move.captures.length >= 2) {
      return `Ótimo lance (${moveNot})! Única sequência vencedora, executando captura múltipla${isBrazilian ? ' dentro da lei da maioria' : ''}.`;
    }
    return `Ótimo lance (${moveNot})! Único recurso preciso na posição — qualquer alternativa cederia vantagem significativa.`;
  }

  if (classification === 'BEST' || classification === 'EXCELLENT') {
    if (move.captures.length >= 2) {
      return `Excelente leitura tática em ${moveNot}, capturando ${move.captures.length} peças${isBrazilian ? ' conforme a lei da maioria' : ''}.`;
    }
    if (move.promoted) {
      return `Coroação precisa com ${moveNot}! A nova Dama${isBrazilian ? ' voadora' : ''} muda o equilíbrio da partida.`;
    }
    if (CENTER_SQUARES.has(move.to)) {
      return `Ótimo controle do centro com ${moveNot}, ampliando a mobilidade e pressionando as diagonais chave.`;
    }
    if (isBrazilian && MAIN_DIAG_SQUARES.has(move.to)) {
      return `Lance preciso (${moveNot}) disputando a Grande Diagonal (a1-h8), setor vital nas Damas Brasileiras.`;
    }
    return `Lance preciso (${moveNot}) que mantém a coordenação das peças e preserva sua solidez posicional.`;
  }

  if (classification === 'GOOD') {
    if (legalCount === 1 && move.captures.length > 0) {
      return `Captura obrigatória executada (${moveNot})${isBrazilian ? ' respeitando a lei da maioria' : ''}.`;
    }
    if (bestMove && !isSameMove(move, bestMove)) {
      return `Lance jogável (${moveNot}), embora ${bestNot} fosse ligeiramente mais ativo para disputar o centro.`;
    }
    return `Lance sólido (${moveNot}), mantendo a partida equilibrada.`;
  }

  // INACCURACY, MISTAKE, BLUNDER
  const reasons = [];

  if (threatMove && threatMove.captures.length >= 2) {
    reasons.push(
      `permite o golpe tático ${threatMove.notation} (capturando ${threatMove.captures.length} peças em cadeia — golpe ${threatMove.captures.length} por 1)`
    );
  } else if (threatMove && threatMove.captures.length === 1 && !isSacrifice) {
    reasons.push(`deixa a captura ${threatMove.notation} disponível para o adversário`);
  } else if (threatMove && threatMove.promoted) {
    reasons.push(`abre caminho para a coroação adversária com ${threatMove.notation}`);
  }

  if (baseSquares.has(move.from)) {
    reasons.push('desprotege a casa de base/ponte defensiva prematuramente');
  } else if ((colTo === 0 || colTo === 7) && move.captures.length === 0) {
    reasons.push('leva a pedra para a borda do tabuleiro, reduzindo sua mobilidade pela metade');
  }

  if (reasons.length === 0) {
    if (bestMove && CENTER_SQUARES.has(bestMove.to)) {
      reasons.push(`cedeu o controle do centro; ${bestNot} mantinha maior pressão`);
    } else if (bestMove) {
      reasons.push(`${bestNot} era muito mais forte (${Math.round(cpLoss)} cp de diferença)`);
    }
  }

  const prefix =
    classification === 'BLUNDER'
      ? `Erro grave (${moveNot})`
      : classification === 'MISTAKE'
        ? `Erro (${moveNot})`
        : `Imprecisão (${moveNot})`;

  const suffix = bestMove && !isSameMove(move, bestMove) ? ` O melhor lance era ${bestNot}.` : '';
  return `${prefix}: ${reasons.join(' e ')}.${suffix}`;
}

/**
 * Analyzes a player's move by comparing stateBefore and stateAfter.
 */
export function analyzeMove({
  stateBefore,
  stateAfter = null,
  move,
  playerColor = null,
  depth = 7,
  timeBudgetMs = 350
}) {
  const variant = stateBefore.variant || VARIANT_BRAZILIAN;
  const color = playerColor || stateBefore.turn;
  const legalBefore = generateLegalMoves(stateBefore.board, color, variant);
  const resolvedMove = resolveLegalMove(legalBefore, move) || move;

  const afterState =
    stateAfter || (resolvedMove ? applyMovePure({ ...stateBefore, turn: color, variant }, resolvedMove) : stateBefore);

  // Search before position with all root moves ranked
  const beforeSearch = searchPosition(
    { board: stateBefore.board, turn: color, variant },
    { maxDepth: depth, timeBudgetMs, collectRootScores: true }
  );

  const rootMoves = beforeSearch.rootMoves || [];
  const bestMove = beforeSearch.bestMove;
  const bestPlayerScore = beforeSearch.score;
  const secondPlayerScore = rootMoves.length >= 2 ? rootMoves[1].score : bestPlayerScore;
  const gapToSecond = bestPlayerScore - secondPlayerScore;

  // Find played move score at same depth
  const playedEntry = rootMoves.find((r) => isSameMove(r.move, resolvedMove));

  // Search after position to get opponent's best reply (threat) and verify eval
  const oppTurn = color === WHITE ? BLACK : WHITE;
  const afterSearch = searchPosition(
    { board: afterState.board, turn: oppTurn, variant },
    { maxDepth: Math.max(4, depth - 1), timeBudgetMs: Math.round(timeBudgetMs * 0.7), collectRootScores: false }
  );

  const threatMove = afterSearch.bestMove;
  const afterPlayerScore = afterSearch.bestMove ? -afterSearch.score : 20000;
  const playedScore = playedEntry ? playedEntry.score : afterPlayerScore;

  const evalBeforeCp = color === WHITE ? bestPlayerScore : -bestPlayerScore;
  const evalAfterCp = color === WHITE ? playedScore : -playedScore;

  const winPctBefore = cpToWinPct(evalBeforeCp);
  const winPctAfter = cpToWinPct(evalAfterCp);

  const playerWinBefore = color === WHITE ? winPctBefore : 100 - winPctBefore;
  const playerWinAfter = color === WHITE ? winPctAfter : 100 - winPctAfter;
  const winPctLoss = Math.max(0, Math.round((playerWinBefore - playerWinAfter) * 10) / 10);
  const cpLoss = Math.max(0, Math.round(bestPlayerScore - playedScore));

  // Detect sacrifice: opponent can capture right after our move (or captures more than we did) while eval holds
  const featuresBefore = analyzeBoardFeatures(stateBefore.board, variant);
  const featuresAfter = analyzeBoardFeatures(afterState.board, variant);
  const playerMatBefore = color === WHITE ? featuresBefore.materialCp : -featuresBefore.materialCp;
  const playerMatAfter = color === WHITE ? featuresAfter.materialCp : -featuresAfter.materialCp;
  const oppCanCapture = Boolean(threatMove && threatMove.captures.length > 0);
  const isSacrifice =
    legalBefore.length >= 2 &&
    ((oppCanCapture && (resolvedMove?.captures?.length ?? 0) === 0) ||
      (oppCanCapture && threatMove.captures.length > (resolvedMove?.captures?.length ?? 0)) ||
      (playerMatAfter < playerMatBefore && playedScore >= bestPlayerScore - 15));

  const isBest = isSameMove(resolvedMove, bestMove);
  const classification = classifyMove({
    cpLoss,
    isBest,
    gapToSecond,
    isSacrifice,
    legalCount: legalBefore.length,
    bestScore: bestPlayerScore
  });

  const arrows = [];
  if (bestMove && !isBest) {
    arrows.push({
      from: bestMove.from,
      to: bestMove.to,
      color: '#22c55e',
      kind: 'BEST',
      label: 'Melhor'
    });
  } else if (bestMove && isBest) {
    arrows.push({
      from: bestMove.from,
      to: bestMove.to,
      color: '#22c55e',
      kind: 'BEST',
      label: 'Melhor'
    });
  }

  if (threatMove && (threatMove.captures.length > 0 || threatMove.promoted || cpLoss > 55)) {
    arrows.push({
      from: threatMove.from,
      to: threatMove.to,
      color: '#ef4444',
      kind: 'THREAT',
      label: 'Ameaça'
    });
  }

  const explanation = buildMoveExplanation({
    classification,
    move: resolvedMove,
    bestMove,
    threatMove,
    playerColor: color,
    variant,
    legalCount: legalBefore.length,
    cpLoss,
    isSacrifice
  });

  return {
    evalBeforeCp,
    evalAfterCp,
    winPctBefore,
    winPctAfter,
    winPctLoss,
    cpLoss,
    classification,
    classificationMeta: CLASSIFICATIONS[classification],
    bestMove,
    threatMove,
    arrows,
    explanation
  };
}

/**
 * Generates a real-time Coach hint for the current position.
 */
export function getHint(state, options = {}) {
  const variant = state.variant || VARIANT_BRAZILIAN;
  const maxDepth = options.depth ?? options.maxDepth ?? 7;
  const timeBudgetMs = options.timeBudgetMs ?? 350;

  const res = searchPosition(
    { board: state.board, turn: state.turn, variant },
    { maxDepth, timeBudgetMs, collectRootScores: false }
  );

  const bestMove = res.bestMove;
  if (!bestMove) {
    return {
      bestMove: null,
      evalCp: -20000,
      whiteEvalCp: state.turn === WHITE ? -20000 : 20000,
      winPct: state.turn === WHITE ? 0.1 : 99.9,
      arrows: [],
      explanation: 'Não há lances legais disponíveis nesta posição.',
      pv: []
    };
  }

  const whiteEvalCp = state.turn === WHITE ? res.score : -res.score;
  const winPct = cpToWinPct(whiteEvalCp);
  const arrows = [
    {
      from: bestMove.from,
      to: bestMove.to,
      color: '#22c55e',
      kind: 'BEST',
      label: 'Melhor'
    }
  ];

  const isBrazilian = variant !== 'CLASSIC';
  let explanation;
  if (bestMove.captures.length >= 2) {
    explanation = `Execute ${bestMove.notation} para capturar ${bestMove.captures.length} peças${isBrazilian ? ' (lei da maioria)' : ''}!`;
  } else if (bestMove.captures.length === 1) {
    explanation = `A captura ${bestMove.notation} é obrigatória e mantém a melhor continuação.`;
  } else if (bestMove.promoted) {
    explanation = `Avance ${bestMove.notation} para coroar uma Dama imediatamente!`;
  } else if (CENTER_SQUARES.has(bestMove.to)) {
    explanation = `Jogue ${bestMove.notation} para conquistar o centro e aumentar a mobilidade das suas peças.`;
  } else if (isBrazilian && MAIN_DIAG_SQUARES.has(bestMove.to)) {
    explanation = `O lance ${bestMove.notation} assume posição estratégica na Grande Diagonal (a1-h8).`;
  } else {
    explanation = `O lance recomendado é ${bestMove.notation}, preservando sua estrutura e preparando contra-ataque.`;
  }

  return {
    bestMove,
    evalCp: res.score,
    whiteEvalCp,
    winPct,
    arrows,
    explanation,
    pv: res.pv
  };
}

/**
 * Generates a contextual PT-BR reaction from the bot opponent.
 */
export function getBotReaction({ botId, stateAfter, analysis, playerMove, botMove, deltaEval } = {}) {
  return computeBotReaction({
    botId,
    stateAfter,
    analysis,
    playerMove,
    botMove,
    deltaEval
  });
}
