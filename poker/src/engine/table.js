import { randomInt } from 'node:crypto';
import { createShuffledDeck } from './cards.js';
import { evaluateHand } from './evaluator.js';
import { calculatePots, distributePots, roundMoney } from './pots.js';
import {
  CASH_STAKES,
  TOURNAMENT_TYPES,
  BLIND_LEVELS,
  TRAINING_CONFIG,
  SPOT_SCENARIOS,
  ALL_IN_OR_FOLD_CONFIG,
  BOSS_RUSH_STAGES,
  BOSS_RUSH_CONFIG
} from './rules.js';
import { AI_SEAT_NAMES } from '../ai/profiles.js';
import { decideAiAction } from '../ai/gtoEngine.js';
import { formatHudStats } from '../server/handHistoryStore.js';

function createEmptyHudCounters() {
  return {
    handsPlayed: 0,
    vpipCount: 0,
    pfrCount: 0,
    threeBetOpps: 0,
    threeBetCount: 0,
    cbetOpps: 0,
    cbetCount: 0,
    aggressiveActions: 0,
    passiveCalls: 0
  };
}

function createSessionId() {
  return `sess_${Date.now()}_${randomInt(1000, 9999)}`;
}

function getSeatOrderNames(count) {
  if (count === 2) return ['BTN', 'BB'];
  if (count === 3) return ['BTN', 'SB', 'BB'];
  if (count === 4) return ['BTN', 'SB', 'BB', 'CO'];
  if (count === 5) return ['BTN', 'SB', 'BB', 'UTG', 'CO'];
  return ['BTN', 'SB', 'BB', 'UTG', 'MP', 'CO'];
}

export class PokerTable {
  constructor(config) {
    this.sessionId = config.sessionId || createSessionId();
    this.mode = config.mode || 'CASH'; // CASH | TOURNAMENT | TRAINING | SPOT_TRAINER | ALL_IN_OR_FOLD | BOSS_RUSH
    this.tableSize =
      this.mode === 'ALL_IN_OR_FOLD'
        ? '4MAX'
        : this.mode === 'BOSS_RUSH'
          ? 'HEADS_UP'
          : config.tableSize === 'HEADS_UP'
            ? 'HEADS_UP'
            : '6MAX';
    this.seatCount = this.tableSize === 'HEADS_UP' ? 2 : this.tableSize === '4MAX' ? 4 : 6;
    this.coachEnabled = Boolean(
      config.coachEnabled || this.mode === 'TRAINING' || this.mode === 'SPOT_TRAINER'
    );
    this.opponentProfile = config.opponentProfile || 'MIXED';
    this.isTournament = this.mode === 'TOURNAMENT';
    this.chipUnit = this.isTournament ? 1 : 0.01;
    this.runItTwice = Boolean(config.runItTwice && this.mode === 'CASH');
    this.spotId = this.mode === 'SPOT_TRAINER' ? config.spotId || 'SHORT_STACK_15BB' : null;
    this.hostName = config.hostName || 'Você';
    this.isLan = Boolean(config.isLan);
    this.fillWithAi = config.fillWithAi !== undefined ? Boolean(config.fillWithAi) : true;

    this.handNumber = 0;
    this.phase = 'WAITING';
    this.deck = [];
    this.communityCards = [];
    this.secondBoard = null;
    this._runItTwiceBaseCount = null;
    this.rabbitHunt = { available: false, revealedCards: [], fullBoard: [] };
    this.dealerSeat = 0;
    this.sbSeat = 0;
    this.bbSeat = 1;
    this.activeSeat = null;

    this.currentBet = 0;
    this.lastRaiseSize = 0;
    this.minRaiseTo = 0;
    this.actedThisStreet = new Set();
    this.canReopenForSeat = new Set();

    this.pots = [];
    this.winners = [];
    this.handActions = [];
    this._humanHandHudDelta = createEmptyHudCounters();
    this.pendingAiTurn = false;
    this.pendingStreetAdvance = false;
    this.lastEvent = null;
    this.lastCoachFeedback = null;
    this.coachAnalysis = null;
    this.botChat = null;
    this.bossStage = this.mode === 'BOSS_RUSH' ? 1 : 0;
    this.bossDefeatedAll = false;
    this.bossJustDefeated = null;

    // Configuração de blinds e stacks iniciais
    let startingStack = 200;
    let aiStartingStack = 200;

    if (this.mode === 'CASH') {
      const stake = CASH_STAKES[config.stakeId] || CASH_STAKES.LOW;
      this.stake = stake;
      this.smallBlind = stake.sb;
      this.bigBlind = stake.bb;
      this.ante = 0;
      startingStack = roundMoney(config.buyIn || stake.maxBuyIn);
      aiStartingStack = stake.maxBuyIn;
      this.tournament = null;
    } else if (this.mode === 'TOURNAMENT') {
      const tType = TOURNAMENT_TYPES[config.tournamentType] || TOURNAMENT_TYPES.SNG_6MAX;
      this.tableSize = tType.tableSize;
      this.seatCount = 6;
      const buyIn = Number(config.tournamentBuyIn) || 50;
      const prizePool = roundMoney(buyIn * tType.entrants);
      const payouts = tType.payoutPct.map((pct) => roundMoney(prizePool * pct));
      const lvl = BLIND_LEVELS[0];

      this.smallBlind = lvl.sb;
      this.bigBlind = lvl.bb;
      this.ante = lvl.ante;
      startingStack = tType.startingStack;
      aiStartingStack = tType.startingStack;

      this.tournament = {
        type: tType.id,
        buyIn,
        prizePool,
        payouts,
        level: 1,
        handsInLevel: 0,
        handsPerLevel: tType.handsPerLevel,
        secondsPerLevel: tType.secondsPerLevel,
        levelStartedAt: Date.now(),
        secondsRemainingInLevel: tType.secondsPerLevel,
        playersRemaining: tType.entrants,
        totalEntrants: tType.entrants,
        humanFinishPosition: null,
        humanPrizeWon: 0,
        payoutCredited: false
      };
    } else if (this.mode === 'SPOT_TRAINER') {
      const scenario = SPOT_SCENARIOS[this.spotId] || SPOT_SCENARIOS.SHORT_STACK_15BB;
      this.spotId = scenario.id;
      this.tableSize = scenario.tableSize;
      this.seatCount = scenario.tableSize === 'HEADS_UP' ? 2 : 6;
      this.smallBlind = scenario.sb;
      this.bigBlind = scenario.bb;
      this.ante = scenario.ante;
      startingStack = scenario.startingStack;
      aiStartingStack = scenario.startingStack;
      this.tournament = null;
    } else if (this.mode === 'ALL_IN_OR_FOLD') {
      this.smallBlind = ALL_IN_OR_FOLD_CONFIG.sb;
      this.bigBlind = ALL_IN_OR_FOLD_CONFIG.bb;
      this.ante = ALL_IN_OR_FOLD_CONFIG.ante;
      startingStack = ALL_IN_OR_FOLD_CONFIG.startingStack;
      aiStartingStack = ALL_IN_OR_FOLD_CONFIG.startingStack;
      this.tournament = null;
    } else if (this.mode === 'BOSS_RUSH') {
      this.smallBlind = BOSS_RUSH_CONFIG.sb;
      this.bigBlind = BOSS_RUSH_CONFIG.bb;
      this.ante = BOSS_RUSH_CONFIG.ante;
      startingStack = BOSS_RUSH_CONFIG.startingStack;
      aiStartingStack = BOSS_RUSH_CONFIG.startingStack;
      this.tournament = null;
    } else {
      // TRAINING
      this.smallBlind = TRAINING_CONFIG.sb;
      this.bigBlind = TRAINING_CONFIG.bb;
      this.ante = 0;
      startingStack = TRAINING_CONFIG.startingStack;
      aiStartingStack = TRAINING_CONFIG.startingStack;
      this.tournament = null;
    }

    this.players = this._initPlayers(startingStack, aiStartingStack);
  }

  _initPlayers(humanStack, aiStack) {
    const players = [];
    players.push({
      seat: 0,
      id: this.isLan ? 'p_host_1' : 'human',
      name: this.hostName,
      isHuman: true,
      profile: 'HUMAN',
      position: 'BTN',
      stack: humanStack,
      currentBet: 0,
      totalCommitted: 0,
      holeCards: [],
      status: 'ACTIVE',
      lastAction: null,
      lastActionAmount: 0,
      isAllIn: false,
      isWinner: false,
      handRankName: null,
      bestFive: null,
      _hud: createEmptyHudCounters(),
      _handHudFlags: {}
    });

    const mixedProfiles = ['GRANDMASTER_GTO', 'TAG', 'LAG', 'NIT', 'CALLING_STATION'];
    const usedNames = new Set();

    for (let seat = 1; seat < this.seatCount; seat++) {
      let profileId = this.opponentProfile;
      if (this.mode === 'BOSS_RUSH' && seat === 1) {
        profileId = BOSS_RUSH_STAGES[0].profile;
      } else if (profileId === 'MIXED') {
        profileId = mixedProfiles[(seat - 1) % mixedProfiles.length];
      }
      const namePool = AI_SEAT_NAMES[profileId] || AI_SEAT_NAMES.GRANDMASTER_GTO;
      let name =
        this.mode === 'BOSS_RUSH' && seat === 1
          ? BOSS_RUSH_STAGES[0].name
          : namePool.find((n) => !usedNames.has(n)) || `${profileId} ${seat}`;
      usedNames.add(name);

      const isEmptySeat = this.isLan && !this.fillWithAi;

      players.push({
        seat,
        id: `ai_${seat}`,
        name: isEmptySeat ? `Assento ${seat + 1}` : name,
        isHuman: false,
        profile: isEmptySeat ? 'EMPTY' : profileId,
        position: 'MP',
        stack: isEmptySeat ? 0 : aiStack,
        currentBet: 0,
        totalCommitted: 0,
        holeCards: [],
        status: isEmptySeat ? 'ELIMINATED' : 'ACTIVE',
        lastAction: null,
        lastActionAmount: 0,
        isAllIn: false,
        isWinner: false,
        handRankName: null,
        bestFive: null,
        isEmptySeat,
        _hud: createEmptyHudCounters(),
        _handHudFlags: {}
      });
    }
    return players;
  }

  setHumanInitialHudCounters(counters) {
    if (!counters || !this.players[0]) return;
    this.players[0]._hud = { ...createEmptyHudCounters(), ...counters };
  }

  setRunItTwice(enabled) {
    if (this.mode !== 'CASH') {
      throw new Error('Run It Twice está disponível apenas no Cash Game.');
    }
    this.runItTwice = Boolean(enabled);
    return this.runItTwice;
  }

  performRabbitHunt() {
    if (this.mode !== 'CASH' && this.mode !== 'TRAINING') {
      throw new Error('Rabbit Hunting disponível apenas nos modos Cash Game e Treino.');
    }
    const human = this.players[0];
    if (!human || human.status !== 'FOLDED') {
      throw new Error('Rabbit Hunting disponível apenas após o jogador humano dar fold.');
    }
    if (this.communityCards.length >= 5) {
      throw new Error('Todas as cartas comunitárias já foram reveladas.');
    }
    if (this.rabbitHunt.revealedCards.length > 0) {
      return {
        revealedCards: [...this.rabbitHunt.revealedCards],
        fullBoard: [...this.rabbitHunt.fullBoard]
      };
    }

    const needed = 5 - this.communityCards.length;
    const revealed = [];
    for (let i = 0; i < needed && i < this.deck.length; i++) {
      revealed.push(this.deck[this.deck.length - 1 - i]);
    }
    const fullBoard = [...this.communityCards, ...revealed];
    this.rabbitHunt = {
      available: false,
      revealedCards: revealed,
      fullBoard
    };
    return {
      revealedCards: revealed,
      fullBoard
    };
  }

  _getNonEliminatedSeats() {
    return this.players.filter((p) => p.status !== 'ELIMINATED').map((p) => p.seat);
  }

  _findNextSeat(fromSeat, predicate) {
    for (let offset = 1; offset <= this.seatCount; offset++) {
      const seat = (fromSeat + offset) % this.seatCount;
      const p = this.players[seat];
      if (p && predicate(p)) {
        return seat;
      }
    }
    return null;
  }

  _updateTournamentBlinds() {
    if (!this.tournament) return;
    const t = this.tournament;
    const elapsedSec = Math.floor((Date.now() - t.levelStartedAt) / 1000);
    t.secondsRemainingInLevel = Math.max(0, t.secondsPerLevel - elapsedSec);

    if (t.handsInLevel >= t.handsPerLevel || elapsedSec >= t.secondsPerLevel) {
      if (t.level < BLIND_LEVELS.length) {
        t.level += 1;
        const lvl = BLIND_LEVELS[t.level - 1];
        this.smallBlind = lvl.sb;
        this.bigBlind = lvl.bb;
        this.ante = lvl.ante;
      }
      t.handsInLevel = 0;
      t.levelStartedAt = Date.now();
      t.secondsRemainingInLevel = t.secondsPerLevel;
    }
  }

  _simulateMttParallelEliminations() {
    if (!this.tournament || this.tournament.type !== 'MTT_18') return;
    const t = this.tournament;
    const activeOnTable = this._getNonEliminatedSeats().length;

    // Simula eliminações nas outras mesas até chegar à mesa final de 6
    if (t.playersRemaining > activeOnTable && this.handNumber > 1) {
      const elimChance = Math.min(0.65, 0.25 + t.level * 0.05);
      if (randomInt(0, 100) < elimChance * 100) {
        t.playersRemaining = Math.max(activeOnTable, t.playersRemaining - 1);
      }
    }

    // Se alguém na mesa foi eliminado e ainda há jogadores em mesas paralelas, traz um substituto
    if (t.playersRemaining > activeOnTable) {
      for (const p of this.players) {
        if (p.status === 'ELIMINATED' && !p.isHuman && t.playersRemaining > this._getNonEliminatedSeats().length) {
          const avgStack = Math.round((t.totalEntrants * 1500) / t.playersRemaining);
          p.status = 'ACTIVE';
          p.stack = Math.max(this.bigBlind * 5, avgStack);
          p.isAllIn = false;
        }
      }
    }
  }

  startNewHand() {
    if (this.phase === 'TOURNAMENT_OVER') {
      throw new Error('O torneio já foi encerrado.');
    }

    if (this.mode === 'BOSS_RUSH' && this.bossDefeatedAll) {
      throw new Error('Você já derrotou todos os 5 Mestres da Torre!');
    }

    // Em Cash Game, Training, Spot Trainer, All-In or Fold ou Boss Rush, recarregar stacks zerados
    if (
      this.mode === 'CASH' ||
      this.mode === 'TRAINING' ||
      this.mode === 'SPOT_TRAINER' ||
      this.mode === 'ALL_IN_OR_FOLD' ||
      this.mode === 'BOSS_RUSH'
    ) {
      const defaultStack =
        this.mode === 'CASH'
          ? this.stake.maxBuyIn
          : this.mode === 'SPOT_TRAINER'
            ? (SPOT_SCENARIOS[this.spotId] || SPOT_SCENARIOS.SHORT_STACK_15BB).startingStack
            : this.mode === 'ALL_IN_OR_FOLD'
              ? ALL_IN_OR_FOLD_CONFIG.startingStack
              : this.mode === 'BOSS_RUSH'
                ? BOSS_RUSH_CONFIG.startingStack
                : TRAINING_CONFIG.startingStack;
      for (const p of this.players) {
        if (p.isEmptySeat) continue;
        if (!p.isHuman && p.stack <= 0) {
          p.stack = defaultStack;
          p.status = 'ACTIVE';
        }
      }
      if (
        this.players[0].stack <= 0 &&
        (this.mode === 'TRAINING' ||
          this.mode === 'SPOT_TRAINER' ||
          this.mode === 'ALL_IN_OR_FOLD' ||
          this.mode === 'BOSS_RUSH')
      ) {
        this.players[0].stack = defaultStack;
        this.players[0].status = 'ACTIVE';
        if (this.mode === 'BOSS_RUSH' && this.players[1]) {
          this.players[1].stack = defaultStack;
          this.players[1].status = 'ACTIVE';
        }
      }
      if (this.players[0].stack <= 0 && this.mode === 'CASH') {
        throw new Error('Seu stack está zerado. Faça um rebuy para continuar jogando.');
      }
    }

    if (this.tournament) {
      this._updateTournamentBlinds();
      this.tournament.handsInLevel += 1;
      this._simulateMttParallelEliminations();
    }

    const aliveSeats = this._getNonEliminatedSeats();
    if (aliveSeats.length < 2) {
      this._finalizeTournament();
      return;
    }

    this.handNumber += 1;
    this.deck = createShuffledDeck();
    this.communityCards = [];
    this.secondBoard = null;
    this._runItTwiceBaseCount = null;
    this.rabbitHunt = { available: false, revealedCards: [], fullBoard: [] };
    this.winners = [];
    this.handActions = [];
    this._humanHandHudDelta = createEmptyHudCounters();
    this.lastCoachFeedback = null;
    this.coachAnalysis = null;
    this.botChat = null;
    this.bossJustDefeated = null;
    this.pendingAiTurn = false;
    this.pendingStreetAdvance = false;

    // Resetar jogadores vivos
    for (const p of this.players) {
      if (p.status === 'ELIMINATED') continue;
      p.currentBet = 0;
      p.totalCommitted = 0;
      p.holeCards = [];
      p.status = 'ACTIVE';
      p.lastAction = null;
      p.lastActionAmount = 0;
      p.isAllIn = false;
      p.isWinner = false;
      p.handRankName = null;
      p.bestFive = null;
      p._handHudFlags = {
        vpip: false,
        pfr: false,
        facedOpen: false,
        threeBet: false,
        isPreflopAggressor: false,
        cbetOpp: false,
        cbet: false
      };
      p._hud.handsPlayed += 1;
      if (p.isHuman && p.seat === 0) {
        this._humanHandHudDelta.handsPlayed += 1;
      }
    }

    if (this.mode === 'SPOT_TRAINER') {
      this._setupSpotScenario();
      return;
    }

    // Rotacionar dealerSeat (exceto na mão 1 onde já é 0)
    if (this.handNumber > 1) {
      this.dealerSeat = this._findNextSeat(this.dealerSeat, (p) => p.status !== 'ELIMINATED');
    } else if (this.players[this.dealerSeat].status === 'ELIMINATED') {
      this.dealerSeat = aliveSeats[0];
    }

    // Atribuir posições, SB e BB
    const orderedAlive = [this.dealerSeat];
    let cursor = this.dealerSeat;
    while (orderedAlive.length < aliveSeats.length) {
      cursor = this._findNextSeat(cursor, (p) => p.status !== 'ELIMINATED');
      orderedAlive.push(cursor);
    }

    const posNames = getSeatOrderNames(orderedAlive.length);
    for (let i = 0; i < orderedAlive.length; i++) {
      this.players[orderedAlive[i]].position = posNames[i];
    }

    if (orderedAlive.length === 2) {
      // Heads-Up: BTN é o SB
      this.sbSeat = orderedAlive[0];
      this.bbSeat = orderedAlive[1];
    } else {
      this.sbSeat = orderedAlive[1];
      this.bbSeat = orderedAlive[2];
    }

    // Coletar Antes
    if (this.ante > 0) {
      for (const seat of orderedAlive) {
        this._postChips(this.players[seat], this.ante, false);
      }
    }

    // Coletar Small Blind e Big Blind
    const sbPosted = this._postChips(this.players[this.sbSeat], this.smallBlind, true);
    const bbPosted = this._postChips(this.players[this.bbSeat], this.bigBlind, true);

    // Distribuir 2 cartas fechadas para cada jogador vivo
    for (let round = 0; round < 2; round++) {
      for (const seat of orderedAlive) {
        this.players[seat].holeCards.push(this.deck.pop());
      }
    }

    this.phase = 'PREFLOP';
    this.currentBet = Math.max(sbPosted, bbPosted, this.bigBlind);
    this.lastRaiseSize = this.bigBlind;
    this.minRaiseTo = roundMoney(this.currentBet + this.lastRaiseSize);
    this.actedThisStreet = new Set();
    this.canReopenForSeat = new Set(orderedAlive);
    this.pots = calculatePots(this.players);

    // Primeiro a agir no Pré-Flop
    if (orderedAlive.length === 2) {
      // Heads-Up: SB/BTN age primeiro no pré-flop
      this.activeSeat = this.sbSeat;
    } else {
      this.activeSeat = this._findNextSeat(this.bbSeat, (p) => p.status === 'ACTIVE' && !p.isAllIn);
    }

    // Caso extremo: ambos/todos deram all-in nos blinds
    if (this.activeSeat === null || this._countActivePlayers() <= 1 && this._allMatchedCurrentBet()) {
      this.activeSeat = null;
      this.pendingStreetAdvance = true;
      this.pendingAiTurn = false;
    } else {
      this.pendingAiTurn = !this.players[this.activeSeat].isHuman;
    }

    this.lastEvent = {
      type: 'NEW_HAND',
      handNumber: this.handNumber,
      dealerSeat: this.dealerSeat
    };
  }

  _setupSpotScenario() {
    const scenario = SPOT_SCENARIOS[this.spotId] || SPOT_SCENARIOS.SHORT_STACK_15BB;
    const drawSpecificOrPop = (card) => {
      const idx = this.deck.indexOf(card);
      if (idx !== -1) {
        this.deck.splice(idx, 1);
        return card;
      }
      return this.deck.pop();
    };

    if (scenario.id === 'SHORT_STACK_15BB') {
      // 6MAX, Hero (seat 0) no BTN com 15 BB, UTG/MP/CO foldaram
      this.dealerSeat = 0;
      this.sbSeat = 1;
      this.bbSeat = 2;
      const positions = ['BTN', 'SB', 'BB', 'UTG', 'MP', 'CO'];
      for (let i = 0; i < 6; i++) {
        this.players[i].position = positions[i];
        this._postChips(this.players[i], this.ante, false);
      }
      const sbPosted = this._postChips(this.players[1], this.smallBlind, true);
      const bbPosted = this._postChips(this.players[2], this.bigBlind, true);
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < 6; i++) {
          this.players[i].holeCards.push(this.deck.pop());
        }
      }
      for (const s of [3, 4, 5]) {
        this.players[s].status = 'FOLDED';
        this.players[s].lastAction = 'FOLD';
      }
      this.phase = 'PREFLOP';
      this.currentBet = Math.max(sbPosted, bbPosted, this.bigBlind);
      this.lastRaiseSize = this.bigBlind;
      this.minRaiseTo = roundMoney(this.currentBet + this.lastRaiseSize);
      this.actedThisStreet = new Set([3, 4, 5]);
      this.canReopenForSeat = new Set([0, 1, 2]);
      this.pots = calculatePots(this.players);
      this.activeSeat = 0;
    } else if (scenario.id === 'BB_VS_BTN_SRP') {
      // Heads-Up, AI (seat 1) BTN abriu 2.5 BB, Hero (seat 0) BB deu call -> Flop
      this.dealerSeat = 1;
      this.sbSeat = 1;
      this.bbSeat = 0;
      this.players[0].position = 'BB';
      this.players[1].position = 'BTN';
      this._postChips(this.players[1], this.bigBlind * 2.5, false);
      this._postChips(this.players[0], this.bigBlind * 2.5, false);
      for (let r = 0; r < 2; r++) {
        this.players[0].holeCards.push(this.deck.pop());
        this.players[1].holeCards.push(this.deck.pop());
      }
      this.communityCards = [this.deck.pop(), this.deck.pop(), this.deck.pop()];
      this.phase = 'FLOP';
      this.currentBet = 0;
      this.lastRaiseSize = this.bigBlind;
      this.minRaiseTo = this.bigBlind;
      this.actedThisStreet = new Set();
      this.canReopenForSeat = new Set([0, 1]);
      this.pots = calculatePots(this.players);
      this.activeSeat = 0;
    } else if (scenario.id === 'CBET_WET_BOARD') {
      // Heads-Up, Hero (seat 0) BTN abriu 2.5 BB, AI (seat 1) BB pagou e deu check no flop molhado
      this.dealerSeat = 0;
      this.sbSeat = 0;
      this.bbSeat = 1;
      this.players[0].position = 'BTN';
      this.players[1].position = 'BB';
      this.players[0]._handHudFlags.isPreflopAggressor = true;
      this._postChips(this.players[0], this.bigBlind * 2.5, false);
      this._postChips(this.players[1], this.bigBlind * 2.5, false);
      this.communityCards = [
        drawSpecificOrPop('9h'),
        drawSpecificOrPop('8h'),
        drawSpecificOrPop('6c')
      ];
      for (let r = 0; r < 2; r++) {
        this.players[0].holeCards.push(this.deck.pop());
        this.players[1].holeCards.push(this.deck.pop());
      }
      this.players[1].lastAction = 'CHECK';
      this.phase = 'FLOP';
      this.currentBet = 0;
      this.lastRaiseSize = this.bigBlind;
      this.minRaiseTo = this.bigBlind;
      this.actedThisStreet = new Set([1]);
      this.canReopenForSeat = new Set([0, 1]);
      this.pots = calculatePots(this.players);
      this.activeSeat = 0;
    } else {
      // FACING_3BET: 6MAX, Hero (seat 0) CO abriu 2.5 BB, BTN (seat 1) 3-betou para 9 BB
      this.dealerSeat = 1;
      this.sbSeat = 2;
      this.bbSeat = 3;
      const positions = ['CO', 'BTN', 'SB', 'BB', 'UTG', 'MP'];
      for (let i = 0; i < 6; i++) {
        this.players[i].position = positions[i];
      }
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < 6; i++) {
          this.players[i].holeCards.push(this.deck.pop());
        }
      }
      this._postChips(this.players[2], this.smallBlind, true);
      this._postChips(this.players[3], this.bigBlind, true);
      this._postChips(this.players[0], this.bigBlind * 2.5, true);
      this._postChips(this.players[1], this.bigBlind * 9, true);
      this.players[1].lastAction = 'RAISE';
      this.players[1].lastActionAmount = this.bigBlind * 9;
      for (const s of [2, 3, 4, 5]) {
        this.players[s].status = 'FOLDED';
        this.players[s].lastAction = 'FOLD';
      }
      this.phase = 'PREFLOP';
      this.currentBet = this.bigBlind * 9;
      this.lastRaiseSize = roundMoney(this.bigBlind * 6.5);
      this.minRaiseTo = roundMoney(this.currentBet + this.lastRaiseSize);
      this.actedThisStreet = new Set([1, 2, 3, 4, 5]);
      this.canReopenForSeat = new Set([0]);
      this.pots = calculatePots(this.players);
      this.activeSeat = 0;
    }

    this.pendingAiTurn = false;
    this.pendingStreetAdvance = false;
    this.lastEvent = {
      type: 'NEW_HAND',
      handNumber: this.handNumber,
      dealerSeat: this.dealerSeat,
      spotId: scenario.id
    };
  }

  _updateHudOnAction(player, action, prevCurrentBet) {
    const flags = player._handHudFlags || (player._handHudFlags = {});
    const isHero = player.isHuman && player.seat === 0;
    const isAggro = action === 'BET' || action === 'RAISE' || action === 'ALL_IN';
    const isCall = action === 'CALL';

    if (isAggro) {
      player._hud.aggressiveActions += 1;
      if (isHero) this._humanHandHudDelta.aggressiveActions += 1;
    } else if (isCall) {
      player._hud.passiveCalls += 1;
      if (isHero) this._humanHandHudDelta.passiveCalls += 1;
    }

    if (this.phase === 'PREFLOP') {
      const facingOpen = prevCurrentBet > this.bigBlind;
      if (facingOpen && !flags.facedOpen) {
        flags.facedOpen = true;
        player._hud.threeBetOpps += 1;
        if (isHero) this._humanHandHudDelta.threeBetOpps += 1;
      }

      if ((isCall || isAggro) && !flags.vpip) {
        flags.vpip = true;
        player._hud.vpipCount += 1;
        if (isHero) this._humanHandHudDelta.vpipCount += 1;
      }

      if (isAggro) {
        if (!flags.pfr) {
          flags.pfr = true;
          player._hud.pfrCount += 1;
          if (isHero) this._humanHandHudDelta.pfrCount += 1;
        }
        if (facingOpen && !flags.threeBet) {
          flags.threeBet = true;
          player._hud.threeBetCount += 1;
          if (isHero) this._humanHandHudDelta.threeBetCount += 1;
        }
        for (const p of this.players) {
          if (p._handHudFlags) p._handHudFlags.isPreflopAggressor = p.seat === player.seat;
        }
      }
    } else if (this.phase === 'FLOP') {
      if (flags.isPreflopAggressor && prevCurrentBet === 0 && !flags.cbetOpp) {
        flags.cbetOpp = true;
        player._hud.cbetOpps += 1;
        if (isHero) this._humanHandHudDelta.cbetOpps += 1;
        if (isAggro && !flags.cbet) {
          flags.cbet = true;
          player._hud.cbetCount += 1;
          if (isHero) this._humanHandHudDelta.cbetCount += 1;
        }
      }
    }
  }

  _postChips(player, amount, countsAsStreetBet) {
    const actual = roundMoney(Math.min(player.stack, amount));
    player.stack = roundMoney(player.stack - actual);
    player.totalCommitted = roundMoney(player.totalCommitted + actual);
    if (countsAsStreetBet) {
      player.currentBet = roundMoney(player.currentBet + actual);
    }
    if (player.stack <= 0) {
      player.stack = 0;
      player.isAllIn = true;
      player.status = 'ALL_IN';
    }
    return actual;
  }

  _countNonFolded() {
    return this.players.filter((p) => p.status !== 'FOLDED' && p.status !== 'ELIMINATED').length;
  }

  _countActivePlayers() {
    return this.players.filter((p) => p.status === 'ACTIVE' && !p.isAllIn).length;
  }

  _allMatchedCurrentBet() {
    return this.players.every((p) => {
      if (p.status !== 'ACTIVE' || p.isAllIn) return true;
      return roundMoney(p.currentBet) === roundMoney(this.currentBet) && this.actedThisStreet.has(p.seat);
    });
  }

  getValidActions(seat = this.activeSeat) {
    if (seat === null || seat === undefined) return null;
    const player = this.players[seat];
    if (!player || player.status !== 'ACTIVE' || player.isAllIn) return null;
    if (!['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(this.phase)) return null;

    const callAmount = roundMoney(Math.max(0, Math.min(player.stack, this.currentBet - player.currentBet)));
    const maxRaiseTo = roundMoney(player.currentBet + player.stack);

    if (this.mode === 'ALL_IN_OR_FOLD') {
      const isCallAllIn = callAmount > 0 && callAmount >= player.stack;
      const canCall = isCallAllIn;
      const canRaise = player.stack > callAmount;
      return {
        canFold: true,
        canCheck: false,
        canCall,
        callAmount: canCall ? callAmount : 0,
        canBet: false,
        canRaise,
        minRaiseTo: maxRaiseTo,
        maxRaiseTo,
        presets: {
          halfPot: maxRaiseTo,
          threeQuarterPot: maxRaiseTo,
          pot: maxRaiseTo,
          allIn: maxRaiseTo
        }
      };
    }

    const canCheck = roundMoney(this.currentBet - player.currentBet) <= 0;
    const canCall = !canCheck && player.stack > 0;
    const canReopen = this.canReopenForSeat.has(seat);
    const canBet = this.currentBet === 0 && player.stack > 0;
    const canRaise = this.currentBet > 0 && player.stack > callAmount && canReopen;
    const minRaiseTo = Math.min(maxRaiseTo, roundMoney(this.currentBet + this.lastRaiseSize));

    const totalPot = this.getTotalPot();
    const clampPreset = (val) => {
      const clamped = Math.max(minRaiseTo, Math.min(maxRaiseTo, roundMoney(val)));
      return this.isTournament ? Math.round(clamped) : clamped;
    };

    return {
      canFold: true,
      canCheck,
      canCall,
      callAmount,
      canBet,
      canRaise,
      minRaiseTo,
      maxRaiseTo,
      presets: {
        halfPot: clampPreset(this.currentBet + (totalPot + callAmount) * 0.5),
        threeQuarterPot: clampPreset(this.currentBet + (totalPot + callAmount) * 0.75),
        pot: clampPreset(this.currentBet + (totalPot + callAmount)),
        allIn: maxRaiseTo
      }
    };
  }

  getTotalPot() {
    return roundMoney(this.pots.reduce((acc, p) => acc + p.amount, 0));
  }

  applyAction(seat, rawAction, rawAmount = 0) {
    if (seat !== this.activeSeat) {
      throw new Error('Não é a vez deste jogador agir.');
    }
    const valid = this.getValidActions(seat);
    if (!valid) {
      throw new Error('Nenhuma ação válida disponível no momento.');
    }

    const player = this.players[seat];
    const action = String(rawAction || '').toUpperCase();
    const prevCurrentBet = this.currentBet;
    const streetAtAction = this.phase;
    let actionAmount = 0;
    this.botChat = null;

    if (action === 'FOLD') {
      player.status = 'FOLDED';
      player.lastAction = 'FOLD';
      player.lastActionAmount = 0;
    } else if (action === 'CHECK') {
      if (!valid.canCheck) {
        throw new Error('Check inválido: há uma aposta a pagar.');
      }
      player.lastAction = 'CHECK';
      player.lastActionAmount = 0;
    } else if (action === 'CALL') {
      if (!valid.canCall) {
        throw new Error('Call inválido neste momento.');
      }
      const paid = this._postChips(player, valid.callAmount, true);
      player.lastAction = player.isAllIn ? 'ALL_IN' : 'CALL';
      player.lastActionAmount = player.currentBet;
      actionAmount = paid;
    } else if (action === 'BET' || action === 'RAISE' || action === 'ALL_IN') {
      let targetBet;
      if (action === 'ALL_IN') {
        targetBet = valid.maxRaiseTo;
      } else {
        if ((action === 'BET' && !valid.canBet) || (action === 'RAISE' && !valid.canRaise)) {
          throw new Error(`Ação ${action} não permitida neste spot.`);
        }
        targetBet = roundMoney(Number(rawAmount));
        if (Number.isNaN(targetBet) || targetBet < valid.minRaiseTo || targetBet > valid.maxRaiseTo) {
          throw new Error(
            `Valor de ${action} inválido (${rawAmount}). Deve estar entre ${valid.minRaiseTo} e ${valid.maxRaiseTo}.`
          );
        }
      }

      const toAdd = roundMoney(targetBet - player.currentBet);
      this._postChips(player, toAdd, true);

      const newTotalBet = player.currentBet;
      if (newTotalBet > this.currentBet) {
        const raiseDelta = roundMoney(newTotalBet - this.currentBet);
        const isFullRaise = raiseDelta >= this.lastRaiseSize;
        this.currentBet = newTotalBet;

        if (isFullRaise) {
          this.lastRaiseSize = raiseDelta;
          this.actedThisStreet.clear();
          // Reabre ação para todos os outros jogadores ativos
          this.canReopenForSeat = new Set(
            this.players
              .filter((p) => p.status === 'ACTIVE' && !p.isAllIn && p.seat !== seat)
              .map((p) => p.seat)
          );
        }
        this.minRaiseTo = roundMoney(this.currentBet + this.lastRaiseSize);
      }

      player.lastAction = player.isAllIn ? 'ALL_IN' : action;
      player.lastActionAmount = player.currentBet;
      actionAmount = player.currentBet;
    } else {
      throw new Error(`Ação desconhecida: ${action}`);
    }

    this._updateHudOnAction(player, action, prevCurrentBet);
    this.actedThisStreet.add(seat);
    this.canReopenForSeat.delete(seat);
    this.pots = calculatePots(this.players);

    this.handActions.push({
      step: this.handActions.length + 1,
      street: streetAtAction,
      seat,
      playerName: player.name,
      action: player.lastAction,
      amount: actionAmount,
      potAfter: this.getTotalPot(),
      coachFeedback: null
    });

    this.lastEvent = {
      type: 'PLAYER_ACTION',
      seat,
      action: player.lastAction,
      amount: actionAmount
    };

    if (!player.isHuman) {
      if (player.lastAction === 'ALL_IN') {
        this._triggerBotChat(player, 'ALL_IN');
      } else if (
        (player.lastAction === 'RAISE' || player.lastAction === 'BET') &&
        actionAmount >= this.bigBlind * 4
      ) {
        this._triggerBotChat(player, 'BIG_RAISE');
      } else if (
        player.lastAction === 'FOLD' &&
        (prevCurrentBet > this.bigBlind || (this.phase !== 'PREFLOP' && prevCurrentBet > 0))
      ) {
        this._triggerBotChat(player, 'FOLD_TO_RAISE');
      }
    }

    // Verificar vitória por fold (apenas 1 jogador restante)
    if (this._countNonFolded() === 1) {
      this._resolveFoldWin();
      return;
    }

    // Verificar se a street terminou
    const activeCount = this._countActivePlayers();
    if (this._allMatchedCurrentBet() || activeCount === 0 || (activeCount === 1 && this._allMatchedCurrentBet())) {
      this.activeSeat = null;
      this.pendingAiTurn = false;
      this.pendingStreetAdvance = true;
      return;
    }

    // Próximo jogador ativo
    const nextSeat = this._findNextSeat(seat, (p) => p.status === 'ACTIVE' && !p.isAllIn);
    this.activeSeat = nextSeat;
    this.pendingAiTurn = nextSeat !== null ? !this.players[nextSeat].isHuman : false;
    this.pendingStreetAdvance = nextSeat === null;
  }

  advanceStreet() {
    if (!['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(this.phase)) {
      return;
    }

    this.pendingStreetAdvance = false;

    if (
      this.runItTwice &&
      this.mode === 'CASH' &&
      this._runItTwiceBaseCount === null &&
      this._countActivePlayers() <= 1 &&
      this._countNonFolded() >= 2 &&
      this.communityCards.length < 5
    ) {
      this._runItTwiceBaseCount = this.communityCards.length;
    }

    for (const p of this.players) {
      p.currentBet = 0;
      if (!p.isAllIn && p.status === 'ACTIVE') {
        p.lastAction = null;
        p.lastActionAmount = 0;
      }
    }

    this.currentBet = 0;
    this.lastRaiseSize = this.bigBlind;
    this.minRaiseTo = this.bigBlind;
    this.actedThisStreet.clear();
    this.canReopenForSeat = new Set(
      this.players.filter((p) => p.status === 'ACTIVE' && !p.isAllIn).map((p) => p.seat)
    );

    if (this.phase === 'PREFLOP') {
      this.phase = 'FLOP';
      this.communityCards.push(this.deck.pop(), this.deck.pop(), this.deck.pop());
    } else if (this.phase === 'FLOP') {
      this.phase = 'TURN';
      this.communityCards.push(this.deck.pop());
    } else if (this.phase === 'TURN') {
      this.phase = 'RIVER';
      this.communityCards.push(this.deck.pop());
    } else if (this.phase === 'RIVER') {
      this._resolveShowdown();
      return;
    }

    this.lastEvent = {
      type: 'STREET_ADVANCE',
      phase: this.phase,
      communityCards: [...this.communityCards]
    };

    const activeCount = this._countActivePlayers();
    if (activeCount <= 1) {
      // Runout de all-in: continua avançando street a street no próximo ai-step
      this.activeSeat = null;
      this.pendingAiTurn = false;
      this.pendingStreetAdvance = true;
      return;
    }

    // Primeiro ativo à esquerda do dealer (em Heads-Up, é o BB)
    const firstPostflop = this._findNextSeat(
      this.dealerSeat,
      (p) => p.status === 'ACTIVE' && !p.isAllIn
    );
    this.activeSeat = firstPostflop;
    this.pendingAiTurn = firstPostflop !== null ? !this.players[firstPostflop].isHuman : false;
  }

  stepAi() {
    if (this.pendingStreetAdvance) {
      this.advanceStreet();
      return;
    }
    if (!this.pendingAiTurn || this.activeSeat === null) {
      return;
    }
    const aiPlayer = this.players[this.activeSeat];
    if (!aiPlayer || aiPlayer.isHuman) {
      return;
    }
    const valid = this.getValidActions(this.activeSeat);
    const snapshot = this.getState(true);
    const decision = decideAiAction(snapshot, aiPlayer, valid);
    this.applyAction(this.activeSeat, decision.action, decision.amount);
  }

  _resolveFoldWin() {
    const winner = this.players.find((p) => p.status !== 'FOLDED' && p.status !== 'ELIMINATED');
    const totalPot = this.getTotalPot();
    winner.stack = roundMoney(winner.stack + totalPot);
    winner.isWinner = true;

    this.winners = [
      {
        seat: winner.seat,
        amount: totalPot,
        handRankName: null
      }
    ];
    this.phase = 'HAND_COMPLETE';
    this.activeSeat = null;
    this.pendingAiTurn = false;
    this.pendingStreetAdvance = false;
    this.lastEvent = {
      type: 'HAND_COMPLETE',
      winnerSeat: winner.seat,
      amount: totalPot
    };
    this._checkTournamentEliminations();
    this._checkBossRushProgression();
    if (!winner.isHuman && !this.bossJustDefeated) {
      this._triggerBotChat(winner, 'WIN_POT');
    }
  }

  _resolveShowdown() {
    const evaluationsBySeat = new Map();
    for (const p of this.players) {
      if (p.status !== 'FOLDED' && p.status !== 'ELIMINATED') {
        const evalRes = evaluateHand([...p.holeCards, ...this.communityCards]);
        evaluationsBySeat.set(p.seat, evalRes);
        p.handRankName = evalRes.name;
        p.bestFive = evalRes.bestFive;
      }
    }

    const useRunItTwice =
      this.runItTwice &&
      this.mode === 'CASH' &&
      this._runItTwiceBaseCount !== null &&
      this._countNonFolded() >= 2;

    let finalPayoutsBySeat;

    if (useRunItTwice) {
      const base = this.communityCards.slice(0, this._runItTwiceBaseCount);
      const needed = 5 - base.length;
      const extra = [];
      for (let i = 0; i < needed && this.deck.length > 0; i++) {
        extra.push(this.deck.pop());
      }
      this.secondBoard = [...base, ...extra];

      const evaluationsBoard2 = new Map();
      for (const p of this.players) {
        if (p.status !== 'FOLDED' && p.status !== 'ELIMINATED') {
          const eval2 = evaluateHand([...p.holeCards, ...this.secondBoard]);
          evaluationsBoard2.set(p.seat, eval2);
        }
      }

      const pots1 = [];
      const pots2 = [];
      for (const pot of this.pots) {
        const totalUnits = Math.round(pot.amount / this.chipUnit);
        const units1 = Math.ceil(totalUnits / 2);
        const units2 = Math.floor(totalUnits / 2);
        if (units1 > 0) {
          pots1.push({
            amount: roundMoney(units1 * this.chipUnit),
            eligibleSeats: [...pot.eligibleSeats]
          });
        }
        if (units2 > 0) {
          pots2.push({
            amount: roundMoney(units2 * this.chipUnit),
            eligibleSeats: [...pot.eligibleSeats]
          });
        }
      }

      const res1 = distributePots(
        pots1,
        evaluationsBySeat,
        this.dealerSeat,
        this.seatCount,
        this.chipUnit
      );
      const res2 = distributePots(
        pots2,
        evaluationsBoard2,
        this.dealerSeat,
        this.seatCount,
        this.chipUnit
      );

      finalPayoutsBySeat = new Map();
      for (const [seat, amt] of res1.payoutsBySeat.entries()) {
        finalPayoutsBySeat.set(seat, roundMoney((finalPayoutsBySeat.get(seat) || 0) + amt));
      }
      for (const [seat, amt] of res2.payoutsBySeat.entries()) {
        finalPayoutsBySeat.set(seat, roundMoney((finalPayoutsBySeat.get(seat) || 0) + amt));
      }
    } else {
      const res = distributePots(
        this.pots,
        evaluationsBySeat,
        this.dealerSeat,
        this.seatCount,
        this.chipUnit
      );
      finalPayoutsBySeat = res.payoutsBySeat;
    }

    this.winners = [];
    for (const [seat, amount] of finalPayoutsBySeat.entries()) {
      const p = this.players[seat];
      p.stack = roundMoney(p.stack + amount);
      p.isWinner = true;
      this.winners.push({
        seat,
        amount,
        handRankName: p.handRankName
      });
    }

    this.phase = 'SHOWDOWN';
    this.activeSeat = null;
    this.pendingAiTurn = false;
    this.pendingStreetAdvance = false;
    this.lastEvent = {
      type: 'SHOWDOWN',
      winners: this.winners,
      secondBoard: this.secondBoard ? [...this.secondBoard] : null
    };
    this._checkTournamentEliminations();
    this._checkBossRushProgression();
    const humanWon = this.winners.some((w) => this.players[w.seat]?.isHuman);
    if (!humanWon && this.winners.length > 0 && !this.bossJustDefeated) {
      const botWinner = this.players[this.winners[0].seat];
      if (botWinner && !botWinner.isHuman) {
        this._triggerBotChat(botWinner, 'WIN_POT');
      }
    }
  }

  _triggerBotChat(player, eventType) {
    if (!player || player.isHuman) return;
    const phrases = {
      ALL_IN: [
        'Tudo no pano! 🚀',
        'All-in! Segura essa! 🔥',
        'Vai encarar ou vai correr? 😈',
        'Sem freio! Fichas no meio! 💥',
        'É tudo ou nada agora! ⚡'
      ],
      BIG_RAISE: [
        'Aumentando a pressão! 📈',
        'Vamos deixar esse pote interessante! 💰',
        'Tem coragem de pagar? 👀',
        'GTO na veia! 😎',
        'Mostra o jogo aí! 🎯'
      ],
      FOLD_TO_RAISE: [
        'Essa eu passo... 🏳️',
        'Boa aposta, dessa vez você levou! 😅',
        'Vou guardar fichas pra próxima. 🛡️',
        'Hmm, cheira a armadilha... 🪤',
        'Respeitei! Pega esse pote. 🤝'
      ],
      WIN_POT: [
        'Valeu pelas fichas! 🏆',
        'Leitura perfeita! 🧠',
        'Mais um pote pra conta! 💎',
        'Não foi dessa vez! 😜',
        'A mesa agradece! 👑'
      ]
    };
    const moods = {
      ALL_IN: 'hyped',
      BIG_RAISE: 'confident',
      FOLD_TO_RAISE: 'cautious',
      WIN_POT: 'celebrating'
    };
    const pool = phrases[eventType];
    if (!pool || pool.length === 0) return;
    this.botChat = {
      seat: player.seat,
      playerName: player.name,
      text: pool[randomInt(0, pool.length)],
      mood: moods[eventType] || 'neutral'
    };
  }

  _checkBossRushProgression() {
    if (this.mode !== 'BOSS_RUSH') return;
    const boss = this.players[1];
    const hero = this.players[0];
    if (!boss || boss.stack > 0) return;

    const defeatedStage = this.bossStage;
    const defeatedBoss = BOSS_RUSH_STAGES[defeatedStage - 1];

    if (this.bossStage >= BOSS_RUSH_STAGES.length) {
      this.bossDefeatedAll = true;
      this.bossJustDefeated = {
        stage: defeatedStage,
        name: defeatedBoss?.name || boss.name,
        finalVictory: true
      };
      this.botChat = {
        seat: 1,
        playerName: boss.name,
        text: 'Incrível... você conquistou a Torre dos Mestres! 👑',
        mood: 'defeated'
      };
      return;
    }

    this.bossStage += 1;
    const nextBoss = BOSS_RUSH_STAGES[this.bossStage - 1];
    boss.name = nextBoss.name;
    boss.profile = nextBoss.profile;
    boss.stack = BOSS_RUSH_CONFIG.startingStack;
    boss.status = 'ACTIVE';
    boss.isAllIn = false;

    if (hero) {
      hero.stack = BOSS_RUSH_CONFIG.startingStack;
      hero.status = 'ACTIVE';
      hero.isAllIn = false;
    }

    this.bossJustDefeated = {
      stage: defeatedStage,
      name: defeatedBoss?.name || 'Boss',
      nextStage: this.bossStage,
      nextName: nextBoss.name,
      finalVictory: false
    };
    this.botChat = {
      seat: 1,
      playerName: nextBoss.name,
      text: `Estágio ${this.bossStage}/5! Eu sou ${nextBoss.name}! ⚔️`,
      mood: 'confident'
    };
  }

  _checkTournamentEliminations() {
    if (!this.tournament) return;
    const t = this.tournament;

    // Eliminar jogadores com 0 fichas
    const newlyEliminated = [];
    for (const p of this.players) {
      if (p.status !== 'ELIMINATED' && p.stack <= 0) {
        p.status = 'ELIMINATED';
        newlyEliminated.push(p);
      }
    }

    for (const p of newlyEliminated) {
      const finishPos = t.playersRemaining;
      t.playersRemaining = Math.max(1, t.playersRemaining - 1);
      if (p.isHuman) {
        t.humanFinishPosition = finishPos;
        const prizeIdx = finishPos - 1;
        t.humanPrizeWon = prizeIdx >= 0 && prizeIdx < t.payouts.length ? t.payouts[prizeIdx] : 0;
        this._finalizeTournament();
        return;
      }
    }

    // Se o humano é o único sobrevivente no torneio
    if (t.playersRemaining <= 1 && this.players[0].status !== 'ELIMINATED') {
      t.humanFinishPosition = 1;
      t.humanPrizeWon = t.payouts[0] || 0;
      this._finalizeTournament();
    }
  }

  _finalizeTournament() {
    this.phase = 'TOURNAMENT_OVER';
    this.activeSeat = null;
    this.pendingAiTurn = false;
    this.pendingStreetAdvance = false;
  }

  _isRabbitHuntAvailable() {
    const human = this.players[0];
    return Boolean(
      (this.mode === 'CASH' || this.mode === 'TRAINING') &&
        human &&
        human.status === 'FOLDED' &&
        this.communityCards.length < 5 &&
        this.rabbitHunt.revealedCards.length === 0
    );
  }

  getState(includeHiddenCards = false) {
    return this._buildStateView({ includeHiddenCards, viewerPlayerId: null });
  }

  getStateForPlayer(playerId) {
    return this._buildStateView({ includeHiddenCards: false, viewerPlayerId: playerId });
  }

  _buildStateView({ includeHiddenCards = false, viewerPlayerId = null }) {
    const isShowdown = this.phase === 'SHOWDOWN';
    const playersView = this.players.map((p) => {
      const isViewer = viewerPlayerId ? p.id === viewerPlayerId : p.isHuman;
      const revealCards =
        includeHiddenCards ||
        isViewer ||
        (isShowdown && p.status !== 'FOLDED' && p.status !== 'ELIMINATED');

      return {
        seat: p.seat,
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        profile: p.profile,
        position: p.position,
        stack: p.stack,
        currentBet: p.currentBet,
        totalCommitted: p.totalCommitted,
        holeCards:
          p.holeCards.length === 0
            ? []
            : revealCards
              ? [...p.holeCards]
              : ['??', '??'],
        status: p.status,
        lastAction: p.lastAction,
        lastActionAmount: p.lastActionAmount,
        isAllIn: p.isAllIn,
        isWinner: p.isWinner,
        handRankName: p.handRankName,
        bestFive: revealCards ? p.bestFive : null,
        hudStats: formatHudStats(p._hud || createEmptyHudCounters())
      };
    });

    let tournamentView = null;
    if (this.tournament) {
      const t = this.tournament;
      const secRemaining = Math.max(
        0,
        t.secondsPerLevel - Math.floor((Date.now() - t.levelStartedAt) / 1000)
      );
      const tType = TOURNAMENT_TYPES[t.type] || TOURNAMENT_TYPES.SNG_6MAX;
      const totalChips = t.totalEntrants * tType.startingStack;
      const avgStack = Math.round(totalChips / Math.max(1, t.playersRemaining));
      const leaderboard = this.players
        .filter((p) => p.status !== 'ELIMINATED')
        .map((p) => ({
          id: p.id,
          name: p.name,
          stack: p.stack,
          isHuman: p.isHuman
        }))
        .sort((a, b) => b.stack - a.stack);

      tournamentView = {
        type: t.type,
        buyIn: t.buyIn,
        prizePool: t.prizePool,
        payouts: [...t.payouts],
        level: t.level,
        handsInLevel: t.handsInLevel,
        handsPerLevel: t.handsPerLevel,
        secondsRemainingInLevel: secRemaining,
        blindTimerSeconds: secRemaining,
        playersRemaining: t.playersRemaining,
        totalEntrants: t.totalEntrants,
        avgStack,
        isBubble: t.playersRemaining === t.payouts.length + 1,
        isFinalTable: t.playersRemaining <= 6,
        leaderboard,
        humanFinishPosition: t.humanFinishPosition,
        humanPrizeWon: t.humanPrizeWon
      };
    }

    const activePlayer = this.activeSeat !== null ? this.players[this.activeSeat] : null;
    const isViewerTurn =
      activePlayer &&
      (viewerPlayerId ? activePlayer.id === viewerPlayerId : activePlayer.isHuman);
    const validActions = isViewerTurn ? this.getValidActions(this.activeSeat) : null;

    return {
      sessionId: this.sessionId,
      mode: this.mode,
      tableSize: this.tableSize,
      stakeId: this.stake ? this.stake.id : null,
      coachEnabled: this.coachEnabled,
      runItTwice: this.runItTwice,
      spotId: this.spotId,
      handNumber: this.handNumber,
      phase: this.phase,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      ante: this.ante,
      tournament: tournamentView,
      dealerSeat: this.dealerSeat,
      sbSeat: this.sbSeat,
      bbSeat: this.bbSeat,
      activeSeat: this.activeSeat,
      pots: this.pots.map((p) => ({ amount: p.amount, eligibleSeats: [...p.eligibleSeats] })),
      totalPot: this.getTotalPot(),
      currentBet: this.currentBet,
      minRaiseTo: this.minRaiseTo,
      communityCards: [...this.communityCards],
      secondBoard: this.secondBoard ? [...this.secondBoard] : null,
      rabbitHunt: {
        available: this._isRabbitHuntAvailable(),
        revealedCards: [...this.rabbitHunt.revealedCards]
      },
      players: playersView,
      validActions,
      coachAnalysis: this.coachAnalysis,
      lastCoachFeedback: this.lastCoachFeedback,
      winners: this.winners,
      pendingAiTurn: this.pendingAiTurn,
      pendingStreetAdvance: this.pendingStreetAdvance,
      lastEvent: this.lastEvent,
      botChat: this.botChat,
      bossRush:
        this.mode === 'BOSS_RUSH'
          ? {
              stage: this.bossStage,
              totalStages: BOSS_RUSH_STAGES.length,
              bossName: BOSS_RUSH_STAGES[this.bossStage - 1]?.name || 'Boss',
              bossProfile: BOSS_RUSH_STAGES[this.bossStage - 1]?.profile || 'NIT',
              bossTitle: BOSS_RUSH_STAGES[this.bossStage - 1]?.title || '',
              defeatedAll: this.bossDefeatedAll,
              justDefeated: this.bossJustDefeated
            }
          : null
    };
  }
}
