/**
 * Royal Sinuca 3D — Controlador principal (física, mira, câmeras, IA e Hub).
 */

import { AI_PROFILES, PHYSICS } from '/pool/engine/constants.js';
import { applyCueStrike, areBallsMoving, predictShot, stepPhysics } from '/pool/engine/physics.js';
import {
  POOL_MODES,
  createMatchState,
  getLegalTargetIds,
  getLowestBallId,
  getRemainingGroupCount,
  isValidBallPlacement,
  placeCueBall,
  resolveShot,
} from '/pool/engine/rules.js';
import { chooseAiShot } from '/pool/engine/ai.js';
import { poolAudio } from './audio.js';
import { PoolScene3D } from './scene3d.js';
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

const CAMERA_ORDER = ['aim', 'overhead', 'cinematic', 'orbit'];
const CAMERA_LABELS = {
  aim: 'Mira',
  overhead: 'Aérea',
  cinematic: 'Cinemática',
  orbit: 'Livre',
};

const els = {
  mount: document.getElementById('canvas-mount'),
  hudModeLabel: document.getElementById('hud-mode-label'),
  btnCamera: document.getElementById('btn-camera'),
  camLabel: document.getElementById('cam-label'),
  feltSelect: document.getElementById('felt-theme-select'),
  btnAudio: document.getElementById('btn-audio'),
  audioOn: document.getElementById('audio-icon-on'),
  audioOff: document.getElementById('audio-icon-off'),
  btnHudToggle: document.getElementById('btn-hud-toggle'),

  scoreStrip: document.getElementById('score-strip'),
  p0Slot: document.getElementById('p0-slot'),
  p1Slot: document.getElementById('p1-slot'),
  p0Name: document.getElementById('p0-name'),
  p1Name: document.getElementById('p1-name'),
  p0Group: document.getElementById('p0-group'),
  p1Group: document.getElementById('p1-group'),
  p0Count: document.getElementById('p0-count'),
  p1Count: document.getElementById('p1-count'),
  turnMsg: document.getElementById('turn-message'),
  toast: document.getElementById('status-toast'),

  dockWrapper: document.getElementById('dock-wrapper'),
  btnDockCollapse: document.getElementById('btn-dock-collapse'),
  dockHandleLabel: document.getElementById('dock-handle-label'),
  dockChevron: document.getElementById('dock-chevron'),
  btnSpinOpen: document.getElementById('btn-spin-open'),
  miniSpinDot: document.getElementById('mini-spin-dot'),
  spinPopover: document.getElementById('spin-popover'),
  spinPad: document.getElementById('spin-pad'),
  spinDot: document.getElementById('spin-dot'),
  spinReadout: document.getElementById('spin-readout'),
  btnSpinReset: document.getElementById('btn-spin-reset'),

  powerSlider: document.getElementById('power-slider'),
  powerValue: document.getElementById('power-value'),
  btnStrike: document.getElementById('btn-strike'),
  btnMenu: document.getElementById('btn-menu'),

  setupOverlay: document.getElementById('setup-overlay'),
  vsField: document.getElementById('vs-field'),
  diffField: document.getElementById('diff-field'),
  onlineField: document.getElementById('online-field'),
  onlinePlayerName: document.getElementById('online-player-name'),
  onlineJoinCode: document.getElementById('online-join-code'),
  onlineStatusNote: document.getElementById('online-status-note'),
  btnJoinOnline: document.getElementById('btn-join-online'),
  btnWatchOnline: document.getElementById('btn-watch-online'),
  btnRoomInvite: document.getElementById('btn-room-invite'),
  roomBadgeCode: document.getElementById('room-badge-code'),
  btnStart: document.getElementById('btn-start'),

  victoryOverlay: document.getElementById('victory-overlay'),
  victoryTitle: document.getElementById('victory-title'),
  victoryReason: document.getElementById('victory-reason'),
  vPotted: document.getElementById('v-potted'),
  vStreak: document.getElementById('v-streak'),
  vShots: document.getElementById('v-shots'),
  vFouls: document.getElementById('v-fouls'),
  btnRematch: document.getElementById('btn-rematch'),
  btnChangeMode: document.getElementById('btn-change-mode'),
};

const setupConfig = {
  mode: 'eight',
  vs: 'ai',
  difficulty: 'casual',
  bestOf: 3,
};

let scene3d = null;
let state = createMatchState(setupConfig);
let gameActive = false;
let preferredCamera = 'aim';
let aimAngle = 0;
let power01 = 0.65;
let spinX = 0;
let spinY = 0;

let shotSummary = null;
let aiTimer = null;
let toastTimer = null;
let frameId = 0;
let lastTime = performance.now();
let elapsed = 0;
let physAcc = 0;

let spaceCharging = false;
let spaceChargeDir = 1;
let pointerDown = false;
let pointerStartX = 0;
let pointerStartY = 0;
let dragMoved = false;
let bihCandidate = { x: -0.635, z: 0, valid: true };

// Real-time online room state
const online = {
  active: false,
  code: null,
  token: null,
  playerIndex: -1, // 0, 1, or -1 (spectator)
  spectator: false,
  room: null,
  es: null,
  pendingServerState: null,
  lastAimSentAt: 0,
  lastShotId: 0,
};

function isLocalPlayersTurn() {
  if (!gameActive) return false;
  if (online.active) {
    if (online.spectator || online.room?.status !== 'playing') return false;
    return state.turn === online.playerIndex;
  }
  return !state.players[state.turn]?.isBot;
}

function sendAimPreviewThrottled() {
  if (!online.active || !isLocalPlayersTurn() || state.phase !== 'aim') return;
  const now = performance.now();
  if (now - online.lastAimSentAt < 110) return;
  online.lastAimSentAt = now;
  fetch(`/pool/api/rooms/${encodeURIComponent(online.code)}/aim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: online.token,
      angle: aimAngle,
      power: power01,
      spinX,
      spinY,
    }),
  }).catch(() => {});
}

function disconnectOnlineRoom(clearSaved = false) {
  if (online.es) {
    try {
      online.es.close();
    } catch {
      // ignore
    }
    online.es = null;
  }
  online.active = false;
  online.code = null;
  online.token = null;
  online.playerIndex = -1;
  online.spectator = false;
  online.room = null;
  online.pendingServerState = null;
  online.lastShotId = 0;
  els.btnRoomInvite?.classList.add('hidden');
  unmountRoomSocialDock();
  if (clearSaved) clearRoomSession('pool');
}

const keys = {};

function showToast(text, duration = 2600) {
  els.toast.textContent = text;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, duration);
}

function groupLabel(group, mode, remCount) {
  if (mode === 'practice') return 'Livre';
  if (mode === 'nine') return `Alvo #${remCount ?? '-'}`;
  if (!group) return 'Aberta';
  if (remCount === 0) return 'Bola 8';
  return group === 'solids' ? 'Lisas (1–7)' : 'Listradas (9–15)';
}

function renderHud() {
  const modeInfo = POOL_MODES[state.mode] || POOL_MODES.eight;
  if (online.active && online.room) {
    const s = online.room.series;
    const seriesTxt = online.room.bestOf > 1 ? ` · Série ${s.p0}×${s.p1} (Md${online.room.bestOf})` : '';
    const specTxt = online.spectator ? ' · Espectador' : '';
    els.hudModeLabel.textContent = `${modeInfo.name}${seriesTxt}${specTxt}`;
  } else {
    els.hudModeLabel.textContent = modeInfo.name;
  }
  els.p0Name.textContent = state.players[0].name;
  els.p1Name.textContent = state.players[1].name;

  if (state.mode === 'nine') {
    const low = getLowestBallId(state.balls);
    els.p0Group.textContent = state.turn === 0 ? `Alvo #${low ?? '-'}` : 'Aguardando';
    els.p1Group.textContent = state.turn === 1 ? `Alvo #${low ?? '-'}` : 'Aguardando';
    els.p0Count.textContent = String(state.players[0].potted);
    els.p1Count.textContent = String(state.players[1].potted);
  } else if (state.mode === 'practice') {
    els.p0Group.textContent = `Seq: ${state.runStreak}`;
    els.p1Group.textContent = `Rec: ${state.bestRun}`;
    els.p0Count.textContent = String(state.players[0].potted);
    els.p1Count.textContent = '∞';
  } else {
    const r0 = state.players[0].group ? getRemainingGroupCount(state.balls, state.players[0].group) : null;
    const r1 = state.players[1].group ? getRemainingGroupCount(state.balls, state.players[1].group) : null;
    els.p0Group.textContent = groupLabel(state.players[0].group, state.mode, r0);
    els.p1Group.textContent = groupLabel(state.players[1].group, state.mode, r1);
    els.p0Count.textContent = String(state.players[0].potted);
    els.p1Count.textContent = String(state.players[1].potted);
  }

  els.p0Slot.classList.toggle('active', state.turn === 0);
  els.p1Slot.classList.toggle('active', state.turn === 1);
  if (online.active && online.room?.status === 'waiting') {
    els.turnMsg.textContent = `Sala ${online.code} · Aguardando amigo...`;
  } else if (state.phase === 'rolling') {
    els.turnMsg.textContent = 'Bolas em movimento…';
  } else if (state.phase === 'ball_in_hand') {
    els.turnMsg.textContent = `Bola na mão · ${state.players[state.turn].name}`;
  } else if (state.isBreakShot) {
    els.turnMsg.textContent = `Saída · ${state.players[state.turn].name}`;
  } else {
    els.turnMsg.textContent = `Vez de ${state.players[state.turn].name}`;
  }

  const humanCanShoot = isLocalPlayersTurn() && state.phase === 'aim';
  els.btnStrike.disabled = !humanCanShoot;
  els.powerSlider.disabled = !humanCanShoot;
}

function updatePowerUi(val01) {
  power01 = Math.max(0.08, Math.min(1, val01));
  const pct = Math.round(power01 * 100);
  els.powerSlider.value = String(pct);
  els.powerValue.textContent = `${pct}%`;
}

function updateSpinUi() {
  const px = 50 + spinX * 38;
  const py = 50 - spinY * 38;
  els.spinDot.style.left = `${px}%`;
  els.spinDot.style.top = `${py}%`;
  els.miniSpinDot.style.left = `${50 + spinX * 32}%`;
  els.miniSpinDot.style.top = `${50 - spinY * 32}%`;

  let label = 'Centro';
  if (Math.abs(spinY) > 0.25 && Math.abs(spinX) <= 0.25) label = spinY > 0 ? 'Follow (cima)' : 'Draw (puxada)';
  else if (Math.abs(spinX) > 0.25) label = spinX > 0 ? 'Efeito Dir.' : 'Efeito Esq.';
  els.spinReadout.textContent = `${label} · ${Math.round(spinX * 100)} / ${Math.round(spinY * 100)}`;
}

function beginMatch(cfg = setupConfig) {
  disconnectOnlineRoom(true);
  clearTimeout(aiTimer);
  aiTimer = null;
  state = createMatchState({
    mode: cfg.mode,
    vs: cfg.vs,
    difficulty: cfg.difficulty,
  });
  gameActive = true;
  aimAngle = 0;
  spinX = 0;
  spinY = 0;
  updatePowerUi(0.75);
  updateSpinUi();
  shotSummary = null;

  if (scene3d) {
    scene3d.clearPocketAnimations();
    scene3d.cameraMode = preferredCamera;
    scene3d.syncBalls(state.balls, 0.016);
  }

  els.setupOverlay.classList.add('hidden');
  els.victoryOverlay.classList.add('hidden');
  els.scoreStrip.classList.remove('hidden');
  els.dockWrapper.classList.remove('hidden');
  els.spinPopover.classList.add('hidden');
  els.camLabel.textContent = CAMERA_LABELS[preferredCamera];

  renderHud();
  showToast(state.lastMessage, 2600);
}

function showVictoryFromState() {
  if (state.winner === null || state.winner === undefined) return;
  const winnerName = state.players[state.winner]?.name || 'Jogador';
  if (online.active && online.room) {
    const s = online.room.series;
    const seriesDone = s.p0 >= s.target || s.p1 >= s.target;
    els.victoryTitle.textContent = seriesDone
      ? `${winnerName} venceu a série (${s.p0}×${s.p1})!`
      : `${winnerName} venceu o Frame #${s.frame}!`;
    els.victoryReason.textContent = `${state.winReason || state.lastMessage} · Placar da série: ${state.players[0].name} ${s.p0} × ${s.p1} ${state.players[1].name}`;
    els.btnRematch.textContent = online.spectator
      ? 'Aguardando jogadores...'
      : seriesDone
        ? 'Nova Série com Amigo'
        : 'Próximo Frame';
    els.btnRematch.disabled = online.spectator;
  } else {
    els.victoryTitle.textContent = `${winnerName} venceu!`;
    els.victoryReason.textContent = state.winReason || state.lastMessage;
    els.btnRematch.textContent = 'Revanche';
    els.btnRematch.disabled = false;
  }
  const myIdx = online.active && online.playerIndex >= 0 ? online.playerIndex : 0;
  els.vPotted.textContent = String(state.players[myIdx]?.potted || 0);
  els.vStreak.textContent = String(state.bestRun);
  els.vShots.textContent = String(state.shotNumber);
  els.vFouls.textContent = String(state.fouls);
  els.victoryOverlay.classList.remove('hidden');

  if (!online.spectator) {
    reportArenaEvent(state.winner === myIdx);
  }
}

function applyAuthoritativeRoomState(room, { announce = false } = {}) {
  if (!room || !room.state) return;
  online.room = room;
  state = structuredClone(room.state);
  gameActive = true;

  if (scene3d) {
    scene3d.clearPocketAnimations();
    scene3d.cameraMode = preferredCamera;
    scene3d.syncBalls(state.balls, 0.016);
  }

  els.setupOverlay.classList.add('hidden');
  els.scoreStrip.classList.remove('hidden');
  els.dockWrapper.classList.toggle('hidden', online.spectator);
  els.btnRoomInvite?.classList.remove('hidden');
  if (els.roomBadgeCode) els.roomBadgeCode.textContent = `Sala ${online.code} · QR`;

  if (room.status === 'finished' || state.phase === 'gameover') {
    showVictoryFromState();
  } else {
    els.victoryOverlay.classList.add('hidden');
  }

  if (state.phase === 'ball_in_hand' && isLocalPlayersTurn()) {
    const cue = state.balls.find((b) => b.id === 0);
    bihCandidate = {
      x: cue ? cue.x : -0.635,
      z: cue ? cue.z : 0,
      valid: cue ? isValidBallPlacement(state, cue.x, cue.z) : true,
    };
  }

  renderHud();
  if (announce && state.lastMessage) {
    showToast(state.lastMessage, 2600);
  }
}

function connectOnlineRoomStream({ code, token, playerIndex, spectator, initialRoom, playerName }) {
  disconnectOnlineRoom(false);
  online.active = true;
  online.code = code;
  online.token = token || null;
  online.playerIndex = spectator ? -1 : playerIndex;
  online.spectator = Boolean(spectator);

  if (!spectator && token) {
    saveRoomSession('pool', { code, token, playerIndex, playerName });
  }

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('sala', code);
  if (spectator) nextUrl.searchParams.set('watch', '1');
  else nextUrl.searchParams.delete('watch');
  window.history.replaceState({}, '', nextUrl.toString());

  if (initialRoom) {
    applyAuthoritativeRoomState(initialRoom, { announce: true });
  }

  mountRoomSocialDock({
    roomKey: `pool:${code.toLowerCase()}`,
    gameTitle: 'Royal Sinuca 3D',
    gamePath: '/pool/',
    roomCode: code,
    playerName,
    isSpectator: spectator,
  });

  const esUrl = `/pool/api/rooms/${encodeURIComponent(code)}/events?token=${encodeURIComponent(token || '')}&spectator=${spectator ? '1' : '0'}`;
  const es = new EventSource(esUrl);
  online.es = es;

  es.addEventListener('state', (e) => {
    try {
      const payload = JSON.parse(e.data);
      if (!payload?.room) return;
      if (state.phase === 'rolling') {
        online.pendingServerState = payload.room;
        return;
      }
      applyAuthoritativeRoomState(payload.room, { announce: true });
    } catch {
      // ignore
    }
  });

  es.addEventListener('presence', (e) => {
    try {
      const payload = JSON.parse(e.data);
      if (payload?.room) {
        online.room = payload.room;
        renderHud();
      }
    } catch {
      // ignore
    }
  });

  es.addEventListener('aim', (e) => {
    try {
      const payload = JSON.parse(e.data);
      if (!payload?.aim) return;
      if (!online.spectator && payload.playerIndex === online.playerIndex) return;
      if (state.phase !== 'rolling') {
        aimAngle = Number(payload.aim.angle) || 0;
        power01 = Number(payload.aim.power) || 0.65;
      }
    } catch {
      // ignore
    }
  });

  es.addEventListener('shot', (e) => {
    try {
      const payload = JSON.parse(e.data);
      if (!payload?.shot || !payload?.room) return;
      if (payload.shot.shotId <= online.lastShotId) return;
      online.lastShotId = payload.shot.shotId;
      online.pendingServerState = payload.room;

      // Replay exact deterministic shot on local 3D canvas
      state.balls = payload.shot.startBalls.map((b) => ({ ...b }));
      if (scene3d) scene3d.syncBalls(state.balls, 0.016);
      aimAngle = payload.shot.angle;
      fireShotLocal(payload.shot.angle, payload.shot.power, payload.shot.spinX, payload.shot.spinY);
    } catch {
      // ignore
    }
  });
}

async function createOnlinePoolRoom() {
  const playerName = (els.onlinePlayerName?.value || '').trim() || (await resolveBestPlayerName('Jogador 1'));
  if (els.onlineStatusNote) els.onlineStatusNote.textContent = 'Criando sala de Sinuca 3D...';
  try {
    const res = await fetch('/pool/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hostName: playerName,
        mode: setupConfig.mode === 'nine' ? 'nine' : 'eight',
        bestOf: setupConfig.bestOf,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Falha ao criar sala.');
    connectOnlineRoomStream({
      code: data.code,
      token: data.token,
      playerIndex: data.playerIndex,
      spectator: false,
      initialRoom: data.room,
      playerName,
    });
    openShareRoomModal({
      gameTitle: 'Royal Sinuca 3D',
      gamePath: '/pool/',
      roomCode: data.code,
      subtitle: 'Envie o link ou QR Code para seu amigo entrar na mesa ao vivo.',
    });
  } catch (err) {
    if (els.onlineStatusNote) els.onlineStatusNote.textContent = String(err.message || err);
  }
}

async function joinOnlinePoolRoom(codeInput, { spectator = false, savedToken = '' } = {}) {
  const code = String(codeInput || els.onlineJoinCode?.value || '').trim().toUpperCase();
  if (!code) {
    if (els.onlineStatusNote) els.onlineStatusNote.textContent = 'Informe o código da sala (ex: POOL-1234).';
    return;
  }
  const playerName = (els.onlinePlayerName?.value || '').trim() || (await resolveBestPlayerName('Jogador 2'));
  if (spectator) {
    connectOnlineRoomStream({
      code,
      token: '',
      playerIndex: -1,
      spectator: true,
      initialRoom: null,
      playerName,
    });
    showToast(`Assistindo sala ${code} ao vivo!`, 2400);
    return;
  }

  if (els.onlineStatusNote) els.onlineStatusNote.textContent = `Conectando à sala ${code}...`;
  try {
    const res = await fetch(`/pool/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName, token: savedToken }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      if (res.status === 409) {
        // Room full -> offer spectator seamlessly
        connectOnlineRoomStream({
          code,
          token: '',
          playerIndex: -1,
          spectator: true,
          initialRoom: null,
          playerName,
        });
        showToast('Sala lotada — conectado como Espectador ao vivo!', 3000);
        return;
      }
      throw new Error(data.error || 'Não foi possível entrar na sala.');
    }
    connectOnlineRoomStream({
      code: data.code,
      token: data.token,
      playerIndex: data.playerIndex,
      spectator: false,
      initialRoom: data.room,
      playerName,
    });
  } catch (err) {
    if (els.onlineStatusNote) els.onlineStatusNote.textContent = String(err.message || err);
    showToast(String(err.message || 'Erro ao conectar à sala.'), 2800);
  }
}

function fireShotLocal(angleRad, shotPower01, sX = 0, sY = 0) {
  const cue = state.balls.find((b) => b.id === 0 && !b.pocketed);
  if (!cue) return;

  poolAudio.unlock();
  applyCueStrike(cue, angleRad, shotPower01, sX, sY);
  poolAudio.playCueStrike(shotPower01);
  if (scene3d) scene3d.fireCueStrikeVisual(cue, angleRad, shotPower01);

  shotSummary = {
    firstHitId: null,
    pocketedIds: [],
    railHits: 0,
    lowestAtStart: state.mode === 'nine' ? getLowestBallId(state.balls) : null,
  };
  state.phase = 'rolling';
  els.spinPopover.classList.add('hidden');
  renderHud();
}

function fireShot(angleRad, shotPower01, sX = 0, sY = 0) {
  const cue = state.balls.find((b) => b.id === 0 && !b.pocketed);
  if (!cue || state.phase !== 'aim') return;

  if (online.active) {
    if (!isLocalPlayersTurn()) return;
    els.btnStrike.disabled = true;
    fetch(`/pool/api/rooms/${encodeURIComponent(online.code)}/shot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: online.token,
        angle: angleRad,
        power: shotPower01,
        spinX: sX,
        spinY: sY,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (!data.ok) {
          showToast(data.error || 'Erro ao tacar.', 2400);
          renderHud();
        }
      })
      .catch(() => {
        showToast('Falha de rede ao enviar tacada.', 2400);
        renderHud();
      });
    return;
  }

  fireShotLocal(angleRad, shotPower01, sX, sY);
}

function reportArenaEvent(won) {
  fetch('/api/arena/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'POOL_GAME_END',
      value: {
        won,
        mode: POOL_MODES[state.mode]?.name || 'Bola 8',
        potted: state.players[0].potted,
        bestRun: state.bestRun,
      },
    }),
  }).catch(() => {});
}

function handleShotFinished() {
  if (online.active) {
    shotSummary = null;
    spinX = 0;
    spinY = 0;
    updateSpinUi();
    if (online.pendingServerState) {
      const nextRoom = online.pendingServerState;
      online.pendingServerState = null;
      applyAuthoritativeRoomState(nextRoom, { announce: true });
    } else {
      state.phase = 'aim';
      renderHud();
    }
    return;
  }

  const result = resolveShot(state, shotSummary || { firstHitId: null, pocketedIds: [], railHits: 0 });
  shotSummary = null;
  spinX = 0;
  spinY = 0;
  updateSpinUi();

  if (result.foul) {
    poolAudio.playFoul();
    showToast(result.reason || state.lastMessage, 3200);
  } else if (result.gameOver) {
    poolAudio.playWin();
  } else {
    showToast(state.lastMessage, 2200);
  }

  renderHud();

  if (result.gameOver) {
    showVictoryFromState();
    return;
  }

  if (state.phase === 'ball_in_hand' && !state.players[state.turn].isBot) {
    const cue = state.balls.find((b) => b.id === 0);
    bihCandidate = {
      x: cue ? cue.x : -0.635,
      z: cue ? cue.z : 0,
      valid: cue ? isValidBallPlacement(state, cue.x, cue.z) : true,
    };
    showToast('Bola na mão! Clique na mesa para posicionar a branca.', 3400);
  }

  scheduleAiIfNeeded();
}

function scheduleAiIfNeeded() {
  clearTimeout(aiTimer);
  if (!gameActive || state.phase === 'gameover') return;
  if (!state.players[state.turn].isBot) return;

  if (state.phase === 'ball_in_hand') {
    aiTimer = setTimeout(() => {
      const spots = [
        [-0.635, 0], [-0.45, -0.18], [-0.45, 0.18], [0, 0], [-0.7, 0.25], [-0.7, -0.25],
      ];
      for (const [sx, sz] of spots) {
        if (placeCueBall(state, sx, sz)) break;
      }
      renderHud();
      scheduleAiIfNeeded();
    }, 650);
    return;
  }

  if (state.phase !== 'aim') return;
  const profile = AI_PROFILES[state.difficulty] || AI_PROFILES.casual;
  const shot = chooseAiShot(state);
  aimAngle = shot.angle;
  updatePowerUi(shot.power);

  aiTimer = setTimeout(() => {
    if (!gameActive || state.phase !== 'aim' || !state.players[state.turn].isBot) return;
    fireShot(shot.angle, shot.power, shot.spinX, shot.spinY);
  }, profile.thinkMs);
}

function syncSetupVisibility() {
  const isPractice = setupConfig.mode === 'practice';
  const isOnline = !isPractice && setupConfig.vs === 'online';
  els.vsField.classList.toggle('hidden', isPractice);
  els.diffField.classList.toggle('hidden', isPractice || setupConfig.vs !== 'ai');
  els.onlineField?.classList.toggle('hidden', !isOnline);
  els.btnStart.textContent = isOnline ? 'Criar Sala Online com Amigos' : 'Jogar Agora';
}

function bindUi() {
  // Seleção no overlay inicial
  document.querySelectorAll('#mode-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mode-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.mode = btn.dataset.mode;
      syncSetupVisibility();
    });
  });

  document.querySelectorAll('#vs-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#vs-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.vs = btn.dataset.vs;
      syncSetupVisibility();
    });
  });

  document.querySelectorAll('#diff-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#diff-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.difficulty = btn.dataset.diff;
    });
  });

  document.querySelectorAll('#series-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#series-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.bestOf = Number(btn.dataset.bestof) || 3;
    });
  });

  els.btnJoinOnline?.addEventListener('click', () => {
    poolAudio.unlock();
    joinOnlinePoolRoom(els.onlineJoinCode?.value, { spectator: false });
  });

  els.btnWatchOnline?.addEventListener('click', () => {
    poolAudio.unlock();
    joinOnlinePoolRoom(els.onlineJoinCode?.value, { spectator: true });
  });

  els.btnRoomInvite?.addEventListener('click', () => {
    if (!online.code) return;
    openShareRoomModal({
      gameTitle: 'Royal Sinuca 3D',
      gamePath: '/pool/',
      roomCode: online.code,
    });
  });

  els.btnStart.addEventListener('click', () => {
    poolAudio.unlock();
    if (setupConfig.mode !== 'practice' && setupConfig.vs === 'online') {
      createOnlinePoolRoom();
      return;
    }
    beginMatch(setupConfig);
  });

  els.btnRematch.addEventListener('click', async () => {
    if (online.active) {
      if (online.spectator) return;
      els.btnRematch.disabled = true;
      els.btnRematch.textContent = 'Aguardando amigo...';
      try {
        await fetch(`/pool/api/rooms/${encodeURIComponent(online.code)}/rematch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: online.token }),
        });
      } catch {
        els.btnRematch.disabled = false;
      }
      return;
    }
    beginMatch(setupConfig);
  });

  els.btnChangeMode.addEventListener('click', () => {
    disconnectOnlineRoom(true);
    els.victoryOverlay.classList.add('hidden');
    els.setupOverlay.classList.remove('hidden');
    els.scoreStrip.classList.add('hidden');
    els.dockWrapper.classList.add('hidden');
    gameActive = false;
    if (scene3d) scene3d.cameraMode = 'title';
  });

  els.btnMenu.addEventListener('click', () => {
    disconnectOnlineRoom(true);
    clearTimeout(aiTimer);
    els.setupOverlay.classList.remove('hidden');
    els.spinPopover.classList.add('hidden');
    gameActive = false;
    if (scene3d) scene3d.cameraMode = 'title';
  });

  // Câmera
  const cycleCamera = () => {
    const idx = CAMERA_ORDER.indexOf(preferredCamera);
    preferredCamera = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    els.camLabel.textContent = CAMERA_LABELS[preferredCamera];
    if (scene3d && gameActive) scene3d.cameraMode = preferredCamera;
    showToast(`Câmera: ${CAMERA_LABELS[preferredCamera]}`, 1200);
  };
  els.btnCamera.addEventListener('click', cycleCamera);

  // Feltro
  els.feltSelect.addEventListener('change', () => {
    if (scene3d) scene3d.setFeltTheme(els.feltSelect.value);
  });

  // Áudio
  els.btnAudio.addEventListener('click', () => {
    poolAudio.unlock();
    const muted = poolAudio.toggleMute();
    els.audioOn.classList.toggle('hidden', muted);
    els.audioOff.classList.toggle('hidden', !muted);
  });

  // Modo Cinema (H)
  const toggleHud = () => {
    document.body.classList.toggle('hud-hidden');
  };
  els.btnHudToggle.addEventListener('click', toggleHud);

  // Colapsar Dock inferior
  els.btnDockCollapse.addEventListener('click', () => {
    const collapsed = els.dockWrapper.classList.toggle('collapsed');
    els.btnDockCollapse.setAttribute('aria-expanded', String(!collapsed));
    els.dockHandleLabel.textContent = collapsed ? 'Mostrar controles' : 'Ocultar controles';
    els.dockChevron.style.transform = collapsed ? 'rotate(180deg)' : '';
    if (collapsed) els.spinPopover.classList.add('hidden');
  });

  // Efeito (Spin) popover
  els.btnSpinOpen.addEventListener('click', () => {
    els.spinPopover.classList.toggle('hidden');
  });
  els.btnSpinReset.addEventListener('click', () => {
    spinX = 0;
    spinY = 0;
    updateSpinUi();
  });

  let spinDragging = false;
  const setSpinFromEvent = (e) => {
    const rect = els.spinPad.getBoundingClientRect();
    let nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    let ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const len = Math.hypot(nx, ny);
    if (len > 0.92) {
      nx = (nx / len) * 0.92;
      ny = (ny / len) * 0.92;
    }
    spinX = nx;
    spinY = ny;
    updateSpinUi();
  };
  els.spinPad.addEventListener('pointerdown', (e) => {
    spinDragging = true;
    els.spinPad.setPointerCapture(e.pointerId);
    setSpinFromEvent(e);
  });
  els.spinPad.addEventListener('pointermove', (e) => {
    if (spinDragging) setSpinFromEvent(e);
  });
  els.spinPad.addEventListener('pointerup', () => { spinDragging = false; });

  // Força & Tacar
  els.powerSlider.addEventListener('input', () => {
    updatePowerUi(Number(els.powerSlider.value) / 100);
    sendAimPreviewThrottled();
  });
  els.btnStrike.addEventListener('click', () => {
    if (!isLocalPlayersTurn() || state.phase !== 'aim') return;
    fireShot(aimAngle, power01, spinX, spinY);
  });

  // Ponteiro no canvas 3D: mira, órbita e bola na mão
  const dom = scene3d.renderer.domElement;
  dom.addEventListener('pointerdown', (e) => {
    poolAudio.unlock();
    pointerDown = true;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
    dragMoved = false;
    dom.setPointerCapture(e.pointerId);
  });

  dom.addEventListener('pointermove', (e) => {
    if (!gameActive) return;

    if (state.phase === 'ball_in_hand' && isLocalPlayersTurn()) {
      const hit = scene3d.raycastTable(e.clientX, e.clientY);
      if (hit) {
        bihCandidate = {
          x: hit.x,
          z: hit.z,
          valid: isValidBallPlacement(state, hit.x, hit.z),
        };
      }
      return;
    }

    if (!pointerDown) return;
    const dx = e.clientX - pointerStartX;
    const dy = e.clientY - pointerStartY;
    if (Math.hypot(dx, dy) > 3) dragMoved = true;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;

    if (preferredCamera === 'orbit') {
      scene3d.orbitYaw += dx * 0.0065;
      scene3d.orbitPitch = Math.max(0.18, Math.min(1.25, scene3d.orbitPitch + dy * 0.005));
    } else if (state.phase === 'aim' && isLocalPlayersTurn()) {
      const sens = e.shiftKey ? 0.0018 : 0.0046;
      aimAngle += dx * sens;
      sendAimPreviewThrottled();
    }
  });

  dom.addEventListener('pointerup', (e) => {
    if (gameActive && state.phase === 'ball_in_hand' && isLocalPlayersTurn() && !dragMoved) {
      const hit = scene3d.raycastTable(e.clientX, e.clientY);
      if (hit && isValidBallPlacement(state, hit.x, hit.z)) {
        if (online.active) {
          fetch(`/pool/api/rooms/${encodeURIComponent(online.code)}/ball-in-hand`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: online.token, x: hit.x, z: hit.z }),
          }).catch(() => {});
        } else {
          placeCueBall(state, hit.x, hit.z);
          showToast('Bola branca posicionada — mire e taque!', 1600);
          renderHud();
        }
      } else {
        showToast('Posição inválida! Escolha uma área livre da mesa.', 1600);
      }
    }
    pointerDown = false;
  });

  dom.addEventListener('wheel', (e) => {
    if (preferredCamera === 'orbit' && scene3d) {
      scene3d.orbitDist = Math.max(1.8, Math.min(4.8, scene3d.orbitDist + e.deltaY * 0.002));
    }
  }, { passive: true });

  // Teclado
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    keys[e.code] = true;
    if (e.code === 'KeyC') cycleCamera();
    else if (e.code === 'KeyH') toggleHud();
    else if (e.code === 'Escape') els.spinPopover.classList.add('hidden');
    else if (e.code === 'Space' && isLocalPlayersTurn() && state.phase === 'aim') {
      e.preventDefault();
      if (!spaceCharging) {
        spaceCharging = true;
        spaceChargeDir = 1;
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Space' && spaceCharging) {
      spaceCharging = false;
      if (isLocalPlayersTurn() && state.phase === 'aim') {
        fireShot(aimAngle, power01, spinX, spinY);
      }
    }
  });
}

function afterDraw(cb) {
  const gl = scene3d.renderer.getContext();
  if (!gl || !gl.fenceSync) {
    frameId = window.setTimeout(cb, 80);
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (status === gl.UNSIGNALED) {
      frameId = window.setTimeout(poll, 5);
    } else {
      gl.deleteSync(sync);
      frameId = window.setTimeout(cb, 80);
    }
  };
  frameId = window.setTimeout(poll, 5);
}

function tick() {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  elapsed += dt;

  // Ajuste de mira/força pelo teclado
  if (isLocalPlayersTurn() && state.phase === 'aim') {
    const fine = keys.ShiftLeft || keys.ShiftRight ? 0.35 : 1.0;
    let movedAim = false;
    if (keys.ArrowLeft || keys.KeyA) { aimAngle -= 1.25 * fine * dt; movedAim = true; }
    if (keys.ArrowRight || keys.KeyD) { aimAngle += 1.25 * fine * dt; movedAim = true; }
    if (keys.ArrowUp || keys.KeyW) { updatePowerUi(power01 + 0.55 * dt); movedAim = true; }
    if (keys.ArrowDown || keys.KeyS) { updatePowerUi(power01 - 0.55 * dt); movedAim = true; }
    if (movedAim) sendAimPreviewThrottled();

    if (spaceCharging) {
      let next = power01 + spaceChargeDir * 0.92 * dt;
      if (next >= 1) {
        next = 1;
        spaceChargeDir = -1;
      } else if (next <= 0.12) {
        next = 0.12;
        spaceChargeDir = 1;
      }
      updatePowerUi(next);
    }
  }

  // Avança física em fixed timestep (determinístico!)
  if (state.phase === 'rolling') {
    physAcc = Math.min(0.1, physAcc + dt);
    while (physAcc >= PHYSICS.fixedDt) {
      const events = stepPhysics(state.balls, PHYSICS.fixedDt);
      for (const ev of events) {
        if (ev.type === 'ball_hit') {
          if (shotSummary && shotSummary.firstHitId === null) {
            if (ev.ballA === 0) shotSummary.firstHitId = ev.ballB;
            else if (ev.ballB === 0) shotSummary.firstHitId = ev.ballA;
          }
          poolAudio.playBallHit(ev.speed);
        } else if (ev.type === 'rail_hit') {
          if (shotSummary) shotSummary.railHits += 1;
          poolAudio.playRailHit(ev.speed);
        } else if (ev.type === 'pocket') {
          if (shotSummary && !shotSummary.pocketedIds.includes(ev.ballId)) {
            shotSummary.pocketedIds.push(ev.ballId);
          }
          scene3d.triggerPocketAnimation(ev.ballId, ev.x, ev.z);
          poolAudio.playPocketDrop();
        }
      }
      physAcc -= PHYSICS.fixedDt;
    }

    if (!areBallsMoving(state.balls)) {
      handleShotFinished();
    }
  }

  // Atualiza cena 3D
  const cueBall = state.balls.find((b) => b.id === 0);
  scene3d.syncBalls(state.balls, dt);

  const showCueAndGuide = gameActive && state.phase === 'aim' && cueBall && !cueBall.pocketed;
  const localTurn = isLocalPlayersTurn();
  const chargeVisual = spaceCharging || localTurn ? (power01 - 0.1) * 0.85 : power01 * 0.45;
  scene3d.updateCue(cueBall, aimAngle, showCueAndGuide ? Math.max(0, chargeVisual) : 0, showCueAndGuide, dt);

  if (showCueAndGuide && localTurn) {
    const pred = predictShot(state.balls, aimAngle, 0);
    const legal = getLegalTargetIds(state);
    scene3d.updateAimGuide(pred, legal, true);
  } else {
    scene3d.updateAimGuide(null, null, false);
  }

  scene3d.updateBallInHandRing(
    gameActive && state.phase === 'ball_in_hand' && localTurn,
    bihCandidate.x,
    bihCandidate.z,
    bihCandidate.valid
  );

  scene3d.updateCamera(cueBall, aimAngle, state.phase === 'rolling', dt, elapsed);
  scene3d.render();

  if (scene3d.isSoftwareGl) afterDraw(tick);
  else frameId = requestAnimationFrame(tick);
}

async function init() {
  try {
    scene3d = new PoolScene3D(els.mount);
    scene3d.cameraMode = 'title';
    scene3d.syncBalls(state.balls, 0.016);
    bindUi();
    updatePowerUi(0.65);
    updateSpinUi();
    window.__POOL_READY__ = true;
    tick();

    const defaultName = await resolveBestPlayerName('Jogador 1');
    if (els.onlinePlayerName && !els.onlinePlayerName.value) {
      els.onlinePlayerName.value = defaultName;
    }

    // Auto-join from URL (?sala=POOL-XXXX / &watch=1 / ?create=1) or auto-reconnect session
    const urlParams = readRoomParamsFromUrl();
    const saved = loadRoomSession('pool');
    if (urlParams.code) {
      const savedMatches = saved && saved.code === urlParams.code && !urlParams.watch;
      joinOnlinePoolRoom(urlParams.code, {
        spectator: urlParams.watch,
        savedToken: savedMatches ? saved.token : '',
      });
    } else if (urlParams.create) {
      setupConfig.vs = 'online';
      document.querySelectorAll('#vs-selector .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.vs === 'online'));
      syncSetupVisibility();
    } else if (saved?.code && saved?.token) {
      joinOnlinePoolRoom(saved.code, { spectator: false, savedToken: saved.token });
    }
  } catch (err) {
    els.mount.innerHTML = `<div style="display:flex;height:100%;align-items:center;justify-content:center;color:#f6f3ec;padding:24px;text-align:center;">Não foi possível iniciar o WebGL 3D neste dispositivo (${String(err?.message || err)}).</div>`;
  }
}

init();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(frameId);
  clearTimeout(frameId);
  clearTimeout(aiTimer);
  if (scene3d) scene3d.dispose();
});
