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
  els.hudModeLabel.textContent = modeInfo.name;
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
  if (state.phase === 'rolling') {
    els.turnMsg.textContent = 'Bolas em movimento…';
  } else if (state.phase === 'ball_in_hand') {
    els.turnMsg.textContent = `Bola na mão · ${state.players[state.turn].name}`;
  } else if (state.isBreakShot) {
    els.turnMsg.textContent = 'Saída da partida';
  } else {
    els.turnMsg.textContent = `Vez de ${state.players[state.turn].name}`;
  }

  const humanCanShoot = gameActive && state.phase === 'aim' && !state.players[state.turn].isBot;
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

function fireShot(angleRad, shotPower01, sX = 0, sY = 0) {
  const cue = state.balls.find((b) => b.id === 0 && !b.pocketed);
  if (!cue || state.phase !== 'aim') return;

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
    const p0Won = state.winner === 0;
    els.victoryTitle.textContent = `${state.players[state.winner].name} venceu!`;
    els.victoryReason.textContent = state.winReason || state.lastMessage;
    els.vPotted.textContent = String(state.players[0].potted);
    els.vStreak.textContent = String(state.bestRun);
    els.vShots.textContent = String(state.shotNumber);
    els.vFouls.textContent = String(state.fouls);
    els.victoryOverlay.classList.remove('hidden');
    reportArenaEvent(p0Won);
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

function bindUi() {
  // Seleção no overlay inicial
  document.querySelectorAll('#mode-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mode-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.mode = btn.dataset.mode;
      const isPractice = setupConfig.mode === 'practice';
      els.vsField.classList.toggle('hidden', isPractice);
      els.diffField.classList.toggle('hidden', isPractice || setupConfig.vs !== 'ai');
    });
  });

  document.querySelectorAll('#vs-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#vs-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.vs = btn.dataset.vs;
      els.diffField.classList.toggle('hidden', setupConfig.mode === 'practice' || setupConfig.vs !== 'ai');
    });
  });

  document.querySelectorAll('#diff-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#diff-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.difficulty = btn.dataset.diff;
    });
  });

  els.btnStart.addEventListener('click', () => {
    poolAudio.unlock();
    beginMatch(setupConfig);
  });

  els.btnRematch.addEventListener('click', () => beginMatch(setupConfig));
  els.btnChangeMode.addEventListener('click', () => {
    els.victoryOverlay.classList.add('hidden');
    els.setupOverlay.classList.remove('hidden');
    els.scoreStrip.classList.add('hidden');
    els.dockWrapper.classList.add('hidden');
    gameActive = false;
    if (scene3d) scene3d.cameraMode = 'title';
  });

  els.btnMenu.addEventListener('click', () => {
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
  });
  els.btnStrike.addEventListener('click', () => {
    if (!gameActive || state.phase !== 'aim' || state.players[state.turn].isBot) return;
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

    if (state.phase === 'ball_in_hand' && !state.players[state.turn].isBot) {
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
    } else if (state.phase === 'aim' && !state.players[state.turn].isBot) {
      const sens = e.shiftKey ? 0.0018 : 0.0046;
      aimAngle += dx * sens;
    }
  });

  dom.addEventListener('pointerup', (e) => {
    if (gameActive && state.phase === 'ball_in_hand' && !state.players[state.turn].isBot && !dragMoved) {
      const hit = scene3d.raycastTable(e.clientX, e.clientY);
      if (hit && placeCueBall(state, hit.x, hit.z)) {
        showToast('Bola branca posicionada — mire e taque!', 1600);
        renderHud();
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
    keys[e.code] = true;
    if (e.code === 'KeyC') cycleCamera();
    else if (e.code === 'KeyH') toggleHud();
    else if (e.code === 'Escape') els.spinPopover.classList.add('hidden');
    else if (e.code === 'Space' && gameActive && state.phase === 'aim' && !state.players[state.turn].isBot) {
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
      if (gameActive && state.phase === 'aim' && !state.players[state.turn].isBot) {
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
  if (gameActive && state.phase === 'aim' && !state.players[state.turn].isBot) {
    const fine = keys.ShiftLeft || keys.ShiftRight ? 0.35 : 1.0;
    if (keys.ArrowLeft || keys.KeyA) aimAngle -= 1.25 * fine * dt;
    if (keys.ArrowRight || keys.KeyD) aimAngle += 1.25 * fine * dt;
    if (keys.ArrowUp || keys.KeyW) updatePowerUi(power01 + 0.55 * dt);
    if (keys.ArrowDown || keys.KeyS) updatePowerUi(power01 - 0.55 * dt);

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
  const chargeVisual = spaceCharging || !state.players[state.turn].isBot ? (power01 - 0.1) * 0.85 : power01 * 0.5;
  scene3d.updateCue(cueBall, aimAngle, showCueAndGuide ? Math.max(0, chargeVisual) : 0, showCueAndGuide, dt);

  if (showCueAndGuide && !state.players[state.turn].isBot) {
    const pred = predictShot(state.balls, aimAngle, 0);
    const legal = getLegalTargetIds(state);
    scene3d.updateAimGuide(pred, legal, true);
  } else {
    scene3d.updateAimGuide(null, null, false);
  }

  scene3d.updateBallInHandRing(
    gameActive && state.phase === 'ball_in_hand' && !state.players[state.turn].isBot,
    bihCandidate.x,
    bihCandidate.z,
    bihCandidate.valid
  );

  scene3d.updateCamera(cueBall, aimAngle, state.phase === 'rolling', dt, elapsed);
  scene3d.render();

  if (scene3d.isSoftwareGl) afterDraw(tick);
  else frameId = requestAnimationFrame(tick);
}

function init() {
  try {
    scene3d = new PoolScene3D(els.mount);
    scene3d.cameraMode = 'title';
    scene3d.syncBalls(state.balls, 0.016);
    bindUi();
    updatePowerUi(0.65);
    updateSpinUi();
    window.__POOL_READY__ = true;
    tick();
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
