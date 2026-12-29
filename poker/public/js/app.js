import { api, API_PREFIX } from './api.js';
import { sound } from './sound.js';
import { LobbyController, formatMoney } from './lobby.js';
import { TableRenderer } from './table.js';
import { ModalsController } from './modals.js';
import {
  clearRoomSession,
  loadRoomSession,
  mountRoomSocialDock,
  openShareRoomModal,
  readRoomParamsFromUrl,
  resolveBestPlayerName,
  saveRoomSession,
  unmountRoomSocialDock,
} from '/portal/friends-room-kit.js';

class PokerApp {
  constructor() {
    this.gameState = null;
    this.coachVisible = true;
    this.fastMode = false;
    this.aiTimer = null;
    this.isBusy = false;
    this._lastArenaHandReported = 0;
    this._confettiAnimId = null;
    this._shotClockInterval = null;

    // LAN Multiplayer state
    this.lanSession = null; // { room, playerId, spectator, eventSource }

    // Arena Preferences
    this.feltTheme = localStorage.getItem('royal_gto_felt') || 'emerald';
    this.deckStyle = localStorage.getItem('royal_gto_deck') || '4color';
    this.displayInBB = localStorage.getItem('royal_gto_bb') === 'true';

    this.tableRenderer = new TableRenderer();
    this.tableRenderer.setDisplayInBB(this.displayInBB);

    this.modals = new ModalsController({
      showToast: (msg, type) => this.showToast(msg, type),
    });

    this.lobby = new LobbyController({
      onGameStarted: (gameState, wallet) => this.enterTable(gameState, wallet),
      onResumeSession: (gameState) => this.enterTable(gameState),
      onLanJoined: (room, playerId, gameState, opts) => this.enterLanTable(room, playerId, gameState, opts),
      onLanSpectate: (roomId, roomCode) => this.enterLanSpectator(roomId, roomCode),
      onOpenHistory: () => this.modals.openHistoryModal(),
      onOpenRanges: () => this.modals.openRangesModal(),
      showToast: (msg, type) => this.showToast(msg, type),
    });

    this._applyPreferences();
    this._bindGlobalEvents();
    this._syncSoundIcon();
    this._bootstrap();
  }

  async _bootstrap() {
    await this.lobby.loadWallet();
    const defaultName = await resolveBestPlayerName('Estrategista');
    const hostInput = document.getElementById('lan-host-name');
    const joinInput = document.getElementById('lan-join-name');
    if (hostInput && (!hostInput.value || hostInput.value === 'Host')) hostInput.value = defaultName;
    if (joinInput && (!joinInput.value || joinInput.value === 'Jogador')) joinInput.value = defaultName;

    document.getElementById('btn-watch-by-code')?.addEventListener('click', () => {
      const code = (document.getElementById('lan-join-code')?.value || '').trim().toUpperCase();
      if (!code) return this.showToast('Informe o código da sala para assistir.', 'error');
      this.enterLanSpectator(code, code);
    });

    document.getElementById('lan-room-badge')?.addEventListener('click', () => {
      if (!this.lanSession?.room?.code) return;
      openShareRoomModal({
        gameTitle: 'Royal Poker GTO',
        gamePath: '/poker/',
        roomCode: this.lanSession.room.code,
      });
    });

    const urlParams = readRoomParamsFromUrl();
    const saved = loadRoomSession('poker');
    if (urlParams.code) {
      if (urlParams.watch) {
        this.enterLanSpectator(urlParams.code, urlParams.code);
        return;
      }
      const savedMatches = saved && saved.code === urlParams.code;
      await this.lobby._handleJoinRoom(urlParams.code, savedMatches ? saved.playerId : '');
      if (this.lanSession) return;
    } else if (urlParams.create) {
      this.showLobby();
      document.querySelector('[data-tab="lan"]')?.click();
      return;
    } else if (saved?.code && saved?.playerId) {
      try {
        const res = await api.joinRoom(saved.code, { playerId: saved.playerId });
        if (res?.room && res?.gameState) {
          this.enterLanTable(res.room, res.playerId, res.gameState);
          return;
        }
      } catch {
        clearRoomSession('poker');
      }
    }

    try {
      const res = await api.getGameState();
      if (res.gameState) {
        this.enterTable(res.gameState);
      } else {
        this.showLobby();
      }
    } catch {
      this.showLobby();
    }
  }

  _applyPreferences() {
    document.body.dataset.felt = this.feltTheme;
    document.body.dataset.deck = this.deckStyle;

    const feltSel = document.getElementById('select-felt-theme');
    const deckSel = document.getElementById('select-deck-style');
    const bbBtn = document.getElementById('btn-bb-toggle');
    const bbLabel = document.getElementById('bb-toggle-label');

    if (feltSel) feltSel.value = this.feltTheme;
    if (deckSel) deckSel.value = this.deckStyle;
    if (bbBtn) bbBtn.classList.toggle('active', this.displayInBB);
    if (bbLabel) bbLabel.textContent = this.displayInBB ? 'BB' : '$';
  }

  _bindGlobalEvents() {
    // Felt Theme
    document.getElementById('select-felt-theme')?.addEventListener('change', (e) => {
      this.feltTheme = e.target.value;
      localStorage.setItem('royal_gto_felt', this.feltTheme);
      this._applyPreferences();
    });

    // Deck Style
    document.getElementById('select-deck-style')?.addEventListener('change', (e) => {
      this.deckStyle = e.target.value;
      localStorage.setItem('royal_gto_deck', this.deckStyle);
      this._applyPreferences();
    });

    // $ <-> BB Toggle
    document.getElementById('btn-bb-toggle')?.addEventListener('click', () => {
      this.displayInBB = !this.displayInBB;
      localStorage.setItem('royal_gto_bb', String(this.displayInBB));
      this.tableRenderer.setDisplayInBB(this.displayInBB);
      this._applyPreferences();
      if (this.gameState) {
        this._renderCurrentTable();
      }
    });

    // Focus Mode (Tela Cheia)
    const toggleFocus = (force) => {
      const next = typeof force === 'boolean' ? force : !document.body.classList.contains('focus-mode');
      document.body.classList.toggle('focus-mode', next);
      document.getElementById('btn-focus-mode')?.classList.toggle('active', next);
    };
    document.getElementById('btn-focus-mode')?.addEventListener('click', () => toggleFocus());
    document.getElementById('btn-focus-exit')?.addEventListener('click', () => toggleFocus(false));

    // Music toggle (Synthwave / Lo-Fi)
    document.getElementById('btn-music')?.addEventListener('click', () => {
      const enabled = sound.toggleMusic();
      this._syncMusicIcon();
      this.showToast(enabled ? 'Música Synthwave / Lo-Fi ligada!' : 'Música desligada.', 'info');
    });

    // Sound toggle
    document.getElementById('btn-sound').addEventListener('click', () => {
      sound.toggleMute();
      this._syncSoundIcon();
    });

    // Speed toggle
    const speedBtn = document.getElementById('btn-speed');
    speedBtn.addEventListener('click', () => {
      this.fastMode = !this.fastMode;
      document.getElementById('speed-label').textContent = this.fastMode ? '2x' : '1x';
      speedBtn.classList.toggle('active', this.fastMode);
    });

    // Run It Twice toggle on table
    document.getElementById('btn-rit-toggle')?.addEventListener('click', async () => {
      if (!this.gameState || this.lanSession) return;
      try {
        const nextVal = !this.gameState.runItTwice;
        const res = await api.setRunItTwice(nextVal);
        if (res.gameState) this._updateState(res.gameState);
        this.showToast(`Run It Twice ${res.runItTwice ? 'ativado' : 'desativado'}!`, 'info');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // Coach HUD toggle
    const coachBtn = document.getElementById('btn-coach-toggle');
    coachBtn.addEventListener('click', () => {
      this.coachVisible = !this.coachVisible;
      coachBtn.classList.toggle('active', this.coachVisible);
      if (this.gameState) {
        this._renderCurrentTable();
      }
    });

    document.getElementById('btn-close-coach').addEventListener('click', () => {
      this.coachVisible = false;
      coachBtn.classList.remove('active');
      document.getElementById('coach-hud').hidden = true;
    });

    // Open GTO Ranges from Coach HUD
    document.getElementById('btn-open-ranges-hud')?.addEventListener('click', () => {
      const human = this.gameState?.players?.find((p) => p.isHuman);
      this.modals.openRangesModal(human?.position || 'BTN');
    });

    // Reset Session Coach Grades
    document.getElementById('btn-reset-session-grades')?.addEventListener('click', () => {
      this.tableRenderer.resetSessionGrades();
      this.showToast('Distribuição da sessão zerada.', 'info');
    });

    // Open MTT Leaderboard Modal
    document.getElementById('btn-mtt-leaderboard')?.addEventListener('click', () => {
      if (this.gameState) {
        this.modals.openMttModal(this.gameState);
      }
    });

    // Rabbit Hunt
    document.getElementById('btn-rabbit-hunt')?.addEventListener('click', async () => {
      try {
        const res = await api.rabbitHunt();
        if (this.gameState) {
          this.gameState.rabbitHunt = {
            available: false,
            revealedCards: res.revealedCards || [],
          };
          this._renderCurrentTable();
        }
        sound.playFlip();
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // Next Hand button
    document.getElementById('btn-next-hand').addEventListener('click', () => {
      this.handleNextHand();
    });

    // Cashout / Leave Table
    document.getElementById('btn-cashout').addEventListener('click', () => {
      this.handleCashout();
    });

    // Rebuy Modal
    const rebuyModal = document.getElementById('rebuy-modal');
    document.getElementById('btn-rebuy-open').addEventListener('click', () => {
      rebuyModal.hidden = false;
    });
    document.getElementById('btn-close-rebuy').addEventListener('click', () => {
      rebuyModal.hidden = true;
    });
    document.getElementById('btn-cancel-rebuy').addEventListener('click', () => {
      rebuyModal.hidden = true;
    });
    document.getElementById('btn-confirm-rebuy').addEventListener('click', () => {
      this.handleRebuy();
    });

    // Tournament Over Modal -> Return to Lobby
    document.getElementById('btn-t-over-lobby').addEventListener('click', async () => {
      document.getElementById('tournament-over-modal').hidden = true;
      await this.handleCashout(true);
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (!this.gameState) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      const key = e.key.toLowerCase();
      if (key === 'f') {
        const foldBtn = document.getElementById('btn-fold');
        if (!foldBtn.disabled && !document.getElementById('action-panel').hidden) {
          foldBtn.click();
        }
      } else if (key === 'c') {
        const ccBtn = document.getElementById('btn-check-call');
        if (!ccBtn.disabled && !document.getElementById('action-panel').hidden) {
          ccBtn.click();
        }
      } else if (key === 'r') {
        const raiseBtn = document.getElementById('btn-bet-raise');
        if (!raiseBtn.disabled && !document.getElementById('action-panel').hidden) {
          raiseBtn.click();
        }
      } else if (e.key === ' ' || e.key === 'Enter') {
        const nextPanel = document.getElementById('next-hand-panel');
        if (!nextPanel.hidden) {
          e.preventDefault();
          this.handleNextHand();
        }
      }
    });
  }

  _syncSoundIcon() {
    const el = document.getElementById('sound-icon');
    if (!el) return;
    el.innerHTML = sound.isMuted()
      ? '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M11 5 6 9H2v6h4l5 4V5Z" stroke-linejoin="round"/><path d="m22 9-6 6M16 9l6 6" stroke-linecap="round"/></svg>'
      : '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M11 5 6 9H2v6h4l5 4V5Z" stroke-linejoin="round"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" stroke-linecap="round"/></svg>';
  }

  _syncMusicIcon() {
    const btn = document.getElementById('btn-music');
    const icon = document.getElementById('music-icon');
    const active = sound.isMusicEnabled();
    if (btn) btn.classList.toggle('active', active);
    if (icon) {
      icon.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M9 18V5l12-2v13" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
    }
  }

  showLobby() {
    this._clearAiTimer();
    this._closeLanStream();
    this.gameState = null;

    document.getElementById('lobby-view').hidden = false;
    document.getElementById('table-view').hidden = true;

    document.getElementById('table-top-info').hidden = true;
    document.getElementById('lan-room-badge').hidden = true;
    document.getElementById('btn-rit-toggle').hidden = true;
    document.getElementById('btn-speed').hidden = true;
    document.getElementById('btn-coach-toggle').hidden = true;
    const focusBtn = document.getElementById('btn-focus-mode');
    if (focusBtn) {
      focusBtn.hidden = true;
      focusBtn.classList.remove('active');
    }
    document.body.classList.remove('focus-mode');
    document.getElementById('btn-rebuy-open').hidden = true;
    document.getElementById('btn-cashout').hidden = true;

    this.lobby.loadWallet();
    api.getGameState().then((res) => {
      this.lobby.setActiveSession(res?.gameState || null);
    }).catch(() => {
      this.lobby.hideActiveSession();
    });
  }

  enterTable(gameState, wallet) {
    this._clearAiTimer();
    this._closeLanStream();
    this.gameState = gameState;
    this.coachVisible = Boolean(gameState.coachEnabled);

    if (wallet) {
      this.lobby.renderWallet(wallet);
    }

    document.getElementById('lobby-view').hidden = true;
    document.getElementById('table-view').hidden = false;
    document.getElementById('table-top-info').hidden = false;
    document.getElementById('lan-room-badge').hidden = true;
    document.getElementById('btn-speed').hidden = false;
    document.getElementById('btn-cashout').hidden = false;

    const coachBtn = document.getElementById('btn-coach-toggle');
    coachBtn.hidden = !gameState.coachEnabled;
    coachBtn.classList.toggle('active', this.coachVisible);
    const focusBtn = document.getElementById('btn-focus-mode');
    if (focusBtn) focusBtn.hidden = false;

    this.tableRenderer.resetHandTracking();
    this._updateState(gameState);
  }

  _updateLanBadgeLabel() {
    if (!this.lanSession) return;
    const code = this.lanSession.room?.code || 'SALA';
    const specTxt = this.lanSession.spectator ? ' · Espectador' : '';
    const deadline = this.gameState?.turnDeadlineAt;
    let clockTxt = '';
    if (deadline && ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(this.gameState?.phase)) {
      const secs = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      clockTxt = ` · ⏱ ${secs}s`;
    }
    const lbl = document.getElementById('lan-room-label');
    if (lbl) lbl.textContent = `Sala ${code}${specTxt}${clockTxt} · QR`;
  }

  enterLanSpectator(roomIdOrCode, roomCodeLabel = '') {
    this._clearAiTimer();
    this._closeLanStream();
    this.coachVisible = false;

    const es = new EventSource(`${API_PREFIX}/api/rooms/${encodeURIComponent(roomIdOrCode)}/events?spectator=1`);
    this.lanSession = {
      room: { id: roomIdOrCode, code: roomCodeLabel || roomIdOrCode },
      playerId: '__spectator__',
      spectator: true,
      eventSource: es,
    };

    es.addEventListener('room_update', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.room && this.lanSession) {
          this.lanSession.room = data.room;
          this._updateLanBadgeLabel();
        }
      } catch {
        // ignore
      }
    });
    es.addEventListener('state', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.gameState) {
          this._updateState(data.gameState);
          this._updateLanBadgeLabel();
        }
      } catch {
        // ignore
      }
    });

    document.getElementById('lobby-view').hidden = true;
    document.getElementById('table-view').hidden = false;
    document.getElementById('table-top-info').hidden = false;
    document.getElementById('lan-room-badge').hidden = false;
    document.getElementById('btn-speed').hidden = true;
    document.getElementById('btn-coach-toggle').hidden = true;
    document.getElementById('btn-rit-toggle').hidden = true;
    document.getElementById('btn-cashout').hidden = false;
    this._updateLanBadgeLabel();
    this._startShotClockTicker();

    const code = roomCodeLabel || roomIdOrCode;
    mountRoomSocialDock({
      roomKey: `poker:${String(code).toLowerCase()}`,
      gameTitle: 'Royal Poker GTO',
      gamePath: '/poker/',
      roomCode: code,
      playerName: document.getElementById('lan-join-name')?.value || 'Espectador',
      isSpectator: true,
    });
    this.showToast(`Assistindo mesa ${code} ao vivo!`, 'info');
  }

  enterLanTable(room, playerId, gameState, { openShare = false } = {}) {
    this._clearAiTimer();
    this._closeLanStream();

    this.gameState = gameState;
    this.coachVisible = false;

    const es = new EventSource(`${API_PREFIX}/api/rooms/${encodeURIComponent(room.id)}/events?playerId=${encodeURIComponent(playerId)}`);
    es.addEventListener('state', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.gameState) {
          this._updateState(data.gameState);
          this._updateLanBadgeLabel();
        }
      } catch {
        // Ignore parse error
      }
    });
    es.addEventListener('room_update', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.room && this.lanSession) {
          this.lanSession.room = data.room;
          this._updateLanBadgeLabel();
        }
      } catch {
        // Ignore parse error
      }
    });
    es.onerror = () => {
      // EventSource automatically retries
    };

    this.lanSession = { room, playerId, spectator: false, eventSource: es };
    saveRoomSession('poker', { code: room.code, roomId: room.id, playerId });

    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('sala', room.code);
    nextUrl.searchParams.delete('watch');
    window.history.replaceState({}, '', nextUrl.toString());

    document.getElementById('lobby-view').hidden = true;
    document.getElementById('table-view').hidden = false;
    document.getElementById('table-top-info').hidden = false;
    const badge = document.getElementById('lan-room-badge');
    badge.hidden = false;
    badge.style.cursor = 'pointer';
    badge.title = 'Clique para copiar link direto ou QR Code';
    this._updateLanBadgeLabel();
    this._startShotClockTicker();

    document.getElementById('btn-speed').hidden = true;
    const focusBtnLan = document.getElementById('btn-focus-mode');
    if (focusBtnLan) focusBtnLan.hidden = false;
    document.getElementById('btn-coach-toggle').hidden = true;
    document.getElementById('btn-rit-toggle').hidden = true;
    document.getElementById('btn-cashout').hidden = false;

    const mySeat = gameState?.players?.find((p) => p.id === playerId);
    mountRoomSocialDock({
      roomKey: `poker:${String(room.code).toLowerCase()}`,
      gameTitle: 'Royal Poker GTO',
      gamePath: '/poker/',
      roomCode: room.code,
      playerName: mySeat?.name || document.getElementById('lan-host-name')?.value || 'Jogador',
      isSpectator: false,
    });

    if (openShare) {
      openShareRoomModal({
        gameTitle: 'Royal Poker GTO',
        gamePath: '/poker/',
        roomCode: room.code,
        subtitle: 'Compartilhe este link ou QR Code para seus amigos sentarem na mesa.',
      });
    }

    this.tableRenderer.resetHandTracking();
    this._updateState(gameState);
  }

  _startShotClockTicker() {
    if (this._shotClockInterval) clearInterval(this._shotClockInterval);
    this._shotClockInterval = setInterval(() => this._updateLanBadgeLabel(), 1000);
  }

  _closeLanStream() {
    if (this._shotClockInterval) {
      clearInterval(this._shotClockInterval);
      this._shotClockInterval = null;
    }
    if (this.lanSession?.eventSource) {
      this.lanSession.eventSource.close();
    }
    this.lanSession = null;
    unmountRoomSocialDock();
  }

  _renderCurrentTable() {
    if (!this.gameState) return;
    this.tableRenderer.render(this.gameState, {
      coachVisible: this.coachVisible,
      lanPlayerId: this.lanSession?.playerId || null,
      onAction: (action, amount) => this.handleHumanAction(action, amount),
    });
  }

  _updateState(newState) {
    this.gameState = newState;
    this._renderCurrentTable();

    if (newState.phase === 'TOURNAMENT_OVER') {
      this._clearAiTimer();
      this._checkCelebrationsAndArenaEvents(newState);
      this._showTournamentOverModal(newState);
      return;
    }

    if (newState.phase === 'SHOWDOWN' || newState.phase === 'HAND_COMPLETE') {
      this._checkCelebrationsAndArenaEvents(newState);
    }

    if (!this.lanSession && (newState.pendingAiTurn || newState.pendingStreetAdvance)) {
      this._scheduleAiStep();
    }
  }

  _emitArenaEvent(event, payload = {}) {
    try {
      fetch('/api/arena/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event, ...payload }),
      }).catch(() => {});
    } catch {
      // Ignore offline/standalone errors
    }
  }

  _checkCelebrationsAndArenaEvents(state) {
    if (!state || !state.handNumber || this._lastArenaHandReported === state.handNumber) return;
    this._lastArenaHandReported = state.handNumber;

    const human = (state.players || []).find((p) => p.isHuman);
    const humanWon = Boolean(human && human.isWinner);
    const bigPotThreshold = (state.bigBlind || 1) * 20;
    const isBigPotWin = humanWon && Number(state.totalPot || 0) >= bigPotThreshold;
    const isTournamentWin =
      state.phase === 'TOURNAMENT_OVER' && state.tournament?.humanFinishPosition === 1;
    const bossDefeated = state.bossRush?.justDefeated;

    if (isBigPotWin || isTournamentWin || bossDefeated) {
      this._launchNeonConfetti();
    }

    if (bossDefeated) {
      const msg = bossDefeated.finalVictory
        ? '👑 LENDÁRIO! Você derrotou todos os 5 Mestres da Torre!'
        : `⚔️ Boss ${bossDefeated.name} derrotado! Avançando para Estágio ${bossDefeated.nextStage}/5: ${bossDefeated.nextName}!`;
      this.showToast(msg, 'success');
      this._emitArenaEvent('BOSS_RUSH_POKER', {
        stage: bossDefeated.stage,
        finalVictory: Boolean(bossDefeated.finalVictory),
      });
    }

    this._emitArenaEvent('POKER_HAND', { mode: state.mode, handNumber: state.handNumber });
    if (state.mode === 'ALL_IN_OR_FOLD') {
      this._emitArenaEvent('POKER_AOF', { handNumber: state.handNumber, won: humanWon });
    }
    if (humanWon) {
      this._emitArenaEvent('POKER_WIN', { mode: state.mode, pot: state.totalPot });
    }
  }

  _launchNeonConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (this._confettiAnimId) {
      cancelAnimationFrame(this._confettiAnimId);
      this._confettiAnimId = null;
    }

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.hidden = false;

    const colors = ['#00f5d4', '#f72585', '#ffd166', '#7209b7', '#4cc9f0', '#06d6a0'];
    const particles = Array.from({ length: 110 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 140,
      vx: (Math.random() - 0.5) * 5,
      vy: 3 + Math.random() * 5.5,
      size: 5 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
    }));

    const startTime = performance.now();
    const duration = 2600;

    const frame = (now) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.rot += p.vRot;
        if (elapsed > duration * 0.65) {
          p.alpha = Math.max(0, 1 - (elapsed - duration * 0.65) / (duration * 0.35));
        }

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }

      if (elapsed < duration) {
        this._confettiAnimId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.hidden = true;
        this._confettiAnimId = null;
      }
    };

    this._confettiAnimId = requestAnimationFrame(frame);
  }

  _scheduleAiStep() {
    this._clearAiTimer();
    const delay = this.fastMode ? 280 : 550;
    this.aiTimer = setTimeout(async () => {
      try {
        const res = await api.aiStep();
        if (res.gameState) {
          this._updateState(res.gameState);
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    }, delay);
  }

  _clearAiTimer() {
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  async handleHumanAction(action, amount) {
    if (this.isBusy) return;
    this.isBusy = true;
    try {
      const res = this.lanSession
        ? await api.roomAction(this.lanSession.room.id, this.lanSession.playerId, action, amount)
        : await api.sendAction(action, amount);
      if (res.coachFeedback) {
        this.tableRenderer.recordCoachFeedback(res.coachFeedback);
        if (res.coachFeedback.grade === 'OPTIMAL') {
          this._emitArenaEvent('POKER_OPTIMAL', { action });
        }
      }
      if (res.gameState) {
        this._updateState(res.gameState);
      }
    } catch (err) {
      this.showToast(err.message, 'error');
    } finally {
      this.isBusy = false;
    }
  }

  async handleNextHand() {
    if (this.isBusy) return;
    this.isBusy = true;
    try {
      const res = this.lanSession
        ? await api.roomNextHand(this.lanSession.room.id, this.lanSession.playerId)
        : await api.nextHand();
      if (res.gameState) {
        this._updateState(res.gameState);
      }
    } catch (err) {
      this.showToast(err.message, 'error');
    } finally {
      this.isBusy = false;
    }
  }

  async handleRebuy() {
    const amount = Number(document.getElementById('rebuy-amount').value);
    if (!amount || amount <= 0) {
      this.showToast('Informe um valor válido para o rebuy.', 'error');
      return;
    }

    try {
      const res = this.lanSession
        ? await api.roomRebuy(this.lanSession.room.id, this.lanSession.playerId, amount)
        : await api.rebuy(amount);
      document.getElementById('rebuy-modal').hidden = true;
      if (res.wallet) this.lobby.renderWallet(res.wallet);
      if (res.gameState) this._updateState(res.gameState);
      this.showToast(`Rebuy de ${formatMoney(amount)} realizado!`, 'success');
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  async handleCashout(silent = false) {
    this._clearAiTimer();
    try {
      if (this.lanSession) {
        const wasSpec = this.lanSession.spectator;
        const { room, playerId } = this.lanSession;
        clearRoomSession('poker');
        if (!wasSpec) {
          await api.leaveRoom(room.id, playerId).catch(() => {});
        }
        this.showLobby();
        return;
      }

      const res = await api.cashout();
      if (res.wallet) this.lobby.renderWallet(res.wallet);
      if (!silent && res.cashedOutAmount > 0) {
        this.showToast(`Cash-out de ${formatMoney(res.cashedOutAmount)} creditado na carteira!`, 'success');
      }
      this.showLobby();
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  _showTournamentOverModal(state) {
    const t = state.tournament || {};
    const pos = t.humanFinishPosition || '-';
    const prize = Number(t.humanPrizeWon || 0);

    document.getElementById('t-over-title').textContent =
      pos === 1 ? '🏆 Campeão do Torneio!' : 'Torneio Finalizado';
    document.getElementById('t-over-rank').textContent = `${pos}º Lugar`;
    document.getElementById('t-over-prize').textContent =
      prize > 0 ? `Prêmio: ${formatMoney(prize)}` : 'Sem premiação desta vez';
    document.getElementById('t-over-desc').textContent =
      prize > 0
        ? 'A premiação foi creditada automaticamente na sua carteira.'
        : 'Continue praticando com o Coach GTO para melhorar seus resultados!';

    document.getElementById('tournament-over-modal').hidden = false;
    this.lobby.loadWallet();
  }

  showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3600);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new PokerApp();
});
