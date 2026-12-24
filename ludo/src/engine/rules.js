/**
 * Royal Ludo Arena — Motor puro de regras do Ludo.
 * Suporta: Modo Clássico, Turbo (2 peças ou início avançado) e Poderes da Arena.
 */

import {
  COLORS,
  COLOR_META,
  FINISH_REL_POS,
  SAFE_INDICES,
  POWERUP_TILES,
  toAbsTrackIndex,
} from './boardCoords.js';

export const MODES = {
  classic: {
    id: 'classic',
    name: 'Clássico',
    tokensPerPlayer: 4,
    startTokensOut: 0,
    powerUps: false,
    tripleSixPenalty: true,
    exactFinish: true,
  },
  turbo: {
    id: 'turbo',
    name: 'Turbo',
    tokensPerPlayer: 3,
    startTokensOut: 1,
    powerUps: false,
    tripleSixPenalty: false,
    exactFinish: true,
  },
  powers: {
    id: 'powers',
    name: 'Poderes',
    tokensPerPlayer: 4,
    startTokensOut: 1,
    powerUps: true,
    tripleSixPenalty: true,
    exactFinish: true,
  },
};

export function createGameState(config = {}) {
  const modeKey = MODES[config.mode] ? config.mode : 'classic';
  const mode = MODES[modeKey];

  const defaultSeats = [
    { color: 'red', type: 'human', name: config.playerName || 'Você', difficulty: 'strategist' },
    { color: 'green', type: 'bot', name: 'Conde Verde', difficulty: 'strategist' },
    { color: 'yellow', type: 'bot', name: 'Duque Ouro', difficulty: 'casual' },
    { color: 'blue', type: 'bot', name: 'Mestre Safira', difficulty: 'ruthless' },
  ];

  const requestedSeats = Array.isArray(config.players) && config.players.length >= 2
    ? config.players
    : defaultSeats;

  const activeColors = requestedSeats.map((p) => p.color).filter((c) => COLORS.includes(c));
  const players = requestedSeats.map((p, idx) => ({
    color: p.color,
    type: p.type === 'bot' ? 'bot' : 'human',
    name: String(p.name || COLOR_META[p.color]?.name || `Jogador ${idx + 1}`).slice(0, 20),
    difficulty: p.difficulty || 'strategist',
    finishedCount: 0,
    captures: 0,
    capturedCount: 0,
    powerUpsUsed: 0,
    sixesRolled: 0,
  }));

  const tokens = [];
  for (const player of players) {
    for (let slot = 0; slot < mode.tokensPerPlayer; slot++) {
      const startOut = slot < mode.startTokensOut;
      tokens.push({
        id: `${player.color}-${slot}`,
        color: player.color,
        slot,
        relPos: startOut ? 0 : -1,
        shielded: false,
      });
    }
  }

  return {
    mode: mode.id,
    tokensPerPlayer: mode.tokensPerPlayer,
    powerUpsEnabled: Boolean(config.powerUps ?? mode.powerUps),
    tripleSixPenalty: Boolean(config.tripleSixPenalty ?? mode.tripleSixPenalty),
    exactFinish: Boolean(config.exactFinish ?? mode.exactFinish),
    players,
    activeColors,
    tokens,
    currentTurnIndex: 0,
    phase: 'roll', // 'roll' | 'move' | 'finished'
    diceValue: null,
    consecutiveSixes: 0,
    legalMoves: [],
    rankings: [],
    turnNumber: 1,
    lastEvent: null,
    log: [],
  };
}

export function getCurrentPlayer(state) {
  return state.players[state.currentTurnIndex] || null;
}

export function getTokensByColor(state, color) {
  return state.tokens.filter((t) => t.color === color);
}

export function getTokensAtAbs(state, absIdx) {
  return state.tokens.filter((t) => toAbsTrackIndex(t.color, t.relPos) === absIdx);
}

export function isBlockadeAt(state, absIdx, movingColor) {
  // No modo clássico, 2+ peças do mesmo adversário numa casa não-segura formam barreira?
  // Para manter partidas fluidas e divertidas, barreiras protegem contra captura conjunta,
  // e peças podem empilhar até 2+ sem travar infinitamente o tabuleiro.
  if (SAFE_INDICES.has(absIdx)) return false;
  const occ = getTokensAtAbs(state, absIdx);
  if (occ.length < 2) return false;
  return occ.every((t) => t.color !== movingColor && t.color === occ[0].color);
}

export function getLegalMoves(state, color, roll) {
  if (!roll || roll < 1 || roll > 6) return [];
  const moves = [];
  const ownTokens = getTokensByColor(state, color);

  for (const token of ownTokens) {
    if (token.relPos >= FINISH_REL_POS) continue;

    if (token.relPos === -1) {
      if (roll === 6) {
        const destAbs = toAbsTrackIndex(color, 0);
        const capturable = findCapturableOpponents(state, color, destAbs);
        moves.push({
          tokenId: token.id,
          color,
          fromRel: -1,
          toRel: 0,
          destAbs,
          exitsBase: true,
          finishes: false,
          captures: capturable.map((t) => t.id),
          landsSafe: true,
          powerUp: null,
        });
      }
      continue;
    }

    const nextRel = token.relPos + roll;
    if (nextRel > FINISH_REL_POS) {
      if (!state.exactFinish) {
        moves.push({
          tokenId: token.id,
          color,
          fromRel: token.relPos,
          toRel: FINISH_REL_POS,
          destAbs: null,
          exitsBase: false,
          finishes: true,
          captures: [],
          landsSafe: true,
          powerUp: null,
        });
      }
      continue;
    }

    const destAbs = nextRel <= 50 ? toAbsTrackIndex(color, nextRel) : null;
    const capturable = destAbs !== null ? findCapturableOpponents(state, color, destAbs) : [];
    const powerUp = state.powerUpsEnabled && destAbs !== null ? POWERUP_TILES[destAbs] || null : null;

    moves.push({
      tokenId: token.id,
      color,
      fromRel: token.relPos,
      toRel: nextRel,
      destAbs,
      exitsBase: false,
      finishes: nextRel === FINISH_REL_POS,
      captures: capturable.map((t) => t.id),
      landsSafe: nextRel > 50 || (destAbs !== null && SAFE_INDICES.has(destAbs)),
      powerUp,
    });
  }

  return moves;
}

export function findCapturableOpponents(state, movingColor, absIdx) {
  if (absIdx === null || SAFE_INDICES.has(absIdx)) return [];
  const opponents = getTokensAtAbs(state, absIdx).filter((t) => t.color !== movingColor);
  if (opponents.length === 0) return [];
  // Se houver escudo ativo na peça adversária ou pilha do mesmo adversário (barreira), não captura
  if (opponents.some((t) => t.shielded)) return [];
  if (opponents.length >= 2 && opponents.every((t) => t.color === opponents[0].color)) {
    return [];
  }
  return opponents;
}

function appendLog(state, text, type = 'info') {
  state.log.unshift({
    id: `${state.turnNumber}-${state.log.length}-${Date.now()}`,
    text,
    type,
    turn: state.turnNumber,
  });
  if (state.log.length > 36) state.log.length = 36;
}

function findNextActivePlayerIndex(state, fromIndex) {
  const total = state.players.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromIndex + offset) % total;
    if (!state.rankings.includes(state.players[idx].color)) {
      return idx;
    }
  }
  return fromIndex;
}

export function advanceTurn(state, grantExtraTurn = false) {
  if (state.phase === 'finished') return state;

  const current = getCurrentPlayer(state);
  const currentFinished = state.rankings.includes(current.color);

  if (grantExtraTurn && !currentFinished) {
    state.phase = 'roll';
    state.diceValue = null;
    state.legalMoves = [];
    return state;
  }

  state.currentTurnIndex = findNextActivePlayerIndex(state, state.currentTurnIndex);
  state.turnNumber += 1;
  state.consecutiveSixes = 0;
  state.diceValue = null;
  state.legalMoves = [];
  state.phase = 'roll';
  return state;
}

export function rollDice(state, forcedValue = null) {
  if (state.phase !== 'roll') {
    throw new Error('Não é possível rolar o dado agora.');
  }

  const value =
    forcedValue !== null && forcedValue >= 1 && forcedValue <= 6
      ? Math.floor(forcedValue)
      : Math.floor(Math.random() * 6) + 1;

  const player = getCurrentPlayer(state);
  state.diceValue = value;

  if (value === 6) {
    state.consecutiveSixes += 1;
    player.sixesRolled += 1;
  } else {
    state.consecutiveSixes = 0;
  }

  // Penalidade de três 6 consecutivos no modo clássico
  if (state.tripleSixPenalty && state.consecutiveSixes >= 3) {
    const event = {
      type: 'triple_six',
      color: player.color,
      roll: value,
      message: `${player.name} tirou três 6 seguidos e perdeu a vez!`,
    };
    state.lastEvent = event;
    appendLog(state, event.message, 'warn');
    advanceTurn(state, false);
    return { state, roll: value, skipped: true, reason: 'triple_six', legalMoves: [] };
  }

  const legalMoves = getLegalMoves(state, player.color, value);
  state.legalMoves = legalMoves;

  if (legalMoves.length === 0) {
    const event = {
      type: 'no_moves',
      color: player.color,
      roll: value,
      message: `${player.name} tirou ${value}, sem lances válidos.`,
    };
    state.lastEvent = event;
    appendLog(state, event.message, 'muted');
    advanceTurn(state, false);
    return { state, roll: value, skipped: true, reason: 'no_moves', legalMoves: [] };
  }

  state.phase = 'move';
  state.lastEvent = {
    type: 'rolled',
    color: player.color,
    roll: value,
    message: `${player.name} tirou ${value}.`,
  };
  return { state, roll: value, skipped: false, reason: null, legalMoves };
}

export function applyMove(state, tokenId) {
  if (state.phase !== 'move') {
    throw new Error('Role o dado antes de mover.');
  }

  const move = state.legalMoves.find((m) => m.tokenId === tokenId);
  if (!move) {
    throw new Error('Movimento inválido para esta peça.');
  }

  const token = state.tokens.find((t) => t.id === tokenId);
  const player = getCurrentPlayer(state);
  const roll = state.diceValue;

  // Escudo expira quando a própria peça se move novamente (a menos que pegue novo escudo)
  token.shielded = false;

  const path = [];
  if (move.exitsBase) {
    token.relPos = 0;
    path.push(0);
  } else {
    for (let r = move.fromRel + 1; r <= move.toRel; r++) {
      path.push(r);
    }
    token.relPos = move.toRel;
  }

  let extraTurn = roll === 6;
  let capturedIds = [];
  let triggeredPowerUp = null;
  let finishedToken = move.finishes;

  // Capturas no destino inicial do movimento
  if (move.destAbs !== null && !move.finishes) {
    const victims = findCapturableOpponents(state, player.color, move.destAbs);
    for (const victim of victims) {
      victim.relPos = -1;
      victim.shielded = false;
      capturedIds.push(victim.id);
      player.captures += 1;
      const victimPlayer = state.players.find((p) => p.color === victim.color);
      if (victimPlayer) victimPlayer.capturedCount += 1;
    }
    if (capturedIds.length > 0) {
      extraTurn = true;
    }
  }

  // Poderes da Arena
  if (state.powerUpsEnabled && move.powerUp && !finishedToken) {
    triggeredPowerUp = move.powerUp;
    player.powerUpsUsed += 1;
    if (move.powerUp.type === 'SHIELD') {
      token.shielded = true;
    } else if (move.powerUp.type === 'EXTRA_TURN') {
      extraTurn = true;
    } else if (move.powerUp.type === 'BOOST_2') {
      const targetRel = Math.min(FINISH_REL_POS, token.relPos + 2);
      for (let r = token.relPos + 1; r <= targetRel; r++) {
        path.push(r);
      }
      token.relPos = targetRel;
      if (token.relPos === FINISH_REL_POS) {
        finishedToken = true;
      } else if (token.relPos <= 50) {
        const boostAbs = toAbsTrackIndex(player.color, token.relPos);
        const boostVictims = findCapturableOpponents(state, player.color, boostAbs);
        for (const victim of boostVictims) {
          victim.relPos = -1;
          victim.shielded = false;
          capturedIds.push(victim.id);
          player.captures += 1;
          const victimPlayer = state.players.find((p) => p.color === victim.color);
          if (victimPlayer) victimPlayer.capturedCount += 1;
        }
        if (boostVictims.length > 0) extraTurn = true;
      }
    }
  }

  if (finishedToken) {
    player.finishedCount += 1;
    extraTurn = true;
  }

  // Monta mensagem de log concisa
  const parts = [];
  if (move.exitsBase) parts.push(`${player.name} colocou uma peça em jogo`);
  else if (finishedToken) parts.push(`${player.name} levou uma peça à chegada!`);
  else parts.push(`${player.name} avançou ${roll} casas`);

  if (capturedIds.length > 0) parts.push(`capturou ${capturedIds.length}!`);
  if (triggeredPowerUp) parts.push(`ativou ${triggeredPowerUp.label}!`);
  else if (extraTurn && roll !== 6 && !finishedToken) parts.push('joga de novo');

  const message = parts.join(' · ');
  appendLog(
    state,
    message,
    finishedToken ? 'win' : capturedIds.length > 0 ? 'capture' : triggeredPowerUp ? 'power' : 'info'
  );

  // Checa se jogador completou todas as peças
  let playerWon = false;
  if (player.finishedCount >= state.tokensPerPlayer && !state.rankings.includes(player.color)) {
    state.rankings.push(player.color);
    playerWon = true;
    appendLog(state, `${player.name} conquistou o ${state.rankings.length}º lugar!`, 'win');
  }

  // Encerra partida quando restar 1 jogador (ou todos chegarem)
  const unfinishedPlayers = state.players.filter((p) => !state.rankings.includes(p.color));
  let gameOver = false;
  if (unfinishedPlayers.length <= 1) {
    for (const rem of unfinishedPlayers) {
      state.rankings.push(rem.color);
    }
    state.phase = 'finished';
    state.legalMoves = [];
    gameOver = true;
  } else {
    advanceTurn(state, extraTurn && !playerWon);
  }

  const event = {
    type: finishedToken ? 'finish' : capturedIds.length > 0 ? 'capture' : triggeredPowerUp ? 'power' : 'move',
    color: player.color,
    tokenId,
    fromRel: move.fromRel,
    toRel: token.relPos,
    path,
    capturedIds,
    triggeredPowerUp,
    extraTurn: extraTurn && !playerWon && !gameOver,
    playerWon,
    gameOver,
    message,
  };
  state.lastEvent = event;
  return { state, event };
}
