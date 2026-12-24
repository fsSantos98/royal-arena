/**
 * Arredonda valores monetários para 2 casas decimais evitando imprecisão binária.
 * @param {number} value
 * @returns {number}
 */
export function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sameSeats(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Calcula o Main Pot e quaisquer Side Pots a partir dos valores comprometidos pelos jogadores.
 * @param {Array<{ seat: number, totalCommitted: number, status: string }>} players
 * @returns {Array<{ amount: number, eligibleSeats: number[] }>}
 */
export function calculatePots(players) {
  const contributors = players.filter((p) => p.totalCommitted > 0);
  if (contributors.length === 0) return [];

  const nonFolded = contributors.filter(
    (p) => p.status !== 'FOLDED' && p.status !== 'ELIMINATED'
  );

  // Níveis únicos de compromisso dos jogadores elegíveis a ganhar
  const levelSet = new Set(nonFolded.map((p) => roundMoney(p.totalCommitted)));
  const levels = Array.from(levelSet).sort((a, b) => a - b);

  if (levels.length === 0) {
    return [];
  }

  const rawPots = [];
  let prevLevel = 0;

  for (const level of levels) {
    let sliceAmount = 0;
    for (const p of contributors) {
      const committed = roundMoney(p.totalCommitted);
      const slice = Math.max(0, Math.min(committed, level) - prevLevel);
      sliceAmount += slice;
    }
    sliceAmount = roundMoney(sliceAmount);

    const eligibleSeats = nonFolded
      .filter((p) => roundMoney(p.totalCommitted) >= level)
      .map((p) => p.seat)
      .sort((a, b) => a - b);

    if (sliceAmount > 0 && eligibleSeats.length > 0) {
      rawPots.push({ amount: sliceAmount, eligibleSeats });
    }
    prevLevel = level;
  }

  // Caso defensivo: se algum jogador foldado tiver contribuído acima do maior nível não-foldado
  const maxEligibleLevel = levels[levels.length - 1];
  let deadMoneyOverflow = 0;
  for (const p of contributors) {
    const committed = roundMoney(p.totalCommitted);
    if (committed > maxEligibleLevel) {
      deadMoneyOverflow += committed - maxEligibleLevel;
    }
  }
  if (deadMoneyOverflow > 0 && rawPots.length > 0) {
    rawPots[rawPots.length - 1].amount = roundMoney(
      rawPots[rawPots.length - 1].amount + deadMoneyOverflow
    );
  }

  // Consolidar potes consecutivos com exatamente os mesmos eligibleSeats
  const consolidated = [];
  for (const pot of rawPots) {
    const last = consolidated[consolidated.length - 1];
    if (last && sameSeats(last.eligibleSeats, pot.eligibleSeats)) {
      last.amount = roundMoney(last.amount + pot.amount);
    } else {
      consolidated.push({ amount: pot.amount, eligibleSeats: [...pot.eligibleSeats] });
    }
  }

  return consolidated;
}

/**
 * Distribui os potes para os vencedores, aplicando divisão igualitária e regra de odd chip
 * (fichas ímpares vão para o primeiro vencedor no sentido horário à esquerda do dealerSeat).
 *
 * @param {Array<{ amount: number, eligibleSeats: number[] }>} pots
 * @param {Map<number, { score: number, name: string, bestFive: string[] }>} evaluationsBySeat
 * @param {number} dealerSeat
 * @param {number} seatCount
 * @param {number} [chipUnit=0.01] - 0.01 para Cash Game, 1 para Torneio
 * @returns {{ payoutsBySeat: Map<number, number>, potResults: Array<{ potIndex: number, amount: number, winnerSeats: number[], shareEach: number }> }}
 */
export function distributePots(pots, evaluationsBySeat, dealerSeat, seatCount, chipUnit = 0.01) {
  const payoutsBySeat = new Map();
  const potResults = [];

  for (let i = 0; i < pots.length; i++) {
    const pot = pots[i];
    const candidates = pot.eligibleSeats.filter((seat) => evaluationsBySeat.has(seat));
    if (candidates.length === 0) continue;

    let bestScore = -1;
    for (const seat of candidates) {
      const evalRes = evaluationsBySeat.get(seat);
      if (evalRes.score > bestScore) {
        bestScore = evalRes.score;
      }
    }

    const winnerSeats = candidates.filter(
      (seat) => evaluationsBySeat.get(seat).score === bestScore
    );

    // Ordenar vencedores no sentido horário a partir da esquerda do dealerSeat
    winnerSeats.sort((a, b) => {
      const distA = (a - dealerSeat - 1 + seatCount * 2) % seatCount;
      const distB = (b - dealerSeat - 1 + seatCount * 2) % seatCount;
      return distA - distB;
    });

    const totalUnits = Math.round(pot.amount / chipUnit);
    const baseUnits = Math.floor(totalUnits / winnerSeats.length);
    const remainderUnits = totalUnits % winnerSeats.length;

    for (let w = 0; w < winnerSeats.length; w++) {
      const seat = winnerSeats[w];
      const extra = w < remainderUnits ? 1 : 0;
      const wonAmount = roundMoney((baseUnits + extra) * chipUnit);
      payoutsBySeat.set(seat, roundMoney((payoutsBySeat.get(seat) || 0) + wonAmount));
    }

    potResults.push({
      potIndex: i,
      amount: pot.amount,
      winnerSeats,
      shareEach: roundMoney(baseUnits * chipUnit)
    });
  }

  return { payoutsBySeat, potResults };
}
