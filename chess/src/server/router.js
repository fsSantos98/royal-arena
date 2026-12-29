import {
  getProfile, getRecentTransactions, updateUsername, topupCoins,
  listGames, getGameById,
} from './profileStore.js';
import {
  startGame, getGameState, attachGameStream, makePlayerMove,
  resignGame, handleDrawAction, getGameHint, toggleCoach,
  listOpenings, startOpeningSession, makeOpeningMove,
  getNextPuzzle, attemptPuzzle, getPuzzleHint, getPuzzleStats,
} from './gameManager.js';
import {
  listTournaments, getTournament, createTournament, startNextRound, forfeitTournament,
} from './tournamentManager.js';
import {
  getNetworkInfo, listRooms, createRoom, joinRoom, attachRoomStream,
  makeRoomMove, resignRoom, requestRematch, leaveRoom,
  offerRoomDraw, respondRoomDraw, requestRoomTakeback, respondRoomTakeback,
} from './roomManager.js';
import { getPersonalities } from './aiBridge.js';

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendOk(res, data, statusCode = 200) {
  sendJson(res, statusCode, { ok: true, data });
}

function sendError(res, err) {
  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const message = err.message || 'Erro interno do servidor';
  sendJson(res, statusCode, { ok: false, error: { code, message } });
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(Object.assign(new Error('Payload muito grande'), { statusCode: 413, code: 'PAYLOAD_TOO_LARGE' }));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('JSON inválido'), { statusCode: 400, code: 'INVALID_JSON' }));
      }
    });
    req.on('error', reject);
  });
}

export async function handleApiRequest(req, res, url, port = 3001) {
  const method = req.method.toUpperCase();
  const pathname = url.pathname;

  try {
    // --- Profile & Economy ---
    if (pathname === '/api/profile' && method === 'GET') {
      return sendOk(res, { profile: getProfile(), recentTransactions: getRecentTransactions(20) });
    }
    if (pathname === '/api/profile' && method === 'PATCH') {
      const body = await readBody(req);
      return sendOk(res, { profile: updateUsername(body.username) });
    }
    if (pathname === '/api/profile/topup' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, topupCoins(body.amount));
    }

    // --- Bots catalog ---
    if (pathname === '/api/bots' && method === 'GET') {
      const personalities = await getPersonalities();
      return sendOk(res, { bots: Object.values(personalities) });
    }

    // --- Game & Coach ---
    if (pathname === '/api/game/start' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, await startGame(body));
    }
    if (pathname === '/api/game/state' && method === 'GET') {
      const gameId = url.searchParams.get('gameId');
      return sendOk(res, getGameState(gameId));
    }
    if (pathname === '/api/game/stream' && method === 'GET') {
      const gameId = url.searchParams.get('gameId');
      return attachGameStream(gameId, res);
    }
    if (pathname === '/api/game/move' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, await makePlayerMove(body.gameId, body));
    }
    if (pathname === '/api/game/resign' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, resignGame(body.gameId));
    }
    if (pathname === '/api/game/draw' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, await handleDrawAction(body.gameId, body.action));
    }
    if (pathname === '/api/game/hint' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, await getGameHint(body.gameId));
    }
    if (pathname === '/api/game/coach/toggle' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, toggleCoach(body.gameId, body.enabled));
    }

    // --- Openings Trainer ---
    if (pathname === '/api/openings' && method === 'GET') {
      return sendOk(res, { openings: await listOpenings() });
    }
    if (pathname === '/api/openings/start' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, await startOpeningSession(body));
    }
    if (pathname === '/api/openings/move' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, makeOpeningMove(body));
    }

    // --- Puzzles Trainer ---
    if (pathname === '/api/puzzles/next' && method === 'GET') {
      const theme = url.searchParams.get('theme') || 'ALL';
      const ratingRange = url.searchParams.get('ratingRange') || undefined;
      return sendOk(res, await getNextPuzzle({ theme, ratingRange }));
    }
    if (pathname === '/api/puzzles/stats' && method === 'GET') {
      return sendOk(res, getPuzzleStats());
    }
    let match = pathname.match(/^\/api\/puzzles\/([^/]+)\/attempt$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, await attemptPuzzle(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/puzzles\/([^/]+)\/hint$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, await getPuzzleHint(decodeURIComponent(match[1]), body));
    }

    // --- Tournaments ---
    if (pathname === '/api/tournaments' && method === 'GET') {
      return sendOk(res, listTournaments());
    }
    if (pathname === '/api/tournaments/create' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, createTournament(body));
    }
    match = pathname.match(/^\/api\/tournaments\/([^/]+)$/);
    if (match && method === 'GET') {
      return sendOk(res, getTournament(decodeURIComponent(match[1])));
    }
    match = pathname.match(/^\/api\/tournaments\/([^/]+)\/next-round$/);
    if (match && method === 'POST') {
      return sendOk(res, await startNextRound(decodeURIComponent(match[1])));
    }
    match = pathname.match(/^\/api\/tournaments\/([^/]+)\/forfeit$/);
    if (match && method === 'POST') {
      return sendOk(res, forfeitTournament(decodeURIComponent(match[1])));
    }

    // --- Games History & Replay ---
    if (pathname === '/api/games' && method === 'GET') {
      const limit = url.searchParams.get('limit');
      const offset = url.searchParams.get('offset');
      const mode = url.searchParams.get('mode') || 'ALL';
      return sendOk(res, listGames({ limit, offset, mode }));
    }
    match = pathname.match(/^\/api\/games\/([^/]+)\/pgn$/);
    if (match && method === 'GET') {
      const game = getGameById(decodeURIComponent(match[1]));
      if (!game) {
        return sendError(res, Object.assign(new Error('Partida não encontrada'), { statusCode: 404, code: 'GAME_NOT_FOUND' }));
      }
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="royal-chess-${game.id.slice(0, 8)}.pgn"`,
      });
      return res.end(game.pgn);
    }
    match = pathname.match(/^\/api\/games\/([^/]+)$/);
    if (match && method === 'GET') {
      const game = getGameById(decodeURIComponent(match[1]));
      if (!game) {
        return sendError(res, Object.assign(new Error('Partida não encontrada'), { statusCode: 404, code: 'GAME_NOT_FOUND' }));
      }
      return sendOk(res, { game });
    }

    // --- Network Info & LAN Rooms ---
    if (pathname === '/api/network-info' && method === 'GET') {
      return sendOk(res, getNetworkInfo(port));
    }
    if (pathname === '/api/rooms' && method === 'GET') {
      return sendOk(res, listRooms());
    }
    if (pathname === '/api/rooms' && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, createRoom(body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/join$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, joinRoom(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/stream$/);
    if (match && method === 'GET') {
      const token = url.searchParams.get('token');
      const spectator = url.searchParams.get('spectator') === '1';
      return attachRoomStream(decodeURIComponent(match[1]), token, res, { spectator });
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/move$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, makeRoomMove(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/draw-offer$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, offerRoomDraw(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/draw-respond$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, respondRoomDraw(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/takeback-request$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, requestRoomTakeback(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/takeback-respond$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, respondRoomTakeback(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/resign$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, resignRoom(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/rematch$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, requestRematch(decodeURIComponent(match[1]), body));
    }
    match = pathname.match(/^\/api\/rooms\/([^/]+)\/leave$/);
    if (match && method === 'POST') {
      const body = await readBody(req);
      return sendOk(res, leaveRoom(decodeURIComponent(match[1]), body));
    }

    return sendError(res, Object.assign(new Error(`Rota não encontrada: ${method} ${pathname}`), {
      statusCode: 404,
      code: 'NOT_FOUND',
    }));
  } catch (err) {
    return sendError(res, err);
  }
}
