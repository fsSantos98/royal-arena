/**
 * Royal Checkers Arena — Ultra-Fast Internal Move Generator & Zobrist Core
 * Zero external dependencies. Supports BRAZILIAN (8x8) and CLASSIC (8x8) variants.
 */

export const WHITE = 'w';
export const BLACK = 'b';
export const WHITE_MAN = 'w';
export const WHITE_KING = 'W';
export const BLACK_MAN = 'b';
export const BLACK_KING = 'B';

export const VARIANT_BRAZILIAN = 'BRAZILIAN';
export const VARIANT_CLASSIC = 'CLASSIC';

const DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];

const WHITE_FWD_DIRS = [
  [-1, -1],
  [-1, 1]
];

const BLACK_FWD_DIRS = [
  [1, -1],
  [1, 1]
];

export const DARK_SQUARES = (() => {
  const arr = [];
  for (let sq = 0; sq < 64; sq++) {
    const r = sq >> 3;
    const c = sq & 7;
    if ((r + c) & 1) arr.push(sq);
  }
  return arr;
})();

export function isDarkSquare(sq) {
  return (((sq >> 3) + (sq & 7)) & 1) === 1;
}

export function sqToRow(sq) {
  return sq >> 3;
}

export function sqToCol(sq) {
  return sq & 7;
}

export function rowColToSq(row, col) {
  return (row << 3) | col;
}

export function sqToAlg(sq) {
  const r = sq >> 3;
  const c = sq & 7;
  return String.fromCharCode(97 + c) + (8 - r);
}

export function algToSq(alg) {
  if (typeof alg !== 'string' || alg.length !== 2) return -1;
  const col = alg.charCodeAt(0) - 97;
  const row = 8 - Number(alg[1]);
  if (col < 0 || col > 7 || row < 0 || row > 7 || Number.isNaN(row)) return -1;
  return (row << 3) | col;
}

export function isKing(piece) {
  return piece === WHITE_KING || piece === BLACK_KING;
}

export function pieceColor(piece) {
  if (piece === WHITE_MAN || piece === WHITE_KING) return WHITE;
  if (piece === BLACK_MAN || piece === BLACK_KING) return BLACK;
  return null;
}

export function opponentColor(turn) {
  return turn === WHITE ? BLACK : WHITE;
}

export function createInitialBoard() {
  const board = new Array(64).fill(null);
  for (let sq = 0; sq < 64; sq++) {
    const r = sq >> 3;
    const c = sq & 7;
    if (((r + c) & 1) === 0) continue;
    if (r <= 2) board[sq] = BLACK_MAN;
    else if (r >= 5) board[sq] = WHITE_MAN;
  }
  return board;
}

export function cloneBoard(board) {
  return board.slice();
}

export function countPieces(board) {
  let wMen = 0;
  let wQueens = 0;
  let bMen = 0;
  let bQueens = 0;
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p === WHITE_MAN) wMen++;
    else if (p === WHITE_KING) wQueens++;
    else if (p === BLACK_MAN) bMen++;
    else if (p === BLACK_KING) bQueens++;
  }
  return { wMen, wQueens, bMen, bQueens };
}

/* ============================================================================
 * 64-bit Zobrist Hashing (BigInt via deterministic splitmix64)
 * ========================================================================== */

const MASK_64 = 0xFFFFFFFFFFFFFFFFn;

function splitmix64(stateObj) {
  stateObj.seed = (stateObj.seed + 0x9E3779B97F4A7C15n) & MASK_64;
  let z = stateObj.seed;
  z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & MASK_64;
  z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & MASK_64;
  return (z ^ (z >> 31n)) & MASK_64;
}

const PRNG = { seed: 0x20260417A5C3D91Fn };

// Piece index mapping: w=0, W=1, b=2, B=3
export const ZOBRIST_PIECE_KEYS = (() => {
  const keys = new BigUint64Array(4 * 64);
  for (let i = 0; i < keys.length; i++) {
    keys[i] = splitmix64(PRNG);
  }
  return keys;
})();

export const ZOBRIST_TURN_KEY = splitmix64(PRNG);
export const ZOBRIST_CLASSIC_KEY = splitmix64(PRNG);

function pieceZobristIndex(piece) {
  if (piece === WHITE_MAN) return 0;
  if (piece === WHITE_KING) return 1;
  if (piece === BLACK_MAN) return 2;
  if (piece === BLACK_KING) return 3;
  return -1;
}

export function computeZobristHash(board, turn, variant = VARIANT_BRAZILIAN) {
  let h = 0n;
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p !== null) {
      const idx = pieceZobristIndex(p);
      if (idx >= 0) h ^= ZOBRIST_PIECE_KEYS[(idx << 6) | sq];
    }
  }
  if (turn === BLACK) h ^= ZOBRIST_TURN_KEY;
  if (variant === VARIANT_CLASSIC) h ^= ZOBRIST_CLASSIC_KEY;
  return h;
}

export function hashToHex(hashBigInt) {
  return hashBigInt.toString(16).padStart(16, '0');
}

export function buildMoveNotation(path, isCapture) {
  const sep = isCapture ? 'x' : '-';
  let out = sqToAlg(path[0]);
  for (let i = 1; i < path.length; i++) {
    out += sep + sqToAlg(path[i]);
  }
  return out;
}

/* ============================================================================
 * Move Generation (BRAZILIAN & CLASSIC)
 * ========================================================================== */

// Module-level scratch flags to keep DFS zero-allocation
const capturedFlags = new Uint8Array(64);

/**
 * Generates all legal moves for the given position.
 * Accepts either ({ board, turn, variant }) or (board, turn, variant).
 */
export function generateLegalMoves(boardOrState, turnArg, variantArg = VARIANT_BRAZILIAN) {
  let board;
  let turn;
  let variant;

  if (Array.isArray(boardOrState)) {
    board = boardOrState;
    turn = turnArg;
    variant = variantArg || VARIANT_BRAZILIAN;
  } else if (boardOrState && Array.isArray(boardOrState.board)) {
    board = boardOrState.board;
    turn = turnArg ?? boardOrState.turn;
    variant = variantArg ?? boardOrState.variant ?? VARIANT_BRAZILIAN;
  } else {
    throw new TypeError('generateLegalMoves expects ({ board, turn, variant }) or (board, turn, variant)');
  }

  const isBrazilian = variant !== VARIANT_CLASSIC;
  const opp = turn === WHITE ? BLACK : WHITE;
  const promoRow = turn === WHITE ? 0 : 7;

  const captureMoves = [];
  const seenCapturePaths = new Set();

  function addCaptureLeaf(path, captures, promoted) {
    const key = path.join(',');
    if (seenCapturePaths.has(key)) return;
    seenCapturePaths.add(key);
    captureMoves.push({
      from: path[0],
      to: path[path.length - 1],
      path: path.slice(),
      captures: captures.slice(),
      promoted,
      notation: buildMoveNotation(path, true)
    });
  }

  function dfsCapture(sq, pieceIsKing, path, captures) {
    const r = sq >> 3;
    const c = sq & 7;
    let foundAny = false;

    if (!pieceIsKing) {
      const dirs = isBrazilian ? DIRS : (turn === WHITE ? WHITE_FWD_DIRS : BLACK_FWD_DIRS);
      for (let d = 0; d < dirs.length; d++) {
        const dr = dirs[d][0];
        const dc = dirs[d][1];
        const mr = r + dr;
        const mc = c + dc;
        const lr = mr + dr;
        const lc = mc + dc;
        if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;

        const msq = (mr << 3) | mc;
        const midPiece = board[msq];
        if (midPiece === null || capturedFlags[msq]) continue;
        if (pieceColor(midPiece) !== opp) continue;

        const lsq = (lr << 3) | lc;
        if (board[lsq] !== null) continue;

        foundAny = true;
        capturedFlags[msq] = 1;
        path.push(lsq);
        captures.push(msq);

        if (!isBrazilian && lr === promoRow) {
          // CLASSIC: immediate promotion ends the capture chain
          addCaptureLeaf(path, captures, true);
        } else {
          const deeper = dfsCapture(lsq, false, path, captures);
          if (!deeper) {
            // BRAZILIAN: promotes ONLY when stopping on promotion row
            addCaptureLeaf(path, captures, lr === promoRow);
          }
        }

        captures.pop();
        path.pop();
        capturedFlags[msq] = 0;
      }
      return foundAny;
    }

    // King capture
    if (isBrazilian) {
      // Flying king: scan along each diagonal
      for (let d = 0; d < 4; d++) {
        const dr = DIRS[d][0];
        const dc = DIRS[d][1];
        let cr = r + dr;
        let cc = c + dc;
        let capSq = -1;

        while (cr >= 0 && cr <= 7 && cc >= 0 && cc <= 7) {
          const csq = (cr << 3) | cc;
          const cell = board[csq];
          if (cell !== null) {
            if (!capturedFlags[csq] && pieceColor(cell) === opp) {
              capSq = csq;
            }
            break;
          }
          cr += dr;
          cc += dc;
        }

        if (capSq === -1) continue;

        // Collect all consecutive empty landing squares beyond capSq
        const landings = [];
        let lr = (capSq >> 3) + dr;
        let lc = (capSq & 7) + dc;
        while (lr >= 0 && lr <= 7 && lc >= 0 && lc <= 7) {
          const lsq = (lr << 3) | lc;
          if (board[lsq] !== null) break;
          landings.push(lsq);
          lr += dr;
          lc += dc;
        }

        if (landings.length === 0) continue;

        foundAny = true;
        capturedFlags[capSq] = 1;
        captures.push(capSq);

        for (let i = 0; i < landings.length; i++) {
          const lsq = landings[i];
          path.push(lsq);
          const deeper = dfsCapture(lsq, true, path, captures);
          if (!deeper) {
            addCaptureLeaf(path, captures, false);
          }
          path.pop();
        }

        captures.pop();
        capturedFlags[capSq] = 0;
      }
    } else {
      // CLASSIC king: 1-square jump in any of the 4 diagonals
      for (let d = 0; d < 4; d++) {
        const dr = DIRS[d][0];
        const dc = DIRS[d][1];
        const mr = r + dr;
        const mc = c + dc;
        const lr = mr + dr;
        const lc = mc + dc;
        if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;

        const msq = (mr << 3) | mc;
        const midPiece = board[msq];
        if (midPiece === null || capturedFlags[msq]) continue;
        if (pieceColor(midPiece) !== opp) continue;

        const lsq = (lr << 3) | lc;
        if (board[lsq] !== null) continue;

        foundAny = true;
        capturedFlags[msq] = 1;
        path.push(lsq);
        captures.push(msq);

        const deeper = dfsCapture(lsq, true, path, captures);
        if (!deeper) {
          addCaptureLeaf(path, captures, false);
        }

        captures.pop();
        path.pop();
        capturedFlags[msq] = 0;
      }
    }

    return foundAny;
  }

  // Phase 1: Search captures for all pieces of `turn`
  const pathBuf = [];
  const capBuf = [];

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p === null || pieceColor(p) !== turn) continue;

    // Vacate start square so loops back to startSq are handled accurately
    board[sq] = null;
    pathBuf.length = 1;
    pathBuf[0] = sq;
    capBuf.length = 0;

    dfsCapture(sq, isKing(p), pathBuf, capBuf);

    board[sq] = p;
  }

  if (captureMoves.length > 0) {
    if (isBrazilian) {
      let maxCap = 0;
      for (let i = 0; i < captureMoves.length; i++) {
        if (captureMoves[i].captures.length > maxCap) {
          maxCap = captureMoves[i].captures.length;
        }
      }
      if (maxCap > 0) {
        return captureMoves.filter((m) => m.captures.length === maxCap);
      }
    }
    return captureMoves;
  }

  // Phase 2: Quiet (non-capture) moves
  const quietMoves = [];
  const manDirs = turn === WHITE ? WHITE_FWD_DIRS : BLACK_FWD_DIRS;

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p === null || pieceColor(p) !== turn) continue;

    const r = sq >> 3;
    const c = sq & 7;

    if (!isKing(p)) {
      for (let d = 0; d < 2; d++) {
        const nr = r + manDirs[d][0];
        const nc = c + manDirs[d][1];
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
        const nsq = (nr << 3) | nc;
        if (board[nsq] !== null) continue;
        const path = [sq, nsq];
        quietMoves.push({
          from: sq,
          to: nsq,
          path,
          captures: [],
          promoted: nr === promoRow,
          notation: buildMoveNotation(path, false)
        });
      }
    } else if (isBrazilian) {
      for (let d = 0; d < 4; d++) {
        const dr = DIRS[d][0];
        const dc = DIRS[d][1];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
          const nsq = (nr << 3) | nc;
          if (board[nsq] !== null) break;
          const path = [sq, nsq];
          quietMoves.push({
            from: sq,
            to: nsq,
            path,
            captures: [],
            promoted: false,
            notation: buildMoveNotation(path, false)
          });
          nr += dr;
          nc += dc;
        }
      }
    } else {
      // CLASSIC king: 1 step in any diagonal direction
      for (let d = 0; d < 4; d++) {
        const nr = r + DIRS[d][0];
        const nc = c + DIRS[d][1];
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
        const nsq = (nr << 3) | nc;
        if (board[nsq] !== null) continue;
        const path = [sq, nsq];
        quietMoves.push({
          from: sq,
          to: nsq,
          path,
          captures: [],
          promoted: false,
          notation: buildMoveNotation(path, false)
        });
      }
    }
  }

  return quietMoves;
}

/* ============================================================================
 * Fast In-Place Make / Unmake & Pure Functional Apply
 * ========================================================================== */

/**
 * Applies a move in-place on `board` and returns undo metadata.
 * Also returns incremental Zobrist delta if `hash` is supplied (or caller updates).
 */
export function makeMoveInPlace(board, move) {
  const movedPiece = board[move.from];
  const capLen = move.captures.length;
  const capturedPieces = capLen > 0 ? new Array(capLen) : EMPTY_ARR;

  board[move.from] = null;

  for (let i = 0; i < capLen; i++) {
    const csq = move.captures[i];
    capturedPieces[i] = board[csq];
    board[csq] = null;
  }

  const placedPiece = move.promoted
    ? (movedPiece === WHITE_MAN ? WHITE_KING : BLACK_KING)
    : movedPiece;
  board[move.to] = placedPiece;

  return { movedPiece, placedPiece, capturedPieces };
}

const EMPTY_ARR = Object.freeze([]);

export function unmakeMoveInPlace(board, move, undo) {
  board[move.to] = null;
  const caps = move.captures;
  for (let i = 0; i < caps.length; i++) {
    board[caps[i]] = undo.capturedPieces[i];
  }
  board[move.from] = undo.movedPiece;
}

/**
 * Updates a 64-bit Zobrist hash incrementally after makeMoveInPlace.
 */
export function updateZobristForMove(hash, move, undo) {
  let h = hash ^ ZOBRIST_TURN_KEY;
  h ^= ZOBRIST_PIECE_KEYS[(pieceZobristIndex(undo.movedPiece) << 6) | move.from];
  h ^= ZOBRIST_PIECE_KEYS[(pieceZobristIndex(undo.placedPiece) << 6) | move.to];
  const caps = move.captures;
  for (let i = 0; i < caps.length; i++) {
    const cp = undo.capturedPieces[i];
    h ^= ZOBRIST_PIECE_KEYS[(pieceZobristIndex(cp) << 6) | caps[i]];
  }
  return h;
}

/**
 * Pure helper: clones board, applies move, returns next state { board, turn, variant, zobristHash }.
 */
export function applyMovePure(state, move) {
  const nextBoard = state.board.slice();
  const undo = makeMoveInPlace(nextBoard, move);
  const nextTurn = state.turn === WHITE ? BLACK : WHITE;
  const variant = state.variant || VARIANT_BRAZILIAN;
  const prevHash = typeof state.zobristHash === 'bigint'
    ? state.zobristHash
    : computeZobristHash(state.board, state.turn, variant);
  const nextHash = updateZobristForMove(prevHash, move, undo);

  return {
    board: nextBoard,
    turn: nextTurn,
    variant,
    zobristHash: nextHash
  };
}

/**
 * Resolves a move specification (CheckersMove, notation string, or { from, to, path })
 * against legal moves.
 */
export function resolveLegalMove(legalMoves, spec) {
  if (!spec) return null;
  if (typeof spec === 'string') {
    return legalMoves.find((m) => m.notation === spec) || null;
  }
  if (Array.isArray(spec)) {
    // [from, to, ...] path array
    const key = spec.join(',');
    const exact = legalMoves.find((m) => m.path.join(',') === key);
    if (exact) return exact;
    if (spec.length === 2) {
      const matches = legalMoves.filter((m) => m.from === spec[0] && m.to === spec[1]);
      if (matches.length === 1) return matches[0];
    }
    return null;
  }
  if (spec.notation) {
    const byNot = legalMoves.find((m) => m.notation === spec.notation);
    if (byNot) return byNot;
  }
  if (Array.isArray(spec.path) && spec.path.length >= 2) {
    const key = spec.path.join(',');
    const byPath = legalMoves.find((m) => m.path.join(',') === key);
    if (byPath) return byPath;
  }
  if (typeof spec.from === 'number' && typeof spec.to === 'number') {
    const matches = legalMoves.filter((m) => m.from === spec.from && m.to === spec.to);
    if (matches.length === 1) return matches[0];
  }
  return null;
}
