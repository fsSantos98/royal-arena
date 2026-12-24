/**
 * Royal Ludo Arena — IA estratégica com personalidades e falas em português.
 */

import { SAFE_INDICES, FINISH_REL_POS, TRACK_LENGTH, toAbsTrackIndex } from './boardCoords.js';
import { areTeammates } from './rules.js';

export const BOT_PROFILES = {
  casual: {
    id: 'casual',
    name: 'Casual',
    desc: 'Joga leve e divertida',
    noise: 28,
  },
  strategist: {
    id: 'strategist',
    name: 'Estrategista',
    desc: 'Prioriza estrelas e capturas',
    noise: 8,
  },
  ruthless: {
    id: 'ruthless',
    name: 'Implacável',
    desc: 'Caça líderes e protege peças',
    noise: 0,
  },
};

function countNearbyThreats(state, color, absIdx) {
  if (absIdx === null || SAFE_INDICES.has(absIdx)) return 0;
  let threats = 0;
  for (const t of state.tokens) {
    if (areTeammates(state, t.color, color) || t.relPos < 0 || t.relPos > 50) continue;
    const oppAbs = toAbsTrackIndex(t.color, t.relPos);
    const dist = (absIdx - oppAbs + TRACK_LENGTH) % TRACK_LENGTH;
    if (dist >= 1 && dist <= 6) {
      threats += 1;
    }
  }
  return threats;
}

export function scoreMove(state, move) {
  const token = state.tokens.find((t) => t.id === move.tokenId);
  let score = 0;

  if (move.finishes) score += 260;

  if (move.captures && move.captures.length > 0) {
    let victimProgress = 0;
    for (const vid of move.captures) {
      const vt = state.tokens.find((t) => t.id === vid);
      if (vt) victimProgress += Math.max(0, vt.relPos);
    }
    score += 180 + victimProgress * 1.4;
  }

  if (move.exitsBase) {
    score += 95;
  }

  // Entrar na reta final segura é muito valioso
  if (move.fromRel <= 50 && move.toRel > 50) {
    score += 110;
  }

  // Casa segura / estrela
  if (move.landsSafe && move.toRel <= 50) {
    score += 46;
  }

  // Poderes da Arena
  if (move.powerUp) {
    if (move.powerUp.type === 'EXTRA_TURN') score += 62;
    else if (move.powerUp.type === 'BOOST_2') score += 55;
    else if (move.powerUp.type === 'SHIELD') score += 48;
  }

  // Fugir de perigo iminente
  const fromAbs = token ? toAbsTrackIndex(move.color, move.fromRel) : null;
  const threatsNow = countNearbyThreats(state, move.color, fromAbs);
  const threatsAfter = countNearbyThreats(state, move.color, move.destAbs);
  if (threatsNow > 0 && threatsAfter === 0) {
    score += 52 + move.fromRel * 0.4;
  } else if (threatsAfter > threatsNow) {
    score -= threatsAfter * 18;
  }

  // Preferir avançar peças mais adiantadas com moderação
  score += (move.toRel / FINISH_REL_POS) * 34;

  // Pequena preferência por formar pilha protetora com própria peça
  if (move.destAbs !== null && !SAFE_INDICES.has(move.destAbs)) {
    const allies = state.tokens.filter(
      (t) => t.id !== move.tokenId && t.color === move.color && toAbsTrackIndex(t.color, t.relPos) === move.destAbs
    );
    if (allies.length >= 1) score += 28;
  }

  return score;
}

export function chooseAiMove(state, difficulty = 'strategist', rng = Math.random) {
  const moves = state.legalMoves || [];
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const profile = BOT_PROFILES[difficulty] || BOT_PROFILES.strategist;
  let best = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    const jitter = profile.noise > 0 ? (rng() - 0.5) * 2 * profile.noise : 0;
    const total = scoreMove(state, move) + jitter;
    if (total > bestScore) {
      bestScore = total;
      best = move;
    }
  }

  return best;
}

const REACTIONS = {
  capture: [
    'Volta pra base, campeão!',
    'Essa eu não perdoei.',
    'Caminho livre agora!',
    'Ops... foi mal aí!',
  ],
  captured: [
    'Ei! Isso foi golpe baixo!',
    'Anota aí, vou voltar.',
    'Só espera o próximo 6...',
  ],
  finish: [
    'Mais uma no trono!',
    'Chegada limpa!',
    'Rumo à coroa!',
  ],
  power: [
    'Que sorte dourada!',
    'Poder ativado!',
    'Agora embalou!',
  ],
  triple_six: [
    'Três 6 seguidos... sério?!',
    'Sorte demais virou azar.',
  ],
  six: [
    'Saiu o 6 mágico!',
    'Mais uma rodada pra mim.',
  ],
  win: [
    'Vitória da casa! Grande jogo!',
    'Rei do tabuleiro!',
  ],
};

export function getBotReaction(eventType, rng = Math.random) {
  const pool = REACTIONS[eventType];
  if (!pool || pool.length === 0) return null;
  return pool[Math.floor(rng() * pool.length)];
}
