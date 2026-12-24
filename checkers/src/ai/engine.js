/**
 * Royal Checkers Arena — High-Level Engine Facade (engine.js)
 * Connects search.js, eval.js, movegenCore.js, and personalities.js.
 */

import { WHITE, VARIANT_BRAZILIAN, generateLegalMoves } from './movegenCore.js';
import { analyzeBoardFeatures } from './eval.js';
import { getPersonality } from './personalities.js';
import { searchPosition } from './search.js';

export function cpToWinPct(whiteEvalCp) {
  if (whiteEvalCp >= 18000) return 99.9;
  if (whiteEvalCp <= -18000) return 0.1;
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.004 * whiteEvalCp)) - 1);
  return Math.round(Math.max(0.5, Math.min(99.5, raw)) * 10) / 10;
}

function selectMoveForPersonality(rootMoves, personality, rng = Math.random) {
  if (!rootMoves || rootMoves.length === 0) return null;
  if (rootMoves.length === 1) return rootMoves[0];

  const topK = Math.min(rootMoves.length, Math.max(1, personality.topK || 1));
  const noiseCp = personality.noiseCp || 0;
  const blunderChance = personality.blunderChance || 0;

  if (noiseCp <= 0 && topK === 1) {
    return rootMoves[0];
  }

  // Occasional tactical slip only for lower-Elo personalities
  if (blunderChance > 0 && rootMoves.length > 1 && rng() < blunderChance) {
    const poolEnd = Math.min(rootMoves.length, Math.max(2, topK + 1));
    const idx = 1 + Math.floor(rng() * (poolEnd - 1));
    return rootMoves[idx];
  }

  const candidates = rootMoves.slice(0, topK);
  let bestCandidate = candidates[0];
  let bestNoisyScore = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    // Triangular-like noise centered at 0 in [-noiseCp, +noiseCp]
    const noise = noiseCp > 0 ? (rng() - rng()) * noiseCp : 0;
    const noisyScore = c.score + noise;
    if (noisyScore > bestNoisyScore) {
      bestNoisyScore = noisyScore;
      bestCandidate = c;
    }
  }

  return bestCandidate;
}

/**
 * Finds the best move (or Elo-calibrated move) for a CheckersState.
 * @param {{ board: Array, turn: 'w'|'b', variant?: 'BRAZILIAN'|'CLASSIC' }} state
 * @param {object} [options]
 * @returns {{ move, evalCp: number, whiteEvalCp: number, winPct: number, depth: number, nodes: number, elapsedMs: number, pv: Array, personality: object }}
 */
export function findBestMove(state, options = {}) {
  const variant = state.variant || VARIANT_BRAZILIAN;
  const personality = options.botId
    ? getPersonality(options.botId)
    : options.personality
      ? getPersonality(options.personality)
      : getPersonality('GRANDMASTER_2400');

  const maxDepth = options.maxDepth ?? personality.maxDepth;
  const timeBudgetMs = options.timeBudgetMs ?? personality.timeBudgetMs;
  const usePersonalityNoise =
    options.useNoise !== false &&
    ((personality.topK && personality.topK > 1) || (personality.noiseCp && personality.noiseCp > 0));

  const res = searchPosition(
    { board: state.board, turn: state.turn, variant },
    {
      maxDepth,
      timeBudgetMs,
      collectRootScores: usePersonalityNoise
    }
  );

  let chosen = { move: res.bestMove, score: res.score };
  if (usePersonalityNoise && res.rootMoves && res.rootMoves.length > 1) {
    chosen = selectMoveForPersonality(res.rootMoves, personality, options.rng) || chosen;
  }

  const evalCp = chosen.score;
  const whiteEvalCp = state.turn === WHITE ? evalCp : -evalCp;

  return {
    move: chosen.move,
    evalCp,
    whiteEvalCp,
    winPct: cpToWinPct(whiteEvalCp),
    depth: res.depth,
    nodes: res.nodes,
    elapsedMs: res.elapsedMs,
    pv: chosen.move === res.bestMove ? res.pv : [chosen.move],
    personality: {
      id: personality.id,
      name: personality.name,
      elo: personality.elo
    }
  };
}

/**
 * Evaluates a position with full search + positional breakdown.
 */
export function evaluatePosition(state, options = {}) {
  const variant = state.variant || VARIANT_BRAZILIAN;
  const maxDepth = options.maxDepth ?? 6;
  const timeBudgetMs = options.timeBudgetMs ?? 300;

  const legal = generateLegalMoves(state.board, state.turn, variant);
  const features = analyzeBoardFeatures(state.board, variant);

  if (legal.length === 0) {
    const evalCp = -20000;
    const whiteEvalCp = state.turn === WHITE ? evalCp : -evalCp;
    return {
      evalCp,
      whiteEvalCp,
      winPct: cpToWinPct(whiteEvalCp),
      bestMove: null,
      depth: 0,
      nodes: 1,
      elapsedMs: 0,
      pv: [],
      features
    };
  }

  const res = searchPosition(
    { board: state.board, turn: state.turn, variant },
    { maxDepth, timeBudgetMs, collectRootScores: Boolean(options.collectRootScores) }
  );

  const whiteEvalCp = state.turn === WHITE ? res.score : -res.score;

  return {
    evalCp: res.score,
    whiteEvalCp,
    winPct: cpToWinPct(whiteEvalCp),
    bestMove: res.bestMove,
    depth: res.depth,
    nodes: res.nodes,
    elapsedMs: res.elapsedMs,
    pv: res.pv,
    rootMoves: res.rootMoves,
    features
  };
}

/**
 * Returns top ranked candidate moves for Coach analysis.
 */
export function analyzeTopMoves(state, options = {}) {
  const variant = state.variant || VARIANT_BRAZILIAN;
  const maxDepth = options.maxDepth ?? 7;
  const timeBudgetMs = options.timeBudgetMs ?? 350;

  return searchPosition(
    { board: state.board, turn: state.turn, variant },
    { maxDepth, timeBudgetMs, collectRootScores: true }
  );
}
