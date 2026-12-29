import {
  GAME_META,
  SKILL_CURRICULUM,
  AVATAR_OPTIONS,
  TITLE_OPTIONS,
  normalizeHandle,
  validateProfileForm,
  validateLearningForm,
  sanitizePhotoUrl,
  buildGoogleOnboardingDefaults,
  createDefaultProfileData,
  computePerformanceReport,
  compareProfiles,
  buildShareUrl,
} from '/arena/profileMetrics.js';
import {
  initFirebase,
  signInWithGoogle,
  formatAuthErrorMessage,
  signOutUser,
  onAuthChange,
  getProfileByUid,
  getProfileByHandle,
  listPublicProfiles,
  ensureUserProfile,
  updateProfileIdentity,
  toggleMasteredSkill,
  listLearnings,
  addLearningEntry,
  updateLearningMastery,
  deleteLearningEntry,
  listSessions,
  logPerformanceSession,
  listFriends,
  followFriend,
  unfollowFriend,
  flushQueuedEventsToCloud,
  syncLocalSummaryIntoCloud,
} from '/portal/firebase-client.js';
import {
  setActivePlayerIdentity,
  resolveBestPlayerName,
  saveRoomSession,
  buildRoomLinks,
  copyToClipboard,
} from '/portal/friends-room-kit.js';
import { generateQrSvg } from '/portal/qr-svg.js';

const state = {
  authReady: false,
  user: null,
  myProfile: null,
  viewedProfile: null,
  localSummary: null,
  learnings: [],
  sessions: [],
  publicProfiles: [],
  myFriends: [],
  rivalries: [],
  challengeTarget: null,
  challengeCreated: null,
  activeTab: 'performance',
  perfMethod: 'winRate',
  skillFilter: 'ALL',
  noteFilter: 'ALL',
  friendSearch: '',
  friendScope: 'all',
  friendSort: 'xp',
  selectedAvatar: '🦊',
  selectedPhotoURL: '',
  onbSelectedAvatar: '🦊',
  onbSelectedPhotoURL: '',
  onbHandleTouched: false,
  onbShownOnce: false,
  inviteFromHandle: null,
  requestedHandle: null,
  requestedUid: null,
};

let toastTimer = null;

function showToast(message, durationMs = 3200) {
  const el = document.getElementById('status-toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), durationMs);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function setAvatarBox(el, photoURL, emoji, altText = 'Avatar') {
  if (!el) return;
  const safePhoto = sanitizePhotoUrl(photoURL);
  const safeEmoji = String(emoji || '🦊').slice(0, 12);
  el.textContent = '';
  if (safePhoto) {
    const img = document.createElement('img');
    img.src = safePhoto;
    img.alt = altText;
    img.referrerPolicy = 'no-referrer';
    img.loading = 'lazy';
    img.addEventListener('error', () => {
      el.textContent = safeEmoji;
    }, { once: true });
    el.appendChild(img);
  } else {
    el.textContent = safeEmoji;
  }
}

function renderAvatarMarkup(photoURL, emoji, altText = 'Avatar') {
  const safePhoto = sanitizePhotoUrl(photoURL);
  const safeEmoji = escapeHtml(emoji || '🦊');
  if (safePhoto) {
    return `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(altText)}" referrerpolicy="no-referrer" loading="lazy" data-fallback-emoji="${safeEmoji}" />`;
  }
  return safeEmoji;
}

function attachAvatarFallbacks(container) {
  if (!container) return;
  container.querySelectorAll('img[data-fallback-emoji]').forEach((img) => {
    img.addEventListener('error', () => {
      const parent = img.parentElement;
      if (parent) parent.textContent = img.dataset.fallbackEmoji || '🦊';
    }, { once: true });
  });
}

function formatDate(ts) {
  if (!ts) return 'Agora';
  try {
    const d = ts.seconds ? new Date(ts.seconds * 1000) : new Date(ts);
    if (Number.isNaN(d.getTime())) return 'Recente';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'Recente';
  }
}

function isViewingOwnCloudProfile() {
  return Boolean(state.user && state.myProfile && state.viewedProfile && state.viewedProfile.uid === state.user.uid);
}

function isViewingFriendProfile() {
  return Boolean(state.viewedProfile && (!state.user || state.viewedProfile.uid !== state.user.uid) && state.viewedProfile.uid !== 'local_preview');
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(successMsg);
  }
}

async function loadLocalSummary() {
  try {
    const res = await fetch('/api/arena/summary');
    if (res.ok) {
      const data = await res.json();
      if (data.ok) state.localSummary = data;
    }
  } catch {
    // Ignore local summary failures
  }
}

function buildLocalPreviewProfile() {
  const lp = state.localSummary?.profile || {};
  return createDefaultProfileData({
    uid: 'local_preview',
    handle: 'visitante_local',
    nickname: lp.nickname || 'Visitante Local',
    avatar: lp.avatar || '🦊',
    title: lp.title || 'Desafiante',
    bio: 'Entre com sua conta Google para criar seu perfil permanente na nuvem, gerar seu @handle compartilhável e comparar resultados com amigos.',
    favoriteGame: 'POKER',
    isPublic: false,
    localSummary: state.localSummary,
  });
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.setAttribute('aria-selected', btn.dataset.tab === tabId ? 'true' : 'false');
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tabId}`);
  });
  document.querySelectorAll('[data-nav-tab]').forEach((nav) => {
    nav.classList.toggle('active', nav.dataset.navTab === tabId);
  });
}

function renderHero() {
  const profile = state.viewedProfile || buildLocalPreviewProfile();
  const report = computePerformanceReport(profile, state.learnings, state.sessions);
  const ownCloud = isViewingOwnCloudProfile();
  const viewingFriend = isViewingFriendProfile();

  setAvatarBox(document.getElementById('hero-avatar'), profile.photoURL, profile.avatar || '🦊', profile.nickname || 'Avatar');
  document.getElementById('hero-nickname').textContent = profile.nickname || 'Estrategista';
  document.getElementById('hero-handle').textContent = `@${profile.handle || 'visitante'}`;
  document.getElementById('hero-title').textContent = profile.title || 'Desafiante';
  document.getElementById('hero-bio').textContent =
    profile.bio || 'Acompanhando evolução e aprendizados nas 5 arenas estratégicas.';

  const modeLabel = document.getElementById('hero-mode-label');
  if (ownCloud) {
    modeLabel.textContent = profile.isPublic ? 'Perfil Público na Nuvem' : 'Perfil Privado na Nuvem';
  } else if (viewingFriend) {
    modeLabel.textContent = 'Perfil Compartilhado';
  } else {
    modeLabel.textContent = 'Prévia Local (Sem Login)';
  }

  // Topbar primary CTA
  const topBtn = document.getElementById('btn-topbar-auth');
  if (state.user && state.myProfile) {
    topBtn.textContent = 'Compartilhar Link';
  } else {
    topBtn.textContent = 'Entrar com Google';
  }

  // Hero action buttons
  document.getElementById('btn-hero-signin').hidden = Boolean(state.user);
  document.getElementById('btn-copy-profile').hidden = !ownCloud && !viewingFriend;
  document.getElementById('btn-copy-invite').hidden = !ownCloud;
  document.getElementById('btn-edit-profile').hidden = !ownCloud;
  document.getElementById('btn-sync-local').hidden = !ownCloud;
  document.getElementById('btn-signout').hidden = !state.user;
  document.getElementById('btn-back-mine').hidden = !(state.user && viewingFriend);

  const followBtn = document.getElementById('btn-follow-friend');
  if (state.user && viewingFriend) {
    const isFollowing = state.myFriends.some((f) => f.friendUid === profile.uid);
    followBtn.hidden = false;
    followBtn.textContent = isFollowing ? 'Seguindo Amigo' : 'Seguir Amigo';
  } else {
    followBtn.hidden = true;
  }

  const challengeHeroBtn = document.getElementById('btn-challenge-friend');
  if (challengeHeroBtn) {
    challengeHeroBtn.hidden = !viewingFriend;
  }

  // KPI strip
  document.getElementById('kpi-rank').textContent = `${report.rankInfo.current.name} · ${report.rankInfo.xp} XP`;
  document.getElementById('kpi-rank-fill').style.width = `${report.rankInfo.xpPct}%`;
  document.getElementById('kpi-winrate').textContent = `${report.overallWinRate}%`;
  document.getElementById('kpi-winrate-sub').textContent = `${report.totalWins} vitórias em ${report.totalPlayed} partidas`;
  document.getElementById('kpi-optimal').textContent = String(report.optimalMoves);
  document.getElementById('kpi-optimal-sub').textContent = `${report.puzzlesSolved} puzzles táticos resolvidos`;
  document.getElementById('kpi-learned').textContent = `${report.masteredCount} / ${report.totalCurriculum}`;
  document.getElementById('kpi-learned-sub').textContent = `${report.totalNotes} anotações no diário`;

  // Invite banner
  const inviteBanner = document.getElementById('invite-banner');
  if (state.inviteFromHandle && !state.user) {
    inviteBanner.classList.add('visible');
    document.getElementById('invite-banner-title').textContent =
      `@${state.inviteFromHandle} convidou você para a Royal Strategy Arena`;
    document.getElementById('invite-banner-desc').textContent =
      'Crie seu perfil com o Google para acompanhar seu desempenho individual, registrar o que aprender e comparar estatísticas com seus amigos.';
  } else {
    inviteBanner.classList.remove('visible');
  }

  // Hide owner-only forms when viewing a friend or signed out
  const canEditData = ownCloud;
  document.getElementById('add-learning-panel').hidden = !canEditData;
  document.getElementById('add-session-panel').hidden = !canEditData;
}

function renderPerformanceTab() {
  const profile = state.viewedProfile || buildLocalPreviewProfile();
  const report = computePerformanceReport(profile, state.learnings, state.sessions);

  const methodHeaders = {
    winRate: 'Taxa',
    skillPct: 'Trilha',
    played: 'Volume',
  };
  document.getElementById('method-col-label').textContent = methodHeaders[state.perfMethod] || 'Taxa';

  const maxPlayed = Math.max(1, ...report.gameBreakdown.map((g) => g.played));
  const tbody = document.getElementById('perf-table-body');
  tbody.innerHTML = report.gameBreakdown
    .map((g) => {
      let metricVal = `${g.winRate}%`;
      let barPct = g.winRate;
      let barClass = 'emerald';
      if (state.perfMethod === 'skillPct') {
        metricVal = `${g.skillPct}%`;
        barPct = g.skillPct;
        barClass = '';
      } else if (state.perfMethod === 'played') {
        metricVal = String(g.played);
        barPct = Math.round((g.played / maxPlayed) * 100);
        barClass = 'sky';
      }

      return `
        <tr>
          <td>
            <div class="game-name-cell">${escapeHtml(g.name)}</div>
            <div class="game-meta-sub">${g.masteredCount}/${g.totalSkills} habilidades · ${g.notesCount} notas</div>
          </td>
          <td class="num">${g.played}</td>
          <td class="num">${g.wins}</td>
          <td class="num">${escapeHtml(metricVal)}</td>
          <td>
            <div class="bar-track" aria-hidden="true">
              <div class="bar-fill ${barClass}" style="width:${Math.max(0, Math.min(100, barPct))}%"></div>
            </div>
          </td>
          <td><span class="game-meta-sub">${escapeHtml(g.highlight)}</span></td>
          <td><a class="link-inline" href="${g.href}">Jogar</a></td>
        </tr>
      `;
    })
    .join('');

  const diag = document.getElementById('diagnosis-list');
  const nextSkillHtml = report.nextSkill
    ? `<div class="diag-value">${escapeHtml(report.nextSkill.title)} (${escapeHtml(GAME_META[report.nextSkill.game]?.shortName || '')})</div>
       <div class="diag-desc">${escapeHtml(report.nextSkill.description)}</div>`
    : `<div class="diag-value">Trilha completa dominada</div>
       <div class="diag-desc">Todos os 20 fundamentos das 5 arenas foram concluídos.</div>`;

  diag.innerHTML = `
    <div class="diag-row">
      <div class="diag-label">Índice de Consistência</div>
      <div class="diag-value">${report.consistencyScore} / 100</div>
      <div class="diag-desc">Combina frequência de jogo, taxa de vitórias, precisão de decisões e trilha de aprendizado.</div>
    </div>
    <div class="diag-row">
      <div class="diag-label">Arena Mais Forte</div>
      <div class="diag-value">${escapeHtml(report.strongestGame.name)} · ${report.strongestGame.winRate}% vitórias</div>
      <div class="diag-desc">Destaque atual: ${escapeHtml(report.strongestGame.highlight)}.</div>
    </div>
    <div class="diag-row">
      <div class="diag-label">Próximo Conceito Recomendado</div>
      ${nextSkillHtml}
    </div>
  `;

  // Side-by-side comparison if viewing a friend while signed in
  const comparePanel = document.getElementById('friend-compare-panel');
  if (state.myProfile && isViewingFriendProfile()) {
    comparePanel.hidden = false;
    document.getElementById('compare-title').textContent =
      `Comparação: ${state.myProfile.nickname} vs ${profile.nickname}`;
    const cmp = compareProfiles(state.myProfile, profile);
    const grid = document.getElementById('compare-grid');
    grid.innerHTML = cmp.summary
      .map((row) => {
        const maxV = Math.max(1, row.mine, row.theirs);
        const myPct = Math.round((row.mine / maxV) * 100);
        const theirPct = Math.round((row.theirs / maxV) * 100);
        return `
          <div class="compare-row">
            <div class="compare-head">
              <strong>${escapeHtml(row.label)}</strong>
            </div>
            <div class="compare-bars">
              <div class="compare-bar-line">
                <span>Você</span>
                <div class="compare-track"><div class="bar-fill" style="width:${myPct}%"></div></div>
                <span>${row.mine}${escapeHtml(row.unit)}</span>
              </div>
              <div class="compare-bar-line">
                <span>${escapeHtml(profile.nickname.slice(0, 8))}</span>
                <div class="compare-track"><div class="bar-fill emerald" style="width:${theirPct}%"></div></div>
                <span>${row.theirs}${escapeHtml(row.unit)}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  } else {
    comparePanel.hidden = true;
  }
}

function renderLearningTab() {
  const profile = state.viewedProfile || buildLocalPreviewProfile();
  const mastered = new Set(Array.isArray(profile.masteredSkills) ? profile.masteredSkills : []);
  const canEdit = isViewingOwnCloudProfile();

  document.getElementById('curriculum-subtitle').textContent = canEdit
    ? 'Marque os conceitos que você já domina em cada arena (+45 XP cada).'
    : `Conceitos já dominados por ${profile.nickname} nas 5 arenas.`;

  const filteredSkills = SKILL_CURRICULUM.filter(
    (s) => state.skillFilter === 'ALL' || s.game === state.skillFilter
  );

  document.getElementById('skill-list').innerHTML = filteredSkills
    .map((skill) => {
      const done = mastered.has(skill.id);
      const gameName = GAME_META[skill.game]?.shortName || skill.game;
      return `
        <div class="skill-row ${done ? 'mastered' : ''}">
          <button
            type="button"
            class="skill-check"
            data-toggle-skill="${escapeHtml(skill.id)}"
            aria-label="${done ? 'Desmarcar' : 'Marcar'} ${escapeHtml(skill.title)}"
            aria-pressed="${done ? 'true' : 'false'}"
            ${canEdit ? '' : 'disabled'}
          >${done ? '✓' : ''}</button>
          <div class="skill-body">
            <div class="skill-meta">${escapeHtml(gameName)} · ${done ? 'Dominado' : 'Em aberto'}</div>
            <div class="skill-title">${escapeHtml(skill.title)}</div>
            <div class="skill-desc">${escapeHtml(skill.description)}</div>
          </div>
        </div>
      `;
    })
    .join('');

  // Render study journal entries
  const filteredNotes = state.learnings.filter(
    (n) => state.noteFilter === 'ALL' || n.game === state.noteFilter
  );
  const notesEl = document.getElementById('learnings-list');
  if (filteredNotes.length === 0) {
    notesEl.innerHTML = `
      <div class="empty-state">
        <p>${canEdit ? 'Nenhuma anotação de estudo ainda. Registre ao lado o que você aprendeu nas suas partidas.' : 'Este perfil ainda não publicou anotações no diário de aprendizados.'}</p>
      </div>
    `;
    return;
  }

  const nextMasteryMap = {
    ESTUDANDO: 'PRATICANDO',
    PRATICANDO: 'DOMINADO',
    DOMINADO: 'ESTUDANDO',
  };
  const masteryLabel = {
    ESTUDANDO: 'Estudando',
    PRATICANDO: 'Praticando',
    DOMINADO: 'Dominado',
  };

  notesEl.innerHTML = filteredNotes
    .map((item) => {
      const gLabel = GAME_META[item.game]?.shortName || 'Geral';
      const statusCls = `status-${String(item.mastery || 'estudando').toLowerCase()}`;
      return `
        <article class="entry-item">
          <div>
            <div class="entry-meta">
              <span>${escapeHtml(gLabel)}</span>
              <span aria-hidden="true"> · </span>
              <span class="${statusCls}">${escapeHtml(masteryLabel[item.mastery] || item.mastery)}</span>
              <span aria-hidden="true"> · </span>
              <span>${escapeHtml(formatDate(item.createdAt))}</span>
            </div>
            <div class="entry-title">${escapeHtml(item.topic)}</div>
            <p class="entry-body">${escapeHtml(item.note)}</p>
          </div>
          ${
            canEdit
              ? `<div class="entry-actions">
                  <button class="btn-secondary" type="button" data-cycle-learning="${escapeHtml(item.id)}" data-next-mastery="${nextMasteryMap[item.mastery] || 'PRATICANDO'}">Avançar Nível</button>
                  <button class="btn-danger-ghost" type="button" data-delete-learning="${escapeHtml(item.id)}">Excluir</button>
                </div>`
              : ''
          }
        </article>
      `;
    })
    .join('');
}

function renderSessionsTab() {
  const listEl = document.getElementById('sessions-list');
  const localRecent = !state.user && state.localSummary?.recentHistory ? state.localSummary.recentHistory : [];
  const items = state.sessions.length
    ? state.sessions
    : localRecent.map((h) => ({
        game: h.game,
        mode: 'Local',
        result: h.result === 'WIN' ? 'WIN' : 'PRACTICE',
        accuracyPct: 80,
        xpEarned: 30,
        summary: h.summary,
        createdAt: h.createdAt,
      }));

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <p>Nenhuma sessão registrada ainda. Jogue em qualquer uma das 5 arenas ou registre um treino ao lado para montar sua linha do tempo.</p>
      </div>
    `;
    return;
  }

  const resLabels = { WIN: 'Vitória', LOSS: 'Derrota', DRAW: 'Empate', PRACTICE: 'Treino' };
  const resClasses = { WIN: 'res-win', LOSS: 'res-loss', DRAW: 'res-practice', PRACTICE: 'res-practice' };

  listEl.innerHTML = items
    .map((s) => {
      const gLabel = GAME_META[s.game]?.shortName || s.game;
      return `
        <article class="entry-item">
          <div>
            <div class="entry-meta">
              <span>${escapeHtml(gLabel)}</span>
              <span aria-hidden="true"> · </span>
              <span>${escapeHtml(s.mode || 'Partida')}</span>
              <span aria-hidden="true"> · </span>
              <span class="${resClasses[s.result] || 'res-practice'}">${escapeHtml(resLabels[s.result] || s.result)}</span>
              <span aria-hidden="true"> · </span>
              <span>Precisão ${Math.round(Number(s.accuracyPct) || 0)}%</span>
              <span aria-hidden="true"> · </span>
              <span>+${Math.round(Number(s.xpEarned) || 0)} XP</span>
            </div>
            <div class="entry-title">${escapeHtml(s.summary)}</div>
          </div>
          <div class="entry-meta">${escapeHtml(formatDate(s.createdAt))}</div>
        </article>
      `;
    })
    .join('');
}

function renderFriendsTab() {
  const grid = document.getElementById('friends-grid');
  const friendUids = new Set(state.myFriends.map((f) => f.friendUid));
  const term = state.friendSearch.trim().toLowerCase();

  let list = state.publicProfiles.map((p) => {
    const rep = computePerformanceReport(p);
    return {
      profile: p,
      report: rep,
      isFriend: friendUids.has(p.uid),
      isMe: Boolean(state.user && p.uid === state.user.uid),
    };
  });

  if (state.friendScope === 'following') {
    list = list.filter((item) => item.isFriend);
  }
  if (term) {
    list = list.filter(
      (item) =>
        item.profile.nickname.toLowerCase().includes(term) ||
        item.profile.handle.toLowerCase().includes(term)
    );
  }

  list.sort((a, b) => {
    if (state.friendSort === 'winRate') return b.report.overallWinRate - a.report.overallWinRate;
    if (state.friendSort === 'learned') return b.report.totalLearned - a.report.totalLearned;
    return b.report.rankInfo.xp - a.report.rankInfo.xp;
  });

  if (list.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p>${
          state.friendScope === 'following'
            ? 'Você ainda não seguiu nenhum amigo. Abra o link compartilhado de um amigo ou explore os Perfis Públicos.'
            : 'Nenhum perfil público encontrado com esse filtro. Compartilhe seu link de convite para trazer seus amigos para a arena!'
        }</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map(({ profile, report, isFriend, isMe }, idx) => {
      return `
        <article class="friend-card">
          <div class="friend-top">
            <div class="friend-avatar" aria-hidden="true">${renderAvatarMarkup(profile.photoURL, profile.avatar || '🦊', profile.nickname)}</div>
            <div>
              <div class="friend-name">#${idx + 1} · ${escapeHtml(profile.nickname)}${isMe ? ' (Você)' : ''}</div>
              <div class="friend-sub">@${escapeHtml(profile.handle)} · ${escapeHtml(report.rankInfo.current.name)}</div>
            </div>
          </div>

          <div class="friend-metrics">
            <div>
              <div class="friend-metric-val">${report.rankInfo.xp}</div>
              <div class="friend-metric-lbl">XP Total</div>
            </div>
            <div>
              <div class="friend-metric-val">${report.overallWinRate}%</div>
              <div class="friend-metric-lbl">Vitórias</div>
            </div>
            <div>
              <div class="friend-metric-val">${report.masteredCount}/20</div>
              <div class="friend-metric-lbl">Trilha</div>
            </div>
          </div>

          <div class="friend-card-actions">
            <button class="btn-secondary" style="flex:1" type="button" data-open-profile="${escapeHtml(profile.handle)}">Ver Perfil</button>
            ${
              !isMe
                ? `<button class="btn-secondary" type="button" data-challenge-friend="${escapeHtml(profile.nickname)}" data-challenge-handle="${escapeHtml(profile.handle)}">Desafiar</button>`
                : ''
            }
            ${
              state.user && !isMe
                ? `<button class="btn-primary" type="button" data-toggle-follow="${escapeHtml(profile.uid)}">${isFriend ? 'Seguindo' : 'Seguir'}</button>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  attachAvatarFallbacks(grid);
  renderRivalries();
}

async function loadRivalries() {
  try {
    const res = await fetch('/api/arena/h2h');
    if (res.ok) {
      const json = await res.json();
      if (json.ok && Array.isArray(json.rivalries)) {
        state.rivalries = json.rivalries;
      }
    }
  } catch {
    // Keep existing rivalries list
  }
}

function renderRivalries() {
  const listEl = document.getElementById('rivalries-list');
  if (!listEl) return;
  const rows = state.rivalries || [];
  if (rows.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p>Nenhum confronto direto registrado ainda. Crie uma sala com amigos em qualquer uma das 5 arenas — o placar Head-to-Head será atualizado automaticamente ao final das partidas!</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = rows
    .map((r) => {
      const gName = GAME_META[r.game]?.shortName || r.game;
      const drawsLabel = r.draws > 0 ? ` · ${r.draws} ${r.draws === 1 ? 'empate' : 'empates'}` : '';
      return `
        <article class="rivalry-card">
          <div class="rivalry-head">
            <span>${escapeHtml(gName)}</span>
            <span>${r.totalMatches} ${r.totalMatches === 1 ? 'jogo' : 'jogos'}</span>
          </div>
          <div class="rivalry-matchup">
            <span class="rivalry-player" title="${escapeHtml(r.playerA)}">${escapeHtml(r.playerA)}</span>
            <span class="rivalry-score">${r.winsA} × ${r.winsB}</span>
            <span class="rivalry-player right" title="${escapeHtml(r.playerB)}">${escapeHtml(r.playerB)}</span>
          </div>
          <div class="rivalry-foot">
            <span>${escapeHtml(r.lastScore || 'Série ativa')}${escapeHtml(drawsLabel)}</span>
            <span>${escapeHtml(formatDate(r.updatedAt))}</span>
          </div>
        </article>
      `;
    })
    .join('');
}

function openChallengeModal(targetName, targetHandle = '') {
  state.challengeTarget = { name: targetName || 'Amigo', handle: targetHandle || '' };
  state.challengeCreated = null;
  const titleEl = document.getElementById('challenge-modal-title');
  const subEl = document.getElementById('challenge-modal-sub');
  const errEl = document.getElementById('err-challenge-general');
  if (titleEl) titleEl.textContent = `Desafiar ${state.challengeTarget.name}`;
  if (subEl) {
    const tag = state.challengeTarget.handle ? ` (@${state.challengeTarget.handle})` : '';
    subEl.textContent = `Escolha a arena para abrir uma sala privada contra ${state.challengeTarget.name}${tag} com link e QR Code.`;
  }
  if (errEl) errEl.textContent = '';
  document.getElementById('challenge-picker-view').hidden = false;
  document.getElementById('challenge-created-view').hidden = true;
  document.getElementById('challenge-modal').classList.add('open');
}

function closeChallengeModal() {
  document.getElementById('challenge-modal').classList.remove('open');
}

async function createChallengeRoom(gameKey) {
  const errEl = document.getElementById('err-challenge-general');
  if (errEl) errEl.textContent = '';
  const buttons = document.querySelectorAll('[data-challenge-game]');
  buttons.forEach((b) => { b.disabled = true; });

  try {
    const hostName =
      state.myProfile?.nickname ||
      (await resolveBestPlayerName(state.localSummary?.profile?.nickname || 'Anfitrião'));
    const oppName = state.challengeTarget?.name || 'Amigo';

    let code = '';
    let gamePath = '/';

    if (gameKey === 'POOL') {
      const res = await fetch('/pool/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName, mode: 'eight', bestOf: 3 }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error || 'Não foi possível criar sala de Sinuca 3D.');
      code = json.code || json.room.code;
      gamePath = '/pool/';
      saveRoomSession('POOL', { code, token: json.token, playerIndex: json.playerIndex ?? 0, playerName: hostName });
    } else if (gameKey === 'POKER') {
      const res = await fetch('/poker/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${hostName} vs ${oppName}`.slice(0, 36),
          hostName,
          stakeLevel: 'LOW',
          tableSize: '6MAX',
          hostBuyIn: 250,
          fillWithAi: true,
          roomMode: 'CASH',
          shotClockSec: 30,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error?.message || 'Não foi possível criar sala de Pôquer.');
      code = json.data.room.code || json.data.room.id;
      gamePath = '/poker/';
      saveRoomSession('POKER', {
        code,
        roomId: json.data.room.id,
        playerId: json.data.playerId,
        playerName: hostName,
      });
    } else if (gameKey === 'CHESS') {
      const res = await fetch('/chess/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName, color: 'random', timeControl: 'BLITZ_3_2' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error?.message || 'Não foi possível criar sala de Xadrez.');
      code = json.data.roomCode;
      gamePath = '/chess/';
      saveRoomSession('CHESS', {
        roomCode: code,
        playerToken: json.data.playerToken,
        playerColor: json.data.playerColor,
      });
    } else if (gameKey === 'CHECKERS') {
      const res = await fetch('/checkers/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName, variant: 'BRAZILIAN', timeControl: '10+5', hostColor: 'w' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error?.message || 'Não foi possível criar sala de Damas.');
      code = json.data.room.code;
      gamePath = '/checkers/';
      saveRoomSession('CHECKERS', {
        code,
        playerToken: json.data.playerToken,
        playerColor: json.data.assignedColor || 'w',
      });
    } else if (gameKey === 'LUDO') {
      const res = await fetch('/ludo/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName, mode: 'classic', options: {} }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error || 'Não foi possível criar sala de Ludo.');
      code = json.room.code;
      gamePath = '/ludo/';
      saveRoomSession('LUDO', { code, token: json.playerToken, color: json.color, isHost: true });
    } else {
      throw new Error('Modalidade inválida.');
    }

    const links = buildRoomLinks(gamePath, code);
    state.challengeCreated = { gameKey, code, ...links };

    document.getElementById('challenge-room-code').textContent = `SALA ${code}`;
    document.getElementById('challenge-invite-url').textContent = links.joinUrl;
    document.getElementById('challenge-qr-slot').innerHTML = generateQrSvg(links.joinUrl, { pixelSize: 176 });
    document.getElementById('btn-enter-challenge-room').href = links.joinUrl;

    document.getElementById('challenge-picker-view').hidden = true;
    document.getElementById('challenge-created-view').hidden = false;

    await copyToClipboard(links.joinUrl);
    showToast(`Sala ${code} criada e link de convite copiado!`);
  } catch (err) {
    if (errEl) errEl.textContent = err?.message || 'Erro ao criar sala de desafio.';
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

function renderAll() {
  renderHero();
  renderPerformanceTab();
  renderLearningTab();
  renderSessionsTab();
  renderFriendsTab();
  renderRivalries();
}

async function loadProfileSubdata(profile) {
  if (!profile || profile.uid === 'local_preview') {
    state.learnings = [];
    state.sessions = [];
    return;
  }
  const isOwner = Boolean(state.user && profile.uid === state.user.uid);
  const [learnings, sessions] = await Promise.all([
    listLearnings(profile.uid, isOwner).catch(() => []),
    listSessions(profile.uid, isOwner).catch(() => []),
  ]);
  state.learnings = learnings;
  state.sessions = sessions;
}

async function openProfileByHandle(handle, pushHistory = true) {
  try {
    const target = await getProfileByHandle(handle);
    if (!target) {
      showToast(`Perfil @${handle} não encontrado ou privado.`);
      return;
    }
    state.viewedProfile = target;
    await loadProfileSubdata(target);
    if (pushHistory) {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('u', target.handle);
      nextUrl.searchParams.delete('invite');
      window.history.replaceState({}, '', nextUrl.toString());
    }
    renderAll();
  } catch (err) {
    showToast('Não foi possível abrir este perfil agora.');
  }
}

async function refreshDirectory() {
  try {
    state.publicProfiles = await listPublicProfiles(40);
    if (state.user) {
      state.myFriends = await listFriends(state.user.uid);
    } else {
      state.myFriends = [];
    }
  } catch {
    // Keep existing list on transient error
  }
}

function syncEditPhotoButtons() {
  const googlePhoto = sanitizePhotoUrl(state.user?.photoURL || state.myProfile?.photoURL || '');
  const googleBtn = document.getElementById('btn-edit-use-google-photo');
  const emojiBtn = document.getElementById('btn-edit-use-emoji');
  const thumb = document.getElementById('edit-google-photo-thumb');
  if (googleBtn && thumb) {
    if (googlePhoto) {
      googleBtn.hidden = false;
      setAvatarBox(thumb, googlePhoto, '📷', 'Foto Google');
      googleBtn.classList.toggle('active', Boolean(state.selectedPhotoURL));
    } else {
      googleBtn.hidden = true;
    }
  }
  if (emojiBtn) {
    emojiBtn.classList.toggle('active', !state.selectedPhotoURL);
  }
}

function openEditModal() {
  if (!state.myProfile) return;
  const p = state.myProfile;
  state.selectedAvatar = p.avatar || '🦊';
  state.selectedPhotoURL = sanitizePhotoUrl(p.photoURL || '');

  const picker = document.getElementById('edit-avatar-picker');
  picker.innerHTML = AVATAR_OPTIONS.map(
    (av) =>
      `<button type="button" class="av-opt ${av === state.selectedAvatar ? 'selected' : ''}" data-pick-avatar="${av}" aria-label="Escolher avatar ${av}">${av}</button>`
  ).join('');

  syncEditPhotoButtons();

  const titleSelect = document.getElementById('edit-title');
  const titles = TITLE_OPTIONS.includes(p.title) ? TITLE_OPTIONS : [p.title, ...TITLE_OPTIONS];
  titleSelect.innerHTML = titles.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');

  document.getElementById('edit-nickname').value = p.nickname || '';
  document.getElementById('edit-handle').value = p.handle || '';
  document.getElementById('edit-title').value = p.title || TITLE_OPTIONS[0];
  document.getElementById('edit-fav').value = p.favoriteGame || 'POKER';
  document.getElementById('edit-bio').value = p.bio || '';
  document.getElementById('edit-public').checked = Boolean(p.isPublic);

  ['err-edit-nickname', 'err-edit-handle', 'err-edit-bio', 'err-edit-general'].forEach((id) => {
    document.getElementById(id).textContent = '';
  });

  document.getElementById('edit-modal').classList.add('open');
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.remove('open');
}

function syncOnboardingPreview() {
  const googlePhoto = sanitizePhotoUrl(state.user?.photoURL || state.myProfile?.photoURL || '');
  const preview = document.getElementById('onb-preview-avatar');
  setAvatarBox(preview, state.onbSelectedPhotoURL, state.onbSelectedAvatar, 'Seu avatar');

  const googleBtn = document.getElementById('btn-onb-use-google-photo');
  const emojiBtn = document.getElementById('btn-onb-use-emoji');
  const thumb = document.getElementById('onb-google-photo-thumb');
  const picker = document.getElementById('onb-avatar-picker');

  if (googleBtn && thumb) {
    if (googlePhoto) {
      googleBtn.hidden = false;
      setAvatarBox(thumb, googlePhoto, '📷', 'Foto Google');
      googleBtn.classList.toggle('active', Boolean(state.onbSelectedPhotoURL));
    } else {
      googleBtn.hidden = true;
    }
  }
  if (emojiBtn) {
    emojiBtn.classList.toggle('active', !state.onbSelectedPhotoURL);
  }
  if (picker) {
    picker.hidden = Boolean(state.onbSelectedPhotoURL);
  }

  const handlePreview = normalizeHandle(document.getElementById('onb-handle')?.value || '') || 'seu_handle';
  const hint = document.getElementById('onb-link-preview');
  if (hint) hint.textContent = `Seu link compartilhável: ${window.location.origin}/perfil?u=${handlePreview}`;
}

function openOnboardingModal() {
  if (!state.myProfile || !state.user) return;
  const defaults = buildGoogleOnboardingDefaults(state.user, state.localSummary);
  state.onbShownOnce = true;
  state.onbHandleTouched = false;
  state.onbSelectedAvatar = state.myProfile.avatar || defaults.avatar || '🦊';
  state.onbSelectedPhotoURL = sanitizePhotoUrl(state.myProfile.photoURL || defaults.photoURL || '');

  const picker = document.getElementById('onb-avatar-picker');
  picker.innerHTML = AVATAR_OPTIONS.map(
    (av) =>
      `<button type="button" class="av-opt ${av === state.onbSelectedAvatar ? 'selected' : ''}" data-onb-avatar="${av}" aria-label="Escolher avatar ${av}">${av}</button>`
  ).join('');

  document.getElementById('onb-nickname').value = state.myProfile.nickname || defaults.nickname;
  document.getElementById('onb-handle').value = state.myProfile.handle || defaults.handle;
  document.getElementById('onb-fav').value = state.myProfile.favoriteGame || defaults.favoriteGame;

  ['err-onb-nickname', 'err-onb-handle', 'err-onb-general'].forEach((id) => {
    document.getElementById(id).textContent = '';
  });

  syncOnboardingPreview();
  document.getElementById('onboarding-modal').classList.add('open');
}

function closeOnboardingModal() {
  document.getElementById('onboarding-modal').classList.remove('open');
}

function showAuthHelpBanner(title, desc, showNewTab = true) {
  const banner = document.getElementById('auth-help-banner');
  if (!banner) return;
  document.getElementById('auth-help-title').textContent = title;
  document.getElementById('auth-help-desc').textContent = desc;
  const openTab = document.getElementById('btn-auth-open-tab');
  if (openTab) {
    openTab.href = window.location.href;
    openTab.hidden = !showNewTab;
  }
  banner.classList.add('visible');
}

function hideAuthHelpBanner() {
  document.getElementById('auth-help-banner')?.classList.remove('visible');
}

let signInPending = false;

async function handleSignInFlow() {
  if (signInPending) return;
  signInPending = true;
  hideAuthHelpBanner();
  const authButtons = [
    document.getElementById('btn-topbar-auth'),
    document.getElementById('btn-hero-signin'),
    document.getElementById('btn-invite-cta'),
    document.getElementById('btn-auth-retry'),
  ].filter(Boolean);
  authButtons.forEach((b) => { b.disabled = true; });

  try {
    await signInWithGoogle();
    hideAuthHelpBanner();
    showToast('Login concluído! Carregando seu perfil na nuvem...');
  } catch (err) {
    console.error('Google Sign-In error:', err?.code || err?.name, err?.message || err);
    const msg = formatAuthErrorMessage(err);
    showToast(msg, 8000);
    if (err?.code === 'auth/popup-blocked') {
      showAuthHelpBanner(
        'Pop-up do Google bloqueado pelo navegador',
        'Janelas embutidas costumam bloquear o login em pop-up. Clique em "Abrir em nova aba" ou libere pop-ups para este site e tente novamente.',
        true
      );
    } else if (err?.code === 'auth/unauthorized-domain') {
      showAuthHelpBanner(
        `Domínio "${window.location.hostname}" não autorizado`,
        `Adicione "${window.location.hostname}" em Firebase Console → Authentication → Settings → Authorized domains, ou use o link oficial de preview.`,
        false
      );
    } else if (err?.code === 'auth/internal-error') {
      showAuthHelpBanner(
        'Falha ao abrir o login do Google',
        'Se estiver usando o preview embutido, abra a página em uma nova aba e clique em "Entrar com Google".',
        true
      );
    }
  } finally {
    signInPending = false;
    authButtons.forEach((b) => { b.disabled = false; });
  }
}

function bindEvents() {
  // Tabs & topbar nav links
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.navTab));
  });

  // Auth & Share actions
  document.getElementById('btn-topbar-auth').addEventListener('click', () => {
    if (state.user && state.myProfile) {
      copyText(buildShareUrl(window.location.origin, state.myProfile.handle, 'profile'), 'Link do seu perfil copiado!');
    } else {
      handleSignInFlow();
    }
  });
  document.getElementById('btn-hero-signin').addEventListener('click', handleSignInFlow);
  document.getElementById('btn-invite-cta').addEventListener('click', handleSignInFlow);
  document.getElementById('btn-auth-retry')?.addEventListener('click', handleSignInFlow);

  document.getElementById('btn-copy-profile').addEventListener('click', () => {
    const target = state.viewedProfile || state.myProfile;
    if (!target) return;
    copyText(buildShareUrl(window.location.origin, target.handle, 'profile'), `Link de @${target.handle} copiado!`);
  });

  document.getElementById('btn-copy-invite').addEventListener('click', () => {
    if (!state.myProfile) return;
    copyText(
      buildShareUrl(window.location.origin, state.myProfile.handle, 'invite'),
      'Link de convite copiado! Envie para seus amigos criarem o perfil.'
    );
  });

  document.getElementById('btn-edit-profile').addEventListener('click', openEditModal);
  document.getElementById('btn-cancel-edit').addEventListener('click', closeEditModal);

  document.getElementById('btn-sync-local').addEventListener('click', async () => {
    if (!state.myProfile) return;
    try {
      await loadLocalSummary();
      const flushed = await flushQueuedEventsToCloud(state.myProfile.uid);
      const base = flushed || state.myProfile;
      const merged = state.localSummary ? await syncLocalSummaryIntoCloud(base, state.localSummary) : base;
      state.myProfile = merged;
      if (isViewingOwnCloudProfile()) {
        state.viewedProfile = merged;
        await loadProfileSubdata(merged);
      }
      await refreshDirectory();
      renderAll();
      showToast('Desempenho dos jogos sincronizado na nuvem!');
    } catch {
      showToast('Erro ao sincronizar progresso local.');
    }
  });

  document.getElementById('btn-back-mine').addEventListener('click', async () => {
    if (!state.myProfile) return;
    state.viewedProfile = state.myProfile;
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('u');
    nextUrl.searchParams.delete('invite');
    window.history.replaceState({}, '', nextUrl.toString());
    await loadProfileSubdata(state.myProfile);
    renderAll();
  });

  document.getElementById('btn-follow-friend').addEventListener('click', async () => {
    if (!state.user || !state.viewedProfile || !isViewingFriendProfile()) return;
    const isFollowing = state.myFriends.some((f) => f.friendUid === state.viewedProfile.uid);
    try {
      if (isFollowing) {
        await unfollowFriend(state.user.uid, state.viewedProfile.uid);
        showToast(`Você deixou de seguir @${state.viewedProfile.handle}.`);
      } else {
        await followFriend(state.user.uid, state.viewedProfile);
        showToast(`Agora você segue @${state.viewedProfile.handle}!`);
      }
      await refreshDirectory();
      renderAll();
    } catch {
      showToast('Não foi possível atualizar amizade agora.');
    }
  });

  document.getElementById('btn-signout').addEventListener('click', async () => {
    await signOutUser();
    showToast('Você saiu da sua conta.');
  });

  // Performance method switcher
  document.querySelectorAll('[data-method]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.perfMethod = btn.dataset.method;
      document.querySelectorAll('[data-method]').forEach((b) => b.classList.toggle('active', b === btn));
      renderPerformanceTab();
    });
  });

  // Skill filter & toggle
  document.getElementById('skill-filter-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-skill-game]');
    if (!btn) return;
    state.skillFilter = btn.dataset.skillGame;
    document.querySelectorAll('[data-skill-game]').forEach((b) => b.classList.toggle('active', b === btn));
    renderLearningTab();
  });

  document.getElementById('skill-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-toggle-skill]');
    if (!btn || !isViewingOwnCloudProfile()) return;
    btn.disabled = true;
    try {
      const updated = await toggleMasteredSkill(state.myProfile, btn.dataset.toggleSkill, state.learnings);
      state.myProfile = updated;
      state.viewedProfile = updated;
      renderAll();
      showToast('Trilha de aprendizado atualizada!');
    } catch {
      showToast('Erro ao atualizar habilidade.');
    } finally {
      btn.disabled = false;
    }
  });

  // Learning notes filter, create, cycle mastery, delete
  document.getElementById('notes-filter-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-note-game]');
    if (!btn) return;
    state.noteFilter = btn.dataset.noteGame;
    document.querySelectorAll('[data-note-game]').forEach((b) => b.classList.toggle('active', b === btn));
    renderLearningTab();
  });

  document.getElementById('learning-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isViewingOwnCloudProfile()) return;

    const payload = {
      game: document.getElementById('learn-game').value,
      mastery: document.getElementById('learn-mastery').value,
      topic: document.getElementById('learn-topic').value,
      note: document.getElementById('learn-note').value,
      isPublic: document.getElementById('learn-public').checked,
    };
    const check = validateLearningForm(payload);
    document.getElementById('err-learn-topic').textContent = check.errors.topic || '';
    document.getElementById('err-learn-note').textContent = check.errors.note || '';
    if (!check.valid) return;

    const btn = document.getElementById('btn-save-learning');
    btn.disabled = true;
    try {
      await addLearningEntry(state.myProfile, { ...check.cleaned, isPublic: payload.isPublic });
      state.myProfile = await getProfileByUid(state.user.uid);
      state.viewedProfile = state.myProfile;
      await loadProfileSubdata(state.myProfile);
      document.getElementById('learn-topic').value = '';
      document.getElementById('learn-note').value = '';
      renderAll();
      showToast('Aprendizado salvo no seu perfil!');
    } catch {
      showToast('Erro ao salvar aprendizado.');
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('learnings-list').addEventListener('click', async (e) => {
    if (!isViewingOwnCloudProfile()) return;
    const cycleBtn = e.target.closest('[data-cycle-learning]');
    if (cycleBtn) {
      cycleBtn.disabled = true;
      try {
        await updateLearningMastery(state.user.uid, cycleBtn.dataset.cycleLearning, cycleBtn.dataset.nextMastery);
        await loadProfileSubdata(state.myProfile);
        renderAll();
        showToast('Nível de domínio atualizado!');
      } catch {
        showToast('Erro ao atualizar nível.');
      }
      return;
    }
    const delBtn = e.target.closest('[data-delete-learning]');
    if (delBtn) {
      delBtn.disabled = true;
      try {
        await deleteLearningEntry(state.user.uid, delBtn.dataset.deleteLearning);
        await loadProfileSubdata(state.myProfile);
        renderAll();
        showToast('Anotação removida.');
      } catch {
        showToast('Erro ao excluir anotação.');
      }
    }
  });

  // Manual session logger
  document.getElementById('session-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isViewingOwnCloudProfile()) return;
    const summary = document.getElementById('sess-summary').value.trim();
    const errEl = document.getElementById('err-sess-summary');
    if (summary.length < 2) {
      errEl.textContent = 'Descreva brevemente a sessão (mínimo 2 caracteres).';
      return;
    }
    errEl.textContent = '';

    const btn = document.getElementById('btn-save-session');
    btn.disabled = true;
    try {
      const updated = await logPerformanceSession(state.myProfile, {
        game: document.getElementById('sess-game').value,
        result: document.getElementById('sess-result').value,
        mode: document.getElementById('sess-mode').value || 'Treino Livre',
        accuracyPct: Number(document.getElementById('sess-acc').value),
        xpEarned: document.getElementById('sess-result').value === 'WIN' ? 60 : 35,
        summary,
      });
      state.myProfile = updated;
      state.viewedProfile = updated;
      await loadProfileSubdata(updated);
      document.getElementById('sess-summary').value = '';
      renderAll();
      showToast('Sessão registrada no histórico!');
    } catch {
      showToast('Erro ao registrar sessão.');
    } finally {
      btn.disabled = false;
    }
  });

  // Friends directory controls
  document.getElementById('friends-search').addEventListener('input', (e) => {
    state.friendSearch = e.target.value;
    renderFriendsTab();
  });

  document.getElementById('friends-scope-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-scope]');
    if (!btn) return;
    state.friendScope = btn.dataset.scope;
    document.querySelectorAll('[data-scope]').forEach((b) => b.classList.toggle('active', b === btn));
    renderFriendsTab();
  });

  document.getElementById('rank-sort-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sort]');
    if (!btn) return;
    state.friendSort = btn.dataset.sort;
    document.querySelectorAll('[data-sort]').forEach((b) => b.classList.toggle('active', b === btn));
    renderFriendsTab();
  });

  document.getElementById('friends-grid').addEventListener('click', async (e) => {
    const openBtn = e.target.closest('[data-open-profile]');
    if (openBtn) {
      await openProfileByHandle(openBtn.dataset.openProfile);
      switchTab('performance');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const challengeBtn = e.target.closest('[data-challenge-friend]');
    if (challengeBtn) {
      openChallengeModal(challengeBtn.dataset.challengeFriend, challengeBtn.dataset.challengeHandle || '');
      return;
    }
    const followBtn = e.target.closest('[data-toggle-follow]');
    if (followBtn && state.user) {
      const targetUid = followBtn.dataset.toggleFollow;
      const targetObj = state.publicProfiles.find((p) => p.uid === targetUid);
      if (!targetObj) return;
      const already = state.myFriends.some((f) => f.friendUid === targetUid);
      followBtn.disabled = true;
      try {
        if (already) {
          await unfollowFriend(state.user.uid, targetUid);
          showToast(`Você deixou de seguir @${targetObj.handle}.`);
        } else {
          await followFriend(state.user.uid, targetObj);
          showToast(`Agora você segue @${targetObj.handle}!`);
        }
        await refreshDirectory();
        renderAll();
      } catch {
        showToast('Erro ao atualizar amigo.');
      }
    }
  });

  // Challenge friend & Rivalries handlers
  const heroChallengeBtn = document.getElementById('btn-challenge-friend');
  if (heroChallengeBtn) {
    heroChallengeBtn.addEventListener('click', () => {
      if (!state.viewedProfile) return;
      openChallengeModal(state.viewedProfile.nickname, state.viewedProfile.handle);
    });
  }

  const quickChallengeBtn = document.getElementById('btn-quick-challenge');
  if (quickChallengeBtn) {
    quickChallengeBtn.addEventListener('click', () => {
      openChallengeModal('Amigo', '');
    });
  }

  const refreshRivBtn = document.getElementById('btn-refresh-rivalries');
  if (refreshRivBtn) {
    refreshRivBtn.addEventListener('click', async () => {
      await loadRivalries();
      renderRivalries();
      showToast('Placar de rivalidades atualizado!');
    });
  }

  document.getElementById('btn-cancel-challenge')?.addEventListener('click', closeChallengeModal);
  document.getElementById('challenge-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'challenge-modal') closeChallengeModal();
  });
  document.getElementById('challenge-picker-view')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-challenge-game]');
    if (!btn) return;
    createChallengeRoom(btn.dataset.challengeGame);
  });
  document.getElementById('btn-challenge-another')?.addEventListener('click', () => {
    document.getElementById('challenge-picker-view').hidden = false;
    document.getElementById('challenge-created-view').hidden = true;
  });
  document.getElementById('btn-copy-challenge-link')?.addEventListener('click', async () => {
    if (!state.challengeCreated?.joinUrl) return;
    await copyToClipboard(state.challengeCreated.joinUrl);
    showToast('Link de convite copiado!');
  });
  document.getElementById('btn-copy-challenge-watch')?.addEventListener('click', async () => {
    if (!state.challengeCreated?.watchUrl) return;
    await copyToClipboard(state.challengeCreated.watchUrl);
    showToast('Link de espectador copiado!');
  });

  // Edit profile modal handlers
  document.getElementById('btn-edit-use-google-photo')?.addEventListener('click', () => {
    const googlePhoto = sanitizePhotoUrl(state.user?.photoURL || state.myProfile?.photoURL || '');
    if (!googlePhoto) return;
    state.selectedPhotoURL = googlePhoto;
    syncEditPhotoButtons();
  });

  document.getElementById('btn-edit-use-emoji')?.addEventListener('click', () => {
    state.selectedPhotoURL = '';
    syncEditPhotoButtons();
  });

  document.getElementById('edit-avatar-picker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-avatar]');
    if (!btn) return;
    state.selectedAvatar = btn.dataset.pickAvatar;
    state.selectedPhotoURL = '';
    document.querySelectorAll('[data-pick-avatar]').forEach((b) => b.classList.toggle('selected', b === btn));
    syncEditPhotoButtons();
  });

  document.getElementById('edit-profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.myProfile) return;

    const formVals = {
      nickname: document.getElementById('edit-nickname').value,
      handle: document.getElementById('edit-handle').value,
      title: document.getElementById('edit-title').value,
      favoriteGame: document.getElementById('edit-fav').value,
      bio: document.getElementById('edit-bio').value,
      photoURL: state.selectedPhotoURL,
      isPublic: document.getElementById('edit-public').checked,
    };
    const check = validateProfileForm(formVals);
    document.getElementById('err-edit-nickname').textContent = check.errors.nickname || '';
    document.getElementById('err-edit-handle').textContent = check.errors.handle || '';
    document.getElementById('err-edit-bio').textContent = check.errors.bio || '';
    document.getElementById('err-edit-general').textContent = check.errors.photoURL || '';
    if (!check.valid) return;

    const btn = document.getElementById('btn-submit-edit');
    btn.disabled = true;
    try {
      const updated = await updateProfileIdentity(state.user.uid, state.myProfile.handle, {
        ...check.cleaned,
        avatar: state.selectedAvatar,
        photoURL: check.cleaned.photoURL,
        onboardingDone: true,
        isPublic: formVals.isPublic,
      });
      state.myProfile = updated;
      setActivePlayerIdentity(updated);
      if (isViewingOwnCloudProfile() || state.viewedProfile?.uid === updated.uid) {
        state.viewedProfile = updated;
      }
      await refreshDirectory();
      closeEditModal();
      renderAll();
      showToast('Perfil atualizado e salvo na nuvem!');
    } catch (err) {
      document.getElementById('err-edit-general').textContent = err?.message || 'Erro ao salvar perfil.';
    } finally {
      btn.disabled = false;
    }
  });

  // First-login onboarding modal handlers
  document.getElementById('btn-onb-use-google-photo')?.addEventListener('click', () => {
    const googlePhoto = sanitizePhotoUrl(state.user?.photoURL || '');
    if (!googlePhoto) return;
    state.onbSelectedPhotoURL = googlePhoto;
    syncOnboardingPreview();
  });

  document.getElementById('btn-onb-use-emoji')?.addEventListener('click', () => {
    state.onbSelectedPhotoURL = '';
    syncOnboardingPreview();
  });

  document.getElementById('onb-avatar-picker')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-onb-avatar]');
    if (!btn) return;
    state.onbSelectedAvatar = btn.dataset.onbAvatar;
    state.onbSelectedPhotoURL = '';
    document.querySelectorAll('[data-onb-avatar]').forEach((b) => b.classList.toggle('selected', b === btn));
    syncOnboardingPreview();
  });

  document.getElementById('onb-nickname')?.addEventListener('input', (e) => {
    if (!state.onbHandleTouched) {
      const base = normalizeHandle(e.target.value);
      if (base.length >= 3) {
        document.getElementById('onb-handle').value = base;
      }
    }
    syncOnboardingPreview();
  });

  document.getElementById('onb-handle')?.addEventListener('input', () => {
    state.onbHandleTouched = true;
    syncOnboardingPreview();
  });

  document.getElementById('btn-onb-keep-google')?.addEventListener('click', async () => {
    if (!state.myProfile || !state.user) return;
    const btn = document.getElementById('btn-onb-keep-google');
    btn.disabled = true;
    try {
      const defaults = buildGoogleOnboardingDefaults(state.user, state.localSummary);
      const updated = await updateProfileIdentity(state.user.uid, state.myProfile.handle, {
        nickname: defaults.nickname,
        handle: state.myProfile.handle,
        avatar: state.myProfile.avatar || defaults.avatar,
        photoURL: defaults.photoURL,
        title: state.myProfile.title || 'Desafiante',
        bio: state.myProfile.bio || '',
        favoriteGame: document.getElementById('onb-fav').value || state.myProfile.favoriteGame || 'POKER',
        isPublic: state.myProfile.isPublic !== false,
        onboardingDone: true,
      });
      state.myProfile = updated;
      state.viewedProfile = updated;
      setActivePlayerIdentity(updated);
      await refreshDirectory();
      closeOnboardingModal();
      renderAll();
      showToast('Dados do Google aplicados ao seu perfil!');
    } catch (err) {
      document.getElementById('err-onb-general').textContent = err?.message || 'Erro ao salvar perfil.';
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('onboarding-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.myProfile || !state.user) return;

    const formVals = {
      nickname: document.getElementById('onb-nickname').value,
      handle: document.getElementById('onb-handle').value,
      title: state.myProfile.title || 'Desafiante',
      favoriteGame: document.getElementById('onb-fav').value || 'POKER',
      bio: state.myProfile.bio || '',
      photoURL: state.onbSelectedPhotoURL,
      isPublic: state.myProfile.isPublic !== false,
    };
    const check = validateProfileForm(formVals);
    document.getElementById('err-onb-nickname').textContent = check.errors.nickname || '';
    document.getElementById('err-onb-handle').textContent = check.errors.handle || '';
    document.getElementById('err-onb-general').textContent = check.errors.photoURL || '';
    if (!check.valid) return;

    const btn = document.getElementById('btn-onb-save');
    btn.disabled = true;
    try {
      const updated = await updateProfileIdentity(state.user.uid, state.myProfile.handle, {
        ...check.cleaned,
        avatar: state.onbSelectedAvatar,
        photoURL: check.cleaned.photoURL,
        isPublic: formVals.isPublic,
        onboardingDone: true,
      });
      state.myProfile = updated;
      setActivePlayerIdentity(updated);
      if (isViewingOwnCloudProfile() || state.viewedProfile?.uid === updated.uid) {
        state.viewedProfile = updated;
      }
      await refreshDirectory();
      closeOnboardingModal();
      renderAll();
      showToast('Perfil configurado! Pronto para jogar com amigos.');
    } catch (err) {
      document.getElementById('err-onb-general').textContent = err?.message || 'Erro ao salvar perfil.';
    } finally {
      btn.disabled = false;
    }
  });
}

async function boot() {
  bindEvents();

  const params = new URLSearchParams(window.location.search);
  state.requestedHandle = normalizeHandle(params.get('u') || '');
  state.requestedUid = params.get('uid') || null;
  state.inviteFromHandle = normalizeHandle(params.get('invite') || '') || null;

  // Start Firebase initialization immediately so authInstance is ready
  // synchronously before the user clicks "Entrar com Google".
  const firebaseReadyPromise = initFirebase().catch((err) => {
    console.error('Firebase init error:', err);
    throw err;
  });

  await Promise.all([loadLocalSummary(), loadRivalries()]);
  state.viewedProfile = buildLocalPreviewProfile();
  renderAll();

  try {
    await firebaseReadyPromise;
    await refreshDirectory();

    if (state.requestedHandle) {
      const target = await getProfileByHandle(state.requestedHandle);
      if (target) {
        state.viewedProfile = target;
        await loadProfileSubdata(target);
      }
    } else if (state.inviteFromHandle) {
      const inviter = await getProfileByHandle(state.inviteFromHandle);
      if (inviter) {
        state.viewedProfile = inviter;
        await loadProfileSubdata(inviter);
      }
    } else if (state.requestedUid) {
      const target = await getProfileByUid(state.requestedUid);
      if (target) {
        state.viewedProfile = target;
        await loadProfileSubdata(target);
      }
    }

    renderAll();

    await onAuthChange(async (user) => {
      state.authReady = true;
      state.user = user || null;

      if (user) {
        hideAuthHelpBanner();
        try {
          let myProf = await ensureUserProfile(user, state.localSummary);
          const flushed = await flushQueuedEventsToCloud(user.uid);
          if (flushed) myProf = flushed;
          state.myProfile = myProf;
          setActivePlayerIdentity(myProf);

          // If not explicitly inspecting a friend's shared link, show own profile
          if (!state.requestedHandle && !state.requestedUid) {
            state.viewedProfile = myProf;
            await loadProfileSubdata(myProf);
          }
          await refreshDirectory();

          // Prompt first-time Google users to confirm their Google photo/name or create a custom nick
          if (myProf && myProf.onboardingDone === false && !state.onbShownOnce) {
            openOnboardingModal();
          }
        } catch (err) {
          console.error('Profile sync error after Google login:', err);
          const detail = String(err?.message || '');
          const isPerm = detail.includes('permission-denied') || detail.includes('PERMISSION_DENIED') || detail.includes('Missing or insufficient permissions');
          const msg = isPerm
            ? 'Login Google concluído, mas o Firestore negou a criação do perfil.'
            : 'Conectado ao Google, mas houve erro ao carregar dados do perfil.';
          showToast(msg, 8000);
          if (isPerm) {
            showAuthHelpBanner(
              'Conectado ao Google, mas houve bloqueio de permissão no banco',
              'Tente recarregar a página em alguns segundos. Se continuar acontecendo, verifique as regras publicadas do Firestore.',
              false
            );
          }
        }
      } else {
        state.myProfile = null;
        state.myFriends = [];
        if (!state.requestedHandle && !state.inviteFromHandle && !state.requestedUid) {
          state.viewedProfile = buildLocalPreviewProfile();
          state.learnings = [];
          state.sessions = [];
        }
      }

      renderAll();
    });
  } catch (err) {
    console.error('Perfil boot error:', err);
    renderAll();
  }
}

boot();
