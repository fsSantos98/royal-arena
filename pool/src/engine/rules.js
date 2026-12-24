/**
 * Royal Sinuca 3D — Regras completas: Bola 8, Bola 9 e Prática Livre.
 */

import { BALL_R, FOOT_SPOT_X, HALF_L, HALF_W, HEAD_STRING_X } from './constants.js';
import { createBall } from './physics.js';

export const POOL_MODES = {
  eight: { id: 'eight', name: 'Bola 8', desc: 'Lisas vs Listradas — mate a 8 por último.' },
  nine: { id: 'nine', name: 'Bola 9', desc: 'Acerte sempre a menor bola até a 9.' },
  practice: { id: 'practice', name: 'Prática Livre', desc: 'Treine efeitos, cortes e tabelas sem limite.' },
};

export function getBallGroup(ballId) {
  if (ballId >= 1 && ballId <= 7) return 'solids';
  if (ballId >= 9 && ballId <= 15) return 'stripes';
  if (ballId === 8) return 'eight';
  return 'cue';
}

export function createRack(mode = 'eight', rng = Math.random) {
  const balls = [];
  const r = BALL_R * 1.015; // micro folga para triângulo estável
  const rowDx = Math.sqrt(3) * r;

  // Bola branca no ponto de saída
  balls.push(createBall(0, HEAD_STRING_X, 0));

  if (mode === 'nine') {
    // Losango clássico de 9 bolas (1 na ponta, 9 no centro)
    const middle = [2, 3, 4, 5, 6, 7, 8];
    for (let i = middle.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [middle[i], middle[j]] = [middle[j], middle[i]];
    }
    const diamondIds = [1, middle[0], middle[1], middle[2], 9, middle[3], middle[4], middle[5], middle[6]];
    const rows = [
      [0],
      [-1, 1],
      [-2, 0, 2],
      [-1, 1],
      [0],
    ];
    let idx = 0;
    for (let row = 0; row < rows.length; row++) {
      const cols = rows[row];
      for (const offset of cols) {
        balls.push(createBall(diamondIds[idx++], FOOT_SPOT_X + row * rowDx, offset * r));
      }
    }
    return balls;
  }

  // Bola 8 / Prática: Triângulo completo (15 bolas)
  // Regra oficial: 8 no centro (row 2, col 1), cantos traseiros opostos (1 lisa e 1 listrada)
  const solids = [1, 2, 3, 4, 5, 6, 7];
  const stripes = [9, 10, 11, 12, 13, 14, 15];
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  shuffle(solids);
  shuffle(stripes);

  const cornerA = solids.pop();
  const cornerB = stripes.pop();
  const pool = shuffle([...solids, ...stripes]);

  let slot = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = FOOT_SPOT_X + row * rowDx;
      const z = (col - row / 2) * (r * 2);
      let id;
      if (row === 2 && col === 1) {
        id = 8;
      } else if (row === 4 && col === 0) {
        id = cornerA;
      } else if (row === 4 && col === 4) {
        id = cornerB;
      } else {
        id = pool[slot++];
      }
      balls.push(createBall(id, x, z));
    }
  }
  return balls;
}

export function createMatchState({
  mode = 'eight',
  vs = 'ai', // 'ai' | 'pvp' | 'solo'
  difficulty = 'casual',
  playerNames = ['Você', vs === 'ai' ? 'Rival IA' : 'Jogador 2'],
  rng = Math.random,
} = {}) {
  return {
    mode,
    vs: mode === 'practice' ? 'solo' : vs,
    difficulty,
    balls: createRack(mode, rng),
    turn: 0, // 0 ou 1
    players: [
      { id: 0, name: playerNames[0], isBot: false, group: null, potted: 0 },
      { id: 1, name: playerNames[1], isBot: mode !== 'practice' && vs === 'ai', group: null, potted: 0 },
    ],
    phase: 'aim', // 'aim' | 'rolling' | 'ball_in_hand' | 'gameover'
    isBreakShot: true,
    ballInHandKitchenOnly: mode !== 'practice',
    shotNumber: 0,
    runStreak: 0,
    bestRun: 0,
    fouls: 0,
    winner: null,
    winReason: null,
    lastMessage: mode === 'practice'
      ? 'Modo Prática Livre — mire, ajuste o efeito e treine.'
      : 'Saída da partida! Quebre o triângulo com força.',
    tableOpen: true,
  };
}

export function getRemainingGroupCount(balls, group) {
  let count = 0;
  for (const b of balls) {
    if (b.pocketed || b.id === 0) continue;
    if (getBallGroup(b.id) === group) count += 1;
  }
  return count;
}

export function getLowestBallId(balls) {
  let low = Infinity;
  for (const b of balls) {
    if (!b.pocketed && b.id > 0 && b.id < low) low = b.id;
  }
  return low === Infinity ? null : low;
}

export function getLegalTargetIds(state) {
  const activeBalls = state.balls.filter((b) => !b.pocketed && b.id > 0);
  if (state.mode === 'practice') return activeBalls.map((b) => b.id);
  if (state.mode === 'nine') {
    const low = getLowestBallId(state.balls);
    return low ? [low] : [];
  }
  // Bola 8
  const group = state.players[state.turn].group;
  if (!group) {
    return activeBalls.filter((b) => b.id !== 8).map((b) => b.id);
  }
  const rem = getRemainingGroupCount(state.balls, group);
  if (rem === 0) return [8];
  return activeBalls.filter((b) => getBallGroup(b.id) === group).map((b) => b.id);
}

export function isValidBallPlacement(state, x, z) {
  const minX = -HALF_L + BALL_R + 0.01;
  const maxX = state.ballInHandKitchenOnly ? HEAD_STRING_X : HALF_L - BALL_R - 0.01;
  const minZ = -HALF_W + BALL_R + 0.01;
  const maxZ = HALF_W - BALL_R - 0.01;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return false;

  const minDistSq = (BALL_R * 2 + 0.004) ** 2;
  for (const b of state.balls) {
    if (b.pocketed || b.id === 0) continue;
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < minDistSq) return false;
  }
  return true;
}

export function placeCueBall(state, x, z) {
  if (!isValidBallPlacement(state, x, z)) return false;
  const cue = state.balls.find((b) => b.id === 0);
  if (!cue) return false;
  cue.pocketed = false;
  cue.pocketId = null;
  cue.x = x;
  cue.z = z;
  cue.vx = 0;
  cue.vz = 0;
  cue.spinLong = 0;
  cue.spinSide = 0;
  state.phase = 'aim';
  state.ballInHandKitchenOnly = false;
  return true;
}

function respawnCueBallDefault(state, kitchenOnly = false) {
  const cue = state.balls.find((b) => b.id === 0);
  if (!cue) return;
  const startX = HEAD_STRING_X;
  const candidates = [
    [startX, 0],
    [startX, -0.18],
    [startX, 0.18],
    [startX - 0.15, 0],
    [startX, -0.34],
    [startX, 0.34],
    [0, 0],
  ];
  state.ballInHandKitchenOnly = kitchenOnly;
  for (const [cx, cz] of candidates) {
    if (isValidBallPlacement(state, cx, cz)) {
      cue.pocketed = false;
      cue.pocketId = null;
      cue.x = cx;
      cue.z = cz;
      cue.vx = 0;
      cue.vz = 0;
      cue.spinLong = 0;
      cue.spinSide = 0;
      return;
    }
  }
  cue.pocketed = false;
  cue.pocketId = null;
  cue.x = startX;
  cue.z = 0;
  cue.vx = 0;
  cue.vz = 0;
}

/**
 * Avalia o resultado da tacada ao final do rolamento das bolas.
 */
export function resolveShot(state, shotSummary) {
  const {
    firstHitId = null,
    pocketedIds = [],
    railHits = 0,
    lowestAtStart = null,
  } = shotSummary;

  const activePlayer = state.players[state.turn];
  const oppIndex = 1 - state.turn;
  const opponent = state.players[oppIndex];
  const scratch = pocketedIds.includes(0);
  const objectPocketed = pocketedIds.filter((id) => id > 0);
  const wasBreak = state.isBreakShot;

  state.shotNumber += 1;
  state.isBreakShot = false;
  state.ballInHandKitchenOnly = false;

  // Modo Prática Livre: nunca perde, repõe a branca automaticamente
  if (state.mode === 'practice') {
    if (scratch) {
      respawnCueBallDefault(state, false);
      state.runStreak = 0;
      state.lastMessage = 'Branca caiu — reposicionada para continuar treinando.';
    } else if (objectPocketed.length > 0) {
      activePlayer.potted += objectPocketed.length;
      state.runStreak += objectPocketed.length;
      state.bestRun = Math.max(state.bestRun, state.runStreak);
      state.lastMessage = `Na caçapa! Bola ${objectPocketed.join(', ')} (Sequência: ${state.runStreak}).`;
    } else {
      state.runStreak = 0;
      state.lastMessage = 'Sem bola derrubada. Ajuste ângulo ou efeito e tente de novo.';
    }
    const remaining = state.balls.filter((b) => !b.pocketed && b.id > 0);
    if (remaining.length === 0) {
      state.balls = createRack('practice');
      state.lastMessage = 'Mesa limpa! Novo triângulo montado para prática.';
    }
    state.phase = 'aim';
    return { foul: scratch, turnChanged: false, gameOver: false };
  }

  // Modo Bola 9
  if (state.mode === 'nine') {
    const ninePocketed = objectPocketed.includes(9);
    const hitWrongBall = !wasBreak && firstHitId !== lowestAtStart;
    const noRailFoul = firstHitId === null || (objectPocketed.length === 0 && railHits === 0);
    const isFoul = scratch || hitWrongBall || noRailFoul;

    if (ninePocketed && !isFoul) {
      activePlayer.potted += objectPocketed.length;
      state.winner = state.turn;
      state.winReason = 'Bola 9 encaçapada legalmente!';
      state.phase = 'gameover';
      state.lastMessage = `${activePlayer.name} venceu! Bola 9 no fundo da caçapa.`;
      return { foul: false, turnChanged: false, gameOver: true };
    }

    if (ninePocketed && isFoul) {
      // Repõe a Bola 9 no foot spot
      const ball9 = state.balls.find((b) => b.id === 9);
      if (ball9) {
        ball9.pocketed = false;
        ball9.pocketId = null;
        ball9.x = FOOT_SPOT_X;
        ball9.z = 0;
        ball9.vx = 0;
        ball9.vz = 0;
      }
    }

    if (isFoul) {
      state.fouls += 1;
      state.runStreak = 0;
      state.turn = oppIndex;
      const reason = scratch
        ? 'Falta: branca na caçapa!'
        : hitWrongBall
          ? `Falta: tinha que acertar a bola ${lowestAtStart} primeiro.`
          : 'Falta: nenhuma bola atingiu a tabela.';
      if (scratch) respawnCueBallDefault(state, false);
      state.phase = 'ball_in_hand';
      state.lastMessage = `${reason} Bola na mão para ${opponent.name}.`;
      return { foul: true, turnChanged: true, gameOver: false, reason };
    }

    if (objectPocketed.length > 0) {
      activePlayer.potted += objectPocketed.length;
      state.runStreak += objectPocketed.length;
      state.bestRun = Math.max(state.bestRun, state.runStreak);
      state.phase = 'aim';
      state.lastMessage = `${activePlayer.name} encaçapou ${objectPocketed.join(', ')} e continua na mesa!`;
      return { foul: false, turnChanged: false, gameOver: false };
    }

    state.turn = oppIndex;
    state.runStreak = 0;
    state.phase = 'aim';
    state.lastMessage = `Vez de ${opponent.name}. Alvo obrigatório: bola ${getLowestBallId(state.balls)}.`;
    return { foul: false, turnChanged: true, gameOver: false };
  }

  // Modo Bola 8
  const eightPocketed = objectPocketed.includes(8);
  const myGroup = activePlayer.group;
  const remainingMineBefore = myGroup
    ? getRemainingGroupCount(state.balls, myGroup) + objectPocketed.filter((id) => getBallGroup(id) === myGroup).length
    : null;

  // Vitória/derrota ao encaçapar a Bola 8
  if (eightPocketed) {
    const canWinOnEight = myGroup && remainingMineBefore === 0 && !scratch && firstHitId === 8;
    if (canWinOnEight) {
      state.winner = state.turn;
      state.winReason = 'Bola 8 encaçapada com maestria!';
      state.phase = 'gameover';
      state.lastMessage = `${activePlayer.name} venceu a partida! Bola 8 limpa.`;
    } else {
      state.winner = oppIndex;
      state.winReason = scratch
        ? 'Falta na Bola 8 (branca caiu).'
        : 'Bola 8 encaçapada antes da hora.';
      state.phase = 'gameover';
      state.lastMessage = `${opponent.name} venceu! ${state.winReason}`;
    }
    return { foul: !canWinOnEight, turnChanged: false, gameOver: true };
  }

  let isFoul = scratch;
  let foulReason = scratch ? 'Falta: branca na caçapa!' : null;

  if (!isFoul && firstHitId === null) {
    isFoul = true;
    foulReason = 'Falta: a branca não acertou nenhuma bola.';
  } else if (!isFoul && !wasBreak && myGroup) {
    const needEight = remainingMineBefore === 0;
    const hitGroup = getBallGroup(firstHitId);
    if (needEight && firstHitId !== 8) {
      isFoul = true;
      foulReason = 'Falta: precisava acertar a Bola 8 primeiro.';
    } else if (!needEight && hitGroup !== myGroup) {
      isFoul = true;
      foulReason = `Falta: acertou ${hitGroup === 'solids' ? 'lisa' : hitGroup === 'stripes' ? 'listrada' : 'Bola 8'} fora do seu grupo.`;
    }
  } else if (!isFoul && !wasBreak && !myGroup && firstHitId === 8) {
    isFoul = true;
    foulReason = 'Falta: acertou a Bola 8 com a mesa aberta.';
  }

  if (!isFoul && objectPocketed.length === 0 && railHits === 0) {
    isFoul = true;
    foulReason = 'Falta: nenhuma bola atingiu a tabela após o impacto.';
  }

  // Atribuição de grupo (mesa aberta -> primeira bola legal fora da saída)
  if (!isFoul && !wasBreak && !myGroup && objectPocketed.length > 0) {
    const firstValid = objectPocketed.find((id) => id !== 8);
    if (firstValid) {
      const assigned = getBallGroup(firstValid);
      activePlayer.group = assigned;
      opponent.group = assigned === 'solids' ? 'stripes' : 'solids';
      state.tableOpen = false;
    }
  }

  if (isFoul) {
    state.fouls += 1;
    state.runStreak = 0;
    state.turn = oppIndex;
    if (scratch) respawnCueBallDefault(state, wasBreak);
    state.phase = 'ball_in_hand';
    state.lastMessage = `${foulReason} Bola na mão para ${opponent.name}.`;
    return { foul: true, turnChanged: true, gameOver: false, reason: foulReason };
  }

  // Verifica se continua na mesa
  const pottedOwn = activePlayer.group
    ? objectPocketed.some((id) => getBallGroup(id) === activePlayer.group)
    : objectPocketed.length > 0;

  if (objectPocketed.length > 0) {
    activePlayer.potted += objectPocketed.length;
  }

  if (pottedOwn) {
    state.runStreak += objectPocketed.length;
    state.bestRun = Math.max(state.bestRun, state.runStreak);
    state.phase = 'aim';
    const label = activePlayer.group
      ? (activePlayer.group === 'solids' ? 'Lisas' : 'Listradas')
      : 'Mesa aberta';
    state.lastMessage = `${activePlayer.name} encaçapou! (${label}) — Joga novamente.`;
    return { foul: false, turnChanged: false, gameOver: false };
  }

  state.turn = oppIndex;
  state.runStreak = 0;
  state.phase = 'aim';
  state.lastMessage = `Vez de ${opponent.name}.`;
  return { foul: false, turnChanged: true, gameOver: false };
}
