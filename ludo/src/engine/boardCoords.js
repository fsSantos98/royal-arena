/**
 * Royal Ludo Arena — Geometria oficial do tabuleiro 15×15 (52 casas + 4 retas finais).
 * Módulo puro ESM compartilhado entre o motor, os testes node:test e o navegador.
 */

export const COLORS = ['red', 'green', 'yellow', 'blue'];

export const COLOR_META = {
  red: {
    id: 'red',
    name: 'Rubi',
    label: 'Vermelho',
    hex: '#e11d48',
    bright: '#fb7185',
    dark: '#881337',
    startIndex: 0,
    entryIndex: 50,
  },
  green: {
    id: 'green',
    name: 'Esmeralda',
    label: 'Verde',
    hex: '#10b981',
    bright: '#34d399',
    dark: '#065f46',
    startIndex: 13,
    entryIndex: 11,
  },
  yellow: {
    id: 'yellow',
    name: 'Ouro',
    label: 'Amarelo',
    hex: '#eab308',
    bright: '#fde047',
    dark: '#854d0e',
    startIndex: 26,
    entryIndex: 24,
  },
  blue: {
    id: 'blue',
    name: 'Safira',
    label: 'Azul',
    hex: '#3b82f6',
    bright: '#60a5fa',
    dark: '#1e3a8a',
    startIndex: 39,
    entryIndex: 37,
  },
};

export const TRACK_LENGTH = 52;
export const HOME_STRETCH_LENGTH = 5;
export const FINISH_REL_POS = 56; // -1 base | 0..50 trilha externa | 51..55 reta final | 56 chegada

// 52 casas no sentido horário começando pela casa de saída do Rubi (6,1)
export const OUTER_TRACK = [
  // Braço esquerdo (topo, indo para a direita) — idx 0..4
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  // Braço superior (esquerda, subindo) — idx 5..10
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 },
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  // Entrada da reta final do Esmeralda — idx 11
  { row: 0, col: 7 },
  // Braço superior (direita, descendo) — idx 12..17
  { row: 0, col: 8 },
  { row: 1, col: 8 }, // saída Esmeralda (13)
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  // Braço direito (topo, indo para a direita) — idx 18..23
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 },
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  // Entrada da reta final do Ouro — idx 24
  { row: 7, col: 14 },
  // Braço direito (base, indo para a esquerda) — idx 25..30
  { row: 8, col: 14 },
  { row: 8, col: 13 }, // saída Ouro (26)
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  // Braço inferior (direita, descendo) — idx 31..36
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 },
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  // Entrada da reta final do Safira — idx 37
  { row: 14, col: 7 },
  // Braço inferior (esquerda, subindo) — idx 38..43
  { row: 14, col: 6 },
  { row: 13, col: 6 }, // saída Safira (39)
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  // Braço esquerdo (base, indo para a esquerda) — idx 44..49
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 },
  { row: 8, col: 1 },
  { row: 8, col: 0 },
  // Entrada da reta final do Rubi — idx 50
  { row: 7, col: 0 },
  // Primeira casa à esquerda antes da saída do Rubi — idx 51
  { row: 6, col: 0 },
];

// 5 casas coloridas da reta final de cada cor (relPos 51..55)
export const HOME_COLUMNS = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

// Posição das 4 peças dentro da base de cada cor (em unidades de célula 0..14)
export const BASE_SLOTS = {
  red: [
    { row: 1.5, col: 1.5 },
    { row: 1.5, col: 3.5 },
    { row: 3.5, col: 1.5 },
    { row: 3.5, col: 3.5 },
  ],
  green: [
    { row: 1.5, col: 10.5 },
    { row: 1.5, col: 12.5 },
    { row: 3.5, col: 10.5 },
    { row: 3.5, col: 12.5 },
  ],
  yellow: [
    { row: 10.5, col: 10.5 },
    { row: 10.5, col: 12.5 },
    { row: 12.5, col: 10.5 },
    { row: 12.5, col: 12.5 },
  ],
  blue: [
    { row: 10.5, col: 1.5 },
    { row: 10.5, col: 3.5 },
    { row: 12.5, col: 1.5 },
    { row: 12.5, col: 3.5 },
  ],
};

// Posição de chegada dentro do triângulo central de cada cor
export const GOAL_SLOTS = {
  red: [
    { row: 6.65, col: 6.2 },
    { row: 7.35, col: 6.2 },
    { row: 6.85, col: 6.55 },
    { row: 7.15, col: 6.55 },
  ],
  green: [
    { row: 6.2, col: 6.65 },
    { row: 6.2, col: 7.35 },
    { row: 6.55, col: 6.85 },
    { row: 6.55, col: 7.15 },
  ],
  yellow: [
    { row: 6.65, col: 7.8 },
    { row: 7.35, col: 7.8 },
    { row: 6.85, col: 7.45 },
    { row: 7.15, col: 7.45 },
  ],
  blue: [
    { row: 7.8, col: 6.65 },
    { row: 7.8, col: 7.35 },
    { row: 7.45, col: 6.85 },
    { row: 7.45, col: 7.15 },
  ],
};

export const START_INDICES = new Set([0, 13, 26, 39]);
export const STAR_INDICES = new Set([8, 21, 34, 47]);
export const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// Casas especiais do Modo Poderes (neutras e simétricas nos 4 quadrantes)
export const POWERUP_TILES = {
  4: { type: 'BOOST_2', label: '+2 Avanço' },
  17: { type: 'BOOST_2', label: '+2 Avanço' },
  30: { type: 'BOOST_2', label: '+2 Avanço' },
  43: { type: 'BOOST_2', label: '+2 Avanço' },
  10: { type: 'EXTRA_TURN', label: 'Dado Extra' },
  23: { type: 'EXTRA_TURN', label: 'Dado Extra' },
  36: { type: 'EXTRA_TURN', label: 'Dado Extra' },
  49: { type: 'EXTRA_TURN', label: 'Dado Extra' },
  6: { type: 'SHIELD', label: 'Escudo Real' },
  19: { type: 'SHIELD', label: 'Escudo Real' },
  32: { type: 'SHIELD', label: 'Escudo Real' },
  45: { type: 'SHIELD', label: 'Escudo Real' },
};

export function toAbsTrackIndex(color, relPos) {
  if (relPos < 0 || relPos > 50) return null;
  const meta = COLOR_META[color];
  return (meta.startIndex + relPos) % TRACK_LENGTH;
}

export function getTokenGridPos(color, relPos, slotIdx = 0) {
  if (relPos < 0) {
    return BASE_SLOTS[color][slotIdx] || BASE_SLOTS[color][0];
  }
  if (relPos <= 50) {
    const absIdx = toAbsTrackIndex(color, relPos);
    return OUTER_TRACK[absIdx];
  }
  if (relPos < FINISH_REL_POS) {
    return HOME_COLUMNS[color][relPos - 51];
  }
  return GOAL_SLOTS[color][slotIdx] || { row: 7, col: 7 };
}

export function gridToPercent(pos) {
  return {
    x: ((pos.col + 0.5) / 15) * 100,
    y: ((pos.row + 0.5) / 15) * 100,
  };
}
