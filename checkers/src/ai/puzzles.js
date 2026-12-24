/**
 * Royal Checkers Arena — Curated Tactical Puzzles Bank (15 Validated Puzzles)
 * Covers BRAZILIAN (11 puzzles) and CLASSIC (4 puzzles) variants.
 * Coordinates: 0=a8 .. 63=h1 (row-major).
 */

import {
  WHITE,
  VARIANT_BRAZILIAN,
  VARIANT_CLASSIC,
  generateLegalMoves,
  applyMovePure,
  resolveLegalMove
} from './movegenCore.js';

function createBoardFromPieces(pieces) {
  const board = new Array(64).fill(null);
  for (const [sq, piece] of pieces) {
    board[sq] = piece;
  }
  return board;
}

export const PUZZLES = [
  // 1. Golpe 2 por 1 Clássico (BRAZILIAN)
  {
    id: 'puz_2x1_01',
    title: 'Golpe 2 por 1 Clássico',
    theme: 'TWO_FOR_ONE',
    variant: VARIANT_BRAZILIAN,
    rating: 1050,
    turn: WHITE,
    board: createBoardFromPieces([
      [35, 'w'], // d4
      [37, 'w'], // f4 (bloqueia d6xf4)
      [42, 'w'], // c3
      [49, 'w'], // b2 (bloqueia d4xb2)
      [21, 'b'], // f6
      [19, 'b'], // d6
      [23, 'b'], // h6
      [8, 'b']   // a7
    ]),
    solutionPath: [
      [35, 28],     // d4-e5 (sacrifício)
      [21, 35],     // f6xe5->d4 (captura obrigatória)
      [42, 28, 10]  // c3xe5xc7 (golpe 2 por 1)
    ],
    hint: 'Sacrifique a pedra de d4 avançando para e5 para forçar o salto adversário e abrir a captura dupla.',
    explanation: 'O lance d4-e5 força f6xd4 pela obrigatoriedade da captura (f4 impede d6xf4), permitindo o retorno devastador c3xe5xc7.'
  },

  // 2. Golpe da Ponte (BRAZILIAN)
  {
    id: 'puz_bridge_02',
    title: 'Golpe da Ponte',
    theme: 'BRIDGE_SHOT',
    variant: VARIANT_BRAZILIAN,
    rating: 1150,
    turn: WHITE,
    board: createBoardFromPieces([
      [28, 'w'], // e5
      [26, 'w'], // c5
      [37, 'w'], // f4
      [46, 'w'], // g3 (bloqueia e5xg3)
      [56, 'w'], // a1
      [10, 'b'], // c7
      [12, 'b'], // e7
      [8, 'b'],  // a7
      [23, 'b']  // h6
    ]),
    solutionPath: [
      [28, 19],    // e5-d6
      [10, 28],    // c7xe5
      [37, 19, 5]  // f4xd6xf8 (coroação!)
    ],
    hint: 'As Pretas deixaram f8 sem defesa. Sacrifique em d6 para abrir o corredor até a última fileira.',
    explanation: 'Ao avançar e5-d6, c7 é obrigada a capturar em e5 (já que c5 bloqueia e7). A peça de f4 então captura duas vezes e coroa Dama Voadora em f8!'
  },

  // 3. Golpe do Coice / Captura para Trás (BRAZILIAN)
  {
    id: 'puz_backward_03',
    title: 'Golpe do Coice (Captura Reversa)',
    theme: 'BACKWARD_CAPTURE',
    variant: VARIANT_BRAZILIAN,
    rating: 1250,
    turn: WHITE,
    board: createBoardFromPieces([
      [35, 'w'], // d4
      [37, 'w'], // f4 (bloqueia d6xf4)
      [42, 'w'], // c3
      [49, 'w'], // b2 (bloqueia d4xb2)
      [21, 'b'], // f6
      [19, 'b'], // d6
      [17, 'b'], // b6
      [7, 'b']   // h8
    ]),
    solutionPath: [
      [35, 28],        // d4-e5
      [21, 35],        // f6xd4
      [42, 28, 10, 24] // c3xe5xc7xa5
    ],
    hint: 'Nas Damas Brasileiras pedras capturam para trás! Entregue d4-e5 mantendo f4 e b2 como bloqueios.',
    explanation: 'Após d4-e5, f6 é obrigada a capturar em d4 parando ali (por causa de b2). Então c3 varre d4, d6 e salta para trás sobre b6 até a5!'
  },

  // 4. Lei da Maioria Armadilha (BRAZILIAN)
  {
    id: 'puz_majority_04',
    title: 'Armadilha da Lei da Maioria',
    theme: 'MAJORITY_TRAP',
    variant: VARIANT_BRAZILIAN,
    rating: 1350,
    turn: WHITE,
    board: createBoardFromPieces([
      [44, 'w'], // e3
      [37, 'w'], // f4
      [39, 'w'], // h4
      [46, 'w'], // g3
      [49, 'w'], // b2
      [56, 'w'], // a1
      [26, 'b'], // c5
      [28, 'b'], // e5
      [19, 'b'], // d6 (impede f4xd6 inicialmente)
      [12, 'b'], // e7
      [8, 'b']   // a7
    ]),
    solutionPath: [
      [44, 35],     // e3-d4
      [26, 44, 30], // c5xe3xg5 (forçada pela lei da maioria!)
      [39, 21, 3]   // h4xf6xd8 (coroação!)
    ],
    hint: 'Force o oponente a fazer uma captura dupla pela lei da maioria, trazendo a peça dele para a linha de tiro de h4.',
    explanation: 'Após e3-d4, a captura simples e5xc3 torna-se ilegal pela lei da maioria: c5 é obrigada a saltar duas peças até g5, permitindo h4xf6xd8 com coroação!'
  },

  // 5. Sacrifício de Passagem à Coroação (BRAZILIAN)
  {
    id: 'puz_promo_sac_05',
    title: 'Sacrifício de Passagem à Coroação',
    theme: 'PROMOTION_SACRIFICE',
    variant: VARIANT_BRAZILIAN,
    rating: 1400,
    turn: WHITE,
    board: createBoardFromPieces([
      [19, 'w'], // d6
      [26, 'w'], // c5
      [33, 'w'], // b4 (bloqueia d6xb4)
      [42, 'w'], // c3
      [5, 'b'],  // f8
      [1, 'b'],  // b8 (bloqueia d6xb8)
      [10, 'b'], // c7
      [8, 'b'],  // a7
      [23, 'b']  // h6
    ]),
    solutionPath: [
      [19, 12], // d6-e7 (sacrifício na cara da base!)
      [5, 19],  // f8xd6
      [26, 12]  // c5xe7 (coroação imparável em d8/f8!)
    ],
    hint: 'Sacrifique a pedra de d6 na casa e7 para atrair a defesa de f8 e retomar o posto avançado.',
    explanation: 'Com d6-e7!, a pedra de f8 é obrigada a capturar em d6 (parando por causa de b4), permitindo c5xe7 com promoção inevitável na jogada seguinte.'
  },

  // 6. Golpe Turco com Dama Voadora (BRAZILIAN)
  {
    id: 'puz_turkish_06',
    title: 'Golpe Turco (Varrida da Dama)',
    theme: 'TURKISH_STRIKE',
    variant: VARIANT_BRAZILIAN,
    rating: 1500,
    turn: WHITE,
    board: createBoardFromPieces([
      [62, 'W'], // g1 (Dama)
      [44, 'w'], // e3
      [30, 'b'], // g5
      [12, 'b'], // e7
      [14, 'b'], // g7
      [24, 'b'], // a5
      [8, 'b']   // a7
    ]),
    solutionPath: [
      [44, 37],        // e3-f4
      [30, 44],        // g5xe3
      [62, 26, 5, 23]  // g1xc5xf8xh6
    ],
    hint: 'Libere a diagonal da sua Dama em g1 atraindo a pedra de g5 até e3.',
    explanation: 'Ao jogar e3-f4!, g5 é forçada a capturar em e3. A Dama Voadora de g1 então executa o Golpe Turco em L: g1xc5xf8xh6, capturando 3 peças!'
  },

  // 7. Golpe Suíço (BRAZILIAN)
  {
    id: 'puz_swiss_07',
    title: 'Golpe Suíço (Duplo Sacrifício)',
    theme: 'SWISS_SHOT',
    variant: VARIANT_BRAZILIAN,
    rating: 1600,
    turn: WHITE,
    board: createBoardFromPieces([
      [26, 'w'], // c5
      [28, 'w'], // e5
      [37, 'w'], // f4
      [46, 'w'], // g3 (bloqueia e5xg3)
      [62, 'w'], // g1
      [12, 'b'], // e7
      [14, 'b'], // g7
      [42, 'b'], // c3
      [8, 'b']   // a7
    ]),
    solutionPath: [
      [26, 19],        // c5-d6 (1º sacrifício)
      [12, 26],        // e7xc5
      [28, 21],        // e5-f6 (2º sacrifício)
      [14, 28],        // g7xe5
      [37, 19, 33, 51] // f4xd6xb4xd2 (varrida 3x2!)
    ],
    hint: 'Entregue primeiro c5-d6 e depois e5-f6 para desenhar o zigue-zague reverso da pedra de f4.',
    explanation: 'Combinação suíça clássica em 5 meios-lances: os dois sacrifícios sucessivos posicionam e5, c5 e c3 para o golpe triplo f4xd6xb4xd2.'
  },

  // 8. Domínio da Grande Diagonal (BRAZILIAN)
  {
    id: 'puz_diagonal_08',
    title: 'Emboscada na Grande Diagonal',
    theme: 'MAIN_DIAGONAL',
    variant: VARIANT_BRAZILIAN,
    rating: 1650,
    turn: WHITE,
    board: createBoardFromPieces([
      [56, 'W'], // a1 (Dama)
      [42, 'w'], // c3
      [55, 'w'], // h2 (protege pouso g3)
      [28, 'b'], // e5
      [37, 'B'], // f4 (Dama adversária)
      [24, 'b'], // a5
      [8, 'b']   // a7
    ]),
    solutionPath: [
      [42, 35],    // c3-d4
      [28, 42],    // e5xc3
      [56, 28, 46] // a1xe5xg3 (captura a Dama adversária!)
    ],
    hint: 'Desobstrua a Grande Diagonal (a1-h8) com um sacrifício que force a captura para c3.',
    explanation: 'Jogando c3-d4!, a pedra preta salta para c3 e abre o raio mortal da Dama em a1, que captura em e5 e gira sobre a Dama preta de f4 até g3!'
  },

  // 9. Oposição em Final de Pedras (BRAZILIAN)
  {
    id: 'puz_opposition_09',
    title: 'Oposição e Zugzwang no Final',
    theme: 'OPPOSITION',
    variant: VARIANT_BRAZILIAN,
    rating: 1700,
    turn: WHITE,
    board: createBoardFromPieces([
      [40, 'w'], // a3
      [51, 'w'], // d2
      [24, 'b'], // a5
      [26, 'b']  // c5
    ]),
    solutionPath: [
      [51, 42] // d2-c3 (toma a oposição decisiva!)
    ],
    hint: 'Ganhe o tempo exato assumindo a casa central c3 para deixar as Pretas sem resposta válida.',
    explanation: 'Com d2-c3!, as Pretas entram em zugzwang: tanto c5-b4 (respondido com a3xc5) quanto c5-d4 (respondido com c3xe5) perdem imediatamente.'
  },

  // 10. Final de Damas: Rede de Cercamento (BRAZILIAN)
  {
    id: 'puz_king_endgame_10',
    title: 'Final de Damas: Rede de Captura',
    theme: 'KING_ENDGAME',
    variant: VARIANT_BRAZILIAN,
    rating: 1800,
    turn: WHITE,
    board: createBoardFromPieces([
      [60, 'W'], // e1 (Dama)
      [33, 'W'], // b4 (Dama)
      [40, 'w'], // a3
      [49, 'w'], // b2
      [19, 'B'], // d6 (Dama adversária)
      [10, 'b'], // c7
      [12, 'b'], // e7
      [14, 'b']  // g7
    ]),
    solutionPath: [
      [33, 26],          // b4-c5 (entrega a Dama!)
      [19, 33],          // d6xb4 (pouso único por causa de a3)
      [60, 24, 3, 21, 7] // e1xa5xd8xf6xh8 (varrida de 4 peças!)
    ],
    hint: 'Use a pedra em a3 como anteparo para forçar a Dama adversária a pousar exatamente em b4.',
    explanation: 'b4-c5! força a Dama de d6 a capturar parando em b4, permitindo que e1 capture a Dama e varra toda a retaguarda preta em e1xa5xd8xf6xh8!'
  },

  // 11. Golpe de Mestre 4 por 1 (BRAZILIAN)
  {
    id: 'puz_4x1_11',
    title: 'Golpe de Mestre (4 por 1)',
    theme: 'FOUR_FOR_ONE',
    variant: VARIANT_BRAZILIAN,
    rating: 2050,
    turn: WHITE,
    board: createBoardFromPieces([
      [49, 'w'], // b2
      [42, 'w'], // c3
      [56, 'w'], // a1
      [24, 'b'], // a5
      [28, 'b'], // e5
      [12, 'b'], // e7
      [10, 'b']  // c7
    ]),
    solutionPath: [
      [42, 33],            // c3-b4
      [24, 42],            // a5xc3
      [49, 35, 21, 3, 17]  // b2xd4xf6xd8xb6 (varre 4 peças!)
    ],
    hint: 'Mova c3 para b4 para atrair a pedra de a5 até c3 e liberar uma varrida de 4 peças a partir de b2!',
    explanation: 'O lance fino c3-b4! obriga a5xc3. Então b2 desencadeia a captura quádrupla espetacular b2xd4xf6xd8xb6, limpando o tabuleiro.'
  },

  // 12. Classic: Golpe 2 por 1 Frontal (CLASSIC)
  {
    id: 'puz_classic_2x1_12',
    title: 'Clássico: Golpe 2 por 1 Frontal',
    theme: 'TWO_FOR_ONE',
    variant: VARIANT_CLASSIC,
    rating: 1000,
    turn: WHITE,
    board: createBoardFromPieces([
      [35, 'w'], // d4
      [37, 'w'], // f4 (bloqueia d6xf4)
      [42, 'w'], // c3
      [49, 'w'], // b2 (bloqueia d4xb2)
      [21, 'b'], // f6
      [19, 'b'], // d6
      [23, 'b'], // h6
      [8, 'b']   // a7
    ]),
    solutionPath: [
      [35, 28],    // d4-e5
      [21, 35],    // f6xd4
      [42, 28, 10] // c3xe5xc7
    ],
    hint: 'Nas Damas Clássicas a captura continua sendo obrigatória. Entregue d4-e5 para abrir o salto duplo.',
    explanation: 'd4-e5 obriga f6xd4, permitindo que c3 capture duas vezes para frente (c3xe5xc7) com vantagem decisiva.'
  },

  // 13. Classic: Coroação Imediata (CLASSIC)
  {
    id: 'puz_classic_promo_13',
    title: 'Clássico: Coroação Imediata',
    theme: 'PROMOTION_SACRIFICE',
    variant: VARIANT_CLASSIC,
    rating: 1200,
    turn: WHITE,
    board: createBoardFromPieces([
      [28, 'w'], // e5
      [26, 'w'], // c5
      [37, 'w'], // f4
      [46, 'w'], // g3 (bloqueia e5xg3)
      [10, 'b'], // c7
      [12, 'b'], // e7
      [8, 'b'],  // a7
      [23, 'b']  // h6
    ]),
    solutionPath: [
      [28, 19],    // e5-d6
      [10, 28],    // c7xe5
      [37, 19, 5]  // f4xd6xf8 (promove na hora!)
    ],
    hint: 'Sacrifique em d6 usando c5 como escudo para liberar o salto duplo de f4 até f8.',
    explanation: 'e5-d6 força c7xe5 (g3 impede salto adiante), e f4 salta e5 e e7 chegando em f8 com coroação imediata nas regras Clássicas.'
  },

  // 14. Classic: Zigue-Zague da Dama Curta (CLASSIC)
  {
    id: 'puz_classic_king_14',
    title: 'Clássico: Zigue-Zague da Dama',
    theme: 'KING_ENDGAME',
    variant: VARIANT_CLASSIC,
    rating: 1450,
    turn: WHITE,
    board: createBoardFromPieces([
      [49, 'W'], // b2 (Dama)
      [42, 'w'], // c3
      [44, 'w'], // e3
      [56, 'w'], // a1 (bloqueia c3xa1)
      [28, 'B'], // e5 (Dama)
      [26, 'b'], // c5
      [12, 'b'], // e7
      [14, 'b']  // g7
    ]),
    solutionPath: [
      [42, 35],    // c3-d4
      [28, 42],    // e5xc3
      [49, 35, 17] // b2xd4xb6 (captura a Dama e a pedra!)
    ],
    hint: 'Sacrifique c3-d4 (com a1 e e3 limitando os saltos pretos) para colocar a Dama preta na rota de b2.',
    explanation: 'Com a1 e e3 bloqueando continuações, c3-d4 força e5xc3. A Dama de b2 então captura a Dama adversária e a pedra de c5 em b2xd4xb6!'
  },

  // 15. Classic: Varrida Tripla até a Coroação (CLASSIC)
  {
    id: 'puz_classic_3x1_15',
    title: 'Clássico: Varrida 3 por 1 com Coroação',
    theme: 'THREE_FOR_ONE',
    variant: VARIANT_CLASSIC,
    rating: 1600,
    turn: WHITE,
    board: createBoardFromPieces([
      [49, 'w'], // b2
      [42, 'w'], // c3
      [40, 'w'], // a3
      [56, 'w'], // a1 (bloqueia c3xa1)
      [24, 'b'], // a5
      [26, 'b'], // c5
      [10, 'b'], // c7
      [14, 'b']  // g7
    ]),
    solutionPath: [
      [42, 33],        // c3-b4
      [24, 42],        // a5xc3
      [49, 35, 17, 3]  // b2xd4xb6xd8 (3 capturas + Dama!)
    ],
    hint: 'Avance c3-b4 usando a3 e a1 como bloqueios para forçar a5xc3 e liberar o salto triplo de b2.',
    explanation: 'c3-b4 força a5xc3, abrindo a combinação clássica b2xd4xb6xd8 que captura três peças e promove imediatamente em d8.'
  }
];

export function getPuzzles({ variant = null, theme = null } = {}) {
  return PUZZLES.filter((p) => {
    if (variant && p.variant !== variant) return false;
    if (theme && p.theme !== theme) return false;
    return true;
  });
}

export function getPuzzleById(id) {
  return PUZZLES.find((p) => p.id === id) || null;
}

/**
 * Validates a user's attempt at `stepIndex` of a puzzle.
 * Accepts move as { from, to, path } or path array or notation string.
 */
export function validatePuzzleMove(puzzle, stepIndex, moveSpec) {
  if (!puzzle || stepIndex < 0 || stepIndex >= puzzle.solutionPath.length) {
    return { valid: false, correct: false, solved: false, error: 'Passo inválido.' };
  }

  let state = {
    board: puzzle.board.slice(),
    turn: puzzle.turn,
    variant: puzzle.variant
  };

  for (let i = 0; i < stepIndex; i++) {
    const legal = generateLegalMoves(state.board, state.turn, state.variant);
    const stepMove = resolveLegalMove(legal, puzzle.solutionPath[i]);
    if (!stepMove) {
      return { valid: false, correct: false, solved: false, error: `Erro interno na solução do puzzle passo ${i}.` };
    }
    state = applyMovePure(state, stepMove);
  }

  const legalNow = generateLegalMoves(state.board, state.turn, state.variant);
  const playerMove = resolveLegalMove(legalNow, moveSpec);
  if (!playerMove) {
    return { valid: false, correct: false, solved: false, error: 'Lance ilegal para esta posição.' };
  }

  const expectedPath = puzzle.solutionPath[stepIndex];
  const expectedMove = resolveLegalMove(legalNow, expectedPath);
  const isCorrect =
    expectedMove &&
    playerMove.path.length === expectedMove.path.length &&
    playerMove.path.every((sq, idx) => sq === expectedMove.path[idx]);

  if (!isCorrect) {
    return {
      valid: true,
      correct: false,
      solved: false,
      playedMove: playerMove
    };
  }

  let nextState = applyMovePure(state, playerMove);
  let nextStepIndex = stepIndex + 1;
  let opponentReply = null;

  if (nextStepIndex < puzzle.solutionPath.length) {
    const oppLegal = generateLegalMoves(nextState.board, nextState.turn, nextState.variant);
    opponentReply = resolveLegalMove(oppLegal, puzzle.solutionPath[nextStepIndex]);
    if (opponentReply) {
      nextState = applyMovePure(nextState, opponentReply);
      nextStepIndex++;
    }
  }

  const solved = nextStepIndex >= puzzle.solutionPath.length;
  return {
    valid: true,
    correct: true,
    solved,
    playedMove: playerMove,
    opponentReply,
    nextState,
    nextStepIndex
  };
}

/**
 * Self-validates all puzzles in the catalog for 100% move legality.
 */
export function validateAllPuzzles() {
  const results = [];
  for (const puzzle of PUZZLES) {
    let state = {
      board: puzzle.board.slice(),
      turn: puzzle.turn,
      variant: puzzle.variant
    };
    let ok = true;
    let error = null;
    const notations = [];

    for (let i = 0; i < puzzle.solutionPath.length; i++) {
      const legal = generateLegalMoves(state.board, state.turn, state.variant);
      const stepMove = resolveLegalMove(legal, puzzle.solutionPath[i]);
      if (!stepMove) {
        ok = false;
        error = `Step ${i} (${JSON.stringify(puzzle.solutionPath[i])}) is illegal! Legal: ${legal.map((m) => m.notation).join(', ')}`;
        break;
      }
      notations.push(stepMove.notation);
      state = applyMovePure(state, stepMove);
    }

    results.push({ id: puzzle.id, ok, error, notations, finalState: state });
  }
  return results;
}
