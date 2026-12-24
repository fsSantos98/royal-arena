/**
 * @fileoverview Tabuleiro de xadrez de alta performance (Mailbox 64 + Zobrist 64-bit)
 * projetado para zero alocações no loop de busca em Node.js v24.
 *
 * Indexação de casas: 0 = a8 .. 7 = h8, 56 = a1 .. 63 = h1.
 */

export const WHITE = 0;
export const BLACK = 1;

export const EMPTY = 0;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

// Código da peça no tabuleiro: bit 3 = cor (0 branca, 8 preta), bits 0..2 = tipo (1..6)
export const WP = 1;
export const WN = 2;
export const WB = 3;
export const WR = 4;
export const WQ = 5;
export const WK = 6;

export const BP = 9;
export const BN = 10;
export const BB = 11;
export const BR = 12;
export const BQ = 13;
export const BK = 14;

export const CASTLE_WK = 1;
export const CASTLE_WQ = 2;
export const CASTLE_BK = 4;
export const CASTLE_BQ = 8;

export const FLAG_NONE = 0;
export const FLAG_EP = 1;
export const FLAG_CASTLE = 2;
export const FLAG_DOUBLE_PAWN = 4;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const MAX_UNDO = 1024;

// --- Codificação de Lances 32-bit (SMI) ---
export function encodeMove(from, to, piece, captured = 0, promotion = 0, flags = 0) {
  return (
    (from & 63) |
    ((to & 63) << 6) |
    ((piece & 7) << 12) |
    ((captured & 7) << 15) |
    ((promotion & 7) << 18) |
    ((flags & 7) << 21)
  );
}

export function moveFrom(m) { return m & 63; }
export function moveTo(m) { return (m >>> 6) & 63; }
export function movePiece(m) { return (m >>> 12) & 7; }
export function moveCaptured(m) { return (m >>> 15) & 7; }
export function movePromotion(m) { return (m >>> 18) & 7; }
export function moveFlags(m) { return (m >>> 21) & 7; }
export function isCaptureMove(m) { return ((m >>> 15) & 7) !== 0; }
export function isTacticalMove(m) { return ((m >>> 15) & 63) !== 0; } // captured != 0 || promotion != 0

export function sqToUci(sq) {
  const file = sq & 7;
  const rank = 8 - (sq >> 3);
  return String.fromCharCode(97 + file) + String.fromCharCode(48 + rank);
}

export function uciToSq(str) {
  if (!str || str.length < 2) return -1;
  const file = str.charCodeAt(0) - 97;
  const rank = 8 - (str.charCodeAt(1) - 48);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return -1;
  return (rank << 3) | file;
}

export function moveToUci(m) {
  if (!m) return null;
  let s = sqToUci(m & 63) + sqToUci((m >>> 6) & 63);
  const promo = (m >>> 18) & 7;
  if (promo) {
    s += ['', '', 'n', 'b', 'r', 'q'][promo];
  }
  return s;
}

// --- Zobrist Hashing (SplitMix64 determinístico) ---
function createSplitMix64(seed) {
  let state = BigInt(seed);
  return function nextU64() {
    state = (state + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
    return (z ^ (z >> 31n)) & 0xffffffffffffffffn;
  };
}

const nextRand64 = createSplitMix64(0x524f59414c434845n);

export const PIECE_KEYS = new BigUint64Array(16 * 64);
for (let p = 0; p < 16; p++) {
  for (let sq = 0; sq < 64; sq++) {
    PIECE_KEYS[p * 64 + sq] = nextRand64();
  }
}
export const SIDE_KEY = nextRand64();
export const CASTLING_KEYS = new BigUint64Array(16);
for (let i = 0; i < 16; i++) CASTLING_KEYS[i] = nextRand64();
export const EP_KEYS = new BigUint64Array(8);
for (let i = 0; i < 8; i++) EP_KEYS[i] = nextRand64();

// --- Tabelas pré-computadas de movimento ---
const KNIGHT_TARGETS = Array.from({ length: 64 }, () => new Uint8Array(8));
const KNIGHT_COUNTS = new Uint8Array(64);
const KING_TARGETS = Array.from({ length: 64 }, () => new Uint8Array(8));
const KING_COUNTS = new Uint8Array(64);

// Direções: 0:N, 1:S, 2:E, 3:W, 4:NE, 5:NW, 6:SE, 7:SW
const DR = [-1, 1, 0, 0, -1, -1, 1, 1];
const DF = [0, 0, 1, -1, 1, -1, 1, -1];
const DIR_STEP = [-8, 8, 1, -1, -7, -9, 9, 7];
const NUM_TO_EDGE = Array.from({ length: 64 }, () => new Uint8Array(8));

(function initMoveTables() {
  const kDr = [-2, -2, -1, -1, 1, 1, 2, 2];
  const kDf = [-1, 1, -2, 2, -2, 2, -1, 1];

  for (let sq = 0; sq < 64; sq++) {
    const r = sq >> 3;
    const f = sq & 7;

    let nc = 0;
    for (let i = 0; i < 8; i++) {
      const nr = r + kDr[i];
      const nf = f + kDf[i];
      if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        KNIGHT_TARGETS[sq][nc++] = (nr << 3) | nf;
      }
    }
    KNIGHT_COUNTS[sq] = nc;

    let kc = 0;
    for (let d = 0; d < 8; d++) {
      const nr = r + DR[d];
      const nf = f + DF[d];
      if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        KING_TARGETS[sq][kc++] = (nr << 3) | nf;
      }

      // Distância até a borda na direção d
      let dist = 0;
      let cr = r + DR[d];
      let cf = f + DF[d];
      while (cr >= 0 && cr < 8 && cf >= 0 && cf < 8) {
        dist++;
        cr += DR[d];
        cf += DF[d];
      }
      NUM_TO_EDGE[sq][d] = dist;
    }
    KING_COUNTS[sq] = kc;
  }
})();

const CHAR_TO_PIECE = {
  P: WP, N: WN, B: WB, R: WR, Q: WQ, K: WK,
  p: BP, n: BN, b: BB, r: BR, q: BQ, k: BK,
};

const PIECE_TO_CHAR = {
  [WP]: 'P', [WN]: 'N', [WB]: 'B', [WR]: 'R', [WQ]: 'Q', [WK]: 'K',
  [BP]: 'p', [BN]: 'n', [BB]: 'b', [BR]: 'r', [BQ]: 'q', [BK]: 'k',
};

// Máscara de roque ao sair ou capturar em determinada casa
const CASTLING_MASK = new Uint8Array(64).fill(15);
CASTLING_MASK[0] = ~CASTLE_BQ & 15;  // a8
CASTLING_MASK[4] = ~(CASTLE_BK | CASTLE_BQ) & 15; // e8
CASTLING_MASK[7] = ~CASTLE_BK & 15;  // h8
CASTLING_MASK[56] = ~CASTLE_WQ & 15; // a1
CASTLING_MASK[60] = ~(CASTLE_WK | CASTLE_WQ) & 15; // e1
CASTLING_MASK[63] = ~CASTLE_WK & 15; // h1

export class Board {
  constructor(fen = START_FEN) {
    this.squares = new Uint8Array(64);
    this.turn = WHITE;
    this.castling = 0;
    this.epSquare = -1;
    this.halfMoveClock = 0;
    this.fullMoveNumber = 1;
    this.hash = 0n;
    this.kingSq = new Int8Array(2);

    // Undo stack pré-alocado (zero GC)
    this.plyIndex = 0;
    this.undoMove = new Int32Array(MAX_UNDO);
    this.undoCastling = new Uint8Array(MAX_UNDO);
    this.undoEp = new Int8Array(MAX_UNDO);
    this.undoHalfMove = new Uint16Array(MAX_UNDO);
    this.undoCaptured = new Uint8Array(MAX_UNDO);
    this.undoHash = new BigUint64Array(MAX_UNDO);

    if (fen) this.loadFen(fen);
  }

  loadFen(fen) {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) {
      throw new Error(`FEN inválida: ${fen}`);
    }

    this.squares.fill(EMPTY);
    this.kingSq[WHITE] = -1;
    this.kingSq[BLACK] = -1;
    this.plyIndex = 0;

    let sq = 0;
    for (const ch of parts[0]) {
      if (ch === '/') continue;
      if (ch >= '1' && ch <= '8') {
        sq += ch.charCodeAt(0) - 48;
      } else {
        const piece = CHAR_TO_PIECE[ch];
        if (!piece) throw new Error(`Peça inválida na FEN: ${ch}`);
        this.squares[sq] = piece;
        if (piece === WK) this.kingSq[WHITE] = sq;
        else if (piece === BK) this.kingSq[BLACK] = sq;
        sq++;
      }
    }

    this.turn = parts[1] === 'b' ? BLACK : WHITE;

    this.castling = 0;
    if (parts[2] !== '-') {
      if (parts[2].includes('K')) this.castling |= CASTLE_WK;
      if (parts[2].includes('Q')) this.castling |= CASTLE_WQ;
      if (parts[2].includes('k')) this.castling |= CASTLE_BK;
      if (parts[2].includes('q')) this.castling |= CASTLE_BQ;
    }

    this.epSquare = parts[3] === '-' ? -1 : uciToSq(parts[3]);
    this.halfMoveClock = parts[4] ? (parseInt(parts[4], 10) || 0) : 0;
    this.fullMoveNumber = parts[5] ? (parseInt(parts[5], 10) || 1) : 1;

    this.hash = this.computeHash();
  }

  toFen() {
    let boardStr = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.squares[(r << 3) | f];
        if (p === EMPTY) {
          empty++;
        } else {
          if (empty > 0) {
            boardStr += empty;
            empty = 0;
          }
          boardStr += PIECE_TO_CHAR[p];
        }
      }
      if (empty > 0) boardStr += empty;
      if (r < 7) boardStr += '/';
    }

    let castleStr = '';
    if (this.castling & CASTLE_WK) castleStr += 'K';
    if (this.castling & CASTLE_WQ) castleStr += 'Q';
    if (this.castling & CASTLE_BK) castleStr += 'k';
    if (this.castling & CASTLE_BQ) castleStr += 'q';
    if (!castleStr) castleStr = '-';

    const epStr = this.epSquare === -1 ? '-' : sqToUci(this.epSquare);
    return `${boardStr} ${this.turn === WHITE ? 'w' : 'b'} ${castleStr} ${epStr} ${this.halfMoveClock} ${this.fullMoveNumber}`;
  }

  /**
   * Retorna os 4 primeiros campos da FEN (útil para chave de livro de aberturas).
   */
  toPositionKey() {
    let boardStr = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.squares[(r << 3) | f];
        if (p === EMPTY) empty++;
        else {
          if (empty > 0) { boardStr += empty; empty = 0; }
          boardStr += PIECE_TO_CHAR[p];
        }
      }
      if (empty > 0) boardStr += empty;
      if (r < 7) boardStr += '/';
    }
    let castleStr = '';
    if (this.castling & CASTLE_WK) castleStr += 'K';
    if (this.castling & CASTLE_WQ) castleStr += 'Q';
    if (this.castling & CASTLE_BK) castleStr += 'k';
    if (this.castling & CASTLE_BQ) castleStr += 'q';
    if (!castleStr) castleStr = '-';
    const epStr = this.epSquare === -1 ? '-' : sqToUci(this.epSquare);
    return `${boardStr} ${this.turn === WHITE ? 'w' : 'b'} ${castleStr} ${epStr}`;
  }

  computeHash() {
    let h = 0n;
    for (let sq = 0; sq < 64; sq++) {
      const p = this.squares[sq];
      if (p !== EMPTY) {
        h ^= PIECE_KEYS[p * 64 + sq];
      }
    }
    if (this.turn === BLACK) h ^= SIDE_KEY;
    h ^= CASTLING_KEYS[this.castling];
    if (this.epSquare !== -1) h ^= EP_KEYS[this.epSquare & 7];
    return h;
  }

  isSquareAttacked(sq, byColor) {
    const squares = this.squares;
    const colorBit = byColor << 3;
    const r = sq >> 3;
    const f = sq & 7;

    // 1. Ataque de Peão
    const pawnPiece = PAWN | colorBit;
    if (byColor === WHITE) {
      if (r < 7) {
        if (f > 0 && squares[sq + 7] === pawnPiece) return true;
        if (f < 7 && squares[sq + 9] === pawnPiece) return true;
      }
    } else {
      if (r > 0) {
        if (f > 0 && squares[sq - 9] === pawnPiece) return true;
        if (f < 7 && squares[sq - 7] === pawnPiece) return true;
      }
    }

    // 2. Ataque de Cavalo
    const knightPiece = KNIGHT | colorBit;
    const kTargets = KNIGHT_TARGETS[sq];
    const kCount = KNIGHT_COUNTS[sq];
    for (let i = 0; i < kCount; i++) {
      if (squares[kTargets[i]] === knightPiece) return true;
    }

    // 3. Ataque de Rei
    const kingPiece = KING | colorBit;
    const kingTargets = KING_TARGETS[sq];
    const kingCount = KING_COUNTS[sq];
    for (let i = 0; i < kingCount; i++) {
      if (squares[kingTargets[i]] === kingPiece) return true;
    }

    // 4. Torres / Damas (ortogonais: dirs 0..3)
    const rookPiece = ROOK | colorBit;
    const queenPiece = QUEEN | colorBit;
    const edges = NUM_TO_EDGE[sq];
    for (let d = 0; d < 4; d++) {
      const limit = edges[d];
      const step = DIR_STEP[d];
      let cur = sq;
      for (let s = 0; s < limit; s++) {
        cur += step;
        const p = squares[cur];
        if (p !== EMPTY) {
          if (p === rookPiece || p === queenPiece) return true;
          break;
        }
      }
    }

    // 5. Bispos / Damas (diagonais: dirs 4..7)
    const bishopPiece = BISHOP | colorBit;
    for (let d = 4; d < 8; d++) {
      const limit = edges[d];
      const step = DIR_STEP[d];
      let cur = sq;
      for (let s = 0; s < limit; s++) {
        cur += step;
        const p = squares[cur];
        if (p !== EMPTY) {
          if (p === bishopPiece || p === queenPiece) return true;
          break;
        }
      }
    }

    return false;
  }

  inCheck(color = this.turn) {
    const kSq = this.kingSq[color];
    if (kSq < 0) return false;
    return this.isSquareAttacked(kSq, color ^ 1);
  }

  hasNonPawnMaterial(color) {
    const colorBit = color << 3;
    const squares = this.squares;
    for (let sq = 0; sq < 64; sq++) {
      const p = squares[sq];
      if (p !== EMPTY && (p & 8) === colorBit) {
        const type = p & 7;
        if (type >= KNIGHT && type <= QUEEN) return true;
      }
    }
    return false;
  }

  isInsufficientMaterial() {
    let wMinors = 0;
    let bMinors = 0;
    let wBishopColor = -1;
    let bBishopColor = -1;
    let wBishops = 0;
    let bBishops = 0;

    for (let sq = 0; sq < 64; sq++) {
      const p = this.squares[sq];
      if (p === EMPTY) continue;
      const type = p & 7;
      if (type === PAWN || type === ROOK || type === QUEEN) return false;
      if (type === KING) continue;

      const color = p >> 3;
      if (color === WHITE) {
        wMinors++;
        if (type === BISHOP) {
          wBishops++;
          wBishopColor = ((sq >> 3) + (sq & 7)) & 1;
        }
      } else {
        bMinors++;
        if (type === BISHOP) {
          bBishops++;
          bBishopColor = ((sq >> 3) + (sq & 7)) & 1;
        }
      }
    }

    if (wMinors === 0 && bMinors === 0) return true;
    if ((wMinors === 1 && bMinors === 0) || (bMinors === 1 && wMinors === 0)) return true;
    if (wMinors === 1 && bMinors === 1 && wBishops === 1 && bBishops === 1) {
      return wBishopColor === bBishopColor;
    }
    return false;
  }

  isRepetition() {
    const limit = Math.max(0, this.plyIndex - this.halfMoveClock);
    let count = 0;
    for (let i = this.plyIndex - 2; i >= limit; i -= 2) {
      if (this.undoHash[i] === this.hash) {
        count++;
        if (count >= 1) return true; // na busca, 2ª ocorrência já pode ser tratada como empate
      }
    }
    return false;
  }

  generatePseudoMoves(list, startOffset, capturesOnly = false) {
    let idx = startOffset;
    const squares = this.squares;
    const us = this.turn;
    const them = us ^ 1;
    const usBit = us << 3;
    const themBit = them << 3;
    const epSq = this.epSquare;

    for (let sq = 0; sq < 64; sq++) {
      const p = squares[sq];
      if (p === EMPTY || (p & 8) !== usBit) continue;

      const type = p & 7;
      const r = sq >> 3;
      const f = sq & 7;

      if (type === PAWN) {
        const pushDir = us === WHITE ? -8 : 8;
        const startRank = us === WHITE ? 6 : 1;
        const promoRank = us === WHITE ? 1 : 6;
        const isPromo = r === promoRank;

        // Avanço simples
        const oneStep = sq + pushDir;
        if (oneStep >= 0 && oneStep < 64 && squares[oneStep] === EMPTY) {
          if (isPromo) {
            list[idx++] = encodeMove(sq, oneStep, PAWN, 0, QUEEN, 0);
            if (!capturesOnly) {
              list[idx++] = encodeMove(sq, oneStep, PAWN, 0, KNIGHT, 0);
              list[idx++] = encodeMove(sq, oneStep, PAWN, 0, ROOK, 0);
              list[idx++] = encodeMove(sq, oneStep, PAWN, 0, BISHOP, 0);
            }
          } else if (!capturesOnly) {
            list[idx++] = encodeMove(sq, oneStep, PAWN, 0, 0, 0);
            if (r === startRank) {
              const twoStep = oneStep + pushDir;
              if (squares[twoStep] === EMPTY) {
                list[idx++] = encodeMove(sq, twoStep, PAWN, 0, 0, FLAG_DOUBLE_PAWN);
              }
            }
          }
        }

        // Capturas diagonais
        const capOffsets = us === WHITE ? [-9, -7] : [7, 9];
        for (let c = 0; c < 2; c++) {
          if (c === 0 && f === 0) continue;
          if (c === 1 && f === 7) continue;
          const targetSq = sq + capOffsets[c];
          if (targetSq < 0 || targetSq >= 64) continue;

          const targetPiece = squares[targetSq];
          if (targetPiece !== EMPTY && (targetPiece & 8) === themBit) {
            const capType = targetPiece & 7;
            if (isPromo) {
              list[idx++] = encodeMove(sq, targetSq, PAWN, capType, QUEEN, 0);
              list[idx++] = encodeMove(sq, targetSq, PAWN, capType, KNIGHT, 0);
              list[idx++] = encodeMove(sq, targetSq, PAWN, capType, ROOK, 0);
              list[idx++] = encodeMove(sq, targetSq, PAWN, capType, BISHOP, 0);
            } else {
              list[idx++] = encodeMove(sq, targetSq, PAWN, capType, 0, 0);
            }
          } else if (targetSq === epSq) {
            list[idx++] = encodeMove(sq, targetSq, PAWN, PAWN, 0, FLAG_EP);
          }
        }
      } else if (type === KNIGHT) {
        const targets = KNIGHT_TARGETS[sq];
        const count = KNIGHT_COUNTS[sq];
        for (let i = 0; i < count; i++) {
          const to = targets[i];
          const tp = squares[to];
          if (tp === EMPTY) {
            if (!capturesOnly) list[idx++] = encodeMove(sq, to, KNIGHT, 0, 0, 0);
          } else if ((tp & 8) === themBit) {
            list[idx++] = encodeMove(sq, to, KNIGHT, tp & 7, 0, 0);
          }
        }
      } else if (type === KING) {
        const targets = KING_TARGETS[sq];
        const count = KING_COUNTS[sq];
        for (let i = 0; i < count; i++) {
          const to = targets[i];
          const tp = squares[to];
          if (tp === EMPTY) {
            if (!capturesOnly) list[idx++] = encodeMove(sq, to, KING, 0, 0, 0);
          } else if ((tp & 8) === themBit) {
            list[idx++] = encodeMove(sq, to, KING, tp & 7, 0, 0);
          }
        }

        // Roque
        if (!capturesOnly) {
          if (us === WHITE && sq === 60) {
            if (
              (this.castling & CASTLE_WK) &&
              squares[61] === EMPTY &&
              squares[62] === EMPTY &&
              squares[63] === WR &&
              !this.isSquareAttacked(60, BLACK) &&
              !this.isSquareAttacked(61, BLACK) &&
              !this.isSquareAttacked(62, BLACK)
            ) {
              list[idx++] = encodeMove(60, 62, KING, 0, 0, FLAG_CASTLE);
            }
            if (
              (this.castling & CASTLE_WQ) &&
              squares[59] === EMPTY &&
              squares[58] === EMPTY &&
              squares[57] === EMPTY &&
              squares[56] === WR &&
              !this.isSquareAttacked(60, BLACK) &&
              !this.isSquareAttacked(59, BLACK) &&
              !this.isSquareAttacked(58, BLACK)
            ) {
              list[idx++] = encodeMove(60, 58, KING, 0, 0, FLAG_CASTLE);
            }
          } else if (us === BLACK && sq === 4) {
            if (
              (this.castling & CASTLE_BK) &&
              squares[5] === EMPTY &&
              squares[6] === EMPTY &&
              squares[7] === BR &&
              !this.isSquareAttacked(4, WHITE) &&
              !this.isSquareAttacked(5, WHITE) &&
              !this.isSquareAttacked(6, WHITE)
            ) {
              list[idx++] = encodeMove(4, 6, KING, 0, 0, FLAG_CASTLE);
            }
            if (
              (this.castling & CASTLE_BQ) &&
              squares[3] === EMPTY &&
              squares[2] === EMPTY &&
              squares[1] === EMPTY &&
              squares[0] === BR &&
              !this.isSquareAttacked(4, WHITE) &&
              !this.isSquareAttacked(3, WHITE) &&
              !this.isSquareAttacked(2, WHITE)
            ) {
              list[idx++] = encodeMove(4, 2, KING, 0, 0, FLAG_CASTLE);
            }
          }
        }
      } else {
        // Peças deslizantes: Bispo (4..7), Torre (0..3), Dama (0..7)
        const dStart = type === BISHOP ? 4 : 0;
        const dEnd = type === ROOK ? 4 : 8;
        const edges = NUM_TO_EDGE[sq];

        for (let d = dStart; d < dEnd; d++) {
          const limit = edges[d];
          const step = DIR_STEP[d];
          let cur = sq;
          for (let s = 0; s < limit; s++) {
            cur += step;
            const tp = squares[cur];
            if (tp === EMPTY) {
              if (!capturesOnly) list[idx++] = encodeMove(sq, cur, type, 0, 0, 0);
            } else {
              if ((tp & 8) === themBit) {
                list[idx++] = encodeMove(sq, cur, type, tp & 7, 0, 0);
              }
              break;
            }
          }
        }
      }
    }

    return idx;
  }

  makeMove(move) {
    const idx = this.plyIndex;
    this.undoMove[idx] = move;
    this.undoCastling[idx] = this.castling;
    this.undoEp[idx] = this.epSquare;
    this.undoHalfMove[idx] = this.halfMoveClock;
    this.undoHash[idx] = this.hash;

    const from = move & 63;
    const to = (move >>> 6) & 63;
    const pieceType = (move >>> 12) & 7;
    const promo = (move >>> 18) & 7;
    const flags = (move >>> 21) & 7;

    const us = this.turn;
    const usBit = us << 3;
    const movingPiece = this.squares[from];
    let capturedPiece = this.squares[to];

    let h = this.hash;
    if (this.epSquare !== -1) h ^= EP_KEYS[this.epSquare & 7];
    h ^= CASTLING_KEYS[this.castling];

    // Remove peça da origem
    this.squares[from] = EMPTY;
    h ^= PIECE_KEYS[movingPiece * 64 + from];

    // Trata captura en passant
    if (flags === FLAG_EP) {
      const capSq = us === WHITE ? to + 8 : to - 8;
      capturedPiece = this.squares[capSq];
      this.squares[capSq] = EMPTY;
      h ^= PIECE_KEYS[capturedPiece * 64 + capSq];
    } else if (capturedPiece !== EMPTY) {
      h ^= PIECE_KEYS[capturedPiece * 64 + to];
    }

    this.undoCaptured[idx] = capturedPiece;

    // Coloca peça no destino (ou promovida)
    const placedPiece = promo ? (promo | usBit) : movingPiece;
    this.squares[to] = placedPiece;
    h ^= PIECE_KEYS[placedPiece * 64 + to];

    if (pieceType === KING) {
      this.kingSq[us] = to;
      if (flags === FLAG_CASTLE) {
        if (to === 62) {
          this.squares[63] = EMPTY;
          this.squares[61] = WR;
          h ^= PIECE_KEYS[WR * 64 + 63] ^ PIECE_KEYS[WR * 64 + 61];
        } else if (to === 58) {
          this.squares[56] = EMPTY;
          this.squares[59] = WR;
          h ^= PIECE_KEYS[WR * 64 + 56] ^ PIECE_KEYS[WR * 64 + 59];
        } else if (to === 6) {
          this.squares[7] = EMPTY;
          this.squares[5] = BR;
          h ^= PIECE_KEYS[BR * 64 + 7] ^ PIECE_KEYS[BR * 64 + 5];
        } else if (to === 2) {
          this.squares[0] = EMPTY;
          this.squares[3] = BR;
          h ^= PIECE_KEYS[BR * 64 + 0] ^ PIECE_KEYS[BR * 64 + 3];
        }
      }
    }

    // Atualiza direitos de roque
    this.castling = this.castling & CASTLING_MASK[from] & CASTLING_MASK[to];
    h ^= CASTLING_KEYS[this.castling];

    // Atualiza en passant
    if (flags === FLAG_DOUBLE_PAWN) {
      this.epSquare = (from + to) >> 1;
      h ^= EP_KEYS[this.epSquare & 7];
    } else {
      this.epSquare = -1;
    }

    // Atualiza halfMoveClock e fullMoveNumber
    if (pieceType === PAWN || capturedPiece !== EMPTY) {
      this.halfMoveClock = 0;
    } else {
      this.halfMoveClock++;
    }
    if (us === BLACK) this.fullMoveNumber++;

    this.turn = us ^ 1;
    h ^= SIDE_KEY;
    this.hash = h;
    this.plyIndex = idx + 1;

    // Verifica legalidade (rei não pode ficar em xeque)
    if (this.inCheck(us)) {
      this.unmakeMove();
      return false;
    }
    return true;
  }

  unmakeMove() {
    const idx = --this.plyIndex;
    const move = this.undoMove[idx];
    const from = move & 63;
    const to = (move >>> 6) & 63;
    const pieceType = (move >>> 12) & 7;
    const promo = (move >>> 18) & 7;
    const flags = (move >>> 21) & 7;

    this.turn ^= 1;
    const us = this.turn;
    const usBit = us << 3;
    if (us === BLACK) this.fullMoveNumber--;

    this.castling = this.undoCastling[idx];
    this.epSquare = this.undoEp[idx];
    this.halfMoveClock = this.undoHalfMove[idx];
    this.hash = this.undoHash[idx];

    const restoredPiece = promo ? (PAWN | usBit) : this.squares[to];
    this.squares[from] = restoredPiece;

    if (flags === FLAG_EP) {
      this.squares[to] = EMPTY;
      const capSq = us === WHITE ? to + 8 : to - 8;
      this.squares[capSq] = this.undoCaptured[idx];
    } else {
      this.squares[to] = this.undoCaptured[idx];
    }

    if (pieceType === KING) {
      this.kingSq[us] = from;
      if (flags === FLAG_CASTLE) {
        if (to === 62) {
          this.squares[61] = EMPTY;
          this.squares[63] = WR;
        } else if (to === 58) {
          this.squares[59] = EMPTY;
          this.squares[56] = WR;
        } else if (to === 6) {
          this.squares[5] = EMPTY;
          this.squares[7] = BR;
        } else if (to === 2) {
          this.squares[3] = EMPTY;
          this.squares[0] = BR;
        }
      }
    }
  }

  makeNullMove() {
    const idx = this.plyIndex;
    this.undoMove[idx] = 0;
    this.undoCastling[idx] = this.castling;
    this.undoEp[idx] = this.epSquare;
    this.undoHalfMove[idx] = this.halfMoveClock;
    this.undoCaptured[idx] = 0;
    this.undoHash[idx] = this.hash;

    if (this.epSquare !== -1) {
      this.hash ^= EP_KEYS[this.epSquare & 7];
    }
    this.epSquare = -1;
    this.turn ^= 1;
    this.hash ^= SIDE_KEY;
    this.plyIndex = idx + 1;
  }

  unmakeNullMove() {
    const idx = --this.plyIndex;
    this.turn ^= 1;
    this.epSquare = this.undoEp[idx];
    this.hash = this.undoHash[idx];
  }

  generateLegalMoves() {
    const tmp = new Int32Array(256);
    const count = this.generatePseudoMoves(tmp, 0, false);
    const legal = [];
    for (let i = 0; i < count; i++) {
      const m = tmp[i];
      if (this.makeMove(m)) {
        legal.push(m);
        this.unmakeMove();
      }
    }
    return legal;
  }
}

export function uciToLegalMove(board, uci) {
  if (!uci || uci.length < 4) return 0;
  const from = uciToSq(uci.slice(0, 2));
  const to = uciToSq(uci.slice(2, 4));
  if (from < 0 || to < 0) return 0;
  const promoChar = uci.length >= 5 ? uci[4].toLowerCase() : '';
  const promoMap = { n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN };
  const expectedPromo = promoMap[promoChar] || 0;

  const legal = board.generateLegalMoves();
  for (let i = 0; i < legal.length; i++) {
    const m = legal[i];
    if ((m & 63) === from && ((m >>> 6) & 63) === to && ((m >>> 18) & 7) === expectedPromo) {
      return m;
    }
  }
  return 0;
}
