/**
 * Royal Strategy Arena — Barra de navegação inferior compartilhada para mobile
 * e registro automático do Service Worker PWA em qualquer arena.
 */
(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    });
  }

  const path = window.location.pathname || '/';
  const items = [
    { href: '/', match: (p) => p === '/' || p === '/index.html', label: 'Portal', svg: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3V10.5Z"/>' },
    { href: '/poker/', match: (p) => p.startsWith('/poker'), label: 'Pôquer', svg: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M12 8l3 4-3 4-3-4 3-4Z"/>' },
    { href: '/chess/', match: (p) => p.startsWith('/chess'), label: 'Xadrez', svg: '<path d="M7 20h10M9 17h6l1-6-4-3-4 3 1 6ZM12 4v4"/>' },
    { href: '/checkers/', match: (p) => p.startsWith('/checkers'), label: 'Damas', svg: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>' },
    { href: '/ludo/', match: (p) => p.startsWith('/ludo'), label: 'Ludo', svg: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/>' },
    { href: '/pool/', match: (p) => p.startsWith('/pool'), label: 'Sinuca', svg: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>' },
  ];

  const mount = () => {
    if (document.querySelector('.rsa-mobile-nav')) return;

    const style = document.createElement('style');
    style.textContent = `
      .rsa-mobile-nav { display: none; }
      @media (max-width: 820px) {
        body { padding-bottom: calc(64px + env(safe-area-inset-bottom)) !important; }
        body.focus-mode { padding-bottom: 0 !important; }
        body.focus-mode .rsa-mobile-nav { display: none !important; }
        .rsa-mobile-nav {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 950;
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          background: rgba(9, 13, 21, 0.96);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border-top: 1px solid rgba(229, 184, 92, 0.28);
          padding: 6px 4px calc(6px + env(safe-area-inset-bottom));
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        }
        .rsa-mbn-link {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          padding: 4px 2px;
          text-decoration: none;
          color: #6c7790;
          font-size: 10px;
          font-weight: 700;
          border-radius: 8px;
          line-height: 1.1;
        }
        .rsa-mbn-link.active {
          color: #f4d284;
          background: rgba(229, 184, 92, 0.12);
        }
      }
    `;
    document.head.appendChild(style);

    const nav = document.createElement('nav');
    nav.className = 'rsa-mobile-nav';
    nav.setAttribute('aria-label', 'Navegação rápida entre arenas');
    for (const item of items) {
      const a = document.createElement('a');
      a.href = item.href;
      a.className = `rsa-mbn-link${item.match(path) ? ' active' : ''}`;
      a.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${item.svg}</svg>${item.label}`;
      nav.appendChild(a);
    }
    document.body.appendChild(nav);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})();
