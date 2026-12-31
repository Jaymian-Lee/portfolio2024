import { scoreboards, greet } from './standings.js';
import { flightPass, activatePass } from './flightpass.js';
import { portrait, flag, arrivalCard, animatePilot, openAlbum } from './medals.js';
import { store, stall, earnings, drops, drop } from './shop.js';
import { visit } from './chat.js';
import { showGoogle } from './google.js';
import { usePasskey } from './profile.js';
import { panorama } from './sky.js';
import { localDay, scenery } from './seasons.js';
import { ribbon, tint } from './almanac.js';
import { pilotAnimator } from './pilot.js';
import { practiceFlight, practiceHistory, historyKey } from './practice.mjs';
import { gameRequest, homeRequest } from './request.js';
const $ = (s) => document.querySelector(s);
const main = $('main'),
  modal = $('dialog'),
  world = $('#world');
const badge = (name) => `<svg class="sprite" aria-hidden="true"><use href="badges.svg#${name}"/></svg>`;
const actionIcons = { daily: 'balloon', practice: 'plane', board: 'cup' };
const btn = (a, label, c = '') =>
  `<button type="button" class="${c}" data-action="${a}">${actionIcons[a] ? badge(actionIcons[a]) : ''}${label}</button>`;
const dateLabel = (day) =>
  new Date(day + 'T12:00Z')
    .toLocaleDateString('nl-NL', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Europe/Amsterdam',
    })
    .replace('.', '');
let sound = true,
  state,
  daily,
  timer,
  toastTimeout,
  busy = false,
  deadline = 0,
  retryExpiryAt = 0,
  boardVersion = 0,
  mode = 'daily';
try {
  sound = localStorage.phSound !== 'off';
} catch {}
function icon() {
  $('#sound').setAttribute('aria-pressed', String(sound));
  $('#sound').innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M1 8h5l7-6v20l-7-6H1z"/><path fill="none" stroke="currentColor" stroke-width="2.5" d="' +
    (sound ? 'M16 7q5 5 0 10M19 3q8 9 0 18' : 'M16 9l7 7m0-7-7 7') +
    '"/></svg>';
}
icon();
// The first live AudioContext can synchronously wait for the output device.
// Play short, locally synthesized effects through the asynchronous media pipeline.
const clips = new Map();
function effect(type, level = 0) {
  if (!sound) return;
  const key = (type || 'tap') + (level >= 4 ? level : '');
  if (!clips.has(key)) clips.set(key, soundEffect(type, level));
  const audio = clips.get(key);
  if (!audio.paused) audio.currentTime = 0;
  audio.play().catch(() => {});
}
function soundEffect(type, level) {
  const rate = 22050,
    wind = level >= 4,
    jump = type === 'jump';
  const size = Math.ceil(rate * (wind ? 0.98 : 0.26));
  const buffer = new ArrayBuffer(44 + size * 2);
  const bytes = new DataView(buffer);
  // Mono PCM WAV, cached once per sound.
  for (const [at, text] of [
    [0, 'RIFF'],
    [8, 'WAVEfmt '],
    [36, 'data'],
  ])
    for (let i = 0; i < text.length; i++) bytes.setUint8(at + i, text.charCodeAt(i));
  for (const [at, n] of [
    [4, buffer.byteLength - 8],
    [16, 16],
    [24, rate],
    [28, rate * 2],
    [40, size * 2],
  ])
    bytes.setUint32(at, n, true);
  for (const [at, n] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    bytes.setUint16(at, n, true);
  const from = jump ? 210 : 490,
    to = type === 'miss' ? 70 : jump ? 920 : 730;
  let phase = 0,
    noise = 0;
  for (let i = 0; i < size; i++) {
    const t = i / rate;
    let v = 0;
    if (t < 0.24) {
      phase += (from * (to / from) ** Math.min(1, t / 0.15)) / rate;
      const tone = Math.sin(phase * 2 * Math.PI);
      v = (jump ? (2 * Math.asin(tone)) / Math.PI : tone) * 0.12 * (1 / 1200) ** (t / 0.24);
    }
    if (wind) {
      const shape = Math.max(0, Math.min(t / 0.4, (0.97 - t) / 0.57));
      noise += (Math.random() * 2 - 1 - noise) * (0.05 + shape ** 3 * 0.43);
      v += noise * shape ** 3 * level * 0.035;
    }
    bytes.setInt16(44 + i * 2, Math.round(v * 32767), true);
  }
  return new Audio(URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' })));
}
$('#sound').onclick = () => {
  sound = !sound;
  icon();
  effect();
  try {
    localStorage.phSound = sound ? 'on' : 'off';
  } catch {}
};
function toast(text) {
  const t = $('#toast');
  t.hidden = false;
  t.textContent = text;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => (t.hidden = true), 3200);
}
let catalog;
const boards = new Map();
const dockKey = 'ph:today:top3';
function resetBoards() {
  boards.clear();
  try { sessionStorage.removeItem(dockKey); } catch { /* Storage is optional. */ }
}
// A reload can paint the public sign immediately. Never persist the viewer
// flag, account stats, wallet or the rest of the leaderboard.
function dockSnapshot() {
  try {
    const data = JSON.parse(sessionStorage.getItem(dockKey));
    const age = Date.now() - data?.at;
    if (data?.day === localDay() && age >= 0 && age < 60000 &&
        Array.isArray(data.rows) && data.rows.length <= 3 && data.rows.every(r =>
          typeof r?.name === 'string' && Number.isInteger(r.place) && Number.isInteger(r.score)))
      return data;
    sessionStorage.removeItem(dockKey);
  } catch { /* First visit or private browsing. */ }
}
function saveBoard(entry, data, period, offset) {
  entry.data = data;
  entry.until = performance.now() + (period === 'yesterday' || period === 'lastweek' ? 60000 : 10000);
  if (period === 'today' && !offset && boards.get(boardKey(period, offset)) === entry) {
    const rows = data.rows.slice(0, 3).map(({ name, place, score, equipped, card }) =>
      ({ name, place, score, equipped: card?.equipped || equipped }));
    try { sessionStorage.setItem(dockKey, JSON.stringify({ day: data.day, at: Date.now(), rows })); }
    catch { /* Storage is optional. */ }
  }
  return data;
}
// The dock and the dialog share the first page. Keep snapshots in memory
// only, scoped to this session and the Amsterdam day.
const boardKey = (period, offset) => [localDay(), period, offset].join('/');
function cachedBoard(period, offset) {
  const saved = boards.get(boardKey(period, offset))?.data;
  if (saved) return saved;
  if (period === 'today' && !offset && daily?.day === localDay() && daily.report?.top?.length)
    return { day: daily.day, rows: daily.report.top, total: daily.report.total, partial: true };
}
function standings(period = 'today', offset = 0, background = false) {
  // An early tap can open the dialog while the initial request is still in
  // flight. Wait for its page instead of starting a second guest session.
  if (!state && busy) return startup.then(() => boards.get(boardKey(period, offset))?.data ||
    api('board', { yesterday: false, week: false, offset: 0 }));
  const key = boardKey(period, offset);
  const yesterday = period === 'yesterday' || period === 'lastweek';
  const week = period === 'week' || period === 'lastweek';
  const entry = boards.get(key) || {};
  if (entry.pending) return entry.pending;
  if (entry.data && performance.now() < entry.until) return Promise.resolve(entry.data);
  if (boards.size >= 24 && !boards.has(key)) boards.delete(boards.keys().next().value);
  boards.set(key, entry);
  entry.pending = api('board', { yesterday, week, allTime: period === 'alltime', offset, background })
    .then(data => saveBoard(entry, data, period, offset))
    .finally(() => { entry.pending = null; });
  return entry.pending;
}
async function api(action, extra = {}, abort) {
  // The catalogue is public and stable for this version. All purchases and
  // equips still go to the server, which returns a fresh balance and inventory.
  if (action === 'shop' && catalog && progress) return { catalog, progress };
  const response = await gameRequest({ action, mode, ...extra }, abort);
  if (response.catalog) catalog = response.catalog;
  return response;
}
// Start the session while the first frame is built.
const startup = window.polderhopHome || homeRequest();
delete window.polderhopHome;
const pilot = $('#pilot');
const koos = $('#koos');
let progress;
let today = scenery(localDay()), motif;
const react = pilotAnimator(koos, () => ({ ...progress?.equipped, motif }));
function updateProgress(p) {
  const changed = ['pilot', 'balloon', 'basket'].some(slot => p.equipped?.[slot] !== progress?.equipped?.[slot]);
  progress = p;
  if (changed) {
    resetBoards();
    leaders.paint(main);
  }
  queueMicrotask(showPrizes);
  const boat = $('.stall');
  if (boat) stall(progress, boat);
  for (const b of document.querySelectorAll('.loot'))
    b.outerHTML = earnings(state.reward, progress, mode === 'practice');
  if ($('.pilot-awards')) {
    $('.pilot-awards').outerHTML = arrivalCard(p, [], mode === 'practice');
  }
  if ($('.player')) $('.player').outerHTML = playerButton(daily?.profile);
  animatePilot(p);
  react('wave', 1100);
}
async function shop(gift, preview) {
  const version = ++boardVersion;
  dialog('De Luchtkraam', '<div id="shop">Even uitpakken…</div>');
  modal.scrollTop = 0;
  try {
    const s = await api('shop');
    if (version !== boardVersion || !modal.open || !$('#shop')) return;
    if (s.progress !== progress) updateProgress(s.progress);
    store({
      root: $('#shop'),
      api,
      effect,
      update: updateProgress,
      gift,
      preview,
      ...s,
    });
    $('#shop [data-slot][aria-pressed=true]')?.focus({ preventScroll: true });
  } catch (e) {
    if ($('#shop')) $('#shop').textContent = e.message;
  }
}
// Keep the balloon near the horizon as the height of both panels changes.
// On phones the software keyboard may cover part of the layout viewport.
function fitScreen() {
  const viewport = window.visualViewport;
  const keyboard = viewport && Math.abs(viewport.scale - 1) < 0.01 && innerHeight - viewport.height > 110;
  world.toggleAttribute('data-keyboard', keyboard);
  world.toggleAttribute('data-short', keyboard ? viewport.height < 350 : innerHeight < 280);
  const root = document.documentElement.style;
  root.setProperty('--available', keyboard ? Math.floor(viewport.height) + 'px' : '100dvh');
  root.setProperty('--view-top', keyboard ? viewport.offsetTop + 'px' : '0px');
  if (keyboard && modal.open && modal.contains(document.activeElement)) {
    document.activeElement.scrollIntoView({ block: 'nearest' });
  }
}
window.visualViewport?.addEventListener('resize', fitScreen);
window.visualViewport?.addEventListener('scroll', () => {
  if (world.hasAttribute('data-keyboard')) {
    document.documentElement.style.setProperty('--view-top', window.visualViewport.offsetTop + 'px');
  }
});
fitScreen();
const positionPilot = new ResizeObserver(() => {
  const clearance = (pilot.clientHeight - koos.clientHeight) / 2;
  const margin = clearance - 12;
  const shift = world.clientHeight * 0.49 - pilot.offsetTop - pilot.clientHeight * 0.5;
  const offset = margin > 0 ? Math.max(-margin, Math.min(margin, shift)) : 0;
  pilot.style.translate = '0 ' + offset + 'px';
  // Allow for the stretch at the peak of the launch, even on a short screen.
  pilot.style.setProperty('--lift', Math.max(0, clearance + offset - koos.clientHeight * 0.16 - 3) + 'px');
});
positionPilot.observe(pilot);
positionPilot.observe(koos);
const escapeText = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const number = (n) => n.toLocaleString('nl-NL');
// The server chooses a single scale for the entire flight, including resumed games.
const scale = () => (mode === 'practice' ? state : daily)?.scale ?? [0, 5, 10, 15, 20, 25, 30];
const tier = (points) => scale().indexOf(points);
const maximum = () => scale().at(-1);
const ceiling = () => maximum() * 7;
const alt = (s) => number(s.score * 10) + ' m';
const {ascend, changeTheme} = panorama($('#land'),today);
function decorate(scene) {
  tint(scene);
  changeTheme(scene);
  motif = scene.effects.includes('orange') ? 'crown' : scene.effects.includes('hearts') ? 'heart'
    : scene.night ? 'star' : scene.symbol === 'flower' ? 'tulip' : scene.symbol;
  react('idle');
}
decorate(today);
const zone = (score) => {
  const progress = score / ceiling();
  return progress < 0.07
    ? 'De polder'
    : progress < 0.21
      ? 'Wolkenzee'
      : progress < 0.36
        ? 'Avondrood'
        : progress < 0.5
          ? 'Maanlicht'
          : progress < 0.72
            ? 'Noorderlicht'
            : progress < 0.88
              ? 'Sterrenhemel'
              : 'De Melkweg';
};
function fly(s, earned = 0) {
  const level = tier(earned);
  ascend(s.score / ceiling(), level);
  world.style.setProperty('--height', s.score / ceiling());
  $('#zone').textContent = zone(s.score);
  $('#altitude').textContent = alt(s);
  pilot.querySelector('b')?.remove();
  pilot.classList.remove('rise', 'boost');
  delete pilot.dataset.tier;
  if (earned) {
    pilot.classList.add('rise');
    if (level >= 4) {
      pilot.classList.add('boost');
      pilot.dataset.tier = level;
      pilot.style.setProperty('--power', level / 6);
    }
    const b = document.createElement('b');
    b.textContent = '+' + number(earned * 10) + ' m';
    pilot.append(b);
  }
}
const leaders = scoreboards({
  dialog, modal, standings, cachedBoard, badge, dateLabel, escapeText, effect,
  ownOutfit: () => progress?.equipped, stock: () => catalog,
});
function home() {
  practice = null;
  if (daily && daily.day === localDay()) preloadPractice();
  cancelPreview();
  clearInterval(timer);
  koos.disabled = false;
  react('home');
  mode = 'daily';
  world.className = '';
  const label =
    daily?.phase === 'finish'
      ? 'Bekijk je vlucht'
      : daily && daily.phase !== 'home'
        ? 'Vlieg verder'
        : 'Start dagvlucht';
  main.innerHTML = `<div class="home"><div class="title">
    ${ribbon(today)}
    <h1>Polder<span>hop</span></h1>
    <p>Hoe zeldzamer je antwoord, hoe hoger je vliegt.</p>
    </div>
    ${stall(progress)}${leaders.sign()}<div class="menu panel">
      <div class="tag">7 vragen ${badge('tulip')} 30 seconden per vraag</div>
      ${btn('daily', label, 'primary')}
      ${btn('practice', 'Vrij oefenen', 'practice')}
      <button class="compact-board" data-action="board" aria-label="Klassement" title="Klassement">${badge('cup')}</button>
    ${playerButton(daily?.profile)}
    </div></div>`;
  animatePilot(progress);
  fly({ score: 0 });
  if (daily) leaders.refresh();
  else leaders.paintDock(dockSnapshot());
  queueMicrotask(showPrizes);
}
const symbol = (points) => ['×', '•', '+', '▲', '◆', '✦', '★'][tier(points)];
function hud(s) {
  const n = s.history.length,
    asking = s.phase === 'ask',
    q = asking ? s.question : s.history.at(-1);
  const dots = Array.from({ length: s.total }, (_, i) => {
    const r = s.history[i];
    return r
      ? `<i data-tier="${tier(r.points)}" title="${r.label}">${symbol(r.points)}</i>`
      : `<i class="${i === n && asking ? 'active' : ''}"></i>`;
  }).join('');
  return `<section class="panel card">
  <div class="status"><div class="steps">${dots}</div><span class="points">${s.score} <small>pt</small></span></div>
  <div class="tag">${mode === 'practice' ? 'Oefenen · ' : ''}${q.tag} · Vraag ${n + Number(asking)} van ${s.total}</div>
  <h2>${q.title}</h2>
  ${asking ? `<p class="sub">${q.sub}</p><div class="timing"><div class="meter"><i></i></div><strong id="clock"></strong></div>` : ''}</section>`;
}
const helpText = matchMedia('(pointer: coarse)').matches
  ? 'Tik op een suggestie om aan te vullen'
  : btn('complete', 'Tab') + ' vul aan · Enter verstuurt';
const hints = new Map();
let previewTimer, previewRequest, previewVersion = 0;
function cancelPreview() {
  clearTimeout(previewTimer);
  previewRequest?.controller.abort();
  previewRequest = null;
  previewVersion++;
  $('#suggestion')?.remove();
}
function requestHint(answer, turn) {
  if (previewRequest?.answer === answer) return previewRequest.promise;
  previewRequest?.controller.abort();
  const controller = new AbortController();
  const promise = api('complete', { answer, turn, preview: true, check: true }, controller.signal)
    .then((s) => {
      if (controller.signal.aborted || s.turn !== turn || !s.feedback) return;
      if (hints.size >= 100) hints.delete(hints.keys().next().value);
      hints.set(answer, s);
      return s;
    })
    .finally(() => {
      if (previewRequest?.controller === controller) previewRequest = null;
    });
  previewRequest = { answer, controller, promise };
  return promise;
}
// Tab shares the live suggestion. Neither path locks Enter or changes the clock.
function preview(input, turn, explicit = false, bulk = false) {
  clearTimeout(previewTimer);
  const version = ++previewVersion;
  const answer = input.value;
  const current = () => input.isConnected && version === previewVersion && answer === input.value;
  if (!explicit && answer.trim().length < 2) return;
  if (explicit && !answer.trim()) return feedback({ error: 'Typ eerst een antwoord!' });
  async function show() {
    if (!current() || busy) return;
    try {
      // Automatic checks share one network slot. Keep only the latest edit
      // waiting behind an in-flight check. Tab and submit bypass that queue.
      if (!explicit && !hints.has(answer) && previewRequest && previewRequest.answer !== answer) {
        await previewRequest.promise.catch(() => {});
        if (!current() || busy) return;
      }
      const s = practice ? practice.check(answer) : hints.get(answer) || await requestHint(answer, turn);
      if (!current() || !s) return;
      if (explicit) return feedback(s.feedback);
      // Server-checked exact match, without disclosing rarity or reserving points.
      if (s.exact && s.feedback.suggestion && performance.now() < deadline) {
        const message = $('#message');
        const name = s.feedback.suggestion;
        message.className = 'confirm';
        message.textContent = name.toLowerCase() === answer.trim().toLowerCase()
          ? 'Herkend! Druk op Enter of Vlieg!'
          : 'Herkend als ' + name;
        return;
      }
      const suggestion = s.feedback.suggestion;
      if (!suggestion || suggestion.toLowerCase() === answer.trim().toLowerCase()) return;
      const item = document.createElement('button');
      item.type = 'button';
      item.id = 'suggestion';
      item.textContent = suggestion;
      item.setAttribute('aria-label', 'Vul aan met ' + suggestion);
      item.onpointerdown = (e) => e.preventDefault();
      item.onclick = () => feedback({ suggestion });
      $('#message').replaceChildren(item);
    } catch (error) {
      if (explicit && current()) toast(error.message);
    }
  }
  if (practice || explicit || hints.has(answer)) return show();
  // Ordinary typing often takes 80–150 ms per key. A 65 ms debounce sent
  // almost every prefix, even when the user never paused for a suggestion.
  previewTimer = setTimeout(show, bulk ? 12 : 180);
}
function ask(s) {
  cancelPreview();
  hints.clear();
  react('ask');
  main.innerHTML =
    hud(s) +
    `<section class="panel dock">
    <form class="ask" novalidate><input enterkeyhint="send" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="80" aria-label="Je antwoord" aria-describedby="message" aria-autocomplete="inline" placeholder="Typ je antwoord…" required><button class="primary">Vlieg!</button></form>
    <div id="message" aria-live="polite">${helpText}</div></section>`;
  const input = $('.ask input'),
    bar = $('.meter i'),
    clock = $('#clock'),
    message = $('#message');
  input.focus({ preventScroll: true });
  input.oninput = (e) => {
    react('type', 720);
    input.removeAttribute('aria-invalid');
    input.form.className = 'ask';
    if (message.className || message.firstElementChild?.id === 'suggestion' || !message.firstElementChild) {
      message.className = '';
      message.innerHTML = helpText;
    }
    if (!busy && !e.isComposing) preview(input, s.turn, false, e.data?.length > 1);
  };
  input.onkeydown = (e) => {
    if (
      (e.key === 'Tab' ||
        (e.key === 'ArrowRight' && $('#suggestion') && input.selectionStart === input.value.length)) &&
      !e.shiftKey &&
      input.value.trim() &&
      !$('.ask').classList.contains('fix') &&
      !$('.ask').classList.contains('bad')
    ) {
      e.preventDefault();
      if (!busy) preview(input, s.turn, true);
    }
  };
  $('.ask').onsubmit = (e) => {
    e.preventDefault();
    if (!input.value.trim()) return feedback({ error: 'Typ eerst een antwoord!' });
    if (busy) {
      queuedAnswer = { input, answer: input.value };
      return;
    }
    if (practice) return submitPractice(input.value);
    // Reuse a negative check only within this question. Every possible score
    // still goes to the server, including aliases normalized to a different word.
    const hint = hints.get(input.value);
    if (hint?.exact === false && performance.now() < deadline) return feedback(hint.feedback);
    message.className = hint?.exact ? 'confirm' : '';
    message.textContent = hint?.exact ? 'Herkend! Score opslaan…' : 'Antwoord versturen…';
    send('answer', { answer: input.value });
  };
  deadline = performance.now() + s.remaining;
  retryExpiryAt = 0;
  let warned = false;
  function tick() {
    const time = Math.max(0, deadline - performance.now());
    const nextClock = Math.ceil(time / 1000) + ' s';
    if (clock.textContent !== nextClock) clock.textContent = nextClock;
    bar.style.transform = 'scaleX(' + time / 30000 + ')';
    if (time < 6500 && !warned) {
      react('hurry', 1600);
      warned = true;
      bar.style.background = '#f36540';
      clock.className = 'urgent';
    }
    if (!time && !busy && performance.now() >= retryExpiryAt) {
      if (practice) return submitPractice('');
      send('status', { expired: true });
    }
  }
  clearInterval(timer);
  timer = setInterval(tick, 100);
  tick();
}
function feedback(f) {
  cancelPreview();
  const input = $('.ask input'),
    msg = $('#message'),
    form = $('.ask');
  if (!input) return;
  const repeat = form.classList.contains('bad') && !f.suggestion;
  form.className = 'ask';
  if (repeat) void form.offsetWidth;
  if (f.suggestion) {
    react('hint', 950);
    input.removeAttribute('aria-invalid');
    input.value = f.suggestion;
    msg.textContent = 'Bedoel je dit? Druk op Enter of Vlieg!';
    msg.className = 'confirm';
    form.classList.add('fix');
    effect();
  } else {
    react('miss', 760);
    input.setAttribute('aria-invalid', 'true');
    msg.textContent = f.error;
    msg.className = 'alert';
    form.classList.add('bad');
    effect('miss');
    input.select();
  }
  input.focus({ preventScroll: true });
}
function result(s) {
  const r = s.history.at(-1),
    v = r.points;
  const level = tier(v);
  react(level >= 4 ? 'rare' : v ? 'win' : 'timeout', level >= 4 ? 1850 : 1400, level);
  main.innerHTML =
    hud(s) +
    `<section class="panel dock result" data-tier="${level}" aria-live="polite">
    <div class="rating"><strong>${badge(v ? 'medal' : 'hourglass')}${r.label}</strong><span>+${v} pt</span></div>
    <p>${v ? `<b>${escapeText(r.answer)}</b> · Je stijgt ${number(v * 10)} meter!` : 'Je blijft op ' + alt(s) + '.'}</p>
    <div class="samples" style="--ticks:${maximum() === 30 ? 6 : 10}" aria-label="Voorbeelden per zeldzaamheid">${(
      s.examples || []
    )
      .map(
        (x) => `
      <div data-tier="${tier(x.points)}" class="${v === x.points ? 'selected' : ''}">
        <span>${symbol(x.points)} <i>${x.label}</i></span>
        <span>${escapeText(x.name)}${v === x.points ? ' (jij)' : ''}</span>
        <em style="--pct:${(x.points / maximum()) * 100}%"></em>
        <b>${x.points} pt</b>
      </div>`,
      )
      .join('')}</div>
    ${btn('next', s.phase === 'finish' ? 'Bekijk uitslag' : 'Volgende vraag', 'primary')}
    </section>`;
  $('[data-action=next]').focus({ preventScroll: true });
}
function details(r, i) {
  return `<details data-tier="${tier(r.points)}"><summary><span class="stop">${i + 1}</span><span class="reply"><small>${r.title}</small><strong>${escapeText(r.answer || 'Tijd om')}</strong></span>
      <span class="badge">${symbol(r.points)} ${r.label}</span><b>+${r.points}</b></summary><article></article></details>`;
}
function columns(items, label) {
  items.sort((a, b) => a.points - b.points);
  const peak = Math.max(1, items.at(-1).points);
  return `<ol class="flight-bars" aria-label="${label}">${items.map(({ points, value, name, note, mine, pilotIndex }) =>
    `<li${mine ? ' class="own-bar"' : ''}>
      <div class="bar-track"><div class="bar-fill" style="height:${points / peak * 100}%"><b>${value}${pilotIndex == null ? '' : leaders.flight(pilotIndex)}</b></div></div>
      <span>${escapeText(name)}${mine && name !== 'Jij' ? ' · jij' : ''}</span>
      <em>${note}</em>
    </li>`).join('')}</ol>`;
}
function showOwnBar(container) {
  const bar = container.querySelector('.own-bar');
  if (!bar) return;
  const list = bar.parentElement;
  if (list.scrollWidth > list.clientWidth)
    list.scrollLeft = bar.offsetLeft - (list.clientWidth - bar.offsetWidth) / 2;
}
function answerDetails(s, r, i) {
  const d = s.report.breakdown[i], n = s.report.total;
  const example = `<p class="best-example"><span>${symbol(maximum())} Voor ${maximum()} pt</span> <strong>${escapeText(d.example)}</strong></p>`;
  if (!n) return example;
  const rows = [...d.rows];
  if (n > d.correct) rows.push({ name: 'Tijd om', count: n - d.correct, points: 0 });
  const fewest = d.rows[0]?.count;
  const rare = d.rows.filter(x => x.count === fewest);
  // When all answers are tied the chart already shows that, without repeating every name.
  const least = rare.length && rare.length < d.rows.length
    ? `<p class="least-picked">Minst gekozen · ${rare.slice(0, 3).map(x => escapeText(x.name)).join(', ')}${rare.length > 3 ? ' en ' + (rare.length - 3) + ' andere' : ''} (${fewest}×)</p>`
    : '';
  return `${example}
    <h4>Antwoorden vandaag <span>${n} ${n === 1 ? 'speler' : 'spelers'}</span></h4>
    ${columns(rows.map(x => ({
      points: x.points, value: x.points + ' pt', name: x.name,
      mine: x.points ? x.name === r.answer : !r.answer,
      note: x.count + '× · ' + Math.round(100 * x.count / n) + '%',
    })), 'Antwoorden op volgorde van punten')}${least}`;
}
function chart(report, score) {
  const { distribution, total, top = [] } = report;
  if (!total || !distribution) return '';
  const avg = distribution.reduce((sum, count, i) => sum + count * i * 5, 0) / total;
  // The API only names the top ten. For larger groups use every occupied
  // score, including ties and players outside the leaderboard.
  const flights = top.length === total
    ? top.map((r, pilotIndex) => ({ points: r.score, name: r.me ? 'Jij' : r.name, mine: r.me, pilotIndex }))
    : distribution.flatMap((count, i) => count ? [{
        points: i * 5, name: count + (count === 1 ? ' speler' : ' spelers'), mine: i * 5 === score,
      }] : []);
  return `<div class="chart">${columns(flights.map(item => ({
      ...item, value: alt({ score: item.points }), note: item.points + ' pt',
    })), 'Vlieghoogte van laag naar hoog')}
    <p>Gemiddelde hoogte <strong>${number(Math.round(avg * 10))} m</strong> · ${Math.round(avg)} pt</p></div>`;
}
function arrive(s) {
  function showScore() {
    koos.disabled = false;
    world.className = 'final';
    finish(s);
    showPrizes();
    window.scrollTo(0, 0);
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return showScore();
  world.className = 'flying arrival';
  koos.disabled = true;
  react('hello', 2400);
  main.innerHTML = `<button class="panorama" aria-label="Ga naar de uitslag">
    <span>${zone(s.score)}<strong>${alt(s)} · ${s.score} pt</strong></span>
    ${mode === 'daily' && s.reward?.earned ? `<b class="shower">+${drops(s.reward.earned)}${Array.from({ length: Math.min(14, s.reward.earned) }, (_, i) => `<i class="drop" style="--dx:${(i % 2 ? 1 : -1) * (52 + ((i * 61) % 138))}px;--delay:${i * 0.075}s"></i>`).join('')}</b>` : ''}
    <small>Tik om over te slaan</small>
  </button>`;
  const skip = $('.panorama');
  const delay = setTimeout(() => {
    if (world.classList.contains('arrival')) showScore();
  }, 2400);
  skip.onclick = () => {
    clearTimeout(delay);
    showScore();
  };
  skip.focus({ preventScroll: true });
}
function playerButton(profile) {
  if (!profile) return '';
  const name = profile.name;
  return (
    '<button class="player" data-action="player">' +
    portrait(progress) +
    '<span>' +
    escapeText(name) +
    '</span>' +
    flag(progress) +
    '<strong>' +
    (profile.signedIn ? 'Profiel' : 'Inloggen') +
    '</strong></button>'
  );
}

let offered;
function offerProfile(s) {
  if (mode !== 'daily' || s.profile?.signedIn || !s.posted?.guest || offered === s.day || modal.open) return;
  offered = s.day;
  try {
    if (localStorage.phOffered === s.day) return;
    localStorage.phOffered = s.day;
  } catch {}
  passport('finish');
}

function passport(page = 'player', linkEmail = '') {
  const returnItem =
    modal.open &&
    ($('#shop [data-item][aria-pressed=true]')?.dataset.item || $('.passport')?.dataset.returnItem);
  const s = daily,
    profile = s?.profile;
  if (!profile) return;
  boardVersion++;
  const finished = s.phase === 'finish' && s.posted;
  const signed = profile.signedIn;
  const headline =
    page === 'googleLink'
      ? 'Koppel je vliegpas'
      : page === 'pilotName'
        ? 'Kies je spelersnaam'
        : page === 'finish'
          ? 'Je staat erop!'
          : page === 'create'
            ? 'Maak je account'
            : page === 'login'
              ? 'Welkom terug'
              : page === 'remove'
                ? 'Profiel wissen?'
                : 'Vliegpas';
  const samePlayer = finished && s.posted.name === profile.name;
  const showPass = signed && progress?.stats && page === 'player';
  const withGoogle = !signed && ['login', 'create', 'player'].includes(page);
  const googleButton = '<div class="google-login"></div>';
  const ticket = `<div class="ticket">
 ${portrait(progress, true)}
 <div><small>${signed ? 'Piloot' : 'Gast'} · ${dateLabel(s.day)}</small>
 <strong>${escapeText(profile.name)}</strong>
 <span>${samePlayer ? '#' + s.posted.place + ' in het dagklassement' : 'Polderhop · Nederland'}</span></div>
 ${samePlayer ? '<b>' + s.score + '<small>pt</small></b>' : badge('tulip')}
 </div>`;
  const link = (action, label) => btn(action, label, 'plain');
  let body = '';
  if (page === 'remove' && profile.provider === 'passkey') {
    body =
      '<p>Je spelersnaam, profiel, collectie en druppels worden verwijderd. Je scores blijven onder een gastnaam staan. Verwijder daarna ook de passkey op je apparaat.</p>' +
      btn('deleteProfile', 'Profiel wissen') +
      btn('player', 'Annuleren', 'primary');
  } else if (signed && page === 'pilotName') {
    body =
      `<form id="signup">
      <p>Je speelt nu als ${escapeText(profile.name)}. Kies een unieke, vaste naam voor het klassement. Als je vorige naam al bezet was, kies je hier een andere.</p>
      <label for="nickname">Openbare spelersnaam</label>
      <input id="nickname" name="username" autocomplete="nickname" minlength="2" maxlength="18" placeholder="Jouw pilotennaam" required>
      <button class="primary" type="submit">Naam opslaan</button>
    </form>` + link('done', 'Nu niet');
  } else if (signed) {
    body =
      (showPass
        ? flightPass(progress, escapeText(profile.name), samePlayer && s.posted.place)
        : btn('shop', 'Naar de winkel · ' + drops(progress.coins))) +
      (profile.chooseName ? btn('pilotName', 'Kies spelersnaam') : '') +
      '<div class="pass-actions">' +
      link('logout', 'Uitloggen') +
      btn('done', 'Verder', 'primary') +
      '</div>' +
      (profile.provider === 'passkey' ? link('remove', 'Profiel wissen') : '');
  } else if (page === 'googleLink') {
    body =
      `<form id="signup">
      <p>Er bestaat al een vliegpas met dit e-mailadres. Bevestig één keer je Polderhop-wachtwoord om voortaan ook met Google in te loggen.</p>
      <label for="account-email">E-mailadres</label><input id="account-email" name="email" type="email" readonly autocomplete="username">
      <label for="account-password">Polderhop-wachtwoord</label><input id="account-password" name="password" type="password" autocomplete="current-password" maxlength="72" required>
      <button class="primary" type="submit">Koppel en log in</button></form>` + link('player', 'Terug');
  } else if (page === 'create' || page === 'login') {
    const register = page === 'create';
    body =
      googleButton +
      `<form id="signup">
      ${register ? '<label for="nickname">Gebruikersnaam</label><input id="nickname" name="username" autocomplete="nickname" minlength="2" maxlength="18" placeholder="Jouw pilotennaam" required>' : ''}
      <label for="account-email">E-mailadres</label><input id="account-email" name="email" type="email" autocomplete="username" maxlength="254" placeholder="jij@voorbeeld.nl" required>
      <label for="account-password">Wachtwoord</label><input id="account-password" name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" ${register ? 'minlength="10"' : ''} maxlength="72" placeholder="${register ? 'Minimaal 10 tekens' : 'Je wachtwoord'}" required>
      <p>${register ? 'Geen bevestigingsmail. Bewaar je wachtwoord goed.' : 'Je blijft op dit apparaat ingelogd.'}</p>
      <button class="primary" type="submit">${register ? 'Registreren' : 'Inloggen'}</button>
      </form>` +
      link(
        register ? 'login' : 'create',
        register ? 'Heb je al een account? Inloggen' : 'Nog geen account? Registreren',
      ) +
      (returnItem ? link('returnShop', 'Terug naar de winkel') : link('player', 'Terug'));
  } else {
    const intro =
      mode === 'practice' && state?.phase === 'finish'
        ? 'Je oefenscore van ' +
          number(state.score) +
          ' punten blijft apart. Elke oefenvlucht met punten telt mee voor je oefenrang.'
        : finished && samePlayer
          ? 'Je score staat al in het klassement. Wil je er je eigen naam bij zetten?'
          : finished
            ? 'Je bent uitgelogd. De gespeelde dagvlucht blijft in het klassement staan.'
            : 'Je komt na je dagvlucht automatisch in het klassement. Je gastnaam wisselt elke dag. Wil je een vaste naam?';
    body =
      '<p>' +
      intro +
      ' Log in of registreer je om je voortgang te bewaren. Met dagvluchten spaar je druppels.' +
      '</p>' +
      (withGoogle ? googleButton : '') +
      btn('create', 'Registreren', 'primary') +
      btn('login', 'Inloggen') +
      '<details class="legacy-passkey"><summary>Al eerder een passkey gemaakt?</summary>' +
      link('legacyLogin', 'Inloggen met bestaande passkey') +
      '</details>' +
      link('done', 'Gast blijven');
  }
  dialog(
    headline,
    '<div class="passport"' +
      (['login', 'create', 'googleLink'].includes(page) ? ' data-auth-screen' : '') +
      '>' +
      (showPass || ['create', 'login', 'googleLink', 'pilotName'].includes(page) ? '' : ticket) +
      (page === 'finish' ? earnings(s.reward, progress) : '') +
      body +
      '<p class="alert" role="status" id="accountStatus"></p></div>',
  );
  animatePilot(progress);
  if (withGoogle) showGoogle($('.google-login'), accountRequest, account);
  if (page === 'googleLink') $('#account-email').value = linkEmail;
  if (showPass) activatePass(modal, progress, effect);
  if (returnItem) $('.passport').dataset.returnItem = returnItem;
  modal.scrollTop = 0;
  const form = $('#signup');
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      account(
        page === 'create' ? 'register' : page === 'login' ? 'passwordLogin' : page,
        Object.fromEntries(new FormData(form)),
      );
    };
    form.querySelector('input:not([readonly])')?.focus({ preventScroll: true });
  } else $(showPass ? '.pass-switch button' : '.passport button')?.focus({ preventScroll: true });
}
let authenticating = false;
async function accountRequest(action, fields = {}) {
  const r = await fetch('/api/polderhop/account', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Polderhop': '1' },
    body: JSON.stringify({ action, ...fields }),
    signal: AbortSignal.timeout(9000),
  });
  const result = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(result.error || 'Geen verbinding. Probeer het opnieuw.');
  return result;
}
async function account(action, fields) {
  if (authenticating || busy) return;
  authenticating = true;
  const status = $('#accountStatus');
  const buttons = modal.querySelectorAll('button,input');
  const inResults = world.classList.contains('final');
  const returnItem = $('.passport')?.dataset.returnItem;
  for (const b of buttons) b.disabled = true;
  status.textContent = action === 'legacyLogin' ? 'Bevestig je passkey op je apparaat…' : 'Even geduld…';
  try {
    if (action === 'legacyLogin') await usePasskey(api);
    else if (['google', 'googleLink', 'pilotName'].includes(action)) {
      const result = await accountRequest(action, fields);
      if (result.confirmPassword) {
        passport('googleLink', result.email);
        return;
      }
    } else if (action === 'register' || action === 'passwordLogin') {
      await accountRequest(action === 'register' ? 'register' : 'login', fields);
    } else if (action === 'logout' && daily?.profile?.provider === 'supabase') {
      await accountRequest('logout');
      resetBoards();
      location.reload();
      return;
    } else {
      const r = await api(action);
      if (r.error) throw Error(r.error);
    }
    resetBoards();
    if (['logout', 'deleteProfile'].includes(action)) announced.clear();
    deckRequest = null;
    const practiceResult = inResults && mode === 'practice' && !['logout', 'deleteProfile'].includes(action);
    // Bind any guest day flight before returning to the practice recap.
    if (practiceResult) daily = await api('status', { mode: 'daily' });
    else mode = 'daily';
    modal.close();
    if (practiceResult && practice) {
      progress = daily.progress;
      state.profile = daily.profile;
      finish(state);
    } else await send(inResults ? 'refresh' : 'status');
    if (practiceResult && daily) daily.profile = state.profile;
    const linked = (practiceResult ? daily.progress?.linkedPoints : 0) || progress?.linkedPoints;
    if (returnItem && state?.profile?.signedIn) await shop(null, returnItem);
    else if (
      ['google', 'googleLink', 'passwordLogin', 'register'].includes(action) &&
      daily?.profile?.chooseName
    )
      passport('pilotName');
    else if (action === 'pilotName') passport('player');
    toast(
      action === 'logout'
        ? 'Uitgelogd.'
        : action === 'deleteProfile'
          ? 'Profiel verwijderd.'
          : linked
            ? number(linked) + ' punten op je vliegpas gezet!'
            : 'Welkom, ' + daily.profile.name + '!',
    );
  } catch (e) {
    if (action === 'google' && $('.google-login') && modal.open)
      showGoogle($('.google-login'), accountRequest, account);
    status.textContent =
      e.name === 'NotAllowedError' || e.name === 'AbortError'
        ? 'Passkey geannuleerd. Je score blijft bewaard.'
        : e.name === 'Error'
          ? e.message
          : 'Geen verbinding. Probeer het opnieuw.';
  } finally {
    authenticating = false;
    for (const b of buttons) b.disabled = false;
    showPrizes();
  }
}

function finish(s) {
  const practiceBoard = mode === 'practice' && cachedBoard('today', 0);
  const { total, best, percent, place, top = [] } = s.report,
    d = mode === 'daily';
  const comparison =
    percent === null ? 'Je bent de eerste vandaag.' : 'Hoger dan ' + percent + '% van de andere spelers';
  main.innerHTML = `<div class="summary">
    <section class="panel finalCard">
      <div class="tag logTitle">${badge('book')}${d ? 'Vluchtlogboek' : 'Oefenvlucht'}<span>${dateLabel(s.day)}</span></div>
      <div class="flight-season">✦ ${today.name} · ${zone(s.score)}</div>
      <div class="total">${s.score}<small>pt</small><span>${badge('balloon')}${alt(s)}</span></div>
      ${arrivalCard(progress, s.advances, !d)}
      ${earnings(s.reward, progress, !d)}<div class="breakdown">${s.history.map(details).join('')}</div>
      <p class="hint">Tik op een vraag voor de zeldzaamste antwoorden.</p>
      <div class="buttons">${btn('share', 'Deel score', 'primary')}${btn('practice', d ? 'Vrij oefenen' : 'Nog een keer')}</div>
      <div class="buttons">${btn('panorama', 'Uitzicht', 'plain')}${btn('home', 'Startscherm', 'plain')}</div>
    </section>
    <aside class="panel">
      ${playerButton(s.profile)}
      <h3 class="logTitle">${badge('cup')}${d ? 'Alle dagvluchten' : 'Jouw oefenvlucht'}</h3>
      <h2>${d ? `#${place} van ${number(total)}` : `${s.history.filter((x) => x.points).length} van 7 goed`}</h2>
      <p class="comparison">${d ? comparison : 'Met punten kom je een stap dichter bij je volgende oefenrang. Je dagscore, record en klassement blijven gelijk.'}</p>
      ${d ? chart(s.report, s.score) : ''}
      <h3>Top 10 vandaag ${d ? '<span>Dagrecord ' + best + ' pt</span>' : ''}</h3>
      <div class="top">${practiceBoard ? leaders.rows(practiceBoard.rows.slice(0, 10)) || 'Nog geen scores geplaatst.'
        : top.length ? leaders.rows(top) : d ? 'Nog geen scores geplaatst.' : 'Laden…'}</div>
      <div class="buttons">${btn('board', 'Klassement')}${d ? btn('refresh', 'Ververs') : btn('daily', daily?.phase === 'finish' ? 'Bekijk dagvlucht' : 'Dagvlucht', 'primary')}</div>
    </aside></div>`;
  leaders.paint(main);
  showOwnBar(main.querySelector('aside'));
  // Build each answer comparison only when the question is first opened.
  main.querySelectorAll('.breakdown details').forEach((row, i) => {
    row.addEventListener('toggle', () => {
      if (!row.open) return;
      const article = row.querySelector('article');
      if (!article.hasChildNodes()) article.innerHTML = answerDetails(s, s.history[i], i);
      showOwnBar(article);
    });
  });
  if (!d) {
    const target = $('.top');
    standings()
      .then((b) => {
        if (!target.isConnected || practiceBoard === b || target.matches(':focus-within')) return;
        target.innerHTML = leaders.rows(b.rows.slice(0, 10)) || 'Nog geen scores geplaatst.';
        leaders.paint(target);
      })
      .catch(() => { if (!practiceBoard) target.textContent = 'Laden mislukt.'; });
  }
  animatePilot(progress, s.advances, effect);
  offerProfile(s);
  if (s.feedback?.error) toast(s.feedback.error);
}
let queuedMode, queuedAnswer, reportUntil = 0;
let deckRequest, practice;
const played = practiceHistory();
window.addEventListener('storage', event => {
  if (event.key === historyKey) deckRequest = null;
});
function preparePractice() {
  const now = Date.now(), day = localDay();
  if (!deckRequest || day !== deckRequest.day || now - deckRequest.at > 30 * 60000) {
    const promise = api('practiceDeck', { mode: 'practice', background: true, previous: played.read() });
    deckRequest = { promise, day, at: now };
    promise.catch(() => { if (deckRequest?.promise === promise) deckRequest = null; });
  }
  return deckRequest.promise;
}
function preloadPractice() {
  if (navigator.onLine === false || navigator.connection?.saveData || document.hidden) return;
  preparePractice().catch(() => {});
}
function warmPractice(index) {
  const current = practice;
  function schedule() {
    if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 180 });
    else setTimeout(warm, 20);
  }
  function warm(idle) {
    if (practice !== current) return;
    const end = performance.now() + 5;
    do {
      if (current.warm(index)) return;
    } while (performance.now() < end && (!idle || idle.timeRemaining() > 2));
    schedule();
  }
  schedule();
}
async function startPractice() {
  const button = $('[data-action=practice]');
  busy = true;
  button?.setAttribute('aria-busy', 'true');
  const label = button?.innerHTML;
  const loading = setTimeout(() => {
    if (button?.isConnected) button.textContent = 'Oefenvlucht ophalen…';
  }, 150);
  try {
    const pack = await preparePractice();
    deckRequest = null;
    if (pack.day !== localDay()) throw Error('Een nieuwe dag! Start opnieuw.');
    practice = practiceFlight(pack, daily?.profile);
    mode = 'practice';
    warmPractice(0);
    showPractice(practice.ask());
    // Prefetching, refreshing or discarding an unopened deck doesn't use it.
    // Reserve all seven now so the next preload also avoids questions 6 and 7.
    played.started(pack.ids);
  } catch (error) {
    toast(error.message);
  } finally {
    busy = false;
    clearTimeout(loading);
    if (button?.isConnected) {
      button.innerHTML = label;
      button.removeAttribute('aria-busy');
    }
  }
}
function showPractice(s) {
  state = s;
  world.className = 'flying';
  if (s.phase === 'ask') {
    fly(s);
    ask(s);
    warmPractice(s.history.length + 1);
    effect();
  } else {
    clearInterval(timer);
    cancelPreview();
    const gain = s.history.at(-1).points;
    fly(s, gain);
    result(s);
    requestAnimationFrame(() => setTimeout(() => {
      if (state === s) effect(gain ? 'jump' : 'miss', tier(gain));
    }, 0));
    if (s.phase === 'finish') syncPractice(practice, s);
    else if (s.history.length === 5) preloadPractice();
  }
  window.scrollTo(0, 0);
}
function submitPractice(raw) {
  const s = practice.answer(raw, performance.now() >= deadline);
  if (!s) return;
  if (s.feedback) return feedback(s.feedback);
  showPractice(s);
}
async function syncPractice(flight, result) {
  // A dropped connection must never block the local result. Retry when this
  // tab comes back online. The server binds the ticket to the original user.
  if (navigator.onLine === false) {
    toast('Offline. Laat dit tabblad open om je oefenvlucht straks op te slaan.');
    window.addEventListener('online', () => syncPractice(flight, result), { once: true });
    return;
  }
  try {
    const saved = await api('savePractice', {
      mode: 'practice', day: result.day, ticket: flight.ticket, answers: flight.answers,
    });
    if (!saved.saved) throw Error();
    if (practice !== flight || mode !== 'practice') return;
    result.advances = saved.advances;
    progress = saved.progress;
    if ($('.summary')) {
      const awards = $('.pilot-awards');
      if (awards) awards.outerHTML = arrivalCard(progress, result.advances, true);
      animatePilot(progress, result.advances, effect);
    }
  } catch {
    if (navigator.onLine === false) return syncPractice(flight, result);
    toast('Je oefenrang kon niet worden bijgewerkt.');
  }
}
function openDaily() {
  practice = null;
  mode = 'daily';
  // Only a completed, read-only report can be re-opened locally. Resuming a
  // timed question always checks the server clock.
  if (daily?.phase !== 'finish' || daily.day !== localDay() || performance.now() >= reportUntil)
    return send('start');
  state = daily;
  world.className = 'final';
  fly(daily);
  finish({ ...daily, advances: undefined });
  window.scrollTo(0, 0);
}
async function send(action, extra = {}, initial = null) {
  if (busy) return;
  cancelPreview();
  busy = true;
  const prev = state;
  const form = $('.ask');
  const pending =
    action === 'start'
      ? $('[data-action=' + mode + ']')
      : action === 'next'
        ? $('[data-action=next]')
        : action === 'answer'
          ? form?.querySelector('button')
          : null;
  pending?.setAttribute('aria-busy', 'true');
  const compact = action === 'answer' || action === 'next';
  const label = compact && pending?.textContent;
  if (label) pending.textContent = action === 'answer' ? '…' : 'Volgende vraag laden…';
  try {
    const s = await (initial ||
      api(action === 'refresh' ? 'status' : action, {
        turn: prev?.turn, ...(compact && { known: prev.history.length }), ...extra,
      }));
    if (initial && s.catalog) catalog = s.catalog;
    if (s.historyFrom !== undefined) {
      s.history = prev.history.concat(s.history);
      s.profile = prev.profile;
    }
    if (s.day !== prev?.day || (mode === 'daily' && s.phase === 'finish')) resetBoards();
    if (s.board?.day === localDay()) {
      const entry = {};
      boards.set(boardKey('today', 0), entry);
      saveBoard(entry, s.board, 'today', 0);
      delete s.board;
    }
    state = s;
    if (s.progress) {
      progress = s.progress;
    }
    if (mode === 'daily') {
      daily = s;
      reportUntil = s.phase === 'finish' ? performance.now() + 10000 : 0;
    }
    if (today.day !== s.day) {
      today = scenery(s.day);
      decorate(today);
    }
    if (s.day !== prev?.day) $('time').textContent = dateLabel(s.day);
    if (s.phase === 'home' || (action === 'status' && !extra.expired)) {
      home();
      return;
    }
    if (s.feedback && s.phase === 'ask' && form && prev?.turn === s.turn) {
      deadline = Math.min(deadline, performance.now() + s.remaining);
      if (form.querySelector('input').value === extra.answer) feedback(s.feedback);
      return;
    }
    clearInterval(timer);
    const moved =
      action !== 'refresh' && s.history.length > (prev?.history?.length || 0) && action !== 'start';
    const gain = moved ? s.history.at(-1)?.points : 0;
    world.className = s.phase === 'finish' && !moved ? 'final' : 'flying';
    fly(s, gain);
    // Give the result panel its first frame before synthesizing a new clip.
    if (moved) requestAnimationFrame(() => setTimeout(() => {
      if (state === s) effect(gain ? 'jump' : 'miss', tier(gain));
    }, 0));
    else if (action !== 'status') effect();
    if (s.phase === 'ask') ask(s);
    if (s.phase === 'result' || (s.phase === 'finish' && moved)) result(s);
    else if (s.phase === 'finish') {
      finish(s);
    }
    if (action !== 'refresh') window.scrollTo(0, 0);
  } catch (err) {
    if (action === 'answer' && form?.isConnected && form.querySelector('input').value === extra.answer) {
      $('#message').className = 'alert';
      $('#message').textContent = 'Geen bevestiging. Druk opnieuw op Enter.';
    }
    if (extra.expired) retryExpiryAt = performance.now() + 3000;
    if (err.name !== 'Error') console.error('Polderhop', err);
    toast(err.name === 'Error' ? err.message : 'De spelweergave ging mis. Vernieuw de pagina.');
  } finally {
    busy = false;
    pending?.removeAttribute('aria-busy');
    if (label && pending.isConnected) pending.textContent = label;
    const queued = queuedAnswer;
    queuedAnswer = null;
    if (queued?.input.isConnected && queued.answer === queued.input.value && queued.answer !== extra.answer)
      queued.input.form.requestSubmit();
    if (initial && queuedMode) {
      main.querySelector('[aria-busy]')?.removeAttribute('aria-busy');
      const requested = queuedMode;
      queuedMode = null;
      if (requested === 'daily') openDaily();
      else startPractice();
    }
    showPrizes();
  }
}
// A prize is already paid by the server. Confirm only the notices that
// actually made it into a visible dialog, never a hidden or failed response.
const announced = new Set();
function showPrizes() {
  if (!progress?.canEarn || busy || authenticating || modal.open || document.hidden ||
      world.classList.contains('flying')) return;
  const prizes = progress.prizes?.filter(prize => !announced.has(prize.id));
  if (!prizes?.length) return;
  const days = prizes.filter(p => p.period === 'day').length;
  const weeks = prizes.length - days;
  const title = days && weeks ? 'Dag- en weekwinnaar!' : days ? 'Winnaar van de dag!' : 'Winnaar van de week!';
  const total = prizes.reduce((sum, p) => sum + p.credit, 0);
  const rows = prizes.map(p => {
    const period = p.period === 'day' ? dateLabel(p.date) : 'Week van ' + dateLabel(p.date);
    return `<li><span>${period}<small>${number(p.score)} punten · plek 1</small></span>
      <strong>${drop} +${p.amount}</strong></li>`;
  }).join('');
  dialog('Gefeliciteerd!', `<div class="prizes">
    <div class="prize-cup" aria-hidden="true">✦ ${badge('cup')}<canvas width="64" height="80"></canvas> ✦</div>
    <h3>${title}</h3><ul>${rows}</ul>
    <p>${total ? 'Je hebt <b>' + drops(total) + '</b> erbij!' : 'Je bonus is al uitbetaald.'}</p>
    <p>Nieuw saldo · ${drops(progress.coins)}</p>
    <button class="primary" type="button">Verder</button></div>`, 'cup');
  modal.scrollTop = 0;
  const done = $('.prizes button');
  greet($('.prize-cup canvas'), progress.equipped);
  done.onclick = () => modal.close();
  done.focus({ preventScroll: true });
  const ids = prizes.map(p => p.id);
  ids.forEach(id => announced.add(id));
  api('seenPrizes', { ids }).catch(() => {
    // The next visit can re-show an unconfirmed notice without paying twice.
  });
}
function dialog(title, content, icon) {
  $('dialog section').innerHTML =
    '<h2 id="modal-title">' +
    badge(icon || (title === 'Klassement' ? 'cup' : title === 'Prestaties' ? 'medal' : 'balloon')) +
    title +
    '</h2>' +
    content;
  if (!modal.open) modal.showModal();
}
modal.oncancel = (e) => {
  if (authenticating) e.preventDefault();
};
$('#close').onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal && !authenticating && !modal.querySelector('[data-auth-screen]')) modal.close();
};
const lab = $('#lab');
if (new URLSearchParams(location.search).get('lab') === 'en') lab.href = '/lab';
else if (document.referrer) {
  const from = new URL(document.referrer);
  if (from.origin === location.origin && /^\/lab\/?$/.test(from.pathname)) lab.href = '/lab';
}
const labDestination = lab.getAttribute('href');
const backLabel = lab.lastChild;
function syncBackLink() {
  const onHome = !world.className;
  lab.setAttribute('href', onHome ? labDestination : location.pathname + location.search);
  lab.setAttribute('aria-label', onHome ? 'Terug naar Lab' : 'Terug naar Home');
  backLabel.textContent = onHome ? 'Lab' : 'Home';
}
new MutationObserver(syncBackLink).observe(world, { attributes: true, attributeFilter: ['class'] });
syncBackLink();
lab.onclick = (event) => {
  if (!world.className || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (busy) return;
  const leave = () => {
    modal.close();
    home();
    window.scrollTo(0, 0);
  };
  if (!$('.ask')) return leave();
  dialog(
    'Terug naar Home?',
    '<p>De tijd voor deze vraag loopt door als je weggaat.</p>' +
      '<div class="buttons"><button class="primary" id="stay">Speel verder</button><button id="leave">Naar Home</button></div>',
  );
  $('#stay').onclick = () => {
    modal.close();
    $('.ask input')?.focus({ preventScroll: true });
  };
  $('#leave').onclick = leave;
  $('#stay').focus();
};
$('#help').onclick = () => {
  boardVersion++;
  dialog(
    'Hoe vlieg je?',
    `<ol><li>Iedereen krijgt dezelfde zeven dagvragen. De meeste gaan over Nederland. Tussendoor kom je ook wereldsteden, series en andere onderwerpen tegen. Je hebt <b>30 seconden</b> per vraag.</li><li>Een goed antwoord telt meteen. Bij rood probeer je het gewoon opnieuw. Alleen als de tijd op is, krijg je nul punten.</li><li>Na twee letters kun je op een suggestie tikken of <b>Tab</b> gebruiken. Bij een typefout stelt Enter een verbetering voor. Druk nog eens op Enter om die te versturen.</li><li>Hoe zeldzamer je antwoord, hoe hoger je vliegt. Je verdient <b>${scale()[1]} tot ${maximum()} punten</b> per goed antwoord. Elk punt is tien meter. Haal jij <b>${number(ceiling() * 10)} meter</b>?</li></ol><div class="raritybar">` +
      scale()
        .slice(1)
        .map((n) => '<b data-tier="' + tier(n) + '">' + n + '</b>')
        .join('') +
      `</div><p>De punten liggen vooraf vast. We schatten in welke antwoorden mensen het eerst bedenken. Na afloop zie je de echte verdeling van de voltooide dagvluchten.</p><details><summary>Spelers, bronnen en privacy</summary><p>Elke nacht om 00.00 uur in Nederland start een nieuwe vlucht. Je kunt één keer per browser meedoen. Alleen dagvluchten tellen voor je score, record en klassement. Na 5, 20, 50 en 100 oefenvluchten met punten verdien je een nieuwe oefenrang. In de dagvlucht kun je ook vier geheime medailles ontdekken. Open Prestaties op je vliegpas om extra druppels te claimen voor je medailles. Ook als gast kun je cadeaus vrijspelen.</p><p>Je dagscore verschijnt automatisch onder een gastnaam die elke dag wisselt. Log je in, dan gebruiken we je openbare spelersnaam. Een cookie onthoudt je browser een jaar. Je dagvlucht en de antwoorden bewaren we acht dagen. Weekscores en de hoogste dagscore zonder naam bewaren we maximaal 373 dagen. Je druppels en collectie blijven bij je account of als gast tot een jaar na je laatste wijziging. Bij inloggen met Google gebruiken we je e-mailadres en Google-profiel voor je account. Je spelnaam, scores en de gedragen outfit van Koos zijn openbaar, ook als gast. Met een account zijn ook je spelstatistieken, weekgrafiek, medaillevoortgang en het aantal voorwerpen in je collectie zichtbaar op je vliegpas. Je saldo blijft privé. Alle bewaarde dagpunten tellen voor het klassement aller tijden. Je blijft ingelogd met een beveiligde noodzakelijke cookie, tenzij je uitlogt of je browsergegevens wist. Je wachtwoord wordt niet lokaal opgeslagen. Er is geen bevestigings- of herstelmail. Profielen met een eerder aangemaakte passkey blijven beschikbaar. Geluid en de keuze om de naamvraag te sluiten onthouden we lokaal.</p><p>Bronnen zijn onder andere CBS 2025, Beeld & Geluid, de Nederlandse Top 40, <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a> (CC BY 4.0), <a href="https://github.com/mledoze/countries" target="_blank" rel="noopener">Countries</a> (ODbL) en <a href="bronnen.html" target="_blank" rel="noopener">Nederlandstalige Wikipedia</a>. We gebruiken een eigen selectie. Een geldig antwoord kan nog ontbreken.</p></details>` +
      (world.className ? btn('home', 'Startscherm', 'plain') : '') +
      '<a class="privacy-link" href="privacy.html" target="_blank" rel="noopener">Privacy</a>',
  );
};

function board(period) {
  boardVersion++;
  leaders.open(period);
}
function refreshDock() {
  if (!busy && daily?.day === localDay() && !modal.open) leaders.refresh();
}
setInterval(refreshDock, 60000);
document.addEventListener('visibilitychange', refreshDock);
matchMedia('(min-width: 800px) and (min-height: 506px)').addEventListener('change', refreshDock);

async function share() {
  const tiles = state.history.map((r) => ['⬜', '🟫', '🟩', '🟦', '🟪', '🟥', '🟨'][tier(r.points)]).join('');
  const text =
    '🐸 Polderhop · ' +
    (mode === 'practice' ? 'Oefenvlucht' : dateLabel(state.day)) + ' · ' + today.name +
    ' · ' +
    state.score +
    ' pt · ' +
    alt(state) +
    '\n' +
    tiles +
    '\nVlieg jij hoger? ' +
    'https://polderhop.jaymian-lee.nl/';
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      toast('Score gekopieerd!');
    }
  } catch (e) {
    if (e.name !== 'AbortError') dialog('Deel je score', '<p>' + escapeText(text) + '</p>');
  }
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (!button) return;
  if (busy) {
    if (!state && !queuedMode && button.dataset.action === 'pilotCard') {
      leaders.show(button, true);
      return;
    }
    if (!state && !queuedMode && button.dataset.action === 'board') {
      board();
      return;
    }
    if (!state && !queuedMode && ['daily', 'practice'].includes(button.dataset.action)) {
      queuedMode = button.dataset.action;
      button.setAttribute('aria-busy', 'true');
    }
    return;
  }
  switch (button.dataset.action) {
    case 'home':
      modal.close();
      home();
      window.scrollTo(0, 0);
      break;
    case 'daily':
      openDaily();
      break;
    case 'practice':
      startPractice();
      break;
    case 'next':
      if (state.phase === 'finish') {
        world.className = 'final';
        finish(state);
        window.scrollTo(0, 0);
      } else if (practice) showPractice(practice.ask());
      else send('next');
      break;
    case 'panorama':
      arrive(state);
      break;
    case 'refresh':
      send('refresh');
      break;
    case 'complete':
      preview($('.ask input'), state.turn, true);
      break;
    case 'board':
    case 'period':
      board(button.dataset.period);
      break;
    case 'page':
      leaders.page(Number(button.dataset.start));
      break;
    case 'pilotCard':
      leaders.show(button);
      break;
    case 'pilotMedals':
      leaders.showMedals();
      break;
    case 'backPilot':
      leaders.backToPass();
      break;
    case 'backBoard':
      leaders.back();
      break;
    case 'returnShop':
      shop(null, $('.passport').dataset.returnItem);
      break;
    case 'shop':
      if (button.classList.contains('stall')) {
        boardVersion++;
        effect();
        visit({ dialog, profile: daily?.profile, progress, state, shop, effect, api, today });
      } else shop(button.classList.contains('gift') ? state?.reward?.gift : null);
      break;
    case 'medals':
      if (progress?.medals) openAlbum({ dialog, progress, api, update: updateProgress, effect });
      break;
    case 'pilotName':
    case 'player':
    case 'create':
    case 'login':
    case 'remove':
      passport(button.dataset.action);
      break;
    case 'done':
      modal.close();
      break;
    case 'legacyLogin':
    case 'logout':
    case 'deleteProfile':
      account(button.dataset.action);
      break;
    case 'share':
      share();
      break;
  }
});
home();
send('status', {}, startup);
function refreshDay() {
  if (
    !world.className &&
    !modal.open &&
    !document.hidden &&
    daily?.day !== localDay()
  )
    send('status');
}
setInterval(refreshDay, 60000);
document.addEventListener('visibilitychange',refreshDay);
modal.addEventListener('close',refreshDay);
document.addEventListener('visibilitychange', showPrizes);
modal.addEventListener('close', showPrizes);
