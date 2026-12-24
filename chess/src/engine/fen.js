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

/**
 * Generates a valid Chess960 (Fischer Random) starting FEN:
 * - Bishops on opposite-colored squares
 * - King strictly between the two Rooks
 * - Black back-rank mirrors White back-rank
 */
export function generateChess960Fen() {
  const rank = new Array(8).fill(null);

  // 1. Place light-square bishop (files 1, 3, 5, 7 on rank 1)
  const lightFiles = [1, 3, 5, 7];
  rank[lightFiles[Math.floor(Math.random() * lightFiles.length)]] = 'B';

  // 2. Place dark-square bishop (files 0, 2, 4, 6 on rank 1)
  const darkFiles = [0, 2, 4, 6];
  rank[darkFiles[Math.floor(Math.random() * darkFiles.length)]] = 'B';

  const getEmptyIndices = () => {
    const indices = [];
    for (let i = 0; i < 8; i++) {
      if (rank[i] === null) indices.push(i);
    }
    return indices;
  };

  // 3. Place Queen on one of the 6 remaining squares
  let empty = getEmptyIndices();
  rank[empty[Math.floor(Math.random() * empty.length)]] = 'Q';

  // 4. Place first Knight on one of the 5 remaining squares
  empty = getEmptyIndices();
  rank[empty[Math.floor(Math.random() * empty.length)]] = 'N';

  // 5. Place second Knight on one of the 4 remaining squares
  empty = getEmptyIndices();
  rank[empty[Math.floor(Math.random() * empty.length)]] = 'N';

  // 6. Remaining 3 squares receive Rook, King, Rook in order (King between Rooks)
  empty = getEmptyIndices();
  rank[empty[0]] = 'R';
  rank[empty[1]] = 'K';
  rank[empty[2]] = 'R';

  const whiteBackRank = rank.join('');
  const blackBackRank = whiteBackRank.toLowerCase();

  return `${blackBackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteBackRank} w - - 0 1`;
}
