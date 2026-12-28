import { roundMoney } from '../engine/pots.js';
import {
  getPreflopStrength,
  analyzeBoardTexture,
  detectDraws,
  classifyPostflopHand,
  estimateEquity,
  calculatePotOdds,
  calculateSPR
} from './equity.js';

function round1(val) {
  return Math.round(val * 10) / 10;
}

function formatEvText(val, isTournament) {
  const num = Number(val || 0);
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  const abs = Math.abs(num);
  return isTournament ? `${sign}${Math.round(abs)} fichas` : `${sign}$${abs.toFixed(2)}`;
}

const POSITION_OPEN_PCT = Object.freeze({
  UTG: 17,
  MP: 22,
  CO: 30,
  BTN: 46,
  SB: 42,
  BB: 35
});

const SHORT_STACK_PUSH_PCT = Object.freeze({
  UTG: 18,
  MP: 24,
  CO: 34,
  BTN: 52,
  SB: 60,
  BB: 42
});

const THREE_BET_POLAR_BLUFFS = new Set(['A5s', 'A4s', 'A3s', 'A2s']);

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

  const opponents = (gameState.players || []).filter(
    (p) => p.seat !== human.seat && p.status !== 'FOLDED' && p.status !== 'ELIMINATED'
  );
  const activeOpponents = Math.max(1, opponents.length);
  const isHeadsUp = activeOpponents === 1;
  const isTournament = gameState.mode === 'TOURNAMENT';
  const isAllInOrFold = gameState.mode === 'ALL_IN_OR_FOLD';

  const bb = Math.max(0.01, Number(gameState.bigBlind || 1));
  const totalPot = Math.max(0, Number(gameState.totalPot || 0));
  const callAmount = validActions.canCall ? Math.max(0, Number(validActions.callAmount || 0)) : 0;
  const potOdds = calculatePotOdds(callAmount, totalPot);

  const maxOppRemaining = opponents.length
    ? Math.max(
        ...opponents.map(
          (p) => Number(p.stack || 0) + Math.max(0, Number(p.currentBet || 0) - Number(human.currentBet || 0))
        )
      )
    : Number(human.stack || 0);
  const effectiveStack = Math.max(0, Math.min(Number(human.stack || 0), maxOppRemaining));

  const maxOppTotal = opponents.length
    ? Math.max(...opponents.map((p) => Number(p.stack || 0) + Number(p.currentBet || 0)))
    : Number(human.stack || 0) + Number(human.currentBet || 0);
  const effectiveTotalStack = Math.min(Number(human.stack || 0) + Number(human.currentBet || 0), maxOppTotal);
  const stackBB = effectiveTotalStack / bb;
  const spr = round1(calculateSPR(effectiveStack, Math.max(bb, totalPot)));

  const currentBet = Number(gameState.currentBet || 0);
  const heroCurrentBet = Number(human.currentBet || 0);
  const pos = human.position || 'MP';

  // Determinar o contexto de ação e o modelo de range do adversário
  const isPreflop = gameState.phase === 'PREFLOP';
  const isShortStack = isAllInOrFold || stackBB <= (gameState.ante > 0 ? 15.5 : 14);
  const facingRaisePreflop = isPreflop && currentBet > bb * 1.01;
  const facing3BetPreflop =
    facingRaisePreflop &&
    (currentBet >= bb * 6.5 || (heroCurrentBet > bb * 1.01 && currentBet > heroCurrentBet));
  const facingAllIn =
    (facingRaisePreflop || callAmount > 0) &&
    (!validActions.canRaise || callAmount >= Number(human.stack || 0) * 0.85);

  const facingBetPostflop = !isPreflop && callAmount > 0 && !validActions.canCheck;
  const facingRaisePostflop = facingBetPostflop && heroCurrentBet > 0;

  let opponentRange = 'RANDOM';
  if (isPreflop) {
    if (facing3BetPreflop || (!isShortStack && facingRaisePreflop && facingAllIn && currentBet >= bb * 15)) {
      opponentRange = 'PREFLOP_3BET';
    } else if (facingRaisePreflop) {
      opponentRange = 'PREFLOP_OPEN';
    }
  } else if (facingRaisePostflop) {
    opponentRange = 'POSTFLOP_RAISE';
  } else if (facingBetPostflop) {
    opponentRange = 'POSTFLOP_BET';
  }

  const equity = estimateEquity(human.holeCards, gameState.communityCards, activeOpponents, 500, {
    opponentRange
  });

  // Fórmula exata de EV(Call):
  //   Se ganhar (prob = equity), lucro líquido = totalPot.
  //   Se perder (prob = 1 - equity), perda líquida = callAmount.
  //   Logo EV(Call) > 0 <=> equity > callAmount / (totalPot + callAmount) = potOdds.
  const evCall =
    callAmount > 0
      ? roundMoney(equity * totalPot - (1 - equity) * callAmount)
      : roundMoney(equity * totalPot);

  const eqPct = round1(equity * 100);
  const poPct = round1(potOdds * 100);
  const evStr = formatEvText(evCall, isTournament);

  const step = isTournament ? 1 : 0.5;
  const minR = Number(validActions.minRaiseTo || bb);
  const maxR = Number(validActions.maxRaiseTo || minR);
  const clampSize = (raw) => {
    const rounded = Math.round(raw / step) * step;
    return roundMoney(Math.max(minR, Math.min(maxR, rounded)));
  };

  let recommendedAction = 'CHECK';
  let recommendedSize = 0;
  let reasoning = '';

  if (isPreflop) {
    const { canonical, percentile, isPair, isSuited } = getPreflopStrength(human.holeCards);
    const pctLabel = round1(percentile);
    const limpersCount = !facingRaisePreflop
      ? opponents.filter((p) => Number(p.currentBet || 0) >= bb * 0.99 && p.seat !== gameState.bbSeat).length
      : 0;

    // 1. Modo All-In or Fold ou Short Stack (<= 14 BB, ou <= 15.5 BB com ante)
    if (isShortStack) {
      const basePush = isHeadsUp && (pos === 'BTN' || pos === 'SB') ? 68 : SHORT_STACK_PUSH_PCT[pos] || 28;

      if (!facingRaisePreflop) {
        if (percentile <= basePush && (validActions.canRaise || validActions.canBet)) {
          recommendedAction = 'ALL_IN';
          recommendedSize = maxR;
          reasoning = `Stack efetivo curto (${round1(stackBB)} BB) em ${pos} com ${canonical} (top ${pctLabel}%). Push All-In lucrativo pela tabela Nash para maximizar fold equity.`;
        } else if (validActions.canCheck) {
          recommendedAction = 'CHECK';
          reasoning = `No Big Blind sem aumentos, dê check gratuito com ${canonical} para ver o flop sem arriscar o stack.`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `Com ${round1(stackBB)} BB em ${pos}, ${canonical} (top ${pctLabel}%) está fora do range lucrativo de Push All-In. Melhor esperar um spot melhor.`;
        }
      } else if (facingAllIn || isAllInOrFold) {
        const canProfitableCall =
          percentile <= 5 ||
          (equity >= potOdds + 0.015 && percentile <= (isHeadsUp ? 45 : 28));
        if (canProfitableCall && (validActions.canCall || validActions.canRaise)) {
          if (validActions.canCall) {
            recommendedAction = 'CALL';
            reasoning = `Com ${canonical} (top ${pctLabel}%), sua equidade estimada (${eqPct}%) supera as pot odds (${poPct}%) com EV de ${evStr}. Pague o All-In.`;
          } else {
            recommendedAction = 'ALL_IN';
            recommendedSize = maxR;
            reasoning = `Mão forte (${canonical}, top ${pctLabel}%) com ${eqPct}% de equidade. Vá All-In por valor.`;
          }
        } else if (validActions.canCheck) {
          recommendedAction = 'CHECK';
          reasoning = `Dê check gratuito para ver o flop com ${canonical}.`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `Enfrentando All-In com ${canonical}, sua equidade (${eqPct}%) fica abaixo do necessário (${poPct}% de pot odds). Fold disciplinado.`;
        }
      } else {
        // Short stack enfrentando open-raise normal (re-steal / shove ou defend BB)
        const reshovePct = pos === 'BB' || pos === 'SB' || pos === 'BTN' ? 18 : 13;
        if (
          (percentile <= reshovePct || (THREE_BET_POLAR_BLUFFS.has(canonical) && stackBB <= 13)) &&
          validActions.canRaise
        ) {
          recommendedAction = 'ALL_IN';
          recommendedSize = maxR;
          reasoning = `Com ${round1(stackBB)} BB e ${canonical} (top ${pctLabel}%), aplicar 3-Bet All-In (re-steal) gera excelente fold equity e valor.`;
        } else if (
          pos === 'BB' &&
          validActions.canCall &&
          equity >= potOdds + 0.02 &&
          percentile <= 38
        ) {
          recommendedAction = 'CALL';
          reasoning = `No Big Blind com boas pot odds (${poPct}%) e ${eqPct}% de equidade, pague com ${canonical} para defender o blind.`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `Com stack curto (${round1(stackBB)} BB) e ${canonical}, não há equidade ou fold equity suficiente contra o open-raise (${eqPct}% vs ${poPct}%).`;
        }
      }
    } else if (!facingRaisePreflop) {
      // 2. Deep Stack sem raise prévio (Unopened ou com limpers)
      const openCutoff =
        isHeadsUp && (pos === 'BTN' || pos === 'SB') ? 76 : POSITION_OPEN_PCT[pos] || 24;

      if (validActions.canCheck) {
        // BB sem aumentos prévios (limpers ou walk)
        if (percentile <= 14 && validActions.canRaise) {
          recommendedAction = 'RAISE';
          recommendedSize = clampSize(bb * (3 + Math.min(3, limpersCount)));
          reasoning = `Mão muito forte (${canonical}, top ${pctLabel}%) no Big Blind. Aplique iso-raise por valor para punir limpers e construir o pote.`;
        } else {
          recommendedAction = 'CHECK';
          reasoning = `No Big Blind sem aumentos prévios, dê check com ${canonical} para ver o flop gratuitamente e realizar sua equidade.`;
        }
      } else if (percentile <= openCutoff && (validActions.canRaise || validActions.canBet)) {
        const openMult =
          limpersCount > 0
            ? 3 + Math.min(3, limpersCount)
            : pos === 'BTN' || pos === 'CO' || isHeadsUp
              ? 2.5
              : 3.0;
        recommendedAction = validActions.canRaise ? 'RAISE' : 'BET';
        recommendedSize = clampSize(bb * openMult);
        reasoning =
          limpersCount > 0
            ? `Mão forte (${canonical}, top ${pctLabel}%) em ${pos}. Dê iso-raise para isolar o(s) limper(s) e assumir a iniciativa.`
            : `Mão dentro do range de abertura GTO em ${pos} (${canonical}, top ${pctLabel}%). Abra raise para construir o pote por valor e tomar a iniciativa.`;
      } else if (pos === 'SB' && validActions.canCall && percentile <= 58) {
        recommendedAction = 'CALL';
        reasoning = `No Small Blind com pot odds excelentes (${poPct}%), complete com ${canonical} para ver o flop por meio blind.`;
      } else if (
        limpersCount > 0 &&
        validActions.canCall &&
        (isPair || isSuited) &&
        percentile <= openCutoff + 15 &&
        potOdds <= 0.28
      ) {
        recommendedAction = 'CALL';
        reasoning = `Em pote com limper e boas pot odds (${poPct}%), ${canonical} tem ótimo potencial implícito para pagar e jogar o flop.`;
      } else {
        recommendedAction = 'FOLD';
        reasoning = `${canonical} (top ${pctLabel}%) está fora do range GTO lucrativo para abrir em ${pos}. Melhor preservar fichas.`;
      }
    } else if (facing3BetPreflop) {
      // 3. Enfrentando 3-Bet / 4-Bet
      if (percentile <= 1.8 || canonical === 'AKo') {
        // AA, KK, QQ, AKs, AKo
        if (validActions.canRaise && !facingAllIn) {
          const fourBetSize = clampSize(currentBet * 2.4);
          if (fourBetSize >= maxR * 0.85) {
            recommendedAction = 'ALL_IN';
            recommendedSize = maxR;
            reasoning = `Mão de topo absoluto (${canonical}, top ${pctLabel}%). Vá All-In por valor contra a 3-Bet.`;
          } else {
            recommendedAction = 'RAISE';
            recommendedSize = fourBetSize;
            reasoning = `Mão de topo absoluto (${canonical}, top ${pctLabel}%). Aplique 4-Bet por valor contra o range de 3-Bet do adversário.`;
          }
        } else if (validActions.canCall) {
          recommendedAction = 'CALL';
          reasoning = `Com ${canonical} (top ${pctLabel}%), pague com ampla vantagem sobre o range de 3-Bet/All-In (${eqPct}% de equidade).`;
        }
      } else if (
        validActions.canCall &&
        percentile <= (pos === 'BTN' || pos === 'BB' ? 14 : 11) &&
        (equity >= potOdds - 0.02 || percentile <= 7)
      ) {
        recommendedAction = 'CALL';
        reasoning = `${canonical} (top ${pctLabel}%) é forte o suficiente para defender contra a 3-Bet (equidade ${eqPct}% vs ${poPct}% de pot odds).`;
      } else if (validActions.canCheck) {
        recommendedAction = 'CHECK';
        reasoning = `Dê check para ver o flop sem custo adicional.`;
      } else {
        recommendedAction = 'FOLD';
        reasoning = `Enfrentando 3-Bet forte com ${canonical}, sua equidade contra o range apertado do agressor (${eqPct}%) não justifica pagar (${poPct}% de pot odds).`;
      }
    } else {
      // 4. Enfrentando Open-Raise
      const isLatePos = pos === 'BTN' || pos === 'SB' || pos === 'BB';
      const threeBetValueCutoff = isHeadsUp ? 14 : isLatePos ? 9 : 6.5;
      const isPolarThreeBet =
        THREE_BET_POLAR_BLUFFS.has(canonical) && ['BTN', 'SB', 'BB', 'CO'].includes(pos) && !facingAllIn;

      if (facingAllIn) {
        if (
          validActions.canCall &&
          (percentile <= 6 || (equity >= potOdds + 0.02 && percentile <= 18))
        ) {
          recommendedAction = 'CALL';
          reasoning = `Com ${canonical} (top ${pctLabel}%), sua equidade (${eqPct}%) supera as pot odds (${poPct}%) contra o All-In. Call lucrativo (${evStr}).`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `Contra All-In pré-flop, ${canonical} tem apenas ${eqPct}% de equidade diante de ${poPct}% de pot odds. Melhor dar fold.`;
        }
      } else if ((percentile <= threeBetValueCutoff || isPolarThreeBet) && validActions.canRaise) {
        const mult = pos === 'BTN' || pos === 'CO' ? 3.0 : 3.5;
        recommendedAction = 'RAISE';
        recommendedSize = clampSize(currentBet * mult);
        reasoning =
          isPolarThreeBet && percentile > threeBetValueCutoff
            ? `${canonical} é um excelente 3-Bet blefe polarizado em ${pos} (possui blocker de Ás e jogabilidade suited pós-flop).`
            : `Mão premium (${canonical}, top ${pctLabel}%). Aplique 3-Bet por valor para extrair do range de abertura do oponente.`;
      } else if (validActions.canCall) {
        let callCutoff = pos === 'BB' ? 42 : pos === 'BTN' ? 28 : 20;
        if (isHeadsUp && pos === 'BB') callCutoff = 62;
        if (isPair || isSuited) callCutoff += pos === 'BB' ? 10 : 7;

        const priceOk = equity >= potOdds - 0.035;
        if (percentile <= callCutoff && priceOk) {
          recommendedAction = 'CALL';
          reasoning = `${canonical} defende lucrativamente em ${pos} contra o open-raise (equidade ${eqPct}% vs pot odds ${poPct}%, EV ${evStr}).`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `Enfrentando aumento em ${pos} com ${canonical}, a mão fica dominada pelo range do agressor (equidade ${eqPct}% vs ${poPct}% de pot odds).`;
        }
      } else if (validActions.canCheck) {
        recommendedAction = 'CHECK';
        reasoning = `Dê check para ver o flop sem custo adicional.`;
      } else {
        recommendedAction = 'FOLD';
        reasoning = `Enfrentando aumento com ${canonical}, o fold preserva fichas contra o range forte do agressor.`;
      }
    }
  } else {
    // ====================================================
    // PÓS-FLOP (FLOP, TURN, RIVER)
    // ====================================================
    const texture = analyzeBoardTexture(gameState.communityCards);
    const draws = detectDraws(human.holeCards, gameState.communityCards);
    const handInfo = classifyPostflopHand(human.holeCards, gameState.communityCards);
    const { tier, handEval, labelPt, playsBoard } = handInfo;
    const isRiver = gameState.phase === 'RIVER';
    const isMultiway = activeOpponents >= 2;
    const pot = Math.max(bb, totalPot);
    const fairShare = 1 / (activeOpponents + 1);
    const equityRatio = equity / fairShare;
    const wetLabel =
      texture.wetness === 'DRY' ? 'seco' : texture.wetness === 'WET' ? 'molhado' : 'coordenado';
    const canBetOrRaise = Boolean(validActions.canBet || validActions.canRaise);

    if (callAmount === 0 && validActions.canCheck) {
      // Situação 1: Sem aposta para pagar (Check ou Bet)
      if (tier === 'MONSTER' && canBetOrRaise) {
        const pct = isRiver ? 0.75 : texture.wetness === 'DRY' ? 0.40 : 0.66;
        if (spr <= 1.05 && equity >= 0.72) {
          recommendedAction = 'ALL_IN';
          recommendedSize = maxR;
          reasoning = `Mão muito forte (${labelPt}, ${eqPct}% de equidade) com SPR baixo (${spr}). Vá All-In por valor máximo.`;
        } else {
          recommendedAction = validActions.canBet ? 'BET' : 'RAISE';
          recommendedSize = clampSize(pot * pct);
          reasoning = `Mão muito forte (${labelPt}, ${eqPct}% de equidade) em board ${wetLabel}. Aposte ${Math.round(pct * 100)}% do pote por valor máximo.`;
        }
      } else if (tier === 'STRONG' && canBetOrRaise && (equity >= 0.56 || equityRatio >= 1.45)) {
        const pct = isRiver ? 0.55 : texture.wetness === 'DRY' ? 0.35 : 0.60;
        recommendedAction = validActions.canBet ? 'BET' : 'RAISE';
        recommendedSize = clampSize(pot * pct);
        reasoning = `${labelPt} com ótima equidade (${eqPct}%) em board ${wetLabel}. Aposte ${Math.round(pct * 100)}% do pote por valor e proteção.`;
      } else if (
        !isRiver &&
        (draws.drawStrength === 'COMBO' ||
          (draws.drawStrength === 'STRONG' && (!isMultiway || equity >= 0.34))) &&
        canBetOrRaise
      ) {
        recommendedAction = validActions.canBet ? 'BET' : 'RAISE';
        recommendedSize = clampSize(pot * 0.60);
        reasoning = `Draw forte (${draws.outs} outs, ${eqPct}% de equidade). Aposte 60% do pote como semi-blefe para gerar fold equity imediata além das chances de acertar.`;
      } else if (
        tier === 'MEDIUM' &&
        canBetOrRaise &&
        !isMultiway &&
        ((isRiver && equity >= 0.72) || (!isRiver && texture.wetness === 'DRY' && equity >= 0.58))
      ) {
        const pct = 0.33;
        recommendedAction = validActions.canBet ? 'BET' : 'RAISE';
        recommendedSize = clampSize(pot * pct);
        reasoning = `${labelPt} com boa vantagem (${eqPct}%) em board ${wetLabel}. Uma aposta pequena (33% do pote) extrai valor fino e nega equidade.`;
      } else {
        recommendedAction = 'CHECK';
        if (playsBoard) {
          reasoning = `Você está jogando apenas o board (${labelPt}). Dê check para não inflar o pote sem mão própria.`;
        } else if (tier === 'WEAK_SHOWDOWN' || tier === 'MEDIUM') {
          reasoning = `${labelPt} (${eqPct}% de equidade) tem valor de showdown moderado. Dê check para controlar o pote e evitar um check-raise difícil.`;
        } else if (!isRiver && draws.hasGutshot) {
          reasoning = `Apenas gutshot (4 outs, ${eqPct}% de equidade). Dê check para ver a próxima carta de graça.`;
        } else {
          reasoning = `Sem mão feita forte (${labelPt}, ${eqPct}% de equidade). Check para preservar fichas e controlar o pote.`;
        }
      }
    } else {
      // Situação 2: Enfrentando aposta ou raise (callAmount > 0)
      const impliedBonus =
        !isRiver && draws.drawStrength === 'COMBO'
          ? 0.10
          : !isRiver && draws.outs >= 8
            ? 0.07
            : !isRiver && draws.outs >= 4
              ? 0.03
              : 0;

      if (tier === 'MONSTER') {
        if (validActions.canRaise && !facingAllIn && equity >= 0.72) {
          const raiseTarget = clampSize(currentBet * 2.6 + pot * 0.2);
          if (spr <= 1.2 || raiseTarget >= maxR * 0.85) {
            recommendedAction = 'ALL_IN';
            recommendedSize = maxR;
            reasoning = `Mão monstro (${labelPt}, ${eqPct}% de equidade contra o range do agressor). Vá All-In por valor para maximizar o pote.`;
          } else {
            recommendedAction = 'RAISE';
            recommendedSize = raiseTarget;
            reasoning = `Mão monstro (${labelPt}, ${eqPct}% de equidade contra o range de aposta). Dê raise por valor para construir o pote.`;
          }
        } else if (validActions.canCall) {
          recommendedAction = 'CALL';
          reasoning = `Mão muito forte (${labelPt}, ${eqPct}% de equidade vs ${poPct}% de pot odds). Pague com EV amplamente positivo (${evStr}).`;
        }
      } else if (tier === 'STRONG') {
        if (validActions.canRaise && !isRiver && !facingRaisePostflop && !facingAllIn && equity >= 0.76) {
          recommendedAction = 'RAISE';
          recommendedSize = clampSize(currentBet * 2.5 + pot * 0.15);
          reasoning = `${labelPt} com domínio sobre o board (${eqPct}% de equidade). Dê raise por valor e proteção contra draws.`;
        } else if (validActions.canCall && (equity >= potOdds - 0.02 || (!isRiver && equity >= potOdds - 0.05))) {
          recommendedAction = 'CALL';
          reasoning = `${labelPt} tem boa equidade (${eqPct}%) contra o range do agressor (pot odds ${poPct}%, EV ${evStr}). Call sólido.`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `Apesar de ${labelPt}, a aposta grande e o board perigoso reduzem sua equidade para ${eqPct}% (abaixo de ${poPct}% de pot odds). Fold disciplinado.`;
        }
      } else if (!isRiver && (draws.drawStrength === 'COMBO' || draws.drawStrength === 'STRONG')) {
        if (
          draws.drawStrength === 'COMBO' &&
          validActions.canRaise &&
          !facingRaisePostflop &&
          !facingAllIn &&
          equity >= 0.44
        ) {
          recommendedAction = 'RAISE';
          recommendedSize = clampSize(currentBet * 2.5);
          reasoning = `Combo draw poderoso (${draws.outs} outs, ${eqPct}% de equidade). Dê semi-blefe raise para pressionar o agressor e ganhar de duas formas.`;
        } else if (validActions.canCall && equity + impliedBonus >= potOdds) {
          recommendedAction = 'CALL';
          reasoning = `Draw forte (${draws.outs} outs): sua equidade (${eqPct}%) somada às implied odds justifica pagar contra ${poPct}% de pot odds.`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `A aposta é cara demais para seu draw (${draws.outs} outs, ${eqPct}% de equidade contra ${poPct}% de pot odds). Melhor dar fold.`;
        }
      } else if (tier === 'MEDIUM') {
        if (validActions.canCall && equity + impliedBonus >= potOdds) {
          recommendedAction = 'CALL';
          reasoning = `Pot odds favoráveis com ${labelPt}: sua equidade (${eqPct}%) supera os ${poPct}% necessários (EV Call: ${evStr}).`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `${labelPt} tem equidade (${eqPct}%) abaixo das pot odds (${poPct}%) frente ao range forte do agressor. O Call teria EV negativo (${evStr}).`;
        }
      } else if (tier === 'WEAK_SHOWDOWN') {
        const isRiverHighCard = isRiver && handEval.category === 0;
        const betRatioToPrevPot = pot > callAmount ? callAmount / Math.max(bb, pot - callAmount) : 1;

        if (isRiverHighCard && betRatioToPrevPot > 0.35) {
          recommendedAction = 'FOLD';
          reasoning = `Com apenas ${labelPt} no River enfrentando aposta relevante, você raramente vence o range de valor do adversário (${eqPct}% vs ${poPct}%). Fold claro.`;
        } else if (validActions.canCall && !playsBoard && equity + impliedBonus >= potOdds + 0.04) {
          recommendedAction = 'CALL';
          reasoning = `Aposta barata (${poPct}% de pot odds): ${labelPt} tem equidade (${eqPct}%) suficiente para um bluff-catch lucrativo.`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `${labelPt} é fraca demais frente à aposta (${eqPct}% de equidade vs ${poPct}% de pot odds). Melhor dar fold e evitar EV negativo.`;
        }
      } else {
        // AIR
        if (!isRiver && draws.hasGutshot && validActions.canCall && potOdds <= 0.16) {
          recommendedAction = 'CALL';
          reasoning = `Aposta muito pequena (${poPct}% de pot odds): vale pagar barato com gutshot (4 outs) pelas implied odds.`;
        } else {
          recommendedAction = 'FOLD';
          reasoning = `Sem mão feita ou draw forte (${labelPt}, ${eqPct}% de equidade vs ${poPct}% de pot odds). Fold disciplinado evita EV negativo (${evStr}).`;
        }
      }
    }
  }

  // ====================================================
  // SALVAGUARDA ESTRITA CONTRA AÇÕES INVÁLIDAS OU ABSURDAS
  // ====================================================
  if (recommendedAction === 'FOLD' && validActions.canCheck) {
    recommendedAction = 'CHECK';
    recommendedSize = 0;
    reasoning = 'Como você pode dar Check gratuitamente, nunca dê Fold — veja a próxima carta sem custo.';
  }

  if (recommendedAction === 'BET' || recommendedAction === 'RAISE') {
    if (recommendedSize >= maxR && maxR > 0) {
      recommendedAction = 'ALL_IN';
      recommendedSize = maxR;
    } else if (recommendedAction === 'BET' && !validActions.canBet) {
      if (validActions.canRaise) {
        recommendedAction = 'RAISE';
        recommendedSize = clampSize(recommendedSize || minR);
      } else {
        recommendedAction = validActions.canCheck ? 'CHECK' : validActions.canCall ? 'CALL' : 'FOLD';
        recommendedSize = 0;
      }
    } else if (recommendedAction === 'RAISE' && !validActions.canRaise) {
      if (validActions.canBet) {
        recommendedAction = 'BET';
        recommendedSize = clampSize(recommendedSize || minR);
      } else {
        recommendedAction = validActions.canCall ? 'CALL' : validActions.canCheck ? 'CHECK' : 'FOLD';
        recommendedSize = 0;
      }
    }
  }

  if (recommendedAction === 'ALL_IN' && !validActions.canRaise && !validActions.canBet) {
    recommendedAction = validActions.canCall ? 'CALL' : validActions.canCheck ? 'CHECK' : 'FOLD';
    recommendedSize = 0;
  }

  if (recommendedAction === 'CALL' && !validActions.canCall) {
    if (validActions.canCheck) {
      recommendedAction = 'CHECK';
      recommendedSize = 0;
    } else if (validActions.canRaise && isAllInOrFold) {
      recommendedAction = 'ALL_IN';
      recommendedSize = maxR;
    } else {
      recommendedAction = 'FOLD';
      recommendedSize = 0;
    }
  }

  if (recommendedAction === 'CHECK' && !validActions.canCheck) {
    recommendedAction = validActions.canCall && equity >= potOdds ? 'CALL' : 'FOLD';
    recommendedSize = 0;
  }

  if (recommendedAction === 'FOLD' || recommendedAction === 'CHECK' || recommendedAction === 'CALL') {
    recommendedSize = 0;
  }

  return {
    equityPct: eqPct,
    potOddsPct: poPct,
    evCall,
    spr,
    canCheck: Boolean(validActions.canCheck),
    callAmount,
    phase: gameState.phase,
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
  const act = String(playerAction || '').toUpperCase();
  const isAggressiveRec = rec === 'BET' || rec === 'RAISE' || rec === 'ALL_IN';
  const isAggressiveAct = act === 'BET' || act === 'RAISE' || act === 'ALL_IN';

  let grade = 'ACCEPTABLE';
  let evDelta = 0;
  let summary = '';

  // Foldar quando podia dar Check gratuitamente é sempre um erro grave
  if (act === 'FOLD' && analysis.canCheck) {
    grade = 'BLUNDER';
    evDelta = roundMoney(-Math.max(0.5, Number(analysis.evCall || 0)));
    summary = 'Erro grave: você deu Fold quando podia dar Check gratuitamente e realizar sua equidade sem custo.';
  } else if (act === rec || (isAggressiveRec && isAggressiveAct)) {
    grade = 'OPTIMAL';
    evDelta = 0;
    if (act === 'FOLD' && analysis.potOddsPct > 0 && analysis.equityPct >= analysis.potOddsPct) {
      summary = `Decisão GTO ideal (FOLD). Apesar das pot odds (${analysis.potOddsPct}%), essa mão realiza mal sua equidade pós-flop e está fora do range lucrativo.`;
    } else {
      summary =
        analysis.potOddsPct > 0
          ? `Decisão GTO ideal (${act}). Alinhada com sua equidade de ${analysis.equityPct}% e pot odds de ${analysis.potOddsPct}%.`
          : `Decisão GTO ideal (${act}). Alinhada com sua equidade estimada de ${analysis.equityPct}%.`;
    }
  } else if (rec === 'FOLD' && (act === 'CALL' || isAggressiveAct)) {
    const eqBelowOdds = analysis.potOddsPct > 0 && analysis.equityPct < analysis.potOddsPct;
    const rawEvLoss = Number(analysis.evCall || 0) < 0 ? roundMoney(analysis.evCall) : -1;

    if (analysis.potOddsPct > 0 && analysis.equityPct < analysis.potOddsPct - 15) {
      grade = 'BLUNDER';
      evDelta = rawEvLoss;
      summary = `Erro grave: pagar/aumentar com apenas ${analysis.equityPct}% de equidade contra pot odds de ${analysis.potOddsPct}% perde valor no longo prazo.`;
    } else if (eqBelowOdds) {
      grade = 'MISTAKE';
      evDelta = rawEvLoss;
      summary = `Erro de pot odds: sua equidade (${analysis.equityPct}%) estava abaixo do necessário (${analysis.potOddsPct}%). O Fold era mais lucrativo.`;
    } else {
      grade = 'MISTAKE';
      evDelta = rawEvLoss;
      summary = `Jogada fora do range GTO (${act}): nesta posição e contra o range do adversário, o Fold preservava mais fichas no longo prazo.`;
    }
  } else if ((rec === 'CALL' || isAggressiveRec) && act === 'FOLD') {
    const lostEv = roundMoney(-Math.max(0.5, Number(analysis.evCall || 0)));
    if (analysis.equityPct >= 60) {
      grade = 'BLUNDER';
      evDelta = lostEv;
      summary = `Erro grave: você deu Fold em uma mão muito forte com ${analysis.equityPct}% de equidade.`;
    } else {
      grade = 'MISTAKE';
      evDelta = lostEv;
      summary =
        analysis.potOddsPct > 0
          ? `Fold conservador demais: você tinha ${analysis.equityPct}% de equidade contra ${analysis.potOddsPct}% de pot odds.`
          : `Fold conservador demais: sua mão tinha força suficiente (${analysis.equityPct}% de equidade) para entrar no pote com ${rec}.`;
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
