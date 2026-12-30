const paths = {
  snow: 'M7 0h2v3h2v2H9v2h2V5h2v2h3v2h-3v2h-2V9H9v2h2v2H9v3H7v-3H5v-2h2V9H5v2H3V9H0V7h3V5h2v2h2V5H5V3h2zM2 2h2v2H2zm10 0h2v2h-2zM2 12h2v2H2zm10 0h2v2h-2z',
  flower: 'M6 0h4v2h2v3h3v6h-3v3h-2v2H6v-2H4v-3H1V5h3V2h2z',
  sun: 'M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 2h2v2h-2zM2 12h2v2H2zM12 12h2v2h-2zM6 4h4v2h2v4h-2v2H6v-2H4V6h2z',
  leaf: 'M1 14h2v-3H2V7h2V5h2V3h5V1h4v6h-2v3h-2v2H6v-2h2V8h2V6H8v2H6v2H4v4H3v2H1z',
};
function icon(theme) {
  return `<svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges"><path fill="${theme.accent}" d="${paths[theme.symbol]}"/>${theme.symbol === 'flower' ? '<path fill="#ffe169" d="M6 6h4v4H6z"/>' : ''}</svg>`;
}
export function ribbon(theme) {
  return `<div class="season-label">${icon(theme)}${theme.name}</div>`;
}
export function tint(theme) {
  const root = document.documentElement;
  root.dataset.season = theme.season;
  root.dataset.sky = theme.night ? 'night' : 'day';
  root.style.setProperty('--season', theme.accent);
  root.style.setProperty('--shade', theme.shade);
}
