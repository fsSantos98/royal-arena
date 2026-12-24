import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  HAND_CATEGORY_NAMES,
  evaluateHand,
  compareHands
} from '../src/engine/evaluator.js';

describe('Hand Evaluator', () => {
  it('identifica corretamente todas as 10 categorias de mãos em ordem estrita de força', () => {
    const hands = [
      { name: 'High Card', category: 0, cards: ['As', 'Kd', '9c', '6h', '2s'] },
      { name: 'One Pair', category: 1, cards: ['As', 'Ad', 'Kc', '8h', '3s'] },
      { name: 'Two Pair', category: 2, cards: ['Ks', 'Kd', '9c', '9h', '4s'] },
      { name: 'Three of a Kind', category: 3, cards: ['Qs', 'Qd', 'Qc', '8h', '2s'] },
      { name: 'Straight', category: 4, cards: ['Ts', '9d', '8c', '7h', '6s'] },
      { name: 'Flush', category: 5, cards: ['As', 'Js', '8s', '5s', '2s'] },
      { name: 'Full House', category: 6, cards: ['Js', 'Jd', 'Jc', '4h', '4s'] },
      { name: 'Four of a Kind', category: 7, cards: ['7s', '7d', '7c', '7h', 'As'] },
      { name: 'Straight Flush', category: 8, cards: ['9h', '8h', '7h', '6h', '5h'] },
      { name: 'Royal Flush', category: 9, cards: ['As', 'Ks', 'Qs', 'Js', 'Ts'] }
    ];

    const evaluated = hands.map((h) => {
      const res = evaluateHand(h.cards);
      assert.equal(res.category, h.category, `Categoria esperada para ${h.name}`);
      assert.equal(res.name, HAND_CATEGORY_NAMES[h.category]);
      assert.equal(res.bestFive.length, 5);
      return res;
    });

    for (let i = 1; i < evaluated.length; i++) {
      assert.ok(
        compareHands(evaluated[i], evaluated[i - 1]) > 0,
        `${evaluated[i].name} deve vencer ${evaluated[i - 1].name}`
      );
    }
  });

  it('avalia corretamente Wheel Straight (A-2-3-4-5) e Steel Wheel (A-2-3-4-5 suited)', () => {
    const wheel = evaluateHand(['As', '2d', '3c', '4h', '5s']);
    const sixHighStraight = evaluateHand(['2s', '3d', '4c', '5h', '6s']);
    const steelWheel = evaluateHand(['Ah', '2h', '3h', '4h', '5h']);
    const sixHighSF = evaluateHand(['2c', '3c', '4c', '5c', '6c']);

    assert.equal(wheel.name, 'Straight');
    assert.equal(wheel.category, 4);
    assert.deepEqual(wheel.bestFive, ['5s', '4h', '3c', '2d', 'As']);
    assert.ok(compareHands(wheel, sixHighStraight) < 0, 'A-2-3-4-5 deve perder para 2-3-4-5-6');

    assert.equal(steelWheel.name, 'Straight Flush');
    assert.equal(steelWheel.category, 8);
    assert.deepEqual(steelWheel.bestFive, ['5h', '4h', '3h', '2h', 'Ah']);
    assert.ok(compareHands(steelWheel, sixHighSF) < 0, 'Steel Wheel deve perder para 6-high Straight Flush');
    assert.ok(compareHands(steelWheel, evaluateHand(['As', 'Kd', 'Qc', 'Jh', 'Ts'])) > 0);
  });

  it('resolve desempates de kickers em todas as categorias relevantes', () => {
    // High Card kicker
    assert.ok(
      compareHands(
        evaluateHand(['As', 'Kd', '9c', '6h', '4s']),
        evaluateHand(['Ah', 'Kc', '9d', '6s', '3h'])
      ) > 0
    );

    // One Pair kicker
    assert.ok(
      compareHands(
        evaluateHand(['Ks', 'Kd', 'Ac', '8h', '3s']),
        evaluateHand(['Kh', 'Kc', 'Qd', '8s', '3h'])
      ) > 0
    );

    // Two Pair: par maior, par menor, kicker
    assert.ok(
      compareHands(
        evaluateHand(['As', 'Ad', '5c', '5h', '2s']),
        evaluateHand(['Kh', 'Kc', 'Qd', 'Qs', 'Ah'])
      ) > 0
    );
    assert.ok(
      compareHands(
        evaluateHand(['As', 'Ad', '9c', '9h', '2s']),
        evaluateHand(['Ah', 'Ac', '8d', '8s', 'Kh'])
      ) > 0
    );
    assert.ok(
      compareHands(
        evaluateHand(['As', 'Ad', '9c', '9h', 'Ks']),
        evaluateHand(['Ah', 'Ac', '9d', '9s', 'Qh'])
      ) > 0
    );

    // Three of a Kind kicker
    assert.ok(
      compareHands(
        evaluateHand(['8s', '8d', '8c', 'Ah', '4s']),
        evaluateHand(['8h', '8c', '8s', 'Kd', 'Qs'])
      ) > 0
    );

    // Full House: trinca maior vence; trinca igual -> par maior vence
    assert.ok(
      compareHands(
        evaluateHand(['Ks', 'Kd', 'Kc', '2h', '2s']),
        evaluateHand(['Qh', 'Qc', 'Qd', 'As', 'Ah'])
      ) > 0
    );
    assert.ok(
      compareHands(
        evaluateHand(['Qs', 'Qd', 'Qc', 'Ah', 'As']),
        evaluateHand(['Qh', 'Qc', 'Qd', 'Ks', 'Kh'])
      ) > 0
    );

    // Four of a Kind kicker
    assert.ok(
      compareHands(
        evaluateHand(['9s', '9d', '9c', '9h', 'As']),
        evaluateHand(['9s', '9d', '9c', '9h', 'Kd'])
      ) > 0
    );

    // Flush kicker
    assert.ok(
      compareHands(
        evaluateHand(['As', 'Js', '9s', '5s', '3s']),
        evaluateHand(['Ah', 'Jh', '9h', '5h', '2h'])
      ) > 0
    );
  });

  it('retorna 0 (empate exato / split pot) para mãos equivalentes independente do naipe', () => {
    const p1 = evaluateHand(['As', 'Kd', 'Qc', 'Jh', '9s', '4d', '2c']);
    const p2 = evaluateHand(['Ah', 'Kc', 'Qs', 'Jd', '9h', '3s', '2d']);
    assert.equal(compareHands(p1, p2), 0);

    // Board joga (straight no board)
    const board = ['Ts', '9d', '8c', '7h', '6s'];
    const h1 = evaluateHand(['2c', '3d', ...board]);
    const h2 = evaluateHand(['4h', '5c', ...board]);
    assert.equal(compareHands(h1, h2), 0);
  });

  it('extrai a melhor mão de 5 cartas dentre 7 cartas disponíveis', () => {
    // Board tem 2 pares e flush draw; jogador completa Flush no 7-card eval
    const res = evaluateHand(['As', '7s', 'Ks', 'Kd', '9s', '9c', '2s']);
    assert.equal(res.name, 'Flush');
    assert.equal(res.category, 5);
    assert.deepEqual(res.bestFive, ['As', 'Ks', '9s', '7s', '2s']);

    // 7 cartas com 3 pares -> melhor Two Pair (dois pares maiores + maior kicker)
    const twoPair = evaluateHand(['As', 'Ad', 'Kc', 'Kh', '5s', '5d', 'Qs']);
    assert.equal(twoPair.name, 'Two Pair');
    assert.deepEqual(twoPair.bestFive, ['As', 'Ad', 'Kc', 'Kh', 'Qs']);

    // 6 cartas também funciona
    const sixCards = evaluateHand(['Th', 'Jh', 'Qh', 'Kh', 'Ah', '2d']);
    assert.equal(sixCards.name, 'Royal Flush');
  });

  it('lança erro para entradas inválidas', () => {
    assert.throws(() => evaluateHand(['As', 'Kd', 'Qc', 'Jh']), /entre 5 e 7/);
    assert.throws(() => evaluateHand(['As', 'Kd', 'Qc', 'Jh', 'Ts', '9d', '8c', '7h']), /entre 5 e 7/);
    assert.throws(() => evaluateHand(['XX', 'Kd', 'Qc', 'Jh', 'Ts']), /Carta inválida/);
  });
});
