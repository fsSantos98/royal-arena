import test from 'node:test';
import assert from 'node:assert/strict';
import { LudoLanManager } from '../src/server/lanManager.js';

test('lanManager: criar sala, entrar, iniciar e rolar dado com validação de turno', () => {
  const manager = new LudoLanManager();
  const created = manager.createRoom({ hostName: 'Alice', mode: 'turbo' });
  assert.ok(created.room.code.startsWith('LUDO-'));
  assert.equal(created.color, 'red');

  const joined = manager.joinRoom(created.room.code, { playerName: 'Bob' });
  assert.equal(joined.ok, true);
  assert.equal(joined.color, 'green');
  assert.equal(joined.room.seats.length, 2);

  // Não-anfitrião não pode iniciar
  const badStart = manager.startRoom(created.room.code, joined.playerToken);
  assert.equal(badStart.ok, false);

  const started = manager.startRoom(created.room.code, created.playerToken);
  assert.equal(started.ok, true);
  assert.equal(started.room.status, 'playing');

  // Bob (verde) não pode rolar na vez da Alice (vermelho)
  const wrongTurn = manager.performRoll(created.room.code, joined.playerToken);
  assert.equal(wrongTurn.ok, false);

  // Alice rola corretamente
  const okRoll = manager.performRoll(created.room.code, created.playerToken);
  assert.equal(okRoll.ok, true);
  assert.ok(okRoll.roll >= 1 && okRoll.roll <= 6);

  // Host pode pedir revanche na mesma sala
  const badRematch = manager.rematchRoom(created.room.code, joined.playerToken);
  assert.equal(badRematch.ok, false);
  const okRematch = manager.rematchRoom(created.room.code, created.playerToken);
  assert.equal(okRematch.ok, true);
  assert.equal(okRematch.room.state.turnNumber, 1);

  // Limpeza automática remove salas antigas sem clientes conectados
  const roomRef = manager.rooms.get(created.room.code);
  if (roomRef?.botTimer) clearTimeout(roomRef.botTimer);
  roomRef.updatedAt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  const removed = manager.cleanupStaleRooms(2 * 60 * 60 * 1000);
  assert.equal(removed, 1);
  assert.equal(manager.rooms.has(created.room.code), false);
});
