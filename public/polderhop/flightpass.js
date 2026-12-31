import { albumLink, icon, nextMedal, isTraining } from './medals.js';
import { drop, drops } from './shop.js';
import { paintPilot } from './pilot.js';

const fmt = (n) => n.toLocaleString('nl-NL');
const days = (n) => fmt(n) + (n === 1 ? ' dag' : ' dagen');
const titles = ['Mandjesmaat', 'Polderpiloot', 'Wolkenjager', 'Sterrenkapitein', 'Hemelheld', 'Luchtadmiraal', 'Polderfenomeen'];
const milestones = [0, 4, 8, 12, 15, 20, 26];
const weekdays = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];

function week(s) {
  const total = s.scores.reduce((a, b) => a + (b ?? 0), 0);
  return `<div class="pass-week">
    <strong>Dagvluchten deze week</strong><b>${fmt(total)} pt</b>
    <div class="pass-chart">${s.scores
      .map(
        (n, i) => `<span ${i === s.today ? 'aria-current="date"' : ''}>
      <span>${n ?? '–'}</span><i style="--height:${n === null ? 0 : Math.max(3, Math.round((n / 700) * 36))}px"></i>${weekdays[i]}</span>`,
      )
      .join('')}</div>
  </div>`;
}

function stats(p, nextTitle) {
  const s = p.stats;
  const lines = [
    ['Dagvluchten', fmt(s.days)],
    ['Dagpunten totaal', fmt(s.points)],
    ['Gemiddelde dagscore', s.flights ? fmt(Math.round(s.points / s.flights)) : '–'],
    ['Legendarische antwoorden', fmt(s.stars)],
    ['Meeste goed in één vlucht', s.correct],
    ['Zeldzaam of hoger op rij', s.combo],
    ['Langste dagreeks', days(s.streak)],
    ['Gewonnen weken', fmt(p.wins)],
    [p.owned ? 'In je collectie' : 'In collectie', fmt(p.collectionSize ?? p.owned.length)],
    ['Volgende titel', nextTitle || 'Maximaal'],
  ];
  return `<dl>${lines.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <dl class="training"><div><dt>Oefenvluchten</dt><dd>${fmt(s.practice)}</dd></div></dl>`;
}

export function flightPass(p, name, place, publicRank = '') {
  const s = p.stats;
  const count = p.medals.filter((m) => !isTraining(m) && m.value === m.goal).length;
  const rank = milestones.findLastIndex(n => count >= n);
  const left = milestones[rank + 1] - count;
  const target = titles[rank + 1]
    ? `Nog ${left} ${left === 1 ? 'dagmedaille' : 'dagmedailles'} tot ${titles[rank + 1]}`
    : 'Alle dagmedailles binnen!';
  const tiles = [
    ['cup', s.flights ? fmt(s.best) : '–', 'Dagrecord'],
    ['balloon', fmt(s.flights), 'Dagvluchten'],
    ['bolt', days(s.chain), 'Dagreeks'],
  ];
  return `<div class="pass-scene">
    <div><span>${icon('star')}${titles[rank]}</span>
      <strong>${name}</strong>
      <small>${publicRank || (place ? 'Vandaag #' + fmt(place) : target)}</small>
      <output class="pass-quip"></output>
    </div>
    <button class="pass-pilot" aria-label="Laat je piloot juichen" title="Laat je piloot juichen"><canvas width="64" height="80"></canvas></button>
  </div>
  <div class="pass-tiles">${tiles.map(([key, n, label]) => `<div>${icon(key)}<strong>${n}</strong><small>${label}</small></div>`).join('')}</div>
  <div class="pass-switch" role="group" aria-label="Vliegpas">
    <button aria-pressed="true" aria-controls="pass-overview">Overzicht</button>
    <button aria-pressed="false" aria-controls="pass-stats">Statistieken</button>
  </div>
  <div id="pass-overview">${albumLink(p, !!publicRank)}${nextMedal(p)}${week(s)}</div>
  <div id="pass-stats" hidden>${stats(p, titles[rank + 1])}</div>
  ${publicRank ? '' : `<button data-action="shop" class="pass-shop"><span>${drop} ${drops(p.coins)}</span> Winkel ›</button>`}`;
}

export function activatePass(root, p, effect) {
  const options = root.querySelectorAll('.pass-switch button');
  for (const button of options)
    button.onclick = () => {
      for (const option of options) {
        const on = option === button;
        option.setAttribute('aria-pressed', String(on));
        root.querySelector('#' + option.getAttribute('aria-controls')).hidden = !on;
      }
    };
  const button = root.querySelector('.pass-pilot');
  const ctx = button.querySelector('canvas').getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let last = -Infinity,
    since = performance.now(),
    pose = 'hello';
  function draw(now) {
    if (!button.isConnected || !root.open) return;
    if (now - last > 65 || reduced.matches) {
      last = now;
      const t = (now - since) / 1500;
      paintPilot(
        ctx,
        reduced.matches ? 0 : now / 1000,
        t < 1 ? pose : 'idle',
        reduced.matches ? 0.5 : t % 1,
        0,
        p.equipped,
        6,
      );
    }
    if (!reduced.matches) requestAnimationFrame(draw);
  }
  draw(since);
  const bubble = root.querySelector('.pass-quip');
  const lines = [
    p.stats.stars
      ? `${fmt(p.stats.stars)} ${p.stats.stars === 1 ? 'ster' : 'sterren'} aan boord!`
      : 'Zin in een rondje?',
    'Pas op voor de wieken!',
    p.stats.best ? `Hoger dan ${fmt(p.stats.best * 10)} meter?` : 'Wind mee vandaag!',
    'Mijn klompen vliegen uit!',
  ];
  let index = 0,
    hide;
  button.onclick = () => {
    since = performance.now();
    pose = pose === 'rare' ? 'wave' : 'rare';
    bubble.textContent = lines[index++ % lines.length];
    clearTimeout(hide);
    hide = setTimeout(() => (bubble.textContent = ''), 2100);
    effect('jump');
    if (reduced.matches) draw(since);
  };
}
