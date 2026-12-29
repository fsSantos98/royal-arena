/**
 * Royal Strategy Arena — Unified Friends Multiplayer Room Kit
 * Provides:
 * - Signed-in Cloud Profile identity auto-fill
 * - 1-click Direct Invite Link & Spectator Link + scannable QR Code modal
 * - Auto-reconnect sessionStorage helpers
 * - Live Floating Room Social Dock (Real-time SSE Chat + Quick Reactions + Spectator badge)
 * - Automatic Head-to-Head Rivalries recording
 */

import { generateQrSvg } from '/portal/qr-svg.js';

const ACTIVE_PROFILE_STORAGE_KEY = 'royal_arena_active_profile_v1';

const DEFAULT_REACTIONS = [
  { id: 'nice', emoji: '👏', label: 'Bela jogada!' },
  { id: 'fire', emoji: '🔥', label: 'Pegando fogo!' },
  { id: 'bluff', emoji: '🃏', label: 'Blefe!' },
  { id: 'check', emoji: '⚔️', label: 'Cuidado!' },
  { id: 'luck', emoji: '🍀', label: 'Que sorte!' },
  { id: 'rematch', emoji: '🔁', label: 'Revanche!' },
];

export function setActivePlayerIdentity(profile) {
  if (!profile || typeof localStorage === 'undefined') return;
  try {
    const rawPhoto = String(profile.photoURL || '').trim();
    const safePhoto = rawPhoto.length <= 500 && /^https:\/\/[^\s]+$/.test(rawPhoto) ? rawPhoto : '';
    const payload = {
      uid: String(profile.uid || ''),
      handle: String(profile.handle || ''),
      nickname: String(profile.nickname || 'Estrategista').slice(0, 32),
      avatar: String(profile.avatar || '🦊').slice(0, 8),
      photoURL: safePhoto,
      updatedAt: Date.now(),
    };
    localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function getActivePlayerIdentity() {
  try {
    const raw = localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.nickname) return parsed;
    }
  } catch {
    // ignore
  }
  return { uid: '', handle: '', nickname: '', avatar: '🦊', photoURL: '' };
}

// Warm cached nickname from local SQLite arena profile if localStorage is empty
if (typeof window !== 'undefined' && typeof fetch === 'function') {
  const existing = getActivePlayerIdentity();
  if (!existing?.nickname) {
    fetch('/api/arena/summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.profile?.nickname && !getActivePlayerIdentity()?.nickname) {
          setActivePlayerIdentity({
            nickname: data.profile.nickname,
            avatar: data.profile.avatar || '🦊',
          });
        }
      })
      .catch(() => {});
  }
}

export function resolveBestPlayerName(fallback = 'Jogador') {
  const cached = getActivePlayerIdentity();
  if (cached?.nickname && typeof cached.nickname === 'string') {
    return cached.nickname.slice(0, 32);
  }
  const cleanFallback = typeof fallback === 'string' ? fallback.trim().slice(0, 32) : '';
  return cleanFallback || 'Jogador';
}

export function saveRoomSession(game, sessionObj) {
  try {
    const k = `royal_room_session_${String(game || '').toUpperCase()}`;
    sessionStorage.setItem(k, JSON.stringify({ ...sessionObj, savedAt: Date.now() }));
  } catch {
    // ignore
  }
}

export function loadRoomSession(game, maxAgeMs = 1000 * 60 * 90) {
  try {
    const k = `royal_room_session_${String(game || '').toUpperCase()}`;
    const raw = sessionStorage.getItem(k);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || (parsed.savedAt && Date.now() - parsed.savedAt > maxAgeMs)) {
      sessionStorage.removeItem(k);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearRoomSession(game) {
  try {
    const k = `royal_room_session_${String(game || '').toUpperCase()}`;
    sessionStorage.removeItem(k);
  } catch {
    // ignore
  }
}

export function readRoomParamsFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const code = (params.get('sala') || params.get('room') || '').trim().toUpperCase();
  const watch = params.get('watch') === '1' || params.get('spectate') === '1';
  const create = params.get('create') === '1' || params.get('friends') === '1';
  const invite = (params.get('invite') || '').trim();
  return { code, watch, create, invite };
}

export function buildRoomLinks(gamePath, roomCode) {
  const origin = window.location.origin;
  const cleanPath = gamePath.endsWith('/') ? gamePath : `${gamePath}/`;
  const encoded = encodeURIComponent(String(roomCode || '').trim().toUpperCase());
  return {
    joinUrl: `${origin}${cleanPath}?sala=${encoded}`,
    watchUrl: `${origin}${cleanPath}?sala=${encoded}&watch=1`,
  };
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

export async function recordHeadToHeadMatch({ playerA, playerB, winner, game, scoreText = '' }) {
  if (!playerA || !playerB || String(playerA).toLowerCase() === String(playerB).toLowerCase()) return;
  try {
    await fetch('/api/arena/h2h', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerA, playerB, winner, game, scoreText }),
    });
  } catch {
    // Non-blocking
  }
}

function injectFriendsKitStyles() {
  if (document.getElementById('royal-friends-kit-style')) return;
  const style = document.createElement('style');
  style.id = 'royal-friends-kit-style';
  style.textContent = `
    .rfk-modal-backdrop {
      position: fixed; inset: 0; z-index: 9500;
      background: rgba(5, 8, 15, 0.82);
      backdrop-filter: blur(8px);
      display: grid; place-items: center; padding: 16px;
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    }
    .rfk-modal-card {
      width: 100%; max-width: 440px;
      background: #111623; border: 1px solid rgba(229, 184, 92, 0.42);
      border-radius: 16px; padding: 22px; color: #f5f3ee;
      box-shadow: 0 24px 64px rgba(0,0,0,0.65);
    }
    .rfk-modal-head {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px;
    }
    .rfk-modal-title { font-size: 18px; font-weight: 800; color: #f5f3ee; margin: 0; }
    .rfk-close-btn {
      width: 34px; height: 34px; border-radius: 8px;
      border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.04);
      color: #cbd5e1; font-size: 18px; cursor: pointer;
    }
    .rfk-qr-wrap {
      display: flex; flex-direction: column; align-items: center; gap: 10px;
      background: #0b0e16; border: 1px solid rgba(255,255,255,0.09);
      border-radius: 12px; padding: 16px; margin: 12px 0;
    }
    .rfk-code-big {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 20px; font-weight: 800; letter-spacing: 0.08em; color: #e5b85c;
    }
    .rfk-link-box {
      width: 100%; padding: 9px 11px; border-radius: 8px;
      background: #090c13; border: 1px solid rgba(255,255,255,0.1);
      color: #a8b0be; font-size: 12px; word-break: break-all;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
    }
    .rfk-actions-row {
      display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px;
    }
    .rfk-btn {
      min-height: 38px; padding: 8px 12px; border-radius: 8px;
      font-size: 13px; font-weight: 700; cursor: pointer; border: none;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      text-decoration: none;
    }
    .rfk-btn-gold { background: #e5b85c; color: #0a0d14; }
    .rfk-btn-gold:hover { background: #f3cf7a; }
    .rfk-btn-ghost {
      background: rgba(255,255,255,0.06); color: #f5f3ee;
      border: 1px solid rgba(255,255,255,0.14);
    }
    .rfk-btn-ghost:hover { border-color: rgba(229,184,92,0.5); }

    /* Floating Room Social Dock */
    .rfk-dock-root {
      position: fixed; right: 16px; bottom: 16px; z-index: 8800;
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
    }
    .rfk-toast-stack {
      display: flex; flex-direction: column; align-items: flex-end; gap: 6px;
      pointer-events: none; max-width: 280px;
    }
    .rfk-reaction-toast {
      background: rgba(17, 22, 35, 0.94); border: 1px solid rgba(229,184,92,0.45);
      color: #f5f3ee; padding: 8px 13px; border-radius: 10px;
      font-size: 13px; font-weight: 600; box-shadow: 0 10px 26px rgba(0,0,0,0.45);
      animation: rfkPop 0.22s ease-out;
    }
    @keyframes rfkPop {
      from { opacity: 0; transform: translateY(8px) scale(0.96); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .rfk-dock-bar {
      display: flex; align-items: center; gap: 6px;
      background: rgba(15, 20, 32, 0.94); border: 1px solid rgba(229,184,92,0.4);
      border-radius: 12px; padding: 6px 8px;
      box-shadow: 0 14px 36px rgba(0,0,0,0.55);
      backdrop-filter: blur(12px);
    }
    .rfk-dock-pill {
      height: 34px; padding: 0 11px; border-radius: 8px; border: none;
      background: rgba(255,255,255,0.06); color: #f5f3ee;
      font-size: 12px; font-weight: 700; cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
    }
    .rfk-dock-pill:hover { background: rgba(229,184,92,0.18); color: #f3cf7a; }
    .rfk-dock-pill.gold { background: #e5b85c; color: #0a0d14; }
    .rfk-dock-panel {
      width: 320px; max-width: calc(100vw - 32px);
      background: #111623; border: 1px solid rgba(229,184,92,0.36);
      border-radius: 14px; overflow: hidden;
      box-shadow: 0 22px 54px rgba(0,0,0,0.65);
      display: none; flex-direction: column;
    }
    .rfk-dock-panel.open { display: flex; }
    .rfk-dock-panel-head {
      padding: 11px 14px; background: #0c101a;
      border-bottom: 1px solid rgba(255,255,255,0.08);
      display: flex; align-items: center; justify-content: space-between;
      font-size: 12px; font-weight: 700; color: #e5b85c;
    }
    .rfk-rx-grid {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
      padding: 10px; border-bottom: 1px solid rgba(255,255,255,0.07);
    }
    .rfk-rx-btn {
      padding: 7px 6px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1);
      background: #0b0e16; color: #f5f3ee; font-size: 11px; font-weight: 600;
      cursor: pointer; text-align: center;
    }
    .rfk-rx-btn:hover { border-color: #e5b85c; background: rgba(229,184,92,0.12); }
    .rfk-chat-list {
      height: 190px; overflow-y: auto; padding: 10px 12px;
      display: flex; flex-direction: column; gap: 7px; font-size: 12px;
    }
    .rfk-chat-msg {
      background: rgba(255,255,255,0.04); border-radius: 8px; padding: 7px 9px;
      line-height: 1.4; color: #e2e8f0;
    }
    .rfk-chat-msg strong { color: #e5b85c; margin-right: 5px; }
    .rfk-chat-form {
      display: flex; gap: 6px; padding: 9px 10px;
      border-top: 1px solid rgba(255,255,255,0.08); background: #0c101a;
    }
    .rfk-chat-input {
      flex: 1; min-width: 0; height: 34px; border-radius: 8px;
      border: 1px solid rgba(255,255,255,0.14); background: #090c13;
      color: #f5f3ee; padding: 0 10px; font-size: 12px;
    }
    @media (max-width: 640px) {
      .rfk-dock-root { right: 10px; bottom: 68px; }
    }
  `;
  document.head.appendChild(style);
}

export function openShareRoomModal({
  gameTitle,
  roomName,
  game,
  gamePath,
  roomCode,
  subtitle = 'Envie o link ou escaneie o QR Code para entrar direto na sala.',
}) {
  injectFriendsKitStyles();
  const existing = document.getElementById('rfk-share-modal');
  if (existing) existing.remove();

  const resolvedTitle = gameTitle || roomName || game || 'Sala com Amigos';
  const { joinUrl, watchUrl } = buildRoomLinks(gamePath, roomCode);
  const qrSvg = generateQrSvg(joinUrl, { pixelSize: 184 });

  const backdrop = document.createElement('div');
  backdrop.id = 'rfk-share-modal';
  backdrop.className = 'rfk-modal-backdrop';
  backdrop.innerHTML = `
    <div class="rfk-modal-card" role="dialog" aria-modal="true" aria-label="Convidar amigos para a sala">
      <div class="rfk-modal-head">
        <div>
          <h3 class="rfk-modal-title">Convidar para ${resolvedTitle}</h3>
          <div style="font-size:12px;color:#a8b0be;margin-top:2px;">${subtitle}</div>
        </div>
        <button type="button" class="rfk-close-btn" id="rfk-close-share" aria-label="Fechar">&times;</button>
      </div>
      <div class="rfk-qr-wrap">
        <div>${qrSvg}</div>
        <div class="rfk-code-big">${roomCode}</div>
        <div class="rfk-link-box" id="rfk-join-url-box">${joinUrl}</div>
      </div>
      <div class="rfk-actions-row">
        <button type="button" class="rfk-btn rfk-btn-gold" id="rfk-copy-join">Copiar Link da Sala</button>
        <button type="button" class="rfk-btn rfk-btn-ghost" id="rfk-copy-watch">Link de Espectador</button>
      </div>
      <div id="rfk-share-feedback" style="margin-top:10px;min-height:18px;font-size:12px;color:#10b981;text-align:center;font-weight:600;"></div>
    </div>
  `;

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.remove();
  });
  document.body.appendChild(backdrop);

  const feedback = backdrop.querySelector('#rfk-share-feedback');
  backdrop.querySelector('#rfk-close-share').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#rfk-copy-join').addEventListener('click', async () => {
    const ok = await copyToClipboard(joinUrl);
    feedback.textContent = ok ? 'Link direto da sala copiado! Envie para seus amigos.' : 'Copie o link acima manualmente.';
  });
  backdrop.querySelector('#rfk-copy-watch').addEventListener('click', async () => {
    const ok = await copyToClipboard(watchUrl);
    feedback.textContent = ok ? 'Link de espectador ao vivo copiado!' : 'Copie o link acima manualmente.';
  });
}

let activeDockHandle = null;

export function unmountRoomSocialDock() {
  if (activeDockHandle) {
    activeDockHandle.destroy();
    activeDockHandle = null;
  }
}

export function mountRoomSocialDock({
  roomKey,
  gameTitle,
  roomLabel,
  gamePath,
  roomCode,
  playerName = 'Jogador',
  isSpectator = false,
  onShareClick = null,
  onSpectatorCount = null,
}) {
  unmountRoomSocialDock();
  injectFriendsKitStyles();

  const identity = getActivePlayerIdentity();
  const displayName = String(
    (typeof playerName === 'string' && playerName.trim()) || identity.nickname || 'Jogador'
  ).slice(0, 32);
  const avatar = identity.avatar || '🦊';
  const handle = identity.handle || '';
  const derivedCode = roomCode || String(roomKey || '').split(':').slice(1).join(':') || 'SALA';
  const headerTitle = roomLabel || `Sala ${derivedCode}`;

  const root = document.createElement('div');
  root.className = 'rfk-dock-root';
  root.id = 'rfk-social-dock';

  root.innerHTML = `
    <div class="rfk-toast-stack" id="rfk-toast-stack"></div>
    <div class="rfk-dock-panel" id="rfk-dock-panel">
      <div class="rfk-dock-panel-head">
        <span>${headerTitle} · ${isSpectator ? 'Espectador' : 'Ao Vivo'}</span>
        <span id="rfk-panel-presence">0 assistindo</span>
      </div>
      <div class="rfk-rx-grid" id="rfk-rx-grid">
        ${DEFAULT_REACTIONS.map(
          (r) => `<button type="button" class="rfk-rx-btn" data-rx="${r.id}">${r.emoji} ${r.label}</button>`
        ).join('')}
      </div>
      <div class="rfk-chat-list" id="rfk-chat-list">
        <div style="color:#70798b;font-size:12px;">Chat da sala conectado. Mande uma mensagem ou reação rápida!</div>
      </div>
      <form class="rfk-chat-form" id="rfk-chat-form">
        <input class="rfk-chat-input" id="rfk-chat-input" type="text" maxlength="160" placeholder="Falar com a sala..." autocomplete="off" />
        <button type="submit" class="rfk-btn rfk-btn-gold" style="min-height:34px;padding:0 12px;">Enviar</button>
      </form>
    </div>
    <div class="rfk-dock-bar">
      <button type="button" class="rfk-dock-pill gold" id="rfk-btn-share" title="Link direto e QR Code">Convidar / QR</button>
      <button type="button" class="rfk-dock-pill" id="rfk-btn-toggle">Chat &amp; Reações <span id="rfk-unread" style="display:none;background:#e11d48;color:#fff;padding:1px 6px;border-radius:999px;font-size:10px;">0</span></button>
      <span class="rfk-dock-pill" id="rfk-spec-badge" style="cursor:default;">👁 0</span>
    </div>
  `;

  document.body.appendChild(root);

  const panel = root.querySelector('#rfk-dock-panel');
  const chatList = root.querySelector('#rfk-chat-list');
  const chatForm = root.querySelector('#rfk-chat-form');
  const chatInput = root.querySelector('#rfk-chat-input');
  const toastStack = root.querySelector('#rfk-toast-stack');
  const unreadEl = root.querySelector('#rfk-unread');
  const specBadge = root.querySelector('#rfk-spec-badge');
  const panelPresence = root.querySelector('#rfk-panel-presence');

  const seenMsgIds = new Set();
  let unread = 0;

  function showReactionToast(text) {
    const toast = document.createElement('div');
    toast.className = 'rfk-reaction-toast';
    toast.textContent = text;
    toastStack.appendChild(toast);
    setTimeout(() => toast.remove(), 3400);
  }

  function appendChatMessage(msg) {
    if (!msg || !msg.id || seenMsgIds.has(msg.id)) return;
    seenMsgIds.add(msg.id);
    if (seenMsgIds.size === 1) chatList.innerHTML = '';
    const item = document.createElement('div');
    item.className = 'rfk-chat-msg';
    const strong = document.createElement('strong');
    strong.textContent = `${msg.avatar || '🦊'} ${msg.sender}${msg.handle ? ` (@${msg.handle})` : ''}:`;
    const body = document.createTextNode(` ${msg.text}`);
    item.append(strong, body);
    chatList.appendChild(item);
    chatList.scrollTop = chatList.scrollHeight;
  }

  function updatePresence(data) {
    const specs = Number(data?.spectators || 0);
    specBadge.textContent = `👁 ${specs}`;
    panelPresence.textContent = `${specs} assistindo`;
    if (typeof onSpectatorCount === 'function') onSpectatorCount(specs);
  }

  root.querySelector('#rfk-btn-share').addEventListener('click', () => {
    if (typeof onShareClick === 'function') {
      onShareClick();
    } else {
      openShareRoomModal({ gameTitle: gameTitle || headerTitle, gamePath, roomCode: derivedCode });
    }
  });

  root.querySelector('#rfk-btn-toggle').addEventListener('click', () => {
    const isOpen = panel.classList.toggle('open');
    if (isOpen) {
      unread = 0;
      unreadEl.style.display = 'none';
      chatList.scrollTop = chatList.scrollHeight;
    }
  });

  root.querySelectorAll('.rfk-rx-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const reactionId = btn.dataset.rx;
      try {
        await fetch(`/api/arena/social/${encodeURIComponent(roomKey)}/reaction`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sender: displayName, avatar, reactionId }),
        });
      } catch {
        // ignore
      }
    });
  });

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    chatInput.value = '';
    try {
      await fetch(`/api/arena/social/${encodeURIComponent(roomKey)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: displayName, handle, avatar, text }),
      });
    } catch {
      // ignore
    }
  });

  const sseUrl = `/api/arena/social/${encodeURIComponent(roomKey)}/stream?spectator=${isSpectator ? '1' : '0'}&name=${encodeURIComponent(displayName)}`;
  const es = new EventSource(sseUrl);

  es.addEventListener('init', (e) => {
    try {
      const data = JSON.parse(e.data);
      updatePresence(data);
      if (Array.isArray(data.messages)) {
        data.messages.forEach(appendChatMessage);
      }
    } catch {
      // ignore
    }
  });

  es.addEventListener('presence', (e) => {
    try {
      updatePresence(JSON.parse(e.data));
    } catch {
      // ignore
    }
  });

  es.addEventListener('chat', (e) => {
    try {
      const msg = JSON.parse(e.data);
      appendChatMessage(msg);
      if (!panel.classList.contains('open')) {
        unread++;
        unreadEl.textContent = String(unread);
        unreadEl.style.display = 'inline';
        showReactionToast(`${msg.avatar || '💬'} ${msg.sender}: ${msg.text}`);
      }
    } catch {
      // ignore
    }
  });

  es.addEventListener('reaction', (e) => {
    try {
      const rx = JSON.parse(e.data);
      showReactionToast(`${rx.emoji} ${rx.sender}: ${rx.label}`);
    } catch {
      // ignore
    }
  });

  const handleObj = {
    destroy() {
      try {
        es.close();
      } catch {
        // ignore
      }
      root.remove();
    },
  };
  activeDockHandle = handleObj;
  return handleObj;
}
