import crypto from 'node:crypto';
import {
  START_FEN, TYPE_TO_CHAR, PIECE_VALUES,
  sqToAlgebraic,
} from '../engine/constants.js';
import { parseFen, exportFen, generateChess960Fen } from '../engine/fen.js';
import { generateLegalMoves, isInCheck } from '../engine/movegen.js';
import { getGameStatus, buildLegalMovesMap, isThreefoldRepetition, isFiftyMoveDraw } from '../engine/rules.js';
import { findLegalMove, moveToSan, moveToUci, uciToMove, exportPgn } from '../engine/pgn.js';
import {
  getProfile, recordGameResult, recordPuzzleAttempt, getPuzzleStats, addCoinsTransaction,
} from './profileStore.js';
import {
  getPersonality, findAiMove, analyzePlayerMove, getCoachHint, cpToWinPercent,
  getOpeningsCatalog, getOpeningById, getPuzzlesCatalog,
} from './aiBridge.js';

export const TIME_CONTROLS = {
  BULLET_1_0: { enabled: true, initialMs: 60_000, incrementMs: 0 },
  BLITZ_3_2: { enabled: true, initialMs: 180_000, incrementMs: 2_000 },
  RAPID_10_0: { enabled: true, initialMs: 600_000, incrementMs: 0 },
  UNLIMITED: { enabled: false, initialMs: 0, incrementMs: 0 },
};

const activeGames = new Map();
let lastActiveGameId = null;
const openingSessions = new Map();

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

function computeCaptured(history) {
  const byWhite = [];
  const byBlack = [];
  let materialDiff = 0;

  for (const h of history) {
    if (h.capturedChar) {
      const val = PIECE_VALUES[h.capturedType] || 0;
      if (h.moverColor === 'w') {
        byWhite.push(h.capturedChar);
        materialDiff += val;
      } else {
        byBlack.push(h.capturedChar);
        materialDiff -= val;
      }
    }
  }
  return { byWhite, byBlack, materialDiff };
}

function computePlayerCoachMetrics(history, playerColor) {
  const playerMoves = history.filter((h) => h.moverColor === playerColor && typeof h.winLoss === 'number');
  if (playerMoves.length === 0) {
    return { playerAccuracyPct: 100, playerAcpl: 0 };
  }
  const avgWinLoss = playerMoves.reduce((acc, m) => acc + Math.max(0, m.winLoss), 0) / playerMoves.length;
  const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * avgWinLoss) - 3.1669));
  const avgCpLoss = playerMoves.reduce((acc, m) => acc + Math.max(0, m.cpLoss || 0), 0) / playerMoves.length;
  return {
    playerAccuracyPct: Number(accuracy.toFixed(1)),
    playerAcpl: Number(avgCpLoss.toFixed(1)),
  };
}

export function buildChessState(game) {
  const board = game.board;
  const fen = exportFen(board);
  const legal = game.status === 'ACTIVE' ? generateLegalMoves(board) : [];
  const inCheck = isInCheck(board, board.turn);
  const checkedKingSquare = inCheck ? sqToAlgebraic(board.kingSq[board.turn]) : null;
  const { playerAccuracyPct, playerAcpl } = computePlayerCoachMetrics(game.history, game.playerColor);

  return {
    gameId: game.id,
    mode: game.mode,
    variant: game.variant || 'STANDARD',
    status: game.status,
    fen,
    turn: board.turn,
    playerColor: game.playerColor,
    ply: game.history.length,
    moveNumber: board.fullmoveNumber,
    inCheck,
    checkedKingSquare,
    players: game.players,
    botReaction: game.botReaction || null,
    clock: {
      enabled: game.clock.enabled,
      timeControl: game.clock.timeControl,
      incrementMs: game.clock.incrementMs,
      wMs: Math.max(0, Math.round(game.clock.wMs)),
      bMs: Math.max(0, Math.round(game.clock.bMs)),
      lastTickAt: game.clock.lastTickAt,
    },
    lastMove: game.lastMove,
    legalMoves: game.status === 'ACTIVE' ? buildLegalMovesMap(legal) : {},
    captured: computeCaptured(game.history),
    history: game.history.map((h) => ({
      ply: h.ply,
      san: h.san,
      uci: h.uci,
      fen: h.fen,
      ...(h.evalCp !== undefined ? { evalCp: h.evalCp } : {}),
      ...(h.classification ? { classification: h.classification } : {}),
    })),
    coach: {
      enabled: game.coach.enabled,
      evalCp: game.coach.evalCp,
      mateIn: game.coach.mateIn,
      winPctWhite: game.coach.winPctWhite,
      lastMoveFeedback: game.coach.lastMoveFeedback,
      playerAccuracyPct,
      playerAcpl,
    },
    result: game.result,
  };
}

function broadcast(game, event, payload) {
  for (const res of game.streams) {
    sendSseEvent(res, event, payload);
  }
}

function syncClock(game) {
  if (!game.clock.enabled || game.status !== 'ACTIVE') return false;
  const now = Date.now();
  const elapsed = now - game.clock.lastTickAt;
  game.clock.lastTickAt = now;
  if (game.history.length === 0) return false; // clock starts after white's 1st move or immediately? Standard: after 1st move or immediate

  if (game.board.turn === 'w') {
    game.clock.wMs -= elapsed;
    if (game.clock.wMs <= 0) {
      game.clock.wMs = 0;
      finalizeGame(game, {
        status: 'TIMEOUT',
        winner: 'b',
        score: '0-1',
        reason: 'Tempo esgotado (Brancas)',
      });
      return true;
    }
  } else {
    game.clock.bMs -= elapsed;
    if (game.clock.bMs <= 0) {
      game.clock.bMs = 0;
      finalizeGame(game, {
        status: 'TIMEOUT',
        winner: 'w',
        score: '1-0',
        reason: 'Tempo esgotado (Pretas)',
      });
      return true;
    }
  }
  return false;
}

function stopTimers(game) {
  if (game.clockInterval) {
    clearInterval(game.clockInterval);
    game.clockInterval = null;
  }
  if (game.botTimer) {
    clearTimeout(game.botTimer);
    game.botTimer = null;
  }
}

function finalizeGame(game, { status, winner, score, reason }) {
  if (game.status !== 'ACTIVE') return;
  game.status = status;
  stopTimers(game);

  const { playerAccuracyPct, playerAcpl } = computePlayerCoachMetrics(game.history, game.playerColor);
  const pgn = exportPgn({
    tags: {
      Event: game.mode === 'TOURNAMENT' ? 'Royal Chess Arena Tournament' : 'Royal Chess Arena',
      White: game.players.w.name,
      Black: game.players.b.name,
      WhiteElo: String(game.players.w.elo),
      BlackElo: String(game.players.b.elo),
      Result: score,
      TimeControl: game.clock.timeControl,
    },
    sanMoves: game.history.map((h) => h.san),
    result: score,
  });

  const opponentColor = game.playerColor === 'w' ? 'b' : 'w';
  const opponent = game.players[opponentColor];

  let rewards = { eloDelta: 0, xpEarned: 0, coinsEarned: 0 };
  if (game.persistResult !== false) {
    rewards = recordGameResult({
      id: game.id,
      mode: game.mode,
      playerColor: game.playerColor,
      opponentName: opponent.name,
      opponentElo: opponent.elo,
      timeControl: game.clock.timeControl,
      result: score,
      termination: reason || status,
      accuracyPct: playerAccuracyPct,
      acpl: playerAcpl,
      pgn,
      finalFen: exportFen(game.board),
      movesJson: game.history,
      isRated: game.mode === 'QUICK_MATCH' || game.mode === 'COACH_MODE' || game.mode === 'TOURNAMENT',
    });
  }

  game.result = {
    winner,
    score,
    reason,
    ...rewards,
  };

  const state = buildChessState(game);
  broadcast(game, 'gameover', { state });
  broadcast(game, 'state', { state });

  if (typeof game.onGameEnd === 'function') {
    try {
      game.onGameEnd(game, state);
    } catch {
      // ignore callback error
    }
  }
}

function executeMoveOnGame(game, moveObj, legalMoves) {
  const fenBefore = exportFen(game.board);
  const moverColor = game.board.turn;
  const san = moveToSan(game.board, moveObj, legalMoves);
  const uci = moveToUci(moveObj);

  if (game.clock.enabled && game.history.length > 0) {
    if (moverColor === 'w') game.clock.wMs += game.clock.incrementMs;
    else game.clock.bMs += game.clock.incrementMs;
  }
  game.clock.lastTickAt = Date.now();

  game.board.makeMove(moveObj);
  const fenAfter = exportFen(game.board);

  const normalizedFlag = moveObj.flags === 'double_push' ? 'normal' : moveObj.flags;
  game.lastMove = {
    from: sqToAlgebraic(moveObj.from),
    to: sqToAlgebraic(moveObj.to),
    san,
    piece: TYPE_TO_CHAR[moveObj.piece],
    ...(moveObj.captured ? { captured: TYPE_TO_CHAR[moveObj.captured] } : {}),
    ...(moveObj.promotion ? { promotion: TYPE_TO_CHAR[moveObj.promotion] } : {}),
    flags: normalizedFlag,
  };

  const historyEntry = {
    ply: game.history.length + 1,
    san,
    uci,
    fen: fenAfter,
    moverColor,
    capturedChar: moveObj.captured ? TYPE_TO_CHAR[moveObj.captured] : null,
    capturedType: moveObj.captured || 0,
  };
  game.history.push(historyEntry);

  const nextLegal = generateLegalMoves(game.board);
  const gameStatus = getGameStatus(game.board, nextLegal);

  const oppColor = game.playerColor === 'w' ? 'b' : 'w';
  if (game.players?.[oppColor]?.isBot) {
    const moverIsPlayer = moverColor === game.playerColor;
    const nowInCheck = isInCheck(game.board, game.board.turn);
    const capturedVal = moveObj.captured ? (PIECE_VALUES[moveObj.captured] || 0) : 0;

    if (gameStatus.status === 'CHECKMATE') {
      game.botReaction = gameStatus.winner === game.playerColor
        ? { text: 'Xeque-mate! Você me pegou dessa vez! 🏆', mood: 'defeated' }
        : { text: 'Xeque-mate! Boa partida! 👑', mood: 'victorious' };
    } else if (nowInCheck) {
      game.botReaction = moverIsPlayer
        ? { text: 'Xeque! Bela pressão no meu rei! 🛡️', mood: 'alert' }
        : { text: 'Xeque! Cuidado com o rei! ⚔️', mood: 'aggressive' };
    } else if (capturedVal >= 3) {
      game.botReaction = moverIsPlayer
        ? { text: 'Ai! Essa captura doeu! 😬', mood: 'surprised' }
        : { text: 'Obrigado pela peça! 😈', mood: 'smug' };
    } else if (moverIsPlayer) {
      game.botReaction = null;
    }
  }

  if (gameStatus.status !== 'ACTIVE') {
    finalizeGame(game, gameStatus);
  } else {
    broadcast(game, 'state', { state: buildChessState(game) });
  }

  return { fenBefore, fenAfter, uci, historyEntry };
}

function scheduleBotMove(game) {
  if (game.status !== 'ACTIVE') return;
  const botColor = game.playerColor === 'w' ? 'b' : 'w';
  if (game.board.turn !== botColor) return;

  const delayMs = 220;
  game.botTimer = setTimeout(async () => {
    game.botTimer = null;
    if (game.status !== 'ACTIVE' || game.board.turn !== botColor) return;

    try {
      const fen = exportFen(game.board);
      const aiRes = await findAiMove(fen, { botId: game.botId });
      if (game.status !== 'ACTIVE' || game.board.turn !== botColor) return;

      const legal = generateLegalMoves(game.board);
      const moveObj = aiRes ? uciToMove(game.board, aiRes.uci, legal) : legal[0];
      if (!moveObj) return;

      const { historyEntry } = executeMoveOnGame(game, moveObj, legal);
      if (aiRes && typeof aiRes.scoreCp === 'number') {
        const evalWhite = botColor === 'w' ? aiRes.scoreCp : -aiRes.scoreCp;
        historyEntry.evalCp = evalWhite;
        game.coach.evalCp = evalWhite;
        game.coach.mateIn = aiRes.mateIn ?? null;
        game.coach.winPctWhite = Number(cpToWinPercent(evalWhite).toFixed(1));
      }
    } catch {
      // Fallback if bot search fails
      if (game.status !== 'ACTIVE') return;
      const legal = generateLegalMoves(game.board);
      if (legal.length > 0) {
        executeMoveOnGame(game, legal[0], legal);
      }
    }
  }, delayMs);
}

export async function startGame({
  mode = 'QUICK_MATCH',
  variant = 'STANDARD',
  botId = 'CLUB_1200',
  color = 'w',
  timeControl = 'BLITZ_3_2',
  coachEnabled,
  tournamentId = null,
  onGameEnd = null,
} = {}) {
  const profile = getProfile();
  const bot = await getPersonality(botId);
  const chosenColor = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : (color === 'b' ? 'b' : 'w');
  const tc = TIME_CONTROLS[timeControl] || TIME_CONTROLS.BLITZ_3_2;
  const isCoach = typeof coachEnabled === 'boolean' ? coachEnabled : mode === 'COACH_MODE';
  const normalizedVariant = String(variant || 'STANDARD').toUpperCase() === 'CHESS960' ? 'CHESS960' : 'STANDARD';

  const gameId = crypto.randomUUID();
  const initialFen = normalizedVariant === 'CHESS960' ? generateChess960Fen() : START_FEN;
  const board = parseFen(initialFen);

  const players = {
    w: chosenColor === 'w'
      ? { name: profile.username, elo: profile.elo_rating, isBot: false, connected: true }
      : { name: bot.name, elo: bot.elo, isBot: true, connected: true },
    b: chosenColor === 'b'
      ? { name: profile.username, elo: profile.elo_rating, isBot: false, connected: true }
      : { name: bot.name, elo: bot.elo, isBot: true, connected: true },
  };

  const game = {
    id: gameId,
    mode,
    variant: normalizedVariant,
    botId: bot.id,
    tournamentId,
    onGameEnd,
    status: 'ACTIVE',
    board,
    playerColor: chosenColor,
    players,
    botReaction: null,
    clock: {
      enabled: tc.enabled,
      timeControl: TIME_CONTROLS[timeControl] ? timeControl : 'BLITZ_3_2',
      incrementMs: tc.incrementMs,
      wMs: tc.initialMs,
      bMs: tc.initialMs,
      lastTickAt: Date.now(),
    },
    lastMove: null,
    history: [],
    coach: {
      enabled: isCoach,
      evalCp: 0,
      mateIn: null,
      winPctWhite: 50,
      lastMoveFeedback: null,
    },
    result: null,
    streams: new Set(),
    clockInterval: null,
    botTimer: null,
    persistResult: true,
  };

  if (tc.enabled) {
    game.clockInterval = setInterval(() => {
      if (game.status !== 'ACTIVE') return;
      const timedOut = syncClock(game);
      if (!timedOut) {
        broadcast(game, 'clock', {
          wMs: Math.max(0, Math.round(game.clock.wMs)),
          bMs: Math.max(0, Math.round(game.clock.bMs)),
          turn: game.board.turn,
          lastTickAt: game.clock.lastTickAt,
        });
      }
    }, 1000);
  }

  activeGames.set(gameId, game);
  lastActiveGameId = gameId;

  if (chosenColor === 'b') {
    scheduleBotMove(game);
  }

  return { gameId, state: buildChessState(game) };
}

export function getGame(gameId) {
  const id = gameId || lastActiveGameId;
  const game = id ? activeGames.get(id) : null;
  if (!game) {
    throw makeError(404, 'GAME_NOT_FOUND', 'Partida não encontrada');
  }
  return game;
}

export function getGameState(gameId) {
  const game = getGame(gameId);
  syncClock(game);
  return { state: buildChessState(game) };
}

export function attachGameStream(gameId, res) {
  const game = getGame(gameId);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });

  game.streams.add(res);
  sendSseEvent(res, 'state', { state: buildChessState(game) });

  const pingTimer = setInterval(() => {
    sendSseEvent(res, 'ping', { ts: Date.now() });
  }, 15_000);

  res.on('close', () => {
    clearInterval(pingTimer);
    game.streams.delete(res);
  });
}

export async function makePlayerMove(gameId, { from, to, promotion }) {
  const game = getGame(gameId);
  if (game.status !== 'ACTIVE') {
    throw makeError(409, 'GAME_ENDED', 'A partida já foi encerrada');
  }
  if (game.board.turn !== game.playerColor) {
    throw makeError(409, 'NOT_YOUR_TURN', 'Não é a sua vez de jogar');
  }
  if (syncClock(game)) {
    return { state: buildChessState(game), botMoveScheduled: false };
  }

  const legal = generateLegalMoves(game.board);
  const moveObj = findLegalMove(game.board, { from, to, promotion }, legal);
  if (!moveObj) {
    throw makeError(400, 'ILLEGAL_MOVE', `Lance ilegal: ${from} -> ${to}`);
  }

  const { fenBefore, fenAfter, uci, historyEntry } = executeMoveOnGame(game, moveObj, legal);
  const botMoveScheduled = game.status === 'ACTIVE' && game.board.turn !== game.playerColor;

  if (game.coach.enabled) {
    analyzePlayerMove({
      fenBefore,
      moveUci: uci,
      fenAfter,
      ply: historyEntry.ply,
      playerColor: game.playerColor,
    }).then((feedback) => {
      if (!feedback) return;
      historyEntry.evalCp = feedback.evalCp;
      historyEntry.classification = feedback.classification;
      historyEntry.winLoss = feedback.winLoss;
      game.coach.evalCp = feedback.evalCp ?? game.coach.evalCp;
      game.coach.mateIn = feedback.mateIn ?? null;
      game.coach.winPctWhite = feedback.winPctWhite ?? Number(cpToWinPercent(game.coach.evalCp).toFixed(1));
      game.coach.lastMoveFeedback = {
        classification: feedback.classification,
        winLoss: feedback.winLoss,
        bestMove: feedback.bestMove,
        explanation: feedback.explanation,
        arrows: feedback.arrows || [],
      };
      if (feedback.classification === 'BRILLIANT') {
        game.botReaction = { text: 'Jogada brilhante! 👀🔥', mood: 'amazed' };
      } else if (feedback.classification === 'GREAT') {
        game.botReaction = { text: 'Ótimo lance! Você está jogando muito! 👏', mood: 'impressed' };
      } else if (feedback.classification === 'BLUNDER') {
        game.botReaction = { text: 'Ops, peça pendurada! 😈', mood: 'smug' };
      }
      const nextState = buildChessState(game);
      broadcast(game, 'coach', { coach: nextState.coach, botReaction: nextState.botReaction });
    }).catch(() => {});
  }

  if (botMoveScheduled) {
    scheduleBotMove(game);
  }

  return { state: buildChessState(game), botMoveScheduled };
}

export function resignGame(gameId) {
  const game = getGame(gameId);
  if (game.status !== 'ACTIVE') {
    throw makeError(409, 'GAME_ENDED', 'A partida já foi encerrada');
  }
  const winner = game.playerColor === 'w' ? 'b' : 'w';
  finalizeGame(game, {
    status: 'RESIGNED',
    winner,
    score: winner === 'w' ? '1-0' : '0-1',
    reason: 'Desistência do jogador',
  });
  return { state: buildChessState(game) };
}

export async function handleDrawAction(gameId, action) {
  const game = getGame(gameId);
  if (game.status !== 'ACTIVE') {
    throw makeError(409, 'GAME_ENDED', 'A partida já foi encerrada');
  }

  if (action === 'CLAIM') {
    if (isThreefoldRepetition(game.board)) {
      finalizeGame(game, {
        status: 'DRAW_REPETITION',
        winner: 'draw',
        score: '1/2-1/2',
        reason: 'Empate reivindicado por repetição tripla',
      });
      return { accepted: true, reason: 'Repetição tripla', state: buildChessState(game) };
    }
    if (isFiftyMoveDraw(game.board)) {
      finalizeGame(game, {
        status: 'DRAW_FIFTY_MOVES',
        winner: 'draw',
        score: '1/2-1/2',
        reason: 'Empate reivindicado pela regra dos 50 lances',
      });
      return { accepted: true, reason: 'Regra dos 50 lances', state: buildChessState(game) };
    }
    return {
      accepted: false,
      reason: 'Condições de empate FIDE (repetição tripla ou 50 lances) não atendidas.',
      state: buildChessState(game),
    };
  }

  // OFFER draw to bot
  if (game.history.length < 20) {
    return {
      accepted: false,
      reason: 'O oponente recusou o empate (partida muito no início).',
      state: buildChessState(game),
    };
  }
  const botColor = game.playerColor === 'w' ? 'b' : 'w';
  const botEvalFromWhite = game.coach.evalCp || 0;
  const botAdvantage = botColor === 'w' ? botEvalFromWhite : -botEvalFromWhite;
  if (botAdvantage <= 30) {
    finalizeGame(game, {
      status: 'DRAW_AGREED',
      winner: 'draw',
      score: '1/2-1/2',
      reason: 'Empate por comum acordo',
    });
    return { accepted: true, reason: 'O oponente aceitou a oferta de empate.', state: buildChessState(game) };
  }

  return {
    accepted: false,
    reason: 'O oponente recusou a oferta de empate.',
    state: buildChessState(game),
  };
}

export async function getGameHint(gameId) {
  const game = getGame(gameId);
  if (game.status !== 'ACTIVE') {
    throw makeError(409, 'GAME_ENDED', 'A partida já foi encerrada');
  }
  return getCoachHint(exportFen(game.board));
}

export function toggleCoach(gameId, enabled) {
  const game = getGame(gameId);
  game.coach.enabled = Boolean(enabled);
  const state = buildChessState(game);
  broadcast(game, 'state', { state });
  return { coachEnabled: game.coach.enabled, state };
}

// --- Opening Trainer ---

export async function listOpenings() {
  const list = await getOpeningsCatalog();
  return list.map((o) => ({
    id: o.id,
    eco: o.eco,
    name: o.name,
    color: o.color,
    difficulty: o.difficulty || 'INTERMEDIATE',
    description: o.description || '',
    movesCount: Array.isArray(o.moves) ? o.moves.length : 0,
  }));
}

export async function startOpeningSession({ openingId, color }) {
  const opening = await getOpeningById(openingId);
  if (!opening) {
    throw makeError(404, 'OPENING_NOT_FOUND', 'Abertura não encontrada');
  }
  const profile = getProfile();
  const playerColor = color || opening.color || 'w';
  const sessionId = crypto.randomUUID();
  const board = parseFen(START_FEN);

  const session = {
    id: sessionId,
    mode: 'OPENING_TRAINER',
    status: 'ACTIVE',
    opening,
    moveIndex: 0,
    board,
    playerColor,
    players: {
      w: playerColor === 'w'
        ? { name: profile.username, elo: profile.elo_rating, isBot: false, connected: true }
        : { name: 'Coach Teórico', elo: 2400, isBot: true, connected: true },
      b: playerColor === 'b'
        ? { name: profile.username, elo: profile.elo_rating, isBot: false, connected: true }
        : { name: 'Coach Teórico', elo: 2400, isBot: true, connected: true },
    },
    clock: { enabled: false, timeControl: 'UNLIMITED', incrementMs: 0, wMs: 0, bMs: 0, lastTickAt: Date.now() },
    lastMove: null,
    history: [],
    coach: { enabled: true, evalCp: 0, mateIn: null, winPctWhite: 50, lastMoveFeedback: null },
    result: null,
    streams: new Set(),
    persistResult: false,
  };

  // If player plays black and opening starts with white's first move, play white's move automatically
  if (playerColor === 'b' && opening.moves?.length > 0) {
    const firstUci = opening.moves[0];
    const legal = generateLegalMoves(board);
    const m = uciToMove(board, firstUci, legal);
    if (m) {
      executeMoveOnGame(session, m, legal);
      session.moveIndex = 1;
    }
  }

  openingSessions.set(sessionId, session);
  return { sessionId, opening, state: buildChessState(session) };
}

export function makeOpeningMove({ sessionId, from, to, promotion }) {
  const session = openingSessions.get(sessionId);
  if (!session) {
    throw makeError(404, 'SESSION_NOT_FOUND', 'Sessão de abertura não encontrada');
  }
  const legal = generateLegalMoves(session.board);
  const moveObj = findLegalMove(session.board, { from, to, promotion }, legal);
  if (!moveObj) {
    throw makeError(400, 'ILLEGAL_MOVE', 'Lance ilegal');
  }

  const playedUci = moveToUci(moveObj);
  const expectedUci = session.opening.moves[session.moveIndex];
  const expectedObj = expectedUci ? uciToMove(session.board, expectedUci, legal) : null;
  const expectedSan = expectedObj ? moveToSan(session.board, expectedObj, legal) : expectedUci;

  if (expectedUci && playedUci !== expectedUci) {
    return {
      inTheory: false,
      completed: false,
      expectedMove: expectedObj ? { from: sqToAlgebraic(expectedObj.from), to: sqToAlgebraic(expectedObj.to), san: expectedSan } : null,
      feedback: `Desvio da teoria! O lance teórico aqui é ${expectedSan}.`,
      state: buildChessState(session),
    };
  }

  executeMoveOnGame(session, moveObj, legal);
  session.moveIndex += 1;

  // Auto-play opponent's book reply if available
  if (session.moveIndex < session.opening.moves.length) {
    const replyUci = session.opening.moves[session.moveIndex];
    const replyLegal = generateLegalMoves(session.board);
    const replyObj = uciToMove(session.board, replyUci, replyLegal);
    if (replyObj) {
      executeMoveOnGame(session, replyObj, replyLegal);
      session.moveIndex += 1;
    }
  }

  const completed = session.moveIndex >= session.opening.moves.length;
  if (completed) {
    addCoinsTransaction('TRAINING_BONUS', 15, `Abertura concluída: ${session.opening.name}`, session.opening.id);
  }

  return {
    inTheory: true,
    completed,
    feedback: completed
      ? `Parabéns! Você completou a linha principal da ${session.opening.name} (+15 Arena Coins).`
      : 'Lance teórico correto! Continue seguindo a linha.',
    state: buildChessState(session),
  };
}

// --- Puzzle Trainer ---

export async function getNextPuzzle({ theme = 'ALL', ratingRange } = {}) {
  const catalog = await getPuzzlesCatalog();
  if (catalog.length === 0) {
    throw makeError(404, 'NO_PUZZLES', 'Nenhum puzzle disponível');
  }
  const profile = getProfile();
  let pool = theme && theme !== 'ALL' ? catalog.filter((p) => p.theme === theme) : catalog;
  if (pool.length === 0) pool = catalog;

  if (ratingRange) {
    const [minR, maxR] = String(ratingRange).split('-').map(Number);
    if (!Number.isNaN(minR) && !Number.isNaN(maxR)) {
      const filtered = pool.filter((p) => p.rating >= minR && p.rating <= maxR);
      if (filtered.length > 0) pool = filtered;
    }
  } else {
    // Prefer puzzles within ±400 of player's tactical rating
    const near = pool.filter((p) => Math.abs(p.rating - profile.tactical_rating) <= 400);
    if (near.length > 0) pool = near;
  }

  const p = pool[Math.floor(Math.random() * pool.length)];
  const board = parseFen(p.fen);
  return {
    puzzle: {
      id: p.id,
      theme: p.theme,
      rating: p.rating,
      title: p.title,
      fen: p.fen,
      sideToMove: board.turn,
      totalMoves: Math.ceil((p.solution?.length || 1) / 2),
      legalMoves: buildLegalMovesMap(generateLegalMoves(board)),
    },
  };
}

export async function attemptPuzzle(puzzleId, { from, to, promotion, moveIndex = 0, elapsedMs = 0, usedHint = false }) {
  const catalog = await getPuzzlesCatalog();
  const puzzle = catalog.find((p) => p.id === puzzleId);
  if (!puzzle) {
    throw makeError(404, 'PUZZLE_NOT_FOUND', 'Puzzle não encontrado');
  }

  // Advance board to moveIndex
  const board = parseFen(puzzle.fen);
  for (let i = 0; i < moveIndex; i++) {
    const uci = puzzle.solution[i];
    const m = uciToMove(board, uci);
    if (m) board.makeMove(m);
  }

  const legal = generateLegalMoves(board);
  const played = findLegalMove(board, { from, to, promotion }, legal);
  if (!played) {
    throw makeError(400, 'ILLEGAL_MOVE', 'Lance ilegal no puzzle');
  }

  const playedUci = moveToUci(played);
  const expectedUci = puzzle.solution[moveIndex];
  const isCorrect = playedUci === expectedUci;

  if (!isCorrect) {
    const stats = recordPuzzleAttempt({
      puzzleId: puzzle.id,
      theme: puzzle.theme,
      rating: puzzle.rating,
      solved: false,
      elapsedMs,
      usedHint,
    });
    return {
      correct: false,
      solved: false,
      failed: true,
      ratingDelta: stats.ratingDelta,
      coinsEarned: 0,
      explanation: puzzle.explanation || 'Esse não é o lance tático mais forte. Tente novamente!',
    };
  }

  board.makeMove(played);
  const nextIndex = moveIndex + 1;

  if (nextIndex >= puzzle.solution.length) {
    const stats = recordPuzzleAttempt({
      puzzleId: puzzle.id,
      theme: puzzle.theme,
      rating: puzzle.rating,
      solved: true,
      elapsedMs,
      usedHint,
    });
    return {
      correct: true,
      solved: true,
      failed: false,
      ratingDelta: stats.ratingDelta,
      coinsEarned: stats.coinsEarned,
      explanation: puzzle.explanation || 'Excelente! Você encontrou a sequência tática vencedora.',
    };
  }

  // Auto-reply with opponent's forced move
  const replyUci = puzzle.solution[nextIndex];
  const replyLegal = generateLegalMoves(board);
  const replyObj = uciToMove(board, replyUci, replyLegal);
  let autoReply = null;
  if (replyObj) {
    const replySan = moveToSan(board, replyObj, replyLegal);
    board.makeMove(replyObj);
    autoReply = {
      from: sqToAlgebraic(replyObj.from),
      to: sqToAlgebraic(replyObj.to),
      san: replySan,
      uci: replyUci,
      fen: exportFen(board),
      nextMoveIndex: nextIndex + 1,
      legalMoves: buildLegalMovesMap(generateLegalMoves(board)),
    };
  }

  return {
    correct: true,
    solved: false,
    failed: false,
    autoReply,
    explanation: 'Lance correto! Continue a combinação.',
  };
}

export async function getPuzzleHint(puzzleId, { moveIndex = 0 }) {
  const catalog = await getPuzzlesCatalog();
  const puzzle = catalog.find((p) => p.id === puzzleId);
  if (!puzzle) {
    throw makeError(404, 'PUZZLE_NOT_FOUND', 'Puzzle não encontrado');
  }
  const uci = puzzle.solution[moveIndex] || puzzle.solution[0];
  return {
    square: uci.slice(0, 2),
    hintText: `Observe a peça em ${uci.slice(0, 2)} — há um tema de ${puzzle.theme} disponível.`,
  };
}

export { getPuzzleStats };
