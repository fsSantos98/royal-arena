/**
 * Royal Ludo Arena — Motor puro de regras do Ludo.
 * Suporta:
 *  - Modos: Clássico, Turbo, Poderes e Equipes (2×2: Rubi+Ouro vs Esmeralda+Safira)
 *  - Regras da casa: sair com 1 ou 6, barreira real intransponível, modo 2 dados
 *  - Mini-Copa (Melhor de 3): cálculo de pontuação por rodada e pódio final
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
    teams: false,
  },
  turbo: {
    id: 'turbo',
    name: 'Turbo',
    tokensPerPlayer: 3,
    startTokensOut: 1,
    powerUps: false,
    tripleSixPenalty: false,
    exactFinish: true,
    teams: false,
  },
  powers: {
    id: 'powers',
    name: 'Poderes',
    tokensPerPlayer: 4,
    startTokensOut: 1,
    powerUps: true,
    tripleSixPenalty: true,
    exactFinish: true,
    teams: false,
  },
  teams: {
    id: 'teams',
    name: 'Equipes 2×2',
    tokensPerPlayer: 4,
    startTokensOut: 1,
    powerUps: false,
    tripleSixPenalty: true,
    exactFinish: true,
    teams: true,
  },
};

export const TEAMS = {
  red: 'solar',
  yellow: 'solar',
  green: 'mystic',
  blue: 'mystic',
};

export const TEAM_META = {
  solar: { id: 'solar', name: 'Rubi & Ouro', colors: ['red', 'yellow'] },
  mystic: { id: 'mystic', name: 'Esmeralda & Safira', colors: ['green', 'blue'] },
};

export function areTeammates(state, colorA, colorB) {
  if (!state.teamsEnabled) return colorA === colorB;
  return TEAMS[colorA] === TEAMS[colorB];
}

export function getTeammateColor(color) {
  if (color === 'red') return 'yellow';
  if (color === 'yellow') return 'red';
  if (color === 'green') return 'blue';
  return 'green';
}

export function createGameState(config = {}) {
  const modeKey = MODES[config.mode] ? config.mode : 'classic';
  const mode = MODES[modeKey];

  const defaultSeats = [
    { color: 'red', type: 'human', name: config.playerName || 'Você', difficulty: 'strategist' },
    { color: 'green', type: 'bot', name: 'Conde Verde', difficulty: 'strategist' },
    { color: 'yellow', type: 'bot', name: mode.teams ? 'Parceiro Ouro' : 'Duque Ouro', difficulty: 'casual' },
    { color: 'blue', type: 'bot', name: 'Mestre Safira', difficulty: 'ruthless' },
  ];

  // Modo equipes sempre precisa dos 4 assentos
  const requestedSeats = !mode.teams && Array.isArray(config.players) && config.players.length >= 2
    ? config.players
    : Array.isArray(config.players) && config.players.length === 4
      ? config.players
      : defaultSeats;

  const activeColors = requestedSeats.map((p) => p.color).filter((c) => COLORS.includes(c));
  const players = requestedSeats.map((p, idx) => ({
    color: p.color,
    type: p.type === 'bot' ? 'bot' : 'human',
    name: String(p.name || COLOR_META[p.color]?.name || `Jogador ${idx + 1}`).slice(0, 20),
    difficulty: p.difficulty || 'strategist',
    team: mode.teams ? TEAMS[p.color] : null,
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
    teamsEnabled: Boolean(config.teams ?? mode.teams),
    exitOnOneOrSix: Boolean(config.exitOnOneOrSix ?? false),
    strictBlockade: Boolean(config.strictBlockade ?? false),
    twoDice: Boolean(config.twoDice ?? false),
    players,
    activeColors,
    tokens,
    currentTurnIndex: 0,
    phase: 'roll', // 'roll' | 'move' | 'finished'
    diceValue: null,
    diceValues: [], // usado no modo 2 dados (valores restantes nesta rodada)
    selectedDieIndex: 0,
    pendingExtraTurn: false,
    consecutiveSixes: 0,
    legalMoves: [],
    rankings: [],
    winningTeam: null,
    turnNumber: 1,
    lastEvent: null,
    log: [],
  };
}

export function getCurrentPlayer(state) {
  return state.players[state.currentTurnIndex] || null;
}

export function getMovableColor(state, player) {
  if (!player) return null;
  if (!state.teamsEnabled) return player.color;
  // Se o jogador já terminou todas as próprias peças no Modo Equipes, move as peças do parceiro!
  if (player.finishedCount >= state.tokensPerPlayer) {
    const mateColor = getTeammateColor(player.color);
    const mate = state.players.find((p) => p.color === mateColor);
    if (mate && mate.finishedCount < state.tokensPerPlayer) {
      return mateColor;
    }
  }
  return player.color;
}

export function getTokensByColor(state, color) {
  return state.tokens.filter((t) => t.color === color);
}

export function getTokensAtAbs(state, absIdx) {
  return state.tokens.filter((t) => toAbsTrackIndex(t.color, t.relPos) === absIdx);
}

export function isBlockadeAt(state, absIdx, movingColor) {
  if (absIdx === null || SAFE_INDICES.has(absIdx)) return false;
  const occ = getTokensAtAbs(state, absIdx);
  if (occ.length < 2) return false;
  const firstColor = occ[0].color;
  if (areTeammates(state, firstColor, movingColor)) return false;
  return occ.every((t) => t.color === firstColor);
}

function isPathBlocked(state, color, fromRel, toRel) {
  if (!state.strictBlockade) return false;
  const start = fromRel < 0 ? 0 : fromRel + 1;
  const end = Math.min(toRel, 50);
  for (let r = start; r <= end; r++) {
    const absIdx = toAbsTrackIndex(color, r);
    if (isBlockadeAt(state, absIdx, color)) {
      return true;
    }
  }
  return false;
}

export function getLegalMoves(state, color, roll) {
  if (!roll || roll < 1 || roll > 6) return [];
  const moves = [];
  const ownTokens = getTokensByColor(state, color);
  const canExit = roll === 6 || (state.exitOnOneOrSix && roll === 1);

  for (const token of ownTokens) {
    if (token.relPos >= FINISH_REL_POS) continue;

    if (token.relPos === -1) {
      if (canExit) {
        const destAbs = toAbsTrackIndex(color, 0);
        if (!state.strictBlockade || !isBlockadeAt(state, destAbs, color)) {
          const capturable = findCapturableOpponents(state, color, destAbs);
          moves.push({
            tokenId: token.id,
            color,
            fromRel: -1,
            toRel: 0,
            destAbs,
            rollUsed: roll,
            exitsBase: true,
            finishes: false,
            captures: capturable.map((t) => t.id),
            landsSafe: true,
            powerUp: null,
          });
        }
      }
      continue;
    }

    const nextRel = token.relPos + roll;
    if (nextRel > FINISH_REL_POS) {
      if (!state.exactFinish) {
        if (!isPathBlocked(state, color, token.relPos, 50)) {
          moves.push({
            tokenId: token.id,
            color,
            fromRel: token.relPos,
            toRel: FINISH_REL_POS,
            destAbs: null,
            rollUsed: roll,
            exitsBase: false,
            finishes: true,
            captures: [],
            landsSafe: true,
            powerUp: null,
          });
        }
      }
      continue;
    }

    if (isPathBlocked(state, color, token.relPos, nextRel)) {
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
      rollUsed: roll,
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
  const opponents = getTokensAtAbs(state, absIdx).filter((t) => !areTeammates(state, t.color, movingColor));
  if (opponents.length === 0) return [];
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
  if (state.log.length > 40) state.log.length = 40;
}

function findNextActivePlayerIndex(state, fromIndex) {
  const total = state.players.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromIndex + offset) % total;
    const p = state.players[idx];
    if (state.teamsEnabled) {
      const movable = getMovableColor(state, p);
      if (movable && state.players.find((x) => x.color === movable)?.finishedCount < state.tokensPerPlayer) {
        return idx;
      }
    } else if (!state.rankings.includes(p.color)) {
      return idx;
    }
  }
  return fromIndex;
}

function refreshTwoDiceSelection(state) {
  const player = getCurrentPlayer(state);
  const movableColor = getMovableColor(state, player);
  if (!state.twoDice) return;

  // Tenta manter o dado selecionado se tiver lances válidos; caso contrário troca para o outro
  if (state.selectedDieIndex >= state.diceValues.length) {
    state.selectedDieIndex = 0;
  }
  let chosen = state.selectedDieIndex;
  let moves = state.diceValues[chosen] !== undefined
    ? getLegalMoves(state, movableColor, state.diceValues[chosen])
    : [];

  if (moves.length === 0) {
    const altIdx = state.diceValues.findIndex((val) => getLegalMoves(state, movableColor, val).length > 0);
    if (altIdx !== -1) {
      chosen = altIdx;
      moves = getLegalMoves(state, movableColor, state.diceValues[altIdx]);
    }
  }

  state.selectedDieIndex = chosen;
  state.diceValue = state.diceValues[chosen] ?? null;
  state.legalMoves = moves;
}

export function selectDie(state, dieIndex) {
  if (!state.twoDice || state.phase !== 'move') return false;
  if (dieIndex < 0 || dieIndex >= state.diceValues.length) return false;
  const player = getCurrentPlayer(state);
  const movableColor = getMovableColor(state, player);
  const moves = getLegalMoves(state, movableColor, state.diceValues[dieIndex]);
  if (moves.length === 0) return false;
  state.selectedDieIndex = dieIndex;
  state.diceValue = state.diceValues[dieIndex];
  state.legalMoves = moves;
  return true;
}

export function advanceTurn(state, grantExtraTurn = false) {
  if (state.phase === 'finished') return state;

  const current = getCurrentPlayer(state);
  const currentFinished = !state.teamsEnabled && state.rankings.includes(current.color);

  state.diceValues = [];
  state.selectedDieIndex = 0;
  state.pendingExtraTurn = false;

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

  const player = getCurrentPlayer(state);
  const movableColor = getMovableColor(state, player);

  if (state.twoDice) {
    const d1 = Array.isArray(forcedValue)
      ? Math.max(1, Math.min(6, Math.floor(forcedValue[0])))
      : forcedValue !== null
        ? Math.max(1, Math.min(6, Math.floor(forcedValue)))
        : Math.floor(Math.random() * 6) + 1;
    const d2 = Array.isArray(forcedValue) && forcedValue[1] !== undefined
      ? Math.max(1, Math.min(6, Math.floor(forcedValue[1])))
      : Math.floor(Math.random() * 6) + 1;

    state.diceValues = [d1, d2];
    state.selectedDieIndex = 0;
    state.diceValue = d1;
    state.pendingExtraTurn = d1 === 6 && d2 === 6;

    if (d1 === 6) player.sixesRolled += 1;
    if (d2 === 6) player.sixesRolled += 1;

    if (d1 === 6 && d2 === 6) {
      state.consecutiveSixes += 1;
    } else {
      state.consecutiveSixes = 0;
    }

    refreshTwoDiceSelection(state);

    if (state.legalMoves.length === 0) {
      const event = {
        type: 'no_moves',
        color: player.color,
        roll: d1,
        rolls: [d1, d2],
        message: `${player.name} tirou ${d1} e ${d2}, sem lances válidos.`,
      };
      state.lastEvent = event;
      appendLog(state, event.message, 'muted');
      advanceTurn(state, false);
      return { state, roll: d1, rolls: [d1, d2], skipped: true, reason: 'no_moves', legalMoves: [] };
    }

    state.phase = 'move';
    state.lastEvent = {
      type: 'rolled',
      color: player.color,
      roll: state.diceValue,
      rolls: [d1, d2],
      message: `${player.name} tirou ${d1} e ${d2}.`,
    };
    return { state, roll: state.diceValue, rolls: [d1, d2], skipped: false, reason: null, legalMoves: state.legalMoves };
  }

  const value =
    forcedValue !== null && !Array.isArray(forcedValue) && forcedValue >= 1 && forcedValue <= 6
      ? Math.floor(forcedValue)
      : Math.floor(Math.random() * 6) + 1;

  state.diceValue = value;
  state.diceValues = [value];

  if (value === 6) {
    state.consecutiveSixes += 1;
    player.sixesRolled += 1;
  } else {
    state.consecutiveSixes = 0;
  }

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

  const legalMoves = getLegalMoves(state, movableColor, value);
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
  const ownerPlayer = state.players.find((p) => p.color === token.color) || player;
  const roll = move.rollUsed ?? state.diceValue;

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

  let extraTurn = state.twoDice ? state.pendingExtraTurn : roll === 6;
  let capturedIds = [];
  let triggeredPowerUp = null;
  let finishedToken = move.finishes;

  if (move.destAbs !== null && !move.finishes) {
    const victims = findCapturableOpponents(state, token.color, move.destAbs);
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
        const boostAbs = toAbsTrackIndex(token.color, token.relPos);
        const boostVictims = findCapturableOpponents(state, token.color, boostAbs);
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
    ownerPlayer.finishedCount += 1;
    extraTurn = true;
  }

  const isHelpingMate = token.color !== player.color;
  const parts = [];
  if (move.exitsBase) parts.push(`${player.name} colocou uma peça${isHelpingMate ? ' do parceiro' : ''} em jogo`);
  else if (finishedToken) parts.push(`${player.name} levou uma peça${isHelpingMate ? ' do parceiro' : ''} à chegada!`);
  else parts.push(`${player.name} avançou ${roll} casas${isHelpingMate ? ' (parceiro)' : ''}`);

  if (capturedIds.length > 0) parts.push(`capturou ${capturedIds.length}!`);
  if (triggeredPowerUp) parts.push(`ativou ${triggeredPowerUp.label}!`);

  const message = parts.join(' · ');
  appendLog(
    state,
    message,
    finishedToken ? 'win' : capturedIds.length > 0 ? 'capture' : triggeredPowerUp ? 'power' : 'info'
  );

  // Checa conclusão individual
  let playerWon = false;
  if (ownerPlayer.finishedCount >= state.tokensPerPlayer && !state.rankings.includes(ownerPlayer.color)) {
    state.rankings.push(ownerPlayer.color);
    if (!state.teamsEnabled) {
      playerWon = true;
      appendLog(state, `${ownerPlayer.name} conquistou o ${state.rankings.length}º lugar!`, 'win');
    } else {
      appendLog(state, `${ownerPlayer.name} fechou suas peças e agora ajuda o parceiro!`, 'win');
    }
  }

  // Checa fim de partida
  let gameOver = false;
  if (state.teamsEnabled) {
    for (const teamId of Object.keys(TEAM_META)) {
      const members = TEAM_META[teamId].colors;
      const done = members.every((c) => {
        const mp = state.players.find((p) => p.color === c);
        return mp && mp.finishedCount >= state.tokensPerPlayer;
      });
      if (done) {
        state.winningTeam = teamId;
        const otherMembers = state.players.map((p) => p.color).filter((c) => !members.includes(c));
        state.rankings = [...members, ...otherMembers];
        state.phase = 'finished';
        state.legalMoves = [];
        state.diceValues = [];
        gameOver = true;
        playerWon = true;
        appendLog(state, `Equipe ${TEAM_META[teamId].name} venceu a partida!`, 'win');
        break;
      }
    }
  } else {
    const unfinishedPlayers = state.players.filter((p) => !state.rankings.includes(p.color));
    if (unfinishedPlayers.length <= 1) {
      for (const rem of unfinishedPlayers) {
        state.rankings.push(rem.color);
      }
      state.phase = 'finished';
      state.legalMoves = [];
      state.diceValues = [];
      gameOver = true;
    }
  }

  let consumedAllDice = true;
  if (!gameOver && state.twoDice) {
    state.diceValues.splice(state.selectedDieIndex, 1);
    if (extraTurn) state.pendingExtraTurn = true;
    if (state.diceValues.length > 0) {
      refreshTwoDiceSelection(state);
      if (state.legalMoves.length > 0) {
        consumedAllDice = false;
        state.phase = 'move';
      }
    }
  }

  if (!gameOver && consumedAllDice) {
    const grantExtra = state.twoDice ? state.pendingExtraTurn : extraTurn && !playerWon;
    advanceTurn(state, grantExtra);
  }

  const event = {
    type: finishedToken ? 'finish' : capturedIds.length > 0 ? 'capture' : triggeredPowerUp ? 'power' : 'move',
    color: token.color,
    actingColor: player.color,
    tokenId,
    fromRel: move.fromRel,
    toRel: token.relPos,
    path,
    capturedIds,
    triggeredPowerUp,
    extraTurn: consumedAllDice && (state.twoDice ? state.pendingExtraTurn : extraTurn && !playerWon) && !gameOver,
    remainingDice: [...state.diceValues],
    playerWon,
    winningTeam: state.winningTeam,
    gameOver,
    message,
  };
  state.lastEvent = event;
  return { state, event };
}

/**
 * Pontuação da Mini-Copa (Melhor de 3).
 * 1º = 4 pts, 2º = 2 pts, 3º = 1 pt, 4º = 0 pts (+1 pt bônus para maior capturador da rodada).
 */
export function scoreCupRound(gameState, currentStandings = {}) {
  const next = { ...currentStandings };
  const rankPoints = [4, 2, 1, 0];

  gameState.rankings.forEach((color, idx) => {
    if (!next[color]) {
      const p = gameState.players.find((x) => x.color === color);
      next[color] = { color, name: p?.name || color, points: 0, wins: 0, captures: 0 };
    }
    next[color].points += rankPoints[idx] ?? 0;
    if (idx === 0) next[color].wins += 1;
  });

  let topCap = 0;
  let topColor = null;
  for (const p of gameState.players) {
    if (!next[p.color]) {
      next[p.color] = { color: p.color, name: p.name, points: 0, wins: 0, captures: 0 };
    }
    next[p.color].captures += p.captures;
    if (p.captures > topCap) {
      topCap = p.captures;
      topColor = p.color;
    }
  }
  if (topColor && topCap > 0) {
    next[topColor].points += 1;
  }
  return next;
}
