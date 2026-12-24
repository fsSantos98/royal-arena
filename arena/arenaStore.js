import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SANTMENU_DB_PATH = 'c:/Projetos Node/SantMenu/data/santmenu.db';
export const DEFAULT_ARENA_DB_PATH = process.env.ROYAL_ARENA_DB
  || (fsSync.existsSync(path.dirname(SANTMENU_DB_PATH))
    ? SANTMENU_DB_PATH
    : path.resolve(__dirname, '..', 'data', 'royal_arena.db'));

export const RANKS = [
  { name: 'Bronze', minXp: 0, icon: '🥉', color: '#cd7f32' },
  { name: 'Prata', minXp: 250, icon: '🥈', color: '#cbd5e1' },
  { name: 'Ouro', minXp: 700, icon: '🥇', color: '#f5b942' },
  { name: 'Platina', minXp: 1500, icon: '💠', color: '#38bdf8' },
  { name: 'Diamante', minXp: 3000, icon: '💎', color: '#00f0ff' },
  { name: 'Mestre', minXp: 5500, icon: '⚔️', color: '#a855f7' },
  { name: 'Grandmaster', minXp: 9000, icon: '👑', color: '#facc15' },
];

export const ACHIEVEMENTS_CATALOG = [
  { code: 'FIRST_BLOOD', title: 'Primeira Vitória', description: 'Vença sua primeira partida de Xadrez ou mão de Pôquer.', icon: '🏆' },
  { code: 'PUZZLE_SNIPER', title: 'Olho de Águia', description: 'Resolva 5 puzzles táticos no Xadrez.', icon: '🎯' },
  { code: 'BRILLIANT_MIND', title: 'Mente Brilhante', description: 'Faça um lance BRILLIANT ou jogada OPTIMAL.', icon: '✨' },
  { code: 'POKER_SHARK', title: 'Tubarão das Fichas', description: 'Vença 10 mãos de Pôquer.', icon: '🦈' },
  { code: 'GRANDMASTER_SLAYER', title: 'Caçador de Mestres', description: 'Vença uma partida no modo Boss Rush.', icon: '👑' },
  { code: 'SPEED_DEMON', title: 'Relâmpago Tático', description: 'Faça 5+ pontos no Puzzle Rush.', icon: '⚡' },
  { code: 'FISCHER_FAN', title: 'Criatividade Pura', description: 'Jogue uma partida de Chess960.', icon: '🎲' },
  { code: 'ALL_IN_HERO', title: 'Coração de Aço', description: 'Jogue o modo All-In or Fold no Pôquer.', icon: '🔥' },
  { code: 'CHECKERS_MASTER', title: 'Rei da Diagonal', description: 'Vença uma partida ou Boss Rush de Damas.', icon: '🔴' },
  { code: 'LUDO_CHAMPION', title: 'Coroa do Ludo', description: 'Vença uma partida no Royal Ludo Arena.', icon: '👑' },
  { code: 'LUDO_HUNTER', title: 'Caçador de Peões', description: 'Capture 5 peças adversárias no Ludo.', icon: '🎯' },
  { code: 'LUDO_CUP_KING', title: 'Campeão da Copa', description: 'Vença uma Mini-Copa Melhor de 3 no Ludo.', icon: '🏆' },
  { code: 'POOL_CHAMPION', title: 'Rei da Sinuca', description: 'Vença uma partida na Sinuca 3D.', icon: '🎱' },
  { code: 'POOL_RUN_KING', title: 'Tacada de Mestre', description: 'Encaçape 4+ bolas seguidas na Sinuca 3D.', icon: '🔥' },
  { code: 'POOL_SHARK_5', title: 'Mestre do Taco', description: 'Vença 5 partidas na Sinuca 3D.', icon: '💎' },
  { code: 'ALL_AROUNDER', title: 'Estrategista Completo', description: 'Conclua missões em todas as 5 arenas no mesmo dia.', icon: '🌟' },
];

const DAILY_MISSION_TEMPLATES = [
  { code: 'PLAY_POKER_5', title: 'Jogue 5 mãos de Pôquer', target: 5, rewardXp: 120, rewardCoins: 150 },
  { code: 'SOLVE_PUZZLE_3', title: 'Resolva 3 puzzles (Xadrez/Damas)', target: 3, rewardXp: 150, rewardCoins: 200 },
  { code: 'PLAY_CHESS_1', title: 'Conclua 1 partida de Xadrez', target: 1, rewardXp: 100, rewardCoins: 120 },
  { code: 'PLAY_CHECKERS_1', title: 'Conclua 1 partida de Damas', target: 1, rewardXp: 100, rewardCoins: 120 },
  { code: 'PLAY_LUDO_1', title: 'Conclua 1 partida de Ludo', target: 1, rewardXp: 100, rewardCoins: 120 },
  { code: 'PLAY_POOL_1', title: 'Conclua 1 partida de Sinuca 3D', target: 1, rewardXp: 110, rewardCoins: 130 },
];

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS arena_meta_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nickname TEXT NOT NULL DEFAULT 'Estrategista',
  avatar TEXT NOT NULL DEFAULT '🦊',
  title TEXT NOT NULL DEFAULT 'Desafiante',
  xp INTEGER NOT NULL DEFAULT 0,
  puzzle_rush_best INTEGER NOT NULL DEFAULT 0,
  boss_rush_poker_best INTEGER NOT NULL DEFAULT 0,
  boss_rush_chess_best INTEGER NOT NULL DEFAULT 0,
  boss_rush_checkers_best INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS arena_achievements (
  code TEXT PRIMARY KEY,
  unlocked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS arena_daily_missions (
  date_key TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  target INTEGER NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  reward_xp INTEGER NOT NULL,
  reward_coins INTEGER NOT NULL,
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date_key, code)
);

CREATE TABLE IF NOT EXISTS arena_recent_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game TEXT NOT NULL,
  summary TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

export function computeRank(xp) {
  let current = RANKS[0];
  let next = RANKS[1];
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  const prevMin = current.minXp;
  const nextMin = next ? next.minXp : current.minXp;
  const xpPct = next ? Math.min(100, Math.round(((xp - prevMin) / (nextMin - prevMin)) * 100)) : 100;
  return { current, next, xpPct };
}

export class ArenaStore {
  constructor(dbPath = DEFAULT_ARENA_DB_PATH) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fsSync.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA_SQL);
    const migrations = [
      'ALTER TABLE arena_meta_profile ADD COLUMN boss_rush_checkers_best INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN ludo_matches INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN ludo_wins INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN ludo_captures INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN ludo_sixes INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN ludo_cups_won INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN pool_matches INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN pool_wins INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN pool_potted INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE arena_meta_profile ADD COLUMN pool_best_run INTEGER NOT NULL DEFAULT 0;',
    ];
    for (const sql of migrations) {
      try {
        this.db.exec(sql);
      } catch {
        // Column already exists
      }
    }

    const now = new Date().toISOString();
    this.db.prepare('INSERT OR IGNORE INTO arena_meta_profile (id, updated_at) VALUES (1, ?)').run(now);
    this._ensureTodayMissions();
  }

  _todayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  _ensureTodayMissions() {
    const today = this._todayKey();
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO arena_daily_missions (date_key, code, title, target, progress, reward_xp, reward_coins, claimed)
      VALUES (?, ?, ?, ?, 0, ?, ?, 0)
    `);
    for (const m of DAILY_MISSION_TEMPLATES) {
      stmt.run(today, m.code, m.title, m.target, m.rewardXp, m.rewardCoins);
    }
  }

  getSummary() {
    this._ensureTodayMissions();
    const p = this.db.prepare('SELECT * FROM arena_meta_profile WHERE id = 1').get();
    const rankInfo = computeRank(p.xp);
    const today = this._todayKey();
    const missions = this.db.prepare('SELECT * FROM arena_daily_missions WHERE date_key = ?').all(today);
    const unlockedRows = this.db.prepare('SELECT code, unlocked_at FROM arena_achievements').all();
    const unlockedMap = new Map(unlockedRows.map((r) => [r.code, r.unlocked_at]));

    const achievements = ACHIEVEMENTS_CATALOG.map((a) => ({
      ...a,
      unlocked: unlockedMap.has(a.code),
      unlockedAt: unlockedMap.get(a.code) || null,
    }));

    const recentHistory = this.db
      .prepare('SELECT id, game, summary, result, created_at FROM arena_recent_history ORDER BY id DESC LIMIT 10')
      .all();

    return {
      profile: {
        nickname: p.nickname,
        avatar: p.avatar,
        title: p.title,
        xp: p.xp,
        rank: rankInfo.current,
        nextRank: rankInfo.next,
        xpPct: rankInfo.xpPct,
        puzzleRushBest: p.puzzle_rush_best,
        bossRushPokerBest: p.boss_rush_poker_best,
        bossRushChessBest: p.boss_rush_chess_best,
        bossRushCheckersBest: p.boss_rush_checkers_best || 0,
        ludoMatches: p.ludo_matches || 0,
        ludoWins: p.ludo_wins || 0,
        ludoCaptures: p.ludo_captures || 0,
        ludoSixes: p.ludo_sixes || 0,
        ludoCupsWon: p.ludo_cups_won || 0,
        poolMatches: p.pool_matches || 0,
        poolWins: p.pool_wins || 0,
        poolPotted: p.pool_potted || 0,
        poolBestRun: p.pool_best_run || 0,
      },
      missions: missions.map((m) => ({
        code: m.code,
        title: m.title,
        target: m.target,
        progress: m.progress,
        rewardXp: m.reward_xp,
        rewardCoins: m.reward_coins,
        completed: m.progress >= m.target,
        claimed: Boolean(m.claimed),
      })),
      achievements,
      recentHistory: recentHistory.map((h) => ({
        id: h.id,
        game: h.game,
        summary: h.summary,
        result: h.result,
        createdAt: h.created_at,
      })),
    };
  }

  _addHistory(game, summary, result = 'INFO') {
    this.db.prepare(
      'INSERT INTO arena_recent_history (game, summary, result, created_at) VALUES (?, ?, ?, ?)'
    ).run(String(game).slice(0, 20), String(summary).slice(0, 120), String(result).slice(0, 20), new Date().toISOString());
    this.db.exec(
      'DELETE FROM arena_recent_history WHERE id NOT IN (SELECT id FROM arena_recent_history ORDER BY id DESC LIMIT 30)'
    );
  }

  updateProfile({ nickname, avatar, title }) {
    const cleanName = typeof nickname === 'string' && nickname.trim() ? nickname.trim().slice(0, 24) : null;
    const cleanAvatar = typeof avatar === 'string' && avatar.trim() ? avatar.trim().slice(0, 8) : null;
    const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 28) : null;

    const current = this.db.prepare('SELECT * FROM arena_meta_profile WHERE id = 1').get();
    this.db.prepare(`
      UPDATE arena_meta_profile
      SET nickname = ?, avatar = ?, title = ?, updated_at = ?
      WHERE id = 1
    `).run(
      cleanName || current.nickname,
      cleanAvatar || current.avatar,
      cleanTitle || current.title,
      new Date().toISOString()
    );
    return this.getSummary();
  }

  unlockAchievement(code) {
    const exists = ACHIEVEMENTS_CATALOG.some((a) => a.code === code);
    if (!exists) return null;
    const info = this.db.prepare('INSERT OR IGNORE INTO arena_achievements (code, unlocked_at) VALUES (?, ?)').run(
      code,
      new Date().toISOString()
    );
    if (info.changes > 0) {
      this.addXp(100);
      return ACHIEVEMENTS_CATALOG.find((a) => a.code === code);
    }
    return null;
  }

  addXp(amount) {
    const delta = Math.max(0, Math.floor(Number(amount) || 0));
    if (delta <= 0) return;
    this.db.prepare('UPDATE arena_meta_profile SET xp = xp + ?, updated_at = ? WHERE id = 1').run(
      delta,
      new Date().toISOString()
    );
  }

  _incrementMission(code, amount = 1) {
    this._ensureTodayMissions();
    const today = this._todayKey();
    this.db.prepare(`
      UPDATE arena_daily_missions
      SET progress = MIN(target, progress + ?)
      WHERE date_key = ? AND code = ?
    `).run(amount, today, code);
  }

  recordEvent({ type, value = 1 }) {
    const newlyUnlocked = [];
    const checkUnlock = (code) => {
      const a = this.unlockAchievement(code);
      if (a) newlyUnlocked.push(a);
    };

    switch (type) {
      case 'POKER_HAND':
        this._incrementMission('PLAY_POKER_5', 1);
        this.addXp(15);
        break;
      case 'POKER_WIN':
        this._incrementMission('PLAY_POKER_5', 1);
        this.addXp(35);
        this._addHistory('POKER', 'Mão vencida na mesa Hold\'em', 'WIN');
        checkUnlock('FIRST_BLOOD');
        if (value >= 10) checkUnlock('POKER_SHARK');
        break;
      case 'POKER_AOF':
        this.addXp(25);
        this._addHistory('POKER', 'All-In or Fold Turbo disputado', 'PLAY');
        checkUnlock('ALL_IN_HERO');
        break;
      case 'POKER_OPTIMAL':
        this.addXp(20);
        checkUnlock('BRILLIANT_MIND');
        break;
      case 'CHESS_GAME_END':
        this._incrementMission('PLAY_CHESS_1', 1);
        this.addXp(40);
        this._addHistory('XADREZ', value === 'WIN' ? 'Vitória na Arena de Xadrez' : 'Partida de Xadrez concluída', value === 'WIN' ? 'WIN' : 'PLAY');
        if (value === 'WIN') checkUnlock('FIRST_BLOOD');
        break;
      case 'CHESS_BRILLIANT':
        this.addXp(30);
        checkUnlock('BRILLIANT_MIND');
        break;
      case 'CHESS_960':
        this.addXp(25);
        this._addHistory('XADREZ', 'Partida Chess960 iniciada', 'PLAY');
        checkUnlock('FISCHER_FAN');
        break;
      case 'PUZZLE_SOLVED':
        this._incrementMission('SOLVE_PUZZLE_3', 1);
        this.addXp(30);
        if (value >= 5) checkUnlock('PUZZLE_SNIPER');
        break;
      case 'PUZZLE_RUSH_SCORE': {
        const score = Math.max(0, Math.floor(Number(value) || 0));
        this.db.prepare('UPDATE arena_meta_profile SET puzzle_rush_best = MAX(puzzle_rush_best, ?), updated_at = ? WHERE id = 1')
          .run(score, new Date().toISOString());
        this.addXp(score * 15);
        this._addHistory('XADREZ', `Puzzle Rush · ${score} pts`, 'PLAY');
        if (score >= 5) checkUnlock('SPEED_DEMON');
        break;
      }
      case 'BOSS_RUSH_CHESS': {
        const stage = Math.max(0, Math.floor(Number(value) || 0));
        this.db.prepare('UPDATE arena_meta_profile SET boss_rush_chess_best = MAX(boss_rush_chess_best, ?), updated_at = ? WHERE id = 1')
          .run(stage, new Date().toISOString());
        this.addXp(stage * 40);
        this._addHistory('XADREZ', `Boss Rush · Estágio ${stage}/5`, stage >= 5 ? 'WIN' : 'PLAY');
        if (stage >= 1) checkUnlock('GRANDMASTER_SLAYER');
        break;
      }
      case 'BOSS_RUSH_POKER': {
        const stage = Math.max(0, Math.floor(Number(value) || 0));
        this.db.prepare('UPDATE arena_meta_profile SET boss_rush_poker_best = MAX(boss_rush_poker_best, ?), updated_at = ? WHERE id = 1')
          .run(stage, new Date().toISOString());
        this.addXp(stage * 40);
        this._addHistory('POKER', `Boss Rush · Estágio ${stage}/5`, stage >= 5 ? 'WIN' : 'PLAY');
        if (stage >= 1) checkUnlock('GRANDMASTER_SLAYER');
        break;
      }
      case 'CHECKERS_GAME_END':
        this._incrementMission('PLAY_CHECKERS_1', 1);
        this.addXp(40);
        this._addHistory('DAMAS', value === 'WIN' ? 'Vitória em Damas Brasileiras' : 'Partida de Damas concluída', value === 'WIN' ? 'WIN' : 'PLAY');
        if (value === 'WIN') {
          checkUnlock('FIRST_BLOOD');
          checkUnlock('CHECKERS_MASTER');
        }
        break;
      case 'CHECKERS_BRILLIANT':
        this.addXp(30);
        checkUnlock('BRILLIANT_MIND');
        break;
      case 'BOSS_RUSH_CHECKERS': {
        const stage = Math.max(0, Math.floor(Number(value) || 0));
        this.db.prepare('UPDATE arena_meta_profile SET boss_rush_checkers_best = MAX(boss_rush_checkers_best, ?), updated_at = ? WHERE id = 1')
          .run(stage, new Date().toISOString());
        this.addXp(stage * 40);
        this._addHistory('DAMAS', `Boss Rush · Estágio ${stage}/5`, stage >= 5 ? 'WIN' : 'PLAY');
        if (stage >= 1) {
          checkUnlock('GRANDMASTER_SLAYER');
          checkUnlock('CHECKERS_MASTER');
        }
        break;
      }
      case 'LUDO_GAME_END': {
        const payload = typeof value === 'object' && value !== null ? value : {};
        const won = Boolean(payload.won);
        const captures = Math.max(0, Math.floor(Number(payload.captures) || 0));
        const sixes = Math.max(0, Math.floor(Number(payload.sixes) || 0));
        const mode = String(payload.mode || 'Clássico');
        this.db.prepare(`
          UPDATE arena_meta_profile
          SET ludo_matches = ludo_matches + 1,
              ludo_wins = ludo_wins + ?,
              ludo_captures = ludo_captures + ?,
              ludo_sixes = ludo_sixes + ?,
              updated_at = ?
          WHERE id = 1
        `).run(won ? 1 : 0, captures, sixes, new Date().toISOString());
        this._incrementMission('PLAY_LUDO_1', 1);
        this.addXp(won ? 85 : 35);
        this._addHistory('LUDO', `${mode} · ${captures} cap · ${sixes}×6`, won ? 'WIN' : 'PLAY');
        if (won) {
          checkUnlock('FIRST_BLOOD');
          checkUnlock('LUDO_CHAMPION');
        }
        const totalCap = this.db.prepare('SELECT ludo_captures FROM arena_meta_profile WHERE id = 1').get().ludo_captures;
        if (totalCap >= 5) checkUnlock('LUDO_HUNTER');
        break;
      }
      case 'LUDO_CUP_WIN': {
        this.db.prepare('UPDATE arena_meta_profile SET ludo_cups_won = ludo_cups_won + 1, updated_at = ? WHERE id = 1')
          .run(new Date().toISOString());
        this.addXp(140);
        this._addHistory('LUDO', 'Campeão da Mini-Copa Melhor de 3!', 'WIN');
        checkUnlock('LUDO_CUP_KING');
        break;
      }
      case 'POOL_GAME_END': {
        const payload = typeof value === 'object' && value !== null ? value : {};
        const won = Boolean(payload.won);
        const potted = Math.max(0, Math.floor(Number(payload.potted) || 0));
        const bestRun = Math.max(0, Math.floor(Number(payload.bestRun) || 0));
        const mode = String(payload.mode || 'Bola 8');
        this.db.prepare(`
          UPDATE arena_meta_profile
          SET pool_matches = pool_matches + 1,
              pool_wins = pool_wins + ?,
              pool_potted = pool_potted + ?,
              pool_best_run = MAX(pool_best_run, ?),
              updated_at = ?
          WHERE id = 1
        `).run(won ? 1 : 0, potted, bestRun, new Date().toISOString());
        this._incrementMission('PLAY_POOL_1', 1);
        this.addXp(won ? 90 : 35);
        this._addHistory('SINUCA 3D', `${mode} · ${potted} encaç. · seq ${bestRun}`, won ? 'WIN' : 'PLAY');
        if (won) {
          checkUnlock('FIRST_BLOOD');
          checkUnlock('POOL_CHAMPION');
        }
        const totalPoolWins = this.db.prepare('SELECT pool_wins FROM arena_meta_profile WHERE id = 1').get().pool_wins;
        if (totalPoolWins >= 5) checkUnlock('POOL_SHARK_5');
        if (bestRun >= 4) checkUnlock('POOL_RUN_KING');
        break;
      }
      default:
        break;
    }

    // Conquista cruzada: jogou todas as 5 arenas (Pôquer, Xadrez, Damas, Ludo e Sinuca 3D) hoje
    const today = this._todayKey();
    const playedArenas = this.db.prepare(`
      SELECT COUNT(*) AS cnt FROM arena_daily_missions
      WHERE date_key = ? AND code IN ('PLAY_POKER_5','PLAY_CHESS_1','PLAY_CHECKERS_1','PLAY_LUDO_1','PLAY_POOL_1')
        AND progress > 0
    `).get(today);
    if (playedArenas && playedArenas.cnt >= 5) {
      checkUnlock('ALL_AROUNDER');
    }

    return { newlyUnlocked, summary: this.getSummary() };
  }

  claimMission(code) {
    this._ensureTodayMissions();
    const today = this._todayKey();
    const m = this.db.prepare('SELECT * FROM arena_daily_missions WHERE date_key = ? AND code = ?').get(today, code);
    if (!m) return { ok: false, error: 'Missão não encontrada.' };
    if (m.progress < m.target) return { ok: false, error: 'Missão ainda não concluída.' };
    if (m.claimed) return { ok: false, error: 'Recompensa já resgatada hoje.' };

    this.db.prepare('UPDATE arena_daily_missions SET claimed = 1 WHERE date_key = ? AND code = ?').run(today, code);
    this.addXp(m.reward_xp);
    return {
      ok: true,
      rewardXp: m.reward_xp,
      rewardCoins: m.reward_coins,
      summary: this.getSummary(),
    };
  }
}

export const defaultArenaStore = new ArenaStore();
