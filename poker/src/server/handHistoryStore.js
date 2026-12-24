import { randomInt } from 'node:crypto';
import { initDatabase, DEFAULT_DB_PATH } from './db.js';
import { roundMoney } from '../engine/pots.js';

const VALID_GRADES = new Set(['ALL', 'OPTIMAL', 'ACCEPTABLE', 'MISTAKE', 'BLUNDER']);

export function formatHudStats(counters) {
  const hands = counters.handsPlayed || 0;
  if (hands === 0) {
    return {
      handsPlayed: 0,
      vpip: 0,
      pfr: 0,
      threeBet: 0,
      cbet: 0,
      af: 0
    };
  }
  const round1 = (v) => Math.round(v * 10) / 10;
  const vpip = round1((counters.vpipCount / hands) * 100);
  const pfr = round1((counters.pfrCount / hands) * 100);
  const threeBet =
    counters.threeBetOpps > 0 ? round1((counters.threeBetCount / counters.threeBetOpps) * 100) : 0;
  const cbet = counters.cbetOpps > 0 ? round1((counters.cbetCount / counters.cbetOpps) * 100) : 0;
  const af =
    counters.passiveCalls > 0
      ? round1(counters.aggressiveActions / counters.passiveCalls)
      : counters.aggressiveActions > 0
        ? round1(counters.aggressiveActions)
        : 0;

  return {
    handsPlayed: hands,
    vpip,
    pfr,
    threeBet,
    cbet,
    af
  };
}

export class HandHistoryStore {
  constructor(dbPath = DEFAULT_DB_PATH) {
    this.dbPath = dbPath;
    this._db = null;
  }

  _getDb() {
    if (!this._db) {
      this._db = initDatabase(this.dbPath);
    }
    return this._db;
  }

  saveHand(hand) {
    const db = this._getDb();
    const id = hand.id || `hand_${Date.now()}_${hand.handNumber}_${randomInt(100, 999)}`;
    const timestamp = hand.timestamp || new Date().toISOString();

    db.prepare(
      `INSERT OR REPLACE INTO arena_poker_hands (
        id, session_id, hand_number, timestamp, mode, table_size,
        small_blind, big_blind, hero_position, hero_cards_json,
        board_json, second_board_json, total_pot, hero_profit,
        coach_worst_grade, players_json, actions_json, winners_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      hand.sessionId,
      hand.handNumber,
      timestamp,
      hand.mode,
      hand.tableSize,
      hand.smallBlind,
      hand.bigBlind,
      hand.heroPosition || 'BTN',
      JSON.stringify(hand.heroCards || []),
      JSON.stringify(hand.board || []),
      hand.secondBoard ? JSON.stringify(hand.secondBoard) : null,
      roundMoney(hand.totalPot || 0),
      roundMoney(hand.heroProfit || 0),
      hand.coachWorstGrade || null,
      JSON.stringify(hand.players || []),
      JSON.stringify(hand.actions || []),
      JSON.stringify(hand.winners || [])
    );

    return id;
  }

  listHands({ grade = 'ALL', limit = 50 } = {}) {
    const db = this._getDb();
    const normalizedGrade = String(grade || 'ALL').toUpperCase();
    const safeGrade = VALID_GRADES.has(normalizedGrade) ? normalizedGrade : 'ALL';
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));

    let rows;
    if (safeGrade === 'ALL') {
      rows = db
        .prepare(
          `SELECT id, session_id, hand_number, timestamp, mode, small_blind, big_blind,
                  hero_position, hero_cards_json, board_json, total_pot, hero_profit, coach_worst_grade
           FROM arena_poker_hands
           ORDER BY timestamp DESC, rowid DESC
           LIMIT ?`
        )
        .all(safeLimit);
    } else {
      rows = db
        .prepare(
          `SELECT id, session_id, hand_number, timestamp, mode, small_blind, big_blind,
                  hero_position, hero_cards_json, board_json, total_pot, hero_profit, coach_worst_grade
           FROM arena_poker_hands
           WHERE coach_worst_grade = ?
           ORDER BY timestamp DESC, rowid DESC
           LIMIT ?`
        )
        .all(safeGrade, safeLimit);
    }

    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      handNumber: r.hand_number,
      timestamp: r.timestamp,
      mode: r.mode,
      stakes: `${r.small_blind}/${r.big_blind}`,
      heroPosition: r.hero_position,
      heroCards: JSON.parse(r.hero_cards_json),
      board: JSON.parse(r.board_json),
      totalPot: roundMoney(r.total_pot),
      heroProfit: roundMoney(r.hero_profit),
      coachWorstGrade: r.coach_worst_grade
    }));
  }

  getHandById(id) {
    const db = this._getDb();
    const r = db.prepare('SELECT * FROM arena_poker_hands WHERE id = ?').get(id);
    if (!r) return null;

    return {
      id: r.id,
      sessionId: r.session_id,
      handNumber: r.hand_number,
      timestamp: r.timestamp,
      mode: r.mode,
      tableSize: r.table_size,
      smallBlind: r.small_blind,
      bigBlind: r.big_blind,
      heroPosition: r.hero_position,
      heroCards: JSON.parse(r.hero_cards_json),
      board: JSON.parse(r.board_json),
      secondBoard: r.second_board_json ? JSON.parse(r.second_board_json) : null,
      totalPot: roundMoney(r.total_pot),
      heroProfit: roundMoney(r.hero_profit),
      coachWorstGrade: r.coach_worst_grade,
      players: JSON.parse(r.players_json),
      actions: JSON.parse(r.actions_json),
      winners: JSON.parse(r.winners_json)
    };
  }

  getHudCounters(playerKey = 'human') {
    const db = this._getDb();
    const row = db.prepare('SELECT * FROM arena_poker_hud_stats WHERE player_key = ?').get(playerKey);
    if (!row) {
      return {
        handsPlayed: 0,
        vpipCount: 0,
        pfrCount: 0,
        threeBetOpps: 0,
        threeBetCount: 0,
        cbetOpps: 0,
        cbetCount: 0,
        aggressiveActions: 0,
        passiveCalls: 0
      };
    }
    return {
      handsPlayed: row.hands_played,
      vpipCount: row.vpip_count,
      pfrCount: row.pfr_count,
      threeBetOpps: row.three_bet_opps,
      threeBetCount: row.three_bet_count,
      cbetOpps: row.cbet_opps,
      cbetCount: row.cbet_count,
      aggressiveActions: row.aggressive_actions,
      passiveCalls: row.passive_calls
    };
  }

  incrementHudCounters(playerKey = 'human', delta = {}) {
    const db = this._getDb();
    const cur = this.getHudCounters(playerKey);
    const next = {
      handsPlayed: cur.handsPlayed + (delta.handsPlayed || 0),
      vpipCount: cur.vpipCount + (delta.vpipCount || 0),
      pfrCount: cur.pfrCount + (delta.pfrCount || 0),
      threeBetOpps: cur.threeBetOpps + (delta.threeBetOpps || 0),
      threeBetCount: cur.threeBetCount + (delta.threeBetCount || 0),
      cbetOpps: cur.cbetOpps + (delta.cbetOpps || 0),
      cbetCount: cur.cbetCount + (delta.cbetCount || 0),
      aggressiveActions: cur.aggressiveActions + (delta.aggressiveActions || 0),
      passiveCalls: cur.passiveCalls + (delta.passiveCalls || 0)
    };
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO arena_poker_hud_stats (
        player_key, hands_played, vpip_count, pfr_count,
        three_bet_opps, three_bet_count, cbet_opps, cbet_count,
        aggressive_actions, passive_calls, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(player_key) DO UPDATE SET
        hands_played = excluded.hands_played,
        vpip_count = excluded.vpip_count,
        pfr_count = excluded.pfr_count,
        three_bet_opps = excluded.three_bet_opps,
        three_bet_count = excluded.three_bet_count,
        cbet_opps = excluded.cbet_opps,
        cbet_count = excluded.cbet_count,
        aggressive_actions = excluded.aggressive_actions,
        passive_calls = excluded.passive_calls,
        updated_at = excluded.updated_at`
    ).run(
      playerKey,
      next.handsPlayed,
      next.vpipCount,
      next.pfrCount,
      next.threeBetOpps,
      next.threeBetCount,
      next.cbetOpps,
      next.cbetCount,
      next.aggressiveActions,
      next.passiveCalls,
      now
    );

    return formatHudStats(next);
  }
}

export const defaultHandHistoryStore = new HandHistoryStore();
