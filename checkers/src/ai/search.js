/**
 * Royal Checkers Arena — PVS / Alpha-Beta Search Engine
 * Features:
 *  - Iterative Deepening + Aspiration Windows
 *  - Principal Variation Search (PVS)
 *  - Mandatory-Capture Quiescence Search (eliminates horizon effect)
 *  - Forced-Reply Extension & Safe Late Move Reductions (LMR)
 *  - 64-bit Zobrist Transposition Table (typed arrays, zero-GC)
 *  - Move Ordering: TT Move -> Captures -> Promotions -> Killers -> History
 */

import {
  WHITE,
  BLACK,
  WHITE_KING,
  BLACK_KING,
  VARIANT_BRAZILIAN,
  generateLegalMoves,
  makeMoveInPlace,
  unmakeMoveInPlace,
  computeZobristHash,
  updateZobristForMove
} from './movegenCore.js';
import { evaluateBoard } from './eval.js';

export const WIN_SCORE = 20000;
export const WIN_THRESHOLD = 19000;
const INF = 30000;
const MAX_PLY = 64;
const MAX_QDEPTH = 10;

// Transposition Table (2^18 = 262,144 slots)
const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = BigInt(TT_SIZE - 1);

const TT_EMPTY = 0;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

const ttKey = new BigUint64Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttFrom = new Int8Array(TT_SIZE);
const ttTo = new Int8Array(TT_SIZE);
const ttPathSig = new Int32Array(TT_SIZE);
const ttGen = new Uint8Array(TT_SIZE);

let currentGen = 1;

export function clearTranspositionTable() {
  ttFlag.fill(TT_EMPTY);
  ttKey.fill(0n);
  currentGen = 1;
}

function movePathSignature(move) {
  let h = 2166136261;
  const p = move.path;
  for (let i = 0; i < p.length; i++) {
    h ^= p[i];
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

function scoreToTT(score, ply) {
  if (score > WIN_THRESHOLD) return score + ply;
  if (score < -WIN_THRESHOLD) return score - ply;
  return score;
}

function scoreFromTT(score, ply) {
  if (score > WIN_THRESHOLD) return score - ply;
  if (score < -WIN_THRESHOLD) return score + ply;
  return score;
}

function isSameMoveSig(move, from, to, sig) {
  return move.from === from && move.to === to && movePathSignature(move) === sig;
}

const CENTER_SQ_BONUS = new Int8Array(64);
for (const sq of [26, 28, 35, 37]) CENTER_SQ_BONUS[sq] = 20;
for (const sq of [19, 21, 42, 44]) CENTER_SQ_BONUS[sq] = 12;

function scoreMove(move, board, turnIdx, ply, ttMoveFrom, ttMoveTo, ttMoveSig, killers, history) {
  if (ttMoveFrom >= 0 && move.from === ttMoveFrom && move.to === ttMoveTo && movePathSignature(move) === ttMoveSig) {
    return 2_000_000;
  }

  let s = 0;
  const capLen = move.captures.length;
  if (capLen > 0) {
    s += 300_000 + capLen * 20_000;
    for (let i = 0; i < capLen; i++) {
      const cp = board[move.captures[i]];
      if (cp === WHITE_KING || cp === BLACK_KING) s += 8_000;
    }
    if (move.promoted) s += 6_000;
    return s;
  }

  if (move.promoted) {
    return 150_000;
  }

  const moveSig = (move.from << 6) | move.to;
  const kOffset = ply << 1;
  if (killers[kOffset] === moveSig) return 90_000;
  if (killers[kOffset + 1] === moveSig) return 80_000;

  s += history[(turnIdx << 12) | moveSig];
  s += CENTER_SQ_BONUS[move.to];
  return s;
}

function orderMoves(moves, board, turnIdx, ply, ttMoveFrom, ttMoveTo, ttMoveSig, killers, history) {
  const len = moves.length;
  if (len <= 1) return moves;

  const scores = new Int32Array(len);
  for (let i = 0; i < len; i++) {
    scores[i] = scoreMove(moves[i], board, turnIdx, ply, ttMoveFrom, ttMoveTo, ttMoveSig, killers, history);
  }

  // Insertion sort (very fast for typical checkers branching factor 4..18)
  for (let i = 1; i < len; i++) {
    const m = moves[i];
    const sc = scores[i];
    let j = i - 1;
    while (j >= 0 && scores[j] < sc) {
      moves[j + 1] = moves[j];
      scores[j + 1] = scores[j];
      j--;
    }
    moves[j + 1] = m;
    scores[j + 1] = sc;
  }
  return moves;
}

function extractPV(board, turn, variant, rootMove, maxLen = 10) {
  if (!rootMove) return [];
  const pv = [rootMove];
  const simBoard = board.slice();
  const seen = new Set();

  let hash = computeZobristHash(simBoard, turn, variant);
  seen.add(hash);

  let undo = makeMoveInPlace(simBoard, rootMove);
  hash = updateZobristForMove(hash, rootMove, undo);
  let curTurn = turn === WHITE ? BLACK : WHITE;

  for (let step = 1; step < maxLen; step++) {
    if (seen.has(hash)) break;
    seen.add(hash);

    const idx = Number(hash & TT_MASK);
    if (ttFlag[idx] === TT_EMPTY || ttKey[idx] !== hash || ttFrom[idx] < 0) break;

    const legal = generateLegalMoves(simBoard, curTurn, variant);
    if (legal.length === 0) break;

    const f = ttFrom[idx];
    const t = ttTo[idx];
    const sig = ttPathSig[idx];
    const found = legal.find((m) => isSameMoveSig(m, f, t, sig));
    if (!found) break;

    pv.push(found);
    undo = makeMoveInPlace(simBoard, found);
    hash = updateZobristForMove(hash, found, undo);
    curTurn = curTurn === WHITE ? BLACK : WHITE;
  }

  return pv;
}

/**
 * Runs PVS / Alpha-Beta iterative deepening search on the given position.
 * Returns { bestMove, score, depth, nodes, elapsedMs, pv, rootMoves }.
 */
export function searchPosition(
  { board, turn, variant = VARIANT_BRAZILIAN },
  { maxDepth = 8, timeBudgetMs = 450, collectRootScores = false } = {}
) {
  const startTime = performance.now();
  const deadline = startTime + Math.max(15, timeBudgetMs);

  const workBoard = board.slice();
  const rootLegal = generateLegalMoves(workBoard, turn, variant);

  if (rootLegal.length === 0) {
    return {
      bestMove: null,
      score: -WIN_SCORE,
      depth: 0,
      nodes: 1,
      elapsedMs: 0,
      pv: [],
      rootMoves: []
    };
  }

  if (rootLegal.length === 1 && !collectRootScores) {
    const single = rootLegal[0];
    const evalAfter = (() => {
      const u = makeMoveInPlace(workBoard, single);
      const s = -evaluateBoard(workBoard, turn === WHITE ? BLACK : WHITE, variant);
      unmakeMoveInPlace(workBoard, single, u);
      return s;
    })();
    return {
      bestMove: single,
      score: evalAfter,
      depth: 1,
      nodes: 1,
      elapsedMs: Math.max(0, performance.now() - startTime),
      pv: [single],
      rootMoves: [{ move: single, score: evalAfter }]
    };
  }

  currentGen = (currentGen + 1) & 255 || 1;
  const killers = new Int32Array(MAX_PLY * 2).fill(-1);
  const history = new Int32Array(2 * 4096);

  const rootHash = computeZobristHash(workBoard, turn, variant);
  let nodes = 0;
  let aborted = false;

  function checkTime() {
    if ((nodes & 1023) === 0 && performance.now() >= deadline) {
      aborted = true;
    }
    return aborted;
  }

  function quiesce(curTurn, hash, alpha, beta, ply, qDepth) {
    nodes++;
    if (checkTime()) return 0;

    if (ply >= MAX_PLY - 1 || qDepth >= MAX_QDEPTH) {
      return evaluateBoard(workBoard, curTurn, variant);
    }

    const legal = generateLegalMoves(workBoard, curTurn, variant);
    if (legal.length === 0) {
      return -WIN_SCORE + ply;
    }

    const hasCapture = legal[0].captures.length > 0;
    if (!hasCapture) {
      return evaluateBoard(workBoard, curTurn, variant);
    }

    // Mandatory capture: must explore captures (no stand-pat allowed)
    if (legal.length > 1) {
      orderMoves(legal, workBoard, curTurn === WHITE ? 0 : 1, ply, -1, -1, 0, killers, history);
    }

    const nextTurn = curTurn === WHITE ? BLACK : WHITE;
    let best = -INF;

    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      const undo = makeMoveInPlace(workBoard, m);
      const nextHash = updateZobristForMove(hash, m, undo);

      const sc = -quiesce(nextTurn, nextHash, -beta, -alpha, ply + 1, qDepth + 1);
      unmakeMoveInPlace(workBoard, m, undo);

      if (aborted) return 0;

      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }

    return best;
  }

  function negamax(curTurn, hash, depth, ply, alpha, beta, isPv, maxAllowedPly) {
    nodes++;
    if (checkTime()) return 0;

    if (ply >= MAX_PLY - 1) {
      return evaluateBoard(workBoard, curTurn, variant);
    }

    if (depth <= 0) {
      return quiesce(curTurn, hash, alpha, beta, ply, 0);
    }

    const ttIdx = Number(hash & TT_MASK);
    let ttMoveFrom = -1;
    let ttMoveTo = -1;
    let ttMoveSig = 0;

    if (ttFlag[ttIdx] !== TT_EMPTY && ttKey[ttIdx] === hash) {
      ttMoveFrom = ttFrom[ttIdx];
      ttMoveTo = ttTo[ttIdx];
      ttMoveSig = ttPathSig[ttIdx];

      if (!isPv && ttDepth[ttIdx] >= depth) {
        const cachedScore = scoreFromTT(ttScore[ttIdx], ply);
        const flag = ttFlag[ttIdx];
        if (flag === TT_EXACT) return cachedScore;
        if (flag === TT_LOWER && cachedScore >= beta) return cachedScore;
        if (flag === TT_UPPER && cachedScore <= alpha) return cachedScore;
      }
    }

    const legal = generateLegalMoves(workBoard, curTurn, variant);
    if (legal.length === 0) {
      return -WIN_SCORE + ply;
    }

    const turnIdx = curTurn === WHITE ? 0 : 1;
    orderMoves(legal, workBoard, turnIdx, ply, ttMoveFrom, ttMoveTo, ttMoveSig, killers, history);

    // Forced single-reply extension (free lookahead through mandatory capture chains)
    const extension = legal.length === 1 && ply < maxAllowedPly ? 1 : 0;
    const origAlpha = alpha;
    const nextTurn = curTurn === WHITE ? BLACK : WHITE;

    let bestScore = -INF;
    let bestMove = legal[0];

    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      const isCapture = m.captures.length > 0;
      const nextDepth = depth - 1 + extension;

      const undo = makeMoveInPlace(workBoard, m);
      const nextHash = updateZobristForMove(hash, m, undo);

      let sc;
      if (i === 0) {
        sc = -negamax(nextTurn, nextHash, nextDepth, ply + 1, -beta, -alpha, isPv, maxAllowedPly);
      } else {
        // Safe LMR for late quiet moves
        let reduction = 0;
        const moveSig = (m.from << 6) | m.to;
        const isKiller = killers[ply << 1] === moveSig || killers[(ply << 1) + 1] === moveSig;
        if (depth >= 3 && i >= 3 && !isCapture && !m.promoted && !isKiller && legal.length > 4) {
          reduction = i >= 8 && depth >= 5 ? 2 : 1;
        }

        const reducedDepth = Math.max(0, nextDepth - reduction);
        sc = -negamax(nextTurn, nextHash, reducedDepth, ply + 1, -alpha - 1, -alpha, false, maxAllowedPly);

        if (!aborted && reduction > 0 && sc > alpha) {
          sc = -negamax(nextTurn, nextHash, nextDepth, ply + 1, -alpha - 1, -alpha, false, maxAllowedPly);
        }
        if (!aborted && sc > alpha && sc < beta) {
          sc = -negamax(nextTurn, nextHash, nextDepth, ply + 1, -beta, -alpha, isPv, maxAllowedPly);
        }
      }

      unmakeMoveInPlace(workBoard, m, undo);
      if (aborted) return 0;

      if (sc > bestScore) {
        bestScore = sc;
        bestMove = m;
      }
      if (sc > alpha) {
        alpha = sc;
        if (alpha >= beta) {
          if (!isCapture && !m.promoted) {
            const moveSig = (m.from << 6) | m.to;
            const kOff = ply << 1;
            if (killers[kOff] !== moveSig) {
              killers[kOff + 1] = killers[kOff];
              killers[kOff] = moveSig;
            }
            const hIdx = (turnIdx << 12) | moveSig;
            history[hIdx] = Math.min(28000, history[hIdx] + depth * depth);
          }
          break;
        }
      }
    }

    // Store in TT
    let flag = TT_EXACT;
    if (bestScore <= origAlpha) flag = TT_UPPER;
    else if (bestScore >= beta) flag = TT_LOWER;

    if (ttFlag[ttIdx] === TT_EMPTY || ttGen[ttIdx] !== currentGen || depth >= ttDepth[ttIdx]) {
      ttKey[ttIdx] = hash;
      ttScore[ttIdx] = scoreToTT(bestScore, ply);
      ttDepth[ttIdx] = depth;
      ttFlag[ttIdx] = flag;
      ttFrom[ttIdx] = bestMove.from;
      ttTo[ttIdx] = bestMove.to;
      ttPathSig[ttIdx] = movePathSignature(bestMove);
      ttGen[ttIdx] = currentGen;
    }

    return bestScore;
  }

  let completedDepth = 0;
  let bestMove = rootLegal[0];
  let bestScore = 0;
  let rootScoresMap = new Map();

  // Order initial root moves deterministically
  orderMoves(rootLegal, workBoard, turn === WHITE ? 0 : 1, 0, -1, -1, 0, killers, history);

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1 && performance.now() - startTime >= timeBudgetMs * 0.72) {
      break;
    }

    aborted = false;
    const maxAllowedPly = Math.min(MAX_PLY - 4, depth + 10);

    // Aspiration Window from depth >= 4
    let alpha = -INF;
    let beta = INF;
    let window = 45;
    if (depth >= 4 && Math.abs(bestScore) < WIN_THRESHOLD - 500) {
      alpha = bestScore - window;
      beta = bestScore + window;
    }

    let iterBestMove = rootLegal[0];
    let iterBestScore = -INF;
    const iterRootScores = new Map();

    // Aspiration re-search loop
    while (true) {
      aborted = false;
      iterBestScore = -INF;
      iterBestMove = rootLegal[0];

      // Put previous bestMove first at root
      const prevBestIdx = rootLegal.indexOf(bestMove);
      if (prevBestIdx > 0) {
        rootLegal.splice(prevBestIdx, 1);
        rootLegal.unshift(bestMove);
      }

      let curAlpha = alpha;
      const nextTurn = turn === WHITE ? BLACK : WHITE;

      for (let i = 0; i < rootLegal.length; i++) {
        const m = rootLegal[i];
        const undo = makeMoveInPlace(workBoard, m);
        const nextHash = updateZobristForMove(rootHash, m, undo);

        let sc;
        if (i === 0 || collectRootScores) {
          sc = -negamax(nextTurn, nextHash, depth - 1, 1, -beta, -curAlpha, true, maxAllowedPly);
        } else {
          sc = -negamax(nextTurn, nextHash, depth - 1, 1, -curAlpha - 1, -curAlpha, false, maxAllowedPly);
          if (!aborted && sc > curAlpha && sc < beta) {
            sc = -negamax(nextTurn, nextHash, depth - 1, 1, -beta, -curAlpha, true, maxAllowedPly);
          }
        }

        unmakeMoveInPlace(workBoard, m, undo);
        if (aborted) break;

        if (collectRootScores) {
          iterRootScores.set(m, sc);
        }

        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBestMove = m;
        }
        if (sc > curAlpha && !collectRootScores) {
          curAlpha = sc;
        }
      }

      if (aborted) break;

      if (iterBestScore <= alpha && alpha > -INF) {
        alpha = window > 160 ? -INF : alpha - window * 2;
        window *= 2;
        continue;
      }
      if (iterBestScore >= beta && beta < INF) {
        beta = window > 160 ? INF : beta + window * 2;
        window *= 2;
        continue;
      }
      break;
    }

    if (aborted) break;

    bestMove = iterBestMove;
    bestScore = iterBestScore;
    completedDepth = depth;
    if (collectRootScores) {
      rootScoresMap = iterRootScores;
    }

    // Store root in TT for PV extraction
    const rootIdx = Number(rootHash & TT_MASK);
    ttKey[rootIdx] = rootHash;
    ttScore[rootIdx] = scoreToTT(bestScore, 0);
    ttDepth[rootIdx] = depth;
    ttFlag[rootIdx] = TT_EXACT;
    ttFrom[rootIdx] = bestMove.from;
    ttTo[rootIdx] = bestMove.to;
    ttPathSig[rootIdx] = movePathSignature(bestMove);
    ttGen[rootIdx] = currentGen;

    // Stop early if forced win found
    if (Math.abs(bestScore) >= WIN_THRESHOLD && depth >= 2) {
      break;
    }
  }

  // Fallback if depth 1 somehow timed out
  if (completedDepth === 0) {
    completedDepth = 1;
    bestMove = rootLegal[0];
    bestScore = evaluateBoard(workBoard, turn, variant);
  }

  const pv = extractPV(workBoard, turn, variant, bestMove, 10);
  const rootMoves = collectRootScores
    ? Array.from(rootScoresMap.entries())
        .map(([move, score]) => ({ move, score }))
        .sort((a, b) => b.score - a.score)
    : [{ move: bestMove, score: bestScore }];

  return {
    bestMove,
    score: bestScore,
    depth: completedDepth,
    nodes,
    elapsedMs: Math.round((performance.now() - startTime) * 100) / 100,
    pv,
    rootMoves
  };
}
