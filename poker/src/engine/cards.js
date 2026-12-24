import { randomInt } from 'node:crypto';

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export const SUITS = ['s', 'h', 'd', 'c'];

export const RANK_VALUES = Object.freeze({
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  'T': 10,
  'J': 11,
  'Q': 12,
  'K': 13,
  'A': 14
});

export const VALUE_TO_RANK = Object.freeze(
  Object.fromEntries(Object.entries(RANK_VALUES).map(([k, v]) => [v, k]))
);

/**
 * Cria um baralho padrão de 52 cartas no formato "<Rank><Suit>".
 * @returns {string[]}
 */
export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(`${rank}${suit}`);
    }
  }
  return deck;
}

/**
 * Embaralha um baralho usando Fisher-Yates com node:crypto randomInt.
 * Não muta o array original.
 * @param {string[]} deck
 * @returns {string[]}
 */
export function shuffleDeck(deck) {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Cria e embaralha um novo baralho de 52 cartas.
 * @returns {string[]}
 */
export function createShuffledDeck() {
  return shuffleDeck(createDeck());
}

/**
 * Faz o parse de uma carta "<Rank><Suit>".
 * @param {string} card
 * @returns {{ card: string, rank: string, suit: string, rankValue: number }}
 */
export function parseCard(card) {
  if (typeof card !== 'string' || card.length !== 2) {
    throw new Error(`Carta inválida: ${card}`);
  }
  const rank = card[0];
  const suit = card[1];
  const rankValue = RANK_VALUES[rank];
  if (!rankValue || !SUITS.includes(suit)) {
    throw new Error(`Carta inválida: ${card}`);
  }
  return { card, rank, suit, rankValue };
}

/**
 * Converte duas cartas fechadas na notação canônica pré-flop (ex: "AKs", "AKo", "QQ").
 * @param {string} cardA
 * @param {string} cardB
 * @returns {string}
 */
export function getCanonicalHand(cardA, cardB) {
  const a = parseCard(cardA);
  const b = parseCard(cardB);
  const high = a.rankValue >= b.rankValue ? a : b;
  const low = a.rankValue >= b.rankValue ? b : a;
  if (high.rankValue === low.rankValue) {
    return `${high.rank}${low.rank}`;
  }
  const suited = high.suit === low.suit ? 's' : 'o';
  return `${high.rank}${low.rank}${suited}`;
}
