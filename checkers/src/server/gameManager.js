/**
 * Royal Checkers Arena — Game Sessions (QUICK_MATCH, COACH_MODE, BOSS_RUSH, TOURNAMENT) & SSE
 */

import crypto from 'node:crypto';
import { createInitialState, normalizeVariant } from '../engine/board.js';
import { applyMove } from '../engine/rules.js';
import {
  getProfile,
  recordGameResult,
  awardBossRushReward,
} from './profileStore.js';
import {
  getPersonality,
  findBestMove,
  analyzeMove,
  getHint,
  getBotReaction,
  cpToWinPercent,
} from './aiBridge.js';
import { getNextPuzzle } from './puzzleManager.js';

export const TIME_CONTROLS = Object.freeze({
  '3+2': { enabled: true, initialMs: 180_000, incrementMs: 2_000 },
  '5+3': { enabled: true, initialMs: 300_000, incrementMs: 3_000 },
  '10+5': { enabled: true, initialMs: 600_000, incrementMs: 5_000 },
  '15+10': { enabled: true, initialMs: 900_000, incrementMs: 10_000 },
  UNLIMITED: { enabled: false, initialMs: 0, incrementMs: 0 },
});

export const BOSS_RUSH_LADDER = Object.freeze([
  { stage: 1, botId: 'BEGINNER_800', name: 'Lucas "Calouro"', elo: 800, rewardCoins: 40 },
  { stage: 2, botId: 'CASUAL_1200', name: 'Marina "Tática"', elo: 1200, rewardCoins: 75 },
  { stage: 3, botId: 'CLUB_1600', name: 'Rafael "Clube"', elo: 1600, rewardCoins: 120 },
  { stage: 4, botId: 'MASTER_2000', name: 'Helena "Mestra"', elo: 2000, rewardCoins: 200 },
  { stage: 5, botId: 'GRANDMASTER_2400', name: 'Vektor "Grão-Mestre"', elo: 2400, rewardCoins: 350 },
]);

const activeGames = new Map();
const bossRushRuns = new Map();

function makeError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export function sendSseEvent(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // ignore closed stream
  }
}

export function parseTimeControl(tc = '10+5') {
  const key = String(tc || '10+5').toUpperCase();
  if (TIME_CONTROLS[key]) return { key, ...TIME_CONTROLS[key] };
  const m = key.match(/^(\d+)\+(\d+)$/);
  if (m) {
    const mins = Math.max(1, Math.min(60, Number(m[1])));
    const inc = Math.max(0, Math.min(60, Number(m[2])));
    return { key: `${mins}+${inc}`, enabled: true, initialMs: mins * 60_000, incrementMs: inc * 1_000 };
  }
  return { key: '10+5', ...TIME_CONTROLS['10+5'] };
}

function broadcastGame(game, event, payload) {
  for (const res of game.streams) {
    sendSseEvent(res, event, payload);
  }
}

function computeCoachSummary(game) {
  const playerMoves = game.moveAnalyses.filter((a) => a.color === game.playerColor);
  if (playerMoves.length === 0) {
    return { accuracyPct: 100, avgLoss: 0 };
  }
  const avgLoss = playerMoves.reduce((sum, a) => sum + (a.cpLoss || 0), 0) / playerMoves.length;
  // Smooth accuracy curve from average centipawn loss
  const accuracy = Math.max(0, Math.min(100, 100 * Math.exp(-0.0045 * avgLoss)));
  return {
    accuracyPct: Number(accuracy.toFixed(1)),
    avgLoss: Number(avgLoss.toFixed(1)),
  };
}

function toResultString(winner) {
  if (winner === 'w') return '1-0';
  if (winner === 'b') return '0-1';
  return '1/2-1/2';
}

function syncGameClock(game) {
  if (!game.clocks.enabled || game.state.status !== 'IN_PROGRESS') return false;
  const now = Date.now();
  const elapsed = now - game.clocks.lastTickAt;
  game.clocks.lastTickAt = now;

  // Clock begins running after first move or immediately when active
  if (game.state.ply === 0) return false;

  if (game.state.turn === 'w') {
    game.clocks.wMs = Math.max(0, game.clocks.wMs - elapsed);
    if (game.clocks.wMs === 0) {
      finalizeGame(game, { winner: 'b', termination: 'TIMEOUT' });
      return true;
    }
  } else {
    game.clocks.bMs = Math.max(0, game.clocks.bMs - elapsed);
    if (game.clocks.bMs === 0) {
      finalizeGame(game, { winner: 'w', termination: 'TIMEOUT' });
      return true;
    }
  }
  return false;
}

function cleanupGameTimers(game) {
  if (game.clockInterval) {
    clearInterval(game.clockInterval);
    game.clockInterval = null;
  }
}

function finalizeGame(game, { winner, termination }) {
  if (game.finalized) return game.summary;
  game.finalized = true;
  cleanupGameTimers(game);

  if (game.state.status !== 'FINISHED') {
    game.state = {
      ...game.state,
      status: 'FINISHED',
      winner,
      termination,
      legalMoves: [],
    };
  }

  game.clocks.active = null;
  const result = toResultString(game.state.winner);
  const { accuracyPct, avgLoss } = computeCoachSummary(game);
  const playerWon =
    (game.state.winner === 'w' && game.playerColor === 'w') ||
    (game.state.winner === 'b' && game.playerColor === 'b');
  const isDraw = game.state.winner === 'DRAW';

  const dbOutcome = recordGameResult({
    id: game.gameId,
    mode: game.mode,
    variant: game.variant,
    playerColor: game.playerColor,
    opponentName: game.bot.name,
    opponentElo: game.bot.elo,
    timeControl: game.timeControl,
    result,
    termination: game.state.termination || termination,
    accuracyPct,
    avgLoss,
    movesJson: JSON.stringify(game.state.history),
    finalStateJson: JSON.stringify(game.state),
    isRated: game.mode === 'QUICK_MATCH' || game.mode === 'BOSS_RUSH' || game.mode === 'TOURNAMENT',
    coachActive: game.coach.enabled || game.usedCoachHint,
  });

  // Update Boss Rush run progression
  let bossRushSummary = null;
  if (game.mode === 'BOSS_RUSH' && game.bossRushRun) {
    const run = game.bossRushRun;
    const stageInfo = BOSS_RUSH_LADDER[run.stage - 1];
    if (playerWon) {
      const reward = stageInfo.rewardCoins;
      run.accumulatedCoins += reward;
      awardBossRushReward(run.stage, reward, stageInfo.name, game.gameId);
      run.lastStageOutcome = 'WON';
      if (run.stage < run.totalStages) {
        run.stage += 1;
        run.canAdvance = true;
      } else {
        run.completed = true;
        run.canAdvance = false;
      }
    } else if (isDraw) {
      run.lastStageOutcome = 'DRAW';
      run.canAdvance = true; // Replay same stage without losing a life
    } else {
      run.lives -= 1;
      run.lastStageOutcome = 'LOST';
      run.canAdvance = run.lives > 0;
      if (run.lives <= 0) {
        run.failed = true;
      }
    }
    bossRushSummary = { ...run };
  }

  // Notify tournament manager if this is a tournament game
  if (typeof game.onFinish === 'function') {
    try {
      game.onFinish({
        gameId: game.gameId,
        result,
        winner: game.state.winner,
        termination: game.state.termination,
      });
    } catch {
      // ignore callback failure
    }
  }

  const summary = {
    gameId: game.gameId,
    result,
    winner: game.state.winner,
    termination: game.state.termination,
    eloDelta: dbOutcome.eloDelta,
    coinsReward: dbOutcome.coinsEarned,
    xpReward: dbOutcome.xpEarned,
    accuracyPct,
    avgLoss,
    profile: dbOutcome.profile,
    bossRush: bossRushSummary,
    state: game.state,
  };

  game.summary = summary;
  broadcastGame(game, 'game_over', summary);
  return summary;
}

function buildGameSnapshot(game) {
  return {
    gameId: game.gameId,
    mode: game.mode,
    variant: game.variant,
    playerColor: game.playerColor,
    bot: game.bot,
    clocks: {
      wMs: Math.round(game.clocks.wMs),
      bMs: Math.round(game.clocks.bMs),
      incMs: game.clocks.incMs,
      enabled: game.clocks.enabled,
      active: game.state.status === 'IN_PROGRESS' ? game.state.turn : null,
    },
    state: game.state,
    coach: {
      enabled: game.coach.enabled,
      evalCp: game.coach.evalCp,
      winPct: game.coach.winPct,
      arrows: game.coach.arrows,
      lastAnalysis: game.coach.lastAnalysis,
    },
    botReaction: game.botReaction,
    bossRush: game.bossRushRun ? { ...game.bossRushRun } : undefined,
    tournamentId: game.tournamentId || undefined,
    summary: game.summary || undefined,
  };
}

async function executeBotTurn(game) {
  if (game.state.status !== 'IN_PROGRESS') return null;
  if (game.state.turn === game.playerColor) return null;

  const botStart = Date.now();
  const prevScore = game.lastEvalCp || 0;
  const result = await findBestMove(game.state, {
    botId: game.bot.id,
    personality: game.bot,
  });

  if (!result || !result.move) {
    finalizeGame(game, { winner: game.playerColor, termination: 'NO_LEGAL_MOVES' });
    return null;
  }

  const elapsed = Date.now() - botStart;
  const botColor = game.state.turn;
  if (game.clocks.enabled && game.state.ply > 0) {
    if (botColor === 'w') {
      game.clocks.wMs = Math.max(0, game.clocks.wMs - Math.min(elapsed, 1500) + game.clocks.incMs);
    } else {
      game.clocks.bMs = Math.max(0, game.clocks.bMs - Math.min(elapsed, 1500) + game.clocks.incMs);
    }
    game.clocks.lastTickAt = Date.now();
  }

  game.state = applyMove(game.state, result.move);
  const botScoreWhite = botColor === 'w' ? (result.score || 0) : -(result.score || 0);
  const deltaEval = botColor === 'w' ? botScoreWhite - prevScore : prevScore - botScoreWhite;
  game.lastEvalCp = botScoreWhite;
  game.coach.evalCp = botScoreWhite;
  game.coach.winPct = cpToWinPercent(botScoreWhite);

  let reactionEvent = 'MOVE';
  if (game.state.status === 'FINISHED') {
    reactionEvent = game.state.winner === botColor ? 'BOT_WIN' : 'BOT_LOSS';
  }
  game.botReaction = await getBotReaction(game.bot, {
    event: reactionEvent,
    move: result.move,
    deltaEval,
  });

  const botMovePayload = {
    move: result.move,
    state: game.state,
    botReaction: game.botReaction,
    clocks: {
      wMs: Math.round(game.clocks.wMs),
      bMs: Math.round(game.clocks.bMs),
      incMs: game.clocks.incMs,
      active: game.state.status === 'IN_PROGRESS' ? game.state.turn : null,
    },
    coach: {
      enabled: game.coach.enabled,
      evalCp: game.coach.evalCp,
      winPct: game.coach.winPct,
      arrows: game.coach.arrows,
    },
  };

  broadcastGame(game, 'bot_move', botMovePayload);

  if (game.state.status === 'FINISHED') {
    finalizeGame(game, {
      winner: game.state.winner,
      termination: game.state.termination,
    });
  }

  return botMovePayload;
}

export async function startGame(body = {}) {
  const mode = String(body.mode || 'QUICK_MATCH').toUpperCase();

  // Redirect PUZZLE_TRAINER cleanly per ARCHITECTURE.md
  if (mode === 'PUZZLE_TRAINER') {
    const puzzleData = await getNextPuzzle({
      puzzleId: body.puzzleId || null,
      theme: body.theme || 'ALL',
      variant: body.variant || 'BRAZILIAN',
    });
    return {
      sessionType: 'PUZZLE',
      ...puzzleData,
    };
  }

  const allowedModes = new Set(['QUICK_MATCH', 'COACH_MODE', 'BOSS_RUSH', 'TOURNAMENT']);
  if (!allowedModes.has(mode)) {
    throw makeError(400, 'INVALID_MODE', `Modo de jogo inválido: ${mode}`);
  }

  const variant = normalizeVariant(body.variant || 'BRAZILIAN');
  const tc = parseTimeControl(body.timeControl || '10+5');

  let playerColor = String(body.color || 'w').toLowerCase();
  if (playerColor === 'random') {
    playerColor = Math.random() < 0.5 ? 'w' : 'b';
  }
  if (playerColor !== 'w' && playerColor !== 'b') {
    throw makeError(400, 'INVALID_COLOR', "Cor inválida. Escolha 'w', 'b' ou 'random'.");
  }

  let bossRushRun = null;
  let botId = body.botId || 'CLUB_1600';

  if (mode === 'BOSS_RUSH') {
    if (body.bossRushId && bossRushRuns.has(body.bossRushId)) {
      bossRushRun = bossRushRuns.get(body.bossRushId);
      if (bossRushRun.failed || bossRushRun.completed) {
        throw makeError(400, 'BOSS_RUSH_ENDED', 'Esta corrida de Boss Rush já foi encerrada.');
      }
    } else {
      const stage = Math.max(1, Math.min(5, Number(body.bossStage) || 1));
      bossRushRun = {
        runId: `br_${crypto.randomBytes(5).toString('hex')}`,
        stage,
        totalStages: BOSS_RUSH_LADDER.length,
        lives: 2,
        maxLives: 2,
        accumulatedCoins: 0,
        completed: false,
        failed: false,
        canAdvance: false,
        ladder: BOSS_RUSH_LADDER,
      };
      bossRushRuns.set(bossRushRun.runId, bossRushRun);
    }
    const stageEntry = BOSS_RUSH_LADDER[bossRushRun.stage - 1];
    botId = stageEntry.botId;
  }

  const personality = await getPersonality(botId);
  const bot = {
    id: personality.id || botId,
    name: body.botNameOverride || personality.name,
    elo: body.botEloOverride || personality.elo,
    depth: personality.depth,
    timeBudgetMs: personality.timeBudgetMs,
    noiseCp: personality.noiseCp,
  };

  const gameId = `chk_${crypto.randomBytes(6).toString('hex')}`;
  const initialState = createInitialState(variant);
  const coachEnabled = mode === 'COACH_MODE' || Boolean(body.coachEnabled);
  const initialReaction = await getBotReaction(bot, { event: 'GAME_START' });

  const game = {
    gameId,
    mode,
    variant,
    playerColor,
    bot,
    timeControl: tc.key,
    clocks: {
      enabled: tc.enabled,
      wMs: tc.initialMs,
      bMs: tc.initialMs,
      incMs: tc.incrementMs,
      lastTickAt: Date.now(),
      active: 'w',
    },
    state: initialState,
    coach: {
      enabled: coachEnabled,
      evalCp: 0,
      winPct: 50.0,
      arrows: [],
      lastAnalysis: null,
    },
    usedCoachHint: coachEnabled,
    lastEvalCp: 0,
    moveAnalyses: [],
    botReaction: initialReaction,
    bossRushRun,
    tournamentId: body.tournamentId || null,
    onFinish: body.onFinish || null,
    streams: new Set(),
    clockInterval: null,
    finalized: false,
    summary: null,
  };

  activeGames.set(gameId, game);

  // If player chose Black, bot makes the opening move immediately
  if (playerColor === 'b') {
    await executeBotTurn(game);
  }

  return buildGameSnapshot(game);
}

export function getGameState(gameId) {
  const game = activeGames.get(gameId);
  if (!game) {
    throw makeError(404, 'GAME_NOT_FOUND', 'Partida não encontrada.');
  }
  syncGameClock(game);
  return buildGameSnapshot(game);
}

export function attachGameStream(gameId, res) {
  const game = activeGames.get(gameId);
  if (!game) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: { code: 'GAME_NOT_FOUND', message: 'Partida não encontrada.' } }));
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  game.streams.add(res);
  sendSseEvent(res, 'snapshot', buildGameSnapshot(game));

  if (!game.clockInterval && game.state.status === 'IN_PROGRESS') {
    game.clockInterval = setInterval(() => {
      if (game.state.status !== 'IN_PROGRESS' || game.streams.size === 0) return;
      const timedOut = syncGameClock(game);
      if (!timedOut) {
        broadcastGame(game, 'clock', {
          wMs: Math.round(game.clocks.wMs),
          bMs: Math.round(game.clocks.bMs),
          active: game.state.turn,
        });
      }
    }, 5000);
    game.clockInterval.unref();
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15_000);
  heartbeat.unref();

  res.on('close', () => {
    clearInterval(heartbeat);
    game.streams.delete(res);
    if (game.streams.size === 0 && game.clockInterval) {
      clearInterval(game.clockInterval);
      game.clockInterval = null;
    }
  });
}

export async function makePlayerMove(gameId, body = {}) {
  const game = activeGames.get(gameId);
  if (!game) {
    throw makeError(404, 'GAME_NOT_FOUND', 'Partida não encontrada.');
  }
  if (game.state.status !== 'IN_PROGRESS') {
    throw makeError(400, 'GAME_FINISHED', 'A partida já foi encerrada.');
  }
  if (game.state.turn !== game.playerColor) {
    throw makeError(400, 'NOT_YOUR_TURN', 'Aguarde o lance do oponente.');
  }

  const timedOut = syncGameClock(game);
  if (timedOut) {
    return {
      gameOver: true,
      summary: game.summary,
      state: game.state,
    };
  }

  const prevState = game.state;
  const moveInput = body.notation ? body.notation : { from: body.from, to: body.to, path: body.path };
  const nextState = applyMove(prevState, moveInput);
  const moveApplied = nextState.lastMove;

  if (game.clocks.enabled) {
    if (game.playerColor === 'w') {
      game.clocks.wMs += game.clocks.incMs;
    } else {
      game.clocks.bMs += game.clocks.incMs;
    }
    game.clocks.lastTickAt = Date.now();
  }

  game.state = nextState;

  let coachAnalysis = null;
  if (game.coach.enabled || body.analyze) {
    coachAnalysis = await analyzeMove(prevState, moveApplied, nextState);
    game.moveAnalyses.push({ color: game.playerColor, ...coachAnalysis });
    game.coach.evalCp = coachAnalysis.evalCp;
    game.coach.winPct = coachAnalysis.winPct;
    game.coach.arrows = coachAnalysis.arrows || [];
    game.coach.lastAnalysis = coachAnalysis;
    game.lastEvalCp = coachAnalysis.evalCp;
  }

  broadcastGame(game, 'state', {
    moveApplied,
    state: game.state,
    clocks: {
      wMs: Math.round(game.clocks.wMs),
      bMs: Math.round(game.clocks.bMs),
      incMs: game.clocks.incMs,
      active: game.state.status === 'IN_PROGRESS' ? game.state.turn : null,
    },
  });

  if (coachAnalysis) {
    broadcastGame(game, 'coach', coachAnalysis);
  }

  if (game.state.status === 'FINISHED') {
    const summary = finalizeGame(game, {
      winner: game.state.winner,
      termination: game.state.termination,
    });
    return {
      moveApplied,
      state: game.state,
      coach: coachAnalysis,
      botMove: null,
      botReaction: null,
      gameOver: true,
      summary,
    };
  }

  const botResult = await executeBotTurn(game);

  return {
    moveApplied,
    state: game.state,
    coach: coachAnalysis,
    botMove: botResult ? botResult.move : null,
    botReaction: botResult ? botResult.botReaction : game.botReaction,
    clocks: {
      wMs: Math.round(game.clocks.wMs),
      bMs: Math.round(game.clocks.bMs),
      incMs: game.clocks.incMs,
      active: game.state.status === 'IN_PROGRESS' ? game.state.turn : null,
    },
    gameOver: game.state.status === 'FINISHED',
    summary: game.summary || undefined,
  };
}

export async function getGameHint(gameId) {
  const game = activeGames.get(gameId);
  if (!game) {
    throw makeError(404, 'GAME_NOT_FOUND', 'Partida não encontrada.');
  }
  if (game.state.status !== 'IN_PROGRESS') {
    throw makeError(400, 'GAME_FINISHED', 'A partida já foi encerrada.');
  }

  game.usedCoachHint = true;
  const hint = await getHint(game.state);
  game.coach.evalCp = hint.evalCp;
  game.coach.winPct = hint.winPct;
  game.coach.arrows = hint.arrows || [];
  return hint;
}

export function toggleCoach(gameId, enabled) {
  const game = activeGames.get(gameId);
  if (!game) {
    throw makeError(404, 'GAME_NOT_FOUND', 'Partida não encontrada.');
  }
  game.coach.enabled = enabled !== undefined ? Boolean(enabled) : !game.coach.enabled;
  if (game.coach.enabled) game.usedCoachHint = true;
  return {
    gameId: game.gameId,
    coachEnabled: game.coach.enabled,
  };
}

export function resignGame(gameId) {
  const game = activeGames.get(gameId);
  if (!game) {
    throw makeError(404, 'GAME_NOT_FOUND', 'Partida não encontrada.');
  }
  if (game.state.status !== 'IN_PROGRESS') {
    throw makeError(400, 'GAME_FINISHED', 'A partida já foi encerrada.');
  }

  const winner = game.playerColor === 'w' ? 'b' : 'w';
  const summary = finalizeGame(game, { winner, termination: 'RESIGNATION' });
  return {
    result: summary.result,
    termination: 'RESIGNATION',
    eloDelta: summary.eloDelta,
    coinsReward: summary.coinsReward,
    xpReward: summary.xpReward,
    bossRush: summary.bossRush,
    state: game.state,
  };
}

export function handleDrawAction(gameId, action = 'OFFER') {
  const game = activeGames.get(gameId);
  if (!game) {
    throw makeError(404, 'GAME_NOT_FOUND', 'Partida não encontrada.');
  }
  if (game.state.status !== 'IN_PROGRESS') {
    throw makeError(400, 'GAME_FINISHED', 'A partida já foi encerrada.');
  }

  // Bot accepts draw if position is near equal or bot is behind
  const evalFromBot = game.playerColor === 'w' ? -game.lastEvalCp : game.lastEvalCp;
  if (String(action).toUpperCase() === 'ACCEPT' || evalFromBot <= 40) {
    const summary = finalizeGame(game, { winner: 'DRAW', termination: 'AGREEMENT' });
    return {
      accepted: true,
      result: summary.result,
      termination: 'AGREEMENT',
      summary,
    };
  }

  return {
    accepted: false,
    message: `${game.bot.name} recusou a proposta de empate e quer continuar jogando.`,
  };
}

export async function advanceBossRushStage(bossRushId, body = {}) {
  const run = bossRushRuns.get(bossRushId);
  if (!run) {
    throw makeError(404, 'BOSS_RUSH_NOT_FOUND', 'Corrida Boss Rush não encontrada.');
  }
  if (run.failed || run.completed || !run.canAdvance) {
    throw makeError(400, 'BOSS_RUSH_CANNOT_ADVANCE', 'Não é possível avançar para o próximo estágio.');
  }
  run.canAdvance = false;
  return startGame({
    mode: 'BOSS_RUSH',
    bossRushId,
    variant: body.variant || 'BRAZILIAN',
    color: body.color || 'w',
    timeControl: body.timeControl || '10+5',
  });
}
