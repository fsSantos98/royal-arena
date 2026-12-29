import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createUnifiedServer } from '../server.js';

describe('Unified Server HTTP Smoke Tests', () => {
  it('serve todas as rotas principais com cabeçalhos de segurança e bloqueia path traversal', async () => {
    const server = createUnifiedServer(0);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    try {
      // Páginas principais e PWA
      for (const route of ['/', '/poker/', '/chess/', '/checkers/', '/ludo/', '/pool/', '/manifest.json', '/sw.js', '/mobile-nav.js']) {
        const res = await fetch(`${base}${route}`);
        assert.equal(res.status, 200, `Rota ${route} deveria retornar 200`);
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
        assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
      }

      // Redirecionamentos limpos sem barra final
      for (const shortRoute of ['/poker', '/chess', '/checkers', '/ludo', '/pool']) {
        const res = await fetch(`${base}${shortRoute}`, { redirect: 'manual' });
        assert.equal(res.status, 302);
        assert.equal(res.headers.get('location'), `${shortRoute}/`);
      }

      // Módulos puros do Ludo e da Sinuca 3D + Three.js local
      const poolEngineRes = await fetch(`${base}/pool/engine/physics.js`);
      assert.equal(poolEngineRes.status, 200);
      const threeRes = await fetch(`${base}/pool/vendor/three/build/three.module.js`);
      assert.equal(threeRes.status, 200);

      // Módulo puro compartilhado do Ludo e API da Arena
      const engineRes = await fetch(`${base}/ludo/engine/rules.js`);
      assert.equal(engineRes.status, 200);

      const summaryRes = await fetch(`${base}/api/arena/summary`);
      assert.equal(summaryRes.status, 200);
      const summaryJson = await summaryRes.json();
      assert.equal(summaryJson.ok, true);
      assert.ok(Array.isArray(summaryJson.recentHistory));

      // Fluxo HTTP completo de sala LAN no Ludo (criar -> entrar -> iniciar -> revanche -> sair)
      const netRes = await fetch(`${base}/ludo/api/network-info`);
      assert.equal(netRes.status, 200);

      const createRes = await fetch(`${base}/ludo/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName: 'SmokeHost', mode: 'turbo' }),
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.ok(created.room.code.startsWith('LUDO-'));

      const joinRes = await fetch(`${base}/ludo/api/rooms/${created.room.code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName: 'SmokeGuest' }),
      });
      assert.equal(joinRes.status, 200);

      const startRes = await fetch(`${base}/ludo/api/rooms/${created.room.code}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerToken: created.playerToken, fillWithBots: true }),
      });
      assert.equal(startRes.status, 200);

      const rematchRes = await fetch(`${base}/ludo/api/rooms/${created.room.code}/rematch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerToken: created.playerToken }),
      });
      assert.equal(rematchRes.status, 200);

      // Bloqueio de path traversal
      const travRes = await fetch(`${base}/ludo/..%2F..%2Fserver.js`);
      assert.equal(travRes.status, 404);
      const poolTravRes = await fetch(`${base}/pool/vendor/three/..%2F..%2Fserver.js`);
      assert.equal(poolTravRes.status, 404);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      // Encerra timers pendentes de bots no test runner
      const { defaultLudoLanManager } = await import('../ludo/src/server/lanManager.js');
      for (const room of defaultLudoLanManager.rooms.values()) {
        if (room.botTimer) clearTimeout(room.botTimer);
      }
      defaultLudoLanManager.rooms.clear();
    }
  });
});
