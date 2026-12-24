/**
 * Royal Checkers Arena — Modals, Neon Confetti & Toast Notifications
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info', duration = 3400) {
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

export function launchNeonConfetti(count = 46) {
  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  const colors = ['#00f5d4', '#f5c451', '#a855f7', '#38bdf8', '#22c55e', '#f43f5e'];

  for (let i = 0; i < count; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    const left = Math.random() * 100;
    const dur = 1.6 + Math.random() * 1.4;
    const delay = Math.random() * 0.45;
    const color = colors[i % colors.length];
    piece.style.left = `${left}%`;
    piece.style.background = color;
    piece.style.boxShadow = `0 0 8px ${color}`;
    piece.style.animationDuration = `${dur}s`;
    piece.style.animationDelay = `${delay}s`;
    layer.appendChild(piece);
  }

  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3600);
}

export function confirmAction({
  title = 'Confirmar',
  message = '',
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
}) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card anim-modal-in">
        <h3 style="font-size:18px;font-weight:800;margin-bottom:8px;">${escapeHtml(title)}</h3>
        <p style="color:var(--text-secondary);font-size:13px;margin-bottom:20px;">${escapeHtml(message)}</p>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button id="modal-cancel" class="btn btn-ghost" type="button">${escapeHtml(cancelLabel)}</button>
          <button id="modal-ok" class="btn btn-primary" type="button">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    backdrop.querySelector('#modal-cancel')?.addEventListener('click', () => {
      backdrop.remove();
      resolve(false);
    });
    backdrop.querySelector('#modal-ok')?.addEventListener('click', () => {
      backdrop.remove();
      resolve(true);
    });

    root.appendChild(backdrop);
  });
}

const TERMINATION_LABELS = {
  ELIMINATION: 'Todas as peças adversárias capturadas',
  NO_LEGAL_MOVES: 'Adversário bloqueado (sem lances legais)',
  TWENTY_MOVE_RULE: 'Empate pela regra de 20 lances de Damas',
  THREEFOLD_REPETITION: 'Empate por repetição tripla',
  RESIGNATION: 'Desistência',
  TIMEOUT: 'Tempo esgotado',
  AGREEMENT: 'Acordo mútuo',
};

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
        `<circle class="eval-chart-dot" data-jump-ply="${c.ply}" cx="${c.x}" cy="${c.y}" r="3" fill="${c.cp >= 0 ? '#00f5d4' : '#f43f5e'}"><title>Lance ${c.ply}: ${c.cp >= 0 ? '+' : ''}${(c.cp / 100).toFixed(1)}</title></circle>`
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
        <path d="${areaD}" fill="rgba(0,245,212,0.16)"/>
        <path d="${lineD}" fill="none" stroke="#00f5d4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}
      </svg>
    </div>
  `;
}

export function showGameOverModal(payload, { onRematch, onNextBoss, onLobby, onAnalyze, onJumpPly, evalHistory } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = '';

  const state = payload?.state || payload || {};
  const playerColor = payload?.playerColor || 'w';
  const winner = payload?.winner ?? state?.winner ?? null;
  const termination = payload?.termination ?? state?.termination ?? '';

  const isDraw = winner === 'DRAW' || winner === 'draw' || payload?.result === '1/2-1/2';
  const isWin = !isDraw && winner === playerColor;

  const title = isDraw ? 'Empate na Arena!' : isWin ? 'Vitória Magistral!' : 'Derrota';
  const accent = isDraw ? 'var(--royal-gold)' : isWin ? 'var(--neon-cyan)' : 'var(--danger)';
  const emblemClass = isDraw ? 'is-draw' : isWin ? 'is-win' : 'is-loss';
  const iconSvg = isDraw
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="12" x2="16" y2="12"/></svg>'
    : isWin
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8l-2 10Z"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 6v6c0 5.5 3.4 9.7 8 11 4.6-1.3 8-5.5 8-11V6l-8-4Z"/><path d="m9.5 9.5 5 5M14.5 9.5l-5 5"/></svg>';

  const eloDelta = Number(payload?.eloDelta ?? 0);
  const eloStr = eloDelta > 0 ? `+${eloDelta}` : `${eloDelta}`;
  const xpReward = Number(payload?.xpReward ?? payload?.xpEarned ?? 0);
  const coinsReward = Number(payload?.coinsReward ?? payload?.coinsEarned ?? 0);
  const accVal = payload?.summary?.accuracyPct ?? payload?.accuracyPct;
  const acc = typeof accVal === 'number' ? `${accVal.toFixed(1)}%` : '—';

  const bossRush = payload?.bossRush || null;
  const hasNextBoss = bossRush && bossRush.canAdvance && onNextBoss;
  const chartHtml = buildEvalChartSvg(evalHistory || payload?.evalHistory || state?.evalHistory || []);

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card anim-modal-in" style="text-align:center;">
      <div class="modal-result-emblem ${emblemClass}" aria-hidden="true">${iconSvg}</div>
      <h2 style="font-size:24px;font-weight:900;color:${accent};letter-spacing:0.03em;">
        ${escapeHtml(title)}
      </h2>
      <p style="color:var(--text-secondary);font-size:13px;margin-top:4px;">
        ${escapeHtml(TERMINATION_LABELS[termination] || termination || 'Partida encerrada')}
      </p>

      ${
        bossRush
          ? `<div style="margin-top:12px;padding:10px;border-radius:10px;background:rgba(245,196,81,0.12);border:1px solid rgba(245,196,81,0.35);font-size:12px;">
               <strong>Boss Rush:</strong> Estágio ${bossRush.stage}/${bossRush.totalStages || 5} •
               Vidas: ${Math.max(0, bossRush.lives ?? 0)}/${bossRush.maxLives || 3} •
               Acumulado: <span style="color:var(--royal-gold);font-weight:800;">+${bossRush.accumulatedCoins || 0} Cr</span>
             </div>`
          : ''
      }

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
          <div class="value" style="color:var(--neon-purple);">+${xpReward}</div>
        </div>
        <div class="stat-box">
          <div class="label">Arena Coins</div>
          <div class="value" style="color:var(--royal-gold);">+${coinsReward}</div>
        </div>
      </div>

      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        ${hasNextBoss ? `<button id="modal-next-boss" class="btn btn-gold" type="button">Próximo Mestre</button>` : ''}
        ${!hasNextBoss && onRematch ? `<button id="modal-rematch" class="btn btn-primary" type="button"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg> Jogar Novamente</button>` : ''}
        <button id="modal-analyze" class="btn btn-ghost" type="button"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> Rever Lances</button>
        <button id="modal-lobby" class="btn btn-ghost" type="button"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z"/></svg> Lobby</button>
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
  backdrop.querySelector('#modal-next-boss')?.addEventListener('click', () => {
    backdrop.remove();
    onNextBoss?.();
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

export function showCustomResultModal({
  icon = '🏆',
  title = 'Resultado',
  subtitle = '',
  accent = 'var(--neon-cyan)',
  stats = [],
  primaryLabel = 'Continuar',
  onPrimary = null,
  secondaryLabel = 'Voltar ao Lobby',
  onSecondary = null,
}) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = '';

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card anim-modal-in" style="text-align:center;">
      <div style="font-size:44px;margin-bottom:6px;">${icon}</div>
      <h2 style="font-size:23px;font-weight:900;color:${accent};">${escapeHtml(title)}</h2>
      <p style="color:var(--text-secondary);font-size:13px;margin-top:6px;">${escapeHtml(subtitle)}</p>

      ${
        stats.length
          ? `<div class="stats-mini-grid" style="margin:18px 0;text-align:left;">
              ${stats
                .map(
                  (s) => `
                <div class="stat-box">
                  <div class="label">${escapeHtml(s.label)}</div>
                  <div class="value" style="color:${s.color || 'var(--text-primary)'};">${escapeHtml(s.value)}</div>
                </div>`
                )
                .join('')}
            </div>`
          : '<div style="margin:14px 0;"></div>'
      }

      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        ${onPrimary ? `<button id="modal-custom-primary" class="btn btn-primary" type="button">${escapeHtml(primaryLabel)}</button>` : ''}
        <button id="modal-custom-secondary" class="btn btn-gold" type="button">${escapeHtml(secondaryLabel)}</button>
      </div>
    </div>
  `;

  backdrop.querySelector('#modal-custom-primary')?.addEventListener('click', () => {
    backdrop.remove();
    onPrimary?.();
  });
  backdrop.querySelector('#modal-custom-secondary')?.addEventListener('click', () => {
    backdrop.remove();
    onSecondary?.();
  });

  root.appendChild(backdrop);
}
