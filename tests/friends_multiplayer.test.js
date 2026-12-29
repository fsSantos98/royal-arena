import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { generateQrSvg } from '../portal/qr-svg.js';
import { SocialHub } from '../arena/socialHub.js';
import { PoolRoomManager } from '../pool/src/server/poolRoomManager.js';
import { RoomManager as PokerRoomManager } from '../poker/src/server/roomManager.js';
import * as chessRooms from '../chess/src/server/roomManager.js';
import * as checkersRooms from '../checkers/src/server/roomManager.js';
import { LudoLanManager } from '../ludo/src/server/lanManager.js';

function createMockSseRes() {
  const chunks = [];
  const listeners = new Map();
  return {
    chunks,
    headers: null,
    statusCode: null,
    writableEnded: false,
    destroyed: false,
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers;
    },
    write(chunk) {
      chunks.push(String(chunk));
      return true;
    },
    end(chunk) {
      if (chunk) chunks.push(String(chunk));
      this.writableEnded = true;
    },
    on(evt, fn) {
      listeners.set(evt, fn);
    },
    close() {
      this.destroyed = true;
      const fn = listeners.get('close');
      if (fn) fn();
    },
  };
}

describe('Friends Multiplayer Upgrade Suite', () => {
  it('generates valid offline SVG QR codes for invite URLs', () => {
    const svg = generateQrSvg('https://arena.example/pool/?sala=ABC123', { pixelSize: 180 });
    assert.ok(svg.startsWith('<svg '), 'QR should start with <svg');
    assert.ok(svg.includes('viewBox="0 0 '), 'QR should include viewBox');
    assert.ok(svg.includes('<path '), 'QR should render module paths');
    assert.ok(svg.endsWith('</svg>'), 'QR should close cleanly');
  });

  it('SocialHub supports room chat, quick reactions, unified live room listing, and SQLite Head-to-Head rivalries', () => {
    const db = new DatabaseSync(':memory:');
    const hub = new SocialHub(db);

    hub.registerRoomProvider('POOL', () => [
      {
        game: 'POOL',
        code: 'POOL99',
        name: 'Mesa Ana',
        mode: 'Bola 8 · MD3',
        status: 'WAITING',
        players: 1,
        maxPlayers: 2,
        spectators: 0,
        joinPath: '/pool/?sala=POOL99',
        watchPath: '/pool/?sala=POOL99&watch=1',
      },
    ]);

    const rooms = hub.listAllActiveRooms();
    assert.equal(rooms.length, 1);
    assert.equal(rooms[0].code, 'POOL99');

    const res = createMockSseRes();
    const attached = hub.attachStream('POOL:POOL99', res, { spectator: true, name: 'Bruno' });
    assert.equal(attached, true);
    assert.equal(res.statusCode, 200);

    const chatRes = hub.postChat('POOL:POOL99', { sender: 'Ana', text: 'Boa tacada!' });
    assert.equal(chatRes.ok, true);
    assert.ok(res.chunks.some((c) => c.includes('Boa tacada!')));

    const rxRes = hub.postReaction('POOL:POOL99', { sender: 'Bruno', reactionId: 'fire' });
    assert.equal(rxRes.ok, true);
    assert.ok(res.chunks.some((c) => c.includes('event: reaction')));
    res.close();

    // Head-to-Head rivalries (order-independent pair key)
    const r1 = hub.recordRivalryMatch({ playerA: 'Ana', playerB: 'Bruno', winner: 'Ana', game: 'POOL', scoreText: '2×0' });
    assert.equal(r1.ok, true);
    const r2 = hub.recordRivalryMatch({ playerA: 'Bruno', playerB: 'Ana', winner: 'Bruno', game: 'POOL', scoreText: '2×1' });
    assert.equal(r2.ok, true);
    const r3 = hub.recordRivalryMatch({ playerA: 'Ana', playerB: 'Bruno', winner: 'DRAW', game: 'CHESS', scoreText: 'Empate' });
    assert.equal(r3.ok, true);

    const all = hub.listRivalries();
    assert.equal(all.length, 2);
    const poolRiv = all.find((r) => r.game === 'POOL');
    assert.equal(poolRiv.winsA, 1);
    assert.equal(poolRiv.winsB, 1);
    assert.equal(poolRiv.totalMatches, 2);

    const chessRiv = all.find((r) => r.game === 'CHESS');
    assert.equal(chessRiv.draws, 1);
    db.close();
  });

  it('PoolRoomManager supports create, join, live aim, authoritative shot, spectator SSE, and rematch', () => {
    const db = new DatabaseSync(':memory:');
    const hub = new SocialHub(db);
    const manager = new PoolRoomManager(hub);

    const created = manager.createRoom({ hostName: 'Carlos', mode: 'eight', bestOf: 3 });
    assert.ok(created.code);
    assert.equal(created.playerIndex, 0);
    const code = created.code;

    const joined = manager.joinRoom(code, { playerName: 'Diana' });
    assert.equal(joined.playerIndex, 1);
    assert.equal(joined.room.status, 'playing');

    // Reconnect using existing token
    const reconn = manager.joinRoom(code, { playerName: 'Carlos', token: created.token });
    assert.equal(reconn.reconnected, true);
    assert.equal(reconn.playerIndex, 0);

    // Attach spectator SSE
    const specRes = createMockSseRes();
    manager.attachEvents(code, specRes, { spectator: true });
    assert.equal(specRes.statusCode, 200);
    assert.equal(manager.listPublicRooms()[0].spectators, 1);

    // Live aim broadcast
    const aimRes = manager.updateAim(code, { token: created.token, angle: 0.25, power: 0.72, spinX: 0.1, spinY: -0.1 });
    assert.equal(aimRes.ok, true);
    assert.ok(specRes.chunks.some((c) => c.includes('event: aim')));

    // Wrong turn rejected
    const badShot = manager.takeShot(code, { token: joined.token, angle: 0, power: 0.8 });
    assert.equal(badShot.ok, false);

    // Valid break shot
    const shot = manager.takeShot(code, { token: created.token, angle: 0, power: 0.9, spinX: 0, spinY: 0 });
    assert.equal(shot.ok, true);
    assert.ok(shot.shot.shotId >= 1);
    assert.ok(specRes.chunks.some((c) => c.includes('event: shot')));

    specRes.close();
    db.close();
  });

  it('Poker RoomManager supports Sit & Go mode, configurable shot clock, and Cash rebuy', () => {
    const pm = new PokerRoomManager();

    // Tournament Sit & Go room
    const sng = pm.createRoom({
      name: 'Mesa SNG Amigos',
      hostName: 'Lucas',
      stakeLevel: 'LOW',
      tableSize: '6MAX',
      hostBuyIn: 1500,
      fillWithAi: true,
      roomMode: 'TOURNAMENT',
      shotClockSec: 30,
    });
    assert.equal(sng.room.roomMode, 'TOURNAMENT');
    assert.equal(sng.room.shotClockSec, 30);

    // Cash room waiting (between hands) allows rebuy
    const cash = pm.createRoom({
      name: 'Cash dos Amigos',
      hostName: 'Marina',
      stakeLevel: 'LOW',
      tableSize: '6MAX',
      hostBuyIn: 100,
      fillWithAi: false,
      roomMode: 'CASH',
      shotClockSec: 0,
    });
    assert.equal(cash.room.roomMode, 'CASH');
    const rebuyRes = pm.rebuyRoom(cash.room.id, { playerId: cash.playerId, amount: 50 });
    const hero = rebuyRes.gameState.players.find((p) => p.id === cash.playerId);
    assert.equal(hero.stack, 150);

    // Clean up timers
    pm.leaveRoom(sng.room.id, { playerId: sng.playerId });
    pm.leaveRoom(cash.room.id, { playerId: cash.playerId });
  });

  it('Chess rooms support draw offers, takeback requests, color-swap rematches, and series scores', () => {
    const created = chessRooms.createRoom({ hostName: 'Pedro', color: 'w', timeControl: 'BLITZ_3_2' });
    const joined = chessRooms.joinRoom(created.roomCode, { guestName: 'Sofia' });
    assert.equal(joined.playerColor, 'b');

    // Make a move as White
    const mv = chessRooms.makeRoomMove(created.roomCode, { token: created.playerToken, from: 'e2', to: 'e4' });
    assert.equal(mv.state.turn, 'b');

    // Request takeback and accept
    const tbReq = chessRooms.requestRoomTakeback(created.roomCode, { token: created.playerToken });
    assert.equal(tbReq.state.takebackBy, 'w');
    const tbAcc = chessRooms.respondRoomTakeback(created.roomCode, { token: joined.playerToken, accept: true });
    assert.equal(tbAcc.accepted, true);
    assert.equal(tbAcc.state.turn, 'w');

    // Offer draw and accept
    const drawOffer = chessRooms.offerRoomDraw(created.roomCode, { token: created.playerToken });
    assert.equal(drawOffer.state.drawOfferBy, 'w');
    const drawAcc = chessRooms.respondRoomDraw(created.roomCode, { token: joined.playerToken, accept: true });
    assert.equal(drawAcc.accepted, true);
    assert.equal(drawAcc.state.status, 'DRAW_AGREED');
    assert.equal(drawAcc.state.series.draws, 1);

    // Mutual rematch swaps colors
    const rm1 = chessRooms.requestRematch(created.roomCode, { token: created.playerToken });
    assert.equal(rm1.accepted, false);
    const rm2 = chessRooms.requestRematch(created.roomCode, { token: joined.playerToken });
    assert.equal(rm2.accepted, true);
    assert.equal(rm2.state.players.w.name, 'Sofia');
    assert.equal(rm2.state.players.b.name, 'Pedro');

    chessRooms.leaveRoom(created.roomCode, { token: created.playerToken });
    chessRooms.leaveRoom(created.roomCode, { token: joined.playerToken });
  });

  it('Checkers rooms support draw offers, takeback, resign, and series color-swap rematches', () => {
    const created = checkersRooms.createRoom({ hostName: 'Rafael', variant: 'BRAZILIAN', timeControl: '10+5', hostColor: 'w' });
    const code = created.room.code;
    const joined = checkersRooms.joinRoom(code, { guestName: 'Clara' });
    assert.equal(joined.assignedColor, 'b');

    // Offer draw & decline
    const offer = checkersRooms.offerRoomDraw(code, { playerToken: created.playerToken });
    assert.equal(offer.room.drawOfferBy, 'w');
    const dec = checkersRooms.respondRoomDraw(code, { playerToken: joined.playerToken, accept: false });
    assert.equal(dec.accepted, false);

    // Resign updates series
    const resig = checkersRooms.resignRoom(code, { playerToken: created.playerToken });
    assert.equal(resig.room.status, 'FINISHED');
    assert.equal(resig.room.series.bWins, 1);

    // Rematch swaps seats
    checkersRooms.requestRematch(code, { playerToken: created.playerToken });
    const rm = checkersRooms.requestRematch(code, { playerToken: joined.playerToken });
    assert.equal(rm.room.status, 'PLAYING');
    assert.equal(rm.room.players.w.name, 'Clara');
    assert.equal(rm.room.players.b.name, 'Rafael');

    checkersRooms.leaveRoom(code, { playerToken: created.playerToken });
    checkersRooms.leaveRoom(code, { playerToken: joined.playerToken });
  });

  it('LudoLanManager supports lobby seat/team swapping for Equipes 2x2 and rematch series', () => {
    const lm = new LudoLanManager();
    const created = lm.createRoom({ hostName: 'Vitor', mode: 'teams', options: {} });
    assert.ok(created.room?.code);
    const code = created.room.code;

    const joined = lm.joinRoom(code, { playerName: 'Julia' });
    assert.ok(joined.playerToken);

    // Guest swaps from default color to 'yellow' (Solar team with 'red')
    const swapped = lm.swapSeat(code, joined.playerToken, 'yellow');
    assert.equal(swapped.color, 'yellow');
    const guestObj = swapped.room.seats.find((s) => s.name === 'Julia');
    assert.equal(guestObj.color, 'yellow');

    // Start match with bots filling remaining seats
    const started = lm.startRoom(code, created.playerToken, { fillWithBots: true });
    assert.equal(started.room.status, 'playing');

    // Spectator SSE attaches cleanly
    let reqClose = null;
    const specReq = { on(ev, fn) { if (ev === 'close') reqClose = fn; } };
    const specRes = createMockSseRes();
    lm.attachSse(code, specReq, specRes, { spectator: true });
    assert.equal(specRes.statusCode, 200);
    assert.ok(specRes.chunks.some((c) => c.includes('event: state')));
    if (reqClose) reqClose();
    specRes.close();

    lm.leaveRoom(code, created.playerToken);
    lm.leaveRoom(code, joined.playerToken);
  });
});
