import { roundMoney } from '../engine/pots.js';
import { evaluateHand } from '../engine/evaluator.js';
import {
  getPreflopStrength,
  analyzeBoardTexture,
  detectDraws,
  estimateEquity,
  calculatePotOdds,
  calculateSPR
} from './equity.js';

function round1(val) {
  return Math.round(val * 10) / 10;
}

/**
 * Gera a análise GTO em tempo real para o jogador humano.
 * @param {object} gameState
 * @param {object} human
 * @param {object} validActions
 */
export function analyzeSpotForCoach(gameState, human, validActions) {
  if (!human || !human.holeCards || human.holeCards.length < 2 || !validActions) {
    return null;
  }

  const activeOpponents = Math.max(
    1,
    gameState.players.filter(
      (p) => p.seat !== human.seat && p.status !== 'FOLDED' && p.status !== 'ELIMINATED'
    ).length
  );

  const equity = estimateEquity(human.holeCards, gameState.communityCards, activeOpponents, 450);
  const callAmount = validActions.callAmount || 0;
  const potOdds = calculatePotOdds(callAmount, gameState.totalPot);
  const evCall =
    callAmount > 0
      ? roundMoney(equity * (gameState.totalPot + callAmount) - (1 - equity) * callAmount)
      : roundMoney(equity * gameState.totalPot);

  const effectiveStack = Math.min(
    human.stack,
    Math.max(
      ...gameState.players
        .filter((p) => p.seat !== human.seat && p.status !== 'FOLDED' && p.status !== 'ELIMINATED')
        .map((p) => p.stack + p.currentBet),
      human.stack
    )
  );
  const spr = round1(calculateSPR(effectiveStack, gameState.totalPot));

  let recommendedAction = 'CHECK';
  let recommendedSize = 0;
  let reasoning = '';

  const isTournament = gameState.mode === 'TOURNAMENT';
  const step = isTournament ? 1 : 0.5;
  const clampSize = (raw) => {
    const rounded = Math.round(raw / step) * step;
    return roundMoney(Math.max(validActions.minRaiseTo, Math.min(validActions.maxRaiseTo, rounded)));
  };

  if (gameState.phase === 'PREFLOP') {
    const { canonical, percentile } = getPreflopStrength(human.holeCards);
    const bb = gameState.bigBlind || 1;
    const facingRaise = gameState.currentBet > bb;

    if (!facingRaise) {
      if (percentile <= 25 && (validActions.canRaise || validActions.canBet)) {
        recommendedAction = validActions.canRaise ? 'RAISE' : 'BET';
        recommendedSize = clampSize(bb * 2.5);
        reasoning = `Mão forte pré-flop (${canonical}, top ${round1(percentile)}%). Abra raise para construir o pote por valor e isolar oponentes.`;
      } else if (validActions.canCheck) {
        recommendedAction = 'CHECK';
        reasoning = `No Big Blind sem aumentos prévios, dê check para realizar sua equidade gratuitamente com ${canonical}.`;
      } else if (percentile <= 38 && validActions.canCall) {
        recommendedAction = 'CALL';
        reasoning = `Você tem boas pot odds (${round1(potOdds * 100)}%) para completar com ${canonical}.`;
      } else {
        recommendedAction = 'FOLD';
        reasoning = `${canonical} está abaixo do range GTO lucrativo para esta posição (${human.position}). Melhor preservar fichas.`;
      }
    } else {
      if (percentile <= 7 && validActions.canRaise) {
        recommendedAction = 'RAISE';
        recommendedSize = clampSize(gameState.currentBet * 3);
        reasoning = `Mão premium (${canonical}). Aplique 3-Bet por valor para extrair do range de abertura do oponente.`;
      } else if (equity >= potOdds + 0.04 && percentile <= 30 && validActions.canCall) {
        recommendedAction = 'CALL';
        reasoning = `Sua equidade estimada (${round1(equity * 100)}%) supera as pot odds (${round1(potOdds * 100)}%). Call lucrativo com EV estimado de $${evCall.toFixed(2)}.`;
      } else if (validActions.canCheck) {
        recommendedAction = 'CHECK';
        reasoning = `Dê check para ver o flop sem custo adicional.`;
      } else {
        recommendedAction = 'FOLD';
        reasoning = `Enfrentando aumento com ${canonical}, sua equidade (${round1(equity * 100)}%) não justifica o risco diante do range forte do agressor.`;
      }
    }
  } else {
    // Pós-flop
    const texture = analyzeBoardTexture(gameState.communityCards);
    const draws = detectDraws(human.holeCards, gameState.communityCards);
    const handEval = evaluateHand([...human.holeCards, ...gameState.communityCards]);
    const pot = Math.max(gameState.bigBlind, gameState.totalPot);

    if (callAmount === 0 && validActions.canCheck) {
      if (equity >= 0.62 && (validActions.canBet || validActions.canRaise)) {
        const pct = texture.wetness === 'DRY' ? 0.33 : 0.66;
        recommendedAction = validActions.canBet ? 'BET' : 'RAISE';
        recommendedSize = clampSize(pot * pct);
        reasoning = `${handEval.name} com ${round1(equity * 100)}% de equidade em board ${texture.wetness === 'DRY' ? 'seco' : 'dinâmico'}. Aposte ${Math.round(pct * 100)}% do pote por valor e proteção.`;
      } else if (draws.drawStrength === 'COMBO' || draws.drawStrength === 'STRONG') {
        if (validActions.canBet || validActions.canRaise) {
          recommendedAction = validActions.canBet ? 'BET' : 'RAISE';
          recommendedSize = clampSize(pot * 0.6);
          reasoning = `Você possui um draw forte (${draws.outs} outs, ${round1(equity * 100)}% de equidade). Semi-blefe gera fold equity imediata além da chance de acertar.`;
        } else {
          recommendedAction = 'CHECK';
          reasoning = `Controle o pote com check.`;
        }
      } else {
        recommendedAction = 'CHECK';
        reasoning = `Equidade moderada/baixa (${round1(equity * 100)}%). Check para controlar o tamanho do pote e realizar equidade.`;
      }
    } else {
      // Enfrentando aposta
      if (equity >= 0.72 && validActions.canRaise) {
        recommendedAction = 'RAISE';
        recommendedSize = clampSize(gameState.currentBet * 2.5 + pot * 0.2);
        reasoning = `Mão muito forte (${handEval.name}, ${round1(equity * 100)}% de equidade). Dê raise por valor para maximizar o pote.`;
      } else if (equity >= potOdds || (draws.outs >= 8 && equity + 0.08 >= potOdds)) {
        recommendedAction = 'CALL';
        reasoning = `Pot odds favoráveis: você precisa de ${round1(potOdds * 100)}% e tem ${round1(equity * 100)}% de equidade (EV do Call: $${evCall.toFixed(2)}).`;
      } else {
        recommendedAction = 'FOLD';
        reasoning = `Pot odds desfavoráveis: precisa de ${round1(potOdds * 100)}% de equidade, mas sua mão tem apenas ${round1(equity * 100)}%. O Call teria EV negativo.`;
      }
    }
  }

  return {
    equityPct: round1(equity * 100),
    potOddsPct: round1(potOdds * 100),
    evCall,
    spr,
    recommendedAction,
    recommendedSize,
    reasoning
  };
}

/**
 * Avalia a decisão tomada pelo jogador humano comparando com a recomendação GTO.
 * @param {object} analysis
 * @param {string} playerAction
 * @param {number} amount
 */
export function evaluatePlayerDecision(analysis, playerAction, amount = 0) {
  if (!analysis) return null;

  const rec = analysis.recommendedAction;
  const act = playerAction;
  const isAggressiveRec = rec === 'BET' || rec === 'RAISE' || rec === 'ALL_IN';
  const isAggressiveAct = act === 'BET' || act === 'RAISE' || act === 'ALL_IN';

  let grade = 'ACCEPTABLE';
  let evDelta = 0;
  let summary = '';

  if (act === rec || (isAggressiveRec && isAggressiveAct)) {
    grade = 'OPTIMAL';
    evDelta = 0;
    summary = `Decisão GTO ideal (${act}). Alinhada com sua equidade de ${analysis.equityPct}% e pot odds de ${analysis.potOddsPct}%.`;
  } else if (rec === 'FOLD' && (act === 'CALL' || isAggressiveAct)) {
    if (analysis.equityPct < analysis.potOddsPct - 15) {
      grade = 'BLUNDER';
      evDelta = roundMoney(analysis.evCall);
      summary = `Erro grave: pagar/aumentar com apenas ${analysis.equityPct}% de equidade contra pot odds de ${analysis.potOddsPct}% perde valor no longo prazo.`;
    } else {
      grade = 'MISTAKE';
      evDelta = roundMoney(analysis.evCall);
      summary = `Erro de pot odds: sua equidade (${analysis.equityPct}%) estava abaixo do necessário (${analysis.potOddsPct}%). O Fold era mais lucrativo.`;
    }
  } else if ((rec === 'CALL' || isAggressiveRec) && act === 'FOLD') {
    if (analysis.equityPct >= 60) {
      grade = 'BLUNDER';
      evDelta = roundMoney(-Math.max(0, analysis.evCall));
      summary = `Erro grave: você deu fold em uma mão muito forte com ${analysis.equityPct}% de equidade.`;
    } else {
      grade = 'MISTAKE';
      evDelta = roundMoney(-Math.max(0, analysis.evCall));
      summary = `Fold conservador demais: você tinha ${analysis.equityPct}% de equidade contra ${analysis.potOddsPct}% de pot odds.`;
    }
  } else if (isAggressiveRec && (act === 'CHECK' || act === 'CALL')) {
    grade = 'ACCEPTABLE';
    evDelta = -0.5;
    summary = `Jogada passiva aceitável (${act}), mas ${rec} extrairia mais valor com ${analysis.equityPct}% de equidade.`;
  } else {
    grade = 'ACCEPTABLE';
    evDelta = -0.25;
    summary = `Decisão aceitável (${act}), embora a linha principal GTO fosse ${rec}.`;
  }

  return {
    grade,
    playerAction: act,
    recommendedAction: rec,
    evDelta,
    summary
  };
}
