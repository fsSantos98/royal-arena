/**
 * Royal Chess Arena — Main Application Controller (Esports Arena UI)
 */

import { api, createSseStream } from './api.js';
import { ChessBoardView } from './board.js';
import { LobbyController } from './lobby.js';
import { showToast, askPromotion, showGameOverModal, confirmAction, escapeHtml } from './modals.js';
import { sound } from './sound.js';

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
      onOpenReplay: (gameId) => this.openGameReplay(gameId),
      onJoinLanRoom: (roomData) => this.enterLanRoom(roomData),
      onProfileUpdated: (profile) => this.updateTopbarProfile(profile),
    });

    this._initControls();
    this._initThemeAndSound();
    this._initKeyboardShortcuts();
    this.lobby.refreshProfile();
    this.lobby.setTab('duel');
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
    const syncMuteUi = () => {
      if (!muteBtn) return;
      muteBtn.textContent = sound.muted ? '🔇 Mudo' : '🔊 Som';
      muteBtn.classList.toggle('active', !sound.muted);
    };
    syncMuteUi();
    muteBtn?.addEventListener('click', () => {
      sound.toggleMute();
      syncMuteUi();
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

  updateTopbarProfile(profile) {
    if (!profile) return;
    const set = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    set('top-username', profile.username);
    set('top-elo', `${profile.elo_rating} ELO`);
    set('top-coins', `${profile.arena_coins} 🪙`);
    set('top-lvl', `Nv ${profile.level}`);
  }

  switchView(viewName) {
    this.view = viewName;
    document.getElementById('lobby-view')?.classList.toggle('hidden', viewName !== 'lobby');
    document.getElementById('arena-view')?.classList.toggle('hidden', viewName !== 'arena');
  }

  async returnToLobby(tab = null) {
    this._cleanupStreams();
    if (this.sessionType === 'LAN' && this.lanSession) {
      api.leaveRoom(this.lanSession.roomCode, this.lanSession.playerToken).catch(() => {});
      this.lanSession = null;
    }
    this.sessionType = null;
    this.chessState = null;
    this.replayPly = null;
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
  }

  // =========================================================================
  // 1. BOT / COACH / TOURNAMENT GAME
  // =========================================================================
  async startBotGame(opts) {
    try {
      this._cleanupStreams();
      this.gameOverModalShownForId = null;
      let state;
      if (opts.existingGameId && opts.existingState) {
        state = opts.existingState;
      } else {
        const res = await api.startGame(opts);
        state = res.state;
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
          this.chessState.coach = { ...this.chessState.coach, ...coachData };
          this.renderEvalBar();
          this.renderCoachPanel();
          if (coachData.lastMoveFeedback?.arrows) {
            this.board.setArrows(coachData.lastMoveFeedback.arrows);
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
  // 4. MULTIPLAYER LAN
  // =========================================================================
  enterLanRoom(roomData) {
    this._cleanupStreams();
    this.gameOverModalShownForId = null;
    this.sessionType = 'LAN';
    this.replayPly = null;
    this.lanSession = {
      roomCode: roomData.roomCode,
      playerToken: roomData.playerToken,
      playerColor: roomData.playerColor,
    };

    this.switchView('arena');
    this.board.setFlipped(roomData.playerColor === 'b');
    this.applyChessState(roomData.state, { playSound: false });

    const streamUrl = `/api/rooms/${encodeURIComponent(roomData.roomCode)}/stream?token=${encodeURIComponent(roomData.playerToken)}`;
    this.sse = createSseStream(streamUrl, {
      room_state: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: false });
      },
      move: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: true });
      },
      gameover: (data) => {
        const st = data?.state || data;
        if (st?.fen) this.applyChessState(st, { playSound: true });
      },
      rematch: (data) => {
        if (data?.state?.fen) {
          this.gameOverModalShownForId = null;
          this.applyChessState(data.state, { playSound: false });
          showToast('Revanche iniciada!', 'success');
        }
      },
    });

    this._startClockLoop();
    showToast(`Sala LAN ${roomData.roomCode} conectada!`, 'info');
  }

  async requestLanRematch() {
    if (!this.lanSession) return;
    try {
      const res = await api.rematchRoom(this.lanSession.roomCode, this.lanSession.playerToken);
      if (res.accepted && res.state) {
        this.gameOverModalShownForId = null;
        this.applyChessState(res.state, { playSound: false });
        showToast('Revanche aceita!', 'success');
      } else {
        showToast('Pedido de revanche enviado ao oponente.', 'info');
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
      } else if (this.sessionType === 'PUZZLE') {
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
      if (this.sessionType === 'PUZZLE' && this.puzzleState) {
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
    if (this.sessionType !== 'GAME' || !this.chessState || this.chessState.status !== 'ACTIVE') return;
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
    const isPlayerTurn = state.turn === state.playerColor || this.sessionType === 'PUZZLE';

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
      const isWin = state.result.winner === state.playerColor;
      sound.playGameOver(isWin || state.result.winner === 'draw');
      this.lobby.refreshProfile();

      showGameOverModal(state, {
        onRematch:
          this.sessionType === 'GAME'
            ? () =>
                this.startBotGame({
                  mode: state.mode,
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
    const isOpening = this.sessionType === 'OPENING';
    const isPuzzle = this.sessionType === 'PUZZLE';

    show('btn-hint', isGame || isPuzzle);
    show('btn-toggle-coach-arena', isGame);
    show('btn-resign', isGame || isLan);
    show('btn-draw-offer', isGame);
    show('btn-reset-opening', isOpening);
    show('btn-next-puzzle', isPuzzle);
    show('btn-lan-rematch', isLan && this.chessState?.status !== 'ACTIVE');

    const lanBanner = document.getElementById('lan-room-banner');
    if (lanBanner) {
      const showLan = isLan && this.lanSession;
      lanBanner.classList.toggle('hidden', !showLan);
      if (showLan) {
        document.getElementById('lan-banner-code').textContent = this.lanSession.roomCode;
        document.getElementById('lan-banner-status').textContent =
          this.chessState?.status === 'WAITING' ? 'Aguardando oponente entrar...' : 'Conectado em tempo real (SSE)';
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

    el.innerHTML = `
      <div class="player-info">
        <div class="player-avatar">${p.isBot ? '🤖' : color === 'w' ? '♔' : '♚'}</div>
        <div class="player-meta">
          <div class="player-name-line">
            <span>${escapeHtml(p.name)}</span>
            <span class="elo-badge">${p.elo}</span>
          </div>
          <div class="captured-row">
            ${capturedList.map((pc) => `<span>${PIECE_UNICODE[pc.toLowerCase()] || pc}</span>`).join('')}
            ${showDiff ? `<span class="material-diff">+${Math.abs(diff)}</span>` : ''}
          </div>
        </div>
      </div>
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

    if (this.sessionType === 'PUZZLE' && this.puzzleState) {
      const p = this.puzzleState.puzzle;
      card.innerHTML = `
        <div class="coach-header">
          <span style="font-weight:800;font-size:14px;color:var(--neon-purple);">🧩 Puzzle Tático</span>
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
}

window.addEventListener('DOMContentLoaded', () => {
  window.__royalChessApp = new RoyalChessApp();
});
