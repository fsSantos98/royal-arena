/**
 * Royal Checkers Arena — Interactive 8x8 Board View, Multi-Capture Path Preview & SVG Coach Arrows
 */

import { showToast } from './modals.js';
import { sound } from './sound.js';

const FILES = 'abcdefgh';

export function sqToRowCol(sq) {
  return { row: Math.floor(sq / 8), col: sq % 8 };
}

export function sqToNotation(sq) {
  const { row, col } = sqToRowCol(sq);
  return `${FILES[col]}${8 - row}`;
}

export function createInitialBoard() {
  const board = Array(64).fill(null);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      if ((row + col) % 2 !== 1) continue;
      const sq = row * 8 + col;
      if (row <= 2) board[sq] = 'b';
      else if (row >= 5) board[sq] = 'w';
    }
  }
  return board;
}

/**
 * Reconstructs board snapshot at a given ply (0..history.length) deterministically from initial setup.
 */
export function buildReplayState(history = [], ply = 0, variant = 'BRAZILIAN', initialBoard = null) {
  const board = Array.isArray(initialBoard) ? [...initialBoard] : createInitialBoard();
  let turn = 'w';
  let lastMove = null;
  const clamped = Math.max(0, Math.min(ply, history.length));

  for (let i = 0; i < clamped; i++) {
    const move = history[i];
    if (!move) continue;
    let piece = board[move.from];
    board[move.from] = null;
    if (Array.isArray(move.captures)) {
      for (const capSq of move.captures) {
        board[capSq] = null;
      }
    }
    if (move.promoted && piece) {
      piece = piece.toUpperCase();
    }
    board[move.to] = piece;
    lastMove = move;
    turn = turn === 'w' ? 'b' : 'w';
  }

  return {
    variant,
    board,
    turn,
    legalMoves: [],
    lastMove,
    status: 'IN_PROGRESS',
    history,
  };
}

export function pieceColor(piece) {
  if (!piece) return null;
  return piece === 'w' || piece === 'W' ? 'w' : 'b';
}

export function isKingPiece(piece) {
  return piece === 'W' || piece === 'B';
}

/**
 * Renders a 3D glowing SVG checker piece (White cyan/pearl, Black purple/obsidian, Golden Neon Crown for Kings).
 */
export function getCheckersPieceSvg(piece, animateCrown = false) {
  if (!piece) return '';
  const isWhite = piece === 'w' || piece === 'W';
  const isKing = isKingPiece(piece);
  const uid = isWhite ? 'w' : 'b';

  const outerRim = isWhite ? '#e5b85c' : '#f43f5e';
  const gradStops = isWhite
    ? `<stop offset="0%" stop-color="#fffdf9"/><stop offset="48%" stop-color="#efe3cf"/><stop offset="100%" stop-color="#bda37c"/>`
    : `<stop offset="0%" stop-color="#9f1239"/><stop offset="52%" stop-color="#4c0519"/><stop offset="100%" stop-color="#19040a"/>`;
  const innerStroke = isWhite ? 'rgba(138, 102, 42, 0.45)' : 'rgba(229, 184, 92, 0.48)';
  const centerFill = isWhite ? 'rgba(229, 184, 92, 0.14)' : 'rgba(244, 63, 94, 0.16)';

  const kingStack = isKing
    ? `<ellipse cx="50" cy="56" rx="41" ry="41" fill="none" stroke="#e5b85c" stroke-width="3.2" opacity="0.78"/>`
    : '';

  const crownSvg = isKing
    ? `<g class="king-crown-svg ${animateCrown ? 'anim-crown-burst' : ''}">
         <path d="M29 61 L33 36 L43 47 L50 32 L57 47 L67 36 L71 61 Z"
               fill="url(#crownGrad-${uid})" stroke="#fff7cc" stroke-width="1.8" stroke-linejoin="round"/>
         <rect x="29" y="62.5" width="42" height="5" rx="2.5" fill="#e5b85c" stroke="#fff7cc" stroke-width="1"/>
         <circle cx="33" cy="34.5" r="2.6" fill="#f43f5e"/>
         <circle cx="50" cy="30.5" r="3.1" fill="#fff7cc"/>
         <circle cx="67" cy="34.5" r="2.6" fill="#f43f5e"/>
       </g>`
    : '';

  return `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="discGrad-${uid}" cx="35%" cy="28%" r="72%">
          ${gradStops}
        </radialGradient>
        <linearGradient id="crownGrad-${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fff3b0"/>
          <stop offset="50%" stop-color="#facc15"/>
          <stop offset="100%" stop-color="#d97706"/>
        </linearGradient>
      </defs>
      ${kingStack}
      <circle cx="50" cy="50" r="42" fill="url(#discGrad-${uid})" stroke="${outerRim}" stroke-width="3.5"/>
      <circle cx="50" cy="50" r="33" fill="${centerFill}" stroke="${innerStroke}" stroke-width="2"/>
      <circle cx="50" cy="50" r="24" fill="none" stroke="${innerStroke}" stroke-width="1.5" stroke-dasharray="4 3"/>
      <path d="M24 34 A32 32 0 0 1 68 24" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="3" stroke-linecap="round"/>
      ${crownSvg}
    </svg>
  `;
}

export class CheckersBoardView {
  constructor(container, { onMoveAttempt } = {}) {
    this.container = container;
    this.onMoveAttempt = onMoveAttempt;
    this.state = null;
    this.flipped = false;
    this.interactive = true;
    this.playerColor = 'w';
    this.coachArrows = [];

    this.selectedFrom = null;
    this.partialPath = [];
    this.previewMove = null;
    this.mandatorySquares = new Set();
    this.userArrows = [];
    this.userHighlights = new Map();
    this.rightDragStart = null;
    this.lastAnimatedKey = null;

    // Drag state
    this.dragState = null;

    this._initDom();
    this._bindEvents();
  }

  _initDom() {
    this.container.innerHTML = '';

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'board-grid';

    // Path preview SVG layer (multi-capture trajectory)
    this.pathSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.pathSvg.setAttribute('viewBox', '0 0 800 800');
    this.pathSvg.setAttribute('class', 'board-svg-overlay');

    // Coach arrows SVG layer
    this.coachSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.coachSvg.setAttribute('viewBox', '0 0 800 800');
    this.coachSvg.setAttribute('class', 'board-svg-overlay board-svg-coach');

    this.squareEls = [];
    for (let i = 0; i < 64; i++) {
      const sqEl = document.createElement('div');
      sqEl.className = 'square';
      this.squareEls.push(sqEl);
      this.gridEl.appendChild(sqEl);
    }

    this.container.appendChild(this.gridEl);
    this.container.appendChild(this.pathSvg);
    this.container.appendChild(this.coachSvg);
  }

  setOrientation(color) {
    this.flipped = color === 'b';
    this.render();
  }

  flip() {
    this.flipped = !this.flipped;
    this.render();
  }

  setInteractive(enabled) {
    this.interactive = Boolean(enabled);
    if (!this.interactive) {
      this.clearSelection();
    }
    this.render();
  }

  setPlayerColor(color) {
    this.playerColor = color || 'w';
  }

  setCoachArrows(arrows = []) {
    this.coachArrows = Array.isArray(arrows) ? arrows : [];
    this._renderCoachArrows();
  }

  setState(state, { animate = true } = {}) {
    this.state = state;
    this.selectedFrom = null;
    this.partialPath = [];
    this.previewMove = null;
    this.mandatorySquares.clear();

    if (animate && state?.lastMove) {
      const key = `${state.ply || 0}:${state.lastMove.from}-${state.lastMove.to}`;
      this.pendingMoveAnim = this.lastAnimatedKey !== key ? state.lastMove : null;
      this.lastAnimatedKey = key;
    } else {
      this.pendingMoveAnim = null;
    }

    this.render();
  }

  clearSelection() {
    this.selectedFrom = null;
    this.partialPath = [];
    this.previewMove = null;
    this.mandatorySquares.clear();
  }

  _syncAutoMandatoryGlow() {
    if (!this._canPlayerInteract() || this.selectedFrom !== null) {
      return;
    }
    const legal = this.state?.legalMoves || [];
    const hasCaptures = legal.some((m) => Array.isArray(m.captures) && m.captures.length > 0);
    this.mandatorySquares.clear();
    if (hasCaptures) {
      for (const m of legal) this.mandatorySquares.add(m.from);
    }
  }

  _visualToLogical(vr, vc) {
    const row = this.flipped ? 7 - vr : vr;
    const col = this.flipped ? 7 - vc : vc;
    return row * 8 + col;
  }

  _logicalToCenter(sq) {
    const { row, col } = sqToRowCol(sq);
    const vr = this.flipped ? 7 - row : row;
    const vc = this.flipped ? 7 - col : col;
    return { x: vc * 100 + 50, y: vr * 100 + 50 };
  }

  _getMatchingMoves() {
    const legal = this.state?.legalMoves || [];
    if (this.selectedFrom === null) return [];
    return legal.filter((m) => {
      if (m.from !== this.selectedFrom) return false;
      for (let i = 0; i < this.partialPath.length; i++) {
        if (m.path?.[i] !== this.partialPath[i]) return false;
      }
      return true;
    });
  }

  _canPlayerInteract() {
    if (!this.interactive || !this.state) return false;
    if (this.state.status && this.state.status !== 'IN_PROGRESS') return false;
    if (this.state.turn !== this.playerColor) return false;
    return Array.isArray(this.state.legalMoves) && this.state.legalMoves.length > 0;
  }

  _handleSquareClick(sq) {
    if (!this._canPlayerInteract()) return;

    const legal = this.state.legalMoves || [];
    const board = this.state.board || [];
    const piece = board[sq];

    // If a piece is currently selected, evaluate move completion or chain step
    if (this.selectedFrom !== null) {
      if (sq === this.selectedFrom && this.partialPath.length === 1) {
        this.clearSelection();
        this.render();
        return;
      }

      const matching = this._getMatchingMoves();
      const stepIdx = this.partialPath.length;
      const nextStepMatches = matching.filter((m) => m.path?.[stepIdx] === sq);
      const exactFinalMatches = matching.filter((m) => m.to === sq);

      // Case 1: Unique final destination reached directly
      if (exactFinalMatches.length === 1 && nextStepMatches.length <= 1) {
        const chosen = exactFinalMatches[0];
        // If there is a longer chain passing through `sq`, prioritize step if ambiguous; otherwise execute!
        if (nextStepMatches.length === 0 || chosen.path.length - 1 === stepIdx || chosen.to === sq) {
          this.clearSelection();
          this.render();
          this.onMoveAttempt?.(chosen);
          return;
        }
      }

      // Case 2: Intermediate step in a multi-capture or flying queen landing
      if (nextStepMatches.length > 0) {
        this.partialPath.push(sq);
        const remaining = this._getMatchingMoves();
        if (remaining.length === 1 && remaining[0].to === sq) {
          const chosen = remaining[0];
          this.clearSelection();
          this.render();
          this.onMoveAttempt?.(chosen);
          return;
        }
        sound.playStep();
        this.previewMove = remaining[0] || null;
        this.render();
        return;
      }

      // Case 3: Ambiguous final square with multiple distinct paths
      if (exactFinalMatches.length > 1) {
        sound.playIllegal();
        showToast('Múltiplos caminhos possíveis! Clique na casa de salto intermediária.', 'info', 2600);
        return;
      }
    }

    // Try selecting a piece at `sq`
    const movesFromSq = legal.filter((m) => m.from === sq);
    if (movesFromSq.length > 0) {
      this.mandatorySquares.clear();
      this.selectedFrom = sq;
      this.partialPath = [sq];
      this.previewMove = movesFromSq.length === 1 ? movesFromSq[0] : null;
      this.render();
      return;
    }

    // Clicked own piece that cannot move because of mandatory capture / majority law
    if (piece && pieceColor(piece) === this.playerColor) {
      const hasCaptures = legal.some((m) => Array.isArray(m.captures) && m.captures.length > 0);
      if (hasCaptures) {
        this.clearSelection();
        for (const m of legal) this.mandatorySquares.add(m.from);
        sound.playIllegal();
        const isBrazilian = this.state.variant !== 'CLASSIC';
        showToast(
          isBrazilian
            ? 'Lei da maioria: captura máxima obrigatória!'
            : 'Captura obrigatória disponível!',
          'gold',
          2600
        );
        this.render();
        return;
      }
    }

    this.clearSelection();
    this.render();
  }

  _findPreviewMoveForHover(sq) {
    if (this.selectedFrom === null) return null;
    const matching = this._getMatchingMoves();
    const stepIdx = this.partialPath.length;
    return (
      matching.find((m) => m.to === sq) ||
      matching.find((m) => m.path?.[stepIdx] === sq) ||
      null
    );
  }

  _bindEvents() {
    this.gridEl.addEventListener('mouseover', (ev) => {
      if (this.dragState || this.selectedFrom === null) return;
      const sqEl = ev.target.closest('.square');
      if (!sqEl || sqEl.dataset.sq === undefined) return;
      const sq = Number(sqEl.dataset.sq);
      const found = this._findPreviewMoveForHover(sq);
      if (found !== this.previewMove) {
        this.previewMove = found;
        this._renderPathOverlay();
        this._syncVictimClasses();
      }
    });

    this.gridEl.addEventListener('mouseleave', () => {
      if (this.dragState) return;
      if (this.previewMove) {
        this.previewMove = null;
        this._renderPathOverlay();
        this._syncVictimClasses();
      }
    });

    this.gridEl.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
    });

    // Unified Pointer Events for click/tap, drag-and-drop, and right-click study arrows
    this.gridEl.addEventListener('pointerdown', (ev) => {
      const sqEl = ev.target.closest('.square');
      if (!sqEl || sqEl.dataset.sq === undefined) return;
      const sq = Number(sqEl.dataset.sq);

      if (ev.button === 2 && ev.pointerType === 'mouse') {
        ev.preventDefault();
        const color = ev.shiftKey ? '#22c55e' : ev.altKey ? '#ef4444' : '#00f0ff';
        this.rightDragStart = { sq, color };
        return;
      }

      if (ev.button !== 0 && ev.pointerType === 'mouse') return;

      // Clear manual study drawings on left-click empty square
      const piece = this.state?.board?.[sq];
      if (!piece && (this.userArrows.length > 0 || this.userHighlights.size > 0)) {
        this.userArrows = [];
        this.userHighlights.clear();
        this.render();
      }

      if (!this._canPlayerInteract()) return;

      const legal = this.state.legalMoves || [];
      const hasMovesFromSq = legal.some((m) => m.from === sq);

      // Start drag if user grabs a movable own piece
      if (hasMovesFromSq && piece && pieceColor(piece) === this.playerColor) {
        this.mandatorySquares.clear();
        this.selectedFrom = sq;
        this.partialPath = [sq];
        this.render();

        const rect = sqEl.getBoundingClientRect();
        this.dragState = {
          fromSq: sq,
          piece,
          startX: ev.clientX,
          startY: ev.clientY,
          moved: false,
          size: rect.width * 0.85,
          ghostEl: null,
          hoverSq: null,
        };
      } else {
        this._handleSquareClick(sq);
      }
    });

    window.addEventListener('pointermove', (ev) => {
      if (!this.dragState) return;
      const dx = ev.clientX - this.dragState.startX;
      const dy = ev.clientY - this.dragState.startY;
      if (!this.dragState.moved && Math.hypot(dx, dy) > 7) {
        this.dragState.moved = true;
        const ghost = document.createElement('div');
        ghost.className = 'drag-floating-piece';
        ghost.style.width = `${this.dragState.size}px`;
        ghost.style.height = `${this.dragState.size}px`;
        ghost.innerHTML = getCheckersPieceSvg(this.dragState.piece);
        document.body.appendChild(ghost);
        this.dragState.ghostEl = ghost;
        const srcPiece = this.gridEl.querySelector(`.square[data-sq="${this.dragState.fromSq}"] .checker-piece`);
        srcPiece?.classList.add('dragging-source');
      }

      if (this.dragState.moved && this.dragState.ghostEl) {
        this.dragState.ghostEl.style.left = `${ev.clientX}px`;
        this.dragState.ghostEl.style.top = `${ev.clientY}px`;

        const elem = document.elementFromPoint(ev.clientX, ev.clientY);
        const sqEl = elem?.closest?.('.square');
        const targetSq = sqEl && sqEl.dataset.sq !== undefined ? Number(sqEl.dataset.sq) : null;
        if (targetSq !== this.dragState.hoverSq) {
          this.dragState.hoverSq = targetSq;
          this.previewMove = targetSq !== null ? this._findPreviewMoveForHover(targetSq) : null;
          this._renderPathOverlay();
          this._syncVictimClasses();
          this.gridEl.querySelectorAll('.square.drag-over').forEach((el) => el.classList.remove('drag-over'));
          if (sqEl && this.previewMove) sqEl.classList.add('drag-over');
        }
      }
    });

    window.addEventListener('pointerup', (ev) => {
      if (this.rightDragStart) {
        const { sq: fromSq, color } = this.rightDragStart;
        this.rightDragStart = null;
        const elem = document.elementFromPoint(ev.clientX, ev.clientY);
        const sqEl = elem?.closest?.('.square');
        const targetSq = sqEl && sqEl.dataset.sq !== undefined ? Number(sqEl.dataset.sq) : null;
        if (targetSq === fromSq) {
          if (this.userHighlights.get(fromSq) === color) this.userHighlights.delete(fromSq);
          else this.userHighlights.set(fromSq, color);
          this.render();
        } else if (targetSq !== null) {
          const idx = this.userArrows.findIndex((a) => a.from === fromSq && a.to === targetSq && a.color === color);
          if (idx >= 0) this.userArrows.splice(idx, 1);
          else this.userArrows.push({ from: fromSq, to: targetSq, color });
          this._renderCoachArrows();
        }
        return;
      }

      if (!this.dragState) return;
      const ds = this.dragState;
      this.dragState = null;

      if (ds.ghostEl) ds.ghostEl.remove();
      this.gridEl.querySelectorAll('.dragging-source').forEach((el) => el.classList.remove('dragging-source'));
      this.gridEl.querySelectorAll('.square.drag-over').forEach((el) => el.classList.remove('drag-over'));

      if (!ds.moved) {
        // Was a quick tap/click on own piece — keep selected!
        return;
      }

      const elem = document.elementFromPoint(ev.clientX, ev.clientY);
      const sqEl = elem?.closest?.('.square');
      const targetSq = sqEl && sqEl.dataset.sq !== undefined ? Number(sqEl.dataset.sq) : null;

      if (targetSq !== null && targetSq !== ds.fromSq) {
        this._handleSquareClick(targetSq);
      } else {
        this.previewMove = null;
        this.render();
      }
    });
  }

  _syncVictimClasses() {
    const victims = new Set(this.previewMove?.captures || []);
    for (const el of this.squareEls) {
      const sq = Number(el.dataset.sq);
      el.classList.toggle('path-capture-victim', victims.has(sq));
    }
  }

  render() {
    this._syncAutoMandatoryGlow();
    const board = this.state?.board || createInitialBoard();
    const lastMove = this.state?.lastMove || null;
    const animMove = this.pendingMoveAnim;
    this.pendingMoveAnim = null;

    const matching = this._getMatchingMoves();
    const stepIdx = this.partialPath.length;
    const nextStepSet = new Set();
    const finalTargetMap = new Map();

    for (const m of matching) {
      if (m.path && m.path.length > stepIdx) {
        nextStepSet.add(m.path[stepIdx]);
      }
      finalTargetMap.set(m.to, m);
    }

    const visitedSet = new Set(this.partialPath.slice(1));
    const animCaptures = new Set(animMove?.captures || []);
    const previewVictims = new Set(this.previewMove?.captures || []);

    let idx = 0;
    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const sq = this._visualToLogical(vr, vc);
        const { row, col } = sqToRowCol(sq);
        const isDark = (row + col) % 2 === 1;
        const sqEl = this.squareEls[idx++];

        sqEl.dataset.sq = String(sq);
        sqEl.className = `square ${isDark ? 'dark' : 'light'}`;

        if (this.selectedFrom === sq) sqEl.classList.add('selected');
        if (visitedSet.has(sq)) sqEl.classList.add('chain-visited');
        if (this.mandatorySquares.has(sq)) sqEl.classList.add('mandatory-source');
        if (this.userHighlights.has(sq)) {
          const hlColor = this.userHighlights.get(sq);
          if (hlColor === '#22c55e') sqEl.classList.add('user-hl-green');
          else if (hlColor === '#ef4444') sqEl.classList.add('user-hl-red');
          else sqEl.classList.add('user-hl-cyan');
        }

        if (lastMove) {
          if (lastMove.from === sq) sqEl.classList.add('last-move-from');
          if (lastMove.to === sq) sqEl.classList.add('last-move-to');
        }

        if (finalTargetMap.has(sq)) {
          sqEl.classList.add('legal-target');
          const m = finalTargetMap.get(sq);
          if (m.captures?.length > 0) sqEl.classList.add('capture-target');
        } else if (nextStepSet.has(sq)) {
          sqEl.classList.add('legal-step');
        }

        if (previewVictims.has(sq)) {
          sqEl.classList.add('path-capture-victim');
        }

        sqEl.innerHTML = '';

        // Coordinates on outer edges
        if (vc === 0) {
          const rankSpan = document.createElement('span');
          rankSpan.className = 'coord-rank';
          rankSpan.textContent = String(8 - row);
          sqEl.appendChild(rankSpan);
        }
        if (vr === 7) {
          const fileSpan = document.createElement('span');
          fileSpan.className = 'coord-file';
          fileSpan.textContent = FILES[col];
          sqEl.appendChild(fileSpan);
        }

        if (animCaptures.has(sq)) {
          const fx = document.createElement('div');
          fx.className = 'capture-ring-fx';
          sqEl.appendChild(fx);
        }

        const piece = board[sq];
        if (piece) {
          const pieceEl = document.createElement('div');
          const isCrownAnim = Boolean(animMove && animMove.to === sq && animMove.promoted);
          const isHopAnim = Boolean(animMove && animMove.to === sq);
          pieceEl.className = `checker-piece ${isKingPiece(piece) ? 'is-king' : ''} ${
            isHopAnim ? 'anim-piece-hop' : ''
          }`;
          pieceEl.innerHTML = getCheckersPieceSvg(piece, isCrownAnim);
          sqEl.appendChild(pieceEl);
        }
      }
    }

    this._renderPathOverlay();
    this._renderCoachArrows();
  }

  _renderPathOverlay() {
    this.pathSvg.innerHTML = '';
    const move = this.previewMove;
    const path = move?.path && move.path.length >= 2
      ? move.path
      : this.partialPath.length >= 2
        ? this.partialPath
        : null;

    if (!path || path.length < 2) return;

    const points = path.map((sq) => this._logicalToCenter(sq));
    const polyPts = points.map((p) => `${p.x},${p.y}`).join(' ');

    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    poly.setAttribute('points', polyPts);
    poly.setAttribute('fill', 'none');
    poly.setAttribute('stroke', move?.captures?.length ? '#e5b85c' : '#f43f5e');
    poly.setAttribute('stroke-width', '9');
    poly.setAttribute('stroke-linecap', 'round');
    poly.setAttribute('stroke-linejoin', 'round');
    poly.setAttribute('stroke-dasharray', '14 10');
    poly.setAttribute('opacity', '0.9');
    this.pathSvg.appendChild(poly);

    // Numbered jump markers along multi-capture path
    for (let i = 1; i < points.length; i++) {
      const pt = points[i];
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', String(pt.x));
      circle.setAttribute('cy', String(pt.y));
      circle.setAttribute('r', i === points.length - 1 ? '16' : '13');
      circle.setAttribute('fill', i === points.length - 1 ? '#22c55e' : '#f5c451');
      circle.setAttribute('stroke', '#070a12');
      circle.setAttribute('stroke-width', '3');
      this.pathSvg.appendChild(circle);

      if (points.length > 2) {
        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('x', String(pt.x));
        txt.setAttribute('y', String(pt.y + 5));
        txt.setAttribute('text-anchor', 'middle');
        txt.setAttribute('fill', '#070a12');
        txt.setAttribute('font-size', '14');
        txt.setAttribute('font-weight', '900');
        txt.textContent = String(i);
        this.pathSvg.appendChild(txt);
      }
    }

    // Red X markers on captured victims
    if (Array.isArray(move?.captures)) {
      for (const capSq of move.captures) {
        const c = this._logicalToCenter(capSq);
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l1.setAttribute('x1', String(c.x - 16));
        l1.setAttribute('y1', String(c.y - 16));
        l1.setAttribute('x2', String(c.x + 16));
        l1.setAttribute('y2', String(c.y + 16));
        l1.setAttribute('stroke', '#ef4444');
        l1.setAttribute('stroke-width', '7');
        l1.setAttribute('stroke-linecap', 'round');

        const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l2.setAttribute('x1', String(c.x + 16));
        l2.setAttribute('y1', String(c.y - 16));
        l2.setAttribute('x2', String(c.x - 16));
        l2.setAttribute('y2', String(c.y + 16));
        l2.setAttribute('stroke', '#ef4444');
        l2.setAttribute('stroke-width', '7');
        l2.setAttribute('stroke-linecap', 'round');

        g.appendChild(l1);
        g.appendChild(l2);
        this.pathSvg.appendChild(g);
      }
    }
  }

  _renderCoachArrows() {
    this.coachSvg.innerHTML = '';
    const allArrows = [...this.coachArrows, ...this.userArrows];
    if (!allArrows.length) return;

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    allArrows.forEach((arrow, idx) => {
      const color = arrow.color || (arrow.kind === 'THREAT' ? '#ef4444' : '#22c55e');
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', `coach-head-${idx}`);
      marker.setAttribute('markerWidth', '4.2');
      marker.setAttribute('markerHeight', '4.2');
      marker.setAttribute('refX', '2.5');
      marker.setAttribute('refY', '2');
      marker.setAttribute('orient', 'auto');

      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', '0 0, 4 2, 0 4');
      poly.setAttribute('fill', color);
      marker.appendChild(poly);
      defs.appendChild(marker);
    });
    this.coachSvg.appendChild(defs);

    allArrows.forEach((arrow, idx) => {
      if (arrow.from === undefined || arrow.to === undefined) return;
      const p1 = this._logicalToCenter(arrow.from);
      const p2 = this._logicalToCenter(arrow.to);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) return;

      const trimEnd = 22;
      const ex = p2.x - (dx / len) * trimEnd;
      const ey = p2.y - (dy / len) * trimEnd;
      const color = arrow.color || (arrow.kind === 'THREAT' ? '#ef4444' : '#22c55e');

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(p1.x));
      line.setAttribute('y1', String(p1.y));
      line.setAttribute('x2', String(ex));
      line.setAttribute('y2', String(ey));
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', '13');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('opacity', '0.84');
      line.setAttribute('marker-end', `url(#coach-head-${idx})`);
      this.coachSvg.appendChild(line);
    });
  }
}
