import { api } from './api.js';
import { formatMoney } from './lobby.js';

const SUIT_SYMBOLS = { s: '♠', h: '♥', d: '♦', c: '♣' };

function renderMiniCard(code) {
  if (!code || code === '??') {
    return '<span class="mini-card mini-card-back">??</span>';
  }
  const rank = code[0] === 'T' ? '10' : code[0];
  const suit = code[1];
  const sym = SUIT_SYMBOLS[suit] || '?';
  return `<span class="mini-card suit-${suit}">${rank}${sym}</span>`;
}

export class ModalsController {
  constructor({ showToast }) {
    this.showToast = showToast;
    this.currentRangePos = 'BTN';
    this.currentGradeFilter = 'ALL';
    this.replayHand = null;
    this.replayStep = 0;
    this.replayTimer = null;

    this._bindEvents();
  }

  _bindEvents() {
    // GTO Ranges Modal
    document.getElementById('btn-close-ranges')?.addEventListener('click', () => {
      document.getElementById('ranges-modal').hidden = true;
    });

    document.querySelectorAll('#ranges-pos-pills .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#ranges-pos-pills .pill-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentRangePos = btn.dataset.pos;
        this._loadRanges(this.currentRangePos);
      });
    });

    // Hand History & Replay Modal
    document.getElementById('btn-close-history')?.addEventListener('click', () => {
      this._stopReplay();
      document.getElementById('history-modal').hidden = true;
    });

    document.getElementById('btn-refresh-hands')?.addEventListener('click', () => {
      this._loadHands(this.currentGradeFilter);
    });

    document.querySelectorAll('#history-grade-filters .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#history-grade-filters .pill-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentGradeFilter = btn.dataset.grade;
        this._loadHands(this.currentGradeFilter);
      });
    });

    // Replay Controls
    document.getElementById('btn-replay-reset')?.addEventListener('click', () => {
      this._stopReplay();
      this.replayStep = 0;
      this._renderReplayStep();
    });

    document.getElementById('btn-replay-prev')?.addEventListener('click', () => {
      this._stopReplay();
      if (this.replayStep > 0) {
        this.replayStep--;
        this._renderReplayStep();
      }
    });

    document.getElementById('btn-replay-next')?.addEventListener('click', () => {
      this._stopReplay();
      const total = this.replayHand?.actions?.length || 0;
      if (this.replayStep < total) {
        this.replayStep++;
        this._renderReplayStep();
      }
    });

    document.getElementById('btn-replay-play')?.addEventListener('click', () => {
      if (this.replayTimer) {
        this._stopReplay();
      } else {
        this._startReplay();
      }
    });

    document.getElementById('btn-replay-export')?.addEventListener('click', () => {
      this._exportReplayHandText();
    });

    // MTT Leaderboard Modal
    document.getElementById('btn-close-mtt')?.addEventListener('click', () => {
      document.getElementById('mtt-modal').hidden = true;
    });
  }

  // ==========================================
  // 1. GTO RANGES 13x13
  // ==========================================
  async openRangesModal(position) {
    if (position && ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'].includes(position)) {
      this.currentRangePos = position;
      document.querySelectorAll('#ranges-pos-pills .pill-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.pos === position);
      });
    }
    document.getElementById('ranges-modal').hidden = false;
    await this._loadRanges(this.currentRangePos);
  }

  async _loadRanges(position) {
    const grid = document.getElementById('range-grid-13x13');
    grid.innerHTML = '<div class="empty-cell">Carregando matriz GTO...</div>';

    try {
      const res = await api.getCoachRanges(position);
      const matrix = res.matrix || [];
      const cellsHtml = [];

      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          const cell = matrix[r][c];
          const act = cell.primaryAction || 'FOLD';
          cellsHtml.push(`
            <button type="button"
              class="range-cell act-${act}"
              data-r="${r}" data-c="${c}"
              title="${cell.hand} — ${act}">
              ${cell.hand}
            </button>
          `);
        }
      }

      grid.innerHTML = cellsHtml.join('');

      grid.querySelectorAll('.range-cell').forEach((btn) => {
        const showDetail = () => {
          const r = Number(btn.dataset.r);
          const c = Number(btn.dataset.c);
          const cell = matrix[r]?.[c];
          if (cell) this._renderRangeDetail(cell);
        };
        btn.addEventListener('mouseenter', showDetail);
        btn.addEventListener('click', showDetail);
      });

      if (matrix[0]?.[0]) {
        this._renderRangeDetail(matrix[0][0]);
      }
    } catch (err) {
      grid.innerHTML = `<div class="empty-cell">Erro: ${err.message}</div>`;
    }
  }

  _renderRangeDetail(cell) {
    document.getElementById('range-detail-hand').textContent = `${cell.hand} (${this.currentRangePos})`;
    const freqs = cell.frequencies || {};
    const items = [
      { key: 'RAISE', label: 'Raise / Open', color: 'act-RAISE' },
      { key: 'THREE_BET', label: '3-Bet', color: 'act-THREE_BET' },
      { key: 'CALL', label: 'Call', color: 'act-CALL' },
      { key: 'FOLD', label: 'Fold', color: 'act-FOLD' },
    ];

    document.getElementById('range-detail-freqs').innerHTML = items
      .map((item) => {
        const pct = Math.round((Number(freqs[item.key] || 0)) * 100);
        return `
          <div class="freq-row">
            <span class="freq-label"><i class="leg-dot ${item.color}"></i> ${item.label}</span>
            <div class="freq-bar-bg">
              <div class="freq-bar-fill ${item.color}" style="width:${pct}%"></div>
            </div>
            <strong class="freq-pct">${pct}%</strong>
          </div>
        `;
      })
      .join('');
  }

  // ==========================================
  // 2. HAND HISTORY & VISUAL REPLAY
  // ==========================================
  async openHistoryModal() {
    document.getElementById('history-modal').hidden = false;
    await this._loadHands(this.currentGradeFilter);
  }

  async _loadHands(grade) {
    const listCol = document.getElementById('hands-list-col');
    listCol.innerHTML = '<div class="empty-cell">Carregando mãos...</div>';

    try {
      const res = await api.getHands(grade, 50);
      const hands = res.hands || [];

      if (!hands.length) {
        listCol.innerHTML = '<div class="empty-cell">Nenhuma mão encontrada para este filtro.</div>';
        return;
      }

      listCol.innerHTML = hands
        .map((h) => {
          const profit = Number(h.heroProfit || 0);
          const profitCls = profit > 0 ? 'tx-amount-pos' : profit < 0 ? 'tx-amount-neg' : '';
          const profitStr = `${profit >= 0 ? '+' : '-'}${formatMoney(Math.abs(profit))}`;
          const gradeBadge = h.coachWorstGrade
            ? `<span class="grade-badge grade-${h.coachWorstGrade}">${h.coachWorstGrade}</span>`
            : '';
          const cards = (h.heroCards || []).map(renderMiniCard).join(' ');

          return `
            <div class="hand-list-item" data-hand-id="${h.id}">
              <div class="hand-item-top">
                <strong>Mão #${h.handNumber} • ${h.mode} (${h.stakes || '--'})</strong>
                ${gradeBadge}
              </div>
              <div class="hand-item-mid">
                <span class="hand-pos-pill">${h.heroPosition || '-'}</span>
                <span class="hand-mini-cards">${cards}</span>
                <span class="hand-profit ${profitCls}">${profitStr}</span>
              </div>
              <div class="hand-item-bot">
                <span>Pote: ${formatMoney(h.totalPot)}</span>
                <span>${h.timestamp ? new Date(h.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
              </div>
            </div>
          `;
        })
        .join('');

      listCol.querySelectorAll('.hand-list-item').forEach((el) => {
        el.addEventListener('click', () => {
          listCol.querySelectorAll('.hand-list-item').forEach((x) => x.classList.remove('selected'));
          el.classList.add('selected');
          this._loadHandForReplay(el.dataset.handId);
        });
      });
    } catch (err) {
      listCol.innerHTML = `<div class="empty-cell">Erro ao carregar mãos: ${err.message}</div>`;
    }
  }

  async _loadHandForReplay(handId) {
    this._stopReplay();
    try {
      const res = await api.getHandById(handId);
      this.replayHand = res.hand;
      this.replayStep = 0;

      document.getElementById('replay-empty').hidden = true;
      document.getElementById('replay-player').hidden = false;
      this._renderReplayStep();
    } catch (err) {
      this.showToast(`Erro ao carregar replay: ${err.message}`, 'error');
    }
  }

  _renderReplayStep() {
    const hand = this.replayHand;
    if (!hand) return;

    const actions = hand.actions || [];
    const totalSteps = actions.length;
    const stepIdx = Math.max(0, Math.min(totalSteps, this.replayStep));
    const currentAction = stepIdx > 0 ? actions[stepIdx - 1] : null;

    document.getElementById('replay-title').textContent =
      `Mão #${hand.handNumber} • ${hand.mode} (${hand.smallBlind}/${hand.bigBlind})`;

    const worstBadge = document.getElementById('replay-worst-grade');
    if (hand.coachWorstGrade) {
      worstBadge.hidden = false;
      worstBadge.textContent = hand.coachWorstGrade;
      worstBadge.className = `grade-badge grade-${hand.coachWorstGrade}`;
    } else {
      worstBadge.hidden = true;
    }

    const street = currentAction ? currentAction.street : 'PREFLOP';
    document.getElementById('replay-street-tag').textContent = street;

    // Determine visible board cards for current street
    const fullBoard = hand.board || [];
    let visibleCount = 0;
    if (street === 'FLOP') visibleCount = 3;
    else if (street === 'TURN') visibleCount = 4;
    else if (street === 'RIVER' || street === 'SHOWDOWN') visibleCount = 5;

    const boardHtml = fullBoard.slice(0, visibleCount).map(renderMiniCard).join(' ');
    document.getElementById('replay-board-cards').innerHTML =
      boardHtml || '<span class="hint-text">Pré-flop (sem board)</span>';

    document.getElementById('replay-hero-cards').innerHTML =
      (hand.heroCards || []).map(renderMiniCard).join(' ');

    const potVal = currentAction ? currentAction.potAfter : (hand.smallBlind + hand.bigBlind);
    document.getElementById('replay-pot-badge').textContent = `Pote: ${formatMoney(potVal)}`;

    const spotlight = document.getElementById('replay-action-spotlight');
    const coachBox = document.getElementById('replay-coach-box');

    if (currentAction) {
      const amt = currentAction.amount > 0 ? ` ${formatMoney(currentAction.amount)}` : '';
      spotlight.innerHTML = `<strong>${currentAction.playerName}</strong>: <span class="replay-act-tag">${currentAction.action}${amt}</span>`;

      if (currentAction.coachFeedback) {
        const fb = currentAction.coachFeedback;
        coachBox.hidden = false;
        coachBox.innerHTML = `
          <span class="grade-badge grade-${fb.grade}">${fb.grade}</span>
          <span>${fb.summary || ''}</span>
        `;
      } else {
        coachBox.hidden = true;
      }
    } else {
      const winnersTxt = (hand.winners || []).map((w) => w.name || `Assento ${w.seat}`).join(', ');
      spotlight.textContent = winnersTxt
        ? `Início da mão — Pressione Play ou Próximo (Vencedor final: ${winnersTxt})`
        : 'Início da mão — Pressione Play ou Próximo';
      coachBox.hidden = true;
    }

    document.getElementById('replay-step-counter').textContent = `${stepIdx} / ${totalSteps}`;
  }

  _startReplay() {
    if (!this.replayHand) return;
    const total = this.replayHand.actions?.length || 0;
    if (this.replayStep >= total) this.replayStep = 0;

    const playBtn = document.getElementById('btn-replay-play');
    playBtn.textContent = '⏸ Pausar';

    this.replayTimer = setInterval(() => {
      if (this.replayStep >= total) {
        this._stopReplay();
        return;
      }
      this.replayStep++;
      this._renderReplayStep();
    }, 900);
  }

  _stopReplay() {
    if (this.replayTimer) {
      clearInterval(this.replayTimer);
      this.replayTimer = null;
    }
    const playBtn = document.getElementById('btn-replay-play');
    if (playBtn) playBtn.textContent = '▶ Play';
  }

  _formatHandAsText(hand) {
    const lines = [];
    const when = hand.timestamp ? new Date(hand.timestamp).toLocaleString('pt-BR') : '';
    lines.push(`=== Royal GTO — Mão #${hand.handNumber} (${hand.mode} ${hand.smallBlind}/${hand.bigBlind}) ===`);
    if (when) lines.push(`Data: ${when}`);
    if (hand.heroPosition || hand.heroCards?.length) {
      lines.push(`Herói (${hand.heroPosition || '-'}): ${(hand.heroCards || []).join(' ') || '--'}`);
    }
    if (hand.board?.length) {
      lines.push(`Board: ${hand.board.join(' ')}`);
    }
    lines.push(`Pote Final: ${formatMoney(hand.totalPot || 0)}`);
    if (hand.coachWorstGrade) {
      lines.push(`Avaliação Coach GTO: ${hand.coachWorstGrade}`);
    }
    lines.push('');

    const actions = hand.actions || [];
    let lastStreet = null;
    for (const act of actions) {
      if (act.street && act.street !== lastStreet) {
        lastStreet = act.street;
        lines.push(`--- ${lastStreet} ---`);
      }
      const amt = act.amount > 0 ? ` ${formatMoney(act.amount)}` : '';
      let line = `${act.playerName}: ${act.action}${amt} (Pote: ${formatMoney(act.potAfter || 0)})`;
      if (act.coachFeedback?.grade) {
        line += `  [Coach: ${act.coachFeedback.grade}${act.coachFeedback.summary ? ` — ${act.coachFeedback.summary}` : ''}]`;
      }
      lines.push(line);
    }

    if (hand.winners?.length) {
      lines.push('');
      const winNames = hand.winners.map((w) => w.name || `Assento ${w.seat}`).join(', ');
      lines.push(`Vencedor(es): ${winNames}`);
    }

    return lines.join('\n');
  }

  async _exportReplayHandText() {
    if (!this.replayHand) return;
    const text = this._formatHandAsText(this.replayHand);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      this.showToast('Histórico da mão copiado!', 'success');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        this.showToast('Histórico da mão copiado!', 'success');
      } catch {
        this.showToast('Não foi possível copiar o texto.', 'error');
      }
    }
  }

  // ==========================================
  // 3. MTT LEADERBOARD MODAL
  // ==========================================
  openMttModal(state) {
    if (!state || !state.tournament) return;
    const t = state.tournament;

    document.getElementById('mtt-players-alive').textContent =
      `${t.playersRemaining || 0} / ${t.totalEntrants || 0}`;
    document.getElementById('mtt-avg-stack').textContent =
      Math.round(t.avgStack || 0).toLocaleString('en-US');
    document.getElementById('mtt-blind-timer').textContent =
      `${t.blindTimerSeconds ?? t.secondsRemainingInLevel ?? 0}s`;
    document.getElementById('mtt-prize-pool').textContent = formatMoney(t.prizePool || 0);

    const flags = [];
    if (t.isBubble) flags.push('<span class="t-alert-badge badge-bubble">🔥 BUBBLE ATIVA — Próxima eliminação entra ITM!</span>');
    if (t.isFinalTable) flags.push('<span class="t-alert-badge badge-ft">👑 FINAL TABLE</span>');
    document.getElementById('mtt-status-flags').innerHTML = flags.join(' ');

    const bb = Math.max(1, Number(state.bigBlind || 20));
    const rows = (t.leaderboard || []).map((p, idx) => {
      const bbs = (Number(p.stack || 0) / bb).toFixed(1);
      return `
        <tr class="${p.isHuman ? 'mtt-human-row' : ''}">
          <td><strong>#${idx + 1}</strong></td>
          <td>${p.name} ${p.isHuman ? '<span class="pos-badge badge-d">VOCÊ</span>' : ''}</td>
          <td class="text-right">${Math.round(p.stack || 0).toLocaleString('en-US')}</td>
          <td class="text-right">${bbs} BB</td>
        </tr>
      `;
    });

    document.getElementById('mtt-leaderboard-body').innerHTML =
      rows.join('') || '<tr><td colspan="4" class="empty-cell">Sem dados de ranking.</td></tr>';

    document.getElementById('mtt-modal').hidden = false;
  }
}
