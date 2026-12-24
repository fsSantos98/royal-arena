/**
 * Royal Chess Arena — Interactive 60fps Chessboard, Vector SVG Pieces & Coach Arrows
 */

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

/**
 * Crisp Staunton-style SVG vector pieces with high contrast for dark & light squares.
 */
export function getPieceSvg(code) {
  if (!code) return '';
  const isWhite = code[0] === 'w';
  const type = code[1].toUpperCase();

  const fill = isWhite ? '#f8fafc' : '#111827';
  const stroke = isWhite ? '#0f172a' : '#e2e8f0';
  const detail = isWhite ? '#334155' : '#94a3b8';
  const sw = '1.8';

  const paths = {
    P: `<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`,
    R: `<g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/>
          <path d="M34 14l-3 3H14l-3-3"/>
          <path d="M31 17v12.5H14V17"/>
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
          <path d="M11 14h23" fill="none" stroke="${detail}"/>
        </g>`,
    N: `<g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"/>
          <path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10"/>
          <circle cx="15" cy="15.5" r="1.2" fill="${detail}" stroke="none"/>
          <path d="M 9.5,25.5 A 0.5,0.5 0 1,1 8.5,25.5 A 0.5,0.5 0 1,1 9.5,25.5 z" fill="${detail}" stroke="none"/>
        </g>`,
    B: `<g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
          <circle cx="22.5" cy="8" r="2.5"/>
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke="${detail}"/>
        </g>`,
    Q: `<g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="6" cy="12" r="2.3"/>
          <circle cx="14" cy="9" r="2.3"/>
          <circle cx="22.5" cy="8" r="2.3"/>
          <circle cx="31" cy="9" r="2.3"/>
          <circle cx="39" cy="12" r="2.3"/>
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/>
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${detail}"/>
        </g>`,
    K: `<g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22.5 11.63V6M20 8h5" fill="none" stroke="${stroke}" stroke-width="2.2"/>
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/>
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/>
          <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke="${detail}"/>
        </g>`,
  };

  return `<svg viewBox="0 0 45 45" width="100%" height="100%" aria-hidden="true">${paths[type] || ''}</svg>`;
}

export function parseFenBoard(fen) {
  const board = {};
  if (!fen) return board;
  const placement = fen.split(' ')[0];
  const rows = placement.split('/');
  for (let r = 0; r < 8; r++) {
    const rowStr = rows[r] || '';
    let f = 0;
    for (const ch of rowStr) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
      } else {
        const sq = `${FILES[f]}${RANKS[r]}`;
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        board[sq] = `${color}${ch.toUpperCase()}`;
        f++;
      }
    }
  }
  return board;
}

export class ChessBoardView {
  constructor(containerEl, { onMoveAttempt } = {}) {
    this.container = containerEl;
    this.onMoveAttempt = onMoveAttempt || (() => {});
    this.flipped = false;
    this.interactive = true;
    this.selectedSquare = null;
    this.legalMoves = {};
    this.lastMove = null;
    this.inCheck = false;
    this.checkedKingSquare = null;
    this.boardMap = {};
    this.arrows = [];
    this.userArrows = [];
    this.userHighlights = new Map();
    this.rightDragStart = null;
    this.dragState = null;

    this._buildDom();
    this._bindEvents();
  }

  _buildDom() {
    this.container.innerHTML = '';
    this.gridEl = document.createElement('div');
    this.gridEl.className = 'chess-grid';

    this.svgArrows = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgArrows.setAttribute('viewBox', '0 0 800 800');
    this.svgArrows.setAttribute('class', 'board-arrows-svg');

    this.container.appendChild(this.gridEl);
    this.container.appendChild(this.svgArrows);

    this.squareEls = {};
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = `${FILES[f]}${RANKS[r]}`;
        const el = document.createElement('div');
        el.dataset.square = sq;
        this.squareEls[sq] = el;
      }
    }
    this._renderGridOrder();
  }

  _renderGridOrder() {
    this.gridEl.innerHTML = '';
    const ranksOrder = this.flipped ? [...RANKS].reverse() : RANKS;
    const filesOrder = this.flipped ? [...FILES].reverse() : FILES;

    ranksOrder.forEach((rank, rIdx) => {
      filesOrder.forEach((file, fIdx) => {
        const sq = `${file}${rank}`;
        const el = this.squareEls[sq];
        const fileIdx = FILES.indexOf(file);
        const rankNum = Number(rank);
        const isLight = (fileIdx + rankNum) % 2 === 1;

        el.className = `square ${isLight ? 'light' : 'dark'}`;
        el.dataset.showRank = fIdx === 0 ? rank : '';
        el.dataset.showFile = rIdx === 7 ? file : '';
        this.gridEl.appendChild(el);
      });
    });
  }

  setFlipped(flipped) {
    this.flipped = Boolean(flipped);
    this._renderGridOrder();
    this._refreshSquares();
    this._renderArrows();
  }

  flip() {
    this.setFlipped(!this.flipped);
    return this.flipped;
  }

  setInteractive(enabled) {
    this.interactive = Boolean(enabled);
    if (!this.interactive) {
      this.selectedSquare = null;
      this._refreshSquares();
    }
  }

  setState({ fen, legalMoves = {}, lastMove = null, inCheck = false, checkedKingSquare = null, arrows = null }) {
    this.boardMap = parseFenBoard(fen);
    this.legalMoves = legalMoves || {};
    this.lastMove = lastMove;
    this.inCheck = Boolean(inCheck);
    this.checkedKingSquare = checkedKingSquare;
    if (arrows !== null) {
      this.arrows = arrows;
    }

    if (this.selectedSquare && !this.legalMoves[this.selectedSquare]) {
      this.selectedSquare = null;
    }

    this._refreshSquares();
    this._renderArrows();
  }

  setArrows(arrows = []) {
    this.arrows = Array.isArray(arrows) ? arrows : [];
    this._renderArrows();
  }

  clearAnnotations() {
    this.userArrows = [];
    this.userHighlights.clear();
    this._refreshSquares();
    this._renderArrows();
  }

  _getLegalTargetsFor(sq) {
    const moves = this.legalMoves[sq];
    if (!Array.isArray(moves)) return new Map();
    const map = new Map();
    for (const m of moves) {
      map.set(m.to, m);
    }
    return map;
  }

  _refreshSquares() {
    const legalTargets = this.selectedSquare ? this._getLegalTargetsFor(this.selectedSquare) : new Map();

    for (const sq of Object.keys(this.squareEls)) {
      const el = this.squareEls[sq];
      const fileIdx = FILES.indexOf(sq[0]);
      const rankNum = Number(sq[1]);
      const isLight = (fileIdx + rankNum) % 2 === 1;

      const classes = ['square', isLight ? 'light' : 'dark'];
      if (this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) {
        classes.push('last-move');
      }
      if (this.selectedSquare === sq) {
        classes.push('selected');
      }
      if (this.inCheck && this.checkedKingSquare === sq) {
        classes.push('in-check');
      }
      if (this.userHighlights.has(sq)) {
        classes.push(`user-hl-${this.userHighlights.get(sq)}`);
      }
      if (legalTargets.has(sq)) {
        const hasPiece = Boolean(this.boardMap[sq]) || String(legalTargets.get(sq).flags || '').includes('en_passant');
        classes.push(hasPiece ? 'legal-capture' : 'legal-quiet');
      }

      el.className = classes.join(' ');
      el.innerHTML = '';

      if (el.dataset.showRank) {
        const rSpan = document.createElement('span');
        rSpan.className = 'coord-rank';
        rSpan.textContent = el.dataset.showRank;
        el.appendChild(rSpan);
      }
      if (el.dataset.showFile) {
        const fSpan = document.createElement('span');
        fSpan.className = 'coord-file';
        fSpan.textContent = el.dataset.showFile;
        el.appendChild(fSpan);
      }

      const pieceCode = this.boardMap[sq];
      if (pieceCode) {
        const wrap = document.createElement('div');
        wrap.className = 'piece-svg-wrap';
        wrap.innerHTML = getPieceSvg(pieceCode);
        el.appendChild(wrap);
      }
    }
  }

  _squareCenter(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = RANKS.indexOf(sq[1]);
    const col = this.flipped ? 7 - f : f;
    const row = this.flipped ? 7 - r : r;
    return {
      x: col * 100 + 50,
      y: row * 100 + 50,
    };
  }

  _renderArrows() {
    const colorMap = {
      green: '#10b981',
      cyan: '#00f0ff',
      amber: '#f5b942',
      red: '#ef4444',
    };

    const defs = Object.entries(colorMap)
      .map(
        ([name, hex]) => `
        <marker id="arrowhead-${name}" markerWidth="4.2" markerHeight="4.2" refX="2.8" refY="2.1" orient="auto">
          <polygon points="0 0, 4.2 2.1, 0 4.2" fill="${hex}" />
        </marker>`
      )
      .join('');

    const combined = [...(this.arrows || []), ...(this.userArrows || [])];
    const lines = combined
      .filter((a) => a && a.from && a.to && a.from !== a.to)
      .map((a) => {
        const p1 = this._squareCenter(a.from);
        const p2 = this._squareCenter(a.to);
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy) || 1;
        const shrink = 18;
        const x2 = p2.x - (dx / len) * shrink;
        const y2 = p2.y - (dy / len) * shrink;
        const colorKey = colorMap[a.color] ? a.color : 'cyan';
        const stroke = colorMap[colorKey];

        return `<line x1="${p1.x}" y1="${p1.y}" x2="${x2}" y2="${y2}"
          stroke="${stroke}" stroke-width="11" stroke-linecap="round"
          stroke-opacity="0.78" marker-end="url(#arrowhead-${colorKey})" />`;
      })
      .join('');

    this.svgArrows.innerHTML = `<defs>${defs}</defs>${lines}`;
  }

  _squareFromClientPoint(clientX, clientY) {
    const rect = this.gridEl.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;

    const file = this.flipped ? FILES[7 - col] : FILES[col];
    const rank = this.flipped ? RANKS[7 - row] : RANKS[row];
    return `${file}${rank}`;
  }

  _tryMove(from, to) {
    const targets = this._getLegalTargetsFor(from);
    const moveMeta = targets.get(to);
    if (!moveMeta) return false;
    const isPromotion = Array.isArray(moveMeta.promotion) && moveMeta.promotion.length > 0;
    this.selectedSquare = null;
    this.userArrows = [];
    this.userHighlights.clear();
    this._refreshSquares();
    this._renderArrows();
    this.onMoveAttempt({ from, to, isPromotion, moveMeta });
    return true;
  }

  _pickAnnotationColor(ev) {
    if (ev.shiftKey) return 'green';
    if (ev.altKey) return 'red';
    return 'cyan';
  }

  _bindEvents() {
    this.gridEl.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
    });

    this.gridEl.addEventListener('pointerdown', (ev) => {
      const sq = this._squareFromClientPoint(ev.clientX, ev.clientY);
      if (!sq) return;

      // Right-click starts manual study arrow or square highlight
      if (ev.button === 2) {
        ev.preventDefault();
        this.rightDragStart = { sq, color: this._pickAnnotationColor(ev) };
        return;
      }

      if (!this.interactive) return;

      // Left-click clears manual study drawings if clicking empty/unowned square
      const hasAnyAnnotation = this.userArrows.length > 0 || this.userHighlights.size > 0;

      // If a square was already selected and user clicks a legal destination
      if (this.selectedSquare && this.selectedSquare !== sq) {
        if (this._tryMove(this.selectedSquare, sq)) {
          return;
        }
      }

      const pieceCode = this.boardMap[sq];
      const hasLegalMoves = Array.isArray(this.legalMoves[sq]) && this.legalMoves[sq].length > 0;

      if (!pieceCode || !hasLegalMoves) {
        this.selectedSquare = null;
        if (hasAnyAnnotation) {
          this.userArrows = [];
          this.userHighlights.clear();
          this._renderArrows();
        }
        this._refreshSquares();
        return;
      }

      this.selectedSquare = sq;
      this._refreshSquares();

      // Start drag ghost
      const sqRect = this.squareEls[sq].getBoundingClientRect();
      const ghost = document.createElement('div');
      ghost.className = 'piece-dragging-ghost';
      ghost.style.width = `${sqRect.width * 0.95}px`;
      ghost.style.height = `${sqRect.height * 0.95}px`;
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
      ghost.innerHTML = getPieceSvg(pieceCode);
      document.body.appendChild(ghost);

      const pieceWrap = this.squareEls[sq].querySelector('.piece-svg-wrap');
      if (pieceWrap) pieceWrap.style.opacity = '0.25';

      this.dragState = {
        from: sq,
        ghost,
        startX: ev.clientX,
        startY: ev.clientY,
        moved: false,
      };
    });

    window.addEventListener('pointermove', (ev) => {
      if (!this.dragState) return;
      const dx = ev.clientX - this.dragState.startX;
      const dy = ev.clientY - this.dragState.startY;
      if (Math.hypot(dx, dy) > 4) {
        this.dragState.moved = true;
      }
      this.dragState.ghost.style.left = `${ev.clientX}px`;
      this.dragState.ghost.style.top = `${ev.clientY}px`;
    });

    window.addEventListener('pointerup', (ev) => {
      if (this.rightDragStart) {
        const { sq: fromSq, color } = this.rightDragStart;
        this.rightDragStart = null;
        const targetSq = this._squareFromClientPoint(ev.clientX, ev.clientY);
        if (targetSq === fromSq) {
          if (this.userHighlights.get(fromSq) === color) {
            this.userHighlights.delete(fromSq);
          } else {
            this.userHighlights.set(fromSq, color);
          }
          this._refreshSquares();
        } else if (targetSq) {
          const existingIdx = this.userArrows.findIndex(
            (a) => a.from === fromSq && a.to === targetSq && a.color === color
          );
          if (existingIdx >= 0) {
            this.userArrows.splice(existingIdx, 1);
          } else {
            this.userArrows.push({ from: fromSq, to: targetSq, color });
          }
          this._renderArrows();
        }
        return;
      }

      if (!this.dragState) return;
      const { from, ghost, moved } = this.dragState;
      ghost.remove();
      this.dragState = null;

      const pieceWrap = this.squareEls[from]?.querySelector('.piece-svg-wrap');
      if (pieceWrap) pieceWrap.style.opacity = '1';

      if (!moved) return; // Keep square selected for click-to-move

      const targetSq = this._squareFromClientPoint(ev.clientX, ev.clientY);
      if (targetSq && targetSq !== from) {
        this._tryMove(from, targetSq);
      }
    });
  }
}
