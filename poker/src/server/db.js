import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SANTMENU_DB_PATH = 'c:/Projetos Node/SantMenu/data/santmenu.db';
export const DEFAULT_DB_PATH = process.env.ROYAL_ARENA_DB
  || (fsSync.existsSync(path.dirname(SANTMENU_DB_PATH))
    ? SANTMENU_DB_PATH
    : path.resolve(__dirname, '..', '..', 'data', 'poker.db'));

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS arena_poker_wallet (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 1,
  balance REAL NOT NULL DEFAULT 1000.00,
  currency TEXT NOT NULL DEFAULT 'USD',
  total_deposited REAL NOT NULL DEFAULT 1000.00,
  total_wagered REAL NOT NULL DEFAULT 0.00,
  total_won REAL NOT NULL DEFAULT 0.00,
  net_profit REAL NOT NULL DEFAULT 0.00,
  hands_played INTEGER NOT NULL DEFAULT 0,
  tournaments_played INTEGER NOT NULL DEFAULT 0,
  tournaments_cashed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS arena_poker_transactions (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS arena_poker_hands (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  hand_number INTEGER NOT NULL,
  timestamp TEXT NOT NULL,
  mode TEXT NOT NULL,
  table_size TEXT NOT NULL,
  small_blind REAL NOT NULL,
  big_blind REAL NOT NULL,
  hero_position TEXT NOT NULL,
  hero_cards_json TEXT NOT NULL,
  board_json TEXT NOT NULL,
  second_board_json TEXT,
  total_pot REAL NOT NULL,
  hero_profit REAL NOT NULL,
  coach_worst_grade TEXT,
  players_json TEXT NOT NULL,
  actions_json TEXT NOT NULL,
  winners_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_arena_poker_hands_timestamp ON arena_poker_hands(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_arena_poker_hands_grade ON arena_poker_hands(coach_worst_grade);

CREATE TABLE IF NOT EXISTS arena_poker_hud_stats (
  player_key TEXT PRIMARY KEY,
  hands_played INTEGER NOT NULL DEFAULT 0,
  vpip_count INTEGER NOT NULL DEFAULT 0,
  pfr_count INTEGER NOT NULL DEFAULT 0,
  three_bet_opps INTEGER NOT NULL DEFAULT 0,
  three_bet_count INTEGER NOT NULL DEFAULT 0,
  cbet_opps INTEGER NOT NULL DEFAULT 0,
  cbet_count INTEGER NOT NULL DEFAULT 0,
  aggressive_actions INTEGER NOT NULL DEFAULT 0,
  passive_calls INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
`;

const dbCache = new Map();

/**
 * Inicializa e retorna uma instância DatabaseSync com WAL e schema criado.
 * @param {string} [dbPath=DEFAULT_DB_PATH]
 * @returns {DatabaseSync}
 */
export function initDatabase(dbPath = DEFAULT_DB_PATH) {
  const resolved = path.resolve(dbPath);
  if (dbCache.has(resolved)) {
    return dbCache.get(resolved);
  }

  fsSync.mkdirSync(path.dirname(resolved), { recursive: true });
  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);

  dbCache.set(resolved, db);
  return db;
}

export function closeDatabase(dbPath = DEFAULT_DB_PATH) {
  const resolved = path.resolve(dbPath);
  const db = dbCache.get(resolved);
  if (db) {
    db.close();
    dbCache.delete(resolved);
  }
}
