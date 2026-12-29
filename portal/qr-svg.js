/**
 * Pure-JS QR Code SVG Generator (ISO/IEC 18004 Byte Mode, Error Correction Level L, Versions 1-8).
 * Zero external dependencies — works both on local Wi-Fi (LAN) and public HTTPS URLs.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    for (let j = 0; j < ecCount - 1; j++) res[j] = res[j + 1];
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

// Version table for EC Level L: [version, totalDataCodewords, ecPerBlock, blocksGroup1, alignCenters]
const VERSION_SPEC_L = [
  null,
  { v: 1, data: 19, ec: 7, blocks: [19], align: [] },
  { v: 2, data: 34, ec: 10, blocks: [34], align: [6, 18] },
  { v: 3, data: 55, ec: 15, blocks: [55], align: [6, 22] },
  { v: 4, data: 80, ec: 20, blocks: [80], align: [6, 26] },
  { v: 5, data: 108, ec: 26, blocks: [108], align: [6, 30] },
  { v: 6, data: 136, ec: 18, blocks: [68, 68], align: [6, 34] },
  { v: 7, data: 156, ec: 20, blocks: [78, 78], align: [6, 22, 38] },
  { v: 8, data: 194, ec: 24, blocks: [97, 97], align: [6, 24, 42] },
];

// Format info bits for EC Level L (01) and Mask 0..7 (pre-XORed with 0x5412)
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d,
  0x662f, 0x6318, 0x6c41, 0x6976,
];

// Version info bits for versions 7..8
const VERSION_BITS = {
  7: 0x07c94,
  8: 0x085bc,
};

function encodeBytes(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text || '')));
  let spec = null;
  for (let v = 1; v <= 8; v++) {
    // 4-bit mode + 8-bit length + 8*N data + 4-bit terminator
    const neededBits = 4 + 8 + bytes.length * 8;
    if (neededBits <= VERSION_SPEC_L[v].data * 8) {
      spec = VERSION_SPEC_L[v];
      break;
    }
  }
  if (!spec) {
    // Fallback truncate to max version 8 capacity (192 bytes)
    bytes.length = 190;
    spec = VERSION_SPEC_L[8];
  }

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.data * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    codewords.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.data) {
    codewords.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  // Split into blocks & interleave
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const blkSize of spec.blocks) {
    const blk = codewords.slice(offset, offset + blkSize);
    offset += blkSize;
    dataBlocks.push(blk);
    ecBlocks.push(rsCompute(blk, spec.ec));
  }

  const finalBytes = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) finalBytes.push(blk[i]);
  }
  for (let i = 0; i < spec.ec; i++) {
    for (const blk of ecBlocks) finalBytes.push(blk[i]);
  }

  return { spec, finalBytes };
}

function buildMatrix(text) {
  const { spec, finalBytes } = encodeBytes(text);
  const size = 17 + 4 * spec.v;
  const modules = Array.from({ length: size }, () => new Int8Array(size)); // 0 empty, 1 dark, -1 light
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark ? 1 : -1;
    isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.align;
  for (const r of centers) {
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Reserve format info areas
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    if (i < 7) setFunc(size - 1 - i, 8, false);
  }

  // Version info for >= 7
  if (spec.v >= 7) {
    const vBits = VERSION_BITS[spec.v];
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vBits >> i) & 1);
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  // Place data bits (Mask 0: (r + c) % 2 === 0)
  const maskId = 0;
  let bitIdx = 0;
  const totalDataBits = finalBytes.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalDataBits) {
          const byte = finalBytes[bitIdx >> 3];
          dark = Boolean((byte >> (7 - (bitIdx & 7))) & 1);
          bitIdx++;
        }
        if ((r + c) % 2 === 0) dark = !dark; // Mask 0
        modules[r][c] = dark ? 1 : -1;
      }
    }
    upward = !upward;
  }

  // Write format info for EC L + Mask 0
  const fmt = FORMAT_BITS_L[maskId];
  for (let i = 0; i <= 5; i++) setFunc(8, i, Boolean((fmt >> (14 - i)) & 1));
  setFunc(8, 7, Boolean((fmt >> 8) & 1));
  setFunc(8, 8, Boolean((fmt >> 7) & 1));
  setFunc(7, 8, Boolean((fmt >> 6) & 1));
  for (let i = 9; i < 15; i++) setFunc(14 - i, 8, Boolean((fmt >> (14 - i)) & 1));

  for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, Boolean((fmt >> i) & 1));
  for (let i = 8; i < 15; i++) setFunc(size - 15 + i, 8, Boolean((fmt >> i) & 1));

  return { size, modules };
}

export function generateQrSvg(text, { pixelSize = 200, fg = '#0b0e16', bg = '#f8f6f0' } = {}) {
  const { size, modules } = buildMatrix(text);
  const quiet = 3;
  const total = size + quiet * 2;
  const rects = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c] === 1) {
        rects.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR Code da sala"><rect width="${total}" height="${total}" rx="2" fill="${bg}"/><path d="${rects.join('')}" fill="${fg}"/></svg>`;
}
