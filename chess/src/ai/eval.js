/**
 * @fileoverview Avaliação Estática Tapered Eval (PeSTO + Termos Posicionais).
 * Zero alocações no caminho quente (`evaluateBoard`).
 */

import {
  Board, WHITE, BLACK, EMPTY,
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
} from './board.js';

export const TOTAL_PHASE = 24;

// Valores base PeSTO: [EMPTY, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING]
export const MG_VALUE = new Int32Array([0, 82, 337, 365, 477, 1025, 0]);
export const EG_VALUE = new Int32Array([0, 94, 281, 297, 512, 836, 0]);
export const PHASE_WEIGHT = new Int32Array([0, 0, 1, 1, 2, 4, 0]);

// Valores simples para MVV-LVA / contagem de material
export const SIMPLE_PIECE_VALUE = new Int32Array([0, 100, 320, 330, 500, 900, 20000]);

// --- Piece-Square Tables (PeSTO, perspectiva Brancas: index 0 = a8 .. 63 = h1) ---
const MG_PAWN_PST = new Int32Array([
    0,   0,   0,   0,   0,   0,  0,   0,
   98, 134,  61,  95,  68, 126, 34, -11,
   -6,   7,  26,  31,  65,  56, 25, -20,
  -14,  13,   6,  21,  23,  12, 17, -23,
  -27,  -2,  -5,  12,  17,   6, 10, -25,
  -26,  -4,  -4, -10,   3,   3, 33, -12,
  -35,  -1, -20, -23, -15,  24, 38, -22,
    0,   0,   0,   0,   0,   0,  0,   0,
]);

const EG_PAWN_PST = new Int32Array([
    0,   0,   0,   0,   0,   0,   0,   0,
  178, 173, 158, 134, 147, 132, 165, 187,
   94, 100,  85,  67,  56,  53,  82,  84,
   32,  24,  13,   5,  -2,   4,  17,  17,
   13,   9,  -3,  -7,  -7,  -8,   3,  -1,
    4,   7,  -6,   1,   0,  -5,  -1,  -8,
   13,   8,   8,  10,  13,   0,   2,  -7,
    0,   0,   0,   0,   0,   0,   0,   0,
]);

const MG_KNIGHT_PST = new Int32Array([
  -167, -89, -34, -49,  61, -97, -15, -107,
   -73, -41,  72,  36,  23,  62,   7,  -17,
   -47,  60,  37,  65,  84, 129,  73,   44,
    -9,  17,  19,  53,  37,  69,  18,   22,
   -13,   4,  16,  13,  28,  19,  21,   -8,
   -23,  -9,  12,  10,  19,  17,  25,  -16,
   -29, -53, -12,  -3,  -1,  18, -14,  -19,
  -105, -21, -58, -33, -17, -28, -19,  -23,
]);

const EG_KNIGHT_PST = new Int32Array([
  -58, -38, -13, -28, -31, -27, -63, -99,
  -25,  -8, -25,  -2,  -9, -25, -24, -52,
  -24, -20,  10,   9,  -1,  -9, -19, -41,
  -17,   3,  22,  22,  22,  11,   8, -18,
  -18,  -6,  16,  25,  16,  17,   4, -18,
  -23,  -3,  -1,  15,  10,  -3, -20, -22,
  -42, -20, -10,  -5,  -2, -20, -23, -44,
  -29, -51, -23, -15, -22, -18, -50, -64,
]);

const MG_BISHOP_PST = new Int32Array([
  -29,   4, -82, -37, -25, -42,   7,  -8,
  -26,  16, -18, -13,  30,  59,  18, -47,
  -16,  37,  43,  40,  35,  50,  37,  -2,
   -4,   5,  19,  50,  37,  37,   7,  -2,
   -6,  13,  13,  26,  34,  12,  10,   4,
    0,  15,  15,  15,  14,  27,  18,  10,
    4,  15,  16,   0,   7,  21,  33,   1,
  -33,  -3, -14, -21, -13, -12, -39, -21,
]);

const EG_BISHOP_PST = new Int32Array([
  -14, -21, -11,  -8, -7,  -9, -17, -24,
   -8,  -4,   7, -12, -3, -13,  -4, -14,
    2,  -8,   0,  -1, -2,   6,   0,   4,
   -3,   9,  12,   9, 14,  10,   3,   2,
   -6,   3,  13,  19,  7,  10,  -3,  -9,
  -12,  -3,   8,  10, 13,   3,  -7, -15,
  -14, -18,  -7,  -1,  4,  -9, -15, -27,
  -23,  -9, -23,  -5, -9, -16,  -5, -17,
]);

const MG_ROOK_PST = new Int32Array([
   32,  42,  32,  51, 63,  9,  31,  43,
   27,  32,  58,  62, 80, 67,  26,  44,
   -5,  19,  26,  36, 17, 45,  61,  16,
  -24, -11,   7,  26, 24, 35,  -8, -20,
  -36, -26, -12,  -1,  9, -7,   6, -23,
  -45, -25, -16, -17,  3,  0,  -5, -33,
  -44, -16, -20,  -9, -1, 11,  -6, -71,
  -19, -13,   1,  17, 16,  7, -37, -26,
]);

const EG_ROOK_PST = new Int32Array([
  13, 10, 18, 15, 12,  12,   8,   5,
  11, 13, 13, 11, -3,   3,   8,   3,
   7,  7,  7,  5,  4,  -3,  -5,  -3,
   4,  3, 13,  1,  2,   1,  -1,   2,
   3,  5,  8,  4, -5,  -6,  -8, -11,
  -4,  0, -5, -1, -7, -12,  -8, -16,
  -6, -6,  0,  2, -9,  -9, -11,  -3,
  -9,  2,  3, -1, -5, -13,   4, -20,
]);

const MG_QUEEN_PST = new Int32Array([
  -28,   0,  29,  12,  59,  44,  43,  45,
  -24, -39,  -5,   1, -16,  57,  28,  54,
  -13, -17,   7,   8,  29,  56,  47,  57,
  -27, -27, -16, -16,  -1,  17,  -2,   1,
   -9, -26,  -9, -10,  -2,  -4,   3,  -3,
  -14,   2, -11,  -2,  -5,   2,  14,   5,
  -35,  -8,  11,   2,   8,  15,  -3,   1,
   -1, -18,  -9,  10, -15, -25, -31, -50,
]);

const EG_QUEEN_PST = new Int32Array([
   -9,  22,  22,  27,  27,  19,  10,  20,
  -17,  20,  32,  41,  58,  25,  30,   0,
  -20,   6,   9,  49,  47,  35,  19,   9,
    3,  22,  24,  45,  57,  40,  57,  36,
  -18,  28,  19,  47,  31,  34,  39,  23,
  -16, -27,  15,   6,   9,  17,  10,   5,
  -22, -23, -30, -16, -16, -23, -36, -32,
  -33, -28, -22, -43,  -5, -32, -20, -41,
]);

const MG_KING_PST = new Int32Array([
  -65,  23,  16, -15, -56, -34,   2,  13,
   29,  -1, -20,  -7,  -8,  -4, -38, -29,
   -9,  24,   2, -16, -20,   6,  22, -22,
  -17, -20, -12, -27, -30, -25, -14, -36,
  -49,  -1, -27, -39, -46, -44, -33, -51,
  -14, -14, -22, -46, -44, -30, -15, -27,
    1,   7,  -8, -64, -43, -16,   9,   8,
  -15,  36,  12, -54,   8, -28,  24,  14,
]);

const EG_KING_PST = new Int32Array([
  -74, -35, -18, -18, -11,  15,   4, -17,
  -12,  17,  14,  17,  17,  38,  23,  11,
   10,  17,  23,  15,  20,  45,  44,  13,
   -8,  22,  24,  27,  26,  33,  26,   3,
  -18,  -4,  21,  24,  27,  23,   9, -11,
  -19,  -3,  11,  21,  23,  16,   7,  -9,
  -27, -11,   4,  13,  14,   4,  -5, -17,
  -53, -34, -21, -11, -28, -14, -24, -43,
]);

const MG_PST = [null, MG_PAWN_PST, MG_KNIGHT_PST, MG_BISHOP_PST, MG_ROOK_PST, MG_QUEEN_PST, MG_KING_PST];
const EG_PST = [null, EG_PAWN_PST, EG_KNIGHT_PST, EG_BISHOP_PST, EG_ROOK_PST, EG_QUEEN_PST, EG_KING_PST];

// Bônus de Peão Passado por avanço (0..7 ranks avançados)
const PASSED_MG = new Int32Array([0, 5, 10, 16, 26, 42, 65, 0]);
const PASSED_EG = new Int32Array([0, 10, 18, 30, 50, 80, 120, 0]);

// Buffers reutilizáveis para contagem por coluna (zero alocações)
const wPawnFiles = new Int32Array(8);
const bPawnFiles = new Int32Array(8);
const wPawnMinRank = new Int32Array(8); // menor rank (mais avançado para Brancas: 0 é rank 8)
const bPawnMaxRank = new Int32Array(8); // maior rank (mais avançado para Pretas: 7 é rank 1)

// Pré-cálculo de ataques de peão para avaliação de mobilidade segura
const wPawnAttacks = new Uint8Array(64);
const bPawnAttacks = new Uint8Array(64);

const MOBILITY_DIRS = [
  null,
  null,
  [-17, -15, -10, -6, 6, 10, 15, 17], // Knight (via rank/file check)
  [-9, -7, 7, 9],                     // Bishop
  [-8, 8, -1, 1],                     // Rook
  [-9, -8, -7, -1, 1, 7, 8, 9],       // Queen
];

/**
 * Avalia a posição atual do tabuleiro em centipawns,
 * do ponto de vista do lado a jogar (`board.turn`).
 */
export function evaluateBoard(board, styleWeights = null) {
  const squares = board.squares;
  let mgScore = 0;
  let egScore = 0;
  let gamePhase = 0;

  let wBishops = 0;
  let bBishops = 0;

  wPawnFiles.fill(0);
  bPawnFiles.fill(0);
  wPawnMinRank.fill(8);
  bPawnMaxRank.fill(-1);
  wPawnAttacks.fill(0);
  bPawnAttacks.fill(0);

  // 1. Material + PST + Coleta de peões e bispos
  for (let sq = 0; sq < 64; sq++) {
    const p = squares[sq];
    if (p === EMPTY) continue;

    const type = p & 7;
    const color = p >> 3;
    const pstIdx = color === WHITE ? sq : (sq ^ 56);

    const mgVal = MG_VALUE[type] + MG_PST[type][pstIdx];
    const egVal = EG_VALUE[type] + EG_PST[type][pstIdx];
    gamePhase += PHASE_WEIGHT[type];

    if (color === WHITE) {
      mgScore += mgVal;
      egScore += egVal;
      if (type === BISHOP) wBishops++;
      else if (type === PAWN) {
        const r = sq >> 3;
        const f = sq & 7;
        wPawnFiles[f]++;
        if (r < wPawnMinRank[f]) wPawnMinRank[f] = r;
        if (r > 0) {
          if (f > 0) wPawnAttacks[sq - 9] = 1;
          if (f < 7) wPawnAttacks[sq - 7] = 1;
        }
      }
    } else {
      mgScore -= mgVal;
      egScore -= egVal;
      if (type === BISHOP) bBishops++;
      else if (type === PAWN) {
        const r = sq >> 3;
        const f = sq & 7;
        bPawnFiles[f]++;
        if (r > bPawnMaxRank[f]) bPawnMaxRank[f] = r;
        if (r < 7) {
          if (f > 0) bPawnAttacks[sq + 7] = 1;
          if (f < 7) bPawnAttacks[sq + 9] = 1;
        }
      }
    }
  }

  // 2. Par de Bispos
  if (wBishops >= 2) { mgScore += 30; egScore += 45; }
  if (bBishops >= 2) { mgScore -= 30; egScore -= 45; }

  // 3. Estrutura de Peões (Dobrados, Isolados)
  for (let f = 0; f < 8; f++) {
    const wc = wPawnFiles[f];
    if (wc > 0) {
      if (wc > 1) {
        const extra = wc - 1;
        mgScore -= 10 * extra;
        egScore -= 18 * extra;
      }
      const hasNeighbor = (f > 0 && wPawnFiles[f - 1] > 0) || (f < 7 && wPawnFiles[f + 1] > 0);
      if (!hasNeighbor) {
        mgScore -= 12 * wc;
        egScore -= 15 * wc;
      }
    }

    const bc = bPawnFiles[f];
    if (bc > 0) {
      if (bc > 1) {
        const extra = bc - 1;
        mgScore += 10 * extra;
        egScore += 18 * extra;
      }
      const hasNeighbor = (f > 0 && bPawnFiles[f - 1] > 0) || (f < 7 && bPawnFiles[f + 1] > 0);
      if (!hasNeighbor) {
        mgScore += 12 * bc;
        egScore += 15 * bc;
      }
    }
  }

  // 4. Peões Passados + Torres em colunas abertas/7ª + Mobilidade + Zona de Ataque ao Rei
  let wKingAttackers = 0;
  let bKingAttackers = 0;
  const wKingSq = board.kingSq[WHITE];
  const bKingSq = board.kingSq[BLACK];
  const wkR = wKingSq >> 3, wkF = wKingSq & 7;
  const bkR = bKingSq >> 3, bkF = bKingSq & 7;

  const mobMult = styleWeights?.mobility ?? 1.0;
  const aggroMult = styleWeights?.aggression ?? 1.0;

  for (let sq = 0; sq < 64; sq++) {
    const p = squares[sq];
    if (p === EMPTY) continue;
    const type = p & 7;
    const color = p >> 3;
    const r = sq >> 3;
    const f = sq & 7;

    if (type === PAWN) {
      if (color === WHITE) {
        // Peão passado branco: nenhum peão preto na frente nas colunas f-1, f, f+1
        let passed = true;
        for (let nf = Math.max(0, f - 1); nf <= Math.min(7, f + 1); nf++) {
          if (bPawnMaxRank[nf] !== -1 && bPawnMaxRank[nf] < r) {
            // bPawnMaxRank[nf] < r significa que há peão preto acima (mais perto da 8ª)
            // Mas espere: para Brancas avançando para r=0, um peão preto bloqueia se estiver em rank <= r (ou seja, < r)!
            passed = false;
            break;
          }
        }
        if (passed) {
          // Também checa se há outro peão preto no mesmo file mais avançado (bPawnMaxRank < r já cobre)
          const adv = 7 - r;
          mgScore += PASSED_MG[adv];
          egScore += PASSED_EG[adv];
        }
      } else {
        // Peão passado preto: nenhum peão branco em rank > r nas colunas f-1..f+1
        let passed = true;
        for (let nf = Math.max(0, f - 1); nf <= Math.min(7, f + 1); nf++) {
          if (wPawnMinRank[nf] !== 8 && wPawnMinRank[nf] > r) {
            passed = false;
            break;
          }
        }
        if (passed) {
          const adv = r;
          mgScore -= PASSED_MG[adv];
          egScore -= PASSED_EG[adv];
        }
      }
      continue;
    }

    if (type === KING) continue;

    // Torres: colunas abertas / semi-abertas e 7ª fileira
    if (type === ROOK) {
      if (color === WHITE) {
        if (wPawnFiles[f] === 0) {
          if (bPawnFiles[f] === 0) { mgScore += 22; egScore += 18; }
          else { mgScore += 12; egScore += 10; }
        }
        if (r === 1) { mgScore += 25; egScore += 35; }
      } else {
        if (bPawnFiles[f] === 0) {
          if (wPawnFiles[f] === 0) { mgScore -= 22; egScore -= 18; }
          else { mgScore -= 12; egScore -= 10; }
        }
        if (r === 6) { mgScore -= 25; egScore -= 35; }
      }
    }

    // Mobilidade segura & ataques ao anel do rei adversário
    let safeMoves = 0;
    let hitsEnemyKingZone = false;
    const enemyPawnAtt = color === WHITE ? bPawnAttacks : wPawnAttacks;
    const enemyKR = color === WHITE ? bkR : wkR;
    const enemyKF = color === WHITE ? bkF : wkF;
    const usBit = color << 3;

    if (type === KNIGHT) {
      const kDr = [-2, -2, -1, -1, 1, 1, 2, 2];
      const kDf = [-1, 1, -2, 2, -2, 2, -1, 1];
      for (let i = 0; i < 8; i++) {
        const nr = r + kDr[i];
        const nf = f + kDf[i];
        if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
        const tsq = (nr << 3) | nf;
        const tp = squares[tsq];
        if (tp !== EMPTY && (tp & 8) === usBit) continue;
        if (!enemyPawnAtt[tsq]) safeMoves++;
        if (Math.abs(nr - enemyKR) <= 1 && Math.abs(nf - enemyKF) <= 1) hitsEnemyKingZone = true;
      }
    } else {
      const dirs = MOBILITY_DIRS[type];
      for (let d = 0; d < dirs.length; d++) {
        const step = dirs[d];
        let cr = r;
        let cf = f;
        const dr = step === -8 ? -1 : step === 8 ? 1 : step === -9 || step === -7 ? -1 : step === 7 || step === 9 ? 1 : 0;
        const df = step === -1 || step === -9 || step === 7 ? -1 : step === 1 || step === -7 || step === 9 ? 1 : 0;
        while (true) {
          cr += dr;
          cf += df;
          if (cr < 0 || cr > 7 || cf < 0 || cf > 7) break;
          const tsq = (cr << 3) | cf;
          const tp = squares[tsq];
          if (tp !== EMPTY && (tp & 8) === usBit) break;
          if (!enemyPawnAtt[tsq]) safeMoves++;
          if (Math.abs(cr - enemyKR) <= 1 && Math.abs(cf - enemyKF) <= 1) hitsEnemyKingZone = true;
          if (tp !== EMPTY) break;
        }
      }
    }

    const mobWeight = type === KNIGHT ? 4 : type === BISHOP ? 3 : type === ROOK ? 2 : 1;
    const mobBonus = Math.trunc(safeMoves * mobWeight * mobMult);
    if (color === WHITE) {
      mgScore += mobBonus;
      egScore += mobBonus;
      if (hitsEnemyKingZone) bKingAttackers++;
    } else {
      mgScore -= mobBonus;
      egScore -= mobBonus;
      if (hitsEnemyKingZone) wKingAttackers++;
    }
  }

  // 5. Segurança do Rei (Midgame: Pawn Shield + Colunas Abertas + Zona de Ataque)
  const safetyMult = styleWeights?.kingSafety ?? 1.0;
  if (wKingSq >= 0) {
    let wSafety = 0;
    if (wkR >= 6) {
      for (let nf = Math.max(0, wkF - 1); nf <= Math.min(7, wkF + 1); nf++) {
        if (squares[(6 << 3) | nf] === (PAWN)) wSafety += 12;
        else if (squares[(5 << 3) | nf] === (PAWN)) wSafety += 6;
        if (wPawnFiles[nf] === 0) wSafety -= 20;
      }
    }
    if (wKingAttackers >= 2) {
      wSafety -= Math.trunc(wKingAttackers * wKingAttackers * 8 * aggroMult);
    }
    mgScore += Math.trunc(wSafety * safetyMult);
  }

  if (bKingSq >= 0) {
    let bSafety = 0;
    if (bkR <= 1) {
      for (let nf = Math.max(0, bkF - 1); nf <= Math.min(7, bkF + 1); nf++) {
        if (squares[(1 << 3) | nf] === (PAWN | 8)) bSafety += 12;
        else if (squares[(2 << 3) | nf] === (PAWN | 8)) bSafety += 6;
        if (bPawnFiles[nf] === 0) bSafety -= 20;
      }
    }
    if (bKingAttackers >= 2) {
      bSafety -= Math.trunc(bKingAttackers * bKingAttackers * 8 * aggroMult);
    }
    mgScore -= Math.trunc(bSafety * safetyMult);
  }

  // 6. Interpolação Tapered (MG / EG)
  const mgPhase = Math.min(gamePhase, TOTAL_PHASE);
  const egPhase = TOTAL_PHASE - mgPhase;
  const whiteEval = Math.trunc((mgScore * mgPhase + egScore * egPhase) / TOTAL_PHASE);

  return board.turn === WHITE ? whiteEval : -whiteEval;
}

/**
 * Conta material simples (em centipawns) para cada lado.
 */
export function countMaterial(board) {
  let white = 0;
  let black = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = board.squares[sq];
    if (p === EMPTY) continue;
    const type = p & 7;
    if (type === KING) continue;
    if ((p >> 3) === WHITE) white += SIMPLE_PIECE_VALUE[type];
    else black += SIMPLE_PIECE_VALUE[type];
  }
  return { white, black };
}

/**
 * Avalia uma posição FEN retornando dados detalhados para API/Coach.
 */
export function evaluatePosition(fen, options = {}) {
  const board = new Board(fen);
  const sideEval = evaluateBoard(board, options.styleWeights || null);
  const whiteCp = board.turn === WHITE ? sideEval : -sideEval;
  const mat = countMaterial(board);

  let phase = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = board.squares[sq];
    if (p !== EMPTY) phase += PHASE_WEIGHT[p & 7];
  }

  return {
    evalCp: sideEval,
    whiteCp,
    sideToMove: board.turn === WHITE ? 'w' : 'b',
    phase: Math.min(phase, TOTAL_PHASE),
    material: mat,
  };
}
