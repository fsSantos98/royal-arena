import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { START_FEN } from '../src/engine/constants.js';
import { perft } from '../src/engine/perft.js';

describe('Perft — FIDE Move Generation Verification', () => {
  it('Posição Inicial: profundidades 1 a 4 (20, 400, 8902, 197281)', () => {
    assert.equal(perft(START_FEN, 1), 20);
    assert.equal(perft(START_FEN, 2), 400);
    assert.equal(perft(START_FEN, 3), 8902);
    assert.equal(perft(START_FEN, 4), 197281);
  });

  it('Kiwipete: profundidades 1 a 3 (48, 2039, 97862)', () => {
    const kiwipete = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
    assert.equal(perft(kiwipete, 1), 48);
    assert.equal(perft(kiwipete, 2), 2039);
    assert.equal(perft(kiwipete, 3), 97862);
  });

  it('Posição 3 (En Passant / Rei exposto): profundidades 1 a 4 (14, 191, 2812, 43238)', () => {
    const pos3 = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1';
    assert.equal(perft(pos3, 1), 14);
    assert.equal(perft(pos3, 2), 191);
    assert.equal(perft(pos3, 3), 2812);
    assert.equal(perft(pos3, 4), 43238);
  });

  it('Posição 4 (Promoções e Roques): profundidades 1 a 3 (6, 264, 9467)', () => {
    const pos4 = 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1';
    assert.equal(perft(pos4, 1), 6);
    assert.equal(perft(pos4, 2), 264);
    assert.equal(perft(pos4, 3), 9467);
  });

  it('Posição 5 (Promoção + Roque + Cravada): profundidades 1 a 3 (44, 1486, 62379)', () => {
    const pos5 = 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8';
    assert.equal(perft(pos5, 1), 44);
    assert.equal(perft(pos5, 2), 1486);
    assert.equal(perft(pos5, 3), 62379);
  });
});
