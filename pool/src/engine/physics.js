/**
 * Royal Sinuca 3D — Motor de física 2D+efeito com sub-steps e previsão de bola fantasma.
 * 100% puro (sem Three.js/DOM) para rodar tanto no navegador quanto em testes node:test.
 */

import { BALL_R, HALF_L, HALF_W, POCKETS, POCKET_MOUTH_CLEARANCE, PHYSICS } from './constants.js';

export function createBall(id, x, z) {
  return {
    id,
    x,
    z,
    vx: 0,
    vz: 0,
    spinLong: 0, // efeito cima/baixo relativo à direção atual (+follow, -draw)
    spinSide: 0, // efeito lateral (+direita, -esquerda)
    pocketed: false,
    pocketId: null,
  };
}

export function isNearAnyPocketMouth(x, z, clearance = POCKET_MOUTH_CLEARANCE) {
  for (let i = 0; i < POCKETS.length; i++) {
    const p = POCKETS[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const maxD = p.kind === 'corner' ? p.r + clearance * 0.48 : p.r + clearance * 0.36;
    if (dx * dx + dz * dz < maxD * maxD) {
      return p;
    }
  }
  return null;
}

export function applyCueStrike(cueBall, angleRad, power01, spinX = 0, spinY = 0) {
  const clampedPower = Math.max(0, Math.min(1, power01));
  // Curva de potência progressiva: toques leves ficam super controláveis
  const speed = PHYSICS.minShotSpeed + Math.pow(clampedPower, 1.32) * (PHYSICS.maxShotSpeed - PHYSICS.minShotSpeed);
  const dx = Math.cos(angleRad);
  const dz = Math.sin(angleRad);
  cueBall.vx = dx * speed;
  cueBall.vz = dz * speed;
  cueBall.spinSide = Math.max(-1, Math.min(1, spinX)) * speed * PHYSICS.maxSpinOffset;
  cueBall.spinLong = Math.max(-1, Math.min(1, spinY)) * speed * PHYSICS.maxSpinOffset;
  return { speed, dx, dz };
}

export function areBallsMoving(balls, threshold = PHYSICS.minSpeed) {
  const threshSq = threshold * threshold;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.pocketed) continue;
    if (b.vx * b.vx + b.vz * b.vz > threshSq) return true;
    if (Math.abs(b.spinLong) > 0.08) return true;
  }
  return false;
}

function resolveBallCollision(a, b, events) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDist = BALL_R * 2;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist || distSq === 0) return false;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;

  // Separação posicional (evita sobreposição)
  const overlap = minDist - dist;
  const sep = overlap * 0.505;
  a.x -= nx * sep;
  a.z -= nz * sep;
  b.x += nx * sep;
  b.z += nz * sep;

  // Velocidades relativas ao longo da normal
  const rvx = a.vx - b.vx;
  const rvz = a.vz - b.vz;
  const velAlongNormal = rvx * nx + rvz * nz;
  if (velAlongNormal <= 0) return false;

  const e = PHYSICS.restitutionBall;
  const j = ((1 + e) * velAlongNormal) * 0.5;

  a.vx -= j * nx;
  a.vz -= j * nz;
  b.vx += j * nx;
  b.vz += j * nz;

  // Transferência sutil de follow/draw para a bola tacadora (pós-colisão)
  if (a.id === 0 && Math.abs(a.spinLong) > 0.05) {
    const boost = a.spinLong * PHYSICS.followDrawTransfer;
    a.vx += nx * boost;
    a.vz += nz * boost;
    a.spinLong *= 0.25;
  } else if (b.id === 0 && Math.abs(b.spinLong) > 0.05) {
    const boost = b.spinLong * PHYSICS.followDrawTransfer;
    b.vx -= nx * boost;
    b.vz -= nz * boost;
    b.spinLong *= 0.25;
  }

  // Pequeno "throw" de efeito lateral no impacto
  if (a.id === 0 && Math.abs(a.spinSide) > 0.05) {
    const tx = -nz;
    const tz = nx;
    const throwImp = a.spinSide * 0.04;
    b.vx += tx * throwImp;
    b.vz += tz * throwImp;
    a.spinSide *= 0.55;
  } else if (b.id === 0 && Math.abs(b.spinSide) > 0.05) {
    const tx = -nz;
    const tz = nx;
    const throwImp = b.spinSide * 0.04;
    a.vx -= tx * throwImp;
    a.vz -= tz * throwImp;
    b.spinSide *= 0.55;
  }

  events.push({
    type: 'ball_hit',
    ballA: a.id,
    ballB: b.id,
    speed: velAlongNormal,
    x: (a.x + b.x) * 0.5,
    z: (a.z + b.z) * 0.5,
  });
  return true;
}

function resolveRailAndPockets(b, events) {
  // 1) Checa caçapa direta
  for (let i = 0; i < POCKETS.length; i++) {
    const p = POCKETS[i];
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= p.r * p.r) {
      b.pocketed = true;
      b.pocketId = p.id;
      b.vx = 0;
      b.vz = 0;
      b.spinLong = 0;
      b.spinSide = 0;
      b.x = p.x;
      b.z = p.z;
      events.push({ type: 'pocket', ballId: b.id, pocketId: p.id, x: p.x, z: p.z });
      return;
    }
    // Funil suave quando a bola já entrou na boca da caçapa
    const funnelR = p.r * 1.48;
    if (dSq < funnelR * funnelR && dSq > 0.000001) {
      const dist = Math.sqrt(dSq);
      const speed = Math.hypot(b.vx, b.vz);
      const towards = (b.vx * dx + b.vz * dz) / (dist * Math.max(0.05, speed));
      if (towards > -0.15) {
        const pull = (1 - dist / funnelR) * 0.11;
        b.vx += (dx / dist) * pull;
        b.vz += (dz / dist) * pull;
      }
    }
  }

  const nearPocket = isNearAnyPocketMouth(b.x, b.z);
  const maxX = HALF_L - BALL_R;
  const maxZ = HALF_W - BALL_R;
  const e = PHYSICS.restitutionRail;

  // Só rebate em borda plana se não estiver exatamente no vão da boca de uma caçapa
  const inSidePocketX = Math.abs(b.x) < 0.068;
  const inCornerPocketX = Math.abs(b.x) > HALF_L - 0.075;
  const inCornerPocketZ = Math.abs(b.z) > HALF_W - 0.075;

  if (!nearPocket || !inCornerPocketZ) {
    if (b.x > maxX && !inCornerPocketZ) {
      b.x = maxX;
      if (b.vx > 0) {
        const speed = Math.abs(b.vx);
        b.vx = -b.vx * e;
        b.vz += b.spinSide * PHYSICS.englishRailFactor;
        b.spinSide *= 0.45;
        b.spinLong *= 0.6;
        events.push({ type: 'rail_hit', ballId: b.id, rail: 'right', speed, x: b.x, z: b.z });
      }
    } else if (b.x < -maxX && !inCornerPocketZ) {
      b.x = -maxX;
      if (b.vx < 0) {
        const speed = Math.abs(b.vx);
        b.vx = -b.vx * e;
        b.vz -= b.spinSide * PHYSICS.englishRailFactor;
        b.spinSide *= 0.45;
        b.spinLong *= 0.6;
        events.push({ type: 'rail_hit', ballId: b.id, rail: 'left', speed, x: b.x, z: b.z });
      }
    }
  }

  if (!inSidePocketX && !(inCornerPocketX && nearPocket)) {
    if (b.z > maxZ) {
      b.z = maxZ;
      if (b.vz > 0) {
        const speed = Math.abs(b.vz);
        b.vz = -b.vz * e;
        b.vx -= b.spinSide * PHYSICS.englishRailFactor;
        b.spinSide *= 0.45;
        b.spinLong *= 0.6;
        events.push({ type: 'rail_hit', ballId: b.id, rail: 'bottom', speed, x: b.x, z: b.z });
      }
    } else if (b.z < -maxZ) {
      b.z = -maxZ;
      if (b.vz < 0) {
        const speed = Math.abs(b.vz);
        b.vz = -b.vz * e;
        b.vx += b.spinSide * PHYSICS.englishRailFactor;
        b.spinSide *= 0.45;
        b.spinLong *= 0.6;
        events.push({ type: 'rail_hit', ballId: b.id, rail: 'top', speed, x: b.x, z: b.z });
      }
    }
  }

  // Fallback de segurança caso bola saia da área externa perto da boca
  if (Math.abs(b.x) > HALF_L + 0.08 || Math.abs(b.z) > HALF_W + 0.08) {
    let nearest = POCKETS[0];
    let bestD = Infinity;
    for (const p of POCKETS) {
      const d = (b.x - p.x) ** 2 + (b.z - p.z) ** 2;
      if (d < bestD) {
        bestD = d;
        nearest = p;
      }
    }
    b.pocketed = true;
    b.pocketId = nearest.id;
    b.vx = 0;
    b.vz = 0;
    b.x = nearest.x;
    b.z = nearest.z;
    events.push({ type: 'pocket', ballId: b.id, pocketId: nearest.id, x: nearest.x, z: nearest.z });
  }
}

export function stepPhysics(balls, dt = PHYSICS.fixedDt) {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const subDt = clampedDt / PHYSICS.substeps;
  const events = [];

  for (let s = 0; s < PHYSICS.substeps; s++) {
    // Move e aplica atrito
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.pocketed) continue;

      b.x += b.vx * subDt;
      b.z += b.vz * subDt;

      const speed = Math.hypot(b.vx, b.vz);
      if (speed > 0.0001) {
        const drop = PHYSICS.rollingFriction * subDt;
        const damp = Math.max(0, 1 - PHYSICS.dragPerSec * subDt);
        const nextSpeed = Math.max(0, speed * damp - drop);
        if (nextSpeed < PHYSICS.minSpeed * 0.65 && Math.abs(b.spinLong) < 0.08) {
          b.vx = 0;
          b.vz = 0;
        } else {
          const k = nextSpeed / speed;
          b.vx *= k;
          b.vz *= k;
        }
      }

      // Decaimento suave dos efeitos
      const spinKeep = Math.max(0, 1 - PHYSICS.spinDecay * subDt);
      b.spinLong *= spinKeep;
      b.spinSide *= spinKeep;
    }

    // Colisões bola-bola
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.pocketed) continue;
        resolveBallCollision(a, b, events);
      }
    }

    // Tabelas (cushions) e caçapas
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.pocketed) continue;
      resolveRailAndPockets(b, events);
    }
  }

  return events;
}

/**
 * Calcula previsão de mira (estilo GTA 6): posição da bola fantasma,
 * primeira bola atingida, trajetória da bola-alvo e tangente da bola branca.
 */
export function predictShot(balls, angleRad, cueBallId = 0) {
  const cue = balls.find((b) => b.id === cueBallId && !b.pocketed);
  if (!cue) return null;

  const dx = Math.cos(angleRad);
  const dz = Math.sin(angleRad);
  const hitR = BALL_R * 2;
  const hitRSq = hitR * hitR;

  let bestT = Infinity;
  let targetBall = null;

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.pocketed || b.id === cueBallId) continue;
    const fx = b.x - cue.x;
    const fz = b.z - cue.z;
    const proj = fx * dx + fz * dz;
    if (proj <= 0) continue;
    const perpSq = fx * fx + fz * fz - proj * proj;
    if (perpSq >= hitRSq) continue;
    const t = proj - Math.sqrt(hitRSq - perpSq);
    if (t >= 0 && t < bestT) {
      bestT = t;
      targetBall = b;
    }
  }

  // Distância até a tabela (borda interna)
  const maxX = HALF_L - BALL_R;
  const maxZ = HALF_W - BALL_R;
  let railT = Infinity;
  if (dx > 0.0001) railT = Math.min(railT, (maxX - cue.x) / dx);
  else if (dx < -0.0001) railT = Math.min(railT, (-maxX - cue.x) / dx);
  if (dz > 0.0001) railT = Math.min(railT, (maxZ - cue.z) / dz);
  else if (dz < -0.0001) railT = Math.min(railT, (-maxZ - cue.z) / dz);

  if (targetBall && bestT < railT) {
    const gx = cue.x + dx * bestT;
    const gz = cue.z + dz * bestT;
    const nx = (targetBall.x - gx) / hitR;
    const nz = (targetBall.z - gz) / hitR;

    // Direção tangente da branca (perpendicular ao impacto)
    const dot = dx * nx + dz * nz;
    let cx = dx - dot * nx;
    let cz = dz - dot * nz;
    const cLen = Math.hypot(cx, cz);
    if (cLen > 0.001) {
      cx /= cLen;
      cz /= cLen;
    } else {
      cx = 0;
      cz = 0;
    }

    return {
      hitType: 'ball',
      ghostX: gx,
      ghostZ: gz,
      cueStartX: cue.x,
      cueStartZ: cue.z,
      targetBallId: targetBall.id,
      targetDirX: nx,
      targetDirZ: nz,
      targetStartX: targetBall.x,
      targetStartZ: targetBall.z,
      cueDeflectX: cx,
      cueDeflectZ: cz,
      cutFactor: Math.max(0, Math.min(1, Math.abs(dot))),
      distance: bestT,
    };
  }

  const endX = cue.x + dx * railT;
  const endZ = cue.z + dz * railT;
  return {
    hitType: 'rail',
    ghostX: endX,
    ghostZ: endZ,
    cueStartX: cue.x,
    cueStartZ: cue.z,
    targetBallId: null,
    distance: railT,
  };
}
