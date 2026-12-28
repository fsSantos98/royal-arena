import { randomInt } from 'node:crypto';
import { createDeck, parseCard, getCanonicalHand } from '../engine/cards.js';
import { evaluateHand } from '../engine/evaluator.js';

/**
 * Ordenação canônica das 169 mãos iniciais de Texas Hold'em (6-Max GTO / equidade + jogabilidade),
 * do mais forte (#1 AA) ao mais fraco (#169 72o).
 * Usada para calcular o percentil REAL ponderado por combinações (total = 1326 combos).
 */
const PREFLOP_HAND_ORDER = Object.freeze([
  // Top ~4% (Premiums absolutos)
  'AA', 'KK', 'QQ', 'AKs', 'JJ', 'AQs', 'KQs', 'AJs', 'TT', 'AKo',
  // ~4% - 10% (Valor forte / 3-Bet / Abertura em qualquer posição)
  'ATs', 'KJs', 'QJs', '99', 'AQo', 'KTs', 'QTs', 'JTs', '88', 'A9s', 'KQo',
  // ~10% - 17% (Range de abertura UTG 6-Max)
  'A5s', 'A4s', '77', 'AJo', 'K9s', 'A8s', 'T9s', 'Q9s', 'J9s', 'A7s', 'A3s',
  'A6s', 'A2s', '66', 'KJo', 'ATo',
  // ~17% - 23% (Range de abertura MP)
  '55', '98s', 'K8s', 'QJo', 'KTo', '87s', 'K7s', '44', 'Q8s', 'T8s', 'J8s',
  '76s', 'A9o',
  // ~23% - 31% (Range de abertura CO)
  'K6s', 'K5s', '65s', '33', 'QTo', 'JTo', '97s', 'K4s', '54s', '22', 'A8o',
  'K3s', 'Q7s', '86s', 'K2s', 'A7o', 'T7s', 'J7s',
  // ~31% - 46% (Range de abertura BTN / SB)
  'Q6s', '75s', 'A5o', 'A6o', 'Q5s', 'K9o', '64s', 'A4o', 'Q4s', '85s', '96s',
  'J6s', 'Q9o', 'A3o', 'Q3s', 'T9o', 'J9o', '53s', 'A2o', 'Q2s', 'T6s', 'J5s',
  '74s', 'K8o', '98o', 'J4s', '43s', 'J3s', '63s', '87o', 'K7o', 'J2s',
  // ~46% - 70% (Defesa ampla de BB / Heads-Up)
  'T5s', '84s', '95s', 'K6o', 'Q8o', 'T4s', '76o', '52s', 'T3s', 'K5o', '94s',
  '73s', 'T8o', 'J8o', '65o', 'T2s', 'K4o', '62s', '42s', '93s', 'Q7o', '83s',
  '97o', '54o', 'K3o', '92s', '82s', '32s', 'K2o', 'Q6o', '72s', '86o', 'Q5o',
  'J7o', 'T7o', '75o', '64o', 'Q4o', '53o', '96o',
  // ~70% - 100% (Lixo offsuit)
  'Q3o', 'J6o', '85o', 'Q2o', 'T6o', '74o', 'J5o', '43o', '95o', 'J4o', '63o',
  'J3o', 'T5o', '84o', 'J2o', '52o', 'T4o', '73o', '94o', 'T3o', '62o', '42o',
  'T2o', '93o', '83o', '92o', '32o', '82o', '72o'
]);

const PREFLOP_LOOKUP = (() => {
  const map = new Map();
  let cumulativeCombos = 0;
  const totalCombos = 1326;

  for (let i = 0; i < PREFLOP_HAND_ORDER.length; i++) {
    const hand = PREFLOP_HAND_ORDER[i];
    const combos = hand.length === 2 ? 6 : hand.endsWith('s') ? 4 : 12;
    cumulativeCombos += combos;
    const rawPct = (cumulativeCombos / totalCombos) * 100;
    const percentile = Math.max(0.5, Math.min(99.5, Math.round(rawPct * 10) / 10));
    const strength = Math.max(0.005, Math.min(0.995, 1 - percentile / 100));
    map.set(hand, { rank: i + 1, combos, percentile, strength });
  }
  return map;
})();

/**
 * Calcula a força pré-flop normalizada [0..1] e o percentil REAL ponderado por combos [0.5..99.5]
 * (menor percentil = mão mais forte: AA ~ 0.5%, KK ~ 0.9%, QQ ~ 1.4%, AKs ~ 1.7%, 72o ~ 99.5%).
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
  const canonical = getCanonicalHand(holeCards[0], holeCards[1]);

  const entry = PREFLOP_LOOKUP.get(canonical);
  if (entry) {
    return {
      canonical,
      strength: entry.strength,
      percentile: entry.percentile,
      isPair,
      isSuited
    };
  }

  // Fallback defensivo caso algum formato inesperado apareça
  return {
    canonical,
    strength: 0.25,
    percentile: 75,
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
  const isMonotone = maxSuit >= 3;
  const isTwoTone = maxSuit === 2;
  const isRainbow = maxSuit === 1;

  const uniqueRanks = Array.from(rankCounts.keys()).sort((a, b) => a - b);
  let connectedCount = 0;
  for (let i = 1; i < uniqueRanks.length; i++) {
    if (uniqueRanks[i] - uniqueRanks[i - 1] <= 2) {
      connectedCount++;
    }
  }
  const isConnected =
    connectedCount >= 2 ||
    (uniqueRanks.length >= 2 &&
      uniqueRanks[uniqueRanks.length - 1] - uniqueRanks[0] <= 4 &&
      parsed.length === 3);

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
 * Detecta draws genuínos do herói (flush draw, OESD, gutshot) no flop ou turn,
 * exigindo que ao menos uma carta fechada do herói participe do draw
 * e ignorando draws já completados (ex.: flush ou sequência já feitos).
 * @param {string[]} holeCards
 * @param {string[]} communityCards
 */
export function detectDraws(holeCards, communityCards) {
  if (!communityCards || communityCards.length < 3 || communityCards.length >= 5) {
    return { hasFlushDraw: false, hasOESD: false, hasGutshot: false, outs: 0, drawStrength: 'NONE' };
  }

  const holeParsed = holeCards.map(parseCard);
  const boardParsed = communityCards.map(parseCard);
  const all = [...holeParsed, ...boardParsed];
  const currentEval = evaluateHand([...holeCards, ...communityCards]);

  // Flush draw: exatamente 4 cartas do mesmo naipe, sendo ao menos 1 carta fechada do herói
  // (e herói ainda não possui flush feito)
  let hasFlushDraw = false;
  if (currentEval.category < 5) {
    const suitGroups = new Map();
    const boardSuitGroups = new Map();
    for (const c of all) {
      suitGroups.set(c.suit, (suitGroups.get(c.suit) || 0) + 1);
    }
    for (const c of boardParsed) {
      boardSuitGroups.set(c.suit, (boardSuitGroups.get(c.suit) || 0) + 1);
    }
    for (const [suit, count] of suitGroups.entries()) {
      const boardCount = boardSuitGroups.get(suit) || 0;
      if (count === 4 && boardCount < 4 && holeParsed.some((h) => h.suit === suit)) {
        hasFlushDraw = true;
        break;
      }
    }
  }

  // Straight draws: verificar janelas de 5 onde falta 1 rank E o herói contribui com ao menos 1 rank
  let hasOESD = false;
  let hasGutshot = false;
  if (currentEval.category < 4) {
    const rankSet = new Set(all.map((c) => c.rankValue));
    if (rankSet.has(14)) rankSet.add(1);

    const boardRankSet = new Set(boardParsed.map((c) => c.rankValue));
    if (boardRankSet.has(14)) boardRankSet.add(1);

    const straightOuts = new Set();

    for (let low = 1; low <= 10; low++) {
      const missingAll = [];
      let missingBoard = 0;
      for (let r = low; r < low + 5; r++) {
        if (!rankSet.has(r)) missingAll.push(r);
        if (!boardRankSet.has(r)) missingBoard++;
      }
      // Só conta se falta exatamente 1 rank no total E o board sozinho tinha >= 2 faltando
      // (garante que uma carta fechada do herói realmente participa do draw)
      if (missingAll.length === 1 && missingBoard >= 2) {
        straightOuts.add(missingAll[0] === 1 ? 14 : missingAll[0]);
      }
    }

    if (straightOuts.size >= 2) {
      hasOESD = true;
    } else if (straightOuts.size === 1) {
      hasGutshot = true;
    }
  }

  let outs = 0;
  if (hasFlushDraw) outs += 9;
  if (hasOESD) outs += 8;
  else if (hasGutshot) outs += 4;
  if (hasFlushDraw && (hasOESD || hasGutshot)) {
    outs -= 2; // Descontar sobreposição de outs
  }

  let drawStrength = 'NONE';
  if (hasFlushDraw && (hasOESD || hasGutshot)) drawStrength = 'COMBO';
  else if (hasFlushDraw || hasOESD) drawStrength = 'STRONG';
  else if (hasGutshot) drawStrength = 'WEAK';

  return { hasFlushDraw, hasOESD, hasGutshot, outs, drawStrength };
}

/**
 * Classifica a força real da mão do herói no pós-flop levando em conta
 * se o board está pareado ou se o herói está "jogando o board".
 * @param {string[]} holeCards
 * @param {string[]} communityCards
 * @returns {{
 *   tier: 'MONSTER'|'STRONG'|'MEDIUM'|'WEAK_SHOWDOWN'|'AIR',
 *   handEval: object,
 *   labelPt: string,
 *   playsBoard: boolean
 * }}
 */
export function classifyPostflopHand(holeCards, communityCards) {
  const handEval = evaluateHand([...holeCards, ...communityCards]);
  const holeParsed = holeCards.map(parseCard).sort((a, b) => b.rankValue - a.rankValue);
  const boardParsed = communityCards.map(parseCard).sort((a, b) => b.rankValue - a.rankValue);

  const hHigh = holeParsed[0];
  const hLow = holeParsed[1];
  const isPocketPair = hHigh.rankValue === hLow.rankValue;

  const boardRankCounts = new Map();
  const boardSuitCounts = new Map();
  for (const c of boardParsed) {
    boardRankCounts.set(c.rankValue, (boardRankCounts.get(c.rankValue) || 0) + 1);
    boardSuitCounts.set(c.suit, (boardSuitCounts.get(c.suit) || 0) + 1);
  }
  const uniqueBoardRanks = Array.from(boardRankCounts.keys()).sort((a, b) => b - a);
  const topBoardRank = uniqueBoardRanks[0] || 0;
  const secondBoardRank = uniqueBoardRanks[1] || 0;
  const boardMaxPairCount = Math.max(0, ...boardRankCounts.values());
  const boardPairCount = Array.from(boardRankCounts.values()).filter((n) => n >= 2).length;
  const boardMaxSuitCount = Math.max(0, ...boardSuitCounts.values());

  const holeCardSet = new Set(holeCards);
  const holeCardsUsedInBestFive = handEval.bestFive.filter((c) => holeCardSet.has(c)).length;

  let playsBoard = false;
  if (communityCards.length === 5) {
    const boardOnly = evaluateHand(communityCards);
    if (handEval.score <= boardOnly.score) {
      playsBoard = true;
    }
  }

  const ptNames = {
    0: 'Carta Alta',
    1: 'Um Par',
    2: 'Dois Pares',
    3: 'Trinca',
    4: 'Sequência',
    5: 'Flush',
    6: 'Full House',
    7: 'Quadra',
    8: 'Straight Flush',
    9: 'Royal Flush'
  };
  const labelPt = ptNames[handEval.category] || handEval.name;

  // Se o herói está literalmente jogando o board (nenhuma carta fechada melhora o board)
  if (playsBoard) {
    if (handEval.category >= 4) {
      // Board tem Straight/Flush/Full House/Quads e herói só empata no melhor cenário
      return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: `${labelPt} (no board)`, playsBoard: true };
    }
    return { tier: 'AIR', handEval, labelPt: `${labelPt} (no board)`, playsBoard: true };
  }

  // Straight Flush / Royal Flush / Quadra / Full House
  if (handEval.category >= 6) {
    // Se board tem trinca (ex: 9-9-9-4-2) e herói tem par baixo? Ainda é Full House real usando par na mão
    // Se board tem quadra (7-7-7-7-2) e herói tem Ás -> MONSTER; se kicker < Q -> MEDIUM
    if (handEval.category === 7 && boardMaxPairCount === 4) {
      return {
        tier: hHigh.rankValue >= 14 ? 'MONSTER' : 'MEDIUM',
        handEval,
        labelPt: 'Quadra (no board)',
        playsBoard: false
      };
    }
    return { tier: 'MONSTER', handEval, labelPt, playsBoard: false };
  }

  // Flush (category 5)
  if (handEval.category === 5) {
    if (boardMaxSuitCount >= 4) {
      // 4 cartas do mesmo naipe no board: força depende da altura da carta do herói desse naipe
      const flushSuit = Array.from(boardSuitCounts.entries()).find(([, cnt]) => cnt >= 4)?.[0];
      const heroFlushCards = holeParsed.filter((c) => c.suit === flushSuit);
      const bestHeroFlush = heroFlushCards[0]?.rankValue || 0;
      if (bestHeroFlush >= 12) return { tier: 'MONSTER', handEval, labelPt: 'Flush Alto', playsBoard: false };
      if (bestHeroFlush >= 8) return { tier: 'STRONG', handEval, labelPt: 'Flush Médio', playsBoard: false };
      return { tier: 'MEDIUM', handEval, labelPt: 'Flush Baixo (board 4-flush)', playsBoard: false };
    }
    return { tier: 'MONSTER', handEval, labelPt, playsBoard: false };
  }

  // Straight (category 4)
  if (handEval.category === 4) {
    if (holeCardsUsedInBestFive === 0) {
      return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: 'Sequência (no board)', playsBoard: true };
    }
    // Em board com 3+ do mesmo naipe, sequência ainda é forte mas vulnerável a flush
    return {
      tier: boardMaxSuitCount >= 4 ? 'MEDIUM' : 'MONSTER',
      handEval,
      labelPt,
      playsBoard: false
    };
  }

  // Three of a Kind (category 3)
  if (handEval.category === 3) {
    if (boardMaxPairCount === 3) {
      // Trinca no board! Herói só joga com kicker (ou par de mão virou Full House acima)
      if (hHigh.rankValue === 14) {
        return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: 'Ás alto (trinca no board)', playsBoard: false };
      }
      return { tier: 'AIR', handEval, labelPt: 'Carta alta (trinca no board)', playsBoard: false };
    }
    if (isPocketPair) {
      return { tier: 'MONSTER', handEval, labelPt: 'Trinca (Set)', playsBoard: false };
    }
    // Trips usando 1 carta fechada + par no board
    const tripRank = boardRankCounts.get(hHigh.rankValue) >= 2 ? hHigh.rankValue : hLow.rankValue;
    const kicker = tripRank === hHigh.rankValue ? hLow.rankValue : hHigh.rankValue;
    return {
      tier: kicker >= 11 ? 'MONSTER' : 'STRONG',
      handEval,
      labelPt: 'Trinca (Trips)',
      playsBoard: false
    };
  }

  // Two Pair (category 2)
  if (handEval.category === 2) {
    if (boardPairCount >= 2) {
      // Board já tem dois pares! Herói só tem kicker ou um pocket pair inferior
      if (isPocketPair && hHigh.rankValue > topBoardRank) {
        return { tier: 'STRONG', handEval, labelPt: 'Overpair em board duplo-pareado', playsBoard: false };
      }
      if (hHigh.rankValue === 14) {
        return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: 'Dois Pares no board (kicker Ás)', playsBoard: false };
      }
      return { tier: 'AIR', handEval, labelPt: 'Dois Pares no board', playsBoard: false };
    }
    if (boardPairCount === 1) {
      // Board tem 1 par; herói fez o segundo par (com pocket pair ou pareando outra carta do board)
      if (isPocketPair) {
        if (hHigh.rankValue > topBoardRank) {
          return { tier: 'STRONG', handEval, labelPt: 'Overpair (board pareado)', playsBoard: false };
        }
        return { tier: 'MEDIUM', handEval, labelPt: 'Par médio (board pareado)', playsBoard: false };
      }
      const heroPairedRank = boardRankCounts.get(hHigh.rankValue) === 1
        ? hHigh.rankValue
        : boardRankCounts.get(hLow.rankValue) === 1
          ? hLow.rankValue
          : 0;
      const kicker = heroPairedRank === hHigh.rankValue ? hLow.rankValue : hHigh.rankValue;
      if (heroPairedRank === topBoardRank && kicker >= 10) {
        return { tier: 'STRONG', handEval, labelPt: 'Top Pair (board pareado)', playsBoard: false };
      }
      return { tier: 'MEDIUM', handEval, labelPt: 'Par em board pareado', playsBoard: false };
    }
    // Verdadeiros Dois Pares usando ambas as cartas fechadas em board não-pareado!
    return { tier: 'MONSTER', handEval, labelPt: 'Dois Pares', playsBoard: false };
  }

  // One Pair (category 1)
  if (handEval.category === 1) {
    if (boardPairCount >= 1) {
      // O único par está no board! Herói só tem Carta Alta!
      if (hHigh.rankValue === 14) {
        return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: 'Ás Alto (par no board)', playsBoard: false };
      }
      return { tier: 'AIR', handEval, labelPt: 'Sem Par Próprio (par no board)', playsBoard: false };
    }
    if (isPocketPair) {
      if (hHigh.rankValue > topBoardRank) {
        return { tier: 'STRONG', handEval, labelPt: 'Overpair', playsBoard: false };
      }
      if (hHigh.rankValue > secondBoardRank) {
        return { tier: 'MEDIUM', handEval, labelPt: 'Segundo Par (pocket)', playsBoard: false };
      }
      return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: 'Underpair', playsBoard: false };
    }
    const pairedRank = boardRankCounts.has(hHigh.rankValue) ? hHigh.rankValue : hLow.rankValue;
    const kicker = pairedRank === hHigh.rankValue ? hLow.rankValue : hHigh.rankValue;

    if (pairedRank === topBoardRank) {
      if (kicker >= 10) {
        return { tier: 'STRONG', handEval, labelPt: 'Top Pair + Bom Kicker', playsBoard: false };
      }
      return { tier: 'MEDIUM', handEval, labelPt: 'Top Pair', playsBoard: false };
    }
    if (pairedRank === secondBoardRank) {
      return { tier: 'MEDIUM', handEval, labelPt: 'Segundo Par', playsBoard: false };
    }
    return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: 'Par Baixo', playsBoard: false };
  }

  // High Card (category 0)
  if (hHigh.rankValue === 14 && hLow.rankValue >= 10) {
    return { tier: 'WEAK_SHOWDOWN', handEval, labelPt: 'Ás Alto', playsBoard: false };
  }
  return { tier: 'AIR', handEval, labelPt: 'Carta Alta', playsBoard: false };
}

/**
 * Estima a equidade da mão via simulação Monte Carlo contra N oponentes.
 * Opcionalmente modela o range do oponente agressor via `options.opponentRange`:
 *   - 'RANDOM' (padrão): oponentes com mãos aleatórias
 *   - 'PREFLOP_OPEN': oponente principal com range de abertura (~32%)
 *   - 'PREFLOP_3BET': oponente principal com range de 3-Bet (~13%)
 *   - 'POSTFLOP_BET': oponente principal com range de aposta pós-flop (estatística de ordem: 70% valor / 30% blefe)
 *   - 'POSTFLOP_RAISE': oponente principal com range forte de raise pós-flop (80% melhor de 3 mãos / 20% blefe)
 *
 * @param {string[]} holeCards
 * @param {string[]} communityCards
 * @param {number} [numOpponents=1]
 * @param {number} [iterations=450]
 * @param {{ opponentRange?: 'RANDOM'|'PREFLOP_OPEN'|'PREFLOP_3BET'|'POSTFLOP_BET'|'POSTFLOP_RAISE' }} [options]
 * @returns {number} Equidade entre 0 e 1
 */
export function estimateEquity(
  holeCards,
  communityCards = [],
  numOpponents = 1,
  iterations = 450,
  options = {}
) {
  const known = new Set([...holeCards, ...communityCards]);
  const remaining = createDeck().filter((c) => !known.has(c));
  const boardNeeded = 5 - communityCards.length;
  const oppCount = Math.max(1, numOpponents);
  const rangeMode = options?.opponentRange || 'RANDOM';

  const extraSamplesForAggressor =
    rangeMode === 'POSTFLOP_RAISE'
      ? 4
      : rangeMode === 'POSTFLOP_BET'
        ? 2
        : rangeMode === 'PREFLOP_OPEN' || rangeMode === 'PREFLOP_3BET'
          ? 6
          : 0;

  const cardsNeeded = Math.min(remaining.length, boardNeeded + oppCount * 2 + extraSamplesForAggressor);
  if (boardNeeded + oppCount * 2 > remaining.length) {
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
      let oppScore;

      if (o === 0 && rangeMode === 'PREFLOP_OPEN' && idx + 5 < cardsNeeded) {
        // Escolhe a primeira mão dentro do top ~34% dentre até 3 candidatas (ou a mais forte entre elas)
        let chosen = [remaining[idx], remaining[idx + 1]];
        let bestPct = getPreflopStrength(chosen).percentile;
        for (let k = 1; k < 3 && bestPct > 34; k++) {
          const cand = [remaining[idx + k * 2], remaining[idx + k * 2 + 1]];
          const pct = getPreflopStrength(cand).percentile;
          if (pct < bestPct) {
            chosen = cand;
            bestPct = pct;
          }
        }
        idx += 6;
        oppScore = evaluateHand([...chosen, ...simBoard]).score;
      } else if (o === 0 && rangeMode === 'PREFLOP_3BET' && idx + 7 < cardsNeeded) {
        // Range apertado de 3-Bet (~top 14% ou mais forte dentre 4 candidatas)
        let chosen = [remaining[idx], remaining[idx + 1]];
        let bestPct = getPreflopStrength(chosen).percentile;
        for (let k = 1; k < 4 && bestPct > 14; k++) {
          const cand = [remaining[idx + k * 2], remaining[idx + k * 2 + 1]];
          const pct = getPreflopStrength(cand).percentile;
          if (pct < bestPct) {
            chosen = cand;
            bestPct = pct;
          }
        }
        idx += 8;
        oppScore = evaluateHand([...chosen, ...simBoard]).score;
      } else if (o === 0 && rangeMode === 'POSTFLOP_BET' && idx + 3 < cardsNeeded) {
        // 70% das vezes o agressor tem uma mão de valor/draw (melhor de 2); 30% blefe/aleatório
        const s1 = evaluateHand([remaining[idx], remaining[idx + 1], ...simBoard]).score;
        const s2 = evaluateHand([remaining[idx + 2], remaining[idx + 3], ...simBoard]).score;
        idx += 4;
        oppScore = iter % 10 < 7 ? Math.max(s1, s2) : s1;
      } else if (o === 0 && rangeMode === 'POSTFLOP_RAISE' && idx + 5 < cardsNeeded) {
        // 80% das vezes o raiser pós-flop tem range forte (melhor de 3); 20% blefe
        const s1 = evaluateHand([remaining[idx], remaining[idx + 1], ...simBoard]).score;
        const s2 = evaluateHand([remaining[idx + 2], remaining[idx + 3], ...simBoard]).score;
        const s3 = evaluateHand([remaining[idx + 4], remaining[idx + 5], ...simBoard]).score;
        idx += 6;
        oppScore = iter % 10 < 8 ? Math.max(s1, s2, s3) : s1;
      } else {
        const oppCards = [remaining[idx++], remaining[idx++]];
        oppScore = evaluateHand([...oppCards, ...simBoard]).score;
      }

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
      wins += 1 / (ties + 2);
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
