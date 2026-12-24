/**
 * Royal Chess Arena — Lobby, Perfil Gamer, Modos, Torneios, Histórico & LAN
 */

import { api } from './api.js';
import { showToast, confirmAction, escapeHtml } from './modals.js';

export const BOTS = [
  {
    id: 'BEGINNER_800',
    name: 'Novato da Taverna',
    elo: 800,
    icon: '🍺',
    desc: 'Comete imprecisões táticas ocasionais. Ideal para aquecer.',
  },
  {
    id: 'CLUB_1200',
    name: 'Jogador de Clube',
    elo: 1200,
    icon: '♟️',
    desc: 'Conhece aberturas básicas e pune peças penduradas.',
  },
  {
    id: 'ADVANCED_1600',
    name: 'Mestre Local',
    elo: 1600,
    icon: '⚔️',
    desc: 'Calcula táticas de 2-3 lances com sólido jogo posicional.',
  },
  {
    id: 'MASTER_2000',
    name: 'Mestre FIDE',
    elo: 2000,
    icon: '🛡️',
    desc: 'Livro estendido, finais precisos e pressão constante.',
  },
  {
    id: 'GRANDMASTER_2400',
    name: 'Grande Mestre',
    elo: 2400,
    icon: '👑',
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
  constructor({ onStartGame, onStartOpening, onStartPuzzle, onStartPuzzleRush, onStartBossRush, onOpenReplay, onJoinLanRoom, onProfileUpdated }) {
    this.callbacks = {
      onStartGame,
      onStartOpening,
      onStartPuzzle,
      onStartPuzzleRush,
      onStartBossRush,
      onOpenReplay,
      onJoinLanRoom,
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
              <button id="btn-edit-username" class="icon-btn" title="Editar Nickname" style="padding:3px 7px;font-size:11px;">✏️</button>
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
            <div class="value" style="color:var(--royal-gold);">${p.arena_coins} 🪙</div>
          </div>
          <div class="stat-box">
            <div class="label">Precisão Média</div>
            <div class="value" style="color:var(--emerald);">${Number(p.avg_accuracy || 0).toFixed(1)}%</div>
          </div>
        </div>

        ${
          p.arena_coins < 200
            ? `<button id="btn-topup-coins" class="btn btn-gold btn-sm" type="button">
                 🪙 Recarga Gratuita (+500 Arena Coins)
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

    container.querySelector('#btn-edit-username')?.addEventListener('click', async () => {
      const nextName = window.prompt('Novo nickname na Arena:', p.username);
      if (!nextName || nextName.trim() === p.username) return;
      try {
        await api.updateUsername(nextName.trim());
        showToast('Nickname atualizado!', 'success');
        await this.refreshProfile();
      } catch (err) {
        showToast(err.message, 'error');
      }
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
            <stop offset="0%" stop-color="#00f0ff" stop-opacity="0.38"/>
            <stop offset="100%" stop-color="#00f0ff" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        <polygon points="${areaPoints}" fill="url(#eloGrad)" />
        <polyline fill="none" stroke="#00f0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}" />
        ${coords
          .map(
            (c, i) =>
              `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${i === coords.length - 1 ? 4 : 2.5}" fill="${
                i === coords.length - 1 ? '#f5b942' : '#00f0ff'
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
          <h2 class="section-title">⚔️ Duelo na Arena & Coach IA</h2>
          <span style="font-size:12px;color:var(--text-secondary);">Motor FIDE 60fps · 5 Níveis</span>
        </div>

        <div class="cards-grid">
          ${BOTS.map(
            (b) => `
            <div class="bot-card ${this.selectedBot === b.id ? 'selected' : ''}" data-bot="${b.id}">
              <div class="bot-header">
                <span style="font-size:22px;">${b.icon}</span>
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
              <button class="seg-btn ${this.selectedColor === 'random' ? 'active' : ''}" data-color="random" type="button">🎲 Aleatório</button>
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
                <div style="font-weight:700;font-size:13px;color:var(--neon-cyan);">🧠 Ativar Coach IA em Tempo Real</div>
                <div style="font-size:11px;color:var(--text-muted);">Barra de avaliação, classificação de lances e setas táticas</div>
              </div>
            </label>

            <label class="toggle-switch">
              <input id="toggle-chess960-lobby" type="checkbox" ${this.chess960Enabled ? 'checked' : ''} />
              <div>
                <div style="font-weight:700;font-size:13px;color:var(--royal-gold);">🎲 Chess960 (Fischer Random)</div>
                <div style="font-size:11px;color:var(--text-muted);">Posição inicial aleatória das peças</div>
              </div>
            </label>
          </div>

          <button id="btn-launch-duel" class="btn btn-primary" type="button" style="padding:12px 28px;font-size:14px;">
            🚀 Iniciar Partida
          </button>
        </div>

        <div class="glass-panel-neon" style="margin-top:18px;padding:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;">
          <div>
            <div style="font-weight:800;font-size:15px;color:var(--royal-gold);">👑 Boss Rush — Torre dos Mestres (5 Mestres)</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
              Enfrente sequencialmente 800 → 1200 → 1600 → 2000 → 2400 ELO com 3 vidas (❤️❤️❤️).
            </div>
          </div>
          <button id="btn-start-boss-rush" class="btn btn-gold" type="button" style="padding:10px 22px;font-size:13px;">
            👑 Boss Rush (5 Mestres)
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
            <h2 class="section-title">📖 Treino de Aberturas (ECO)</h2>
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
            <h2 class="section-title">🧩 Puzzles Táticos</h2>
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
              ⚡ Iniciar Desafio Tático
            </button>
          </div>

          <div class="glass-panel-neon" style="margin-top:20px;padding:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;">
            <div>
              <div style="font-weight:800;font-size:15px;color:var(--neon-cyan);">⚡ Puzzle Rush (3 min / 3 vidas)</div>
              <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
                Sobrevivência tática: resolva o máximo de puzzles em 3:00 com ❤️❤️❤️. Recorde atual: <strong style="color:var(--royal-gold);">${Number(localStorage.getItem('rca_puzzle_rush_best') || 0)} pts</strong>
              </div>
            </div>
            <button id="btn-start-puzzle-rush" class="btn btn-primary" type="button" style="padding:10px 22px;font-size:13px;">
              ⚡ Puzzle Rush (3 min / 3 vidas)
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
              🏆 Inscrever-se & Iniciar Torneio
            </button>
          </div>
        `;
      }

      container.innerHTML = `
        <div class="glass-panel lobby-panel">
          <div class="section-header">
            <h2 class="section-title">🏆 Campeonatos & Torneios Suíços</h2>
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
            <h2 class="section-title">📜 Histórico & Replay (${total})</h2>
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

      const defaultName = this.profile?.username || 'Player';
      const lanUrl = netInfo.urls?.find((u) => !u.includes('localhost')) || netInfo.urls?.[0] || `http://${netInfo.primaryIp}:${netInfo.port}`;

      container.innerHTML = `
        <div class="glass-panel lobby-panel">
          <div class="section-header">
            <h2 class="section-title">🌐 Multiplayer LAN (SSE Tempo Real)</h2>
            <button id="btn-refresh-lan" class="btn btn-ghost btn-sm" type="button">🔄 Atualizar</button>
          </div>

          <div style="padding:12px 14px;border-radius:var(--radius-md);background:rgba(0,240,255,0.08);border:1px solid var(--border-neon);margin-bottom:18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <div>
              <div style="font-size:11px;color:var(--neon-cyan);font-weight:700;text-transform:uppercase;">Endereço na Rede Local (Wi-Fi / LAN)</div>
              <div style="font-family:var(--font-mono);font-size:14px;font-weight:700;">${escapeHtml(lanUrl)}</div>
            </div>
            <button id="btn-copy-lan-url" class="btn btn-primary btn-sm" type="button">📋 Copiar Link</button>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-bottom:20px;">
            <div class="mode-card" style="cursor:default;">
              <h3 style="font-size:15px;font-weight:800;">Criar Sala LAN</h3>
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
              <button id="btn-create-room" class="btn btn-primary" type="button" style="margin-top:6px;">➕ Criar Sala</button>
            </div>

            <div class="mode-card" style="cursor:default;">
              <h3 style="font-size:15px;font-weight:800;">Entrar com Código</h3>
              <label style="font-size:11px;color:var(--text-muted);">Seu Nome</label>
              <input id="lan-guest-name" class="input-field" value="${escapeHtml(defaultName)}" />
              <label style="font-size:11px;color:var(--text-muted);">Código da Sala (6 caracteres)</label>
              <input id="lan-join-code" class="input-field" placeholder="Ex: ABC123" maxlength="6" style="text-transform:uppercase;font-family:var(--font-mono);" />
              <button id="btn-join-room" class="btn btn-purple" type="button" style="margin-top:6px;">🚪 Entrar na Sala</button>
            </div>
          </div>

          <h3 style="font-size:14px;font-weight:700;margin-bottom:8px;color:var(--text-secondary);">Salas Abertas na Rede</h3>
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
                      <div style="font-size:13px;">Host: <strong>${escapeHtml(r.hostName || 'Jogador')}</strong></div>
                      <button class="btn btn-primary btn-sm" data-quick-join="${escapeHtml(r.roomCode || r.code)}" type="button">Entrar</button>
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
          this.callbacks.onJoinLanRoom(data);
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

      container.querySelectorAll('[data-quick-join]').forEach((btn) => {
        btn.addEventListener('click', () => joinByCode(btn.dataset.quickJoin));
      });
    } catch (err) {
      container.innerHTML = `<div class="glass-panel lobby-panel">Erro ao carregar LAN: ${escapeHtml(err.message)}</div>`;
    }
  }
}
