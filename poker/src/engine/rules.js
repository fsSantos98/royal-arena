export const CASH_STAKES = Object.freeze({
  MICRO: Object.freeze({
    id: 'MICRO',
    name: 'Micro ($0.50 / $1.00)',
    sb: 0.5,
    bb: 1.0,
    minBuyIn: 20,
    maxBuyIn: 100
  }),
  LOW: Object.freeze({
    id: 'LOW',
    name: 'Low ($2.00 / $5.00)',
    sb: 2.0,
    bb: 5.0,
    minBuyIn: 100,
    maxBuyIn: 500
  }),
  HIGH: Object.freeze({
    id: 'HIGH',
    name: 'High ($10.00 / $25.00)',
    sb: 10.0,
    bb: 25.0,
    minBuyIn: 500,
    maxBuyIn: 2500
  })
});

export const TOURNAMENT_BUYINS = Object.freeze([10, 50, 200]);

export const TOURNAMENT_TYPES = Object.freeze({
  SNG_6MAX: Object.freeze({
    id: 'SNG_6MAX',
    name: 'Sit & Go 6-Max',
    entrants: 6,
    tableSize: '6MAX',
    payoutPct: [0.65, 0.35],
    startingStack: 1500,
    handsPerLevel: 8,
    secondsPerLevel: 120
  }),
  MTT_18: Object.freeze({
    id: 'MTT_18',
    name: 'MTT 18 Jogadores',
    entrants: 18,
    tableSize: '6MAX',
    payoutPct: [0.5, 0.3, 0.2],
    startingStack: 1500,
    handsPerLevel: 8,
    secondsPerLevel: 120
  })
});

export const BLIND_LEVELS = Object.freeze([
  Object.freeze({ level: 1, sb: 10, bb: 20, ante: 0 }),
  Object.freeze({ level: 2, sb: 15, bb: 30, ante: 0 }),
  Object.freeze({ level: 3, sb: 25, bb: 50, ante: 5 }),
  Object.freeze({ level: 4, sb: 50, bb: 100, ante: 10 }),
  Object.freeze({ level: 5, sb: 75, bb: 150, ante: 15 }),
  Object.freeze({ level: 6, sb: 100, bb: 200, ante: 25 }),
  Object.freeze({ level: 7, sb: 150, bb: 300, ante: 30 }),
  Object.freeze({ level: 8, sb: 250, bb: 500, ante: 50 }),
  Object.freeze({ level: 9, sb: 400, bb: 800, ante: 100 }),
  Object.freeze({ level: 10, sb: 600, bb: 1200, ante: 150 })
]);

export const TRAINING_CONFIG = Object.freeze({
  sb: 1,
  bb: 2,
  startingStack: 200 // 100 BB
});

export const ALL_IN_OR_FOLD_CONFIG = Object.freeze({
  tableSize: '4MAX',
  seatCount: 4,
  sb: 0.5,
  bb: 1.0,
  ante: 0,
  startingStack: 10 // 10 BB ($10 em blinds $0.50/$1)
});

export const BOSS_RUSH_STAGES = Object.freeze([
  Object.freeze({ stage: 1, profile: 'NIT', name: 'Guardião da Cidadela', title: 'Estágio 1/5' }),
  Object.freeze({ stage: 2, profile: 'CALLING_STATION', name: 'Colosso Implacável', title: 'Estágio 2/5' }),
  Object.freeze({ stage: 3, profile: 'TAG', name: 'Estrategista de Elite', title: 'Estágio 3/5' }),
  Object.freeze({ stage: 4, profile: 'LAG', name: 'Fúria Neon', title: 'Estágio 4/5' }),
  Object.freeze({ stage: 5, profile: 'GRANDMASTER_GTO', name: 'Grandmaster GTO', title: 'Estágio 5/5' })
]);

export const BOSS_RUSH_CONFIG = Object.freeze({
  sb: 1,
  bb: 2,
  ante: 0,
  startingStack: 200 // 100 BB
});

export const SPOT_SCENARIOS = Object.freeze({
  SHORT_STACK_15BB: Object.freeze({
    id: 'SHORT_STACK_15BB',
    name: 'Short Stack 15 BB (Push/Fold)',
    description: 'Torneio com stack efetivo de 15 BB no BTN. Decida entre Push All-In, Raise ou Fold.',
    tableSize: '6MAX',
    sb: 10,
    bb: 20,
    ante: 2,
    startingStack: 300,
    heroPosition: 'BTN',
    startPhase: 'PREFLOP'
  }),
  BB_VS_BTN_SRP: Object.freeze({
    id: 'BB_VS_BTN_SRP',
    name: 'BB vs BTN (Single-Raised Pot)',
    description: 'BTN abriu 2.5 BB e você defendeu o Big Blind. Decisão no Flop fora de posição.',
    tableSize: 'HEADS_UP',
    sb: 1,
    bb: 2,
    ante: 0,
    startingStack: 200,
    heroPosition: 'BB',
    startPhase: 'FLOP'
  }),
  CBET_WET_BOARD: Object.freeze({
    id: 'CBET_WET_BOARD',
    name: 'C-Bet em Board Molhado',
    description: 'Você abriu no BTN e o BB pagou. Enfrente um Flop conectado/molhado em posição.',
    tableSize: 'HEADS_UP',
    sb: 1,
    bb: 2,
    ante: 0,
    startingStack: 200,
    heroPosition: 'BTN',
    startPhase: 'FLOP'
  }),
  FACING_3BET: Object.freeze({
    id: 'FACING_3BET',
    name: 'Enfrentando 3-Bet no CO',
    description: 'Você abriu 2.5 BB do CO e o BTN aplicou 3-Bet para 9 BB. Decida entre 4-Bet, Call ou Fold.',
    tableSize: '6MAX',
    sb: 1,
    bb: 2,
    ante: 0,
    startingStack: 200,
    heroPosition: 'CO',
    startPhase: 'PREFLOP'
  })
});
