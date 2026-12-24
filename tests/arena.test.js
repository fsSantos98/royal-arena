import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ArenaStore } from '../arena/arenaStore.js';
import { generateChess960Fen } from '../chess/src/engine/fen.js';
import { parseFen } from '../chess/src/engine/fen.js';

describe('Arena Hub v3: Ranks, Missions, Achievements & Chess960', () => {
  it('gerencia perfil gamer, missões diárias, XP e conquistas em SQLite', () => {
    const store = new ArenaStore(':memory:');
    const init = store.getSummary();
    assert.equal(init.profile.rank.name, 'Bronze');
    assert.equal(init.missions.length, 5);
    assert.equal(init.achievements.length, 12);

    const updated = store.updateProfile({ nickname: 'Tubarão', avatar: '🦈', title: 'Rei do Blefe' });
    assert.equal(updated.profile.nickname, 'Tubarão');
    assert.equal(updated.profile.avatar, '🦈');

    for (let i = 0; i < 3; i++) {
      store.recordEvent({ type: 'PUZZLE_SOLVED', value: i + 1 });
    }
    const claim = store.claimMission('SOLVE_PUZZLE_3');
    assert.equal(claim.ok, true);
    assert.ok(claim.summary.profile.xp >= 240);

    const rush = store.recordEvent({ type: 'PUZZLE_RUSH_SCORE', value: 7 });
    assert.equal(rush.summary.profile.puzzleRushBest, 7);
    assert.ok(rush.newlyUnlocked.some((a) => a.code === 'SPEED_DEMON'));

    const ludo = store.recordEvent({ type: 'LUDO_GAME_END', value: { won: true, captures: 5, sixes: 4, mode: 'Poderes' } });
    assert.equal(ludo.summary.profile.ludoWins, 1);
    assert.equal(ludo.summary.profile.ludoCaptures, 5);
    assert.ok(ludo.newlyUnlocked.some((a) => a.code === 'LUDO_CHAMPION'));
    assert.ok(ludo.newlyUnlocked.some((a) => a.code === 'LUDO_HUNTER'));
    assert.ok(ludo.summary.recentHistory.length >= 1);

    const cup = store.recordEvent({ type: 'LUDO_CUP_WIN', value: 1 });
    assert.equal(cup.summary.profile.ludoCupsWon, 1);
    assert.ok(cup.newlyUnlocked.some((a) => a.code === 'LUDO_CUP_KING'));
  });

  it('generateChess960Fen gera posições válidas com bispos em cores opostas e rei entre torres', () => {
    for (let i = 0; i < 20; i++) {
      const fen = generateChess960Fen();
      const board = parseFen(fen);
      assert.ok(board);
      const rank1 = fen.split(' ')[0].split('/')[7];
      const bIndices = [];
      const rIndices = [];
      let kIndex = -1;
      for (let c = 0; c < 8; c++) {
        if (rank1[c] === 'B') bIndices.push(c);
        if (rank1[c] === 'R') rIndices.push(c);
        if (rank1[c] === 'K') kIndex = c;
      }
      assert.equal(bIndices.length, 2);
      assert.notEqual(bIndices[0] % 2, bIndices[1] % 2);
      assert.equal(rIndices.length, 2);
      assert.ok(kIndex > rIndices[0] && kIndex < rIndices[1]);
    }
  });
});
