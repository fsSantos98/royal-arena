/**
 * Royal Checkers Arena — Profile, Arena Coins, Elo, XP & History Store
 */

import { getDb } from './db.js';

function makeError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export function nextLevelXp(level) {
  return Math.round(100 * level * 1.25);
}

export function calculateEloDelta(playerElo, opponentElo, score, gamesPlayed = 0) {
  const k = gamesPlayed < 30 ? 32 : 20;
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  return Math.round(k * (score - expected));
}

function formatProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    eloRating: row.elo_rating,
    tacticalRating: row.tactical_rating,
    arenaCoins: row.arena_coins,
    xp: row.xp,
    level: row.level,
    nextLevelXp: nextLevelXp(row.level),
    gamesPlayed: row.games_played,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    puzzlesSolved: row.puzzles_solved,
    bossRushBest: row.boss_rush_best,
    avgAccuracy: Number((row.avg_accuracy || 0).toFixed(1)),
    preferredVariant: row.preferred_variant,
    updatedAt: row.updated_at,
  };
}

function formatTransaction(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    amount: row.amount,
    balanceAfter: row.balance_after,
    description: row.description,
    refId: row.ref_id,
    createdAt: row.created_at,
  };
}

export function getProfile() {
  const db = getDb();
  const row = db.prepare('SELECT * FROM arena_checkers_profile WHERE id = 1').get();
  return formatProfile(row);
}

export function getRecentTransactions(limit = 20) {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM arena_checkers_transactions ORDER BY id DESC LIMIT ?')
    .all(limit);
  return rows.map(formatTransaction);
}

export function updateProfile({ username, preferredVariant } = {}) {
  const db = getDb();
  const current = getProfile();

  let nextName = current.username;
  if (username !== undefined) {
    const clean = String(username || '').trim().slice(0, 24);
    if (!clean) {
      throw makeError(400, 'INVALID_USERNAME', 'Nome de usuário inválido.');
    }
    nextName = clean;
  }

  let nextVariant = current.preferredVariant;
  if (preferredVariant !== undefined) {
    const v = String(preferredVariant).toUpperCase();
    if (v !== 'BRAZILIAN' && v !== 'CLASSIC') {
      throw makeError(400, 'INVALID_VARIANT', 'Variante preferida deve ser BRAZILIAN ou CLASSIC.');
    }
    nextVariant = v;
  }

  db.prepare(
    "UPDATE arena_checkers_profile SET username = ?, preferred_variant = ?, updated_at = datetime('now') WHERE id = 1"
  ).run(nextName, nextVariant);

  return getProfile();
}

export function addCoinsTransaction(type, amount, description, refId = null) {
  const db = getDb();
  const row = db.prepare('SELECT arena_coins FROM arena_checkers_profile WHERE id = 1').get();
  const newBalance = row.arena_coins + amount;
  if (newBalance < 0) {
    throw makeError(400, 'INSUFFICIENT_COINS', 'Saldo insuficiente de Arena Coins.');
  }

  db.prepare("UPDATE arena_checkers_profile SET arena_coins = ?, updated_at = datetime('now') WHERE id = 1").run(
    newBalance
  );

  const info = db
    .prepare(
      'INSERT INTO arena_checkers_transactions (type, amount, balance_after, description, ref_id) VALUES (?, ?, ?, ?, ?)'
    )
    .run(type, amount, newBalance, description, refId);

  const txRow = db.prepare('SELECT * FROM arena_checkers_transactions WHERE id = ?').get(info.lastInsertRowid);
  const profile = getProfile();
  return {
    arenaCoins: profile.arenaCoins,
    profile,
    transaction: formatTransaction(txRow),
  };
}

export function topupCoins(amount = 500) {
  const num = Number(amount);
  if (!Number.isInteger(num) || num < 100 || num > 10000) {
    throw makeError(
      400,
      'INVALID_TOPUP_AMOUNT',
      'O valor de recarga deve ser um número inteiro entre 100 e 10000 Arena Coins.'
    );
  }
  return addCoinsTransaction('TOPUP', num, `Recarga de carteira (+${num} Arena Coins)`);
}

function applyXpAndLevel(xpToAdd) {
  const db = getDb();
  const row = db.prepare('SELECT xp, level FROM arena_checkers_profile WHERE id = 1').get();
  let xp = row.xp + Math.max(0, Math.round(xpToAdd));
  let level = row.level;
  while (xp >= nextLevelXp(level)) {
    xp -= nextLevelXp(level);
    level += 1;
  }
  db.prepare("UPDATE arena_checkers_profile SET xp = ?, level = ?, updated_at = datetime('now') WHERE id = 1").run(
    xp,
    level
  );
  return { xp, level };
}

export function recordGameResult({
  id,
  mode,
  variant = 'BRAZILIAN',
  playerColor,
  opponentName,
  opponentElo,
  timeControl,
  result,
  termination,
  accuracyPct = 0,
  avgLoss = 0,
  movesJson = '[]',
  finalStateJson = '{}',
  isRated = true,
  coachActive = false,
}) {
  const db = getDb();
  const profile = getProfile();

  const playerScore =
    result === '1/2-1/2'
      ? 0.5
      : (result === '1-0' && playerColor === 'w') || (result === '0-1' && playerColor === 'b')
        ? 1
        : 0;

  const rated = isRated && !coachActive;
  const eloDelta = rated
    ? calculateEloDelta(profile.eloRating, opponentElo, playerScore, profile.gamesPlayed)
    : 0;
  const newElo = Math.max(400, profile.eloRating + eloDelta);

  const gamesPlayed = profile.gamesPlayed + 1;
  const wins = profile.wins + (playerScore === 1 ? 1 : 0);
  const losses = profile.losses + (playerScore === 0 ? 1 : 0);
  const draws = profile.draws + (playerScore === 0.5 ? 1 : 0);

  const newAvgAcc =
    accuracyPct > 0
      ? (profile.avgAccuracy * profile.gamesPlayed + accuracyPct) / gamesPlayed
      : profile.avgAccuracy;

  let xpEarned = playerScore === 1 ? 75 : playerScore === 0.5 ? 40 : 20;
  if (accuracyPct >= 85) xpEarned += 20;
  if (coachActive) xpEarned = Math.round(xpEarned * 0.5);

  let coinsEarned = 0;
  if (playerScore === 1) {
    // 30..120 Coins scaled by opponent Elo (800..2400)
    coinsEarned = Math.round(Math.min(120, Math.max(30, 30 + ((opponentElo - 800) / 1600) * 90)));
  } else if (playerScore === 0.5) {
    coinsEarned = 15;
  }

  db.prepare(
    `INSERT INTO arena_checkers_games (
      id, mode, variant, player_color, opponent_name, opponent_elo, time_control,
      result, termination, elo_delta, accuracy_pct, avg_loss, moves_json, final_state_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    mode,
    variant,
    playerColor,
    opponentName,
    opponentElo,
    timeControl,
    result,
    termination,
    eloDelta,
    accuracyPct,
    avgLoss,
    movesJson,
    finalStateJson
  );

  db.prepare(
    `UPDATE arena_checkers_profile
     SET elo_rating = ?, games_played = ?, wins = ?, losses = ?, draws = ?, avg_accuracy = ?, updated_at = datetime('now')
     WHERE id = 1`
  ).run(newElo, gamesPlayed, wins, losses, draws, newAvgAcc);

  applyXpAndLevel(xpEarned);

  if (coinsEarned > 0) {
    addCoinsTransaction(
      'MATCH_REWARD',
      coinsEarned,
      `Recompensa de partida (${mode}) contra ${opponentName}`,
      id
    );
  }

  return {
    eloDelta,
    coinsEarned,
    xpEarned,
    profile: getProfile(),
  };
}

export function awardBossRushReward(stageCleared, coinsReward, bossName, refId = null) {
  const db = getDb();
  const profile = getProfile();
  if (stageCleared > profile.bossRushBest) {
    db.prepare(
      "UPDATE arena_checkers_profile SET boss_rush_best = ?, updated_at = datetime('now') WHERE id = 1"
    ).run(stageCleared);
  }
  let tx = null;
  if (coinsReward > 0) {
    const res = addCoinsTransaction(
      'BOSS_RUSH_REWARD',
      coinsReward,
      `Boss Rush — Derrotou ${bossName} (Estágio ${stageCleared}/5)`,
      refId
    );
    tx = res.transaction;
  }
  return { profile: getProfile(), transaction: tx };
}

export function recordPuzzleOutcome({ puzzleId, theme, variant = 'BRAZILIAN', rating = 1200, solved, timeMs = null }) {
  const db = getDb();
  const profile = getProfile();
  const existing = db
    .prepare('SELECT * FROM arena_checkers_puzzle_progress WHERE puzzle_id = ?')
    .get(puzzleId);

  const alreadySolved = existing && existing.status === 'SOLVED';
  let coinsEarned = 0;
  let tacticalRatingDelta = 0;

  if (solved) {
    tacticalRatingDelta = Math.max(5, Math.round(14 + (rating - profile.tacticalRating) / 50));
    if (!existing) {
      db.prepare(
        `INSERT INTO arena_checkers_puzzle_progress (puzzle_id, theme, variant, rating, status, attempts, best_time_ms)
         VALUES (?, ?, ?, ?, 'SOLVED', 1, ?)`
      ).run(puzzleId, theme, variant, rating, timeMs);
    } else {
      const nextBest =
        existing.best_time_ms === null
          ? timeMs
          : timeMs === null
            ? existing.best_time_ms
            : Math.min(existing.best_time_ms, timeMs);
      db.prepare(
        `UPDATE arena_checkers_puzzle_progress
         SET status = 'SOLVED', attempts = attempts + 1, best_time_ms = ?, solved_at = datetime('now')
         WHERE puzzle_id = ?`
      ).run(nextBest, puzzleId);
    }

    const nextTac = Math.max(400, profile.tacticalRating + tacticalRatingDelta);
    const nextSolvedCount = alreadySolved ? profile.puzzlesSolved : profile.puzzlesSolved + 1;
    db.prepare(
      "UPDATE arena_checkers_profile SET tactical_rating = ?, puzzles_solved = ?, updated_at = datetime('now') WHERE id = 1"
    ).run(nextTac, nextSolvedCount);

    applyXpAndLevel(alreadySolved ? 10 : 25);

    if (!alreadySolved) {
      coinsEarned = 25;
      addCoinsTransaction('PUZZLE_BONUS', coinsEarned, `Puzzle resolvido: ${puzzleId}`, puzzleId);
    }
  } else {
    tacticalRatingDelta = -8;
    if (!existing) {
      db.prepare(
        `INSERT INTO arena_checkers_puzzle_progress (puzzle_id, theme, variant, rating, status, attempts)
         VALUES (?, ?, ?, ?, 'FAILED', 1)`
      ).run(puzzleId, theme, variant, rating);
    } else {
      db.prepare(
        `UPDATE arena_checkers_puzzle_progress
         SET status = CASE WHEN status = 'SOLVED' THEN 'SOLVED' ELSE 'FAILED' END,
             attempts = attempts + 1
         WHERE puzzle_id = ?`
      ).run(puzzleId);
    }

    const nextTac = Math.max(400, profile.tacticalRating + tacticalRatingDelta);
    db.prepare(
      "UPDATE arena_checkers_profile SET tactical_rating = ?, updated_at = datetime('now') WHERE id = 1"
    ).run(nextTac);
  }

  return {
    coinsEarned,
    tacticalRatingDelta,
    profile: getProfile(),
  };
}

export function getPuzzleProgressMap() {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM arena_checkers_puzzle_progress').all();
  const map = new Map();
  for (const row of rows) {
    map.set(row.puzzle_id, row);
  }
  return map;
}

export function listGames({ limit = 20, offset = 0, variant = '' } = {}) {
  const db = getDb();
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const normVariant = String(variant || '').toUpperCase();

  let rows;
  let totalRow;

  if (normVariant === 'BRAZILIAN' || normVariant === 'CLASSIC') {
    rows = db
      .prepare(
        `SELECT id, mode, variant, player_color, opponent_name, opponent_elo, time_control,
                result, termination, elo_delta, accuracy_pct, avg_loss, created_at
         FROM arena_checkers_games
         WHERE variant = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(normVariant, safeLimit, safeOffset);
    totalRow = db
      .prepare('SELECT COUNT(*) AS count FROM arena_checkers_games WHERE variant = ?')
      .get(normVariant);
  } else {
    rows = db
      .prepare(
        `SELECT id, mode, variant, player_color, opponent_name, opponent_elo, time_control,
                result, termination, elo_delta, accuracy_pct, avg_loss, created_at
         FROM arena_checkers_games
         ORDER BY created_at DESC, rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(safeLimit, safeOffset);
    totalRow = db.prepare('SELECT COUNT(*) AS count FROM arena_checkers_games').get();
  }

  return {
    games: rows.map((r) => ({
      id: r.id,
      mode: r.mode,
      variant: r.variant,
      playerColor: r.player_color,
      opponentName: r.opponent_name,
      opponentElo: r.opponent_elo,
      timeControl: r.time_control,
      result: r.result,
      termination: r.termination,
      eloDelta: r.elo_delta,
      accuracyPct: r.accuracy_pct,
      avgLoss: r.avg_loss,
      createdAt: r.created_at,
    })),
    total: totalRow?.count || 0,
    limit: safeLimit,
    offset: safeOffset,
  };
}

export function getGameById(id) {
  const db = getDb();
  const r = db.prepare('SELECT * FROM arena_checkers_games WHERE id = ?').get(id);
  if (!r) return null;
  let moves = [];
  let finalState = null;
  try {
    moves = JSON.parse(r.moves_json || '[]');
  } catch {
    moves = [];
  }
  try {
    finalState = JSON.parse(r.final_state_json || 'null');
  } catch {
    finalState = null;
  }

  return {
    id: r.id,
    mode: r.mode,
    variant: r.variant,
    playerColor: r.player_color,
    opponentName: r.opponent_name,
    opponentElo: r.opponent_elo,
    timeControl: r.time_control,
    result: r.result,
    termination: r.termination,
    eloDelta: r.elo_delta,
    accuracyPct: r.accuracy_pct,
    avgLoss: r.avg_loss,
    moves,
    finalState,
    movesJson: r.moves_json,
    finalStateJson: r.final_state_json,
    createdAt: r.created_at,
  };
}
