import { randomInt } from 'node:crypto';
import { PokerTable } from '../engine/table.js';
import { CASH_STAKES, TRAINING_CONFIG } from '../engine/rules.js';
import { roundMoney } from '../engine/pots.js';
import { GameError } from './sessionManager.js';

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

  return {
    id: room.id,
    code: room.code,
    name: room.name,
    mode: t.mode,
    tableSize: t.tableSize,
    stakes,
    playerCount: room.fillWithAi ? activeTotal : activeHumans,
    humanCount: activeHumans,
    maxPlayers: t.seatCount,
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
  }

  _broadcastState(room) {
    for (const client of room.clients) {
      sendSseEvent(client.res, 'state', {
        gameState: room.table.getStateForPlayer(client.playerId)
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

  createRoom(params = {}) {
    const mode = String(params.mode || 'CASH').toUpperCase();
    if (!['CASH', 'TRAINING'].includes(mode)) {
      throw new GameError('INVALID_MODE', 'Salas LAN suportam apenas modos CASH ou TRAINING.', 400);
    }

    const tableSize = params.tableSize === 'HEADS_UP' ? 'HEADS_UP' : '6MAX';
    const stakeId = params.stakeId || 'LOW';
    const fillWithAi = params.fillWithAi !== undefined ? Boolean(params.fillWithAi) : true;
    const hostName = String(params.hostName || 'Host').trim() || 'Host';
    const name = String(params.name || `Mesa de ${hostName}`).trim();

    let buyIn = Number(params.buyIn);
    if (mode === 'CASH') {
      const stake = CASH_STAKES[stakeId];
      if (!stake) {
        throw new GameError('INVALID_STAKE', `Stake inválida: ${stakeId}`, 400);
      }
      if (Number.isNaN(buyIn)) buyIn = stake.maxBuyIn;
      buyIn = roundMoney(Math.max(stake.minBuyIn, Math.min(stake.maxBuyIn, buyIn)));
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
      table,
      clients: new Set()
    };

    if (fillWithAi) {
      table.startNewHand();
      this._advanceAiIfNeeded(room);
    }

    this.rooms.set(id, room);

    return {
      room: summarizeRoom(room),
      playerId: 'p_host_1',
      gameState: table.getStateForPlayer('p_host_1')
    };
  }

  joinRoom(idOrCode, params = {}) {
    const room = this._findRoom(idOrCode);
    const t = room.table;
    const playerName = String(params.playerName || 'Jogador').trim() || 'Jogador';

    // Procurar assento vazio primeiro, ou assento de IA se fillWithAi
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
      }
    } else {
      // Entra aguardando próxima mão
      targetSeat.status = 'FOLDED';
      targetSeat.holeCards = [];
    }

    this._broadcastRoomUpdate(room);
    this._broadcastState(room);

    return {
      room: summarizeRoom(room),
      playerId,
      gameState: t.getStateForPlayer(playerId)
    };
  }

  subscribeEvents(idOrCode, playerId, req, res) {
    const room = this._findRoom(idOrCode);
    const player = room.table.players.find((p) => p.id === playerId && p.isHuman);
    if (!player) {
      throw new GameError('PLAYER_NOT_FOUND', 'Jogador não encontrado nesta sala.', 404);
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });

    const client = { playerId, res };
    room.clients.add(client);

    sendSseEvent(res, 'room_update', { room: summarizeRoom(room) });
    sendSseEvent(res, 'state', {
      gameState: room.table.getStateForPlayer(playerId)
    });

    const pingTimer = setInterval(() => {
      sendSseEvent(res, 'ping', { ts: Date.now() });
    }, 15000);
    if (typeof pingTimer.unref === 'function') {
      pingTimer.unref();
    }

    req.on('close', () => {
      clearInterval(pingTimer);
      room.clients.delete(client);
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
    this._broadcastState(room);

    return {
      gameState: t.getStateForPlayer(playerId)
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

    // Ativar jogadores humanos que entraram no meio da mão anterior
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
    this._broadcastRoomUpdate(room);
    this._broadcastState(room);

    return {
      gameState: t.getStateForPlayer(playerId)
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
