import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VARIANTS,
  QUEEN_DRAW_PLIES,
  isDarkSquare,
  algebraicToSq,
  sqToAlgebraic,
} from '../src/engine/constants.js';
import {
  createEmptyBoard,
  createInitialState,
  createStateFromPosition,
} from '../src/engine/board.js';
import { generateLegalMoves } from '../src/engine/movegen.js';
import { applyMove, resolveMove } from '../src/engine/rules.js';
import { perft, divide } from '../src/engine/perft.js';
import { formatMoveNotation, parseMoveNotation, exportPdn } from '../src/engine/notation.js';

function boardFromMap(entries) {
  const board = createEmptyBoard();
  for (const [alg, piece] of entries) {
    board[algebraicToSq(alg)] = piece;
  }
  return board;
}

describe('Damas — Regras, MoveGen e Perft (BRAZILIAN & CLASSIC)', () => {
  it('posição inicial BRAZILIAN e CLASSIC tem 12v12 em casas escuras, 7 lances iniciais, perft(1)=7 e perft(2)=49', () => {
    for (const variant of [VARIANTS.BRAZILIAN, VARIANTS.CLASSIC]) {
      const state = createInitialState(variant);
      assert.equal(state.variant, variant);
      assert.equal(state.turn, 'w');
      assert.equal(state.status, 'IN_PROGRESS');
      assert.deepEqual(state.counts, { wMen: 12, wQueens: 0, bMen: 12, bQueens: 0 });

      for (let sq = 0; sq < 64; sq++) {
        if (state.board[sq] !== null) {
          assert.equal(isDarkSquare(sq), true, `Peça em ${sqToAlgebraic(sq)} deve estar em casa escura`);
        }
      }

      assert.equal(state.legalMoves.length, 7);
      assert.equal(perft(state, 1), 7);
      assert.equal(perft(state, 2), 49);

      const div = divide(state, 2);
      assert.equal(div.total, 49);
      assert.equal(div.moves.length, 7);
    }
  });

  it('lei da maioria: BRAZILIAN exige maior captura e rejeita menor; CLASSIC permite ambas', () => {
    // c3 pode capturar 1 peça (c3xa5 sobre b4) OU 2 peças (c3xe5xc7 sobre d4 e d6)
    const board = boardFromMap([
      ['c3', 'w'],
      ['b4', 'b'],
      ['d4', 'b'],
      ['d6', 'b'],
    ]);

    const brState = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board, turn: 'w' });
    assert.equal(brState.legalMoves.length, 1);
    assert.equal(brState.legalMoves[0].captures.length, 2);
    assert.equal(brState.legalMoves[0].notation, 'c3xe5xc7');

    assert.throws(
      () => applyMove(brState, 'c3xa5'),
      (err) => err.code === 'ILLEGAL_MOVE_MAJORITY' && err.statusCode === 400
    );

    // Lance quieto também é rejeitado quando há captura obrigatória
    const boardQuietCheck = boardFromMap([
      ['c3', 'w'],
      ['g3', 'w'],
      ['d4', 'b'],
      ['d6', 'b'],
    ]);
    const brQuietState = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: boardQuietCheck, turn: 'w' });
    assert.throws(
      () => applyMove(brQuietState, 'g3-h4'),
      (err) => err.code === 'ILLEGAL_MOVE_CAPTURE_REQUIRED'
    );

    // Em CLASSIC, captura de 1 peça e captura de 2 peças são ambas legais
    const clState = createStateFromPosition({ variant: VARIANTS.CLASSIC, board, turn: 'w' });
    const notations = clState.legalMoves.map((m) => m.notation).sort();
    assert.deepEqual(notations, ['c3xa5', 'c3xe5xc7']);

    const afterSingle = applyMove(clState, 'c3xa5');
    assert.equal(afterSingle.board[algebraicToSq('a5')], 'w');
    assert.equal(afterSingle.board[algebraicToSq('b4')], null);
  });

  it('pedra captura para trás em BRAZILIAN, mas apenas para frente em CLASSIC', () => {
    const board = boardFromMap([
      ['e5', 'w'],
      ['d4', 'b'],
      ['a7', 'b'],
    ]);

    const brState = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board, turn: 'w' });
    assert.equal(brState.legalMoves.length, 1);
    assert.equal(brState.legalMoves[0].notation, 'e5xc3');

    const clState = createStateFromPosition({ variant: VARIANTS.CLASSIC, board, turn: 'w' });
    const clNotations = clState.legalMoves.map((m) => m.notation).sort();
    assert.deepEqual(clNotations, ['e5-d6', 'e5-f6']);
  });

  it('dama voadora (BRAZILIAN) move e captura múltiplas casas vs dama curta (CLASSIC) 1 casa', () => {
    // Movimentos quietos da Dama em a1
    const quietBoard = boardFromMap([
      ['a1', 'W'],
      ['a7', 'b'],
    ]);

    const brQuiet = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: quietBoard, turn: 'w' });
    assert.equal(brQuiet.legalMoves.length, 7);
    assert.ok(brQuiet.legalMoves.some((m) => m.notation === 'a1-h8'));

    const clQuiet = createStateFromPosition({ variant: VARIANTS.CLASSIC, board: quietBoard, turn: 'w' });
    assert.equal(clQuiet.legalMoves.length, 1);
    assert.equal(clQuiet.legalMoves[0].notation, 'a1-b2');

    // Captura da Dama em a1 com pedra adversária em c3 (distância 2)
    const capBoard = boardFromMap([
      ['a1', 'W'],
      ['c3', 'b'],
      ['a7', 'b'],
    ]);

    const brCap = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: capBoard, turn: 'w' });
    const brLandings = brCap.legalMoves.map((m) => sqToAlgebraic(m.to)).sort();
    assert.deepEqual(brLandings, ['d4', 'e5', 'f6', 'g7', 'h8']);

    // Em CLASSIC a Dama em a1 não captura peça distante em c3 (só adjacente)
    const clCap = createStateFromPosition({ variant: VARIANTS.CLASSIC, board: capBoard, turn: 'w' });
    assert.equal(clCap.legalMoves.length, 1);
    assert.equal(clCap.legalMoves[0].notation, 'a1-b2');

    // Dama curta em b2 capturando c3 pousa apenas em d4
    const clAdjBoard = boardFromMap([
      ['b2', 'W'],
      ['c3', 'b'],
      ['a7', 'b'],
    ]);
    const clAdj = createStateFromPosition({ variant: VARIANTS.CLASSIC, board: clAdjBoard, turn: 'w' });
    assert.equal(clAdj.legalMoves.length, 1);
    assert.equal(clAdj.legalMoves[0].notation, 'b2xd4');
  });

  it('BRAZILIAN promove somente ao parar na última fileira (passar pela fileira de promoção em cadeia não coroa)', () => {
    // Pedra branca em b6 captura c7 passando por d8 e volta capturando e7 até f6
    const passThroughBoard = boardFromMap([
      ['b6', 'w'],
      ['c7', 'b'],
      ['e7', 'b'],
      ['h8', 'b'],
    ]);

    const brState = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: passThroughBoard, turn: 'w' });
    assert.equal(brState.legalMoves.length, 1);
    const chainMove = brState.legalMoves[0];
    assert.equal(chainMove.notation, 'b6xd8xf6');
    assert.equal(chainMove.promoted, false);

    const afterChain = applyMove(brState, chainMove);
    assert.equal(afterChain.board[algebraicToSq('f6')], 'w', 'Peça continua pedra pois não parou em d8');
    assert.equal(afterChain.board[algebraicToSq('d8')], null);

    // Parando em d8, deve promover para Dama ('W')
    const stopBoard = boardFromMap([
      ['b6', 'w'],
      ['c7', 'b'],
      ['h8', 'b'],
    ]);
    const stopState = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: stopBoard, turn: 'w' });
    assert.equal(stopState.legalMoves[0].notation, 'b6xd8');
    assert.equal(stopState.legalMoves[0].promoted, true);
    const afterStop = applyMove(stopState, 'b6xd8');
    assert.equal(afterStop.board[algebraicToSq('d8')], 'W');
  });

  it('captura múltipla em cadeia nunca salta a mesma peça duas vezes (obstáculo virtual)', () => {
    // Ciclo de 4 peças ao redor de c3: d4, d6, b6, b4 -> retorna a c3 sem repetir captura
    const diamondBoard = boardFromMap([
      ['c3', 'w'],
      ['d4', 'b'],
      ['d6', 'b'],
      ['b6', 'b'],
      ['b4', 'b'],
    ]);

    const state = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: diamondBoard, turn: 'w' });
    assert.equal(state.legalMoves.length, 2);
    for (const move of state.legalMoves) {
      assert.equal(move.captures.length, 4);
      assert.equal(new Set(move.captures).size, 4);
      assert.equal(move.from, algebraicToSq('c3'));
      assert.equal(move.to, algebraicToSq('c3'));
    }

    const next = applyMove(state, state.legalMoves[0]);
    assert.equal(next.status, 'FINISHED');
    assert.equal(next.winner, 'w');
    assert.equal(next.termination, 'ELIMINATION');

    // Dama voadora também respeita obstáculo virtual: não atravessa nem pousa em peça já capturada
    const queenObstacleBoard = boardFromMap([
      ['a1', 'W'],
      ['b2', 'b'],
      ['b4', 'b'],
      ['b6', 'b'],
      ['d6', 'b'],
      ['d4', 'b'],
    ]);
    const qMoves = generateLegalMoves(queenObstacleBoard, 'w', VARIANTS.BRAZILIAN);
    assert.ok(qMoves.length > 0);
    for (const m of qMoves) {
      assert.equal(m.captures.length, 5);
      assert.equal(new Set(m.captures).size, 5);
      // Ao retornar pela diagonal após capturar b2 no 1º salto, b2 impede pouso em b2 ou a1
      assert.equal(m.path.includes(algebraicToSq('b2')), false);
    }
  });

  it('detecta fim de jogo por eliminação (ELIMINATION) e por bloqueio (NO_LEGAL_MOVES)', () => {
    // 1. Eliminação
    const elimBoard = boardFromMap([
      ['c3', 'w'],
      ['d4', 'b'],
    ]);
    const elimState = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: elimBoard, turn: 'w' });
    const afterElim = applyMove(elimState, 'c3xe5');
    assert.equal(afterElim.status, 'FINISHED');
    assert.equal(afterElim.winner, 'w');
    assert.equal(afterElim.termination, 'ELIMINATION');
    assert.equal(afterElim.legalMoves.length, 0);

    // 2. Bloqueio (NO_LEGAL_MOVES): preta em h2 bloqueada por branca em g1 (sem casa atrás para capturar)
    const blockBoard = boardFromMap([
      ['a3', 'w'],
      ['g1', 'w'],
      ['h2', 'b'],
    ]);
    const blockState = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: blockBoard, turn: 'w' });
    const afterBlock = applyMove(blockState, 'a3-b4');
    assert.equal(afterBlock.status, 'FINISHED');
    assert.equal(afterBlock.winner, 'w');
    assert.equal(afterBlock.termination, 'NO_LEGAL_MOVES');
    assert.equal(afterBlock.legalMoves.length, 0);
  });

  it('detecta empate por 20 lances de damas (40 plies em BRAZILIAN) e reset ao capturar/mover pedra', () => {
    const drawBoard = boardFromMap([
      ['a1', 'W'],
      ['h6', 'B'],
      ['a3', 'w'],
    ]);

    // Testar reset quando uma pedra move
    let state = createStateFromPosition({
      variant: VARIANTS.BRAZILIAN,
      board: drawBoard,
      turn: 'w',
      queenMovesWithoutAction: 10,
    });
    state = applyMove(state, 'a3-b4');
    assert.equal(state.queenMovesWithoutAction, 0);

    // Testar disparo exato aos 40 plies (20 lances completos de damas)
    const pureQueenBoard = boardFromMap([
      ['a1', 'W'],
      ['h6', 'B'],
    ]);
    let qState = createStateFromPosition({
      variant: VARIANTS.BRAZILIAN,
      board: pureQueenBoard,
      turn: 'w',
      queenMovesWithoutAction: QUEEN_DRAW_PLIES.BRAZILIAN - 2, // 38
    });
    qState = applyMove(qState, 'a1-b2');
    assert.equal(qState.queenMovesWithoutAction, 39);
    assert.equal(qState.status, 'IN_PROGRESS');

    qState = applyMove(qState, 'h6-g5');
    assert.equal(qState.queenMovesWithoutAction, 40);
    assert.equal(qState.status, 'FINISHED');
    assert.equal(qState.winner, 'DRAW');
    assert.equal(qState.termination, 'TWENTY_MOVE_RULE');
  });

  it('detecta empate por repetição tripla (THREEFOLD_REPETITION)', () => {
    const board = boardFromMap([
      ['a1', 'W'],
      ['h6', 'B'],
    ]);

    let state = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board, turn: 'w' });
    const cycle = ['a1-b2', 'h6-g5', 'b2-a1', 'g5-h6'];

    // 1ª repetição após ciclo completo (total 2 ocorrências)
    for (const move of cycle) {
      state = applyMove(state, move);
      assert.equal(state.status, 'IN_PROGRESS');
    }

    // 2ª repetição (3ª ocorrência da posição inicial)
    state = applyMove(state, 'a1-b2');
    state = applyMove(state, 'h6-g5');
    state = applyMove(state, 'b2-a1');
    assert.equal(state.status, 'IN_PROGRESS');

    state = applyMove(state, 'g5-h6');
    assert.equal(state.status, 'FINISHED');
    assert.equal(state.winner, 'DRAW');
    assert.equal(state.termination, 'THREEFOLD_REPETITION');
  });

  it('notação algébrica, exportPdn e desambiguação de trajetos múltiplos (AMBIGUOUS_MOVE)', () => {
    // Ciclo de 4 capturas tem 2 caminhos diferentes com mesmo from=c3 e to=c3
    const diamondBoard = boardFromMap([
      ['c3', 'w'],
      ['d4', 'b'],
      ['d6', 'b'],
      ['b6', 'b'],
      ['b4', 'b'],
    ]);
    const state = createStateFromPosition({ variant: VARIANTS.BRAZILIAN, board: diamondBoard, turn: 'w' });

    const ambig = resolveMove(state, { from: algebraicToSq('c3'), to: algebraicToSq('c3') });
    assert.equal(ambig.move, null);
    assert.equal(ambig.errorCode, 'AMBIGUOUS_MOVE');

    const formatted = formatMoveNotation(
      [algebraicToSq('c3'), algebraicToSq('e5'), algebraicToSq('c7')],
      [algebraicToSq('d4'), algebraicToSq('d6')]
    );
    assert.equal(formatted, 'c3xe5xc7');
    const parsed = parseMoveNotation(formatted);
    assert.equal(parsed.isCapture, true);
    assert.equal(parsed.path.length, 3);

    const next = applyMove(state, state.legalMoves[0]);
    const pdn = exportPdn(next, { white: 'Ana', black: 'Beto' });
    assert.match(pdn, /\[Variant "BRAZILIAN"\]/);
    assert.match(pdn, /\[Result "1-0"\]/);
    assert.match(pdn, /1\. c3x/);
  });
});
