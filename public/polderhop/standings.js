import { paintPilot } from './pilot.js';

const periods = {
  today: 'Vandaag', yesterday: 'Gisteren', week: 'Deze week',
  lastweek: 'Vorige week', alltime: 'Aller tijden',
};
const fmt = n => n.toLocaleString('nl-NL');
const medal = n => `<strong class="place podium-${n}">${n <= 3 ? n : '#' + n}</strong>`;

export function scoreboards({ dialog, modal, standings, badge, dateLabel, escapeText }) {
  const views = new Map();
  let current;
  function rows(list, source = 'finish', period = 'today', offset = 0, pinned = false) {
    views.set(source, { list, period, offset });
    return list.map(({ place, name, me, score, card }, i) => {
      const mini = source === 'dock';
      const attrs = `data-action="pilotCard" data-view="${source}" data-index="${i}"`;
      const who = escapeText(name) + (me ? ' (jij)' : '');
      const style = 'pilot-row' + (me ? ' me' : '') + (place === 1 ? ' leading' : '');
      if (mini) return `<div class="${style}">${medal(place)}<button ${attrs}>${who}</button><span>${score} pt</span></div>`;
      return `<button ${attrs} class="${style}${pinned && i === list.length - 1 ? ' pinned' : ''}">
        ${medal(place)}${source === 'board' && card ? '<canvas width="42" height="28" aria-hidden="true"></canvas>' : ''}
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
      <div class="dock-list"></div>
    </aside>`;
  }
  async function refresh() {
    const target = document.querySelector('.dock-list');
    if (!target || !target.offsetWidth || document.hidden || target.matches(':focus-within')) return;
    try {
      const data = await standings('today', 0, true);
      if (!target.isConnected || target.matches(':focus-within')) return;
      target.innerHTML = data.rows?.length
        ? rows(data.rows.slice(0, 3), 'dock')
        : '<p>Vlieg jij als eerste?</p>';
    } catch {
      if (!target.children.length) target.innerHTML = '<p>Bekijk de dagstand ›</p>';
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
    try {
      const data = await standings(period, offset);
      if (!target.isConnected || !modal.open) return;
      const { rows: list = [], total = list.length, limit = 20 } = data;
      const page = (label, start) => `<button class="small" data-action="page" data-start="${start}" ${start < 0 || start >= total ? 'disabled' : ''}>${label}</button>`;
      const controls = total > limit || offset
        ? `<div class="rank-pages">${page('‹ Vorige', offset-limit)}<span>${offset+1}–${Math.min(offset+limit,total)} / ${total}</span>${page('Volgende ›', offset+limit)}</div>` : '';
      target.innerHTML = `<div class="sub">${periodInfo(period, data.day)}</div>
        <div class="rank-caption">${fmt(total)} ${total === 1 ? 'speler' : 'spelers'}${total ? '<span>Tik op een naam voor de vliegpas</span>' : ''}</div>
        ${list.length ? rows(list, 'board', period, offset, data.pinned) : '<p>Nog geen scores voor deze periode.</p>'}${controls}`;
      for (const canvas of target.querySelectorAll('canvas')) {
        const { card } = list[canvas.parentNode.dataset.index];
        const ctx = canvas.getContext('2d');
        ctx.translate(-11, -40);
        paintPilot(ctx, 0.3, 'idle', 0, 0, card.equipped);
      }
      if (restore) {
        target.querySelector(`[data-index="${restore.index}"]`)?.focus({ preventScroll: true });
        modal.scrollTop = restore.scroll;
      }
    } catch {
      target.textContent = 'Laden mislukt. Tik op de periode om opnieuw te proberen.';
    }
  }

  function show(button) {
    const { view, index } = button.dataset;
    const { list, period, offset } = views.get(view);
    const { name, score, place, card, me } = list[index];
    current = { period, offset, index, scroll: modal.scrollTop, fromBoard: view === 'board' };
    const stats = card && [
      ['Dagvluchten', fmt(card.days)], ['Dagrecord', fmt(card.best) + ' pt'],
      ['Gemiddeld', fmt(Math.round(card.points / card.days)) + ' pt'], ['Totaal', fmt(card.points) + ' pt'],
      ['Langste reeks', fmt(card.streak) + (card.streak === 1 ? ' dag' : ' dagen')], ['100 punten', fmt(card.stars) + '×'],
    ];
    dialog('Vliegpas', `<div class="public-pass">
      <div class="pass-sky"><canvas width="64" height="80" aria-hidden="true"></canvas>
        <div><h3>${escapeText(name)}${me ? ' (jij)' : ''}</h3>
        <span>${periods[period]}</span><strong>${medal(place)} ${fmt(score)} pt</strong></div>
      </div>
      ${card ? `<dl>${stats.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`
        : '<p>Alleen de score van deze periode is zichtbaar. Gastnamen wisselen per dag of week.</p>'}
      <button class="small" data-action="backBoard">‹ ${current.fromBoard ? 'Terug naar klassement' : 'Bekijk klassement'}</button>
    </div>`);
    modal.scrollTop = 0;
    paintPilot(modal.querySelector('.public-pass canvas').getContext('2d'), 0.3, 'idle', 0, 0, card?.equipped);
    modal.querySelector('[data-action=backBoard]').focus({ preventScroll: true });
  }
  return {
    sign, rows, refresh, open, show,
    back: () => open(current.period, current.offset, current.fromBoard && current),
    page: offset => open(views.get('board').period, offset),
  };
}
