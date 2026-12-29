/**
 * Royal Chess Arena — REST & SSE API Client
 * Strictly follows the contracts defined in ARCHITECTURE.md
 */

export const API_PREFIX = window.location.pathname.startsWith('/chess') ? '/chess' : '';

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
  updateUsername: (username) => request('PATCH', '/api/profile', { username }),
  topupCoins: (amount = 500) => request('POST', '/api/profile/topup', { amount }),

  // 7.2 Partida & Coach
  startGame: (payload) => request('POST', '/api/game/start', payload),
  getGameState: (gameId) =>
    request('GET', gameId ? `/api/game/state?gameId=${encodeURIComponent(gameId)}` : '/api/game/state'),
  makeMove: (payload) => request('POST', '/api/game/move', payload),
  resignGame: (gameId) => request('POST', '/api/game/resign', { gameId }),
  drawGame: (gameId, action) => request('POST', '/api/game/draw', { gameId, action }),
  getHint: (gameId) => request('POST', '/api/game/hint', { gameId }),
  toggleCoach: (gameId, enabled) => request('POST', '/api/game/coach/toggle', { gameId, enabled }),

  // 7.3 Treinador de Aberturas
  getOpenings: () => request('GET', '/api/openings'),
  startOpening: (openingId, color = 'w') => request('POST', '/api/openings/start', { openingId, color }),
  makeOpeningMove: (payload) => request('POST', '/api/openings/move', payload),

  // 7.4 Puzzles Táticos
  getNextPuzzle: (theme = 'ALL', ratingRange = '') => {
    const params = new URLSearchParams();
    if (theme) params.set('theme', theme);
    if (ratingRange) params.set('ratingRange', ratingRange);
    return request('GET', `/api/puzzles/next?${params.toString()}`);
  },
  getPuzzleStats: () => request('GET', '/api/puzzles/stats'),
  attemptPuzzle: (puzzleId, payload) =>
    request('POST', `/api/puzzles/${encodeURIComponent(puzzleId)}/attempt`, payload),
  hintPuzzle: (puzzleId, moveIndex) =>
    request('POST', `/api/puzzles/${encodeURIComponent(puzzleId)}/hint`, { moveIndex }),

  // 7.5 Torneios
  getTournaments: () => request('GET', '/api/tournaments'),
  createTournament: (payload) => request('POST', '/api/tournaments/create', payload),
  getTournament: (id) => request('GET', `/api/tournaments/${encodeURIComponent(id)}`),
  nextTournamentRound: (id) => request('POST', `/api/tournaments/${encodeURIComponent(id)}/next-round`, {}),
  forfeitTournament: (id) => request('POST', `/api/tournaments/${encodeURIComponent(id)}/forfeit`, {}),

  // 7.6 Histórico & Replay
  getGames: (limit = 20, offset = 0, mode = 'ALL') => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset), mode });
    return request('GET', `/api/games?${params.toString()}`);
  },
  getGameDetail: (id) => request('GET', `/api/games/${encodeURIComponent(id)}`),
  getGamePgnUrl: (id) => `${API_PREFIX}/api/games/${encodeURIComponent(id)}/pgn`,

  // 7.7 Multiplayer LAN & Rede
  getNetworkInfo: () => request('GET', '/api/network-info'),
  getRooms: () => request('GET', '/api/rooms'),
  createRoom: (payload) => request('POST', '/api/rooms', payload),
  joinRoom: (code, guestName, playerToken = null) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/join`, { guestName, ...(playerToken ? { playerToken } : {}) }),
  makeRoomMove: (code, payload) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/move`, payload),
  offerRoomDraw: (code, token) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/draw-offer`, { token }),
  respondRoomDraw: (code, token, accept) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/draw-respond`, { token, accept }),
  requestRoomTakeback: (code, token) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/takeback-request`, { token }),
  respondRoomTakeback: (code, token, accept) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/takeback-respond`, { token, accept }),
  resignRoom: (code, token) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/resign`, { token }),
  rematchRoom: (code, token) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/rematch`, { token }),
  leaveRoom: (code, token) =>
    request('POST', `/api/rooms/${encodeURIComponent(code)}/leave`, { token }),

  // 7.8 Royal Arena Cross-Game Events
  sendArenaEvent: (type, value = 1) =>
    fetch('/api/arena/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, value }),
    }).catch(() => null),
};

/**
 * Gerenciador SSE com reconexão automática e dispatch tipado de eventos.
 */
export function createSseStream(url, handlers = {}) {
  let source = null;
  let closed = false;

  const connect = () => {
    if (closed) return;
    const targetUrl = url.startsWith('/api/') ? `${API_PREFIX}${url}` : url;
    source = new EventSource(targetUrl);

    const bindEvent = (name) => {
      source.addEventListener(name, (ev) => {
        if (typeof handlers[name] !== 'function') return;
        try {
          const data = JSON.parse(ev.data);
          handlers[name](data);
        } catch {
          handlers[name](ev.data);
        }
      });
    };

    ['state', 'clock', 'coach', 'gameover', 'room_state', 'move', 'rematch', 'draw_offer', 'takeback_offer', 'ping'].forEach(bindEvent);

    source.onopen = () => {
      if (typeof handlers.onOpen === 'function') handlers.onOpen();
    };

    source.onerror = (err) => {
      if (typeof handlers.onError === 'function') handlers.onError(err);
    };
  };

  connect();

  return {
    close() {
      closed = true;
      if (source) {
        source.close();
        source = null;
      }
    },
  };
}
