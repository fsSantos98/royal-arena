import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { START_FEN } from '../src/engine/constants.js';
import { parseFen } from '../src/engine/fen.js';
import { uciToMove } from '../src/engine/pgn.js';
import { findBestMove } from '../src/ai/engine.js';
import { lookupBook, detectOpening } from '../src/ai/openings.js';
import { analyzeMove, getHint, CLASSIFICATION_META } from '../src/ai/coach.js';
import { PUZZLES } from '../src/ai/puzzles.js';
import { Board, uciToLegalMove } from '../src/ai/board.js';

describe('IA Grandmaster, Livro ECO, Coach e Puzzles', () => {
  it('findBestMove resolve Mate em 1 e Mate em 2 rapidamente e retorna lance legal', () => {
    // Mate em 1: Mate do Corredor (e1e8)
    const mate1Fen = '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1';
    const res1 = findBestMove(mate1Fen, { useBook: false, maxDepth: 4, maxTimeMs: 1000 });
    assert.equal(res1.bestMoveUci, 'e1e8');
    assert.equal(res1.mateIn, 1);
    assert.ok(uciToMove(parseFen(mate1Fen), res1.bestMoveUci));

    // Mate em 2: Desvio no Corredor (e2e8!)
    const mate2Fen = '3r2k1/5ppp/8/8/8/8/4Q3/4R1K1 w - - 0 1';
    const res2 = findBestMove(mate2Fen, { useBook: false, maxDepth: 5, maxTimeMs: 1500 });
    assert.equal(res2.bestMoveUci, 'e2e8');
    assert.equal(res2.mateIn, 2);
    assert.ok(uciToMove(parseFen(mate2Fen), res2.bestMoveUci));

    // Nunca retorna lance ilegal na posição inicial
    const resStart = findBestMove(START_FEN, { useBook: false, maxDepth: 3, maxTimeMs: 500 });
    assert.ok(resStart.bestMoveUci);
    assert.ok(uciToMove(parseFen(START_FEN), resStart.bestMoveUci));
  });

  it('lookupBook e detectOpening reconhecem aberturas ECO clássicas (Ruy Lopez, Siciliana)', () => {
    // Ruy Lopez: 1.e4 e5 2.Nf3 Nc6 3.Bb5
    const ruyMoves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'];
    const ruyOpening = detectOpening(ruyMoves);
    assert.ok(ruyOpening);
    assert.equal(ruyOpening.family, 'Ruy Lopez');
    assert.match(ruyOpening.eco, /^C/);

    // Siciliana Najdorf: 1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6
    const sicilianMoves = ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'];
    const sicilianOpening = detectOpening(sicilianMoves);
    assert.ok(sicilianOpening);
    assert.equal(sicilianOpening.family, 'Siciliana');
    assert.equal(sicilianOpening.eco, 'B90');

    // lookupBook a partir da posição inicial retorna um lance de livro válido
    const book = lookupBook(START_FEN, [], { maxBookDepth: 10 });
    assert.ok(book);
    assert.ok(book.moveUci);
    assert.ok(uciToMove(parseFen(START_FEN), book.moveUci));
  });

  it('analyzeMove e getHint retornam winPctLoss, classificação, setas e explicação em português', () => {
    // Lance normal de abertura (e2e4) -> classificação válida e winPctLoss numérico
    const fenBefore = START_FEN;
    const bAfterGood = parseFen(fenBefore);
    bAfterGood.makeMove(uciToMove(bAfterGood, 'e2e4'));
    const fenAfterGood = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

    const goodAnalysis = analyzeMove({
      fenBefore,
      fenAfter: fenAfterGood,
      moveUci: 'e2e4',
      playerColor: 'w',
      depth: 4,
    });
    assert.equal(typeof goodAnalysis.winPctLoss, 'number');
    assert.ok(Object.keys(CLASSIFICATION_META).includes(goodAnalysis.classification));
    assert.equal(typeof goodAnalysis.explanation, 'string');
    assert.ok(goodAnalysis.explanation.length > 10);

    // Erro grave (BLUNDER): entregar a Dama de graça
    const blunderBefore = '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1';
    const blunderAfter = '4k3/8/8/8/8/8/8/4K3 b - - 0 1'; // fallback FEN check
    // Real blunder: jogar Qa7?? onde Torre preta em a8 captura Dama de graça
    const realBlunderBefore = 'r3k3/8/8/8/8/8/8/Q3K3 w - - 0 1';
    const realBlunderAfter = 'r3k3/Q7/8/8/8/8/8/4K3 b - - 1 1';
    const blunderAnalysis = analyzeMove({
      fenBefore: realBlunderBefore,
      fenAfter: realBlunderAfter,
      moveUci: 'a1a7',
      playerColor: 'w',
      depth: 4,
    });
    assert.equal(blunderAnalysis.classification, 'BLUNDER');
    assert.ok(blunderAnalysis.winPctLoss > 10);
    assert.ok(blunderAnalysis.bestMoveArrow);
    assert.equal(blunderAnalysis.bestMoveArrow.color, 'green');
    assert.ok(blunderAnalysis.threatArrow);
    assert.equal(blunderAnalysis.threatArrow.color, 'red');
    assert.match(blunderAnalysis.explanation, /Erro grave|xeque-mate|melhor/i);

    // getHint
    const hint = getHint('6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1', { depth: 4, maxTimeMs: 1000 });
    assert.equal(hint.bestMoveUci, 'e1e8');
    assert.equal(hint.mateIn, 1);
    assert.deepEqual(hint.bestMoveArrow, { from: 'e1', to: 'e8', color: 'green' });
    assert.match(hint.explanation, /xeque-mate/i);
  });

  it('Todos os puzzles de src/ai/puzzles.js possuem solução 100% legal', () => {
    assert.ok(PUZZLES.length >= 15, 'Deve haver puzzles curados');
    for (const puzzle of PUZZLES) {
      const board = new Board(puzzle.fen);
      assert.ok(puzzle.solutionUci.length >= 1, `Puzzle ${puzzle.id} precisa de solução`);
      for (const uci of puzzle.solutionUci) {
        const move = uciToLegalMove(board, uci);
        assert.ok(move, `Lance ${uci} do puzzle ${puzzle.id} deve ser legal`);
        board.makeMove(move);
      }
    }
  });
});
