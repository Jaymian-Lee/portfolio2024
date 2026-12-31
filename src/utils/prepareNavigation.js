import { stripLocalePrefix } from './locale';

let warmVisible;

// Touchscreens have no hover time. Give visible destinations a head start
// after the first paint. Never speculate about third-party links or APIs.
export function observeVisibleLinks() {
  if (!warmVisible || !window.IntersectionObserver) return;
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      warmVisible(target);
    }
  });
  const timer = setTimeout(() => {
    document.querySelectorAll('a[href^="/"], a[href^="https://polderhop.jaymian-lee.nl/"]').forEach(link => observer.observe(link));
  }, 350);
  return () => {
    clearTimeout(timer);
    observer.disconnect();
  };
}

// Normal links and webpack still work if speculative loading is disabled.
export function prepareNavigation(preloadWordGame) {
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
  function warmLink(link) {
    if (!link) return;
    if (link.origin === 'https://polderhop.jaymian-lee.nl') {
      prepare(link.origin, 'preconnect');
      return;
    }
    if (link.origin !== window.location.origin) return;
    const path = stripLocalePrefix(link.pathname);
    if (path === '/word-lee' && stripLocalePrefix(window.location.pathname) === '/') {
      // The pinned game button is also used on touchscreens. Load its small
      // module without mounting the board, fetching scores or starting a game.
      preloadWordGame().catch(() => {});
      return;
    }
    const files = routes[path.startsWith('/projects/') ? '/projects' : path];
    if (Array.isArray(files)) files.forEach(file => prepare(file));
  }
  warmVisible = warmLink;
  const warm = event => warmLink(event.target.closest?.('a[href]'));
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('focusin', warm);
  document.addEventListener('pointerdown', warm, { passive: true });
}
