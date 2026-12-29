/**
 * Royal Ludo Arena v2 — Controlador completo (Local, IA, Equipes 2×2, 2 Dados,
 * Prévia de Destino, Auto-Save, Mini-Copa Melhor de 3, Multiplayer LAN via SSE
 * e sincronização de XP/Missões/Conquistas com o Portal Hub).
 */

import {
  COLOR_META,
  OUTER_TRACK,
  HOME_COLUMNS,
  START_INDICES,
  STAR_INDICES,
  POWERUP_TILES,
  getTokenGridPos,
  gridToPercent,
  toAbsTrackIndex,
} from '/ludo/engine/boardCoords.js';

import {
  MODES,
  TEAM_META,
  createGameState,
  getCurrentPlayer,
  rollDice,
  selectDie,
  applyMove,
  scoreCupRound,
} from '/ludo/engine/rules.js';

import {
  chooseAiMove,
  getBotReaction,
} from '/ludo/engine/ai.js';

import { sound } from './sound.js';
import {
  resolveBestPlayerName,
  saveRoomSession,
  loadRoomSession,
  clearRoomSession,
  readRoomParamsFromUrl,
  buildRoomLinks,
  openShareRoomModal,
  mountRoomSocialDock,
  unmountRoomSocialDock,
} from '/portal/friends-room-kit.js';

const STATS_KEY = 'ludo_stats_v1';
const THEME_KEY = 'ludo_theme_v1';
const SAVE_KEY = 'ludo_active_match_v1';
const SPEED_KEY = 'ludo_speed_v1';
const AUTO_MOVE_KEY = 'ludo_automove_v1';

const ICONS = {
  star: '<svg class="cell-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2.4 14.9 8.7 21.8 9.4 16.6 14 18.1 20.8 12 17.3 5.9 20.8 7.4 14 2.2 9.4 9.1 8.7 12 2.4"/></svg>',
  boost: '<svg class="cell-glyph power-boost" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.24"/></svg>',
  shield: '<svg class="cell-glyph power-shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5 4.5 6v5.5c0 4.8 3.2 8.5 7.5 10 4.3-1.5 7.5-5.2 7.5-10V6L12 2.5Z" fill="currentColor" fill-opacity="0.24"/></svg>',
  extra: '<svg class="cell-glyph power-extra" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
  soundOn: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
  soundOff: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
  mood: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" style="flex-shrink:0;"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/></svg>',
};

const CUBE_PIP_SLOTS = {
  1: [5],
  2: [1, 9],
  3: [1, 5, 9],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

function renderDiceFaceHtml(val) {
  const active = CUBE_PIP_SLOTS[val] || CUBE_PIP_SLOTS[6];
  let cells = '';
  for (let i = 1; i <= 9; i++) {
    cells += active.includes(i) ? '<span class="pip"></span>' : '<span></span>';
  }
  return `<div class="dice-face face-${val}">${cells}</div>`;
}

function ensureDiceCube(btn, value = 6) {
  if (!btn) return null;
  let cube = btn.querySelector('.dice-3d-cube');
  if (!cube) {
    btn.classList.add('has-3d');
    const faces = [1, 2, 3, 4, 5, 6].map((v) => renderDiceFaceHtml(v)).join('');
    btn.innerHTML = `<div class="dice-3d-scene"><div class="dice-3d-cube" data-value="${value}">${faces}</div></div>`;
    cube = btn.querySelector('.dice-3d-cube');
  } else {
    cube.dataset.value = String(value);
  }
  return cube;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function vibrate(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    // Unsupported
  }
}

let toastTimer = null;
function showToast(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

// Persistent Stats & Speed
function loadStats() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
    return {
      matches: Number(raw.matches || 0),
      wins: Number(raw.wins || 0),
      captures: Number(raw.captures || 0),
      sixes: Number(raw.sixes || 0),
      cups: Number(raw.cups || 0),
    };
  } catch {
    return { matches: 0, wins: 0, captures: 0, sixes: 0, cups: 0 };
  }
}

function saveStats(stats) {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore
  }
}

function renderLobbyStats(remoteProfile = null) {
  const s = loadStats();
  document.getElementById('stat-matches').textContent = String(Math.max(s.matches, remoteProfile?.ludoMatches || 0));
  document.getElementById('stat-wins').textContent = String(Math.max(s.wins, remoteProfile?.ludoWins || 0));
  document.getElementById('stat-captures').textContent = String(Math.max(s.captures, remoteProfile?.ludoCaptures || 0));
  document.getElementById('stat-cups').textContent = String(Math.max(s.cups, remoteProfile?.ludoCupsWon || 0));
}

// Lobby Config
const config = {
  mode: 'classic',
  playerCount: 4,
  theme: 'obsidian',
  exitOnOneOrSix: false,
  strictBlockade: false,
  twoDice: false,
  cupEnabled: false,
  fastSpeed: false,
  autoMoveSingle: false,
  seats: [
    { color: 'red', type: 'human', name: 'Você', difficulty: 'strategist' },
    { color: 'green', type: 'bot', name: 'Conde Verde', difficulty: 'strategist' },
    { color: 'yellow', type: 'bot', name: 'Duque Ouro', difficulty: 'casual' },
    { color: 'blue', type: 'bot', name: 'Mestre Safira', difficulty: 'ruthless' },
  ],
};

try {
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme && ['obsidian', 'wood', 'cyber'].includes(savedTheme)) config.theme = savedTheme;
  config.fastSpeed = localStorage.getItem(SPEED_KEY) === 'fast';
  config.autoMoveSingle = localStorage.getItem(AUTO_MOVE_KEY) === '1';
} catch {
  // Ignore
}

// Game & Cup & LAN State
let gameState = null;
let cupState = null; // { round: 1, total: 3, standings: {} }
let isAnimating = false;
let botTimer = null;
let autoMoveTimer = null;
let botBubbles = {};
let matchStatsRecorded = false;
const tokenElements = new Map();
const cellElements = new Map();

let lanSession = null; // { code, token, color, isHost, eventSource, shareUrl }

// DOM Elements
const lobbyView = document.getElementById('lobby-view');
const arenaView = document.getElementById('arena-view');
const boardFrame = document.getElementById('board-frame');
const boardStage = document.getElementById('board-stage');
const btnRollDice = document.getElementById('btn-roll-dice');
const btnDie2 = document.getElementById('btn-die-2');
const diceDock = document.getElementById('dice-dock');
const turnNameEl = document.getElementById('turn-name');
const turnPromptEl = document.getElementById('turn-prompt');
const turnModeLabelEl = document.getElementById('turn-mode-label');
const turnDotEl = document.getElementById('turn-dot');
const playersPanel = document.getElementById('players-panel');
const logList = document.getElementById('log-list');
const logCountEl = document.getElementById('log-count');
const victoryModal = document.getElementById('victory-modal');
const themeSelectTop = document.getElementById('theme-select-top');
const cupBar = document.getElementById('cup-bar');
const btnSpeed = document.getElementById('btn-speed');

function speedMs(base) {
  return config.fastSpeed ? Math.round(base * 0.48) : base;
}

function syncSpeedBtn() {
  btnSpeed.textContent = config.fastSpeed ? 'Rápida' : 'Normal';
}

function syncSoundIcon() {
  document.getElementById('icon-sound').innerHTML = sound.muted ? ICONS.soundOff : ICONS.soundOn;
  document.getElementById('label-sound').textContent = sound.muted ? 'Mudo' : 'Som';
  const musicBtn = document.getElementById('btn-music');
  if (musicBtn) {
    const active = sound.musicEnabled && !sound.muted;
    musicBtn.classList.toggle('is-active', active);
    musicBtn.setAttribute('aria-pressed', String(active));
  }
}

function applyTheme(theme) {
  config.theme = theme;
  document.documentElement.setAttribute('data-board-theme', theme);
  themeSelectTop.value = theme;
  document.querySelectorAll('#theme-grid .theme-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === theme);
  });
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

// Auto-save / Resume (apenas local)
function saveActiveMatch() {
  if (lanSession || !gameState || gameState.phase === 'finished') {
    clearSavedMatch();
    return;
  }
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      gameState,
      cupState,
      savedAt: Date.now(),
    }));
  } catch {
    // Ignore quota
  }
}

function clearSavedMatch() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore
  }
}

function checkSavedMatchBanner() {
  const banner = document.getElementById('resume-banner');
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw?.gameState && raw.gameState.phase !== 'finished') {
      const mName = MODES[raw.gameState.mode]?.name || 'Clássico';
      document.getElementById('resume-desc').textContent = `${mName} · Turno ${raw.gameState.turnNumber} · ${raw.gameState.players.length} jogadores`;
      banner.hidden = false;
      return raw;
    }
  } catch {
    // Ignore
  }
  banner.hidden = true;
  return null;
}

function renderSeatsEditor() {
  const container = document.getElementById('seats-list');
  container.innerHTML = '';

  const effectiveCount = config.mode === 'teams' ? 4 : config.playerCount;
  const activeIndices = effectiveCount === 2 ? [0, 2] : effectiveCount === 3 ? [0, 1, 2] : [0, 1, 2, 3];

  config.seats.forEach((seat, idx) => {
    const enabled = activeIndices.includes(idx);
    const meta = COLOR_META[seat.color];
    const row = document.createElement('div');
    row.className = `seat-row${enabled ? '' : ' disabled'}`;

    const dot = document.createElement('div');
    dot.className = 'seat-color-dot';
    dot.style.background = `radial-gradient(circle at 35% 28%, ${meta.bright}, ${meta.hex} 65%, ${meta.dark})`;
    dot.title = meta.name;

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 18;
    input.className = 'seat-name-input';
    input.value = seat.name;
    input.disabled = !enabled;
    input.setAttribute('aria-label', `Nome do jogador ${meta.name}`);
    input.addEventListener('input', () => {
      seat.name = input.value.trim() || meta.name;
    });

    const typeSel = document.createElement('select');
    typeSel.className = 'seat-select';
    typeSel.disabled = !enabled;
    typeSel.innerHTML = '<option value="human">Humano</option><option value="bot">Bot IA</option>';
    typeSel.value = seat.type;

    const diffSel = document.createElement('select');
    diffSel.className = 'seat-select diff-select';
    diffSel.disabled = !enabled || seat.type !== 'bot';
    diffSel.innerHTML =
      '<option value="casual">Casual</option><option value="strategist">Estrategista</option><option value="ruthless">Implacável</option>';
    diffSel.value = seat.difficulty;

    typeSel.addEventListener('change', () => {
      seat.type = typeSel.value;
      diffSel.disabled = !enabled || seat.type !== 'bot';
    });
    diffSel.addEventListener('change', () => {
      seat.difficulty = diffSel.value;
    });

    row.append(dot, input, typeSel, diffSel);
    container.appendChild(row);
  });
}

// Build 15x15 Board DOM
function buildBoardDom() {
  boardStage.innerHTML = '';
  tokenElements.clear();
  cellElements.clear();

  const outerMap = new Map();
  OUTER_TRACK.forEach((coord, idx) => outerMap.set(`${coord.row},${coord.col}`, idx));

  const homeMap = new Map();
  for (const [color, cells] of Object.entries(HOME_COLUMNS)) {
    cells.forEach((coord) => homeMap.set(`${coord.row},${coord.col}`, color));
  }

  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 15; col++) {
      const inTL = row < 6 && col < 6;
      const inTR = row < 6 && col > 8;
      const inBL = row > 8 && col < 6;
      const inBR = row > 8 && col > 8;
      const inCenter = row >= 6 && row <= 8 && col >= 6 && col <= 8;
      if (inTL || inTR || inBL || inBR || inCenter) continue;

      const cell = document.createElement('div');
      cell.className = 'board-cell';
      cell.style.gridRow = String(row + 1);
      cell.style.gridColumn = String(col + 1);

      const key = `${row},${col}`;
      cellElements.set(key, cell);

      if (outerMap.has(key)) {
        const idx = outerMap.get(key);
        if (START_INDICES.has(idx)) {
          const owner = Object.keys(COLOR_META).find((c) => COLOR_META[c].startIndex === idx);
          cell.classList.add(`start-${owner}`, 'safe-cell');
          cell.innerHTML = ICONS.star;
        } else if (STAR_INDICES.has(idx)) {
          cell.classList.add('safe-cell');
          cell.innerHTML = ICONS.star;
        } else if (gameState.powerUpsEnabled && POWERUP_TILES[idx]) {
          const p = POWERUP_TILES[idx];
          cell.title = p.label;
          cell.innerHTML = p.type === 'BOOST_2' ? ICONS.boost : p.type === 'SHIELD' ? ICONS.shield : ICONS.extra;
        }
      } else if (homeMap.has(key)) {
        cell.classList.add(`home-${homeMap.get(key)}`);
      }

      boardStage.appendChild(cell);
    }
  }

  for (const color of ['red', 'green', 'yellow', 'blue']) {
    const yard = document.createElement('div');
    yard.className = `base-yard ${color}`;
    yard.id = `yard-${color}`;
    const inner = document.createElement('div');
    inner.className = 'yard-inner';
    for (let i = 0; i < 4; i++) {
      const slot = document.createElement('div');
      slot.className = 'yard-slot-ring';
      inner.appendChild(slot);
    }
    yard.appendChild(inner);
    boardStage.appendChild(yard);
  }

  const goal = document.createElement('div');
  goal.className = 'center-goal';
  goal.innerHTML = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <polygon points="0,0 50,50 0,100" fill="#e11d48"/>
      <polygon points="0,0 100,0 50,50" fill="#10b981"/>
      <polygon points="100,0 100,100 50,50" fill="#eab308"/>
      <polygon points="0,100 100,100 50,50" fill="#3b82f6"/>
      <circle cx="50" cy="50" r="14" fill="#0d1320" stroke="#f4d284" stroke-width="3"/>
      <polygon points="50,40 53,46.5 60,47.2 54.8,52 56.2,59 50,55.5 43.8,59 45.2,52 40,47.2 47,46.5" fill="#f4d284"/>
    </svg>
  `;
  boardStage.appendChild(goal);

  const tokenLayer = document.createElement('div');
  tokenLayer.className = 'token-layer';
  tokenLayer.id = 'token-layer';
  boardStage.appendChild(tokenLayer);

  for (const token of gameState.tokens) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ludo-token ${token.color}`;
    btn.dataset.tokenId = token.id;
    btn.setAttribute('aria-label', `Peça ${COLOR_META[token.color].name} ${token.slot + 1}`);
    btn.innerHTML = '<span class="token-body"><span class="token-gem"></span></span><span class="token-badge" hidden></span>';
    btn.addEventListener('click', () => onTokenClick(token.id));
    btn.addEventListener('pointerenter', () => showPathPreview(token.id));
    btn.addEventListener('pointerleave', clearPathPreview);
    btn.addEventListener('focus', () => showPathPreview(token.id));
    btn.addEventListener('blur', clearPathPreview);
    tokenLayer.appendChild(btn);
    tokenElements.set(token.id, btn);
  }
}

// Prévia da trilha e da casa de destino
function clearPathPreview() {
  for (const cell of cellElements.values()) {
    cell.classList.remove('preview-trail', 'preview-target', 'is-capture', 'is-safe');
  }
}

function showPathPreview(tokenId) {
  clearPathPreview();
  if (!gameState || isAnimating || gameState.phase !== 'move') return;
  const move = gameState.legalMoves.find((m) => m.tokenId === tokenId);
  if (!move) return;

  const startRel = move.exitsBase ? 0 : move.fromRel + 1;
  for (let r = startRel; r <= move.toRel; r++) {
    if (r >= 56) continue;
    const pos = getTokenGridPos(move.color, r, 0);
    const cell = cellElements.get(`${pos.row},${pos.col}`);
    if (!cell) continue;
    if (r === move.toRel) {
      cell.classList.add('preview-target');
      if (move.captures?.length > 0) cell.classList.add('is-capture');
      else if (move.landsSafe || move.powerUp) cell.classList.add('is-safe');
    } else {
      cell.classList.add('preview-trail');
    }
  }
}

function spawnFxRing(pos, colorHex = '#f4d284') {
  const layer = document.getElementById('token-layer');
  if (!layer) return;
  const pct = gridToPercent(pos);
  const ring = document.createElement('div');
  ring.className = 'fx-ring';
  ring.style.left = `${pct.x}%`;
  ring.style.top = `${pct.y}%`;
  ring.style.borderColor = colorHex;
  layer.appendChild(ring);
  setTimeout(() => ring.remove(), 540);
}

function spawnSparkBurst(pos, colorHex = '#f4d284', count = 14) {
  const layer = document.getElementById('token-layer');
  if (!layer) return;
  const pct = gridToPercent(pos);
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 28 + Math.random() * 44;
    const spark = document.createElement('div');
    spark.className = 'fx-spark';
    spark.style.left = `${pct.x}%`;
    spark.style.top = `${pct.y}%`;
    spark.style.background = i % 3 === 0 ? '#ffffff' : colorHex;
    spark.style.color = colorHex;
    spark.style.setProperty('--dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
    spark.style.setProperty('--dy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
    layer.appendChild(spark);
    setTimeout(() => spark.remove(), 600);
  }
}

function triggerBoardShake() {
  boardFrame.classList.remove('shake');
  void boardFrame.offsetWidth;
  boardFrame.classList.add('shake');
  setTimeout(() => boardFrame.classList.remove('shake'), 360);
}

function isLocalHumanTurn() {
  const active = getCurrentPlayer(gameState);
  if (!active || active.type !== 'human') return false;
  if (lanSession) {
    if (lanSession.isSpectator) return false;
    return active.color === lanSession.color;
  }
  return true;
}

function syncTokensPosition(highlightSelectable = true) {
  if (!gameState) return;
  const canSelect = highlightSelectable && gameState.phase === 'move' && isLocalHumanTurn();
  const selectableSet = new Set(canSelect ? gameState.legalMoves.map((m) => m.tokenId) : []);

  const groups = new Map();
  for (const token of gameState.tokens) {
    const pos = getTokenGridPos(token.color, token.relPos, token.slot);
    const key = `${pos.row.toFixed(2)},${pos.col.toFixed(2)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ token, pos });
  }

  for (const items of groups.values()) {
    const count = items.length;
    items.forEach(({ token, pos }, idx) => {
      const el = tokenElements.get(token.id);
      if (!el) return;
      const pct = gridToPercent(pos);
      const offsetSpread = count > 1 && token.relPos >= 0 && token.relPos < 56
        ? (idx - (count - 1) / 2) * 1.45
        : 0;
      const scale = count > 1 && token.relPos >= 0 && token.relPos < 56 ? 0.84 : 1;

      el.style.left = `${pct.x + offsetSpread}%`;
      el.style.top = `${pct.y}%`;
      el.classList.toggle('shielded', Boolean(token.shielded));
      el.classList.toggle('selectable', selectableSet.has(token.id));
      el.style.transform = selectableSet.has(token.id)
        ? 'translate(-50%, -50%)'
        : `translate(-50%, -50%) scale(${scale})`;

      const badge = el.querySelector('.token-badge');
      if (badge) {
        if (count > 1 && idx === count - 1 && token.relPos >= 0 && token.relPos < 56) {
          badge.hidden = false;
          badge.textContent = `x${count}`;
        } else {
          badge.hidden = true;
        }
      }
    });
  }
}

function showBotBubble(color, text) {
  if (!text) return;
  botBubbles[color] = { text, expires: Date.now() + 3400 };
  renderPlayersPanel();
  setTimeout(() => {
    if (botBubbles[color] && Date.now() >= botBubbles[color].expires - 40) {
      delete botBubbles[color];
      renderPlayersPanel();
    }
  }, 3500);
}

function renderCupBar() {
  if (!cupState) {
    cupBar.hidden = true;
    return;
  }
  cupBar.hidden = false;
  document.getElementById('cup-round-label').textContent = `Mini-Copa · Rodada ${cupState.round}/${cupState.total}`;
  const sorted = Object.values(cupState.standings || {}).sort((a, b) => b.points - a.points);
  document.getElementById('cup-leader-label').textContent = sorted.length > 0
    ? `Líder: ${sorted[0].name} (${sorted[0].points} pts)`
    : 'Placar aberto';
}

function renderPlayersPanel() {
  if (!gameState) return;
  const active = getCurrentPlayer(gameState);
  playersPanel.innerHTML = '';

  for (const player of gameState.players) {
    const meta = COLOR_META[player.color];
    const isActive = active && active.color === player.color && gameState.phase !== 'finished';
    const rankIdx = gameState.rankings.indexOf(player.color);

    const card = document.createElement('div');
    card.className = `player-card ${player.color}${isActive ? ' active' : ''}${rankIdx !== -1 ? ' finished' : ''}`;

    const pipsHtml = Array.from({ length: gameState.tokensPerPlayer }, (_, i) => {
      const done = i < player.finishedCount;
      return `<span class="pc-pip${done ? ` done ${player.color}` : ''}"></span>`;
    }).join('');

    const bubble = botBubbles[player.color];
    const bubbleHtml = bubble
      ? `<div class="bot-bubble">${ICONS.mood}<span>${escapeHtml(bubble.text)}</span></div>`
      : '';

    const teamDot = gameState.teamsEnabled
      ? `<span class="team-tag" style="background:${player.team === 'solar' ? '#f59e0b' : '#06b6d4'};" title="Equipe ${escapeHtml(TEAM_META[player.team]?.name)}"></span>`
      : '';

    const rankText = rankIdx !== -1
      ? `${rankIdx + 1}º`
      : lanSession && player.color === lanSession.color
        ? 'Você'
        : player.type === 'bot' ? 'IA' : 'Hum';

    card.innerHTML = `
      <div class="pc-top">
        ${teamDot}
        <span class="pc-dot" style="background:${meta.bright};"></span>
        <span class="pc-name">${escapeHtml(player.name)}</span>
        <span class="pc-tag">${rankText}</span>
      </div>
      <div class="pc-pips">${pipsHtml}</div>
      <div class="pc-meta">${player.finishedCount}/${gameState.tokensPerPlayer} chegada · ${player.captures} cap</div>
      ${bubbleHtml}
    `;
    playersPanel.appendChild(card);
  }

  for (const color of ['red', 'green', 'yellow', 'blue']) {
    const yard = document.getElementById(`yard-${color}`);
    if (yard) {
      yard.classList.toggle('active-yard', Boolean(active && active.color === color && gameState.phase !== 'finished'));
    }
  }
}

function renderLog() {
  if (!gameState) return;
  logCountEl.textContent = `${gameState.log.length} ${gameState.log.length === 1 ? 'lance' : 'lances'}`;
  logList.innerHTML = '';
  for (const entry of gameState.log.slice(0, 14)) {
    const li = document.createElement('li');
    li.className = `log-item ${entry.type}`;
    li.textContent = entry.text;
    logList.appendChild(li);
  }
}

function renderDiceControls() {
  const canHumanRoll = !isAnimating && gameState.phase === 'roll' && isLocalHumanTurn();
  const canHumanSelect = !isAnimating && gameState.phase === 'move' && isLocalHumanTurn();

  if (gameState.twoDice) {
    btnRollDice.classList.add('compact');
    btnDie2.hidden = false;

    const vals = gameState.diceValues || [];
    const d1 = gameState.phase === 'move' ? vals[0] : (gameState.diceValue || 6);
    const d2 = gameState.phase === 'move' ? vals[1] : null;

    ensureDiceCube(btnRollDice, d1 || 6);
    btnRollDice.disabled = gameState.phase === 'roll' ? !canHumanRoll : !(canHumanSelect && vals.length >= 1);
    btnRollDice.classList.toggle('selected-die', gameState.phase === 'move' && gameState.selectedDieIndex === 0 && vals.length >= 1);
    btnRollDice.classList.toggle('spent-die', gameState.phase === 'move' && vals.length < 1);

    ensureDiceCube(btnDie2, d2 || 1);
    btnDie2.disabled = !(canHumanSelect && vals.length >= 2);
    btnDie2.classList.toggle('selected-die', gameState.phase === 'move' && gameState.selectedDieIndex === 1 && vals.length >= 2);
    btnDie2.classList.toggle('spent-die', gameState.phase === 'move' && vals.length < 2);
  } else {
    btnRollDice.classList.remove('compact', 'selected-die', 'spent-die');
    btnDie2.hidden = true;
    ensureDiceCube(btnRollDice, gameState.diceValue || 6);
    btnRollDice.classList.toggle('rolled-six', gameState.diceValue === 6 && gameState.phase === 'move');
    btnRollDice.disabled = !canHumanRoll;
  }
}

function renderHud() {
  if (!gameState) return;
  const active = getCurrentPlayer(gameState);
  const meta = active ? COLOR_META[active.color] : COLOR_META.red;
  const modeName = MODES[gameState.mode]?.name || 'Clássico';
  const lanBadge = lanSession
    ? lanSession.isSpectator
      ? ` · 👁 ${lanSession.code}`
      : ` · Sala ${lanSession.code}`
    : '';
  const arenaQrBtn = document.getElementById('btn-arena-share-qr');
  if (arenaQrBtn) arenaQrBtn.hidden = !lanSession;

  diceDock.className = `dice-dock turn-${active?.color || 'red'}`;
  turnDotEl.style.background = meta.bright;
  turnModeLabelEl.textContent = `${modeName}${lanBadge} · Turno ${gameState.turnNumber}`;
  turnNameEl.textContent = active ? `${active.name} (${meta.name})` : 'Fim';
  turnNameEl.style.color = meta.bright;

  renderDiceControls();

  if (gameState.phase === 'finished') {
    turnPromptEl.textContent = 'Partida finalizada!';
  } else if (isAnimating) {
    turnPromptEl.textContent = 'Movendo peça...';
  } else if (gameState.phase === 'roll') {
    turnPromptEl.textContent = isLocalHumanTurn()
      ? 'Toque no dado (ou Espaço) para rolar'
      : active?.type === 'bot' ? 'IA preparando o dado...' : `Aguardando ${active?.name}...`;
  } else if (gameState.phase === 'move') {
    turnPromptEl.textContent = isLocalHumanTurn()
      ? gameState.twoDice
        ? `Escolha o dado (${gameState.diceValue}) e uma peça.`
        : `Tirou ${gameState.diceValue}! Escolha uma peça destacada.`
      : `Tirou ${gameState.diceValue}! Aguardando jogada...`;
  }

  renderCupBar();
  renderPlayersPanel();
  renderLog();
  syncTokensPosition(!isAnimating);

  // Prévia automática no celular/desktop quando só há 1 jogada possível
  if (!isAnimating && gameState.phase === 'move' && isLocalHumanTurn() && gameState.legalMoves.length === 1) {
    showPathPreview(gameState.legalMoves[0].tokenId);
  }
}

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  if (autoMoveTimer) {
    clearTimeout(autoMoveTimer);
    autoMoveTimer = null;
  }
}

function scheduleAutoMoveIfNeeded() {
  if (autoMoveTimer) {
    clearTimeout(autoMoveTimer);
    autoMoveTimer = null;
  }
  if (!config.autoMoveSingle || !gameState || isAnimating || gameState.phase !== 'move') return;
  if (!isLocalHumanTurn()) return;
  if (gameState.twoDice && (gameState.diceValues?.length || 0) > 1) return;
  if (gameState.legalMoves.length !== 1) return;
  const soleMove = gameState.legalMoves[0];
  autoMoveTimer = setTimeout(() => {
    autoMoveTimer = null;
    if (!gameState || isAnimating || gameState.phase !== 'move' || !isLocalHumanTurn()) return;
    if (gameState.legalMoves.length === 1 && gameState.legalMoves[0].tokenId === soleMove.tokenId) {
      animatePathAndResolve(soleMove.tokenId);
    }
  }, speedMs(420));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function performRoll() {
  if (!gameState || isAnimating || gameState.phase !== 'roll') return;

  if (lanSession) {
    if (!isLocalHumanTurn()) return;
    vibrate(25);
    sound.playDiceRoll();
    const res = await fetch(`/ludo/api/rooms/${encodeURIComponent(lanSession.code)}/roll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerToken: lanSession.token }),
    }).then((r) => r.json()).catch(() => null);
    if (!res?.ok && res?.error) showToast(res.error);
    return;
  }

  const rollingPlayer = getCurrentPlayer(gameState);
  isAnimating = true;
  btnRollDice.disabled = true;
  ensureDiceCube(btnRollDice, gameState.diceValue || 6);
  btnRollDice.classList.remove('rolling');
  void btnRollDice.offsetWidth;
  btnRollDice.classList.add('rolling');
  if (gameState.twoDice) {
    ensureDiceCube(btnDie2, 1);
    btnDie2.classList.remove('rolling');
    void btnDie2.offsetWidth;
    btnDie2.classList.add('rolling');
  }
  sound.playDiceRoll();
  vibrate(22);

  await delay(speedMs(440));

  const result = rollDice(gameState);
  btnRollDice.classList.remove('rolling');
  btnDie2.classList.remove('rolling');
  ensureDiceCube(btnRollDice, gameState.twoDice ? (gameState.diceValues?.[0] || result.roll) : result.roll);
  if (gameState.twoDice) ensureDiceCube(btnDie2, gameState.diceValues?.[1] || 1);
  sound.playDiceLand(result.roll);
  saveActiveMatch();

  if (result.roll === 6 && rollingPlayer.type === 'bot' && !result.skipped) {
    showBotBubble(rollingPlayer.color, getBotReaction('six'));
  } else if (result.reason === 'triple_six') {
    sound.playSkip();
    showBotBubble(rollingPlayer.color, getBotReaction('triple_six'));
  } else if (result.skipped) {
    sound.playSkip();
  }

  if (result.skipped) {
    turnPromptEl.textContent =
      result.reason === 'triple_six'
        ? `Três 6 seguidos! ${rollingPlayer.name} perdeu a vez.`
        : `${rollingPlayer.name} sem lances válidos.`;
    renderPlayersPanel();
    renderLog();
    await delay(speedMs(680));
    isAnimating = false;
    renderHud();
    scheduleBotIfNeeded();
    return;
  }

  isAnimating = false;
  renderHud();

  if (rollingPlayer.type === 'bot') {
    scheduleBotIfNeeded(speedMs(460));
  } else {
    scheduleAutoMoveIfNeeded();
  }
}

async function animatePathAndResolve(tokenId) {
  if (!gameState || isAnimating || gameState.phase !== 'move') return;
  clearPathPreview();

  if (lanSession) {
    if (!isLocalHumanTurn()) return;
    const res = await fetch(`/ludo/api/rooms/${encodeURIComponent(lanSession.code)}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerToken: lanSession.token, tokenId }),
    }).then((r) => r.json()).catch(() => null);
    if (!res?.ok && res?.error) showToast(res.error);
    return;
  }

  const actingPlayer = getCurrentPlayer(gameState);
  const token = gameState.tokens.find((t) => t.id === tokenId);
  if (!token) return;

  isAnimating = true;
  syncTokensPosition(false);

  const { event } = applyMove(gameState, tokenId);

  const el = tokenElements.get(tokenId);
  if (el && event.path.length > 0) {
    for (let i = 0; i < event.path.length; i++) {
      const stepRel = event.path[i];
      const stepPos = getTokenGridPos(token.color, stepRel, token.slot);
      const pct = gridToPercent(stepPos);
      el.classList.remove('hopping');
      void el.offsetWidth;
      el.classList.add('hopping');
      el.style.left = `${pct.x}%`;
      el.style.top = `${pct.y}%`;
      sound.playHop(i);
      await delay(speedMs(125));
    }
    el.classList.remove('hopping');
  }

  const finalPos = getTokenGridPos(token.color, token.relPos, token.slot);
  if (event.capturedIds.length > 0) {
    sound.playCapture();
    vibrate([35, 30, 55]);
    triggerBoardShake();
    spawnFxRing(finalPos, '#fb7185');
    spawnSparkBurst(finalPos, '#fb7185', 16);
    for (const vid of event.capturedIds) {
      const vel = tokenElements.get(vid);
      if (vel) {
        vel.classList.add('captured-return');
        setTimeout(() => vel.classList.remove('captured-return'), 520);
      }
    }
    if (actingPlayer.type === 'bot') {
      showBotBubble(actingPlayer.color, getBotReaction('capture'));
    } else {
      const victimToken = gameState.tokens.find((t) => t.id === event.capturedIds[0]);
      if (victimToken) {
        const victimPlayer = gameState.players.find((p) => p.color === victimToken.color);
        if (victimPlayer?.type === 'bot') {
          showBotBubble(victimPlayer.color, getBotReaction('captured'));
        }
      }
    }
  } else if (event.triggeredPowerUp) {
    const pType = event.triggeredPowerUp?.type || event.triggeredPowerUp || '';
    sound.playPowerUp(pType);
    vibrate(25);
    const pColor = pType === 'BOOST_2' ? '#fde047' : pType === 'SHIELD' ? '#38bdf8' : '#34d399';
    spawnFxRing(finalPos, pColor);
    spawnSparkBurst(finalPos, pColor, 14);
    if (actingPlayer.type === 'bot') {
      showBotBubble(actingPlayer.color, getBotReaction('power'));
    }
  } else if (event.toRel === 56) {
    sound.playFinish();
    vibrate([20, 20, 40]);
    spawnFxRing(finalPos, '#f4d284');
    spawnSparkBurst(finalPos, '#f4d284', 18);
    if (actingPlayer.type === 'bot') {
      showBotBubble(actingPlayer.color, getBotReaction('finish'));
    }
  } else {
    const absIdx = toAbsTrackIndex(token.color, token.relPos);
    if (absIdx !== null && STAR_INDICES.has(absIdx)) {
      sound.playSafe();
    }
  }

  saveActiveMatch();
  syncTokensPosition(false);
  await delay(speedMs(event.capturedIds.length > 0 || event.toRel === 56 ? 320 : 100));

  isAnimating = false;
  renderHud();

  if (event.gameOver) {
    handleMatchFinished();
    return;
  }

  scheduleBotIfNeeded();
}

function handleMatchFinished() {
  clearSavedMatch();
  sound.playWin();
  vibrate([60, 40, 60, 40, 120]);
  launchConfetti();
  recordMatchStats();
  openVictoryModal();
}

function onTokenClick(tokenId) {
  if (!gameState || isAnimating || gameState.phase !== 'move') return;
  if (!isLocalHumanTurn()) return;
  const valid = gameState.legalMoves.some((m) => m.tokenId === tokenId);
  if (!valid) return;
  animatePathAndResolve(tokenId);
}

function scheduleBotIfNeeded(delayMs = speedMs(500)) {
  clearBotTimer();
  if (lanSession || !gameState || gameState.phase === 'finished') return;
  const active = getCurrentPlayer(gameState);
  if (!active || active.type !== 'bot') return;

  botTimer = setTimeout(() => {
    if (!gameState || isAnimating) return;
    if (gameState.phase === 'roll') {
      performRoll();
    } else if (gameState.phase === 'move') {
      const move = chooseAiMove(gameState, active.difficulty);
      if (move) animatePathAndResolve(move.tokenId);
    }
  }, delayMs);
}

async function syncPortalEvent(type, value) {
  try {
    const res = await fetch('/api/arena/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, value }),
    }).then((r) => r.json());
    if (res?.ok && res.newlyUnlocked?.length > 0) {
      showToast(`Conquista desbloqueada: ${res.newlyUnlocked[0].title}!`);
    }
  } catch {
    // Offline fallback
  }
}

function recordMatchStats() {
  if (matchStatsRecorded || !gameState) return;
  matchStatsRecorded = true;

  const stats = loadStats();
  stats.matches += 1;

  const humanPlayers = lanSession
    ? gameState.players.filter((p) => p.color === lanSession.color)
    : gameState.players.filter((p) => p.type === 'human');

  const winnerColor = gameState.rankings[0];
  const humanWon = gameState.teamsEnabled
    ? humanPlayers.some((p) => p.team === gameState.winningTeam)
    : humanPlayers.some((p) => p.color === winnerColor);

  const totalCap = humanPlayers.reduce((sum, p) => sum + p.captures, 0);
  const totalSix = humanPlayers.reduce((sum, p) => sum + p.sixesRolled, 0);

  if (humanWon) stats.wins += 1;
  stats.captures += totalCap;
  stats.sixes += totalSix;
  saveStats(stats);

  syncPortalEvent('LUDO_GAME_END', {
    won: humanWon,
    captures: totalCap,
    sixes: totalSix,
    mode: MODES[gameState.mode]?.name || 'Clássico',
  });

  if (cupState) {
    cupState.standings = scoreCupRound(gameState, cupState.standings);
    if (cupState.round >= cupState.total) {
      const sorted = Object.values(cupState.standings).sort((a, b) => b.points - a.points);
      if (sorted[0] && humanPlayers.some((p) => p.color === sorted[0].color)) {
        stats.cups += 1;
        saveStats(stats);
        syncPortalEvent('LUDO_CUP_WIN', 1);
      }
    }
  }

  renderLobbyStats();
}

function openVictoryModal() {
  const isCupActive = Boolean(cupState);
  const isCupFinal = isCupActive && cupState.round >= cupState.total;
  const rematchBtn = document.getElementById('btn-victory-rematch');

  if (isCupFinal) {
    const sorted = Object.values(cupState.standings).sort((a, b) => b.points - a.points);
    document.getElementById('victory-title').textContent = `${sorted[0].name} venceu a Copa!`;
    document.getElementById('victory-subtitle').textContent = `Campeão da Mini-Copa Melhor de ${cupState.total}.`;
    const list = document.getElementById('podium-list');
    list.innerHTML = '';
    sorted.forEach((entry, idx) => {
      const meta = COLOR_META[entry.color];
      const row = document.createElement('div');
      row.className = `podium-row${idx === 0 ? ' first' : ''}`;
      row.innerHTML = `
        <span class="podium-rank">${idx + 1}º</span>
        <span class="pc-dot" style="background:${meta.bright};"></span>
        <span style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(entry.name)}</span>
        <span class="podium-stats">${entry.points} pts · ${entry.wins}V</span>
      `;
      list.appendChild(row);
    });
    rematchBtn.textContent = 'Nova Mini-Copa';
  } else {
    const winnerColor = gameState.rankings[0];
    const winner = gameState.players.find((p) => p.color === winnerColor);
    const winnerMeta = COLOR_META[winnerColor];
    document.getElementById('victory-title').textContent = gameState.teamsEnabled && gameState.winningTeam
      ? `Equipe ${TEAM_META[gameState.winningTeam].name}!`
      : `${winner.name} Venceu!`;
    document.getElementById('victory-subtitle').textContent = isCupActive
      ? `Fim da rodada ${cupState.round}/${cupState.total} · ${gameState.turnNumber} turnos.`
      : `Coroa conquistada por ${winnerMeta.name} em ${gameState.turnNumber} turnos.`;

    const list = document.getElementById('podium-list');
    list.innerHTML = '';
    gameState.rankings.forEach((color, idx) => {
      const p = gameState.players.find((x) => x.color === color);
      const meta = COLOR_META[color];
      const row = document.createElement('div');
      row.className = `podium-row${idx === 0 ? ' first' : ''}`;
      row.innerHTML = `
        <span class="podium-rank">${idx + 1}º</span>
        <span class="pc-dot" style="background:${meta.bright};"></span>
        <span style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.name)}</span>
        <span class="podium-stats">${p.captures} cap · ${p.sixesRolled}×6</span>
      `;
      list.appendChild(row);
    });
    rematchBtn.textContent = lanSession
      ? (lanSession.isSpectator ? 'Assistindo Sala' : lanSession.isHost ? 'Revanche na Sala' : 'Aguardando Anfitrião')
      : isCupActive ? `Próxima Rodada (${cupState.round + 1}/${cupState.total})` : 'Jogar Novamente';
    rematchBtn.disabled = Boolean(lanSession && (!lanSession.isHost || lanSession.isSpectator));
  }

  victoryModal.hidden = false;
}

function launchConfetti() {
  const canvas = document.getElementById('confetti-canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ['#fb7185', '#34d399', '#fde047', '#60a5fa', '#e5b85c', '#ffffff'];
  const pieces = Array.from({ length: 120 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * 140,
    w: 7 + Math.random() * 7,
    h: 5 + Math.random() * 5,
    vx: (Math.random() - 0.5) * 4,
    vy: 2.8 + Math.random() * 4.2,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  let frames = 0;
  function step() {
    frames += 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.vy += 0.04;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (frames < 150) requestAnimationFrame(step);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  requestAnimationFrame(step);
}

function startMatch(keepCupRound = false) {
  if (lanSession) leaveLanRoom();
  clearBotTimer();
  clearPathPreview();
  isAnimating = false;
  botBubbles = {};
  matchStatsRecorded = false;
  victoryModal.hidden = true;

  if (config.cupEnabled && !keepCupRound) {
    cupState = { round: 1, total: 3, standings: {} };
  } else if (config.cupEnabled && keepCupRound && cupState) {
    if (cupState.round >= cupState.total) {
      cupState = { round: 1, total: 3, standings: {} };
    } else {
      cupState.round += 1;
    }
  } else {
    cupState = null;
  }

  const effectiveCount = config.mode === 'teams' ? 4 : config.playerCount;
  const activeIndices = effectiveCount === 2 ? [0, 2] : effectiveCount === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  const players = activeIndices.map((idx) => ({ ...config.seats[idx] }));

  gameState = createGameState({
    mode: config.mode,
    players,
    exitOnOneOrSix: config.exitOnOneOrSix,
    strictBlockade: config.strictBlockade,
    twoDice: config.twoDice,
  });

  saveActiveMatch();
  lobbyView.hidden = true;
  arenaView.hidden = false;
  buildBoardDom();
  renderHud();
  scheduleBotIfNeeded(speedMs(460));
}

function resumeSavedMatch() {
  const raw = checkSavedMatchBanner();
  if (!raw?.gameState) return;
  gameState = raw.gameState;
  cupState = raw.cupState || null;
  matchStatsRecorded = false;
  victoryModal.hidden = true;
  lobbyView.hidden = true;
  arenaView.hidden = false;
  buildBoardDom();
  renderHud();
  scheduleBotIfNeeded(speedMs(500));
}

function backToLobby() {
  clearBotTimer();
  clearPathPreview();
  isAnimating = false;
  victoryModal.hidden = true;
  arenaView.hidden = true;
  lobbyView.hidden = false;
  document.body.classList.remove('focus-mode');
  document.getElementById('btn-exit-focus').hidden = true;
  renderLobbyStats();
  checkSavedMatchBanner();
}

// =========================================================================
// Multiplayer Amigos (Wi-Fi / Online) SSE
// =========================================================================
function openLudoShareModal() {
  if (!lanSession?.code) return;
  openShareRoomModal({
    game: 'LUDO',
    gamePath: '/ludo/',
    roomCode: lanSession.code,
    roomName: `Ludo · ${MODES[lanSession.mode || config.mode]?.name || 'Clássico'}`,
    subtitle: 'Seus amigos entram direto na sala ou assistem ao vivo.',
  });
}

async function swapLanSeat(targetColor) {
  if (!lanSession || lanSession.isSpectator || !lanSession.token) return;
  try {
    const res = await fetch(`/ludo/api/rooms/${encodeURIComponent(lanSession.code)}/swap-seat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerToken: lanSession.token, color: targetColor }),
    }).then((r) => r.json());
    if (!res?.ok) {
      showToast(res?.error || 'Não foi possível trocar de cor.');
      return;
    }
    lanSession.color = res.color;
    saveRoomSession('LUDO', {
      code: lanSession.code,
      token: lanSession.token,
      color: lanSession.color,
      isHost: lanSession.isHost,
    });
    renderLanLobby(res.room);
    showToast(`Você escolheu ${COLOR_META[res.color].name}!`);
  } catch {
    showToast('Erro ao trocar assento.');
  }
}

function renderLanLobby(room) {
  const box = document.getElementById('lan-room-box');
  box.hidden = false;
  if (lanSession) lanSession.mode = room.mode;
  const links = buildRoomLinks('/ludo/', room.code);
  document.getElementById('lan-room-code').textContent = room.code;
  document.getElementById('lan-share-url').textContent = links.joinUrl;
  const specLabel = room.spectatorCount > 0 ? ` · 👁 ${room.spectatorCount}` : '';
  document.getElementById('lan-status-text').textContent =
    room.status === 'playing'
      ? `Partida em andamento${specLabel}`
      : `${room.seats.length}/4 jogadores na sala${specLabel}`;

  const teamHint = document.getElementById('lan-team-hint');
  if (teamHint) {
    if (room.mode === 'teams' && room.status === 'lobby') {
      teamHint.textContent = 'Equipes 2×2: clique numa cor livre para formar sua dupla (Solar: Rubi + Ouro · Glacial: Esmeralda + Safira).';
    } else if (room.status === 'lobby' && lanSession && !lanSession.isSpectator) {
      teamHint.textContent = 'Clique em uma cor disponível abaixo se quiser trocar de assento.';
    } else {
      teamHint.textContent = '';
    }
  }

  const seatsEl = document.getElementById('lan-seats');
  seatsEl.innerHTML = '';
  const allColors = ['red', 'green', 'yellow', 'blue'];
  const seatByColor = new Map(room.seats.map((s) => [s.color, s]));

  allColors.forEach((c) => {
    const meta = COLOR_META[c];
    const occ = seatByColor.get(c);
    const teamTag = room.mode === 'teams'
      ? (c === 'red' || c === 'yellow' ? ' · ☀ Solar' : ' · ❄ Glacial')
      : '';
    const wins = Number(room.seriesWins?.[c] || 0);
    const winTag = wins > 0 ? ` · ${wins}V` : '';

    if (occ) {
      const isMe = lanSession && !lanSession.isSpectator && lanSession.color === c;
      const tag = document.createElement('span');
      tag.className = 'lan-seat-tag';
      if (isMe) tag.style.borderColor = meta.bright;
      tag.innerHTML = `<span class="pc-dot" style="width:9px;height:9px;background:${meta.bright};"></span>${escapeHtml(occ.name)}${occ.isHost ? ' ★' : ''}${teamTag}${winTag}`;
      seatsEl.appendChild(tag);
    } else if (room.status === 'lobby' && lanSession && !lanSession.isSpectator) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lan-seat-tag';
      btn.style.cursor = 'pointer';
      btn.style.opacity = '0.78';
      btn.style.borderStyle = 'dashed';
      btn.innerHTML = `<span class="pc-dot" style="width:9px;height:9px;background:${meta.bright};"></span>Escolher ${meta.name}${teamTag}`;
      btn.addEventListener('click', () => swapLanSeat(c));
      seatsEl.appendChild(btn);
    }
  });

  const startBtn = document.getElementById('btn-lan-start');
  startBtn.hidden = !(lanSession?.isHost && !lanSession?.isSpectator && room.status === 'lobby');
}

function connectLanEvents(code, isSpectator = false) {
  if (lanSession?.eventSource) lanSession.eventSource.close();
  const q = isSpectator ? '?spectator=1' : '';
  const es = new EventSource(`/ludo/api/rooms/${encodeURIComponent(code)}/events${q}`);
  lanSession.eventSource = es;

  mountRoomSocialDock({
    roomKey: `LUDO:${code}`,
    playerName: resolveBestPlayerName(config.seats[0].name || 'Jogador'),
    isSpectator,
    roomLabel: `Ludo · ${code}`,
    onShareClick: () => openLudoShareModal(),
  });

  es.addEventListener('state', (ev) => {
    try {
      const room = JSON.parse(ev.data);
      renderLanLobby(room);
      if (room.state && (room.status === 'playing' || room.status === 'finished')) {
        const firstRender = arenaView.hidden || !gameState || gameState.tokens.length !== room.state.tokens.length;
        const prevEventType = room.lastEvent?.kind;
        gameState = room.state;
        cupState = null;
        if (firstRender) {
          matchStatsRecorded = false;
          victoryModal.hidden = true;
          lobbyView.hidden = true;
          arenaView.hidden = false;
          buildBoardDom();
        }
        if (prevEventType === 'roll') sound.playDiceLand(room.lastEvent.roll || 1);
        if (prevEventType === 'move') {
          if (room.lastEvent.capturedIds?.length > 0) {
            sound.playCapture();
            triggerBoardShake();
          } else if (room.lastEvent.triggeredPowerUp) {
            sound.playPowerUp(room.lastEvent.triggeredPowerUp?.type || room.lastEvent.triggeredPowerUp || '');
          } else if (room.lastEvent.toRel === 56) sound.playFinish();
          else sound.playHop(1);
        }
        renderHud();
        if (room.status === 'finished' && !matchStatsRecorded) {
          handleMatchFinished();
        }
      }
    } catch {
      // Ignore malformed SSE
    }
  });
}

async function createLanRoom() {
  const hostName = resolveBestPlayerName(config.seats[0].name || 'Anfitrião');
  const roomRes = await fetch('/ludo/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      hostName,
      mode: config.mode,
      options: {
        exitOnOneOrSix: config.exitOnOneOrSix,
        strictBlockade: config.strictBlockade,
        twoDice: config.twoDice,
      },
    }),
  }).then((r) => r.json()).catch(() => null);
  if (!roomRes?.ok) {
    showToast('Não foi possível criar a sala.');
    return;
  }
  const links = buildRoomLinks('/ludo/', roomRes.room.code);
  lanSession = {
    code: roomRes.room.code,
    token: roomRes.playerToken,
    color: roomRes.color,
    mode: roomRes.room.mode,
    isHost: true,
    isSpectator: false,
    shareUrl: links.joinUrl,
    eventSource: null,
  };
  saveRoomSession('LUDO', {
    code: lanSession.code,
    token: lanSession.token,
    color: lanSession.color,
    isHost: true,
  });
  renderLanLobby(roomRes.room);
  connectLanEvents(roomRes.room.code, false);
  showToast(`Sala ${roomRes.room.code} criada!`);
  openLudoShareModal();
}

async function joinLanRoom(codeInput, savedToken = null) {
  const code = String(codeInput || '').trim().toUpperCase();
  if (!code) {
    showToast('Digite o código da sala (ex.: LUDO-1234).');
    return false;
  }
  const playerName = resolveBestPlayerName(config.seats[0].name || 'Convidado');
  const res = await fetch(`/ludo/api/rooms/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerName, ...(savedToken ? { playerToken: savedToken } : {}) }),
  }).then((r) => r.json()).catch(() => null);
  if (!res?.ok) {
    if (!savedToken) showToast(res?.error || 'Não foi possível entrar na sala.');
    return false;
  }
  const links = buildRoomLinks('/ludo/', res.room.code);
  const mySeat = res.room.seats?.find((s) => s.color === res.color);
  lanSession = {
    code: res.room.code,
    token: res.playerToken,
    color: res.color,
    mode: res.room.mode,
    isHost: Boolean(mySeat?.isHost),
    isSpectator: false,
    shareUrl: links.joinUrl,
    eventSource: null,
  };
  saveRoomSession('LUDO', {
    code: lanSession.code,
    token: lanSession.token,
    color: lanSession.color,
    isHost: lanSession.isHost,
  });
  renderLanLobby(res.room);
  connectLanEvents(res.room.code, false);
  showToast(`Você entrou como ${COLOR_META[res.color].name}!`);
  return true;
}

function watchLanRoom(codeInput) {
  const code = String(codeInput || '').trim().toUpperCase();
  if (!code) {
    showToast('Digite o código da sala para assistir.');
    return;
  }
  const links = buildRoomLinks('/ludo/', code);
  lanSession = {
    code,
    token: null,
    color: null,
    mode: 'classic',
    isHost: false,
    isSpectator: true,
    shareUrl: links.joinUrl,
    eventSource: null,
  };
  connectLanEvents(code, true);
  showToast(`Assistindo sala ${code} ao vivo!`);
}

function leaveLanRoom() {
  unmountRoomSocialDock();
  if (!lanSession) return;
  const { code, token, eventSource, isSpectator } = lanSession;
  if (eventSource) eventSource.close();
  if (!isSpectator && token) {
    fetch(`/ludo/api/rooms/${encodeURIComponent(code)}/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerToken: token }),
    }).catch(() => {});
  }
  clearRoomSession('LUDO');
  lanSession = null;
  document.getElementById('lan-room-box').hidden = true;
  const arenaQrBtn = document.getElementById('btn-arena-share-qr');
  if (arenaQrBtn) arenaQrBtn.hidden = true;
  document.getElementById('lan-status-text').textContent = 'Crie uma sala ou digite o código';
}

// =========================================================================
// Event Listeners
// =========================================================================
document.querySelectorAll('#mode-grid .mode-card').forEach((card) => {
  card.addEventListener('click', () => {
    config.mode = card.dataset.mode;
    document.querySelectorAll('#mode-grid .mode-card').forEach((c) => c.classList.toggle('active', c === card));
    renderSeatsEditor();
  });
});

document.getElementById('opt-exit-1-6').addEventListener('change', (e) => { config.exitOnOneOrSix = e.target.checked; });
document.getElementById('opt-blockade').addEventListener('change', (e) => { config.strictBlockade = e.target.checked; });
document.getElementById('opt-two-dice').addEventListener('change', (e) => { config.twoDice = e.target.checked; });
document.getElementById('opt-cup').addEventListener('change', (e) => { config.cupEnabled = e.target.checked; });
const optAutoMove = document.getElementById('opt-auto-move');
if (optAutoMove) {
  optAutoMove.checked = config.autoMoveSingle;
  optAutoMove.addEventListener('change', (e) => {
    config.autoMoveSingle = e.target.checked;
    try { localStorage.setItem(AUTO_MOVE_KEY, config.autoMoveSingle ? '1' : '0'); } catch { /* ignore */ }
  });
}

document.querySelectorAll('#player-count-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    config.playerCount = Number(btn.dataset.count);
    document.querySelectorAll('#player-count-group .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderSeatsEditor();
  });
});

document.querySelectorAll('#theme-grid .theme-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
});
themeSelectTop.addEventListener('change', () => applyTheme(themeSelectTop.value));

btnSpeed.addEventListener('click', () => {
  config.fastSpeed = !config.fastSpeed;
  try { localStorage.setItem(SPEED_KEY, config.fastSpeed ? 'fast' : 'normal'); } catch { /* ignore */ }
  syncSpeedBtn();
  showToast(`Velocidade: ${config.fastSpeed ? 'Rápida' : 'Normal'}`);
});

document.getElementById('btn-music')?.addEventListener('click', () => {
  const on = sound.toggleMusic();
  syncSoundIcon();
  showToast(on ? 'Lo-Fi ambiente ativado!' : 'Lo-Fi ambiente pausado.');
});

document.getElementById('btn-sound').addEventListener('click', () => {
  sound.toggleMute();
  syncSoundIcon();
});

const toggleFocus = () => {
  const on = document.body.classList.toggle('focus-mode');
  document.getElementById('btn-exit-focus').hidden = !on;
};
document.getElementById('btn-focus').addEventListener('click', toggleFocus);
document.getElementById('btn-exit-focus').addEventListener('click', toggleFocus);

async function handleRematchClick(keepCupRound = false) {
  if (lanSession) {
    if (!lanSession.isHost) {
      showToast('Apenas o anfitrião pode iniciar revanche na sala LAN.');
      return;
    }
    const res = await fetch(`/ludo/api/rooms/${encodeURIComponent(lanSession.code)}/rematch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerToken: lanSession.token }),
    }).then((r) => r.json()).catch(() => null);
    if (!res?.ok && res?.error) showToast(res.error);
    else victoryModal.hidden = true;
    return;
  }
  startMatch(keepCupRound);
}

document.getElementById('btn-start-match').addEventListener('click', () => startMatch(false));
document.getElementById('btn-rematch').addEventListener('click', () => handleRematchClick(false));
document.getElementById('btn-back-lobby').addEventListener('click', backToLobby);
document.getElementById('btn-victory-rematch').addEventListener('click', () => handleRematchClick(Boolean(cupState)));
document.getElementById('btn-victory-lobby').addEventListener('click', backToLobby);

document.getElementById('btn-resume-saved').addEventListener('click', resumeSavedMatch);
document.getElementById('btn-discard-saved').addEventListener('click', () => {
  clearSavedMatch();
  checkSavedMatchBanner();
});

// LAN controls
document.getElementById('btn-lan-create').addEventListener('click', createLanRoom);
document.getElementById('btn-lan-join').addEventListener('click', () => {
  joinLanRoom(document.getElementById('lan-join-code').value);
});
document.getElementById('btn-lan-watch')?.addEventListener('click', () => {
  watchLanRoom(document.getElementById('lan-join-code').value);
});
document.getElementById('btn-lan-qr')?.addEventListener('click', openLudoShareModal);
document.getElementById('btn-arena-share-qr')?.addEventListener('click', openLudoShareModal);
document.getElementById('btn-lan-leave').addEventListener('click', leaveLanRoom);
document.getElementById('btn-lan-copy').addEventListener('click', async () => {
  const url = lanSession?.shareUrl || document.getElementById('lan-share-url').textContent;
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link da sala copiado!');
  } catch {
    showToast(url);
  }
});
document.getElementById('btn-lan-start').addEventListener('click', async () => {
  if (!lanSession) return;
  const res = await fetch(`/ludo/api/rooms/${encodeURIComponent(lanSession.code)}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerToken: lanSession.token, fillWithBots: true }),
  }).then((r) => r.json()).catch(() => null);
  if (!res?.ok && res?.error) showToast(res.error);
});

// Dice click handlers (supports both 1-die and 2-dice selection)
async function handleDieClick(dieIndex) {
  if (!gameState || isAnimating) return;
  if (!isLocalHumanTurn()) return;
  if (gameState.phase === 'roll') {
    performRoll();
  } else if (gameState.twoDice && gameState.phase === 'move') {
    if (lanSession) {
      await fetch(`/ludo/api/rooms/${encodeURIComponent(lanSession.code)}/select-die`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerToken: lanSession.token, dieIndex }),
      }).catch(() => {});
    } else if (selectDie(gameState, dieIndex)) {
      clearPathPreview();
      renderHud();
    }
  }
}

btnRollDice.addEventListener('click', () => handleDieClick(0));
btnDie2.addEventListener('click', () => handleDieClick(1));

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !arenaView.hidden && victoryModal.hidden) {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    if (!isAnimating && isLocalHumanTurn() && gameState?.phase === 'roll') {
      performRoll();
    }
  }
});

// Sync unified club nickname & stats from Portal Hub
fetch('/api/arena/summary')
  .then((r) => r.json())
  .then((res) => {
    const p = res?.profile;
    const best = resolveBestPlayerName(p?.nickname || '');
    if (best) {
      config.seats[0].name = best.slice(0, 18);
      renderSeatsEditor();
    }
    if (p) renderLobbyStats(p);
  })
  .catch(() => {});

// Auto-join / Watch / Create / Reconnect from URL or sessionStorage
(async function handleLudoUrlOrReconnect() {
  const params = readRoomParamsFromUrl();
  if (params.roomCode) {
    document.getElementById('lan-join-code').value = params.roomCode;
    if (params.watch) {
      watchLanRoom(params.roomCode);
      return;
    }
    const saved = loadRoomSession('LUDO');
    const token = saved?.code === params.roomCode ? saved.token : null;
    const ok = await joinLanRoom(params.roomCode, token);
    if (!ok) {
      watchLanRoom(params.roomCode);
    }
    return;
  }
  if (params.create) {
    document.querySelector('.lan-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const saved = loadRoomSession('LUDO');
  if (saved?.code && saved?.token) {
    const ok = await joinLanRoom(saved.code, saved.token);
    if (!ok) clearRoomSession('LUDO');
  }
})();

// Boot
applyTheme(config.theme);
syncSpeedBtn();
syncSoundIcon();
renderLobbyStats();
renderSeatsEditor();
checkSavedMatchBanner();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}
