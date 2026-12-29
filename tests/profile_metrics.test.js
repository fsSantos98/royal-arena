import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  SKILL_CURRICULUM,
  normalizeHandle,
  suggestDefaultHandle,
  sanitizePhotoUrl,
  buildGoogleOnboardingDefaults,
  validateProfileForm,
  validateLearningForm,
  createDefaultProfileData,
  applyArenaEventToProfile,
  computePerformanceReport,
  compareProfiles,
  buildShareUrl,
} from '../arena/profileMetrics.js';
import { createUnifiedServer } from '../server.js';

function httpGet(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: urlPath }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
  });
}

describe('Shared Friend Profiles, Performance Metrics & Learning Tracker', () => {
  it('normaliza e valida handles e formulários em sincronia com firebase-blueprint.json', () => {
    assert.equal(normalizeHandle('João Silva! GTO'), 'joao_silva_gto');
    assert.equal(normalizeHandle('  @@@Ana-99__ '), 'ana_99');

    const suggested = suggestDefaultHandle('Maria Clara', 'AbCd1234');
    assert.match(suggested, /^[a-z0-9_]{3,24}$/);

    const validProf = validateProfileForm({
      nickname: 'Carlos GTO',
      handle: 'carlos_gto',
      title: 'Estudante GTO',
      bio: 'Focando em pot odds e finais de xadrez.',
      favoriteGame: 'POKER',
    });
    assert.equal(validProf.valid, true);
    assert.equal(validProf.cleaned.handle, 'carlos_gto');

    const invalidProf = validateProfileForm({
      nickname: 'A',
      handle: 'x',
      title: 'T',
      bio: 'x'.repeat(230),
      favoriteGame: 'INVALID',
    });
    assert.equal(invalidProf.valid, false);
    assert.ok(invalidProf.errors.nickname);
    assert.ok(invalidProf.errors.handle);
    assert.ok(invalidProf.errors.bio);
    assert.ok(invalidProf.errors.favoriteGame);

    const validLearn = validateLearningForm({
      game: 'POKER',
      topic: 'Pot Odds vs Equidade',
      note: 'Só dar call quando a equidade real supera as pot odds do pote.',
      mastery: 'DOMINADO',
    });
    assert.equal(validLearn.valid, true);

    const invalidLearn = validateLearningForm({
      game: 'POKER',
      topic: 'A',
      note: '',
      mastery: 'UNKNOWN',
    });
    assert.equal(invalidLearn.valid, false);
    assert.ok(invalidLearn.errors.topic);
    assert.ok(invalidLearn.errors.note);

    // Sanitização de foto Google (HTTPS apenas) e defaults de onboarding
    assert.equal(
      sanitizePhotoUrl('https://lh3.googleusercontent.com/a/avatar=s96-c'),
      'https://lh3.googleusercontent.com/a/avatar=s96-c'
    );
    assert.equal(sanitizePhotoUrl('javascript:alert(1)'), '');
    assert.equal(sanitizePhotoUrl('http://insecure.example/a.png'), '');
    assert.equal(sanitizePhotoUrl(`https://example.com/${'a'.repeat(500)}`), '');

    const badPhotoForm = validateProfileForm({
      nickname: 'Carlos GTO',
      handle: 'carlos_gto',
      title: 'Estudante GTO',
      bio: '',
      favoriteGame: 'POKER',
      photoURL: 'javascript:alert(1)',
    });
    assert.equal(badPhotoForm.valid, false);
    assert.ok(badPhotoForm.errors.photoURL);

    const onb = buildGoogleOnboardingDefaults({
      uid: 'uid_google_1234',
      displayName: 'Fábio Sousa',
      email: 'fsousa@gmail.com',
      photoURL: 'https://lh3.googleusercontent.com/a/test=s96-c',
    });
    assert.equal(onb.nickname, 'Fábio Sousa');
    assert.match(onb.handle, /^[a-z0-9_]{3,24}$/);
    assert.equal(onb.photoURL, 'https://lh3.googleusercontent.com/a/test=s96-c');
  });

  it('aplica eventos das 5 arenas, calcula diagnóstico de desempenho e compara amigos', () => {
    assert.equal(SKILL_CURRICULUM.length, 20);

    let alice = createDefaultProfileData({
      uid: 'uid_alice',
      handle: 'alice_pro',
      nickname: 'Alice',
      avatar: '👑',
      favoriteGame: 'POKER',
    });

    const events = [
      { type: 'POKER_WIN', value: 1 },
      { type: 'POKER_OPTIMAL', value: 1 },
      { type: 'CHESS_GAME_END', value: 'WIN' },
      { type: 'PUZZLE_RUSH_SCORE', value: 7 },
      { type: 'CHECKERS_GAME_END', value: 'WIN' },
      { type: 'LUDO_GAME_END', value: { won: true, captures: 3, mode: 'Clássico' } },
      { type: 'POOL_GAME_END', value: { won: true, potted: 6, bestRun: 4, mode: 'Bola 8' } },
    ];

    const sessions = [];
    for (const ev of events) {
      const res = applyArenaEventToProfile(alice, ev);
      assert.ok(res);
      alice = { ...alice, ...res.nextProfilePatch };
      if (res.sessionEntry) sessions.push(res.sessionEntry);
    }

    alice.masteredSkills = ['poker_ranges_pos', 'poker_pot_odds_ev', 'chess_center_dev'];

    const learnings = [
      { game: 'POKER', topic: 'Ranges BTN', note: 'Abrir 46% no botão', mastery: 'DOMINADO' },
      { game: 'POOL', topic: 'Ghost Ball', note: 'Alinhar ponto de impacto', mastery: 'PRATICANDO' },
    ];

    const report = computePerformanceReport(alice, learnings, sessions);
    assert.equal(report.totalPlayed, 5);
    assert.equal(report.totalWins, 5);
    assert.equal(report.overallWinRate, 100);
    assert.equal(report.masteredCount, 3);
    assert.equal(report.dominatedNotes, 1);
    assert.equal(report.totalLearned, 4);
    assert.ok(report.consistencyScore > 50);
    assert.ok(report.nextSkill);
    assert.equal(report.gameBreakdown.length, 5);
    assert.ok(alice.achievements.includes('POOL_RUN_KING'));
    assert.ok(alice.achievements.includes('SPEED_DEMON'));

    const bob = createDefaultProfileData({
      uid: 'uid_bob',
      handle: 'bob_chess',
      nickname: 'Bob',
      favoriteGame: 'CHESS',
    });
    const comparison = compareProfiles(alice, bob);
    assert.equal(comparison.summary.length, 4);
    assert.equal(comparison.byGame.length, 5);
    assert.ok(comparison.summary[0].mine > comparison.summary[0].theirs);

    assert.equal(buildShareUrl('https://arena.app/', 'Alice_Pro', 'profile'), 'https://arena.app/perfil?u=alice_pro');
    assert.equal(buildShareUrl('https://arena.app', 'Alice_Pro', 'invite'), 'https://arena.app/perfil?invite=alice_pro');
  });

  it('servidor unificado serve /perfil, módulos do cliente e /firebase-applet-config.json com segurança', async () => {
    const server = createUnifiedServer(0);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const perfil = await httpGet(port, '/perfil');
      assert.equal(perfil.status, 200);
      assert.match(perfil.headers['content-type'], /text\/html/);
      assert.match(perfil.body, /Perfis, Desempenho/);

      const metricsJs = await httpGet(port, '/arena/profileMetrics.js');
      assert.equal(metricsJs.status, 200);
      assert.match(metricsJs.headers['content-type'], /javascript/);

      const perfilJs = await httpGet(port, '/portal/perfil.js');
      assert.equal(perfilJs.status, 200);
      assert.match(perfilJs.headers['content-type'], /javascript/);

      const syncJs = await httpGet(port, '/portal/arena-profile-sync.js');
      assert.equal(syncJs.status, 200);

      const fbCfg = await httpGet(port, '/firebase-applet-config.json');
      assert.equal(fbCfg.status, 200);
      const parsedCfg = JSON.parse(fbCfg.body);
      assert.ok(parsedCfg.projectId);
      assert.ok(parsedCfg.firestoreDatabaseId);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
