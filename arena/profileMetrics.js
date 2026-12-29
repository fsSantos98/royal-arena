export const PROFILE_RANKS = Object.freeze([
  { name: 'Bronze', minXp: 0, icon: '🥉', color: '#cd7f32' },
  { name: 'Prata', minXp: 250, icon: '🥈', color: '#cbd5e1' },
  { name: 'Ouro', minXp: 700, icon: '🥇', color: '#e5b85c' },
  { name: 'Platina', minXp: 1500, icon: '💠', color: '#38bdf8' },
  { name: 'Diamante', minXp: 3000, icon: '💎', color: '#22d3ee' },
  { name: 'Mestre', minXp: 5500, icon: '⚔️', color: '#a78bfa' },
  { name: 'Grandmaster', minXp: 9000, icon: '👑', color: '#facc15' },
]);

export const GAME_META = Object.freeze({
  POKER: {
    id: 'POKER',
    name: 'Pôquer GTO',
    shortName: 'Pôquer',
    href: '/poker/',
    accent: '#10b981',
    metricLabel: 'Jogadas Ótimas',
  },
  CHESS: {
    id: 'CHESS',
    name: 'Xadrez Grandmaster',
    shortName: 'Xadrez',
    href: '/chess/',
    accent: '#e5b85c',
    metricLabel: 'Puzzle Rush',
  },
  CHECKERS: {
    id: 'CHECKERS',
    name: 'Damas Brasileiras',
    shortName: 'Damas',
    href: '/checkers/',
    accent: '#f43f5e',
    metricLabel: 'Lances Brilhantes',
  },
  LUDO: {
    id: 'LUDO',
    name: 'Royal Ludo',
    shortName: 'Ludo',
    href: '/ludo/',
    accent: '#38bdf8',
    metricLabel: 'Capturas / Copas',
  },
  POOL: {
    id: 'POOL',
    name: 'Sinuca 3D',
    shortName: 'Sinuca 3D',
    href: '/pool/',
    accent: '#f59e0b',
    metricLabel: 'Melhor Sequência',
  },
});

export const GAME_ORDER = Object.freeze(['POKER', 'CHESS', 'CHECKERS', 'LUDO', 'POOL']);

export const SKILL_CURRICULUM = Object.freeze([
  // POKER
  {
    id: 'poker_ranges_pos',
    game: 'POKER',
    title: 'Ranges Pré-Flop por Posição',
    description: 'Abrir mais fechado em UTG e ampliar ranges lucrativos no CO, BTN e SB.',
  },
  {
    id: 'poker_pot_odds_ev',
    game: 'POKER',
    title: 'Pot Odds e Cálculo de EV',
    description: 'Comparar equidade real com o preço do pote para decidir Calls lucrativos.',
  },
  {
    id: 'poker_board_texture',
    game: 'POKER',
    title: 'Textura de Board e C-Bet',
    description: 'Ajustar tamanho de aposta entre boards secos, coordenados e molhados.',
  },
  {
    id: 'poker_short_stack_nash',
    game: 'POKER',
    title: 'Push/Fold Short Stack (≤ 15 BB)',
    description: 'Maximizar fold equity com shoves disciplinados em torneios e All-In or Fold.',
  },
  // CHESS
  {
    id: 'chess_center_dev',
    game: 'CHESS',
    title: 'Controle do Centro e Desenvolvimento',
    description: 'Desenvolver peças menores rapidamente e proteger o rei com roque cedo.',
  },
  {
    id: 'chess_tactical_motifs',
    game: 'CHESS',
    title: 'Motivos Táticos (Garfo, Cravada e Descoberto)',
    description: 'Identificar padrões táticos em 2–3 lances antes de mover.',
  },
  {
    id: 'chess_endgame_opposition',
    game: 'CHESS',
    title: 'Finais de Rei, Peão e Oposição',
    description: 'Converter vantagens mínimas em promoção usando oposição e casas-chave.',
  },
  {
    id: 'chess_blunder_check',
    game: 'CHESS',
    title: 'Checklist Anti-Blunder',
    description: 'Checar xeques, capturas e ameaças do adversário em todo lance.',
  },
  // CHECKERS
  {
    id: 'checkers_center_diagonals',
    game: 'CHECKERS',
    title: 'Domínio da Grande Diagonal',
    description: 'Controlar o centro do tabuleiro 8×8 e restringir a mobilidade rival.',
  },
  {
    id: 'checkers_majority_capture',
    game: 'CHECKERS',
    title: 'Lei da Maioria e Golpes Forçados',
    description: 'Explorar a captura obrigatória máxima para criar sacrifícios vencedores.',
  },
  {
    id: 'checkers_back_rank',
    game: 'CHECKERS',
    title: 'Defesa da Fileira de Coroação',
    description: 'Manter a base protegida até o momento certo de avançar para Dama.',
  },
  {
    id: 'checkers_flying_king',
    game: 'CHECKERS',
    title: 'Finais de Dama Voadora',
    description: 'Usar a Dama de longo alcance para travar peças adversárias nas diagonais.',
  },
  // LUDO
  {
    id: 'ludo_safe_stars',
    game: 'LUDO',
    title: 'Gestão de Casas Seguras (Estrelas)',
    description: 'Posicionar peões em estrelas para reduzir risco de captura sob pressão.',
  },
  {
    id: 'ludo_multi_pawn',
    game: 'LUDO',
    title: 'Distribuição de Múltiplos Peões',
    description: 'Equilibrar 2–3 peões ativos para sempre ter opções seguras em qualquer dado.',
  },
  {
    id: 'ludo_hunt_tempo',
    game: 'LUDO',
    title: 'Perseguição e Tempo de Captura',
    description: 'Manter distância de 1–6 casas atrás do líder para forçar capturas e turno extra.',
  },
  {
    id: 'ludo_endgame_exact',
    game: 'LUDO',
    title: 'Reta Final e Entrada Exata',
    description: 'Coordenar a entrada na casa final sem travar seus outros peões em perigo.',
  },
  // POOL
  {
    id: 'pool_ghost_ball',
    game: 'POOL',
    title: 'Mira da Bola Fantasma (Ghost Ball)',
    description: 'Calcular o ponto exato de contato para cortes de ângulo aberto e fino.',
  },
  {
    id: 'pool_cue_spin',
    game: 'POOL',
    title: 'Controle de Efeito (Topspin, Backspin e Lateral)',
    description: 'Usar efeito na bola branca para controlar a parada e a próxima posição.',
  },
  {
    id: 'pool_break_control',
    game: 'POOL',
    title: 'Abertura (Break) Potente e Segura',
    description: 'Espalhar o triângulo com força mantendo a bola branca controlada no centro.',
  },
  {
    id: 'pool_pattern_play',
    game: 'POOL',
    title: 'Planejamento de Sequência (2 Bolas à Frente)',
    description: 'Escolher a ordem das bolas para deixar a Bola 8 ou 9 sempre bem alinhada.',
  },
]);

export const AVATAR_OPTIONS = Object.freeze([
  '🦊', '🦁', '🦅', '🐺', '🐉', '♟️', '♠️', '🎱', '🎯', '👑', '⚡', '🔥', '🧠', '🦉', '🦈', '🏆'
]);

export const TITLE_OPTIONS = Object.freeze([
  'Desafiante',
  'Estudante GTO',
  'Tático de Xadrez',
  'Mestre das Diagonais',
  'Rei do Ludo',
  'Mestre do Taco',
  'Estrategista Completo',
]);

export function computeProfileRank(xp) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  let current = PROFILE_RANKS[0];
  let next = PROFILE_RANKS[1];
  for (let i = 0; i < PROFILE_RANKS.length; i++) {
    if (safeXp >= PROFILE_RANKS[i].minXp) {
      current = PROFILE_RANKS[i];
      next = PROFILE_RANKS[i + 1] || null;
    }
  }
  const prevMin = current.minXp;
  const nextMin = next ? next.minXp : current.minXp;
  const xpPct = next ? Math.min(100, Math.round(((safeXp - prevMin) / (nextMin - prevMin)) * 100)) : 100;
  return { current, next, xpPct, xp: safeXp };
}

export function normalizeHandle(raw) {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 24);
  return cleaned;
}

export function suggestDefaultHandle(displayName, uid = '') {
  const base = normalizeHandle(displayName || 'jogador');
  const suffix = String(uid || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 4);
  if (base.length >= 3) {
    return `${base.slice(0, 19)}${suffix ? `_${suffix}` : ''}`.slice(0, 24);
  }
  return `player_${suffix || '001'}`;
}

export function sanitizePhotoUrl(raw) {
  const val = String(raw || '').trim();
  if (!val || val.length > 500) return '';
  if (!/^https:\/\/[^\s]+$/.test(val)) return '';
  return val;
}

export function buildGoogleOnboardingDefaults(googleUser = {}, localSummary = null) {
  const rawDisplay = String(googleUser?.displayName || '').trim();
  const emailPrefix = String(googleUser?.email || '').split('@')[0] || '';
  const localNick = String(localSummary?.profile?.nickname || '').trim();
  const candidateNick = rawDisplay || (localNick && localNick !== 'Estrategista' ? localNick : '') || emailPrefix || 'Estrategista';
  const safeNick = candidateNick.trim().length >= 2 ? candidateNick.trim().slice(0, 32) : 'Estrategista';
  const handle = suggestDefaultHandle(rawDisplay || emailPrefix || safeNick, googleUser?.uid || '');
  const photoURL = sanitizePhotoUrl(googleUser?.photoURL || '');
  const avatar = String(localSummary?.profile?.avatar || '🦊').trim().slice(0, 12) || '🦊';
  return {
    nickname: safeNick,
    handle,
    photoURL,
    avatar,
    favoriteGame: 'POKER',
  };
}

export function validateProfileForm({ nickname, handle, title, bio, favoriteGame, photoURL = '' }) {
  const errors = {};
  const cleanNickname = String(nickname || '').trim();
  const cleanHandle = normalizeHandle(handle);
  const cleanTitle = String(title || '').trim();
  const cleanBio = String(bio || '').trim();
  const cleanFav = String(favoriteGame || 'POKER').toUpperCase();
  const cleanPhotoURL = sanitizePhotoUrl(photoURL);

  if (cleanNickname.length < 2 || cleanNickname.length > 32) {
    errors.nickname = 'O nome deve ter entre 2 e 32 caracteres.';
  }
  if (!/^[a-z0-9_]{3,24}$/.test(cleanHandle)) {
    errors.handle = 'O @handle deve ter 3 a 24 caracteres (letras minúsculas, números ou _).';
  }
  if (cleanTitle.length < 2 || cleanTitle.length > 36) {
    errors.title = 'O título deve ter entre 2 e 36 caracteres.';
  }
  if (cleanBio.length > 220) {
    errors.bio = 'A bio pode ter no máximo 220 caracteres.';
  }
  if (!GAME_ORDER.includes(cleanFav)) {
    errors.favoriteGame = 'Escolha um jogo favorito válido.';
  }
  if (photoURL && String(photoURL).trim() !== '' && !cleanPhotoURL) {
    errors.photoURL = 'URL de foto inválida (permitido apenas HTTPS).';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    cleaned: {
      nickname: cleanNickname.slice(0, 32),
      handle: cleanHandle,
      title: cleanTitle.slice(0, 36),
      bio: cleanBio.slice(0, 220),
      favoriteGame: GAME_ORDER.includes(cleanFav) ? cleanFav : 'POKER',
      photoURL: cleanPhotoURL,
    },
  };
}

export function validateLearningForm({ game, topic, note, mastery }) {
  const errors = {};
  const allowedGames = ['POKER', 'CHESS', 'CHECKERS', 'LUDO', 'POOL', 'GENERAL'];
  const allowedMastery = ['ESTUDANDO', 'PRATICANDO', 'DOMINADO'];

  const cleanGame = String(game || 'POKER').toUpperCase();
  const cleanTopic = String(topic || '').trim();
  const cleanNote = String(note || '').trim();
  const cleanMastery = String(mastery || 'ESTUDANDO').toUpperCase();

  if (!allowedGames.includes(cleanGame)) {
    errors.game = 'Selecione uma arena válida.';
  }
  if (cleanTopic.length < 2 || cleanTopic.length > 80) {
    errors.topic = 'O tema deve ter entre 2 e 80 caracteres.';
  }
  if (cleanNote.length < 2 || cleanNote.length > 400) {
    errors.note = 'Descreva o que você aprendeu (2 a 400 caracteres).';
  }
  if (!allowedMastery.includes(cleanMastery)) {
    errors.mastery = 'Selecione um nível de domínio válido.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    cleaned: {
      game: allowedGames.includes(cleanGame) ? cleanGame : 'POKER',
      topic: cleanTopic.slice(0, 80),
      note: cleanNote.slice(0, 400),
      mastery: allowedMastery.includes(cleanMastery) ? cleanMastery : 'ESTUDANDO',
    },
  };
}

export function createDefaultStatsFromLocal(localSummary = null) {
  const p = localSummary?.profile || {};
  const achievements = Array.isArray(localSummary?.achievements)
    ? localSummary.achievements.filter((a) => a.unlocked).map((a) => String(a.code).slice(0, 40)).slice(0, 30)
    : [];

  const ludoMatches = Math.max(0, Math.floor(Number(p.ludoMatches) || 0));
  const ludoWins = Math.max(0, Math.floor(Number(p.ludoWins) || 0));
  const poolMatches = Math.max(0, Math.floor(Number(p.poolMatches) || 0));
  const poolWins = Math.max(0, Math.floor(Number(p.poolWins) || 0));

  return {
    xp: Math.max(0, Math.floor(Number(p.xp) || 0)),
    gamesPlayed: ludoMatches + poolMatches,
    gamesWon: ludoWins + poolWins,
    optimalMoves: 0,
    puzzlesSolved: 0,
    learnedCount: 0,
    pokerStats: {
      hands: 0,
      wins: 0,
      optimal: 0,
      mistakes: 0,
      blunders: 0,
      bossRushBest: Math.min(10, Math.max(0, Math.floor(Number(p.bossRushPokerBest) || 0))),
    },
    chessStats: {
      matches: 0,
      wins: 0,
      brilliants: 0,
      puzzleRushBest: Math.min(500, Math.max(0, Math.floor(Number(p.puzzleRushBest) || 0))),
      bossRushBest: Math.min(10, Math.max(0, Math.floor(Number(p.bossRushChessBest) || 0))),
    },
    checkersStats: {
      matches: 0,
      wins: 0,
      brilliants: 0,
      bossRushBest: Math.min(10, Math.max(0, Math.floor(Number(p.bossRushCheckersBest) || 0))),
    },
    ludoStats: {
      matches: ludoMatches,
      wins: ludoWins,
      captures: Math.max(0, Math.floor(Number(p.ludoCaptures) || 0)),
      cupsWon: Math.max(0, Math.floor(Number(p.ludoCupsWon) || 0)),
    },
    poolStats: {
      matches: poolMatches,
      wins: poolWins,
      potted: Math.max(0, Math.floor(Number(p.poolPotted) || 0)),
      bestRun: Math.min(100, Math.max(0, Math.floor(Number(p.poolBestRun) || 0))),
    },
    masteredSkills: [],
    achievements,
  };
}

export function createDefaultProfileData({
  uid,
  handle,
  nickname,
  avatar = '🦊',
  photoURL = '',
  onboardingDone = false,
  title = 'Desafiante',
  bio = 'Acompanhando minha evolução e aprendizados em todas as 5 arenas.',
  favoriteGame = 'POKER',
  isPublic = true,
  localSummary = null,
}) {
  const stats = createDefaultStatsFromLocal(localSummary);
  return {
    uid: String(uid),
    handle: normalizeHandle(handle) || suggestDefaultHandle(nickname, uid),
    nickname: String(nickname || 'Estrategista').trim().slice(0, 32) || 'Estrategista',
    avatar: String(avatar || '🦊').trim().slice(0, 12) || '🦊',
    photoURL: sanitizePhotoUrl(photoURL),
    onboardingDone: Boolean(onboardingDone),
    title: String(title || 'Desafiante').trim().slice(0, 36) || 'Desafiante',
    bio: String(bio || '').trim().slice(0, 220),
    favoriteGame: GAME_ORDER.includes(favoriteGame) ? favoriteGame : 'POKER',
    isPublic: Boolean(isPublic),
    ...stats,
  };
}

/**
 * Pure reducer that transforms an Arena event into a Firestore profile patch + optional session log.
 */
export function applyArenaEventToProfile(profile, { type, value = 1 }) {
  if (!profile || !type) return null;

  const poker = { ...profile.pokerStats };
  const chess = { ...profile.chessStats };
  const checkers = { ...profile.checkersStats };
  const ludo = { ...profile.ludoStats };
  const pool = { ...profile.poolStats };

  let xp = Number(profile.xp) || 0;
  let gamesPlayed = Number(profile.gamesPlayed) || 0;
  let gamesWon = Number(profile.gamesWon) || 0;
  let optimalMoves = Number(profile.optimalMoves) || 0;
  let puzzlesSolved = Number(profile.puzzlesSolved) || 0;
  const achievements = Array.isArray(profile.achievements) ? [...profile.achievements] : [];
  const addAch = (code) => {
    if (!achievements.includes(code) && achievements.length < 30) achievements.push(code);
  };

  let sessionEntry = null;

  switch (type) {
    case 'POKER_HAND':
      poker.hands += 1;
      gamesPlayed += 1;
      xp += 15;
      break;
    case 'POKER_WIN':
      poker.hands += 1;
      poker.wins += 1;
      gamesPlayed += 1;
      gamesWon += 1;
      xp += 35;
      addAch('FIRST_BLOOD');
      if (poker.wins >= 10) addAch('POKER_SHARK');
      sessionEntry = {
        game: 'POKER',
        mode: 'Hold\'em',
        result: 'WIN',
        accuracyPct: 85,
        xpEarned: 35,
        summary: 'Mão vencida na mesa de Pôquer GTO',
      };
      break;
    case 'POKER_OPTIMAL':
      poker.optimal += 1;
      optimalMoves += 1;
      xp += 20;
      addAch('BRILLIANT_MIND');
      break;
    case 'POKER_MISTAKE':
      poker.mistakes += 1;
      break;
    case 'POKER_BLUNDER':
      poker.blunders += 1;
      break;
    case 'POKER_AOF':
      xp += 25;
      addAch('ALL_IN_HERO');
      sessionEntry = {
        game: 'POKER',
        mode: 'All-In or Fold',
        result: 'PRACTICE',
        accuracyPct: 80,
        xpEarned: 25,
        summary: 'Sessão turbo de All-In or Fold concluída',
      };
      break;
    case 'BOSS_RUSH_POKER': {
      const stage = Math.min(10, Math.max(0, Math.floor(Number(value) || 0)));
      poker.bossRushBest = Math.max(poker.bossRushBest || 0, stage);
      xp += stage * 40;
      if (stage >= 1) addAch('GRANDMASTER_SLAYER');
      sessionEntry = {
        game: 'POKER',
        mode: 'Boss Rush',
        result: stage >= 5 ? 'WIN' : 'PRACTICE',
        accuracyPct: Math.min(100, 60 + stage * 8),
        xpEarned: stage * 40,
        summary: `Boss Rush de Pôquer · Estágio ${stage}/5`,
      };
      break;
    }
    case 'CHESS_GAME_END': {
      const won = value === 'WIN';
      const draw = value === 'DRAW';
      chess.matches += 1;
      gamesPlayed += 1;
      if (won) {
        chess.wins += 1;
        gamesWon += 1;
        addAch('FIRST_BLOOD');
      }
      xp += won ? 60 : 40;
      sessionEntry = {
        game: 'CHESS',
        mode: 'Partida Clássica',
        result: won ? 'WIN' : draw ? 'DRAW' : 'LOSS',
        accuracyPct: won ? 86 : draw ? 76 : 64,
        xpEarned: won ? 60 : 40,
        summary: won ? 'Vitória na Arena de Xadrez' : draw ? 'Empate no Xadrez' : 'Partida de Xadrez concluída',
      };
      break;
    }
    case 'CHESS_BRILLIANT':
      chess.brilliants += 1;
      optimalMoves += 1;
      xp += 30;
      addAch('BRILLIANT_MIND');
      break;
    case 'CHESS_960':
      xp += 25;
      addAch('FISCHER_FAN');
      break;
    case 'PUZZLE_SOLVED':
      puzzlesSolved += 1;
      xp += 30;
      if (puzzlesSolved >= 5) addAch('PUZZLE_SNIPER');
      break;
    case 'PUZZLE_RUSH_SCORE': {
      const score = Math.min(500, Math.max(0, Math.floor(Number(value) || 0)));
      chess.puzzleRushBest = Math.max(chess.puzzleRushBest || 0, score);
      puzzlesSolved += score;
      xp += score * 15;
      if (score >= 5) addAch('SPEED_DEMON');
      sessionEntry = {
        game: 'CHESS',
        mode: 'Puzzle Rush',
        result: 'PRACTICE',
        accuracyPct: Math.min(100, 50 + score * 5),
        xpEarned: score * 15,
        summary: `Puzzle Rush · ${score} puzzles resolvidos`,
      };
      break;
    }
    case 'BOSS_RUSH_CHESS': {
      const stage = Math.min(10, Math.max(0, Math.floor(Number(value) || 0)));
      chess.bossRushBest = Math.max(chess.bossRushBest || 0, stage);
      xp += stage * 40;
      if (stage >= 1) addAch('GRANDMASTER_SLAYER');
      sessionEntry = {
        game: 'CHESS',
        mode: 'Boss Rush',
        result: stage >= 5 ? 'WIN' : 'PRACTICE',
        accuracyPct: Math.min(100, 60 + stage * 8),
        xpEarned: stage * 40,
        summary: `Boss Rush de Xadrez · Estágio ${stage}/5`,
      };
      break;
    }
    case 'CHECKERS_GAME_END': {
      const won = value === 'WIN';
      const draw = value === 'DRAW';
      checkers.matches += 1;
      gamesPlayed += 1;
      if (won) {
        checkers.wins += 1;
        gamesWon += 1;
        addAch('FIRST_BLOOD');
        addAch('CHECKERS_MASTER');
      }
      xp += won ? 60 : 40;
      sessionEntry = {
        game: 'CHECKERS',
        mode: 'Damas 8×8',
        result: won ? 'WIN' : draw ? 'DRAW' : 'LOSS',
        accuracyPct: won ? 85 : draw ? 75 : 65,
        xpEarned: won ? 60 : 40,
        summary: won ? 'Vitória em Damas Brasileiras' : 'Partida de Damas concluída',
      };
      break;
    }
    case 'CHECKERS_BRILLIANT':
      checkers.brilliants += 1;
      optimalMoves += 1;
      xp += 30;
      addAch('BRILLIANT_MIND');
      break;
    case 'BOSS_RUSH_CHECKERS': {
      const stage = Math.min(10, Math.max(0, Math.floor(Number(value) || 0)));
      checkers.bossRushBest = Math.max(checkers.bossRushBest || 0, stage);
      xp += stage * 40;
      if (stage >= 1) {
        addAch('GRANDMASTER_SLAYER');
        addAch('CHECKERS_MASTER');
      }
      sessionEntry = {
        game: 'CHECKERS',
        mode: 'Boss Rush',
        result: stage >= 5 ? 'WIN' : 'PRACTICE',
        accuracyPct: Math.min(100, 60 + stage * 8),
        xpEarned: stage * 40,
        summary: `Boss Rush de Damas · Estágio ${stage}/5`,
      };
      break;
    }
    case 'LUDO_GAME_END': {
      const payload = typeof value === 'object' && value !== null ? value : {};
      const won = Boolean(payload.won);
      const captures = Math.max(0, Math.floor(Number(payload.captures) || 0));
      const mode = String(payload.mode || 'Clássico').slice(0, 40);
      ludo.matches += 1;
      ludo.captures += captures;
      gamesPlayed += 1;
      if (won) {
        ludo.wins += 1;
        gamesWon += 1;
        addAch('FIRST_BLOOD');
        addAch('LUDO_CHAMPION');
      }
      if (ludo.captures >= 5) addAch('LUDO_HUNTER');
      const gained = won ? 85 : 35;
      xp += gained;
      sessionEntry = {
        game: 'LUDO',
        mode,
        result: won ? 'WIN' : 'LOSS',
        accuracyPct: Math.min(100, (won ? 82 : 62) + Math.min(18, captures * 4)),
        xpEarned: gained,
        summary: `Ludo ${mode} · ${captures} captura(s)`,
      };
      break;
    }
    case 'LUDO_CUP_WIN':
      ludo.cupsWon += 1;
      xp += 140;
      addAch('LUDO_CUP_KING');
      sessionEntry = {
        game: 'LUDO',
        mode: 'Mini-Copa Bo3',
        result: 'WIN',
        accuracyPct: 92,
        xpEarned: 140,
        summary: 'Campeão da Mini-Copa Melhor de 3 no Ludo',
      };
      break;
    case 'POOL_GAME_END': {
      const payload = typeof value === 'object' && value !== null ? value : {};
      const won = Boolean(payload.won);
      const potted = Math.max(0, Math.floor(Number(payload.potted) || 0));
      const bestRun = Math.min(100, Math.max(0, Math.floor(Number(payload.bestRun) || 0)));
      const mode = String(payload.mode || 'Bola 8').slice(0, 40);
      pool.matches += 1;
      pool.potted += potted;
      pool.bestRun = Math.max(pool.bestRun || 0, bestRun);
      gamesPlayed += 1;
      if (won) {
        pool.wins += 1;
        gamesWon += 1;
        addAch('FIRST_BLOOD');
        addAch('POOL_CHAMPION');
      }
      if (pool.wins >= 5) addAch('POOL_SHARK_5');
      if (bestRun >= 4) addAch('POOL_RUN_KING');
      const gained = won ? 90 : 35;
      xp += gained;
      sessionEntry = {
        game: 'POOL',
        mode,
        result: won ? 'WIN' : 'LOSS',
        accuracyPct: Math.min(100, 55 + potted * 5 + bestRun * 4),
        xpEarned: gained,
        summary: `Sinuca 3D ${mode} · ${potted} encaçapadas · seq. ${bestRun}`,
      };
      break;
    }
    default:
      return null;
  }

  return {
    nextProfilePatch: {
      xp,
      gamesPlayed,
      gamesWon,
      optimalMoves,
      puzzlesSolved,
      pokerStats: poker,
      chessStats: chess,
      checkersStats: checkers,
      ludoStats: ludo,
      poolStats: pool,
      achievements,
    },
    sessionEntry,
  };
}

/**
 * Computes rich per-profile performance methods, diagnostics, and learning mastery metrics.
 */
export function computePerformanceReport(profile, learnings = [], sessions = []) {
  const safe = profile || createDefaultProfileData({ uid: 'guest', handle: 'guest', nickname: 'Visitante' });
  const mastered = new Set(Array.isArray(safe.masteredSkills) ? safe.masteredSkills : []);
  const rankInfo = computeProfileRank(safe.xp);

  const poker = safe.pokerStats || {};
  const chess = safe.chessStats || {};
  const checkers = safe.checkersStats || {};
  const ludo = safe.ludoStats || {};
  const pool = safe.poolStats || {};

  const pokerDecisions = (poker.optimal || 0) + (poker.mistakes || 0) + (poker.blunders || 0);
  const pokerAccuracy = pokerDecisions > 0 ? Math.round(((poker.optimal || 0) / pokerDecisions) * 100) : null;

  const gameBreakdown = GAME_ORDER.map((gameId) => {
    const meta = GAME_META[gameId];
    const skillsForGame = SKILL_CURRICULUM.filter((s) => s.game === gameId);
    const masteredForGame = skillsForGame.filter((s) => mastered.has(s.id)).length;
    const skillPct = skillsForGame.length ? Math.round((masteredForGame / skillsForGame.length) * 100) : 0;
    const notesCount = learnings.filter((l) => l.game === gameId).length;

    let played = 0;
    let wins = 0;
    let highlight = '—';

    if (gameId === 'POKER') {
      played = poker.hands || 0;
      wins = poker.wins || 0;
      highlight = pokerAccuracy !== null
        ? `${pokerAccuracy}% GTO (${poker.optimal || 0} ótimas)`
        : `${poker.optimal || 0} ótimas · Boss ${poker.bossRushBest || 0}/5`;
    } else if (gameId === 'CHESS') {
      played = chess.matches || 0;
      wins = chess.wins || 0;
      highlight = `Rush ${chess.puzzleRushBest || 0} · ${chess.brilliants || 0} brilh.`;
    } else if (gameId === 'CHECKERS') {
      played = checkers.matches || 0;
      wins = checkers.wins || 0;
      highlight = `${checkers.brilliants || 0} brilh. · Boss ${checkers.bossRushBest || 0}/5`;
    } else if (gameId === 'LUDO') {
      played = ludo.matches || 0;
      wins = ludo.wins || 0;
      highlight = `${ludo.captures || 0} cap. · ${ludo.cupsWon || 0} copas`;
    } else if (gameId === 'POOL') {
      played = pool.matches || 0;
      wins = pool.wins || 0;
      highlight = `Seq. ${pool.bestRun || 0} · ${pool.potted || 0} bolas`;
    }

    const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
    const scoreIndex = Math.round(winRate * 0.45 + skillPct * 0.4 + Math.min(100, played * 8) * 0.15);

    return {
      gameId,
      name: meta.name,
      shortName: meta.shortName,
      href: meta.href,
      accent: meta.accent,
      played,
      wins,
      winRate,
      highlight,
      masteredCount: masteredForGame,
      totalSkills: skillsForGame.length,
      skillPct,
      notesCount,
      scoreIndex,
    };
  });

  const totalPlayed = Math.max(
    Number(safe.gamesPlayed) || 0,
    gameBreakdown.reduce((acc, g) => acc + g.played, 0)
  );
  const totalWins = Math.max(
    Number(safe.gamesWon) || 0,
    gameBreakdown.reduce((acc, g) => acc + g.wins, 0)
  );
  const overallWinRate = totalPlayed > 0 ? Math.round((totalWins / totalPlayed) * 100) : 0;

  const dominatedNotes = learnings.filter((l) => l.mastery === 'DOMINADO').length;
  const totalLearned = Math.max(Number(safe.learnedCount) || 0, mastered.size + dominatedNotes);
  const curriculumPct = Math.round((mastered.size / SKILL_CURRICULUM.length) * 100);

  const avgSessionAcc = sessions.length > 0
    ? Math.round(sessions.reduce((s, item) => s + (Number(item.accuracyPct) || 0), 0) / sessions.length)
    : pokerAccuracy;

  // Consistency index combining activity, learning mastery, and win/accuracy balance
  const consistencyScore = Math.min(
    100,
    Math.round(
      Math.min(100, totalPlayed * 5) * 0.25 +
      overallWinRate * 0.35 +
      curriculumPct * 0.25 +
      (avgSessionAcc ?? 60) * 0.15
    )
  );

  const activeGames = gameBreakdown.filter((g) => g.played > 0 || g.masteredCount > 0);
  const strongestGame = activeGames.length
    ? [...activeGames].sort((a, b) => b.scoreIndex - a.scoreIndex)[0]
    : gameBreakdown[0];

  const focusGame = [...gameBreakdown].sort((a, b) => a.skillPct - b.skillPct || a.played - b.played)[0];
  const nextSkill = SKILL_CURRICULUM.find((s) => s.game === focusGame.gameId && !mastered.has(s.id))
    || SKILL_CURRICULUM.find((s) => !mastered.has(s.id))
    || null;

  return {
    rankInfo,
    totalPlayed,
    totalWins,
    overallWinRate,
    optimalMoves: Number(safe.optimalMoves) || 0,
    puzzlesSolved: Number(safe.puzzlesSolved) || 0,
    masteredCount: mastered.size,
    totalCurriculum: SKILL_CURRICULUM.length,
    curriculumPct,
    totalNotes: learnings.length,
    dominatedNotes,
    totalLearned,
    avgAccuracyPct: avgSessionAcc,
    consistencyScore,
    strongestGame,
    focusGame,
    nextSkill,
    gameBreakdown,
  };
}

export function compareProfiles(myProfile, friendProfile) {
  const mine = computePerformanceReport(myProfile);
  const theirs = computePerformanceReport(friendProfile);

  return {
    summary: [
      { label: 'XP Total', mine: mine.rankInfo.xp, theirs: theirs.rankInfo.xp, unit: ' XP' },
      { label: 'Taxa de Vitória', mine: mine.overallWinRate, theirs: theirs.overallWinRate, unit: '%' },
      { label: 'Trilha Dominada', mine: mine.curriculumPct, theirs: theirs.curriculumPct, unit: '%' },
      { label: 'Jogadas Ótimas/Brilh.', mine: mine.optimalMoves, theirs: theirs.optimalMoves, unit: '' },
    ],
    byGame: GAME_ORDER.map((gameId, idx) => ({
      gameId,
      name: GAME_META[gameId].shortName,
      myWinRate: mine.gameBreakdown[idx].winRate,
      theirWinRate: theirs.gameBreakdown[idx].winRate,
      myPlayed: mine.gameBreakdown[idx].played,
      theirPlayed: theirs.gameBreakdown[idx].played,
      mySkillPct: mine.gameBreakdown[idx].skillPct,
      theirSkillPct: theirs.gameBreakdown[idx].skillPct,
    })),
  };
}

export function buildShareUrl(origin, handle, mode = 'profile') {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const cleanHandle = normalizeHandle(handle);
  if (!cleanHandle) return `${cleanOrigin}/perfil`;
  return mode === 'invite'
    ? `${cleanOrigin}/perfil?invite=${encodeURIComponent(cleanHandle)}`
    : `${cleanOrigin}/perfil?u=${encodeURIComponent(cleanHandle)}`;
}
