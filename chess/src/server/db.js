import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance = null;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS arena_chess_profile (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  username        TEXT    NOT NULL DEFAULT 'Player',
  elo_rating      INTEGER NOT NULL DEFAULT 1200,
  tactical_rating INTEGER NOT NULL DEFAULT 1200,
  arena_coins     INTEGER NOT NULL DEFAULT 1000,
  xp              INTEGER NOT NULL DEFAULT 0,
  level           INTEGER NOT NULL DEFAULT 1,
  games_played    INTEGER NOT NULL DEFAULT 0,
  wins            INTEGER NOT NULL DEFAULT 0,
  losses          INTEGER NOT NULL DEFAULT 0,
  draws           INTEGER NOT NULL DEFAULT 0,
  puzzles_solved  INTEGER NOT NULL DEFAULT 0,
  avg_accuracy    REAL    NOT NULL DEFAULT 0.0,
  trophies_json   TEXT    NOT NULL DEFAULT '[]',
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_chess_transactions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  type          TEXT    NOT NULL CHECK (type IN ('TOURNAMENT_ENTRY', 'TOURNAMENT_PRIZE', 'PUZZLE_BONUS', 'TRAINING_BONUS', 'MATCH_REWARD', 'TOPUP')),
  amount        INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description   TEXT    NOT NULL,
  ref_id        TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_chess_games (
  id              TEXT    PRIMARY KEY,
  mode            TEXT    NOT NULL CHECK (mode IN ('QUICK_MATCH', 'COACH_MODE', 'OPENING_TRAINER', 'TOURNAMENT', 'LAN')),
  player_color    TEXT    NOT NULL CHECK (player_color IN ('w', 'b')),
  opponent_name   TEXT    NOT NULL,
  opponent_elo    INTEGER NOT NULL,
  time_control    TEXT    NOT NULL,
  result          TEXT    NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2')),
  termination     TEXT    NOT NULL,
  elo_delta       INTEGER NOT NULL DEFAULT 0,
  accuracy_pct    REAL    NOT NULL DEFAULT 0.0,
  acpl            REAL    NOT NULL DEFAULT 0.0,
  pgn             TEXT    NOT NULL,
  final_fen       TEXT    NOT NULL,
  moves_json      TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_chess_puzzle_progress (
  puzzle_id       TEXT    PRIMARY KEY,
  theme           TEXT    NOT NULL,
  rating          INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('SOLVED', 'FAILED')),
  attempts        INTEGER NOT NULL DEFAULT 1,
  best_time_ms    INTEGER,
  solved_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_chess_tournaments (
  id              TEXT    PRIMARY KEY,
  name            TEXT    NOT NULL,
  format          TEXT    NOT NULL CHECK (format IN ('SWISS_4', 'SWISS_6', 'ARENA_CUP')),
  entry_fee       INTEGER NOT NULL,
  prize_pool      INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'FORFEITED')),
  current_round   INTEGER NOT NULL DEFAULT 1,
  total_rounds    INTEGER NOT NULL,
  state_json      TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  completed_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_arena_chess_games_created_at ON arena_chess_games(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_chess_transactions_created_at ON arena_chess_transactions(created_at DESC);
`;

const SANTMENU_DB_PATH = 'c:/Projetos Node/SantMenu/data/santmenu.db';
const DEFAULT_CHESS_DB = process.env.ROYAL_ARENA_DB
  || process.env.CHESS_DB_PATH
  || (fs.existsSync(path.dirname(SANTMENU_DB_PATH))
    ? SANTMENU_DB_PATH
    : path.join(process.cwd(), 'data', 'chess.db'));

export function initDb(dbPath = DEFAULT_CHESS_DB) {
  if (dbInstance) {
    return dbInstance;
  }

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);
  db.exec('INSERT OR IGNORE INTO arena_chess_profile (id) VALUES (1);');

  dbInstance = db;
  return dbInstance;
}

export function getDb() {
  return dbInstance || initDb();
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
