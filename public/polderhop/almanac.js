import { calendar, scenery, seasons } from './seasons.js';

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
  return `<button class="season-link" data-action="calendar" title="Bekijk de vluchtkalender" aria-label="${theme.name} · Open de vluchtkalender">${icon(theme)}${theme.name}<span aria-hidden="true">›</span></button>`;
}
export function tint(theme) {
  const root = document.documentElement;
  root.dataset.season = theme.season;
  root.dataset.sky = theme.night ? 'night' : 'day';
  root.style.setProperty('--season', theme.accent);
  root.style.setProperty('--shade', theme.shade);
}
const date = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const label = (day) => date.format(new Date(day)).replace('.', '');

// Browsing only changes the canvas. No mock clock, server calls or score writes.
export function almanac(today, dialog, changeTheme) {
  const year = today.day.slice(0, 4);
  const samples = ['01-15', '03-10', '07-10', '09-15'].map((d) => year + '-' + d);
  const days = [
    ...new Set([
      today.day,
      ...samples,
      ...calendar(+year)
        .filter((e) => today.day < e.day || today.day > e.until)
        .map((e) => e.day),
    ]),
  ].sort();
  const options = days
    .map((day) => `<option value="${day}">${label(day)} · ${scenery(day).name}</option>`)
    .join('');
  dialog(
    'Vluchtkalender',
    `<div class="almanac">
    <div class="months">${Object.values(seasons)
      .map((s, i) => `<button data-day="${samples[i]}">${icon(s)}${s.name}</button>`)
      .join('')}</div>
    <div class="browse"><button aria-label="Vorige dag op de kalender" value="-1">‹</button>
    <select aria-label="Speciale dag in ${year}">${options}</select>
    <button aria-label="Volgende dag op de kalender" value="1">›</button></div>
    <p aria-live="polite"></p>
    <button class="primary">Terug naar vandaag</button>
  </div>`,
  );
  const root = document.querySelector('.almanac'),
    modal = root.closest('dialog');
  const select = root.querySelector('select');
  const tabs = [...root.querySelectorAll('[data-day]')];
  function show(day) {
    const scene = scenery(day);
    select.value = day;
    root.querySelector('p').textContent = scene.line;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.day === day));
    changeTheme(scene);
  }
  select.onchange = () => show(select.value);
  root.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.day) show(button.dataset.day);
    else if (button.value)
      show(days[(select.selectedIndex + Number(button.value) + days.length) % days.length]);
    else modal.close();
  };
  modal.addEventListener('close', () => changeTheme(today), { once: true });
  show(today.day);
}
