/**
 * Royal Checkers Arena — Main Application Orchestrator
 */

import { api, createSseStream, emitArenaEvent } from './api.js';
import { CheckersBoardView, buildReplayState } from './board.js';
import { LobbyController, BOTS } from './lobby.js';
import {
  showToast,
  showGameOverModal,
  showCustomResultModal,
  launchNeonConfetti,
  confirmAction,
  escapeHtml,
} from './modals.js';
import { sound } from './sound.js';
import {
  resolveBestPlayerName,
  saveRoomSession,
  loadRoomSession,
  clearRoomSession,
  readRoomParamsFromUrl,
  openShareRoomModal,
  mountRoomSocialDock,
  unmountRoomSocialDock,
} from '/portal/friends-room-kit.js';

const CLASSIFICATION_META = {
  BRILLIANT: { symbol: '!!', label: 'Brilhante' },
  GREAT: { symbol: '!', label: 'Ótimo Lance' },
  BEST: { symbol: '★', label: 'Melhor Lance' },
  EXCELLENT: { symbol: '✓', label: 'Excelente' },
  GOOD: { symbol: '✓', label: 'Bom' },
  INACCURACY: { symbol: '?!', label: 'Imprecisão' },
  MISTAKE: { symbol: '?', label: 'Erro' },
  BLUNDER: { symbol: '??', label: 'Erro Grave' },
};

const MOOD_ICONS = {
  CONFIDENT: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#f5c451" stroke-width="2"><polygon points="12 2 15 9 22 9 16.5 14 18.5 21 12 17 5.5 21 7.5 14 2 9 9 9 12 2"/></svg>',
  SURPRISED: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  PRESSURED: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#f43f5e" stroke-width="2"><path d="M12 2 4 6v6c0 5.5 3.4 9.7 8 11 4.6-1.3 8-5.5 8-11V6l-8-4Z"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  VICTORIOUS: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#f5c451" stroke-width="2"><path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8l-2 10Z"/></svg>',
  RESPECTFUL: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#00f5d4" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>',
};
const AVATAR_SVGS = {
  human: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
  bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3 4 7v5c0 5 3.4 8.5 8 9.5 4.6-1 8-4.5 8-9.5V7l-8-4Z"/><circle cx="12" cy="11" r="2.4"/></svg>',
  discW: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="2"/></svg>',
  discB: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#f43f5e" stroke="#fda4af" stroke-width="2"/></svg>',
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  puzzle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"/></svg>',
};

function formatClock(ms) {
  if (ms === null || ms === undefined || ms < 0) return '∞';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

class RoyalCheckersApp {
  constructor() {
    this.view = 'lobby';
    this.sessionType = null; // 'GAME' | 'PUZZLE' | 'LAN' | 'REPLAY'
    this.gameSession = null;
    this.sse = null;
    this.replayPly = null;

    // Puzzle & Puzzle Rush
    this.puzzleSession = null;
    this.puzzleRush = null;
    this.puzzleRushTimer = null;

    // Boss Rush local tracker (synced with server bossRush object when present)
    this.bossRush = null;

    // LAN
    this.lanSession = null;

    // Replay
    this.replayGame = null;

    // Clocks RAF
    this.clockRafId = null;
    this.clockSync = { wMs: null, bMs: null, active: null, syncedAt: 0 };
    this.lastTickSecond = { w: null, b: null };
    this.gameOverModalShownForId = null;

    this.board = new CheckersBoardView(document.getElementById('checkers-board-container'), {
      onMoveAttempt: (move) => this.handleBoardMoveAttempt(move),
    });

    this.lobby = new LobbyController({
      onStartGame: (opts) => this.startBotGame(opts),
      onStartPuzzle: (theme, variant) => this.startPuzzleChallenge(theme, variant),
      onStartPuzzleRush: (variant) => this.startPuzzleRush(variant),
      onStartBossRush: (variant) => this.startBossRush(variant),
      onOpenReplay: (gameId) => this.openGameReplay(gameId),
      onJoinLanRoom: (roomData) => this.enterLanRoom(roomData),
      onWatchLanRoom: (code) => this.enterLanSpectator(code),
      onProfileUpdated: (profile) => this.updateTopbarProfile(profile),
    });

    this._initControls();
    this._initThemeAndSound();
    this._initKeyboardShortcuts();
    this.lobby.refreshProfile();
    this.lobby.setTab('duel');
    this._handleUrlOrReconnect();
  }

  _initControls() {
    document.getElementById('brand-home')?.addEventListener('click', () => this.returnToLobby('duel'));

    document.querySelectorAll('.nav-tab[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.returnToLobby(btn.dataset.nav);
      });
    });

    document.getElementById('btn-back-lobby')?.addEventListener('click', () => this.returnToLobby());
    document.getElementById('btn-flip-board')?.addEventListener('click', () => {
      this.board.flip();
      this.renderPlayerBars();
    });
    document.getElementById('btn-hint')?.addEventListener('click', () => this.requestHint());
    document.getElementById('btn-toggle-coach-arena')?.addEventListener('click', () => this.toggleCoachPanel());
    document.getElementById('btn-resign')?.addEventListener('click', () => this.resignCurrentGame());
    document.getElementById('btn-lan-draw')?.addEventListener('click', () => this.offerLanDraw());
    document.getElementById('btn-lan-takeback')?.addEventListener('click', () => this.requestLanTakeback());
    document.getElementById('btn-lan-share-qr')?.addEventListener('click', () => this.openLanShareModal());
    document.getElementById('btn-lan-offer-accept')?.addEventListener('click', () => this.respondLanOffer(true));
    document.getElementById('btn-lan-offer-decline')?.addEventListener('click', () => this.respondLanOffer(false));
    document.getElementById('btn-next-puzzle')?.addEventListener('click', () => {
      this.startPuzzleChallenge(this.lobby.selectedPuzzleTheme, this.lobby.selectedVariant);
    });
    document.getElementById('btn-lan-rematch')?.addEventListener('click', () => this.requestLanRematch());

    // Replay navigation
    document.getElementById('btn-rep-start')?.addEventListener('click', () => this.jumpToPly(0));
    document.getElementById('btn-rep-prev')?.addEventListener('click', () => this.stepPly(-1));
    document.getElementById('btn-rep-next')?.addEventListener('click', () => this.stepPly(1));
    document.getElementById('btn-rep-end')?.addEventListener('click', () => this.jumpToPly(null));
    document.getElementById('btn-copy-pdn')?.addEventListener('click', () => this.copyMovesNotation());

    // Mobile collapsible sidebar drawer (Coach IA & Moves)
    const mobileToggle = document.getElementById('btn-mobile-sidebar-toggle');
    const sidebar = document.getElementById('arena-sidebar');
    mobileToggle?.addEventListener('click', () => {
      if (!sidebar) return;
      const isOpen = sidebar.classList.toggle('mobile-open');
      mobileToggle.setAttribute('aria-expanded', String(isOpen));
    });

    // Focus Mode (Tela Cheia)
    const toggleFocus = (force) => {
      const next = typeof force === 'boolean' ? force : !document.body.classList.contains('focus-mode');
      document.body.classList.toggle('focus-mode', next);
      document.getElementById('btn-focus-mode')?.classList.toggle('active', next);
    };
    document.getElementById('btn-focus-mode')?.addEventListener('click', () => toggleFocus());
    document.getElementById('btn-focus-exit')?.addEventListener('click', () => toggleFocus(false));
    this._syncUnifiedArenaProfile();
  }

  _initThemeAndSound() {
    const themeSelect = document.getElementById('board-theme-select');
    const savedTheme = localStorage.getItem('rka_board_theme') || 'cyber';
    document.documentElement.setAttribute('data-board-theme', savedTheme);
    if (themeSelect) {
      themeSelect.value = savedTheme;
      themeSelect.addEventListener('change', (ev) => {
        const val = ev.target.value;
        document.documentElement.setAttribute('data-board-theme', val);
        localStorage.setItem('rka_board_theme', val);
      });
    }

    const muteBtn = document.getElementById('btn-sound-mute');
    const musicBtn = document.getElementById('btn-music-toggle');

    const syncMuteUi = () => {
      if (!muteBtn) return;
      muteBtn.innerHTML = sound.muted
        ? '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/></svg> Mudo'
        : '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg> Som';
      muteBtn.classList.toggle('active', !sound.muted);
    };
    const syncMusicUi = () => {
      if (!musicBtn) return;
      musicBtn.innerHTML = sound.musicEnabled
        ? '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> Lo-Fi On'
        : '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> Lo-Fi';
      musicBtn.classList.toggle('active', sound.musicEnabled && !sound.muted);
    };

    syncMuteUi();
    syncMusicUi();

    muteBtn?.addEventListener('click', () => {
      sound.toggleMute();
      syncMuteUi();
      syncMusicUi();
    });

    musicBtn?.addEventListener('click', () => {
      if (sound.muted) sound.setMuted(false);
      sound.toggleMusic();
      syncMuteUi();
      syncMusicUi();
    });
  }

  _initKeyboardShortcuts() {
    window.addEventListener('keydown', (ev) => {
      if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA' || ev.target.tagName === 'SELECT') {
        return;
      }
      const key = ev.key.toLowerCase();
      if (key === 'm') {
        document.getElementById('btn-sound-mute')?.click();
      } else if (this.view === 'arena') {
        if (key === 'f') {
          this.board.flip();
          this.renderPlayerBars();
        } else if (key === 'h') {
          this.requestHint();
        } else if (ev.key === 'ArrowLeft') {
          this.stepPly(-1);
        } else if (ev.key === 'ArrowRight') {
          this.stepPly(1);
        }
      }
    });
  }

  async _syncUnifiedArenaProfile() {
    try {
      const res = await fetch('/api/arena/summary');
      if (!res.ok) return;
      const data = await res.json();
      const nick = data?.profile?.nickname;
      if (nick) {
        this._arenaNickname = nick;
        const u = document.getElementById('top-username');
        if (u) u.textContent = nick;
      }
    } catch {
      // Optional unified sync
    }
  }

  updateTopbarProfile(profile) {
    if (!profile) return;
    const u = document.getElementById('top-username');
    const e = document.getElementById('top-elo');
    const c = document.getElementById('top-coins');
    const l = document.getElementById('top-lvl');
    if (u) u.textContent = this._arenaNickname || profile.username || 'Player';
    if (e) e.textContent = `${profile.eloRating || 1200} ELO`;
    if (c) c.textContent = `${profile.arenaCoins ?? 1000} Cr`;
    if (l) l.textContent = `Nv ${profile.level || 1}`;
  }

  switchView(viewName) {
    this.view = viewName;
    if (viewName !== 'arena') {
      document.body.classList.remove('focus-mode');
      document.getElementById('btn-focus-mode')?.classList.remove('active');
    }
    document.getElementById('lobby-view')?.classList.toggle('hidden', viewName !== 'lobby');
    document.getElementById('arena-view')?.classList.toggle('hidden', viewName !== 'arena');
  }

  _cleanupActiveSession() {
    if (this.sse) {
      this.sse.close();
      this.sse = null;
    }
    if (this.clockRafId) {
      cancelAnimationFrame(this.clockRafId);
      this.clockRafId = null;
    }
    if (this.puzzleRushTimer) {
      clearInterval(this.puzzleRushTimer);
      this.puzzleRushTimer = null;
    }
    unmountRoomSocialDock();
    if (this.lanSession?.code && !this.lanSession?.isSpectator && this.lanSession?.playerToken) {
      api.leaveRoom(this.lanSession.code, this.lanSession.playerToken).catch(() => {});
    }
    clearRoomSession('CHECKERS');
    this.replayPly = null;
    this.board.setCoachArrows([]);
    this._hideBotBubble();
  }

  returnToLobby(targetTab = null) {
    this._cleanupActiveSession();
    this.sessionType = null;
    this.gameSession = null;
    this.puzzleSession = null;
    this.puzzleRush = null;
    this.bossRush = null;
    this.lanSession = null;
    this.replayGame = null;
    this.switchView('lobby');
    this.lobby.refreshProfile();
    this.lobby.setTab(targetTab || this.lobby.currentTab || 'duel');
  }

  // =========================================================================
  // GAME MODES: QUICK_MATCH, COACH_MODE, BOSS_RUSH, TOURNAMENT
  // =========================================================================
  async startBotGame(opts = {}) {
    this._cleanupActiveSession();
    try {
      let data;
      if (opts.resumeGameId) {
        data = await api.getGameState(opts.resumeGameId);
      } else if (opts.bossRushId) {
        data = await api.nextBossRushStage({
          bossRushId: opts.bossRushId,
          variant: opts.variant || 'BRAZILIAN',
          color: opts.color || 'w',
          timeControl: opts.timeControl || '5+3',
        });
      } else {
        data = await api.startGame({
          mode: opts.mode || 'COACH_MODE',
          variant: opts.variant || 'BRAZILIAN',
          botId: opts.botId || 'CASUAL_1200',
          color: opts.color || 'w',
          timeControl: opts.timeControl || '10+5',
          bossStage: opts.bossStage,
        });
      }

      this.sessionType = 'GAME';
      this.gameSession = {
        ...data,
        coachVisible: data.mode === 'COACH_MODE' || Boolean(data.coach?.enabled),
        tournamentId: opts.tournamentId || null,
      };
      this.gameOverModalShownForId = null;

      if (data.mode === 'BOSS_RUSH') {
        this.bossRush = data.bossRush || {
          stage: opts.bossStage || 1,
          totalStages: 5,
          lives: 2,
          maxLives: 2,
          accumulatedCoins: 0,
        };
      } else {
        this.bossRush = null;
      }

      this._enterArenaForGame();
      this._connectGameSse(data.gameId);

      if (data.botReaction) {
        this._showBotBubble(data.botReaction);
      }
    } catch (err) {
      showToast(`Erro ao iniciar partida: ${err.message}`, 'error');
    }
  }

  async startBossRush(variant = 'BRAZILIAN') {
    this.bossRush = {
      active: true,
      variant,
      stage: 1,
      totalStages: 5,
      lives: 2,
      maxLives: 2,
      accumulatedCoins: 0,
    };
    await this.startBotGame({
      mode: 'BOSS_RUSH',
      variant,
      botId: BOTS[0].id,
      color: 'w',
      timeControl: '5+3',
      bossStage: 1,
    });
  }

  _enterArenaForGame() {
    const gs = this.gameSession;
    const state = gs.state;
    const playerColor = gs.playerColor || 'w';

    this.switchView('arena');
    this.board.setPlayerColor(playerColor);
    this.board.setOrientation(playerColor);
    this.board.setInteractive(state?.status === 'IN_PROGRESS');
    this.board.setState(state, { animate: false });
    this.board.setCoachArrows(gs.coachVisible ? gs.coach?.arrows || [] : []);

    this._syncClockState(gs.clocks);
    this._startClockLoop();
    this._configureArenaToolbar();
    this._renderVariantBadge(gs.variant || state?.variant, gs.mode);
    this._renderRushBanner();
    this.renderPlayerBars();
    this._renderEvalBar(gs.coach?.evalCp ?? 0, gs.coach?.winPct ?? 50);
    this._renderCoachHud(gs.coach);
    this._renderMovesList(state?.history || []);
  }

  _connectGameSse(gameId) {
    if (!gameId) return;
    this.sse = createSseStream(`/api/game/stream?gameId=${encodeURIComponent(gameId)}`, {
      snapshot: (data) => {
        if (!data || !this.gameSession) return;
        this._applyGameUpdate(data);
      },
      state: (data) => {
        if (!data || !this.gameSession) return;
        this._applyGameUpdate(data);
      },
      bot_move: (data) => {
        if (!data || !this.gameSession) return;
        this._applyGameUpdate(data);
        const move = data.move || data.botMove || data.state?.lastMove;
        if (move) {
          sound.playForMove(move);
          if (move.promoted) launchNeonConfetti(22);
        }
        if (data.botReaction) this._showBotBubble(data.botReaction);
      },
      coach: (coachData) => {
        if (!this.gameSession || !coachData) return;
        this.gameSession.coach = { ...this.gameSession.coach, ...coachData };
        this._renderEvalBar(coachData.evalCp ?? 0, coachData.winPct ?? 50);
        this._renderCoachHud(this.gameSession.coach);
        if (this.gameSession.coachVisible) {
          this.board.setCoachArrows(coachData.arrows || []);
        }
        if (coachData.classification === 'BRILLIANT') {
          emitArenaEvent('CHECKERS_BRILLIANT', 1);
          launchNeonConfetti(24);
        }
      },
      clock: (clocks) => {
        this._syncClockState(clocks);
      },
      game_over: (payload) => {
        if (!this.gameSession) return;
        this._handleGameOver(payload);
      },
    });
  }

  _applyGameUpdate(data) {
    if (data.state) {
      this.gameSession.state = data.state;
      if (this.replayPly === null) {
        this.board.setState(data.state, { animate: true });
        this.board.setInteractive(data.state.status === 'IN_PROGRESS');
      }
      this._renderMovesList(data.state.history || []);
    }
    if (data.clocks) {
      this._syncClockState(data.clocks);
    }
    if (data.coach) {
      this.gameSession.coach = { ...this.gameSession.coach, ...data.coach };
      this._renderEvalBar(data.coach.evalCp ?? 0, data.coach.winPct ?? 50);
      this._renderCoachHud(this.gameSession.coach);
      if (this.gameSession.coachVisible) {
        this.board.setCoachArrows(data.coach.arrows || []);
      }
    }
    if (data.bossRush) {
      this.bossRush = data.bossRush;
      this._renderRushBanner();
    }
    this.renderPlayerBars();
    if (data.state?.status === 'FINISHED' && !this.gameOverModalShownForId) {
      this._handleGameOver(data);
    }
  }

  _handleGameOver(payload) {
    const gameId = this.gameSession?.gameId || 'finished';
    if (this.gameOverModalShownForId === gameId) return;
    this.gameOverModalShownForId = gameId;

    if (payload.state) {
      this.gameSession.state = payload.state;
      this.board.setState(payload.state, { animate: true });
      this.board.setInteractive(false);
      this._renderMovesList(payload.state.history || []);
    }
    this._syncClockState({ ...this.clockSync, active: null });
    this.renderPlayerBars();

    const playerColor = this.gameSession?.playerColor || 'w';
    const winner = payload.winner ?? payload.state?.winner;
    const isWin = winner === playerColor;
    const isDraw = winner === 'DRAW' || winner === 'draw';

    sound.playGameOver(isWin || isDraw);
    if (isWin) launchNeonConfetti(52);

    emitArenaEvent('CHECKERS_GAME_END', isWin ? 'WIN' : isDraw ? 'DRAW' : 'LOSS');
    if (this.gameSession?.mode === 'BOSS_RUSH') {
      const stage = payload.bossRush?.stage ?? this.bossRush?.stage ?? 1;
      emitArenaEvent('BOSS_RUSH_CHECKERS', isWin ? stage : Math.max(0, stage - 1));
    }

    // Update Boss Rush local fallback state if server didn't attach full bossRush object
    let bossInfo = payload.bossRush || this.bossRush;
    if (this.gameSession?.mode === 'BOSS_RUSH' && bossInfo) {
      const currentStage = Number(bossInfo.stage || 1);
      const maxLives = Number(bossInfo.maxLives || 2);
      let lives = bossInfo.lives !== undefined ? Number(bossInfo.lives) : maxLives;
      if (!isWin && !isDraw && payload.bossRush?.lives === undefined) {
        lives = Math.max(0, lives - 1);
      }
      const canAdvance =
        bossInfo.canAdvance !== undefined
          ? bossInfo.canAdvance
          : isWin && currentStage < (bossInfo.totalStages || 5);
      bossInfo = { ...bossInfo, lives, maxLives, canAdvance };
      this.bossRush = bossInfo;
      this._renderRushBanner();
    }

    this.lobby.refreshProfile();

    const mode = this.gameSession?.mode;
    const bossRushId = bossInfo?.runId || this.gameSession?.bossRush?.runId;
    const nextStage = Number(bossInfo?.stage || 1);
    const canRetryBoss = mode === 'BOSS_RUSH' && !isWin && (bossInfo?.lives || 0) > 0;

    showGameOverModal(
      {
        ...payload,
        playerColor,
        bossRush: mode === 'BOSS_RUSH' ? bossInfo : null,
      },
      {
        evalHistory: this._evalHistory || [],
        onJumpPly: (ply) => this.jumpToPly(ply),
        onNextBoss:
          mode === 'BOSS_RUSH' && bossInfo?.canAdvance
            ? () => {
                if (bossRushId) {
                  this.startBotGame({
                    mode: 'BOSS_RUSH',
                    bossRushId,
                    variant: this.gameSession.variant || 'BRAZILIAN',
                    color: 'w',
                    timeControl: '5+3',
                  });
                } else {
                  const bot = BOTS[nextStage - 1] || BOTS[BOTS.length - 1];
                  this.startBotGame({
                    mode: 'BOSS_RUSH',
                    variant: this.gameSession.variant || 'BRAZILIAN',
                    botId: bot.id,
                    color: 'w',
                    timeControl: '5+3',
                    bossStage: nextStage,
                  });
                }
              }
            : null,
        onRematch:
          mode === 'BOSS_RUSH'
            ? canRetryBoss
              ? () => {
                  if (bossRushId) {
                    this.startBotGame({
                      mode: 'BOSS_RUSH',
                      bossRushId,
                      variant: this.gameSession.variant || 'BRAZILIAN',
                      color: 'w',
                      timeControl: '5+3',
                    });
                  } else {
                    const stage = bossInfo.stage || 1;
                    const bot = BOTS[stage - 1] || BOTS[0];
                    this.startBotGame({
                      mode: 'BOSS_RUSH',
                      variant: this.gameSession.variant || 'BRAZILIAN',
                      botId: bot.id,
                      color: 'w',
                      timeControl: '5+3',
                      bossStage: stage,
                    });
                  }
                }
              : () => this.startBossRush(this.gameSession.variant || 'BRAZILIAN')
            : () => {
                if (this.gameSession?.tournamentId) {
                  this.returnToLobby('tournaments');
                } else {
                  this.startBotGame({
                    mode: this.gameSession.mode,
                    variant: this.gameSession.variant,
                    botId: this.gameSession.bot?.id || 'CASUAL_1200',
                    color: this.gameSession.playerColor,
                    timeControl: this.lobby.selectedTime || '10+5',
                  });
                }
              },
        onAnalyze: () => {
          this.jumpToPly(0);
        },
        onLobby: () => this.returnToLobby(this.gameSession?.tournamentId ? 'tournaments' : 'duel'),
      }
    );
  }

  // =========================================================================
  // PUZZLES & PUZZLE RUSH (3 MIN / 3 VIDAS)
  // =========================================================================
  async startPuzzleChallenge(theme = 'ALL', variant = 'BRAZILIAN') {
    if (!this.puzzleRush) {
      this._cleanupActiveSession();
    }
    try {
      const data = await api.getNextPuzzle(theme, variant);
      const puzzle = data.puzzle;
      if (!puzzle) {
        showToast('Nenhum puzzle disponível para este filtro.', 'info');
        return;
      }

      this.sessionType = 'PUZZLE';
      this.puzzleSession = {
        puzzle,
        stats: data.stats || {},
        state: puzzle.state,
        initialBoard: Array.isArray(puzzle.state?.board) ? [...puzzle.state.board] : null,
        stepIndex: 0,
        solved: false,
      };

      this.switchView('arena');
      const pColor = puzzle.playerColor || puzzle.state?.turn || 'w';
      this.board.setPlayerColor(pColor);
      this.board.setOrientation(pColor);
      this.board.setInteractive(true);
      this.board.setCoachArrows([]);
      this.board.setState(puzzle.state, { animate: false });

      this._configureArenaToolbar();
      this._renderVariantBadge(puzzle.variant || variant, 'PUZZLE');
      this._renderRushBanner();
      this.renderPlayerBars();
      this._renderPuzzleHud();
      this._renderMovesList(puzzle.state?.history || []);
    } catch (err) {
      showToast(`Erro ao carregar puzzle: ${err.message}`, 'error');
    }
  }

  async startPuzzleRush(variant = 'BRAZILIAN') {
    this._cleanupActiveSession();
    this.puzzleRush = {
      active: true,
      variant,
      score: 0,
      lives: 3,
      maxLives: 3,
      remainingSec: 180,
    };

    await this.startPuzzleChallenge('ALL', variant);
    this._renderRushBanner();

    this.puzzleRushTimer = setInterval(() => {
      if (!this.puzzleRush?.active) {
        clearInterval(this.puzzleRushTimer);
        this.puzzleRushTimer = null;
        return;
      }
      this.puzzleRush.remainingSec -= 1;
      if (this.puzzleRush.remainingSec <= 10 && this.puzzleRush.remainingSec > 0) {
        sound.playTick();
      }
      this._renderRushBanner();
      if (this.puzzleRush.remainingSec <= 0) {
        this._finishPuzzleRush('Tempo esgotado!');
      }
    }, 1000);
  }

  _finishPuzzleRush(reason) {
    if (!this.puzzleRush) return;
    this.puzzleRush.active = false;
    if (this.puzzleRushTimer) {
      clearInterval(this.puzzleRushTimer);
      this.puzzleRushTimer = null;
    }
    this.board.setInteractive(false);
    const score = this.puzzleRush.score;
    sound.playGameOver(score >= 3);
    if (score >= 3) launchNeonConfetti(42);
    emitArenaEvent('PUZZLE_RUSH_SCORE', score);

    showCustomResultModal({
      icon: score >= 5 ? '🔥' : '⚡',
      title: 'Puzzle Rush Encerrado!',
      subtitle: reason,
      accent: 'var(--royal-gold)',
      stats: [
        { label: 'Pontuação', value: `${score} puzzles`, color: 'var(--neon-cyan)' },
        { label: 'Vidas Restantes', value: `${this.puzzleRush.lives}/3`, color: 'var(--danger)' },
      ],
      primaryLabel: '🔄 Jogar Novamente',
      onPrimary: () => this.startPuzzleRush(this.puzzleRush?.variant || 'BRAZILIAN'),
      secondaryLabel: '🏠 Voltar ao Lobby',
      onSecondary: () => this.returnToLobby('puzzles'),
    });
  }

  // =========================================================================
  // LAN MULTIPLAYER VIA SSE
  // =========================================================================
  async _handleUrlOrReconnect() {
    const params = readRoomParamsFromUrl();
    if (params.roomCode) {
      if (params.watch) {
        this.enterLanSpectator(params.roomCode);
        return;
      }
      const saved = loadRoomSession('CHECKERS');
      const token = saved?.code === params.roomCode ? saved.playerToken : null;
      try {
        const res = await api.joinRoom(
          params.roomCode,
          resolveBestPlayerName(this._arenaNickname || this.lobby.profile?.username || 'Jogador'),
          token
        );
        this.enterLanRoom({
          room: res.room,
          playerToken: res.playerToken,
          playerColor: res.assignedColor || 'b',
        });
        return;
      } catch {
        this.enterLanSpectator(params.roomCode);
        return;
      }
    }
    if (params.create) {
      document.querySelectorAll('.nav-tab[data-nav]').forEach((b) => {
        b.classList.toggle('active', b.dataset.nav === 'lan');
      });
      this.lobby.setTab('lan');
      return;
    }
    const saved = loadRoomSession('CHECKERS');
    if (saved?.code && saved?.playerToken) {
      try {
        const res = await api.joinRoom(
          saved.code,
          resolveBestPlayerName(this._arenaNickname || this.lobby.profile?.username || 'Jogador'),
          saved.playerToken
        );
        this.enterLanRoom({
          room: res.room,
          playerToken: res.playerToken,
          playerColor: res.assignedColor || saved.playerColor || 'w',
        });
      } catch {
        clearRoomSession('CHECKERS');
      }
    }
  }

  enterLanRoom({ room, playerToken, playerColor, showShareModal = false }) {
    this._cleanupActiveSession();
    this.sessionType = 'LAN';
    this.lanSession = {
      code: room.code,
      room,
      playerToken,
      playerColor: playerColor || 'w',
      isSpectator: false,
    };
    this.gameOverModalShownForId = null;

    saveRoomSession('CHECKERS', {
      code: room.code,
      playerToken,
      playerColor: this.lanSession.playerColor,
    });

    this.switchView('arena');
    this.board.setPlayerColor(this.lanSession.playerColor);
    this.board.setOrientation(this.lanSession.playerColor);
    this.board.setCoachArrows([]);
    if (room.state) {
      this.board.setState(room.state, { animate: false });
      this.board.setInteractive(room.status === 'PLAYING');
    }

    this._configureArenaToolbar();
    this._renderLanBanner();
    this._renderVariantBadge(room.variant || 'BRAZILIAN', 'AMIGOS');
    this.renderPlayerBars();
    this._renderLanHud();

    this._attachLanSse(`/api/rooms/${encodeURIComponent(room.code)}/stream?token=${encodeURIComponent(playerToken)}`, room.code, false);
    if (showShareModal) {
      this.openLanShareModal();
    }
  }

  enterLanSpectator(roomCode) {
    const code = String(roomCode || '').trim().toUpperCase();
    if (!code) return;
    this._cleanupActiveSession();
    this.sessionType = 'LAN';
    this.lanSession = {
      code,
      room: { code, status: 'WAITING', variant: 'BRAZILIAN' },
      playerToken: null,
      playerColor: 'w',
      isSpectator: true,
    };
    this.gameOverModalShownForId = null;

    this.switchView('arena');
    this.board.setPlayerColor('w');
    this.board.setOrientation('w');
    this.board.setInteractive(false);
    this.board.setCoachArrows([]);

    this._configureArenaToolbar();
    this._renderLanBanner('👁 Modo Espectador · Conectando...');
    this._attachLanSse(`/api/rooms/${encodeURIComponent(code)}/stream?spectator=1`, code, true);
    showToast(`Assistindo sala ${code} ao vivo!`, 'info');
  }

  _attachLanSse(streamUrl, code, isSpectator) {
    this.sse = createSseStream(streamUrl, {
      snapshot: (data) => {
        if (!isSpectator && data?.assignedColor && this.lanSession) {
          this.lanSession.playerColor = data.assignedColor;
          this.board.setPlayerColor(data.assignedColor);
          this.board.setOrientation(data.assignedColor);
        }
        this._applyLanUpdate(data);
      },
      room_update: (data) => {
        if (data?.rematchStarted && !isSpectator && this.lanSession) {
          // Colors swap on rematch
          const nextColor = this.lanSession.playerColor === 'w' ? 'b' : 'w';
          this.lanSession.playerColor = nextColor;
          this.board.setPlayerColor(nextColor);
          this.board.setOrientation(nextColor);
          showToast('Revanche iniciada (cores invertidas)!', 'success');
        }
        this._applyLanUpdate(data);
      },
      move: (data) => {
        this._applyLanUpdate(data);
        const m = data?.move || data?.state?.lastMove;
        if (m) sound.playForMove(m);
      },
      clock: (clocks) => this._syncClockState(clocks),
      draw_offer: (data) => {
        this._applyLanUpdate(data);
        if (!isSpectator && data?.byColor && data.byColor !== this.lanSession?.playerColor) {
          showToast('Seu amigo propôs empate! Veja o aviso acima do tabuleiro.', 'gold');
        }
      },
      takeback_offer: (data) => {
        this._applyLanUpdate(data);
        if (!isSpectator && data?.byColor && data.byColor !== this.lanSession?.playerColor) {
          showToast('Seu amigo pediu para voltar o último lance.', 'info');
        }
      },
      rematch_requested: () => {
        showToast('Adversário solicitou revanche! Clique em "Revanche LAN".', 'gold');
      },
      player_left: (data) => {
        const msg = data?.message || (data?.name ? `${data.name} saiu da sala.` : 'O outro jogador saiu da sala.');
        showToast(msg, 'error');
        this._renderLanBanner('Adversário desconectado');
      },
      game_over: (data) => {
        this._applyLanUpdate(data);
        const isWin = !isSpectator && data?.winner === this.lanSession?.playerColor;
        sound.playGameOver(isWin);
        if (isWin) launchNeonConfetti(45);
        showGameOverModal(
          { ...data, playerColor: this.lanSession?.playerColor },
          {
            onRematch: isSpectator ? null : () => this.requestLanRematch(),
            onAnalyze: () => this.jumpToPly(0),
            onLobby: () => this.returnToLobby('lan'),
          }
        );
      },
    });

    mountRoomSocialDock({
      roomKey: `CHECKERS:${code}`,
      playerName: resolveBestPlayerName(this._arenaNickname || this.lobby.profile?.username || 'Jogador'),
      isSpectator,
      roomLabel: `Damas · ${code}`,
      onShareClick: () => this.openLanShareModal(),
    });
  }

  openLanShareModal() {
    if (!this.lanSession?.code) return;
    openShareRoomModal({
      game: 'CHECKERS',
      gamePath: '/checkers/',
      roomCode: this.lanSession.code,
      roomName: `Damas · ${this.lanSession.room?.variant === 'CLASSIC' ? 'Clássicas' : 'Brasileiras'}`,
      subtitle: 'Convide um amigo para jogar ou assistir ao vivo com placar da série.',
    });
  }

  _applyLanUpdate(data) {
    if (!this.lanSession || !data) return;
    const room = data.room || this.lanSession.room;
    if (data.room) this.lanSession.room = data.room;
    const state = data.state || room?.state;
    if (state) {
      this.lanSession.room.state = state;
      this.board.setState(state, { animate: true });
      this.board.setInteractive(!this.lanSession.isSpectator && state.status === 'IN_PROGRESS' && room.status === 'PLAYING');
      this._renderMovesList(state.history || []);
    }
    if (data.clocks || room?.clocks) {
      this._syncClockState(data.clocks || room.clocks);
      if (!this.clockRafId) this._startClockLoop();
    }
    this._configureArenaToolbar();
    this._renderLanBanner();
    this.renderPlayerBars();
  }

  async requestLanRematch() {
    if (!this.lanSession || this.lanSession.isSpectator) return;
    try {
      await api.rematchRoom(this.lanSession.code, this.lanSession.playerToken);
      showToast('Pedido de revanche enviado!', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async offerLanDraw() {
    if (this.sessionType !== 'LAN' || !this.lanSession || this.lanSession.isSpectator) return;
    try {
      const res = await api.offerRoomDraw(this.lanSession.code, this.lanSession.playerToken);
      this._applyLanUpdate(res);
      showToast('Proposta de empate enviada ao oponente.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async requestLanTakeback() {
    if (this.sessionType !== 'LAN' || !this.lanSession || this.lanSession.isSpectator) return;
    try {
      const res = await api.requestRoomTakeback(this.lanSession.code, this.lanSession.playerToken);
      this._applyLanUpdate(res);
      showToast('Pedido para voltar o último lance enviado.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async respondLanOffer(accept) {
    if (this.sessionType !== 'LAN' || !this.lanSession || this.lanSession.isSpectator) return;
    const room = this.lanSession.room;
    const myColor = this.lanSession.playerColor;
    try {
      if (room?.drawOfferBy && room.drawOfferBy !== myColor) {
        const res = await api.respondRoomDraw(this.lanSession.code, this.lanSession.playerToken, accept);
        this._applyLanUpdate(res);
        showToast(accept ? 'Empate aceito!' : 'Empate recusado.', accept ? 'gold' : 'info');
      } else if (room?.takebackBy && room.takebackBy !== myColor) {
        const res = await api.respondRoomTakeback(this.lanSession.code, this.lanSession.playerToken, accept);
        this._applyLanUpdate(res);
        showToast(accept ? 'Último lance revertido!' : 'Pedido de voltar lance recusado.', 'info');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // =========================================================================
  // REPLAY DE HISTÓRICO
  // =========================================================================
  async openGameReplay(gameId) {
    this._cleanupActiveSession();
    try {
      const data = await api.getGameDetail(gameId);
      const game = data.game || data;
      const moves =
        typeof game.moves_json === 'string'
          ? JSON.parse(game.moves_json)
          : game.moves || game.movesJson || [];

      this.sessionType = 'REPLAY';
      this.replayGame = {
        ...game,
        moves,
        variant: game.variant || 'BRAZILIAN',
        playerColor: game.player_color || game.playerColor || 'w',
      };
      this.replayPly = 0;

      this.switchView('arena');
      this.board.setPlayerColor(this.replayGame.playerColor);
      this.board.setOrientation(this.replayGame.playerColor);
      this.board.setInteractive(false);
      this.board.setCoachArrows([]);

      const snap = buildReplayState(moves, 0, this.replayGame.variant);
      this.board.setState(snap, { animate: false });

      this._configureArenaToolbar();
      this._renderVariantBadge(this.replayGame.variant, 'REPLAY');
      this._renderMovesList(moves);
      this.renderPlayerBars();
      this._renderReplayHud();
    } catch (err) {
      showToast(`Erro ao abrir replay: ${err.message}`, 'error');
    }
  }

  // =========================================================================
  // BOARD MOVE SUBMISSION
  // =========================================================================
  async handleBoardMoveAttempt(move) {
    if (!move) return;

    if (this.sessionType === 'GAME' && this.gameSession) {
      try {
        sound.playForMove(move);
        if (move.promoted) launchNeonConfetti(22);

        const res = await api.makeMove({
          gameId: this.gameSession.gameId,
          from: move.from,
          to: move.to,
          path: move.path,
        });
        this._applyGameUpdate(res);
        const botMove = res.botMove || res.state?.lastMove;
        if (res.botMove) {
          sound.playForMove(botMove);
          if (botMove?.promoted) launchNeonConfetti(20);
        }
        if (res.botReaction) {
          this._showBotBubble(res.botReaction);
        }
      } catch (err) {
        sound.playIllegal();
        showToast(err.message, 'error');
        this.board.setState(this.gameSession.state, { animate: false });
      }
      return;
    }

    if (this.sessionType === 'PUZZLE' && this.puzzleSession) {
      const p = this.puzzleSession;
      try {
        const res = await api.attemptPuzzle(p.puzzle.id, {
          stepIndex: p.stepIndex,
          from: move.from,
          to: move.to,
          path: move.path,
        });

        if (!res.correct) {
          sound.playIllegal();
          if (this.puzzleRush?.active) {
            this.puzzleRush.lives -= 1;
            this._renderRushBanner();
            showToast(`Erro! Vidas restantes: ${this.puzzleRush.lives}/3`, 'error');
            if (this.puzzleRush.lives <= 0) {
              this._finishPuzzleRush('Você perdeu todas as 3 vidas!');
              return;
            }
          } else {
            showToast(res.message || 'Lance incorreto. Tente outra combinação!', 'error');
          }
          this.board.setState(p.state, { animate: false });
          return;
        }

        sound.playForMove(move);
        if (res.nextState) {
          p.state = res.nextState;
          this.board.setState(res.nextState, { animate: true });
          this._renderMovesList(res.nextState.history || []);
        }

        if (res.solved) {
          p.solved = true;
          this.board.setInteractive(false);
          sound.playVictory();
          launchNeonConfetti(32);
          emitArenaEvent('PUZZLE_SOLVED', 1);

          if (this.puzzleRush?.active) {
            this.puzzleRush.score += 1;
            this._renderRushBanner();
            showToast(`✅ Puzzle resolvido! Score: ${this.puzzleRush.score}`, 'success', 1400);
            setTimeout(() => {
              if (this.puzzleRush?.active) {
                this.startPuzzleChallenge('ALL', this.puzzleRush.variant);
              }
            }, 650);
          } else {
            const coins = res.coinsEarned ? ` (+${res.coinsEarned} 🪙)` : '';
            showToast(`🎯 Puzzle resolvido!${coins}`, 'gold');
            this._renderPuzzleHud(res.explanation);
            this.lobby.refreshProfile();
          }
        } else {
          p.stepIndex = res.nextStepIndex ?? p.stepIndex + 1;
          if (res.opponentReply) {
            setTimeout(() => sound.playForMove(res.opponentReply), 180);
          }
          this._renderPuzzleHud();
        }
      } catch (err) {
        sound.playIllegal();
        showToast(err.message, 'error');
      }
      return;
    }

    if (this.sessionType === 'LAN' && this.lanSession) {
      try {
        sound.playForMove(move);
        await api.makeRoomMove(this.lanSession.code, {
          playerToken: this.lanSession.playerToken,
          from: move.from,
          to: move.to,
          path: move.path,
        });
      } catch (err) {
        sound.playIllegal();
        showToast(err.message, 'error');
        if (this.lanSession.room?.state) {
          this.board.setState(this.lanSession.room.state, { animate: false });
        }
      }
    }
  }

  async requestHint() {
    if (this.sessionType === 'GAME' && this.gameSession) {
      try {
        const hint = await api.getHint(this.gameSession.gameId);
        sound.playHint();
        this.board.setCoachArrows(hint.arrows || []);
        this._renderEvalBar(hint.evalCp ?? 0, hint.winPct ?? 50);
        this._renderCoachHud({
          ...this.gameSession.coach,
          ...hint,
          classification: 'BEST',
        });
        showToast(`Dica: ${hint.bestMove?.notation || 'Veja a seta verde'}`, 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
    } else if (this.sessionType === 'PUZZLE' && this.puzzleSession) {
      try {
        const hint = await api.getPuzzleHint(this.puzzleSession.puzzle.id);
        sound.playHint();
        if (Array.isArray(hint.arrows)) {
          this.board.setCoachArrows(hint.arrows);
        }
        showToast(hint.hint || this.puzzleSession.puzzle.hint || 'Veja a seta verde no tabuleiro!', 'gold', 4500);
      } catch {
        sound.playHint();
        showToast(this.puzzleSession.puzzle.hint || 'Procure um sacrifício que force captura pela Lei da Maioria!', 'gold', 4500);
      }
    }
  }

  async toggleCoachPanel() {
    if (!this.gameSession) return;
    const nextEnabled = !this.gameSession.coachVisible;
    try {
      await api.toggleCoach(this.gameSession.gameId, nextEnabled);
    } catch {
      // Keep local toggle responsive even if game already finished
    }
    this.gameSession.coachVisible = nextEnabled;
    if (this.gameSession.coach) {
      this.gameSession.coach.enabled = nextEnabled;
    }
    this.board.setCoachArrows(this.gameSession.coachVisible ? this.gameSession.coach?.arrows || [] : []);
    this._configureArenaToolbar();
    showToast(
      this.gameSession.coachVisible ? 'Setas do Coach ativadas!' : 'Setas do Coach ocultadas.',
      'info'
    );
  }

  async resignCurrentGame() {
    if (this.sessionType === 'LAN' && this.lanSession && !this.lanSession.isSpectator) {
      const ok = await confirmAction({
        title: 'Abandonar Partida',
        message: 'Tem certeza que deseja desistir desta partida na sala?',
        confirmLabel: 'Desistir',
      });
      if (!ok) return;
      try {
        const res = await api.resignRoom(this.lanSession.code, this.lanSession.playerToken);
        this._applyLanUpdate(res);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }
    if (this.sessionType !== 'GAME' || !this.gameSession) return;
    const ok = await confirmAction({
      title: 'Abandonar Partida',
      message: 'Tem certeza que deseja desistir desta partida?',
      confirmLabel: 'Desistir',
    });
    if (!ok) return;
    try {
      const res = await api.resignGame(this.gameSession.gameId);
      this._handleGameOver(res);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // =========================================================================
  // REPLAY STEPPING & NOTATION COPY
  // =========================================================================
  _getActiveHistory() {
    if (this.sessionType === 'REPLAY') return this.replayGame?.moves || [];
    if (this.sessionType === 'GAME') return this.gameSession?.state?.history || [];
    if (this.sessionType === 'LAN') return this.lanSession?.room?.state?.history || [];
    if (this.sessionType === 'PUZZLE') return this.puzzleSession?.state?.history || [];
    return [];
  }

  _getActiveVariant() {
    if (this.sessionType === 'REPLAY') return this.replayGame?.variant || 'BRAZILIAN';
    if (this.sessionType === 'GAME') return this.gameSession?.variant || 'BRAZILIAN';
    if (this.sessionType === 'LAN') return this.lanSession?.room?.variant || 'BRAZILIAN';
    return 'BRAZILIAN';
  }

  jumpToPly(ply) {
    const history = this._getActiveHistory();
    if (!history.length && ply !== 0) return;

    if (ply === null && this.sessionType !== 'REPLAY') {
      this.replayPly = null;
      const liveState =
        this.sessionType === 'GAME'
          ? this.gameSession?.state
          : this.sessionType === 'LAN'
            ? this.lanSession?.room?.state
            : this.puzzleSession?.state;
      if (liveState) {
        this.board.setState(liveState, { animate: false });
        this.board.setInteractive(liveState.status === 'IN_PROGRESS');
      }
      this._renderMovesList(history);
      return;
    }

    const clamped = ply === null ? history.length : Math.max(0, Math.min(ply, history.length));
    this.replayPly = clamped;
    const initBoard = this.sessionType === 'PUZZLE' ? this.puzzleSession?.initialBoard || null : null;
    const snap = buildReplayState(history, clamped, this._getActiveVariant(), initBoard);
    this.board.setState(snap, { animate: false });
    this.board.setInteractive(false);
    this._renderMovesList(history);
  }

  stepPly(delta) {
    const history = this._getActiveHistory();
    if (!history.length) return;
    const base = this.replayPly === null ? history.length : this.replayPly;
    const next = Math.max(0, Math.min(history.length, base + delta));
    if (next === history.length && this.sessionType !== 'REPLAY') {
      this.jumpToPly(null);
    } else {
      this.jumpToPly(next);
    }
  }

  copyMovesNotation() {
    const history = this._getActiveHistory();
    if (!history.length) {
      showToast('Ainda não há lances para copiar.', 'info');
      return;
    }
    const text = history.map((m, i) => `${Math.floor(i / 2) + 1}.${i % 2 === 0 ? '' : '..'} ${m.notation}`).join(' ');
    navigator.clipboard?.writeText(text).catch(() => {});
    showToast('Notação da partida copiada!', 'success');
  }

  // =========================================================================
  // CLOCKS (60fps RAF)
  // =========================================================================
  _syncClockState(clocks) {
    if (!clocks) return;
    this.clockSync = {
      wMs: clocks.wMs ?? null,
      bMs: clocks.bMs ?? null,
      active: clocks.active ?? null,
      syncedAt: performance.now(),
    };
    this._updateClockDom();
  }

  _startClockLoop() {
    if (this.clockRafId) cancelAnimationFrame(this.clockRafId);
    const loop = () => {
      this._updateClockDom();
      this.clockRafId = requestAnimationFrame(loop);
    };
    this.clockRafId = requestAnimationFrame(loop);
  }

  _updateClockDom() {
    const { wMs, bMs, active, syncedAt } = this.clockSync;
    const elapsed = active ? Math.max(0, performance.now() - syncedAt) : 0;
    const curW = wMs === null ? null : active === 'w' ? Math.max(0, wMs - elapsed) : wMs;
    const curB = bMs === null ? null : active === 'b' ? Math.max(0, bMs - elapsed) : bMs;

    const wEl = document.querySelector('[data-clock-color="w"]');
    const bEl = document.querySelector('[data-clock-color="b"]');

    if (wEl) {
      wEl.textContent = formatClock(curW);
      wEl.classList.toggle('active', active === 'w');
      wEl.classList.toggle('low-time', curW !== null && curW <= 10000);
    }
    if (bEl) {
      bEl.textContent = formatClock(curB);
      bEl.classList.toggle('active', active === 'b');
      bEl.classList.toggle('low-time', curB !== null && curB <= 10000);
    }

    if (active === 'w' && curW !== null && curW <= 10000 && curW > 0) {
      const sec = Math.ceil(curW / 1000);
      if (this.lastTickSecond.w !== sec) {
        this.lastTickSecond.w = sec;
        sound.playTick();
      }
    }
    if (active === 'b' && curB !== null && curB <= 10000 && curB > 0) {
      const sec = Math.ceil(curB / 1000);
      if (this.lastTickSecond.b !== sec) {
        this.lastTickSecond.b = sec;
        sound.playTick();
      }
    }
  }

  // =========================================================================
  // UI RENDERING HELPERS
  // =========================================================================
  _configureArenaToolbar() {
    const isGame = this.sessionType === 'GAME';
    const isPuzzle = this.sessionType === 'PUZZLE';
    const isLan = this.sessionType === 'LAN';
    const isLanPlayer = isLan && !this.lanSession?.isSpectator;
    const lanPlaying = isLanPlayer && this.lanSession?.room?.status === 'PLAYING' && this.lanSession?.room?.state?.status === 'IN_PROGRESS';

    document.getElementById('btn-hint')?.classList.toggle('hidden', !isGame && !isPuzzle);
    document.getElementById('btn-toggle-coach-arena')?.classList.toggle('hidden', !isGame);
    document.getElementById('btn-resign')?.classList.toggle('hidden', !(isGame || lanPlaying));
    document.getElementById('btn-lan-draw')?.classList.toggle('hidden', !lanPlaying);
    document.getElementById('btn-lan-takeback')?.classList.toggle('hidden', !(lanPlaying && (this.lanSession?.room?.state?.history?.length || 0) > 0));
    document.getElementById('btn-next-puzzle')?.classList.toggle('hidden', !isPuzzle || Boolean(this.puzzleRush?.active));
    document.getElementById('btn-lan-rematch')?.classList.toggle('hidden', !(isLanPlayer && this.lanSession?.room?.status === 'FINISHED'));

    const coachBtn = document.getElementById('btn-toggle-coach-arena');
    if (coachBtn && this.gameSession) {
      coachBtn.classList.toggle('active', Boolean(this.gameSession.coachVisible));
    }

    document.getElementById('lan-room-banner')?.classList.toggle('hidden', !isLan);
    document.getElementById('mode-rush-banner')?.classList.toggle(
      'hidden',
      !(this.bossRush || this.puzzleRush?.active)
    );
  }

  _renderVariantBadge(variant, mode) {
    const box = document.getElementById('variant-badge-box');
    if (!box) return;
    box.classList.remove('hidden');
    const isBr = variant !== 'CLASSIC';
    box.innerHTML = `
      <div style="font-size:11px;font-weight:800;color:var(--neon-purple);text-transform:uppercase;">
        ${isBr ? '🇧🇷 Damas Brasileiras (8×8)' : '🇺🇸 Damas Clássicas (8×8)'} • ${escapeHtml(mode || '')}
      </div>
      <div style="font-size:11px;color:var(--text-secondary);">
        ${isBr ? 'Lei da maioria • Dama voadora • Captura p/ trás' : 'Dama curta • Captura p/ frente • Promoção imediata'}
      </div>
    `;
  }

  _renderRushBanner() {
    const el = document.getElementById('mode-rush-banner');
    if (!el) return;

    if (this.bossRush) {
      el.classList.remove('hidden');
      const stage = this.bossRush.stage || 1;
      const total = this.bossRush.totalStages || 5;
      const maxLives = this.bossRush.maxLives || 3;
      const lives = this.bossRush.lives ?? maxLives;
      const pct = Math.round(((stage - 1) / total) * 100);
      el.innerHTML = `
        <div style="flex:1;min-width:160px;">
          <div class="banner-label">👹 Boss Rush • Estágio ${stage}/${total}</div>
          <div class="progress-track" style="margin-top:5px;">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:12px;font-weight:800;">
          <span>${'❤️'.repeat(Math.max(0, lives))}${'🖤'.repeat(Math.max(0, maxLives - lives))}</span>
          <span style="color:var(--royal-gold);font-family:var(--font-mono);">+${this.bossRush.accumulatedCoins || 0} 🪙</span>
        </div>
      `;
      return;
    }

    if (this.puzzleRush?.active) {
      el.classList.remove('hidden');
      const min = Math.floor(this.puzzleRush.remainingSec / 60);
      const sec = this.puzzleRush.remainingSec % 60;
      const lives = this.puzzleRush.lives;
      el.innerHTML = `
        <div>
          <div class="banner-label">🔥 Puzzle Rush Sobrevivência</div>
          <div style="font-size:13px;font-weight:800;color:var(--neon-cyan);">Score: ${this.puzzleRush.score} resolvidos</div>
        </div>
        <div style="display:flex;align-items:center;gap:14px;font-family:var(--font-mono);font-size:16px;font-weight:900;">
          <span>${'❤️'.repeat(Math.max(0, lives))}${'🖤'.repeat(Math.max(0, 3 - lives))}</span>
          <span style="color:${this.puzzleRush.remainingSec <= 15 ? 'var(--danger)' : 'var(--royal-gold)'};">
            ⏱️ ${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}
          </span>
        </div>
      `;
      return;
    }

    el.classList.add('hidden');
  }

  _renderLanBanner(customStatus = null) {
    if (!this.lanSession) return;
    const banner = document.getElementById('lan-room-banner');
    const codeEl = document.getElementById('lan-banner-code');
    const statusEl = document.getElementById('lan-banner-status');
    const seriesEl = document.getElementById('lan-banner-series');
    const specsEl = document.getElementById('lan-banner-specs');
    const offerBanner = document.getElementById('lan-offer-banner');
    const room = this.lanSession.room;
    banner?.classList.remove('hidden');
    if (codeEl) codeEl.textContent = this.lanSession.code || '------';
    if (seriesEl && room?.series) {
      seriesEl.textContent = `Série ${room.series.w || 0}×${room.series.b || 0}${room.series.draws ? ` (${room.series.draws}E)` : ''}`;
    }
    if (specsEl) {
      const cnt = Number(room?.spectatorCount || 0);
      specsEl.classList.toggle('hidden', cnt <= 0);
      specsEl.textContent = `👁 ${cnt}`;
    }
    if (statusEl) {
      const st = room?.status;
      statusEl.innerHTML =
        customStatus ||
        (this.lanSession.isSpectator
          ? '👁 Modo Espectador · Ao Vivo'
          : st === 'WAITING'
          ? '<span class="lan-waiting-dot"></span> Aguardando amigo entrar pelo link ou QR...'
          : '🟢 Conectado em tempo real · Chat ativo');
    }
    if (offerBanner) {
      const isPlayer = !this.lanSession.isSpectator && room?.status === 'PLAYING';
      const myColor = this.lanSession.playerColor;
      const incomingDraw = isPlayer && room?.drawOfferBy && room.drawOfferBy !== myColor;
      const incomingTakeback = isPlayer && room?.takebackBy && room.takebackBy !== myColor;
      offerBanner.classList.toggle('hidden', !(incomingDraw || incomingTakeback));
      if (incomingDraw) {
        document.getElementById('lan-offer-text').textContent = '🤝 Seu amigo propôs empate nesta partida.';
      } else if (incomingTakeback) {
        document.getElementById('lan-offer-text').textContent = '↩️ Seu amigo pediu para voltar o último lance.';
      }
    }
  }

  _showBotBubble(reaction) {
    const bubble = document.getElementById('bot-reaction-bubble');
    if (!bubble || !reaction?.text) return;
    const mood = reaction.mood || 'CONFIDENT';
    bubble.className = `bot-bubble anim-bubble-in mood-${mood}`;
    bubble.innerHTML = `
      <span class="bot-bubble-mood">${MOOD_ICONS[mood] || MOOD_ICONS.CONFIDENT}</span>
      <span>${escapeHtml(reaction.text)}</span>
    `;
  }

  _hideBotBubble() {
    document.getElementById('bot-reaction-bubble')?.classList.add('hidden');
  }

  renderPlayerBars() {
    const topEl = document.getElementById('player-bar-top');
    const botEl = document.getElementById('player-bar-bottom');
    if (!topEl || !botEl) return;

    const flipped = this.board.flipped;
    const topColor = flipped ? 'w' : 'b';
    const bottomColor = flipped ? 'b' : 'w';

    const state =
      this.sessionType === 'GAME'
        ? this.gameSession?.state
        : this.sessionType === 'LAN'
          ? this.lanSession?.room?.state
          : this.sessionType === 'PUZZLE'
            ? this.puzzleSession?.state
            : buildReplayState(this.replayGame?.moves || [], this.replayPly ?? 0, this._getActiveVariant());

    const activeTurn = state?.status === 'IN_PROGRESS' ? state.turn : null;
    const counts = this._countPieces(state?.board || []);

    const getPlayerMeta = (color) => {
      if (this.sessionType === 'GAME' && this.gameSession) {
        const isHuman = color === this.gameSession.playerColor;
        return {
          name: isHuman ? this._arenaNickname || this.lobby.profile?.username || 'Você' : this.gameSession.bot?.name || 'Bot IA',
          elo: isHuman ? this.lobby.profile?.eloRating || 1200 : this.gameSession.bot?.elo || 1200,
          avatar: isHuman ? AVATAR_SVGS.human : AVATAR_SVGS.bot,
        };
      }
      if (this.sessionType === 'LAN' && this.lanSession) {
        const r = this.lanSession.room;
        const isMe = color === this.lanSession.playerColor;
        const slotName = r.players?.[color]?.name;
        return {
          name: isMe ? this._arenaNickname || 'Você' : slotName || (color === (r.hostColor || 'w') ? r.hostName || 'Host' : r.guestName || 'Convidado'),
          elo: 'LAN',
          avatar: color === 'w' ? AVATAR_SVGS.discW : AVATAR_SVGS.discB,
        };
      }
      if (this.sessionType === 'PUZZLE' && this.puzzleSession) {
        const isMe = color === this.puzzleSession.puzzle.playerColor;
        return {
          name: isMe ? 'Você (Desafiante)' : 'Posição Tática',
          elo: this.puzzleSession.puzzle.rating || 1200,
          avatar: isMe ? AVATAR_SVGS.target : AVATAR_SVGS.puzzle,
        };
      }
      const pColor = this.replayGame?.playerColor || 'w';
      const isHuman = color === pColor;
      return {
        name: isHuman ? this.lobby.profile?.username || 'Você' : this.replayGame?.opponent_name || this.replayGame?.opponentName || 'Oponente',
        elo: isHuman ? '' : this.replayGame?.opponent_elo || this.replayGame?.opponentElo || '',
        avatar: color === 'w' ? '⚪' : '🟣',
      };
    };

    const renderBar = (el, color) => {
      const meta = getPlayerMeta(color);
      const isTurn = activeTurn === color;
      el.className = `player-bar ${isTurn ? 'active-player' : ''}`;
      const c = color === 'w' ? counts.w : counts.b;
      el.innerHTML = `
        <div class="player-info">
          <div class="player-avatar">${meta.avatar}</div>
          <div style="min-width:0;">
            <div class="player-name">${escapeHtml(meta.name)} ${color === 'w' ? '(Brancas)' : '(Pretas)'}</div>
            <div class="player-meta">${meta.elo ? `${escapeHtml(meta.elo)} • ` : ''}Pedras: ${c.men} • Damas: ${c.queens}</div>
          </div>
        </div>
        <div class="clock-box ${isTurn ? 'active' : ''}" data-clock-color="${color}">
          ${this.sessionType === 'GAME' || this.sessionType === 'LAN' ? formatClock(this.clockSync[`${color}Ms`]) : '—'}
        </div>
      `;
    };

    renderBar(topEl, topColor);
    renderBar(botEl, bottomColor);
  }

  _countPieces(board) {
    const res = { w: { men: 0, queens: 0 }, b: { men: 0, queens: 0 } };
    for (const p of board) {
      if (p === 'w') res.w.men += 1;
      else if (p === 'W') res.w.queens += 1;
      else if (p === 'b') res.b.men += 1;
      else if (p === 'B') res.b.queens += 1;
    }
    return res;
  }

  _renderEvalBar(evalCp = 0, winPct = 50) {
    const whiteBar = document.getElementById('eval-bar-white');
    const txtTop = document.getElementById('eval-text-top');
    const txtBot = document.getElementById('eval-text-bottom');
    if (!whiteBar) return;

    const clampedPct = Math.max(5, Math.min(95, Number(winPct ?? 50)));
    whiteBar.style.height = `${clampedPct}%`;
    const score = (Number(evalCp || 0) / 100).toFixed(1);
    const label = Number(evalCp || 0) > 0 ? `+${score}` : score;

    if (Number(evalCp || 0) >= 0) {
      if (txtBot) txtBot.textContent = label;
      if (txtTop) txtTop.textContent = '';
    } else {
      if (txtTop) txtTop.textContent = label;
      if (txtBot) txtBot.textContent = '';
    }
    const mobilePill = document.getElementById('eval-mobile-pill');
    if (mobilePill) mobilePill.textContent = label;

    // Record eval history using state.history (live & replay compatible)
    const history = this._getActiveHistory();
    const movesLen = history.length;
    if (movesLen === 0) {
      this._evalHistory = [];
    } else if (Number.isFinite(Number(evalCp))) {
      if (!Array.isArray(this._evalHistory)) this._evalHistory = [];
      const existing = this._evalHistory.find((e) => e.ply === movesLen);
      if (existing) existing.evalCp = Number(evalCp);
      else this._evalHistory.push({ ply: movesLen, evalCp: Number(evalCp) });
      this._evalHistory.sort((a, b) => a.ply - b.ply);
    }
    this._renderEvalChart();
  }

  _renderEvalChart() {
    const bodyEl = document.getElementById('live-eval-chart-body');
    const balEl = document.getElementById('live-eval-balance');
    if (!bodyEl) return;

    const history = this._getActiveHistory();
    if (!history.length) {
      if (balEl) balEl.textContent = '0.0';
      bodyEl.innerHTML = '<div class="eval-chart-empty">Jogue ou abra um replay para traçar o gráfico.</div>';
      return;
    }

    // Use recorded engine evals if available, otherwise compute clean deterministic material delta per ply
    const evalMap = new Map((this._evalHistory || []).map((e) => [e.ply, Number(e.evalCp)]));
    const pts = [];
    const initBoard = this.sessionType === 'PUZZLE' ? this.puzzleSession?.initialBoard || null : null;
    for (let ply = 1; ply <= history.length; ply++) {
      if (evalMap.has(ply)) {
        pts.push({ ply, evalCp: evalMap.get(ply) });
      } else {
        const snap = buildReplayState(history, ply, this._getActiveVariant(), initBoard);
        const c = this._countPieces(snap.board || []);
        const matScore = ((c.w.men - c.b.men) + (c.w.queens - c.b.queens) * 2.8) * 100;
        pts.push({ ply, evalCp: Math.round(matScore) });
      }
    }

    const activePly = this.replayPly === null ? history.length : this.replayPly;
    const latest = pts.find((p) => p.ply === activePly) || pts[pts.length - 1];
    if (balEl && latest) {
      const val = (latest.evalCp / 100).toFixed(1);
      balEl.textContent = latest.evalCp > 0 ? `+${val}` : val;
      balEl.classList.toggle('pos', latest.evalCp > 10);
      balEl.classList.toggle('neg', latest.evalCp < -10);
    }

    const w = 260;
    const h = 68;
    const padX = 8;
    const padY = 8;
    const maxPly = Math.max(1, history.length);
    const maxAbs = Math.max(400, ...pts.map((p) => Math.abs(p.evalCp)));
    const clampVal = (v) => Math.max(-maxAbs, Math.min(maxAbs, v));
    const toX = (ply) => padX + (ply / maxPly) * (w - padX * 2);
    const toY = (v) => h / 2 - (clampVal(v) / maxAbs) * (h / 2 - padY);

    const series = [{ ply: 0, evalCp: 0 }, ...pts];
    const polyPts = series.map((p) => `${toX(p.ply).toFixed(1)},${toY(p.evalCp).toFixed(1)}`).join(' ');
    const areaPath = `M ${toX(0).toFixed(1)},${(h / 2).toFixed(1)} L ${series
      .map((p) => `${toX(p.ply).toFixed(1)},${toY(p.evalCp).toFixed(1)}`)
      .join(' L ')} L ${toX(series[series.length - 1].ply).toFixed(1)},${(h / 2).toFixed(1)} Z`;

    const dots = pts
      .map((p) => {
        const isCurrent = p.ply === activePly;
        const fill = isCurrent ? '#f4d284' : p.evalCp >= 0 ? '#22c55e' : '#f43f5e';
        return `<circle class="eval-chart-dot" data-ply="${p.ply}" cx="${toX(p.ply).toFixed(1)}" cy="${toY(p.evalCp).toFixed(1)}" r="${isCurrent ? 4.2 : 2.6}" fill="${fill}" stroke="#0b101b" stroke-width="1"><title>Lance ${p.ply}: ${(p.evalCp / 100 >= 0 ? '+' : '')}${(p.evalCp / 100).toFixed(1)}</title></circle>`;
      })
      .join('');

    bodyEl.innerHTML = `
      <svg class="eval-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Curva de saldo da partida de damas">
        <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="rgba(148,163,184,0.3)" stroke-dasharray="3 3" stroke-width="1" />
        <path d="${areaPath}" fill="rgba(244,63,94,0.16)" />
        <polyline points="${polyPts}" fill="none" stroke="#e5b85c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        ${dots}
      </svg>
      <div class="eval-chart-hint">Clique para navegar · Peças com captura obrigatória brilham em dourado</div>
    `;

    bodyEl.querySelectorAll('.eval-chart-dot[data-ply]').forEach((dot) => {
      dot.addEventListener('click', () => {
        const ply = Number(dot.dataset.ply);
        if (ply === history.length && this.sessionType !== 'REPLAY') this.jumpToPly(null);
        else this.jumpToPly(ply);
      });
    });
  }

  _renderCoachHud(coach) {
    const card = document.getElementById('coach-hud-card');
    if (!card) return;

    const cls = coach?.classification;
    const meta = cls ? CLASSIFICATION_META[cls] : null;
    const cpLoss = coach?.cpLoss !== undefined ? `${Math.round(coach.cpLoss)} cp perdidos` : '';

    card.innerHTML = `
      <div class="coach-header">
        <span style="font-size:14px;font-weight:800;">🧠 Coach IA de Damas</span>
        ${
          meta
            ? `<span class="coach-badge badge-${cls} ${cls === 'BRILLIANT' ? 'anim-badge-brilliant' : ''}">
                 ${meta.symbol} ${escapeHtml(meta.label)}
               </span>`
            : `<span style="font-size:11px;color:var(--text-secondary);">Analisando...</span>`
        }
      </div>
      <div class="coach-explanation">
        ${escapeHtml(
          coach?.explanation ||
            'Faça um lance para receber análise posicional, alertas de Lei da Maioria e setas táticas.'
        )}
      </div>
      ${
        cpLoss
          ? `<div style="font-size:11px;font-family:var(--font-mono);color:var(--text-secondary);display:flex;justify-content:space-between;">
               <span>Precisão do lance: ${cpLoss}</span>
               <span>Win%: ${Number(coach?.winPct ?? 50).toFixed(1)}%</span>
             </div>`
          : ''
      }
    `;
  }

  _renderPuzzleHud(solvedExplanation = null) {
    const card = document.getElementById('coach-hud-card');
    if (!card || !this.puzzleSession) return;
    const p = this.puzzleSession.puzzle;
    card.innerHTML = `
      <div class="coach-header">
        <span style="font-size:14px;font-weight:800;">🧩 ${escapeHtml(p.title || 'Desafio Tático')}</span>
        <span class="elo-badge">${p.rating || 1200}</span>
      </div>
      <div style="font-size:12px;color:var(--text-secondary);">
        Tema: <strong style="color:var(--neon-cyan);">${escapeHtml(p.theme || 'TÁTICA')}</strong> •
        Passo ${Math.min(this.puzzleSession.stepIndex + 1, p.totalSteps || 1)}/${p.totalSteps || 1}
      </div>
      <div class="coach-explanation">
        ${escapeHtml(
          solvedExplanation ||
            (this.puzzleSession.solved
              ? 'Combinação completa com sucesso!'
              : 'Encontre a sequência vencedora para o jogador da vez. Use "💡 Dica" se precisar.')
        )}
      </div>
    `;
  }

  _renderLanHud() {
    const card = document.getElementById('coach-hud-card');
    if (!card || !this.lanSession) return;
    card.innerHTML = `
      <div class="coach-header">
        <span style="font-size:14px;font-weight:800;">🌐 Sala LAN ${escapeHtml(this.lanSession.code)}</span>
        <span class="elo-badge">SSE Tempo Real</span>
      </div>
      <div class="coach-explanation">
        Você está jogando com as peças <strong>${this.lanSession.playerColor === 'w' ? 'Brancas' : 'Pretas'}</strong>.
        Compartilhe o código acima com seu oponente na rede local.
      </div>
    `;
  }

  _renderReplayHud() {
    const card = document.getElementById('coach-hud-card');
    if (!card || !this.replayGame) return;
    const g = this.replayGame;
    card.innerHTML = `
      <div class="coach-header">
        <span style="font-size:14px;font-weight:800;">🔍 Modo Replay</span>
        <span class="elo-badge">${escapeHtml(g.result || '')}</span>
      </div>
      <div class="coach-explanation">
        Adversário: <strong>${escapeHtml(g.opponent_name || g.opponentName || 'Bot')}</strong> •
        Use os controles abaixo ou as setas <strong>← / →</strong> do teclado para navegar lance a lance.
      </div>
    `;
  }

  _renderMovesList(history = []) {
    const listEl = document.getElementById('moves-list-scroll');
    if (!listEl) return;

    if (!history.length) {
      listEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:8px;">Nenhum lance executado ainda.</div>`;
      return;
    }

    const activePly = this.replayPly === null ? history.length : this.replayPly;
    let html = '';
    for (let i = 0; i < history.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const wMove = history[i];
      const bMove = history[i + 1];
      const wPly = i + 1;
      const bPly = i + 2;

      html += `
        <div class="move-row">
          <div class="move-num">${num}.</div>
          <div class="move-cell ${activePly === wPly ? 'active' : ''}" data-ply="${wPly}">
            <span>${escapeHtml(wMove.notation || '')}</span>
            ${wMove.promoted ? '<span>👑</span>' : ''}
          </div>
          ${
            bMove
              ? `<div class="move-cell ${activePly === bPly ? 'active' : ''}" data-ply="${bPly}">
                   <span>${escapeHtml(bMove.notation || '')}</span>
                   ${bMove.promoted ? '<span>👑</span>' : ''}
                 </div>`
              : `<div></div>`
          }
        </div>
      `;
    }

    listEl.innerHTML = html;
    listEl.querySelectorAll('.move-cell[data-ply]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const ply = Number(cell.dataset.ply);
        if (ply === history.length && this.sessionType !== 'REPLAY') {
          this.jumpToPly(null);
        } else {
          this.jumpToPly(ply);
        }
      });
    });

    if (this.replayPly === null) {
      listEl.scrollTop = listEl.scrollHeight;
    }
    this._renderEvalChart();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new RoyalCheckersApp();
});
