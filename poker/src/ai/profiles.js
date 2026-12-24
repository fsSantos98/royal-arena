export const AI_PROFILES = Object.freeze({
  GRANDMASTER_GTO: Object.freeze({
    id: 'GRANDMASTER_GTO',
    displayName: 'Grandmaster GTO',
    vpip: 0.25,
    pfr: 0.21,
    threeBetFreq: 0.095,
    cbetFreq: 0.68,
    bluffFreq: 0.28,
    foldToBetBias: 0.0,
    callStationFactor: 0.0,
    aggression: 1.0,
    usesNashPushFold: true,
    usesMixedStrategy: true
  }),
  TAG: Object.freeze({
    id: 'TAG',
    displayName: 'TAG Shark',
    vpip: 0.21,
    pfr: 0.17,
    threeBetFreq: 0.075,
    cbetFreq: 0.64,
    bluffFreq: 0.20,
    foldToBetBias: 0.04,
    callStationFactor: 0.0,
    aggression: 0.9,
    usesNashPushFold: true,
    usesMixedStrategy: false
  }),
  LAG: Object.freeze({
    id: 'LAG',
    displayName: 'Maníaco LAG',
    vpip: 0.36,
    pfr: 0.29,
    threeBetFreq: 0.14,
    cbetFreq: 0.78,
    bluffFreq: 0.42,
    foldToBetBias: -0.06,
    callStationFactor: 0.05,
    aggression: 1.25,
    usesNashPushFold: false,
    usesMixedStrategy: true
  }),
  NIT: Object.freeze({
    id: 'NIT',
    displayName: 'Nit Conservador',
    vpip: 0.12,
    pfr: 0.10,
    threeBetFreq: 0.04,
    cbetFreq: 0.52,
    bluffFreq: 0.08,
    foldToBetBias: 0.14,
    callStationFactor: -0.1,
    aggression: 0.7,
    usesNashPushFold: false,
    usesMixedStrategy: false
  }),
  CALLING_STATION: Object.freeze({
    id: 'CALLING_STATION',
    displayName: 'Calling Station',
    vpip: 0.46,
    pfr: 0.09,
    threeBetFreq: 0.03,
    cbetFreq: 0.35,
    bluffFreq: 0.06,
    foldToBetBias: -0.22,
    callStationFactor: 0.25,
    aggression: 0.45,
    usesNashPushFold: false,
    usesMixedStrategy: false
  })
});

export const AI_SEAT_NAMES = Object.freeze({
  GRANDMASTER_GTO: ['Grandmaster GTO', 'Solver Alpha', 'Nash Equilibrium', 'GTO Wizard', 'DeepStack'],
  TAG: ['Viktor TAG', 'Elena Tight', 'Marcus Solid', 'Sofia Pro', 'Lucas Shark'],
  LAG: ['Maximus LAG', 'Blaze Aggro', 'Kira Wild', 'Dante Pressure', 'Nova Raise'],
  NIT: ['Arthur Nit', 'Clara Safe', 'Hector Rock', 'Beatriz Tight', 'Oscar Fold'],
  CALLING_STATION: ['Bob Station', 'Léo Payoff', 'Nina Call', 'Igor Sticky', 'Toby Hope']
});

export function getProfileConfig(profileId) {
  return AI_PROFILES[profileId] || AI_PROFILES.GRANDMASTER_GTO;
}
