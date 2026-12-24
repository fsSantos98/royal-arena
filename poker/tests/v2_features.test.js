import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createAppServer } from '../src/server.js';
import { initDatabase, closeDatabase } from '../src/server/db.js';
import { WalletStore } from '../src/server/walletStore.js';
import { HandHistoryStore } from '../src/server/handHistoryStore.js';
import { SessionManager } from '../src/server/sessionManager.js';
import { RoomManager } from '../src/server/roomManager.js';
import { PokerTable } from '../src/engine/table.js';
import { SPOT_SCENARIOS } from '../src/engine/rules.js';

async function apiRequest(baseUrl, method, endpoint, body = undefined) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function readNextSseEvents(url, { targetEvent = 'state', timeoutMs = 4000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal
    });
    assert.equal(res.status, 200);
    assert.ok(
      res.headers.get('content-type')?.includes('text/event-stream'),
      'Content-Type deve ser text/event-stream'
    );

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const events = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() || '';

      for (const frame of frames) {
        const lines = frame.split('\n');
        let eventName = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (dataLine) {
          events.push({ event: eventName, data: JSON.parse(dataLine) });
          if (eventName === targetEvent) {
            controller.abort();
            return events;
          }
        }
      }
    }
    return events;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Timeout aguardando evento SSE "${targetEvent}"`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

describe('v2: SQLite Persistence & Wallet History', () => {
  let tmpDir;
  let dbPath;
  let walletStore;
  let sessionManager;
  let handHistoryStore;
  let server;
  let baseUrl;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poker-qa-sqlite-'));
    dbPath = path.join(tmpDir, 'poker.db');

    // Criar wallet.json pré-existente para testar migração automática
    const legacyWallet = {
      version: 1,
      balance: 2345.5,
      currency: 'USD',
      stats: {
        totalDeposited: 2000,
        totalWagered: 500,
        totalWon: 845.5,
        netProfit: 345.5,
        handsPlayed: 12,
        tournamentsPlayed: 1,
        tournamentsCashed: 1
      },
      transactions: [
        {
          id: 'tx_legacy_1',
          timestamp: '2026-01-01T10:00:00.000Z',
          type: 'INITIAL_GRANT',
          amount: 1000,
          balanceAfter: 1000,
          description: 'Grant inicial legado'
        },
        {
          id: 'tx_legacy_2',
          timestamp: '2026-01-02T10:00:00.000Z',
          type: 'TOPUP',
          amount: 1000,
          balanceAfter: 2000,
          description: 'Depósito legado'
        }
      ]
    };
    await fs.writeFile(path.join(tmpDir, 'wallet.json'), JSON.stringify(legacyWallet), 'utf-8');

    walletStore = new WalletStore(dbPath);
    handHistoryStore = new HandHistoryStore(dbPath);
    sessionManager = new SessionManager(walletStore, handHistoryStore);
    server = createAppServer(walletStore, sessionManager, new RoomManager(), handHistoryStore);

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase(dbPath);
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('cria automaticamente as tabelas wallet, transactions, hands e hud_stats e migra wallet.json', async () => {
    const wallet = await walletStore.getWallet();
    assert.equal(wallet.balance, 2345.5);
    assert.equal(wallet.stats.handsPlayed, 12);
    assert.equal(wallet.stats.netProfit, 345.5);

    const db = initDatabase(dbPath);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => r.name);

    for (const expected of ['arena_poker_wallet', 'arena_poker_transactions', 'arena_poker_hands', 'arena_poker_hud_stats']) {
      assert.ok(tables.includes(expected), `Tabela "${expected}" deve existir no SQLite`);
    }
  });

  it('GET /api/wallet/history retorna pontos ordenados da evolução do bankroll', async () => {
    const topupRes = await apiRequest(baseUrl, 'POST', '/api/wallet/topup', { amount: 500 });
    assert.equal(topupRes.status, 200);
    assert.equal(topupRes.data.wallet.balance, 2845.5);

    const histRes = await apiRequest(baseUrl, 'GET', '/api/wallet/history');
    assert.equal(histRes.status, 200);
    assert.equal(histRes.data.ok, true);
    assert.ok(Array.isArray(histRes.data.points));
    assert.ok(histRes.data.points.length >= 3);

    // Verificar ordenação cronológica ascendente
    for (let i = 1; i < histRes.data.points.length; i++) {
      const prev = histRes.data.points[i - 1];
      const curr = histRes.data.points[i];
      assert.ok(
        prev.timestamp <= curr.timestamp,
        `Pontos devem estar ordenados: ${prev.timestamp} <= ${curr.timestamp}`
      );
      assert.equal(typeof curr.balance, 'number');
    }
    const last = histRes.data.points[histRes.data.points.length - 1];
    assert.equal(last.balance, 2845.5);
  });
});

describe('v2: Advanced GTO Training (Ranges, HUD, Spot Trainer, Hand History)', () => {
  let tmpDir;
  let dbPath;
  let walletStore;
  let handHistoryStore;
  let sessionManager;
  let server;
  let baseUrl;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poker-qa-gto-'));
    dbPath = path.join(tmpDir, 'poker.db');
    walletStore = new WalletStore(dbPath);
    handHistoryStore = new HandHistoryStore(dbPath);
    sessionManager = new SessionManager(walletStore, handHistoryStore);
    server = createAppServer(walletStore, sessionManager, new RoomManager(), handHistoryStore);

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase(dbPath);
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('GET /api/coach/ranges retorna matriz 13x13 válida com frequências coerentes para posições', async () => {
    for (const pos of ['UTG', 'BTN', 'SB', 'BB']) {
      const res = await apiRequest(baseUrl, 'GET', `/api/coach/ranges?position=${pos}`);
      assert.equal(res.status, 200);
      assert.equal(res.data.ok, true);
      assert.equal(res.data.position, pos);
      assert.equal(res.data.ranks.length, 13);
      assert.equal(res.data.matrix.length, 13);

      for (let r = 0; r < 13; r++) {
        assert.equal(res.data.matrix[r].length, 13);
        for (let c = 0; c < 13; c++) {
          const cell = res.data.matrix[r][c];
          assert.ok(cell.hand && typeof cell.hand === 'string');
          assert.ok(['RAISE', 'THREE_BET', 'CALL', 'FOLD'].includes(cell.primaryAction));
          const { RAISE, THREE_BET, CALL, FOLD } = cell.frequencies;
          for (const v of [RAISE, THREE_BET, CALL, FOLD]) {
            assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `Frequência inválida em ${pos} ${cell.hand}: ${v}`);
          }
          // AA deve ter 0% fold; 72o em UTG deve ser 100% fold
          if (r === 0 && c === 0) {
            assert.equal(FOLD, 0);
          }
          if (pos === 'UTG' && cell.hand === '72o') {
            assert.equal(FOLD, 1);
          }
        }
      }
    }

    const badPos = await apiRequest(baseUrl, 'GET', '/api/coach/ranges?position=INVALID');
    assert.equal(badPos.status, 400);
    assert.equal(badPos.data.error.code, 'INVALID_POSITION');
  });

  it('SPOT_TRAINER inicializa os 4 cenários na street/situação esperada com validActions válidas', async () => {
    const scenarioIds = ['SHORT_STACK_15BB', 'BB_VS_BTN_SRP', 'CBET_WET_BOARD', 'FACING_3BET'];

    for (const spotId of scenarioIds) {
      const scenario = SPOT_SCENARIOS[spotId];
      const res = await apiRequest(baseUrl, 'POST', '/api/game/start', {
        mode: 'SPOT_TRAINER',
        spotId
      });
      assert.equal(res.status, 200, `Falha ao iniciar cenário ${spotId}`);
      assert.equal(res.data.ok, true);

      const gs = res.data.gameState;
      assert.equal(gs.mode, 'SPOT_TRAINER');
      assert.equal(gs.phase, scenario.startPhase);
      assert.equal(gs.activeSeat, 0, `${spotId} deve iniciar na vez do herói (seat 0)`);
      assert.equal(gs.players[0].position, scenario.heroPosition);
      assert.ok(gs.validActions && typeof gs.validActions === 'object');
      assert.equal(typeof gs.validActions.canFold, 'boolean');
      assert.ok(
        gs.validActions.canFold ||
          gs.validActions.canCheck ||
          gs.validActions.canCall ||
          gs.validActions.canBet ||
          gs.validActions.canRaise,
        `${spotId} deve ter pelo menos uma ação válida`
      );
    }
  });

  it('rastreia hudStats nos assentos e salva histórico/replay acessível via GET /api/hands e /api/hands/:id', async () => {
    const startRes = await apiRequest(baseUrl, 'POST', '/api/game/start', {
      mode: 'CASH',
      tableSize: 'HEADS_UP',
      stakeId: 'LOW',
      buyIn: 200
    });
    assert.equal(startRes.status, 200);
    let gs = startRes.data.gameState;

    // Jogar a mão até o fim (humano faz FOLD quando for sua vez)
    let guard = 0;
    while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(gs.phase) && guard < 30) {
      if (gs.activeSeat === 0) {
        const res = await apiRequest(baseUrl, 'POST', '/api/game/action', { action: 'FOLD' });
        assert.equal(res.status, 200);
        gs = res.data.gameState;
      } else {
        const res = await apiRequest(baseUrl, 'POST', '/api/game/ai-step', {});
        assert.equal(res.status, 200);
        gs = res.data.gameState;
      }
      guard++;
    }

    assert.ok(['HAND_COMPLETE', 'SHOWDOWN'].includes(gs.phase), `Fase final inesperada: ${gs.phase}`);

    // Verificar hudStats nos assentos
    for (const p of gs.players) {
      assert.ok(p.hudStats, `Jogador ${p.name} deve possuir hudStats`);
      assert.ok(p.hudStats.handsPlayed >= 1, `handsPlayed deve ser >= 1 para ${p.name}`);
      assert.equal(typeof p.hudStats.vpip, 'number');
      assert.equal(typeof p.hudStats.pfr, 'number');
      assert.equal(typeof p.hudStats.af, 'number');
    }

    // Verificar GET /api/hands e GET /api/hands/:id
    const listRes = await apiRequest(baseUrl, 'GET', '/api/hands?limit=10');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.ok, true);
    assert.ok(listRes.data.hands.length >= 1);

    const handSummary = listRes.data.hands[0];
    const detailRes = await apiRequest(baseUrl, 'GET', `/api/hands/${handSummary.id}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.data.ok, true);
    assert.ok(Array.isArray(detailRes.data.hand.actions));
    assert.ok(Array.isArray(detailRes.data.hand.board));
    assert.ok(Array.isArray(detailRes.data.hand.players));
    assert.equal(detailRes.data.hand.players.length, 2);
  });
});

describe('v2: Advanced Gameplay (Rabbit Hunting, Run It Twice, MTT Leaderboard)', () => {
  let tmpDir;
  let dbPath;
  let walletStore;
  let sessionManager;
  let server;
  let baseUrl;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poker-qa-gameplay-'));
    dbPath = path.join(tmpDir, 'poker.db');
    walletStore = new WalletStore(dbPath);
    sessionManager = new SessionManager(walletStore, new HandHistoryStore(dbPath));
    server = createAppServer(walletStore, sessionManager, new RoomManager());

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase(dbPath);
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('Rabbit Hunting (POST /api/game/rabbit-hunt) revela cartas restantes após fold do humano', async () => {
    const startRes = await apiRequest(baseUrl, 'POST', '/api/game/start', {
      mode: 'TRAINING',
      tableSize: 'HEADS_UP'
    });
    assert.equal(startRes.status, 200);
    let gs = startRes.data.gameState;

    // Avançar IA se necessário até vez do humano e dar FOLD
    let guard = 0;
    while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(gs.phase) && guard < 20) {
      if (gs.activeSeat === 0) {
        const foldRes = await apiRequest(baseUrl, 'POST', '/api/game/action', { action: 'FOLD' });
        assert.equal(foldRes.status, 200);
        gs = foldRes.data.gameState;
        break;
      }
      const stepRes = await apiRequest(baseUrl, 'POST', '/api/game/ai-step', {});
      gs = stepRes.data.gameState;
      guard++;
    }

    assert.equal(gs.phase, 'HAND_COMPLETE');
    assert.ok(gs.communityCards.length < 5, 'Board deve ter menos de 5 cartas para rabbit hunt');
    assert.equal(gs.rabbitHunt.available, true);

    const rabbitRes = await apiRequest(baseUrl, 'POST', '/api/game/rabbit-hunt', {});
    assert.equal(rabbitRes.status, 200);
    assert.equal(rabbitRes.data.ok, true);
    assert.equal(rabbitRes.data.fullBoard.length, 5);
    assert.equal(
      rabbitRes.data.revealedCards.length,
      5 - gs.communityCards.length
    );
    assert.equal(new Set(rabbitRes.data.fullBoard).size, 5, 'Todas as 5 cartas do board devem ser únicas');
  });

  it('Run It Twice gera secondBoard com 5 cartas distintas e distribui pote 50/50 conservando fichas', () => {
    const table = new PokerTable({
      mode: 'CASH',
      tableSize: 'HEADS_UP',
      stakeId: 'LOW',
      buyIn: 200,
      runItTwice: true
    });
    table.startNewHand();

    const initialTotalChips = table.players.reduce((s, p) => s + p.stack + p.totalCommitted, 0);

    // Ambos vão All-In no Preflop (Run It Twice ocorre antes do River)
    const firstSeat = table.activeSeat;
    const firstValid = table.getValidActions(firstSeat);
    table.applyAction(firstSeat, 'RAISE', firstValid.maxRaiseTo);

    const secondSeat = table.activeSeat;
    table.applyAction(secondSeat, 'CALL');

    while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(table.phase)) {
      table.stepAi();
    }

    assert.equal(table.phase, 'SHOWDOWN');
    const state = table.getState(true);
    assert.equal(state.communityCards.length, 5);
    assert.ok(Array.isArray(state.secondBoard), 'secondBoard deve existir no Run It Twice');
    assert.equal(state.secondBoard.length, 5);

    // As cartas adicionadas após o ponto de all-in devem ser distintas entre os dois boards
    assert.notDeepEqual(state.communityCards, state.secondBoard);
    assert.equal(new Set(state.communityCards).size, 5);
    assert.equal(new Set(state.secondBoard).size, 5);

    // Conservação total de fichas
    const finalTotalChips = table.players.reduce((s, p) => s + p.stack, 0);
    assert.equal(finalTotalChips, initialTotalChips);
  });

  it('MTT_18 inclui playersRemaining, avgStack, isBubble, isFinalTable e leaderboard ordenado em gameState.tournament', async () => {
    const startRes = await apiRequest(baseUrl, 'POST', '/api/game/start', {
      mode: 'TOURNAMENT',
      tournamentType: 'MTT_18'
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.data.ok, true);

    const t = startRes.data.gameState.tournament;
    assert.ok(t, 'gameState.tournament deve existir');
    assert.equal(t.type, 'MTT_18');
    assert.equal(t.playersRemaining, 18);
    assert.equal(typeof t.avgStack, 'number');
    assert.ok(t.avgStack > 0);
    assert.equal(typeof t.isBubble, 'boolean');
    assert.equal(typeof t.isFinalTable, 'boolean');
    assert.equal(t.isFinalTable, false);
    assert.ok(Array.isArray(t.leaderboard));
    assert.ok(t.leaderboard.length >= 2);

    for (let i = 1; i < t.leaderboard.length; i++) {
      assert.ok(t.leaderboard[i - 1].stack >= t.leaderboard[i].stack);
    }
  });
});

describe('v2: Multiplayer LAN + SSE', () => {
  let tmpDir;
  let dbPath;
  let server;
  let baseUrl;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poker-qa-lan-'));
    dbPath = path.join(tmpDir, 'poker.db');
    const walletStore = new WalletStore(dbPath);
    const sessionManager = new SessionManager(walletStore, null);
    server = createAppServer(walletStore, sessionManager, new RoomManager(), null);

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase(dbPath);
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('GET /api/network-info retorna lista de endereços locais e primaryUrl', async () => {
    const res = await apiRequest(baseUrl, 'GET', '/api/network-info');
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.ok(Array.isArray(res.data.localIps));
    assert.equal(typeof res.data.port, 'number');
    assert.ok(res.data.primaryUrl.startsWith('http://'));
  });

  it('fluxo completo LAN: create room, join, SSE state isolado por jogador, action e leave', async () => {
    // 1. Criar sala HEADS_UP sem IAs para controle determinístico entre 2 humanos
    const createRes = await apiRequest(baseUrl, 'POST', '/api/rooms', {
      name: 'Mesa QA LAN',
      mode: 'TRAINING',
      tableSize: 'HEADS_UP',
      fillWithAi: false,
      hostName: 'HostQA'
    });
    assert.equal(createRes.status, 200);
    assert.equal(createRes.data.ok, true);
    const roomId = createRes.data.room.id;
    const hostId = createRes.data.playerId;

    // 2. Segundo jogador entra na sala (inicia a mão automaticamente em HEADS_UP)
    const joinRes = await apiRequest(baseUrl, 'POST', `/api/rooms/${roomId}/join`, {
      playerName: 'GuestQA'
    });
    assert.equal(joinRes.status, 200);
    assert.equal(joinRes.data.ok, true);
    const guestId = joinRes.data.playerId;

    // 3. Conexão SSE para Host e Guest verificando isolamento de holeCards
    const hostEvents = await readNextSseEvents(
      `${baseUrl}/api/rooms/${roomId}/events?playerId=${encodeURIComponent(hostId)}`
    );
    const hostStateEvent = hostEvents.find((e) => e.event === 'state');
    assert.ok(hostStateEvent, 'Host deve receber evento state via SSE');
    const hostView = hostStateEvent.data.gameState;

    const hostSelf = hostView.players.find((p) => p.id === hostId);
    const hostViewOfGuest = hostView.players.find((p) => p.id === guestId);
    assert.equal(hostSelf.holeCards.length, 2);
    assert.notEqual(hostSelf.holeCards[0], '??');
    assert.deepEqual(hostViewOfGuest.holeCards, ['??', '??']);

    const guestEvents = await readNextSseEvents(
      `${baseUrl}/api/rooms/${roomId}/events?playerId=${encodeURIComponent(guestId)}`
    );
    const guestStateEvent = guestEvents.find((e) => e.event === 'state');
    assert.ok(guestStateEvent, 'Guest deve receber evento state via SSE');
    const guestView = guestStateEvent.data.gameState;

    const guestSelf = guestView.players.find((p) => p.id === guestId);
    const guestViewOfHost = guestView.players.find((p) => p.id === hostId);
    assert.equal(guestSelf.holeCards.length, 2);
    assert.notEqual(guestSelf.holeCards[0], '??');
    assert.deepEqual(guestViewOfHost.holeCards, ['??', '??']);

    // 4. Jogador da vez executa FOLD via POST /api/rooms/:id/action
    const activePlayer = hostView.players.find((p) => p.seat === hostView.activeSeat);
    assert.ok(activePlayer, 'Deve haver um jogador ativo');

    const actionRes = await apiRequest(baseUrl, 'POST', `/api/rooms/${roomId}/action`, {
      playerId: activePlayer.id,
      action: 'FOLD'
    });
    assert.equal(actionRes.status, 200);
    assert.equal(actionRes.data.ok, true);
    assert.equal(actionRes.data.gameState.phase, 'HAND_COMPLETE');

    // 5. Guest sai da sala via POST /api/rooms/:id/leave
    const leaveRes = await apiRequest(baseUrl, 'POST', `/api/rooms/${roomId}/leave`, {
      playerId: guestId
    });
    assert.equal(leaveRes.status, 200);
    assert.equal(leaveRes.data.ok, true);

    const roomsRes = await apiRequest(baseUrl, 'GET', '/api/rooms');
    assert.equal(roomsRes.status, 200);
    const updatedRoom = roomsRes.data.rooms.find((r) => r.id === roomId);
    assert.ok(updatedRoom);
    assert.equal(updatedRoom.humanCount, 1);
  });
});
