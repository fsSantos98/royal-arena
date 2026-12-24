import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAppServer } from '../src/server.js';
import { closeDb } from '../src/server/db.js';
import { PUZZLES } from '../src/ai/puzzles.js';

let server;
let baseUrl;

async function api(method, path, body = null) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json (e.g., PGN download)
  }
  return { status: res.status, headers: res.headers, text, json };
}

function readFirstSseEvent(path) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${baseUrl}${path}`, (res) => {
      let buffer = '';
      res.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (buffer.includes('\n\n')) {
          req.destroy();
          resolve({ status: res.statusCode, headers: res.headers, chunk: buffer });
        }
      });
      res.on('error', reject);
    });
    req.on('error', (err) => {
      if (err.code === 'ECONNRESET') return;
      reject(err);
    });
  });
}

describe('API HTTP Local — Integração Completa', () => {
  before(async () => {
    server = createAppServer({ dbPath: ':memory:', port: 0 });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    closeDb();
  });

  it('GET /api/profile e POST /api/profile/topup validam elegibilidade e atualizam moedas', async () => {
    const p1 = await api('GET', '/api/profile');
    assert.equal(p1.status, 200);
    assert.equal(p1.json.ok, true);
    assert.equal(typeof p1.json.data.profile.arena_coins, 'number');

    // Com saldo >= 200 (padrão inicial 1000), topup retorna 409 TOPUP_NOT_ELIGIBLE
    const topupBlocked = await api('POST', '/api/profile/topup', { amount: 500 });
    assert.equal(topupBlocked.status, 409);
    assert.equal(topupBlocked.json.error.code, 'TOPUP_NOT_ELIGIBLE');
  });

  it('Fluxo de partida COACH_MODE: start, move, hint, resign e histórico/PGN', async () => {
    const start = await api('POST', '/api/game/start', {
      mode: 'COACH_MODE',
      botId: 'BEGINNER_800',
      playerColor: 'w',
      timeControl: 'UNLIMITED',
      coachEnabled: true,
    });
    assert.equal(start.status, 200);
    assert.equal(start.json.ok, true);
    const gameId = start.json.data.state.gameId;
    assert.ok(gameId);

    const move = await api('POST', '/api/game/move', {
      gameId,
      from: 'e2',
      to: 'e4',
    });
    assert.equal(move.status, 200);
    assert.equal(move.json.ok, true);
    assert.ok(move.json.data.state.history.length >= 1);

    const hint = await api('POST', '/api/game/hint', { gameId });
    assert.equal(hint.status, 200);
    assert.equal(hint.json.ok, true);
    assert.ok(hint.json.data.bestMoveUci);

    const resign = await api('POST', '/api/game/resign', { gameId });
    assert.equal(resign.status, 200);
    assert.equal(resign.json.ok, true);
    assert.equal(resign.json.data.state.status, 'RESIGNED');

    // Histórico e download PGN
    const games = await api('GET', '/api/games');
    assert.equal(games.status, 200);
    assert.equal(games.json.ok, true);
    const found = games.json.data.games.find((g) => g.id === gameId);
    assert.ok(found, 'Partida encerrada deve constar no histórico');

    const pgnRes = await api('GET', `/api/games/${gameId}/pgn`);
    assert.equal(pgnRes.status, 200);
    assert.match(pgnRes.text, /\[Event "Royal Chess Arena"\]/);
  });

  it('Opening Trainer e Puzzle Trainer via API HTTP', async () => {
    const openings = await api('GET', '/api/openings');
    assert.equal(openings.status, 200);
    assert.ok(openings.json.data.openings.length > 0);

    const ruy = openings.json.data.openings.find((o) => o.id === 'ruy-lopez-morphy');
    const opStart = await api('POST', '/api/openings/start', { openingId: ruy.id });
    assert.equal(opStart.status, 200);
    const sessionId = opStart.json.data.sessionId;

    const opMove = await api('POST', '/api/openings/move', { sessionId, from: 'e2', to: 'e4' });
    assert.equal(opMove.status, 200);
    assert.equal(opMove.json.data.inTheory, true);

    // Puzzle Trainer
    const nextPuzzle = await api('GET', '/api/puzzles/next?theme=MATE_IN_1');
    assert.equal(nextPuzzle.status, 200);
    const puzzle = nextPuzzle.json.data.puzzle;
    assert.ok(puzzle);

    const fullPuzzle = PUZZLES.find((p) => p.id === puzzle.id);
    assert.ok(fullPuzzle);
    const sol = fullPuzzle.solutionUci[0];
    const attempt = await api('POST', `/api/puzzles/${puzzle.id}/attempt`, {
      from: sol.slice(0, 2),
      to: sol.slice(2, 4),
      moveIndex: 0,
    });
    assert.equal(attempt.status, 200);
    assert.equal(attempt.json.data.correct, true);
    assert.equal(attempt.json.data.solved, true);
  });

  it('Torneios: create e next-round', async () => {
    const create = await api('POST', '/api/tournaments/create', {
      name: 'Torneio QA',
      format: 'SWISS_4',
      entryFee: 50,
      timeControl: 'UNLIMITED',
    });
    assert.equal(create.status, 200);
    assert.equal(create.json.ok, true);
    const tournamentId = create.json.data.tournament.id;

    const nextRound = await api('POST', `/api/tournaments/${tournamentId}/next-round`);
    assert.equal(nextRound.status, 200);
    assert.equal(nextRound.json.ok, true);
    assert.equal(nextRound.json.data.tournament.currentRound, 1);
    assert.ok(nextRound.json.data.playerMatchGameId);

    // Encerra a partida da rodada 1 e depois desiste do torneio para limpar estado
    await api('POST', '/api/game/resign', { gameId: nextRound.json.data.playerMatchGameId });
    const forfeit = await api('POST', `/api/tournaments/${tournamentId}/forfeit`);
    assert.equal(forfeit.status, 200);
  });

  it('Salas LAN: network-info, create, join, stream (SSE), move e leave', async () => {
    const net = await api('GET', '/api/network-info');
    assert.equal(net.status, 200);
    assert.ok(Array.isArray(net.json.data.urls));

    const created = await api('POST', '/api/rooms', {
      hostName: 'HostQA',
      color: 'w',
      timeControl: 'UNLIMITED',
    });
    assert.equal(created.status, 200);
    const { roomCode, playerToken: hostToken } = created.json.data;
    assert.ok(roomCode);

    const joined = await api('POST', `/api/rooms/${roomCode}/join`, { guestName: 'GuestQA' });
    assert.equal(joined.status, 200);
    const { playerToken: guestToken } = joined.json.data;
    assert.equal(joined.json.data.state.status, 'ACTIVE');

    // SSE stream
    const sse = await readFirstSseEvent(`/api/rooms/${roomCode}/stream?token=${hostToken}`);
    assert.equal(sse.status, 200);
    assert.match(sse.chunk, /event: room_state/);

    // Move
    const roomMove = await api('POST', `/api/rooms/${roomCode}/move`, {
      token: hostToken,
      from: 'e2',
      to: 'e4',
    });
    assert.equal(roomMove.status, 200);
    assert.equal(roomMove.json.data.state.turn, 'b');

    // Leave
    const leaveGuest = await api('POST', `/api/rooms/${roomCode}/leave`, { token: guestToken });
    assert.equal(leaveGuest.status, 200);
    const leaveHost = await api('POST', `/api/rooms/${roomCode}/leave`, { token: hostToken });
    assert.equal(leaveHost.status, 200);
  });
});
