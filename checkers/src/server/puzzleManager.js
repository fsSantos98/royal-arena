/**
 * Royal Checkers Arena — Puzzle Trainer Manager
 */

import { applyMove, findLegalMove } from '../engine/rules.js';
import {
  getProfile,
  getPuzzleProgressMap,
  recordPuzzleOutcome,
} from './profileStore.js';
import { getPuzzlesCatalog, getPuzzleInitialState, getHint } from './aiBridge.js';

function makeError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

const activePuzzleSessions = new Map();

function getPuzzleSolution(puzzle) {
  if (Array.isArray(puzzle.solutionPath)) return puzzle.solutionPath;
  if (Array.isArray(puzzle.solution)) return puzzle.solution;
  return [];
}

function stepToMoveInput(step) {
  if (typeof step === 'string') return step.trim();
  if (Array.isArray(step) && step.length >= 2) {
    return { from: step[0], to: step[step.length - 1], path: step };
  }
  if (step && typeof step === 'object') {
    if (step.notation) return step.notation;
    return { from: step.from, to: step.to, path: step.path };
  }
  return step;
}

function doesMoveMatchStep(move, expectedStep) {
  if (typeof expectedStep === 'string') {
    return move.notation.toLowerCase() === expectedStep.trim().toLowerCase();
  }
  if (Array.isArray(expectedStep) && expectedStep.length >= 2) {
    // Allow matching full path or [from, to] endpoints when unique
    if (move.path.length === expectedStep.length) {
      return move.path.every((sq, idx) => sq === expectedStep[idx]);
    }
    if (expectedStep.length === 2) {
      return move.from === expectedStep[0] && move.to === expectedStep[1];
    }
    return false;
  }
  if (expectedStep && typeof expectedStep === 'object') {
    if (expectedStep.notation && move.notation.toLowerCase() === expectedStep.notation.toLowerCase()) {
      return true;
    }
    if (Array.isArray(expectedStep.path) && move.path.length === expectedStep.path.length) {
      return move.path.every((sq, idx) => sq === expectedStep.path[idx]);
    }
    if (expectedStep.from !== undefined && expectedStep.to !== undefined) {
      return move.from === expectedStep.from && move.to === expectedStep.to;
    }
  }
  return false;
}

function formatPuzzlePayload(puzzle, initialState) {
  const solution = getPuzzleSolution(puzzle);
  const playerMovesCount = Math.ceil(solution.length / 2);
  return {
    id: puzzle.id,
    title: puzzle.title,
    theme: puzzle.theme,
    variant: puzzle.variant || 'BRAZILIAN',
    rating: puzzle.rating || 1200,
    playerColor: puzzle.playerColor || puzzle.turn || initialState.turn || 'w',
    totalSteps: playerMovesCount,
    totalPlies: solution.length,
    hint: puzzle.hint || 'Procure um sacrifício que force captura pela lei da maioria.',
    state: initialState,
  };
}

export async function getNextPuzzle({ theme = 'ALL', variant = 'BRAZILIAN', puzzleId = null } = {}) {
  const catalog = await getPuzzlesCatalog();
  const profile = getProfile();
  const progressMap = getPuzzleProgressMap();

  const normTheme = String(theme || 'ALL').toUpperCase();
  const normVariant = variant ? String(variant).toUpperCase() : '';

  let chosen = null;
  if (puzzleId) {
    chosen = catalog.find((p) => p.id === puzzleId) || null;
  }

  if (!chosen) {
    let candidates = catalog.filter((p) => {
      if (normVariant && (p.variant || 'BRAZILIAN') !== normVariant) return false;
      if (normTheme !== 'ALL' && normTheme !== '' && p.theme !== normTheme) return false;
      return true;
    });

    if (candidates.length === 0) {
      candidates = catalog;
    }

    const unsolved = candidates.filter((p) => progressMap.get(p.id)?.status !== 'SOLVED');
    const pool = unsolved.length > 0 ? unsolved : candidates;

    chosen = [...pool].sort(
      (a, b) => Math.abs((a.rating || 1200) - profile.tacticalRating) - Math.abs((b.rating || 1200) - profile.tacticalRating)
    )[0];
  }

  if (!chosen) {
    throw makeError(404, 'PUZZLE_NOT_FOUND', 'Nenhum puzzle encontrado.');
  }

  const initialState = await getPuzzleInitialState(chosen);
  activePuzzleSessions.set(chosen.id, {
    puzzle: chosen,
    state: initialState,
    plyIndex: 0,
    startedAt: Date.now(),
    failedOnce: false,
  });

  const solvedCount = [...progressMap.values()].filter((r) => r.status === 'SOLVED').length;

  return {
    puzzle: formatPuzzlePayload(chosen, initialState),
    stats: {
      solved: solvedCount,
      total: catalog.length,
      tacticalRating: profile.tacticalRating,
    },
  };
}

export async function getPuzzleStats() {
  const catalog = await getPuzzlesCatalog();
  const profile = getProfile();
  const progressMap = getPuzzleProgressMap();

  let solved = 0;
  let failed = 0;
  for (const row of progressMap.values()) {
    if (row.status === 'SOLVED') solved++;
    else failed++;
  }

  return {
    solved,
    failed,
    total: catalog.length,
    tacticalRating: profile.tacticalRating,
    themes: [...new Set(catalog.map((p) => p.theme))],
  };
}

export async function getPuzzleHint(puzzleId) {
  const catalog = await getPuzzlesCatalog();
  const puzzle = catalog.find((p) => p.id === puzzleId);
  if (!puzzle) {
    throw makeError(404, 'PUZZLE_NOT_FOUND', 'Puzzle não encontrado.');
  }
  const session = activePuzzleSessions.get(puzzleId);
  const state = session ? session.state : await getPuzzleInitialState(puzzle);
  const stepPly = session ? session.plyIndex : 0;
  const solution = getPuzzleSolution(puzzle);
  const expectedStep = solution[stepPly];

  if (expectedStep) {
    try {
      const move = findLegalMove(state, stepToMoveInput(expectedStep));
      return {
        hint: puzzle.hint,
        moveHint: { from: move.from, to: move.to, notation: move.notation },
        arrows: [{ from: move.from, to: move.to, color: '#22c55e', kind: 'BEST', label: 'Dica' }],
      };
    } catch {
      // fall through to engine hint
    }
  }

  const engineHint = await getHint(state);
  return {
    hint: puzzle.hint || engineHint.explanation,
    moveHint: engineHint.bestMove,
    arrows: engineHint.arrows,
  };
}

export async function attemptPuzzle(puzzleId, body = {}) {
  const catalog = await getPuzzlesCatalog();
  const puzzle = catalog.find((p) => p.id === puzzleId);
  if (!puzzle) {
    throw makeError(404, 'PUZZLE_NOT_FOUND', 'Puzzle não encontrado.');
  }

  const solution = getPuzzleSolution(puzzle);
  let session = activePuzzleSessions.get(puzzleId);
  if (!session) {
    const initialState = await getPuzzleInitialState(puzzle);
    session = {
      puzzle,
      state: initialState,
      plyIndex: 0,
      startedAt: Date.now(),
      failedOnce: false,
    };
    activePuzzleSessions.set(puzzleId, session);
  }

  const requestedStepIndex = Number(body.stepIndex);
  if (
    body.reset === true ||
    (Number.isInteger(requestedStepIndex) && requestedStepIndex === 0 && session.plyIndex >= solution.length)
  ) {
    session.state = await getPuzzleInitialState(puzzle);
    session.plyIndex = 0;
    session.startedAt = Date.now();
  }

  const currentPly = session.plyIndex;
  if (currentPly >= solution.length) {
    throw makeError(400, 'PUZZLE_ALREADY_SOLVED', 'Este puzzle já foi concluído.');
  }

  const moveInput = body.notation ? body.notation : { from: body.from, to: body.to, path: body.path };
  const playerMove = findLegalMove(session.state, moveInput);
  const expectedStep = solution[currentPly];

  if (!doesMoveMatchStep(playerMove, expectedStep)) {
    session.failedOnce = true;
    const outcome = recordPuzzleOutcome({
      puzzleId: puzzle.id,
      theme: puzzle.theme,
      variant: puzzle.variant || 'BRAZILIAN',
      rating: puzzle.rating || 1200,
      solved: false,
    });
    return {
      correct: false,
      solved: false,
      message: 'Esse lance não força o golpe tático. Tente novamente!',
      tacticalRatingDelta: outcome.tacticalRatingDelta,
      profile: outcome.profile,
    };
  }

  let nextState = applyMove(session.state, playerMove);
  let nextPly = currentPly + 1;
  let opponentReply = null;

  if (nextPly < solution.length && nextState.status === 'IN_PROGRESS') {
    const oppStep = solution[nextPly];
    const oppMove = findLegalMove(nextState, stepToMoveInput(oppStep));
    nextState = applyMove(nextState, oppMove);
    opponentReply = oppMove;
    nextPly += 1;
  }

  session.state = nextState;
  session.plyIndex = nextPly;

  if (nextPly >= solution.length) {
    const elapsedMs = Date.now() - session.startedAt;
    const outcome = recordPuzzleOutcome({
      puzzleId: puzzle.id,
      theme: puzzle.theme,
      variant: puzzle.variant || 'BRAZILIAN',
      rating: puzzle.rating || 1200,
      solved: true,
      timeMs: elapsedMs,
    });

    return {
      correct: true,
      solved: true,
      opponentReply,
      nextState,
      explanation: puzzle.explanation || 'Combinação executada com perfeição!',
      coinsEarned: outcome.coinsEarned,
      tacticalRatingDelta: outcome.tacticalRatingDelta,
      profile: outcome.profile,
    };
  }

  return {
    correct: true,
    solved: false,
    opponentReply,
    nextState,
    nextStepIndex: Math.floor(nextPly / 2),
  };
}
