/**
 * Royal Checkers Arena — SQLite Persistence (node:sqlite)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHECKERS_ROOT = path.resolve(__dirname, '..', '..');
const SANTMENU_DB_PATH = 'c:/Projetos Node/SantMenu/data/santmenu.db';

let dbInstance = null;
let activeDbPath = null;

export function resolveDbPath() {
  if (process.env.ROYAL_ARENA_DB) {
    return process.env.ROYAL_ARENA_DB;
  }
  if (process.env.CHECKERS_DB_PATH) {
    return process.env.CHECKERS_DB_PATH;
  }
  if (fs.existsSync(path.dirname(SANTMENU_DB_PATH))) {
    return SANTMENU_DB_PATH;
  }
  return path.join(CHECKERS_ROOT, 'data', 'checkers.db');
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS arena_checkers_profile (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  username          TEXT    NOT NULL DEFAULT 'Player',
  elo_rating        INTEGER NOT NULL DEFAULT 1200,
  tactical_rating   INTEGER NOT NULL DEFAULT 1200,
  arena_coins       INTEGER NOT NULL DEFAULT 1000,
  xp                INTEGER NOT NULL DEFAULT 0,
  level             INTEGER NOT NULL DEFAULT 1,
  games_played      INTEGER NOT NULL DEFAULT 0,
  wins              INTEGER NOT NULL DEFAULT 0,
  losses            INTEGER NOT NULL DEFAULT 0,
  draws             INTEGER NOT NULL DEFAULT 0,
  puzzles_solved    INTEGER NOT NULL DEFAULT 0,
  boss_rush_best    INTEGER NOT NULL DEFAULT 0,
  avg_accuracy      REAL    NOT NULL DEFAULT 0.0,
  preferred_variant TEXT    NOT NULL DEFAULT 'BRAZILIAN' CHECK (preferred_variant IN ('BRAZILIAN', 'CLASSIC')),
  updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_transactions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  type          TEXT    NOT NULL CHECK (type IN (
                  'TOURNAMENT_ENTRY', 'TOURNAMENT_PRIZE', 'PUZZLE_BONUS',
                  'BOSS_RUSH_REWARD', 'MATCH_REWARD', 'TRAINING_BONUS', 'TOPUP'
                )),
  amount        INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description   TEXT    NOT NULL,
  ref_id        TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_games (
  id               TEXT    PRIMARY KEY,
  mode             TEXT    NOT NULL CHECK (mode IN ('QUICK_MATCH', 'COACH_MODE', 'BOSS_RUSH', 'TOURNAMENT', 'LAN')),
  variant          TEXT    NOT NULL CHECK (variant IN ('BRAZILIAN', 'CLASSIC')),
  player_color     TEXT    NOT NULL CHECK (player_color IN ('w', 'b')),
  opponent_name    TEXT    NOT NULL,
  opponent_elo     INTEGER NOT NULL,
  time_control     TEXT    NOT NULL,
  result           TEXT    NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2')),
  termination      TEXT    NOT NULL,
  elo_delta        INTEGER NOT NULL DEFAULT 0,
  accuracy_pct     REAL    NOT NULL DEFAULT 0.0,
  avg_loss         REAL    NOT NULL DEFAULT 0.0,
  moves_json       TEXT    NOT NULL,
  final_state_json TEXT    NOT NULL,
  created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_puzzle_progress (
  puzzle_id       TEXT    PRIMARY KEY,
  theme           TEXT    NOT NULL,
  variant         TEXT    NOT NULL DEFAULT 'BRAZILIAN',
  rating          INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('SOLVED', 'FAILED')),
  attempts        INTEGER NOT NULL DEFAULT 1,
  best_time_ms    INTEGER,
  solved_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_tournaments (
  id              TEXT    PRIMARY KEY,
  name            TEXT    NOT NULL,
  variant         TEXT    NOT NULL DEFAULT 'BRAZILIAN' CHECK (variant IN ('BRAZILIAN', 'CLASSIC')),
  format          TEXT    NOT NULL CHECK (format IN ('SWISS_4', 'ARENA_CUP')),
  entry_fee       INTEGER NOT NULL,
  prize_pool      INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'FORFEITED')),
  current_round   INTEGER NOT NULL DEFAULT 1,
  total_rounds    INTEGER NOT NULL,
  state_json      TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  completed_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_arena_checkers_games_created_at ON arena_checkers_games(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_checkers_tx_created_at ON arena_checkers_transactions(created_at DESC);
`;

export function initDb(dbPath) {
  if (dbInstance && dbPath === undefined) {
    return dbInstance;
  }

  const targetPath = dbPath || resolveDbPath();

  if (dbInstance) {
    if (targetPath !== ':memory:' && targetPath === activeDbPath) {
      return dbInstance;
    }
    dbInstance.close();
    dbInstance = null;
    activeDbPath = null;
  }

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  if (targetPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);
  db.exec('INSERT OR IGNORE INTO arena_checkers_profile (id) VALUES (1);');

  dbInstance = db;
  activeDbPath = targetPath;
  return dbInstance;
}

export function getDb() {
  return dbInstance || initDb();
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    activeDbPath = null;
  }
}
