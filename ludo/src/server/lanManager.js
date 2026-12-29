/**
 * Royal Ludo Arena — Gerenciador de Salas Multiplayer LAN (Wi-Fi) com SSE em tempo real.
 * Totalmente autoritativo no servidor usando o mesmo motor puro em ../engine/rules.js.
 */

import os from 'node:os';
import crypto from 'node:crypto';
import {
  COLORS,
  COLOR_META,
} from '../engine/boardCoords.js';
import {
  MODES,
  createGameState,
  getCurrentPlayer,
  rollDice,
  selectDie,
  applyMove,
} from '../engine/rules.js';
import { chooseAiMove } from '../engine/ai.js';
import { defaultSocialHub } from '../../../arena/socialHub.js';

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

export function getNetworkInfo(port = Number(process.env.PORT || 3000)) {
  const addresses = [];
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    for (const net of ifaces || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  const primaryIp = addresses[0] || 'localhost';
  return {
    port,
    addresses,
    primaryUrl: `http://${primaryIp}:${port}/ludo/`,
    urls: addresses.length > 0
      ? addresses.map((ip) => `http://${ip}:${port}/ludo/`)
      : [`http://localhost:${port}/ludo/`],
  };
}

function generateRoomCode() {
  const digits = crypto.randomInt(1000, 9999);
  return `LUDO-${digits}`;
}

export class LudoLanManager {
  constructor() {
    this.rooms = new Map();
  }

  _sanitizeRoom(room) {
    return {
      code: room.code,
      status: room.status, // 'lobby' | 'playing' | 'finished'
      mode: room.mode,
      options: room.options,
      seriesWins: { ...(room.seriesWins || {}) },
      spectators: room.spectators ? room.spectators.size : 0,
      seats: room.seats.map((s) => ({
        color: s.color,
        name: s.name,
        type: s.type,
        difficulty: s.difficulty,
        connected: Boolean(s.token),
        isHost: Boolean(s.isHost),
      })),
      state: room.state,
      lastEvent: room.lastEvent,
      updatedAt: room.updatedAt,
    };
  }

  _recordFinishIfNeeded(room, event) {
    if (!event?.gameOver || !room.state) return;
    room.status = 'finished';
    const winnerColor = room.state.winner;
    const winnerPlayer = room.state.players.find((p) => p.color === winnerColor);
    if (winnerPlayer) {
      room.seriesWins[winnerPlayer.name] = (room.seriesWins[winnerPlayer.name] || 0) + 1;
    }
    const humans = room.seats.filter((s) => s.type === 'human' && s.token);
    if (humans.length >= 2 && winnerPlayer) {
      const winnerHuman = humans.find((h) => h.color === winnerColor);
      const otherHuman = humans.find((h) => h.color !== winnerColor);
      if (winnerHuman && otherHuman) {
        defaultSocialHub.recordRivalryMatch({
          playerA: winnerHuman.name,
          playerB: otherHuman.name,
          winner: winnerHuman.name,
          game: 'LUDO',
          scoreText: MODES[room.mode]?.name || 'Ludo',
        });
      }
    }
  }

  _broadcast(room, eventName = 'state') {
    room.updatedAt = new Date().toISOString();
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(this._sanitizeRoom(room))}\n\n`;
    for (const client of [...room.clients]) {
      try {
        client.write(payload);
      } catch {
        room.clients.delete(client);
      }
    }
  }

  _scheduleBotTurn(room) {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (!room.state || room.state.phase === 'finished') return;
    const active = getCurrentPlayer(room.state);
    if (!active || active.type !== 'bot') return;

    room.botTimer = setTimeout(() => {
      if (!room.state || room.state.phase === 'finished') return;
      const cur = getCurrentPlayer(room.state);
      if (!cur || cur.type !== 'bot') return;
      try {
        if (room.state.phase === 'roll') {
          const res = rollDice(room.state);
          room.lastEvent = { kind: 'roll', roll: res.roll, rolls: res.rolls || [res.roll], skipped: res.skipped, reason: res.reason, color: cur.color };
          this._broadcast(room);
          this._scheduleBotTurn(room);
        } else if (room.state.phase === 'move') {
          const move = chooseAiMove(room.state, cur.difficulty);
          if (move) {
            const { event } = applyMove(room.state, move.tokenId);
            room.lastEvent = { kind: 'move', ...event };
            if (event.gameOver) room.status = 'finished';
            this._broadcast(room);
            this._scheduleBotTurn(room);
          }
        }
      } catch {
        // Ignore transient invalid state
      }
    }, 680);
  }

  cleanupStaleRooms(maxAgeMs = 2 * 60 * 60 * 1000) {
    const cutoff = Date.now() - maxAgeMs;
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      const lastTs = Date.parse(room.updatedAt || 0);
      if (room.clients.size === 0 && lastTs < cutoff) {
        if (room.botTimer) clearTimeout(room.botTimer);
        this.rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }

  createRoom({ hostName = 'Anfitrião', mode = 'classic', options = {} } = {}) {
    this.cleanupStaleRooms();
    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();

    const modeKey = MODES[mode] ? mode : 'classic';
    const hostToken = crypto.randomBytes(12).toString('hex');
    const cleanName = String(hostName || 'Anfitrião').trim().slice(0, 18) || 'Anfitrião';

    const room = {
      code,
      status: 'lobby',
      mode: modeKey,
      options: {
        exitOnOneOrSix: Boolean(options.exitOnOneOrSix),
        strictBlockade: Boolean(options.strictBlockade),
        twoDice: Boolean(options.twoDice),
      },
      seats: [
        { color: 'red', name: cleanName, type: 'human', difficulty: 'strategist', token: hostToken, isHost: true },
      ],
      seriesWins: {},
      state: null,
      lastEvent: null,
      clients: new Set(),
      spectators: new Set(),
      botTimer: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.rooms.set(code, room);
    return { room: this._sanitizeRoom(room), playerToken: hostToken, color: 'red' };
  }

  joinRoom(code, { playerName = 'Convidado', playerToken: existingToken = '' } = {}) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room) return { ok: false, error: 'Sala não encontrada.' };

    if (existingToken) {
      const existingSeat = room.seats.find((s) => s.token === existingToken);
      if (existingSeat) {
        return {
          ok: true,
          reconnected: true,
          room: this._sanitizeRoom(room),
          playerToken: existingToken,
          color: existingSeat.color,
        };
      }
    }

    if (room.status !== 'lobby') return { ok: false, error: 'Esta partida já começou.' };
    if (room.seats.length >= 4) return { ok: false, error: 'A sala já está cheia (4 jogadores).' };

    const used = new Set(room.seats.map((s) => s.color));
    const nextColor = COLORS.find((c) => !used.has(c));
    const playerToken = crypto.randomBytes(12).toString('hex');
    const cleanName = String(playerName || COLOR_META[nextColor].name).trim().slice(0, 18) || COLOR_META[nextColor].name;

    room.seats.push({
      color: nextColor,
      name: cleanName,
      type: 'human',
      difficulty: 'strategist',
      token: playerToken,
      isHost: false,
    });
    this._broadcast(room);
    return { ok: true, room: this._sanitizeRoom(room), playerToken, color: nextColor };
  }

  swapSeat(code, playerToken, targetColor) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room) return { ok: false, error: 'Sala não encontrada.' };
    if (room.status !== 'lobby') return { ok: false, error: 'Troca de cor/dupla só no lobby antes de iniciar.' };
    if (!COLORS.includes(targetColor)) return { ok: false, error: 'Cor inválida.' };
    const seat = room.seats.find((s) => s.token === playerToken);
    if (!seat) return { ok: false, error: 'Jogador não autorizado.' };
    if (seat.color === targetColor) return { ok: true, color: seat.color, room: this._sanitizeRoom(room) };

    const occupant = room.seats.find((s) => s.color === targetColor);
    if (occupant) {
      const prev = seat.color;
      seat.color = targetColor;
      occupant.color = prev;
    } else {
      seat.color = targetColor;
    }
    this._broadcast(room);
    return { ok: true, color: seat.color, room: this._sanitizeRoom(room) };
  }

  startRoom(code, playerToken, { fillWithBots = true } = {}) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room) return { ok: false, error: 'Sala não encontrada.' };
    const host = room.seats.find((s) => s.isHost);
    if (!host || host.token !== playerToken) return { ok: false, error: 'Apenas o anfitrião pode iniciar a partida.' };

    const finalSeats = room.seats.map((s) => ({
      color: s.color,
      name: s.name,
      type: s.type,
      difficulty: s.difficulty,
    }));

    const botNames = {
      green: 'Conde Verde',
      yellow: 'Duque Ouro',
      blue: 'Mestre Safira',
    };
    const needSeats = room.mode === 'teams' ? 4 : Math.max(2, finalSeats.length);
    if (fillWithBots) {
      for (const c of COLORS) {
        if (finalSeats.length >= Math.max(needSeats, 4)) break;
        if (!finalSeats.some((s) => s.color === c)) {
          finalSeats.push({ color: c, name: botNames[c] || COLOR_META[c].name, type: 'bot', difficulty: 'strategist' });
        }
      }
    }

    room.state = createGameState({
      mode: room.mode,
      players: finalSeats,
      exitOnOneOrSix: room.options.exitOnOneOrSix,
      strictBlockade: room.options.strictBlockade,
      twoDice: room.options.twoDice,
    });
    room.status = 'playing';
    room.lastEvent = { kind: 'start' };
    this._broadcast(room);
    this._scheduleBotTurn(room);
    return { ok: true, room: this._sanitizeRoom(room) };
  }

  rematchRoom(code, playerToken) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room) return { ok: false, error: 'Sala não encontrada.' };
    const host = room.seats.find((s) => s.isHost);
    if (!host || host.token !== playerToken) {
      return { ok: false, error: 'Apenas o anfitrião pode iniciar revanche.' };
    }
    if (!room.state) {
      return this.startRoom(code, playerToken);
    }
    const rematchPlayers = room.state.players.map((p) => ({
      color: p.color,
      name: p.name,
      type: p.type,
      difficulty: p.difficulty,
    }));
    room.state = createGameState({
      mode: room.mode,
      players: rematchPlayers,
      exitOnOneOrSix: room.options.exitOnOneOrSix,
      strictBlockade: room.options.strictBlockade,
      twoDice: room.options.twoDice,
    });
    room.status = 'playing';
    room.lastEvent = { kind: 'start' };
    this._broadcast(room);
    this._scheduleBotTurn(room);
    return { ok: true, room: this._sanitizeRoom(room) };
  }

  performRoll(code, playerToken) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room || !room.state) return { ok: false, error: 'Partida não encontrada.' };
    const seat = room.seats.find((s) => s.token === playerToken);
    if (!seat) return { ok: false, error: 'Jogador não autorizado.' };
    const active = getCurrentPlayer(room.state);
    if (!active || active.color !== seat.color) return { ok: false, error: 'Não é a sua vez.' };
    try {
      const res = rollDice(room.state);
      room.lastEvent = { kind: 'roll', roll: res.roll, rolls: res.rolls || [res.roll], skipped: res.skipped, reason: res.reason, color: seat.color };
      this._broadcast(room);
      this._scheduleBotTurn(room);
      return { ok: true, roll: res.roll, rolls: res.rolls || [res.roll], skipped: res.skipped, room: this._sanitizeRoom(room) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  performSelectDie(code, playerToken, dieIndex) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room || !room.state) return { ok: false, error: 'Partida não encontrada.' };
    const seat = room.seats.find((s) => s.token === playerToken);
    if (!seat) return { ok: false, error: 'Jogador não autorizado.' };
    const active = getCurrentPlayer(room.state);
    if (!active || active.color !== seat.color) return { ok: false, error: 'Não é a sua vez.' };
    const changed = selectDie(room.state, Number(dieIndex));
    if (changed) this._broadcast(room);
    return { ok: changed, room: this._sanitizeRoom(room) };
  }

  performMove(code, playerToken, tokenId) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room || !room.state) return { ok: false, error: 'Partida não encontrada.' };
    const seat = room.seats.find((s) => s.token === playerToken);
    if (!seat) return { ok: false, error: 'Jogador não autorizado.' };
    const active = getCurrentPlayer(room.state);
    if (!active || active.color !== seat.color) return { ok: false, error: 'Não é a sua vez.' };
    try {
      const { event } = applyMove(room.state, tokenId);
      room.lastEvent = { kind: 'move', ...event };
      if (event.gameOver) this._recordFinishIfNeeded(room, event);
      this._broadcast(room);
      this._scheduleBotTurn(room);
      return { ok: true, event, room: this._sanitizeRoom(room) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  attachSse(code, req, res, { spectator = false } = {}) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Sala não encontrada');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    room.clients.add(res);
    if (spectator) {
      room.spectators.add(res);
      this._broadcast(room);
    } else {
      res.write(`event: state\ndata: ${JSON.stringify(this._sanitizeRoom(room))}\n\n`);
    }
    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        room.clients.delete(res);
        room.spectators.delete(res);
      }
    }, 20000);
    if (typeof heartbeat.unref === 'function') heartbeat.unref();
    req.on('close', () => {
      clearInterval(heartbeat);
      room.clients.delete(res);
      if (room.spectators.delete(res)) {
        this._broadcast(room);
      }
    });
  }

  leaveRoom(code, playerToken) {
    const cleanCode = String(code || '').toUpperCase().trim();
    const room = this.rooms.get(cleanCode);
    if (!room) return { ok: true };
    const seat = room.seats.find((s) => s.token === playerToken);
    if (seat) {
      seat.token = null;
      seat.type = 'bot';
      if (room.state) {
        const sp = room.state.players.find((p) => p.color === seat.color);
        if (sp) sp.type = 'bot';
      }
      const remainingHumans = room.seats.some((s) => Boolean(s.token));
      if (!remainingHumans) {
        if (room.botTimer) {
          clearTimeout(room.botTimer);
          room.botTimer = null;
        }
        this.rooms.delete(cleanCode);
        return { ok: true, closed: true };
      }
      this._broadcast(room);
      this._scheduleBotTurn(room);
    }
    return { ok: true };
  }
}

export const defaultLudoLanManager = new LudoLanManager();

defaultSocialHub.registerRoomProvider('LUDO', () =>
  Array.from(defaultLudoLanManager.rooms.values()).map((room) => ({
    code: room.code,
    name: `${room.seats[0]?.name || 'Sala'} · Ludo`,
    mode: MODES[room.mode]?.name || 'Clássico',
    status: room.status === 'lobby' ? 'WAITING' : 'IN_PROGRESS',
    players: room.seats.filter((s) => s.type === 'human' && s.token).length,
    maxPlayers: 4,
    spectators: room.spectators ? room.spectators.size : 0,
    joinPath: `/ludo/?sala=${encodeURIComponent(room.code)}`,
    watchPath: `/ludo/?sala=${encodeURIComponent(room.code)}&watch=1`,
    createdAt: room.createdAt || room.updatedAt,
  }))
);

export async function handleLudoApi(req, res, url, port = 3000, manager = defaultLudoLanManager) {
  const pathname = url.pathname; // ex.: /ludo/api/rooms

  if (req.method === 'GET' && pathname === '/ludo/api/network-info') {
    return sendJson(res, 200, { ok: true, ...getNetworkInfo(port) });
  }

  if (req.method === 'GET' && pathname === '/ludo/api/rooms') {
    const roomsList = Array.from(manager.rooms.values()).map((r) => manager._sanitizeRoom(r));
    return sendJson(res, 200, { ok: true, rooms: roomsList });
  }

  if (req.method === 'POST' && pathname === '/ludo/api/rooms') {
    const body = await readJson(req);
    const created = manager.createRoom(body);
    return sendJson(res, 201, { ok: true, ...created });
  }

  const joinMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/join$/);
  if (req.method === 'POST' && joinMatch) {
    const body = await readJson(req);
    const result = manager.joinRoom(decodeURIComponent(joinMatch[1]), body);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const swapMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/swap-seat$/);
  if (req.method === 'POST' && swapMatch) {
    const body = await readJson(req);
    const result = manager.swapSeat(decodeURIComponent(swapMatch[1]), body.playerToken, body.color);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const startMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/start$/);
  if (req.method === 'POST' && startMatch) {
    const body = await readJson(req);
    const result = manager.startRoom(decodeURIComponent(startMatch[1]), body.playerToken, body);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const rematchMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/rematch$/);
  if (req.method === 'POST' && rematchMatch) {
    const body = await readJson(req);
    const result = manager.rematchRoom(decodeURIComponent(rematchMatch[1]), body.playerToken);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const rollMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/roll$/);
  if (req.method === 'POST' && rollMatch) {
    const body = await readJson(req);
    const result = manager.performRoll(decodeURIComponent(rollMatch[1]), body.playerToken);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const dieMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/select-die$/);
  if (req.method === 'POST' && dieMatch) {
    const body = await readJson(req);
    const result = manager.performSelectDie(decodeURIComponent(dieMatch[1]), body.playerToken, body.dieIndex);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const moveMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/move$/);
  if (req.method === 'POST' && moveMatch) {
    const body = await readJson(req);
    const result = manager.performMove(decodeURIComponent(moveMatch[1]), body.playerToken, body.tokenId);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const eventsMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/events$/);
  if (req.method === 'GET' && eventsMatch) {
    const spectator = url.searchParams.get('spectator') === '1';
    return manager.attachSse(decodeURIComponent(eventsMatch[1]), req, res, { spectator });
  }

  const leaveMatch = pathname.match(/^\/ludo\/api\/rooms\/([^/]+)\/leave$/);
  if (req.method === 'POST' && leaveMatch) {
    const body = await readJson(req);
    const result = manager.leaveRoom(decodeURIComponent(leaveMatch[1]), body.playerToken);
    return sendJson(res, 200, result);
  }

  return sendJson(res, 404, { ok: false, error: 'Rota Ludo API não encontrada.' });
}
