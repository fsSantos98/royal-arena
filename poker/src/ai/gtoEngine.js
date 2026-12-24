import { randomInt } from 'node:crypto';
import { roundMoney } from '../engine/pots.js';
import { evaluateHand } from '../engine/evaluator.js';
import { getProfileConfig } from './profiles.js';
import {
  getPreflopStrength,
  analyzeBoardTexture,
  detectDraws,
  estimateEquity,
  calculatePotOdds,
  calculateSPR
} from './equity.js';

function roll(probability) {
  if (probability <= 0) return false;
  if (probability >= 1) return true;
  return randomInt(0, 10000) < probability * 10000;
}

function clampBetAmount(target, validActions, isTournament) {
  const min = validActions.minRaiseTo;
  const max = validActions.maxRaiseTo;
  const step = isTournament ? 1 : 0.5;
  let rounded = Math.round(target / step) * step;
  rounded = roundMoney(Math.max(min, Math.min(max, rounded)));
  return rounded;
}

const POSITION_OPEN_PERCENTILE = Object.freeze({
  UTG: 16,
  MP: 21,
  CO: 29,
  BTN: 46,
  SB: 40,
  BB: 35
});

function decidePreflop(gameState, player, validActions, profile) {
  const bb = gameState.bigBlind || 1;
  const stackBB = player.stack / bb;
  const { canonical, percentile, isPair, isSuited } = getPreflopStrength(player.holeCards);
  const pos = player.position || 'MP';
  const isTournament = gameState.mode === 'TOURNAMENT';
  const icmFactor =
    isTournament && gameState.tournament && gameState.tournament.playersRemaining <= 4
      ? 0.85
      : 1.0;

  // Nash Push/Fold aproximado para stacks curtos (< 12 BB)
  if (profile.usesNashPushFold && stackBB <= 12 && stackBB > 0) {
    const pushThreshold =
      (pos === 'BTN' || pos === 'SB' ? 38 : pos === 'CO' ? 28 : 20) * icmFactor;
    if (percentile <= pushThreshold) {
      if (validActions.canRaise || validActions.canBet) {
        return { action: 'ALL_IN', amount: validActions.maxRaiseTo };
      }
      if (validActions.canCall) {
        return { action: 'CALL', amount: 0 };
      }
    }
    if (validActions.canCheck) return { action: 'CHECK', amount: 0 };
    if (validActions.callAmount <= bb * 0.5 && percentile <= 48) {
      return { action: 'CALL', amount: 0 };
    }
    return { action: 'FOLD', amount: 0 };
  }

  const baseOpenPct = POSITION_OPEN_PERCENTILE[pos] || 22;
  const adjustedOpenPct = baseOpenPct * (profile.vpip / 0.25);
  const facingRaise = gameState.currentBet > bb;
  const facing3Bet = gameState.currentBet >= bb * 4.5;

  // Sem raise prévio (Open ou Limp pot)
  if (!facingRaise) {
    if (percentile <= adjustedOpenPct * 0.88) {
      const openSize = clampBetAmount(
        pos === 'BTN' || pos === 'CO' ? bb * 2.5 : bb * 3.0,
        validActions,
        isTournament
      );
      if (validActions.canRaise) {
        return { action: 'RAISE', amount: openSize };
      }
      if (validActions.canBet) {
        return { action: 'BET', amount: openSize };
      }
    }

    // Calling Station ou SB barato podem dar limp/complete
    if (
      validActions.canCall &&
      (profile.id === 'CALLING_STATION' || (pos === 'SB' && percentile <= 52))
    ) {
      return { action: 'CALL', amount: 0 };
    }

    if (validActions.canCheck) return { action: 'CHECK', amount: 0 };
    return { action: 'FOLD', amount: 0 };
  }

  // Enfrentando 3-Bet ou maior
  if (facing3Bet) {
    const fourBetRange = 4.5 * (profile.aggression || 1);
    if (percentile <= fourBetRange) {
      if (validActions.canRaise) {
        const size = clampBetAmount(gameState.currentBet * 2.4, validActions, isTournament);
        if (size >= player.currentBet + player.stack * 0.65) {
          return { action: 'ALL_IN', amount: validActions.maxRaiseTo };
        }
        return { action: 'RAISE', amount: size };
      }
      return { action: 'CALL', amount: 0 };
    }

    const call3BetRange = 13 * (1 + profile.callStationFactor);
    if (percentile <= call3BetRange && validActions.canCall) {
      return { action: 'CALL', amount: 0 };
    }
    return validActions.canCheck ? { action: 'CHECK', amount: 0 } : { action: 'FOLD', amount: 0 };
  }

  // Enfrentando Open-Raise (decidir 3-Bet, Call ou Fold)
  const threeBetValuePct = 6.5 * (profile.threeBetFreq / 0.095);
  const isThreeBetBluffHand =
    ['A5s', 'A4s', 'A3s', 'KQs', 'KJs', 'QJs', 'JTs'].includes(canonical) &&
    profile.usesMixedStrategy &&
    roll(0.38);

  if ((percentile <= threeBetValuePct || isThreeBetBluffHand) && validActions.canRaise) {
    const threeBetMult = pos === 'BTN' || pos === 'CO' ? 3.0 : 3.6;
    const size = clampBetAmount(gameState.currentBet * threeBetMult, validActions, isTournament);
    return { action: 'RAISE', amount: size };
  }

  // Defesa de BB ou Call em posição
  const potOdds = calculatePotOdds(validActions.callAmount, gameState.totalPot);
  let callThreshold = pos === 'BB' ? 34 : 22;
  if (isPair || isSuited) callThreshold += 5;
  callThreshold *= 1 + profile.callStationFactor - profile.foldToBetBias;

  if (validActions.canCall && (percentile <= callThreshold || potOdds < 0.22 && percentile <= 45)) {
    return { action: 'CALL', amount: 0 };
  }

  return validActions.canCheck ? { action: 'CHECK', amount: 0 } : { action: 'FOLD', amount: 0 };
}

function decidePostflop(gameState, player, validActions, profile) {
  const isTournament = gameState.mode === 'TOURNAMENT';
  const community = gameState.communityCards;
  const activeOpponents = Math.max(
    1,
    gameState.players.filter(
      (p) => p.seat !== player.seat && p.status !== 'FOLDED' && p.status !== 'ELIMINATED'
    ).length
  );

  const equity = estimateEquity(player.holeCards, community, activeOpponents, 350);
  const texture = analyzeBoardTexture(community);
  const draws = detectDraws(player.holeCards, community);
  const handEval = evaluateHand([...player.holeCards, ...community]);
  const spr = calculateSPR(player.stack, gameState.totalPot);
  const pot = Math.max(gameState.bigBlind, gameState.totalPot);

  // Situação 1: Pode dar Check ou Bet (sem aposta para pagar)
  if (validActions.canCheck && validActions.callAmount === 0) {
    const isStrongValue = equity >= 0.65 || handEval.category >= 2;
    const isMediumValue = equity >= 0.50;
    const isStrongDraw = draws.drawStrength === 'COMBO' || draws.drawStrength === 'STRONG';

    // Sizing GTO contextualizado pela textura do board
    let betFraction = texture.wetness === 'DRY' ? 0.33 : texture.wetness === 'MEDIUM' ? 0.58 : 0.75;
    if (gameState.phase === 'RIVER' && (handEval.category >= 3 || equity >= 0.78)) {
      betFraction = 0.85;
    }

    const canBetOrRaise = validActions.canBet || validActions.canRaise;
    if (canBetOrRaise) {
      if (isStrongValue) {
        // Mixed strategy: ocasionalmente slowplay no flop seco com monstro
        if (gameState.phase === 'FLOP' && texture.wetness === 'DRY' && profile.usesMixedStrategy && roll(0.15)) {
          return { action: 'CHECK', amount: 0 };
        }
        if (spr <= 1.15 && equity >= 0.70) {
          return { action: 'ALL_IN', amount: validActions.maxRaiseTo };
        }
        const target = clampBetAmount(pot * betFraction, validActions, isTournament);
        return { action: validActions.canBet ? 'BET' : 'RAISE', amount: target };
      }

      if (isMediumValue && roll(profile.cbetFreq)) {
        const target = clampBetAmount(pot * 0.40, validActions, isTournament);
        return { action: validActions.canBet ? 'BET' : 'RAISE', amount: target };
      }

      // Semi-blefe com draws ou blefe polarizado
      if (isStrongDraw && roll(profile.cbetFreq * 0.9)) {
        const target = clampBetAmount(pot * 0.66, validActions, isTournament);
        return { action: validActions.canBet ? 'BET' : 'RAISE', amount: target };
      }

      if (equity < 0.32 && roll(profile.bluffFreq * 0.65)) {
        const target = clampBetAmount(
          pot * (gameState.phase === 'RIVER' ? 0.85 : 0.33),
          validActions,
          isTournament
        );
        return { action: validActions.canBet ? 'BET' : 'RAISE', amount: target };
      }
    }

    return { action: 'CHECK', amount: 0 };
  }

  // Situação 2: Enfrentando aposta ou raise (callAmount > 0)
  const callAmount = validActions.callAmount;
  const potOdds = calculatePotOdds(callAmount, gameState.totalPot);
  const mdf = pot / (pot + callAmount);

  // Raise / Check-Raise por valor ou semi-blefe com combo draw
  if (validActions.canRaise) {
    const raiseValueThreshold = 0.74 - (profile.aggression - 1) * 0.05;
    const isComboSemiBluff =
      draws.drawStrength === 'COMBO' && gameState.phase !== 'RIVER' && roll(0.35);

    if (equity >= raiseValueThreshold || isComboSemiBluff) {
      if (spr <= 1.4 && equity >= 0.75) {
        return { action: 'ALL_IN', amount: validActions.maxRaiseTo };
      }
      const raiseTarget = clampBetAmount(
        gameState.currentBet * 2.6 + pot * 0.25,
        validActions,
        isTournament
      );
      if (raiseTarget >= validActions.maxRaiseTo * 0.85) {
        return { action: 'ALL_IN', amount: validActions.maxRaiseTo };
      }
      return { action: 'RAISE', amount: raiseTarget };
    }
  }

  // Implied odds bônus para draws no flop/turn
  const impliedBonus =
    gameState.phase !== 'RIVER' && draws.outs >= 8 ? 0.08 : gameState.phase !== 'RIVER' && draws.outs >= 4 ? 0.04 : 0;

  const effectiveEquity = equity + impliedBonus + profile.callStationFactor * 0.12 - profile.foldToBetBias * 0.1;

  if (validActions.canCall) {
    if (effectiveEquity >= potOdds) {
      return { action: 'CALL', amount: 0 };
    }
    // Defesa pelo MDF em spots marginais para Grandmaster GTO
    if (profile.usesMixedStrategy && equity >= potOdds * 0.82 && roll(mdf * 0.35)) {
      return { action: 'CALL', amount: 0 };
    }
  }

  return { action: 'FOLD', amount: 0 };
}

/**
 * Decide a próxima ação de um jogador IA.
 * @param {object} gameState
 * @param {object} player
 * @param {object} validActions
 * @returns {{ action: string, amount: number }}
 */
export function decideAiAction(gameState, player, validActions) {
  const profile = getProfileConfig(player.profile);

  let decision;
  if (gameState.phase === 'PREFLOP') {
    decision = decidePreflop(gameState, player, validActions, profile);
  } else {
    decision = decidePostflop(gameState, player, validActions, profile);
  }

  // Salvaguarda estrita contra ações inválidas
  if (decision.action === 'FOLD' && !validActions.canFold) {
    return { action: 'CHECK', amount: 0 };
  }
  if (decision.action === 'CHECK' && !validActions.canCheck) {
    return validActions.canCall ? { action: 'CALL', amount: 0 } : { action: 'FOLD', amount: 0 };
  }
  if (decision.action === 'CALL' && !validActions.canCall) {
    return validActions.canCheck ? { action: 'CHECK', amount: 0 } : { action: 'FOLD', amount: 0 };
  }
  if ((decision.action === 'BET' || decision.action === 'RAISE') && !validActions.canBet && !validActions.canRaise) {
    return validActions.canCall ? { action: 'CALL', amount: 0 } : { action: 'CHECK', amount: 0 };
  }

  return decision;
}
