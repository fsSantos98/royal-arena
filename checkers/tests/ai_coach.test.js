import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VARIANTS, algebraicToSq } from '../src/engine/constants.js';
import {
  createEmptyBoard,
  createInitialState,
  createStateFromPosition,
} from '../src/engine/board.js';
import { applyMove } from '../src/engine/rules.js';
import { findBestMove, evaluatePosition } from '../src/ai/engine.js';
import { analyzeMove, getHint, CLASSIFICATIONS } from '../src/ai/coach.js';
import { PUZZLES, validateAllPuzzles, validatePuzzleMove } from '../src/ai/puzzles.js';

function boardFromMap(entries) {
  const board = createEmptyBoard();
  for (const [alg, piece] of entries) {
    board[algebraicToSq(alg)] = piece;
  }
  return board;
}

describe('Damas — IA Alpha-Beta/PVS, Coach em Tempo Real e Puzzles', () => {
  it('findBestMove encontra lance legal e rápido para BRAZILIAN e CLASSIC', () => {
    for (const variant of [VARIANTS.BRAZILIAN, VARIANTS.CLASSIC]) {
      const state = createInitialState(variant);
      const res = findBestMove(state, {
        botId: 'ADVANCED_1600',
        maxDepth: 5,
        timeBudgetMs: 250,
        useNoise: false,
      });

      assert.ok(res.move, `IA deve retornar um lance em ${variant}`);
      assert.ok(
        state.legalMoves.some((m) => m.notation === res.move.notation),
        `Lance ${res.move.notation} deve ser legal em ${variant}`
      );
      assert.ok(res.elapsedMs < 1500, `Busca deve ser rápida (${res.elapsedMs}ms)`);
      assert.equal(typeof res.evalCp, 'number');
      assert.equal(typeof res.whiteEvalCp, 'number');
      assert.ok(res.winPct > 0 && res.winPct < 100);
      assert.ok(res.personality && res.personality.id);
    }

    // Posição tática com sacrifício 2x1 óbvio (Puzzle 1)
    const puz1 = PUZZLES[0];
    const tacState = createStateFromPosition({
      variant: puz1.variant,
      board: puz1.board,
      turn: puz1.turn,
    });
    const tacRes = findBestMove(tacState, {
      botId: 'GRANDMASTER_2400',
      maxDepth: 6,
      timeBudgetMs: 400,
      useNoise: false,
    });
    assert.equal(tacRes.move.notation, 'd4-e5');

    const evalRes = evaluatePosition(tacState, { maxDepth: 5, timeBudgetMs: 250 });
    assert.ok(evalRes.bestMove);
    assert.ok(evalRes.whiteEvalCp > 50, 'Brancas têm golpe vencedor na posição');
  });

  it('analyzeMove e getHint retornam winPctLoss, classificação, arrows e explicação em português', () => {
    // 1. Testar getHint em ambas as variantes
    for (const variant of [VARIANTS.BRAZILIAN, VARIANTS.CLASSIC]) {
      const state = createInitialState(variant);
      const hint = getHint(state, { depth: 5, timeBudgetMs: 250 });
      assert.ok(hint.bestMove);
      assert.ok(state.legalMoves.some((m) => m.notation === hint.bestMove.notation));
      assert.ok(Array.isArray(hint.arrows) && hint.arrows.length >= 1);
      assert.equal(hint.arrows[0].kind, 'BEST');
      assert.equal(typeof hint.arrows[0].from, 'number');
      assert.equal(typeof hint.arrows[0].to, 'number');
      assert.equal(typeof hint.winPct, 'number');
      assert.equal(typeof hint.explanation, 'string');
      assert.ok(hint.explanation.length > 10);
      assert.match(hint.explanation, /[a-záéíóúâêôãõç]/i);
    }

    // 2. Testar analyzeMove comparando melhor lance vs erro grave (blunder)
    // Posição onde h2-g3 deixa f6xd4xf2? Vamos usar posição clara com captura 2x1 contra a branca
    const blunderBoard = boardFromMap([
      ['e3', 'w'],
      ['g3', 'w'],
      ['c3', 'w'],
      ['d4', 'w'],
      ['b2', 'w'],
      ['d6', 'b'],
      ['f6', 'b'],
      ['a7', 'b'],
      ['h6', 'b'],
    ]);
    // d4-e5 permite f6xd4 (só 1)? Melhor: d4-c5? Se d4-c5, d6xb4? Let's just compare bestMove vs worst move from a position
    const puz1 = PUZZLES[0];
    const stateBefore = createStateFromPosition({
      variant: puz1.variant,
      board: puz1.board,
      turn: puz1.turn,
    });

    // Melhor lance: d4-e5 (força golpe 2 por 1)
    const bestAfter = applyMove(stateBefore, 'd4-e5');
    const bestAnalysis = analyzeMove({
      stateBefore,
      stateAfter: bestAfter,
      move: bestAfter.lastMove,
      playerColor: 'w',
      depth: 6,
      timeBudgetMs: 300,
    });

    assert.equal(typeof bestAnalysis.winPctLoss, 'number');
    assert.ok(bestAnalysis.winPctLoss >= 0);
    assert.ok(Object.keys(CLASSIFICATIONS).includes(bestAnalysis.classification));
    assert.deepEqual(bestAnalysis.classificationMeta, CLASSIFICATIONS[bestAnalysis.classification]);
    assert.ok(['BRILLIANT', 'GREAT', 'BEST', 'EXCELLENT'].includes(bestAnalysis.classification));
    assert.ok(Array.isArray(bestAnalysis.arrows) && bestAnalysis.arrows.length >= 1);
    assert.equal(typeof bestAnalysis.explanation, 'string');
    assert.ok(bestAnalysis.explanation.length > 15);

    // Lance ruim: b2-a3 ou f4-e5 (entrega peça sem compensação!)
    const badAfter = applyMove(stateBefore, 'f4-e5');
    const badAnalysis = analyzeMove({
      stateBefore,
      stateAfter: badAfter,
      move: badAfter.lastMove,
      playerColor: 'w',
      depth: 6,
      timeBudgetMs: 300,
    });

    assert.equal(typeof badAnalysis.winPctLoss, 'number');
    assert.ok(badAnalysis.winPctLoss > 0, `Lance ruim deve perder Win% (winPctLoss=${badAnalysis.winPctLoss})`);
    assert.ok(
      ['INACCURACY', 'MISTAKE', 'BLUNDER'].includes(badAnalysis.classification),
      `Classificação esperada de erro, obtido: ${badAnalysis.classification}`
    );
    assert.ok(badAnalysis.arrows.some((a) => a.kind === 'BEST'));
    assert.ok(badAnalysis.arrows.some((a) => a.kind === 'THREAT'));
    assert.match(badAnalysis.explanation, /(Erro|Imprecisão)/);

    // Sanity check: boardFromMap helper used
    assert.ok(blunderBoard.length === 64);
  });

  it('validateAllPuzzles() confirma que todos os 15 puzzles de puzzles.js são válidos e legais', () => {
    assert.equal(PUZZLES.length, 15);
    const results = validateAllPuzzles();
    assert.equal(results.length, 15);

    for (const res of results) {
      assert.equal(res.ok, true, `Puzzle ${res.id} falhou na validação: ${res.error}`);
      assert.equal(res.error, null);
      assert.ok(Array.isArray(res.notations) && res.notations.length >= 1);
    }

    // Validar fluxo de tentativa via validatePuzzleMove em BRAZILIAN e CLASSIC
    const brPuzzle = PUZZLES.find((p) => p.variant === VARIANTS.BRAZILIAN);
    const clPuzzle = PUZZLES.find((p) => p.variant === VARIANTS.CLASSIC);

    const wrongAttempt = validatePuzzleMove(brPuzzle, 0, 'f4-e5');
    assert.equal(wrongAttempt.valid, true);
    assert.equal(wrongAttempt.correct, false);
    assert.equal(wrongAttempt.solved, false);

    // Resolver puzzle completo (passo a passo)
    for (const puz of [brPuzzle, clPuzzle]) {
      let step = 0;
      let solved = false;
      while (!solved) {
        const res = validatePuzzleMove(puz, step, puz.solutionPath[step]);
        assert.equal(res.valid, true);
        assert.equal(res.correct, true);
        solved = res.solved;
        if (!solved) {
          step = res.nextStepIndex;
        }
      }
      assert.equal(solved, true);
    }
  });
});
