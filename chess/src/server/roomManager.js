import crypto from 'node:crypto';
import os from 'node:os';
import { START_FEN, TYPE_TO_CHAR, PIECE_VALUES, sqToAlgebraic } from '../engine/constants.js';
import { parseFen, exportFen } from '../engine/fen.js';
import { generateLegalMoves, isInCheck } from '../engine/movegen.js';
import { getGameStatus, buildLegalMovesMap } from '../engine/rules.js';
import { findLegalMove, moveToSan, moveToUci } from '../engine/pgn.js';
import { TIME_CONTROLS, sendSseEvent } from './gameManager.js';
import { defaultSocialHub } from '../../../arena/socialHub.js';

const rooms = new Map();

function makeError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

export function getNetworkInfo(port = 3001) {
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
  return { port, urls, primaryIp };
}

function computeCaptured(history) {
  const byWhite = [];
  const byBlack = [];
  let materialDiff = 0;
  for (const h of history) {
    if (h.capturedChar) {
      const val = PIECE_VALUES[h.capturedType] || 0;
      if (h.moverColor === 'w') {
        byWhite.push(h.capturedChar);
        materialDiff += val;
      } else {
        byBlack.push(h.capturedChar);
        materialDiff -= val;
      }
    }
  }
  return { byWhite, byBlack, materialDiff };
}

function buildRoomChessState(room, forColor, { isSpectator = false } = {}) {
  const board = room.board;
  const fen = exportFen(board);
  const inCheck = isInCheck(board, board.turn);
  const checkedKingSquare = inCheck ? sqToAlgebraic(board.kingSq[board.turn]) : null;

  let legalMoves = {};
  if (!isSpectator && room.status === 'ACTIVE' && board.turn === forColor) {
    legalMoves = buildLegalMovesMap(generateLegalMoves(board));
  }

  const wToken = room.players.w?.token;
  const bToken = room.players.b?.token;
  const series = {
    wWins: wToken ? Number(room.seriesWins[wToken] || 0) : 0,
    bWins: bToken ? Number(room.seriesWins[bToken] || 0) : 0,
    draws: Number(room.seriesDraws || 0),
  };

  return {
    gameId: room.code,
    mode: 'LAN',
    status: room.status,
    fen,
    turn: board.turn,
    playerColor: forColor,
    isSpectator: Boolean(isSpectator),
    spectators: room.spectators.size,
    series,
    drawOfferBy: room.drawOfferBy || null,
    takebackBy: room.takebackBy || null,
    ply: room.history.length,
    moveNumber: board.fullmoveNumber,
    inCheck,
    checkedKingSquare,
    players: {
      w: room.players.w
        ? { name: room.players.w.name, elo: 1200, isBot: false, connected: room.players.w.connected }
        : { name: 'Aguardando...', elo: 1200, isBot: false, connected: false },
      b: room.players.b
        ? { name: room.players.b.name, elo: 1200, isBot: false, connected: room.players.b.connected }
        : { name: 'Aguardando...', elo: 1200, isBot: false, connected: false },
    },
    clock: {
      enabled: room.clock.enabled,
      timeControl: room.clock.timeControl,
      incrementMs: room.clock.incrementMs,
      wMs: Math.max(0, Math.round(room.clock.wMs)),
      bMs: Math.max(0, Math.round(room.clock.bMs)),
      lastTickAt: room.clock.lastTickAt,
    },
    lastMove: room.lastMove,
    legalMoves,
    captured: computeCaptured(room.history),
    history: room.history.map((h) => ({
      ply: h.ply,
      san: h.san,
      uci: h.uci,
      fen: h.fen,
    })),
    coach: {
      enabled: false,
      evalCp: 0,
      mateIn: null,
      winPctWhite: 50,
      lastMoveFeedback: null,
      playerAccuracyPct: 0,
      playerAcpl: 0,
    },
    result: room.result,
  };
}

function broadcastRoom(room, event, extra = {}) {
  for (const [color, slot] of Object.entries(room.players)) {
    if (!slot || slot.streams.size === 0) continue;
    const state = buildRoomChessState(room, color, { isSpectator: false });
    for (const res of slot.streams) {
      sendSseEvent(res, event, { ...extra, state });
    }
  }
  if (room.spectators.size > 0) {
    const specState = buildRoomChessState(room, 'w', { isSpectator: true });
    for (const res of [...room.spectators]) {
      sendSseEvent(res, event, { ...extra, state: specState });
    }
  }
}

function syncRoomClock(room) {
  if (!room.clock.enabled || room.status !== 'ACTIVE') return false;
  const now = Date.now();
  const elapsed = now - room.clock.lastTickAt;
  room.clock.lastTickAt = now;
  if (room.history.length === 0) return false;

  if (room.board.turn === 'w') {
    room.clock.wMs -= elapsed;
    if (room.clock.wMs <= 0) {
      room.clock.wMs = 0;
      endRoomGame(room, { status: 'TIMEOUT', winner: 'b', score: '0-1', reason: 'Tempo esgotado (Brancas)' });
      return true;
    }
  } else {
    room.clock.bMs -= elapsed;
    if (room.clock.bMs <= 0) {
      room.clock.bMs = 0;
      endRoomGame(room, { status: 'TIMEOUT', winner: 'w', score: '1-0', reason: 'Tempo esgotado (Pretas)' });
      return true;
    }
  }
  return false;
}

function endRoomGame(room, { status, winner, score, reason }) {
  if (room.status !== 'ACTIVE' && room.status !== 'WAITING') return;
  room.status = status;
  room.drawOfferBy = null;
  room.takebackBy = null;
  if (room.clockInterval) {
    clearInterval(room.clockInterval);
    room.clockInterval = null;
  }
  if (winner === 'w' && room.players.w?.token) {
    room.seriesWins[room.players.w.token] = (room.seriesWins[room.players.w.token] || 0) + 1;
  } else if (winner === 'b' && room.players.b?.token) {
    room.seriesWins[room.players.b.token] = (room.seriesWins[room.players.b.token] || 0) + 1;
  } else {
    room.seriesDraws += 1;
  }

  if (room.players.w && room.players.b) {
    const winnerName = winner === 'w' ? room.players.w.name : winner === 'b' ? room.players.b.name : 'DRAW';
    defaultSocialHub.recordRivalryMatch({
      playerA: room.players.w.name,
      playerB: room.players.b.name,
      winner: winnerName,
      game: 'CHESS',
      scoreText: score || '1-0',
    });
  }

  room.result = { winner, score, reason, eloDelta: 0, xpEarned: 0, coinsEarned: 0 };
  broadcastRoom(room, 'gameover');
}

function resolvePlayerByToken(room, token) {
  if (!token) throw makeError(401, 'INVALID_TOKEN', 'Token do jogador ausente');
  if (room.players.w?.token === token) return { color: 'w', slot: room.players.w };
  if (room.players.b?.token === token) return { color: 'b', slot: room.players.b };
  throw makeError(403, 'FORBIDDEN', 'Token inválido para esta sala');
}

export function listRooms() {
  const list = [];
  for (const room of rooms.values()) {
    list.push({
      roomCode: room.code,
      status: room.status,
      timeControl: room.clock.timeControl,
      hostName: room.players.w?.name || room.players.b?.name || 'Host',
      playersCount: (room.players.w ? 1 : 0) + (room.players.b ? 1 : 0),
      spectators: room.spectators.size,
    });
  }
  return { rooms: list };
}

export function createRoom({ hostName = 'Host', color = 'w', timeControl = 'BLITZ_3_2' } = {}) {
  const code = generateRoomCode();
  const hostColor = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : (color === 'b' ? 'b' : 'w');
  const tc = TIME_CONTROLS[timeControl] || TIME_CONTROLS.BLITZ_3_2;
  const token = crypto.randomUUID();

  const room = {
    code,
    status: 'WAITING',
    board: parseFen(START_FEN),
    players: { w: null, b: null },
    spectators: new Set(),
    seriesWins: {},
    seriesDraws: 0,
    drawOfferBy: null,
    takebackBy: null,
    clock: {
      enabled: tc.enabled,
      timeControl: TIME_CONTROLS[timeControl] ? timeControl : 'BLITZ_3_2',
      incrementMs: tc.incrementMs,
      wMs: tc.initialMs,
      bMs: tc.initialMs,
      lastTickAt: Date.now(),
    },
    lastMove: null,
    history: [],
    result: null,
    rematchVotes: new Set(),
    clockInterval: null,
    createdAt: new Date().toISOString(),
  };

  room.players[hostColor] = {
    name: String(hostName).trim().slice(0, 24) || 'Host',
    token,
    connected: true,
    streams: new Set(),
  };

  rooms.set(code, room);
  return {
    roomCode: code,
    playerToken: token,
    playerColor: hostColor,
    state: buildRoomChessState(room, hostColor),
  };
}

export function joinRoom(code, { guestName = 'Convidado', playerToken = '' } = {}) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');

  if (playerToken) {
    if (room.players.w?.token === playerToken) {
      room.players.w.connected = true;
      return {
        roomCode: room.code,
        playerToken,
        playerColor: 'w',
        reconnected: true,
        state: buildRoomChessState(room, 'w'),
      };
    }
    if (room.players.b?.token === playerToken) {
      room.players.b.connected = true;
      return {
        roomCode: room.code,
        playerToken,
        playerColor: 'b',
        reconnected: true,
        state: buildRoomChessState(room, 'b'),
      };
    }
  }

  if (room.players.w && room.players.b) {
    throw makeError(409, 'ROOM_FULL', 'A sala já está cheia');
  }

  const guestColor = room.players.w ? 'b' : 'w';
  const token = crypto.randomUUID();
  room.players[guestColor] = {
    name: String(guestName).trim().slice(0, 24) || 'Convidado',
    token,
    connected: true,
    streams: new Set(),
  };

  room.status = 'ACTIVE';
  room.clock.lastTickAt = Date.now();

  if (room.clock.enabled && !room.clockInterval) {
    room.clockInterval = setInterval(() => {
      if (room.status !== 'ACTIVE') return;
      syncRoomClock(room);
    }, 1000);
    if (typeof room.clockInterval.unref === 'function') room.clockInterval.unref();
  }

  broadcastRoom(room, 'room_state');
  return {
    roomCode: room.code,
    playerToken: token,
    playerColor: guestColor,
    state: buildRoomChessState(room, guestColor),
  };
}

export function attachRoomStream(code, token, res, { spectator = false } = {}) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');

  const isSpec = Boolean(spectator) || !token;
  let player = null;
  if (!isSpec) {
    player = resolvePlayerByToken(room, token);
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });

  if (isSpec) {
    room.spectators.add(res);
    sendSseEvent(res, 'room_state', { state: buildRoomChessState(room, 'w', { isSpectator: true }) });
    broadcastRoom(room, 'room_state');
  } else {
    player.slot.connected = true;
    player.slot.streams.add(res);
    sendSseEvent(res, 'room_state', { state: buildRoomChessState(room, player.color) });
  }

  const pingTimer = setInterval(() => {
    sendSseEvent(res, 'ping', { ts: Date.now() });
  }, 15_000);
  if (typeof pingTimer.unref === 'function') pingTimer.unref();

  res.on('close', () => {
    clearInterval(pingTimer);
    if (isSpec) {
      room.spectators.delete(res);
      broadcastRoom(room, 'room_state');
    } else {
      player.slot.streams.delete(res);
      if (player.slot.streams.size === 0) {
        player.slot.connected = false;
        broadcastRoom(room, 'room_state');
      }
    }
  });
}

export function makeRoomMove(code, { token, from, to, promotion }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');
  const { color } = resolvePlayerByToken(room, token);

  if (room.status !== 'ACTIVE') {
    throw makeError(409, 'GAME_NOT_ACTIVE', 'A partida não está ativa');
  }
  if (room.board.turn !== color) {
    throw makeError(409, 'NOT_YOUR_TURN', 'Não é a sua vez de jogar');
  }
  if (syncRoomClock(room)) {
    return { state: buildRoomChessState(room, color) };
  }

  const legal = generateLegalMoves(room.board);
  const moveObj = findLegalMove(room.board, { from, to, promotion }, legal);
  if (!moveObj) {
    throw makeError(400, 'ILLEGAL_MOVE', `Lance ilegal: ${from} -> ${to}`);
  }

  const san = moveToSan(room.board, moveObj, legal);
  const uci = moveToUci(moveObj);

  if (room.clock.enabled && room.history.length > 0) {
    if (color === 'w') room.clock.wMs += room.clock.incrementMs;
    else room.clock.bMs += room.clock.incrementMs;
  }
  room.clock.lastTickAt = Date.now();

  room.board.makeMove(moveObj);
  const fenAfter = exportFen(room.board);

  room.lastMove = {
    from: sqToAlgebraic(moveObj.from),
    to: sqToAlgebraic(moveObj.to),
    san,
    piece: TYPE_TO_CHAR[moveObj.piece],
    ...(moveObj.captured ? { captured: TYPE_TO_CHAR[moveObj.captured] } : {}),
    ...(moveObj.promotion ? { promotion: TYPE_TO_CHAR[moveObj.promotion] } : {}),
    flags: moveObj.flags === 'double_push' ? 'normal' : moveObj.flags,
  };

  room.history.push({
    ply: room.history.length + 1,
    san,
    uci,
    fen: fenAfter,
    moverColor: color,
    capturedChar: moveObj.captured ? TYPE_TO_CHAR[moveObj.captured] : null,
    capturedType: moveObj.captured || 0,
  });

  const nextLegal = generateLegalMoves(room.board);
  const statusInfo = getGameStatus(room.board, nextLegal);
  if (statusInfo.status !== 'ACTIVE') {
    endRoomGame(room, statusInfo);
  } else {
    broadcastRoom(room, 'move');
  }

  return { state: buildRoomChessState(room, color) };
}

export function resignRoom(code, { token }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');
  const { color } = resolvePlayerByToken(room, token);
  if (room.status !== 'ACTIVE') {
    throw makeError(409, 'GAME_NOT_ACTIVE', 'A partida já foi encerrada');
  }
  const winner = color === 'w' ? 'b' : 'w';
  endRoomGame(room, {
    status: 'RESIGNED',
    winner,
    score: winner === 'w' ? '1-0' : '0-1',
    reason: `Desistência (${color === 'w' ? 'Brancas' : 'Pretas'})`,
  });
  return { state: buildRoomChessState(room, color) };
}

export function requestRematch(code, { token }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');
  const { color } = resolvePlayerByToken(room, token);

  room.rematchVotes.add(color);
  const accepted = room.rematchVotes.has('w') && room.rematchVotes.has('b');

  if (accepted) {
    room.rematchVotes.clear();
    // Swap colors for rematch
    const oldW = room.players.w;
    const oldB = room.players.b;
    room.players.w = oldB;
    room.players.b = oldW;

    room.board = parseFen(START_FEN);
    room.status = 'ACTIVE';
    room.lastMove = null;
    room.history = [];
    room.result = null;
    const tc = TIME_CONTROLS[room.clock.timeControl] || TIME_CONTROLS.BLITZ_3_2;
    room.clock.wMs = tc.initialMs;
    room.clock.bMs = tc.initialMs;
    room.clock.lastTickAt = Date.now();
    if (room.clock.enabled && !room.clockInterval) {
      room.clockInterval = setInterval(() => {
        if (room.status === 'ACTIVE') syncRoomClock(room);
      }, 1000);
      if (typeof room.clockInterval.unref === 'function') room.clockInterval.unref();
    }
    broadcastRoom(room, 'rematch', { accepted: true });
  } else {
    broadcastRoom(room, 'rematch', { accepted: false, requestedBy: color });
  }

  const newColor = room.players.w?.token === token ? 'w' : 'b';
  return { accepted, state: buildRoomChessState(room, newColor) };
}

export function offerRoomDraw(code, { token }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');
  const { color } = resolvePlayerByToken(room, token);
  if (room.status !== 'ACTIVE') throw makeError(409, 'GAME_NOT_ACTIVE', 'Partida não está ativa');
  room.drawOfferBy = color;
  broadcastRoom(room, 'draw_offer', { byColor: color });
  return { state: buildRoomChessState(room, color) };
}

export function respondRoomDraw(code, { token, accept = false }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');
  const { color } = resolvePlayerByToken(room, token);
  if (!room.drawOfferBy || room.drawOfferBy === color) {
    throw makeError(400, 'NO_DRAW_OFFER', 'Não há proposta de empate pendente para você');
  }
  room.drawOfferBy = null;
  if (accept) {
    endRoomGame(room, {
      status: 'DRAW_AGREED',
      winner: null,
      score: '1/2-1/2',
      reason: 'Empate por comum acordo',
    });
  } else {
    broadcastRoom(room, 'room_state', { drawDeclinedBy: color });
  }
  return { accepted: Boolean(accept), state: buildRoomChessState(room, color) };
}

export function requestRoomTakeback(code, { token }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');
  const { color } = resolvePlayerByToken(room, token);
  if (room.status !== 'ACTIVE' || room.history.length === 0) {
    throw makeError(400, 'CANNOT_TAKEBACK', 'Não há lances para voltar');
  }
  room.takebackBy = color;
  broadcastRoom(room, 'takeback_offer', { byColor: color });
  return { state: buildRoomChessState(room, color) };
}

export function respondRoomTakeback(code, { token, accept = false }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw makeError(404, 'ROOM_NOT_FOUND', 'Sala não encontrada');
  const { color } = resolvePlayerByToken(room, token);
  if (!room.takebackBy || room.takebackBy === color) {
    throw makeError(400, 'NO_TAKEBACK', 'Não há pedido de volta de lance pendente');
  }
  room.takebackBy = null;
  if (accept && room.history.length > 0) {
    room.history.pop();
    const prevFen = room.history.length > 0 ? room.history[room.history.length - 1].fen : START_FEN;
    room.board = parseFen(prevFen);
    room.lastMove = null;
    room.clock.lastTickAt = Date.now();
  }
  broadcastRoom(room, 'room_state', { takebackAccepted: Boolean(accept) });
  return { accepted: Boolean(accept), state: buildRoomChessState(room, color) };
}

export function leaveRoom(code, { token }) {
  const room = rooms.get(String(code).toUpperCase());
  if (!room) return { closed: true };
  resolvePlayerByToken(room, token);

  if (room.clockInterval) {
    clearInterval(room.clockInterval);
    room.clockInterval = null;
  }
  rooms.delete(room.code);
  return { closed: true };
}

defaultSocialHub.registerRoomProvider('CHESS', () =>
  Array.from(rooms.values()).map((room) => {
    const wWins = room.players.w?.token ? Number(room.seriesWins[room.players.w.token] || 0) : 0;
    const bWins = room.players.b?.token ? Number(room.seriesWins[room.players.b.token] || 0) : 0;
    return {
      code: room.code,
      name: `${room.players.w?.name || room.players.b?.name || 'Mesa'} · Xadrez`,
      mode: room.clock.timeControl.replace(/_/g, ' '),
      status: room.status === 'WAITING' ? 'WAITING' : 'IN_PROGRESS',
      players: (room.players.w ? 1 : 0) + (room.players.b ? 1 : 0),
      maxPlayers: 2,
      spectators: room.spectators.size,
      seriesText: wWins + bWins > 0 ? `Série ${wWins}×${bWins}` : '',
      joinPath: `/chess/?sala=${encodeURIComponent(room.code)}`,
      watchPath: `/chess/?sala=${encodeURIComponent(room.code)}&watch=1`,
      createdAt: room.createdAt,
    };
  })
);
