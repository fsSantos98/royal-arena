import { randomInt } from 'node:crypto';
import { PokerTable } from '../engine/table.js';
import { CASH_STAKES, TOURNAMENT_TYPES, TRAINING_CONFIG } from '../engine/rules.js';
import { roundMoney } from '../engine/pots.js';
import { GameError } from './sessionManager.js';
import { defaultSocialHub } from '../../../arena/socialHub.js';

function sendSseEvent(res, eventName, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

function summarizeRoom(room) {
  const t = room.table;
  const activeHumans = t.players.filter((p) => p.isHuman && !p.isEmptySeat).length;
  const activeTotal = t.players.filter((p) => !p.isEmptySeat && p.status !== 'ELIMINATED').length;
  const stakes =
    t.mode === 'CASH' && t.stake ? `${t.stake.sb}/${t.stake.bb}` : `${t.smallBlind}/${t.bigBlind}`;
  let spectators = 0;
  for (const c of room.clients) {
    if (c.spectator) spectators++;
  }

  return {
    id: room.id,
    code: room.code,
    name: room.name,
    mode: t.mode,
    roomMode: t.mode,
    tableSize: t.tableSize,
    stakes,
    shotClockSec: room.shotClockSec,
    turnDeadlineAt: room.turnDeadlineAt || null,
    playerCount: room.fillWithAi ? activeTotal : activeHumans,
    humanCount: activeHumans,
    maxPlayers: t.seatCount,
    spectators,
    status: t.phase === 'WAITING' ? 'WAITING' : 'IN_PROGRESS'
  };
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
  }

  _findRoom(idOrCode) {
    if (!idOrCode) {
      throw new GameError('ROOM_NOT_FOUND', 'Sala não encontrada.', 404);
    }
    if (this.rooms.has(idOrCode)) {
      return this.rooms.get(idOrCode);
    }
    const upper = String(idOrCode).toUpperCase();
    for (const room of this.rooms.values()) {
      if (room.code.toUpperCase() === upper) {
        return room;
      }
    }
    throw new GameError('ROOM_NOT_FOUND', `Sala não encontrada: ${idOrCode}`, 404);
  }

  _clearShotClock(room) {
    if (room.shotClockTimer) {
      clearTimeout(room.shotClockTimer);
      room.shotClockTimer = null;
    }
    room.turnDeadlineAt = null;
  }

  _armShotClock(room) {
    this._clearShotClock(room);
    if (!room.shotClockSec || room.shotClockSec <= 0) return;
    const t = room.table;
    if (!['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(t.phase)) return;
    const active = t.players[t.activeSeat];
    if (!active || !active.isHuman || active.isEmptySeat) return;

    const ms = room.shotClockSec * 1000;
    room.turnDeadlineAt = Date.now() + ms;
    room.shotClockTimer = setTimeout(() => {
      room.shotClockTimer = null;
      room.turnDeadlineAt = null;
      if (!this.rooms.has(room.id)) return;
      const cur = room.table.players[room.table.activeSeat];
      if (!cur || !cur.isHuman || !['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(room.table.phase)) return;
      try {
        const st = room.table.getStateForPlayer(cur.id);
        const canCheck = Array.isArray(st.validActions) && st.validActions.some((a) => a.type === 'CHECK');
        room.table.applyAction(cur.seat, canCheck ? 'CHECK' : 'FOLD');
        this._advanceAiIfNeeded(room);
        this._armShotClock(room);
        this._broadcastRoomUpdate(room);
        this._broadcastState(room);
      } catch {
        // Ignore race with manual action
      }
    }, ms);
    if (typeof room.shotClockTimer.unref === 'function') room.shotClockTimer.unref();
  }

  _advanceAiIfNeeded(room) {
    const t = room.table;
    let guard = 0;
    while (
      ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(t.phase) &&
      (t.pendingAiTurn || t.pendingStreetAdvance) &&
      guard < 80
    ) {
      t.stepAi();
      guard++;
    }
    this._checkHandEndRivalry(room);
  }

  _checkHandEndRivalry(room) {
    const t = room.table;
    if (!['SHOWDOWN', 'HAND_COMPLETE'].includes(t.phase)) return;
    if (room.lastRecordedHandNumber === t.handNumber) return;
    room.lastRecordedHandNumber = t.handNumber;

    const humans = t.players.filter((p) => p.isHuman && !p.isEmptySeat);
    if (humans.length !== 2) return;
    const winners = Array.isArray(t.lastWinners) ? t.lastWinners : [];
    const winnerSeat = winners.length === 1 ? t.players.find((p) => p.id === winners[0].playerId) : null;
    const winnerName = winnerSeat?.isHuman ? winnerSeat.name : 'DRAW';
    defaultSocialHub.recordRivalryMatch({
      playerA: humans[0].name,
      playerB: humans[1].name,
      winner: winnerName,
      game: 'POKER',
      scoreText: `Mão #${t.handNumber}`,
    });
  }

  _buildStateWithClock(room, playerId) {
    const base = room.table.getStateForPlayer(playerId);
    base.shotClockSec = room.shotClockSec;
    base.turnDeadlineAt = room.turnDeadlineAt || null;
    return base;
  }

  _broadcastState(room) {
    for (const client of room.clients) {
      sendSseEvent(client.res, 'state', {
        gameState: this._buildStateWithClock(room, client.spectator ? '__spectator__' : client.playerId)
      });
    }
  }

  _broadcastRoomUpdate(room) {
    const summary = summarizeRoom(room);
    for (const client of room.clients) {
      sendSseEvent(client.res, 'room_update', { room: summary });
    }
  }

  listRooms() {
    return Array.from(this.rooms.values()).map(summarizeRoom);
  }

  listPublicHubRooms() {
    return Array.from(this.rooms.values()).map((room) => {
      const s = summarizeRoom(room);
      const modeLabel = s.mode === 'TOURNAMENT' ? 'Sit & Go' : s.mode === 'TRAINING' ? 'Treino' : `Cash ${s.stakes}`;
      return {
        code: s.code,
        name: s.name,
        mode: `${modeLabel} · ${s.tableSize}`,
        status: s.status,
        players: s.humanCount,
        maxPlayers: s.maxPlayers,
        spectators: s.spectators,
        joinPath: `/poker/?sala=${encodeURIComponent(s.code)}`,
        watchPath: `/poker/?sala=${encodeURIComponent(s.code)}&watch=1`,
        createdAt: room.createdAt,
      };
    });
  }

  createRoom(params = {}) {
    const mode = String(params.mode || params.roomMode || 'CASH').toUpperCase();
    if (!['CASH', 'TRAINING', 'TOURNAMENT'].includes(mode)) {
      throw new GameError('INVALID_MODE', 'Salas suportam modos CASH, TRAINING ou TOURNAMENT (Sit & Go).', 400);
    }

    const tableSize = params.tableSize === 'HEADS_UP' ? 'HEADS_UP' : '6MAX';
    const stakeId = params.stakeId || params.stakeLevel || 'LOW';
    const fillWithAi = params.fillWithAi !== undefined ? Boolean(params.fillWithAi) : true;
    const hostName = String(params.hostName || 'Host').trim() || 'Host';
    const name = String(params.name || `Mesa de ${hostName}`).trim();
    const rawClock = Number(params.shotClockSec || 0);
    const shotClockSec = [0, 15, 30, 45, 60].includes(rawClock) ? rawClock : 0;

    let buyIn = Number(params.buyIn ?? params.hostBuyIn);
    if (mode === 'CASH') {
      const stake = CASH_STAKES[stakeId];
      if (!stake) {
        throw new GameError('INVALID_STAKE', `Stake inválida: ${stakeId}`, 400);
      }
      if (Number.isNaN(buyIn)) buyIn = stake.maxBuyIn;
      buyIn = roundMoney(Math.max(stake.minBuyIn, Math.min(stake.maxBuyIn, buyIn)));
    } else if (mode === 'TOURNAMENT') {
      buyIn = TOURNAMENT_TYPES?.SNG_6MAX?.startingStack || 1500;
    } else {
      buyIn = TRAINING_CONFIG.startingStack;
    }

    const id = `room_${Date.now().toString(36)}_${randomInt(100, 999)}`;
    const code = `PKR-${randomInt(100, 999)}`;

    const table = new PokerTable({
      sessionId: id,
      mode,
      tableSize,
      stakeId,
      buyIn,
      coachEnabled: false,
      opponentProfile: 'MIXED',
      isLan: true,
      hostName,
      fillWithAi
    });

    const room = {
      id,
      code,
      name,
      fillWithAi,
      shotClockSec,
      turnDeadlineAt: null,
      shotClockTimer: null,
      lastRecordedHandNumber: 0,
      createdAt: new Date().toISOString(),
      table,
      clients: new Set()
    };

    if (fillWithAi) {
      table.startNewHand();
      this._advanceAiIfNeeded(room);
      this._armShotClock(room);
    }

    this.rooms.set(id, room);

    return {
      room: summarizeRoom(room),
      playerId: 'p_host_1',
      gameState: this._buildStateWithClock(room, 'p_host_1')
    };
  }

  joinRoom(idOrCode, params = {}) {
    const room = this._findRoom(idOrCode);
    const t = room.table;

    // Reconexão automática com playerId existente
    if (params.playerId) {
      const existing = t.players.find((p) => p.id === params.playerId && p.isHuman && !p.isEmptySeat);
      if (existing) {
        return {
          room: summarizeRoom(room),
          playerId: existing.id,
          reconnected: true,
          gameState: this._buildStateWithClock(room, existing.id)
        };
      }
    }

    const playerName = String(params.playerName || 'Jogador').trim() || 'Jogador';

    let targetSeat = t.players.find((p) => p.isEmptySeat);
    if (!targetSeat && room.fillWithAi) {
      targetSeat = t.players.find((p) => !p.isHuman);
    }
    if (!targetSeat) {
      throw new GameError('ROOM_FULL', 'Não há assentos disponíveis nesta sala.', 409);
    }

    let buyIn = Number(params.buyIn);
    if (t.mode === 'CASH' && t.stake) {
      if (Number.isNaN(buyIn)) buyIn = t.stake.maxBuyIn;
      buyIn = roundMoney(Math.max(t.stake.minBuyIn, Math.min(t.stake.maxBuyIn, buyIn)));
    } else if (t.mode === 'TOURNAMENT') {
      buyIn = TOURNAMENT_CONFIG?.startingStack || 1500;
    } else {
      buyIn = TRAINING_CONFIG.startingStack;
    }

    const playerId = `p_${randomInt(1000, 9999)}_${targetSeat.seat}`;
    targetSeat.id = playerId;
    targetSeat.name = playerName;
    targetSeat.isHuman = true;
    targetSeat.profile = 'HUMAN';
    targetSeat.isEmptySeat = false;
    targetSeat.stack = buyIn;

    if (t.phase === 'WAITING') {
      targetSeat.status = 'ACTIVE';
      if (t._getNonEliminatedSeats().length >= 2) {
        t.startNewHand();
        this._advanceAiIfNeeded(room);
        this._armShotClock(room);
      }
    } else {
      targetSeat.status = 'FOLDED';
      targetSeat.holeCards = [];
    }

    this._broadcastRoomUpdate(room);
    this._broadcastState(room);

    return {
      room: summarizeRoom(room),
      playerId,
      gameState: this._buildStateWithClock(room, playerId)
    };
  }

  rebuyRoom(idOrCode, { playerId, amount } = {}) {
    const room = this._findRoom(idOrCode);
    const t = room.table;
    if (t.mode === 'TOURNAMENT') {
      throw new GameError('REBUY_NOT_ALLOWED', 'Rebuy não é permitido em Torneio Sit & Go.', 400);
    }
    const player = t.players.find((p) => p.id === playerId && p.isHuman);
    if (!player) {
      throw new GameError('PLAYER_NOT_FOUND', 'Jogador não encontrado nesta sala.', 404);
    }
    if (!['WAITING', 'SHOWDOWN', 'HAND_COMPLETE'].includes(t.phase) && player.status !== 'ELIMINATED' && player.status !== 'FOLDED') {
      throw new GameError('REBUY_WAIT_HAND', 'Faça rebuy entre mãos ou após dar Fold.', 409);
    }
    const defaultAdd = t.stake ? t.stake.maxBuyIn : 1000;
    const add = roundMoney(Math.max(10, Math.min(defaultAdd * 2, Number(amount) || defaultAdd)));
    player.stack = roundMoney(player.stack + add);
    if (player.status === 'ELIMINATED') player.status = 'ACTIVE';

    this._broadcastRoomUpdate(room);
    this._broadcastState(room);
    return {
      room: summarizeRoom(room),
      gameState: this._buildStateWithClock(room, playerId)
    };
  }

  subscribeEvents(idOrCode, playerId, req, res, { spectator = false } = {}) {
    const room = this._findRoom(idOrCode);
    const isSpec = Boolean(spectator) || !playerId || playerId === '__spectator__';
    if (!isSpec) {
      const player = room.table.players.find((p) => p.id === playerId && p.isHuman);
      if (!player) {
        throw new GameError('PLAYER_NOT_FOUND', 'Jogador não encontrado nesta sala.', 404);
      }
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });

    const client = { playerId: isSpec ? '__spectator__' : playerId, spectator: isSpec, res };
    room.clients.add(client);

    sendSseEvent(res, 'room_update', { room: summarizeRoom(room) });
    sendSseEvent(res, 'state', {
      gameState: this._buildStateWithClock(room, client.playerId)
    });
    if (isSpec) this._broadcastRoomUpdate(room);

    const pingTimer = setInterval(() => {
      sendSseEvent(res, 'ping', { ts: Date.now() });
    }, 15000);
    if (typeof pingTimer.unref === 'function') {
      pingTimer.unref();
    }

    req.on('close', () => {
      clearInterval(pingTimer);
      room.clients.delete(client);
      if (isSpec) this._broadcastRoomUpdate(room);
    });
  }

  handleAction(idOrCode, { playerId, action, amount }) {
    const room = this._findRoom(idOrCode);
    const t = room.table;
    const player = t.players.find((p) => p.id === playerId && p.isHuman);
    if (!player) {
      throw new GameError('PLAYER_NOT_FOUND', 'Jogador não encontrado nesta sala.', 404);
    }
    if (t.activeSeat !== player.seat) {
      throw new GameError('NOT_YOUR_TURN', 'Não é a sua vez de agir.', 409);
    }

    try {
      t.applyAction(player.seat, action, amount);
    } catch (err) {
      throw new GameError('INVALID_ACTION', err.message, 400);
    }

    this._advanceAiIfNeeded(room);
    this._armShotClock(room);
    this._broadcastRoomUpdate(room);
    this._broadcastState(room);

    return {
      gameState: this._buildStateWithClock(room, playerId)
    };
  }

  nextHand(idOrCode, { playerId }) {
    const room = this._findRoom(idOrCode);
    const t = room.table;
    const player = t.players.find((p) => p.id === playerId && p.isHuman);
    if (!player) {
      throw new GameError('PLAYER_NOT_FOUND', 'Jogador não encontrado nesta sala.', 404);
    }
    if (!['WAITING', 'SHOWDOWN', 'HAND_COMPLETE'].includes(t.phase)) {
      throw new GameError('HAND_IN_PROGRESS', 'A mão atual ainda está em andamento.', 409);
    }

    for (const p of t.players) {
      if (p.isHuman && !p.isEmptySeat && p.stack > 0 && p.status === 'FOLDED') {
        p.status = 'ACTIVE';
      }
    }

    try {
      t.startNewHand();
    } catch (err) {
      throw new GameError('CANNOT_START_HAND', err.message, 400);
    }

    this._advanceAiIfNeeded(room);
    this._armShotClock(room);
    this._broadcastRoomUpdate(room);
    this._broadcastState(room);

    return {
      gameState: this._buildStateWithClock(room, playerId)
    };
  }

  leaveRoom(idOrCode, { playerId }) {
    const room = this._findRoom(idOrCode);
    const t = room.table;
    const player = t.players.find((p) => p.id === playerId && p.isHuman);
    if (!player) {
      throw new GameError('PLAYER_NOT_FOUND', 'Jogador não encontrado nesta sala.', 404);
    }

    for (const client of Array.from(room.clients)) {
      if (client.playerId === playerId) {
        if (!client.res.writableEnded) {
          client.res.end();
        }
        room.clients.delete(client);
      }
    }

    if (room.fillWithAi) {
      player.id = `ai_${player.seat}`;
      player.name = `Bot ${player.seat}`;
      player.isHuman = false;
      player.profile = 'GRANDMASTER_GTO';
      player.isEmptySeat = false;
    } else {
      player.id = `empty_${player.seat}`;
      player.name = `Assento ${player.seat + 1}`;
      player.isHuman = false;
      player.profile = 'EMPTY';
      player.isEmptySeat = true;
      player.status = 'ELIMINATED';
      player.stack = 0;
    }

    const remainingHumans = t.players.filter((p) => p.isHuman && !p.isEmptySeat).length;
    if (remainingHumans === 0) {
      this._clearShotClock(room);
      for (const client of room.clients) {
        if (!client.res.writableEnded) client.res.end();
      }
      room.clients.clear();
      this.rooms.delete(room.id);
      return { ok: true };
    }

    this._broadcastRoomUpdate(room);
    this._broadcastState(room);
    return { ok: true };
  }
}

export const defaultRoomManager = new RoomManager();
defaultSocialHub.registerRoomProvider('POKER', () => defaultRoomManager.listPublicHubRooms());
