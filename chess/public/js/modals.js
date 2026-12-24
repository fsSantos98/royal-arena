/**
 * Royal Chess Arena — Modals & Toast Notifications
 */

import { getPieceSvg } from './board.js';

export function showToast(message, type = 'info', duration = 3600) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type} anim-toast-in`;
  const icons = {
    info: '⚡',
    success: '✅',
    error: '⚠️',
    gold: '🏆',
  };
  toast.innerHTML = `<span>${icons[type] || '⚡'}</span><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(24px)';
    toast.style.transition = 'all 0.22s ease';
    setTimeout(() => toast.remove(), 240);
  }, duration);
}

export function askPromotion(color = 'w') {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const pieces = [
      { key: 'q', label: 'Dama' },
      { key: 'r', label: 'Torre' },
      { key: 'b', label: 'Bispo' },
      { key: 'n', label: 'Cavalo' },
    ];

    backdrop.innerHTML = `
      <div class="modal-card anim-modal-in">
        <h3 style="font-size:18px;font-weight:800;text-align:center;color:var(--neon-cyan);">
          Promoção de Peão
        </h3>
        <p style="text-align:center;color:var(--text-secondary);font-size:13px;margin-top:4px;">
          Escolha a peça para promover:
        </p>
        <div class="promo-grid">
          ${pieces
            .map(
              (p) => `
            <button class="promo-choice" data-piece="${p.key}" type="button">
              <div style="width:52px;height:52px;">${getPieceSvg(`${color}${p.key.toUpperCase()}`)}</div>
              <span style="font-size:11px;font-weight:700;color:var(--text-secondary);">${p.label}</span>
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-piece]');
      if (!btn) return;
      const piece = btn.dataset.piece;
      backdrop.remove();
      resolve(piece);
    });

    root.appendChild(backdrop);
  });
}

export function showGameOverModal(state, { onRematch, onLobby, onAnalyze } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = '';

  const result = state?.result || {};
  const playerColor = state?.playerColor || 'w';
  const isDraw = result.winner === 'draw' || result.score === '1/2-1/2';
  const isWin = !isDraw && result.winner === playerColor;

  const title = isDraw ? 'Empate!' : isWin ? 'Vitória na Arena!' : 'Derrota';
  const accent = isDraw ? 'var(--royal-gold)' : isWin ? 'var(--neon-cyan)' : 'var(--danger)';
  const icon = isDraw ? '🤝' : isWin ? '👑' : '💀';

  const eloDelta = Number(result.eloDelta || 0);
  const eloStr = eloDelta > 0 ? `+${eloDelta}` : `${eloDelta}`;
  const xpEarned = Number(result.xpEarned || 0);
  const coinsEarned = Number(result.coinsEarned || 0);
  const acc = state?.coach?.playerAccuracyPct ? `${state.coach.playerAccuracyPct.toFixed(1)}%` : '—';

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card anim-modal-in" style="text-align:center;">
      <div style="font-size:44px;margin-bottom:6px;">${icon}</div>
      <h2 style="font-size:24px;font-weight:900;color:${accent};letter-spacing:0.03em;">
        ${escapeHtml(title)}
      </h2>
      <p style="color:var(--text-secondary);font-size:13px;margin-top:4px;">
        ${escapeHtml(result.reason || state?.status || 'Partida encerrada')} (${escapeHtml(result.score || '')})
      </p>

      <div class="stats-mini-grid" style="margin:18px 0;text-align:left;">
        <div class="stat-box">
          <div class="label">Elo Delta</div>
          <div class="value" style="color:${eloDelta >= 0 ? 'var(--emerald)' : 'var(--danger)'};">${eloStr}</div>
        </div>
        <div class="stat-box">
          <div class="label">Precisão</div>
          <div class="value" style="color:var(--neon-cyan);">${acc}</div>
        </div>
        <div class="stat-box">
          <div class="label">XP Ganho</div>
          <div class="value" style="color:var(--neon-purple);">+${xpEarned}</div>
        </div>
        <div class="stat-box">
          <div class="label">Arena Coins</div>
          <div class="value" style="color:var(--royal-gold);">+${coinsEarned}</div>
        </div>
      </div>

      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        ${onRematch ? `<button id="modal-rematch" class="btn btn-primary" type="button">🔄 Revanche</button>` : ''}
        <button id="modal-analyze" class="btn btn-ghost" type="button">🔍 Rever Lances</button>
        <button id="modal-lobby" class="btn btn-gold" type="button">🏠 Voltar ao Lobby</button>
      </div>
    </div>
  `;

  backdrop.querySelector('#modal-rematch')?.addEventListener('click', () => {
    backdrop.remove();
    onRematch?.();
  });
  backdrop.querySelector('#modal-analyze')?.addEventListener('click', () => {
    backdrop.remove();
    onAnalyze?.();
  });
  backdrop.querySelector('#modal-lobby')?.addEventListener('click', () => {
    backdrop.remove();
    onLobby?.();
  });

  root.appendChild(backdrop);
}

export function confirmAction({ title = 'Confirmar', message = '', confirmLabel = 'Confirmar', cancelLabel = 'Cancelar' }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card anim-modal-in">
        <h3 style="font-size:18px;font-weight:800;margin-bottom:8px;">${escapeHtml(title)}</h3>
        <p style="color:var(--text-secondary);font-size:13px;margin-bottom:20px;">${escapeHtml(message)}</p>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button id="confirm-no" class="btn btn-ghost" type="button">${escapeHtml(cancelLabel)}</button>
          <button id="confirm-yes" class="btn btn-danger" type="button">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;
    backdrop.querySelector('#confirm-no').addEventListener('click', () => {
      backdrop.remove();
      resolve(false);
    });
    backdrop.querySelector('#confirm-yes').addEventListener('click', () => {
      backdrop.remove();
      resolve(true);
    });
    root.appendChild(backdrop);
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
