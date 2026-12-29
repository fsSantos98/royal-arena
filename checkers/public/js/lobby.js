/**
 * Royal Checkers Arena — Lobby, Profile, Modes, Boss Rush, Puzzles, Tournaments, History & LAN
 */

import { api } from './api.js';
import { showToast, confirmAction, escapeHtml } from './modals.js';
import { resolveBestPlayerName } from '/portal/friends-room-kit.js';

const SVG_ICONS = {
  swords: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" x2="19" y1="19" y2="13"/><line x1="16" x2="20" y1="16" y2="20"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" x2="9" y1="14" y2="18"/><line x1="7" x2="4" y1="17" y2="20"/></svg>`,
  crown: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/></svg>`,
  play: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>`,
  bolt: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  target: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>`,
  trophy: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  history: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>`,
  globe: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
  shuffle: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 3 21 3 21 8"/><line x1="4" x2="21" y1="20" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" x2="21" y1="15" y2="21"/><line x1="4" x2="9" y1="4" y2="9"/></svg>`,
  refresh: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
  copy: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  plus: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
  door: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/></svg>`,
  check: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  lock: `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  discWhite: `<svg class="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="#f3ede2" stroke="#c8b99e" stroke-width="1.5"/><circle cx="10" cy="10" r="4" fill="none" stroke="#c8b99e" stroke-width="1"/></svg>`,
  discRed: `<svg class="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="#e11d48" stroke="#fda4af" stroke-width="1.4"/><circle cx="10" cy="10" r="4" fill="none" stroke="#fda4af" stroke-width="1" opacity="0.7"/></svg>`,
};

export const BOTS = [
  {
    id: 'BEGINNER_800',
    name: 'Lucas "Calouro"',
    elo: 800,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#1e171b" stroke="#94a3b8" stroke-width="1.6"/><circle cx="20" cy="20" r="11" fill="none" stroke="#cbd5e1" stroke-width="1.3" stroke-dasharray="3 2"/><circle cx="20" cy="20" r="4.5" fill="#e2e8f0"/></svg>`,
    reward: 40,
    desc: 'Aprende os fundamentos. Ocasionalmente deixa diagonais abertas.',
  },
  {
    id: 'CASUAL_1200',
    name: 'Marina "Tática"',
    elo: 1200,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#23121a" stroke="#fb7185" stroke-width="1.6"/><circle cx="20" cy="20" r="12" fill="none" stroke="#f43f5e" stroke-width="1.2" opacity="0.65"/><polygon points="21 10 13 21 19.5 21 18.5 30 27 19 20.5 19 21 10" fill="#fda4af"/></svg>`,
    reward: 75,
    desc: 'Explora capturas diretas e cobra a Lei da Maioria sem piedade.',
  },
  {
    id: 'CLUB_1600',
    name: 'Rafael "Clube"',
    elo: 1600,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#2a1219" stroke="#e11d48" stroke-width="1.8"/><path d="M14 26 26 14M14 14l12 12" stroke="#fda4af" stroke-width="2.4" stroke-linecap="round"/><circle cx="20" cy="20" r="3.2" fill="#e5b85c"/></svg>`,
    reward: 120,
    desc: 'Controla o centro, protege a base e calcula golpes 2 por 1.',
  },
  {
    id: 'MASTER_2000',
    name: 'Helena "Mestra"',
    elo: 2000,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#271912" stroke="#e5b85c" stroke-width="1.8"/><path d="M20 9 29 14v7c0 5.5-3.9 9.7-9 11-5.1-1.3-9-5.5-9-11v-7l9-5z" fill="#3b1622" stroke="#f3cf7a" stroke-width="1.5"/><circle cx="20" cy="20" r="3.5" fill="#f3cf7a"/></svg>`,
    reward: 200,
    desc: 'Domina a Grande Diagonal e calcula finais precisos de Damas.',
  },
  {
    id: 'GRANDMASTER_2400',
    name: 'Vektor "Grão-Mestre"',
    elo: 2400,
    icon: `<svg class="bot-emblem" viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="chkGm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4c0d20"/><stop offset="100%" stop-color="#19080e"/></linearGradient></defs><circle cx="20" cy="20" r="17" fill="url(#chkGm)" stroke="#f3cf7a" stroke-width="2"/><path d="M11 26 9.5 15.5l6.5 4.8L20 12l4 8.3 6.5-4.8L29 26H11z" fill="#f3cf7a"/><rect x="12" y="27.5" width="16" height="2.4" rx="1.2" fill="#e5b85c"/></svg>`,
    reward: 350,
    desc: 'Força máxima (PVS + Quiescence profunda + TT). Zero erros.',
  },
];

export const TIME_CONTROLS = [
  { id: '3+2', label: '3+2 Blitz' },
  { id: '5+3', label: '5+3 Rápida' },
  { id: '10+5', label: '10+5 Clássica' },
  { id: '15+10', label: '15+10 Longa' },
  { id: 'UNLIMITED', label: 'Sem Relógio' },
];

export const PUZZLE_THEMES = [
  { id: 'ALL', label: 'Todos os Temas' },
  { id: 'TWO_FOR_ONE', label: 'Golpe 2 por 1' },
  { id: 'BRIDGE_SHOT', label: 'Golpe da Ponte' },
  { id: 'BACKWARD_CAPTURE', label: 'Captura para Trás' },
  { id: 'MAJORITY_TRAP', label: 'Lei da Maioria' },
  { id: 'PROMOTION_SACRIFICE', label: 'Sacrifício p/ Dama' },
  { id: 'TURKISH_STRIKE', label: 'Golpe Turco' },
  { id: 'ENDGAME', label: 'Finais de Dama' },
];

export class LobbyController {
  constructor({
    onStartGame,
    onStartPuzzle,
    onStartPuzzleRush,
    onStartBossRush,
    onOpenReplay,
    onJoinLanRoom,
    onWatchLanRoom,
    onProfileUpdated,
  }) {
    this.callbacks = {
      onStartGame,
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
    this.selectedVariant = 'BRAZILIAN';
    this.selectedBot = 'CASUAL_1200';
    this.selectedColor = 'w';
    this.selectedTime = '10+5';
    this.coachEnabled = true;

    // Filters
    this.selectedPuzzleTheme = 'ALL';
    this.historyFilterVariant = 'ALL';
  }

  async refreshProfile() {
    try {
      const data = await api.getProfile();
      this.profile = data.profile || data;
      if (this.profile?.preferredVariant) {
        this.selectedVariant = this.profile.preferredVariant;
      }
      const gamesData = await api.getGames(10, 0, '').catch(() => ({ games: [] }));
      this.recentGames = gamesData.games || [];
      this.renderProfileCard();
      this.callbacks.onProfileUpdated?.(this.profile);
    } catch (err) {
      showToast(`Erro ao carregar perfil: ${err.message}`, 'error');
    }
  }

  renderProfileCard() {
    const container = document.getElementById('profile-card-container');
    if (!container) return;

    const p = this.profile || {
      username: 'Player',
      eloRating: 1200,
      tacticalRating: 1200,
      arenaCoins: 1000,
      xp: 0,
      level: 1,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      puzzlesSolved: 0,
      bossRushBest: 0,
      avgAccuracy: 0,
    };

    const nextXp = p.nextLevelXp || Math.max(100, Math.round(100 * (p.level || 1) * 1.25));
    const xpPct = Math.min(100, Math.round(((p.xp || 0) / nextXp) * 100));
    const winRate = p.gamesPlayed > 0 ? Math.round((p.wins / p.gamesPlayed) * 100) : 0;

    const badges = [];
    if ((p.wins || 0) >= 1) badges.push('🏆 1ª Vitória');
    if ((p.puzzlesSolved || 0) >= 5) badges.push('🎯 Tático');
    if ((p.bossRushBest || 0) >= 5) badges.push('👑 Campeão Boss Rush');
    if ((p.eloRating || 1200) >= 1500) badges.push('⚡ Mestre 1500+');

    container.innerHTML = `
      <div class="glass-panel profile-card">
        <div class="profile-header">
          <div class="avatar-hex">⛀</div>
          <div style="min-width:0;flex:1;">
            <div style="font-size:17px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${escapeHtml(p.username || 'Player')}
            </div>
            <div style="font-size:12px;color:var(--neon-cyan);font-weight:700;">
              Nível ${p.level || 1} • Estrategista das Damas
            </div>
          </div>
        </div>

        <div class="level-bar-wrap">
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-secondary);">
            <span>Experiência (XP)</span>
            <span style="font-family:var(--font-mono);">${p.xp || 0} / ${nextXp}</span>
          </div>
          <div class="level-bar-track">
            <div class="level-bar-fill" style="width:${xpPct}%;"></div>
          </div>
        </div>

        <div class="stats-mini-grid">
          <div class="stat-box">
            <div class="label">Rating Elo</div>
            <div class="value" style="color:var(--neon-cyan);">${p.eloRating || 1200}</div>
          </div>
          <div class="stat-box">
            <div class="label">Rating Tático</div>
            <div class="value" style="color:var(--neon-purple);">${p.tacticalRating || 1200}</div>
          </div>
          <div class="stat-box">
            <div class="label">Arena Coins</div>
            <div class="value" style="color:var(--royal-gold);">${p.arenaCoins ?? 1000}</div>
          </div>
          <div class="stat-box">
            <div class="label">Precisão Média</div>
            <div class="value" style="color:var(--emerald);">${Number(p.avgAccuracy || 0).toFixed(1)}%</div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border-subtle);">
          <span>Partidas: <strong style="color:var(--text-primary);">${p.gamesPlayed || 0}</strong></span>
          <span>V/E/D: <strong style="color:var(--emerald);">${p.wins || 0}</strong>/<strong style="color:var(--royal-gold);">${p.draws || 0}</strong>/<strong style="color:var(--danger);">${p.losses || 0}</strong></span>
          <span>WR: <strong>${winRate}%</strong></span>
        </div>

        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);">
          <span style="display:inline-flex;align-items:center;gap:5px;">${SVG_ICONS.target} Puzzles: <strong style="color:var(--text-primary);">${p.puzzlesSolved || 0}</strong></span>
          <span style="display:inline-flex;align-items:center;gap:5px;">${SVG_ICONS.crown} Boss Rush: <strong style="color:var(--royal-gold);">${p.bossRushBest || 0}/5</strong></span>
        </div>

        ${
          badges.length
            ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">
                 ${badges
                   .map(
                     (b) =>
                       `<span style="font-size:11px;padding:3px 8px;border-radius:6px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.34);color:#fda4af;">${escapeHtml(b)}</span>`
                   )
                   .join('')}
               </div>`
            : ''
        }

        <button id="btn-topup-coins" class="btn btn-gold btn-sm" type="button">
          ${SVG_ICONS.plus} Recarregar +500 Arena Coins
        </button>
      </div>
    `;

    container.querySelector('#btn-topup-coins')?.addEventListener('click', async () => {
      try {
        const res = await api.topupCoins(500);
        showToast(`+500 Arena Coins creditados! Saldo: ${res.arenaCoins} 🪙`, 'gold');
        await this.refreshProfile();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  setTab(tab) {
    this.currentTab = tab;
    document.querySelectorAll('.nav-tab[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === tab);
    });

    const container = document.getElementById('lobby-tab-content');
    if (!container) return;

    switch (tab) {
      case 'duel':
        this.renderDuelTab(container);
        break;
      case 'boss':
        this.renderBossRushTab(container);
        break;
      case 'puzzles':
        this.renderPuzzlesTab(container);
        break;
      case 'tournaments':
        this.renderTournamentsTab(container);
        break;
      case 'history':
        this.renderHistoryTab(container);
        break;
      case 'lan':
        this.renderLanTab(container);
        break;
      default:
        this.renderDuelTab(container);
    }
  }

  // =========================================================================
  // TAB 1: DUELO / COACH IA
  // =========================================================================
  renderDuelTab(container) {
    container.innerHTML = `
      <div class="glass-panel lobby-panel">
        <div class="section-header">
          <div>
            <h2 class="section-title">${SVG_ICONS.swords} Duelo &amp; Treinamento Coach IA</h2>
            <p class="section-sub">Escolha a variante, o adversário de IA e ative o Coach em tempo real.</p>
          </div>
          <button id="btn-start-duel" class="btn btn-primary btn-lg" type="button">
            ${SVG_ICONS.play} Iniciar Partida
          </button>
        </div>

        <div class="options-row" style="margin-top:8px;">
          <div class="option-group">
            <label>Variante de Damas</label>
            <div class="segmented-control" id="duel-variant-seg">
              <button type="button" class="seg-btn ${this.selectedVariant === 'BRAZILIAN' ? 'active' : ''}" data-variant="BRAZILIAN">
                Damas Brasileiras (8×8)
              </button>
              <button type="button" class="seg-btn ${this.selectedVariant === 'CLASSIC' ? 'active' : ''}" data-variant="CLASSIC">
                Clássicas (Americanas)
              </button>
            </div>
            <div style="font-size:11px;color:var(--text-secondary);">
              ${
                this.selectedVariant === 'BRAZILIAN'
                  ? 'Dama Voadora • Lei da Maioria • Captura para trás • Promoção só ao parar.'
                  : 'Dama anda 1 casa • Captura apenas para frente (pedras) • Promoção imediata.'
              }
            </div>
          </div>
        </div>

        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-secondary);font-weight:700;margin-bottom:10px;">
          Escolha seu Oponente IA (800 – 2400 ELO)
        </div>
        <div class="cards-grid" id="duel-bots-grid">
          ${BOTS.map(
            (b) => `
            <div class="bot-card ${this.selectedBot === b.id ? 'selected' : ''}" data-bot="${b.id}">
              <div class="bot-header">
                <div class="bot-emblem-wrap">${b.icon}</div>
                <span class="elo-badge">${b.elo} ELO</span>
              </div>
              <div style="font-weight:800;font-size:14px;line-height:1.25;">${escapeHtml(b.name)}</div>
              <p style="font-size:11.5px;color:var(--text-secondary);line-height:1.4;">${escapeHtml(b.desc)}</p>
            </div>`
          ).join('')}
        </div>

        <div class="options-row">
          <div class="option-group">
            <label>Sua Cor</label>
            <div class="segmented-control" id="duel-color-seg">
              <button type="button" class="seg-btn ${this.selectedColor === 'w' ? 'active' : ''}" data-color="w">${SVG_ICONS.discWhite} Brancas (1º)</button>
              <button type="button" class="seg-btn ${this.selectedColor === 'b' ? 'active' : ''}" data-color="b">${SVG_ICONS.discRed} Pretas</button>
              <button type="button" class="seg-btn ${this.selectedColor === 'random' ? 'active' : ''}" data-color="random">${SVG_ICONS.shuffle} Aleatório</button>
            </div>
          </div>

          <div class="option-group">
            <label>Controle de Tempo</label>
            <div class="segmented-control" id="duel-time-seg">
              ${TIME_CONTROLS.map(
                (t) =>
                  `<button type="button" class="seg-btn ${this.selectedTime === t.id ? 'active' : ''}" data-time="${t.id}">${t.label}</button>`
              ).join('')}
            </div>
          </div>

          <div class="option-group" style="max-width:230px;">
            <label>Modo Coach IA</label>
            <label class="toggle-switch">
              <input type="checkbox" id="chk-coach-mode" ${this.coachEnabled ? 'checked' : ''} />
              <span style="font-size:12px;font-weight:600;color:var(--text-primary);">
                Setas &amp; Análise em Tempo Real
              </span>
            </label>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('#duel-variant-seg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedVariant = btn.dataset.variant;
        this.renderDuelTab(container);
      });
    });

    container.querySelectorAll('#duel-bots-grid .bot-card').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedBot = card.dataset.bot;
        container.querySelectorAll('#duel-bots-grid .bot-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
      });
    });

    container.querySelectorAll('#duel-color-seg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedColor = btn.dataset.color;
        container.querySelectorAll('#duel-color-seg .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    container.querySelectorAll('#duel-time-seg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTime = btn.dataset.time;
        container.querySelectorAll('#duel-time-seg .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    container.querySelector('#chk-coach-mode')?.addEventListener('change', (ev) => {
      this.coachEnabled = ev.target.checked;
    });

    container.querySelector('#btn-start-duel')?.addEventListener('click', () => {
      this.callbacks.onStartGame?.({
        mode: this.coachEnabled ? 'COACH_MODE' : 'QUICK_MATCH',
        variant: this.selectedVariant,
        botId: this.selectedBot,
        color: this.selectedColor,
        timeControl: this.selectedTime,
      });
    });
  }

  // =========================================================================
  // TAB 2: BOSS RUSH (5 MESTRES)
  // =========================================================================
  renderBossRushTab(container) {
    const best = this.profile?.bossRushBest || 0;
    const progressPct = Math.min(100, Math.round((best / 5) * 100));

    container.innerHTML = `
      <div class="glass-panel lobby-panel">
        <div class="section-header">
          <div>
            <h2 class="section-title">${SVG_ICONS.crown} Boss Rush — Desafio dos 5 Mestres</h2>
            <p class="section-sub">Enfrente os 5 bots em sequência crescente de ELO com 2 vidas e recompensas acumuladas!</p>
          </div>
          <button id="btn-launch-boss-rush" class="btn btn-gold btn-lg" type="button">
            ${SVG_ICONS.crown} Iniciar Boss Rush
          </button>
        </div>

        <div class="options-row" style="margin-top:8px;">
          <div class="option-group">
            <label>Variante do Desafio</label>
            <div class="segmented-control" id="boss-variant-seg">
              <button type="button" class="seg-btn ${this.selectedVariant === 'BRAZILIAN' ? 'active' : ''}" data-variant="BRAZILIAN">Damas Brasileiras</button>
              <button type="button" class="seg-btn ${this.selectedVariant === 'CLASSIC' ? 'active' : ''}" data-variant="CLASSIC">Clássicas</button>
            </div>
          </div>
          <div class="option-group">
            <label>Seu Recorde Pessoal (${best}/5 Mestres)</label>
            <div class="progress-track" style="margin-top:6px;">
              <div class="progress-fill" style="width:${progressPct}%;"></div>
            </div>
            <div style="font-size:11px;color:var(--royal-gold);font-weight:700;">
              Vidas por run: 2 vidas • Bônus total até +785 Cr
            </div>
          </div>
        </div>

        <div class="boss-ladder">
          ${BOTS.map((b, idx) => {
            const stage = idx + 1;
            const cleared = best >= stage;
            return `
              <div class="boss-step ${cleared ? 'cleared' : idx === best ? 'current' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:11px;font-weight:800;color:var(--text-secondary);">ESTÁGIO ${stage}</span>
                  <span>${cleared ? SVG_ICONS.check : SVG_ICONS.lock}</span>
                </div>
                <div class="bot-emblem-row" style="margin:4px 0;">
                  ${b.icon}
                  <span style="font-size:14px;font-weight:800;">${escapeHtml(b.name)}</span>
                </div>
                <div style="font-family:var(--font-mono);font-size:12px;color:var(--neon-cyan);">${b.elo} ELO</div>
                <div style="font-family:var(--font-mono);font-size:12px;color:var(--royal-gold);font-weight:800;">+${b.reward} Cr</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.querySelectorAll('#boss-variant-seg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedVariant = btn.dataset.variant;
        this.renderBossRushTab(container);
      });
    });

    container.querySelector('#btn-launch-boss-rush')?.addEventListener('click', () => {
      this.callbacks.onStartBossRush?.(this.selectedVariant);
    });
  }

  // =========================================================================
  // TAB 3: PUZZLES TÁTICOS + PUZZLE RUSH SOBREVIVÊNCIA
  // =========================================================================
  renderPuzzlesTab(container) {
    container.innerHTML = `
      <div class="glass-panel lobby-panel">
        <div class="section-header">
          <div>
            <h2 class="section-title">${SVG_ICONS.target} Puzzles Táticos &amp; Puzzle Rush</h2>
            <p class="section-sub">Domine golpes 2 por 1, Lei da Maioria, Captura para Trás e Golpe Turco.</p>
          </div>
          <div class="elo-badge" style="font-size:13px;padding:6px 12px;">
            Rating Tático: ${this.profile?.tacticalRating || 1200}
          </div>
        </div>

        <div class="cards-grid" style="margin-bottom:18px;">
          <div class="mode-card" style="border-color:rgba(244,63,94,0.38);">
            <div style="color:var(--neon-cyan);">${SVG_ICONS.target}</div>
            <h3 style="font-size:16px;font-weight:800;color:var(--neon-cyan);">Treino Tático Curado</h3>
            <p style="font-size:12px;color:var(--text-secondary);">
              Resolva combinações clássicas passo a passo com dicas, feedback imediato e +25 Cr por puzzle inédito.
            </p>
            <button id="btn-start-puzzle-normal" class="btn btn-primary" type="button" style="margin-top:auto;">
              ${SVG_ICONS.play} Resolver Puzzle
            </button>
          </div>

          <div class="mode-card" style="border-color:rgba(245,196,81,0.45);background:rgba(245,196,81,0.06);">
            <div style="color:var(--royal-gold);">${SVG_ICONS.bolt}</div>
            <h3 style="font-size:16px;font-weight:800;color:var(--royal-gold);">Puzzle Rush — Sobrevivência</h3>
            <p style="font-size:12px;color:var(--text-secondary);">
              3 minutos no relógio e 3 vidas. Resolva o máximo de golpes seguidos sem errar!
            </p>
            <button id="btn-start-puzzle-rush" class="btn btn-gold" type="button" style="margin-top:auto;">
              ${SVG_ICONS.bolt} Iniciar Puzzle Rush
            </button>
          </div>
        </div>

        <div class="options-row">
          <div class="option-group">
            <label>Variante dos Puzzles</label>
            <div class="segmented-control" id="puz-variant-seg">
              <button type="button" class="seg-btn ${this.selectedVariant === 'BRAZILIAN' ? 'active' : ''}" data-variant="BRAZILIAN">Damas Brasileiras</button>
              <button type="button" class="seg-btn ${this.selectedVariant === 'CLASSIC' ? 'active' : ''}" data-variant="CLASSIC">Clássicas</button>
            </div>
          </div>
          <div class="option-group">
            <label>Filtrar por Tema Tático</label>
            <select id="puz-theme-select" class="select-styled">
              ${PUZZLE_THEMES.map(
                (t) => `<option value="${t.id}" ${this.selectedPuzzleTheme === t.id ? 'selected' : ''}>${t.label}</option>`
              ).join('')}
            </select>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('#puz-variant-seg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedVariant = btn.dataset.variant;
        this.renderPuzzlesTab(container);
      });
    });

    container.querySelector('#puz-theme-select')?.addEventListener('change', (ev) => {
      this.selectedPuzzleTheme = ev.target.value;
    });

    container.querySelector('#btn-start-puzzle-normal')?.addEventListener('click', () => {
      this.callbacks.onStartPuzzle?.(this.selectedPuzzleTheme, this.selectedVariant);
    });

    container.querySelector('#btn-start-puzzle-rush')?.addEventListener('click', () => {
      this.callbacks.onStartPuzzleRush?.(this.selectedVariant);
    });
  }

  // =========================================================================
  // TAB 4: TORNEIOS SUÍÇOS & COPA ARENA
  // =========================================================================
  async renderTournamentsTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel"><p style="color:var(--text-secondary);">Carregando torneios...</p></div>`;

    let list = [];
    try {
      const data = await api.getTournaments();
      list = data.tournaments || data || [];
    } catch (err) {
      showToast(`Erro ao carregar torneios: ${err.message}`, 'error');
    }

    container.innerHTML = `
      <div class="glass-panel lobby-panel">
        <div class="section-header">
          <div>
            <h2 class="section-title">${SVG_ICONS.trophy} Torneios Suíços &amp; Copa Arena</h2>
            <p class="section-sub">Dispute rodadas contra os bots da Arena, suba no Buchholz e conquiste o pódio!</p>
          </div>
        </div>

        <form id="form-create-tournament" class="options-row" style="margin-top:8px;">
          <div class="option-group">
            <label>Nome do Torneio</label>
            <input id="trn-name" class="input-styled" type="text" value="Copa Royal Damas" maxlength="40" required />
          </div>
          <div class="option-group">
            <label>Formato</label>
            <select id="trn-format" class="select-styled">
              <option value="SWISS_4">Suíço (4 Rodadas • 6 Jogadores)</option>
              <option value="ARENA_CUP">Copa Arena (Mata-Mata 8 Jogadores)</option>
            </select>
          </div>
          <div class="option-group">
            <label>Variante</label>
            <select id="trn-variant" class="select-styled">
              <option value="BRAZILIAN">Damas Brasileiras</option>
              <option value="CLASSIC">Clássicas</option>
            </select>
          </div>
          <div class="option-group" style="max-width:140px;">
            <label>Inscrição (Cr)</label>
            <input id="trn-fee" class="input-styled" type="number" min="0" max="5000" step="50" value="100" />
          </div>
          <div class="option-group" style="max-width:160px;justify-content:flex-end;">
            <button class="btn btn-gold" type="submit">${SVG_ICONS.trophy} Criar Torneio</button>
          </div>
        </form>

        <div id="tournaments-list" style="display:flex;flex-direction:column;gap:14px;">
          ${
            list.length === 0
              ? `<p style="color:var(--text-secondary);font-size:13px;">Nenhum torneio criado ainda. Crie o primeiro acima!</p>`
              : list.map((t) => this._renderTournamentCard(t)).join('')
          }
        </div>
      </div>
    `;

    container.querySelector('#form-create-tournament')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const name = container.querySelector('#trn-name')?.value?.trim() || 'Copa Arena';
      const format = container.querySelector('#trn-format')?.value || 'SWISS_4';
      const variant = container.querySelector('#trn-variant')?.value || 'BRAZILIAN';
      const entryFee = Number(container.querySelector('#trn-fee')?.value || 100);
      try {
        await api.createTournament({
          name,
          format,
          variant,
          entryFee,
          timeControl: '5+3',
        });
        showToast('Torneio criado com sucesso!', 'gold');
        await this.refreshProfile();
        this.renderTournamentsTab(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-trn-next]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.trnNext;
        try {
          const res = await api.nextTournamentRound(id);
          if (res.playerGameId) {
            this.callbacks.onStartGame?.({ resumeGameId: res.playerGameId, tournamentId: id });
          } else {
            showToast('Rodada simulada!', 'success');
            await this.refreshProfile();
            this.renderTournamentsTab(container);
          }
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-trn-forfeit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmAction({
          title: 'Abandonar Torneio',
          message: 'Deseja desistir deste torneio? A taxa de inscrição não será reembolsada.',
          confirmLabel: 'Desistir',
        });
        if (!ok) return;
        try {
          await api.forfeitTournament(btn.dataset.trnForfeit);
          showToast('Você desistiu do torneio.', 'info');
          this.renderTournamentsTab(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  _renderTournamentCard(t) {
    const state = typeof t.state_json === 'string' ? JSON.parse(t.state_json) : t.state || t;
    const standings = state?.standings || t.standings || [];
    const status = t.status || state?.status || 'ACTIVE';
    const currentRound = t.current_round ?? t.currentRound ?? 1;
    const totalRounds = t.total_rounds ?? t.totalRounds ?? 4;
    const prizePool = t.prize_pool ?? t.prizePool ?? 0;

    return `
      <div class="glass-panel" style="padding:16px;border-color:${status === 'ACTIVE' ? 'var(--border-neon)' : 'var(--border-subtle)'};">
        <div class="section-header" style="margin-bottom:10px;">
          <div>
            <div style="font-size:16px;font-weight:800;">${escapeHtml(t.name)}</div>
            <div style="font-size:12px;color:var(--text-secondary);">
              ${escapeHtml(t.variant || 'BRAZILIAN')} • ${escapeHtml(t.format || 'SWISS_4')} • Rodada ${currentRound}/${totalRounds} • Premiação: <strong style="color:var(--royal-gold);">${prizePool} 🪙</strong>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="elo-badge">${escapeHtml(status)}</span>
            ${
              status === 'ACTIVE'
                ? `<button class="btn btn-primary btn-sm" data-trn-next="${escapeHtml(t.id)}" type="button">⚔️ Jogar Rodada</button>
                   <button class="btn btn-danger btn-sm" data-trn-forfeit="${escapeHtml(t.id)}" type="button">Desistir</button>`
                : ''
            }
          </div>
        </div>

        ${
          standings.length
            ? `<div style="overflow-x:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Jogador</th>
                      <th>ELO</th>
                      <th>Pts</th>
                      <th>Buchholz / Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${standings
                      .map(
                        (s, i) => `
                      <tr>
                        <td style="font-weight:800;color:${i === 0 ? 'var(--royal-gold)' : 'var(--text-secondary)'};">${i + 1}º</td>
                        <td style="font-weight:${s.isPlayer || s.isHuman ? '800' : '600'};color:${s.isPlayer || s.isHuman ? 'var(--neon-cyan)' : 'var(--text-primary)'};">
                          ${escapeHtml(s.name || s.username || 'Bot')}
                        </td>
                        <td style="font-family:var(--font-mono);">${s.elo || 1200}</td>
                        <td style="font-family:var(--font-mono);font-weight:800;">${s.points ?? s.score ?? 0}</td>
                        <td style="font-family:var(--font-mono);">${s.buchholz ?? s.tiebreak ?? 0}</td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : ''
        }
      </div>
    `;
  }

  // =========================================================================
  // TAB 5: HISTÓRICO & REPLAY LANCE A LANCE
  // =========================================================================
  async renderHistoryTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel"><p style="color:var(--text-secondary);">Carregando histórico de partidas...</p></div>`;

    let games = [];
    try {
      const variantParam = this.historyFilterVariant === 'ALL' ? '' : this.historyFilterVariant;
      const data = await api.getGames(25, 0, variantParam);
      games = data.games || [];
    } catch (err) {
      showToast(`Erro ao carregar histórico: ${err.message}`, 'error');
    }

    container.innerHTML = `
      <div class="glass-panel lobby-panel">
        <div class="section-header">
          <div>
            <h2 class="section-title">${SVG_ICONS.history} Histórico de Partidas &amp; Replay</h2>
            <p class="section-sub">Reveja suas partidas lance a lance no tabuleiro interativo.</p>
          </div>
          <select id="hist-variant-filter" class="select-styled">
            <option value="ALL" ${this.historyFilterVariant === 'ALL' ? 'selected' : ''}>Todas as Variantes</option>
            <option value="BRAZILIAN" ${this.historyFilterVariant === 'BRAZILIAN' ? 'selected' : ''}>Damas Brasileiras</option>
            <option value="CLASSIC" ${this.historyFilterVariant === 'CLASSIC' ? 'selected' : ''}>Clássicas</option>
          </select>
        </div>

        ${
          games.length === 0
            ? `<p style="color:var(--text-secondary);font-size:13px;">Nenhuma partida registrada ainda. Jogue um duelo para aparecer aqui!</p>`
            : `<div style="overflow-x:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Modo / Variante</th>
                      <th>Adversário</th>
                      <th>Resultado</th>
                      <th>Elo</th>
                      <th>Precisão</th>
                      <th>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${games
                      .map((g) => {
                        const eloD = Number(g.eloDelta ?? g.elo_delta ?? 0);
                        const acc = Number(g.accuracyPct ?? g.accuracy_pct ?? 0);
                        const opp = g.opponentName ?? g.opponent_name ?? 'Bot';
                        const oppElo = g.opponentElo ?? g.opponent_elo ?? 1200;
                        return `
                          <tr>
                            <td>
                              <div style="font-weight:700;">${escapeHtml(g.mode)}</div>
                              <div style="font-size:11px;color:var(--text-secondary);">${escapeHtml(g.variant || 'BRAZILIAN')}</div>
                            </td>
                            <td>${escapeHtml(opp)} <span class="elo-badge">${oppElo}</span></td>
                            <td style="font-family:var(--font-mono);font-weight:800;">${escapeHtml(g.result)}</td>
                            <td style="font-family:var(--font-mono);color:${eloD >= 0 ? 'var(--emerald)' : 'var(--danger)'};">
                              ${eloD > 0 ? `+${eloD}` : eloD}
                            </td>
                            <td style="font-family:var(--font-mono);">${acc.toFixed(1)}%</td>
                            <td>
                              <button class="btn btn-ghost btn-sm" data-replay-id="${escapeHtml(g.id)}" type="button">
                                🔍 Replay
                              </button>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    `;

    container.querySelector('#hist-variant-filter')?.addEventListener('change', (ev) => {
      this.historyFilterVariant = ev.target.value;
      this.renderHistoryTab(container);
    });

    container.querySelectorAll('[data-replay-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onOpenReplay?.(btn.dataset.replayId);
      });
    });
  }

  // =========================================================================
  // TAB 6: MULTIPLAYER LAN VIA SSE
  // =========================================================================
  async renderLanTab(container) {
    container.innerHTML = `<div class="glass-panel lobby-panel"><p style="color:var(--text-secondary);">Detectando rede local e salas LAN...</p></div>`;

    let net = { urls: [] };
    let rooms = [];
    try {
      const [n, r] = await Promise.all([
        api.getNetworkInfo().catch(() => ({ urls: [] })),
        api.getRooms().catch(() => ({ rooms: [] })),
      ]);
      net = n || { urls: [] };
      rooms = r?.rooms || r || [];
    } catch {
      // fallback silent
    }

    const defaultName = resolveBestPlayerName(this.profile?.username || 'Jogador');
    const isGateway = typeof window !== 'undefined' && window.location.pathname.startsWith('/checkers');
    const urls = (isGateway && Array.isArray(net.gatewayUrls) && net.gatewayUrls.length)
      ? net.gatewayUrls
      : (net.urls || []);

    container.innerHTML = `
      <div class="glass-panel lobby-panel">
        <div class="section-header">
          <div>
            <h2 class="section-title">${SVG_ICONS.globe} Jogar com Amigos (Link, QR &amp; Espectador)</h2>
            <p class="section-sub">Crie uma sala, compartilhe o link ou QR Code e jogue com revanche contínua e chat ao vivo.</p>
          </div>
          <button id="btn-refresh-lan" class="btn btn-ghost btn-sm" type="button">${SVG_ICONS.refresh} Atualizar Salas</button>
        </div>

        ${
          urls.length
            ? `<div style="margin-bottom:16px;padding:12px 14px;border-radius:12px;background:rgba(244,63,94,0.09);border:1px solid var(--border-neon);">
                 <div style="font-size:11px;font-weight:800;color:var(--neon-cyan);text-transform:uppercase;margin-bottom:6px;">Endereços na Rede Local</div>
                 <div style="display:flex;flex-wrap:wrap;gap:8px;">
                   ${urls
                     .map(
                       (u) =>
                         `<button type="button" class="btn btn-ghost btn-sm" data-copy-url="${escapeHtml(u)}">${SVG_ICONS.copy} ${escapeHtml(u)}</button>`
                     )
                     .join('')}
                 </div>
               </div>`
            : ''
        }

        <div class="cards-grid" style="margin-bottom:18px;">
          <form id="form-lan-create" class="glass-panel" style="padding:16px;display:flex;flex-direction:column;gap:10px;">
            <h3 style="font-size:15px;font-weight:800;color:var(--neon-cyan);display:flex;align-items:center;gap:6px;">${SVG_ICONS.plus} Criar Sala com Amigos</h3>
            <input id="lan-host-name" class="input-styled" type="text" value="${escapeHtml(defaultName)}" placeholder="Seu nome" required />
            <div class="form-grid">
              <select id="lan-variant" class="select-styled">
                <option value="BRAZILIAN">Brasileiras</option>
                <option value="CLASSIC">Clássicas</option>
              </select>
              <select id="lan-time" class="select-styled">
                ${TIME_CONTROLS.map((t) => `<option value="${t.id}">${t.label}</option>`).join('')}
              </select>
              <select id="lan-color" class="select-styled">
                <option value="w">Brancas</option>
                <option value="b">Pretas</option>
              </select>
            </div>
            <button class="btn btn-primary" type="submit">${SVG_ICONS.plus} Criar Sala &amp; Gerar QR</button>
          </form>

          <form id="form-lan-join" class="glass-panel" style="padding:16px;display:flex;flex-direction:column;gap:10px;">
            <h3 style="font-size:15px;font-weight:800;color:var(--royal-gold);display:flex;align-items:center;gap:6px;">${SVG_ICONS.door} Entrar ou Assistir por Código</h3>
            <input id="lan-guest-name" class="input-styled" type="text" value="${escapeHtml(defaultName)}" placeholder="Seu nome" required />
            <input id="lan-room-code" class="input-styled" type="text" placeholder="Ex: DAM-7K" style="text-transform:uppercase;font-family:var(--font-mono);font-weight:800;" required />
            <div style="display:flex;gap:8px;margin-top:auto;">
              <button class="btn btn-gold" type="submit" style="flex:1;">${SVG_ICONS.door} Jogar</button>
              <button id="btn-lan-watch" class="btn btn-ghost" type="button">👁 Assistir</button>
            </div>
          </form>
        </div>

        <h3 style="font-size:14px;font-weight:800;margin-bottom:10px;">Salas Ativas (${rooms.length})</h3>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${
            rooms.length === 0
              ? `<p style="color:var(--text-secondary);font-size:13px;">Nenhuma sala ativa no momento.</p>`
              : rooms
                  .map(
                    (r) => `
                <div class="glass-panel" style="padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div>
                    <span class="room-code-big" style="font-size:14px;padding:3px 10px;">${escapeHtml(r.code)}</span>
                    <span style="margin-left:10px;font-weight:700;">Host: ${escapeHtml(r.hostName || r.players?.w?.name || r.players?.b?.name || 'Anfitrião')}</span>
                    <span style="margin-left:8px;font-size:12px;color:var(--text-secondary);">${escapeHtml(r.variant || 'BRAZILIAN')} • ${escapeHtml(r.timeControl || '10+5')}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="elo-badge">${escapeHtml(r.status)}</span>
                    ${
                      r.status === 'WAITING'
                        ? `<button class="btn btn-primary btn-sm" data-quick-join="${escapeHtml(r.code)}" type="button">Entrar</button>`
                        : ''
                    }
                    <button class="btn btn-ghost btn-sm" data-quick-watch="${escapeHtml(r.code)}" type="button">👁 Assistir</button>
                  </div>
                </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    container.querySelector('#btn-refresh-lan')?.addEventListener('click', () => this.renderLanTab(container));

    container.querySelectorAll('[data-copy-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(btn.dataset.copyUrl).catch(() => {});
        showToast('Endereço copiado para a área de transferência!', 'success');
      });
    });

    container.querySelector('#form-lan-create')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        const res = await api.createRoom({
          hostName: container.querySelector('#lan-host-name')?.value?.trim() || defaultName,
          variant: container.querySelector('#lan-variant')?.value || 'BRAZILIAN',
          timeControl: container.querySelector('#lan-time')?.value || '10+5',
          hostColor: container.querySelector('#lan-color')?.value || 'w',
        });
        this.callbacks.onJoinLanRoom?.({
          room: res.room,
          playerToken: res.playerToken,
          playerColor: res.assignedColor || res.room?.hostColor || 'w',
          showShareModal: true,
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#form-lan-join')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const code = container.querySelector('#lan-room-code')?.value?.trim()?.toUpperCase();
      const guestName = container.querySelector('#lan-guest-name')?.value?.trim() || defaultName;
      if (!code) return;
      try {
        const res = await api.joinRoom(code, guestName);
        this.callbacks.onJoinLanRoom?.({
          room: res.room,
          playerToken: res.playerToken,
          playerColor: res.assignedColor || 'b',
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-lan-watch')?.addEventListener('click', () => {
      const code = container.querySelector('#lan-room-code')?.value?.trim()?.toUpperCase();
      if (!code) {
        showToast('Digite o código da sala para assistir.', 'error');
        return;
      }
      this.callbacks.onWatchLanRoom?.(code);
    });

    container.querySelectorAll('[data-quick-join]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.quickJoin;
        const guestName = container.querySelector('#lan-guest-name')?.value?.trim() || defaultName;
        try {
          const res = await api.joinRoom(code, guestName);
          this.callbacks.onJoinLanRoom?.({
            room: res.room,
            playerToken: res.playerToken,
            playerColor: res.assignedColor || 'b',
          });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-quick-watch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onWatchLanRoom?.(btn.dataset.quickWatch);
      });
    });
  }
}
