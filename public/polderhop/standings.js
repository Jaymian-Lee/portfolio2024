import { paintPilot } from './pilot.js';
import { activatePass, flightPass } from './flightpass.js';
import { publicAlbum } from './medals.js';

const periods = {
  today: 'Vandaag', yesterday: 'Gisteren', week: 'Deze week',
  lastweek: 'Vorige week', alltime: 'Aller tijden',
};
const fmt = n => n.toLocaleString('nl-NL');
const medal = n => `<strong class="place podium-${n}">${n <= 3 ? n : '#' + n}</strong>`;

export function scoreboards({ dialog, modal, standings, cachedBoard, badge, dateLabel, escapeText, ownOutfit, stock, effect }) {
  const views = new Map();
  let current;
  const outfit = row => (row.me && ownOutfit()) || row.card?.equipped || row.equipped || {};
  const pilotAttrs = (source, i) => `data-action="pilotCard" data-view="${source}" data-index="${i}"`;
  const face = '<canvas width="38" height="32" aria-hidden="true"></canvas>';
  function flight(i) {
    return `<button class="chart-pilot" ${pilotAttrs('finish', i)}><canvas width="64" height="80" aria-hidden="true"></canvas></button>`;
  }
  // Render once per unique outfit, reusing the same drawing in the graph and list.
  function paint(root) {
    const drawings = new Map();
    for (const canvas of root.querySelectorAll('[data-action=pilotCard] canvas')) {
      const { view, index } = canvas.parentElement.dataset;
      const row = views.get(view).list[index];
      const gear = outfit(row);
      const key = [gear.pilot, gear.balloon, gear.basket].join('/');
      let sprite = drawings.get(key);
      if (!sprite) {
        sprite = document.createElement('canvas');
        sprite.width = 64;
        sprite.height = 80;
        paintPilot(sprite.getContext('2d'), 0.3, 'idle', 0, 0, gear);
        drawings.set(key, sprite);
      }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (canvas.width === 64) {
        canvas.parentElement.setAttribute('aria-label', 'Vliegpas van ' + row.name);
        ctx.drawImage(sprite, 0, 0);
      } else ctx.drawImage(sprite, -14, -38);
    }
  }
  function rows(list, source = 'finish', period = 'today', offset = 0, pinned = false) {
    views.set(source, { list, period, offset });
    return list.map(({ place, name, me, score }, i) => {
      const mini = source === 'dock';
      const attrs = pilotAttrs(source, i);
      const who = escapeText(name) + (me ? ' <small>(jij)</small>' : '');
      const style = 'pilot-row' + (me ? ' me' : '') + (place === 1 ? ' leading' : '');
      if (mini) return `<div class="${style}">${medal(place)}<button ${attrs}>${face}<span>${who}</span></button><b>${score} pt</b></div>`;
      return `<button ${attrs} class="${style}${pinned && i === list.length - 1 ? ' pinned' : ''}">
        ${medal(place)}${face}
        <span>${who}</span><b>${fmt(score)} pt</b><i aria-hidden="true">›</i></button>`;
    }).join('');
  }

  function sign() {
    return `<aside class="score-dock" aria-label="Top 3 van vandaag">
      <i class="pier"></i><i class="pier"></i>
      <button class="dock-link" data-action="board" aria-label="Bekijk het hele klassement">
        <span>${badge('cup')}Top 3 <em>vandaag</em></span>
        <span>Klassement ›</span>
      </button>
      <div class="dock-list"><p>Dagstand ophalen…</p></div>
    </aside>`;
  }
  function paintDock(data, target = document.querySelector('.dock-list')) {
    // The compact sign can expand to the full board on rotation without a new request.
    if (!data || !target?.isConnected || target.matches(':focus-within')) return;
    target.innerHTML = data.rows?.length
      ? rows(data.rows.slice(0, 3), 'dock')
      : '<p>Vlieg jij als eerste?</p>';
    paint(target);
  }
  async function refresh() {
    const target = document.querySelector('.dock-list');
    if (!target || document.hidden || target.matches(':focus-within')) return;
    const saved = cachedBoard('today', 0);
    if (saved && !target.querySelector('.pilot-row')) paintDock(saved, target);
    try {
      const data = await standings('today', 0, true);
      if (data !== saved) paintDock(data, target);
    } catch {
      if (!target.querySelector('.pilot-row')) target.innerHTML = '<p>Bekijk de dagstand ›</p>';
    }
  }

  function periodInfo(period, day) {
    if (period === 'alltime') return 'Alle dagpunten per account, inclusief gekoppelde gastvluchten.';
    const week = period === 'week' || period === 'lastweek';
    const reward = week ? '50 druppels na zondag' : '10 druppels na 00.00 uur';
    return (week ? 'Week van ' : '') + dateLabel(day) + ' · #1 met account krijgt ' + reward + '.';
  }

  async function open(period = 'today', offset = 0, restore) {
    const tabs = Object.entries(periods).map(([id, title]) =>
      `<button data-action="period" data-period="${id}" class="small" aria-pressed="${period === id}">${title}</button>`
    ).join('');
    dialog('Klassement', `<div class="buttons tabs periods">${tabs}</div><div id="rows" aria-live="polite">Laden…</div>`);
    const target = modal.querySelector('#rows');
    modal.scrollTop = 0;
    modal.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    function render(data) {
      const { rows: list = [], total = list.length, limit = 20 } = data;
      const page = (label, start) => `<button class="small" data-action="page" data-start="${start}" ${start < 0 || start >= total ? 'disabled' : ''}>${label}</button>`;
      const controls = !data.partial && (total > limit || offset)
        ? `<div class="rank-pages">${page('‹ Vorige', offset-limit)}<span>${offset+1}–${Math.min(offset+limit,total)} / ${total}</span>${page('Volgende ›', offset+limit)}</div>` : '';
      const info = data.partial ? 'Stand bij de landing · wordt bijgewerkt…' : periodInfo(period, data.day);
      target.innerHTML = `<div class="sub">${info}</div>
        <div class="rank-caption">${fmt(total)} ${total === 1 ? 'speler' : 'spelers'}${total ? '<span>Tik op een naam voor de vliegpas</span>' : ''}</div>
        ${list.length ? rows(list, 'board', period, offset, data.pinned) : '<p>Nog geen scores voor deze periode.</p>'}${controls}`;
      paint(target);
      if (restore) {
        target.querySelector(`[data-index="${restore.index}"]`)?.focus({ preventScroll: true });
        modal.scrollTop = restore.scroll;
      }
    }
    const saved = cachedBoard(period, offset);
    if (saved) render(saved);
    try {
      const data = await standings(period, offset);
      if (!target.isConnected || !modal.open || saved === data) return;
      if (!saved || (!target.matches(':focus-within') && !target.matches(':active'))) render(data);
    } catch {
      if (saved) target.querySelector('.sub').textContent = 'Laatste bekende stand · tik op de periode om te vernieuwen.';
      else target.textContent = 'Laden mislukt. Tik op de periode om opnieuw te proberen.';
    }
  }

  function show(button, waiting = false) {
    const { view, index } = button.dataset;
    const { list, period, offset } = views.get(view);
    current = { row: list[index], period, offset, index, scroll: modal.scrollTop, fromBoard: view === 'board' };
    if (!waiting) return showPass();
    // The initial dock snapshot contains only names, scores and outfits.
    // Never open another pilot if positions change while status is loading.
    const selected = current;
    dialog('Vliegpas', '<p role="status">Vliegpas ophalen…</p>');
    const status = modal.querySelector('[role=status]');
    standings().then(data => {
      if (!modal.open || !status.isConnected || current !== selected) return;
      const row = data.rows.find(r => r.name === selected.row.name && r.score === selected.row.score);
      if (!row) return open();
      current.row = row;
      showPass();
    }).catch(() => { status.textContent = 'Vliegpas niet beschikbaar. Probeer het opnieuw.'; });
  }
  function showPass(backFromAlbum = false) {
    const { row, period, fromBoard } = current;
    const { name, score, place, card, me } = row;
    const gear = outfit(row);
    const items = ['pilot', 'balloon', 'basket'].map(slot =>
      stock()?.find(item => item.slot === slot && item.id === gear[slot])?.name,
    ).filter(Boolean);
    const outfitLabel = items.length ? `<div class="pass-outfit">${items.map(escapeText).join(' · ')}</div>` : '';
    const back = `<button class="small" data-action="backBoard">‹ ${fromBoard ? 'Terug naar klassement' : 'Bekijk klassement'}</button>`;
    const title = escapeText(name) + (me ? ' (jij)' : '');
    if (card?.medals) {
      const medals = current.medals ??= card.medals.map(([id, value, goal]) => ({ id, value, goal }));
      const p = { stats: card, wins: card.wins, collectionSize: card.collectionSize, medals, equipped: gear };
      const rank = `${periods[period]} #${fmt(place)} · ${fmt(score)} pt`;
      dialog('Vliegpas', `<div class="passport public-pass">
        ${flightPass(p, title, null, rank)}${outfitLabel}${back}</div>`);
      activatePass(modal, p, effect);
      modal.scrollTop = backFromAlbum ? current.passScroll : 0;
      modal.querySelector(backFromAlbum ? '.album-link' : '.pass-pilot').focus({ preventScroll: true });
      return;
    }
    dialog('Vliegpas', `<div class="public-pass">
      <div class="pass-sky"><canvas width="64" height="80" aria-hidden="true"></canvas>
        <div><h3>${title}</h3>
        <span>${periods[period]}</span><strong>${medal(place)} ${fmt(score)} pt</strong></div>
      </div>
      ${outfitLabel}
      <p>Gastnamen wisselen per dag of week. Alleen de score van deze periode telt hier mee.</p>
      ${back}
    </div>`);
    modal.scrollTop = 0;
    greet(modal.querySelector('.public-pass canvas'), gear);
    modal.querySelector('[data-action=backBoard]').focus({ preventScroll: true });
  }
  function showMedals() {
    current.passScroll = modal.scrollTop;
    dialog('Prestaties', publicAlbum(escapeText(current.row.name), current.medals), 'medal');
    modal.scrollTop = 0;
    modal.querySelector('.award-list').focus({ preventScroll: true });
  }
  return {
    sign, rows, refresh, open, show, paint, paintDock, flight, showMedals,
    backToPass: () => showPass(true),
    back: () => open(current.period, current.offset, current.fromBoard && current),
    page: offset => open(views.get('board').period, offset),
  };
}

// Only the large pilot waves. Stop after the greeting or when the dialog closes.
export function greet(canvas, gear) {
  const ctx = canvas.getContext('2d');
  const start = performance.now();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = -Infinity;
  function draw(now) {
    if (!canvas.isConnected || !canvas.closest('dialog').open) return;
    const age = (now - start) / 1400;
    if (reduced || age >= 1) return paintPilot(ctx, 0.3, 'idle', 0, 0, gear);
    if (now - last >= 60) {
      paintPilot(ctx, age, 'wave', age, 0, gear);
      last = now;
    }
    requestAnimationFrame(draw);
  }
  draw(start);
}
