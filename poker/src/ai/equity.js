import { randomInt } from 'node:crypto';
import { createDeck, parseCard, getCanonicalHand } from '../engine/cards.js';
import { evaluateHand } from '../engine/evaluator.js';

/**
 * Calcula a força pré-flop normalizada [0..1] e o percentil aproximado [0..100] (menor = melhor)
 * usando uma versão calibrada da fórmula Chen para Texas Hold'em.
 * @param {string[]} holeCards
 * @returns {{ canonical: string, strength: number, percentile: number, isPair: boolean, isSuited: boolean }}
 */
export function getPreflopStrength(holeCards) {
  const c1 = parseCard(holeCards[0]);
  const c2 = parseCard(holeCards[1]);
  const high = c1.rankValue >= c2.rankValue ? c1 : c2;
  const low = c1.rankValue >= c2.rankValue ? c2 : c1;
  const isPair = high.rankValue === low.rankValue;
  const isSuited = high.suit === low.suit;

  const chenBase = {
    14: 10,
    13: 8,
    12: 7,
    11: 6,
    10: 5
  };

  let score = chenBase[high.rankValue] ?? high.rankValue / 2;

  if (isPair) {
    score = Math.max(5, score * 2);
    if (high.rankValue === 5) score += 1;
  } else {
    if (isSuited) score += 2;
    const gap = high.rankValue - low.rankValue - 1;
    if (gap === 1) score -= 1;
    else if (gap === 2) score -= 2;
    else if (gap === 3) score -= 4;
    else if (gap >= 4) score -= 5;

    if (gap <= 1 && high.rankValue < 12) {
      score += 1;
    }
  }

  // Score Chen varia aproximadamente de -1 (72o) até 20 (AA)
  const clamped = Math.max(-1, Math.min(20, score));
  const strength = (clamped + 1) / 21; // 0.0 a 1.0
  // Percentil aproximado: AA ~ 0.5%, AKs ~ 2.5%, 72o ~ 99%
  const percentile = Math.max(0.5, Math.min(99.5, (1 - strength) * 100));

  return {
    canonical: getCanonicalHand(holeCards[0], holeCards[1]),
    strength,
    percentile,
    isPair,
    isSuited
  };
}

/**
 * Analisa a textura do board comunitário.
 * @param {string[]} communityCards
 */
export function analyzeBoardTexture(communityCards) {
  if (!communityCards || communityCards.length === 0) {
    return {
      isPaired: false,
      isMonotone: false,
      isTwoTone: false,
      isRainbow: true,
      isConnected: false,
      highCard: 0,
      wetness: 'DRY'
    };
  }

  const parsed = communityCards.map(parseCard);
  const rankCounts = new Map();
  const suitCounts = new Map();
  let highCard = 0;

  for (const c of parsed) {
    rankCounts.set(c.rankValue, (rankCounts.get(c.rankValue) || 0) + 1);
    suitCounts.set(c.suit, (suitCounts.get(c.suit) || 0) + 1);
    if (c.rankValue > highCard) highCard = c.rankValue;
  }

  const isPaired = Array.from(rankCounts.values()).some((count) => count >= 2);
  const maxSuit = Math.max(...suitCounts.values());
  const isMonotone = maxSuit >= 3 && parsed.length <= 4 ? true : maxSuit >= 3;
  const isTwoTone = maxSuit === 2;
  const isRainbow = maxSuit === 1;

  const uniqueRanks = Array.from(rankCounts.keys()).sort((a, b) => a - b);
  let connectedCount = 0;
  for (let i = 1; i < uniqueRanks.length; i++) {
    if (uniqueRanks[i] - uniqueRanks[i - 1] <= 2) {
      connectedCount++;
    }
  }
  const isConnected = connectedCount >= 2 || (uniqueRanks.length >= 2 && uniqueRanks[uniqueRanks.length - 1] - uniqueRanks[0] <= 4 && parsed.length === 3);

  let wetnessScore = 0;
  if (isMonotone) wetnessScore += 2;
  else if (isTwoTone) wetnessScore += 1;
  if (isConnected) wetnessScore += 2;
  if (isPaired) wetnessScore -= 1;

  let wetness = 'DRY';
  if (wetnessScore >= 3) wetness = 'WET';
  else if (wetnessScore >= 1) wetness = 'MEDIUM';

  return {
    isPaired,
    isMonotone,
    isTwoTone,
    isRainbow,
    isConnected,
    highCard,
    wetness
  };
}

/**
 * Detecta draws (flush draw, OESD, gutshot) no flop ou turn.
 * @param {string[]} holeCards
 * @param {string[]} communityCards
 */
export function detectDraws(holeCards, communityCards) {
  if (!communityCards || communityCards.length < 3 || communityCards.length >= 5) {
    return { hasFlushDraw: false, hasOESD: false, hasGutshot: false, outs: 0, drawStrength: 'NONE' };
  }

  const all = [...holeCards, ...communityCards].map(parseCard);
  const holeParsed = holeCards.map(parseCard);

  // Flush draw: 4 cartas do mesmo naipe, com pelo menos 1 da mão
  const suitGroups = new Map();
  for (const c of all) {
    suitGroups.set(c.suit, (suitGroups.get(c.suit) || 0) + 1);
  }
  let hasFlushDraw = false;
  for (const [suit, count] of suitGroups.entries()) {
    if (count === 4 && holeParsed.some((h) => h.suit === suit)) {
      hasFlushDraw = true;
      break;
    }
  }

  // Straight draws: verificar quantos ranks faltam em janelas de 5
  const rankSet = new Set(all.map((c) => c.rankValue));
  if (rankSet.has(14)) rankSet.add(1); // Ás baixo para wheel

  let hasOESD = false;
  let hasGutshot = false;
  const straightOuts = new Set();

  for (let low = 1; low <= 10; low++) {
    const missing = [];
    for (let r = low; r < low + 5; r++) {
      if (!rankSet.has(r)) missing.push(r);
    }
    if (missing.length === 1) {
      straightOuts.add(missing[0] === 1 ? 14 : missing[0]);
    }
  }

  if (straightOuts.size >= 2) {
    hasOESD = true;
  } else if (straightOuts.size === 1) {
    hasGutshot = true;
  }

  let outs = 0;
  if (hasFlushDraw) outs += 9;
  if (hasOESD) outs += 8;
  else if (hasGutshot) outs += 4;
  if (hasFlushDraw && (hasOESD || hasGutshot)) {
    outs -= 2; // Descontar sobreposição
  }

  let drawStrength = 'NONE';
  if (hasFlushDraw && (hasOESD || hasGutshot)) drawStrength = 'COMBO';
  else if (hasFlushDraw || hasOESD) drawStrength = 'STRONG';
  else if (hasGutshot) drawStrength = 'WEAK';

  return { hasFlushDraw, hasOESD, hasGutshot, outs, drawStrength };
}

/**
 * Estima a equidade da mão via simulação Monte Carlo contra N oponentes com mãos aleatórias.
 * @param {string[]} holeCards
 * @param {string[]} communityCards
 * @param {number} [numOpponents=1]
 * @param {number} [iterations=450]
 * @returns {number} Equidade entre 0 e 1
 */
export function estimateEquity(holeCards, communityCards = [], numOpponents = 1, iterations = 450) {
  const known = new Set([...holeCards, ...communityCards]);
  const remaining = createDeck().filter((c) => !known.has(c));
  const boardNeeded = 5 - communityCards.length;
  const oppCount = Math.max(1, numOpponents);
  const cardsNeeded = boardNeeded + oppCount * 2;

  if (cardsNeeded > remaining.length) {
    return 0.5;
  }

  let wins = 0;

  for (let iter = 0; iter < iterations; iter++) {
    // Amostragem parcial Fisher-Yates apenas para as cartas necessárias
    for (let i = 0; i < cardsNeeded; i++) {
      const j = i + randomInt(0, remaining.length - i);
      const tmp = remaining[i];
      remaining[i] = remaining[j];
      remaining[j] = tmp;
    }

    const simBoard = [...communityCards];
    let idx = 0;
    for (let b = 0; b < boardNeeded; b++) {
      simBoard.push(remaining[idx++]);
    }

    const heroScore = evaluateHand([...holeCards, ...simBoard]).score;
    let bestOppScore = -1;
    let ties = 0;

    for (let o = 0; o < oppCount; o++) {
      const oppCards = [remaining[idx++], remaining[idx++]];
      const oppScore = evaluateHand([...oppCards, ...simBoard]).score;
      if (oppScore > bestOppScore) {
        bestOppScore = oppScore;
        ties = 0;
      } else if (oppScore === bestOppScore) {
        ties++;
      }
    }

    if (heroScore > bestOppScore) {
      wins += 1;
    } else if (heroScore === bestOppScore) {
      wins += 1 / (ties + 2); // Divide entre herói e oponentes empatados
    }
  }

  return wins / iterations;
}

/**
 * Calcula Pot Odds como fração [0..1]: callAmount / (totalPot + callAmount).
 */
export function calculatePotOdds(callAmount, totalPot) {
  if (callAmount <= 0) return 0;
  return callAmount / (totalPot + callAmount);
}

/**
 * Calcula Stack-to-Pot Ratio (SPR).
 */
export function calculateSPR(effectiveStack, totalPot) {
  if (totalPot <= 0) return 99;
  return effectiveStack / totalPot;
}
