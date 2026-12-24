/**
 * @fileoverview Motor de Busca Grandmaster:
 * Iterative Deepening, Aspiration Windows, PVS (Negamax Alpha-Beta),
 * Transposition Table (Zobrist 64-bit), Quiescence Search, NMP, LMR,
 * Check Extensions, MVV-LVA, Killer Moves e History Heuristic.
 */

import {
  Board, moveToUci, isCaptureMove, isTacticalMove,
  moveFrom, moveTo, moveCaptured, movePromotion,
} from './board.js';
import { evaluateBoard, SIMPLE_PIECE_VALUE } from './eval.js';

export const MAX_PLY = 64;
export const INF = 32000;
export const MATE_SCORE = 30000;
export const MATE_THRESHOLD = 29000;

// Transposition Table: 2^19 = 524.288 entradas (~11 MB em TypedArrays)
const TT_SIZE = 1 << 19;
const TT_MASK = BigInt(TT_SIZE - 1);
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

const ttKeys = new BigUint64Array(TT_SIZE);
const ttMoves = new Int32Array(TT_SIZE);
const ttScores = new Int16Array(TT_SIZE);
const ttDepths = new Uint8Array(TT_SIZE);
const ttFlags = new Uint8Array(TT_SIZE);

// Buffers pré-alocados (zero GC durante a busca)
const moveList = new Int32Array(MAX_PLY * 256);
const moveScores = new Int32Array(MAX_PLY * 256);
const killers = new Int32Array(MAX_PLY * 2);
const history = new Int32Array(2 * 64 * 64);
const pvLength = new Int32Array(MAX_PLY);
const pvTable = new Int32Array(MAX_PLY * MAX_PLY);

// Tabela LMR pré-computada
const LMR_TABLE = Array.from({ length: 64 }, () => new Uint8Array(64));
for (let d = 1; d < 64; d++) {
  for (let m = 1; m < 64; m++) {
    LMR_TABLE[d][m] = Math.max(1, Math.floor(0.75 + (Math.log(d) * Math.log(m)) / 2.25));
  }
}

// MVV-LVA [victim][attacker]
const VICTIM_SCORES = [0, 100, 320, 330, 500, 900, 20000];
const ATTACKER_SCORES = [0, 1, 2, 3, 4, 5, 6];

export function clearTranspositionTable() {
  ttKeys.fill(0n);
  ttMoves.fill(0);
  ttScores.fill(0);
  ttDepths.fill(0);
  ttFlags.fill(0);
}

function storeTT(hash, depth, score, flag, move, ply) {
  const idx = Number(hash & TT_MASK);
  let storedScore = score;
  if (storedScore > MATE_THRESHOLD) storedScore += ply;
  else if (storedScore < -MATE_THRESHOLD) storedScore -= ply;

  // Substituição: sempre grava se vazio, profundidade maior/igual, ou chave diferente
  if (ttKeys[idx] === 0n || ttDepths[idx] <= depth || ttKeys[idx] !== hash) {
    ttKeys[idx] = hash;
    ttMoves[idx] = move;
    ttScores[idx] = storedScore;
    ttDepths[idx] = depth;
    ttFlags[idx] = flag;
  }
}

function probeTT(hash) {
  const idx = Number(hash & TT_MASK);
  if (ttKeys[idx] === hash) {
    return idx;
  }
  return -1;
}

function scoreMoves(board, startIdx, endIdx, hashMove, ply) {
  const k0 = killers[ply * 2];
  const k1 = killers[ply * 2 + 1];
  const sideOffset = board.turn * 4096;

  for (let i = startIdx; i < endIdx; i++) {
    const m = moveList[i];
    if (m === hashMove) {
      moveScores[i] = 10_000_000;
      continue;
    }

    const promo = movePromotion(m);
    const cap = moveCaptured(m);

    if (promo !== 0) {
      moveScores[i] = 9_000_000 + VICTIM_SCORES[promo] + (cap ? VICTIM_SCORES[cap] : 0);
    } else if (cap !== 0) {
      const att = (m >>> 12) & 7;
      moveScores[i] = 8_000_000 + VICTIM_SCORES[cap] * 10 - ATTACKER_SCORES[att];
    } else if (m === k0) {
      moveScores[i] = 7_000_000;
    } else if (m === k1) {
      moveScores[i] = 6_900_000;
    } else {
      moveScores[i] = history[sideOffset + moveFrom(m) * 64 + moveTo(m)];
    }
  }
}

function pickBestMove(startIdx, endIdx) {
  let bestI = startIdx;
  let bestS = moveScores[startIdx];
  for (let i = startIdx + 1; i < endIdx; i++) {
    if (moveScores[i] > bestS) {
      bestS = moveScores[i];
      bestI = i;
    }
  }
  if (bestI !== startIdx) {
    const tmpM = moveList[startIdx];
    moveList[startIdx] = moveList[bestI];
    moveList[bestI] = tmpM;

    const tmpS = moveScores[startIdx];
    moveScores[startIdx] = moveScores[bestI];
    moveScores[bestI] = tmpS;
  }
  return moveList[startIdx];
}

/**
 * Executa a busca completa sobre um `Board` já carregado.
 */
export function searchPosition(board, options = {}) {
  const maxDepth = Math.min(MAX_PLY - 4, Math.max(1, options.maxDepth ?? 12));
  const maxTimeMs = Math.max(10, options.maxTimeMs ?? 2000);
  const softLimitMs = Math.max(10, Math.floor(maxTimeMs * 0.65));
  const styleWeights = options.styleWeights || null;
  const multiPv = Math.max(1, options.multiPv ?? 1);

  const startTime = Date.now();
  let nodes = 0;
  let aborted = false;

  killers.fill(0);
  // Envelhecimento leve da tabela de histórico
  for (let i = 0; i < history.length; i++) {
    history[i] >>= 2;
  }

  function checkTime() {
    if ((nodes & 2047) === 0 && Date.now() - startTime >= maxTimeMs) {
      aborted = true;
    }
    return aborted;
  }

  function quiescence(alpha, beta, ply) {
    nodes++;
    if (checkTime()) return 0;

    if (ply >= MAX_PLY - 1) {
      return evaluateBoard(board, styleWeights);
    }

    const inCheck = board.inCheck();
    let standPat = -INF;

    if (!inCheck) {
      standPat = evaluateBoard(board, styleWeights);
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    }

    const offset = ply * 256;
    // Se em xeque, gera todos os lances para escapar; senão apenas capturas/promoções
    const endIdx = board.generatePseudoMoves(moveList, offset, !inCheck);

    for (let i = offset; i < endIdx; i++) {
      const m = moveList[i];
      const promo = movePromotion(m);
      const cap = moveCaptured(m);
      if (promo) moveScores[i] = 9_000_000 + VICTIM_SCORES[promo];
      else if (cap) moveScores[i] = 8_000_000 + VICTIM_SCORES[cap] * 10 - ATTACKER_SCORES[(m >>> 12) & 7];
      else moveScores[i] = 0;
    }

    let legalCount = 0;
    for (let i = offset; i < endIdx; i++) {
      const m = pickBestMove(i, endIdx);

      // Delta pruning fora de xeque
      if (!inCheck) {
        const cap = moveCaptured(m);
        const promo = movePromotion(m);
        const gain = SIMPLE_PIECE_VALUE[cap] + (promo ? 800 : 0);
        if (standPat + gain + 200 < alpha) continue;
      }

      if (!board.makeMove(m)) continue;
      legalCount++;

      const score = -quiescence(-beta, -alpha, ply + 1);
      board.unmakeMove();

      if (aborted) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }

    if (inCheck && legalCount === 0) {
      return -MATE_SCORE + ply;
    }

    return alpha;
  }

  function negamax(depth, alpha, beta, ply, canNull) {
    nodes++;
    pvLength[ply] = ply;

    if (ply > 0 && checkTime()) return 0;

    // Empates por regra dos 50 lances, repetição ou material insuficiente
    if (ply > 0) {
      if (board.halfMoveClock >= 100 || board.isRepetition() || board.isInsufficientMaterial()) {
        return 0;
      }
    }

    if (ply >= MAX_PLY - 1) {
      return evaluateBoard(board, styleWeights);
    }

    const isPV = (beta - alpha) > 1;
    const inCheck = board.inCheck();

    // Check Extension (com limite de ply para evitar explosão)
    if (inCheck && ply < 32) {
      depth += 1;
    }

    if (depth <= 0) {
      return quiescence(alpha, beta, ply);
    }

    // Consulta Transposition Table
    const ttIdx = probeTT(board.hash);
    let hashMove = 0;
    if (ttIdx !== -1) {
      hashMove = ttMoves[ttIdx];
      if (ply > 0 && !isPV && ttDepths[ttIdx] >= depth) {
        let ttScore = ttScores[ttIdx];
        if (ttScore > MATE_THRESHOLD) ttScore -= ply;
        else if (ttScore < -MATE_THRESHOLD) ttScore += ply;

        const flag = ttFlags[ttIdx];
        if (flag === TT_EXACT) return ttScore;
        if (flag === TT_LOWER && ttScore >= beta) return ttScore;
        if (flag === TT_UPPER && ttScore <= alpha) return ttScore;
      }
    }

    // Reverse Futility Pruning (Static Null Move)
    if (!isPV && !inCheck && ply > 0 && depth <= 3) {
      const staticEval = evaluateBoard(board, styleWeights);
      if (staticEval - 120 * depth >= beta) {
        return staticEval;
      }
    }

    // Null Move Pruning
    if (canNull && !isPV && !inCheck && ply > 0 && depth >= 3 && board.hasNonPawnMaterial(board.turn)) {
      const R = depth >= 6 ? 3 : 2;
      board.makeNullMove();
      const nullScore = -negamax(depth - 1 - R, -beta, -beta + 1, ply + 1, false);
      board.unmakeNullMove();
      if (aborted) return 0;
      if (nullScore >= beta) return beta;
    }

    const offset = ply * 256;
    const endIdx = board.generatePseudoMoves(moveList, offset, false);
    scoreMoves(board, offset, endIdx, hashMove, ply);

    const origAlpha = alpha;
    let bestMove = 0;
    let bestScore = -INF;
    let legalMoves = 0;

    for (let i = offset; i < endIdx; i++) {
      const m = pickBestMove(i, endIdx);
      if (!board.makeMove(m)) continue;
      legalMoves++;

      const givesCheck = board.inCheck();
      const isTactical = isTacticalMove(m);
      let score;

      if (legalMoves === 1) {
        score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        // Late Move Reductions (LMR)
        let reduction = 0;
        if (
          legalMoves >= 4 &&
          depth >= 3 &&
          !inCheck &&
          !isTactical &&
          !givesCheck &&
          m !== killers[ply * 2] &&
          m !== killers[ply * 2 + 1]
        ) {
          reduction = Math.min(depth - 1, LMR_TABLE[Math.min(63, depth)][Math.min(63, legalMoves)]);
        }

        // Zero Window Search (com redução se aplicável)
        score = -negamax(depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true);

        // Se falhou alto na redução, rebusca na profundidade normal com Zero Window
        if (!aborted && reduction > 0 && score > alpha) {
          score = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        }

        // Se falhou alto na Zero Window em nó PV, rebusca com janela cheia
        if (!aborted && score > alpha && score < beta) {
          score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
        }
      }

      board.unmakeMove();
      if (aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;

        if (score > alpha) {
          alpha = score;

          // Atualiza tabela PV triangular
          pvTable[ply * MAX_PLY + ply] = m;
          const childLen = pvLength[ply + 1];
          for (let j = ply + 1; j < childLen; j++) {
            pvTable[ply * MAX_PLY + j] = pvTable[(ply + 1) * MAX_PLY + j];
          }
          pvLength[ply] = childLen;

          if (score >= beta) {
            if (!isCaptureMove(m)) {
              if (killers[ply * 2] !== m) {
                killers[ply * 2 + 1] = killers[ply * 2];
                killers[ply * 2] = m;
              }
              const hIdx = board.turn * 4096 + moveFrom(m) * 64 + moveTo(m);
              history[hIdx] = Math.min(1_000_000, history[hIdx] + depth * depth);
            }
            storeTT(board.hash, depth, beta, TT_LOWER, m, ply);
            return beta;
          }
        }
      }
    }

    if (legalMoves === 0) {
      return inCheck ? (-MATE_SCORE + ply) : 0;
    }

    const flag = alpha > origAlpha ? TT_EXACT : TT_UPPER;
    storeTT(board.hash, depth, bestScore, flag, bestMove, ply);
    return bestScore;
  }

  // Verifica se há lances legais disponíveis
  const rootLegalMoves = board.generateLegalMoves();
  if (rootLegalMoves.length === 0) {
    const inCheck = board.inCheck();
    return {
      bestMove: 0,
      bestMoveUci: null,
      evalCp: inCheck ? -MATE_SCORE : 0,
      mateIn: inCheck ? 0 : null,
      depth: 0,
      nodes: 1,
      pv: [],
      topMoves: [],
    };
  }

  // Se há apenas 1 lance legal, retorna rápido (mas ainda avalia em depth 1 para ter score)
  let bestMove = rootLegalMoves[0];
  let bestScore = 0;
  let completedDepth = 0;
  let bestPv = [moveToUci(bestMove)];

  // Iterative Deepening com Aspiration Windows
  let alpha = -INF;
  let beta = INF;

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1 && Date.now() - startTime >= softLimitMs) {
      break;
    }

    let delta = 25;
    if (depth >= 4 && Math.abs(bestScore) < MATE_THRESHOLD) {
      alpha = Math.max(-INF, bestScore - delta);
      beta = Math.min(INF, bestScore + delta);
    } else {
      alpha = -INF;
      beta = INF;
    }

    let score;
    while (true) {
      aborted = false;
      score = negamax(depth, alpha, beta, 0, true);
      if (aborted) break;

      if (score <= alpha) {
        alpha = Math.max(-INF, alpha - delta);
        delta *= 2;
        if (delta > 500) alpha = -INF;
      } else if (score >= beta) {
        beta = Math.min(INF, beta + delta);
        delta *= 2;
        if (delta > 500) beta = INF;
      } else {
        break;
      }
    }

    if (aborted) {
      // Nunca sobrescreve com iteração incompleta
      break;
    }

    const rootMove = pvTable[0] || bestMove;
    if (rootMove) {
      bestMove = rootMove;
      bestScore = score;
      completedDepth = depth;
      const pvLen = pvLength[0];
      bestPv = [];
      for (let i = 0; i < pvLen; i++) {
        const uci = moveToUci(pvTable[i]);
        if (uci) bestPv.push(uci);
      }
      if (bestPv.length === 0) bestPv = [moveToUci(bestMove)];
    }

    // Se encontrou mate forçado curto e já está em profundidade suficiente, pode parar
    if (Math.abs(bestScore) > MATE_THRESHOLD && depth >= 4) {
      break;
    }
  }

  // Coleta topMoves se MultiPV > 1 (usado para personalidades de Elo mais baixo ou análise)
  let topMoves = [{ move: bestMove, moveUci: moveToUci(bestMove), evalCp: bestScore }];
  if (multiPv > 1 && rootLegalMoves.length > 1) {
    const evalDepth = Math.max(1, Math.min(completedDepth || 1, 3));
    const scored = [];
    for (let i = 0; i < rootLegalMoves.length; i++) {
      const m = rootLegalMoves[i];
      board.makeMove(m);
      aborted = false;
      const sc = -negamax(evalDepth - 1, -INF, INF, 1, true);
      board.unmakeMove();
      scored.push({ move: m, moveUci: moveToUci(m), evalCp: sc });
    }
    scored.sort((a, b) => b.evalCp - a.evalCp);
    topMoves = scored.slice(0, multiPv);
  }

  let mateIn = null;
  if (Math.abs(bestScore) > MATE_THRESHOLD) {
    const pliesToMate = MATE_SCORE - Math.abs(bestScore);
    const movesToMate = Math.ceil(pliesToMate / 2);
    mateIn = bestScore > 0 ? movesToMate : -movesToMate;
  }

  return {
    bestMove,
    bestMoveUci: moveToUci(bestMove),
    evalCp: bestScore,
    mateIn,
    depth: completedDepth,
    nodes,
    pv: bestPv,
    topMoves,
  };
}
