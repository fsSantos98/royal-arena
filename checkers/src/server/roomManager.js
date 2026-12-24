/**
 * Royal Checkers Arena — LAN Multiplayer Rooms & Real-Time SSE
 */

import crypto from 'node:crypto';
import os from 'node:os';
import { createInitialState, normalizeVariant } from '../engine/board.js';
import { applyMove } from '../engine/rules.js';
import { parseTimeControl, sendSseEvent } from './gameManager.js';

const rooms = new Map();

function makeError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  const code = `DAM-${suffix}`;
  return rooms.has(code) ? generateRoomCode() : code;
}

export function getNetworkInfo(port = 3002) {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  const primaryIp = ips[0] || '127.0.0.1';
  const urls = [`http://localhost:${port}`, ...ips.map((ip) => `http://${ip}:${port}`)];
  return {
    port,
    primaryIp,
    ips,
    urls,
    gatewayUrls: urls.map((u) => `${u}/checkers/`),
  };
}

function buildPublicRoomInfo(room) {
  return {
    code: room.code,
    variant: room.variant,
    timeControl: room.timeControl,
    status: room.status,
    players: {
      w: room.players.w
        ? { name: room.players.w.name, connected: room.players.w.connected, rematchRequested: room.players.w.rematch }
        : null,
      b: room.players.b
        ? { name: room.players.b.name, connected: room.players.b.connected, rematchRequested: room.players.b.rematch }
        : null,
    },
    clocks: {
      enabled: room.clocks.enabled,
      wMs: Math.round(room.clocks.wMs),
      bMs: Math.round(room.clocks.bMs),
      incMs: room.clocks.incMs,
      active: room.status === 'PLAYING' ? room.state.turn : null,
    },
    state: room.state,
    createdAt: room.createdAt,
  };
}

function broadcastRoom(room, event, extra = {}) {
  const payload = {
    room: buildPublicRoomInfo(room),
    ...extra,
  };
  for (const slot of Object.values(room.players)) {
    if (!slot) continue;
    for (const res of slot.streams) {
      sendSseEvent(res, event, payload);
    }
  }
}

function findPlayerByToken(room, token) {
  if (!token) return null;
  if (room.players.w && room.players.w.token === token) return { color: 'w', slot: room.players.w };
  if (room.players.b && room.players.b.token === token) return { color: 'b', slot: room.players.b };
  return null;
}

function syncRoomClock(room) {
  if (!room.clocks.enabled || room.status !== 'PLAYING' || room.state.status !== 'IN_PROGRESS') return false;
  const now = Date.now();
  const elapsed = now - room.clocks.lastTickAt;
  room.clocks.lastTickAt = now;
  if (room.state.ply === 0) return false;

  if (room.state.turn === 'w') {
    room.clocks.wMs = Math.max(0, room.clocks.wMs - elapsed);
    if (room.clocks.wMs === 0) {
      endRoomGame(room, 'b', 'TIMEOUT');
      return true;
    }
  } else {
    room.clocks.bMs = Math.max(0, room.clocks.bMs - elapsed);
    if (room.clocks.bMs === 0) {
      endRoomGame(room, 'w', 'TIMEOUT');
      return true;
    }
  }
  return false;
}

function endRoomGame(room, winner, termination) {
  room.status = 'FINISHED';
  if (room.clockInterval) {
    clearInterval(room.clockInterval);
    room.clockInterval = null;
  }
  if (room.state.status !== 'FINISHED') {
    room.state = {
      ...room.state,
      status: 'FINISHED',
      winner,
      termination,
      legalMoves: [],
    };
  }
  broadcastRoom(room, 'game_over', {
    winner: room.state.winner,
    termination: room.state.termination,
    state: room.state,
  });
}

export function listRooms() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.status === 'WAITING' || room.status === 'PLAYING') {
      list.push(buildPublicRoomInfo(room));
    }
  }
  return { rooms: list };
}

export function createRoom(body = {}) {
  const hostName = String(body.hostName || 'Anfitrião').trim().slice(0, 24) || 'Anfitrião';
  const variant = normalizeVariant(body.variant || 'BRAZILIAN');
  const tc = parseTimeControl(body.timeControl || '10+5');
  let hostColor = String(body.hostColor || 'w').toLowerCase();
  if (hostColor === 'random') hostColor = Math.random() < 0.5 ? 'w' : 'b';
  if (hostColor !== 'w' && hostColor !== 'b') {
    throw makeError(400, 'INVALID_COLOR', "Cor inválida. Escolha 'w', 'b' ou 'random'.");
  }

  const code = generateRoomCode();
  const playerToken = crypto.randomBytes(12).toString('hex');

  const room = {
    code,
    variant,
    timeControl: tc.key,
    status: 'WAITING',
    state: createInitialState(variant),
    clocks: {
      enabled: tc.enabled,
      initialMs: tc.initialMs,
      wMs: tc.initialMs,
      bMs: tc.initialMs,
      incMs: tc.incrementMs,
      lastTickAt: Date.now(),
    },
    players: {
      w: null,
      b: null,
    },
    clockInterval: null,
    createdAt: new Date().toISOString(),
  };

  room.players[hostColor] = {
    name: hostName,
    token: playerToken,
    connected: true,
    rematch: false,
    streams: new Set(),
  };

  rooms.set(code, room);

  return {
    room: buildPublicRoomInfo(room),
    assignedColor: hostColor,
    playerToken,
  };
}

export function joinRoom(code, body = {}) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) {
    throw makeError(404, 'ROOM_NOT_FOUND', 'Sala LAN não encontrada.');
  }
  const openColor = !room.players.w ? 'w' : !room.players.b ? 'b' : null;
  if (!openColor) {
    throw makeError(409, 'ROOM_FULL', 'Esta sala já está lotada.');
  }

  const guestName = String(body.guestName || 'Convidado').trim().slice(0, 24) || 'Convidado';
  const playerToken = crypto.randomBytes(12).toString('hex');

  room.players[openColor] = {
    name: guestName,
    token: playerToken,
    connected: true,
    rematch: false,
    streams: new Set(),
  };

  room.status = 'PLAYING';
  room.clocks.lastTickAt = Date.now();
  broadcastRoom(room, 'room_update', { joinedColor: openColor, guestName });

  return {
    room: buildPublicRoomInfo(room),
    assignedColor: openColor,
    playerToken,
  };
}

export function attachRoomStream(code, token, res) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Sala não encontrada.' } }));
    return;
  }
  const player = findPlayerByToken(room, token);
  if (!player) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: { code: 'INVALID_PLAYER_TOKEN', message: 'Token de jogador inválido.' } }));
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  player.slot.connected = true;
  player.slot.streams.add(res);

  sendSseEvent(res, 'snapshot', {
    room: buildPublicRoomInfo(room),
    assignedColor: player.color,
  });

  if (!room.clockInterval && room.status === 'PLAYING') {
    room.clockInterval = setInterval(() => {
      if (room.status !== 'PLAYING') return;
      const timedOut = syncRoomClock(room);
      if (!timedOut) {
        broadcastRoom(room, 'clock', {
          wMs: Math.round(room.clocks.wMs),
          bMs: Math.round(room.clocks.bMs),
          active: room.state.turn,
        });
      }
    }, 5000);
    room.clockInterval.unref();
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15_000);
  heartbeat.unref();

  res.on('close', () => {
    clearInterval(heartbeat);
    player.slot.streams.delete(res);
    if (player.slot.streams.size === 0) {
      player.slot.connected = false;
    }
  });
}

export function makeRoomMove(code, body = {}) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) {
    throw makeError(404, 'ROOM_NOT_FOUND', 'Sala LAN não encontrada.');
  }
  const player = findPlayerByToken(room, body.playerToken);
  if (!player) {
    throw makeError(403, 'INVALID_PLAYER_TOKEN', 'Token de jogador inválido.');
  }
  if (room.status !== 'PLAYING' || room.state.status !== 'IN_PROGRESS') {
    throw makeError(400, 'ROOM_NOT_PLAYING', 'A partida na sala não está em andamento.');
  }
  if (room.state.turn !== player.color) {
    throw makeError(400, 'NOT_YOUR_TURN', 'Não é a sua vez de jogar.');
  }

  const timedOut = syncRoomClock(room);
  if (timedOut) {
    return { room: buildPublicRoomInfo(room), gameOver: true };
  }

  const moveInput = body.notation ? body.notation : { from: body.from, to: body.to, path: body.path };
  const nextState = applyMove(room.state, moveInput);

  if (room.clocks.enabled) {
    if (player.color === 'w') room.clocks.wMs += room.clocks.incMs;
    else room.clocks.bMs += room.clocks.incMs;
    room.clocks.lastTickAt = Date.now();
  }

  room.state = nextState;
  broadcastRoom(room, 'move', {
    move: nextState.lastMove,
    state: room.state,
  });

  if (room.state.status === 'FINISHED') {
    endRoomGame(room, room.state.winner, room.state.termination);
  }

  return {
    moveApplied: nextState.lastMove,
    room: buildPublicRoomInfo(room),
  };
}

export function requestRematch(code, body = {}) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) {
    throw makeError(404, 'ROOM_NOT_FOUND', 'Sala LAN não encontrada.');
  }
  const player = findPlayerByToken(room, body.playerToken);
  if (!player) {
    throw makeError(403, 'INVALID_PLAYER_TOKEN', 'Token de jogador inválido.');
  }

  player.slot.rematch = true;
  const bothReady = room.players.w?.rematch && room.players.b?.rematch;

  if (bothReady) {
    const oldW = room.players.w;
    const oldB = room.players.b;
    oldW.rematch = false;
    oldB.rematch = false;
    room.players.w = oldB;
    room.players.b = oldW;
    room.status = 'PLAYING';
    room.state = createInitialState(room.variant);
    room.clocks.wMs = room.clocks.initialMs;
    room.clocks.bMs = room.clocks.initialMs;
    room.clocks.lastTickAt = Date.now();
    broadcastRoom(room, 'room_update', { rematchStarted: true });
    return { rematchStarted: true, room: buildPublicRoomInfo(room) };
  }

  broadcastRoom(room, 'rematch_requested', { byColor: player.color });
  return { rematchStarted: false, room: buildPublicRoomInfo(room) };
}

export function resignRoom(code, body = {}) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) {
    throw makeError(404, 'ROOM_NOT_FOUND', 'Sala LAN não encontrada.');
  }
  const player = findPlayerByToken(room, body.playerToken);
  if (!player) {
    throw makeError(403, 'INVALID_PLAYER_TOKEN', 'Token de jogador inválido.');
  }
  if (room.status === 'PLAYING' && room.state.status === 'IN_PROGRESS') {
    const winner = player.color === 'w' ? 'b' : 'w';
    endRoomGame(room, winner, 'RESIGNATION');
  }
  return { room: buildPublicRoomInfo(room) };
}

export function leaveRoom(code, body = {}) {
  const roomCode = String(code || '').toUpperCase();
  const room = rooms.get(roomCode);
  if (!room) {
    throw makeError(404, 'ROOM_NOT_FOUND', 'Sala LAN não encontrada.');
  }
  const player = findPlayerByToken(room, body.playerToken);
  if (!player) {
    throw makeError(403, 'INVALID_PLAYER_TOKEN', 'Token de jogador inválido.');
  }

  if (room.status === 'PLAYING' && room.state.status === 'IN_PROGRESS') {
    const winner = player.color === 'w' ? 'b' : 'w';
    endRoomGame(room, winner, 'RESIGNATION');
  }

  broadcastRoom(room, 'player_left', { leftColor: player.color, name: player.slot.name });
  for (const res of player.slot.streams) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  room.players[player.color] = null;

  if (!room.players.w && !room.players.b) {
    if (room.clockInterval) clearInterval(room.clockInterval);
    rooms.delete(roomCode);
  } else if (room.status === 'WAITING') {
    room.status = 'CLOSED';
  }

  return { left: true, code: roomCode };
}
