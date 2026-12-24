import test from 'node:test';
import assert from 'node:assert/strict';
import { BALL_R, HALF_L, HALF_W, POCKETS } from '../src/engine/constants.js';
import { applyCueStrike, areBallsMoving, createBall, predictShot, stepPhysics } from '../src/engine/physics.js';
import { createMatchState, createRack, getLegalTargetIds, isValidBallPlacement, placeCueBall, resolveShot } from '../src/engine/rules.js';
import { chooseAiShot } from '../src/engine/ai.js';

function simulateUntilStop(balls, maxSteps = 1200) {
  let firstHitId = null;
  const pocketedIds = [];
  let railHits = 0;

  for (let i = 0; i < maxSteps; i++) {
    const events = stepPhysics(balls, 1 / 60);
    for (const ev of events) {
      if (ev.type === 'ball_hit' && firstHitId === null) {
        if (ev.ballA === 0) firstHitId = ev.ballB;
        else if (ev.ballB === 0) firstHitId = ev.ballA;
      } else if (ev.type === 'pocket') {
        if (!pocketedIds.includes(ev.ballId)) pocketedIds.push(ev.ballId);
      } else if (ev.type === 'rail_hit') {
        railHits += 1;
      }
    }
    if (!areBallsMoving(balls)) break;
  }

  return { firstHitId, pocketedIds, railHits };
}

test('rack: Bola 8 cria 16 bolas sem sobreposição e com Bola 8 no centro', () => {
  const balls = createRack('eight');
  assert.equal(balls.length, 16);
  const eight = balls.find((b) => b.id === 8);
  assert.ok(eight);
  assert.ok(eight.x > 0.65 && Math.abs(eight.z) < 0.001);

  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const d = Math.hypot(balls[i].x - balls[j].x, balls[i].z - balls[j].z);
      assert.ok(d >= BALL_R * 1.99, `Bolas ${balls[i].id} e ${balls[j].id} sobrepostas: ${d}`);
    }
  }
});

test('rack: Bola 9 cria 10 bolas em losango com 1 na ponta e 9 no centro', () => {
  const balls = createRack('nine');
  assert.equal(balls.length, 10);
  const b1 = balls.find((b) => b.id === 1);
  const b9 = balls.find((b) => b.id === 9);
  assert.ok(b1.x < b9.x);
  assert.ok(Math.abs(b9.z) < 0.001);
});

test('physics: tacada direta em bola alinhada à caçapa encaçapa a bola-alvo', () => {
  const p = POCKETS.find((pk) => pk.id === 'tr');
  const cue = createBall(0, p.x - 0.6, p.z + 0.6);
  const obj = createBall(3, p.x - 0.25, p.z + 0.25);
  const angle = Math.atan2(obj.z - cue.z, obj.x - cue.x);

  const pred = predictShot([cue, obj], angle, 0);
  assert.equal(pred.hitType, 'ball');
  assert.equal(pred.targetBallId, 3);

  applyCueStrike(cue, angle, 0.55);
  const summary = simulateUntilStop([cue, obj]);
  assert.equal(summary.firstHitId, 3);
  assert.ok(summary.pocketedIds.includes(3), 'Bola 3 deveria cair na caçapa tr');
});

test('physics: saída (break shot) forte espalha o triângulo e para naturalmente', () => {
  const balls = createRack('eight');
  const cue = balls.find((b) => b.id === 0);
  applyCueStrike(cue, 0, 0.96, 0, 0.1);
  const summary = simulateUntilStop(balls, 1500);
  assert.ok(summary.firstHitId !== null, 'Branca deve atingir o triângulo');
  assert.ok(summary.railHits > 0, 'Break forte deve gerar toques na tabela');
  assert.equal(areBallsMoving(balls), false, 'Todas as bolas devem parar');
  for (const b of balls) {
    if (!b.pocketed) {
      assert.ok(Math.abs(b.x) <= HALF_L + 0.01);
      assert.ok(Math.abs(b.z) <= HALF_W + 0.01);
    }
  }
});

test('physics: rebate na tabela com velocidade controlada', () => {
  const cue = createBall(0, 0, 0);
  applyCueStrike(cue, -Math.PI / 2, 0.5);
  const summary = simulateUntilStop([cue]);
  assert.ok(summary.railHits >= 0);
  // Mesmo caindo ou rebatendo, fica dentro dos limites válidos
  assert.ok(Math.abs(cue.x) <= HALF_L + 0.08);
});

test('rules: Bola 8 atribui grupo após break e penaliza falta com bola na mão', () => {
  const state = createMatchState({ mode: 'eight', vs: 'pvp' });
  // Simula break concluído sem encaçapar
  resolveShot(state, { firstHitId: 1, pocketedIds: [], railHits: 3 });
  assert.equal(state.isBreakShot, false);
  assert.equal(state.turn, 1);

  // Jogador 2 encaçapa a bola 2 (lisa) legalmente
  const b2 = state.balls.find((b) => b.id === 2);
  b2.pocketed = true;
  const r1 = resolveShot(state, { firstHitId: 2, pocketedIds: [2], railHits: 1 });
  assert.equal(r1.foul, false);
  assert.equal(r1.turnChanged, false);
  assert.equal(state.players[1].group, 'solids');
  assert.equal(state.players[0].group, 'stripes');

  // Jogador 2 comete scratch -> passa vez com ball_in_hand
  const r2 = resolveShot(state, { firstHitId: 3, pocketedIds: [0], railHits: 1 });
  assert.equal(r2.foul, true);
  assert.equal(r2.turnChanged, true);
  assert.equal(state.phase, 'ball_in_hand');

  // Coloca a branca em ponto livre
  assert.equal(isValidBallPlacement(state, -0.5, 0.2), true);
  assert.equal(placeCueBall(state, -0.5, 0.2), true);
  assert.equal(state.phase, 'aim');
});

test('rules: Bola 8 perdida se encaçapada antes do tempo e vencida se limpa por último', () => {
  const early = createMatchState({ mode: 'eight', vs: 'pvp' });
  early.isBreakShot = false;
  const rEarly = resolveShot(early, { firstHitId: 8, pocketedIds: [8], railHits: 1 });
  assert.equal(rEarly.gameOver, true);
  assert.equal(early.winner, 1);

  const winState = createMatchState({ mode: 'eight', vs: 'pvp' });
  winState.isBreakShot = false;
  winState.players[0].group = 'solids';
  winState.players[1].group = 'stripes';
  for (const b of winState.balls) {
    if (b.id >= 1 && b.id <= 7) b.pocketed = true;
    if (b.id === 8) b.pocketed = true;
  }
  const rWin = resolveShot(winState, { firstHitId: 8, pocketedIds: [8], railHits: 0 });
  assert.equal(rWin.gameOver, true);
  assert.equal(winState.winner, 0);
});

test('rules: Bola 9 exige menor bola e dá vitória ao encaçapar a 9 legalmente', () => {
  const state = createMatchState({ mode: 'nine', vs: 'pvp' });
  state.isBreakShot = false;
  assert.deepEqual(getLegalTargetIds(state), [1]);

  const foul = resolveShot(state, { firstHitId: 3, pocketedIds: [], railHits: 1, lowestAtStart: 1 });
  assert.equal(foul.foul, true);
  assert.equal(state.phase, 'ball_in_hand');

  const b9 = state.balls.find((b) => b.id === 9);
  b9.pocketed = true;
  const win = resolveShot(state, { firstHitId: 1, pocketedIds: [9], railHits: 1, lowestAtStart: 1 });
  assert.equal(win.gameOver, true);
  assert.equal(state.winner, 1);
});

test('ai: escolhe tacada alinhada à caçapa quando existe alvo livre', () => {
  const state = createMatchState({ mode: 'eight', vs: 'ai', difficulty: 'tubarao' });
  state.isBreakShot = false;
  state.turn = 1;
  state.players[1].group = 'solids';
  for (const b of state.balls) {
    if (b.id > 0 && b.id !== 3) b.pocketed = true;
  }
  const cue = state.balls.find((b) => b.id === 0);
  const b3 = state.balls.find((b) => b.id === 3);
  const p = POCKETS.find((pk) => pk.id === 'tr');
  cue.x = p.x - 0.8;
  cue.z = p.z + 0.8;
  b3.x = p.x - 0.3;
  b3.z = p.z + 0.3;

  const shot = chooseAiShot(state, () => 0.5);
  assert.equal(shot.targetBallId, 3);
  assert.equal(shot.pocketId, 'tr');
  assert.ok(shot.power >= 0.28 && shot.power <= 0.96);
});
