import { api } from './api.js';

const STAKE_BOUNDS = {
  MICRO: { min: 20, max: 100, step: 5, def: 100 },
  LOW: { min: 100, max: 500, step: 10, def: 250 },
  HIGH: { min: 500, max: 2500, step: 50, def: 1000 },
};

const TX_LABELS = {
  INITIAL_GRANT: 'Bônus Inicial',
  TOP_UP: 'Recarga',
  CASH_BUY_IN: 'Buy-in Cash',
  CASH_REBUY: 'Rebuy Cash',
  CASH_CASHOUT: 'Cash-Out',
  TOURNAMENT_BUY_IN: 'Inscrição Torneio',
  TOURNAMENT_PRIZE: 'Prêmio Torneio',
};

export function formatMoney(val) {
  const num = Number(val || 0);
  const sign = num < 0 ? '-' : '';
  return sign + '$' + Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export class LobbyController {
  constructor({ onGameStarted, onResumeSession, onLanJoined, onOpenHistory, onOpenRanges, showToast }) {
    this.onGameStarted = onGameStarted;
    this.onResumeSession = onResumeSession;
    this.onLanJoined = onLanJoined;
    this.onOpenHistory = onOpenHistory;
    this.onOpenRanges = onOpenRanges;
    this.showToast = showToast;
    this.selectedTournamentBuyIn = 50;
    this.wallet = null;
    this.activeGameState = null;
    this.chartPoints = [];
    this.chartCoords = [];

    this._bindEvents();
  }

  _bindEvents() {
    // Mode tabs
    document.querySelectorAll('.mode-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        document.querySelectorAll('.mode-tab').forEach((t) => {
          const isActive = t.dataset.tab === target;
          t.classList.toggle('active', isActive);
          t.setAttribute('aria-selected', String(isActive));
        });
        document.querySelectorAll('.mode-panel').forEach((p) => {
          p.classList.toggle('active', p.id === `panel-${target}`);
        });

        if (target === 'lan') {
          this.loadLanInfo();
          this.loadRooms();
        }
      });
    });

    // Lobby Quick Tools (History & Ranges)
    document.getElementById('btn-open-history')?.addEventListener('click', () => {
      if (this.onOpenHistory) this.onOpenHistory();
    });
    document.getElementById('btn-open-ranges-lobby')?.addEventListener('click', () => {
      if (this.onOpenRanges) this.onOpenRanges();
    });

    // Resume active session banner
    document.getElementById('btn-resume-active-session')?.addEventListener('click', async () => {
      if (this.activeGameState && this.onResumeSession) {
        this.onResumeSession(this.activeGameState);
        return;
      }
      try {
        const res = await api.getGameState();
        if (res.gameState && this.onResumeSession) {
          this.setActiveSession(res.gameState);
          this.onResumeSession(res.gameState);
        } else {
          this.hideActiveSession();
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // Top-up buttons
    document.querySelectorAll('.topup-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const amount = Number(btn.dataset.amount);
        btn.disabled = true;
        try {
          const res = await api.topUpWallet(amount);
          this.renderWallet(res.wallet);
          this.loadWalletHistory();
          this.showToast(`+${formatMoney(amount)} adicionados à carteira!`, 'success');
        } catch (err) {
          this.showToast(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Cash Game stake cards
    document.querySelectorAll('#cash-stakes .select-card').forEach((card) => {
      card.addEventListener('click', () => {
        document.querySelectorAll('#cash-stakes .select-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        const radio = card.querySelector('input[type="radio"]');
        if (radio) {
          radio.checked = true;
          this._updateCashBuyInBounds(radio.value);
        }
      });
    });

    // Cash buy-in slider & numeric input sync
    const rangeEl = document.getElementById('cash-buyin-range');
    const inputEl = document.getElementById('cash-buyin-input');
    const displayEl = document.getElementById('cash-buyin-display');

    const syncCashBuyIn = (val) => {
      const stakeId = document.querySelector('input[name="stakeId"]:checked')?.value || 'MICRO';
      const bounds = STAKE_BOUNDS[stakeId];
      const clamped = Math.max(bounds.min, Math.min(bounds.max, Number(val) || bounds.min));
      rangeEl.value = clamped;
      inputEl.value = clamped;
      displayEl.textContent = formatMoney(clamped);
    };

    rangeEl.addEventListener('input', (e) => syncCashBuyIn(e.target.value));
    inputEl.addEventListener('change', (e) => syncCashBuyIn(e.target.value));

    // Tournament format cards
    document.querySelectorAll('#tournament-formats .select-card').forEach((card) => {
      card.addEventListener('click', () => {
        document.querySelectorAll('#tournament-formats .select-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        const radio = card.querySelector('input[type="radio"]');
        if (radio) radio.checked = true;
      });
    });

    // Tournament buy-in pills
    const btnStartTournament = document.getElementById('btn-start-tournament');
    document.querySelectorAll('#tournament-buyins .pill-btn').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('#tournament-buyins .pill-btn').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        this.selectedTournamentBuyIn = Number(pill.dataset.buyin);
        btnStartTournament.textContent = `Inscrever-se no Torneio ($${this.selectedTournamentBuyIn})`;
      });
    });

    // Start Cash Game
    document.getElementById('btn-start-cash').addEventListener('click', () => {
      const stakeId = document.querySelector('input[name="stakeId"]:checked')?.value || 'MICRO';
      const tableSize = document.getElementById('cash-table-size').value;
      const buyIn = Number(document.getElementById('cash-buyin-input').value);
      const opponentProfile = document.getElementById('cash-opponent').value;
      const coachEnabled = document.getElementById('cash-coach').checked;
      const runItTwice = Boolean(document.getElementById('cash-run-it-twice')?.checked);

      this._startSession({
        mode: 'CASH',
        tableSize,
        stakeId,
        buyIn,
        opponentProfile,
        coachEnabled,
        runItTwice,
      }, 'btn-start-cash');
    });

    // Start Tournament
    btnStartTournament.addEventListener('click', () => {
      const tournamentType = document.querySelector('input[name="tournamentType"]:checked')?.value || 'SNG_6MAX';
      const opponentProfile = document.getElementById('tournament-opponent').value;
      const coachEnabled = document.getElementById('tournament-coach').checked;

      this._startSession({
        mode: 'TOURNAMENT',
        tableSize: '6MAX',
        tournamentType,
        tournamentBuyIn: this.selectedTournamentBuyIn,
        opponentProfile,
        coachEnabled,
      }, 'btn-start-tournament');
    });

    // Start Training
    document.getElementById('btn-start-training').addEventListener('click', () => {
      const tableSize = document.getElementById('training-table-size').value;
      const opponentProfile = document.getElementById('training-opponent').value;

      this._startSession({
        mode: 'TRAINING',
        tableSize,
        opponentProfile,
        coachEnabled: true,
      }, 'btn-start-training');
    });

    // Spot Trainer buttons
    document.querySelectorAll('.btn-start-spot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spotId = btn.dataset.spot;
        this._startSession({
          mode: 'SPOT_TRAINER',
          tableSize: '6MAX',
          spotId,
          coachEnabled: true,
          opponentProfile: 'GRANDMASTER_GTO',
        });
      });
    });

    // Arcade: All-In or Fold (Turbo)
    document.getElementById('btn-start-aof')?.addEventListener('click', () => {
      this._startSession({
        mode: 'ALL_IN_OR_FOLD',
        tableSize: '4MAX',
        opponentProfile: 'MIXED',
        coachEnabled: false,
      }, 'btn-start-aof');
    });

    // Arcade: Boss Rush (Torre dos Mestres)
    document.getElementById('btn-start-boss-rush')?.addEventListener('click', () => {
      this._startSession({
        mode: 'BOSS_RUSH',
        tableSize: 'HEADS_UP',
        coachEnabled: false,
      }, 'btn-start-boss-rush');
    });

    // LAN Multiplayer Events
    document.getElementById('btn-copy-lan-url')?.addEventListener('click', async () => {
      const urlText = document.getElementById('lan-primary-url')?.textContent || '';
      if (!urlText.startsWith('http')) return;
      try {
        await navigator.clipboard.writeText(urlText);
        this.showToast('Link LAN copiado para a área de transferência!', 'success');
      } catch {
        this.showToast(`Copie o endereço: ${urlText}`, 'info');
      }
    });

    document.getElementById('btn-refresh-rooms')?.addEventListener('click', () => {
      this.loadRooms();
    });

    document.getElementById('btn-create-room')?.addEventListener('click', () => {
      this._handleCreateRoom();
    });

    document.getElementById('btn-join-by-code')?.addEventListener('click', () => {
      const code = document.getElementById('lan-join-code').value.trim();
      if (!code) {
        this.showToast('Informe o código ou ID da sala.', 'error');
        return;
      }
      this._handleJoinRoom(code);
    });

    // Bankroll Chart Hover
    const canvas = document.getElementById('bankroll-chart');
    const tooltip = document.getElementById('chart-tooltip');
    if (canvas && tooltip) {
      canvas.addEventListener('mousemove', (e) => {
        if (!this.chartCoords.length) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const mx = (e.clientX - rect.left) * scaleX;

        let closest = this.chartCoords[0];
        let minDist = Infinity;
        for (const pt of this.chartCoords) {
          const d = Math.abs(pt.x - mx);
          if (d < minDist) {
            minDist = d;
            closest = pt;
          }
        }

        if (minDist < 28) {
          tooltip.hidden = false;
          const sign = closest.raw.delta >= 0 ? '+' : '-';
          tooltip.innerHTML = `
            <strong>${formatMoney(closest.raw.balance)}</strong>
            <span>${closest.raw.label || closest.raw.type} (${sign}${formatMoney(Math.abs(closest.raw.delta || 0))})</span>
          `;
          tooltip.style.left = `${Math.min(rect.width - 150, Math.max(8, e.clientX - rect.left - 65))}px`;
          tooltip.style.top = `${Math.max(4, (closest.y / canvas.height) * rect.height - 46)}px`;
        } else {
          tooltip.hidden = true;
        }
      });

      canvas.addEventListener('mouseleave', () => {
        tooltip.hidden = true;
      });
    }
  }

  _updateCashBuyInBounds(stakeId) {
    const bounds = STAKE_BOUNDS[stakeId] || STAKE_BOUNDS.MICRO;
    const rangeEl = document.getElementById('cash-buyin-range');
    const inputEl = document.getElementById('cash-buyin-input');
    const displayEl = document.getElementById('cash-buyin-display');

    rangeEl.min = bounds.min;
    rangeEl.max = bounds.max;
    rangeEl.step = bounds.step;
    rangeEl.value = bounds.def;

    inputEl.min = bounds.min;
    inputEl.max = bounds.max;
    inputEl.step = bounds.step;
    inputEl.value = bounds.def;

    displayEl.textContent = formatMoney(bounds.def);
  }

  setActiveSession(gameState) {
    this.activeGameState = gameState || null;
    const banner = document.getElementById('poker-resume-banner');
    if (!banner) return;
    if (!gameState) {
      banner.hidden = true;
      return;
    }
    const titleEl = document.getElementById('poker-resume-title');
    const metaEl = document.getElementById('poker-resume-meta');
    const modeLabel = gameState.mode === 'TOURNAMENT'
      ? 'Torneio em andamento'
      : gameState.mode === 'BOSS_RUSH'
        ? 'Boss Rush em andamento'
        : gameState.mode === 'TRAINING'
          ? 'Treino GTO em andamento'
          : 'Cash Game em andamento';
    const handNum = gameState.handNumber ? `Mão #${gameState.handNumber}` : 'Sessão ativa';
    const human = (gameState.players || []).find((p) => p.isHuman);
    const stackTxt = human ? ` • Stack ${formatMoney(human.stack)}` : '';
    if (titleEl) titleEl.textContent = modeLabel;
    if (metaEl) metaEl.textContent = `${handNum}${stackTxt} — Clique para retornar à mesa.`;
    banner.hidden = false;
  }

  hideActiveSession() {
    this.setActiveSession(null);
  }

  async _startSession(payload, btnId) {
    const btn = btnId ? document.getElementById(btnId) : null;
    if (btn) btn.disabled = true;
    try {
      const res = await api.startGame(payload);
      if (res.wallet) this.renderWallet(res.wallet);
      this.hideActiveSession();
      this.onGameStarted(res.gameState, res.wallet);
    } catch (err) {
      const msg = String(err.message || '');
      const isConflict = err.status === 409 || /ativa|active|já existe/i.test(msg);
      if (isConflict) {
        try {
          const stateRes = await api.getGameState();
          if (stateRes.gameState) {
            this.setActiveSession(stateRes.gameState);
            this.showToast('Você já possui uma mesa ativa — use "Continuar Mesa Ativa".', 'info');
            document.getElementById('poker-resume-banner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
        } catch {
          // fallback toast below
        }
      }
      this.showToast(msg, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async loadWallet() {
    try {
      const res = await api.getWallet();
      this.renderWallet(res.wallet);
      this.loadWalletHistory();
    } catch (err) {
      this.showToast(`Erro ao carregar carteira: ${err.message}`, 'error');
    }
  }

  async loadWalletHistory() {
    try {
      const res = await api.getWalletHistory(100);
      this.chartPoints = res.points || [];
      this._renderBankrollChart(this.chartPoints);
    } catch {
      // Ignore silent chart load error
    }
  }

  _renderBankrollChart(points) {
    const canvas = document.getElementById('bankroll-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    this.chartCoords = [];

    const deltaPill = document.getElementById('chart-delta-pill');
    if (!points.length) {
      ctx.fillStyle = '#64748b';
      ctx.font = '13px sans-serif';
      ctx.fillText('Sem histórico de bankroll suficiente.', 20, h / 2);
      if (deltaPill) deltaPill.textContent = '--';
      return;
    }

    const values = points.map((p) => Number(p.balance || 0));
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = Math.max(10, maxVal - minVal);
    const padX = 16;
    const padY = 18;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const gy = padY + (plotH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(padX, gy);
      ctx.lineTo(w - padX, gy);
      ctx.stroke();
    }

    const coords = points.map((p, idx) => {
      const x = points.length === 1 ? padX + plotW / 2 : padX + (idx / (points.length - 1)) * plotW;
      const y = padY + plotH - ((Number(p.balance) - minVal) / span) * plotH;
      return { x, y, raw: p };
    });
    this.chartCoords = coords;

    // Area fill
    const grad = ctx.createLinearGradient(0, padY, 0, h - padY);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.34)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0.02)');

    ctx.beginPath();
    ctx.moveTo(coords[0].x, h - padY);
    coords.forEach((pt) => ctx.lineTo(pt.x, pt.y));
    ctx.lineTo(coords[coords.length - 1].x, h - padY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Chart Line
    ctx.beginPath();
    coords.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = 'rgba(16, 185, 129, 0.45)';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Dots
    coords.forEach((pt, idx) => {
      const isLast = idx === coords.length - 1;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isLast ? 4.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isLast ? '#e5b85c' : '#34d399';
      ctx.fill();
    });

    if (deltaPill && points.length >= 1) {
      const first = values[0];
      const last = values[values.length - 1];
      const diff = last - first;
      const sign = diff >= 0 ? '+' : '-';
      deltaPill.textContent = `${sign}${formatMoney(Math.abs(diff))}`;
      deltaPill.className = `chart-delta-pill ${diff >= 0 ? 'pos' : 'neg'}`;
    }
  }

  async loadLanInfo() {
    try {
      const res = await api.getNetworkInfo();
      const urlEl = document.getElementById('lan-primary-url');
      if (urlEl) urlEl.textContent = res.primaryUrl || `http://localhost:${res.port || 3000}`;
    } catch {
      const urlEl = document.getElementById('lan-primary-url');
      if (urlEl) urlEl.textContent = window.location.origin;
    }
  }

  async loadRooms() {
    const list = document.getElementById('lan-rooms-list');
    if (!list) return;
    list.innerHTML = '<div class="empty-cell">Buscando salas na rede...</div>';

    try {
      const res = await api.getRooms();
      const rooms = res.rooms || [];
      if (!rooms.length) {
        list.innerHTML = '<div class="empty-cell">Nenhuma sala LAN ativa. Crie uma ao lado!</div>';
        return;
      }

      list.innerHTML = rooms
        .map((r) => `
          <div class="lan-room-item">
            <div class="lan-room-meta">
              <strong>${this._escapeHtml(r.name)} <span class="lan-code-tag">${r.code}</span></strong>
              <span>${r.mode === 'TOURNAMENT' ? 'Sit & Go' : `Stakes ${r.stakes}`} • ${r.tableSize} • ${r.playerCount}/${r.maxPlayers} jog.${r.shotClockSec ? ` • ${r.shotClockSec}s` : ''}</span>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-neon-cyan btn-sm btn-join-room" data-room-id="${r.id}">
                Entrar
              </button>
              <button type="button" class="btn btn-outline btn-sm btn-watch-room" data-room-code="${r.code}" data-room-id="${r.id}">
                Assistir
              </button>
            </div>
          </div>
        `)
        .join('');

      list.querySelectorAll('.btn-join-room').forEach((btn) => {
        btn.addEventListener('click', () => this._handleJoinRoom(btn.dataset.roomId));
      });
      list.querySelectorAll('.btn-watch-room').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (this.onLanSpectate) {
            this.onLanSpectate(btn.dataset.roomId, btn.dataset.roomCode);
          }
        });
      });
    } catch (err) {
      list.innerHTML = `<div class="empty-cell">Erro: ${err.message}</div>`;
    }
  }

  async _handleCreateRoom() {
    const btn = document.getElementById('btn-create-room');
    const mode = document.getElementById('lan-mode')?.value || 'CASH';
    const shotClockSec = Number(document.getElementById('lan-shot-clock')?.value || 0);
    const payload = {
      name: document.getElementById('lan-room-name').value.trim() || 'Arena dos Amigos',
      hostName: document.getElementById('lan-host-name').value.trim() || 'Host',
      mode,
      stakeId: document.getElementById('lan-stake').value,
      tableSize: document.getElementById('lan-table-size').value,
      buyIn: Number(document.getElementById('lan-host-buyin').value) || 250,
      fillWithAi: Boolean(document.getElementById('lan-fill-ai').checked),
      shotClockSec,
    };

    if (btn) btn.disabled = true;
    try {
      const res = await api.createRoom(payload);
      this.showToast(`Sala ${res.room.code} criada!`, 'success');
      if (this.onLanJoined) {
        this.onLanJoined(res.room, res.playerId, res.gameState, { openShare: true });
      }
    } catch (err) {
      this.showToast(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async _handleJoinRoom(idOrCode, savedPlayerId = '') {
    const playerName = document.getElementById('lan-join-name').value.trim() || 'Jogador';
    const buyIn = Number(document.getElementById('lan-host-buyin').value) || 200;

    try {
      const res = await api.joinRoom(idOrCode, { playerName, buyIn, playerId: savedPlayerId || undefined });
      this.showToast(`Conectado à sala ${res.room.code}!`, 'success');
      if (this.onLanJoined) {
        this.onLanJoined(res.room, res.playerId, res.gameState);
      }
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  renderWallet(wallet) {
    if (!wallet) return;
    this.wallet = wallet;

    const formatted = formatMoney(wallet.balance);
    document.getElementById('header-balance').textContent = formatted;
    document.getElementById('lobby-balance').textContent = formatted;

    const stats = wallet.stats || {};
    const netEl = document.getElementById('stat-net-profit');
    const net = Number(stats.netProfit || 0);
    netEl.textContent = (net >= 0 ? '+' : '-') + formatMoney(Math.abs(net));
    netEl.classList.toggle('positive', net > 0);
    netEl.classList.toggle('negative', net < 0);

    document.getElementById('stat-hands').textContent = String(stats.handsPlayed || 0);
    document.getElementById('stat-won').textContent = formatMoney(stats.totalWon || 0);
    document.getElementById('stat-tournaments').textContent =
      `${stats.tournamentsPlayed || 0} (${stats.tournamentsCashed || 0})`;

    this._renderTransactions(wallet.transactions || []);
  }

  _renderTransactions(transactions) {
    const tbody = document.getElementById('tx-table-body');
    if (!transactions.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">Nenhuma transação registrada ainda.</td></tr>';
      return;
    }

    const rows = transactions.slice(0, 50).map((tx) => {
      const dateStr = tx.timestamp
        ? new Date(tx.timestamp).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
        : '-';
      const isPos = Number(tx.amount) >= 0;
      const sign = isPos ? '+' : '-';
      const cls = isPos ? 'tx-amount-pos' : 'tx-amount-neg';
      const label = TX_LABELS[tx.type] || tx.type;

      return `
        <tr>
          <td>${dateStr}</td>
          <td><span class="tx-type-badge">${label}</span></td>
          <td>${this._escapeHtml(tx.description || '')}</td>
          <td class="text-right ${cls}">${sign}${formatMoney(Math.abs(tx.amount))}</td>
          <td class="text-right">${formatMoney(tx.balanceAfter)}</td>
        </tr>
      `;
    });

    tbody.innerHTML = rows.join('');
  }

  _escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }
}
