/**
 * HTTP REST Client for Texas Hold'em No-Limit & GTO Trainer API.
 */

export const API_PREFIX = window.location.pathname.startsWith('/poker') ? '/poker' : '';

async function request(url, options = {}) {
  const targetUrl = url.startsWith('/api/') ? `${API_PREFIX}${url}` : url;
  const res = await fetch(targetUrl, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Resposta inválida do servidor (HTTP ${res.status})`);
  }

  if (!res.ok || !data || data.ok === false) {
    const errObj = data?.error || {};
    const err = new Error(errObj.message || `Erro HTTP ${res.status}`);
    err.code = errObj.code || 'API_ERROR';
    err.status = res.status;
    throw err;
  }

  return data;
}

export const api = {
  // Wallet endpoints
  getWallet() {
    return request('/api/wallet', { method: 'GET' });
  },

  topUpWallet(amount) {
    return request('/api/wallet/topup', {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
  },

  getWalletHistory(limit = 100) {
    return request(`/api/wallet/history?limit=${encodeURIComponent(limit)}`, {
      method: 'GET',
    });
  },

  // Game endpoints
  getGameState() {
    return request('/api/game/state', { method: 'GET' });
  },

  startGame(payload) {
    return request('/api/game/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  sendAction(action, amount) {
    const body = { action };
    if (amount !== undefined && amount !== null) {
      body.amount = Number(amount);
    }
    return request('/api/game/action', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  aiStep() {
    return request('/api/game/ai-step', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  nextHand() {
    return request('/api/game/next-hand', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  rebuy(amount) {
    return request('/api/game/rebuy', {
      method: 'POST',
      body: JSON.stringify({ amount: Number(amount) }),
    });
  },

  cashout() {
    return request('/api/game/cashout', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  rabbitHunt() {
    return request('/api/game/rabbit-hunt', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  setRunItTwice(enabled) {
    return request('/api/game/run-it-twice', {
      method: 'POST',
      body: JSON.stringify({ enabled: Boolean(enabled) }),
    });
  },

  // Coach GTO & Hand History endpoints
  getCoachRanges(position = 'BTN') {
    return request(`/api/coach/ranges?position=${encodeURIComponent(position)}`, {
      method: 'GET',
    });
  },

  getHands(grade = 'ALL', limit = 50) {
    return request(
      `/api/hands?grade=${encodeURIComponent(grade)}&limit=${encodeURIComponent(limit)}`,
      { method: 'GET' }
    );
  },

  getHandById(id) {
    return request(`/api/hands/${encodeURIComponent(id)}`, { method: 'GET' });
  },

  // Multiplayer LAN endpoints
  getNetworkInfo() {
    return request('/api/network-info', { method: 'GET' });
  },

  getRooms() {
    return request('/api/rooms', { method: 'GET' });
  },

  createRoom(payload) {
    return request('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  joinRoom(idOrCode, payload) {
    return request(`/api/rooms/${encodeURIComponent(idOrCode)}/join`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  roomAction(roomId, playerId, action, amount) {
    const body = { playerId, action };
    if (amount !== undefined && amount !== null) {
      body.amount = Number(amount);
    }
    return request(`/api/rooms/${encodeURIComponent(roomId)}/action`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  roomNextHand(roomId, playerId) {
    return request(`/api/rooms/${encodeURIComponent(roomId)}/next-hand`, {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    });
  },

  roomRebuy(roomId, playerId, amount) {
    return request(`/api/rooms/${encodeURIComponent(roomId)}/rebuy`, {
      method: 'POST',
      body: JSON.stringify({ playerId, amount }),
    });
  },

  leaveRoom(roomId, playerId) {
    return request(`/api/rooms/${encodeURIComponent(roomId)}/leave`, {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    });
  },
};
