import test from 'node:test';
import assert from 'node:assert/strict';
import { PokerTable } from '../src/engine/table.js';
import { BOSS_RUSH_STAGES } from '../src/engine/rules.js';

test('v3: ALL_IN_OR_FOLD inicia 4-Max 10BB e permite apenas FOLD ou ALL-IN', () => {
  const table = new PokerTable({ mode: 'ALL_IN_OR_FOLD' });
  table.startNewHand();
  const state = table.getState();

  assert.equal(state.mode, 'ALL_IN_OR_FOLD');
  assert.equal(state.tableSize, '4MAX');
  assert.equal(state.players.length, 4);
  assert.equal(state.smallBlind, 0.5);
  assert.equal(state.bigBlind, 1);

  const valid = table.getValidActions(table.activeSeat);
  assert.equal(valid.canFold, true);
  assert.equal(valid.canCheck, false);
  assert.equal(valid.canBet, false);
  assert.equal(valid.canRaise, true);
  assert.equal(valid.minRaiseTo, valid.maxRaiseTo);

  // Primeiro jogador vai all-in; o próximo deve poder apenas FOLD ou CALL (all-in)
  table.applyAction(table.activeSeat, 'ALL_IN');
  const nextValid = table.getValidActions(table.activeSeat);
  assert.equal(nextValid.canFold, true);
  assert.equal(nextValid.canCheck, false);
  assert.equal(nextValid.canBet, false);
  assert.equal(nextValid.canRaise, false);
  assert.equal(nextValid.canCall, true);
});

test('v3: BOSS_RUSH inicia no Estágio 1 (NIT) e avança até o Estágio 5 ao eliminar cada Boss', () => {
  const table = new PokerTable({ mode: 'BOSS_RUSH' });
  table.startNewHand();

  let state = table.getState();
  assert.equal(state.mode, 'BOSS_RUSH');
  assert.equal(state.tableSize, 'HEADS_UP');
  assert.equal(state.bossRush.stage, 1);
  assert.equal(state.bossRush.bossName, BOSS_RUSH_STAGES[0].name);
  assert.equal(table.players[1].profile, 'NIT');

  // Simular eliminação do Boss em cada estágio 1..4 -> avança para 2..5
  for (let expectedStage = 2; expectedStage <= 5; expectedStage++) {
    table.players[1].stack = 0;
    table._checkBossRushProgression();
    state = table.getState();
    assert.equal(state.bossRush.stage, expectedStage);
    assert.equal(state.bossRush.bossName, BOSS_RUSH_STAGES[expectedStage - 1].name);
    assert.equal(table.players[1].profile, BOSS_RUSH_STAGES[expectedStage - 1].profile);
    assert.equal(table.players[1].stack, 200);
    assert.equal(table.players[0].stack, 200);
  }

  // Eliminar o Boss 5 (Grandmaster GTO) -> vitória final
  table.players[1].stack = 0;
  table._checkBossRushProgression();
  state = table.getState();
  assert.equal(state.bossRush.defeatedAll, true);
  assert.equal(state.bossRush.justDefeated.finalVictory, true);
});

test('v3: botChat é gerado quando uma IA dá ALL_IN, RAISE grande ou FOLD após raise', () => {
  const table = new PokerTable({ mode: 'CASH', tableSize: 'HEADS_UP', stakeId: 'LOW' });
  table.startNewHand();

  // Forçar vez do bot (seat 1) e aplicar ALL_IN
  table.activeSeat = 1;
  table.pendingAiTurn = true;
  table.applyAction(1, 'ALL_IN');

  const state = table.getState();
  assert.ok(state.botChat);
  assert.equal(state.botChat.seat, 1);
  assert.equal(typeof state.botChat.text, 'string');
  assert.ok(state.botChat.text.length > 0);
  assert.equal(state.botChat.mood, 'hyped');
});
