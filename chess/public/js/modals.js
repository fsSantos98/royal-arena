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
    info: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    success: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>',
    error: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.2"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    gold: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="#f5c451" stroke-width="2"><path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8l-2 10Z"/></svg>',
  };
  toast.innerHTML = `<span style="display:inline-flex;align-items:center;">${icons[type] || icons.info}</span><span>${escapeHtml(message)}</span>`;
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

function buildEvalChartSvg(evalHistory = []) {
  const pts = (evalHistory || [])
    .map((e, idx) => ({
      ply: typeof e?.ply === 'number' ? e.ply : idx + 1,
      cp: typeof e === 'number' ? e : Number(e?.evalCp ?? e?.cp ?? 0),
    }))
    .filter((p) => Number.isFinite(p.cp));
  if (pts.length < 2) return '';
  const w = 320;
  const h = 76;
  const pad = 6;
  const clampCp = (v) => Math.max(-800, Math.min(800, v));
  const coords = pts.map((p, i) => {
    const x = pad + (i / Math.max(1, pts.length - 1)) * (w - pad * 2);
    const norm = (clampCp(p.cp) + 800) / 1600;
    const y = pad + (1 - norm) * (h - pad * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), ply: p.ply, cp: p.cp };
  });
  const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
  const midY = h / 2;
  const areaD = `${lineD} L${coords[coords.length - 1].x},${midY} L${coords[0].x},${midY} Z`;
  const dots = coords
    .map(
      (c) =>
        `<circle class="eval-chart-dot" data-jump-ply="${c.ply}" cx="${c.x}" cy="${c.y}" r="3" fill="${c.cp >= 0 ? '#f5c451' : '#38bdf8'}"><title>Lance ${c.ply}: ${c.cp >= 0 ? '+' : ''}${(c.cp / 100).toFixed(1)}</title></circle>`
    )
    .join('');
  return `
    <div class="eval-chart-wrap">
      <div class="eval-chart-head">
        <span>Curva de Vantagem</span>
        <span style="font-weight:500;text-transform:none;letter-spacing:0;">Clique em um ponto para rever</span>
      </div>
      <svg class="eval-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Curva de avaliação da partida">
        <line x1="${pad}" y1="${midY}" x2="${w - pad}" y2="${midY}" stroke="rgba(148,163,184,0.3)" stroke-dasharray="3 3" stroke-width="1"/>
        <path d="${areaD}" fill="rgba(229,184,92,0.18)"/>
        <path d="${lineD}" fill="none" stroke="#e5b85c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}
      </svg>
    </div>
  `;
}

export function showGameOverModal(state, { onRematch, onLobby, onAnalyze, onJumpPly, evalHistory } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = '';

  const result = state?.result || {};
  const playerColor = state?.playerColor || 'w';
  const isDraw = result.winner === 'draw' || result.score === '1/2-1/2';
  const isWin = !isDraw && result.winner === playerColor;

  const title = isDraw ? 'Empate!' : isWin ? 'Vitória na Arena!' : 'Derrota';
  const accent = isDraw ? 'var(--royal-gold)' : isWin ? 'var(--neon-cyan)' : 'var(--danger)';
  const emblemClass = isDraw ? 'is-draw' : isWin ? 'is-win' : 'is-loss';
  const iconSvg = isDraw
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="12" x2="16" y2="12"/></svg>'
    : isWin
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8l-2 10Z"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 6v6c0 5.5 3.4 9.7 8 11 4.6-1.3 8-5.5 8-11V6l-8-4Z"/><path d="m9.5 9.5 5 5M14.5 9.5l-5 5"/></svg>';

  const eloDelta = Number(result.eloDelta || 0);
  const eloStr = eloDelta > 0 ? `+${eloDelta}` : `${eloDelta}`;
  const xpEarned = Number(result.xpEarned || 0);
  const coinsEarned = Number(result.coinsEarned || 0);
  const acc = state?.coach?.playerAccuracyPct ? `${state.coach.playerAccuracyPct.toFixed(1)}%` : '—';
  const chartHtml = buildEvalChartSvg(evalHistory || state?.evalHistory || []);

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card anim-modal-in" style="text-align:center;">
      <div class="modal-result-emblem ${emblemClass}" aria-hidden="true">${iconSvg}</div>
      <h2 style="font-size:24px;font-weight:900;color:${accent};letter-spacing:0.03em;">
        ${escapeHtml(title)}
      </h2>
      <p style="color:var(--text-secondary);font-size:13px;margin-top:4px;">
        ${escapeHtml(result.reason || state?.status || 'Partida encerrada')} (${escapeHtml(result.score || '')})
      </p>

      ${chartHtml}

      <div class="stats-mini-grid" style="margin:14px 0 18px;text-align:left;">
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
        ${onRematch ? `<button id="modal-rematch" class="btn btn-primary" type="button"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg> Revanche</button>` : ''}
        <button id="modal-analyze" class="btn btn-ghost" type="button"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> Rever Lances</button>
        <button id="modal-lobby" class="btn btn-gold" type="button"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z"/></svg> Voltar ao Lobby</button>
      </div>
    </div>
  `;

  backdrop.querySelectorAll('[data-jump-ply]').forEach((dot) => {
    dot.addEventListener('click', () => {
      const ply = Number(dot.dataset.jumpPly);
      backdrop.remove();
      if (onJumpPly) onJumpPly(ply);
      else onAnalyze?.();
    });
  });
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

export function showCustomResultModal({
  icon = '🏆',
  title = 'Resultado',
  subtitle = '',
  accent = 'var(--neon-cyan)',
  stats = [],
  primaryLabel = '🔄 Jogar Novamente',
  onPrimary = null,
  secondaryLabel = '🏠 Voltar ao Lobby',
  onSecondary = null,
} = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = '';

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card anim-modal-in" style="text-align:center;">
      <div style="font-size:48px;margin-bottom:6px;">${icon}</div>
      <h2 style="font-size:24px;font-weight:900;color:${accent};letter-spacing:0.03em;">
        ${escapeHtml(title)}
      </h2>
      ${subtitle ? `<p style="color:var(--text-secondary);font-size:13px;margin-top:6px;">${escapeHtml(subtitle)}</p>` : ''}
      ${
        stats.length > 0
          ? `<div class="stats-mini-grid" style="margin:18px 0;text-align:left;">
              ${stats
                .map(
                  (s) => `
                <div class="stat-box">
                  <div class="label">${escapeHtml(s.label)}</div>
                  <div class="value" style="color:${s.color || '#fff'};">${escapeHtml(s.value)}</div>
                </div>`
                )
                .join('')}
            </div>`
          : ''
      }
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px;">
        ${onPrimary ? `<button id="custom-modal-primary" class="btn btn-primary" type="button">${escapeHtml(primaryLabel)}</button>` : ''}
        <button id="custom-modal-secondary" class="btn btn-gold" type="button">${escapeHtml(secondaryLabel)}</button>
      </div>
    </div>
  `;

  backdrop.querySelector('#custom-modal-primary')?.addEventListener('click', () => {
    backdrop.remove();
    onPrimary?.();
  });
  backdrop.querySelector('#custom-modal-secondary')?.addEventListener('click', () => {
    backdrop.remove();
    onSecondary?.();
  });
  root.appendChild(backdrop);
}

export function launchNeonConfetti(count = 75) {
  if (typeof document === 'undefined') return;
  const colors = ['#00f0ff', '#a855f7', '#f5b942', '#10b981', '#ff2e93'];
  const container = document.createElement('div');
  container.className = 'neon-confetti-layer';
  document.body.appendChild(container);

  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'neon-confetti-piece';
    const color = colors[i % colors.length];
    const left = Math.random() * 100;
    const delay = Math.random() * 0.45;
    const duration = 1.8 + Math.random() * 1.4;
    const size = 6 + Math.random() * 7;
    const drift = (Math.random() - 0.5) * 180;

    piece.style.left = `${left}vw`;
    piece.style.width = `${size}px`;
    piece.style.height = `${size * 1.6}px`;
    piece.style.background = color;
    piece.style.boxShadow = `0 0 10px ${color}`;
    piece.style.animationDelay = `${delay}s`;
    piece.style.animationDuration = `${duration}s`;
    piece.style.setProperty('--drift-x', `${drift}px`);
    container.appendChild(piece);
  }

  setTimeout(() => {
    container.remove();
  }, 3600);
}
