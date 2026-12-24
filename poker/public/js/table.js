import { sound } from './sound.js';
import { formatMoney } from './lobby.js';

const SUIT_SYMBOLS = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

const PROFILE_SHORT = {
  HUMAN: 'VOCÊ',
  GRANDMASTER_GTO: 'GTO',
  TAG: 'TAG',
  LAG: 'LAG',
  NIT: 'NIT',
  CALLING_STATION: 'STATION',
};

const AVATAR_SVG = {
  HUMAN: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3 6 6 1-4.5 4.2 1.1 6.3L12 16.5 6.4 19.5l1.1-6.3L3 9l6-1z"/></svg>`,
  GRANDMASTER_GTO: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L4 6v6c0 5.5 3.4 10.3 8 12 4.6-1.7 8-6.5 8-12V6l-8-4z"/><circle cx="12" cy="11" r="3"/></svg>`,
  TAG: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg>`,
  LAG: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`,
  NIT: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  CALLING_STATION: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="9" r="1"/></svg>`,
};

export function formatChips(amount, mode) {
  const num = Number(amount || 0);
  if (mode === 'TOURNAMENT') {
    return Math.round(num).toLocaleString('en-US');
  }
  return formatMoney(num);
}

export class TableRenderer {
  constructor() {
    this.prevCommunityCount = 0;
    this.prevSecondBoardCount = 0;
    this.prevPhase = null;
    this.prevHandNumber = null;
    this.revealedShowdownCards = new Set();
    this.handLogEntries = [];
    this.lastLoggedEventKey = null;
    this.displayInBB = false;
    this.sessionGrades = this._loadSessionGrades();
  }

  _loadSessionGrades() {
    const empty = { OPTIMAL: 0, ACCEPTABLE: 0, MISTAKE: 0, BLUNDER: 0 };
    try {
      const raw = sessionStorage.getItem('royal_gto_session_grades');
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      return {
        OPTIMAL: Number(parsed.OPTIMAL || 0),
        ACCEPTABLE: Number(parsed.ACCEPTABLE || 0),
        MISTAKE: Number(parsed.MISTAKE || 0),
        BLUNDER: Number(parsed.BLUNDER || 0),
      };
    } catch {
      return empty;
    }
  }

  _saveSessionGrades() {
    try {
      sessionStorage.setItem('royal_gto_session_grades', JSON.stringify(this.sessionGrades));
    } catch {
      // Ignore storage quota/privacy errors
    }
  }

  recordCoachFeedback(feedback) {
    const grade = feedback?.grade;
    if (!grade || !Object.prototype.hasOwnProperty.call(this.sessionGrades, grade)) return;
    this.sessionGrades[grade] += 1;
    this._saveSessionGrades();
    this._renderSessionGrades();
  }

  resetSessionGrades() {
    this.sessionGrades = { OPTIMAL: 0, ACCEPTABLE: 0, MISTAKE: 0, BLUNDER: 0 };
    this._saveSessionGrades();
    this._renderSessionGrades();
  }

  setDisplayInBB(enabled) {
    this.displayInBB = Boolean(enabled);
  }

  formatAmount(amount, state) {
    const num = Number(amount || 0);
    if (this.displayInBB && state && Number(state.bigBlind) > 0) {
      const bbVal = num / Number(state.bigBlind);
      return `${bbVal.toFixed(1)} BB`;
    }
    return formatChips(num, state?.mode);
  }

  resetHandTracking() {
    this.prevCommunityCount = 0;
    this.prevSecondBoardCount = 0;
    this.revealedShowdownCards.clear();
    this.handLogEntries = [];
    this.lastLoggedEventKey = null;
    this._renderHandLog();
  }

  render(state, { coachVisible, onAction, lanPlayerId = null }) {
    if (!state) return;

    if (state.handNumber !== this.prevHandNumber) {
      this.resetHandTracking();
      this.prevHandNumber = state.handNumber;
      sound.playDeal();
    }

    this._renderTopInfo(state, lanPlayerId);
    this._renderFeltInfo(state);
    this._renderPots(state);
    this._renderCommunityCards(state);
    this._renderSecondBoard(state);
    this._renderSeats(state, lanPlayerId);
    this._updateFeltSpotlight(state, lanPlayerId);
    this._renderResultBanner(state);
    this._recordLastEvent(state);
    this._renderCoachHud(state, coachVisible);
    this._renderControls(state, onAction, lanPlayerId);

    // Sound & chip flight on phase/event transitions
    if (state.phase !== this.prevPhase) {
      if (state.phase === 'SHOWDOWN' || state.phase === 'HAND_COMPLETE') {
        sound.playWin();
        this._animatePotToWinners(state);
      }
      this.prevPhase = state.phase;
    }
  }

  _renderTopInfo(state, lanPlayerId) {
    const pill = document.getElementById('session-pill');
    const modeLabel =
      state.mode === 'CASH'
        ? `Cash Game ${formatMoney(state.smallBlind)}/${formatMoney(state.bigBlind)}`
        : state.mode === 'TOURNAMENT'
          ? `Torneio ${state.tournament?.type === 'MTT_18' ? 'MTT 18' : 'SNG 6-Max'}`
          : state.mode === 'SPOT_TRAINER'
            ? `Spot: ${state.spotId || 'GTO'}`
            : state.mode === 'ALL_IN_OR_FOLD'
              ? '🔥 All-In or Fold Turbo'
              : state.mode === 'BOSS_RUSH'
                ? `👑 Boss Rush (${state.bossRush?.stage || 1}/5)`
                : 'Treino GTO';

    pill.textContent = `${modeLabel} • Mão #${state.handNumber || 1}`;

    const tBanner = document.getElementById('tournament-banner');
    if (state.mode === 'TOURNAMENT' && state.tournament) {
      const t = state.tournament;
      tBanner.hidden = false;
      const anteTxt = state.ante > 0 ? ` (Ante ${state.ante})` : '';
      document.getElementById('t-level').textContent =
        `Nível ${t.level} (${state.smallBlind}/${state.bigBlind}${anteTxt})`;
      const handsLeft = Math.max(0, (t.handsPerLevel || 8) - (t.handsInLevel || 0));
      const secsLeft = t.blindTimerSeconds ?? t.secondsRemainingInLevel ?? 0;
      document.getElementById('t-next').textContent =
        `Próx: ${handsLeft}m / ${secsLeft}s`;
      document.getElementById('t-players').textContent =
        `${t.playersRemaining}/${t.totalEntrants} vivos`;
      document.getElementById('t-prize').textContent =
        `Prêmio: ${formatMoney(t.prizePool)}`;

      const bubbleEl = document.getElementById('t-bubble-badge');
      const ftEl = document.getElementById('t-ft-badge');
      if (bubbleEl) bubbleEl.hidden = !t.isBubble;
      if (ftEl) ftEl.hidden = !t.isFinalTable;
    } else {
      tBanner.hidden = true;
    }

    const bossBanner = document.getElementById('boss-rush-banner');
    if (bossBanner) {
      if (state.mode === 'BOSS_RUSH' && state.bossRush) {
        bossBanner.hidden = false;
        const bText = document.getElementById('boss-stage-text');
        if (bText) {
          bText.textContent = state.bossRush.defeatedAll
            ? '🏆 Torre dos Mestres Conquistada!'
            : `Boss ${state.bossRush.stage}/${state.bossRush.totalStages}: ${state.bossRush.bossName}`;
        }
      } else {
        bossBanner.hidden = true;
      }
    }

    // Run It Twice toggle button (Cash Game local)
    const ritBtn = document.getElementById('btn-rit-toggle');
    if (ritBtn) {
      ritBtn.hidden = !(state.mode === 'CASH' && !lanPlayerId);
      ritBtn.classList.toggle('active', Boolean(state.runItTwice));
    }

    // Rebuy button visibility (Cash Game between hands)
    const rebuyBtn = document.getElementById('btn-rebuy-open');
    const isBetweenHands = state.phase === 'SHOWDOWN' || state.phase === 'HAND_COMPLETE' || state.phase === 'WAITING';
    rebuyBtn.hidden = !(state.mode === 'CASH' && !lanPlayerId && isBetweenHands);
  }

  _renderFeltInfo(state) {
    const pokerTable = document.getElementById('poker-table');
    pokerTable.dataset.size =
      state.tableSize === 'HEADS_UP'
        ? 'HEADS_UP'
        : state.tableSize === '4MAX'
          ? '4MAX'
          : '6MAX';

    const blindsEl = document.getElementById('felt-blinds');
    const sb = formatChips(state.smallBlind, state.mode);
    const bb = formatChips(state.bigBlind, state.mode);
    const ante = state.ante > 0 ? ` • Ante ${formatChips(state.ante, state.mode)}` : '';
    blindsEl.textContent = `Blinds ${sb} / ${bb}${ante}`;

    const ritBadge = document.getElementById('felt-rit-badge');
    if (ritBadge) {
      ritBadge.hidden = !state.runItTwice;
    }
  }

  _renderPots(state) {
    const potEl = document.getElementById('total-pot-value');
    const nextText = this.formatAmount(state.totalPot, state);
    if (potEl.textContent && potEl.textContent !== nextText && Number(state.totalPot) > 0) {
      const badge = potEl.closest('.main-pot-badge');
      if (badge) {
        badge.classList.remove('pot-pulsing');
        void badge.offsetWidth;
        badge.classList.add('pot-pulsing');
      }
    }
    potEl.textContent = nextText;

    const sidePotsRow = document.getElementById('side-pots-row');
    const pots = state.pots || [];
    if (pots.length <= 1) {
      sidePotsRow.innerHTML = '';
      return;
    }

    sidePotsRow.innerHTML = pots
      .map((p, idx) => {
        const label = idx === 0 ? 'Main' : `Side ${idx}`;
        return `<span class="side-pot-pill">${label}: ${this.formatAmount(p.amount, state)}</span>`;
      })
      .join('');
  }

  _renderCommunityCards(state) {
    const container = document.getElementById('community-cards');
    const slots = container.querySelectorAll('.card-slot');
    const baseCards = state.communityCards || [];
    const rabbitRevealed = state.rabbitHunt?.revealedCards || [];
    const cards = [...baseCards, ...rabbitRevealed];
    const winningCardsSet = this._getWinningCardsSet(state);

    slots.forEach((slot, idx) => {
      const cardCode = cards[idx];
      if (!cardCode) {
        slot.className = 'card-slot';
        slot.innerHTML = '';
        delete slot.dataset.card;
        return;
      }

      const isRabbit = idx >= baseCards.length;
      const isNew = idx >= this.prevCommunityCount;
      const isWinnerCard = !isRabbit && winningCardsSet.has(cardCode);
      const existingCode = slot.dataset.card;

      if (existingCode !== cardCode) {
        slot.dataset.card = cardCode;
        slot.className = `card-slot has-card ${isRabbit ? 'is-rabbit-card' : ''}`;
        slot.innerHTML = this._buildCardHtml(cardCode, {
          flipAnim: isNew,
          isWinner: isWinnerCard,
          isRabbit,
        });
        if (isNew) {
          const delayMs = Math.max(0, idx - this.prevCommunityCount) * 110;
          const cardEl = slot.querySelector('.poker-card');
          if (cardEl && delayMs > 0) {
            cardEl.style.animationDelay = `${delayMs}ms`;
          }
          setTimeout(() => sound.playFlip(), delayMs);
        }
      } else {
        const cardEl = slot.querySelector('.poker-card');
        if (cardEl) {
          cardEl.classList.toggle('winning-card', isWinnerCard);
        }
      }
    });

    if (cards.length === 0) {
      slots.forEach((slot) => delete slot.dataset.card);
    }

    this.prevCommunityCount = cards.length;
  }

  _renderSecondBoard(state) {
    const board2 = document.getElementById('community-cards-2');
    if (!board2) return;

    const secondCards = state.secondBoard;
    if (!Array.isArray(secondCards) || !secondCards.length) {
      board2.hidden = true;
      board2.querySelectorAll('.card-slot').forEach((slot) => {
        slot.className = 'card-slot';
        slot.innerHTML = '';
        delete slot.dataset.card;
      });
      this.prevSecondBoardCount = 0;
      return;
    }

    board2.hidden = false;
    const winningCardsSet = this._getWinningCardsSet(state);
    const slots = board2.querySelectorAll('.card-slot');
    slots.forEach((slot, idx) => {
      const code = secondCards[idx];
      if (!code) {
        slot.className = 'card-slot';
        slot.innerHTML = '';
        delete slot.dataset.card;
        return;
      }
      const isNew = idx >= this.prevSecondBoardCount;
      const isWinnerCard = winningCardsSet.has(code);
      if (slot.dataset.card !== code) {
        slot.dataset.card = code;
        slot.className = 'card-slot has-card';
        slot.innerHTML = this._buildCardHtml(code, {
          flipAnim: isNew,
          isWinner: isWinnerCard,
        });
        if (isNew) {
          const delayMs = Math.max(0, idx - this.prevSecondBoardCount) * 110;
          const cardEl = slot.querySelector('.poker-card');
          if (cardEl && delayMs > 0) {
            cardEl.style.animationDelay = `${delayMs}ms`;
          }
        }
      } else {
        const cardEl = slot.querySelector('.poker-card');
        if (cardEl) {
          cardEl.classList.toggle('winning-card', isWinnerCard);
        }
      }
    });
    this.prevSecondBoardCount = secondCards.length;
  }

  _updateFeltSpotlight(state) {
    const spot = document.getElementById('felt-spotlight');
    const felt = spot?.parentElement;
    if (!spot || !felt) return;

    const isEnded = ['SHOWDOWN', 'HAND_COMPLETE', 'TOURNAMENT_OVER', 'WAITING'].includes(state.phase);
    let targetSeat = null;

    if (!isEnded && state.activeSeat !== null && state.activeSeat !== undefined) {
      targetSeat = state.activeSeat;
    } else if (isEnded) {
      const winner = (state.players || []).find((p) => p.isWinner);
      if (winner) targetSeat = winner.seat;
    }

    if (targetSeat === null) {
      spot.style.setProperty('--spot-opacity', '0');
      return;
    }

    requestAnimationFrame(() => {
      const seatEl = document.querySelector(`.seat-node[data-seat="${targetSeat}"]`);
      if (!seatEl) {
        spot.style.setProperty('--spot-opacity', '0');
        return;
      }
      const feltRect = felt.getBoundingClientRect();
      const seatRect = seatEl.getBoundingClientRect();
      if (feltRect.width <= 0 || feltRect.height <= 0) return;

      const relX = ((seatRect.left + seatRect.width / 2 - feltRect.left) / feltRect.width) * 100;
      const relY = ((seatRect.top + seatRect.height / 2 - feltRect.top) / feltRect.height) * 100;
      const clampedX = Math.max(8, Math.min(92, relX));
      const clampedY = Math.max(8, Math.min(92, relY));

      spot.style.setProperty('--spot-x', `${clampedX.toFixed(1)}%`);
      spot.style.setProperty('--spot-y', `${clampedY.toFixed(1)}%`);
      spot.style.setProperty('--spot-opacity', '1');
    });
  }

  _renderSeats(state, lanPlayerId) {
    const layer = document.getElementById('seats-layer');
    const players = state.players || [];
    const humanPlayer = lanPlayerId
      ? players.find((p) => p.id === lanPlayerId)
      : players.find((p) => p.isHuman);
    const humanSeat = humanPlayer ? humanPlayer.seat : 0;
    const totalSeats = state.tableSize === 'HEADS_UP' ? 2 : state.tableSize === '4MAX' ? 4 : 6;
    const winningCardsSet = this._getWinningCardsSet(state);

    const maxRefStack = Math.max(
      Number(state.bigBlind || 1) * 100,
      ...players.map((p) => Number(p.stack || 0) + Number(p.totalCommitted || 0)),
      1
    );

    const seatNodesHtml = players.map((player) => {
      const isSelf = lanPlayerId ? player.id === lanPlayerId : player.isHuman;
      const visualPos =
        totalSeats === 2
          ? isSelf
            ? 0
            : 1
          : totalSeats === 4
            ? (player.seat - humanSeat + 4) % 4
            : (player.seat - humanSeat + 6) % 6;

      const isActive = state.activeSeat === player.seat &&
        !['SHOWDOWN', 'HAND_COMPLETE', 'TOURNAMENT_OVER', 'WAITING'].includes(state.phase);
      const isFolded = player.status === 'FOLDED';
      const isEliminated = player.status === 'ELIMINATED';
      const isWinner = Boolean(player.isWinner);
      const isAllIn = Boolean(player.isAllIn || player.status === 'ALL_IN');

      const classes = ['seat-node', `seat-pos-${visualPos}`];
      if (isActive) classes.push('is-active');
      if (isFolded) classes.push('is-folded');
      if (isEliminated) classes.push('is-eliminated');
      if (isWinner) classes.push('is-winner');
      if (isAllIn) classes.push('is-allin-hot');

      // Badges (D, SB, BB)
      const badges = [];
      if (state.dealerSeat === player.seat) badges.push('<span class="pos-badge badge-d">D</span>');
      if (state.sbSeat === player.seat) badges.push('<span class="pos-badge badge-sb">SB</span>');
      if (state.bbSeat === player.seat) badges.push('<span class="pos-badge badge-bb">BB</span>');

      // Hole cards
      const holeCards = player.holeCards || [];
      const cardsHtml = holeCards
        .map((c) => {
          const isHidden = c === '??';
          const isWinCard = !isHidden && winningCardsSet.has(c);
          const showFlip =
            !isHidden &&
            !isSelf &&
            state.phase === 'SHOWDOWN' &&
            !this.revealedShowdownCards.has(`${player.seat}-${c}`);

          if (showFlip) {
            this.revealedShowdownCards.add(`${player.seat}-${c}`);
          }

          return `<div class="card-slot has-card">${this._buildCardHtml(c, {
            hidden: isHidden,
            flipAnim: showFlip,
            isWinner: isWinCard,
          })}</div>`;
        })
        .join('');

      // Action pill
      let actionPillHtml = '';
      if (isAllIn) {
        actionPillHtml = '<span class="seat-action-pill action-allin">🔥 HOT ALL-IN</span>';
      } else if (player.status === 'ELIMINATED') {
        actionPillHtml = '<span class="seat-action-pill">ELIMINADO</span>';
      } else if (player.lastAction) {
        const act = player.lastAction;
        const amtStr =
          player.lastActionAmount > 0 && ['BET', 'RAISE', 'CALL', 'ALL_IN'].includes(act)
            ? ` ${this.formatAmount(player.lastActionAmount, state)}`
            : '';
        const actCls = `action-${act.toLowerCase().replace('_', '')}`;
        actionPillHtml = `<span class="seat-action-pill ${actCls}">${act}${amtStr}</span>`;
      }

      // Current bet chip in front of seat
      const betChipHtml =
        player.currentBet > 0
          ? `<div class="seat-bet-chip"><span class="chip-dot"></span>${this.formatAmount(player.currentBet, state)}</div>`
          : '';

      // Showdown hand rank
      const handRankHtml =
        player.handRankName && (state.phase === 'SHOWDOWN' || isWinner)
          ? `<div class="seat-hand-rank">${player.handRankName}</div>`
          : '';

      const profileKey = isSelf ? 'HUMAN' : (player.profile || 'TAG');
      const profileTag = isSelf ? 'VOCÊ' : (PROFILE_SHORT[player.profile] || player.profile || 'PLAYER');
      const avatarSvg = AVATAR_SVG[profileKey] || AVATAR_SVG.TAG;

      // RPG HP Bar
      const hpPct = Math.max(0, Math.min(100, (Number(player.stack || 0) / maxRefStack) * 100));
      const hpClass = hpPct > 50 ? 'hp-high' : hpPct > 22 ? 'hp-mid' : 'hp-low';

      // HUD Stats Badges (VPIP / PFR / AF)
      const hud = player.hudStats;
      const hudHtml = hud && hud.handsPlayed > 0
        ? `<div class="seat-hud-badges">
             <span title="VPIP">V:${Math.round(hud.vpip || 0)}</span>
             <span title="PFR">P:${Math.round(hud.pfr || 0)}</span>
             <span title="Aggression Factor">AF:${Number(hud.af || 0).toFixed(1)}</span>
           </div>`
        : '';

      const botChatHtml =
        state.botChat && state.botChat.seat === player.seat && state.botChat.text
          ? `<div class="bot-speech-bubble mood-${state.botChat.mood || 'neutral'}">${String(state.botChat.text)
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')}</div>`
          : '';

      return `
        <div class="${classes.join(' ')}" data-seat="${player.seat}">
          ${botChatHtml}
          <div class="seat-cards">${cardsHtml}</div>
          <div class="seat-box">
            <div class="seat-badges">${badges.join('')}</div>
            <div class="seat-rpg-row">
              <div class="seat-avatar ring-${profileKey.toLowerCase()}">${avatarSvg}</div>
              <div class="seat-info-col">
                <div class="seat-header">
                  <span class="seat-name" title="${player.name}">${player.name}</span>
                  <span class="seat-profile">${profileTag}</span>
                </div>
                <div class="seat-stack">${this.formatAmount(player.stack, state)}</div>
              </div>
            </div>
            <div class="seat-hp-bar">
              <div class="seat-hp-fill ${hpClass}" style="width: ${hpPct.toFixed(1)}%"></div>
            </div>
            ${hudHtml}
            ${isActive ? '<div class="seat-timer-bar"><div class="seat-timer-fill is-running"></div></div>' : ''}
          </div>
          ${betChipHtml}
          ${actionPillHtml}
          ${handRankHtml}
        </div>
      `;
    });

    layer.innerHTML = seatNodesHtml.join('');
  }

  _buildCardHtml(code, { hidden = false, flipAnim = false, isWinner = false, isRabbit = false } = {}) {
    if (hidden || code === '??') {
      return `
        <div class="poker-card is-flipped ${flipAnim ? 'anim-deal' : ''}">
          <div class="card-face card-front"></div>
          <div class="card-face card-back"></div>
        </div>
      `;
    }

    const rawRank = code[0];
    const suit = code[1];
    const rank = rawRank === 'T' ? '10' : rawRank;
    const symbol = SUIT_SYMBOLS[suit] || '?';
    const suitClass = `suit-${suit}`;

    const cardClasses = ['poker-card'];
    if (flipAnim) cardClasses.push('anim-flip');
    if (isWinner) cardClasses.push('winning-card');
    if (isRabbit) cardClasses.push('rabbit-card');

    return `
      <div class="${cardClasses.join(' ')}">
        <div class="card-face card-front ${suitClass}">
          ${isRabbit ? '<span class="rabbit-tag">🐇</span>' : ''}
          <div class="card-corner">
            <span class="card-rank">${rank}</span>
            <span class="card-suit-sm">${symbol}</span>
          </div>
          <div class="card-center-suit">${symbol}</div>
        </div>
        <div class="card-face card-back"></div>
      </div>
    `;
  }

  _getWinningCardsSet(state) {
    const set = new Set();
    if (!state.winners || !state.winners.length) return set;
    state.winners.forEach((w) => {
      if (Array.isArray(w.bestFive)) {
        w.bestFive.forEach((c) => set.add(c));
      }
    });
    return set;
  }

  _renderResultBanner(state) {
    const banner = document.getElementById('table-result-banner');
    if (state.phase !== 'SHOWDOWN' && state.phase !== 'HAND_COMPLETE') {
      banner.hidden = true;
      return;
    }

    const winners = state.players.filter((p) => p.isWinner);
    if (!winners.length) {
      banner.hidden = true;
      return;
    }

    const names = winners
      .map((w) => (w.handRankName ? `${w.name} (${w.handRankName})` : w.name))
      .join(' & ');

    const ritTag = state.secondBoard ? ' ⚡ RUN IT TWICE' : '';
    banner.textContent = `🏆 COMBO VITÓRIA${ritTag}: ${names}`;
    banner.hidden = false;
  }

  _recordLastEvent(state) {
    const ev = state.lastEvent;
    if (!ev || ev.type !== 'PLAYER_ACTION') return;

    const simpleKey = `${state.handNumber}-${state.phase}-${ev.seat}-${ev.action}-${ev.amount}`;
    if (this.lastLoggedEventKey === simpleKey) return;
    this.lastLoggedEventKey = simpleKey;

    const player = state.players.find((p) => p.seat === ev.seat);
    const name = player ? player.name : `Assento ${ev.seat}`;
    const amt = ev.amount > 0 ? ` ${this.formatAmount(ev.amount, state)}` : '';
    const line = `[${state.phase}] ${name}: ${ev.action}${amt}`;

    this.handLogEntries.push(line);
    if (this.handLogEntries.length > 25) {
      this.handLogEntries.shift();
    }
    this._renderHandLog();

    if (ev.action === 'CHECK') sound.playCheck();
    else if (ev.action === 'FOLD') sound.playFold();
    else if (ev.action === 'ALL_IN') {
      sound.playAllIn();
      this._animateChipFromSeatToPot(ev.seat);
    } else if (['BET', 'RAISE', 'CALL'].includes(ev.action)) {
      sound.playChips();
      this._animateChipFromSeatToPot(ev.seat);
    }
  }

  _renderHandLog() {
    const list = document.getElementById('hand-log-list');
    list.innerHTML = this.handLogEntries
      .slice()
      .reverse()
      .map((item) => `<li>${item}</li>`)
      .join('');
  }

  _renderCoachHud(state, coachVisible) {
    const hud = document.getElementById('coach-hud');
    if (!state.coachEnabled || !coachVisible) {
      hud.hidden = true;
      return;
    }
    hud.hidden = false;

    const analysis = state.coachAnalysis;
    const liveEmpty = document.getElementById('coach-live-empty');
    const liveContent = document.getElementById('coach-live-content');

    if (analysis) {
      liveEmpty.hidden = true;
      liveContent.hidden = false;

      const eq = Number(analysis.equityPct || 0).toFixed(1);
      document.getElementById('coach-equity').textContent = `${eq}%`;
      document.getElementById('coach-equity-fill').style.width = `${Math.min(100, Math.max(0, Number(eq)))}%`;
      document.getElementById('coach-pot-odds').textContent = `${Number(analysis.potOddsPct || 0).toFixed(1)}%`;
      document.getElementById('coach-ev-call').textContent = this.formatAmount(analysis.evCall || 0, state);
      document.getElementById('coach-spr').textContent = Number(analysis.spr || 0).toFixed(1);

      const recSize = analysis.recommendedSize > 0
        ? ` ${this.formatAmount(analysis.recommendedSize, state)}`
        : '';
      document.getElementById('coach-rec-action').textContent = `${analysis.recommendedAction}${recSize}`;
      document.getElementById('coach-reasoning').textContent = analysis.reasoning || '';
    } else {
      liveEmpty.hidden = false;
      liveContent.hidden = true;
    }

    const fb = state.lastCoachFeedback;
    const fbEmpty = document.getElementById('coach-feedback-empty');
    const fbContent = document.getElementById('coach-feedback-content');

    if (fb) {
      fbEmpty.hidden = true;
      fbContent.hidden = false;

      const badge = document.getElementById('coach-grade-badge');
      badge.textContent = fb.grade;
      badge.className = `grade-badge grade-${fb.grade}`;

      const delta = Number(fb.evDelta || 0);
      document.getElementById('coach-ev-delta').textContent =
        `EV: ${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`;
      document.getElementById('coach-feedback-compare').textContent =
        `Sua jogada: ${fb.playerAction} • GTO: ${fb.recommendedAction}`;
      document.getElementById('coach-feedback-summary').textContent = fb.summary || '';
    } else {
      fbEmpty.hidden = false;
      fbContent.hidden = true;
    }

    this._renderSessionGrades();
  }

  _renderSessionGrades() {
    const g = this.sessionGrades;
    const total = g.OPTIMAL + g.ACCEPTABLE + g.MISTAKE + g.BLUNDER;
    const totalEl = document.getElementById('coach-session-total');
    if (totalEl) totalEl.textContent = `${total} dec.`;

    const keys = [
      ['OPTIMAL', 'optimal'],
      ['ACCEPTABLE', 'acceptable'],
      ['MISTAKE', 'mistake'],
      ['BLUNDER', 'blunder'],
    ];

    for (const [k, slug] of keys) {
      const pct = total > 0 ? Math.round((g[k] / total) * 100) : 0;
      const bar = document.getElementById(`cg-bar-${slug}`);
      const txt = document.getElementById(`cg-pct-${slug}`);
      if (bar) bar.style.width = `${pct}%`;
      if (txt) txt.textContent = total > 0 ? `${pct}%` : '0%';
    }
  }

  _renderControls(state, onAction, lanPlayerId) {
    const actionPanel = document.getElementById('action-panel');
    const nextHandPanel = document.getElementById('next-hand-panel');
    const thinkingBar = document.getElementById('ai-thinking-bar');
    const rabbitBtn = document.getElementById('btn-rabbit-hunt');

    const human = lanPlayerId
      ? (state.players || []).find((p) => p.id === lanPlayerId)
      : (state.players || []).find((p) => p.isHuman);

    const isHumanTurn =
      human &&
      state.activeSeat === human.seat &&
      !state.pendingAiTurn &&
      !state.pendingStreetAdvance &&
      ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(state.phase);

    const isHandEnded = state.phase === 'SHOWDOWN' || state.phase === 'HAND_COMPLETE';

    if (isHandEnded) {
      actionPanel.hidden = true;
      thinkingBar.hidden = true;
      nextHandPanel.hidden = false;

      if (rabbitBtn) {
        const canRabbit = Boolean(state.rabbitHunt?.available) && !(state.rabbitHunt?.revealedCards?.length > 0);
        rabbitBtn.hidden = !canRabbit;
      }

      const winners = state.players.filter((p) => p.isWinner);
      let summary = winners.length
        ? `Vencedor: ${winners.map((w) => w.name).join(', ')}`
        : 'Mão finalizada.';
      const nextBtn = document.getElementById('btn-next-hand');
      if (state.mode === 'BOSS_RUSH' && state.bossRush?.defeatedAll) {
        summary = '👑 Vitória Épica! Você derrotou todos os 5 Mestres da Torre!';
        if (nextBtn) nextBtn.hidden = true;
      } else {
        if (nextBtn) nextBtn.hidden = false;
      }
      document.getElementById('next-hand-summary').textContent = summary;
      return;
    }

    nextHandPanel.hidden = true;
    if (rabbitBtn) rabbitBtn.hidden = true;

    if (!isHumanTurn) {
      actionPanel.hidden = true;
      thinkingBar.hidden = state.phase === 'TOURNAMENT_OVER';
      const activePlayer = (state.players || []).find((p) => p.seat === state.activeSeat);
      document.getElementById('ai-thinking-text').textContent = activePlayer
        ? `${activePlayer.name} está pensando...`
        : 'Avançando rodada...';
      return;
    }

    // Human turn!
    thinkingBar.hidden = true;
    actionPanel.hidden = false;
    sound.playTurn();

    const va = state.validActions || {};
    const foldBtn = document.getElementById('btn-fold');
    const checkCallBtn = document.getElementById('btn-check-call');
    const checkCallLabel = document.getElementById('btn-check-call-label');
    const betRaiseBtn = document.getElementById('btn-bet-raise');
    const betRaiseLabel = document.getElementById('btn-bet-raise-label');
    const sizingBar = document.getElementById('bet-sizing-bar');

    foldBtn.disabled = !va.canFold;
    foldBtn.onclick = () => onAction('FOLD');

    if (va.canCheck) {
      checkCallBtn.disabled = false;
      checkCallLabel.textContent = 'Check';
      checkCallBtn.onclick = () => onAction('CHECK');
    } else if (va.canCall) {
      checkCallBtn.disabled = false;
      checkCallLabel.textContent =
        state.mode === 'ALL_IN_OR_FOLD'
          ? `🔥 CALL ALL-IN ${this.formatAmount(va.callAmount, state)}`
          : `Call ${this.formatAmount(va.callAmount, state)}`;
      checkCallBtn.onclick = () => onAction('CALL');
    } else {
      checkCallBtn.disabled = true;
      checkCallLabel.textContent = 'Call';
    }

    const canBetOrRaise = Boolean(va.canBet || va.canRaise);
    sizingBar.hidden = !canBetOrRaise || state.mode === 'ALL_IN_OR_FOLD';
    betRaiseBtn.disabled = !canBetOrRaise;

    if (canBetOrRaise && state.mode === 'ALL_IN_OR_FOLD') {
      const maxTo = Number(va.maxRaiseTo || state.bigBlind || 10);
      betRaiseLabel.textContent = `🔥 ALL-IN ${this.formatAmount(maxTo, state)}`;
      betRaiseBtn.onclick = () => onAction('ALL_IN', maxTo);
      return;
    }

    if (canBetOrRaise) {
      const minTo = Number(va.minRaiseTo || state.bigBlind || 1);
      const maxTo = Number(va.maxRaiseTo || minTo);
      const step = state.mode === 'TOURNAMENT'
        ? Math.max(1, Math.round(state.smallBlind || 1))
        : Math.max(0.5, Number(state.smallBlind || 0.5));

      const slider = document.getElementById('bet-slider');
      const numInput = document.getElementById('bet-input');

      slider.min = minTo;
      slider.max = maxTo;
      slider.step = step;
      slider.value = minTo;

      numInput.min = minTo;
      numInput.max = maxTo;
      numInput.step = step;
      numInput.value = minTo;

      const actionType = va.canBet ? 'BET' : 'RAISE';
      const actionWord = va.canBet ? 'Bet' : 'Raise';

      const updateRaiseLabel = (val) => {
        const clamped = Math.max(minTo, Math.min(maxTo, Number(val) || minTo));
        slider.value = clamped;
        numInput.value = clamped;
        if (clamped >= maxTo) {
          betRaiseLabel.textContent = `All-In ${this.formatAmount(maxTo, state)}`;
        } else {
          betRaiseLabel.textContent = `${actionWord} ${this.formatAmount(clamped, state)}`;
        }
      };

      updateRaiseLabel(minTo);
      slider.oninput = (e) => updateRaiseLabel(e.target.value);
      numInput.oninput = (e) => updateRaiseLabel(e.target.value);

      const presets = va.presets || {};
      document.querySelectorAll('.btn-preset').forEach((btn) => {
        const key = btn.dataset.preset;
        const val = presets[key];
        if (val === undefined) {
          btn.disabled = true;
          return;
        }
        btn.disabled = false;
        btn.onclick = () => {
          const clamped = Math.max(minTo, Math.min(maxTo, Number(val)));
          updateRaiseLabel(clamped);
        };
      });

      betRaiseBtn.onclick = () => {
        const chosen = Number(numInput.value);
        if (chosen >= maxTo) {
          onAction('ALL_IN');
        } else {
          onAction(actionType, chosen);
        }
      };
    }
  }

  _animateChipFromSeatToPot(seatIndex) {
    const layer = document.getElementById('chip-flight-layer');
    const seatEl = document.querySelector(`.seat-node[data-seat="${seatIndex}"]`);
    const potEl = document.getElementById('pot-container');
    if (!layer || !seatEl || !potEl) return;

    const layerRect = layer.getBoundingClientRect();
    const seatRect = seatEl.getBoundingClientRect();
    const potRect = potEl.getBoundingClientRect();

    const startX = seatRect.left + seatRect.width / 2 - layerRect.left;
    const startY = seatRect.top + seatRect.height / 2 - layerRect.top;
    const endX = potRect.left + potRect.width / 2 - layerRect.left;
    const endY = potRect.top + potRect.height / 2 - layerRect.top;

    this._spawnFlyingChip(layer, startX, startY, endX, endY);
  }

  _animatePotToWinners(state) {
    const layer = document.getElementById('chip-flight-layer');
    const potEl = document.getElementById('pot-container');
    if (!layer || !potEl) return;

    const layerRect = layer.getBoundingClientRect();
    const potRect = potEl.getBoundingClientRect();
    const startX = potRect.left + potRect.width / 2 - layerRect.left;
    const startY = potRect.top + potRect.height / 2 - layerRect.top;

    const winners = (state.players || []).filter((p) => p.isWinner);
    winners.forEach((w) => {
      const seatEl = document.querySelector(`.seat-node[data-seat="${w.seat}"]`);
      if (!seatEl) return;
      const seatRect = seatEl.getBoundingClientRect();
      const endX = seatRect.left + seatRect.width / 2 - layerRect.left;
      const endY = seatRect.top + seatRect.height / 2 - layerRect.top;

      for (let i = 0; i < 3; i++) {
        setTimeout(() => this._spawnFlyingChip(layer, startX, startY, endX, endY), i * 80);
      }
    });
  }

  _spawnFlyingChip(layer, x1, y1, x2, y2) {
    const chip = document.createElement('div');
    chip.className = 'flying-chip';
    chip.style.left = `${x1}px`;
    chip.style.top = `${y1}px`;
    layer.appendChild(chip);

    requestAnimationFrame(() => {
      chip.style.left = `${x2}px`;
      chip.style.top = `${y2}px`;
    });

    setTimeout(() => {
      chip.style.opacity = '0';
      setTimeout(() => chip.remove(), 220);
    }, 480);
  }
}
