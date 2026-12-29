import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultWalletStore, WalletError } from './walletStore.js';
import { defaultSessionManager, GameError } from './sessionManager.js';
import { defaultHandHistoryStore } from './handHistoryStore.js';
import { defaultRoomManager } from './roomManager.js';
import { getGtoRangeMatrix, VALID_POSITIONS } from '../ai/ranges.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', '..', 'public');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
});

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;
  const MAX_BYTES = 1024 * 1024;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BYTES) {
      throw new GameError('PAYLOAD_TOO_LARGE', 'Corpo da requisição excede 1MB.', 400);
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};

  try {
    return JSON.parse(raw);
  } catch {
    throw new GameError('INVALID_JSON', 'JSON inválido no corpo da requisição.', 400);
  }
}

async function serveStatic(res, pathname) {
  let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  relPath = decodeURIComponent(relPath);
  const fullPath = path.resolve(PUBLIC_DIR, relPath);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, {
      ok: false,
      error: { code: 'FORBIDDEN', message: 'Acesso negado.' }
    });
    return;
  }

  try {
    const stat = await fs.stat(fullPath);
    if (stat.isDirectory()) {
      const indexFile = path.join(fullPath, 'index.html');
      const content = await fs.readFile(indexFile);
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
      res.end(content);
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(fullPath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch (err) {
    if (err.code === 'ENOENT') {
      sendJson(res, 404, {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' }
      });
      return;
    }
    throw err;
  }
}

export function createRequestHandler(
  walletStore = defaultWalletStore,
  sessionManager = defaultSessionManager,
  roomManager = defaultRoomManager,
  handHistoryStore = undefined
) {
  const resolvedHandStore =
    handHistoryStore !== undefined
      ? handHistoryStore
      : sessionManager.handHistoryStore || defaultHandHistoryStore;

  return async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = (req.method || 'GET').toUpperCase();

      if (pathname.startsWith('/api/')) {
        if (method === 'OPTIONS') {
          res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
          });
          res.end();
          return;
        }

        if (method === 'GET' && pathname === '/api/wallet') {
          const wallet = await walletStore.getWallet();
          sendJson(res, 200, { ok: true, wallet });
          return;
        }

        if (method === 'POST' && pathname === '/api/wallet/topup') {
          const body = await readJsonBody(req);
          const wallet = await walletStore.topUp(body.amount);
          sendJson(res, 200, { ok: true, wallet });
          return;
        }

        if (method === 'GET' && pathname === '/api/wallet/history') {
          const limit = url.searchParams.get('limit') || 100;
          const points = await walletStore.getHistory(limit);
          sendJson(res, 200, { ok: true, points });
          return;
        }

        if (method === 'GET' && pathname === '/api/game/state') {
          const gameState = sessionManager.getGameState();
          sendJson(res, 200, { ok: true, gameState });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/start') {
          const body = await readJsonBody(req);
          const result = await sessionManager.startSession(body);
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/action') {
          const body = await readJsonBody(req);
          if (!body.action) {
            throw new GameError('MISSING_ACTION', 'O campo "action" é obrigatório.', 400);
          }
          const result = await sessionManager.handleAction(body.action, body.amount);
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/ai-step') {
          await readJsonBody(req);
          const result = await sessionManager.stepAi();
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/next-hand') {
          await readJsonBody(req);
          const result = await sessionManager.nextHand();
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/rebuy') {
          const body = await readJsonBody(req);
          const result = await sessionManager.rebuy(body.amount);
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/cashout') {
          await readJsonBody(req);
          const result = await sessionManager.cashout();
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/rabbit-hunt') {
          await readJsonBody(req);
          const result = sessionManager.rabbitHunt();
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'POST' && pathname === '/api/game/run-it-twice') {
          const body = await readJsonBody(req);
          const result = sessionManager.setRunItTwice(Boolean(body.enabled));
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (method === 'GET' && pathname === '/api/coach/ranges') {
          const position = url.searchParams.get('position') || 'BTN';
          const rangeData = getGtoRangeMatrix(position);
          if (!rangeData) {
            throw new GameError(
              'INVALID_POSITION',
              `Posição inválida: ${position}. Use: ${VALID_POSITIONS.join(', ')}.`,
              400
            );
          }
          sendJson(res, 200, { ok: true, ...rangeData });
          return;
        }

        if (method === 'GET' && pathname === '/api/hands') {
          const grade = url.searchParams.get('grade') || 'ALL';
          const limit = url.searchParams.get('limit') || 50;
          const hands = resolvedHandStore.listHands({ grade, limit });
          sendJson(res, 200, { ok: true, hands });
          return;
        }

        const handMatch = pathname.match(/^\/api\/hands\/([^/]+)$/);
        if (method === 'GET' && handMatch) {
          const handId = decodeURIComponent(handMatch[1]);
          const hand = resolvedHandStore.getHandById(handId);
          if (!hand) {
            throw new GameError('HAND_NOT_FOUND', `Mão não encontrada: ${handId}`, 404);
          }
          sendJson(res, 200, { ok: true, hand });
          return;
        }

        if (method === 'GET' && pathname === '/api/network-info') {
          const nets = os.networkInterfaces();
          const localIps = [];
          for (const ifaces of Object.values(nets)) {
            for (const iface of ifaces || []) {
              if (iface.family === 'IPv4' && !iface.internal) {
                localIps.push(iface.address);
              }
            }
          }
          const port = req.socket?.localPort || Number(process.env.PORT) || 3000;
          const primaryIp = localIps[0] || '127.0.0.1';
          sendJson(res, 200, {
            ok: true,
            port,
            localIps,
            primaryUrl: `http://${primaryIp}:${port}`
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/rooms') {
          const rooms = roomManager.listRooms();
          sendJson(res, 200, { ok: true, rooms });
          return;
        }

        if (method === 'POST' && pathname === '/api/rooms') {
          const body = await readJsonBody(req);
          const result = roomManager.createRoom(body);
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        const roomActionMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/(join|events|action|next-hand|leave|rebuy)$/);
        if (roomActionMatch) {
          const roomId = decodeURIComponent(roomActionMatch[1]);
          const subRoute = roomActionMatch[2];

          if (method === 'GET' && subRoute === 'events') {
            const playerId = url.searchParams.get('playerId');
            const spectator = url.searchParams.get('spectator') === '1';
            roomManager.subscribeEvents(roomId, playerId, req, res, { spectator });
            return;
          }

          if (method === 'POST' && subRoute === 'join') {
            const body = await readJsonBody(req);
            const result = roomManager.joinRoom(roomId, body);
            sendJson(res, 200, { ok: true, ...result });
            return;
          }

          if (method === 'POST' && subRoute === 'action') {
            const body = await readJsonBody(req);
            if (!body.action) {
              throw new GameError('MISSING_ACTION', 'O campo "action" é obrigatório.', 400);
            }
            const result = roomManager.handleAction(roomId, body);
            sendJson(res, 200, { ok: true, ...result });
            return;
          }

          if (method === 'POST' && subRoute === 'next-hand') {
            const body = await readJsonBody(req);
            const result = roomManager.nextHand(roomId, body);
            sendJson(res, 200, { ok: true, ...result });
            return;
          }

          if (method === 'POST' && subRoute === 'rebuy') {
            const body = await readJsonBody(req);
            const result = roomManager.rebuyRoom(roomId, body);
            sendJson(res, 200, { ok: true, ...result });
            return;
          }

          if (method === 'POST' && subRoute === 'leave') {
            const body = await readJsonBody(req);
            const result = roomManager.leaveRoom(roomId, body);
            sendJson(res, 200, { ok: true, ...result });
            return;
          }
        }

        sendJson(res, 404, {
          ok: false,
          error: { code: 'ENDPOINT_NOT_FOUND', message: `Rota não encontrada: ${method} ${pathname}` }
        });
        return;
      }

      if (method === 'GET' || method === 'HEAD') {
        await serveStatic(res, pathname);
        return;
      }

      sendJson(res, 405, {
        ok: false,
        error: { code: 'METHOD_NOT_ALLOWED', message: 'Método não permitido.' }
      });
    } catch (err) {
      if (err instanceof WalletError || err instanceof GameError) {
        sendJson(res, err.status || 400, {
          ok: false,
          error: { code: err.code, message: err.message }
        });
        return;
      }
      console.error('[Server Error]', err);
      sendJson(res, 500, {
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Erro interno no servidor.' }
      });
    }
  };
}
