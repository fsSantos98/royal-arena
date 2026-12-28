import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateEquity,
  getPreflopStrength,
  analyzeBoardTexture,
  detectDraws,
  classifyPostflopHand
} from '../src/ai/equity.js';
import { RANKS } from '../src/ai/ranges.js';
import { AI_PROFILES } from '../src/ai/profiles.js';
import { decideAiAction } from '../src/ai/gtoEngine.js';
import { analyzeSpotForCoach, evaluatePlayerDecision } from '../src/ai/coach.js';
import { PokerTable } from '../src/engine/table.js';
import { SPOT_SCENARIOS } from '../src/engine/rules.js';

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

function buildMockSpot({
  mode = 'CASH',
  phase = 'PREFLOP',
  bigBlind = 2,
  ante = 0,
  totalPot = 3,
  currentBet = 2,
  communityCards = [],
  heroCards = ['As', 'Ah'],
  heroPosition = 'BTN',
  heroStack = 200,
  heroCurrentBet = 0,
  opponents = [{ seat: 1, stack: 200, currentBet: 2, status: 'ACTIVE', position: 'BB' }],
  bbSeat = 1
}) {
  const human = {
    seat: 0,
    isHuman: true,
    holeCards: heroCards,
    position: heroPosition,
    stack: heroStack,
    currentBet: heroCurrentBet,
    status: 'ACTIVE'
  };
  return {
    gameState: {
      mode,
      phase,
      bigBlind,
      ante,
      totalPot,
      currentBet,
      communityCards,
      bbSeat,
      players: [human, ...opponents]
    },
    human
  };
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

  it('getPreflopStrength cobre todas as 169 mãos canônicas com percentis reais ponderados por combos', () => {
    const seen = new Map();
    for (let r = 0; r < RANKS.length; r++) {
      for (let c = 0; c < RANKS.length; c++) {
        const cards =
          r === c
            ? [`${RANKS[r]}s`, `${RANKS[c]}h`]
            : r < c
              ? [`${RANKS[r]}s`, `${RANKS[c]}s`]
              : [`${RANKS[c]}s`, `${RANKS[r]}h`];
        const res = getPreflopStrength(cards);
        assert.ok(res.percentile >= 0.5 && res.percentile <= 99.5, `${res.canonical} fora do intervalo`);
        seen.set(res.canonical, res.percentile);
      }
    }

    assert.equal(seen.size, 169, 'Deve cobrir todas as 169 mãos canônicas');
    assert.ok(seen.get('AA') < seen.get('KK'));
    assert.ok(seen.get('KK') < seen.get('QQ'));
    assert.ok(seen.get('QQ') < seen.get('AKs'));
    assert.ok(seen.get('AKs') < seen.get('JJ'));
    assert.ok(seen.get('JJ') < seen.get('TT'));
    assert.ok(seen.get('TT') < seen.get('AKo'));
    assert.ok(seen.get('QQ') <= 2.0, `QQ deve estar no top 2%, obtido ${seen.get('QQ')}%`);
    assert.ok(seen.get('AKo') <= 5.5, `AKo deve estar no top 5.5%, obtido ${seen.get('AKo')}%`);
    assert.ok(seen.get('QTs') <= 10.0, `QTs deve estar no top 10%, obtido ${seen.get('QTs')}%`);
    assert.ok(seen.get('87s') <= 25.0, `87s deve estar no top 25%, obtido ${seen.get('87s')}%`);
    assert.ok(seen.get('72o') >= 98.0, `72o deve estar no pior 2%, obtido ${seen.get('72o')}%`);
  });

  it('detectDraws e classifyPostflopHand ignoram draws apenas do board e classificam pares/boards pareados corretamente', () => {
    // Board já tem 4 cartas em sequência (6-7-8-9), mas o herói tem 2c 2d -> NÃO é OESD do herói
    const boardOnlyStraight = detectDraws(['2c', '2d'], ['6h', '7d', '8c', '9s']);
    assert.equal(boardOnlyStraight.hasOESD, false);
    assert.equal(boardOnlyStraight.outs, 0);

    // Herói já tem Flush feito -> NÃO reportar Flush Draw
    const madeFlush = detectDraws(['Ah', 'Kh'], ['Qh', 'Jh', '2h']);
    assert.equal(madeFlush.hasFlushDraw, false);

    // Board pareado (9-9-4-2) com Ás-Rei na mão -> NÃO é Um Par forte do herói
    const pairedBoardAceHigh = classifyPostflopHand(['As', 'Kc'], ['9h', '9d', '4c', '2s']);
    assert.equal(pairedBoardAceHigh.tier, 'WEAK_SHOWDOWN');

    // Jogando apenas o board (Full House 99944 no board com 3d 2c)
    const playsBoard = classifyPostflopHand(['3d', '2c'], ['9s', '9c', '9d', '4h', '4s']);
    assert.equal(playsBoard.playsBoard, true);
    assert.notEqual(playsBoard.tier, 'MONSTER');
  });

  it('analyzeSpotForCoach calcula EV(Call) consistente com Equity vs Pot Odds e faz recomendações pré-flop GTO coerentes', () => {
    // 1. Mãos fortes no BTN sem raise prévio -> sempre RAISE (nunca FOLD)
    for (const heroCards of [
      ['As', 'Ah'],
      ['Ks', 'Kh'],
      ['Qs', 'Qh'],
      ['As', 'Ks'],
      ['Qh', 'Th']
    ]) {
      const { gameState, human } = buildMockSpot({
        phase: 'PREFLOP',
        heroCards,
        heroPosition: 'BTN',
        totalPot: 3,
        currentBet: 2
      });
      const valid = {
        canFold: true,
        canCheck: false,
        canCall: true,
        canBet: false,
        canRaise: true,
        callAmount: 2,
        minRaiseTo: 4,
        maxRaiseTo: 200
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.equal(analysis.recommendedAction, 'RAISE', `Esperado RAISE com ${heroCards.join('')} no BTN`);
      assertActionIsValid({ action: analysis.recommendedAction, amount: analysis.recommendedSize }, valid, 'COACH_BTN');
    }

    // 2. 72o no UTG e BTN -> FOLD
    for (const pos of ['UTG', 'BTN']) {
      const { gameState, human } = buildMockSpot({
        phase: 'PREFLOP',
        heroCards: ['7s', '2d'],
        heroPosition: pos,
        totalPot: 3,
        currentBet: 2
      });
      const valid = {
        canFold: true,
        canCheck: false,
        canCall: true,
        canBet: false,
        canRaise: true,
        callAmount: 2,
        minRaiseTo: 4,
        maxRaiseTo: 200
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.equal(analysis.recommendedAction, 'FOLD', `Esperado FOLD com 72o em ${pos}`);
    }

    // 3. 72o no BB com check gratuito -> CHECK (NUNCA FOLD!)
    {
      const { gameState, human } = buildMockSpot({
        phase: 'PREFLOP',
        heroCards: ['7s', '2d'],
        heroPosition: 'BB',
        heroCurrentBet: 2,
        totalPot: 4,
        currentBet: 2,
        bbSeat: 0
      });
      const valid = {
        canFold: true,
        canCheck: true,
        canCall: false,
        canBet: false,
        canRaise: true,
        callAmount: 0,
        minRaiseTo: 4,
        maxRaiseTo: 200
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.equal(analysis.recommendedAction, 'CHECK');
      assert.equal(analysis.canCheck, true);
    }

    // 4. AA enfrentando 3-Bet -> 4-Bet (RAISE ou ALL_IN), nunca FOLD e sem chamar de "3-Bet"
    {
      const { gameState, human } = buildMockSpot({
        phase: 'PREFLOP',
        heroCards: ['As', 'Ah'],
        heroPosition: 'BTN',
        heroCurrentBet: 6,
        totalPot: 25,
        currentBet: 18,
        opponents: [{ seat: 1, stack: 182, currentBet: 18, status: 'ACTIVE', position: 'BB' }]
      });
      const valid = {
        canFold: true,
        canCheck: false,
        canCall: true,
        canBet: false,
        canRaise: true,
        callAmount: 12,
        minRaiseTo: 30,
        maxRaiseTo: 200
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.ok(['RAISE', 'ALL_IN'].includes(analysis.recommendedAction), `Esperado 4-Bet/All-In com AA, obtido ${analysis.recommendedAction}`);
      assert.match(analysis.reasoning, /4-Bet|All-In/i);
    }

    // 5. Consistência matemática exata de EV(Call): evCall > 0 <=> equity > potOdds
    {
      const { gameState, human } = buildMockSpot({
        phase: 'RIVER',
        heroCards: ['7s', '2d'],
        heroPosition: 'BTN',
        totalPot: 100,
        currentBet: 50,
        communityCards: ['As', 'Kc', 'Qd', 'Jh', '9s'],
        opponents: [{ seat: 1, stack: 150, currentBet: 50, status: 'ACTIVE', position: 'BB' }]
      });
      const valid = {
        canFold: true,
        canCheck: false,
        canCall: true,
        canBet: false,
        canRaise: true,
        callAmount: 50,
        minRaiseTo: 100,
        maxRaiseTo: 200
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.ok(analysis.equityPct < analysis.potOddsPct, '72o no river deve ter equidade abaixo das pot odds');
      assert.ok(analysis.evCall < 0, `EV Call deve ser negativo quando equity < potOdds, obtido ${analysis.evCall}`);
      assert.equal(analysis.recommendedAction, 'FOLD');
    }
  });

  it('analyzeSpotForCoach pós-flop não aposta/paga River com Ás Alto ou jogando o board, e extrai valor com mãos fortes', () => {
    // 1. Ás-Rei (Ás Alto) no River sem aposta -> CHECK (não apostar por valor com carta alta!)
    {
      const { gameState, human } = buildMockSpot({
        phase: 'RIVER',
        heroCards: ['Ah', 'Ks'],
        heroPosition: 'BTN',
        totalPot: 40,
        currentBet: 0,
        communityCards: ['Jc', '8d', '5s', '3h', '2c'],
        opponents: [{ seat: 1, stack: 180, currentBet: 0, status: 'ACTIVE', position: 'BB' }]
      });
      const valid = {
        canFold: true,
        canCheck: true,
        canCall: false,
        canBet: true,
        canRaise: false,
        callAmount: 0,
        minRaiseTo: 2,
        maxRaiseTo: 180
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.equal(analysis.recommendedAction, 'CHECK', `Ás Alto no River deveria dar CHECK, obtido ${analysis.recommendedAction}`);
    }

    // 2. Ás-Nove (Ás Alto) no River enfrentando aposta do tamanho do pote -> FOLD (não dar CALL!)
    {
      const { gameState, human } = buildMockSpot({
        phase: 'RIVER',
        heroCards: ['Ah', '9c'],
        heroPosition: 'BTN',
        totalPot: 80,
        currentBet: 40,
        communityCards: ['Ks', '8d', '4c', '2h', '7s'],
        opponents: [{ seat: 1, stack: 140, currentBet: 40, status: 'ACTIVE', position: 'BB' }]
      });
      const valid = {
        canFold: true,
        canCheck: false,
        canCall: true,
        canBet: false,
        canRaise: true,
        callAmount: 40,
        minRaiseTo: 80,
        maxRaiseTo: 180
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.equal(analysis.recommendedAction, 'FOLD', `Ás Alto enfrentando pot bet no River deve dar FOLD, obtido ${analysis.recommendedAction}`);
    }

    // 3. Jogando o board (Full House no board com 3d 2c) -> CHECK
    {
      const { gameState, human } = buildMockSpot({
        phase: 'RIVER',
        heroCards: ['3d', '2c'],
        heroPosition: 'BTN',
        totalPot: 30,
        currentBet: 0,
        communityCards: ['9s', '9c', '9d', '4h', '4s'],
        opponents: [{ seat: 1, stack: 180, currentBet: 0, status: 'ACTIVE', position: 'BB' }]
      });
      const valid = {
        canFold: true,
        canCheck: true,
        canCall: false,
        canBet: true,
        canRaise: false,
        callAmount: 0,
        minRaiseTo: 2,
        maxRaiseTo: 180
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.equal(analysis.recommendedAction, 'CHECK');
    }

    // 4. Top Pair Top Kicker no Flop sem aposta -> BET
    {
      const { gameState, human } = buildMockSpot({
        phase: 'FLOP',
        heroCards: ['As', 'Ks'],
        heroPosition: 'BTN',
        totalPot: 14,
        currentBet: 0,
        communityCards: ['Ad', '7c', '2s'],
        opponents: [{ seat: 1, stack: 193, currentBet: 0, status: 'ACTIVE', position: 'BB' }]
      });
      const valid = {
        canFold: true,
        canCheck: true,
        canCall: false,
        canBet: true,
        canRaise: false,
        callAmount: 0,
        minRaiseTo: 2,
        maxRaiseTo: 193
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.equal(analysis.recommendedAction, 'BET');
    }

    // 5. Trinca (Set) no Flop enfrentando aposta -> RAISE ou ALL_IN
    {
      const { gameState, human } = buildMockSpot({
        phase: 'FLOP',
        heroCards: ['9s', '9h'],
        heroPosition: 'BTN',
        totalPot: 26,
        currentBet: 8,
        communityCards: ['9d', '7c', '2s'],
        opponents: [{ seat: 1, stack: 185, currentBet: 8, status: 'ACTIVE', position: 'BB' }]
      });
      const valid = {
        canFold: true,
        canCheck: false,
        canCall: true,
        canBet: false,
        canRaise: true,
        callAmount: 8,
        minRaiseTo: 16,
        maxRaiseTo: 193
      };
      const analysis = analyzeSpotForCoach(gameState, human, valid);
      assert.ok(['RAISE', 'ALL_IN'].includes(analysis.recommendedAction), `Set no Flop deveria dar RAISE/ALL_IN, obtido ${analysis.recommendedAction}`);
    }
  });

  it('analyzeSpotForCoach retorna apenas ações legais em todos os cenários de SPOT_TRAINER e ALL_IN_OR_FOLD', () => {
    for (const spotId of Object.keys(SPOT_SCENARIOS)) {
      const table = new PokerTable({
        mode: 'SPOT_TRAINER',
        spotScenario: spotId,
        coachEnabled: true
      });
      table.startNewHand();
      const seat = table.activeSeat;
      const valid = table.getValidActions(seat);
      const analysis = analyzeSpotForCoach(table.getState(true), table.players[seat], valid);
      assert.ok(analysis, `Análise ausente no cenário ${spotId}`);
      assertActionIsValid(
        { action: analysis.recommendedAction, amount: analysis.recommendedSize },
        valid,
        `SPOT_${spotId}`
      );
      if (valid.canCheck) {
        assert.notEqual(analysis.recommendedAction, 'FOLD', `${spotId}: nunca recomendar FOLD com canCheck=true`);
      }
    }

    // ALL_IN_OR_FOLD: AA deve ir ALL_IN, 72o deve dar FOLD
    const { gameState: aofAA, human: heroAA } = buildMockSpot({
      mode: 'ALL_IN_OR_FOLD',
      phase: 'PREFLOP',
      bigBlind: 2,
      totalPot: 3,
      currentBet: 2,
      heroCards: ['As', 'Ah'],
      heroPosition: 'BTN',
      heroStack: 20,
      opponents: [{ seat: 1, stack: 18, currentBet: 2, status: 'ACTIVE', position: 'BB' }]
    });
    const aofValid = {
      canFold: true,
      canCheck: false,
      canCall: false,
      canBet: false,
      canRaise: true,
      callAmount: 0,
      minRaiseTo: 20,
      maxRaiseTo: 20
    };
    const resAA = analyzeSpotForCoach(aofAA, heroAA, aofValid);
    assert.equal(resAA.recommendedAction, 'ALL_IN');

    const { gameState: aof72, human: hero72 } = buildMockSpot({
      mode: 'ALL_IN_OR_FOLD',
      phase: 'PREFLOP',
      bigBlind: 2,
      totalPot: 3,
      currentBet: 2,
      heroCards: ['7s', '2d'],
      heroPosition: 'UTG',
      heroStack: 20,
      opponents: [{ seat: 1, stack: 18, currentBet: 2, status: 'ACTIVE', position: 'BB' }]
    });
    const res72 = analyzeSpotForCoach(aof72, hero72, aofValid);
    assert.equal(res72.recommendedAction, 'FOLD');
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

  it('analyzeSpotForCoach e evaluatePlayerDecision retornam análises e feedbacks válidos e punem Fold gratuito', () => {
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
      canCheck: false,
      recommendedAction: 'FOLD',
      recommendedSize: 0,
      reasoning: 'Teste'
    };
    const blunderFeedback = evaluatePlayerDecision(badSpot, 'CALL', 0);
    assert.equal(blunderFeedback.grade, 'BLUNDER');

    // Fold quando canCheck === true -> SEMPRE BLUNDER!
    const freeCheckSpot = {
      equityPct: 28,
      potOddsPct: 0,
      evCall: 4,
      spr: 8,
      canCheck: true,
      recommendedAction: 'CHECK',
      recommendedSize: 0,
      reasoning: 'Check grátis'
    };
    const freeFoldFeedback = evaluatePlayerDecision(freeCheckSpot, 'FOLD', 0);
    assert.equal(freeFoldFeedback.grade, 'BLUNDER');
    assert.match(freeFoldFeedback.summary, /Check gratuitamente/i);

    // Não gerar mensagem contraditória de pot odds quando equity >= potOdds
    const rangeFoldSpot = {
      equityPct: 35,
      potOddsPct: 30,
      evCall: 1,
      spr: 10,
      canCheck: false,
      recommendedAction: 'FOLD',
      recommendedSize: 0,
      reasoning: 'Fora do range'
    };
    const rangeFeedback = evaluatePlayerDecision(rangeFoldSpot, 'CALL', 0);
    assert.equal(rangeFeedback.grade, 'MISTAKE');
    assert.doesNotMatch(rangeFeedback.summary, /estava abaixo do necessário/i);

    const optimalRangeFold = evaluatePlayerDecision(rangeFoldSpot, 'FOLD', 0);
    assert.equal(optimalRangeFold.grade, 'OPTIMAL');
    assert.match(optimalRangeFold.summary, /fora do range lucrativo/i);
  });
});

