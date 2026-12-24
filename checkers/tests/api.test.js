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
    // non-json response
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

describe('Damas — API HTTP Local (Integração Completa)', () => {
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

  it('GET /api/profile e POST /api/profile/topup validam saldo, limites e transações', async () => {
    const p1 = await api('GET', '/api/profile');
    assert.equal(p1.status, 200);
    assert.equal(p1.json.ok, true);
    assert.equal(p1.json.data.profile.arenaCoins, 1000);
    assert.equal(p1.json.data.profile.preferredVariant, 'BRAZILIAN');

    const badTopup = await api('POST', '/api/profile/topup', { amount: 50 });
    assert.equal(badTopup.status, 400);
    assert.equal(badTopup.json.ok, false);
    assert.equal(badTopup.json.error.code, 'INVALID_TOPUP_AMOUNT');

    const topup = await api('POST', '/api/profile/topup', { amount: 500 });
    assert.equal(topup.status, 200);
    assert.equal(topup.json.ok, true);
    assert.equal(topup.json.data.arenaCoins, 1500);
    assert.equal(topup.json.data.transaction.type, 'TOPUP');
    assert.equal(topup.json.data.transaction.amount, 500);
  });

  it('COACH_MODE: start, move, hint, resign e registro em GET /api/games', async () => {
    const start = await api('POST', '/api/game/start', {
      mode: 'COACH_MODE',
      variant: 'BRAZILIAN',
      botId: 'BEGINNER_800',
      color: 'w',
      timeControl: '10+5',
    });
    assert.equal(start.status, 201);
    assert.equal(start.json.ok, true);
    const { gameId, state, coach } = start.json.data;
    assert.ok(gameId);
    assert.equal(coach.enabled, true);
    assert.equal(state.legalMoves.length, 7);

    const firstMove = state.legalMoves[0];
    const moveRes = await api('POST', '/api/game/move', {
      gameId,
      from: firstMove.from,
      to: firstMove.to,
    });
    assert.equal(moveRes.status, 200);
    assert.equal(moveRes.json.ok, true);
    assert.equal(moveRes.json.data.moveApplied.notation, firstMove.notation);
    assert.ok(moveRes.json.data.coach, 'COACH_MODE deve retornar análise do Coach');
    assert.equal(typeof moveRes.json.data.coach.winPctLoss, 'number');
    assert.ok(moveRes.json.data.coach.classification);
    assert.equal(moveRes.json.data.coach.label, moveRes.json.data.coach.classificationMeta.label);
    assert.ok(Array.isArray(moveRes.json.data.coach.arrows));
    assert.ok(moveRes.json.data.coach.explanation);
    assert.ok(moveRes.json.data.botMove, 'Bot deve responder automaticamente');
    assert.equal(moveRes.json.data.state.turn, 'w');

    const hintRes = await api('POST', '/api/game/hint', { gameId });
    assert.equal(hintRes.status, 200);
    assert.equal(hintRes.json.ok, true);
    assert.ok(hintRes.json.data.bestMove);
    assert.ok(Array.isArray(hintRes.json.data.arrows) && hintRes.json.data.arrows.length >= 1);
    assert.ok(hintRes.json.data.explanation);

    const resignRes = await api('POST', '/api/game/resign', { gameId });
    assert.equal(resignRes.status, 200);
    assert.equal(resignRes.json.ok, true);
    assert.equal(resignRes.json.data.termination, 'RESIGNATION');
    assert.equal(resignRes.json.data.result, '0-1');
    assert.equal(resignRes.json.data.state.status, 'FINISHED');

    const gamesRes = await api('GET', '/api/games');
    assert.equal(gamesRes.status, 200);
    assert.equal(gamesRes.json.ok, true);
    assert.ok(gamesRes.json.data.games.some((g) => g.id === gameId));

    const detailRes = await api('GET', `/api/games/${gameId}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.data.game.id, gameId);
  });

  it('BOSS_RUSH: start no estágio 1 e perda de vida ao desistir', async () => {
    const start = await api('POST', '/api/game/start', {
      mode: 'BOSS_RUSH',
      variant: 'CLASSIC',
      color: 'w',
      timeControl: '10+5',
    });
    assert.equal(start.status, 201);
    assert.equal(start.json.ok, true);
    assert.equal(start.json.data.mode, 'BOSS_RUSH');
    assert.equal(start.json.data.variant, 'CLASSIC');
    assert.equal(start.json.data.bossRush.stage, 1);
    assert.equal(start.json.data.bossRush.lives, 2);
    assert.equal(start.json.data.bot.id, 'BEGINNER_800');

    const resign = await api('POST', '/api/game/resign', { gameId: start.json.data.gameId });
    assert.equal(resign.status, 200);
    assert.equal(resign.json.data.bossRush.lives, 1);
    assert.equal(resign.json.data.bossRush.canAdvance, true);
  });

  it('Puzzles: GET /api/puzzles/next e POST /api/puzzles/:id/attempt (erro e solução)', async () => {
    const nextRes = await api('GET', '/api/puzzles/next?variant=BRAZILIAN&puzzleId=puz_2x1_01');
    assert.equal(nextRes.status, 200);
    assert.equal(nextRes.json.ok, true);
    const puzzleData = nextRes.json.data.puzzle;
    assert.equal(puzzleData.id, 'puz_2x1_01');

    const catalogPuzzle = PUZZLES.find((p) => p.id === puzzleData.id);
    assert.ok(catalogPuzzle);

    // Tentativa errada usando outro lance legal
    const wrongMove = puzzleData.state.legalMoves.find(
      (m) => m.from !== catalogPuzzle.solutionPath[0][0] || m.to !== catalogPuzzle.solutionPath[0][1]
    );
    assert.ok(wrongMove);

    const wrongAttempt = await api('POST', `/api/puzzles/${puzzleData.id}/attempt`, {
      from: wrongMove.from,
      to: wrongMove.to,
    });
    assert.equal(wrongAttempt.status, 200);
    assert.equal(wrongAttempt.json.data.correct, false);
    assert.equal(wrongAttempt.json.data.solved, false);

    // Agora resolve seguindo a solução oficial (passos do jogador: índices pares 0, 2, ...)
    let finalAttempt = null;
    for (let i = 0; i < catalogPuzzle.solutionPath.length; i += 2) {
      const step = catalogPuzzle.solutionPath[i];
      finalAttempt = await api('POST', `/api/puzzles/${puzzleData.id}/attempt`, {
        from: step[0],
        to: step[step.length - 1],
        path: step,
      });
      assert.equal(finalAttempt.status, 200);
      assert.equal(finalAttempt.json.data.correct, true);
    }

    assert.equal(finalAttempt.json.data.solved, true);
    assert.equal(finalAttempt.json.data.coinsEarned, 25);
    assert.ok(finalAttempt.json.data.explanation);
  });

  it('Torneios: POST /api/tournaments/create e POST /api/tournaments/:id/next-round', async () => {
    const profileBefore = (await api('GET', '/api/profile')).json.data.profile;

    const createRes = await api('POST', '/api/tournaments/create', {
      name: 'Copa Royal QA',
      variant: 'BRAZILIAN',
      format: 'SWISS_4',
      entryFee: 100,
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.ok, true);
    const tournament = createRes.json.data.tournament;
    assert.ok(tournament.id);
    assert.equal(tournament.status, 'ACTIVE');
    assert.equal(tournament.participants.length, 6);
    assert.equal(tournament.currentRound, 1);

    const profileAfter = (await api('GET', '/api/profile')).json.data.profile;
    assert.equal(profileAfter.arenaCoins, profileBefore.arenaCoins - 100);

    const round1Res = await api('POST', `/api/tournaments/${tournament.id}/next-round`);
    assert.equal(round1Res.status, 200);
    assert.equal(round1Res.json.ok, true);
    assert.ok(round1Res.json.data.playerGameId);

    // Encerra a partida do jogador na rodada 1 para avançar para a rodada 2
    const resignR1 = await api('POST', '/api/game/resign', {
      gameId: round1Res.json.data.playerGameId,
    });
    assert.equal(resignR1.status, 200);

    const round2Res = await api('POST', `/api/tournaments/${tournament.id}/next-round`);
    assert.equal(round2Res.status, 200);
    assert.equal(round2Res.json.data.tournament.currentRound, 2);
    assert.ok(round2Res.json.data.playerGameId);

    // Limpa partida ativa da rodada 2
    await api('POST', '/api/game/resign', { gameId: round2Res.json.data.playerGameId });
  });

  it('Multiplayer LAN: network-info, rooms create/join, stream SSE, move e leave', async () => {
    const netRes = await api('GET', '/api/network-info');
    assert.equal(netRes.status, 200);
    assert.equal(netRes.json.ok, true);
    assert.ok(Array.isArray(netRes.json.data.urls) && netRes.json.data.urls.length >= 1);
    assert.ok(Array.isArray(netRes.json.data.gatewayUrls) && netRes.json.data.gatewayUrls.length >= 1);

    const createRoomRes = await api('POST', '/api/rooms', {
      hostName: 'Alice',
      variant: 'BRAZILIAN',
      hostColor: 'w',
      timeControl: '10+5',
    });
    assert.equal(createRoomRes.status, 201);
    assert.equal(createRoomRes.json.ok, true);
    const code = createRoomRes.json.data.room.code;
    const hostToken = createRoomRes.json.data.playerToken;
    assert.equal(createRoomRes.json.data.assignedColor, 'w');
    assert.equal(createRoomRes.json.data.room.status, 'WAITING');

    const joinRes = await api('POST', `/api/rooms/${code}/join`, {
      guestName: 'Bob',
    });
    assert.equal(joinRes.status, 200);
    assert.equal(joinRes.json.ok, true);
    const guestToken = joinRes.json.data.playerToken;
    assert.equal(joinRes.json.data.assignedColor, 'b');
    assert.equal(joinRes.json.data.room.status, 'PLAYING');

    const sse = await readFirstSseEvent(`/api/rooms/${code}/stream?token=${encodeURIComponent(hostToken)}`);
    assert.equal(sse.status, 200);
    assert.match(sse.headers['content-type'], /text\/event-stream/);
    assert.match(sse.chunk, /event: snapshot/);

    // Tentativa fora de vez pelas Pretas deve falhar
    const outOfTurn = await api('POST', `/api/rooms/${code}/move`, {
      playerToken: guestToken,
      notation: 'b6-a5',
    });
    assert.equal(outOfTurn.status, 400);
    assert.equal(outOfTurn.json.error.code, 'NOT_YOUR_TURN');

    // Lance válido das Brancas
    const whiteFirst = joinRes.json.data.room.state.legalMoves[0];
    const wMoveRes = await api('POST', `/api/rooms/${code}/move`, {
      playerToken: hostToken,
      notation: whiteFirst.notation,
    });
    assert.equal(wMoveRes.status, 200);
    assert.equal(wMoveRes.json.data.room.state.turn, 'b');

    // Lance válido das Pretas
    const blackFirst = wMoveRes.json.data.room.state.legalMoves[0];
    const bMoveRes = await api('POST', `/api/rooms/${code}/move`, {
      playerToken: guestToken,
      notation: blackFirst.notation,
    });
    assert.equal(bMoveRes.status, 200);
    assert.equal(bMoveRes.json.data.room.state.turn, 'w');

    // Sair da sala
    const leaveGuest = await api('POST', `/api/rooms/${code}/leave`, { playerToken: guestToken });
    assert.equal(leaveGuest.status, 200);
    assert.equal(leaveGuest.json.data.left, true);

    const leaveHost = await api('POST', `/api/rooms/${code}/leave`, { playerToken: hostToken });
    assert.equal(leaveHost.status, 200);
    assert.equal(leaveHost.json.data.left, true);
  });
});
