/**
 * Royal Sinuca 3D — Geradores PBR procedurais + carregador de texturas fotográficas locais.
 */

import * as THREE from 'three';
import { BALL_COLORS } from '/pool/engine/constants.js';

const textureLoader = new THREE.TextureLoader();

function finishTexture(canvas, maxAniso, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso || 1));
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function loadPhotoTexture(
  url,
  maxAniso = 4,
  { repeatX = 1, repeatY = 1, offsetX = 0, offsetY = 0, srgb = true, clamp = false } = {}
) {
  const tex = textureLoader.load(url);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso || 1));
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.repeat.set(repeatX, repeatY);
  tex.offset.set(offsetX, offsetY);
  return tex;
}

export function createFeltTexture(theme, maxAniso) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Gradiente radial suave imitando luz quente do lustre no centro da mesa
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 45, w * 0.5, h * 0.5, w * 0.58);
  grad.addColorStop(0, theme.weaveLight);
  grad.addColorStop(0.55, theme.base);
  grad.addColorStop(1, theme.weaveDark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Micro-variação realista de trama worsted Simonis
  ctx.fillStyle = 'rgba(255,255,255,0.022)';
  for (let i = 0; i < 12000; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 2.5, 1);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.03)';
  for (let i = 0; i < 12000; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 1, 2.5);
  }

  // Halo sutil de desgaste de tacadas ao redor da marca do triângulo e da saída
  const addWearSpot = (sx, sy, r, alpha) => {
    const wg = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
    wg.addColorStop(0, `rgba(255,255,255,${alpha})`);
    wg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  addWearSpot(w * 0.25, h * 0.5, 36, 0.045);
  addWearSpot(w * 0.75, h * 0.5, 42, 0.035);

  // Sombra de contato bem suave junto às tabelas
  const edge = 28;
  const topShadow = ctx.createLinearGradient(0, 0, 0, edge);
  topShadow.addColorStop(0, 'rgba(0,0,0,0.34)');
  topShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, 0, w, edge);

  const botShadow = ctx.createLinearGradient(0, h, 0, h - edge);
  botShadow.addColorStop(0, 'rgba(0,0,0,0.34)');
  botShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = botShadow;
  ctx.fillRect(0, h - edge, w, edge);

  const leftShadow = ctx.createLinearGradient(0, 0, edge, 0);
  leftShadow.addColorStop(0, 'rgba(0,0,0,0.34)');
  leftShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftShadow;
  ctx.fillRect(0, 0, edge, h);

  const rightShadow = ctx.createLinearGradient(w, 0, w - edge, 0);
  rightShadow.addColorStop(0, 'rgba(0,0,0,0.34)');
  rightShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightShadow;
  ctx.fillRect(w - edge, 0, edge, h);

  // Linhas oficiais de torneio (head string & baulk arc)
  ctx.strokeStyle = 'rgba(244, 240, 224, 0.26)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.25, 0);
  ctx.lineTo(w * 0.25, h);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(244, 240, 224, 0.16)';
  ctx.beginPath();
  ctx.arc(w * 0.25, h * 0.5, h * 0.17, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();

  // Adesivo clássico preto/branco de Foot Spot e marcadores
  const drawSpot = (sx, sy, r, sticker = false) => {
    if (sticker) {
      ctx.fillStyle = 'rgba(18, 20, 24, 0.85)';
      ctx.beginPath();
      ctx.arc(sx, sy, r * 1.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(246, 242, 232, 0.88)';
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.58, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fillStyle = 'rgba(244, 240, 224, 0.45)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(12, 16, 20, 0.52)';
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  };
  drawSpot(w * 0.25, h * 0.5, 4.5, false);
  drawSpot(w * 0.5, h * 0.5, 4.0, false);
  drawSpot(w * 0.75, h * 0.5, 5.2, true);

  return finishTexture(canvas, maxAniso);
}

export function createFeltBumpTexture(maxAniso) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Trama cruzada fina de lã penteada
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.11)';
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, 0, 1, size);
  }
  for (let i = 0; i < 8000; i++) {
    const shade = Math.random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.09)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  return finishTexture(canvas, maxAniso, { repeatX: 6, repeatY: 3, srgb: false });
}

export function createWoodBumpTexture(maxAniso, repeatX = 2, repeatY = 1) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 110; i++) {
    const yBase = (i / 110) * h;
    const bright = i % 2 === 0;
    ctx.strokeStyle = bright ? 'rgba(235,235,235,0.2)' : 'rgba(30,30,30,0.24)';
    ctx.lineWidth = 1 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.moveTo(0, yBase);
    for (let x = 0; x <= w; x += 24) {
      const wave = Math.sin(x * 0.02 + i * 0.35) * 4 + Math.cos(x * 0.009 + i) * 2.5;
      ctx.lineTo(x, yBase + wave);
    }
    ctx.stroke();
  }

  return finishTexture(canvas, maxAniso, { repeatX, repeatY, srgb: false });
}

export function createLeatherBumpTexture(maxAniso) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#6e6e6e';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1.6 + Math.random() * 2.2;
    ctx.fillStyle = Math.random() > 0.25 ? 'rgba(215,215,215,0.26)' : 'rgba(20,20,20,0.3)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return finishTexture(canvas, maxAniso, { repeatX: 3, repeatY: 3, srgb: false });
}

export function createBrushedMetalTexture(maxAniso) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const v = 105 + Math.floor(Math.random() * 52);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 320; i++) {
    const shade = Math.random() > 0.5 ? 210 : 50;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.14)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 28 + Math.random() * 90, 1);
  }

  return finishTexture(canvas, maxAniso, { repeatX: 2, repeatY: 2, srgb: false });
}

export function createMarbleTexture(maxAniso, repeatX = 2, repeatY = 1) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#14161b');
  base.addColorStop(0.5, '#1b1d23');
  base.addColorStop(1, '#101217');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Veios orgânicos dourados e marfim (Nero Marquina)
  const drawVein = (startY, color, width, alpha) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.beginPath();
    let y = startY;
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 14) {
      y += (Math.random() - 0.48) * 14 + Math.sin(x * 0.025 + startY) * 2.5;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  };

  for (let i = 0; i < 7; i++) {
    drawVein(25 + i * 36, '#d9c6a3', 1.2 + Math.random() * 2.2, 0.24 + Math.random() * 0.16);
    drawVein(10 + i * 40, '#e8e4dc', 0.8 + Math.random() * 1.1, 0.14 + Math.random() * 0.14);
  }

  return finishTexture(canvas, maxAniso, { repeatX, repeatY });
}

export function createWoodTexture(baseHex = '#4a2518', grainHex = '#2a1209', maxAniso = 4, repeatX = 2, repeatY = 1) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 72; i++) {
    const yBase = (i / 72) * h;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 200, 145, 0.06)' : grainHex;
    ctx.globalAlpha = i % 3 === 0 ? 0.45 : 0.18 + Math.random() * 0.18;
    ctx.lineWidth = 1 + Math.random() * 2.4;
    ctx.beginPath();
    ctx.moveTo(0, yBase);
    for (let x = 0; x <= w; x += 28) {
      const wave = Math.sin(x * 0.018 + i * 0.4) * 5 + Math.cos(x * 0.008 + i) * 3;
      ctx.lineTo(x, yBase + wave);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  return finishTexture(canvas, maxAniso, { repeatX, repeatY });
}

export function createRugTexture(maxAniso) {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#121b22';
  ctx.fillRect(0, 0, w, h);

  // Textura sutil de lã tecida
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  for (let i = 0; i < 14000; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 3, 1);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  for (let i = 0; i < 14000; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 1, 3);
  }

  // Moldura Art Deco dourada & verde-petróleo
  ctx.strokeStyle = '#c49646';
  ctx.lineWidth = 10;
  ctx.strokeRect(32, 32, w - 64, h - 64);

  ctx.strokeStyle = '#17545a';
  ctx.lineWidth = 18;
  ctx.strokeRect(68, 68, w - 136, h - 136);

  ctx.strokeStyle = 'rgba(229, 184, 92, 0.46)';
  ctx.lineWidth = 3;
  ctx.strokeRect(100, 100, w - 200, h - 200);

  // Ornamento geométrico sutil
  ctx.strokeStyle = 'rgba(196, 150, 70, 0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 130);
  ctx.lineTo(w - 170, h * 0.5);
  ctx.lineTo(w * 0.5, h - 130);
  ctx.lineTo(170, h * 0.5);
  ctx.closePath();
  ctx.stroke();

  return finishTexture(canvas, maxAniso);
}

export function createBallTexture(ballId, maxAniso) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const meta = BALL_COLORS[ballId] || BALL_COLORS[0];
  const ivory = '#f6efe2';

  if (ballId === 0) {
    ctx.fillStyle = ivory;
    ctx.fillRect(0, 0, w, h);
    // 6 pontos estilo Aramith Pro-Cup para leitura realista do giro (spin)
    ctx.fillStyle = '#c81e1e';
    const dots = [
      [w * 0.25, h * 0.5],
      [w * 0.75, h * 0.5],
      [w * 0.5, h * 0.16],
      [w * 0.5, h * 0.84],
      [0, h * 0.5],
      [w, h * 0.5],
    ];
    for (const [dx, dy] of dots) {
      ctx.beginPath();
      ctx.arc(dx, dy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    return finishTexture(canvas, maxAniso);
  }

  if (meta.stripe) {
    ctx.fillStyle = ivory;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = meta.hex;
    ctx.fillRect(0, h * 0.24, w, h * 0.52);
    // Borda finíssima de impressão fenólica
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, h * 0.24, w, 4);
    ctx.fillRect(0, h * 0.76 - 4, w, 4);
  } else {
    ctx.fillStyle = meta.hex;
    ctx.fillRect(0, 0, w, h);
  }

  // Medalhões frontais e traseiros ultra-nítidos com anel duplo
  const drawNumberBadge = (cx, cy) => {
    ctx.fillStyle = '#fbf8f2';
    ctx.beginPath();
    ctx.arc(cx, cy, 82, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0,0,0,0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#111318';
    ctx.font = '800 88px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(ballId), cx, cy + 4);

    if (ballId === 6 || ballId === 9) {
      ctx.fillRect(cx - 24, cy + 46, 48, 7);
    }
  };
  drawNumberBadge(w * 0.25, h * 0.5);
  drawNumberBadge(w * 0.75, h * 0.5);

  return finishTexture(canvas, maxAniso);
}

export function createNeonSignTexture(maxAniso) {
  const w = 1024;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Placa acrílica fumê Art Deco
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0a0b10');
  bg.addColorStop(1, '#12101a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Moldura dupla neon âmbar
  ctx.shadowColor = '#f59e42';
  ctx.shadowBlur = 26;
  ctx.strokeStyle = '#ffd592';
  ctx.lineWidth = 6;
  ctx.strokeRect(30, 28, w - 60, h - 56);

  ctx.shadowBlur = 12;
  ctx.strokeStyle = 'rgba(255, 224, 165, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(46, 44, w - 92, h - 88);

  // Título neon coral-branco quente
  ctx.shadowColor = '#fb7185';
  ctx.shadowBlur = 26;
  ctx.fillStyle = '#fff1f2';
  ctx.font = '800 96px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ROYAL POOL', w * 0.5, h * 0.42);

  // Subtítulo neon turquesa Miami
  ctx.shadowColor = '#2dd4bf';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#ccfbf1';
  ctx.font = '700 40px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('VICE LOUNGE  ·  9 FT CLUB', w * 0.5, h * 0.74);

  return finishTexture(canvas, maxAniso);
}

export function createArtDecoPaintingTexture(maxAniso) {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#132033');
  sky.addColorStop(0.55, '#6e3446');
  sky.addColorStop(1, '#cf7d4b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Sol geométrico dourado
  ctx.fillStyle = '#f2be68';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.52, 86, 0, Math.PI * 2);
  ctx.fill();

  // Faixas estilizadas de ondas
  ctx.fillStyle = '#0e2835';
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  ctx.fillStyle = 'rgba(242, 190, 104, 0.32)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(w * 0.34 + i * 6, h * 0.65 + i * 16, w * 0.32 - i * 12, 5);
  }

  return finishTexture(canvas, maxAniso);
}

export function createLightConeTexture() {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255, 224, 160, 0.42)');
  grad.addColorStop(0.35, 'rgba(255, 206, 130, 0.16)');
  grad.addColorStop(1, 'rgba(255, 190, 110, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createSoftGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.24)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
