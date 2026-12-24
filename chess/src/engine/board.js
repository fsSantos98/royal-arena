import {
  EMPTY, PAWN, ROOK, KING, WHITE_BIT, BLACK_BIT,
  WP, BP, CASTLING_MASK,
  ZOBRIST_PIECES, ZOBRIST_SIDE, ZOBRIST_CASTLING, ZOBRIST_EP,
  pieceType, pieceColor, makePiece, fileOf,
} from './constants.js';

/**
 * Checks if the side to move has an adjacent pawn that could potentially
 * capture on `epSquare` (used for FIDE-exact Zobrist en passant hashing).
 */
export function hasAdjacentEpPawn(pieces, epSquare, turn) {
  if (epSquare === -1) return false;
  const f = epSquare & 7;
  // If it's white's turn, black just double-pushed to rank 5 (row 3), epSquare is rank 6 (row 2).
  // White pawns sit on row 3 (epSquare + 8).
  const pawnRowSq = turn === 'w' ? epSquare + 8 : epSquare - 8;
  const friendlyPawn = turn === 'w' ? WP : BP;
  if (f > 0 && pieces[pawnRowSq - 1] === friendlyPawn) return true;
  if (f < 7 && pieces[pawnRowSq + 1] === friendlyPawn) return true;
  return false;
}

export class Board {
  constructor() {
    this.pieces = new Uint8Array(64);
    this.turn = 'w';
    this.castling = 0;
    this.epSquare = -1;
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
    this.kingSq = { w: -1, b: -1 };
    this.zobristKey = 0n;
    this.undoStack = [];
    this.positionHistory = [];
  }

  clone() {
    const b = new Board();
    b.pieces.set(this.pieces);
    b.turn = this.turn;
    b.castling = this.castling;
    b.epSquare = this.epSquare;
    b.halfmoveClock = this.halfmoveClock;
    b.fullmoveNumber = this.fullmoveNumber;
    b.kingSq = { w: this.kingSq.w, b: this.kingSq.b };
    b.zobristKey = this.zobristKey;
    b.undoStack = this.undoStack.map((u) => ({ ...u }));
    b.positionHistory = [...this.positionHistory];
    return b;
  }

  computeZobrist() {
    let key = 0n;
    for (let sq = 0; sq < 64; sq++) {
      const p = this.pieces[sq];
      if (p !== EMPTY) {
        key ^= ZOBRIST_PIECES[p][sq];
      }
    }
    if (this.turn === 'b') key ^= ZOBRIST_SIDE;
    key ^= ZOBRIST_CASTLING[this.castling];
    if (this.epSquare !== -1 && hasAdjacentEpPawn(this.pieces, this.epSquare, this.turn)) {
      key ^= ZOBRIST_EP[fileOf(this.epSquare)];
    }
    return key;
  }

  syncMetadata() {
    this.kingSq = { w: -1, b: -1 };
    for (let sq = 0; sq < 64; sq++) {
      const p = this.pieces[sq];
      if (pieceType(p) === KING) {
        this.kingSq[pieceColor(p)] = sq;
      }
    }
    this.zobristKey = this.computeZobrist();
    this.positionHistory = [this.zobristKey];
    this.undoStack = [];
  }

  /**
   * Executes a move on the board and pushes undo info onto `undoStack`.
   * @param {{ from: number, to: number, piece: number, captured: number, promotion: number, flags: string }} move
   */
  makeMove(move) {
    const { from, to, piece, captured, promotion, flags } = move;
    const us = this.turn;
    const them = us === 'w' ? 'b' : 'w';
    const movingPiece = this.pieces[from];
    const capturedPiece = flags === 'en_passant'
      ? (us === 'w' ? BP : WP)
      : this.pieces[to];

    this.undoStack.push({
      move,
      movingPiece,
      capturedPiece,
      castling: this.castling,
      epSquare: this.epSquare,
      halfmoveClock: this.halfmoveClock,
      fullmoveNumber: this.fullmoveNumber,
      zobristKey: this.zobristKey,
      kingW: this.kingSq.w,
      kingB: this.kingSq.b,
    });

    let key = this.zobristKey;

    // Remove old EP from Zobrist if it was hashed
    if (this.epSquare !== -1 && hasAdjacentEpPawn(this.pieces, this.epSquare, us)) {
      key ^= ZOBRIST_EP[fileOf(this.epSquare)];
    }
    // Remove old castling
    key ^= ZOBRIST_CASTLING[this.castling];

    // Remove moving piece from `from`
    this.pieces[from] = EMPTY;
    key ^= ZOBRIST_PIECES[movingPiece][from];

    // Handle capture
    if (flags === 'en_passant') {
      const epCapSq = us === 'w' ? to + 8 : to - 8;
      this.pieces[epCapSq] = EMPTY;
      key ^= ZOBRIST_PIECES[capturedPiece][epCapSq];
    } else if (capturedPiece !== EMPTY) {
      this.pieces[to] = EMPTY;
      key ^= ZOBRIST_PIECES[capturedPiece][to];
    }

    // Place piece on `to` (or promoted piece)
    const placedPiece = promotion ? makePiece(us, promotion) : movingPiece;
    this.pieces[to] = placedPiece;
    key ^= ZOBRIST_PIECES[placedPiece][to];

    // Update king square cache
    if (piece === KING) {
      this.kingSq[us] = to;
    }

    // Handle castling rook movement
    if (flags === 'castle_k') {
      const rookFrom = us === 'w' ? 63 : 7;
      const rookTo = us === 'w' ? 61 : 5;
      const rook = makePiece(us, ROOK);
      this.pieces[rookFrom] = EMPTY;
      this.pieces[rookTo] = rook;
      key ^= ZOBRIST_PIECES[rook][rookFrom];
      key ^= ZOBRIST_PIECES[rook][rookTo];
    } else if (flags === 'castle_q') {
      const rookFrom = us === 'w' ? 56 : 0;
      const rookTo = us === 'w' ? 59 : 3;
      const rook = makePiece(us, ROOK);
      this.pieces[rookFrom] = EMPTY;
      this.pieces[rookTo] = rook;
      key ^= ZOBRIST_PIECES[rook][rookFrom];
      key ^= ZOBRIST_PIECES[rook][rookTo];
    }

    // Update castling rights
    this.castling &= CASTLING_MASK[from] & CASTLING_MASK[to];
    key ^= ZOBRIST_CASTLING[this.castling];

    // Update en passant square
    if (flags === 'double_push') {
      this.epSquare = us === 'w' ? to + 8 : to - 8;
    } else {
      this.epSquare = -1;
    }

    // Update halfmove clock & fullmove number
    if (piece === PAWN || captured > 0) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock += 1;
    }
    if (us === 'b') {
      this.fullmoveNumber += 1;
    }

    // Switch turn
    this.turn = them;
    key ^= ZOBRIST_SIDE;

    // Add new EP to Zobrist if adjacent enemy pawn exists
    if (this.epSquare !== -1 && hasAdjacentEpPawn(this.pieces, this.epSquare, them)) {
      key ^= ZOBRIST_EP[fileOf(this.epSquare)];
    }

    this.zobristKey = key;
    this.positionHistory.push(key);
  }

  unmakeMove() {
    const undo = this.undoStack.pop();
    if (!undo) return null;

    const { move, movingPiece, capturedPiece } = undo;
    const { from, to, flags } = move;
    const us = this.turn === 'w' ? 'b' : 'w'; // side that made the move

    this.turn = us;
    this.castling = undo.castling;
    this.epSquare = undo.epSquare;
    this.halfmoveClock = undo.halfmoveClock;
    this.fullmoveNumber = undo.fullmoveNumber;
    this.zobristKey = undo.zobristKey;
    this.kingSq.w = undo.kingW;
    this.kingSq.b = undo.kingB;
    this.positionHistory.pop();

    // Restore `from` and `to`
    this.pieces[from] = movingPiece;
    if (flags === 'en_passant') {
      this.pieces[to] = EMPTY;
      const epCapSq = us === 'w' ? to + 8 : to - 8;
      this.pieces[epCapSq] = capturedPiece;
    } else {
      this.pieces[to] = capturedPiece;
    }

    // Restore castling rook
    if (flags === 'castle_k') {
      const rookFrom = us === 'w' ? 63 : 7;
      const rookTo = us === 'w' ? 61 : 5;
      this.pieces[rookFrom] = makePiece(us, ROOK);
      this.pieces[rookTo] = EMPTY;
    } else if (flags === 'castle_q') {
      const rookFrom = us === 'w' ? 56 : 0;
      const rookTo = us === 'w' ? 59 : 3;
      this.pieces[rookFrom] = makePiece(us, ROOK);
      this.pieces[rookTo] = EMPTY;
    }

    return move;
  }
}
