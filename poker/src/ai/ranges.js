import { getPreflopStrength } from './equity.js';

export const RANKS = Object.freeze([
  'A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'
]);

export const VALID_POSITIONS = Object.freeze(['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']);

const POSITION_OPEN_THRESHOLD = Object.freeze({
  UTG: 16,
  MP: 21,
  CO: 29,
  BTN: 46,
  SB: 40,
  BB: 35
});

const THREE_BET_BLUFF_HANDS = new Set([
  'A5s', 'A4s', 'A3s', 'A2s', 'KJs', 'KTs', 'QJs', 'JTs', 'T9s', '76s'
]);

function round2(v) {
  return Math.round(v * 100) / 100;
}

function sampleHoleCardsForCell(row, col) {
  const r1 = RANKS[row];
  const r2 = RANKS[col];
  if (row === col) {
    return [`${r1}s`, `${r2}h`];
  }
  if (row < col) {
    // Suited (triângulo superior)
    return [`${r1}s`, `${r2}s`];
  }
  // Offsuit (triângulo inferior)
  return [`${r2}s`, `${r1}h`];
}

function getHandLabel(row, col) {
  const r1 = RANKS[row];
  const r2 = RANKS[col];
  if (row === col) return `${r1}${r2}`;
  if (row < col) return `${r1}${r2}s`;
  return `${r2}${r1}o`;
}

function computeCellFrequencies(hand, percentile, isPair, isSuited, position) {
  const openCutoff = POSITION_OPEN_THRESHOLD[position] ?? 29;

  // Premium hands: AA, KK, QQ, AKs, AKo
  if (percentile <= 3.5) {
    return {
      primaryAction: position === 'BB' ? 'THREE_BET' : 'RAISE',
      frequencies: { RAISE: 1.0, THREE_BET: 1.0, CALL: 0.0, FOLD: 0.0 }
    };
  }

  // Strong value 3-bet / open hands (JJ, TT, AQs, AQo, AJs, KQs)
  if (percentile <= 7.5) {
    const threeBet = position === 'BB' || position === 'BTN' || position === 'SB' ? 0.85 : 0.7;
    const call = round2(1 - threeBet);
    return {
      primaryAction: position === 'BB' ? 'THREE_BET' : 'RAISE',
      frequencies: {
        RAISE: 1.0,
        THREE_BET: threeBet,
        CALL: call,
        FOLD: 0.0
      }
    };
  }

  if (position === 'BB') {
    // BB defense vs open: 3-bet polarized + wide call
    if (THREE_BET_BLUFF_HANDS.has(hand)) {
      return {
        primaryAction: 'THREE_BET',
        frequencies: { RAISE: 0.45, THREE_BET: 0.45, CALL: 0.55, FOLD: 0.0 }
      };
    }
    if (percentile <= 36 || (isSuited && percentile <= 50) || (isPair && percentile <= 45)) {
      return {
        primaryAction: 'CALL',
        frequencies: { RAISE: 0.1, THREE_BET: 0.1, CALL: 0.85, FOLD: 0.05 }
      };
    }
    if (percentile <= 48) {
      return {
        primaryAction: 'CALL',
        frequencies: { RAISE: 0.0, THREE_BET: 0.0, CALL: 0.5, FOLD: 0.5 }
      };
    }
    return {
      primaryAction: 'FOLD',
      frequencies: { RAISE: 0.0, THREE_BET: 0.0, CALL: 0.0, FOLD: 1.0 }
    };
  }

  // Posições de Open-Raise (UTG, MP, CO, BTN, SB)
  if (percentile <= openCutoff * 0.85) {
    const threeBetFreq = THREE_BET_BLUFF_HANDS.has(hand) ? 0.4 : isPair ? 0.25 : 0.15;
    return {
      primaryAction: 'RAISE',
      frequencies: {
        RAISE: 1.0,
        THREE_BET: threeBetFreq,
        CALL: round2(1 - threeBetFreq) * 0.4,
        FOLD: 0.0
      }
    };
  }

  // Borda do range (mixed frequency)
  if (percentile <= openCutoff * 1.1) {
    const raiseFreq = round2(
      Math.max(0.2, Math.min(0.75, 1 - (percentile - openCutoff * 0.85) / (openCutoff * 0.35)))
    );
    const callFreq = position === 'SB' || position === 'BTN' ? round2((1 - raiseFreq) * 0.4) : 0.0;
    const foldFreq = round2(Math.max(0, 1 - raiseFreq - callFreq));
    const threeBetFreq = THREE_BET_BLUFF_HANDS.has(hand) ? 0.35 : 0.0;

    let primaryAction = 'FOLD';
    if (raiseFreq >= foldFreq && raiseFreq >= callFreq) primaryAction = 'RAISE';
    else if (callFreq > foldFreq) primaryAction = 'CALL';

    return {
      primaryAction,
      frequencies: {
        RAISE: raiseFreq,
        THREE_BET: threeBetFreq,
        CALL: callFreq,
        FOLD: foldFreq
      }
    };
  }

  return {
    primaryAction: 'FOLD',
    frequencies: { RAISE: 0.0, THREE_BET: 0.0, CALL: 0.0, FOLD: 1.0 }
  };
}

/**
 * Gera a matriz 13x13 de ranges pré-flop GTO para uma posição.
 * @param {string} [position='BTN']
 */
export function getGtoRangeMatrix(position = 'BTN') {
  const pos = String(position || 'BTN').toUpperCase();
  if (!VALID_POSITIONS.includes(pos)) {
    return null;
  }

  const matrix = [];
  for (let row = 0; row < RANKS.length; row++) {
    const rowCells = [];
    for (let col = 0; col < RANKS.length; col++) {
      const hand = getHandLabel(row, col);
      const sampleCards = sampleHoleCardsForCell(row, col);
      const { percentile, isPair, isSuited } = getPreflopStrength(sampleCards);
      const { primaryAction, frequencies } = computeCellFrequencies(
        hand,
        percentile,
        isPair,
        isSuited,
        pos
      );
      rowCells.push({
        hand,
        primaryAction,
        frequencies
      });
    }
    matrix.push(rowCells);
  }

  return {
    position: pos,
    ranks: [...RANKS],
    matrix
  };
}
