import { defaultArenaStore } from './arenaStore.js';
import { defaultSocialHub } from './socialHub.js';
import { defaultWalletStore } from '../poker/src/server/walletStore.js';
import { addCoinsTransaction } from '../chess/src/server/profileStore.js';
import { addCoinsTransaction as addCheckersCoins } from '../checkers/src/server/profileStore.js';

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

export async function handleArenaApi(req, res, url, store = defaultArenaStore, socialHub = defaultSocialHub) {
  const pathname = url.pathname;

  if (req.method === 'GET' && pathname === '/api/arena/summary') {
    return sendJson(res, 200, { ok: true, ...store.getSummary() });
  }

  if (req.method === 'GET' && pathname === '/api/arena/rooms') {
    return sendJson(res, 200, { ok: true, rooms: socialHub.listAllActiveRooms() });
  }

  if (req.method === 'GET' && pathname === '/api/arena/h2h') {
    const player = url.searchParams.get('player') || '';
    return sendJson(res, 200, { ok: true, rivalries: socialHub.listRivalries(player) });
  }

  if (req.method === 'POST' && pathname === '/api/arena/h2h') {
    const body = await readJson(req);
    const result = socialHub.recordRivalryMatch(body || {});
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const socialStreamMatch = pathname.match(/^\/api\/arena\/social\/([^/]+)\/stream$/);
  if (req.method === 'GET' && socialStreamMatch) {
    const roomKey = decodeURIComponent(socialStreamMatch[1]);
    const spectator = url.searchParams.get('spectator') === '1';
    const name = url.searchParams.get('name') || 'Visitante';
    const ok = socialHub.attachStream(roomKey, res, { spectator, name });
    if (!ok) {
      return sendJson(res, 400, { ok: false, error: 'Sala inválida.' });
    }
    return;
  }

  const socialChatMatch = pathname.match(/^\/api\/arena\/social\/([^/]+)\/chat$/);
  if (req.method === 'POST' && socialChatMatch) {
    const roomKey = decodeURIComponent(socialChatMatch[1]);
    const body = await readJson(req);
    const result = socialHub.postChat(roomKey, body || {});
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  const socialReactionMatch = pathname.match(/^\/api\/arena\/social\/([^/]+)\/reaction$/);
  if (req.method === 'POST' && socialReactionMatch) {
    const roomKey = decodeURIComponent(socialReactionMatch[1]);
    const body = await readJson(req);
    const result = socialHub.postReaction(roomKey, body || {});
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  if (req.method === 'POST' && pathname === '/api/arena/profile') {
    const body = await readJson(req);
    const summary = store.updateProfile(body || {});
    return sendJson(res, 200, { ok: true, ...summary });
  }

  if (req.method === 'POST' && pathname === '/api/arena/event') {
    const body = await readJson(req);
    const result = store.recordEvent({ type: body?.type, value: body?.value });
    return sendJson(res, 200, { ok: true, ...result });
  }

  const claimMatch = pathname.match(/^\/api\/arena\/missions\/([^/]+)\/claim$/);
  if (req.method === 'POST' && claimMatch) {
    const code = decodeURIComponent(claimMatch[1]);
    const result = store.claimMission(code);
    if (!result.ok) {
      return sendJson(res, 400, { ok: false, error: { code: 'CLAIM_FAILED', message: result.error } });
    }
    try {
      addCoinsTransaction('TRAINING_BONUS', result.rewardCoins, `Missão diária: ${code}`, code);
    } catch {
      // Ignore if chess DB is not initialized yet
    }
    try {
      addCheckersCoins('TRAINING_BONUS', result.rewardCoins, `Missão diária: ${code}`, code);
    } catch {
      // Ignore if checkers DB is not initialized yet
    }
    try {
      await defaultWalletStore.credit(result.rewardCoins, 'TOP_UP', `Bônus Missão Diária (${code})`);
    } catch {
      // Ignore if poker store is busy
    }
    return sendJson(res, 200, result);
  }

  return sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Rota Arena não encontrada.' } });
}
