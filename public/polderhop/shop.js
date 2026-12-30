import { paintPilot } from './pilot.js';
export const drop = '<i class="drop" role="img" aria-label="druppels"></i>';
export const drops = (n) => n + (n === 1 ? ' druppel' : ' druppels');
const tabs = { balloon: 'Ballon', pilot: 'Koos', basket: 'Mandje' };
export function stall(p, button) {
  if (!p) return '';
  const message = p.weekly
    ? '+50 · Weekwinst!'
    : p.available
      ? p.available === 1
        ? '1 item te koop!'
        : p.available + ' items te koop!'
      : 'Pas iets leuks!';
  const label = `Winkel · ${drops(p.coins)} · ${message}`;
  const content = `<span class="bubble">${drop} ${p.coins}<small>${message}</small></span>`;
  if (button) {
    button.setAttribute('aria-label', label);
    button.innerHTML = content;
    return;
  }
  return `<button data-action="shop" class="stall" aria-label="${label}">${content}</button>`;
}
export function earnings(reward, p, practice = false) {
  if (!p) return '';
  if (practice) return p.canEarn ? '' : `<button class="loot" data-action="shop"><span>Proefpiloot<small>Bewaar je oefenvluchten met een account.</small></span><strong>Winkel ›</strong></button>`;
  const { earned, extra, bonus, gift } = reward || {};
  if (!gift && !p.canEarn)
    return `<button class="loot" data-action="shop">${drop}<span>Druppels sparen?<small>Maak een account aan of log in.</small></span><strong>Winkel ›</strong></button>`;
  if (!gift && !earned && reward?.guest)
    return `<button class="loot" data-action="shop">${drop}<span>Gastvlucht<small>Je punten staan op je vliegpas.</small></span><strong>Winkel ›</strong></button>`;
  const note = gift
    ? 'Cadeau · ' + gift + (bonus ? ' · +10 voor #1' : '')
    : earned
      ? [extra ? '+' + extra + ' scorebonus' : '', bonus ? '+10 voor #1' : ''].filter(Boolean).join(' · ')
      : '';
  return `<button class="loot${gift ? ' gift' : ''}" data-action="shop">${drop}<span>${earned ? '+' + drops(earned) : drops(p.coins)}<small>${note || (earned ? 'Je hebt nu ' + drops(p.coins) : 'Bekijk je collectie')}</small></span><strong>Winkel ›</strong></button>`;
}
const thumbnails = new Map();
function thumbnail(canvas, item) {
  const saved=thumbnails.get(item.id);
  if (saved) {
    canvas.width=saved.width;
    canvas.height=saved.height;
    canvas.getContext('2d').drawImage(saved,0,0);
    return;
  }
  const source = document.createElement('canvas');
  source.width = 64;
  source.height = 80;
  paintPilot(source.getContext('2d'), 0.3, 'idle', 0, 0, { [item.slot]: item.id });
  const crops = { balloon: [2, 0, 60, 40], pilot: [11, 40, 42, 28], basket: [9, 59, 46, 21] };
  const [x, y, w, h] = crops[item.slot];
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(source, x, y, w, h, 0, 0, w, h);
  const cached = document.createElement('canvas');
  cached.width=w;
  cached.height=h;
  cached.getContext('2d').drawImage(canvas,0,0);
  thumbnails.set(item.id,cached);
}
export function store({ root, api, update, effect, catalog, progress, gift, preview }) {
  const $ = (s) => root.querySelector(s);
  const find = (id) => catalog.find((i) => i.id === id);
  let item =
    find(preview) ||
    catalog.find((i) => i.name === gift && progress.owned.includes(i.id)) ||
    find(progress.equipped.balloon);
  let slot = item.slot,
    saving = false;
  let last = -1000,
    start = -3000,
    pose = 'idle',
    frame,
    level = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const gifts = catalog.filter((i) => i.flights).sort((a, b) => a.flights - b.flights);
  root.innerHTML = `
 <div class="purse"></div>
 ${
   progress.canEarn
     ? ''
     : `<div class="drop-account">
  <p>Met een account spaar je druppels voor je dagvluchten.</p>
  <div><button class="primary" data-action="create">Account maken</button><button data-action="login">Inloggen</button></div>
 </div>`
 }
 <div class="milestone"></div>
 <div class="shopbody">
 <div class="fitting">
 <div class="stage"><canvas width="64" height="80" aria-label="Koos in je gekozen outfit"></canvas>
 <div class="try"><button data-test="timeout" aria-label="Tijd om" title="Tijd om">×</button><button data-test="win" aria-label="Goed antwoord" title="Goed antwoord">✓</button><button data-test="rare" aria-label="Legendarisch antwoord" title="Legendarisch antwoord">★</button></div>
 </div>
 <div class="choice"><h3></h3><p></p><button class="take"></button><div class="shopmsg" role="status"></div></div>
 </div>
 <div class="collection"><div class="tabs">${Object.entries(tabs)
   .map(([k, name]) => '<button data-slot="' + k + '">' + name + '</button>')
   .join('')}</div>
 <div class="stock"></div></div>
 </div>
 <details class="rules"><summary>Hoe verdien ik druppels?</summary><p>Log in voor je dagvlucht om druppels te verdienen. Als gast kun je wel meedoen aan het klassement en cadeaus vrijspelen.</p><p>Maak een dagvlucht af voor <b>10 druppels</b> plus 1 per 100 punten. Sta je bij het landen op plek 1? Dan krijg je meteen <b>10 extra</b>.</p><p>Alleen dagvluchten tellen voor cadeaus. Voltooi 5 oefenvluchten met telkens minstens één goed antwoord en claim één keer <b>8 druppels</b> voor Proefpiloot.</p><p>De hoogste som van de dagscores van maandag t/m zondag wint <b>50 druppels</b>. Bij gelijkspel wint iedereen op plek 1. Na middernacht in Nederland staat de bonus bij je volgende bezoek klaar.</p><p>Je kunt alles passen. Test de reacties met × (tijd om), ✓ (goed) en ★ (legendarisch). Wat je draagt verandert je score niet.</p></details>
 <div class="record"></div>${progress.canEarn ? '<button class="saveinfo" data-action="player">✓ Opgeslagen · Mijn vliegpas ›</button>' : ''}`;
  const ctx = $('canvas').getContext('2d');
  function draw(now) {
    const elapsed = (now - start) / 1800;
    const active = elapsed < 1;
    paintPilot(
      ctx,
      reduced.matches ? 0 : now / 1000,
      active ? pose : 'idle',
      active ? (reduced.matches ? 0.5 : elapsed) : 0,
      0,
      { ...progress.equipped, [slot]: item.id },
      level,
    );
  }
  function tick(now) {
    if (!root.isConnected || !root.closest('dialog[open]')) return;
    if (now - last > 65) {
      last = now;
      draw(now);
    }
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }
  function play(type) {
    pose = type;
    start = performance.now();
    level = type === 'rare' ? 6 : type === 'win' ? 2 : 0;
    draw(start);
  }
  function refresh() {
    $('.purse').innerHTML = drop + ' ' + progress.coins;
    const next = gifts.find((i) => !progress.owned.includes(i.id));
    $('.milestone').innerHTML =
      '<span>' +
      progress.flights +
      ' ' +
      (progress.flights === 1 ? 'dagvlucht' : 'dagvluchten') +
      '</span><span>' +
      (next
        ? 'Nog ' + (next.flights - progress.flights) + ' tot <b>' + next.name + '</b>'
        : 'Alle cadeaus binnen!') +
      '</span><progress max="' +
      (next?.flights || 1) +
      '" value="' +
      progress.flights +
      '"></progress>';
    $('.record').textContent =
      progress.owned.length +
      ' van ' +
      catalog.length +
      ' verzameld · ' +
      progress.wins +
      '× weekwinnaar' +
      (progress.lastWin ? ' · Laatste winst op ' + progress.lastWin.split('-').reverse().join('-') : '');
    root
      .querySelectorAll('[data-slot]')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.slot === slot));
    const grid = $('.stock');
    const old = grid.scrollTop;
    grid.innerHTML = catalog
      .filter((i) => i.slot === slot)
      .map((i) => {
        const equipped = i.id === progress.equipped[slot],
          owned = progress.owned.includes(i.id);
        return `<button data-item="${i.id}" aria-pressed="${i.id === item.id}"><canvas aria-hidden="true"></canvas>${i.name}<small class="${equipped ? 'worn' : ''}">${equipped ? '✓ Aan' : owned ? 'In bezit' : i.flights ? i.flights + ' dagvluchten' : drop + ' ' + i.cost}</small></button>`;
      })
      .join('');
    grid.querySelectorAll('button').forEach((b) => thumbnail(b.firstChild, find(b.dataset.item)));
    grid.scrollTop = old;
    select();
  }
  function select() {
    const owned = progress.owned.includes(item.id),
      active = progress.equipped[slot] === item.id,
      diff = item.cost - progress.coins;
    const take = $('.take');
    $('.choice h3').textContent = item.name;
    $('.choice p').textContent = item.description;
    $('.shopmsg').textContent = '';
    take.disabled = active || (!owned && (item.flights || diff > 0));
    take.classList.toggle('primary', !take.disabled);
    take.innerHTML = active
      ? 'Draag je nu'
      : owned
        ? 'Trek aan'
        : item.flights
          ? 'Nog ' +
            (item.flights - progress.flights) +
            (item.flights === progress.flights + 1 ? ' dagvlucht' : ' dagvluchten')
          : diff > 0
            ? 'Nog ' + diff + ' ' + drop
            : 'Koop & draag · ' + item.cost + drop;
    root
      .querySelectorAll('[data-item]')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.item === item.id));
    play('hello');
  }
  root.onclick = async (e) => {
    const button = e.target.closest('button');
    if (!button || saving) return;
    const d = button.dataset;
    if (d.test) {
      play(d.test);
      effect(level ? 'jump' : 'miss', level);
      return;
    }
    if (d.slot) {
      slot = d.slot;
      item = find(progress.equipped[slot]);
      refresh();
      $('.stock').scrollTop = 0;
      return;
    }
    if (d.item) {
      item = find(d.item);
      select();
      return;
    }
    if (!button.matches('.take')) return;
    saving = true;
    button.disabled = true;
    $('.shopmsg').textContent = 'Opslaan…';
    try {
      const result = await api('wear', { item: item.id, buy: !progress.owned.includes(item.id) });
      progress = result.progress;
      update(progress);
      if (!root.isConnected) return;
      refresh();
      $('.shopmsg').textContent = result.error || 'Staat je goed, Koos!';
      if (!result.error) {
        play('rare');
        effect('jump', 5);
      }
    } catch (e) {
      button.disabled = false;
      $('.shopmsg').textContent = e.message;
    } finally {
      saving = false;
    }
  };
  refresh();
  const active = $('[data-item][aria-pressed=true]');
  if (active.offsetTop + active.clientHeight > $('.stock').offsetTop + $('.stock').clientHeight)
    $('.stock').scrollTop = active.offsetTop - $('.stock').offsetTop;
  if (gift || preview) play('rare');
  tick(performance.now());
  root.closest('dialog').addEventListener('close', () => cancelAnimationFrame(frame), { once: true });
}
