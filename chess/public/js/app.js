/**
 * Royal Chess Arena — Main Application Controller (Esports Arena UI)
 */

import { api, createSseStream } from './api.js';
import { ChessBoardView } from './board.js';
import { LobbyController } from './lobby.js';
import {
  showToast,
  askPromotion,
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

const PIECE_UNICODE = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
  k: '♚',
};

const CLASSIFICATION_META = {
  BRILLIANT: { symbol: '!!', label: 'Brilhante' },
  GREAT: { symbol: '!', label: 'Ótimo Lance' },
  BEST: { symbol: '★', label: 'Melhor Lance' },
  EXCELLENT: { symbol: '✓', label: 'Excelente' },
  GOOD: { symbol: '•', label: 'Bom' },
  INACCURACY: { symbol: '?!', label: 'Imprecisão' },
  MISTAKE: { symbol: '?', label: 'Erro' },
  BLUNDER: { symbol: '??', label: 'Erro Grave (Blunder)' },
};

class RoyalChessApp {
  constructor() {
    this.view = 'lobby'; // 'lobby' | 'arena'
    this.sessionType = null; // 'GAME' | 'OPENING' | 'PUZZLE' | 'LAN' | 'REPLAY'
    this.chessState = null;
    this.sse = null;
    this.replayPly = null; // null = live position, number = viewing history[ply]

    // Opening trainer state
    this.openingSession = null;

    // Puzzle state
    this.puzzleState = null;

    // Puzzle Rush & Boss Rush state
    this.puzzleRush = null;
    this.puzzleRushTimer = null;
    this.bossRush = null;

    // LAN room state
    this.lanSession = null;

    // Replay state
    this.replayGame = null;

    // Clock RAF
    this.clockRafId = null;
    this.lastTickSecond = { w: null, b: null };
    this.gameOverModalShownForId = null;

    this.board = new ChessBoardView(document.getElementById('chessboard-container'), {
      onMoveAttempt: (move) => this.handleBoardMoveAttempt(move),
    });

    this.lobby = new LobbyController({
      onStartGame: (opts) => this.startBotGame(opts),
      onStartOpening: (openingId, color) => this.startOpeningTraining(openingId, color),
      onStartPuzzle: (theme) => this.startPuzzleChallenge(theme),
      onStartPuzzleRush: () => this.startPuzzleRush(),
      onStartBossRush: () => this.startBossRush(),
      onOpenReplay: (gameId) => this.openGameReplay(gameId),
      onJoinLanRoom: (roomData, opts) => this.enterLanRoom(roomData, opts),
      onWatchLanRoom: (roomCode) => this.enterLanSpectator(roomCode),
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
        const tab = btn.dataset.nav;
        this.returnToLobby(tab);
      });
    });

    document.getElementById('btn-back-lobby')?.addEventListener('click', () => this.returnToLobby());
    document.getElementById('btn-flip-board')?.addEventListener('click', () => {
      this.board.flip();
      this.renderPlayerBars();
    });
    document.getElementById('btn-hint')?.addEventListener('click', () => this.requestHint());
    document.getElementById('btn-toggle-coach-arena')?.addEventListener('click', () => this.toggleCoachInGame());
    document.getElementById('btn-resign')?.addEventListener('click', () => this.resignCurrentGame());
    document.getElementById('btn-draw-offer')?.addEventListener('click', () => this.offerOrClaimDraw());
    document.getElementById('btn-lan-takeback')?.addEventListener('click', () => this.requestLanTakeback());
    document.getElementById('btn-lan-share-qr')?.addEventListener('click', () => this.openLanShareModal());
    document.getElementById('btn-lan-offer-accept')?.addEventListener('click', () => this.respondLanOffer(true));
    document.getElementById('btn-lan-offer-decline')?.addEventListener('click', () => this.respondLanOffer(false));
    document.getElementById('btn-reset-opening')?.addEventListener('click', () => {
      if (this.openingSession) {
        this.startOpeningTraining(this.openingSession.opening.id, this.openingSession.color);
      }
    });
    document.getElementById('btn-next-puzzle')?.addEventListener('click', () => {
      this.startPuzzleChallenge(this.lobby.selectedPuzzleTheme);
    });
    document.getElementById('btn-lan-rematch')?.addEventListener('click', () => this.requestLanRematch());

    // Replay navigation buttons
    document.getElementById('btn-rep-start')?.addEventListener('click', () => this.jumpToPly(0));
    document.getElementById('btn-rep-prev')?.addEventListener('click', () => this.stepPly(-1));
    document.getElementById('btn-rep-next')?.addEventListener('click', () => this.stepPly(1));
    document.getElementById('btn-rep-end')?.addEventListener('click', () => this.jumpToPly(null));
    document.getElementById('btn-copy-pgn')?.addEventListener('click', () => this.copyPgn());
    document.getElementById('btn-copy-fen')?.addEventListener('click', () => this.copyFen());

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
    const savedTheme = localStorage.getItem('rca_board_theme') || 'cyber';
    document.documentElement.setAttribute('data-board-theme', savedTheme);
    if (themeSelect) {
      themeSelect.value = savedTheme;
      themeSelect.addEventListener('change', (ev) => {
        const val = ev.target.value;
        document.documentElement.setAttribute('data-board-theme', val);
        localStorage.setItem('rca_board_theme', val);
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
        ? '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> Tocando'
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
      const enabled = sound.toggleMusic();
      syncMusicUi();
      if (enabled && sound.muted) {
        showToast('Desmute o som para ouvir a música Lo-Fi.', 'info');
      }
    });
  }

  _initKeyboardShortcuts() {
    window.addEventListener('keydown', (ev) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (this.view !== 'arena') return;

      if (ev.key === 'f' || ev.key === 'F') {
        this.board.flip();
        this.renderPlayerBars();
      } else if (ev.key === 'h' || ev.key === 'H') {
        this.requestHint();
      } else if (ev.key === 'm' || ev.key === 'M') {
        document.getElementById('btn-sound-mute')?.click();
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        this.stepPly(-1);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        this.stepPly(1);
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
    const set = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    set('top-username', this._arenaNickname || profile.username);
    set('top-elo', `${profile.elo_rating} ELO`);
    set('top-coins', `${profile.arena_coins} Cr`);
    set('top-lvl', `Nv ${profile.level}`);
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

  async returnToLobby(tab = null) {
    this._cleanupStreams();
    unmountRoomSocialDock();
    if (this.sessionType === 'LAN' && this.lanSession) {
      if (!this.lanSession.isSpectator && this.lanSession.playerToken) {
        api.leaveRoom(this.lanSession.roomCode, this.lanSession.playerToken).catch(() => {});
      }
      clearRoomSession('CHESS');
      this.lanSession = null;
    }
    this.sessionType = null;
    this.chessState = null;
    this.replayPly = null;
    this.puzzleRush = null;
    this.bossRush = null;
    this._renderRushBanner();
    this.switchView('lobby');

    if (tab) {
      document.querySelectorAll('.nav-tab[data-nav]').forEach((b) => {
        b.classList.toggle('active', b.dataset.nav === tab);
      });
      await this.lobby.setTab(tab);
    }
    await this.lobby.refreshProfile();
  }

  _cleanupStreams() {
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
  }

  // =========================================================================
  // 1. BOT / COACH / TOURNAMENT GAME
  // =========================================================================
  async startBotGame(opts) {
    try {
      this._cleanupStreams();
      this.gameOverModalShownForId = null;
      if (!opts?._keepBossRush) {
        this.bossRush = null;
      }
      this.puzzleRush = null;

      let state;
      if (opts.existingGameId && opts.existingState) {
        state = opts.existingState;
      } else {
        const res = await api.startGame(opts);
        state = res.state;
      }

      if (opts?.variant === 'CHESS960') {
        api.sendArenaEvent('CHESS_960', 1);
      }

      this.sessionType = 'GAME';
      this.replayPly = null;
      this.switchView('arena');
      this.board.setFlipped(state.playerColor === 'b');
      this.applyChessState(state, { playSound: false });
      this._connectGameSse(state.gameId);
      this._startClockLoop();
    } catch (err) {
      showToast(`Erro ao iniciar partida: ${err.message}`, 'error');
    }
  }

  _connectGameSse(gameId) {
    this.sse = createSseStream(`/api/game/stream?gameId=${encodeURIComponent(gameId)}`, {
      state: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: true });
      },
      clock: (clockData) => {
        if (this.chessState && clockData) {
          this.chessState.clock = { ...this.chessState.clock, ...clockData };
        }
      },
      coach: (coachData) => {
        if (this.chessState && coachData) {
          const nextCoach = coachData.coach || coachData;
          this.chessState.coach = { ...this.chessState.coach, ...nextCoach };
          if (coachData.botReaction !== undefined) {
            this.chessState.botReaction = coachData.botReaction;
            this.renderPlayerBars();
          }
          if (nextCoach?.lastMoveFeedback?.classification === 'BRILLIANT') {
            api.sendArenaEvent('CHESS_BRILLIANT', 1);
          }
          this.renderEvalBar();
          this.renderCoachPanel();
          if (nextCoach.lastMoveFeedback?.arrows) {
            this.board.setArrows(nextCoach.lastMoveFeedback.arrows);
          }
        }
      },
      gameover: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: true });
      },
    });
  }

  // =========================================================================
  // 2. OPENING TRAINER
  // =========================================================================
  async startOpeningTraining(openingId, color = 'w') {
    try {
      this._cleanupStreams();
      const res = await api.startOpening(openingId, color);
      this.sessionType = 'OPENING';
      this.replayPly = null;
      this.openingSession = {
        sessionId: res.sessionId,
        opening: res.opening,
        color: res.state?.playerColor || color,
        feedback: `Treinando ${res.opening.eco} · ${res.opening.name}. Execute a linha principal!`,
        inTheory: true,
      };
      this.switchView('arena');
      this.board.setFlipped(this.openingSession.color === 'b');
      this.applyChessState(res.state, { playSound: false });
      showToast(`Abertura: ${res.opening.name}`, 'info');
    } catch (err) {
      showToast(`Erro ao iniciar abertura: ${err.message}`, 'error');
    }
  }

  // =========================================================================
  // 3. PUZZLE TRAINER
  // =========================================================================
  async startPuzzleChallenge(theme = 'ALL') {
    try {
      this._cleanupStreams();
      const { puzzle } = await api.getNextPuzzle(theme);
      this.sessionType = 'PUZZLE';
      this.replayPly = null;
      this.puzzleState = {
        puzzle,
        moveIndex: 0,
        startedAt: performance.now(),
        solved: false,
        failed: false,
        feedback: `${puzzle.title || 'Encontre o melhor lance!'} (${puzzle.theme} · Rating ${puzzle.rating})`,
      };

      const syntheticState = this._buildPuzzleChessState(puzzle.fen, puzzle.sideToMove, puzzle.legalMoves);
      this.switchView('arena');
      this.board.setFlipped(puzzle.sideToMove === 'b');
      this.applyChessState(syntheticState, { playSound: false });
    } catch (err) {
      showToast(`Erro ao carregar puzzle: ${err.message}`, 'error');
    }
  }

  _buildPuzzleChessState(fen, sideToMove, providedLegalMoves = null) {
    const legalMoves = providedLegalMoves || this._permissiveMovesForSide(fen, sideToMove);
    return {
      gameId: `puzzle_${this.puzzleState?.puzzle?.id || ''}`,
      mode: 'PUZZLE_TRAINER',
      status: 'ACTIVE',
      fen,
      turn: sideToMove,
      playerColor: sideToMove,
      ply: 0,
      moveNumber: 1,
      inCheck: false,
      checkedKingSquare: null,
      players: {
        w: { name: sideToMove === 'w' ? 'Você' : 'Puzzle IA', elo: this.lobby.profile?.tactical_rating || 1200, isBot: sideToMove !== 'w', connected: true },
        b: { name: sideToMove === 'b' ? 'Você' : 'Puzzle IA', elo: this.lobby.profile?.tactical_rating || 1200, isBot: sideToMove !== 'b', connected: true },
      },
      clock: { enabled: false, timeControl: 'UNLIMITED', incrementMs: 0, wMs: 0, bMs: 0, lastTickAt: Date.now() },
      lastMove: null,
      legalMoves,
      captured: { byWhite: [], byBlack: [], materialDiff: 0 },
      history: [],
      coach: { enabled: false, evalCp: 0, mateIn: null, winPctWhite: 50, lastMoveFeedback: null, playerAccuracyPct: 0, playerAcpl: 0 },
      result: null,
    };
  }

  _permissiveMovesForSide(fen, side) {
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
    const allSquares = [];
    for (const f of files) for (const r of ranks) allSquares.push(`${f}${r}`);

    const map = {};
    const placement = (fen || '').split(' ')[0];
    const rows = placement.split('/');
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r] || '') {
        if (ch >= '1' && ch <= '8') {
          f += Number(ch);
        } else {
          const pieceColor = ch === ch.toUpperCase() ? 'w' : 'b';
          const sq = `${files[f]}${ranks[r]}`;
          if (pieceColor === side) {
            const isPawn = ch.toLowerCase() === 'p';
            map[sq] = allSquares
              .filter((t) => t !== sq)
              .map((t) => {
                const isPromo = isPawn && ((side === 'w' && t[1] === '8') || (side === 'b' && t[1] === '1'));
                return isPromo ? { to: t, promotion: ['q', 'r', 'b', 'n'], flags: 'promotion' } : { to: t, flags: 'normal' };
              });
          }
          f++;
        }
      }
    }
    return map;
  }

  // =========================================================================
  // 3B. PUZZLE RUSH (3 MIN / 3 VIDAS)
  // =========================================================================
  async startPuzzleRush() {
    this._cleanupStreams();
    this.bossRush = null;
    this.sessionType = 'PUZZLE_RUSH';
    this.replayPly = null;
    this.puzzleRush = {
      active: true,
      score: 0,
      lives: 3,
      maxLives: 3,
      remainingMs: 180_000,
      lastTick: Date.now(),
      bestScore: Number(localStorage.getItem('rca_puzzle_rush_best') || 0),
    };

    await this._loadNextRushPuzzle();

    this.puzzleRushTimer = setInterval(() => {
      if (!this.puzzleRush?.active) return;
      const now = Date.now();
      const delta = now - this.puzzleRush.lastTick;
      this.puzzleRush.lastTick = now;
      this.puzzleRush.remainingMs = Math.max(0, this.puzzleRush.remainingMs - delta);
      this._renderRushBanner();

      if (this.puzzleRush.remainingMs <= 0) {
        this._endPuzzleRush('Tempo esgotado!');
      }
    }, 200);
  }

  async _loadNextRushPuzzle() {
    if (!this.puzzleRush?.active) return;
    try {
      const { puzzle } = await api.getNextPuzzle('ALL');
      if (!this.puzzleRush?.active) return;
      this.puzzleState = {
        puzzle,
        moveIndex: 0,
        startedAt: performance.now(),
        solved: false,
        failed: false,
        feedback: `⚡ Puzzle Rush: ${puzzle.title || 'Encontre o lance vencedor!'} (${puzzle.rating})`,
      };
      const syntheticState = this._buildPuzzleChessState(puzzle.fen, puzzle.sideToMove, puzzle.legalMoves);
      this.switchView('arena');
      this.board.setFlipped(puzzle.sideToMove === 'b');
      this.applyChessState(syntheticState, { playSound: false });
      this._renderRushBanner();
    } catch (err) {
      showToast(`Erro ao carregar puzzle: ${err.message}`, 'error');
    }
  }

  _endPuzzleRush(reason) {
    if (!this.puzzleRush) return;
    this.puzzleRush.active = false;
    if (this.puzzleRushTimer) {
      clearInterval(this.puzzleRushTimer);
      this.puzzleRushTimer = null;
    }
    this.board.setInteractive(false);
    this._renderRushBanner();

    const score = this.puzzleRush.score;
    const prevBest = this.puzzleRush.bestScore;
    const isRecord = score > prevBest && score > 0;
    if (isRecord) {
      localStorage.setItem('rca_puzzle_rush_best', String(score));
      this.puzzleRush.bestScore = score;
      launchNeonConfetti(80);
    }

    sound.playGameOver(score > 0);
    api.sendArenaEvent('PUZZLE_RUSH_SCORE', score);

    showCustomResultModal({
      icon: isRecord ? '🏆' : '⚡',
      title: isRecord ? 'Novo Recorde no Puzzle Rush!' : 'Puzzle Rush Finalizado',
      subtitle: reason,
      accent: isRecord ? 'var(--royal-gold)' : 'var(--neon-cyan)',
      stats: [
        { label: 'Pontuação Final', value: `${score} pts`, color: 'var(--neon-cyan)' },
        { label: 'Recorde Pessoal', value: `${Math.max(score, prevBest)} pts`, color: 'var(--royal-gold)' },
        { label: 'Vidas Restantes', value: `${'❤️'.repeat(Math.max(0, this.puzzleRush.lives)) || '0'}`, color: 'var(--danger)' },
      ],
      primaryLabel: '⚡ Jogar Novamente',
      onPrimary: () => this.startPuzzleRush(),
      secondaryLabel: '🏠 Voltar ao Lobby',
      onSecondary: () => this.returnToLobby('puzzles'),
    });
  }

  // =========================================================================
  // 3C. BOSS RUSH (TORRE DOS MESTRES — 5 ELOS)
  // =========================================================================
  async startBossRush() {
    this.puzzleRush = null;
    this.bossRush = {
      active: true,
      stage: 0,
      lives: 3,
      maxLives: 3,
      stages: [
        { botId: 'BEGINNER_800', label: 'Novato da Taverna', elo: 800 },
        { botId: 'CLUB_1200', label: 'Jogador de Clube', elo: 1200 },
        { botId: 'ADVANCED_1600', label: 'Mestre Local', elo: 1600 },
        { botId: 'MASTER_2000', label: 'Mestre FIDE', elo: 2000 },
        { botId: 'GRANDMASTER_2400', label: 'Grande Mestre', elo: 2400 },
      ],
    };
    await this._startBossStage();
  }

  async _startBossStage() {
    if (!this.bossRush?.active) return;
    const current = this.bossRush.stages[this.bossRush.stage];
    await this.startBotGame({
      mode: 'QUICK_MATCH',
      botId: current.botId,
      color: 'w',
      timeControl: 'BLITZ_3_2',
      coachEnabled: false,
      _keepBossRush: true,
    });
    this._renderRushBanner();
  }

  _renderRushBanner() {
    const banner = document.getElementById('mode-rush-banner');
    if (!banner) return;

    if (this.sessionType === 'PUZZLE_RUSH' && this.puzzleRush) {
      const hearts = '❤️'.repeat(Math.max(0, this.puzzleRush.lives)) + '🖤'.repeat(Math.max(0, this.puzzleRush.maxLives - this.puzzleRush.lives));
      const timerStr = this._formatClock(this.puzzleRush.remainingMs);
      const lowTime = this.puzzleRush.remainingMs < 20_000;
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;">
          <span style="font-weight:900;font-size:14px;color:var(--neon-cyan);">⚡ PUZZLE RUSH</span>
          <span style="font-size:16px;letter-spacing:2px;">${hearts}</span>
        </div>
        <div style="display:flex;align-items:center;gap:16px;">
          <span style="font-weight:800;font-size:15px;color:var(--royal-gold);">🏆 ${this.puzzleRush.score} pts</span>
          <span class="clock-box ${lowTime ? 'low-time' : 'active-turn'}" style="padding:4px 12px;font-size:16px;">${timerStr}</span>
        </div>
      `;
      return;
    }

    if (this.bossRush?.active) {
      const stageNum = this.bossRush.stage + 1;
      const total = this.bossRush.stages.length;
      const current = this.bossRush.stages[this.bossRush.stage];
      const pct = Math.round((stageNum / total) * 100);
      const hearts = '❤️'.repeat(Math.max(0, this.bossRush.lives)) + '🖤'.repeat(Math.max(0, this.bossRush.maxLives - this.bossRush.lives));
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="font-weight:900;font-size:13px;color:var(--royal-gold);">👑 BOSS RUSH (${stageNum}/${total})</span>
          <span style="font-size:12px;color:var(--text-secondary);">${escapeHtml(current.label)} (${current.elo} ELO)</span>
        </div>
        <div class="rush-progress-track"><div class="rush-progress-fill" style="width:${pct}%"></div></div>
        <span style="font-size:15px;letter-spacing:2px;">${hearts}</span>
      `;
      return;
    }

    banner.classList.add('hidden');
  }
  // =========================================================================
  async _handleUrlOrReconnect() {
    const params = readRoomParamsFromUrl();
    if (params.roomCode) {
      if (params.watch) {
        this.enterLanSpectator(params.roomCode);
        return;
      }
      const saved = loadRoomSession('CHESS');
      const token = saved?.roomCode === params.roomCode ? saved.playerToken : null;
      try {
        const data = await api.joinRoom(
          params.roomCode,
          resolveBestPlayerName(this._arenaNickname || this.lobby.profile?.username || 'Jogador'),
          token
        );
        this.enterLanRoom(data);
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
    const saved = loadRoomSession('CHESS');
    if (saved?.roomCode && saved?.playerToken) {
      try {
        const data = await api.joinRoom(
          saved.roomCode,
          resolveBestPlayerName(this._arenaNickname || this.lobby.profile?.username || 'Jogador'),
          saved.playerToken
        );
        this.enterLanRoom(data);
      } catch {
        clearRoomSession('CHESS');
      }
    }
  }

  enterLanRoom(roomData, { showShareModal = false } = {}) {
    this._cleanupStreams();
    this.gameOverModalShownForId = null;
    this.sessionType = 'LAN';
    this.replayPly = null;
    this.lanSession = {
      roomCode: roomData.roomCode,
      playerToken: roomData.playerToken,
      playerColor: roomData.playerColor,
      isSpectator: false,
    };

    saveRoomSession('CHESS', {
      roomCode: roomData.roomCode,
      playerToken: roomData.playerToken,
      playerColor: roomData.playerColor,
    });

    this.switchView('arena');
    this.board.setFlipped(roomData.playerColor === 'b');
    this.applyChessState(roomData.state, { playSound: false });

    const streamUrl = `/api/rooms/${encodeURIComponent(roomData.roomCode)}/stream?token=${encodeURIComponent(roomData.playerToken)}`;
    this._attachLanSse(streamUrl, roomData.roomCode, false);

    this._startClockLoop();
    showToast(`Sala ${roomData.roomCode} conectada!`, 'info');
    if (showShareModal) {
      this.openLanShareModal();
    }
  }

  enterLanSpectator(roomCode) {
    const code = String(roomCode || '').trim().toUpperCase();
    if (!code) return;
    this._cleanupStreams();
    this.gameOverModalShownForId = null;
    this.sessionType = 'LAN';
    this.replayPly = null;
    this.lanSession = {
      roomCode: code,
      playerToken: null,
      playerColor: 'w',
      isSpectator: true,
    };

    this.switchView('arena');
    this.board.setFlipped(false);

    const streamUrl = `/api/rooms/${encodeURIComponent(code)}/stream?spectator=1`;
    this._attachLanSse(streamUrl, code, true);
    this._startClockLoop();
    showToast(`Assistindo sala ${code} ao vivo!`, 'info');
  }

  _attachLanSse(streamUrl, roomCode, isSpectator) {
    this.sse = createSseStream(streamUrl, {
      room_state: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: false });
      },
      move: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: true });
      },
      draw_offer: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: false });
        if (!isSpectator && data?.byColor && data.byColor !== this.lanSession?.playerColor) {
          showToast('O oponente propôs empate! Veja o aviso acima do tabuleiro.', 'gold');
        }
      },
      takeback_offer: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: false });
        if (!isSpectator && data?.byColor && data.byColor !== this.lanSession?.playerColor) {
          showToast('O oponente pediu para voltar o último lance.', 'info');
        }
      },
      gameover: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: true });
      },
      rematch: (data) => {
        if (data?.state?.fen) {
          this.gameOverModalShownForId = null;
          if (!isSpectator && data.state.playerColor) {
            this.lanSession.playerColor = data.state.playerColor;
            this.board.setFlipped(data.state.playerColor === 'b');
          }
          this.applyChessState(data.state, { playSound: false });
          showToast('Revanche iniciada (cores invertidas)!', 'success');
        }
      },
    });

    mountRoomSocialDock({
      roomKey: `CHESS:${roomCode}`,
      playerName: resolveBestPlayerName(this._arenaNickname || this.lobby.profile?.username || 'Jogador'),
      isSpectator,
      roomLabel: `Xadrez · ${roomCode}`,
      onShareClick: () => this.openLanShareModal(),
    });
  }

  openLanShareModal() {
    if (!this.lanSession?.roomCode) return;
    openShareRoomModal({
      game: 'CHESS',
      gamePath: '/chess/',
      roomCode: this.lanSession.roomCode,
      roomName: `Xadrez · ${this.chessState?.clock?.timeControl?.replace(/_/g, ' ') || 'Blitz'}`,
      subtitle: 'Seu amigo entra direto na partida ou assiste como espectador.',
    });
  }

  async requestLanRematch() {
    if (!this.lanSession || this.lanSession.isSpectator) return;
    try {
      const res = await api.rematchRoom(this.lanSession.roomCode, this.lanSession.playerToken);
      if (res.accepted && res.state) {
        this.gameOverModalShownForId = null;
        if (res.state.playerColor) {
          this.lanSession.playerColor = res.state.playerColor;
          this.board.setFlipped(res.state.playerColor === 'b');
        }
        this.applyChessState(res.state, { playSound: false });
        showToast('Revanche aceita!', 'success');
      } else {
        showToast('Pedido de revanche enviado ao oponente.', 'info');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async requestLanTakeback() {
    if (this.sessionType !== 'LAN' || !this.lanSession || this.lanSession.isSpectator) return;
    try {
      const res = await api.requestRoomTakeback(this.lanSession.roomCode, this.lanSession.playerToken);
      if (res.state) this.applyChessState(res.state, { playSound: false });
      showToast('Pedido de voltar lance enviado ao oponente.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async respondLanOffer(accept) {
    if (this.sessionType !== 'LAN' || !this.lanSession || this.lanSession.isSpectator || !this.chessState) return;
    const myColor = this.lanSession.playerColor;
    try {
      if (this.chessState.drawOfferBy && this.chessState.drawOfferBy !== myColor) {
        const res = await api.respondRoomDraw(this.lanSession.roomCode, this.lanSession.playerToken, accept);
        if (res.state) this.applyChessState(res.state, { playSound: false });
        showToast(accept ? 'Empate aceito!' : 'Empate recusado.', accept ? 'gold' : 'info');
      } else if (this.chessState.takebackBy && this.chessState.takebackBy !== myColor) {
        const res = await api.respondRoomTakeback(this.lanSession.roomCode, this.lanSession.playerToken, accept);
        if (res.state) this.applyChessState(res.state, { playSound: false });
        showToast(accept ? 'Último lance revertido!' : 'Pedido de voltar lance recusado.', 'info');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // =========================================================================
  // 5. REPLAY
  // =========================================================================
  async openGameReplay(gameId) {
    try {
      this._cleanupStreams();
      const { game } = await api.getGameDetail(gameId);
      let moves = [];
      try {
        moves = typeof game.moves_json === 'string' ? JSON.parse(game.moves_json) : game.moves_json || [];
      } catch {
        moves = [];
      }

      this.sessionType = 'REPLAY';
      this.replayGame = game;
      this.replayPly = moves.length;

      const replayState = {
        gameId: game.id,
        mode: game.mode,
        status: game.termination || 'CHECKMATE',
        fen: game.final_fen,
        turn: 'w',
        playerColor: game.player_color || 'w',
        ply: moves.length,
        moveNumber: Math.ceil(moves.length / 2),
        inCheck: false,
        checkedKingSquare: null,
        players: {
          w: {
            name: game.player_color === 'w' ? this.lobby.profile?.username || 'Você' : game.opponent_name,
            elo: game.player_color === 'w' ? this.lobby.profile?.elo_rating || 1200 : game.opponent_elo,
            isBot: game.player_color !== 'w',
            connected: true,
          },
          b: {
            name: game.player_color === 'b' ? this.lobby.profile?.username || 'Você' : game.opponent_name,
            elo: game.player_color === 'b' ? this.lobby.profile?.elo_rating || 1200 : game.opponent_elo,
            isBot: game.player_color !== 'b',
            connected: true,
          },
        },
        clock: { enabled: false, timeControl: game.time_control, incrementMs: 0, wMs: 0, bMs: 0, lastTickAt: Date.now() },
        lastMove: null,
        legalMoves: {},
        captured: { byWhite: [], byBlack: [], materialDiff: 0 },
        history: moves,
        coach: {
          enabled: true,
          evalCp: moves[moves.length - 1]?.evalCp || 0,
          mateIn: null,
          winPctWhite: 50,
          lastMoveFeedback: null,
          playerAccuracyPct: game.accuracy_pct || 0,
          playerAcpl: game.acpl || 0,
        },
        result: {
          winner: game.result === '1-0' ? 'w' : game.result === '0-1' ? 'b' : 'draw',
          score: game.result,
          reason: game.termination,
          eloDelta: game.elo_delta,
          xpEarned: 0,
          coinsEarned: 0,
        },
      };

      this.switchView('arena');
      this.board.setFlipped(replayState.playerColor === 'b');
      this.applyChessState(replayState, { playSound: false });
      this.jumpToPly(0);
    } catch (err) {
      showToast(`Erro ao abrir replay: ${err.message}`, 'error');
    }
  }

  // =========================================================================
  // MOVE EXECUTION & GAME ACTIONS
  // =========================================================================
  async handleBoardMoveAttempt({ from, to, isPromotion }) {
    if (!this.chessState || this.replayPly !== null) return;

    let promotion;
    if (isPromotion) {
      promotion = await askPromotion(this.chessState.turn);
    }

    try {
      if (this.sessionType === 'GAME') {
        const res = await api.makeMove({
          gameId: this.chessState.gameId,
          from,
          to,
          promotion,
        });
        if (res.state) this.applyChessState(res.state, { playSound: true });
      } else if (this.sessionType === 'OPENING') {
        const res = await api.makeOpeningMove({
          sessionId: this.openingSession.sessionId,
          from,
          to,
          promotion,
        });
        this.openingSession.inTheory = res.inTheory;
        this.openingSession.feedback = res.feedback || (res.inTheory ? 'Lance teórico correto!' : 'Fora da teoria!');

        if (!res.inTheory && res.expectedMove?.from && res.expectedMove?.to) {
          sound.playIllegal();
          this.board.setArrows([{ from: res.expectedMove.from, to: res.expectedMove.to, color: 'green' }]);
          showToast(`Fora da linha! Esperado: ${res.expectedMove.san || res.expectedMove.to}`, 'error');
        } else if (res.completed) {
          sound.playVictory();
          showToast('Linha de abertura concluída com sucesso!', 'gold');
        }
        if (res.state) this.applyChessState(res.state, { playSound: res.inTheory });
      } else if (this.sessionType === 'PUZZLE' || this.sessionType === 'PUZZLE_RUSH') {
        const isRush = this.sessionType === 'PUZZLE_RUSH';
        if (isRush && !this.puzzleRush?.active) return;

        const elapsedMs = Math.round(performance.now() - this.puzzleState.startedAt);
        const res = await api.attemptPuzzle(this.puzzleState.puzzle.id, {
          from,
          to,
          promotion,
          moveIndex: this.puzzleState.moveIndex,
          elapsedMs,
        });

        if (res.correct) {
          sound.playPromote();
          this.puzzleState.moveIndex += 1;
          this.puzzleState.feedback = res.explanation || 'Lance correto!';
          if (res.solved) {
            this.puzzleState.solved = true;
            sound.playVictory();
            api.sendArenaEvent('PUZZLE_SOLVED', 1);
            if (isRush) {
              this.puzzleRush.score += 1;
              this._renderRushBanner();
              showToast(`⚡ +1 Ponto! Total: ${this.puzzleRush.score}`, 'gold', 1300);
              setTimeout(() => this._loadNextRushPuzzle(), 360);
              return;
            }
            showToast(
              `Puzzle resolvido! ${res.ratingDelta ? `+${res.ratingDelta} Rating` : ''} ${res.coinsEarned ? `+${res.coinsEarned} 🪙` : ''}`,
              'gold'
            );
            this.lobby.refreshProfile();
          }
          if (res.autoReply?.fen) {
            const st = this._buildPuzzleChessState(res.autoReply.fen, this.puzzleState.puzzle.sideToMove, res.autoReply.legalMoves);
            st.lastMove =
              res.autoReply.lastMove ||
              (res.autoReply.from && res.autoReply.to
                ? { from: res.autoReply.from, to: res.autoReply.to, san: res.autoReply.san }
                : null);
            this.puzzleState.moveIndex += 1;
            this.applyChessState(st, { playSound: false });
          } else if (res.state) {
            this.applyChessState(res.state, { playSound: false });
          } else {
            this.renderCoachPanel();
          }
        } else {
          sound.playIllegal();
          if (isRush) {
            this.puzzleRush.lives -= 1;
            this._renderRushBanner();
            if (this.puzzleRush.lives <= 0) {
              this._endPuzzleRush('Suas 3 vidas acabaram!');
              return;
            }
            showToast(`❌ Errado! Restam ${this.puzzleRush.lives} vidas.`, 'error', 1400);
            setTimeout(() => this._loadNextRushPuzzle(), 420);
            return;
          }
          this.puzzleState.failed = Boolean(res.failed);
          this.puzzleState.feedback = res.explanation || 'Lance incorreto! Tente outra ideia tática.';
          showToast(this.puzzleState.feedback, 'error');
          this.renderCoachPanel();
        }
      } else if (this.sessionType === 'LAN') {
        const res = await api.makeRoomMove(this.lanSession.roomCode, {
          token: this.lanSession.playerToken,
          from,
          to,
          promotion,
        });
        if (res.state) this.applyChessState(res.state, { playSound: true });
      }
    } catch (err) {
      sound.playIllegal();
      showToast(err.message, 'error');
    }
  }

  async requestHint() {
    if (!this.chessState) return;
    try {
      if ((this.sessionType === 'PUZZLE' || this.sessionType === 'PUZZLE_RUSH') && this.puzzleState) {
        const res = await api.hintPuzzle(this.puzzleState.puzzle.id, this.puzzleState.moveIndex);
        showToast(`Dica: ${res.hintText} (Casa ${res.square})`, 'info');
        return;
      }
      if (this.sessionType === 'GAME') {
        const res = await api.getHint(this.chessState.gameId);
        if (res.arrows) this.board.setArrows(res.arrows);
        if (res.explanation) {
          showToast(`Coach: ${res.bestMove?.san || ''} — ${res.explanation}`, 'info', 4800);
        }
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async toggleCoachInGame() {
    if (this.sessionType !== 'GAME' || !this.chessState) return;
    try {
      const nextEnabled = !this.chessState.coach?.enabled;
      const res = await api.toggleCoach(this.chessState.gameId, nextEnabled);
      if (res.state) {
        this.applyChessState(res.state, { playSound: false });
      }
      showToast(res.coachEnabled ? 'Coach IA ativado' : 'Coach IA desativado', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async resignCurrentGame() {
    if (!this.chessState || this.chessState.status !== 'ACTIVE') return;
    const ok = await confirmAction({
      title: 'Abandonar Partida',
      message: 'Deseja realmente desistir desta partida?',
      confirmLabel: 'Desistir',
    });
    if (!ok) return;

    try {
      if (this.sessionType === 'GAME') {
        const res = await api.resignGame(this.chessState.gameId);
        if (res.state) this.applyChessState(res.state, { playSound: true });
      } else if (this.sessionType === 'LAN' && this.lanSession) {
        const res = await api.resignRoom(this.lanSession.roomCode, this.lanSession.playerToken);
        if (res.state) this.applyChessState(res.state, { playSound: true });
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async offerOrClaimDraw() {
    if (!this.chessState || this.chessState.status !== 'ACTIVE') return;
    if (this.sessionType === 'LAN' && this.lanSession && !this.lanSession.isSpectator) {
      try {
        const res = await api.offerRoomDraw(this.lanSession.roomCode, this.lanSession.playerToken);
        if (res.state) this.applyChessState(res.state, { playSound: false });
        showToast('Proposta de empate enviada ao oponente.', 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }
    if (this.sessionType !== 'GAME') return;
    try {
      const res = await api.drawGame(this.chessState.gameId, 'OFFER');
      showToast(res.reason || (res.accepted ? 'Empate aceito!' : 'Oferta de empate recusada.'), res.accepted ? 'gold' : 'info');
      if (res.state) this.applyChessState(res.state, { playSound: false });
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // =========================================================================
  // STATE APPLICATION & UI RENDERING
  // =========================================================================
  applyChessState(state, { playSound = false } = {}) {
    const prevPly = this.chessState?.ply ?? -1;
    this.chessState = state;

    if (playSound && state.ply !== prevPly && state.ply > 0) {
      sound.playForMove(state.lastMove, state.inCheck);
    }

    const isLive = this.replayPly === null;
    const isActive = state.status === 'ACTIVE' || state.status === 'WAITING';
    const isSpectator = Boolean(this.lanSession?.isSpectator || state.isSpectator);
    const isPlayerTurn = !isSpectator && (state.turn === state.playerColor || this.sessionType === 'PUZZLE' || this.sessionType === 'PUZZLE_RUSH');

    this.board.setInteractive(isLive && isActive && isPlayerTurn && this.sessionType !== 'REPLAY');
    this.board.setState({
      fen: state.fen,
      legalMoves: isLive && isActive ? state.legalMoves : {},
      lastMove: state.lastMove,
      inCheck: state.inCheck,
      checkedKingSquare: state.checkedKingSquare,
      arrows: state.coach?.lastMoveFeedback?.arrows || [],
    });

    this._syncToolbarVisibility();
    this._renderRushBanner();
    this.renderPlayerBars();
    this.renderEvalBar();
    this.renderCoachPanel();
    this.renderMoveList();

    // Game Over Modal trigger
    if (
      state.status !== 'ACTIVE' &&
      state.status !== 'WAITING' &&
      this.sessionType !== 'REPLAY' &&
      state.result &&
      this.gameOverModalShownForId !== `${state.gameId}_${state.status}`
    ) {
      this.gameOverModalShownForId = `${state.gameId}_${state.status}`;
      const isDraw = state.result.winner === 'draw' || state.result.score === '1/2-1/2';
      const isWin = !isDraw && state.result.winner === state.playerColor;
      sound.playGameOver(isWin || isDraw);
      this.lobby.refreshProfile();

      api.sendArenaEvent('CHESS_GAME_END', isWin ? 1 : 0);
      if (isWin && state.status === 'CHECKMATE') {
        launchNeonConfetti(75);
      }

      if (this.bossRush?.active && this.sessionType === 'GAME') {
        if (isWin) {
          if (this.bossRush.stage < this.bossRush.stages.length - 1) {
            this.bossRush.stage += 1;
            const nextBoss = this.bossRush.stages[this.bossRush.stage];
            showCustomResultModal({
              icon: '⚔️',
              title: `Estágio ${this.bossRush.stage}/5 Concluído!`,
              subtitle: `Próximo Mestre: ${nextBoss.label} (${nextBoss.elo} ELO)`,
              accent: 'var(--neon-cyan)',
              stats: [
                { label: 'Próximo Estágio', value: `${this.bossRush.stage + 1} / 5`, color: 'var(--royal-gold)' },
                { label: 'Vidas', value: '❤️'.repeat(this.bossRush.lives), color: 'var(--danger)' },
              ],
              primaryLabel: '⚔️ Enfrentar Próximo Mestre',
              onPrimary: () => this._startBossStage(),
              secondaryLabel: '🏠 Abandonar Boss Rush',
              onSecondary: () => this.returnToLobby('duel'),
            });
          } else {
            this.bossRush.active = false;
            launchNeonConfetti(110);
            sound.playVictory();
            api.sendArenaEvent('BOSS_RUSH_CHESS', 1);
            showCustomResultModal({
              icon: '👑',
              title: 'CAMPEÃO DA TORRE DOS MESTRES!',
              subtitle: 'Você derrotou todos os 5 Mestres da Royal Chess Arena!',
              accent: 'var(--royal-gold)',
              stats: [
                { label: 'Mestres Derrotados', value: '5 / 5', color: 'var(--emerald)' },
                { label: 'Vidas Restantes', value: '❤️'.repeat(this.bossRush.lives), color: 'var(--danger)' },
              ],
              primaryLabel: '👑 Jogar Boss Rush Novamente',
              onPrimary: () => this.startBossRush(),
              secondaryLabel: '🏠 Voltar ao Lobby',
              onSecondary: () => this.returnToLobby('duel'),
            });
          }
        } else if (isDraw) {
          showCustomResultModal({
            icon: '🤝',
            title: 'Empate no Boss Rush',
            subtitle: 'Você manteve sua vida! Tente novamente contra este Mestre.',
            accent: 'var(--royal-gold)',
            primaryLabel: '🔄 Repetir Estágio',
            onPrimary: () => this._startBossStage(),
            secondaryLabel: '🏠 Voltar ao Lobby',
            onSecondary: () => this.returnToLobby('duel'),
          });
        } else {
          this.bossRush.lives -= 1;
          this._renderRushBanner();
          if (this.bossRush.lives <= 0) {
            const reached = this.bossRush.stage + 1;
            this.bossRush.active = false;
            showCustomResultModal({
              icon: '💀',
              title: 'Boss Rush Encerrado',
              subtitle: `Suas 3 vidas acabaram no estágio ${reached}/5.`,
              accent: 'var(--danger)',
              primaryLabel: '👑 Tentar do Início',
              onPrimary: () => this.startBossRush(),
              secondaryLabel: '🏠 Voltar ao Lobby',
              onSecondary: () => this.returnToLobby('duel'),
            });
          } else {
            showCustomResultModal({
              icon: '💔',
              title: 'Você perdeu uma vida!',
              subtitle: `Restam ${this.bossRush.lives} vidas. Enfrente o Mestre novamente!`,
              accent: 'var(--danger)',
              primaryLabel: '⚔️ Tentar Estágio Novamente',
              onPrimary: () => this._startBossStage(),
              secondaryLabel: '🏠 Voltar ao Lobby',
              onSecondary: () => this.returnToLobby('duel'),
            });
          }
        }
        return;
      }

      showGameOverModal(state, {
        evalHistory: this._evalHistory || [],
        onJumpPly: (ply) => this.jumpToPly(ply),
        onRematch:
          this.sessionType === 'GAME'
            ? () =>
                this.startBotGame({
                  mode: state.mode,
                  variant: state.variant || 'STANDARD',
                  botId: this.lobby.selectedBot,
                  color: this.lobby.selectedColor,
                  timeControl: state.clock?.timeControl || this.lobby.selectedTime,
                  coachEnabled: state.coach?.enabled ?? true,
                })
            : this.sessionType === 'LAN'
            ? () => this.requestLanRematch()
            : null,
        onAnalyze: () => this.jumpToPly(0),
        onLobby: () => this.returnToLobby(),
      });
    }
  }

  _syncToolbarVisibility() {
    const show = (id, visible) => {
      document.getElementById(id)?.classList.toggle('hidden', !visible);
    };

    const isGame = this.sessionType === 'GAME';
    const isLan = this.sessionType === 'LAN';
    const isLanPlayer = isLan && !this.lanSession?.isSpectator;
    const isOpening = this.sessionType === 'OPENING';
    const isPuzzle = this.sessionType === 'PUZZLE';
    const isPuzzleRush = this.sessionType === 'PUZZLE_RUSH';

    show('btn-hint', isGame || isPuzzle || isPuzzleRush);
    show('btn-toggle-coach-arena', isGame);
    show('btn-resign', isGame || (isLanPlayer && this.chessState?.status === 'ACTIVE'));
    show('btn-draw-offer', isGame || (isLanPlayer && this.chessState?.status === 'ACTIVE'));
    show('btn-lan-takeback', isLanPlayer && this.chessState?.status === 'ACTIVE' && (this.chessState?.history?.length || 0) > 0);
    show('btn-reset-opening', isOpening);
    show('btn-next-puzzle', isPuzzle);
    show('btn-lan-rematch', isLanPlayer && this.chessState?.status !== 'ACTIVE' && this.chessState?.status !== 'WAITING');

    const lanBanner = document.getElementById('lan-room-banner');
    if (lanBanner) {
      const showLan = isLan && this.lanSession;
      lanBanner.classList.toggle('hidden', !showLan);
      if (showLan) {
        document.getElementById('lan-banner-code').textContent = this.lanSession.roomCode;
        const series = this.chessState?.series;
        const seriesEl = document.getElementById('lan-banner-series');
        if (seriesEl && series) {
          seriesEl.textContent = `Série ${series.w || 0}×${series.b || 0}${series.draws ? ` (${series.draws}E)` : ''}`;
        }
        const specsEl = document.getElementById('lan-banner-specs');
        if (specsEl) {
          const cnt = Number(this.chessState?.spectatorCount || 0);
          specsEl.classList.toggle('hidden', cnt <= 0);
          specsEl.textContent = `👁 ${cnt}`;
        }
        document.getElementById('lan-banner-status').textContent = this.lanSession.isSpectator
          ? 'Modo Espectador · Ao Vivo'
          : this.chessState?.status === 'WAITING'
          ? 'Aguardando amigo entrar pelo link ou QR...'
          : 'Conectado em tempo real · Chat ativo';
      }
    }

    const offerBanner = document.getElementById('lan-offer-banner');
    if (offerBanner) {
      const myColor = this.lanSession?.playerColor;
      const incomingDraw = isLanPlayer && this.chessState?.status === 'ACTIVE' && this.chessState?.drawOfferBy && this.chessState.drawOfferBy !== myColor;
      const incomingTakeback = isLanPlayer && this.chessState?.status === 'ACTIVE' && this.chessState?.takebackBy && this.chessState.takebackBy !== myColor;
      offerBanner.classList.toggle('hidden', !(incomingDraw || incomingTakeback));
      if (incomingDraw) {
        document.getElementById('lan-offer-text').textContent = '🤝 Seu amigo propôs empate nesta partida.';
      } else if (incomingTakeback) {
        document.getElementById('lan-offer-text').textContent = '↩️ Seu amigo pediu para voltar o último lance.';
      }
    }
  }

  renderPlayerBars() {
    const state = this.chessState;
    if (!state) return;

    const topColor = this.board.flipped ? 'w' : 'b';
    const bottomColor = this.board.flipped ? 'b' : 'w';

    this._renderSinglePlayerBar('player-bar-top', topColor, state);
    this._renderSinglePlayerBar('player-bar-bottom', bottomColor, state);
  }

  _renderSinglePlayerBar(elId, color, state) {
    const el = document.getElementById(elId);
    if (!el) return;
    const p = state.players?.[color] || { name: color === 'w' ? 'Brancas' : 'Pretas', elo: 1200, isBot: false };
    const isTurn = state.status === 'ACTIVE' && state.turn === color;
    el.classList.toggle('active-player', isTurn);

    const capturedList = color === 'w' ? state.captured?.byWhite || [] : state.captured?.byBlack || [];
    const diff = Number(state.captured?.materialDiff || 0);
    const showDiff = (color === 'w' && diff > 0) || (color === 'b' && diff < 0);

    const clockMs = color === 'w' ? state.clock?.wMs : state.clock?.bMs;
    const clockEnabled = Boolean(state.clock?.enabled);
    const isLow = clockEnabled && clockMs < 10000;
    const botBubble =
      p.isBot && state.botReaction?.text
        ? `<div class="bot-speech-bubble mood-${escapeHtml(state.botReaction.mood || 'neutral')}" title="${escapeHtml(state.botReaction.text)}">💬 ${escapeHtml(state.botReaction.text)}</div>`
        : '';

    const displayName = !p.isBot && this._arenaNickname && color === state.playerColor ? this._arenaNickname : p.name;
    const avatarSvg = p.isBot
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3 4 7v5c0 5 3.4 8.5 8 9.5 4.6-1 8-4.5 8-9.5V7l-8-4Z"/><circle cx="12" cy="11" r="2.4"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';

    el.innerHTML = `
      <div class="player-info">
        <div class="player-avatar">${avatarSvg}</div>
        <div class="player-meta">
          <div class="player-name-line">
            <span>${escapeHtml(displayName)}</span>
            <span class="elo-badge">${p.elo}</span>
            ${state.variant === 'CHESS960' && color === 'w' ? `<span class="elo-badge" style="color:var(--royal-gold);border-color:var(--royal-gold);">960</span>` : ''}
          </div>
          <div class="captured-row">
            ${capturedList.map((pc) => `<span>${PIECE_UNICODE[pc.toLowerCase()] || pc}</span>`).join('')}
            ${showDiff ? `<span class="material-diff">+${Math.abs(diff)}</span>` : ''}
          </div>
        </div>
      </div>
      ${botBubble}
      <div class="clock-box ${isTurn ? 'active-turn' : ''} ${isLow ? 'low-time' : ''}" data-clock-color="${color}">
        ${clockEnabled ? this._formatClock(clockMs) : '∞'}
      </div>
    `;
  }

  _formatClock(ms) {
    const safe = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  _startClockLoop() {
    const tick = () => {
      if (this.view !== 'arena' || !this.chessState) return;
      const st = this.chessState;
      if (st.clock?.enabled && st.status === 'ACTIVE') {
        const now = Date.now();
        const elapsed = Math.max(0, now - (st.clock.lastTickAt || now));
        const activeColor = st.turn;
        const wMs = activeColor === 'w' ? Math.max(0, st.clock.wMs - elapsed) : st.clock.wMs;
        const bMs = activeColor === 'b' ? Math.max(0, st.clock.bMs - elapsed) : st.clock.bMs;

        const wEl = document.querySelector('[data-clock-color="w"]');
        const bEl = document.querySelector('[data-clock-color="b"]');
        if (wEl) {
          wEl.textContent = this._formatClock(wMs);
          wEl.classList.toggle('low-time', wMs < 10000);
        }
        if (bEl) {
          bEl.textContent = this._formatClock(bMs);
          bEl.classList.toggle('low-time', bMs < 10000);
        }

        const activeMs = activeColor === 'w' ? wMs : bMs;
        const sec = Math.floor(activeMs / 1000);
        if (activeMs < 10000 && sec !== this.lastTickSecond[activeColor]) {
          this.lastTickSecond[activeColor] = sec;
          sound.playTick();
        }
      }
      this.clockRafId = requestAnimationFrame(tick);
    };
    this.clockRafId = requestAnimationFrame(tick);
  }

  renderEvalBar() {
    const coach = this.chessState?.coach;
    const whiteBar = document.getElementById('eval-bar-white');
    const topText = document.getElementById('eval-text-top');
    const bottomText = document.getElementById('eval-text-bottom');
    if (!whiteBar || !topText || !bottomText) return;

    const winPct = Math.max(4, Math.min(96, Number(coach?.winPctWhite ?? 50)));
    whiteBar.style.height = `${winPct}%`;

    let label = '0.0';
    if (coach?.mateIn !== null && coach?.mateIn !== undefined) {
      label = `M${Math.abs(coach.mateIn)}`;
    } else if (typeof coach?.evalCp === 'number') {
      const pawns = coach.evalCp / 100;
      label = pawns >= 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
    }

    const whiteAhead = (coach?.evalCp ?? 0) >= 0;
    bottomText.textContent = whiteAhead ? label : '';
    topText.textContent = !whiteAhead ? label : '';
    const mobilePill = document.getElementById('eval-mobile-pill');
    if (mobilePill) mobilePill.textContent = label;

    // Subtle check & dramatic checkmate board glow pulse
    const boardFrame = document.querySelector('#arena-view .board-frame');
    if (boardFrame) {
      boardFrame.classList.toggle('has-check', Boolean(this.chessState?.inCheck || this.chessState?.check));
      boardFrame.classList.toggle('has-checkmate', this.chessState?.status === 'CHECKMATE');
    }

    // Track evaluation history per ply using chessState.history (supports live & replay)
    const history = Array.isArray(this.chessState?.history) ? this.chessState.history : [];
    const movesLen = history.length;
    if (movesLen === 0) {
      this._evalHistory = [];
    } else {
      if (!Array.isArray(this._evalHistory)) this._evalHistory = [];
      // Seed from embedded history evals if available
      history.forEach((entry, idx) => {
        const ply = idx + 1;
        const cp = typeof entry?.evalCp === 'number' ? entry.evalCp : typeof entry?.eval === 'number' ? entry.eval : null;
        if (cp !== null && !this._evalHistory.some((e) => e.ply === ply)) {
          this._evalHistory.push({ ply, evalCp: cp });
        }
      });
      if (typeof coach?.evalCp === 'number') {
        const existing = this._evalHistory.find((e) => e.ply === movesLen);
        if (existing) existing.evalCp = coach.evalCp;
        else this._evalHistory.push({ ply: movesLen, evalCp: coach.evalCp });
      }
      this._evalHistory.sort((a, b) => a.ply - b.ply);
    }
    this.renderEvalChart();
  }

  renderEvalChart() {
    const bodyEl = document.getElementById('live-eval-chart-body');
    const accEl = document.getElementById('live-eval-accuracy');
    if (!bodyEl) return;

    const coach = this.chessState?.coach;
    if (accEl) {
      const pct = Number(coach?.playerAccuracyPct || 0);
      accEl.textContent = pct > 0 ? `Prec: ${pct.toFixed(1)}%` : 'Prec: —';
      accEl.classList.toggle('high', pct >= 85);
      accEl.classList.toggle('mid', pct >= 65 && pct < 85);
    }

    const pts = Array.isArray(this._evalHistory) ? this._evalHistory : [];
    if (pts.length === 0) {
      bodyEl.innerHTML = '<div class="eval-chart-empty">Jogue ou abra um replay para traçar a curva.</div>';
      return;
    }

    const w = 260;
    const h = 72;
    const padX = 8;
    const padY = 8;
    const maxPly = Math.max(1, this.chessState?.history?.length || pts[pts.length - 1].ply);
    const activePly = this.replayPly !== null ? this.replayPly : maxPly;

    const clampCp = (cp) => Math.max(-700, Math.min(700, Number(cp || 0)));
    const toX = (ply) => padX + (ply / maxPly) * (w - padX * 2);
    const toY = (cp) => h / 2 - (clampCp(cp) / 700) * (h / 2 - padY);

    const series = [{ ply: 0, evalCp: 0 }, ...pts];
    const polyPts = series.map((p) => `${toX(p.ply).toFixed(1)},${toY(p.evalCp).toFixed(1)}`).join(' ');
    const areaPath = `M ${toX(0).toFixed(1)},${(h / 2).toFixed(1)} L ${series
      .map((p) => `${toX(p.ply).toFixed(1)},${toY(p.evalCp).toFixed(1)}`)
      .join(' L ')} L ${toX(series[series.length - 1].ply).toFixed(1)},${(h / 2).toFixed(1)} Z`;

    const dots = pts
      .map((p) => {
        const cx = toX(p.ply).toFixed(1);
        const cy = toY(p.evalCp).toFixed(1);
        const isCurrent = p.ply === activePly;
        const fill = isCurrent ? '#f4d284' : p.evalCp >= 0 ? '#34d399' : '#fb7185';
        return `<circle class="eval-chart-dot" data-ply="${p.ply}" cx="${cx}" cy="${cy}" r="${isCurrent ? 4.2 : 2.7}" fill="${fill}" stroke="#0b101b" stroke-width="1"><title>Lance ${p.ply}: ${(p.evalCp / 100 >= 0 ? '+' : '')}${(p.evalCp / 100).toFixed(1)}</title></circle>`;
      })
      .join('');

    bodyEl.innerHTML = `
      <svg class="eval-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Curva de avaliação da partida">
        <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="rgba(148,163,184,0.3)" stroke-dasharray="3 3" stroke-width="1" />
        <path d="${areaPath}" fill="rgba(229,184,92,0.16)" />
        <polyline points="${polyPts}" fill="none" stroke="#e5b85c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        ${dots}
      </svg>
      <div class="eval-chart-hint">Clique em um ponto para revisar o lance · Botão direito no tabuleiro desenha setas</div>
    `;

    bodyEl.querySelectorAll('.eval-chart-dot[data-ply]').forEach((dot) => {
      dot.addEventListener('click', () => this.jumpToPly(Number(dot.dataset.ply)));
    });
  }

  renderCoachPanel() {
    const badgeEl = document.getElementById('opening-badge-box');
    if (badgeEl) {
      if (this.sessionType === 'OPENING' && this.openingSession) {
        badgeEl.classList.remove('hidden');
        badgeEl.innerHTML = `
          <span class="opening-eco">${escapeHtml(this.openingSession.opening.eco)}</span>
          <span style="font-weight:700;font-size:13px;flex:1;">${escapeHtml(this.openingSession.opening.name)}</span>
        `;
      } else {
        badgeEl.classList.add('hidden');
      }
    }

    const card = document.getElementById('coach-hud-card');
    if (!card) return;

    if (this.sessionType === 'OPENING' && this.openingSession) {
      card.innerHTML = `
        <div class="coach-header">
          <span style="font-weight:800;font-size:14px;color:var(--neon-cyan);">📖 Treinador de Aberturas</span>
          <span class="move-badge ${this.openingSession.inTheory ? 'badge-BEST' : 'badge-MISTAKE'}">
            ${this.openingSession.inTheory ? 'Na Teoria' : 'Fora da Linha'}
          </span>
        </div>
        <div class="coach-explanation">${escapeHtml(this.openingSession.feedback)}</div>
      `;
      return;
    }

    if ((this.sessionType === 'PUZZLE' || this.sessionType === 'PUZZLE_RUSH') && this.puzzleState) {
      const p = this.puzzleState.puzzle;
      const isRush = this.sessionType === 'PUZZLE_RUSH';
      card.innerHTML = `
        <div class="coach-header">
          <span style="font-weight:800;font-size:14px;color:var(--neon-purple);">${isRush ? '⚡ Puzzle Rush' : '🧩 Puzzle Tático'}</span>
          <span class="elo-badge">${escapeHtml(p.theme)} · ${p.rating}</span>
        </div>
        <div class="coach-explanation">${escapeHtml(this.puzzleState.feedback)}</div>
      `;
      return;
    }

    const coach = this.chessState?.coach;
    if (!coach?.enabled) {
      card.innerHTML = `
        <div class="coach-header">
          <span style="font-weight:800;font-size:14px;color:var(--text-secondary);">🧠 Coach IA</span>
          <span style="font-size:11px;color:var(--text-muted);">Desativado</span>
        </div>
        <div style="font-size:12px;color:var(--text-muted);">Ative o Coach na barra superior do tabuleiro para análise em tempo real.</div>
      `;
      return;
    }

    const fb = coach.lastMoveFeedback;
    const meta = fb ? CLASSIFICATION_META[fb.classification] || { symbol: '', label: fb.classification } : null;

    card.innerHTML = `
      <div class="coach-header">
        <span style="font-weight:800;font-size:14px;color:var(--neon-cyan);">🧠 Coach IA em Tempo Real</span>
        <div class="coach-metrics">
          <span style="color:var(--emerald);">Prec: ${Number(coach.playerAccuracyPct || 0).toFixed(1)}%</span>
          <span style="color:var(--text-secondary);">ACPL: ${Number(coach.playerAcpl || 0).toFixed(0)}</span>
        </div>
      </div>
      ${
        fb
          ? `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span class="move-badge badge-${escapeHtml(fb.classification)} ${
              fb.classification === 'BRILLIANT' ? 'anim-badge-brilliant' : ''
            }">
            ${meta.symbol} ${escapeHtml(meta.label)}
          </span>
          ${
            fb.bestMove?.san
              ? `<span style="font-size:11px;font-family:var(--font-mono);color:var(--text-secondary);">Melhor: <strong style="color:var(--emerald);">${escapeHtml(
                  fb.bestMove.san
                )}</strong></span>`
              : ''
          }
        </div>
        <div class="coach-explanation">${escapeHtml(fb.explanation)}</div>
      `
          : `<div class="coach-explanation">Faça seu lance para receber análise instantânea de Win% e táticas.</div>`
      }
    `;
  }

  renderMoveList() {
    const container = document.getElementById('moves-list-scroll');
    if (!container || !this.chessState) return;

    const history = this.chessState.history || [];
    const activePly = this.replayPly !== null ? this.replayPly : history.length;

    let html = '';
    for (let i = 0; i < history.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const wMove = history[i];
      const bMove = history[i + 1];

      html += `
        <div class="move-row">
          <div class="move-num">${moveNum}.</div>
          <div class="move-cell ${activePly === i + 1 ? 'active' : ''}" data-ply="${i + 1}">
            <span>${escapeHtml(wMove.san)}</span>
          </div>
          ${
            bMove
              ? `<div class="move-cell ${activePly === i + 2 ? 'active' : ''}" data-ply="${i + 2}">
                   <span>${escapeHtml(bMove.san)}</span>
                 </div>`
              : `<div></div>`
          }
        </div>
      `;
    }

    container.innerHTML = html || `<div style="font-size:12px;color:var(--text-muted);text-align:center;padding:12px;">Aguardando primeiro lance...</div>`;
    container.querySelectorAll('[data-ply]').forEach((cell) => {
      cell.addEventListener('click', () => this.jumpToPly(Number(cell.dataset.ply)));
    });

    if (this.replayPly === null) {
      container.scrollTop = container.scrollHeight;
    }
  }

  jumpToPly(ply) {
    if (!this.chessState) return;
    const history = this.chessState.history || [];
    if (ply === null || ply >= history.length) {
      this.replayPly = null;
      this.applyChessState(this.chessState, { playSound: false });
      return;
    }

    const clamped = Math.max(0, ply);
    this.replayPly = clamped;
    const entry = clamped === 0 ? null : history[clamped - 1];
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    this.board.setInteractive(false);
    this.board.setState({
      fen: entry?.fen || startFen,
      legalMoves: {},
      lastMove: null,
      inCheck: false,
      checkedKingSquare: null,
      arrows: [],
    });
    this.renderMoveList();
    this.renderEvalChart();
  }

  stepPly(delta) {
    if (!this.chessState) return;
    const history = this.chessState.history || [];
    const current = this.replayPly === null ? history.length : this.replayPly;
    this.jumpToPly(current + delta);
  }

  copyPgn() {
    if (!this.chessState) return;
    if (this.replayGame?.pgn) {
      navigator.clipboard?.writeText(this.replayGame.pgn).then(() => showToast('PGN copiado!', 'success'));
      return;
    }
    const history = this.chessState.history || [];
    const pgn = history
      .map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m.san}` : m.san))
      .join(' ');
    navigator.clipboard?.writeText(pgn).then(() => showToast('Lances SAN copiados!', 'success'));
  }

  copyFen() {
    if (!this.chessState) return;
    const history = this.chessState.history || [];
    const fen =
      this.replayPly === null
        ? this.chessState.fen
        : this.replayPly === 0
          ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
          : history[this.replayPly - 1]?.fen || this.chessState.fen;
    if (!fen) return;
    navigator.clipboard?.writeText(fen).then(
      () => showToast('FEN copiado!', 'success'),
      () => showToast(fen, 'info')
    );
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__royalChessApp = new RoyalChessApp();
});
