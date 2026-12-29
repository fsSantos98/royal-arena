import crypto from 'node:crypto';
import { defaultArenaStore } from './arenaStore.js';

export const QUICK_REACTIONS = [
  { id: 'nice', emoji: '👏', label: 'Bela jogada!' },
  { id: 'fire', emoji: '🔥', label: 'Pegando fogo!' },
  { id: 'bluff', emoji: '🃏', label: 'Blefe!' },
  { id: 'check', emoji: '⚔️', label: 'Cuidado!' },
  { id: 'luck', emoji: '🍀', label: 'Que sorte!' },
  { id: 'rematch', emoji: '🔁', label: 'Revanche!' },
];

const VALID_GAMES = new Set(['POKER', 'CHESS', 'CHECKERS', 'LUDO', 'POOL']);

function normalizeRoomKey(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]/g, '')
    .slice(0, 64);
  return clean || null;
}

function normalizePlayerTag(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 36);
}

function makePairKey(a, b) {
  const normA = normalizePlayerTag(a).toLowerCase();
  const normB = normalizePlayerTag(b).toLowerCase();
  if (!normA || !normB || normA === normB) return null;
  return normA < normB ? [normA, normB] : [normB, normA];
}

function writeSse(res, eventName, payload) {
  if (!res || res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

export class SocialHub {
  constructor(db = defaultArenaStore?.db || null) {
    this.channels = new Map(); // roomKey -> { messages: [], clients: Set<{res, spectator, name}>, updatedAt }
    this.roomProviders = new Map(); // game -> () => Array<RoomSummary>
    this.db = db;
    this._initSchema();
  }

  _initSchema() {
    if (!this.db) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS arena_rivalries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pair_key TEXT NOT NULL,
        player_a TEXT NOT NULL,
        player_b TEXT NOT NULL,
        game TEXT NOT NULL,
        wins_a INTEGER NOT NULL DEFAULT 0,
        wins_b INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        last_score TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        UNIQUE(pair_key, game)
      );
    `);
  }

  registerRoomProvider(game, listFn) {
    const key = String(game || '').toUpperCase();
    if (!VALID_GAMES.has(key) || typeof listFn !== 'function') return;
    this.roomProviders.set(key, listFn);
  }

  listAllActiveRooms() {
    const out = [];
    for (const [game, listFn] of this.roomProviders.entries()) {
      try {
        const rooms = listFn() || [];
        for (const r of rooms) {
          if (!r || !r.code) continue;
          const roomKey = `${game.toLowerCase()}:${String(r.code).toLowerCase()}`;
          const channel = this.channels.get(roomKey);
          const socialSpectators = channel ? this._countSpectators(channel) : 0;
          out.push({
            game,
            code: r.code,
            name: r.name || `${game} · ${r.code}`,
            mode: r.mode || 'LIVE',
            status: r.status || 'WAITING',
            players: Number(r.players || 0),
            maxPlayers: Number(r.maxPlayers || 2),
            spectators: Math.max(Number(r.spectators || 0), socialSpectators),
            joinPath: r.joinPath || `/${game.toLowerCase()}/?sala=${encodeURIComponent(r.code)}`,
            watchPath: r.watchPath || `/${game.toLowerCase()}/?sala=${encodeURIComponent(r.code)}&watch=1`,
            seriesText: r.seriesText || '',
            createdAt: r.createdAt || null,
          });
        }
      } catch {
        // Keep other arenas resilient
      }
    }
    return out;
  }

  _getOrCreateChannel(roomKey) {
    let ch = this.channels.get(roomKey);
    if (!ch) {
      ch = {
        roomKey,
        messages: [],
        clients: new Set(),
        updatedAt: Date.now(),
      };
      this.channels.set(roomKey, ch);
    }
    return ch;
  }

  _countSpectators(ch) {
    let count = 0;
    for (const client of ch.clients) {
      if (client.spectator) count++;
    }
    return count;
  }

  _broadcast(ch, eventName, payload) {
    ch.updatedAt = Date.now();
    for (const client of [...ch.clients]) {
      if (!writeSse(client.res, eventName, payload)) {
        ch.clients.delete(client);
      }
    }
  }

  attachStream(rawRoomKey, res, { spectator = false, name = 'Visitante' } = {}) {
    const roomKey = normalizeRoomKey(rawRoomKey);
    if (!roomKey) return false;
    const ch = this._getOrCreateChannel(roomKey);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const client = {
      res,
      spectator: Boolean(spectator),
      name: normalizePlayerTag(name) || 'Visitante',
    };
    ch.clients.add(client);

    writeSse(res, 'init', {
      roomKey,
      messages: ch.messages,
      spectators: this._countSpectators(ch),
      connected: ch.clients.size,
      quickReactions: QUICK_REACTIONS,
    });

    this._broadcast(ch, 'presence', {
      spectators: this._countSpectators(ch),
      connected: ch.clients.size,
    });

    const keepalive = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(keepalive);
        return;
      }
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepalive);
      }
    }, 20000);
    if (typeof keepalive.unref === 'function') keepalive.unref();

    res.on('close', () => {
      clearInterval(keepalive);
      ch.clients.delete(client);
      if (ch.clients.size > 0) {
        this._broadcast(ch, 'presence', {
          spectators: this._countSpectators(ch),
          connected: ch.clients.size,
        });
      }
    });

    return true;
  }

  postChat(rawRoomKey, { sender = 'Jogador', handle = '', avatar = '🦊', text = '' } = {}) {
    const roomKey = normalizeRoomKey(rawRoomKey);
    if (!roomKey) return { ok: false, error: 'Sala inválida.' };
    const cleanText = String(text || '').trim().replace(/\s+/g, ' ').slice(0, 180);
    if (!cleanText) return { ok: false, error: 'Mensagem vazia.' };

    const ch = this._getOrCreateChannel(roomKey);
    const msg = {
      id: `msg_${Date.now().toString(36)}_${crypto.randomInt(100, 999)}`,
      sender: normalizePlayerTag(sender) || 'Jogador',
      handle: String(handle || '').trim().slice(0, 24),
      avatar: String(avatar || '🦊').slice(0, 8),
      text: cleanText,
      createdAt: new Date().toISOString(),
    };
    ch.messages.push(msg);
    if (ch.messages.length > 50) ch.messages.splice(0, ch.messages.length - 50);

    this._broadcast(ch, 'chat', msg);
    return { ok: true, message: msg };
  }

  postReaction(rawRoomKey, { sender = 'Jogador', avatar = '🦊', reactionId = 'nice' } = {}) {
    const roomKey = normalizeRoomKey(rawRoomKey);
    if (!roomKey) return { ok: false, error: 'Sala inválida.' };
    const found = QUICK_REACTIONS.find((r) => r.id === reactionId) || QUICK_REACTIONS[0];

    const ch = this._getOrCreateChannel(roomKey);
    const reaction = {
      id: `rx_${Date.now().toString(36)}_${crypto.randomInt(100, 999)}`,
      sender: normalizePlayerTag(sender) || 'Jogador',
      avatar: String(avatar || '🦊').slice(0, 8),
      reactionId: found.id,
      emoji: found.emoji,
      label: found.label,
      createdAt: new Date().toISOString(),
    };
    this._broadcast(ch, 'reaction', reaction);
    return { ok: true, reaction };
  }

  recordRivalryMatch({ playerA, playerB, winner = 'DRAW', game = 'CHESS', scoreText = '' } = {}) {
    const g = String(game || '').toUpperCase();
    if (!VALID_GAMES.has(g)) return { ok: false, error: 'Jogo inválido.' };
    const nameA = normalizePlayerTag(playerA);
    const nameB = normalizePlayerTag(playerB);
    const pair = makePairKey(nameA, nameB);
    if (!pair) return { ok: false, error: 'Jogadores precisam ser distintos.' };

    const [keyA, keyB] = pair;
    const pairKey = `${keyA}::${keyB}`;
    const canonicalA = nameA.toLowerCase() === keyA ? nameA : nameB;
    const canonicalB = nameA.toLowerCase() === keyA ? nameB : nameA;

    const winNorm = normalizePlayerTag(winner).toLowerCase();
    let incA = 0;
    let incB = 0;
    let incDraw = 0;
    if (!winNorm || winNorm === 'draw' || winNorm === 'empate') {
      incDraw = 1;
    } else if (winNorm === keyA) {
      incA = 1;
    } else if (winNorm === keyB) {
      incB = 1;
    } else {
      incDraw = 1;
    }

    const now = new Date().toISOString();
    const safeScore = String(scoreText || '').trim().slice(0, 40);

    if (!this.db) {
      return { ok: true, pairKey, playerA: canonicalA, playerB: canonicalB, game: g };
    }

    const existing = this.db
      .prepare('SELECT id, wins_a, wins_b, draws FROM arena_rivalries WHERE pair_key = ? AND game = ?')
      .get(pairKey, g);

    if (existing) {
      this.db
        .prepare(
          `UPDATE arena_rivalries
           SET player_a = ?, player_b = ?, wins_a = wins_a + ?, wins_b = wins_b + ?, draws = draws + ?, last_score = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(canonicalA, canonicalB, incA, incB, incDraw, safeScore, now, existing.id);
    } else {
      this.db
        .prepare(
          `INSERT INTO arena_rivalries (pair_key, player_a, player_b, game, wins_a, wins_b, draws, last_score, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(pairKey, canonicalA, canonicalB, g, incA, incB, incDraw, safeScore, now);
    }

    const updated = this.db
      .prepare('SELECT * FROM arena_rivalries WHERE pair_key = ? AND game = ?')
      .get(pairKey, g);

    return { ok: true, rivalry: this._formatRivalryRow(updated) };
  }

  listRivalries(playerFilter = '') {
    if (!this.db) return [];
    const filter = normalizePlayerTag(playerFilter).toLowerCase();
    const rows = this.db
      .prepare('SELECT * FROM arena_rivalries ORDER BY updated_at DESC LIMIT 60')
      .all();

    return rows
      .map((r) => this._formatRivalryRow(r))
      .filter((r) => {
        if (!filter) return true;
        return r.playerA.toLowerCase().includes(filter) || r.playerB.toLowerCase().includes(filter);
      });
  }

  _formatRivalryRow(row) {
    return {
      id: row.id,
      pairKey: row.pair_key,
      playerA: row.player_a,
      playerB: row.player_b,
      game: row.game,
      winsA: Number(row.wins_a || 0),
      winsB: Number(row.wins_b || 0),
      draws: Number(row.draws || 0),
      totalMatches: Number(row.wins_a || 0) + Number(row.wins_b || 0) + Number(row.draws || 0),
      lastScore: row.last_score || '',
      updatedAt: row.updated_at,
    };
  }
}

export const defaultSocialHub = new SocialHub(defaultArenaStore?.db || null);
