/**
 * Royal Checkers Arena — REST & SSE API Client
 * Strictly aligned with checkers/ARCHITECTURE.md contracts.
 */

export const API_PREFIX =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/checkers')
    ? '/checkers'
    : '';

export class ApiError extends Error {
  constructor(code, message, status = 500) {
    super(message || 'Erro na requisição');
    this.name = 'ApiError';
    this.code = code || 'UNKNOWN_ERROR';
    this.status = status;
  }
}

async function request(method, url, body = undefined) {
  const options = {
    method,
    headers: { Accept: 'application/json' },
  };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const targetUrl = url.startsWith('/api/') ? `${API_PREFIX}${url}` : url;
  const res = await fetch(targetUrl, options);

  let json = null;
  try {
    json = await res.json();
  } catch {
    throw new ApiError('INVALID_JSON', `Resposta inválida do servidor (${res.status})`, res.status);
  }

  if (!res.ok || !json?.ok) {
    const code = json?.error?.code || `HTTP_${res.status}`;
    const msg = json?.error?.message || `Erro HTTP ${res.status}`;
    throw new ApiError(code, msg, res.status);
  }

  return json.data;
}

export const api = {
  // 7.1 Perfil & Economia
  getProfile: () => request('GET', '/api/profile'),
  topupCoins: (amount = 500) => request('POST', '/api/profile/topup', { amount }),

  // 7.2 Partidas Solo, Coach & Boss Rush
  startGame: (payload) => request('POST', '/api/game/start', payload),
  getGameState: (gameId) =>
    request('GET', gameId ? `/api/game/state?gameId=${encodeURIComponent(gameId)}` : '/api/game/state'),
  makeMove: (payload) => request('POST', '/api/game/move', payload),
  getHint: (gameId) => request('POST', '/api/game/hint', { gameId }),
  toggleCoach: (gameId, enabled) => request('POST', '/api/game/coach/toggle', { gameId, enabled }),
  resignGame: (gameId) => request('POST', '/api/game/resign', { gameId }),
  nextBossRushStage: (payload) => request('POST', '/api/game/boss-rush/next', payload),

  // 7.3 Puzzles Táticos
  getNextPuzzle: (theme = '', variant = 'BRAZILIAN') => {
    const params = new URLSearchParams();
    if (theme && theme !== 'ALL') params.set('theme', theme);
    if (variant) params.set('variant', variant);
    return request('GET', `/api/puzzles/next?${params.toString()}`);
  },
  getPuzzleHint: (puzzleId) =>
    request('POST', `/api/puzzles/${encodeURIComponent(puzzleId)}/hint`, {}),
  attemptPuzzle: (puzzleId, payload) =>
    request('POST', `/api/puzzles/${encodeURIComponent(puzzleId)}/attempt`, payload),

  // 7.4 Torneios Locais
  getTournaments: () => request('GET', '/api/tournaments'),
  createTournament: (payload) => request('POST', '/api/tournaments/create', payload),
  nextTournamentRound: (id) =>
    request('POST', `/api/tournaments/${encodeURIComponent(id)}/next-round`, {}),
  forfeitTournament: (id) =>
    request('POST', `/api/tournaments/${encodeURIComponent(id)}/forfeit`, {}),

  // 7.5 Histórico & Replay
  getGames: (limit = 20, offset = 0, variant = '') => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (variant && variant !== 'ALL') params.set('variant', variant);
    return request('GET', `/api/games?${params.toString()}`);
  },
  getGameDetail: (id) => request('GET', `/api/games/${encodeURIComponent(id)}`),

  // 7.6 Multiplayer LAN & Salas
  getNetworkInfo: () => request('GET', '/api/network-info'),
  getRooms: () => request('GET', '/api/rooms'),
  createRoom: (payload) => request('POST', '/api/rooms', payload),
  joinRoom: (code, guestName, playerToken = null) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/join`, { guestName, ...(playerToken ? { playerToken } : {}) }),
  makeRoomMove: (code, payload) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/move`, payload),
  offerRoomDraw: (code, playerToken) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/draw-offer`, { playerToken }),
  respondRoomDraw: (code, playerToken, accept) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/draw-respond`, { playerToken, accept }),
  requestRoomTakeback: (code, playerToken) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/takeback-request`, { playerToken }),
  respondRoomTakeback: (code, playerToken, accept) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/takeback-respond`, { playerToken, accept }),
  resignRoom: (code, playerToken) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/resign`, { playerToken }),
  rematchRoom: (code, playerToken) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/rematch`, { playerToken }),
  leaveRoom: (code, playerToken) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/leave`, { playerToken }),
};

/**
 * Disparo leve para eventos unificados do Portal Royal Strategy Arena.
 * Ignora silenciosamente erros quando executado fora do gateway unificado.
 */
export function emitArenaEvent(type, value = 1) {
  try {
    fetch('/api/arena/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, value }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // No-op em modo standalone
  }
}

/**
 * Cria cliente EventSource resiliente com reconexão exponencial.
 */
export function createSseStream(path, handlers = {}) {
  const fullUrl = path.startsWith('/api/') ? `${API_PREFIX}${path}` : path;
  let source = null;
  let closed = false;
  let attempt = 0;
  let retryTimer = null;

  function connect() {
    if (closed) return;
    source = new EventSource(fullUrl);

    source.onopen = () => {
      attempt = 0;
      handlers.onOpen?.();
    };

    for (const [eventName, fn] of Object.entries(handlers)) {
      if (eventName === 'onOpen' || eventName === 'onError' || typeof fn !== 'function') continue;
      source.addEventListener(eventName, (ev) => {
        try {
          const parsed = ev.data ? JSON.parse(ev.data) : null;
          fn(parsed, ev);
        } catch {
          fn(ev.data, ev);
        }
      });
    }

    source.onerror = (err) => {
      handlers.onError?.(err);
      if (source) {
        source.close();
        source = null;
      }
      if (!closed) {
        const delay = Math.min(12000, 900 * Math.pow(1.6, attempt));
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      }
    };
  }

  connect();

  return {
    close() {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (source) {
        source.close();
        source = null;
      }
    },
  };
}
