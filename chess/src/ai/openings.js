/**
 * @fileoverview Livro de Aberturas ECO de Grandes Mestres e linhas para o Opening Trainer.
 */

import { Board, START_FEN, uciToLegalMove } from './board.js';

export const OPENING_LINES = [
  // --- RUY LOPEZ (Abertura Espanhola) ---
  {
    id: 'ruy-lopez-morphy',
    eco: 'C78',
    family: 'Ruy Lopez',
    name: 'Abertura Espanhola (Ruy Lopez) — Defesa Morphy',
    side: 'w',
    weight: 45,
    description: 'Pressão imediata sobre o defensor de e5 (Cc6) com Bb5, visando controle central duradouro.',
    movesUci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7', 'f1e1', 'b7b5', 'a4b3', 'd7d6', 'c2c3', 'e8g8'],
  },
  {
    id: 'ruy-lopez-berlin',
    eco: 'C65',
    family: 'Ruy Lopez',
    name: 'Abertura Espanhola (Ruy Lopez) — Defesa Berlim',
    side: 'b',
    weight: 30,
    description: 'Defesa sólida usada em Campeonatos Mundiais que ataca e4 imediatamente com ...Cf6.',
    movesUci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6', 'e1g1', 'f6e4', 'd2d4', 'e4d6', 'b5c6', 'd7c6', 'd4e5', 'd6f5'],
  },

  // --- ITALIANA ---
  {
    id: 'italian-giuoco-piano',
    eco: 'C53',
    family: 'Italiana',
    name: 'Abertura Italiana — Giuoco Piano',
    side: 'w',
    weight: 45,
    description: 'Desenvolvimento rápido do bispo para c4 mirando a casa vulnerável f7.',
    movesUci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6', 'e1g1', 'a7a6'],
  },
  {
    id: 'italian-two-knights',
    eco: 'C55',
    family: 'Italiana',
    name: 'Abertura Italiana — Defesa Dois Cavalos',
    side: 'b',
    weight: 30,
    description: 'Contra-ataque imediato das Pretas sobre o peão de e4 com 3...Cf6.',
    movesUci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3', 'f8e7', 'e1g1', 'e8g8'],
  },

  // --- SICILIANA ---
  {
    id: 'sicilian-najdorf',
    eco: 'B90',
    family: 'Siciliana',
    name: 'Defesa Siciliana — Variante Najdorf',
    side: 'b',
    weight: 45,
    description: 'A defesa mais combativa contra 1.e4; 5...a6 controla b5 e prepara expansão na ala da dama.',
    movesUci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6', 'c1e3', 'e7e5', 'd4b3', 'c8e6'],
  },
  {
    id: 'sicilian-dragon',
    eco: 'B70',
    family: 'Siciliana',
    name: 'Defesa Siciliana — Variante Dragão',
    side: 'b',
    weight: 25,
    description: 'Fianqueto do bispo em g7 criando uma diagonal poderosa através do tabuleiro.',
    movesUci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6', 'c1e3', 'f8g7', 'f2f3', 'e8g8'],
  },
  {
    id: 'sicilian-classical',
    eco: 'B56',
    family: 'Siciliana',
    name: 'Defesa Siciliana — Variante Clássica',
    side: 'b',
    weight: 25,
    description: 'Desenvolvimento clássico das peças antes de definir a estrutura central.',
    movesUci: ['e2e4', 'c7c5', 'g1f3', 'b8c6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'd7d6', 'f1e2'],
  },

  // --- GAMBITO DA DAMA ---
  {
    id: 'qgd-orthodox',
    eco: 'D63',
    family: 'Gambito da Dama',
    name: 'Gambito da Dama Recusado (QGD)',
    side: 'w',
    weight: 45,
    description: 'Clássico de 1.d4: as Brancas oferecem o peão de c4 para dominar o centro.',
    movesUci: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5', 'f8e7', 'e2e3', 'e8g8', 'g1f3', 'h7h6', 'g5h4'],
  },
  {
    id: 'queens-gambit-slav',
    eco: 'D15',
    family: 'Gambito da Dama',
    name: 'Gambito da Dama — Defesa Eslava',
    side: 'b',
    weight: 35,
    description: 'As Pretas sustentam d5 com ...c6 sem bloquear o bispo de c8.',
    movesUci: ['d2d4', 'd7d5', 'c2c4', 'c7c6', 'g1f3', 'g8f6', 'b1c3', 'd5c4', 'a2a4', 'c8f5'],
  },
  {
    id: 'queens-gambit-accepted',
    eco: 'D20',
    family: 'Gambito da Dama',
    name: 'Gambito da Dama Aceito (QGA)',
    side: 'b',
    weight: 20,
    description: 'As Pretas aceitam o peão em c4 para devolvê-lo buscando atividade rápida com ...c5.',
    movesUci: ['d2d4', 'd7d5', 'c2c4', 'd5c4', 'g1f3', 'g8f6', 'e2e3', 'e7e6', 'f1c4', 'c7c5'],
  },

  // --- FRANCESA ---
  {
    id: 'french-winawer',
    eco: 'C15',
    family: 'Francesa',
    name: 'Defesa Francesa — Variante Winawer',
    side: 'b',
    weight: 35,
    description: 'As Pretas cravam o cavalo de c3 e pressionam o centro branco.',
    movesUci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'f8b4', 'e4e5', 'c7c5', 'a2a3', 'b4c3', 'b2c3'],
  },
  {
    id: 'french-tarrasch',
    eco: 'C03',
    family: 'Francesa',
    name: 'Defesa Francesa — Variante Tarrasch',
    side: 'w',
    weight: 30,
    description: '3.Cd2 evita a cravada de ...Bb4 mantendo flexibilidade para c3.',
    movesUci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1d2', 'g8f6', 'e4e5', 'f6d7', 'f1d3', 'c7c5', 'c2c3'],
  },
  {
    id: 'french-advance',
    eco: 'C02',
    family: 'Francesa',
    name: 'Defesa Francesa — Variante do Avanço',
    side: 'w',
    weight: 25,
    description: 'As Brancas fecham o centro com 3.e5 ganhando espaço na ala do rei.',
    movesUci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'e4e5', 'c7c5', 'c2c3', 'b8c6', 'g1f3', 'd8b6'],
  },

  // --- CARO-KANN ---
  {
    id: 'caro-kann-classical',
    eco: 'B18',
    family: 'Caro-Kann',
    name: 'Defesa Caro-Kann — Variante Clássica',
    side: 'b',
    weight: 45,
    description: 'Estrutura sólida que desenvolve o bispo de casas claras para f5 antes de ...e6.',
    movesUci: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'b1c3', 'd5e4', 'c3e4', 'c8f5', 'e4g3', 'f5g6', 'h2h4', 'h7h6'],
  },
  {
    id: 'caro-kann-advance',
    eco: 'B12',
    family: 'Caro-Kann',
    name: 'Defesa Caro-Kann — Variante do Avanço',
    side: 'w',
    weight: 35,
    description: 'As Brancas avançam e5 e buscam ataque espacial na ala do rei.',
    movesUci: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4e5', 'c8f5', 'g1f3', 'e7e6', 'f1e2', 'c6c5'],
  },

  // --- SISTEMA LONDRES ---
  {
    id: 'london-system-d5',
    eco: 'D02',
    family: 'Sistema Londres',
    name: 'Sistema Londres Clássico',
    side: 'w',
    weight: 40,
    description: 'Esquema universal sólido com Bf4, e3, c3 e pirâmide de peões.',
    movesUci: ['d2d4', 'd7d5', 'c1f4', 'g8f6', 'e2e3', 'e7e6', 'g1f3', 'c7c5', 'c2c3', 'b8c6', 'b1d2'],
  },
  {
    id: 'london-system-nf6',
    eco: 'A45',
    family: 'Sistema Londres',
    name: 'Sistema Londres contra Índia',
    side: 'w',
    weight: 25,
    description: 'Adaptação sólida do Sistema Londres contra 1...Cf6.',
    movesUci: ['d2d4', 'g8f6', 'c1f4', 'g7g6', 'e2e3', 'f8g7', 'g1f3', 'e8g8', 'f1e2', 'd7d6'],
  },

  // --- ÍNDIA DO REI ---
  {
    id: 'kings-indian-classical',
    eco: 'E97',
    family: 'Índia do Rei',
    name: 'Defesa Índia do Rei — Variante Clássica',
    side: 'b',
    weight: 45,
    description: 'Defesa hipermoderna dinâmica onde as Pretas contra-atacam o centro com ...e5 e ...f5.',
    movesUci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4', 'd7d6', 'g1f3', 'e8g8', 'f1e2', 'e7e5', 'e1g1', 'b8c6'],
  },
  {
    id: 'kings-indian-samisch',
    eco: 'E80',
    family: 'Índia do Rei',
    name: 'Defesa Índia do Rei — Ataque Sämisch',
    side: 'w',
    weight: 25,
    description: 'As Brancas reforçam e4 com f3 preparando Be3, Dd2 e possível roque grande.',
    movesUci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4', 'd7d6', 'f2f3', 'e8g8', 'c1e3'],
  },
];

// Mapa: positionKey (4 primeiros campos da FEN) -> Array<{ moveUci, weight, eco, name, family, ply }>
const BOOK_MAP = new Map();

// Mapa: positionKey -> { eco, name, family } (para detecção instantânea de abertura mesmo após o último lance da linha)
const OPENING_NAME_MAP = new Map();

function buildBook() {
  const board = new Board();

  for (const line of OPENING_LINES) {
    board.loadFen(START_FEN);
    for (let ply = 0; ply < line.movesUci.length; ply++) {
      const posKey = board.toPositionKey();
      const moveUci = line.movesUci[ply];
      const legalMove = uciToLegalMove(board, moveUci);
      if (!legalMove) {
        throw new Error(`Lance ilegal no livro (${line.id} ply ${ply}): ${moveUci}`);
      }

      if (!BOOK_MAP.has(posKey)) {
        BOOK_MAP.set(posKey, []);
      }
      const entries = BOOK_MAP.get(posKey);
      const existing = entries.find((e) => e.moveUci === moveUci);
      if (existing) {
        existing.weight += line.weight;
      } else {
        entries.push({
          moveUci,
          weight: line.weight,
          eco: line.eco,
          name: line.name,
          family: line.family,
          ply,
        });
      }

      board.makeMove(legalMove);

      // Registra nome da abertura na posição resultante a partir do 2º lance (ply >= 1)
      if (ply >= 1) {
        const afterKey = board.toPositionKey();
        OPENING_NAME_MAP.set(afterKey, {
          eco: line.eco,
          name: line.name,
          family: line.family,
        });
      }
    }
  }
}

buildBook();

function normalizeFenKey(fen) {
  const parts = fen.trim().split(/\s+/);
  return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]}`;
}

/**
 * Consulta o livro de aberturas para uma FEN e/ou histórico de lances UCI.
 * Retorna `{ moveUci, eco, name, family }` ou `null` se fora do livro.
 */
export function lookupBook(fen, moveHistoryUci = [], options = {}) {
  const maxBookDepth = options.maxBookDepth ?? 24;
  if (Array.isArray(moveHistoryUci) && moveHistoryUci.length >= maxBookDepth) {
    return null;
  }

  let key;
  if (fen) {
    key = normalizeFenKey(fen);
  } else {
    const b = new Board(START_FEN);
    for (const uci of moveHistoryUci) {
      const m = uciToLegalMove(b, uci);
      if (!m) return null;
      b.makeMove(m);
    }
    key = b.toPositionKey();
  }

  const entries = BOOK_MAP.get(key);
  if (!entries || entries.length === 0) return null;

  // Seleção ponderada pelo peso (ou determinística se options.deterministic)
  if (options.deterministic) {
    const sorted = [...entries].sort((a, b) => b.weight - a.weight);
    return { ...sorted[0] };
  }

  let totalWeight = 0;
  for (const e of entries) totalWeight += e.weight;
  let r = Math.random() * totalWeight;
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) return { ...e };
  }
  return { ...entries[0] };
}

/**
 * Detecta o nome da abertura ECO atual a partir do histórico UCI ou FEN.
 */
export function detectOpening(moveHistoryUci = [], fen = null) {
  if (fen) {
    const info = OPENING_NAME_MAP.get(normalizeFenKey(fen));
    if (info) return { ...info };
  }

  if (Array.isArray(moveHistoryUci) && moveHistoryUci.length > 0) {
    const b = new Board(START_FEN);
    let lastKnown = null;
    for (const uci of moveHistoryUci) {
      const m = uciToLegalMove(b, uci);
      if (!m) break;
      b.makeMove(m);
      const info = OPENING_NAME_MAP.get(b.toPositionKey());
      if (info) lastKnown = info;
    }
    if (lastKnown) return { ...lastKnown };
  }

  return null;
}

/**
 * Lista todas as linhas de abertura para o modo OPENING_TRAINER.
 */
export function getOpeningLines() {
  return OPENING_LINES.map((l) => ({
    id: l.id,
    eco: l.eco,
    family: l.family,
    name: l.name,
    side: l.side,
    description: l.description,
    movesUci: [...l.movesUci],
  }));
}
