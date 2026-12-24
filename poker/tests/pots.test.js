import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculatePots, distributePots, roundMoney } from '../src/engine/pots.js';

describe('Pots & Side Pots', () => {
  it('calcula e distribui pote simples para único vencedor', () => {
    const players = [
      { seat: 0, totalCommitted: 50, status: 'ACTIVE' },
      { seat: 1, totalCommitted: 50, status: 'ACTIVE' },
      { seat: 2, totalCommitted: 20, status: 'FOLDED' }
    ];

    const pots = calculatePots(players);
    assert.equal(pots.length, 1);
    assert.equal(pots[0].amount, 120);
    assert.deepEqual(pots[0].eligibleSeats, [0, 1]);

    const evals = new Map([
      [0, { score: 200, name: 'Two Pair', bestFive: [] }],
      [1, { score: 500, name: 'Flush', bestFive: [] }]
    ]);

    const { payoutsBySeat, potResults } = distributePots(pots, evals, 0, 3, 0.01);
    assert.equal(payoutsBySeat.get(1), 120);
    assert.equal(payoutsBySeat.has(0), false);
    assert.equal(potResults.length, 1);
    assert.deepEqual(potResults[0].winnerSeats, [1]);
  });

  it('divide split pot igualmente entre vencedores empatados', () => {
    const players = [
      { seat: 0, totalCommitted: 100, status: 'ACTIVE' },
      { seat: 1, totalCommitted: 100, status: 'ACTIVE' },
      { seat: 2, totalCommitted: 100, status: 'FOLDED' }
    ];

    const pots = calculatePots(players);
    assert.equal(pots[0].amount, 300);

    const evals = new Map([
      [0, { score: 777, name: 'Straight', bestFive: [] }],
      [1, { score: 777, name: 'Straight', bestFive: [] }]
    ]);

    const { payoutsBySeat } = distributePots(pots, evals, 2, 3, 1);
    assert.equal(payoutsBySeat.get(0), 150);
    assert.equal(payoutsBySeat.get(1), 150);
  });

  it('forma Main Pot e múltiplos Side Pots com 4 jogadores em all-in de stacks diferentes', () => {
    // Seat 0: all-in 20 (melhor mão!)
    // Seat 1: foldou após apostar 40 (não pode ganhar nada!)
    // Seat 2: all-in 60 (segunda melhor mão)
    // Seat 3: all-in 100 (terceira melhor mão)
    // Seat 4: pagou 100 (pior mão)
    const players = [
      { seat: 0, totalCommitted: 20, status: 'ALL_IN' },
      { seat: 1, totalCommitted: 40, status: 'FOLDED' },
      { seat: 2, totalCommitted: 60, status: 'ALL_IN' },
      { seat: 3, totalCommitted: 100, status: 'ALL_IN' },
      { seat: 4, totalCommitted: 100, status: 'ACTIVE' }
    ];

    const pots = calculatePots(players);
    // Main Pot: 20 * 5 = 100 -> elegíveis [0, 2, 3, 4]
    // Side Pot 1 (até 60): 0 (seat0) + 20 (seat1) + 40 (seat2) + 40 (seat3) + 40 (seat4) = 140 -> elegíveis [2, 3, 4]
    // Side Pot 2 (até 100): 40 (seat3) + 40 (seat4) = 80 -> elegíveis [3, 4]
    assert.equal(pots.length, 3);
    assert.deepEqual(pots[0], { amount: 100, eligibleSeats: [0, 2, 3, 4] });
    assert.deepEqual(pots[1], { amount: 140, eligibleSeats: [2, 3, 4] });
    assert.deepEqual(pots[2], { amount: 80, eligibleSeats: [3, 4] });

    const totalSum = pots.reduce((s, p) => s + p.amount, 0);
    assert.equal(totalSum, 320);

    // Seat 0 tem a maior mão, mas só é elegível ao Main Pot!
    // Seat 2 ganha Side Pot 1; Seat 3 ganha Side Pot 2.
    const evals = new Map([
      [0, { score: 900, name: 'Full House', bestFive: [] }],
      [2, { score: 700, name: 'Flush', bestFive: [] }],
      [3, { score: 500, name: 'Straight', bestFive: [] }],
      [4, { score: 100, name: 'High Card', bestFive: [] }]
    ]);

    const { payoutsBySeat } = distributePots(pots, evals, 0, 5, 1);
    assert.equal(payoutsBySeat.get(0), 100);
    assert.equal(payoutsBySeat.has(1), false);
    assert.equal(payoutsBySeat.get(2), 140);
    assert.equal(payoutsBySeat.get(3), 80);
    assert.equal(payoutsBySeat.has(4), false);
  });

  it('consolida side pots consecutivos quando apenas 1 jogador sobra com dead money de fold', () => {
    // Seat 0: all-in 30
    // Seat 1: foldou após apostar 50
    // Seat 2: pagou 50
    // Seat 3: pagou 50
    const players = [
      { seat: 0, totalCommitted: 30, status: 'ALL_IN' },
      { seat: 1, totalCommitted: 50, status: 'FOLDED' },
      { seat: 2, totalCommitted: 50, status: 'ACTIVE' },
      { seat: 3, totalCommitted: 50, status: 'ACTIVE' }
    ];

    const pots = calculatePots(players);
    // Main pot: 30*4 = 120 -> [0,2,3]
    // Side pot: 20*3 = 60 -> [2,3]
    assert.equal(pots.length, 2);
    assert.deepEqual(pots[0], { amount: 120, eligibleSeats: [0, 2, 3] });
    assert.deepEqual(pots[1], { amount: 60, eligibleSeats: [2, 3] });
  });

  it('aplica corretamente a regra de odd chip para o primeiro vencedor à esquerda do Dealer', () => {
    // Cash game (chipUnit = 0.01): pote de $10.01 dividido entre 2 vencedores -> $5.01 e $5.00
    // Dealer no seat 4, seatCount = 6. Ordem horária à esquerda do dealer: 5, 0, 1, 2, 3, 4
    // Vencedores nos seats 1 e 5 -> seat 5 está mais próximo à esquerda do dealer (dist 0) que seat 1 (dist 2).
    const pots = [{ amount: 10.01, eligibleSeats: [1, 5] }];
    const evals = new Map([
      [1, { score: 500, name: 'Two Pair', bestFive: [] }],
      [5, { score: 500, name: 'Two Pair', bestFive: [] }]
    ]);

    const cashResult = distributePots(pots, evals, 4, 6, 0.01);
    assert.equal(cashResult.payoutsBySeat.get(5), 5.01);
    assert.equal(cashResult.payoutsBySeat.get(1), 5.0);

    // Torneio (chipUnit = 1): pote de 101 dividido entre 3 vencedores (seats 0, 2, 3), dealer no seat 1
    // Ordem à esquerda do seat 1: 2 (dist 0), 3 (dist 1), 0 (dist 4)
    // 101 / 3 = 33 resto 2 -> seats 2 e 3 ganham 34, seat 0 ganha 33
    const tourneyPots = [{ amount: 101, eligibleSeats: [0, 2, 3] }];
    const tourneyEvals = new Map([
      [0, { score: 300, name: 'One Pair', bestFive: [] }],
      [2, { score: 300, name: 'One Pair', bestFive: [] }],
      [3, { score: 300, name: 'One Pair', bestFive: [] }]
    ]);

    const tourneyResult = distributePots(tourneyPots, tourneyEvals, 1, 6, 1);
    assert.equal(tourneyResult.payoutsBySeat.get(2), 34);
    assert.equal(tourneyResult.payoutsBySeat.get(3), 34);
    assert.equal(tourneyResult.payoutsBySeat.get(0), 33);
    assert.equal(roundMoney(34 + 34 + 33), 101);
  });
});
