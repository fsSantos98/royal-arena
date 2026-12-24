import { PokerTable } from '../engine/table.js';
import {
  CASH_STAKES,
  TOURNAMENT_BUYINS,
  TOURNAMENT_TYPES,
  SPOT_SCENARIOS
} from '../engine/rules.js';
import { roundMoney } from '../engine/pots.js';
import { analyzeSpotForCoach, evaluatePlayerDecision } from '../ai/coach.js';
import { defaultWalletStore, WalletError } from './walletStore.js';
import { defaultHandHistoryStore } from './handHistoryStore.js';

const GRADE_SEVERITY = Object.freeze({
  OPTIMAL: 1,
  ACCEPTABLE: 2,
  MISTAKE: 3,
  BLUNDER: 4
});

function computeWorstGrade(actions) {
  let worst = null;
  let maxSev = 0;
  for (const act of actions || []) {
    const g = act.coachFeedback?.grade;
    if (g && (GRADE_SEVERITY[g] || 0) > maxSev) {
      maxSev = GRADE_SEVERITY[g];
      worst = g;
    }
  }
  return worst;
}

export class GameError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export class SessionManager {
  constructor(walletStore = defaultWalletStore, handHistoryStore = undefined) {
    this.walletStore = walletStore;
    this.handHistoryStore =
      handHistoryStore !== undefined
        ? handHistoryStore
        : walletStore.isSqlite
          ? defaultHandHistoryStore
          : null;
    this.activeTable = null;
    this._handStatsRecordedForHand = 0;
    this._handHistorySavedForHand = 0;
  }

  _updateCoachIfHumanTurn() {
    const t = this.activeTable;
    if (!t || !t.coachEnabled) return;
    if (t.activeSeat === 0 && ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(t.phase)) {
      const valid = t.getValidActions(0);
      t.coachAnalysis = analyzeSpotForCoach(t.getState(true), t.players[0], valid);
    } else {
      t.coachAnalysis = null;
    }
  }

  async _handleHandOrTournamentCompletion() {
    const t = this.activeTable;
    if (!t) return;

    const isHandEnd = ['SHOWDOWN', 'HAND_COMPLETE', 'TOURNAMENT_OVER'].includes(t.phase);
    if (!isHandEnd) return;

    if (
      this._handStatsRecordedForHand !== t.handNumber &&
      t.mode !== 'TRAINING' &&
      t.mode !== 'SPOT_TRAINER' &&
      t.mode !== 'ALL_IN_OR_FOLD' &&
      t.mode !== 'BOSS_RUSH'
    ) {
      this._handStatsRecordedForHand = t.handNumber;
      const human = t.players[0];
      const wagered = t.mode === 'CASH' ? human.totalCommitted : 0;
      const humanWin = t.winners.find((w) => w.seat === 0);
      const won = t.mode === 'CASH' && humanWin ? humanWin.amount : 0;
      await this.walletStore.recordHandStats({ wagered, won });
    }

    if (this._handHistorySavedForHand !== t.handNumber && this.handHistoryStore) {
      this._handHistorySavedForHand = t.handNumber;
      const human = t.players[0];
      const humanWin = t.winners.find((w) => w.seat === 0);
      const won = humanWin ? humanWin.amount : 0;
      const heroProfit = roundMoney(won - (human?.totalCommitted || 0));
      const coachWorstGrade = computeWorstGrade(t.handActions);

      this.handHistoryStore.saveHand({
        sessionId: t.sessionId,
        handNumber: t.handNumber,
        mode: t.mode,
        tableSize: t.tableSize,
        smallBlind: t.smallBlind,
        bigBlind: t.bigBlind,
        heroPosition: human?.position || 'BTN',
        heroCards: human?.holeCards || [],
        board: t.communityCards,
        secondBoard: t.secondBoard,
        totalPot: t.getTotalPot(),
        heroProfit,
        coachWorstGrade,
        players: t.players.map((p) => ({
          seat: p.seat,
          id: p.id,
          name: p.name,
          isHuman: p.isHuman,
          position: p.position,
          stack: p.stack,
          holeCards: [...p.holeCards],
          status: p.status,
          handRankName: p.handRankName
        })),
        actions: t.handActions,
        winners: t.winners
      });

      if (t._humanHandHudDelta) {
        this.handHistoryStore.incrementHudCounters('human', t._humanHandHudDelta);
      }
    }

    if (
      t.mode === 'TOURNAMENT' &&
      t.phase === 'TOURNAMENT_OVER' &&
      t.tournament &&
      !t.tournament.payoutCredited
    ) {
      t.tournament.payoutCredited = true;
      const prize = t.tournament.humanPrizeWon || 0;
      await this.walletStore.recordTournamentStats({ cashed: prize > 0 });
      if (prize > 0) {
        await this.walletStore.credit(
          prize,
          'TOURNAMENT_PRIZE',
          `Premiação Torneio ${t.tournament.type} (${t.tournament.humanFinishPosition}º lugar)`
        );
      }
    }
  }

  async startSession(params = {}) {
    if (
      this.activeTable &&
      this.activeTable.mode === 'CASH' &&
      this.activeTable.players[0].stack > 0
    ) {
      throw new GameError(
        'SESSION_ACTIVE',
        'Você já possui uma mesa de Cash Game ativa. Faça cash-out antes de iniciar outra.',
        409
      );
    }

    const mode = String(params.mode || 'CASH').toUpperCase();
    if (!['CASH', 'TOURNAMENT', 'TRAINING', 'SPOT_TRAINER', 'ALL_IN_OR_FOLD', 'BOSS_RUSH'].includes(mode)) {
      throw new GameError('INVALID_MODE', `Modo inválido: ${mode}`);
    }

    const tableSize =
      mode === 'ALL_IN_OR_FOLD'
        ? '4MAX'
        : mode === 'BOSS_RUSH'
          ? 'HEADS_UP'
          : params.tableSize === 'HEADS_UP'
            ? 'HEADS_UP'
            : '6MAX';
    const opponentProfile = params.opponentProfile || 'MIXED';
    const coachEnabled = Boolean(
      params.coachEnabled || mode === 'TRAINING' || mode === 'SPOT_TRAINER'
    );
    const runItTwice = Boolean(params.runItTwice && mode === 'CASH');
    const spotId = params.spotId ? String(params.spotId).toUpperCase() : null;

    if (mode === 'SPOT_TRAINER' && (!spotId || !SPOT_SCENARIOS[spotId])) {
      throw new GameError(
        'INVALID_SPOT',
        `Cenário de Spot Trainer inválido: ${spotId || 'vazio'}. Opções: ${Object.keys(SPOT_SCENARIOS).join(', ')}.`
      );
    }

    let stakeId = params.stakeId || 'LOW';
    let buyIn = Number(params.buyIn);
    let tournamentType = params.tournamentType || 'SNG_6MAX';
    let tournamentBuyIn = Number(params.tournamentBuyIn) || 50;

    if (mode === 'CASH') {
      const stake = CASH_STAKES[stakeId];
      if (!stake) {
        throw new GameError('INVALID_STAKE', `Stake inválida: ${stakeId}`);
      }
      if (Number.isNaN(buyIn)) buyIn = stake.maxBuyIn;
      buyIn = roundMoney(buyIn);
      if (buyIn < stake.minBuyIn || buyIn > stake.maxBuyIn) {
        throw new GameError(
          'INVALID_BUYIN',
          `Buy-in para ${stake.name} deve ser entre $${stake.minBuyIn} e $${stake.maxBuyIn}.`
        );
      }
      await this.walletStore.debit(
        buyIn,
        'CASH_BUY_IN',
        `Buy-in Cash Game ${stake.name}`
      );
    } else if (mode === 'TOURNAMENT') {
      if (!TOURNAMENT_TYPES[tournamentType]) {
        throw new GameError('INVALID_TOURNAMENT', `Tipo de torneio inválido: ${tournamentType}`);
      }
      if (!TOURNAMENT_BUYINS.includes(tournamentBuyIn)) {
        throw new GameError(
          'INVALID_BUYIN',
          `Buy-in de torneio inválido. Opções: ${TOURNAMENT_BUYINS.join(', ')}.`
        );
      }
      await this.walletStore.debit(
        tournamentBuyIn,
        'TOURNAMENT_BUY_IN',
        `Inscrição ${TOURNAMENT_TYPES[tournamentType].name} ($${tournamentBuyIn})`
      );
    }

    this.activeTable = new PokerTable({
      mode,
      tableSize,
      stakeId,
      buyIn,
      tournamentType,
      tournamentBuyIn,
      coachEnabled,
      opponentProfile,
      runItTwice,
      spotId
    });
    if (this.handHistoryStore) {
      this.activeTable.setHumanInitialHudCounters(this.handHistoryStore.getHudCounters('human'));
    }
    this._handStatsRecordedForHand = 0;
    this._handHistorySavedForHand = 0;

    this.activeTable.startNewHand();
    this._updateCoachIfHumanTurn();

    const wallet = await this.walletStore.getWallet();
    return {
      gameState: this.activeTable.getState(),
      wallet
    };
  }

  getGameState() {
    return this.activeTable ? this.activeTable.getState() : null;
  }

  async handleAction(action, amount) {
    const t = this.activeTable;
    if (!t) {
      throw new GameError('NO_ACTIVE_SESSION', 'Nenhuma sessão ativa no momento.', 404);
    }
    if (t.activeSeat !== 0) {
      throw new GameError('NOT_YOUR_TURN', 'Não é a sua vez de agir.', 409);
    }

    let coachFeedback = null;
    if (t.coachEnabled) {
      const valid = t.getValidActions(0);
      const analysis = t.coachAnalysis || analyzeSpotForCoach(t.getState(true), t.players[0], valid);
      coachFeedback = evaluatePlayerDecision(analysis, String(action).toUpperCase(), amount);
      t.lastCoachFeedback = coachFeedback;
    }

    try {
      t.applyAction(0, action, amount);
    } catch (err) {
      throw new GameError('INVALID_ACTION', err.message, 400);
    }

    if (coachFeedback && t.handActions.length > 0) {
      for (let i = t.handActions.length - 1; i >= 0; i--) {
        if (t.handActions[i].seat === 0) {
          t.handActions[i].coachFeedback = coachFeedback;
          break;
        }
      }
    }

    t.coachAnalysis = null;
    await this._handleHandOrTournamentCompletion();

    return {
      gameState: t.getState(),
      coachFeedback
    };
  }

  async stepAi() {
    const t = this.activeTable;
    if (!t) {
      throw new GameError('NO_ACTIVE_SESSION', 'Nenhuma sessão ativa no momento.', 404);
    }

    t.stepAi();
    await this._handleHandOrTournamentCompletion();
    this._updateCoachIfHumanTurn();

    return {
      gameState: t.getState()
    };
  }

  async nextHand() {
    const t = this.activeTable;
    if (!t) {
      throw new GameError('NO_ACTIVE_SESSION', 'Nenhuma sessão ativa no momento.', 404);
    }
    if (!['WAITING', 'SHOWDOWN', 'HAND_COMPLETE'].includes(t.phase)) {
      throw new GameError('HAND_IN_PROGRESS', 'A mão atual ainda está em andamento.', 409);
    }

    try {
      t.startNewHand();
    } catch (err) {
      throw new GameError('CANNOT_START_HAND', err.message, 400);
    }
    this._updateCoachIfHumanTurn();

    return {
      gameState: t.getState()
    };
  }

  async rebuy(rawAmount) {
    const t = this.activeTable;
    if (!t) {
      throw new GameError('NO_ACTIVE_SESSION', 'Nenhuma sessão ativa no momento.', 404);
    }
    if (t.mode !== 'CASH') {
      throw new GameError('REBUY_NOT_ALLOWED', 'Rebuy disponível apenas no Cash Game.', 400);
    }
    if (!['WAITING', 'SHOWDOWN', 'HAND_COMPLETE'].includes(t.phase)) {
      throw new GameError('HAND_IN_PROGRESS', 'Rebuy permitido apenas entre mãos.', 409);
    }

    const amount = roundMoney(Number(rawAmount));
    const human = t.players[0];
    if (Number.isNaN(amount) || amount <= 0) {
      throw new GameError('INVALID_AMOUNT', 'Valor de rebuy inválido.', 400);
    }
    if (roundMoney(human.stack + amount) > t.stake.maxBuyIn) {
      throw new GameError(
        'EXCEEDS_MAX_BUYIN',
        `O stack total não pode ultrapassar o Max Buy-in de $${t.stake.maxBuyIn}.`
      );
    }

    const wallet = await this.walletStore.debit(
      amount,
      'CASH_REBUY',
      `Rebuy na mesa ${t.stake.name}`
    );
    human.stack = roundMoney(human.stack + amount);
    if (human.stack > 0 && human.status === 'ELIMINATED') {
      human.status = 'ACTIVE';
    }

    return {
      gameState: t.getState(),
      wallet
    };
  }

  async cashout() {
    const t = this.activeTable;
    if (!t) {
      throw new GameError('NO_ACTIVE_SESSION', 'Nenhuma sessão ativa no momento.', 404);
    }

    const human = t.players[0];
    const inActiveHand =
      ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(t.phase) &&
      human.status !== 'FOLDED' &&
      human.status !== 'ELIMINATED';

    if (t.mode === 'CASH' && inActiveHand) {
      throw new GameError(
        'HAND_IN_PROGRESS',
        'Finalize a mão atual ou dê fold antes de fazer cash-out.',
        409
      );
    }

    let cashedOutAmount = 0;
    if (t.mode === 'CASH' && human.stack > 0) {
      cashedOutAmount = roundMoney(human.stack);
      await this.walletStore.credit(
        cashedOutAmount,
        'CASH_CASHOUT',
        `Cash-out Cash Game ${t.stake.name}`
      );
    }

    this.activeTable = null;
    const wallet = await this.walletStore.getWallet();

    return {
      cashedOutAmount,
      wallet
    };
  }

  rabbitHunt() {
    const t = this.activeTable;
    if (!t) {
      throw new GameError('NO_ACTIVE_SESSION', 'Nenhuma sessão ativa no momento.', 404);
    }
    try {
      return t.performRabbitHunt();
    } catch (err) {
      throw new GameError('RABBIT_HUNT_NOT_ALLOWED', err.message, 400);
    }
  }

  setRunItTwice(enabled) {
    const t = this.activeTable;
    if (!t) {
      throw new GameError('NO_ACTIVE_SESSION', 'Nenhuma sessão ativa no momento.', 404);
    }
    try {
      const runItTwice = t.setRunItTwice(enabled);
      return {
        runItTwice,
        gameState: t.getState()
      };
    } catch (err) {
      throw new GameError('RUN_IT_TWICE_NOT_ALLOWED', err.message, 400);
    }
  }
}

export const defaultSessionManager = new SessionManager(defaultWalletStore);
export { WalletError };
