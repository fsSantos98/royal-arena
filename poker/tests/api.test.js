import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createAppServer } from '../src/server.js';
import { WalletStore } from '../src/server/walletStore.js';
import { SessionManager } from '../src/server/sessionManager.js';

async function apiRequest(baseUrl, method, endpoint, body = undefined) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

describe('HTTP API Integration', () => {
  let tmpDir;
  let walletStore;
  let sessionManager;
  let server;
  let baseUrl;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poker-qa-api-'));
    const walletPath = path.join(tmpDir, 'wallet.json');
    walletStore = new WalletStore(walletPath);
    sessionManager = new SessionManager(walletStore);
    server = createAppServer(walletStore, sessionManager);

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
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('GET /api/wallet e POST /api/wallet/topup gerenciam saldo e validam limites', async () => {
    const getRes = await apiRequest(baseUrl, 'GET', '/api/wallet');
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.ok, true);
    assert.equal(getRes.data.wallet.balance, 1000);

    // Topup inválido (< $100)
    const invalidTopup = await apiRequest(baseUrl, 'POST', '/api/wallet/topup', { amount: 50 });
    assert.equal(invalidTopup.status, 400);
    assert.equal(invalidTopup.data.ok, false);
    assert.equal(invalidTopup.data.error.code, 'INVALID_TOPUP_AMOUNT');

    // Topup válido (+$500)
    const validTopup = await apiRequest(baseUrl, 'POST', '/api/wallet/topup', { amount: 500 });
    assert.equal(validTopup.status, 200);
    assert.equal(validTopup.data.ok, true);
    assert.equal(validTopup.data.wallet.balance, 1500);
  });

  it('fluxo completo CASH: start, ocultação de cartas, action, ai-step, next-hand e cashout', async () => {
    // Iniciar Cash Game 6-Max LOW ($500)
    const startRes = await apiRequest(baseUrl, 'POST', '/api/game/start', {
      mode: 'CASH',
      tableSize: '6MAX',
      stakeId: 'LOW',
      buyIn: 500
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.data.ok, true);
    assert.equal(startRes.data.wallet.balance, 1000);

    let gs = startRes.data.gameState;
    assert.equal(gs.mode, 'CASH');
    assert.equal(gs.phase, 'PREFLOP');

    // Ocultação de holeCards das IAs antes do showdown
    const aiPlayers = gs.players.filter((p) => !p.isHuman);
    for (const ai of aiPlayers) {
      assert.deepEqual(ai.holeCards, ['??', '??']);
    }
    assert.equal(gs.players[0].holeCards.length, 2);
    assert.notEqual(gs.players[0].holeCards[0], '??');

    // Avançar IAs até ser a vez do humano ou terminar a mão
    let guard = 0;
    while (
      ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(gs.phase) &&
      gs.activeSeat !== 0 &&
      guard < 40
    ) {
      const stepRes = await apiRequest(baseUrl, 'POST', '/api/game/ai-step', {});
      assert.equal(stepRes.status, 200);
      gs = stepRes.data.gameState;
      guard++;
    }

    // Se for a vez do humano, testar ação inválida (400) e depois FOLD válido
    if (gs.activeSeat === 0) {
      const badAction = await apiRequest(baseUrl, 'POST', '/api/game/action', {
        action: 'INVALID_MOVE'
      });
      assert.equal(badAction.status, 400);
      assert.equal(badAction.data.ok, false);

      const foldRes = await apiRequest(baseUrl, 'POST', '/api/game/action', {
        action: 'FOLD'
      });
      assert.equal(foldRes.status, 200);
      gs = foldRes.data.gameState;
    }

    // Avançar IAs restantes até encerrar a mão
    guard = 0;
    while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(gs.phase) && guard < 60) {
      const stepRes = await apiRequest(baseUrl, 'POST', '/api/game/ai-step', {});
      assert.equal(stepRes.status, 200);
      gs = stepRes.data.gameState;
      guard++;
    }

    assert.ok(['SHOWDOWN', 'HAND_COMPLETE'].includes(gs.phase));

    // Iniciar próxima mão
    const nextRes = await apiRequest(baseUrl, 'POST', '/api/game/next-hand', {});
    assert.equal(nextRes.status, 200);
    assert.equal(nextRes.data.gameState.handNumber, 2);

    // Finalizar mão 2 dando fold quando possível para poder fazer cash-out
    gs = nextRes.data.gameState;
    guard = 0;
    while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(gs.phase) && guard < 80) {
      if (gs.activeSeat === 0) {
        const actRes = await apiRequest(baseUrl, 'POST', '/api/game/action', { action: 'FOLD' });
        assert.equal(actRes.status, 200);
        gs = actRes.data.gameState;
      } else {
        const stepRes = await apiRequest(baseUrl, 'POST', '/api/game/ai-step', {});
        assert.equal(stepRes.status, 200);
        gs = stepRes.data.gameState;
      }
      guard++;
    }

    const expectedCashout = gs.players[0].stack;
    const cashoutRes = await apiRequest(baseUrl, 'POST', '/api/game/cashout', {});
    assert.equal(cashoutRes.status, 200);
    assert.equal(cashoutRes.data.cashedOutAmount, expectedCashout);
    assert.equal(cashoutRes.data.wallet.balance, 1000 + expectedCashout);
  });

  it('valida fundos insuficientes no startSession e permite TRAINING e TOURNAMENT', async () => {
    // Tentar buy-in de $2500 (HIGH) quando saldo é menor -> erro INSUFFICIENT_FUNDS (400)
    const insufficient = await apiRequest(baseUrl, 'POST', '/api/game/start', {
      mode: 'CASH',
      stakeId: 'HIGH',
      buyIn: 2500
    });
    assert.equal(insufficient.status, 400);
    assert.equal(insufficient.data.ok, false);
    assert.equal(insufficient.data.error.code, 'INSUFFICIENT_FUNDS');

    // TRAINING gratuito não debita carteira e habilita coachAnalysis
    const trainingRes = await apiRequest(baseUrl, 'POST', '/api/game/start', {
      mode: 'TRAINING',
      tableSize: 'HEADS_UP'
    });
    assert.equal(trainingRes.status, 200);
    assert.equal(trainingRes.data.gameState.mode, 'TRAINING');
    assert.equal(trainingRes.data.gameState.coachEnabled, true);
    assert.ok(trainingRes.data.gameState.coachAnalysis !== null);

    // Fazer ação no TRAINING retorna coachFeedback
    const trainAct = await apiRequest(baseUrl, 'POST', '/api/game/action', {
      action: 'CALL'
    });
    assert.equal(trainAct.status, 200);
    assert.ok(trainAct.data.coachFeedback !== null);

    // Encerrar TRAINING via cashout (sem crédito)
    await apiRequest(baseUrl, 'POST', '/api/game/cashout', {});

    // Iniciar TOURNAMENT SNG_6MAX $50
    const walletBefore = (await apiRequest(baseUrl, 'GET', '/api/wallet')).data.wallet.balance;
    const tourneyRes = await apiRequest(baseUrl, 'POST', '/api/game/start', {
      mode: 'TOURNAMENT',
      tournamentType: 'SNG_6MAX',
      tournamentBuyIn: 50
    });
    assert.equal(tourneyRes.status, 200);
    assert.equal(tourneyRes.data.gameState.mode, 'TOURNAMENT');
    assert.equal(tourneyRes.data.wallet.balance, walletBefore - 50);

    // Ação sem campo "action" retorna 400 MISSING_ACTION
    const missingAction = await apiRequest(baseUrl, 'POST', '/api/game/action', {});
    assert.equal(missingAction.status, 400);
    assert.equal(missingAction.data.error.code, 'MISSING_ACTION');
  });
});
