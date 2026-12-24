import { parseFen } from '../engine/fen.js';
import { generateLegalMoves } from '../engine/movegen.js';
import { moveToUci, moveToSan, uciToMove } from '../engine/pgn.js';
import { sqToAlgebraic } from '../engine/constants.js';

const DEFAULT_PERSONALITIES = {
  BEGINNER_800: { id: 'BEGINNER_800', name: 'Novato da Taverna', elo: 800, maxDepth: 2, maxTimeMs: 150 },
  CLUB_1200: { id: 'CLUB_1200', name: 'Jogador de Clube', elo: 1200, maxDepth: 4, maxTimeMs: 350 },
  ADVANCED_1600: { id: 'ADVANCED_1600', name: 'Mestre Local', elo: 1600, maxDepth: 6, maxTimeMs: 800 },
  MASTER_2000: { id: 'MASTER_2000', name: 'Mestre FIDE', elo: 2000, maxDepth: 10, maxTimeMs: 2000 },
  GRANDMASTER_2400: { id: 'GRANDMASTER_2400', name: 'Grande Mestre', elo: 2400, maxDepth: 16, maxTimeMs: 3000 },
};

async function safeImport(modulePath) {
  try {
    return await import(modulePath);
  } catch {
    return null;
  }
}

export async function getPersonalities() {
  const mod = await safeImport('../ai/personalities.js');
  return mod?.PERSONALITIES || DEFAULT_PERSONALITIES;
}

export async function getPersonality(botId) {
  const all = await getPersonalities();
  return all[botId] || all.CLUB_1200 || DEFAULT_PERSONALITIES.CLUB_1200;
}

export function cpToWinPercent(cp) {
  const clamped = Math.max(-10000, Math.min(10000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Finds the best move in UCI or { from, to, promotion, uci, scoreCp, mateIn } for a FEN.
 */
export async function findAiMove(fen, { botId = 'CLUB_1200', maxTimeMs, maxDepth } = {}) {
  const personality = await getPersonality(botId);
  const engineMod = (await safeImport('../ai/engine.js')) || (await safeImport('../ai/search.js'));

  if (engineMod) {
    const fn = engineMod.findBestMove || engineMod.searchBestMove || engineMod.search;
    if (typeof fn === 'function') {
      const res = await fn(fen, {
        personalityId: botId,
        maxDepth: maxDepth ?? personality.maxDepth,
        maxTimeMs: maxTimeMs ?? personality.maxTimeMs,
      });
      if (res && (res.bestMoveUci || res.uci || res.bestMove || (res.from && res.to))) {
        const uci = res.bestMoveUci || res.uci || (typeof res.bestMove === 'string' ? res.bestMove : null) ||
          `${res.from}${res.to}${res.promotion || ''}`;
        return {
          uci,
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length >= 5 ? uci[4] : undefined,
          scoreCp: res.scoreCp ?? res.evalCp ?? res.score ?? 0,
          mateIn: res.mateIn ?? null,
        };
      }
    }
  }

  // Fallback: legal move selection if AI search module is unavailable
  const board = parseFen(fen);
  const legal = generateLegalMoves(board);
  if (legal.length === 0) return null;
  const captures = legal.filter((m) => m.captured > 0);
  const pool = captures.length > 0 ? captures : legal;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const uci = moveToUci(chosen);
  return {
    uci,
    from: sqToAlgebraic(chosen.from),
    to: sqToAlgebraic(chosen.to),
    promotion: uci.length >= 5 ? uci[4] : undefined,
    scoreCp: 0,
    mateIn: null,
  };
}

export async function analyzePlayerMove({ fenBefore, moveUci, fenAfter, ply, playerColor }) {
  const coachMod = await safeImport('../ai/coach.js');
  if (coachMod && typeof coachMod.analyzeMove === 'function') {
    try {
      const res = await coachMod.analyzeMove({ fenBefore, fenAfter, moveUci, playerColor, depth: 5 });
      if (res) {
        const boardBefore = parseFen(fenBefore);
        const legal = generateLegalMoves(boardBefore);
        const bestMoveObj = res.bestMoveUci ? uciToMove(boardBefore, res.bestMoveUci, legal) : null;
        const bestSan = bestMoveObj ? moveToSan(boardBefore, bestMoveObj, legal) : (res.bestMoveUci || '');
        const evalWhite = playerColor === 'w' ? res.evalAfterCp : -res.evalAfterCp;
        const arrows = [];
        if (res.bestMoveArrow) arrows.push(res.bestMoveArrow);
        if (res.threatArrow) arrows.push(res.threatArrow);
        return {
          ...res,
          winLoss: res.winPctLoss ?? 0,
          evalCp: evalWhite ?? 0,
          mateIn: null,
          winPctWhite: Number(cpToWinPercent(evalWhite ?? 0).toFixed(1)),
          bestMove: res.bestMoveUci
            ? { from: res.bestMoveUci.slice(0, 2), to: res.bestMoveUci.slice(2, 4), san: bestSan }
            : null,
          arrows,
        };
      }
    } catch {
      // fall through to lightweight fallback
    }
  }

  // Lightweight fallback using engine eval
  const best = await findAiMove(fenBefore, { botId: 'ADVANCED_1600', maxDepth: 4, maxTimeMs: 250 });
  const boardBefore = parseFen(fenBefore);
  const legal = generateLegalMoves(boardBefore);
  const bestMoveObj = best ? uciToMove(boardBefore, best.uci, legal) : null;
  const bestSan = bestMoveObj ? moveToSan(boardBefore, bestMoveObj, legal) : (best?.uci || '');
  const isBest = best?.uci === moveUci;

  return {
    classification: isBest ? 'BEST' : 'GOOD',
    winLoss: isBest ? 0 : 1.5,
    evalCp: best?.scoreCp ?? 0,
    mateIn: best?.mateIn ?? null,
    winPctWhite: Number(cpToWinPercent(best?.scoreCp ?? 0).toFixed(1)),
    bestMove: best ? { from: best.from, to: best.to, san: bestSan } : { from: moveUci.slice(0, 2), to: moveUci.slice(2, 4), san: moveUci },
    explanation: isBest
      ? 'Excelente lance! Você encontrou a melhor continuação da posição.'
      : `Lance sólido. A engine também considerava ${bestSan} como opção principal.`,
    arrows: best ? [{ from: best.from, to: best.to, color: 'green' }] : [],
  };
}

export async function getCoachHint(fen) {
  const coachMod = await safeImport('../ai/coach.js');
  if (coachMod && typeof coachMod.getHint === 'function') {
    try {
      const res = await coachMod.getHint(fen);
      if (res) {
        const board = parseFen(fen);
        const legal = generateLegalMoves(board);
        const bestMoveObj = res.bestMoveUci ? uciToMove(board, res.bestMoveUci, legal) : null;
        const bestSan = bestMoveObj ? moveToSan(board, bestMoveObj, legal) : (res.bestMoveUci || '');
        const arrows = [];
        if (res.bestMoveArrow) arrows.push(res.bestMoveArrow);
        if (res.threatArrow) arrows.push(res.threatArrow);
        return {
          ...res,
          bestMove: res.bestMoveUci
            ? { from: res.bestMoveUci.slice(0, 2), to: res.bestMoveUci.slice(2, 4), san: bestSan }
            : null,
          arrows,
        };
      }
    } catch {
      // fall through
    }
  }

  const best = await findAiMove(fen, { botId: 'MASTER_2000', maxDepth: 6, maxTimeMs: 400 });
  if (!best) return null;
  const board = parseFen(fen);
  const legal = generateLegalMoves(board);
  const moveObj = uciToMove(board, best.uci, legal);
  const san = moveObj ? moveToSan(board, moveObj, legal) : best.uci;
  const evalWhite = board.turn === 'w' ? best.scoreCp : -best.scoreCp;

  return {
    bestMove: { from: best.from, to: best.to, san },
    evalCp: evalWhite,
    arrows: [{ from: best.from, to: best.to, color: 'cyan' }],
    explanation: `Considere jogar ${san} para manter a iniciativa e melhorar a coordenação das suas peças.`,
  };
}

export async function getOpeningsCatalog() {
  const mod = await safeImport('../ai/openings.js');
  if (mod?.listOpenings) return mod.listOpenings();
  const raw = Array.isArray(mod?.OPENING_LINES)
    ? mod.OPENING_LINES
    : (Array.isArray(mod?.OPENINGS)
      ? mod.OPENINGS
      : (mod?.OPENINGS && typeof mod.OPENINGS === 'object' ? Object.values(mod.OPENINGS) : []));
  return raw.map((o) => ({
    ...o,
    color: o.color || o.side || 'w',
    moves: o.moves || o.movesUci || [],
  }));
}

export async function getOpeningById(id) {
  const list = await getOpeningsCatalog();
  return list.find((o) => o.id === id) || null;
}

export async function getPuzzlesCatalog() {
  const mod = await safeImport('../ai/puzzles.js');
  const raw = Array.isArray(mod?.PUZZLES)
    ? mod.PUZZLES
    : (mod?.PUZZLES && typeof mod.PUZZLES === 'object' ? Object.values(mod.PUZZLES) : []);
  return raw.map((p) => ({
    ...p,
    solution: p.solution || p.solutionUci || [],
  }));
}
