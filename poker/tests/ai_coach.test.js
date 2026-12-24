import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { estimateEquity, getPreflopStrength, analyzeBoardTexture, detectDraws } from '../src/ai/equity.js';
import { AI_PROFILES } from '../src/ai/profiles.js';
import { decideAiAction } from '../src/ai/gtoEngine.js';
import { analyzeSpotForCoach, evaluatePlayerDecision } from '../src/ai/coach.js';
import { PokerTable } from '../src/engine/table.js';

function assertActionIsValid(decision, validActions, profileId) {
  assert.ok(decision && typeof decision.action === 'string', `${profileId}: ação ausente`);
  assert.equal(Number.isNaN(decision.amount), false, `${profileId}: amount é NaN`);

  const act = decision.action;
  if (act === 'FOLD') {
    assert.equal(validActions.canFold, true, `${profileId}: FOLD não permitido`);
  } else if (act === 'CHECK') {
    assert.equal(validActions.canCheck, true, `${profileId}: CHECK não permitido`);
  } else if (act === 'CALL') {
    assert.equal(validActions.canCall, true, `${profileId}: CALL não permitido`);
  } else if (act === 'BET') {
    assert.equal(validActions.canBet, true, `${profileId}: BET não permitido`);
    assert.ok(
      decision.amount >= validActions.minRaiseTo && decision.amount <= validActions.maxRaiseTo,
      `${profileId}: BET ${decision.amount} fora de [${validActions.minRaiseTo}, ${validActions.maxRaiseTo}]`
    );
  } else if (act === 'RAISE') {
    assert.equal(validActions.canRaise, true, `${profileId}: RAISE não permitido`);
    assert.ok(
      decision.amount >= validActions.minRaiseTo && decision.amount <= validActions.maxRaiseTo,
      `${profileId}: RAISE ${decision.amount} fora de [${validActions.minRaiseTo}, ${validActions.maxRaiseTo}]`
    );
  } else if (act === 'ALL_IN') {
    assert.ok(
      validActions.canBet || validActions.canRaise || validActions.canCall,
      `${profileId}: ALL_IN não permitido`
    );
  } else {
    assert.fail(`${profileId}: ação desconhecida ${act}`);
  }
}

describe('AI Engine & GTO Coach', () => {
  it('estimateEquity retorna valores coerentes entre 0 e 1 (AA > 80% vs 1 oponente aleatório, 72o < 45%)', () => {
    const aaEq = estimateEquity(['As', 'Ah'], [], 1, 800);
    const trashEq = estimateEquity(['7s', '2d'], [], 1, 800);

    assert.ok(aaEq >= 0 && aaEq <= 1);
    assert.ok(aaEq > 0.8, `Esperado AA > 0.80, obtido ${aaEq}`);
    assert.ok(trashEq >= 0 && trashEq <= 1);
    assert.ok(trashEq < 0.45, `Esperado 72o < 0.45, obtido ${trashEq}`);
    assert.ok(aaEq > trashEq);

    // No river com Royal Flush garantido -> equidade = 1.0
    const royalEq = estimateEquity(['As', 'Ks'], ['Qs', 'Js', 'Ts', '2d', '3c'], 2, 200);
    assert.equal(royalEq, 1);

    // Auxiliares pré-flop e pós-flop
    const aaPreflop = getPreflopStrength(['As', 'Ah']);
    const sevenTwo = getPreflopStrength(['7s', '2d']);
    assert.ok(aaPreflop.strength > sevenTwo.strength);
    assert.ok(aaPreflop.percentile < sevenTwo.percentile);

    const texture = analyzeBoardTexture(['9h', '8h', '7h']);
    assert.equal(texture.isMonotone, true);
    assert.equal(texture.isConnected, true);
    assert.equal(texture.wetness, 'WET');

    const draws = detectDraws(['Ah', 'Kh'], ['Qh', 'Jh', '2c']);
    assert.equal(draws.hasFlushDraw, true);
  });

  it('decideAiAction retorna apenas ações válidas para todos os perfis em Pré-flop e Pós-flop', () => {
    const profileIds = Object.keys(AI_PROFILES);

    for (const profileId of profileIds) {
      const table = new PokerTable({
        mode: 'CASH',
        tableSize: '6MAX',
        stakeId: 'LOW',
        buyIn: 500,
        opponentProfile: profileId
      });
      table.startNewHand();

      // Executar uma mão completa deixando IAs agirem e humano dar check/call/fold
      let steps = 0;
      while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(table.phase) && steps < 100) {
        steps++;
        if (table.pendingStreetAdvance) {
          table.advanceStreet();
          continue;
        }
        const seat = table.activeSeat;
        const player = table.players[seat];
        const valid = table.getValidActions(seat);

        if (player.isHuman) {
          if (valid.canCheck) table.applyAction(seat, 'CHECK');
          else if (valid.canCall) table.applyAction(seat, 'CALL');
          else table.applyAction(seat, 'FOLD');
        } else {
          const snapshot = table.getState(true);
          const decision = decideAiAction(snapshot, player, valid);
          assertActionIsValid(decision, valid, profileId);
          table.applyAction(seat, decision.action, decision.amount);
        }
      }

      assert.ok(
        ['SHOWDOWN', 'HAND_COMPLETE'].includes(table.phase),
        `${profileId}: mão deveria finalizar, fase atual: ${table.phase}`
      );
    }
  });

  it('analyzeSpotForCoach e evaluatePlayerDecision retornam análises e feedbacks válidos', () => {
    const table = new PokerTable({
      mode: 'TRAINING',
      tableSize: 'HEADS_UP',
      coachEnabled: true
    });
    table.startNewHand();

    // Garantir que é a vez do humano (em Heads-up mão 1, seat 0 é SB/BTN e age primeiro)
    assert.equal(table.activeSeat, 0);
    const valid = table.getValidActions(0);
    const analysis = analyzeSpotForCoach(table.getState(true), table.players[0], valid);

    assert.ok(analysis);
    assert.ok(analysis.equityPct >= 0 && analysis.equityPct <= 100);
    assert.ok(analysis.potOddsPct >= 0 && analysis.potOddsPct <= 100);
    assert.equal(Number.isNaN(analysis.evCall), false);
    assert.equal(Number.isNaN(analysis.spr), false);
    assert.ok(['FOLD', 'CHECK', 'CALL', 'BET', 'RAISE', 'ALL_IN'].includes(analysis.recommendedAction));
    assert.ok(typeof analysis.reasoning === 'string' && analysis.reasoning.length > 0);

    // Avaliar decisão igual à recomendada -> OPTIMAL
    const optimalFeedback = evaluatePlayerDecision(
      analysis,
      analysis.recommendedAction,
      analysis.recommendedSize
    );
    assert.equal(optimalFeedback.grade, 'OPTIMAL');
    assert.equal(optimalFeedback.recommendedAction, analysis.recommendedAction);
    assert.ok(typeof optimalFeedback.summary === 'string' && optimalFeedback.summary.length > 0);

    // Avaliar erro claro (ex: recomenda FOLD com equidade baixa, jogador dá CALL)
    const badSpot = {
      equityPct: 10,
      potOddsPct: 40,
      evCall: -25,
      spr: 5,
      recommendedAction: 'FOLD',
      recommendedSize: 0,
      reasoning: 'Teste'
    };
    const blunderFeedback = evaluatePlayerDecision(badSpot, 'CALL', 0);
    assert.equal(blunderFeedback.grade, 'BLUNDER');
  });
});
