import crypto from 'node:crypto';
import { getDb } from './db.js';
import { getProfile, addCoinsTransaction, awardTrophy } from './profileStore.js';
import { startGame } from './gameManager.js';

const BOT_ROSTER = [
  { id: 'GRANDMASTER_2400', name: 'GM Kaspar', elo: 2400, botId: 'GRANDMASTER_2400' },
  { id: 'MASTER_2000', name: 'FM Mikhail', elo: 2050, botId: 'MASTER_2000' },
  { id: 'MASTER_2000_B', name: 'FM Sofia', elo: 1960, botId: 'MASTER_2000' },
  { id: 'ADVANCED_1600', name: 'CM Rafael', elo: 1680, botId: 'ADVANCED_1600' },
  { id: 'ADVANCED_1600_B', name: 'CM Helena', elo: 1580, botId: 'ADVANCED_1600' },
  { id: 'CLUB_1200', name: 'Lucas Clube', elo: 1280, botId: 'CLUB_1200' },
  { id: 'CLUB_1200_B', name: 'Marina Clube', elo: 1180, botId: 'CLUB_1200' },
  { id: 'CLUB_1200_C', name: 'Bruno Tático', elo: 1120, botId: 'CLUB_1200' },
  { id: 'BEGINNER_800', name: 'Taverna Leo', elo: 890, botId: 'BEGINNER_800' },
  { id: 'BEGINNER_800_B', name: 'Taverna Ana', elo: 820, botId: 'BEGINNER_800' },
  { id: 'BEGINNER_800_C', name: 'Taverna Pedro', elo: 780, botId: 'BEGINNER_800' },
];

function makeError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function computeBuchholz(participants) {
  const byId = new Map(participants.map((p) => [p.id, p]));
  for (const p of participants) {
    p.buchholz = p.opponents.reduce((sum, oppId) => {
      const opp = byId.get(oppId);
      return sum + (opp ? opp.points : 0);
    }, 0);
  }
}

export function sortStandings(participants) {
  computeBuchholz(participants);
  return [...participants].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.buchholz !== a.buchholz) return b.buchholz - a.buchholz;
    return b.elo - a.elo;
  });
}

function pairSwissRound(participants) {
  const sorted = sortStandings(participants);
  const used = new Set();
  const pairings = [];

  for (let i = 0; i < sorted.length; i++) {
    const p1 = sorted[i];
    if (used.has(p1.id)) continue;

    let partnerIdx = -1;
    // Prefer someone not yet played
    for (let j = i + 1; j < sorted.length; j++) {
      const p2 = sorted[j];
      if (!used.has(p2.id) && !p1.opponents.includes(p2.id)) {
        partnerIdx = j;
        break;
      }
    }
    // Fallback if all remaining already played
    if (partnerIdx === -1) {
      for (let j = i + 1; j < sorted.length; j++) {
        if (!used.has(sorted[j].id)) {
          partnerIdx = j;
          break;
        }
      }
    }

    if (partnerIdx !== -1) {
      const p2 = sorted[partnerIdx];
      used.add(p1.id);
      used.add(p2.id);
      const p1White = p1.whites <= p2.whites;
      pairings.push({
        whiteId: p1White ? p1.id : p2.id,
        blackId: p1White ? p2.id : p1.id,
        result: null,
        gameId: null,
      });
    }
  }
  return pairings;
}

function simulateBotMatch(white, black) {
  const expectedWhite = 1 / (1 + Math.pow(10, (black.elo - white.elo) / 400));
  const drawProb = 0.22;
  const r = Math.random();
  if (r < expectedWhite - drawProb / 2) return '1-0';
  if (r < expectedWhite + drawProb / 2) return '1/2-1/2';
  return '0-1';
}

function applyMatchResult(participants, pairing, result) {
  pairing.result = result;
  const w = participants.find((p) => p.id === pairing.whiteId);
  const b = participants.find((p) => p.id === pairing.blackId);
  if (!w || !b) return;

  w.opponents.push(b.id);
  b.opponents.push(w.id);
  w.whites += 1;

  if (result === '1-0') {
    w.points += 1;
    w.wins += 1;
    b.losses += 1;
  } else if (result === '0-1') {
    b.points += 1;
    b.wins += 1;
    w.losses += 1;
  } else {
    w.points += 0.5;
    b.points += 0.5;
    w.draws += 1;
    b.draws += 1;
  }
}

function saveTournament(t) {
  const db = getDb();
  const stateJson = JSON.stringify({
    timeControl: t.timeControl,
    participants: t.participants,
    rounds: t.rounds,
    prizes: t.prizes || null,
  });

  db.prepare(`
    UPDATE arena_chess_tournaments SET
      status = ?,
      current_round = ?,
      state_json = ?,
      completed_at = ?
    WHERE id = ?
  `).run(t.status, t.currentRound, stateJson, t.completedAt || null, t.id);
}

function loadTournament(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM arena_chess_tournaments WHERE id = ?').get(id);
  if (!row) return null;
  const parsed = JSON.parse(row.state_json);
  return {
    id: row.id,
    name: row.name,
    format: row.format,
    entryFee: row.entry_fee,
    prizePool: row.prize_pool,
    status: row.status,
    currentRound: row.current_round,
    totalRounds: row.total_rounds,
    timeControl: parsed.timeControl,
    participants: parsed.participants,
    rounds: parsed.rounds,
    prizes: parsed.prizes || null,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function formatTournamentResponse(t) {
  const standings = sortStandings(t.participants).map((p) => ({
    ...p,
    isPlayer: p.id === 'PLAYER',
  }));
  const byId = new Map(t.participants.map((p) => [p.id, p]));
  const currentRoundObj = t.rounds[t.currentRound - 1] || null;
  const pairings = (currentRoundObj ? currentRoundObj.pairings : []).map((pr) => ({
    ...pr,
    whiteName: pr.whiteName || byId.get(pr.whiteId)?.name || pr.whiteId,
    blackName: pr.blackName || byId.get(pr.blackId)?.name || pr.blackId,
  }));
  return {
    id: t.id,
    name: t.name,
    format: t.format,
    entryFee: t.entryFee,
    prizePool: t.prizePool,
    status: t.status,
    currentRound: t.currentRound,
    totalRounds: t.totalRounds,
    timeControl: t.timeControl,
    standings,
    pairings,
    rounds: t.rounds,
    prizes: t.prizes,
  };
}

function finalizeTournament(t) {
  t.status = 'COMPLETED';
  t.completedAt = new Date().toISOString();
  const standings = sortStandings(t.participants);
  const shares = [0.5, 0.3, 0.2];
  const prizes = [];

  for (let i = 0; i < 3 && i < standings.length; i++) {
    const amount = Math.round(t.prizePool * shares[i]);
    prizes.push({ rank: i + 1, id: standings[i].id, name: standings[i].name, amount });
    if (standings[i].id === 'PLAYER') {
      addCoinsTransaction('TOURNAMENT_PRIZE', amount, `Premiação ${i + 1}º lugar: ${t.name}`, t.id);
      awardTrophy({
        tournamentId: t.id,
        name: t.name,
        rank: i + 1,
        format: t.format,
      });
    }
  }
  t.prizes = prizes;
  saveTournament(t);
}

export function listTournaments() {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM arena_chess_tournaments ORDER BY created_at DESC LIMIT 20').all();
  let active = null;
  const history = [];

  for (const row of rows) {
    const t = formatTournamentResponse(loadTournament(row.id));
    if (row.status === 'ACTIVE' && !active) {
      active = t;
    } else {
      history.push(t);
    }
  }
  return { active, history };
}

export function getTournament(id) {
  const t = loadTournament(id);
  if (!t) throw makeError(404, 'TOURNAMENT_NOT_FOUND', 'Torneio não encontrado');
  return { tournament: formatTournamentResponse(t) };
}

export function createTournament({
  name = 'Copa Royal Arena',
  format = 'SWISS_4',
  entryFee = 100,
  timeControl = 'BLITZ_3_2',
} = {}) {
  const db = getDb();
  const existingActive = db.prepare("SELECT id FROM arena_chess_tournaments WHERE status = 'ACTIVE'").get();
  if (existingActive) {
    throw makeError(409, 'TOURNAMENT_ALREADY_ACTIVE', 'Já existe um torneio ativo');
  }

  const fee = Math.max(50, Math.min(1000, Number(entryFee) || 100));
  const totalRounds = format === 'SWISS_6' ? 6 : 4;
  const botCount = format === 'SWISS_6' ? 11 : 7;

  const id = crypto.randomUUID();
  const { profile } = addCoinsTransaction('TOURNAMENT_ENTRY', -fee, `Inscrição: ${name}`, id);

  const participants = [
    {
      id: 'PLAYER',
      name: profile.username,
      elo: profile.elo_rating,
      isBot: false,
      points: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      buchholz: 0,
      whites: 0,
      opponents: [],
    },
    ...BOT_ROSTER.slice(0, botCount).map((b) => ({
      id: b.id,
      botId: b.botId,
      name: b.name,
      elo: b.elo,
      isBot: true,
      points: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      buchholz: 0,
      whites: 0,
      opponents: [],
    })),
  ];

  const prizePool = fee * participants.length;
  const t = {
    id,
    name: String(name).slice(0, 48),
    format,
    entryFee: fee,
    prizePool,
    status: 'ACTIVE',
    currentRound: 0,
    totalRounds,
    timeControl,
    participants,
    rounds: [],
    prizes: null,
  };

  db.prepare(`
    INSERT INTO arena_chess_tournaments (id, name, format, entry_fee, prize_pool, status, current_round, total_rounds, state_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    t.id, t.name, t.format, t.entryFee, t.prizePool, t.status, t.currentRound, t.totalRounds,
    JSON.stringify({ timeControl: t.timeControl, participants: t.participants, rounds: t.rounds, prizes: null })
  );

  return { tournament: formatTournamentResponse(t), profile };
}

export async function startNextRound(tournamentId) {
  const t = loadTournament(tournamentId);
  if (!t) throw makeError(404, 'TOURNAMENT_NOT_FOUND', 'Torneio não encontrado');
  if (t.status !== 'ACTIVE') {
    throw makeError(409, 'TOURNAMENT_NOT_ACTIVE', 'O torneio já foi encerrado');
  }

  // Ensure previous round player match is finished
  if (t.currentRound > 0) {
    const prevRound = t.rounds[t.currentRound - 1];
    const pending = prevRound?.pairings.some((p) => !p.result);
    if (pending) {
      throw makeError(409, 'ROUND_IN_PROGRESS', 'Aguarde a conclusão da rodada atual');
    }
  }

  if (t.currentRound >= t.totalRounds) {
    finalizeTournament(t);
    return { tournament: formatTournamentResponse(t), playerMatchGameId: null };
  }

  t.currentRound += 1;
  const pairings = pairSwissRound(t.participants);
  let playerMatchGameId = null;

  for (const pairing of pairings) {
    const isPlayerMatch = pairing.whiteId === 'PLAYER' || pairing.blackId === 'PLAYER';
    if (!isPlayerMatch) {
      const w = t.participants.find((p) => p.id === pairing.whiteId);
      const b = t.participants.find((p) => p.id === pairing.blackId);
      const result = simulateBotMatch(w, b);
      applyMatchResult(t.participants, pairing, result);
    } else {
      const playerColor = pairing.whiteId === 'PLAYER' ? 'w' : 'b';
      const oppId = playerColor === 'w' ? pairing.blackId : pairing.whiteId;
      const opp = t.participants.find((p) => p.id === oppId);
      const roundNum = t.currentRound;

      const { gameId } = await startGame({
        mode: 'TOURNAMENT',
        botId: opp.botId || 'CLUB_1200',
        color: playerColor,
        timeControl: t.timeControl,
        coachEnabled: false,
        tournamentId: t.id,
        onGameEnd: (_game, state) => {
          const fresh = loadTournament(t.id);
          if (!fresh || fresh.status !== 'ACTIVE') return;
          const rObj = fresh.rounds[roundNum - 1];
          const pObj = rObj?.pairings.find((p) => p.whiteId === 'PLAYER' || p.blackId === 'PLAYER');
          if (pObj && !pObj.result && state.result?.score) {
            applyMatchResult(fresh.participants, pObj, state.result.score);
            if (fresh.currentRound >= fresh.totalRounds) {
              finalizeTournament(fresh);
            } else {
              saveTournament(fresh);
            }
          }
        },
      });
      pairing.gameId = gameId;
      playerMatchGameId = gameId;
    }
  }

  t.rounds.push({ round: t.currentRound, pairings });
  saveTournament(t);

  return { tournament: formatTournamentResponse(t), playerMatchGameId };
}

export function forfeitTournament(tournamentId) {
  const t = loadTournament(tournamentId);
  if (!t) throw makeError(404, 'TOURNAMENT_NOT_FOUND', 'Torneio não encontrado');
  t.status = 'FORFEITED';
  t.completedAt = new Date().toISOString();
  saveTournament(t);
  return { tournament: formatTournamentResponse(t) };
}
