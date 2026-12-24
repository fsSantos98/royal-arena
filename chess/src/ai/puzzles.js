/**
 * @fileoverview Banco curado de 20 puzzles táticos e finais verificados,
 * com validador de sequência UCI.
 */

import { Board, uciToLegalMove } from './board.js';

export const PUZZLES = [
  // --- MATE EM 1 ---
  {
    id: 'mate1-backrank-01',
    title: 'Mate do Corredor Clássico',
    theme: 'MATE_IN_1',
    rating: 800,
    fen: '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1',
    solutionUci: ['e1e8'],
    hint: 'O rei preto está preso atrás de seus próprios peões.',
    explanation: 'Te8# aplica o clássico Mate do Corredor na 8ª fileira sem casas de fuga.',
  },
  {
    id: 'mate1-arabian-02',
    title: 'Mate Árabe',
    theme: 'MATE_IN_1',
    rating: 950,
    fen: '7k/8/5N2/8/8/8/8/6RK w - - 0 1',
    solutionUci: ['g1g8'],
    hint: 'O cavalo em f6 já controla g8 e h7!',
    explanation: 'Tg8# é mate porque o cavalo em f6 protege a torre e bloqueia a fuga por h7.',
  },
  {
    id: 'mate1-scholars-03',
    title: 'Mate do Pastor (f7)',
    theme: 'MATE_IN_1',
    rating: 850,
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solutionUci: ['h5f7'],
    hint: 'A casa f7 é defendida apenas pelo rei preto.',
    explanation: 'Dxf7# aplica xeque-mate com o apoio do bispo em c4.',
  },
  {
    id: 'mate1-smothered-04',
    title: 'Mate Sufocado de Cavalo',
    theme: 'MATE_IN_1',
    rating: 1100,
    fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',
    solutionUci: ['g5f7'],
    hint: 'O rei preto está cercado por suas próprias peças.',
    explanation: 'Cf7# aplica o Mate Sufocado, pois nenhum defensor pode capturar o cavalo.',
  },
  {
    id: 'mate1-boden-05',
    title: 'Mate com Bateria de Bispo e Dama',
    theme: 'MATE_IN_1',
    rating: 1000,
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solutionUci: ['h5f7'],
    hint: 'Ataque o ponto mais fraco da posição inicial das Pretas.',
    explanation: 'Dxf7# é mate imediato apoiado pelo bispo em c4.',
  },

  // --- MATE EM 2 ---
  {
    id: 'mate2-opera-06',
    title: 'Mate da Ópera (Paul Morphy)',
    theme: 'MATE_IN_2',
    rating: 1350,
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 1',
    solutionUci: ['b3b8', 'd7b8', 'd1d8'],
    hint: 'Sacrifique a Dama na 8ª fileira para abrir a coluna d para a Torre.',
    explanation: 'Db8+! Cxb8 Td8# — o imortal Mate da Ópera jogado por Paul Morphy em 1858.',
  },
  {
    id: 'mate2-backrank-07',
    title: 'Desvio no Corredor',
    theme: 'MATE_IN_2',
    rating: 1150,
    fen: '3r2k1/5ppp/8/8/8/8/4Q3/4R1K1 w - - 0 1',
    solutionUci: ['e2e8', 'd8e8', 'e1e8'],
    hint: 'A torre em d8 está sobrecarregada defendendo a 8ª fileira.',
    explanation: 'De8+! força Txe8, permitindo Txe8# na sequência.',
  },
  {
    id: 'mate2-anastasia-08',
    title: 'Mate de Anastásia em 2 Lances',
    theme: 'MATE_IN_2',
    rating: 1300,
    fen: '6rk/4N1pp/8/8/8/8/5R2/6K1 w - - 0 1',
    solutionUci: ['e7g6', 'h7g6', 'f2h2'],
    hint: 'Sacrifique o cavalo para abrir a coluna h para a sua torre.',
    explanation: 'Cg6+! hxg6 Th2# — o clássico Mate de Anastásia na coluna h.',
  },
  {
    id: 'mate2-smothered-09',
    title: 'Mate Sufocado em 2 Lances',
    theme: 'MATE_IN_2',
    rating: 1450,
    fen: '5r1k/6pp/7N/8/8/8/Q7/6K1 w - - 0 1',
    solutionUci: ['a2g8', 'f8g8', 'h6f7'],
    hint: 'Use a Dama para forçar a torre a bloquear a única fuga do rei.',
    explanation: 'Dg8+! Txg8 Cf7# aplica o clássico Mate Sufocado em 2 lances.',
  },

  // --- GARFOS (FORK) ---
  {
    id: 'fork-royal-knight-10',
    title: 'Garfo Real de Cavalo',
    theme: 'FORK',
    rating: 900,
    fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
    solutionUci: ['d5c7'],
    hint: 'Procure um salto de cavalo que dê xeque e ataque a torre simultaneamente.',
    explanation: 'Cc7+ aplica um garfo real entre o Rei em e8 e a Torre em a8.',
  },
  {
    id: 'fork-knight-queen-11',
    title: 'Garfo de Cavalo em Rei e Dama',
    theme: 'FORK',
    rating: 1050,
    fen: '4k3/7q/8/8/4N3/8/8/4K3 w - - 0 1',
    solutionUci: ['e4f6'],
    hint: 'O cavalo pode saltar para uma casa que ataca e8 e h7 ao mesmo tempo.',
    explanation: 'Cf6+ dá xeque no Rei e ataca a Dama em h7 sem proteção.',
  },
  {
    id: 'fork-pawn-12',
    title: 'Garfo de Peão Central',
    theme: 'FORK',
    rating: 850,
    fen: '4k3/8/8/2n1b3/8/2PP4/8/4K3 w - - 0 1',
    solutionUci: ['d3d4'],
    hint: 'Um avanço de peão apoiado por c3 pode atacar duas peças menores de uma vez.',
    explanation: 'd4! ataca simultaneamente o cavalo em c5 e o bispo em e5, ganhando uma peça.',
  },
  {
    id: 'fork-queen-13',
    title: 'Garfo de Dama (Xeque + Torre)',
    theme: 'FORK',
    rating: 1000,
    fen: '4k3/8/8/8/r7/8/4Q3/4K3 w - - 0 1',
    solutionUci: ['e2b5'],
    hint: 'A Dama pode dar xeque na diagonal enquanto ataca a torre indefesa.',
    explanation: 'Db5+ dá xeque no Rei em e8 e captura a Torre em a4 no lance seguinte.',
  },

  // --- CRAVADAS (PIN) ---
  {
    id: 'pin-bishop-queen-14',
    title: 'Cravada Absoluta na Dama',
    theme: 'PIN',
    rating: 1100,
    fen: '4k3/3q4/8/8/P1B5/8/8/4K3 w - - 0 1',
    solutionUci: ['c4b5'],
    hint: 'Alinhe a Dama adversária com o Rei na mesma diagonal com apoio do peão.',
    explanation: 'Bb5 crava a Dama preta em d7 contra o Rei em e8, ganhando a Dama.',
  },
  {
    id: 'pin-rook-knight-15',
    title: 'Cravada de Torre na Coluna Aberta',
    theme: 'PIN',
    rating: 1050,
    fen: '4k3/4n3/p7/5N2/8/8/8/R5K1 w - - 0 1',
    solutionUci: ['a1e1'],
    hint: 'Crave o cavalo em e7 contra o Rei para atacá-lo duas vezes.',
    explanation: 'Te1! crava o cavalo em e7 contra o Rei em e8; agora o cavalo não pode fugir e cai.',
  },

  // --- ESPETOS (SKEWER) ---
  {
    id: 'skewer-bishop-16',
    title: 'Espeto de Bispo na Grande Diagonal',
    theme: 'SKEWER',
    rating: 1150,
    fen: '7k/6q1/8/8/8/8/1P1B4/4K3 w - - 0 1',
    solutionUci: ['d2c3'],
    hint: 'Dê xeque na grande diagonal a1-h8 atrás da qual está a Dama.',
    explanation: 'Bc3+ força o Rei a sair da diagonal e permite capturar a Dama em g7.',
  },
  {
    id: 'skewer-rook-17',
    title: 'Espeto de Torre na Coluna a',
    theme: 'SKEWER',
    rating: 1150,
    fen: 'q7/8/k7/8/3B4/8/8/1R4K1 w - - 0 1',
    solutionUci: ['b1a1'],
    hint: 'A coluna a leva diretamente ao Rei e à Dama atrás dele.',
    explanation: 'Ta1+ força o Rei em a6 a sair da coluna, deixando a Dama em a8 indefesa.',
  },

  // --- ATAQUE DESCOBERTO ---
  {
    id: 'discovered-attack-18',
    title: 'Xeque Descoberto Mortal',
    theme: 'DISCOVERED',
    rating: 1300,
    fen: '4k3/8/8/1q6/4B3/8/8/4R1K1 w - - 0 1',
    solutionUci: ['e4c6'],
    hint: 'Mova o bispo para uma casa que ataque a Dama enquanto a Torre dá xeque.',
    explanation: 'Bc6+ descobre um xeque da Torre em e1 e ataca a Dama em b5 simultaneamente.',
  },

  // --- FINAIS ---
  {
    id: 'endgame-promotion-19',
    title: 'Promoção Decisiva no Final',
    theme: 'ENDGAME',
    rating: 850,
    fen: '8/2P5/8/8/8/8/1K6/4k3 w - - 0 1',
    solutionUci: ['c7c8q'],
    hint: 'O peão está a um passo de se tornar Dama.',
    explanation: 'c8=D promove o peão e garante vitória fácil de Dama contra Rei.',
  },
  {
    id: 'endgame-deflection-20',
    title: 'Desvio para Promoção em Final de Torres',
    theme: 'ENDGAME',
    rating: 1400,
    fen: '1r4k1/1P6/8/8/8/8/8/R5K1 w - - 0 1',
    solutionUci: ['a1a8', 'b8a8', 'b7a8q'],
    hint: 'Crave e desvie a torre bloqueadora em b8 para promover o peão de b7.',
    explanation: 'Ta8! Txa8 bxa8=D+ desvia a torre da defesa e promove com xeque.',
  },
];

/**
 * Retorna a lista de puzzles (com filtro opcional por tema ou rating).
 */
export function getPuzzles(filter = {}) {
  return PUZZLES.filter((p) => {
    if (filter.theme && p.theme !== filter.theme) return false;
    if (filter.minRating && p.rating < filter.minRating) return false;
    if (filter.maxRating && p.rating > filter.maxRating) return false;
    return true;
  }).map((p) => ({
    id: p.id,
    title: p.title,
    theme: p.theme,
    rating: p.rating,
    fen: p.fen,
    solutionUci: [...p.solutionUci],
    hint: p.hint,
    explanation: p.explanation,
  }));
}

export function getPuzzleById(id) {
  const p = PUZZLES.find((item) => item.id === id);
  if (!p) return null;
  return { ...p, solutionUci: [...p.solutionUci] };
}

/**
 * Valida o lance do usuário contra a solução do puzzle.
 */
export function validatePuzzleMove(puzzleId, moveIndex, moveUci) {
  const puzzle = PUZZLES.find((p) => p.id === puzzleId);
  if (!puzzle) {
    return { valid: false, error: 'Puzzle não encontrado' };
  }

  const board = new Board(puzzle.fen);
  for (let i = 0; i < moveIndex; i++) {
    const stepMove = uciToLegalMove(board, puzzle.solutionUci[i]);
    if (!stepMove) return { valid: false, error: 'Estado inválido do puzzle' };
    board.makeMove(stepMove);
  }

  const playedLegal = uciToLegalMove(board, moveUci);
  if (!playedLegal) {
    return { valid: false, correct: false, isLegal: false, error: 'Lance ilegal' };
  }

  const expected = puzzle.solutionUci[moveIndex];
  if (moveUci === expected) {
    board.makeMove(playedLegal);
    const nextIndex = moveIndex + 1;
    const isComplete = nextIndex >= puzzle.solutionUci.length;
    const replyUci = !isComplete ? puzzle.solutionUci[nextIndex] : null;
    if (replyUci) {
      const replyMove = uciToLegalMove(board, replyUci);
      if (replyMove) board.makeMove(replyMove);
    }
    return {
      valid: true,
      correct: true,
      isLegal: true,
      isComplete,
      replyUci,
      nextMoveIndex: replyUci ? nextIndex + 1 : nextIndex,
      fenAfter: board.toFen(),
      explanation: isComplete ? puzzle.explanation : null,
    };
  }

  // Aceita também mate em 1 alternativo caso exista na posição
  board.makeMove(playedLegal);
  if (board.generateLegalMoves().length === 0 && board.inCheck() && puzzle.theme === 'MATE_IN_1') {
    return {
      valid: true,
      correct: true,
      isLegal: true,
      isComplete: true,
      replyUci: null,
      nextMoveIndex: puzzle.solutionUci.length,
      fenAfter: board.toFen(),
      explanation: puzzle.explanation,
    };
  }

  return {
    valid: true,
    correct: false,
    isLegal: true,
    isComplete: false,
    hint: puzzle.hint,
  };
}
