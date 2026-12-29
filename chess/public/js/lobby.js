/**
 * Royal Chess Arena — Lobby, Perfil Gamer, Modos, Torneios, Histórico & LAN
 */

import { api } from './api.js';
import { showToast, confirmAction, escapeHtml } from './modals.js';
import { resolveBestPlayerName } from '/portal/friends-room-kit.js';

const SVG_ICONS = {
  swords: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" x2="19" y1="19" y2="13"/><line x1="16" x2="20" y1="16" y2="20"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" x2="9" y1="14" y2="18"/><line x1="7" x2="4" y1="17" y2="20"/></svg>`,
  crown: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/></svg>`,
  play: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>`,
  book: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
  bolt: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  trophy: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  history: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>`,
  globe: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
  edit: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
  shuffle: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 3 21 3 21 8"/><line x1="4" x2="21" y1="20" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" x2="21" y1="15" y2="21"/><line x1="4" x2="9" y1="4" y2="9"/></svg>`,
  refresh: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
  copy: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  plus: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
  door: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/></svg>`,
};

export const BOTS = [
  {
    id: 'BEGINNER_800',
    name: 'Novato da Taverna',
    elo: 800,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="10" fill="#1b202d" stroke="#78849e" stroke-width="1.5"/><circle cx="20" cy="14" r="4.5" fill="#cbd5e1"/><path d="M14 29c0-4.2 2.7-7.2 6-7.2s6 3 6 7.2H14z" fill="#94a3b8"/><path d="M12 31h16" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/></svg>`,
    desc: 'Comete imprecisões táticas ocasionais. Ideal para aquecer.',
  },
  {
    id: 'CLUB_1200',
    name: 'Jogador de Clube',
    elo: 1200,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="10" fill="#17232c" stroke="#38bdf8" stroke-width="1.5"/><path d="M13 30h14l-1.5-5.5c2.2-2.6 2.5-7-.5-10.2-1.8-1.9-5-2.8-8-1.8l2 2.7-4 3.3 1.4 2.2 3.3-1.2-1.7 5L13 30z" fill="#7dd3fc" stroke="#e0f2fe" stroke-width="1" stroke-linejoin="round"/></svg>`,
    desc: 'Conhece aberturas básicas e pune peças penduradas.',
  },
  {
    id: 'ADVANCED_1600',
    name: 'Mestre Local',
    elo: 1600,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="10" fill="#162620" stroke="#10b981" stroke-width="1.5"/><path d="M20 9c3.5 3.4 5 7 5 11.2 0 3.1-2.2 5.3-5 5.3s-5-2.2-5-5.3c0-4.2 1.5-7.8 5-11.2z" fill="#34d399"/><path d="M13 30h14l-1.5-3.5h-11L13 30z" fill="#a7f3d0"/><circle cx="20" cy="17" r="1.8" fill="#064e3b"/></svg>`,
    desc: 'Calcula táticas de 2-3 lances com sólido jogo posicional.',
  },
  {
    id: 'MASTER_2000',
    name: 'Mestre FIDE',
    elo: 2000,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="10" fill="#261d14" stroke="#d99b38" stroke-width="1.5"/><path d="M13 12h3v3h2.5v-3h3v3H24v-3h3v6l-2 2v7l2 3H13l2-3v-7l-2-2v-6z" fill="#f3cf7a" stroke="#784c12" stroke-width="1" stroke-linejoin="round"/></svg>`,
    desc: 'Livro estendido, finais precisos e pressão constante.',
  },
  {
    id: 'GRANDMASTER_2400',
    name: 'Grande Mestre',
    elo: 2400,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="gmBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3a280e"/><stop offset="100%" stop-color="#140f08"/></linearGradient></defs><rect x="2" y="2" width="36" height="36" rx="10" fill="url(#gmBg)" stroke="#f3cf7a" stroke-width="1.8"/><path d="M10 27 8 15l7 5 5-9 5 9 7-5-2 12H10z" fill="#f3cf7a"/><rect x="11" y="28.5" width="18" height="2.6" rx="1.3" fill="#e5b85c"/><circle cx="20" cy="10" r="1.8" fill="#fef3c7"/></svg>`,
    desc: 'Força máxima com Transposition Table e Quiescence profunda.',
  },
];

export const TIME_CONTROLS = [
  { id: 'BULLET_1_0', label: '1+0 Bullet' },
  { id: 'BLITZ_3_2', label: '3+2 Blitz' },
  { id: 'RAPID_10_0', label: '10+0 Rápida' },
  { id: 'UNLIMITED', label: 'Sem Relógio' },
];

export class LobbyController {
  constructor({ onStartGame, onStartOpening, onStartPuzzle, onStartPuzzleRush, onStartBossRush, onOpenReplay, onJoinLanRoom, onWatchLanRoom, onProfileUpdated }) {
    this.callbacks = {
      onStartGame,
      onStartOpening,
      onStartPuzzle,
      onStartPuzzleRush,
      onStartBossRush,
      onOpenReplay,
      onJoinLanRoom,
      onWatchLanRoom,
      onProfileUpdated,
    };
    this.currentTab = 'duel';
    this.profile = null;
    this.recentGames = [];

    // Duel selection state
    this.selectedBot = 'CLUB_1200';
    this.selectedColor = 'w';
    this.selectedTime = 'BLITZ_3_2';
    this.coachEnabled = true;
    this.chess960Enabled = false;

    // Puzzle filter
    this.selectedPuzzleTheme = 'ALL';
  }

  async refreshProfile() {
    try {
      const data = await api.getProfile();
      this.profile = data.profile;
      const gamesData = await api.getGames(12, 0, 'ALL').catch(() => ({ games: [] }));
      this.recentGames = gamesData.games || [];
      this.renderProfileCard();
      this.callbacks.onProfileUpdated?.(this.profile);
    } catch (err) {
      showToast(`Erro ao carregar perfil: ${err.message}`, 'error');
    }
  }

  renderProfileCard() {
    const container = document.getElementById('profile-card-container');
    if (!container || !this.profile) return;

    const p = this.profile;
    const nextXp = Math.round(100 * p.level * 1.25);
    const xpPct = Math.min(100, Math.round((p.xp / Math.max(1, nextXp)) * 100));
    let trophies = [];
    if (Array.isArray(p.trophies)) {
      trophies = p.trophies;
    } else {
      try {
        trophies = JSON.parse(p.trophies_json || '[]');
      } catch {
        trophies = [];
      }
    }

    container.innerHTML = `
      <div class="glass-panel-neon profile-card">
        <div class="profile-header">
          <div class="avatar-hex">♛</div>
          <div style="flex:1;min-width:0;">
            <div class="username-row">
              <h2 id="profile-username-text" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${escapeHtml(p.username)}
              </h2>
              <button id="btn-edit-username" class="icon-btn" title="Editar Nickname" style="padding:4px 7px;font-size:11px;">${SVG_ICONS.edit}</button>
            </div>
            <div style="font-size:12px;color:var(--neon-purple);font-weight:700;">
              Nível ${p.level} · Arena Challenger
            </div>
          </div>
        </div>

        <div class="xp-bar-wrap">
          <div class="xp-bar-meta">
            <span>XP ${p.xp} / ${nextXp}</span>
            <span>${xpPct}%</span>
          </div>
          <div class="xp-bar-track">
            <div class="xp-bar-fill" style="width:${xpPct}%"></div>
          </div>
        </div>

        <div class="stats-mini-grid">
          <div class="stat-box">
            <div class="label">Elo Clássico</div>
            <div class="value" style="color:var(--neon-cyan);">${p.elo_rating}</div>
          </div>
          <div class="stat-box">
            <div class="label">Elo Tático</div>
            <div class="value" style="color:var(--neon-purple);">${p.tactical_rating}</div>
          </div>
          <div class="stat-box">
            <div class="label">Arena Coins</div>
            <div class="value" style="color:var(--royal-gold);">${p.arena_coins}</div>
          </div>
          <div class="stat-box">
            <div class="label">Precisão Média</div>
            <div class="value" style="color:var(--emerald);">${Number(p.avg_accuracy || 0).toFixed(1)}%</div>
          </div>
        </div>

        ${
          p.arena_coins < 200
            ? `<button id="btn-topup-coins" class="btn btn-gold btn-sm" type="button">
                 ${SVG_ICONS.plus} Recarga Gratuita (+500 Arena Coins)
               </button>`
            : ''
        }

        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);padding:6px 2px;">
          <span>Partidas: <strong style="color:#fff;">${p.games_played}</strong></span>
          <span style="color:var(--emerald);">V: <strong>${p.wins}</strong></span>
          <span style="color:var(--royal-gold);">E: <strong>${p.draws}</strong></span>
          <span style="color:var(--danger);">D: <strong>${p.losses}</strong></span>
        </div>

        <div class="elo-chart-box">
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-bottom:6px;">
            <span>Histórico de Elo (Últimas Partidas)</span>
            <span style="color:var(--neon-cyan);font-family:var(--font-mono);">${p.elo_rating}</span>
          </div>
          ${this._renderEloChartSvg(p.elo_rating)}
        </div>

        ${
          trophies.length > 0
            ? `<div class="trophies-row">
                ${trophies.map((t) => `<span class="trophy-chip">🏆 ${escapeHtml(typeof t === 'string' ? t : t.name || 'Troféu')}</span>`).join('')}
              </div>`
            : `<div style="font-size:11px;color:var(--text-muted);text-align:center;">
                 Vença torneios para desbloquear troféus da Arena.
               </div>`
        }
      </div>
    `;

    container.querySelector('#btn-edit-username')?.addEventListener('click', () => {
      const btn = container.querySelector('#btn-edit-username');
      if (!btn || container.querySelector('#inline-username-input')) return;
      const wrap = btn.parentElement;
      const input = document.createElement('input');
      input.id = 'inline-username-input';
      input.type = 'text';
      input.maxLength = 24;
      input.value = p.username;
      input.style.cssText = 'width:130px;padding:4px 8px;border-radius:6px;border:1px solid var(--gold,#e5b85c);background:rgba(0,0,0,0.4);color:#fff;font-size:12px;';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-gold btn-sm';
      saveBtn.textContent = 'Salvar';
      btn.hidden = true;
      wrap.append(input, saveBtn);
      input.focus();
      const commit = async () => {
        const nextName = input.value.trim();
        input.remove();
        saveBtn.remove();
        btn.hidden = false;
        if (!nextName || nextName === p.username) return;
        try {
          await api.updateUsername(nextName);
          showToast('Nickname atualizado!', 'success');
          await this.refreshProfile();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
      saveBtn.addEventListener('click', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          input.remove();
          saveBtn.remove();
          btn.hidden = false;
        }
      });
    });

    container.querySelector('#btn-topup-coins')?.addEventListener('click', async () => {
      try {
        await api.topupCoins(500);
        showToast('+500 Arena Coins adicionados!', 'gold');
        await this.refreshProfile();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  _renderEloChartSvg(currentElo) {
    // Reconstruct Elo series backwards from recentGames
    const points = [currentElo];
    let running = currentElo;
    for (const g of this.recentGames) {
      running -= Number(g.elo_delta || 0);
      points.unshift(running);
    }
    if (points.length === 1) {
      points.unshift(currentElo);
    }

    const min = Math.min(...points) - 15;
    const max = Math.max(...points) + 15;
    const span = Math.max(10, max - min);
    const w = 280;
    const h = 80;

    const coords = points.map((val, idx) => {
      const x = (idx / Math.max(1, points.length - 1)) * w;
      const y = h - ((val - min) / span) * (h - 14) - 7;
      return { x, y };
    });

    const polyPoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPoints = `0,${h} ${polyPoints} ${w},${h}`;

    return `
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="eloGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#e5b85c" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#e5b85c" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        <polygon points="${areaPoints}" fill="url(#eloGrad)" />
        <polyline fill="none" stroke="#e5b85c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}" />
        ${coords
          .map(
            (c, i) =>
              `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${i === coords.length - 1 ? 4 : 2.5}" fill="${
                i === coords.length - 1 ? '#f3cf7a' : '#e5b85c'
              }" />`
          )
          .join('')}
      </svg>
    `;
  }

  async setTab(tab) {
    this.currentTab = tab;
    const content = document.getElementById('lobby-tab-content');
    if (!content) return;

    if (tab === 'duel') {
      this.renderDuelTab(content);
    } else if (tab === 'openings') {
      await this.renderOpeningsTab(content);
    } else if (tab === 'puzzles') {
      await this.renderPuzzlesTab(content);
    } else if (tab === 'tournaments') {
      await this.renderTournamentsTab(content);
    } else if (tab === 'history') {
      await this.renderHistoryTab(content);
    } else if (tab === 'lan') {
      await this.renderLanTab(content);
    }
  }

  renderDuelTab(container) {
    container.innerHTML = `
      <div class="glass-panel lobby-panel">
        <div class="section-header">
          <h2 class="section-title">${SVG_ICONS.swords} Duelo na Arena &amp; Coach IA</h2>
          <span style="font-size:12px;color:var(--text-secondary);">Motor FIDE 60fps · 5 Níveis</span>
        </div>

        <div class="cards-grid">
          ${BOTS.map(
            (b) => `
            <div class="bot-card ${this.selectedBot === b.id ? 'selected' : ''}" data-bot="${b.id}">
              <div class="bot-header">
                <div class="bot-emblem-wrap">${b.icon}</div>
                <span class="elo-badge">${b.elo} ELO</span>
              </div>
              <div style="font-weight:800;font-size:15px;">${escapeHtml(b.name)}</div>
              <div style="font-size:12px;color:var(--text-secondary);line-height:1.4;">${escapeHtml(b.desc)}</div>
            </div>
          `
          ).join('')}
        </div>

        <div class="options-row">
          <div class="option-group">
            <label>Cor das Peças</label>
            <div class="segmented-control">
              <button class="seg-btn ${this.selectedColor === 'w' ? 'active' : ''}" data-color="w" type="button">♔ Brancas</button>
              <button class="seg-btn ${this.selectedColor === 'random' ? 'active' : ''}" data-color="random" type="button">${SVG_ICONS.shuffle} Aleatório</button>
              <button class="seg-btn ${this.selectedColor === 'b' ? 'active' : ''}" data-color="b" type="button">♚ Pretas</button>
            </div>
          </div>

          <div class="option-group">
            <label>Controle de Tempo</label>
            <div class="segmented-control">
              ${TIME_CONTROLS.map(
                (tc) =>
                  `<button class="seg-btn ${this.selectedTime === tc.id ? 'active' : ''}" data-time="${tc.id}" type="button">${tc.label}</button>`
              ).join('')}
            </div>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;">
          <div style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;">
            <label class="toggle-switch">
              <input id="toggle-coach-lobby" type="checkbox" ${this.coachEnabled ? 'checked' : ''} />
              <div>
                <div style="font-weight:700;font-size:13px;color:var(--neon-cyan);">Ativar Coach IA em Tempo Real</div>
                <div style="font-size:11px;color:var(--text-muted);">Barra de avaliação, classificação de lances e setas táticas</div>
              </div>
            </label>

            <label class="toggle-switch">
              <input id="toggle-chess960-lobby" type="checkbox" ${this.chess960Enabled ? 'checked' : ''} />
              <div>
                <div style="font-weight:700;font-size:13px;color:var(--royal-gold);">Chess960 (Fischer Random)</div>
                <div style="font-size:11px;color:var(--text-muted);">Posição inicial aleatória das peças</div>
              </div>
            </label>
          </div>

          <button id="btn-launch-duel" class="btn btn-primary" type="button" style="padding:12px 28px;font-size:14px;">
            ${SVG_ICONS.play} Iniciar Partida
          </button>
        </div>

        <div class="glass-panel-neon" style="margin-top:18px;padding:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;">
          <div>
            <div style="font-weight:800;font-size:15px;color:var(--royal-gold);display:flex;align-items:center;gap:7px;">${SVG_ICONS.crown} Boss Rush — Torre dos Mestres (5 Mestres)</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
              Enfrente sequencialmente 800 → 1200 → 1600 → 2000 → 2400 ELO com 3 vidas.
            </div>
          </div>
          <button id="btn-start-boss-rush" class="btn btn-gold" type="button" style="padding:10px 22px;font-size:13px;">
            ${SVG_ICONS.crown} Boss Rush (5 Mestres)
          </button>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-bot]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedBot = el.dataset.bot;
        this.renderDuelTab(container);
      });
    });

    container.querySelectorAll('[data-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedColor = el.dataset.color;
        this.renderDuelTab(container);
      });
    });

    container.querySelectorAll('[data-time]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedTime = el.dataset.time;
        this.renderDuelTab(container);
      });
    });

    container.querySelector('#toggle-coach-lobby')?.addEventListener('change', (ev) => {
      this.coachEnabled = ev.target.checked;
    });

    container.querySelector('#toggle-chess960-lobby')?.addEventListener('change', (ev) => {
      this.chess960Enabled = ev.target.checked;
    });

    container.querySelector('#btn-launch-duel')?.addEventListener('click', () => {
      this.callbacks.onStartGame({
        mode: this.coachEnabled ? 'COACH_MODE' : 'QUICK_MATCH',
        variant: this.chess960Enabled ? 'CHESS960' : 'STANDARD',
        botId: this.selectedBot,
        color: this.selectedColor,
        timeControl: this.selectedTime,
        coachEnabled: this.coachEnabled,
      });
    });

    container.querySelector('#btn-start-boss-rush')?.addEventListener('click', () => {
      this.callbacks.onStartBossRush?.();
    });
  }

  async renderOpeningsTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel">Carregando livro de aberturas...</div>`;
    try {
      const { openings } = await api.getOpenings();
      container.innerHTML = `
        <div class="glass-panel lobby-panel">
          <div class="section-header">
            <h2 class="section-title">${SVG_ICONS.book} Treino de Aberturas (ECO)</h2>
            <span style="font-size:12px;color:var(--text-secondary);">Pratique linhas principais com feedback instantâneo</span>
          </div>
          <div class="cards-grid">
            ${(openings || [])
              .map(
                (op) => `
              <div class="mode-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="opening-eco">${escapeHtml(op.eco)}</span>
                  <span style="font-size:11px;color:var(--text-muted);">${op.color === 'w' ? '♔ Brancas' : '♚ Pretas'} · ${escapeHtml(op.difficulty || 'Clássica')}</span>
                </div>
                <div style="font-weight:800;font-size:15px;">${escapeHtml(op.name)}</div>
                <div style="font-size:12px;color:var(--text-secondary);flex:1;">${escapeHtml(op.description)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
                  <span style="font-size:11px;color:var(--neon-cyan);font-family:var(--font-mono);">${op.movesCount} lances</span>
                  <button class="btn btn-primary btn-sm" data-start-opening="${escapeHtml(op.id)}" data-color="${escapeHtml(op.color)}" type="button">
                    Treinar
                  </button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;

      container.querySelectorAll('[data-start-opening]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onStartOpening(btn.dataset.startOpening, btn.dataset.color);
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="glass-panel lobby-panel">Erro ao carregar aberturas: ${escapeHtml(err.message)}</div>`;
    }
  }

  async renderPuzzlesTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel">Carregando puzzles táticos...</div>`;
    try {
      const stats = await api.getPuzzleStats();
      const themes = [
        { id: 'ALL', label: 'Todos os Temas' },
        { id: 'MATE_IN_1', label: 'Mate em 1' },
        { id: 'MATE_IN_2', label: 'Mate em 2' },
        { id: 'FORK', label: 'Garfo (Fork)' },
        { id: 'PIN', label: 'Cravada (Pin)' },
        { id: 'SKEWER', label: 'Espeto (Skewer)' },
        { id: 'ENDGAME', label: 'Finais' },
      ];

      container.innerHTML = `
        <div class="glass-panel lobby-panel">
          <div class="section-header">
            <h2 class="section-title">${SVG_ICONS.bolt} Puzzles Táticos</h2>
            <span class="elo-badge">Rating Tático: ${stats.tacticalRating}</span>
          </div>

          <div class="stats-mini-grid" style="margin-bottom:18px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));">
            <div class="stat-box">
              <div class="label">Rating Tático</div>
              <div class="value" style="color:var(--neon-purple);">${stats.tacticalRating}</div>
            </div>
            <div class="stat-box">
              <div class="label">Puzzles Resolvidos</div>
              <div class="value" style="color:var(--emerald);">${stats.puzzlesSolved}</div>
            </div>
          </div>

          <div class="option-group" style="margin-bottom:18px;">
            <label>Filtrar por Tema Tático</label>
            <div class="segmented-control">
              ${themes
                .map(
                  (t) =>
                    `<button class="seg-btn ${this.selectedPuzzleTheme === t.id ? 'active' : ''}" data-ptheme="${t.id}" type="button">${t.label}</button>`
                )
                .join('')}
            </div>
          </div>

          <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
            <button id="btn-start-puzzle" class="btn btn-purple" type="button" style="padding:12px 26px;">
              ${SVG_ICONS.bolt} Iniciar Desafio Tático
            </button>
          </div>

          <div class="glass-panel-neon" style="margin-top:20px;padding:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;">
            <div>
              <div style="font-weight:800;font-size:15px;color:var(--neon-cyan);display:flex;align-items:center;gap:7px;">${SVG_ICONS.bolt} Puzzle Rush (3 min / 3 vidas)</div>
              <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
                Sobrevivência tática: resolva o máximo de puzzles em 3:00 com 3 vidas. Recorde atual: <strong style="color:var(--royal-gold);">${Number(localStorage.getItem('rca_puzzle_rush_best') || 0)} pts</strong>
              </div>
            </div>
            <button id="btn-start-puzzle-rush" class="btn btn-primary" type="button" style="padding:10px 22px;font-size:13px;">
              ${SVG_ICONS.bolt} Puzzle Rush (3 min / 3 vidas)
            </button>
          </div>
        </div>
      `;

      container.querySelectorAll('[data-ptheme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedPuzzleTheme = btn.dataset.ptheme;
          this.renderPuzzlesTab(container);
        });
      });

      container.querySelector('#btn-start-puzzle')?.addEventListener('click', () => {
        this.callbacks.onStartPuzzle(this.selectedPuzzleTheme);
      });

      container.querySelector('#btn-start-puzzle-rush')?.addEventListener('click', () => {
        this.callbacks.onStartPuzzleRush?.();
      });
    } catch (err) {
      container.innerHTML = `<div class="glass-panel lobby-panel">Erro ao carregar puzzles: ${escapeHtml(err.message)}</div>`;
    }
  }

  async renderTournamentsTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel">Carregando campeonatos...</div>`;
    try {
      const { active, history } = await api.getTournaments();

      let activeHtml = '';
      if (active) {
        const detail = await api.getTournament(active.id).then((d) => d.tournament);
        const standings = detail.standings || [];
        const pairings = detail.pairings || [];

        activeHtml = `
          <div style="padding:16px;border-radius:var(--radius-md);background:rgba(0,240,255,0.06);border:1px solid var(--border-neon);margin-bottom:18px;">
            <div class="section-header" style="margin-bottom:10px;">
              <div>
                <h3 style="font-size:16px;font-weight:800;color:var(--neon-cyan);">🏆 ${escapeHtml(detail.name)}</h3>
                <span style="font-size:12px;color:var(--text-secondary);">
                  Formato: ${escapeHtml(detail.format)} · Rodada ${detail.currentRound} de ${detail.totalRounds} · Premiação: ${detail.prizePool} 🪙
                </span>
              </div>
              <div style="display:flex;gap:8px;">
                <button id="btn-next-round" class="btn btn-primary btn-sm" type="button">⚔️ Jogar Próxima Rodada</button>
                <button id="btn-forfeit-tourn" class="btn btn-danger btn-sm" type="button">Abandonar</button>
              </div>
            </div>

            <div style="overflow-x:auto;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Jogador</th>
                    <th>Elo</th>
                    <th>Pontos</th>
                    <th>Buchholz</th>
                  </tr>
                </thead>
                <tbody>
                  ${standings
                    .map((s, idx) => {
                      const isPlayer = Boolean(s.isPlayer || s.id === 'PLAYER');
                      return `
                    <tr>
                      <td class="${idx < 3 ? `rank-${idx + 1}` : ''}">${idx + 1}º</td>
                      <td style="font-weight:${isPlayer ? '800' : '600'};color:${isPlayer ? 'var(--neon-cyan)' : 'inherit'};">
                        ${escapeHtml(s.name)} ${isPlayer ? '(Você)' : ''}
                      </td>
                      <td style="font-family:var(--font-mono);">${s.elo}</td>
                      <td style="font-family:var(--font-mono);font-weight:800;">${s.points}</td>
                      <td style="font-family:var(--font-mono);color:var(--text-secondary);">${s.buchholz ?? 0}</td>
                    </tr>
                  `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>

            ${
              pairings.length > 0
                ? `<div style="margin-top:12px;font-size:12px;color:var(--text-secondary);">
                     <strong>Emparceiramento da Rodada:</strong>
                     ${pairings.map((pr) => `${escapeHtml(pr.whiteName || pr.whiteId)} vs ${escapeHtml(pr.blackName || pr.blackId)}`).join(' · ')}
                   </div>`
                : ''
            }
          </div>
        `;
      } else {
        activeHtml = `
          <div style="padding:16px;border-radius:var(--radius-md);background:rgba(6,9,19,0.5);border:1px solid var(--border-subtle);margin-bottom:18px;">
            <h3 style="font-size:15px;font-weight:800;margin-bottom:12px;">Criar Novo Torneio</h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;">
              <div>
                <label style="font-size:11px;color:var(--text-muted);">Nome do Torneio</label>
                <input id="tourn-name" class="input-field" value="Copa Royal Arena" />
              </div>
              <div>
                <label style="font-size:11px;color:var(--text-muted);">Formato</label>
                <select id="tourn-format" class="input-field">
                  <option value="SWISS_4">Suíço 4 Rodadas (8 jog.)</option>
                  <option value="SWISS_6">Suíço 6 Rodadas (12 jog.)</option>
                  <option value="ARENA_CUP">Copa Arena</option>
                </select>
              </div>
              <div>
                <label style="font-size:11px;color:var(--text-muted);">Inscrição (Coins)</label>
                <input id="tourn-fee" class="input-field" type="number" min="50" max="1000" step="50" value="100" />
              </div>
              <div>
                <label style="font-size:11px;color:var(--text-muted);">Tempo</label>
                <select id="tourn-time" class="input-field">
                  ${TIME_CONTROLS.map((tc) => `<option value="${tc.id}">${tc.label}</option>`).join('')}
                </select>
              </div>
            </div>
            <button id="btn-create-tourn" class="btn btn-gold" type="button" style="margin-top:14px;">
              ${SVG_ICONS.trophy} Inscrever-se &amp; Iniciar Torneio
            </button>
          </div>
        `;
      }

      container.innerHTML = `
        <div class="glass-panel lobby-panel">
          <div class="section-header">
            <h2 class="section-title">${SVG_ICONS.trophy} Campeonatos &amp; Torneios Suíços</h2>
            <span style="font-size:12px;color:var(--royal-gold);">Premiação 1º: 50% · 2º: 30% · 3º: 20%</span>
          </div>
          ${activeHtml}
          <h3 style="font-size:14px;font-weight:700;margin-bottom:8px;color:var(--text-secondary);">Torneios Anteriores</h3>
          ${
            (history || []).length === 0
              ? `<p style="font-size:12px;color:var(--text-muted);">Nenhum torneio concluído ainda.</p>`
              : `<table class="data-table">
                  <thead><tr><th>Torneio</th><th>Formato</th><th>Status</th><th>Prêmio</th></tr></thead>
                  <tbody>
                    ${history
                      .map(
                        (h) => `
                      <tr>
                        <td>${escapeHtml(h.name)}</td>
                        <td>${escapeHtml(h.format)}</td>
                        <td>${escapeHtml(h.status)}</td>
                        <td style="color:var(--royal-gold);font-family:var(--font-mono);">${h.prizePool} 🪙</td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>`
          }
        </div>
      `;

      container.querySelector('#btn-create-tourn')?.addEventListener('click', async () => {
        const name = container.querySelector('#tourn-name').value.trim() || 'Copa Royal Arena';
        const format = container.querySelector('#tourn-format').value;
        const entryFee = Number(container.querySelector('#tourn-fee').value || 100);
        const timeControl = container.querySelector('#tourn-time').value;
        try {
          await api.createTournament({ name, format, entryFee, timeControl });
          showToast('Torneio criado! Boa sorte!', 'gold');
          await this.refreshProfile();
          await this.renderTournamentsTab(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      container.querySelector('#btn-next-round')?.addEventListener('click', async () => {
        try {
          const res = await api.nextTournamentRound(active.id);
          if (res.playerMatchGameId) {
            const stateData = await api.getGameState(res.playerMatchGameId);
            this.callbacks.onStartGame({ existingGameId: res.playerMatchGameId, existingState: stateData.state });
          } else {
            showToast('Rodada simulada!', 'info');
            await this.refreshProfile();
            await this.renderTournamentsTab(container);
          }
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      container.querySelector('#btn-forfeit-tourn')?.addEventListener('click', async () => {
        const ok = await confirmAction({
          title: 'Abandonar Torneio',
          message: 'Tem certeza que deseja desistir do torneio atual? A taxa de inscrição não será reembolsada.',
          confirmLabel: 'Abandonar',
        });
        if (!ok) return;
        try {
          await api.forfeitTournament(active.id);
          showToast('Torneio abandonado.', 'info');
          await this.renderTournamentsTab(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    } catch (err) {
      container.innerHTML = `<div class="glass-panel lobby-panel">Erro ao carregar torneios: ${escapeHtml(err.message)}</div>`;
    }
  }

  async renderHistoryTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel">Carregando histórico de partidas...</div>`;
    try {
      const { games, total } = await api.getGames(20, 0, 'ALL');
      container.innerHTML = `
        <div class="glass-panel lobby-panel">
          <div class="section-header">
            <h2 class="section-title">${SVG_ICONS.history} Histórico &amp; Replay (${total})</h2>
          </div>
          ${
            (games || []).length === 0
              ? `<p style="color:var(--text-muted);font-size:13px;">Nenhuma partida registrada ainda. Jogue sua primeira partida!</p>`
              : `<div style="overflow-x:auto;">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>Modo</th>
                        <th>Oponente</th>
                        <th>Resultado</th>
                        <th>Precisão</th>
                        <th>Elo</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${games
                        .map(
                          (g) => `
                        <tr>
                          <td><span class="elo-badge">${escapeHtml(g.mode)}</span></td>
                          <td>${escapeHtml(g.opponent_name)} (${g.opponent_elo})</td>
                          <td style="font-family:var(--font-mono);font-weight:700;">${escapeHtml(g.result)}</td>
                          <td style="font-family:var(--font-mono);">${Number(g.accuracy_pct || 0).toFixed(1)}%</td>
                          <td style="font-family:var(--font-mono);color:${g.elo_delta >= 0 ? 'var(--emerald)' : 'var(--danger)'};">
                            ${g.elo_delta > 0 ? `+${g.elo_delta}` : g.elo_delta}
                          </td>
                          <td style="display:flex;gap:6px;">
                            <button class="btn btn-primary btn-sm" data-replay="${escapeHtml(g.id)}" type="button">🔍 Replay</button>
                            <a class="btn btn-ghost btn-sm" href="${api.getGamePgnUrl(g.id)}" download style="text-decoration:none;">⬇ PGN</a>
                          </td>
                        </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      `;

      container.querySelectorAll('[data-replay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onOpenReplay(btn.dataset.replay);
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="glass-panel lobby-panel">Erro ao carregar histórico: ${escapeHtml(err.message)}</div>`;
    }
  }

  async renderLanTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel">Carregando salas LAN...</div>`;
    try {
      const [netInfo, roomsRes] = await Promise.all([
        api.getNetworkInfo().catch(() => ({ urls: [], primaryIp: 'localhost', port: 3000 })),
        api.getRooms().catch(() => ({ rooms: [] })),
      ]);

      const defaultName = resolveBestPlayerName(this.profile?.username || 'Jogador');
      const lanUrl = netInfo.urls?.find((u) => !u.includes('localhost')) || netInfo.urls?.[0] || `http://${netInfo.primaryIp}:${netInfo.port}`;

      container.innerHTML = `
        <div class="glass-panel lobby-panel">
          <div class="section-header">
            <h2 class="section-title">${SVG_ICONS.globe} Jogar com Amigos (Link, QR &amp; Espectador)</h2>
            <button id="btn-refresh-lan" class="btn btn-ghost btn-sm" type="button">${SVG_ICONS.refresh} Atualizar</button>
          </div>

          <div style="padding:12px 14px;border-radius:var(--radius-md);background:rgba(229,184,92,0.08);border:1px solid var(--border-neon);margin-bottom:18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <div>
              <div style="font-size:11px;color:var(--neon-cyan);font-weight:700;text-transform:uppercase;">Endereço na Rede Local (Wi-Fi / LAN)</div>
              <div style="font-family:var(--font-mono);font-size:14px;font-weight:700;">${escapeHtml(lanUrl)}</div>
            </div>
            <button id="btn-copy-lan-url" class="btn btn-primary btn-sm" type="button">${SVG_ICONS.copy} Copiar Link</button>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-bottom:20px;">
            <div class="mode-card" style="cursor:default;">
              <h3 style="font-size:15px;font-weight:800;">Criar Sala com Amigos</h3>
              <label style="font-size:11px;color:var(--text-muted);">Seu Nome</label>
              <input id="lan-host-name" class="input-field" value="${escapeHtml(defaultName)}" />
              <div style="display:flex;gap:8px;">
                <select id="lan-color" class="input-field">
                  <option value="random">Aleatório</option>
                  <option value="w">Brancas</option>
                  <option value="b">Pretas</option>
                </select>
                <select id="lan-time" class="input-field">
                  ${TIME_CONTROLS.map((tc) => `<option value="${tc.id}">${tc.label}</option>`).join('')}
                </select>
              </div>
              <button id="btn-create-room" class="btn btn-primary" type="button" style="margin-top:6px;">${SVG_ICONS.plus} Criar Sala &amp; Gerar QR</button>
            </div>

            <div class="mode-card" style="cursor:default;">
              <h3 style="font-size:15px;font-weight:800;">Entrar ou Assistir por Código</h3>
              <label style="font-size:11px;color:var(--text-muted);">Seu Nome</label>
              <input id="lan-guest-name" class="input-field" value="${escapeHtml(defaultName)}" />
              <label style="font-size:11px;color:var(--text-muted);">Código da Sala (6 caracteres)</label>
              <input id="lan-join-code" class="input-field" placeholder="Ex: ABC123" maxlength="8" style="text-transform:uppercase;font-family:var(--font-mono);" />
              <div style="display:flex;gap:8px;margin-top:6px;">
                <button id="btn-join-room" class="btn btn-purple" type="button" style="flex:1;">${SVG_ICONS.door} Jogar</button>
                <button id="btn-watch-room" class="btn btn-ghost" type="button">👁 Assistir</button>
              </div>
            </div>
          </div>

          <h3 style="font-size:14px;font-weight:700;margin-bottom:8px;color:var(--text-secondary);">Salas Ativas na Arena</h3>
          ${
            (roomsRes.rooms || []).length === 0
              ? `<p style="font-size:12px;color:var(--text-muted);">Nenhuma sala aberta no momento. Crie uma acima!</p>`
              : `<div class="cards-grid">
                  ${roomsRes.rooms
                    .map(
                      (r) => `
                    <div class="mode-card">
                      <div style="display:flex;justify-content:space-between;align-items:center;">
                        <span style="font-family:var(--font-mono);font-weight:800;color:var(--neon-cyan);">${escapeHtml(r.roomCode || r.code)}</span>
                        <span class="elo-badge">${escapeHtml(r.timeControl || 'BLITZ_3_2')}</span>
                      </div>
                      <div style="font-size:13px;">Host: <strong>${escapeHtml(r.hostName || 'Jogador')}</strong> · ${r.status === 'WAITING' ? 'Aguardando' : 'Em jogo'}</div>
                      <div style="display:flex;gap:6px;margin-top:4px;">
                        ${r.status === 'WAITING' ? `<button class="btn btn-primary btn-sm" data-quick-join="${escapeHtml(r.roomCode || r.code)}" type="button" style="flex:1;">Entrar</button>` : ''}
                        <button class="btn btn-ghost btn-sm" data-quick-watch="${escapeHtml(r.roomCode || r.code)}" type="button">👁 Assistir</button>
                      </div>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </div>
      `;

      container.querySelector('#btn-copy-lan-url')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(lanUrl).then(() => showToast('Link LAN copiado!', 'success'));
      });

      container.querySelector('#btn-refresh-lan')?.addEventListener('click', () => this.renderLanTab(container));

      container.querySelector('#btn-create-room')?.addEventListener('click', async () => {
        const hostName = container.querySelector('#lan-host-name').value.trim() || defaultName;
        const color = container.querySelector('#lan-color').value;
        const timeControl = container.querySelector('#lan-time').value;
        try {
          const data = await api.createRoom({ hostName, color, timeControl });
          this.callbacks.onJoinLanRoom(data, { showShareModal: true });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      const joinByCode = async (code) => {
        const guestName = container.querySelector('#lan-guest-name').value.trim() || defaultName;
        try {
          const data = await api.joinRoom(code.trim().toUpperCase(), guestName);
          this.callbacks.onJoinLanRoom(data);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };

      container.querySelector('#btn-join-room')?.addEventListener('click', () => {
        const code = container.querySelector('#lan-join-code').value;
        if (!code || code.trim().length < 4) {
          showToast('Digite o código da sala.', 'error');
          return;
        }
        joinByCode(code);
      });

      container.querySelector('#btn-watch-room')?.addEventListener('click', () => {
        const code = container.querySelector('#lan-join-code').value.trim().toUpperCase();
        if (!code || code.length < 4) {
          showToast('Digite o código da sala para assistir.', 'error');
          return;
        }
        this.callbacks.onWatchLanRoom?.(code);
      });

      container.querySelectorAll('[data-quick-join]').forEach((btn) => {
        btn.addEventListener('click', () => joinByCode(btn.dataset.quickJoin));
      });

      container.querySelectorAll('[data-quick-watch]').forEach((btn) => {
        btn.addEventListener('click', () => this.callbacks.onWatchLanRoom?.(btn.dataset.quickWatch));
      });
    } catch (err) {
      container.innerHTML = `<div class="glass-panel lobby-panel">Erro ao carregar LAN: ${escapeHtml(err.message)}</div>`;
    }
  }
}
