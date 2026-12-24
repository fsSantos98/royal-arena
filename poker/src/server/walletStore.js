import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { roundMoney } from '../engine/pots.js';
import { initDatabase, DEFAULT_DB_PATH } from './db.js';

export class WalletError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function createTxId() {
  return `tx_${Date.now()}_${randomInt(1000, 9999)}`;
}

function createInitialWallet() {
  const now = new Date().toISOString();
  return {
    version: 1,
    balance: 1000.0,
    currency: 'USD',
    stats: {
      totalDeposited: 1000.0,
      totalWagered: 0.0,
      totalWon: 0.0,
      netProfit: 0.0,
      handsPlayed: 0,
      tournamentsPlayed: 0,
      tournamentsCashed: 0
    },
    transactions: [
      {
        id: createTxId(),
        timestamp: now,
        type: 'INITIAL_GRANT',
        amount: 1000.0,
        balanceAfter: 1000.0,
        description: 'Saldo inicial da carteira'
      }
    ]
  };
}

export class WalletStore {
  constructor(filePath = DEFAULT_DB_PATH) {
    this.filePath = filePath;
    this.isJsonMode = String(filePath).toLowerCase().endsWith('.json');
    this.isSqlite = !this.isJsonMode;
    this._writeQueue = Promise.resolve();
    this._db = null;
    this._sqliteInitialized = false;
  }

  _getDb() {
    if (!this._db) {
      this._db = initDatabase(this.filePath);
    }
    if (!this._sqliteInitialized) {
      this._ensureSqliteSeeded();
      this._sqliteInitialized = true;
    }
    return this._db;
  }

  _ensureSqliteSeeded() {
    const db = this._db;
    const row = db.prepare('SELECT COUNT(*) AS count FROM arena_poker_wallet WHERE id = 1').get();
    if (row && row.count > 0) return;

    // Migração automática de wallet.json no mesmo diretório se existir
    const legacyJsonPath = path.join(path.dirname(path.resolve(this.filePath)), 'wallet.json');
    let seedData = null;
    if (fsSync.existsSync(legacyJsonPath)) {
      try {
        const raw = fsSync.readFileSync(legacyJsonPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.balance === 'number') {
          seedData = parsed;
        }
      } catch {
        seedData = null;
      }
    }

    if (!seedData) {
      seedData = createInitialWallet();
    }

    const now = new Date().toISOString();
    const stats = seedData.stats || {};
    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO arena_poker_wallet (
          id, version, balance, currency,
          total_deposited, total_wagered, total_won, net_profit,
          hands_played, tournaments_played, tournaments_cashed, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        seedData.version || 1,
        roundMoney(seedData.balance ?? 1000.0),
        seedData.currency || 'USD',
        roundMoney(stats.totalDeposited ?? 1000.0),
        roundMoney(stats.totalWagered ?? 0.0),
        roundMoney(stats.totalWon ?? 0.0),
        roundMoney(stats.netProfit ?? 0.0),
        Number(stats.handsPlayed || 0),
        Number(stats.tournamentsPlayed || 0),
        Number(stats.tournamentsCashed || 0),
        now
      );

      const insertTx = db.prepare(
        `INSERT OR IGNORE INTO arena_poker_transactions (id, timestamp, type, amount, balance_after, description)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      const txs = Array.isArray(seedData.transactions) ? seedData.transactions : [];
      for (const tx of txs) {
        insertTx.run(
          tx.id || createTxId(),
          tx.timestamp || now,
          tx.type || 'INITIAL_GRANT',
          roundMoney(tx.amount ?? 0),
          roundMoney(tx.balanceAfter ?? seedData.balance ?? 1000.0),
          tx.description || ''
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  _readSqliteWallet() {
    const db = this._getDb();
    const w = db.prepare('SELECT * FROM arena_poker_wallet WHERE id = 1').get();
    const txs = db
      .prepare(
        `SELECT id, timestamp, type, amount, balance_after AS balanceAfter, description
         FROM arena_poker_transactions
         ORDER BY rowid DESC
         LIMIT 50`
      )
      .all();

    return {
      balance: roundMoney(w.balance),
      currency: w.currency,
      stats: {
        totalDeposited: roundMoney(w.total_deposited),
        totalWagered: roundMoney(w.total_wagered),
        totalWon: roundMoney(w.total_won),
        netProfit: roundMoney(w.net_profit),
        handsPlayed: w.hands_played,
        tournamentsPlayed: w.tournaments_played,
        tournamentsCashed: w.tournaments_cashed
      },
      transactions: txs.map((tx) => ({
        id: tx.id,
        timestamp: tx.timestamp,
        type: tx.type,
        amount: roundMoney(tx.amount),
        balanceAfter: roundMoney(tx.balanceAfter),
        description: tx.description
      }))
    };
  }

  async _ensureLoaded() {
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      return JSON.parse(raw);
    } catch (err) {
      if (err.code === 'ENOENT') {
        const initial = createInitialWallet();
        await this._writeAtomic(initial);
        return initial;
      }
      throw err;
    }
  }

  async _writeAtomic(data) {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp.${process.pid}.${randomInt(1000, 9999)}`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.filePath);
  }

  _withLock(fn) {
    const next = this._writeQueue.then(fn, fn);
    this._writeQueue = next.catch(() => {});
    return next;
  }

  _formatPublicWallet(data) {
    return {
      balance: roundMoney(data.balance),
      currency: data.currency,
      stats: { ...data.stats },
      transactions: data.transactions.slice(-50).reverse()
    };
  }

  async getWallet() {
    if (this.isSqlite) {
      return this._readSqliteWallet();
    }
    const data = await this._ensureLoaded();
    return this._formatPublicWallet(data);
  }

  async getHistory(rawLimit = 100) {
    const limit = Math.max(1, Math.min(500, Number(rawLimit) || 100));
    if (this.isSqlite) {
      const db = this._getDb();
      const rows = db
        .prepare(
          `SELECT timestamp, type, amount, balance_after AS balanceAfter, description
           FROM arena_poker_transactions
           ORDER BY rowid DESC
           LIMIT ?`
        )
        .all(limit)
        .reverse();

      return rows.map((row, idx) => ({
        index: idx,
        timestamp: row.timestamp,
        type: row.type,
        delta: roundMoney(row.amount),
        balance: roundMoney(row.balanceAfter),
        label: row.description
      }));
    }

    const data = await this._ensureLoaded();
    const txs = data.transactions.slice(-limit);
    return txs.map((tx, idx) => ({
      index: idx,
      timestamp: tx.timestamp,
      type: tx.type,
      delta: roundMoney(tx.amount),
      balance: roundMoney(tx.balanceAfter),
      label: tx.description
    }));
  }

  async topUp(rawAmount) {
    const amount = roundMoney(Number(rawAmount));
    if (Number.isNaN(amount) || amount < 100 || amount > 10000) {
      throw new WalletError(
        'INVALID_TOPUP_AMOUNT',
        'O valor de recarga deve estar entre $100 e $10.000.',
        400
      );
    }

    if (this.isSqlite) {
      const db = this._getDb();
      const now = new Date().toISOString();
      db.exec('BEGIN');
      try {
        const w = db.prepare('SELECT balance, total_deposited FROM arena_poker_wallet WHERE id = 1').get();
        const newBalance = roundMoney(w.balance + amount);
        const newDeposited = roundMoney(w.total_deposited + amount);
        db.prepare(
          'UPDATE arena_poker_wallet SET balance = ?, total_deposited = ?, updated_at = ? WHERE id = 1'
        ).run(newBalance, newDeposited, now);
        db.prepare(
          `INSERT INTO arena_poker_transactions (id, timestamp, type, amount, balance_after, description)
           VALUES (?, ?, 'TOP_UP', ?, ?, ?)`
        ).run(
          createTxId(),
          now,
          amount,
          newBalance,
          `Recarga gratuita fictícia (+$${amount.toFixed(2)})`
        );
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this._readSqliteWallet();
    }

    return this._withLock(async () => {
      const data = await this._ensureLoaded();
      data.balance = roundMoney(data.balance + amount);
      data.stats.totalDeposited = roundMoney(data.stats.totalDeposited + amount);
      data.transactions.push({
        id: createTxId(),
        timestamp: new Date().toISOString(),
        type: 'TOP_UP',
        amount,
        balanceAfter: data.balance,
        description: `Recarga gratuita fictícia (+$${amount.toFixed(2)})`
      });
      await this._writeAtomic(data);
      return this._formatPublicWallet(data);
    });
  }

  async debit(rawAmount, type, description) {
    const amount = roundMoney(Number(rawAmount));
    if (Number.isNaN(amount) || amount <= 0) {
      throw new WalletError('INVALID_AMOUNT', 'Valor de débito inválido.', 400);
    }

    if (this.isSqlite) {
      const db = this._getDb();
      const now = new Date().toISOString();
      db.exec('BEGIN');
      try {
        const w = db.prepare('SELECT balance FROM arena_poker_wallet WHERE id = 1').get();
        if (w.balance < amount) {
          throw new WalletError(
            'INSUFFICIENT_FUNDS',
            'Saldo insuficiente na carteira para este buy-in.',
            400
          );
        }
        const newBalance = roundMoney(w.balance - amount);
        db.prepare('UPDATE arena_poker_wallet SET balance = ?, updated_at = ? WHERE id = 1').run(
          newBalance,
          now
        );
        db.prepare(
          `INSERT INTO arena_poker_transactions (id, timestamp, type, amount, balance_after, description)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(createTxId(), now, type, -amount, newBalance, description);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this._readSqliteWallet();
    }

    return this._withLock(async () => {
      const data = await this._ensureLoaded();
      if (data.balance < amount) {
        throw new WalletError(
          'INSUFFICIENT_FUNDS',
          'Saldo insuficiente na carteira para este buy-in.',
          400
        );
      }
      data.balance = roundMoney(data.balance - amount);
      data.transactions.push({
        id: createTxId(),
        timestamp: new Date().toISOString(),
        type,
        amount: -amount,
        balanceAfter: data.balance,
        description
      });
      await this._writeAtomic(data);
      return this._formatPublicWallet(data);
    });
  }

  async credit(rawAmount, type, description) {
    const amount = roundMoney(Number(rawAmount));
    if (Number.isNaN(amount) || amount < 0) {
      throw new WalletError('INVALID_AMOUNT', 'Valor de crédito inválido.', 400);
    }
    if (amount === 0) {
      return this.getWallet();
    }

    if (this.isSqlite) {
      const db = this._getDb();
      const now = new Date().toISOString();
      db.exec('BEGIN');
      try {
        const w = db.prepare('SELECT balance FROM arena_poker_wallet WHERE id = 1').get();
        const newBalance = roundMoney(w.balance + amount);
        db.prepare('UPDATE arena_poker_wallet SET balance = ?, updated_at = ? WHERE id = 1').run(
          newBalance,
          now
        );
        db.prepare(
          `INSERT INTO arena_poker_transactions (id, timestamp, type, amount, balance_after, description)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(createTxId(), now, type, amount, newBalance, description);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this._readSqliteWallet();
    }

    return this._withLock(async () => {
      const data = await this._ensureLoaded();
      data.balance = roundMoney(data.balance + amount);
      data.transactions.push({
        id: createTxId(),
        timestamp: new Date().toISOString(),
        type,
        amount,
        balanceAfter: data.balance,
        description
      });
      await this._writeAtomic(data);
      return this._formatPublicWallet(data);
    });
  }

  async recordHandStats({ wagered = 0, won = 0 }) {
    if (this.isSqlite) {
      const db = this._getDb();
      const now = new Date().toISOString();
      db.exec('BEGIN');
      try {
        const w = db
          .prepare('SELECT total_wagered, total_won, hands_played FROM arena_poker_wallet WHERE id = 1')
          .get();
        const newWagered = roundMoney(w.total_wagered + wagered);
        const newWon = roundMoney(w.total_won + won);
        const newProfit = roundMoney(newWon - newWagered);
        db.prepare(
          `UPDATE arena_poker_wallet
           SET hands_played = ?, total_wagered = ?, total_won = ?, net_profit = ?, updated_at = ?
           WHERE id = 1`
        ).run(w.hands_played + 1, newWagered, newWon, newProfit, now);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this._readSqliteWallet();
    }

    return this._withLock(async () => {
      const data = await this._ensureLoaded();
      data.stats.handsPlayed += 1;
      data.stats.totalWagered = roundMoney(data.stats.totalWagered + wagered);
      data.stats.totalWon = roundMoney(data.stats.totalWon + won);
      data.stats.netProfit = roundMoney(data.stats.totalWon - data.stats.totalWagered);
      await this._writeAtomic(data);
      return this._formatPublicWallet(data);
    });
  }

  async recordTournamentStats({ cashed = false }) {
    if (this.isSqlite) {
      const db = this._getDb();
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE arena_poker_wallet
         SET tournaments_played = tournaments_played + 1,
             tournaments_cashed = tournaments_cashed + ?,
             updated_at = ?
         WHERE id = 1`
      ).run(cashed ? 1 : 0, now);
      return this._readSqliteWallet();
    }

    return this._withLock(async () => {
      const data = await this._ensureLoaded();
      data.stats.tournamentsPlayed += 1;
      if (cashed) {
        data.stats.tournamentsCashed += 1;
      }
      await this._writeAtomic(data);
      return this._formatPublicWallet(data);
    });
  }
}

export const defaultWalletStore = new WalletStore();
