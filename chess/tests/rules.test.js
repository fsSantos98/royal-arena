import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { START_FEN } from '../src/engine/constants.js';
import { parseFen, exportFen } from '../src/engine/fen.js';
import { generateLegalMoves } from '../src/engine/movegen.js';
import {
  getGameStatus,
  isFiftyMoveDraw,
  isThreefoldRepetition,
  isInsufficientMaterial,
} from '../src/engine/rules.js';
import {
  findLegalMove,
  moveToSan,
  sanToMove,
  moveToUci,
  uciToMove,
  exportPgn,
} from '../src/engine/pgn.js';

describe('Regras FIDE, FEN, SAN e PGN', () => {
  it('Roque curto e longo funcionam e são bloqueados se rei em xeque ou casa intermediária atacada', () => {
    // Ambos roques disponíveis e livres
    const freeFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const b1 = parseFen(freeFen);
    assert.ok(findLegalMove(b1, { from: 'e1', to: 'g1' }), 'Roque curto branco deve ser legal');
    assert.ok(findLegalMove(b1, { from: 'e1', to: 'c1' }), 'Roque longo branco deve ser legal');

    // Executa roque longo branco e verifica posição da torre em d1
    const castleQ = findLegalMove(b1, { from: 'e1', to: 'c1' });
    b1.makeMove(castleQ);
    assert.equal(exportFen(b1).split(' ')[0], 'r3k2r/8/8/8/8/8/8/2KR3R');

    // Rei em xeque não pode rocar (torre preta em e8 dando xeque em e1)
    const inCheckFen = '4r2k/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    const bCheck = parseFen(inCheckFen);
    assert.equal(findLegalMove(bCheck, { from: 'e1', to: 'g1' }), null);
    assert.equal(findLegalMove(bCheck, { from: 'e1', to: 'c1' }), null);

    // Casa intermediária f1 atacada por torre em f8 -> bloqueia O-O, permite O-O-O
    const f1Attacked = '5r1k/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    const bMid = parseFen(f1Attacked);
    assert.equal(findLegalMove(bMid, { from: 'e1', to: 'g1' }), null);
    assert.ok(findLegalMove(bMid, { from: 'e1', to: 'c1' }));

    // Casa d1 atacada por torre em d8 -> bloqueia O-O-O, permite O-O
    const d1Attacked = '3r3k/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    const bMidQ = parseFen(d1Attacked);
    assert.equal(findLegalMove(bMidQ, { from: 'e1', to: 'c1' }), null);
    assert.ok(findLegalMove(bMidQ, { from: 'e1', to: 'g1' }));
  });

  it('En passant captura o peão adversário corretamente e expira após 1 lance', () => {
    const board = parseFen('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
    const epMove = findLegalMove(board, { from: 'e5', to: 'd6' });
    assert.ok(epMove, 'Captura en passant e5xd6 deve ser legal');
    assert.equal(epMove.flags, 'en_passant');

    const san = moveToSan(board, epMove);
    assert.equal(san, 'exd6');

    board.makeMove(epMove);
    const fenAfter = exportFen(board);
    assert.equal(fenAfter, 'rnbqkbnr/ppp1pppp/3P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3');
  });

  it('Promoção gera opções para Q, R, B e N', () => {
    const board = parseFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    for (const promo of ['q', 'r', 'b', 'n']) {
      const m = findLegalMove(board, { from: 'a7', to: 'a8', promotion: promo });
      assert.ok(m, `Promoção para ${promo} deve existir`);
      assert.equal(moveToUci(m), `a7a8${promo}`);
    }
    const promoN = findLegalMove(board, { from: 'a7', to: 'a8', promotion: 'n' });
    assert.equal(moveToSan(board, promoN), 'a8=N');
  });

  it("Xeque-mate (Fool's Mate) detecta CHECKMATE e vencedor correto", () => {
    const board = parseFen(START_FEN);
    const seq = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    for (const uci of seq) {
      const m = uciToMove(board, uci);
      assert.ok(m, `Lance ${uci} deve ser legal`);
      board.makeMove(m);
    }
    const status = getGameStatus(board);
    assert.equal(status.status, 'CHECKMATE');
    assert.equal(status.winner, 'b');
    assert.equal(status.score, '0-1');
  });

  it('Afogamento (Stalemate) detecta STALEMATE e empate 1/2-1/2', () => {
    // Rei preto em h8, Dama branca em f7, Rei branco em g6 -> pretas afogadas
    const board = parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    assert.equal(generateLegalMoves(board).length, 0);
    const status = getGameStatus(board);
    assert.equal(status.status, 'STALEMATE');
    assert.equal(status.winner, 'draw');
    assert.equal(status.score, '1/2-1/2');
  });

  it('Repetição tripla é detectada corretamente', () => {
    const board = parseFen(START_FEN);
    const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
    for (const uci of cycle) {
      const m = uciToMove(board, uci);
      board.makeMove(m);
    }
    assert.equal(isThreefoldRepetition(board), true);
    const status = getGameStatus(board);
    assert.equal(status.status, 'DRAW_REPETITION');
    assert.equal(status.score, '1/2-1/2');
  });

  it('Regra dos 50 lances (halfmoveClock >= 100) é detectada', () => {
    const board = parseFen('4k3/8/8/8/8/8/R7/4K3 w - - 100 60');
    assert.equal(isFiftyMoveDraw(board), true);
    const status = getGameStatus(board);
    assert.equal(status.status, 'DRAW_FIFTY_MOVES');
    assert.equal(status.score, '1/2-1/2');
  });

  it('Material insuficiente: K vs K, K+B vs K, K+N vs K e bispos mesma cor', () => {
    assert.equal(isInsufficientMaterial(parseFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1')), true);
    assert.equal(isInsufficientMaterial(parseFen('4k3/8/8/8/8/8/2B5/4K3 w - - 0 1')), true);
    assert.equal(isInsufficientMaterial(parseFen('4k3/8/8/8/8/8/2N5/4K3 w - - 0 1')), true);
    // K+B vs K+B mesma cor (c1 = escuro, f8 = escuro)
    assert.equal(isInsufficientMaterial(parseFen('5b2/4k3/8/8/8/8/8/2B1K3 w - - 0 1')), true);
    // K+B vs K+B cores opostas (c1 = escuro, c8 = claro) -> NÃO é insuficiente
    assert.equal(isInsufficientMaterial(parseFen('2b5/4k3/8/8/8/8/8/2B1K3 w - - 0 1')), false);
    // K+R vs K -> NÃO é insuficiente
    assert.equal(isInsufficientMaterial(parseFen('4k3/8/8/8/8/8/R7/4K3 w - - 0 1')), false);
  });

  it('Conversão FEN roundtrip e desambiguação SAN (Rad1 / R1d2) + exportPgn', () => {
    const fens = [
      START_FEN,
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    ];
    for (const fen of fens) {
      assert.equal(exportFen(parseFen(fen)), fen);
    }

    // Desambiguação por coluna: Torres em a1 e h1 indo para d1 (Rei fora da 1ª fileira) -> Rad1
    const bFile = parseFen('4k3/8/8/8/8/8/4K3/R6R w - - 0 1');
    const rad1 = findLegalMove(bFile, { from: 'a1', to: 'd1' });
    assert.equal(moveToSan(bFile, rad1), 'Rad1');
    assert.equal(sanToMove(bFile, 'Rad1').from, rad1.from);

    // Desambiguação por fileira: Torres em d1 e d5 indo para d2 -> R1d2
    const bRank = parseFen('4k3/8/8/3R4/8/8/8/3RK3 w - - 0 1');
    const r1d2 = findLegalMove(bRank, { from: 'd1', to: 'd2' });
    assert.equal(moveToSan(bRank, r1d2), 'R1d2');
    assert.equal(sanToMove(bRank, 'R1d2').from, r1d2.from);

    // Export PGN
    const pgn = exportPgn({
      tags: { White: 'Alice', Black: 'Bob' },
      sanMoves: ['e4', 'e5', 'Nf3', 'Nc6'],
      result: '*',
    });
    assert.match(pgn, /\[White "Alice"\]/);
    assert.match(pgn, /1\. e4 e5 2\. Nf3 Nc6 \*/);
  });
});
