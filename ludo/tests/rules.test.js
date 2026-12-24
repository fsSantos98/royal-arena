import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLORS,
  COLOR_META,
  OUTER_TRACK,
  HOME_COLUMNS,
  BASE_SLOTS,
  SAFE_INDICES,
  FINISH_REL_POS,
  toAbsTrackIndex,
  getTokenGridPos,
} from '../src/engine/boardCoords.js';
import {
  createGameState,
  rollDice,
  applyMove,
  getCurrentPlayer,
  getLegalMoves,
} from '../src/engine/rules.js';
import { chooseAiMove, getBotReaction } from '../src/engine/ai.js';

test('boardCoords: 52 casas externas únicas e conectadas em loop fechado', () => {
  assert.equal(OUTER_TRACK.length, 52);
  const seen = new Set();
  for (let i = 0; i < OUTER_TRACK.length; i++) {
    const cur = OUTER_TRACK[i];
    const next = OUTER_TRACK[(i + 1) % OUTER_TRACK.length];
    const key = `${cur.row},${cur.col}`;
    assert.equal(seen.has(key), false, `Casa duplicada em ${key}`);
    seen.add(key);

    const dr = Math.abs(cur.row - next.row);
    const dc = Math.abs(cur.col - next.col);
    const chebyshev = Math.max(dr, dc);
    assert.equal(chebyshev, 1, `Salto inválido entre idx ${i} e ${(i + 1) % 52}`);
  }
});

test('boardCoords: todas as retas finais se conectam às casas de entrada e ao centro', () => {
  for (const color of COLORS) {
    const meta = COLOR_META[color];
    assert.equal(HOME_COLUMNS[color].length, 5);
    assert.equal(BASE_SLOTS[color].length, 4);

    const entry = OUTER_TRACK[meta.entryIndex];
    const firstHome = HOME_COLUMNS[color][0];
    assert.equal(Math.abs(entry.row - firstHome.row) + Math.abs(entry.col - firstHome.col), 1);

    for (let i = 0; i < 4; i++) {
      const a = HOME_COLUMNS[color][i];
      const b = HOME_COLUMNS[color][i + 1];
      assert.equal(Math.abs(a.row - b.row) + Math.abs(a.col - b.col), 1);
    }

    const lastHome = HOME_COLUMNS[color][4];
    const centerDist = Math.abs(lastHome.row - 7) + Math.abs(lastHome.col - 7);
    assert.equal(centerDist, 2);

    assert.equal(toAbsTrackIndex(color, 0), meta.startIndex);
    assert.equal(toAbsTrackIndex(color, 50), meta.entryIndex);
    assert.equal(toAbsTrackIndex(color, 51), null);
    assert.ok(getTokenGridPos(color, FINISH_REL_POS, 0));
  }
});

test('rules: sair da base exige tirar 6 e concede rodada extra', () => {
  const state = createGameState({ mode: 'classic' });

  const r1 = rollDice(state, 3);
  assert.equal(r1.skipped, true);
  assert.equal(r1.reason, 'no_moves');
  assert.equal(getCurrentPlayer(state).color, 'green');

  const r2 = rollDice(state, 6);
  assert.equal(r2.skipped, false);
  assert.equal(r2.legalMoves.length, 4);

  const { event } = applyMove(state, 'green-0');
  assert.equal(event.toRel, 0);
  assert.equal(event.extraTurn, true);
  assert.equal(getCurrentPlayer(state).color, 'green');
});

test('rules: captura envia peça inimiga para a base e concede turno extra', () => {
  const state = createGameState({ mode: 'classic' });
  const redToken = state.tokens.find((t) => t.id === 'red-0');
  const greenToken = state.tokens.find((t) => t.id === 'green-0');

  // Coloca Rubi em abs 14 (não é segura; saída Esmeralda é 13)
  redToken.relPos = 10; // abs 10
  greenToken.relPos = 1; // abs 14 (13 + 1)

  rollDice(state, 4);
  const { event } = applyMove(state, 'red-0');
  assert.deepEqual(event.capturedIds, ['green-0']);
  assert.equal(greenToken.relPos, -1);
  assert.equal(event.extraTurn, true);
  assert.equal(getCurrentPlayer(state).color, 'red');
});

test('rules: casas estrela e escudos bloqueiam capturas', () => {
  const state = createGameState({ mode: 'powers' });
  const redToken = state.tokens.find((t) => t.id === 'red-0');
  const greenToken = state.tokens.find((t) => t.id === 'green-0');

  // Casa 8 é estrela segura
  assert.equal(SAFE_INDICES.has(8), true);
  redToken.relPos = 5; // abs 5
  greenToken.relPos = (8 - 13 + 52) % 52; // abs 8
  const safeMoves = getLegalMoves(state, 'red', 3);
  const safeMove = safeMoves.find((m) => m.tokenId === 'red-0');
  assert.equal(safeMove.captures.length, 0);

  // Escudo em casa comum também impede captura
  greenToken.relPos = 1; // abs 14
  greenToken.shielded = true;
  redToken.relPos = 10; // abs 10
  const shieldedMoves = getLegalMoves(state, 'red', 4);
  const shieldedMove = shieldedMoves.find((m) => m.tokenId === 'red-0');
  assert.equal(shieldedMove.captures.length, 0);
});

test('rules: chegada exige dado exato e três 6 seguidos passam a vez', () => {
  const state = createGameState({ mode: 'classic' });
  const redToken = state.tokens.find((t) => t.id === 'red-0');
  redToken.relPos = 54;

  // Tirou 5 -> passaria de 56, então não há lance válido
  const over = rollDice(state, 5);
  assert.equal(over.skipped, true);
  assert.equal(getCurrentPlayer(state).color, 'green');

  // Testa penalidade de três 6 consecutivos
  state.currentTurnIndex = 0;
  state.phase = 'roll';
  state.consecutiveSixes = 2;
  const triple = rollDice(state, 6);
  assert.equal(triple.skipped, true);
  assert.equal(triple.reason, 'triple_six');
  assert.equal(getCurrentPlayer(state).color, 'green');
});

test('rules: modo Turbo inicia com 1 peça em jogo e modo Poderes ativa Boost', () => {
  const turbo = createGameState({ mode: 'turbo' });
  assert.equal(turbo.tokensPerPlayer, 3);
  assert.equal(turbo.tokens.filter((t) => t.color === 'red' && t.relPos === 0).length, 1);

  const powers = createGameState({ mode: 'powers' });
  const redToken = powers.tokens.find((t) => t.id === 'red-0');
  redToken.relPos = 2; // abs 2 -> tira 2 cai em abs 4 (BOOST_2) -> avança até 6
  rollDice(powers, 2);
  const { event } = applyMove(powers, 'red-0');
  assert.equal(event.triggeredPowerUp?.type, 'BOOST_2');
  assert.equal(redToken.relPos, 6);
});

test('rules: condição de vitória e ranking final funcionam', () => {
  const state = createGameState({
    mode: 'turbo',
    players: [
      { color: 'red', type: 'human', name: 'Rubi' },
      { color: 'blue', type: 'bot', name: 'Safira' },
    ],
  });

  const redTokens = state.tokens.filter((t) => t.color === 'red');
  redTokens[0].relPos = FINISH_REL_POS;
  redTokens[1].relPos = FINISH_REL_POS;
  redTokens[2].relPos = 55;
  state.players[0].finishedCount = 2;

  rollDice(state, 1);
  const { event } = applyMove(state, 'red-2');
  assert.equal(event.playerWon, true);
  assert.equal(event.gameOver, true);
  assert.equal(state.phase, 'finished');
  assert.deepEqual(state.rankings, ['red', 'blue']);
});

test('ai: escolhe lance de chegada ou captura com prioridade e gera reação', () => {
  const state = createGameState({ mode: 'classic' });
  const r0 = state.tokens.find((t) => t.id === 'red-0');
  const r1 = state.tokens.find((t) => t.id === 'red-1');
  const g0 = state.tokens.find((t) => t.id === 'green-0');

  r0.relPos = 53; // com 3 finaliza em 56
  r1.relPos = 11; // com 3 cai em 14
  g0.relPos = 1; // abs 14

  rollDice(state, 3);
  const choice = chooseAiMove(state, 'ruthless');
  assert.equal(choice.tokenId, 'red-0');
  assert.equal(choice.finishes, true);

  const msg = getBotReaction('capture', () => 0);
  assert.equal(typeof msg, 'string');
  assert.ok(msg.length > 0);
});

test('rules: sair com 1 ou 6 e barreira real intransponível funcionam', () => {
  const state = createGameState({ mode: 'classic', exitOnOneOrSix: true, strictBlockade: true });
  const r1 = rollDice(state, 1);
  assert.equal(r1.skipped, false);
  assert.equal(r1.legalMoves.length, 4);
  applyMove(state, 'red-0');

  // Cria barreira verde em abs 3 (2 peças verdes na mesma casa não-segura)
  const g0 = state.tokens.find((t) => t.id === 'green-0');
  const g1 = state.tokens.find((t) => t.id === 'green-1');
  const red0 = state.tokens.find((t) => t.id === 'red-0');
  g0.relPos = (3 - 13 + 52) % 52; // abs 3
  g1.relPos = (3 - 13 + 52) % 52; // abs 3
  red0.relPos = 1; // abs 1

  const blocked = getLegalMoves(state, 'red', 4).find((m) => m.tokenId === 'red-0');
  assert.equal(blocked, undefined, 'Não pode atravessar barreira real adversária');
});

test('rules: modo Equipes 2x2 impede fogo amigo e permite mover peça do parceiro', () => {
  const state = createGameState({ mode: 'teams' });
  assert.equal(state.teamsEnabled, true);

  const red0 = state.tokens.find((t) => t.id === 'red-0');
  const yellow0 = state.tokens.find((t) => t.id === 'yellow-0');
  red0.relPos = 1; // abs 1
  yellow0.relPos = (4 - 26 + 52) % 52; // abs 4 (parceiro!)

  const allyMove = getLegalMoves(state, 'red', 3).find((m) => m.tokenId === 'red-0');
  assert.equal(allyMove.captures.length, 0, 'Não deve capturar parceiro de equipe');

  // Quando Rubi termina todas as peças, passa a mover as peças do Ouro (parceiro)
  const redPlayer = state.players.find((p) => p.color === 'red');
  state.tokens.filter((t) => t.color === 'red').forEach((t) => { t.relPos = FINISH_REL_POS; });
  redPlayer.finishedCount = state.tokensPerPlayer;

  const mateRoll = rollDice(state, 2);
  assert.equal(mateRoll.skipped, false);
  assert.ok(mateRoll.legalMoves.every((m) => m.color === 'yellow'));
});

test('rules: modo 2 dados permite gastar cada dado separadamente', () => {
  const state = createGameState({ mode: 'turbo', twoDice: true });
  const r = rollDice(state, [2, 3]);
  assert.deepEqual(r.rolls, [2, 3]);
  assert.equal(state.phase, 'move');
  assert.equal(state.diceValues.length, 2);

  // Move com o primeiro dado (2)
  const ev1 = applyMove(state, 'red-0');
  assert.equal(ev1.state.phase, 'move', 'Segundo dado ainda deve estar disponível');
  assert.deepEqual(ev1.state.diceValues, [3]);

  // Move com o segundo dado (3)
  const ev2 = applyMove(state, 'red-0');
  assert.equal(ev2.event.toRel, 5);
  assert.equal(getCurrentPlayer(state).color, 'green');
});

test('rules: pontuação da Mini-Copa premia pódio e maior capturador', async () => {
  const { scoreCupRound } = await import('../src/engine/rules.js');
  const state = createGameState({ mode: 'classic' });
  state.rankings = ['red', 'green', 'yellow', 'blue'];
  state.players.find((p) => p.color === 'green').captures = 3;

  const standings = scoreCupRound(state, {});
  assert.equal(standings.red.points, 4);
  assert.equal(standings.green.points, 3); // 2 pelo 2º lugar + 1 bônus capturas
  assert.equal(standings.yellow.points, 1);
  assert.equal(standings.blue.points, 0);
});

test('ai: no modo Equipes 2x2 não trata parceiro como ameaça de captura', async () => {
  const { scoreMove } = await import('../src/engine/ai.js');
  const teamsState = createGameState({ mode: 'teams' });
  const red0 = teamsState.tokens.find((t) => t.id === 'red-0');
  const yellow0 = teamsState.tokens.find((t) => t.id === 'yellow-0');
  const green0 = teamsState.tokens.find((t) => t.id === 'green-0');

  // Coloca Rubi em abs 1 (fora de perigo) indo para abs 6 (à frente de abs 2, distância 4)
  red0.relPos = 1;
  yellow0.relPos = (2 - 26 + 52) % 52;
  green0.relPos = -1;

  const moveAheadOfAbs2 = { tokenId: 'red-0', color: 'red', fromRel: 1, toRel: 6, destAbs: 6, exitsBase: false, finishes: false, captures: [], landsSafe: false, powerUp: null };
  const scoreMate = scoreMove(teamsState, moveAheadOfAbs2);

  // Move Ouro para longe e coloca Verde (inimigo) exatamente no mesmo lugar (abs 2)
  yellow0.relPos = -1;
  green0.relPos = (2 - 13 + 52) % 52;
  const scoreEnemy = scoreMove(teamsState, moveAheadOfAbs2);

  assert.ok(scoreMate > scoreEnemy, 'IA não deve penalizar parada à frente de parceiro como se fosse inimigo');
});

