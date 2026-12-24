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

export function showGameOverModal(payload, { onRematch, onNextBoss, onLobby, onAnalyze } = {}) {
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
  const icon = isDraw ? '🤝' : isWin ? '👑' : '💀';

  const eloDelta = Number(payload?.eloDelta ?? 0);
  const eloStr = eloDelta > 0 ? `+${eloDelta}` : `${eloDelta}`;
  const xpReward = Number(payload?.xpReward ?? payload?.xpEarned ?? 0);
  const coinsReward = Number(payload?.coinsReward ?? payload?.coinsEarned ?? 0);
  const accVal = payload?.summary?.accuracyPct ?? payload?.accuracyPct;
  const acc = typeof accVal === 'number' ? `${accVal.toFixed(1)}%` : '—';

  const bossRush = payload?.bossRush || null;
  const hasNextBoss = bossRush && bossRush.canAdvance && onNextBoss;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card anim-modal-in" style="text-align:center;">
      <div style="font-size:44px;margin-bottom:6px;">${icon}</div>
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
               Vidas: ${'❤️'.repeat(Math.max(0, bossRush.lives ?? 0))}${'🖤'.repeat(Math.max(0, (bossRush.maxLives || 3) - (bossRush.lives ?? 0)))} •
               Acumulado: <span style="color:var(--royal-gold);font-weight:800;">+${bossRush.accumulatedCoins || 0} 🪙</span>
             </div>`
          : ''
      }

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
          <div class="value" style="color:var(--neon-purple);">+${xpReward}</div>
        </div>
        <div class="stat-box">
          <div class="label">Arena Coins</div>
          <div class="value" style="color:var(--royal-gold);">+${coinsReward}</div>
        </div>
      </div>

      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        ${hasNextBoss ? `<button id="modal-next-boss" class="btn btn-gold" type="button">⚔️ Próximo Mestre</button>` : ''}
        ${!hasNextBoss && onRematch ? `<button id="modal-rematch" class="btn btn-primary" type="button">🔄 Jogar Novamente</button>` : ''}
        <button id="modal-analyze" class="btn btn-ghost" type="button">🔍 Rever Lances</button>
        <button id="modal-lobby" class="btn btn-ghost" type="button">🏠 Lobby</button>
      </div>
    </div>
  `;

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
