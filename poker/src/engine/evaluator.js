import { parseCard } from './cards.js';

export const HAND_CATEGORY_NAMES = Object.freeze([
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush'
]);

const P5 = 15 ** 5; // 759375
const P4 = 15 ** 4; // 50625
const P3 = 15 ** 3; // 3375
const P2 = 15 ** 2; // 225
const P1 = 15;

function encodeScore(category, r1, r2 = 0, r3 = 0, r4 = 0, r5 = 0) {
  return category * P5 + r1 * P4 + r2 * P3 + r3 * P2 + r4 * P1 + r5;
}

/**
 * Verifica se 5 valores ordenados decrescentemente formam um Straight.
 * Retorna o rank máximo do straight (5 para A-2-3-4-5) ou 0 se não for straight.
 * @param {number[]} sortedValues
 * @returns {number}
 */
function getStraightHigh(sortedValues) {
  const [v0, v1, v2, v3, v4] = sortedValues;
  if (v0 - 1 === v1 && v1 - 1 === v2 && v2 - 1 === v3 && v3 - 1 === v4) {
    return v0;
  }
  // Wheel: A-5-4-3-2
  if (v0 === 14 && v1 === 5 && v2 === 4 && v3 === 3 && v4 === 2) {
    return 5;
  }
  return 0;
}

/**
 * Avalia exatamente 5 cartas já parseadas.
 * @param {Array<{ card: string, rank: string, suit: string, rankValue: number }>} parsedFive
 */
function evaluateFiveParsed(parsedFive) {
  const sorted = [...parsedFive].sort((a, b) => b.rankValue - a.rankValue);
  const values = sorted.map((c) => c.rankValue);

  const isFlush =
    sorted[0].suit === sorted[1].suit &&
    sorted[1].suit === sorted[2].suit &&
    sorted[2].suit === sorted[3].suit &&
    sorted[3].suit === sorted[4].suit;

  const straightHigh = getStraightHigh(values);

  if (isFlush && straightHigh > 0) {
    const isWheel = straightHigh === 5 && values[0] === 14;
    const bestFive = isWheel
      ? [sorted[1].card, sorted[2].card, sorted[3].card, sorted[4].card, sorted[0].card]
      : sorted.map((c) => c.card);

    if (straightHigh === 14) {
      return {
        category: 9,
        score: encodeScore(9, 14, 13, 12, 11, 10),
        name: HAND_CATEGORY_NAMES[9],
        bestFive
      };
    }
    return {
      category: 8,
      score: encodeScore(8, straightHigh, straightHigh - 1, straightHigh - 2, straightHigh - 3, straightHigh - 4),
      name: HAND_CATEGORY_NAMES[8],
      bestFive
    };
  }

  // Contar frequências de cada rankValue
  const groups = [];
  for (const c of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.rankValue === c.rankValue) {
      last.cards.push(c);
    } else {
      groups.push({ rankValue: c.rankValue, cards: [c] });
    }
  }

  // Ordenar grupos por quantidade desc, depois rankValue desc
  groups.sort((a, b) => {
    if (b.cards.length !== a.cards.length) {
      return b.cards.length - a.cards.length;
    }
    return b.rankValue - a.rankValue;
  });

  const counts = groups.map((g) => g.cards.length);
  const bestFiveByGroup = () => groups.flatMap((g) => g.cards.map((c) => c.card));

  // Four of a Kind
  if (counts[0] === 4) {
    return {
      category: 7,
      score: encodeScore(7, groups[0].rankValue, groups[1].rankValue),
      name: HAND_CATEGORY_NAMES[7],
      bestFive: bestFiveByGroup()
    };
  }

  // Full House
  if (counts[0] === 3 && counts[1] === 2) {
    return {
      category: 6,
      score: encodeScore(6, groups[0].rankValue, groups[1].rankValue),
      name: HAND_CATEGORY_NAMES[6],
      bestFive: bestFiveByGroup()
    };
  }

  // Flush
  if (isFlush) {
    return {
      category: 5,
      score: encodeScore(5, values[0], values[1], values[2], values[3], values[4]),
      name: HAND_CATEGORY_NAMES[5],
      bestFive: sorted.map((c) => c.card)
    };
  }

  // Straight
  if (straightHigh > 0) {
    const isWheel = straightHigh === 5 && values[0] === 14;
    const bestFive = isWheel
      ? [sorted[1].card, sorted[2].card, sorted[3].card, sorted[4].card, sorted[0].card]
      : sorted.map((c) => c.card);
    return {
      category: 4,
      score: encodeScore(4, straightHigh, straightHigh - 1, straightHigh - 2, straightHigh - 3, straightHigh - 4),
      name: HAND_CATEGORY_NAMES[4],
      bestFive
    };
  }

  // Three of a Kind
  if (counts[0] === 3) {
    return {
      category: 3,
      score: encodeScore(3, groups[0].rankValue, groups[1].rankValue, groups[2].rankValue),
      name: HAND_CATEGORY_NAMES[3],
      bestFive: bestFiveByGroup()
    };
  }

  // Two Pair
  if (counts[0] === 2 && counts[1] === 2) {
    return {
      category: 2,
      score: encodeScore(2, groups[0].rankValue, groups[1].rankValue, groups[2].rankValue),
      name: HAND_CATEGORY_NAMES[2],
      bestFive: bestFiveByGroup()
    };
  }

  // One Pair
  if (counts[0] === 2) {
    return {
      category: 1,
      score: encodeScore(1, groups[0].rankValue, groups[1].rankValue, groups[2].rankValue, groups[3].rankValue),
      name: HAND_CATEGORY_NAMES[1],
      bestFive: bestFiveByGroup()
    };
  }

  // High Card
  return {
    category: 0,
    score: encodeScore(0, values[0], values[1], values[2], values[3], values[4]),
    name: HAND_CATEGORY_NAMES[0],
    bestFive: sorted.map((c) => c.card)
  };
}

/**
 * Avalia um conjunto de 5 a 7 cartas, retornando a melhor mão de 5 cartas.
 * @param {string[]} cards
 * @returns {{ category: number, score: number, name: string, bestFive: string[] }}
 */
export function evaluateHand(cards) {
  if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7) {
    throw new Error(`evaluateHand requer entre 5 e 7 cartas (recebido: ${cards?.length})`);
  }

  const parsed = cards.map(parseCard);
  const n = parsed.length;

  if (n === 5) {
    return evaluateFiveParsed(parsed);
  }

  let best = null;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const candidate = evaluateFiveParsed([
              parsed[a],
              parsed[b],
              parsed[c],
              parsed[d],
              parsed[e]
            ]);
            if (!best || candidate.score > best.score) {
              best = candidate;
            }
          }
        }
      }
    }
  }

  return best;
}

/**
 * Compara duas mãos avaliadas. Retorna >0 se a > b, <0 se a < b, 0 se empate.
 */
export function compareHands(a, b) {
  return a.score - b.score;
}
