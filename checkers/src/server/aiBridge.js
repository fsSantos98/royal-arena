/**
 * Royal Checkers Arena — Resilient Async Bridge to src/ai/*
 *
 * Dynamically delegates to checkers/src/ai/* when present, while providing
 * deterministic engine-backed fallbacks so the server works standalone at all times.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pieceColor, isKing, algebraicToSq } from '../engine/constants.js';
import { createEmptyBoard, createStateFromPosition } from '../engine/board.js';
import { applyMove } from '../engine/rules.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AI_DIR = path.resolve(__dirname, '..', 'ai');

export const FALLBACK_PERSONALITIES = Object.freeze({
  BEGINNER_800: {
    id: 'BEGINNER_800',
    botId: 'BEGINNER_800',
    name: 'Lucas "Calouro"',
    elo: 800,
    depth: 2,
    timeBudgetMs: 80,
    noiseCp: 110,
    description: 'Jogador iniciante; comete imprecisões táticas ocasionais.',
  },
  CASUAL_1200: {
    id: 'CASUAL_1200',
    botId: 'CASUAL_1200',
    name: 'Marina "Tática"',
    elo: 1200,
    depth: 4,
    timeBudgetMs: 180,
    noiseCp: 45,
    description: 'Busca capturas diretas e aplica bem a lei da maioria.',
  },
  CLUB_1600: {
    id: 'CLUB_1600',
    botId: 'CLUB_1600',
    name: 'Rafael "Clube"',
    elo: 1600,
    depth: 6,
    timeBudgetMs: 350,
    noiseCp: 15,
    description: 'Valoriza centro, ponte defensiva e evita golpes clássicos.',
  },
  MASTER_2000: {
    id: 'MASTER_2000',
    botId: 'MASTER_2000',
    name: 'Helena "Mestra"',
    elo: 2000,
    depth: 8,
    timeBudgetMs: 650,
    noiseCp: 5,
    description: 'Cálculo preciso de combinações, grande diagonal e finais.',
  },
  GRANDMASTER_2400: {
    id: 'GRANDMASTER_2400',
    botId: 'GRANDMASTER_2400',
    name: 'Vektor "Grão-Mestre"',
    elo: 2400,
    depth: 10,
    timeBudgetMs: 1100,
    noiseCp: 0,
    description: 'Força máxima da engine com PVS, TT e Quiescence profunda.',
  },
});

const modCache = new Map();

async function loadAiModule(filename) {
  const fullPath = path.join(AI_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  if (modCache.has(filename)) {
    return modCache.get(filename);
  }
  try {
    const mod = await import(pathToFileURL(fullPath).href);
    modCache.set(filename, mod);
    return mod;
  } catch {
    return null;
  }
}

export function cpToWinPercent(cp) {
  const clamped = Math.max(-2000, Math.min(2000, Number(cp) || 0));
  return Number((50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1)).toFixed(1));
}

/**
 * Lightweight static evaluation (in centipawns from White's perspective) used only when src/ai/eval.js is absent.
 */
function fallbackEvaluateWhiteCp(state) {
  if (state.status === 'FINISHED') {
    if (state.winner === 'w') return 9000;
    if (state.winner === 'b') return -9000;
    return 0;
  }
  const queenVal = state.variant === 'CLASSIC' ? 165 : 340;
  let score = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = state.board[sq];
    if (!p) continue;
    const r = sq >> 3;
    const c = sq & 7;
    const val = isKing(p) ? queenVal : 100;
    const centerBonus = r >= 2 && r <= 5 && c >= 2 && c <= 5 ? 14 : 0;
    const advanceBonus = !isKing(p) ? (p === 'w' ? (7 - r) * 4 : r * 4) : 0;
    const total = val + centerBonus + advanceBonus;
    score += pieceColor(p) === 'w' ? total : -total;
  }
  return score;
}

function fallbackSearch(state, depth = 3) {
  const moves = state.legalMoves;
  if (!moves || moves.length === 0) return { move: null, score: 0 };

  function negamax(st, d, alpha, beta) {
    if (d <= 0 || st.status === 'FINISHED') {
      const wCp = fallbackEvaluateWhiteCp(st);
      return st.turn === 'w' ? wCp : -wCp;
    }
    let best = -Infinity;
    for (let i = 0; i < st.legalMoves.length; i++) {
      const next = applyMove(st, st.legalMoves[i]);
      const val = -negamax(next, d - 1, -beta, -alpha);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  let bestMove = moves[0];
  let bestScore = -Infinity;
  const scored = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const next = applyMove(state, m);
    const val = -negamax(next, Math.max(0, depth - 1), -Infinity, Infinity);
    scored.push({ move: m, score: val });
    if (val > bestScore) {
      bestScore = val;
      bestMove = m;
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return { move: bestMove, score: bestScore, secondScore: scored[1]?.score ?? bestScore };
}

export async function getPersonalities() {
  const mod = await loadAiModule('personalities.js');
  if (mod && mod.PERSONALITIES) {
    return mod.PERSONALITIES;
  }
  return FALLBACK_PERSONALITIES;
}

export async function getPersonality(botId = 'CLUB_1600') {
  const mod = await loadAiModule('personalities.js');
  if (mod && typeof mod.getPersonality === 'function') {
    return mod.getPersonality(botId);
  }
  const map = await getPersonalities();
  return map[botId] || map.CLUB_1600 || FALLBACK_PERSONALITIES.CLUB_1600;
}

export async function findBestMove(state, options = {}) {
  const engineMod = await loadAiModule('engine.js');
  const personality = options.personality || (options.botId ? await getPersonality(options.botId) : null);

  if (engineMod && typeof engineMod.findBestMove === 'function') {
    try {
      const res = engineMod.findBestMove(state, {
        ...options,
        botId: options.botId || personality?.id,
        personality,
        maxDepth: options.maxDepth ?? options.depth ?? personality?.maxDepth ?? personality?.depth,
        timeBudgetMs: options.timeBudgetMs ?? personality?.timeBudgetMs,
      });
      if (res && res.move) {
        return {
          ...res,
          score: res.evalCp ?? res.score ?? 0,
        };
      }
    } catch {
      // fall through to resilient fallback
    }
  }

  const searchMod = await loadAiModule('search.js');
  if (searchMod && typeof searchMod.findBestMove === 'function') {
    try {
      const res = await searchMod.findBestMove(state, {
        ...options,
        personality,
        depth: options.depth ?? personality?.depth,
        timeBudgetMs: options.timeBudgetMs ?? personality?.timeBudgetMs,
      });
      if (res && res.move) return res;
      if (res && res.bestMove) return { ...res, move: res.bestMove };
      if (res && res.from !== undefined) return { move: res, score: 0 };
    } catch {
      // fall through
    }
  }

  const depth = Math.min(4, options.depth || personality?.depth || 3);
  const { move, score } = fallbackSearch(state, depth);
  return { move, score, depth };
}

function classifyCpLoss(cpLoss, hadCaptureSacrifice = false, gap = 0) {
  if (hadCaptureSacrifice && cpLoss <= 10) {
    return { code: 'BRILLIANT', label: 'Brilhante', color: '#00f5d4' };
  }
  if (cpLoss <= 10 && gap >= 120) {
    return { code: 'GREAT', label: 'Ótimo', color: '#38bdf8' };
  }
  if (cpLoss <= 10) return { code: 'BEST', label: 'Melhor Lance', color: '#22c55e' };
  if (cpLoss <= 45) return { code: 'GOOD', label: 'Bom', color: '#84cc16' };
  if (cpLoss <= 110) return { code: 'INACCURACY', label: 'Imprecisão', color: '#facc15' };
  if (cpLoss <= 240) return { code: 'MISTAKE', label: 'Erro', color: '#fb923c' };
  return { code: 'BLUNDER', label: 'Erro Grave', color: '#ef4444' };
}

export async function analyzeMove(stateBefore, movePlayed, stateAfter, options = {}) {
  const coachMod = await loadAiModule('coach.js');
  if (coachMod && typeof coachMod.analyzeMove === 'function') {
    try {
      const raw = await coachMod.analyzeMove({
        stateBefore,
        stateAfter,
        move: movePlayed,
        playerColor: stateBefore.turn,
        ...options,
      });
      return {
        ...raw,
        evalCp: raw.evalAfterCp ?? raw.evalCp ?? 0,
        winPct: raw.winPctAfter ?? raw.winPct ?? cpToWinPercent(raw.evalAfterCp ?? raw.evalCp ?? 0),
        classification: raw.classification?.code || raw.classification || 'GOOD',
        label: raw.classificationMeta?.label || raw.classification?.label || raw.label || 'Bom',
        badgeColor: raw.classificationMeta?.color || raw.classification?.color || raw.badgeColor || '#84cc16',
      };
    } catch {
      // fall through to resilient fallback
    }
  }

  const playerColor = stateBefore.turn;
  const searchBest = fallbackSearch(stateBefore, 3);
  const afterSearch = fallbackSearch(stateAfter, 2);

  const bestSideScore = searchBest.score;
  const playedSideScore = stateAfter.status === 'FINISHED'
    ? (stateAfter.winner === playerColor ? 9000 : stateAfter.winner === 'DRAW' ? 0 : -9000)
    : -afterSearch.score;

  const cpLoss = Math.max(0, Math.round(bestSideScore - playedSideScore));
  const evalAfterWhite = playerColor === 'w' ? playedSideScore : -playedSideScore;
  const evalBeforeWhite = playerColor === 'w' ? bestSideScore : -bestSideScore;
  const winPct = cpToWinPercent(evalAfterWhite);
  const gap = Math.max(0, Math.round(bestSideScore - (searchBest.secondScore ?? bestSideScore)));
  const cls = classifyCpLoss(cpLoss, false, gap);

  const arrows = [];
  if (searchBest.move) {
    arrows.push({
      from: searchBest.move.from,
      to: searchBest.move.to,
      color: '#22c55e',
      kind: 'BEST',
      label: 'Melhor',
    });
  }
  if (stateAfter.legalMoves && stateAfter.legalMoves.length > 0 && stateAfter.legalMoves[0].captures.length > 0) {
    const threat = stateAfter.legalMoves[0];
    arrows.push({
      from: threat.from,
      to: threat.to,
      color: '#ef4444',
      kind: 'THREAT',
      label: 'Ameaça',
    });
  }

  const explanation =
    cpLoss <= 10
      ? `Excelente escolha com ${movePlayed.notation}! Você manteve o melhor plano posicional e tático.`
      : `O lance ${movePlayed.notation} perdeu cerca de ${cpLoss} centipedras. ${
          searchBest.move ? `A engine preferia ${searchBest.move.notation}.` : ''
        }`.trim();

  return {
    evalBefore: evalBeforeWhite,
    evalAfter: evalAfterWhite,
    evalCp: evalAfterWhite,
    winPct,
    cpLoss,
    classification: cls.code,
    label: cls.label,
    badgeColor: cls.color,
    bestMove: searchBest.move || null,
    arrows,
    explanation,
  };
}

export async function getHint(state, options = {}) {
  const coachMod = await loadAiModule('coach.js');
  if (coachMod && typeof coachMod.getHint === 'function') {
    const res = await coachMod.getHint(state, options);
    return {
      ...res,
      evalCp: res.whiteEvalCp ?? res.evalCp ?? 0,
    };
  }

  const res = await findBestMove(state, { depth: 4, timeBudgetMs: 350, ...options });
  const bestMove = res.move;
  const sideScore = Number(res.score) || 0;
  const evalCp = state.turn === 'w' ? sideScore : -sideScore;
  const winPct = cpToWinPercent(evalCp);

  const arrows = bestMove
    ? [{ from: bestMove.from, to: bestMove.to, color: '#22c55e', kind: 'BEST', label: 'Melhor' }]
    : [];

  let explanation = 'Mantenha o controle das casas centrais e proteja sua base defensiva.';
  if (bestMove) {
    if (bestMove.captures.length > 1) {
      explanation = `A sequência ${bestMove.notation} captura ${bestMove.captures.length} peças pela lei da maioria!`;
    } else if (bestMove.captures.length === 1) {
      explanation = `Captura tática recomendada: ${bestMove.notation}.`;
    } else if (bestMove.promoted) {
      explanation = `Coroação! ${bestMove.notation} promove uma Dama decisiva.`;
    } else {
      explanation = `Lance recomendado: ${bestMove.notation} para disputar o centro e melhorar a coordenação.`;
    }
  }

  return {
    bestMove,
    evalCp,
    winPct,
    arrows,
    explanation,
  };
}

export async function getBotReaction(botOrId, context = {}) {
  const { event = 'MOVE', move = null, deltaEval = 0 } = context;
  if (event === 'GAME_START') {
    return { mood: 'RESPECTFUL', text: 'Bom jogo! Que vença a melhor visão tática.' };
  }
  if (event === 'BOT_WIN') {
    return { mood: 'VICTORIOUS', text: 'Combinação calculada até o fim. Boa partida!' };
  }
  if (event === 'BOT_LOSS') {
    return { mood: 'RESPECTFUL', text: 'Você encontrou golpes brilhantes. Parabéns pela vitória!' };
  }

  const coachMod = await loadAiModule('coach.js');
  const botId = typeof botOrId === 'string' ? botOrId : botOrId?.id || 'CLUB_1600';
  if (coachMod && typeof coachMod.getBotReaction === 'function') {
    return coachMod.getBotReaction({
      botId,
      stateAfter: context.stateAfter || null,
      analysis: context.analysis || null,
      playerMove: context.playerMove || null,
      botMove: context.move || context.botMove || null,
      deltaEval: context.deltaEval ?? 0,
    });
  }
  const mod = await loadAiModule('personalities.js');
  if (mod && typeof mod.computeBotReaction === 'function') {
    return mod.computeBotReaction({
      botId,
      stateAfter: context.stateAfter || null,
      analysis: context.analysis || null,
      playerMove: context.playerMove || null,
      botMove: context.move || context.botMove || null,
      deltaEval: context.deltaEval ?? 0,
    });
  }

  if (move && move.captures && move.captures.length >= 2) {
    return { mood: 'CONFIDENT', text: `Captura múltipla (${move.captures.length} peças)! A lei da maioria entrou em ação.` };
  }
  if (move && move.promoted) {
    return { mood: 'CONFIDENT', text: 'Dama coroada! Agora a diagonal ficou perigosa.' };
  }
  if (deltaEval <= -120) {
    return { mood: 'PRESSURED', text: 'Hmm, esse golpe complicou minha posição...' };
  }
  if (deltaEval >= 120) {
    return { mood: 'CONFIDENT', text: 'Sinto que assumi a iniciativa no centro!' };
  }
  return { mood: 'CONFIDENT', text: 'Lance sólido. Vamos ver sua resposta!' };
}

function buildFallbackPuzzles() {
  const board1 = createEmptyBoard();
  board1[algebraicToSq('e3')] = 'w';
  board1[algebraicToSq('f2')] = 'w';
  board1[algebraicToSq('c3')] = 'w';
  board1[algebraicToSq('c5')] = 'b';
  board1[algebraicToSq('e5')] = 'b';

  const board2 = createEmptyBoard();
  board2[algebraicToSq('d2')] = 'w';
  board2[algebraicToSq('e3')] = 'w';
  board2[algebraicToSq('b2')] = 'w';
  board2[algebraicToSq('d4')] = 'b';
  board2[algebraicToSq('f6')] = 'b';

  return [
    {
      id: 'puz_2x1_01',
      title: 'Golpe 2 por 1 Clássico',
      theme: 'TWO_FOR_ONE',
      variant: 'BRAZILIAN',
      rating: 1100,
      playerColor: 'w',
      board: board1,
      solution: ['e3-d4', 'c5xe3', 'f2xd4xf6'],
      hint: 'Sacrifique uma pedra em d4 para forçar a captura obrigatória e capturar duas em retorno.',
      explanation: 'Ao jogar e3-d4, as Pretas são obrigadas a capturar c5xe3, alinhando duas peças para f2xd4xf6!',
    },
    {
      id: 'puz_capture_02',
      title: 'Dupla Captura pela Diagonal',
      theme: 'DOUBLE_CAPTURE',
      variant: 'BRAZILIAN',
      rating: 1000,
      playerColor: 'w',
      board: board2,
      solution: ['e3xc5'],
      hint: 'Capture a pedra em d4 abrindo caminho para o ataque.',
      explanation: 'e3xc5 executa a captura obrigatória e assume posição dominante.',
    },
  ];
}

export async function getPuzzlesCatalog() {
  const mod = await loadAiModule('puzzles.js');
  if (mod && Array.isArray(mod.PUZZLES) && mod.PUZZLES.length > 0) {
    return mod.PUZZLES;
  }
  return buildFallbackPuzzles();
}

export async function getPuzzleInitialState(puzzle) {
  if (puzzle.state && Array.isArray(puzzle.state.board)) {
    return puzzle.state;
  }
  const mod = await loadAiModule('puzzles.js');
  if (mod && typeof mod.buildPuzzleState === 'function') {
    return mod.buildPuzzleState(puzzle);
  }
  if (Array.isArray(puzzle.board)) {
    return createStateFromPosition({
      variant: puzzle.variant || 'BRAZILIAN',
      board: puzzle.board,
      turn: puzzle.playerColor || puzzle.turn || 'w',
    });
  }
  throw new Error(`Puzzle ${puzzle.id} sem tabuleiro válido.`);
}
