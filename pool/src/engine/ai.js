/**
 * Royal Sinuca 3D — IA tática que calcula bola fantasma, cortes, obstrução e caçapa alvo.
 */

import { AI_PROFILES, BALL_R, POCKETS } from './constants.js';
import { getLegalTargetIds } from './rules.js';

function segmentClear(ax, az, bx, bz, balls, ignoreIds, clearanceR = BALL_R * 2.02) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 0.0001) return true;
  const rSq = clearanceR * clearanceR;

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.pocketed || ignoreIds.has(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - ax) * vx + (b.z - az) * vz) / lenSq));
    const px = ax + vx * t;
    const pz = az + vz * t;
    const dx = b.x - px;
    const dz = b.z - pz;
    if (dx * dx + dz * dz < rSq) return false;
  }
  return true;
}

export function chooseAiShot(state, rng = Math.random) {
  const cue = state.balls.find((b) => b.id === 0 && !b.pocketed);
  if (!cue) return { angle: 0, power: 0.65, spinX: 0, spinY: 0, targetBallId: null };

  const profile = AI_PROFILES[state.difficulty] || AI_PROFILES.casual;
  const legalIds = getLegalTargetIds(state);
  if (legalIds.length === 0) return { angle: 0, power: 0.55, spinX: 0, spinY: 0, targetBallId: null };

  // Saída forte e limpa
  if (state.isBreakShot) {
    const jitter = (rng() - 0.5) * 0.04;
    return { angle: jitter, power: 0.94, spinX: 0, spinY: 0.15, targetBallId: 1 };
  }

  let bestShot = null;
  let bestScore = -Infinity;

  for (const tid of legalIds) {
    const target = state.balls.find((b) => b.id === tid && !b.pocketed);
    if (!target) continue;

    for (const p of POCKETS) {
      const tpx = p.x - target.x;
      const tpz = p.z - target.z;
      const tpDist = Math.hypot(tpx, tpz);
      if (tpDist < 0.02) continue;

      const uTx = tpx / tpDist;
      const uTz = tpz / tpDist;

      // Posição exata da bola fantasma para mandar a bola-alvo para a caçapa
      const ghostX = target.x - uTx * (BALL_R * 2);
      const ghostZ = target.z - uTz * (BALL_R * 2);

      const cgx = ghostX - cue.x;
      const cgz = ghostZ - cue.z;
      const cgDist = Math.hypot(cgx, cgz);
      if (cgDist < 0.03) continue;

      const uCx = cgx / cgDist;
      const uCz = cgz / cgDist;

      // Cosseno do ângulo de corte (1 = reta perfeita, 0 = impossível 90°)
      const cutDot = uCx * uTx + uCz * uTz;
      if (cutDot < 0.28) continue;

      const ignoreCueAndTarget = new Set([0, tid]);
      if (!segmentClear(cue.x, cue.z, ghostX, ghostZ, state.balls, ignoreCueAndTarget)) continue;
      if (!segmentClear(target.x, target.z, p.x, p.z, state.balls, ignoreCueAndTarget)) continue;

      const distPenalty = (cgDist + tpDist) * 28;
      const angleScore = cutDot * 110;
      const pocketBonus = p.kind === 'corner' ? 14 : 6;
      const score = angleScore + pocketBonus - distPenalty;

      if (score > bestScore) {
        bestScore = score;
        const neededPower = Math.max(0.32, Math.min(0.86, 0.28 + (cgDist + tpDist * 1.1) * 0.22 / Math.max(0.45, cutDot)));
        bestShot = {
          angle: Math.atan2(uCz, uCx),
          power: neededPower,
          targetBallId: tid,
          pocketId: p.id,
          score,
        };
      }
    }
  }

  // Fallback defensivo: mira no centro da bola legal mais acessível
  if (!bestShot) {
    let fallbackTarget = null;
    let bestD = Infinity;
    for (const tid of legalIds) {
      const target = state.balls.find((b) => b.id === tid && !b.pocketed);
      if (!target) continue;
      const d = Math.hypot(target.x - cue.x, target.z - cue.z);
      const clear = segmentClear(cue.x, cue.z, target.x, target.z, state.balls, new Set([0, tid]));
      const eff = clear ? d : d + 3;
      if (eff < bestD) {
        bestD = eff;
        fallbackTarget = target;
      }
    }
    if (fallbackTarget) {
      bestShot = {
        angle: Math.atan2(fallbackTarget.z - cue.z, fallbackTarget.x - cue.x),
        power: 0.56,
        targetBallId: fallbackTarget.id,
        pocketId: null,
        score: -50,
      };
    } else {
      bestShot = { angle: 0, power: 0.55, targetBallId: null, pocketId: null, score: -100 };
    }
  }

  // Aplica personalidade da IA (erro sutil de ângulo/força)
  const radJitter = ((rng() - 0.5) * 2 * profile.angleJitterDeg * Math.PI) / 180;
  const powJitter = (rng() - 0.5) * 2 * profile.powerJitter;

  return {
    angle: bestShot.angle + radJitter,
    power: Math.max(0.28, Math.min(0.96, bestShot.power + powJitter)),
    spinX: 0,
    spinY: bestShot.score > 40 ? 0.12 : 0,
    targetBallId: bestShot.targetBallId,
    pocketId: bestShot.pocketId,
  };
}
