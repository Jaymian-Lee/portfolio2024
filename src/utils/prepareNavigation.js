import { stripLocalePrefix } from './locale';

// Warm only static assets, without executing a page, applying its styles or
// starting a game. Normal links and webpack still work if prefetch is disabled.
export function prepareNavigation() {
  const manifest = document.getElementById('route-assets');
  if (!manifest || navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType)) return;
  const routes = JSON.parse(manifest.textContent);
  const prepared = new Set([...document.querySelectorAll('script[data-src],style[data-href]')]
    .map(node => node.dataset.src || node.dataset.href));

  function prepare(href, rel = 'prefetch') {
    if (prepared.has(href)) return;
    prepared.add(href);
    const link = document.createElement('link');
    link.rel = rel;
    link.href = href;
    document.head.appendChild(link);
  }
  function warm(event) {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    if (link.origin === 'https://polderhop.jaymian-lee.nl') {
      prepare(link.origin, 'preconnect');
      return;
    }
    if (link.origin !== window.location.origin) return;
    const path = stripLocalePrefix(link.pathname);
    const files = routes[path.startsWith('/projects/') ? '/projects' : path];
    files?.forEach(file => prepare(file));
  }
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('focusin', warm);
  document.addEventListener('pointerdown', warm, { passive: true });
}
