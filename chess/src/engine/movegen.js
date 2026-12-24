import {
  EMPTY, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  WP, WN, WB, WR, WQ, WK,
  BP, BN, BB, BR, BQ, BK,
  CASTLE_WK, CASTLE_WQ, CASTLE_BK, CASTLE_BQ,
  KNIGHT_ATTACKS, KING_ATTACKS, BISHOP_DIRS, ROOK_DIRS,
  pieceType, pieceColor, makePiece, fileOf, rankOf,
} from './constants.js';

const PROMO_TYPES = [QUEEN, ROOK, BISHOP, KNIGHT];

/**
 * Returns true if square `sq` (0..63) is attacked by `byColor` ('w' | 'b').
 */
export function isSquareAttacked(board, sq, byColor) {
  const pieces = board.pieces;
  const r = sq >> 3;
  const f = sq & 7;

  // 1. Pawn attacks
  if (byColor === 'w') {
    if (r < 7) {
      if (f > 0 && pieces[sq + 7] === WP) return true;
      if (f < 7 && pieces[sq + 9] === WP) return true;
    }
  } else {
    if (r > 0) {
      if (f > 0 && pieces[sq - 9] === BP) return true;
      if (f < 7 && pieces[sq - 7] === BP) return true;
    }
  }

  // 2. Knight attacks
  const enemyKnight = byColor === 'w' ? WN : BN;
  const kMoves = KNIGHT_ATTACKS[sq];
  for (let i = 0; i < kMoves.length; i++) {
    if (pieces[kMoves[i]] === enemyKnight) return true;
  }

  // 3. King attacks
  const enemyKing = byColor === 'w' ? WK : BK;
  const kingMoves = KING_ATTACKS[sq];
  for (let i = 0; i < kingMoves.length; i++) {
    if (pieces[kingMoves[i]] === enemyKing) return true;
  }

  // 4. Diagonal rays (Bishop / Queen)
  const enemyBishop = byColor === 'w' ? WB : BB;
  const enemyQueen = byColor === 'w' ? WQ : BQ;
  for (let d = 0; d < 4; d++) {
    const [dr, df] = BISHOP_DIRS[d];
    let nr = r + dr;
    let nf = f + df;
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = pieces[(nr << 3) | nf];
      if (p !== EMPTY) {
        if (p === enemyBishop || p === enemyQueen) return true;
        break;
      }
      nr += dr;
      nf += df;
    }
  }

  // 5. Orthogonal rays (Rook / Queen)
  const enemyRook = byColor === 'w' ? WR : BR;
  for (let d = 0; d < 4; d++) {
    const [dr, df] = ROOK_DIRS[d];
    let nr = r + dr;
    let nf = f + df;
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = pieces[(nr << 3) | nf];
      if (p !== EMPTY) {
        if (p === enemyRook || p === enemyQueen) return true;
        break;
      }
      nr += dr;
      nf += df;
    }
  }

  return false;
}

export function isInCheck(board, color = board.turn) {
  const kSq = board.kingSq[color];
  if (kSq === -1) return false;
  return isSquareAttacked(board, kSq, color === 'w' ? 'b' : 'w');
}

export function generatePseudoLegalMoves(board) {
  const moves = [];
  const pieces = board.pieces;
  const us = board.turn;
  const them = us === 'w' ? 'b' : 'w';

  const pawnDir = us === 'w' ? -8 : 8;
  const startRank = us === 'w' ? 6 : 1;
  const promoRank = us === 'w' ? 0 : 7;

  for (let sq = 0; sq < 64; sq++) {
    const p = pieces[sq];
    if (p === EMPTY || pieceColor(p) !== us) continue;

    const type = pieceType(p);
    const r = sq >> 3;
    const f = sq & 7;

    if (type === PAWN) {
      // Single push
      const pushSq = sq + pawnDir;
      if (pushSq >= 0 && pushSq < 64 && pieces[pushSq] === EMPTY) {
        if (rankOf(pushSq) === promoRank) {
          for (const promo of PROMO_TYPES) {
            moves.push({ from: sq, to: pushSq, piece: PAWN, captured: 0, promotion: promo, flags: 'promotion' });
          }
        } else {
          moves.push({ from: sq, to: pushSq, piece: PAWN, captured: 0, promotion: 0, flags: 'normal' });
          if (r === startRank) {
            const dblSq = pushSq + pawnDir;
            if (pieces[dblSq] === EMPTY) {
              moves.push({ from: sq, to: dblSq, piece: PAWN, captured: 0, promotion: 0, flags: 'double_push' });
            }
          }
        }
      }

      // Captures (left & right)
      if (f > 0) {
        const capSq = sq + pawnDir - 1;
        const target = pieces[capSq];
        if (target !== EMPTY && pieceColor(target) === them) {
          const capType = pieceType(target);
          if (rankOf(capSq) === promoRank) {
            for (const promo of PROMO_TYPES) {
              moves.push({ from: sq, to: capSq, piece: PAWN, captured: capType, promotion: promo, flags: 'promotion' });
            }
          } else {
            moves.push({ from: sq, to: capSq, piece: PAWN, captured: capType, promotion: 0, flags: 'capture' });
          }
        } else if (capSq === board.epSquare) {
          moves.push({ from: sq, to: capSq, piece: PAWN, captured: PAWN, promotion: 0, flags: 'en_passant' });
        }
      }

      if (f < 7) {
        const capSq = sq + pawnDir + 1;
        const target = pieces[capSq];
        if (target !== EMPTY && pieceColor(target) === them) {
          const capType = pieceType(target);
          if (rankOf(capSq) === promoRank) {
            for (const promo of PROMO_TYPES) {
              moves.push({ from: sq, to: capSq, piece: PAWN, captured: capType, promotion: promo, flags: 'promotion' });
            }
          } else {
            moves.push({ from: sq, to: capSq, piece: PAWN, captured: capType, promotion: 0, flags: 'capture' });
          }
        } else if (capSq === board.epSquare) {
          moves.push({ from: sq, to: capSq, piece: PAWN, captured: PAWN, promotion: 0, flags: 'en_passant' });
        }
      }
    } else if (type === KNIGHT) {
      const targets = KNIGHT_ATTACKS[sq];
      for (let i = 0; i < targets.length; i++) {
        const to = targets[i];
        const target = pieces[to];
        if (target === EMPTY) {
          moves.push({ from: sq, to, piece: KNIGHT, captured: 0, promotion: 0, flags: 'normal' });
        } else if (pieceColor(target) === them) {
          moves.push({ from: sq, to, piece: KNIGHT, captured: pieceType(target), promotion: 0, flags: 'capture' });
        }
      }
    } else if (type === BISHOP || type === ROOK || type === QUEEN) {
      const dirs = type === BISHOP ? BISHOP_DIRS : type === ROOK ? ROOK_DIRS : [...BISHOP_DIRS, ...ROOK_DIRS];
      for (let d = 0; d < dirs.length; d++) {
        const [dr, df] = dirs[d];
        let nr = r + dr;
        let nf = f + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const to = (nr << 3) | nf;
          const target = pieces[to];
          if (target === EMPTY) {
            moves.push({ from: sq, to, piece: type, captured: 0, promotion: 0, flags: 'normal' });
          } else {
            if (pieceColor(target) === them) {
              moves.push({ from: sq, to, piece: type, captured: pieceType(target), promotion: 0, flags: 'capture' });
            }
            break;
          }
          nr += dr;
          nf += df;
        }
      }
    } else if (type === KING) {
      const targets = KING_ATTACKS[sq];
      for (let i = 0; i < targets.length; i++) {
        const to = targets[i];
        const target = pieces[to];
        if (target === EMPTY) {
          moves.push({ from: sq, to, piece: KING, captured: 0, promotion: 0, flags: 'normal' });
        } else if (pieceColor(target) === them) {
          moves.push({ from: sq, to, piece: KING, captured: pieceType(target), promotion: 0, flags: 'capture' });
        }
      }

      // Castling
      if (us === 'w' && sq === 60) {
        if ((board.castling & CASTLE_WK) && pieces[61] === EMPTY && pieces[62] === EMPTY && pieces[63] === WR) {
          if (!isSquareAttacked(board, 60, 'b') && !isSquareAttacked(board, 61, 'b') && !isSquareAttacked(board, 62, 'b')) {
            moves.push({ from: 60, to: 62, piece: KING, captured: 0, promotion: 0, flags: 'castle_k' });
          }
        }
        if ((board.castling & CASTLE_WQ) && pieces[59] === EMPTY && pieces[58] === EMPTY && pieces[57] === EMPTY && pieces[56] === WR) {
          if (!isSquareAttacked(board, 60, 'b') && !isSquareAttacked(board, 59, 'b') && !isSquareAttacked(board, 58, 'b')) {
            moves.push({ from: 60, to: 58, piece: KING, captured: 0, promotion: 0, flags: 'castle_q' });
          }
        }
      } else if (us === 'b' && sq === 4) {
        if ((board.castling & CASTLE_BK) && pieces[5] === EMPTY && pieces[6] === EMPTY && pieces[7] === BR) {
          if (!isSquareAttacked(board, 4, 'w') && !isSquareAttacked(board, 5, 'w') && !isSquareAttacked(board, 6, 'w')) {
            moves.push({ from: 4, to: 6, piece: KING, captured: 0, promotion: 0, flags: 'castle_k' });
          }
        }
        if ((board.castling & CASTLE_BQ) && pieces[3] === EMPTY && pieces[2] === EMPTY && pieces[1] === EMPTY && pieces[0] === BR) {
          if (!isSquareAttacked(board, 4, 'w') && !isSquareAttacked(board, 3, 'w') && !isSquareAttacked(board, 2, 'w')) {
            moves.push({ from: 4, to: 2, piece: KING, captured: 0, promotion: 0, flags: 'castle_q' });
          }
        }
      }
    }
  }

  return moves;
}

export function generateLegalMoves(board) {
  const pseudo = generatePseudoLegalMoves(board);
  const legal = [];
  const us = board.turn;

  for (let i = 0; i < pseudo.length; i++) {
    const m = pseudo[i];
    board.makeMove(m);
    if (!isInCheck(board, us)) {
      legal.push(m);
    }
    board.unmakeMove();
  }

  return legal;
}
