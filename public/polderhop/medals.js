import { drop, drops } from './shop.js';
import { paintPilot } from './pilot.js';

// A pixel motif, ribbon colour and description for each mark in the flight book.
const marks = {
  takeoff: ['Los van de grond', 'Maak je eerste dagvlucht af.', 0, 'balloon'],
  sunrise: ['Ochtendgloren', 'Voltooi een dagvlucht.', 1, 'sun'],
  seven: ['Zevenklapper', 'Geef 7 goede antwoorden in één dagvlucht.', 2, '7'],
  spark: ['Sterrenvanger', 'Geef een legendarisch antwoord.', 3, 'star'],
  wind: ['Wind in de rug', 'Scoor 350 punten in één dagvlucht.', 2, 'plane'],
  trainer: ['Proefpiloot', 'Maak 5 oefenvluchten met punten.', 0, 'book'],
  training20: ['Vliegurenmaker', 'Maak 20 oefenvluchten met punten.', 2, 'plane'],
  training50: ['Vliegmeester', 'Maak 50 oefenvluchten met punten.', 3, 'wings'],
  training100: ['Aas van de klas', 'Maak 100 oefenvluchten met punten.', 1, 'cup'],
  comet: [
    'Vurige reeks',
    'Geef 3 keer op rij een zeldzaam of legendarisch antwoord in één dagvlucht.',
    1,
    'bolt',
  ],
  tulips: ['Tulpenroute', 'Voltooi 3 dagen op rij de dagvlucht.', 0, 'tulip'],
  cloud: ['Boven de wolken', 'Scoor 500 punten in één dagvlucht.', 3, 'cloud'],
  islands: ['Eilandhopper', 'Voltooi 10 dagvluchten.', 2, 'waves'],
  stars5: ['Sterrenkijker', 'Verzamel 5 legendarische antwoorden in dagvluchten.', 2, 'sparkle'],
  stars: ['Sterrenhemel', 'Verzamel 25 legendarische antwoorden.', 3, 'sparkle'],
  stars100: ['Melkwegwijzer', 'Verzamel 100 legendarische antwoorden in dagvluchten.', 1, 'planet'],
  orbit: ['In een baan', 'Maak 25 dagvluchten af.', 2, 'planet'],
  crown: ['Kroon van de polder', 'Scoor 700 punten in één dagvlucht.', 1, 'crown'],
  week: ['Weekvlieger', 'Voltooi 7 dagen op rij de dagvlucht.', 3, 'moon'],
  fortnight: ['Vaste klant', 'Voltooi 14 dagen op rij de dagvlucht.', 2, 'sun'],
  month: ['Weer of geen weer', 'Voltooi 30 dagen op rij de dagvlucht.', 1, 'rainbow'],
  miles: ['Luchtkilometers', 'Verzamel 20.000 dagpunten.', 1, 'cup'],
  century: ['Polderlegende', 'Maak 100 dagvluchten af.', 0, 'heart'],
  rainbow: ['Regenboogroute', 'Scoor 10, 20, 35, 50, 70 én 100 punten in één dagvlucht.', 2, 'rainbow'],
  climb: ['Trap naar de maan', 'Geef in één dagvlucht 4 goede antwoorden op rij, elk meer punten waard dan het vorige.', 3, 'steps'],
  abc: ['Letterjager', 'Geef 7 goede antwoorden met 7 verschillende beginletters in één dagvlucht.', 0, 'letter'],
  secret1: ['Doorstart', 'Je miste de eerste vraag en had daarna alle zes goed!', 2, 'plane'],
  secret2: ['Spiegelwater', 'Zeven goede antwoorden en dezelfde puntenreeks van voor naar achter als andersom.', 3, 'waves'],
  secret3: ['Een jaar in één dag', 'Je landde op precies 365 dagpunten.', 1, 'sun'],
  secret4: ['Slotakkoord', 'Je sloot de dagvlucht af met drie legendarische antwoorden op rij.', 0, 'sparkle'],
};
const hints = {
  secret1: 'Een valse start? Alles is nog te redden.',
  secret2: 'Kijk na zeven goede antwoorden eens achterstevoren naar je punten.',
  secret3: 'Koos telt de dagen van een jaar zonder schrikkeldag.',
  secret4: 'Bewaar je mooiste sterren voor de laatste drie vragen.',
};
const series = {
  Oefenvluchten: ['trainer', 'training20', 'training50', 'training100'],
  Legendarisch: ['spark', 'stars5', 'stars', 'stars100'],
  Dagreeks: ['tulips', 'week', 'fortnight', 'month'],
};
export const isTraining = m => series.Oefenvluchten.includes(m.id);
const hidden = m => hints[m.id] && m.value < m.goal;
function mark(m, visiting = false) {
  if (hints[m.id] && (visiting || hidden(m))) {
    return ['Geheim ' + m.id.slice(-1), 'Verborgen dagmedaille', 3, 'mystery'];
  }
  return marks[m.id];
}
const shapes = {
  mystery: 'M4 1h8v2h2v5h-3v2H9v1H6V8h2V6h3V4H5v2H2V3h2zM6 13h3v3H6z',
  steps: 'M0 12h4V9h4V6h4V3h4v12H0zM1 3h2V1h2v2h2v2H5v2H3V5H1z',
  wings: 'M0 3h5v2h6V3h5v3h-3v2h2v2h-4v2H9v2H7v-2H5v-2H1V8h2V6H0z',
  letter: 'M6 1h4v2h2v4h2v8h-3v-4H5v4H2V7h2V3h2zM7 5v2H6v2h4V7H9V5z',
  rainbow: 'M0 14V8h2V5h2V3h8v2h2v3h2v6h-2V9h-2V7h-2V5H6v2H4v2H2v5zM4 14v-4h2V8h4v2h2v4h-2v-3H6v3z',
  star: 'M7 0h2v3h1v2h5v2h-1v1h-1v1h-2v2h1v4h-2v-1H9v-1H7v1H6v1H4v-4h1V9H3V8H2V7H1V5h5V3h1z',
  sun: 'M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 12h2v2h-2zM12 2h2v2h-2zM2 12h2v2H2zM6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1z',
  7: 'M3 2h10v4h-2v3H9v5H6V8h2V5H3z',
  bolt: 'M8 0h5v2h-2v2H9v2h5v2h-2v2h-2v2H8v2H6v2H4v-4h1V9H2V7h2V5h1V3h2V1h1z',
  cloud: 'M1 8h2V6h2V4h5v2h2v2h2v1h1v3H1z',
  waves: 'M0 6h2V4h4v2h4V4h4v2h2v2h-3V6h-2v2H5V6H3v2H0zM0 11h2V9h4v2h4V9h4v2h2v2h-3v-2h-2v2H5v-2H3v2H0z',
  sparkle: 'M5 0h2v4h2v1h3v2H9v1H7v4H5V8H3V7H0V5h3V4h2zM12 9h1v2h2v1h-2v3h-1v-3h-2v-1h2zM13 1h2v2h-2z',
  planet: 'M0 11h2V9h1V5h2V3h6v1h2v1h2V3h1v4h-2v1h-2v1h-2v1H8v1H6v1H4v1H0zM7 13h2v-1h2v-1h2v1h-1v1h-2v1H7z',
  crown: 'M1 3h2v2h2v2h1V4h1V2h2v2h1v3h1V5h2V3h2v6h-1v2H2V9H1zM2 12h12v2H2z',
  moon: 'M6 1h4v1H8v2H6v5h2v2h5v-1h2v2h-2v2h-3v1H5v-1H3v-2H2v-2H1V6h1V4h2V2h2zM12 2h1v2h2v1h-2v2h-1V5h-2V4h2z',
  heart: 'M1 4h2V2h4v2h2V2h4v2h2v5h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1z',
};
export function icon(key) {
  return `<svg viewBox="0 0 16 16" aria-hidden="true">${shapes[key] ? `<path fill="currentColor" d="${shapes[key]}"/>` : `<use href="badges.svg#${key}"/>`}</svg>`;
}
const ready = (m) => m.value === m.goal && m.claimed === false;
const ratio = (m) => m.value / m.goal;
const sum = (ms) => ms.filter(ready).reduce((n, m) => n + m.amount, 0);
const completed = (ms) => ms.filter((m) => m.value === m.goal).length;
const fmt = (n) => n.toLocaleString('nl-NL');
function medal(m, visiting = false) {
  const [title, , color, key] = mark(m, visiting);
  return `<span title="${title}" class="patch hue${color} ${ready(m) ? 'shiny' : m.value === m.goal ? 'won' : 'locked'}"><i>${icon(key)}</i></span>`;
}
function meter(value, goal) {
  return `<span class="starbar"><i style="--pct:${(100 * value) / goal}%"></i></span>`;
}
export function portrait(p, ticket = false) {
  const recent = p?.medals?.find((m) => m.id === p.lastMedal);
  if (!p?.equipped) return ticket ? '<img src="balloon.webp" alt="">' : '<img src="frog.svg" alt="">';
  return `<span class="portrait-frame"><canvas width="${ticket ? 64 : 42}" height="${ticket ? 80 : 28}" aria-label="Je profielfoto"></canvas>${recent ? medal(recent) : ''}</span>`;
}
export function flag(p) {
  const n = p?.medals?.filter(ready).length;
  return n ? `<b class="flag" aria-label="${n} beloningen klaar">${icon('star')}${n}</b>` : '';
}
export function nextMedal(p) {
  const m = p.medals.filter((m) => ratio(m) < 1 && !hidden(m)).sort((a, b) => ratio(b) - ratio(a))[0];
  if (!m && p.medals.some(hidden)) return '<div class="next-mark">Nog geheimen te ontdekken in de dagvlucht!</div>';
  if (!m) return '<div class="next-mark">Alle medailles binnen. Wat een vlucht!</div>';
  const [title, description] = marks[m.id];
  return `<div class="next-mark">${medal(m)}
 <div><strong>${title}</strong><span>${fmt(m.value)} / ${fmt(m.goal)}</span>
 ${meter(m.value, m.goal)}<small>${description}</small></div></div>`;
}
export function albumLink(p, visiting = false) {
  const ms = p?.medals;
  if (!ms) return '';
  const n = completed(ms),
    amount = sum(ms);
  const preview = [...ms].sort((a, b) => ratio(b) - ratio(a)).slice(0, 4);
  return `<button class="album-link" data-action="${visiting ? 'pilotMedals' : 'medals'}">
 <span class="patches">${preview.map(m => medal(m, visiting)).join('')}</span>
 <span>Prestaties · ${n}/${ms.length}${meter(n, ms.length)}
 <small>${visiting ? 'Bekijk medailles' : amount ? 'Claim ' + drops(amount) : 'Bekijk je medailles'} ›</small></span></button>`;
}
export function arrivalCard(p, advances = [], practice = false) {
  if (!p?.medals) return '';
  const ms = p.medals.filter((m) => isTraining(m) === practice),
    available = ms.filter(ready);
  const fresh = available.filter((m) => advances.includes(m.id));
  const next = ms
    .filter((m) => m.value < m.goal && !hidden(m))
    .sort(
      (a, b) => Number(advances.includes(b.id)) - Number(advances.includes(a.id)) || ratio(b) - ratio(a),
    )[0];
  const m = fresh.at(-1) || available[0] || next;
  const finished = practice ? 'Alle oefenrangen binnen!' : 'Alle dagmedailles binnen!';
  const title = fresh.length > 1 ? fresh.length + ' nieuwe medailles'
    : m ? marks[m.id][0] : ms.some(hidden) ? 'Nog geheimen te ontdekken!' : finished;
  const text = available.length
    ? 'Claim ' + drops(sum(ms)) + ' ›'
    : m
      ? fmt(m.value) + ' / ' + fmt(m.goal) + ' · Prestaties ›'
      : 'Bekijk je prestaties ›';
  return `<button class="pilot-awards ${available.length ? 'ripe' : ''}" data-action="medals">
 ${portrait(p)}
 <span class="medal-label"><small>${fresh.some(m => hints[m.id]) ? 'Geheim ontdekt!' : fresh.length ? 'Vrijgespeeld!' : 'Mijn vliegpas'}</small>${title}${next && !available.length ? meter(m.value, m.goal) : ''}<em>${text}</em></span>
 ${medal(m || ms.at(-1))}</button>`;
}
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function particles(host, from, to, isDrop, n, hit) {
  if (reduce() || !from || !to || !to.animate) return;
  const a = from.getBoundingClientRect(),
    b = to.getBoundingClientRect();
  const x = a.x + a.width / 2,
    y = a.y + a.height / 2,
    dx = b.x + b.width / 2 - x,
    dy = b.y + b.height / 2 - y;
  const count = Math.min(6, n);
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('span');
    bit.className = 'prize-fx';
    bit.setAttribute('aria-hidden', 'true');
    bit.innerHTML = isDrop ? drop : icon('star');
    bit.style.left = x + 'px';
    bit.style.top = y + 'px';
    host.append(bit);
    const bend = (isDrop ? -1 : 1) * (54 + 13 * i);
    const flight = bit.animate(
      Array.from({ length: 31 }, (_, j) => {
        const t = j / 30,
          arc = 4 * t * (1 - t);
        return {
          transform: `translate(${dx * t + bend * arc}px,${dy * t - arc * (isDrop ? Math.min(18, Math.abs(dy) * 0.22) : 40 + 5 * i)}px) rotate(${isDrop ? 0 : 360 * t}deg) scale(${0.55 + arc * 0.8})`,
          opacity: Math.min(1, t * 9),
        };
      }),
      { duration: 780, delay: 140 * i + 85, easing: 'ease-in-out', fill: 'both' },
    );
    flight.onfinish = () => {
      bit.remove();
      if (!to.isConnected || !to.getClientRects().length) return;
      to.animate([{ scale: '1' }, { scale: '1.28', filter: 'brightness(1.7)' }, { scale: '1' }], {
        duration: 340,
      });
      if (i === count - 1) hit();
    };
  }
}
export function animatePilot(p, advances, effect) {
  const portraits = document.querySelectorAll('.portrait-frame canvas');
  if (!portraits.length || !p) return;
  const source = document.createElement('canvas');
  source.width = 64;
  source.height = 80;
  paintPilot(source.getContext('2d'), 0.3, 'idle', 0, 0, p.equipped);
  for (const face of portraits) {
    const ctx = face.getContext('2d');
    ctx.clearRect(0, 0, face.width, face.height);
    if (face.width === 64) ctx.drawImage(source, 0, 0);
    else ctx.drawImage(source, 11, 40, 42, 28, 0, 0, 42, 28);
  }
  const canvas = document.querySelector('.pilot-awards canvas');
  if (!canvas || !advances?.length) return;
  const unlocked = p.medals.filter((m) => ready(m) && advances.includes(m.id));
  particles(
    document.body,
    document.querySelector('.total small'),
    canvas,
    false,
    unlocked.length || 1,
    () => {
      if (unlocked.length) effect('jump');
    },
  );
}

function row(m, visiting = false) {
  const [title, subtitle] = mark(m, visiting);
  const family = Object.entries(series).find(([, ids]) => ids.includes(m.id));
  const rank = family ? `${family[0]} · Rang ${['I', 'II', 'III', 'IV'][family[1].indexOf(m.id)]}` : '';
  const secret = hints[m.id];
  const tag = rank || (secret && !visiting && !hidden(m) ? 'Geheim ontdekt' : '');
  const info = hidden(m) || (visiting && secret)
    ? visiting ? '' : `<details><summary>Hint</summary><p>${secret}</p></details>`
    : `<div class="fraction">${meter(m.value, m.goal)}${family?.[0] === 'Dagreeks' ? 'Beste ' : ''}${fmt(m.value)} / ${fmt(m.goal)}</div>`;
  const action = visiting
    ? (m.value === m.goal ? '<b>✓ Behaald</b>' : '')
    : ready(m)
    ? `<button class="primary" data-medal="${m.id}" aria-label="Claim ${drops(m.amount)} voor ${title}">Claim<br>+${m.amount} ${drop}</button>`
    : m.claimed
      ? '<b>✓ Binnen</b>'
      : `<b>+${m.amount} ${drop}</b>`;
  return `<article class="award-row ${ready(m) ? 'lit' : ''} ${secret ? 'secret' : ''}">${medal(m, visiting)}
 <div>${tag ? `<small>${tag}</small>` : ''}<h3>${title}</h3><p>${subtitle}</p>${info}</div>${action}</article>`;
}
function awardList(ms, tab, visiting = false) {
  const upcoming = ms.filter(m => m.value < m.goal && !hidden(m)).sort((a, b) => ratio(b) - ratio(a));
  const groups = tab === 'ranks'
    ? Object.entries(series).map(([name, ids]) => [name, ids.map(id => ms.find(m => m.id === id)).filter(Boolean)])
    : tab === 'secrets'
      ? [['Geheimen in de dagvlucht', ms.filter(m => hints[m.id])]]
      : [
          [visiting ? 'Behaald' : 'Te claimen', ms.filter(m => visiting ? m.value === m.goal : ready(m))],
          ['Op weg', upcoming],
          ['Nog geheim', ms.filter(hidden)],
          ['Verzameld', ms.filter(m => m.claimed)],
        ];
  return groups.map(([label, group]) => group.length
    ? `<h4>${label} · ${group.length}</h4>${group.map(m => row(m, visiting)).join('')}` : '').join('');
}
export function publicAlbum(name, ms) {
  const n = completed(ms);
  return `<div id="album" class="guest-album">
    <div class="shelf"><div><h3>${name} · ${n} van ${ms.length}</h3>${meter(n, ms.length)}</div>
      <span class="shelf-star">${icon('star')}</span></div>
    <div class="award-list" tabindex="0" aria-label="Medailles">
      ${awardList(ms, 'all', true)}
    </div>
    <div class="album-actions"><button data-action="backPilot">‹ Vliegpas</button>
      <button data-action="backBoard">Klassement ›</button></div></div>`;
}
export function openAlbum({ dialog, progress, api, update, effect }) {
  dialog(
    'Prestaties',
    `<div id="album">
 <div class="vault">${drop}<span></span></div>
 <div class="shelf"></div>
 <div class="award-filter" role="group" aria-label="Toon medailles">
   <button data-filter="all">Alles</button><button data-filter="ranks">Rangen</button><button data-filter="secrets">Geheimen</button>
 </div>
 <div class="award-list" tabindex="0" aria-label="Medailles"></div>
 <div class="album-actions"><button data-action="player">‹ Vliegpas</button><button data-action="shop">Winkel ›</button></div></div>`,
  );
  const root = document.querySelector('#album'),
    host = root.closest('dialog'),
    find = (s) => root.querySelector(s);
  host.scrollTop = 0;
  const list = find('.award-list');
  let tab = 'all';
  function filter(next) {
    tab = next;
    for (const button of root.querySelectorAll('[data-filter]'))
      button.setAttribute('aria-pressed', String(button.dataset.filter === tab));
    list.innerHTML = awardList(progress.medals, tab);
    list.scrollTop = 0;
  }
  function render(p, message) {
    progress = p;
    const ms = p.medals,
      amount = sum(ms);
    find('.vault span').textContent = fmt(p.coins);
    const n = completed(ms);
    find('.shelf').innerHTML = `<div><h3>${n} van ${ms.length} behaald</h3>${meter(n, ms.length)}</div>
 ${amount ? `<button class="primary" data-medal="all">Claim alles · ${amount} ${drop}</button>` : '<span class="shelf-star">' + icon('star') + '</span>'}
 <p role="status"></p>`;
    find('[role=status]').textContent =
      message || (amount ? 'Je beloningen liggen klaar!' : 'Elke oefenvlucht met punten telt mee voor je oefenrang.');
    filter(tab);
  }
  render(progress);
  (find('[data-medal]') || list).focus({ preventScroll: true });
  let pending = false;
  root.onclick = async (e) => {
    const option = e.target.closest('[data-filter]');
    if (option && !pending) return filter(option.dataset.filter);
    const button = e.target.closest('[data-medal]');
    if (!button || pending) return;
    pending = true;
    const buttons = root.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));
    find('[role=status]').textContent = 'Druppels ophalen…';
    try {
      const reply = await api('collect', { medal: button.dataset.medal });
      if (!reply.progress?.canEarn) {
        location.reload();
        return;
      }
      update(reply.progress);
      if (!root.isConnected || !host.open) return;
      const payout = reply.payout;
      if (payout) {
        particles(host, button, find('.vault'), true, payout, () => effect('jump'));
        effect();
      }
      render(reply.progress, reply.error || 'Binnen! +' + drops(payout) + ' voor de winkel.');
      list.scrollTop = 0;
      (find('[data-medal]') || list).focus({ preventScroll: true });
    } catch (err) {
      find('[role=status]').textContent = err.message;
    } finally {
      pending = false;
      buttons.forEach((b) => (b.disabled = false));
    }
  };
}
