import {
  EMPTY, CHAR_TO_PIECE, PIECE_CHARS,
  CASTLE_WK, CASTLE_WQ, CASTLE_BK, CASTLE_BQ,
  START_FEN, algebraicToSq, sqToAlgebraic,
} from './constants.js';
import { Board } from './board.js';

export function parseFen(fen = START_FEN) {
  const parts = String(fen).trim().split(/\s+/);
  if (parts.length < 4) {
    throw new Error(`Invalid FEN: "${fen}"`);
  }

  const [placement, turn, castlingStr, epStr, halfStr = '0', fullStr = '1'] = parts;
  const ranks = placement.split('/');
  if (ranks.length !== 8) {
    throw new Error(`Invalid FEN board placement: "${placement}"`);
  }

  const board = new Board();
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of ranks[r]) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
      } else {
        const piece = CHAR_TO_PIECE[ch];
        if (!piece) {
          throw new Error(`Invalid FEN piece char: "${ch}"`);
        }
        if (f >= 8) {
          throw new Error(`Invalid FEN rank width in "${ranks[r]}"`);
        }
        board.pieces[(r << 3) | f] = piece;
        f++;
      }
    }
    if (f !== 8) {
      throw new Error(`Incomplete FEN rank "${ranks[r]}"`);
    }
  }

  if (turn !== 'w' && turn !== 'b') {
    throw new Error(`Invalid FEN turn: "${turn}"`);
  }
  board.turn = turn;

  let castling = 0;
  if (castlingStr !== '-') {
    if (castlingStr.includes('K')) castling |= CASTLE_WK;
    if (castlingStr.includes('Q')) castling |= CASTLE_WQ;
    if (castlingStr.includes('k')) castling |= CASTLE_BK;
    if (castlingStr.includes('q')) castling |= CASTLE_BQ;
  }
  board.castling = castling;

  board.epSquare = epStr === '-' ? -1 : algebraicToSq(epStr);
  board.halfmoveClock = Math.max(0, Number.parseInt(halfStr, 10) || 0);
  board.fullmoveNumber = Math.max(1, Number.parseInt(fullStr, 10) || 1);

  board.syncMetadata();
  return board;
}

export function exportFen(board) {
  const rankStrings = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let emptyCount = 0;
    for (let f = 0; f < 8; f++) {
      const p = board.pieces[(r << 3) | f];
      if (p === EMPTY) {
        emptyCount++;
      } else {
        if (emptyCount > 0) {
          row += String(emptyCount);
          emptyCount = 0;
        }
        row += PIECE_CHARS[p];
      }
    }
    if (emptyCount > 0) row += String(emptyCount);
    rankStrings.push(row);
  }

  let castlingStr = '';
  if (board.castling & CASTLE_WK) castlingStr += 'K';
  if (board.castling & CASTLE_WQ) castlingStr += 'Q';
  if (board.castling & CASTLE_BK) castlingStr += 'k';
  if (board.castling & CASTLE_BQ) castlingStr += 'q';
  if (!castlingStr) castlingStr = '-';

  const epStr = board.epSquare === -1 ? '-' : sqToAlgebraic(board.epSquare);

  return `${rankStrings.join('/')} ${board.turn} ${castlingStr} ${epStr} ${board.halfmoveClock} ${board.fullmoveNumber}`;
}
