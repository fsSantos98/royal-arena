import { getDb } from './db.js';

export function nextLevelXp(level) {
  return Math.round(100 * level * 1.25);
}

export function calculateEloDelta(playerElo, opponentElo, score) {
  const k = playerElo < 2100 ? 32 : playerElo < 2400 ? 24 : 16;
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  return Math.round(k * (score - expected));
}

function formatProfile(row) {
  if (!row) return null;
  let trophies = [];
  try {
    trophies = JSON.parse(row.trophies_json || '[]');
  } catch {
    trophies = [];
  }
  return {
    id: row.id,
    username: row.username,
    elo_rating: row.elo_rating,
    tactical_rating: row.tactical_rating,
    arena_coins: row.arena_coins,
    xp: row.xp,
    level: row.level,
    next_level_xp: nextLevelXp(row.level),
    games_played: row.games_played,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    puzzles_solved: row.puzzles_solved,
    avg_accuracy: Number(row.avg_accuracy.toFixed(1)),
    trophies,
    updated_at: row.updated_at,
  };
}

export function getProfile() {
  const db = getDb();
  const row = db.prepare('SELECT * FROM arena_chess_profile WHERE id = 1').get();
  return formatProfile(row);
}

export function getRecentTransactions(limit = 20) {
  const db = getDb();
  return db
    .prepare('SELECT * FROM arena_chess_transactions ORDER BY id DESC LIMIT ?')
    .all(limit);
}

export function updateUsername(username) {
  const clean = String(username || '').trim().slice(0, 24);
  if (!clean) {
    const err = new Error('Nome de usuário inválido');
    err.statusCode = 400;
    err.code = 'INVALID_USERNAME';
    throw err;
  }
  const db = getDb();
  db.prepare("UPDATE arena_chess_profile SET username = ?, updated_at = datetime('now') WHERE id = 1").run(clean);
  return getProfile();
}

export function addCoinsTransaction(type, amount, description, refId = null) {
  const db = getDb();
  const row = db.prepare('SELECT arena_coins FROM arena_chess_profile WHERE id = 1').get();
  const newBalance = row.arena_coins + amount;
  if (newBalance < 0) {
    const err = new Error('Saldo insuficiente de Arena Coins');
    err.statusCode = 400;
    err.code = 'INSUFFICIENT_COINS';
    throw err;
  }

  db.prepare("UPDATE arena_chess_profile SET arena_coins = ?, updated_at = datetime('now') WHERE id = 1").run(newBalance);
  const info = db
    .prepare(
      'INSERT INTO arena_chess_transactions (type, amount, balance_after, description, ref_id) VALUES (?, ?, ?, ?, ?)'
    )
    .run(type, amount, newBalance, description, refId);

  const transaction = db.prepare('SELECT * FROM arena_chess_transactions WHERE id = ?').get(info.lastInsertRowid);
  return { profile: getProfile(), transaction };
}

export function topupCoins(amount = 500) {
  const profile = getProfile();
  if (profile.arena_coins >= 200) {
    const err = new Error('Recarga gratuita disponível apenas quando o saldo estiver abaixo de 200 Arena Coins');
    err.statusCode = 409;
    err.code = 'TOPUP_NOT_ELIGIBLE';
    throw err;
  }
  const grant = Math.min(1000, Math.max(100, Number(amount) || 500));
  return addCoinsTransaction('TOPUP', grant, 'Recarga gratuita da Arena');
}

function applyXpAndLevel(xpToAdd) {
  const db = getDb();
  const row = db.prepare('SELECT xp, level FROM arena_chess_profile WHERE id = 1').get();
  let xp = row.xp + xpToAdd;
  let level = row.level;
  while (xp >= nextLevelXp(level)) {
    xp -= nextLevelXp(level);
    level += 1;
  }
  db.prepare("UPDATE arena_chess_profile SET xp = ?, level = ?, updated_at = datetime('now') WHERE id = 1").run(xp, level);
}

export function recordGameResult({
  id,
  mode,
  playerColor,
  opponentName,
  opponentElo,
  timeControl,
  result,
  termination,
  accuracyPct = 0,
  acpl = 0,
  pgn = '',
  finalFen = '',
  movesJson = '[]',
  isRated = true,
}) {
  const db = getDb();
  const profile = getProfile();

  const playerScore =
    result === '1/2-1/2' ? 0.5 : (result === '1-0' && playerColor === 'w') || (result === '0-1' && playerColor === 'b') ? 1 : 0;

  const eloDelta = isRated ? calculateEloDelta(profile.elo_rating, opponentElo, playerScore) : 0;
  const newElo = Math.max(400, profile.elo_rating + eloDelta);

  const gamesPlayed = profile.games_played + 1;
  const wins = profile.wins + (playerScore === 1 ? 1 : 0);
  const losses = profile.losses + (playerScore === 0 ? 1 : 0);
  const draws = profile.draws + (playerScore === 0.5 ? 1 : 0);

  const prevGamesWithAcc = profile.games_played;
  const newAvgAcc =
    accuracyPct > 0
      ? (profile.avg_accuracy * prevGamesWithAcc + accuracyPct) / (prevGamesWithAcc + 1)
      : profile.avg_accuracy;

  let xpEarned = 25;
  if (playerScore === 1) xpEarned += 50;
  else if (playerScore === 0.5) xpEarned += 20;
  if (accuracyPct >= 85) xpEarned += 30;

  let coinsEarned = 0;
  if (playerScore === 1) coinsEarned = 40;
  else if (playerScore === 0.5) coinsEarned = 15;
  else coinsEarned = 5;

  db.prepare(`
    INSERT INTO arena_chess_games (
      id, mode, player_color, opponent_name, opponent_elo, time_control,
      result, termination, elo_delta, accuracy_pct, acpl, pgn, final_fen, moves_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, mode, playerColor, opponentName, opponentElo, timeControl,
    result, termination, eloDelta, accuracyPct, acpl, pgn, finalFen,
    typeof movesJson === 'string' ? movesJson : JSON.stringify(movesJson)
  );

  db.prepare(`
    UPDATE arena_chess_profile SET
      elo_rating = ?,
      games_played = ?,
      wins = ?,
      losses = ?,
      draws = ?,
      avg_accuracy = ?,
      updated_at = datetime('now')
    WHERE id = 1
  `).run(newElo, gamesPlayed, wins, losses, draws, newAvgAcc);

  applyXpAndLevel(xpEarned);
  if (coinsEarned > 0) {
    addCoinsTransaction('MATCH_REWARD', coinsEarned, `Recompensa de partida (${mode})`, id);
  }

  return { eloDelta, xpEarned, coinsEarned };
}

export function recordPuzzleAttempt({ puzzleId, theme, rating, solved, elapsedMs = null, usedHint = false }) {
  const db = getDb();
  const profile = getProfile();
  const existing = db.prepare('SELECT * FROM arena_chess_puzzle_progress WHERE puzzle_id = ?').get(puzzleId);

  const score = solved ? 1 : 0;
  const ratingDelta = calculateEloDelta(profile.tactical_rating, rating, score);
  const newTacticalRating = Math.max(400, profile.tactical_rating + ratingDelta);

  if (existing) {
    const bestTime =
      solved && elapsedMs != null
        ? existing.best_time_ms != null
          ? Math.min(existing.best_time_ms, elapsedMs)
          : elapsedMs
        : existing.best_time_ms;
    db.prepare(`
      UPDATE arena_chess_puzzle_progress SET
        status = ?,
        attempts = attempts + 1,
        best_time_ms = ?,
        solved_at = datetime('now')
      WHERE puzzle_id = ?
    `).run(solved ? 'SOLVED' : existing.status, bestTime, puzzleId);
  } else {
    db.prepare(`
      INSERT INTO arena_chess_puzzle_progress (puzzle_id, theme, rating, status, attempts, best_time_ms)
      VALUES (?, ?, ?, ?, 1, ?)
    `).run(puzzleId, theme, rating, solved ? 'SOLVED' : 'FAILED', solved ? elapsedMs : null);
  }

  let coinsEarned = 0;
  if (solved) {
    const firstSolve = !existing || existing.status !== 'SOLVED';
    db.prepare(`
      UPDATE arena_chess_profile SET
        tactical_rating = ?,
        puzzles_solved = puzzles_solved + ?,
        updated_at = datetime('now')
      WHERE id = 1
    `).run(newTacticalRating, firstSolve ? 1 : 0);

    applyXpAndLevel(firstSolve ? 30 : 10);
    if (!usedHint) {
      coinsEarned = firstSolve ? 25 : 10;
      addCoinsTransaction('PUZZLE_BONUS', coinsEarned, `Puzzle resolvido (${theme})`, puzzleId);
    }
  } else {
    db.prepare("UPDATE arena_chess_profile SET tactical_rating = ?, updated_at = datetime('now') WHERE id = 1").run(newTacticalRating);
  }

  return { ratingDelta, coinsEarned, tacticalRating: newTacticalRating };
}

export function getPuzzleStats() {
  const db = getDb();
  const profile = getProfile();
  const rows = db
    .prepare("SELECT theme, COUNT(*) as cnt FROM arena_chess_puzzle_progress WHERE status = 'SOLVED' GROUP BY theme")
    .all();
  const byTheme = {};
  for (const r of rows) {
    byTheme[r.theme] = r.cnt;
  }
  return {
    tacticalRating: profile.tactical_rating,
    puzzlesSolved: profile.puzzles_solved,
    byTheme,
  };
}

export function awardTrophy(trophy) {
  const db = getDb();
  const profile = getProfile();
  const trophies = [...profile.trophies, { ...trophy, awardedAt: new Date().toISOString() }];
  db.prepare("UPDATE arena_chess_profile SET trophies_json = ?, updated_at = datetime('now') WHERE id = 1").run(
    JSON.stringify(trophies)
  );
  return getProfile();
}

export function listGames({ limit = 20, offset = 0, mode = 'ALL' } = {}) {
  const db = getDb();
  const lim = Math.min(100, Math.max(1, Number(limit) || 20));
  const off = Math.max(0, Number(offset) || 0);

  if (mode && mode !== 'ALL') {
    const games = db
      .prepare(`
        SELECT id, mode, player_color, opponent_name, opponent_elo, time_control,
               result, termination, elo_delta, accuracy_pct, acpl, created_at
        FROM arena_chess_games WHERE mode = ?
        ORDER BY created_at DESC LIMIT ? OFFSET ?
      `)
      .all(mode, lim, off);
    const totalRow = db.prepare('SELECT COUNT(*) as total FROM arena_chess_games WHERE mode = ?').get(mode);
    return { games, total: totalRow.total };
  }

  const games = db
    .prepare(`
      SELECT id, mode, player_color, opponent_name, opponent_elo, time_control,
             result, termination, elo_delta, accuracy_pct, acpl, created_at
      FROM arena_chess_games
      ORDER BY created_at DESC LIMIT ? OFFSET ?
    `)
    .all(lim, off);
  const totalRow = db.prepare('SELECT COUNT(*) as total FROM arena_chess_games').get();
  return { games, total: totalRow.total };
}

export function getGameById(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM arena_chess_games WHERE id = ?').get(id);
  if (!row) return null;
  let moves = [];
  try {
    moves = JSON.parse(row.moves_json || '[]');
  } catch {
    moves = [];
  }
  return { ...row, moves };
}
