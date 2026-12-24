/**
 * Royal Checkers Arena — Local Tournaments (SWISS_4 & ARENA_CUP)
 */

import crypto from 'node:crypto';
import { getDb } from './db.js';
import { normalizeVariant } from '../engine/board.js';
import { getProfile, addCoinsTransaction } from './profileStore.js';
import { startGame } from './gameManager.js';

const BOT_POOL = [
  { id: 'bot_vektor', name: 'Vektor "Grão-Mestre"', elo: 2400, botId: 'GRANDMASTER_2400' },
  { id: 'bot_helena', name: 'Helena "Mestra"', elo: 2000, botId: 'MASTER_2000' },
  { id: 'bot_rafael', name: 'Rafael "Clube"', elo: 1600, botId: 'CLUB_1600' },
  { id: 'bot_marina', name: 'Marina "Tática"', elo: 1200, botId: 'CASUAL_1200' },
  { id: 'bot_lucas', name: 'Lucas "Calouro"', elo: 800, botId: 'BEGINNER_800' },
  { id: 'bot_caio', name: 'Caio "Diagonal"', elo: 1450, botId: 'CLUB_1600' },
  { id: 'bot_sofia', name: 'Sofia "Gambito"', elo: 1780, botId: 'MASTER_2000' },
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

function sortStandings(participants) {
  computeBuchholz(participants);
  return [...participants].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.buchholz !== a.buchholz) return b.buchholz - a.buchholz;
    if (b.wins !== a.wins) return b.wins - a.wins;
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
    for (let j = i + 1; j < sorted.length; j++) {
      const p2 = sorted[j];
      if (!used.has(p2.id) && !p1.opponents.includes(p2.id)) {
        partnerIdx = j;
        break;
      }
    }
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
        id: `pair_${crypto.randomBytes(4).toString('hex')}`,
        whiteId: p1White ? p1.id : p2.id,
        blackId: p1White ? p2.id : p1.id,
        whiteName: p1White ? p1.name : p2.name,
        blackName: p1White ? p2.name : p1.name,
        status: 'PENDING',
        result: null,
        gameId: null,
      });
    }
  }
  return pairings;
}

function pairKnockoutRound(participants) {
  const active = participants.filter((p) => !p.eliminated);
  const pairings = [];
  for (let i = 0; i + 1 < active.length; i += 2) {
    const p1 = active[i];
    const p2 = active[i + 1];
    const p1White = p1.whites <= p2.whites;
    pairings.push({
      id: `pair_${crypto.randomBytes(4).toString('hex')}`,
      whiteId: p1White ? p1.id : p2.id,
      blackId: p1White ? p2.id : p1.id,
      whiteName: p1White ? p1.name : p2.name,
      blackName: p1White ? p2.name : p1.name,
      status: 'PENDING',
      result: null,
      gameId: null,
    });
  }
  return pairings;
}

function simulateBotMatch(white, black) {
  const diff = white.elo - black.elo;
  const expectedWhite = 1 / (1 + Math.pow(10, -diff / 400));
  const drawProb = 0.16;
  const roll = Math.random();
  if (roll < drawProb) return '1/2-1/2';
  const winThreshold = drawProb + (1 - drawProb) * expectedWhite;
  return roll < winThreshold ? '1-0' : '0-1';
}

function applyMatchResultToStandings(tournamentState, pairing, result) {
  const byId = new Map(tournamentState.participants.map((p) => [p.id, p]));
  const white = byId.get(pairing.whiteId);
  const black = byId.get(pairing.blackId);
  if (!white || !black) return;

  pairing.status = 'COMPLETED';
  pairing.result = result;

  white.opponents.push(black.id);
  black.opponents.push(white.id);
  white.whites += 1;

  if (result === '1-0') {
    white.points += 1;
    white.wins += 1;
    black.losses += 1;
    if (tournamentState.format === 'ARENA_CUP') black.eliminated = true;
  } else if (result === '0-1') {
    black.points += 1;
    black.wins += 1;
    white.losses += 1;
    if (tournamentState.format === 'ARENA_CUP') white.eliminated = true;
  } else {
    white.points += 0.5;
    black.points += 0.5;
    white.draws += 1;
    black.draws += 1;
    // In knockout cup, tiebreak by higher Elo or slight random advance if needed
    if (tournamentState.format === 'ARENA_CUP') {
      if (white.elo >= black.elo) black.eliminated = true;
      else white.eliminated = true;
    }
  }
}

function saveTournamentRow(row) {
  const db = getDb();
  db.prepare(
    `UPDATE arena_checkers_tournaments
     SET status = ?, current_round = ?, state_json = ?, completed_at = ?
     WHERE id = ?`
  ).run(row.status, row.current_round, JSON.stringify(row.state), row.completed_at || null, row.id);
}

function finalizeTournamentIfDone(row) {
  const state = row.state;
  const currentRoundObj = state.rounds[state.rounds.length - 1];
  const roundDone = currentRoundObj && currentRoundObj.pairings.every((p) => p.status === 'COMPLETED');

  if (!roundDone || row.current_round < row.total_rounds) {
    return;
  }

  row.status = 'COMPLETED';
  row.completed_at = new Date().toISOString();
  const standings = sortStandings(state.participants);
  state.standings = standings;

  // Distribute prizePool: 50% 1st, 30% 2nd, 20% 3rd
  const splits = [0.5, 0.3, 0.2];
  const prizes = [];
  for (let i = 0; i < Math.min(3, standings.length); i++) {
    const winner = standings[i];
    const prizeCoins = Math.round(row.prize_pool * splits[i]);
    prizes.push({ rank: i + 1, participantId: winner.id, name: winner.name, coins: prizeCoins });
    if (winner.isPlayer && prizeCoins > 0) {
      addCoinsTransaction(
        'TOURNAMENT_PRIZE',
        prizeCoins,
        `Prêmio do torneio "${row.name}" (${i + 1}º lugar)`,
        row.id
      );
    }
  }
  state.prizes = prizes;
  saveTournamentRow(row);
}

function formatTournamentResponse(row) {
  const state = typeof row.state_json === 'string' ? JSON.parse(row.state_json) : row.state;
  const standings = sortStandings(state.participants);
  const currentRoundObj = state.rounds[state.rounds.length - 1] || null;
  return {
    id: row.id,
    name: row.name,
    variant: row.variant,
    format: row.format,
    entryFee: row.entry_fee,
    prizePool: row.prize_pool,
    status: row.status,
    currentRound: row.current_round,
    totalRounds: row.total_rounds,
    participants: state.participants,
    standings,
    pairings: currentRoundObj ? currentRoundObj.pairings : [],
    rounds: state.rounds,
    prizes: state.prizes || [],
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function loadTournamentRow(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM arena_checkers_tournaments WHERE id = ?').get(id);
  if (!row) {
    throw makeError(404, 'TOURNAMENT_NOT_FOUND', 'Torneio não encontrado.');
  }
  row.state = JSON.parse(row.state_json);
  return row;
}

export function listTournaments() {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM arena_checkers_tournaments ORDER BY created_at DESC, rowid DESC')
    .all();
  return {
    tournaments: rows.map((r) => formatTournamentResponse(r)),
  };
}

export function getTournament(id) {
  const row = loadTournamentRow(id);
  return { tournament: formatTournamentResponse(row) };
}

export function createTournament(body = {}) {
  const name = String(body.name || 'Copa Royal Checkers').trim().slice(0, 60) || 'Copa Royal Checkers';
  const variant = normalizeVariant(body.variant || 'BRAZILIAN');
  const format = String(body.format || 'SWISS_4').toUpperCase();
  if (format !== 'SWISS_4' && format !== 'ARENA_CUP') {
    throw makeError(400, 'INVALID_TOURNAMENT_FORMAT', 'Formato inválido. Use SWISS_4 ou ARENA_CUP.');
  }

  const entryFee = Math.max(0, Math.round(Number(body.entryFee ?? 100)));
  const timeControl = String(body.timeControl || '5+3');
  const profile = getProfile();

  const botCount = format === 'SWISS_4' ? 5 : 7;
  const totalRounds = format === 'SWISS_4' ? 4 : 3;
  const totalParticipants = botCount + 1;
  const prizePool = entryFee > 0 ? entryFee * totalParticipants : 300;
  const id = `trn_${crypto.randomBytes(5).toString('hex')}`;

  if (entryFee > 0) {
    addCoinsTransaction('TOURNAMENT_ENTRY', -entryFee, `Inscrição no torneio "${name}"`, id);
  }

  const participants = [
    {
      id: 'player',
      name: profile.username,
      elo: profile.eloRating,
      isPlayer: true,
      points: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      buchholz: 0,
      whites: 0,
      eliminated: false,
      opponents: [],
    },
    ...BOT_POOL.slice(0, botCount).map((b) => ({
      id: b.id,
      name: b.name,
      elo: b.elo,
      botId: b.botId,
      isPlayer: false,
      points: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      buchholz: 0,
      whites: 0,
      eliminated: false,
      opponents: [],
    })),
  ];

  const round1Pairings =
    format === 'SWISS_4' ? pairSwissRound(participants) : pairKnockoutRound(participants);

  const state = {
    format,
    timeControl,
    participants,
    standings: sortStandings(participants),
    rounds: [
      {
        round: 1,
        status: 'PENDING',
        pairings: round1Pairings,
      },
    ],
    prizes: [],
  };

  const db = getDb();
  db.prepare(
    `INSERT INTO arena_checkers_tournaments (id, name, variant, format, entry_fee, prize_pool, status, current_round, total_rounds, state_json)
     VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?)`
  ).run(id, name, variant, format, entryFee, prizePool, totalRounds, JSON.stringify(state));

  return { tournament: formatTournamentResponse(loadTournamentRow(id)) };
}

export async function startNextRound(id) {
  const row = loadTournamentRow(id);
  if (row.status === 'FORFEITED') {
    throw makeError(400, 'TOURNAMENT_FORFEITED', 'Este torneio foi abandonado.');
  }
  if (row.status === 'COMPLETED') {
    return {
      tournament: formatTournamentResponse(row),
      playerGameId: null,
    };
  }

  const state = row.state;
  let targetRound = state.rounds[state.rounds.length - 1];

  // If current round is already completed, create the next round
  const currentRoundDone = targetRound.pairings.every((p) => p.status === 'COMPLETED');
  if (currentRoundDone) {
    if (row.current_round >= row.total_rounds) {
      finalizeTournamentIfDone(row);
      return { tournament: formatTournamentResponse(row), playerGameId: null };
    }
    row.current_round += 1;
    const nextPairings =
      row.format === 'SWISS_4'
        ? pairSwissRound(state.participants)
        : pairKnockoutRound(state.participants);
    targetRound = {
      round: row.current_round,
      status: 'PENDING',
      pairings: nextPairings,
    };
    state.rounds.push(targetRound);
  }

  let playerGameId = null;
  let playerGameSnapshot = null;

  for (const pairing of targetRound.pairings) {
    if (pairing.status === 'COMPLETED') continue;

    const isPlayerMatch = pairing.whiteId === 'player' || pairing.blackId === 'player';
    if (isPlayerMatch) {
      if (pairing.gameId) {
        playerGameId = pairing.gameId;
      } else {
        const playerColor = pairing.whiteId === 'player' ? 'w' : 'b';
        const oppId = playerColor === 'w' ? pairing.blackId : pairing.whiteId;
        const opp = state.participants.find((p) => p.id === oppId);
        const gameSnapshot = await startGame({
          mode: 'TOURNAMENT',
          variant: row.variant,
          botId: opp?.botId || 'CLUB_1600',
          botNameOverride: opp?.name,
          botEloOverride: opp?.elo,
          color: playerColor,
          timeControl: state.timeControl || '5+3',
          tournamentId: row.id,
          onFinish: ({ result }) => {
            const freshRow = loadTournamentRow(row.id);
            const freshRound = freshRow.state.rounds.find((r) => r.round === targetRound.round);
            const freshPairing = freshRound?.pairings.find((p) => p.id === pairing.id);
            if (freshPairing && freshPairing.status !== 'COMPLETED') {
              applyMatchResultToStandings(freshRow.state, freshPairing, result);
              if (freshRound.pairings.every((p) => p.status === 'COMPLETED')) {
                freshRound.status = 'COMPLETED';
              }
              freshRow.state.standings = sortStandings(freshRow.state.participants);
              saveTournamentRow(freshRow);
              finalizeTournamentIfDone(freshRow);
            }
          },
        });
        pairing.status = 'IN_PROGRESS';
        pairing.gameId = gameSnapshot.gameId;
        playerGameId = gameSnapshot.gameId;
        playerGameSnapshot = gameSnapshot;
      }
    } else {
      const white = state.participants.find((p) => p.id === pairing.whiteId);
      const black = state.participants.find((p) => p.id === pairing.blackId);
      const result = simulateBotMatch(white, black);
      applyMatchResultToStandings(state, pairing, result);
    }
  }

  targetRound.status = targetRound.pairings.every((p) => p.status === 'COMPLETED')
    ? 'COMPLETED'
    : 'IN_PROGRESS';
  state.standings = sortStandings(state.participants);
  saveTournamentRow(row);
  finalizeTournamentIfDone(row);

  return {
    tournament: formatTournamentResponse(loadTournamentRow(id)),
    playerGameId,
    playerGame: playerGameSnapshot,
  };
}

export function forfeitTournament(id) {
  const row = loadTournamentRow(id);
  if (row.status !== 'ACTIVE') {
    throw makeError(400, 'TOURNAMENT_NOT_ACTIVE', 'Este torneio já foi finalizado.');
  }
  row.status = 'FORFEITED';
  row.completed_at = new Date().toISOString();
  saveTournamentRow(row);
  return { tournament: formatTournamentResponse(loadTournamentRow(id)) };
}
