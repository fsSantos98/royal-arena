/**
 * @fileoverview Perfis de força (Elo 800 a 2400+) e estilos de jogo para torneios.
 */

export const PERSONALITIES = {
  BEGINNER_800: {
    id: 'BEGINNER_800',
    name: 'Novato da Taverna',
    elo: 800,
    maxDepth: 2,
    maxTimeMs: 150,
    bookDepth: 2,
    noiseCp: 180,
    multiPv: 4,
    suboptimalChance: 0.45,
    style: 'BALANCED',
    description: 'Simula erros humanos típicos de iniciante; joga desenvolvimento básico mas deixa táticas de 2+ lances passarem.',
  },
  CLUB_1200: {
    id: 'CLUB_1200',
    name: 'Jogador de Clube',
    elo: 1200,
    maxDepth: 4,
    maxTimeMs: 350,
    bookDepth: 4,
    noiseCp: 80,
    multiPv: 3,
    suboptimalChance: 0.30,
    style: 'BALANCED',
    description: 'Captura peças penduradas em 1–2 lances e conhece aberturas básicas, mas pode errar combinações longas.',
  },
  ADVANCED_1600: {
    id: 'ADVANCED_1600',
    name: 'Mestre Local',
    elo: 1600,
    maxDepth: 6,
    maxTimeMs: 800,
    bookDepth: 6,
    noiseCp: 25,
    multiPv: 2,
    suboptimalChance: 0.15,
    style: 'POSITIONAL',
    description: 'Sólido taticamente, compreende estrutura de peões, segurança do rei e cálculo de 2–3 lances.',
  },
  MASTER_2000: {
    id: 'MASTER_2000',
    name: 'Mestre FIDE',
    elo: 2000,
    maxDepth: 10,
    maxTimeMs: 2000,
    bookDepth: 20,
    noiseCp: 5,
    multiPv: 1,
    suboptimalChance: 0.0,
    style: 'TACTICAL',
    description: 'Busca profunda com PVS, LMR e NMP completos; repertório amplo de aberturas e precisão de Mestre.',
  },
  GRANDMASTER_2400: {
    id: 'GRANDMASTER_2400',
    name: 'Grande Mestre',
    elo: 2400,
    maxDepth: 20,
    maxTimeMs: 4500,
    bookDepth: 24,
    noiseCp: 0,
    multiPv: 1,
    suboptimalChance: 0.0,
    style: 'BALANCED',
    description: 'Força máxima da engine: zero ruído, busca profunda iterativa com Aspiration Windows, TT e Tapered Eval.',
  },
};

export const STYLE_PROFILES = {
  BALANCED: {
    id: 'BALANCED',
    name: 'Equilibrado',
    weights: { mobility: 1.0, aggression: 1.0, kingSafety: 1.0 },
  },
  AGGRESSIVE: {
    id: 'AGGRESSIVE',
    name: 'Agressivo',
    weights: { mobility: 1.15, aggression: 1.4, kingSafety: 0.9 },
  },
  SOLID: {
    id: 'SOLID',
    name: 'Sólido',
    weights: { mobility: 0.95, aggression: 0.8, kingSafety: 1.3 },
  },
  POSITIONAL: {
    id: 'POSITIONAL',
    name: 'Posicional',
    weights: { mobility: 1.25, aggression: 0.9, kingSafety: 1.15 },
  },
  TACTICAL: {
    id: 'TACTICAL',
    name: 'Tático',
    weights: { mobility: 1.2, aggression: 1.3, kingSafety: 1.0 },
  },
};

export function getPersonality(id = 'GRANDMASTER_2400') {
  return PERSONALITIES[id] || PERSONALITIES.GRANDMASTER_2400;
}

export function getStyleProfile(styleId = 'BALANCED') {
  return STYLE_PROFILES[styleId] || STYLE_PROFILES.BALANCED;
}

export function listPersonalities() {
  return Object.values(PERSONALITIES);
}
