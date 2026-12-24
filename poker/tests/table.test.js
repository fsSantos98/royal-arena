import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { PokerTable } from '../src/engine/table.js';
import { BLIND_LEVELS, CASH_STAKES, TOURNAMENT_TYPES } from '../src/engine/rules.js';
import { roundMoney } from '../src/engine/pots.js';
import { WalletStore } from '../src/server/walletStore.js';
import { SessionManager } from '../src/server/sessionManager.js';

function totalChipsOnTable(table) {
  return roundMoney(table.players.reduce((sum, p) => sum + p.stack, 0));
}

describe('PokerTable Engine', () => {
  it('aplica corretamente as regras de Heads-Up (BTN = SB, age 1º no Preflop e último no pós-flop)', () => {
    const table = new PokerTable({
      mode: 'CASH',
      tableSize: 'HEADS_UP',
      stakeId: 'LOW',
      buyIn: 500
    });

    table.startNewHand();
    assert.equal(table.seatCount, 2);
    assert.equal(table.dealerSeat, 0);
    assert.equal(table.sbSeat, 0);
    assert.equal(table.bbSeat, 1);
    assert.equal(table.players[0].position, 'BTN');
    assert.equal(table.players[1].position, 'BB');

    // Preflop: BTN/SB (seat 0) age primeiro
    assert.equal(table.phase, 'PREFLOP');
    assert.equal(table.activeSeat, 0);

    table.applyAction(0, 'CALL');
    assert.equal(table.activeSeat, 1);
    table.applyAction(1, 'CHECK');

    assert.equal(table.pendingStreetAdvance, true);
    table.advanceStreet();

    // Flop: BB (seat 1) age primeiro, BTN/SB (seat 0) age por último
    assert.equal(table.phase, 'FLOP');
    assert.equal(table.communityCards.length, 3);
    assert.equal(table.activeSeat, 1);
    table.applyAction(1, 'CHECK');
    assert.equal(table.activeSeat, 0);
  });

  it('executa fluxo completo Preflop -> Flop -> Turn -> River -> Showdown com conservação de fichas', () => {
    const table = new PokerTable({
      mode: 'CASH',
      tableSize: 'HEADS_UP',
      stakeId: 'LOW',
      buyIn: 500
    });

    const initialChips = totalChipsOnTable(table);
    table.startNewHand();

    // Preflop
    table.applyAction(0, 'RAISE', 15);
    table.applyAction(1, 'CALL');
    assert.equal(table.pendingStreetAdvance, true);
    table.advanceStreet();
    assert.equal(table.phase, 'FLOP');
    assert.equal(table.communityCards.length, 3);

    // Flop
    table.applyAction(1, 'CHECK');
    table.applyAction(0, 'BET', 20);
    table.applyAction(1, 'CALL');
    assert.equal(table.pendingStreetAdvance, true);
    table.advanceStreet();
    assert.equal(table.phase, 'TURN');
    assert.equal(table.communityCards.length, 4);

    // Turn
    table.applyAction(1, 'CHECK');
    table.applyAction(0, 'CHECK');
    assert.equal(table.pendingStreetAdvance, true);
    table.advanceStreet();
    assert.equal(table.phase, 'RIVER');
    assert.equal(table.communityCards.length, 5);

    // River
    table.applyAction(1, 'BET', 30);
    table.applyAction(0, 'CALL');
    assert.equal(table.pendingStreetAdvance, true);
    table.advanceStreet();

    assert.equal(table.phase, 'SHOWDOWN');
    assert.ok(table.winners.length >= 1);
    assert.equal(totalChipsOnTable(table), initialChips);

    // No showdown, cartas dos jogadores ativos são reveladas no state público
    const state = table.getState(false);
    assert.notEqual(state.players[1].holeCards[0], '??');
  });

  it('resolve vitória por fold mantendo cartas ocultas e conservando fichas', () => {
    const table = new PokerTable({
      mode: 'CASH',
      tableSize: '6MAX',
      stakeId: 'MICRO',
      buyIn: 100
    });

    const initialChips = totalChipsOnTable(table);
    table.startNewHand();

    // Todos até o último ativo dão fold
    while (table.phase === 'PREFLOP' && table.activeSeat !== null) {
      const seat = table.activeSeat;
      if (seat === table.bbSeat) {
        // Se chegou no BB com chance de check, outro jogador ainda está ativo; force raise e fold
        const valid = table.getValidActions(seat);
        if (valid.canRaise) {
          table.applyAction(seat, 'RAISE', valid.minRaiseTo);
        } else {
          table.applyAction(seat, 'FOLD');
        }
      } else {
        table.applyAction(seat, 'FOLD');
      }
    }

    assert.equal(table.phase, 'HAND_COMPLETE');
    assert.equal(table.winners.length, 1);
    assert.equal(table.winners[0].handRankName, null);
    assert.equal(totalChipsOnTable(table), initialChips);
  });

  it('executa runout automático até o showdown quando todos os ativos estão em all-in', () => {
    const table = new PokerTable({
      mode: 'CASH',
      tableSize: 'HEADS_UP',
      stakeId: 'LOW',
      buyIn: 200
    });

    const initialChips = totalChipsOnTable(table);
    table.startNewHand();

    // Seat 0 vai all-in, Seat 1 paga
    table.applyAction(0, 'ALL_IN');
    assert.equal(table.players[0].isAllIn, true);
    table.applyAction(1, 'CALL');

    assert.equal(table.pendingStreetAdvance, true);

    // Avança Flop -> Turn -> River -> Showdown via stepAi()
    let guard = 0;
    while (table.phase !== 'SHOWDOWN' && guard < 10) {
      table.stepAi();
      guard++;
    }

    assert.equal(table.phase, 'SHOWDOWN');
    assert.equal(table.communityCards.length, 5);
    assert.equal(totalChipsOnTable(table), initialChips);
  });

  it('Cash Game: buy-in, rebuy e cash-out mantêm conservação financeira com a carteira', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poker-qa-cash-'));
    const walletPath = path.join(tmpDir, 'wallet.json');
    const walletStore = new WalletStore(walletPath);
    const manager = new SessionManager(walletStore);

    try {
      const initialWallet = await walletStore.getWallet();
      assert.equal(initialWallet.balance, 1000);

      // Buy-in de $200 em LOW (max $500)
      const startRes = await manager.startSession({
        mode: 'CASH',
        tableSize: 'HEADS_UP',
        stakeId: 'LOW',
        buyIn: 200
      });
      assert.equal(startRes.wallet.balance, 800);

      // Humano dá fold na mão para poder fazer rebuy e cashout
      if (manager.activeTable.activeSeat === 0) {
        await manager.handleAction('FOLD');
      } else {
        await manager.stepAi();
        if (manager.activeTable.activeSeat === 0) {
          await manager.handleAction('FOLD');
        }
      }

      // Aguardar fim da mão se ainda não terminou
      while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(manager.activeTable.phase)) {
        if (manager.activeTable.activeSeat === 0) {
          await manager.handleAction('FOLD');
        } else {
          await manager.stepAi();
        }
      }

      const stackBeforeRebuy = manager.activeTable.players[0].stack;
      const rebuyRes = await manager.rebuy(100);
      assert.equal(rebuyRes.wallet.balance, 700);
      assert.equal(rebuyRes.gameState.players[0].stack, roundMoney(stackBeforeRebuy + 100));

      // Rebuy acima do maxBuyIn ($500) deve falhar
      await assert.rejects(() => manager.rebuy(300), /Max Buy-in/);

      // Cash-out devolve o stack exato para a carteira
      const expectedCashout = rebuyRes.gameState.players[0].stack;
      const cashoutRes = await manager.cashout();
      assert.equal(cashoutRes.cashedOutAmount, expectedCashout);
      assert.equal(cashoutRes.wallet.balance, roundMoney(700 + expectedCashout));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('Torneio SNG_6MAX: sobe blinds após handsPerLevel, elimina jogadores e distribui prêmios', () => {
    const table = new PokerTable({
      mode: 'TOURNAMENT',
      tournamentType: 'SNG_6MAX',
      tournamentBuyIn: 50
    });

    assert.equal(table.tournament.type, 'SNG_6MAX');
    assert.equal(table.tournament.prizePool, 300);
    assert.deepEqual(table.tournament.payouts, [195, 105]);
    assert.equal(table.smallBlind, BLIND_LEVELS[0].sb);
    assert.equal(table.bigBlind, BLIND_LEVELS[0].bb);

    // Simular 8 mãos (handsPerLevel = 8) para testar aumento de blinds na mão 9
    for (let h = 1; h <= TOURNAMENT_TYPES.SNG_6MAX.handsPerLevel; h++) {
      table.startNewHand();
      // Resolver mão rapidamente por fold
      while (['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(table.phase)) {
        if (table.pendingStreetAdvance) {
          table.advanceStreet();
        } else {
          table.applyAction(table.activeSeat, 'FOLD');
        }
      }
    }

    assert.equal(table.tournament.level, 1);
    assert.equal(table.tournament.handsInLevel, 8);

    // Na 9ª mão, blinds sobem para nível 2
    table.startNewHand();
    assert.equal(table.tournament.level, 2);
    assert.equal(table.smallBlind, BLIND_LEVELS[1].sb);
    assert.equal(table.bigBlind, BLIND_LEVELS[1].bb);

    // Testar eliminação de IAs até restar apenas o humano (1º lugar)
    for (let s = 1; s < 6; s++) {
      table.players[s].stack = 0;
    }
    table._checkTournamentEliminations();
    assert.equal(table.phase, 'TOURNAMENT_OVER');
    assert.equal(table.tournament.humanFinishPosition, 1);
    assert.equal(table.tournament.humanPrizeWon, 195);
  });

  it('Torneio MTT_18: inicializa 18 entrantes, premiação top 3 e credita prêmio ao eliminar humano', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poker-qa-mtt-'));
    const walletPath = path.join(tmpDir, 'wallet.json');
    const walletStore = new WalletStore(walletPath);
    const manager = new SessionManager(walletStore);

    try {
      const startRes = await manager.startSession({
        mode: 'TOURNAMENT',
        tournamentType: 'MTT_18',
        tournamentBuyIn: 50
      });

      // Prize pool = 18 * 50 = 900 -> [450, 270, 180]
      assert.equal(startRes.wallet.balance, 950);
      assert.equal(startRes.gameState.tournament.totalEntrants, 18);
      assert.deepEqual(startRes.gameState.tournament.payouts, [450, 270, 180]);

      // Simular que restam 2 jogadores e o humano é eliminado em 2º lugar -> ganha $270
      const table = manager.activeTable;
      table.tournament.playersRemaining = 2;
      table.players[0].stack = 0;
      table._checkTournamentEliminations();

      assert.equal(table.phase, 'TOURNAMENT_OVER');
      assert.equal(table.tournament.humanFinishPosition, 2);
      assert.equal(table.tournament.humanPrizeWon, 270);

      await manager._handleHandOrTournamentCompletion();
      const walletAfter = await walletStore.getWallet();
      assert.equal(walletAfter.balance, 950 + 270);
      assert.equal(walletAfter.stats.tournamentsPlayed, 1);
      assert.equal(walletAfter.stats.tournamentsCashed, 1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
