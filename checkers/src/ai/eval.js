/**
 * Royal Checkers Arena — Positional & Tapered Evaluation (eval.js)
 * Centipawn scale: 100 = 1 Man (Pedra).
 * Supports BRAZILIAN (Flying King = 340) and CLASSIC (Short King = 165).
 */

import {
  WHITE,
  BLACK,
  WHITE_MAN,
  WHITE_KING,
  BLACK_MAN,
  BLACK_KING,
  VARIANT_CLASSIC,
  DARK_SQUARES
} from './movegenCore.js';

export const MAN_VALUE = 100;
export const KING_VALUE_BRAZILIAN = 340;
export const KING_VALUE_CLASSIC = 165;

// Precomputed square masks / tables (64 squares)
// Core center: c5(26), e5(28), d4(35), f4(37)
// Extended center: d6(19), f6(21), c3(42), e3(44)
// Flank center: b4(33), g5(30)
const CENTER_BONUS = new Int16Array(64);
CENTER_BONUS[26] = 26;
CENTER_BONUS[28] = 26;
CENTER_BONUS[35] = 26;
CENTER_BONUS[37] = 26;
CENTER_BONUS[19] = 15;
CENTER_BONUS[21] = 15;
CENTER_BONUS[42] = 15;
CENTER_BONUS[44] = 15;
CENTER_BONUS[33] = 6;
CENTER_BONUS[30] = 6;

// Main diagonal a1(56) - h8(7): 56, 49, 42, 35, 28, 21, 14, 7
const IS_MAIN_DIAGONAL = new Uint8Array(64);
for (const sq of [56, 49, 42, 35, 28, 21, 14, 7]) IS_MAIN_DIAGONAL[sq] = 1;

// Double diagonals: a3-f8 (40,33,26,19,12,5) and c1-h6 (58,51,44,37,30,23)
const IS_DOUBLE_DIAGONAL = new Uint8Array(64);
for (const sq of [40, 33, 26, 19, 12, 5, 58, 51, 44, 37, 30, 23]) IS_DOUBLE_DIAGONAL[sq] = 1;

// Edge columns (a = col 0, h = col 7)
const IS_EDGE = new Uint8Array(64);
for (let sq = 0; sq < 64; sq++) {
  const c = sq & 7;
  if (c === 0 || c === 7) IS_EDGE[sq] = 1;
}

// Advancement bonus by row for White (row 7->0) and Black (row 0->7)
const WHITE_ADV_BONUS = [0, 34, 20, 12, 6, 2, 0, 0];
const BLACK_ADV_BONUS = [0, 0, 2, 6, 12, 20, 34, 0];

const DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];

function countKingMobilityBrazilian(board, sq) {
  const r = sq >> 3;
  const c = sq & 7;
  let reach = 0;
  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0];
    const dc = DIRS[d][1];
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
      if (board[(nr << 3) | nc] !== null) break;
      reach++;
      nr += dr;
      nc += dc;
    }
  }
  return reach;
}

function countKingMobilityClassic(board, sq) {
  const r = sq >> 3;
  const c = sq & 7;
  let reach = 0;
  for (let d = 0; d < 4; d++) {
    const nr = r + DIRS[d][0];
    const nc = c + DIRS[d][1];
    if (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
      if (board[(nr << 3) | nc] === null) reach++;
    }
  }
  return reach;
}

function isPassedWhiteMan(board, r, c) {
  // Check if any enemy piece is ahead in the promotion cone (rows 0..r-1)
  for (let rr = 0; rr < r; rr++) {
    const span = r - rr;
    const minC = Math.max(0, c - span);
    const maxC = Math.min(7, c + span);
    for (let cc = minC; cc <= maxC; cc++) {
      if (((rr + cc) & 1) === 0) continue;
      const p = board[(rr << 3) | cc];
      if (p === BLACK_MAN || p === BLACK_KING) return false;
    }
  }
  return true;
}

function isPassedBlackMan(board, r, c) {
  for (let rr = r + 1; rr <= 7; rr++) {
    const span = rr - r;
    const minC = Math.max(0, c - span);
    const maxC = Math.min(7, c + span);
    for (let cc = minC; cc <= maxC; cc++) {
      if (((rr + cc) & 1) === 0) continue;
      const p = board[(rr << 3) | cc];
      if (p === WHITE_MAN || p === WHITE_KING) return false;
    }
  }
  return true;
}

/**
 * Computes detailed positional breakdown from White's perspective.
 * Used by both Coach/UI and evaluateWhite.
 */
export function analyzeBoardFeatures(board, variant = 'BRAZILIAN') {
  const isBrazilian = variant !== VARIANT_CLASSIC;
  const kingVal = isBrazilian ? KING_VALUE_BRAZILIAN : KING_VALUE_CLASSIC;

  let wMen = 0;
  let wQueens = 0;
  let bMen = 0;
  let bQueens = 0;

  let materialCp = 0;
  let centerCp = 0;
  let baseCp = 0;
  let edgeCp = 0;
  let diagonalCp = 0;
  let advancementCp = 0;
  let structureCp = 0;
  let mobilityCp = 0;
  let endgameCp = 0;

  const wKingsSq = [];
  const bKingsSq = [];
  const wMenSq = [];
  const bMenSq = [];

  for (let i = 0; i < 32; i++) {
    const sq = DARK_SQUARES[i];
    const p = board[sq];
    if (p === null) continue;

    const r = sq >> 3;
    const c = sq & 7;

    if (p === WHITE_MAN) {
      wMen++;
      wMenSq.push(sq);
      materialCp += MAN_VALUE;
      centerCp += CENTER_BONUS[sq];
      advancementCp += WHITE_ADV_BONUS[r];

      if (IS_EDGE[sq] && r < 7) {
        edgeCp -= 13;
      }
      if (IS_MAIN_DIAGONAL[sq]) {
        diagonalCp += isBrazilian ? 6 : 3;
      } else if (IS_DOUBLE_DIAGONAL[sq]) {
        diagonalCp += isBrazilian ? 3 : 1;
      }

      // Support from behind (row r+1)
      let supported = false;
      if (r < 7) {
        if (c > 0 && board[((r + 1) << 3) | (c - 1)] === WHITE_MAN) supported = true;
        if (c < 7 && board[((r + 1) << 3) | (c + 1)] === WHITE_MAN) supported = true;
      }
      if (supported) structureCp += 7;
      else if (r <= 3) structureCp -= 6; // overextended unsupported man

      // Forward mobility
      let mob = 0;
      if (r > 0) {
        if (c > 0 && board[((r - 1) << 3) | (c - 1)] === null) mob++;
        if (c < 7 && board[((r - 1) << 3) | (c + 1)] === null) mob++;
      }
      mobilityCp += mob * 4;
      if (mob === 0 && r < 7) mobilityCp -= 4;
    } else if (p === BLACK_MAN) {
      bMen++;
      bMenSq.push(sq);
      materialCp -= MAN_VALUE;
      centerCp -= CENTER_BONUS[sq];
      advancementCp -= BLACK_ADV_BONUS[r];

      if (IS_EDGE[sq] && r > 0) {
        edgeCp += 13;
      }
      if (IS_MAIN_DIAGONAL[sq]) {
        diagonalCp -= isBrazilian ? 6 : 3;
      } else if (IS_DOUBLE_DIAGONAL[sq]) {
        diagonalCp -= isBrazilian ? 3 : 1;
      }

      let supported = false;
      if (r > 0) {
        if (c > 0 && board[((r - 1) << 3) | (c - 1)] === BLACK_MAN) supported = true;
        if (c < 7 && board[((r - 1) << 3) | (c + 1)] === BLACK_MAN) supported = true;
      }
      if (supported) structureCp -= 7;
      else if (r >= 4) structureCp += 6;

      let mob = 0;
      if (r < 7) {
        if (c > 0 && board[((r + 1) << 3) | (c - 1)] === null) mob++;
        if (c < 7 && board[((r + 1) << 3) | (c + 1)] === null) mob++;
      }
      mobilityCp -= mob * 4;
      if (mob === 0 && r > 0) mobilityCp += 4;
    } else if (p === WHITE_KING) {
      wQueens++;
      wKingsSq.push(sq);
      materialCp += kingVal;
      centerCp += (CENTER_BONUS[sq] >> 1);
      if (IS_MAIN_DIAGONAL[sq]) {
        diagonalCp += isBrazilian ? 26 : 9;
      } else if (IS_DOUBLE_DIAGONAL[sq]) {
        diagonalCp += isBrazilian ? 15 : 4;
      }
      if (IS_EDGE[sq] && !(isBrazilian && IS_MAIN_DIAGONAL[sq])) {
        edgeCp -= 8;
      }
      const reach = isBrazilian
        ? countKingMobilityBrazilian(board, sq)
        : countKingMobilityClassic(board, sq);
      mobilityCp += isBrazilian ? Math.min(reach, 8) * 3 : reach * 6;
      if (reach === 0) mobilityCp -= 18;
    } else if (p === BLACK_KING) {
      bQueens++;
      bKingsSq.push(sq);
      materialCp -= kingVal;
      centerCp -= (CENTER_BONUS[sq] >> 1);
      if (IS_MAIN_DIAGONAL[sq]) {
        diagonalCp -= isBrazilian ? 26 : 9;
      } else if (IS_DOUBLE_DIAGONAL[sq]) {
        diagonalCp -= isBrazilian ? 15 : 4;
      }
      if (IS_EDGE[sq] && !(isBrazilian && IS_MAIN_DIAGONAL[sq])) {
        edgeCp += 8;
      }
      const reach = isBrazilian
        ? countKingMobilityBrazilian(board, sq)
        : countKingMobilityClassic(board, sq);
      mobilityCp -= isBrazilian ? Math.min(reach, 8) * 3 : reach * 6;
      if (reach === 0) mobilityCp += 18;
    }
  }

  // Terminal piece-elimination safeguard
  if (wMen + wQueens === 0) {
    return {
      whiteEvalCp: -19500,
      materialCp: -19500,
      centerCp: 0,
      baseCp: 0,
      edgeCp: 0,
      diagonalCp: 0,
      advancementCp: 0,
      structureCp: 0,
      mobilityCp: 0,
      endgameCp: 0,
      counts: { wMen, wQueens, bMen, bQueens }
    };
  }
  if (bMen + bQueens === 0) {
    return {
      whiteEvalCp: 19500,
      materialCp: 19500,
      centerCp: 0,
      baseCp: 0,
      edgeCp: 0,
      diagonalCp: 0,
      advancementCp: 0,
      structureCp: 0,
      mobilityCp: 0,
      endgameCp: 0,
      counts: { wMen, wQueens, bMen, bQueens }
    };
  }

  const totalPieces = wMen + wQueens + bMen + bQueens;

  // Defensive base / Golden Bridge (scales down in deep endgame)
  if (totalPieces > 5) {
    // White back rank: a1(56), c1(58), e1(60), g1(62)
    const w56 = board[56] === WHITE_MAN;
    const w58 = board[58] === WHITE_MAN;
    const w60 = board[60] === WHITE_MAN;
    const w62 = board[62] === WHITE_MAN;
    if (w58) baseCp += 18;
    if (w60) baseCp += 18;
    if (w56) baseCp += 12;
    if (w62) baseCp += 12;
    if (w58 && w60) baseCp += 10; // Golden bridge c1 + e1
    else if (w56 && w60) baseCp += 8;

    // Black back rank: b8(1), d8(3), f8(5), h8(7)
    const b1 = board[1] === BLACK_MAN;
    const b3 = board[3] === BLACK_MAN;
    const b5 = board[5] === BLACK_MAN;
    const b7 = board[7] === BLACK_MAN;
    if (b3) baseCp -= 18;
    if (b5) baseCp -= 18;
    if (b1) baseCp -= 12;
    if (b7) baseCp -= 12;
    if (b3 && b5) baseCp -= 10;
    else if (b3 && b7) baseCp -= 8;
  }

  // Passed men & Endgame heuristics
  if (totalPieces <= 10) {
    for (let i = 0; i < wMenSq.length; i++) {
      const sq = wMenSq[i];
      const r = sq >> 3;
      const c = sq & 7;
      if (r <= 4 && isPassedWhiteMan(board, r, c)) {
        endgameCp += 24 + (5 - r) * 10;
      }
    }
    for (let i = 0; i < bMenSq.length; i++) {
      const sq = bMenSq[i];
      const r = sq >> 3;
      const c = sq & 7;
      if (r >= 3 && isPassedBlackMan(board, r, c)) {
        endgameCp -= 24 + (r - 2) * 10;
      }
    }
  }

  if (totalPieces <= 6) {
    // King hunting & centralization in endgame
    for (let i = 0; i < wKingsSq.length; i++) {
      const ksq = wKingsSq[i];
      const kr = ksq >> 3;
      const kc = ksq & 7;
      const distCenter = Math.abs(kr - 3.5) + Math.abs(kc - 3.5);
      endgameCp += Math.round((7 - distCenter) * 3);

      // Proximity to enemy men when ahead
      if (materialCp > 80 && bMenSq.length > 0) {
        let minDist = 14;
        for (let j = 0; j < bMenSq.length; j++) {
          const msq = bMenSq[j];
          const d = Math.abs(kr - (msq >> 3)) + Math.abs(kc - (msq & 7));
          if (d < minDist) minDist = d;
        }
        endgameCp += Math.max(0, 10 - minDist) * 3;
      }
    }

    for (let i = 0; i < bKingsSq.length; i++) {
      const ksq = bKingsSq[i];
      const kr = ksq >> 3;
      const kc = ksq & 7;
      const distCenter = Math.abs(kr - 3.5) + Math.abs(kc - 3.5);
      endgameCp -= Math.round((7 - distCenter) * 3);

      if (materialCp < -80 && wMenSq.length > 0) {
        let minDist = 14;
        for (let j = 0; j < wMenSq.length; j++) {
          const msq = wMenSq[j];
          const d = Math.abs(kr - (msq >> 3)) + Math.abs(kc - (msq & 7));
          if (d < minDist) minDist = d;
        }
        endgameCp -= Math.max(0, 10 - minDist) * 3;
      }
    }

    // Trade-down bonus when clearly ahead in material
    if (materialCp >= 100) {
      endgameCp += (6 - totalPieces) * 8;
    } else if (materialCp <= -100) {
      endgameCp -= (6 - totalPieces) * 8;
    }
  } else if (Math.abs(materialCp) >= 100) {
    // Mild simplification incentive in midgame when ahead
    const tradeBonus = Math.round((24 - totalPieces) * 1.5);
    endgameCp += materialCp > 0 ? tradeBonus : -tradeBonus;
  }

  const whiteEvalCp = Math.round(
    materialCp +
      centerCp +
      baseCp +
      edgeCp +
      diagonalCp +
      advancementCp +
      structureCp +
      mobilityCp +
      endgameCp
  );

  return {
    whiteEvalCp,
    materialCp,
    centerCp,
    baseCp,
    edgeCp,
    diagonalCp,
    advancementCp,
    structureCp,
    mobilityCp,
    endgameCp,
    counts: { wMen, wQueens, bMen, bQueens }
  };
}

/**
 * Fast static evaluation from White's perspective (hot path for search).
 */
export function evaluateWhite(board, variant = 'BRAZILIAN') {
  const isBrazilian = variant !== VARIANT_CLASSIC;
  const kingVal = isBrazilian ? KING_VALUE_BRAZILIAN : KING_VALUE_CLASSIC;

  let wMen = 0;
  let wQueens = 0;
  let bMen = 0;
  let bQueens = 0;
  let score = 0;

  let wKingsCount = 0;
  let bKingsCount = 0;

  for (let i = 0; i < 32; i++) {
    const sq = DARK_SQUARES[i];
    const p = board[sq];
    if (p === null) continue;

    const r = sq >> 3;
    const c = sq & 7;

    if (p === WHITE_MAN) {
      wMen++;
      score += MAN_VALUE + CENTER_BONUS[sq] + WHITE_ADV_BONUS[r];
      if (IS_EDGE[sq] && r < 7) score -= 13;
      if (IS_MAIN_DIAGONAL[sq]) score += isBrazilian ? 6 : 3;
      else if (IS_DOUBLE_DIAGONAL[sq]) score += isBrazilian ? 3 : 1;

      if (
        r < 7 &&
        ((c > 0 && board[((r + 1) << 3) | (c - 1)] === WHITE_MAN) ||
          (c < 7 && board[((r + 1) << 3) | (c + 1)] === WHITE_MAN))
      ) {
        score += 7;
      } else if (r <= 3) {
        score -= 6;
      }

      let mob = 0;
      if (r > 0) {
        if (c > 0 && board[((r - 1) << 3) | (c - 1)] === null) mob++;
        if (c < 7 && board[((r - 1) << 3) | (c + 1)] === null) mob++;
      }
      score += mob * 4;
      if (mob === 0 && r < 7) score -= 4;
    } else if (p === BLACK_MAN) {
      bMen++;
      score -= MAN_VALUE + CENTER_BONUS[sq] + BLACK_ADV_BONUS[r];
      if (IS_EDGE[sq] && r > 0) score += 13;
      if (IS_MAIN_DIAGONAL[sq]) score -= isBrazilian ? 6 : 3;
      else if (IS_DOUBLE_DIAGONAL[sq]) score -= isBrazilian ? 3 : 1;

      if (
        r > 0 &&
        ((c > 0 && board[((r - 1) << 3) | (c - 1)] === BLACK_MAN) ||
          (c < 7 && board[((r - 1) << 3) | (c + 1)] === BLACK_MAN))
      ) {
        score -= 7;
      } else if (r >= 4) {
        score += 6;
      }

      let mob = 0;
      if (r < 7) {
        if (c > 0 && board[((r + 1) << 3) | (c - 1)] === null) mob++;
        if (c < 7 && board[((r + 1) << 3) | (c + 1)] === null) mob++;
      }
      score -= mob * 4;
      if (mob === 0 && r > 0) score += 4;
    } else if (p === WHITE_KING) {
      wQueens++;
      wKingsCount++;
      score += kingVal + (CENTER_BONUS[sq] >> 1);
      if (IS_MAIN_DIAGONAL[sq]) score += isBrazilian ? 26 : 9;
      else if (IS_DOUBLE_DIAGONAL[sq]) score += isBrazilian ? 15 : 4;
      if (IS_EDGE[sq] && !(isBrazilian && IS_MAIN_DIAGONAL[sq])) score -= 8;
      const reach = isBrazilian
        ? countKingMobilityBrazilian(board, sq)
        : countKingMobilityClassic(board, sq);
      score += isBrazilian ? Math.min(reach, 8) * 3 : reach * 6;
      if (reach === 0) score -= 18;
    } else if (p === BLACK_KING) {
      bQueens++;
      bKingsCount++;
      score -= kingVal + (CENTER_BONUS[sq] >> 1);
      if (IS_MAIN_DIAGONAL[sq]) score -= isBrazilian ? 26 : 9;
      else if (IS_DOUBLE_DIAGONAL[sq]) score -= isBrazilian ? 15 : 4;
      if (IS_EDGE[sq] && !(isBrazilian && IS_MAIN_DIAGONAL[sq])) score += 8;
      const reach = isBrazilian
        ? countKingMobilityBrazilian(board, sq)
        : countKingMobilityClassic(board, sq);
      score -= isBrazilian ? Math.min(reach, 8) * 3 : reach * 6;
      if (reach === 0) score += 18;
    }
  }

  if (wMen + wQueens === 0) return -19500;
  if (bMen + bQueens === 0) return 19500;

  const totalPieces = wMen + wQueens + bMen + bQueens;

  if (totalPieces > 5) {
    const w56 = board[56] === WHITE_MAN;
    const w58 = board[58] === WHITE_MAN;
    const w60 = board[60] === WHITE_MAN;
    const w62 = board[62] === WHITE_MAN;
    if (w58) score += 18;
    if (w60) score += 18;
    if (w56) score += 12;
    if (w62) score += 12;
    if (w58 && w60) score += 10;
    else if (w56 && w60) score += 8;

    const b1 = board[1] === BLACK_MAN;
    const b3 = board[3] === BLACK_MAN;
    const b5 = board[5] === BLACK_MAN;
    const b7 = board[7] === BLACK_MAN;
    if (b3) score -= 18;
    if (b5) score -= 18;
    if (b1) score -= 12;
    if (b7) score -= 12;
    if (b3 && b5) score -= 10;
    else if (b3 && b7) score -= 8;
  }

  const matDiff = (wMen - bMen) * MAN_VALUE + (wKingsCount - bKingsCount) * kingVal;

  if (totalPieces <= 10) {
    for (let i = 0; i < 32; i++) {
      const sq = DARK_SQUARES[i];
      const p = board[sq];
      if (p === WHITE_MAN) {
        const r = sq >> 3;
        if (r <= 4 && isPassedWhiteMan(board, r, sq & 7)) {
          score += 24 + (5 - r) * 10;
        }
      } else if (p === BLACK_MAN) {
        const r = sq >> 3;
        if (r >= 3 && isPassedBlackMan(board, r, sq & 7)) {
          score -= 24 + (r - 2) * 10;
        }
      }
    }
  }

  if (totalPieces <= 6) {
    if (matDiff >= 100) score += (6 - totalPieces) * 8;
    else if (matDiff <= -100) score -= (6 - totalPieces) * 8;
  } else if (matDiff >= 100) {
    score += Math.round((24 - totalPieces) * 1.5);
  } else if (matDiff <= -100) {
    score -= Math.round((24 - totalPieces) * 1.5);
  }

  return score;
}

/**
 * Evaluates the board from the perspective of `turn` ('w' or 'b').
 * Positive = advantage for `turn`, Negative = disadvantage for `turn`.
 */
export function evaluateBoard(board, turn, variant = 'BRAZILIAN') {
  const whiteScore = evaluateWhite(board, variant);
  return turn === WHITE ? whiteScore : -whiteScore;
}
