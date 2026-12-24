/**
 * Royal Sinuca 3D — Constantes físicas e visuais da mesa oficial 9 pés.
 * Eixo X: comprimento (-1.27 a +1.27). Eixo Z: largura (-0.635 a +0.635).
 */

export const TABLE_LEN = 2.54;
export const TABLE_WID = 1.27;
export const HALF_L = TABLE_LEN / 2; // 1.27
export const HALF_W = TABLE_WID / 2; // 0.635

export const BALL_R = 0.028575; // 57.15 mm diâmetro oficial
export const BALL_DIAMETER = BALL_R * 2;
export const TABLE_SURFACE_Y = 0.78; // Altura do feltro acima do chão

export const HEAD_STRING_X = -HALF_L * 0.5; // -0.635 (linha da baulk/saída)
export const FOOT_SPOT_X = HALF_L * 0.5; // +0.635 (vértice do triângulo)

export const POCKETS = [
  { id: 'tl', x: -HALF_L - 0.008, z: -HALF_W - 0.008, r: 0.072, kind: 'corner' },
  { id: 'tc', x: 0, z: -HALF_W - 0.024, r: 0.068, kind: 'side' },
  { id: 'tr', x: HALF_L + 0.008, z: -HALF_W - 0.008, r: 0.072, kind: 'corner' },
  { id: 'bl', x: -HALF_L - 0.008, z: HALF_W + 0.008, r: 0.072, kind: 'corner' },
  { id: 'bc', x: 0, z: HALF_W + 0.024, r: 0.068, kind: 'side' },
  { id: 'br', x: HALF_L + 0.008, z: HALF_W + 0.008, r: 0.072, kind: 'corner' },
];

export const POCKET_MOUTH_CLEARANCE = 0.095; // abertura livre nas quinas/meio

export const PHYSICS = {
  fixedDt: 1 / 60,
  substeps: 10,
  restitutionBall: 0.945,
  restitutionRail: 0.80,
  rollingFriction: 0.95, // desaceleração suave no feltro rápido (m/s^2)
  dragPerSec: 0.16,
  spinDecay: 2.2,
  minSpeed: 0.012,
  maxShotSpeed: 5.65,
  minShotSpeed: 0.42,
  maxSpinOffset: 0.65,
  englishRailFactor: 0.24,
  followDrawTransfer: 0.52,
};

export const BALL_COLORS = {
  0: { name: 'Branca', hex: '#f8f5ec', stripe: false },
  1: { name: 'Amarela', hex: '#f0b90b', stripe: false },
  2: { name: 'Azul', hex: '#1d4ed8', stripe: false },
  3: { name: 'Vermelha', hex: '#dc2626', stripe: false },
  4: { name: 'Roxa', hex: '#7c3aed', stripe: false },
  5: { name: 'Laranja', hex: '#ea580c', stripe: false },
  6: { name: 'Verde', hex: '#15803d', stripe: false },
  7: { name: 'Bordô', hex: '#7f1d1d', stripe: false },
  8: { name: 'Preta 8', hex: '#15171c', stripe: false },
  9: { name: 'Amarela Listrada', hex: '#f0b90b', stripe: true },
  10: { name: 'Azul Listrada', hex: '#1d4ed8', stripe: true },
  11: { name: 'Vermelha Listrada', hex: '#dc2626', stripe: true },
  12: { name: 'Roxa Listrada', hex: '#7c3aed', stripe: true },
  13: { name: 'Laranja Listrada', hex: '#ea580c', stripe: true },
  14: { name: 'Verde Listrada', hex: '#15803d', stripe: true },
  15: { name: 'Bordô Listrada', hex: '#7f1d1d', stripe: true },
};

export const FELT_THEMES = {
  vice: {
    id: 'vice',
    name: 'Vice Teal',
    base: '#0b5f66',
    weaveDark: '#064045',
    weaveLight: '#107c85',
    cushion: '#084e54',
    railWood: '#3a1b11',
    accent: '#2dd4bf',
  },
  emerald: {
    id: 'emerald',
    name: 'Verde Clube',
    base: '#0d5336',
    weaveDark: '#073823',
    weaveLight: '#136e48',
    cushion: '#0a442c',
    railWood: '#381a10',
    accent: '#34d399',
  },
  sapphire: {
    id: 'sapphire',
    name: 'Azul Torneio',
    base: '#123b6e',
    weaveDark: '#0a2548',
    weaveLight: '#1b5091',
    cushion: '#0e3059',
    railWood: '#231719',
    accent: '#60a5fa',
  },
};

export const AI_PROFILES = {
  iniciante: {
    id: 'iniciante',
    name: 'Iniciante',
    desc: 'Erra ângulos fechados e joga leve',
    angleJitterDeg: 4.8,
    powerJitter: 0.22,
    thinkMs: 950,
  },
  casual: {
    id: 'casual',
    name: 'Bar da Praia',
    desc: 'Bom olho em caçapas abertas',
    angleJitterDeg: 1.9,
    powerJitter: 0.10,
    thinkMs: 1100,
  },
  tubarao: {
    id: 'tubarao',
    name: 'Tubarão',
    desc: 'Precisão alta e escolhe cortes limpos',
    angleJitterDeg: 0.45,
    powerJitter: 0.04,
    thinkMs: 1200,
  },
};
