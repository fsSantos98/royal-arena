/**
 * Royal Sinuca 3D — Gerenciador de Salas Multiplayer em Tempo Real (SSE + Física Autoritativa).
 * Suporta Bola 8, Bola 9, Série (Melhor de 1 / 3 / 5), mira ao vivo, espectadores e reconexão.
 */

import crypto from 'node:crypto';
import { PHYSICS } from '../engine/constants.js';
import { applyCueStrike, areBallsMoving, stepPhysics } from '../engine/physics.js';
import {
  POOL_MODES,
  createMatchState,
  getLowestBallId,
  placeCueBall,
  resolveShot,
} from '../engine/rules.js';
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

function generateRoomCode() {
  const digits = crypto.randomInt(1000, 9999);
  return `POOL-${digits}`;
}

function cloneBalls(balls) {
  return balls.map((b) => ({ ...b }));
}

function simulateAuthoritativeShot(state, { angle, power, spinX = 0, spinY = 0 }) {
  const startBalls = cloneBalls(state.balls);
  const cue = state.balls.find((b) => b.id === 0 && !b.pocketed);
  if (!cue) return null;

  const shotSummary = {
    firstHitId: null,
    pocketedIds: [],
    railHits: 0,
    lowestAtStart: state.mode === 'nine' ? getLowestBallId(state.balls) : null,
  };

  applyCueStrike(cue, angle, power, spinX, spinY);
  let steps = 0;
  const maxSteps = 2600;
  while (areBallsMoving(state.balls) && steps < maxSteps) {
    const events = stepPhysics(state.balls, PHYSICS.fixedDt);
    for (const ev of events) {
      if (ev.type === 'ball_hit') {
        if (shotSummary.firstHitId === null) {
          if (ev.ballA === 0) shotSummary.firstHitId = ev.ballB;
          else if (ev.ballB === 0) shotSummary.firstHitId = ev.ballA;
        }
      } else if (ev.type === 'rail_hit') {
        shotSummary.railHits += 1;
      } else if (ev.type === 'pocket') {
        if (!shotSummary.pocketedIds.includes(ev.ballId)) {
          shotSummary.pocketedIds.push(ev.ballId);
        }
      }
    }
    steps++;
  }

  for (const b of state.balls) {
    b.vx = 0;
    b.vz = 0;
    b.spinLong = 0;
    b.spinSide = 0;
  }

  const result = resolveShot(state, shotSummary);
  return { startBalls, shotSummary, result };
}

export class PoolRoomManager {
  constructor(socialHub = defaultSocialHub) {
    this.rooms = new Map();
    this.socialHub = socialHub;
  }

  _sanitizeRoom(room) {
    const p0 = room.players[0];
    const p1 = room.players[1];
    return {
      code: room.code,
      mode: room.mode,
      status: room.status, // 'waiting' | 'playing' | 'finished'
      bestOf: room.bestOf,
      series: { ...room.series },
      players: [
        p0 ? { name: p0.name, connected: p0.connected, rematchRequested: Boolean(p0.rematchRequested) } : null,
        p1 ? { name: p1.name, connected: p1.connected, rematchRequested: Boolean(p1.rematchRequested) } : null,
      ],
      spectators: room.spectators.size,
      aimPreview: { ...room.aimPreview },
      shotSeq: room.shotSeq,
      state: room.state,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };
  }

  listPublicRooms() {
    const out = [];
    for (const room of this.rooms.values()) {
      const playerCount = (room.players[0] ? 1 : 0) + (room.players[1] ? 1 : 0);
      const modeName = POOL_MODES[room.mode]?.name || 'Bola 8';
      out.push({
        code: room.code,
        name: `${room.players[0]?.name || 'Mesa'} · ${modeName}`,
        mode: `${modeName} · Md${room.bestOf}`,
        status: room.status === 'waiting' ? 'WAITING' : room.status === 'finished' ? 'FINISHED' : 'IN_PROGRESS',
        players: playerCount,
        maxPlayers: 2,
        spectators: room.spectators.size,
        seriesText: room.bestOf > 1 ? `Série ${room.series.p0}×${room.series.p1}` : '',
        joinPath: `/pool/?sala=${encodeURIComponent(room.code)}`,
        watchPath: `/pool/?sala=${encodeURIComponent(room.code)}&watch=1`,
        createdAt: room.createdAt,
      });
    }
    return out;
  }

  _broadcast(room, eventName, payload) {
    room.updatedAt = new Date().toISOString();
    const wire = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of [...room.clients]) {
      try {
        client.write(wire);
      } catch {
        room.clients.delete(client);
        room.spectators.delete(client);
      }
    }
  }

  _findPlayerIndex(room, token) {
    if (!token) return -1;
    if (room.players[0]?.token === token) return 0;
    if (room.players[1]?.token === token) return 1;
    return -1;
  }

  createRoom({ hostName = 'Jogador 1', mode = 'eight', bestOf = 3 } = {}) {
    const cleanMode = mode === 'nine' ? 'nine' : 'eight';
    const cleanBestOf = [1, 3, 5].includes(Number(bestOf)) ? Number(bestOf) : 3;
    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();

    const cleanName = String(hostName || 'Jogador 1').trim().slice(0, 28) || 'Jogador 1';
    const token = crypto.randomBytes(12).toString('hex');

    const state = createMatchState({
      mode: cleanMode,
      vs: 'pvp',
      playerNames: [cleanName, 'Aguardando amigo...'],
    });

    const room = {
      code,
      mode: cleanMode,
      bestOf: cleanBestOf,
      status: 'waiting',
      series: { target: Math.ceil(cleanBestOf / 2), p0: 0, p1: 0, frame: 1 },
      players: [
        { token, name: cleanName, connected: true, rematchRequested: false },
        null,
      ],
      state,
      aimPreview: { angle: 0, power: 0.65, spinX: 0, spinY: 0 },
      shotSeq: 0,
      clients: new Set(),
      spectators: new Set(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.rooms.set(code, room);
    return {
      code,
      token,
      playerIndex: 0,
      room: this._sanitizeRoom(room),
    };
  }

  joinRoom(codeInput, { playerName = 'Jogador 2', token: existingToken = '' } = {}) {
    const code = String(codeInput || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, status: 404, error: 'Sala de Sinuca não encontrada.' };

    // Reconexão automática com token existente
    if (existingToken) {
      const idx = this._findPlayerIndex(room, existingToken);
      if (idx !== -1) {
        room.players[idx].connected = true;
        this._broadcast(room, 'state', { room: this._sanitizeRoom(room) });
        return {
          ok: true,
          code,
          token: existingToken,
          playerIndex: idx,
          reconnected: true,
          room: this._sanitizeRoom(room),
        };
      }
    }

    if (room.players[1]) {
      return { ok: false, status: 409, error: 'Sala já está completa (2 jogadores). Entre como espectador!' };
    }

    const cleanName = String(playerName || 'Jogador 2').trim().slice(0, 28) || 'Jogador 2';
    const token = crypto.randomBytes(12).toString('hex');
    room.players[1] = { token, name: cleanName, connected: true, rematchRequested: false };
    room.state.players[1].name = cleanName;
    room.status = 'playing';
    room.state.lastMessage = `${cleanName} entrou na mesa! Saída de ${room.players[0].name}.`;

    const sanitized = this._sanitizeRoom(room);
    this._broadcast(room, 'state', { room: sanitized });

    return {
      ok: true,
      code,
      token,
      playerIndex: 1,
      room: sanitized,
    };
  }

  updateAim(codeInput, { token, angle, power, spinX = 0, spinY = 0 } = {}) {
    const code = String(codeInput || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, status: 404, error: 'Sala não encontrada.' };
    const idx = this._findPlayerIndex(room, token);
    if (idx === -1 || room.state.turn !== idx || room.state.phase !== 'aim') {
      return { ok: false, status: 400, error: 'Aguarde sua vez.' };
    }

    room.aimPreview = {
      angle: Number(angle) || 0,
      power: Math.max(0.08, Math.min(1, Number(power) || 0.65)),
      spinX: Math.max(-0.92, Math.min(0.92, Number(spinX) || 0)),
      spinY: Math.max(-0.92, Math.min(0.92, Number(spinY) || 0)),
    };
    this._broadcast(room, 'aim', { playerIndex: idx, aim: room.aimPreview });
    return { ok: true };
  }

  placeBall(codeInput, { token, x, z } = {}) {
    const code = String(codeInput || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, status: 404, error: 'Sala não encontrada.' };
    const idx = this._findPlayerIndex(room, token);
    if (idx === -1 || room.state.turn !== idx || room.state.phase !== 'ball_in_hand') {
      return { ok: false, status: 400, error: 'Não é possível posicionar a bola agora.' };
    }
    const placed = placeCueBall(room.state, Number(x), Number(z));
    if (!placed) {
      return { ok: false, status: 400, error: 'Posição inválida na mesa.' };
    }
    const sanitized = this._sanitizeRoom(room);
    this._broadcast(room, 'state', { room: sanitized });
    return { ok: true, room: sanitized };
  }

  takeShot(codeInput, { token, angle, power, spinX = 0, spinY = 0 } = {}) {
    const code = String(codeInput || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, status: 404, error: 'Sala não encontrada.' };
    if (room.status !== 'playing') {
      return { ok: false, status: 400, error: 'Aguardando segundo jogador entrar na mesa.' };
    }

    const idx = this._findPlayerIndex(room, token);
    if (idx === -1) return { ok: false, status: 403, error: 'Jogador inválido.' };
    if (room.state.turn !== idx || room.state.phase !== 'aim') {
      return { ok: false, status: 400, error: 'Ainda não é a sua vez de tacar.' };
    }

    const cleanAngle = Number(angle);
    const cleanPower = Math.max(0.08, Math.min(1, Number(power) || 0.65));
    const cleanSpinX = Math.max(-0.92, Math.min(0.92, Number(spinX) || 0));
    const cleanSpinY = Math.max(-0.92, Math.min(0.92, Number(spinY) || 0));
    if (!Number.isFinite(cleanAngle)) {
      return { ok: false, status: 400, error: 'Ângulo inválido.' };
    }

    const sim = simulateAuthoritativeShot(room.state, {
      angle: cleanAngle,
      power: cleanPower,
      spinX: cleanSpinX,
      spinY: cleanSpinY,
    });
    if (!sim) return { ok: false, status: 400, error: 'Bola branca indisponível.' };

    room.shotSeq += 1;
    room.aimPreview = { angle: cleanAngle, power: cleanPower, spinX: 0, spinY: 0 };

    if (sim.result.gameOver && room.state.winner !== null) {
      if (room.state.winner === 0) room.series.p0 += 1;
      else room.series.p1 += 1;
      room.status = 'finished';

      // Record Head-to-Head rivalry on every finished frame
      if (room.players[0] && room.players[1] && this.socialHub) {
        const winnerName = room.players[room.state.winner]?.name || 'DRAW';
        this.socialHub.recordRivalryMatch({
          playerA: room.players[0].name,
          playerB: room.players[1].name,
          winner: winnerName,
          game: 'POOL',
          scoreText: `${room.series.p0}×${room.series.p1} (${POOL_MODES[room.mode]?.name || 'Sinuca'})`,
        });
      }
    }

    const sanitized = this._sanitizeRoom(room);
    const shotPayload = {
      shotId: room.shotSeq,
      shooterIndex: idx,
      angle: cleanAngle,
      power: cleanPower,
      spinX: cleanSpinX,
      spinY: cleanSpinY,
      startBalls: sim.startBalls,
      result: sim.result,
    };

    this._broadcast(room, 'shot', { shot: shotPayload, room: sanitized });
    return { ok: true, shot: shotPayload, room: sanitized };
  }

  requestRematch(codeInput, { token } = {}) {
    const code = String(codeInput || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, status: 404, error: 'Sala não encontrada.' };
    const idx = this._findPlayerIndex(room, token);
    if (idx === -1) return { ok: false, status: 403, error: 'Jogador inválido.' };

    room.players[idx].rematchRequested = true;
    const bothReady = room.players[0]?.rematchRequested && room.players[1]?.rematchRequested;
    if (bothReady) {
      const seriesEnded = room.series.p0 >= room.series.target || room.series.p1 >= room.series.target;
      if (seriesEnded) {
        room.series = { target: Math.ceil(room.bestOf / 2), p0: 0, p1: 0, frame: 1 };
      } else {
        room.series.frame += 1;
      }
      const nextStarter = (room.series.frame - 1) % 2;
      room.state = createMatchState({
        mode: room.mode,
        vs: 'pvp',
        playerNames: [room.players[0].name, room.players[1].name],
      });
      room.state.turn = nextStarter;
      room.state.lastMessage = `Frame #${room.series.frame} — Saída de ${room.players[nextStarter].name}!`;
      room.players[0].rematchRequested = false;
      room.players[1].rematchRequested = false;
      room.status = 'playing';
    }

    const sanitized = this._sanitizeRoom(room);
    this._broadcast(room, 'state', { room: sanitized });
    return { ok: true, started: Boolean(bothReady), room: sanitized };
  }

  attachEvents(codeInput, res, { token = '', spectator = false } = {}) {
    const code = String(codeInput || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      sendJson(res, 404, { ok: false, error: 'Sala não encontrada.' });
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const playerIdx = this._findPlayerIndex(room, token);
    const isSpec = spectator || playerIdx === -1;
    room.clients.add(res);
    if (isSpec) room.spectators.add(res);
    else if (room.players[playerIdx]) room.players[playerIdx].connected = true;

    res.write(`event: state\ndata: ${JSON.stringify({ room: this._sanitizeRoom(room) })}\n\n`);
    this._broadcast(room, 'presence', { room: this._sanitizeRoom(room) });

    const keepalive = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(keepalive);
        return;
      }
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepalive);
      }
    }, 20000);
    if (typeof keepalive.unref === 'function') keepalive.unref();

    res.on('close', () => {
      clearInterval(keepalive);
      room.clients.delete(res);
      room.spectators.delete(res);
      if (playerIdx !== -1 && room.players[playerIdx]) {
        room.players[playerIdx].connected = false;
      }
      this._broadcast(room, 'presence', { room: this._sanitizeRoom(room) });
    });
  }
}

export const defaultPoolRoomManager = new PoolRoomManager();
defaultSocialHub.registerRoomProvider('POOL', () => defaultPoolRoomManager.listPublicRooms());

export async function handlePoolApi(req, res, url, manager = defaultPoolRoomManager) {
  const pathname = url.pathname;

  if (req.method === 'GET' && pathname === '/pool/api/rooms') {
    return sendJson(res, 200, { ok: true, rooms: manager.listPublicRooms() });
  }

  if (req.method === 'POST' && pathname === '/pool/api/rooms') {
    const body = await readJson(req);
    const created = manager.createRoom(body || {});
    return sendJson(res, 201, { ok: true, ...created });
  }

  const joinMatch = pathname.match(/^\/pool\/api\/rooms\/([^/]+)\/join$/);
  if (req.method === 'POST' && joinMatch) {
    const body = await readJson(req);
    const resData = manager.joinRoom(decodeURIComponent(joinMatch[1]), body || {});
    return sendJson(res, resData.ok ? 200 : resData.status || 400, resData);
  }

  const aimMatch = pathname.match(/^\/pool\/api\/rooms\/([^/]+)\/aim$/);
  if (req.method === 'POST' && aimMatch) {
    const body = await readJson(req);
    const resData = manager.updateAim(decodeURIComponent(aimMatch[1]), body || {});
    return sendJson(res, resData.ok ? 200 : resData.status || 400, resData);
  }

  const bihMatch = pathname.match(/^\/pool\/api\/rooms\/([^/]+)\/ball-in-hand$/);
  if (req.method === 'POST' && bihMatch) {
    const body = await readJson(req);
    const resData = manager.placeBall(decodeURIComponent(bihMatch[1]), body || {});
    return sendJson(res, resData.ok ? 200 : resData.status || 400, resData);
  }

  const shotMatch = pathname.match(/^\/pool\/api\/rooms\/([^/]+)\/shot$/);
  if (req.method === 'POST' && shotMatch) {
    const body = await readJson(req);
    const resData = manager.takeShot(decodeURIComponent(shotMatch[1]), body || {});
    return sendJson(res, resData.ok ? 200 : resData.status || 400, resData);
  }

  const rematchMatch = pathname.match(/^\/pool\/api\/rooms\/([^/]+)\/rematch$/);
  if (req.method === 'POST' && rematchMatch) {
    const body = await readJson(req);
    const resData = manager.requestRematch(decodeURIComponent(rematchMatch[1]), body || {});
    return sendJson(res, resData.ok ? 200 : resData.status || 400, resData);
  }

  const eventsMatch = pathname.match(/^\/pool\/api\/rooms\/([^/]+)\/events$/);
  if (req.method === 'GET' && eventsMatch) {
    const token = url.searchParams.get('token') || '';
    const spectator = url.searchParams.get('spectator') === '1';
    return manager.attachEvents(decodeURIComponent(eventsMatch[1]), res, { token, spectator });
  }

  return sendJson(res, 404, { ok: false, error: 'Rota da Sinuca 3D não encontrada.' });
}
