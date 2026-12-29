const $ = (s) => document.querySelector(s);
const main = $('main'),
  modal = $('dialog'),
  world = $('#world');
const pic = (name, alt = '') => '<img alt="' + alt + '" src="' + name + '.svg">';
const btn = (a, label, c = '') =>
  '<button type="button" class="' + c + '" data-action="' + a + '">' + label + '</button>';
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
  ctx,
  state,
  daily,
  timer,
  toastTimeout,
  busy = false,
  deadline = 0,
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
function effect(type) {
  if (!sound || !window.AudioContext) return;
  try {
    ctx ??= new AudioContext();
    ctx.resume();
    const o = ctx.createOscillator(),
      gain = ctx.createGain(),
      t = ctx.currentTime;
    o.type = type === 'jump' ? 'triangle' : 'sine';
    o.frequency.setValueAtTime(type === 'jump' ? 210 : 490, t);
    o.frequency.exponentialRampToValueAtTime(type === 'miss' ? 70 : type === 'jump' ? 920 : 730, t + 0.15);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(gain);
    gain.connect(ctx.destination);
    o.start();
    o.stop(t + 0.26);
  } catch {}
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
async function api(action, extra = {}) {
  const r = await fetch('/api/polderhop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Polderhop': '1' },
    body: JSON.stringify({ action, mode, ...extra }),
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok)
    throw Error(
      r.status === 429
        ? 'Even rustig aan. Probeer het over een minuut.'
        : 'Geen verbinding. Probeer het opnieuw.',
    );
  return r.json();
}
const pilot = $('#pilot');
const escapeText = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const number = (n) => n.toLocaleString('nl-NL');
const points = [5, 10, 15, 20, 25, 30];
const alt = (s) => number(s.score * 10) + ' m';
$('#scale').innerHTML =
  Array.from(
    { length: 8 },
    (_, i) => '<small style="bottom:' + (i * 100) / 7 + '%">' + number(i * 300) + ' m</small>',
  ).join('') + '<i></i>';
const air = $('#air');
for (let i = 0; i < 36; i++) {
  const c = document.createElement('img');
  c.src = 'cloud.svg';
  c.alt = '';
  c.style.cssText =
    'left:' +
    (((i * 37) % 120) - 18) +
    '%;width:' +
    (12 + ((i * 29) % 24)) +
    '%;opacity:' +
    (i % 3 === 0 ? 0.85 : 0.6) +
    ';animation-delay:-' +
    (i % 17) +
    's';
  c.style.bottom = (92 + i * 9) / 5.1 + '%';
  air.append(c);
}
for (let i = 0; i < 64; i++) {
  const st = document.createElement('span');
  st.style.cssText =
    'top:' +
    ((i * 31) % 29) +
    '%;left:' +
    ((i * 43) % 100) +
    '%;scale:' +
    ((i % 4) * 0.2 + 0.2) +
    ';animation-delay:-' +
    i * 0.25 +
    's';
  air.append(st);
}
for (let j = 0; j < 3; j++) {
  for (let i = 0; i < 5; i++) {
    const bird = document.createElement('span');
    bird.className = 'birds';
    bird.style.cssText =
      'bottom:' +
      (60 + j * 120 + Math.abs(i - 2) * 2) / 5.1 +
      '%;left:' +
      (6 + 3 * i + j * 11) +
      '%;scale:' +
      (1 - i * 0.1);
    air.append(bird);
  }
}
function fly(s, earned) {
  world.style.setProperty('--height', s.score * 10);
  $('#altitude').textContent = alt(s);
  pilot.querySelector('b')?.remove();
  pilot.classList.remove('rise');
  if (earned) {
    void pilot.offsetWidth;
    pilot.classList.add('rise');
    const b = document.createElement('b');
    b.textContent = '+' + earned * 10 + ' m';
    pilot.append(b);
  }
}
function home() {
  clearInterval(timer);
  mode = 'daily';
  world.className = '';
  fly({ score: 0 });
  const label =
    daily?.phase === 'finish'
      ? 'Bekijk je vlucht'
      : daily && daily.phase !== 'home'
        ? 'Vlieg verder'
        : 'Start dagvlucht';
  main.innerHTML =
    '<div class="home"><h1>' +
    pic('logo', 'Polderhop') +
    '</h1><p class="intro">Zeven vragen. Eén luchtballon.<br>Hoe zeldzamer je antwoord,<br>hoe hoger je vliegt!</p><div class="buttons">' +
    btn('daily', pic('play') + label, 'primary') +
    btn('practice', pic('gamepad') + 'Vrij oefenen', 'practice') +
    '</div></div>';
}
function hud(s) {
  const n = s.history.length;
  const dots = Array.from(
    { length: s.total },
    (_, i) =>
      '<i class="' +
      (i < n ? (s.history[i].points ? 'ok' : 'lost') : i === n && s.phase === 'ask' ? 'active' : '') +
      '"></i>',
  ).join('');
  return (
    '<div class="status"><span>' +
    (mode === 'daily' ? 'Vraag' : 'Oefen') +
    ' ' +
    Math.min(s.total, n + (s.phase === 'ask' ? 1 : 0)) +
    '/' +
    s.total +
    '</span><div class="steps">' +
    dots +
    '</div><span class="points">' +
    pic('star') +
    s.score +
    ' pt</span></div>'
  );
}
const helpText = btn('complete', 'Tab', '') + ' Vul aan · Enter verstuurt';
function ask(s) {
  const q = s.question;
  main.innerHTML =
    '<section class="card">' +
    hud(s) +
    '<div class="meter"><i></i></div><div class="tag">' +
    q.tag +
    '</div><h2>' +
    q.title +
    '</h2><p class="sub">' +
    q.sub +
    '</p><form class="ask"><input autocomplete="off" autocorrect="off" spellcheck="false" maxlength="80" aria-label="Je antwoord" placeholder="Typ je antwoord…" required><button class="primary">Vlieg!</button></form><div class="actions"><div id="message" aria-live="polite">' +
    helpText +
    '</div><strong id="clock"></strong></div></section>';
  const input = $('.ask input'),
    bar = $('.meter i');
  input.focus({ preventScroll: true });
  input.oninput = () => {
    $('.ask').className = 'ask';
    $('#message').className = '';
    $('#message').innerHTML = helpText;
  };
  input.onkeydown = (e) => {
    if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      input.value.trim() &&
      !$('.ask').classList.contains('fix') &&
      !$('.ask').classList.contains('bad')
    ) {
      e.preventDefault();
      send('complete', { answer: input.value });
    }
  };
  $('.ask').onsubmit = (e) => {
    e.preventDefault();
    if (input.value.trim()) send('answer', { answer: input.value });
  };
  deadline = performance.now() + s.remaining;
  function tick() {
    const time = Math.max(0, deadline - performance.now());
    $('#clock').textContent = Math.ceil(time / 1000) + ' s';
    bar.style.transform = 'scaleX(' + time / 30000 + ')';
    if (time < 6500) {
      bar.style.background = '#f36540';
      $('#clock').className = 'urgent';
    }
    if (!time && !busy) {
      send('status', { expired: true });
    }
  }
  clearInterval(timer);
  timer = setInterval(tick, 100);
  tick();
}
function feedback(f) {
  const input = $('.ask input'),
    msg = $('#message'),
    form = $('.ask');
  if (!input) return;
  form.className = 'ask';
  void form.offsetWidth;
  if (f.suggestion) {
    input.value = f.suggestion;
    msg.textContent = 'Bedoel je dit? Druk op Enter of Vlieg!';
    msg.className = 'confirm';
    form.classList.add('fix');
    effect();
  } else {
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
  main.innerHTML =
    '<section class="card result" aria-live="polite">' +
    hud(s) +
    '<div class="rating" data-tier="' +
    v +
    '">' +
    r.label +
    '</div><h2>' +
    escapeText(r.answer || 'De wind viel weg') +
    '</h2><div class="earned ' +
    (v ? '' : 'empty') +
    '">+' +
    v +
    ' pt</div><div class="raritybar">' +
    points.map((n) => '<i data-tier="' + n + '" class="' + (n <= v ? 'full' : '') + '"></i>').join('') +
    '</div><p>' +
    (v ? 'Je stijgt ' + v * 10 + ' meter!' : 'Je blijft op ' + alt(s) + '.') +
    '</p>' +
    btn('next', (s.phase === 'finish' ? 'Bekijk uitslag ' : 'Volgende vraag ') + pic('play'), 'primary') +
    '</section>';
  $('[data-action=next]').focus({ preventScroll: true });
}
function details(s, r, i) {
  const d = s.report.breakdown[i],
    n = s.report.total;
  const pct = (count) => Math.round((count * 100) / n);
  const text = d.rows.length
    ? d.rows.filter((x) => x.count === d.rows[0].count).map((x) => escapeText(x.name))
    : [];
  return (
    '<details><summary><em>' +
    (i + 1) +
    '</em><span>' +
    r.tag +
    '</span><strong>' +
    escapeText(r.answer || 'Tijd om') +
    '</strong><b data-tier="' +
    r.points +
    '">' +
    r.points +
    ' pt</b></summary><article><h4>' +
    r.title +
    '</h4><p>' +
    r.label +
    ' · ' +
    r.points +
    ' van 30 punten</p>' +
    (n && r.answer
      ? '<p>Jouw antwoord · ' + d.mine + ' van de ' + n + ' spelers (' + pct(d.mine) + '%).</p>'
      : '') +
    '<p><strong>Voor 30 punten</strong> · ' +
    escapeText(d.example) +
    '</p>' +
    (text.length
      ? '<p><strong>Minst gekozen</strong> · ' +
        text.slice(0, 3).join(', ') +
        (text.length > 3 ? ' en ' + (text.length - 3) + ' andere' : '') +
        ' (' +
        d.rows[0].count +
        '×)</p>'
      : '') +
    (n
      ? '<h4>Alle antwoorden van vandaag</h4><div class="histogram">' +
        d.rows
          .map(
            (x) =>
              '<div class="line ' +
              (x.name === r.answer ? 'mine' : '') +
              '" style="--pct:' +
              pct(x.count) +
              '%"><span>' +
              escapeText(x.name) +
              (x.name === r.answer ? ' · jij' : '') +
              '</span><small>' +
              x.count +
              '× · ' +
              pct(x.count) +
              '%</small><b>' +
              x.points +
              ' pt</b></div>',
          )
          .join('') +
        (n > d.correct ? '<div class="line"><span>Tijd om</span>' + (n - d.correct) + '×</div>' : '') +
        '</div>'
      : '') +
    '</article></details>'
  );
}
function finish(s) {
  const { total, best, percent, leader } = s.report,
    d = mode === 'daily';
  const comparison = !d
    ? 'Oefenvlucht · telt niet mee voor vandaag'
    : percent === null
      ? 'Je bent de eerste vandaag. Kom straks terug om te vergelijken.'
      : 'Hoger dan ' + percent + '% van de andere spelers · ' + total + ' vluchten voltooid.';
  const publish = !d
    ? ''
    : s.posted
      ? btn('board', pic('cup') + escapeText(s.posted.name) + ' · #' + s.posted.place, 'small posted')
      : '<form class="publish"><input name="name" aria-label="Je spelersnaam" placeholder="Kies je spelersnaam" maxlength="18" minlength="2" required autocomplete="nickname"><button class="primary">Plaats score</button></form><small>Je naam wordt zichtbaar in het dagklassement.</small>';
  main.innerHTML =
    '<section class="card finalCard"><div class="tag">' +
    (d ? 'Dagvlucht' : 'Vrij oefenen') +
    ' · ' +
    dateLabel(s.day) +
    '</div><h2>' +
    alt(s) +
    ' boven de polder!</h2><div class="total"><div><strong>' +
    s.score +
    '</strong><small>van 210 punten</small></div><div><strong>' +
    s.history.filter((x) => x.points).length +
    '/7</strong><small>goed</small></div><div><strong>' +
    (d ? best : Math.max(...s.history.map((x) => x.points))) +
    '</strong><small>' +
    (d ? 'dagrecord' : 'beste antwoord') +
    '</small></div></div><p>' +
    comparison +
    '</p>' +
    (leader
      ? '<p class="leader">' +
        pic('cup') +
        ' Bovenaan in het klassement · ' +
        escapeText(leader.name) +
        ' (' +
        leader.score +
        ' pt)</p>'
      : '') +
    publish +
    '<div class="breakdown"><h3>Je antwoorden</h3><p class="sub">Tik op een vraag voor de zeldzaamste antwoorden.</p>' +
    s.history.map((r, i) => details(s, r, i)).join('') +
    '</div><div class="buttons">' +
    btn('share', 'Deel score', 'primary small') +
    (d ? btn('refresh', 'Ververs', 'small') : '') +
    btn('practice', 'Oefenen', 'small') +
    btn('home', 'Startscherm', 'plain') +
    '</div></section>';
  const form = $('.publish');
  if (form) {
    try {
      form.elements.name.value = localStorage.phName || '';
    } catch {}
    form.onsubmit = (e) => {
      e.preventDefault();
      send('publish', { name: form.elements.name.value });
    };
  }
  if (s.feedback?.error) toast(s.feedback.error);
}
async function send(action, extra = {}) {
  if (busy) return;
  busy = true;
  const prev = state;
  const form = $('.ask');
  const t = performance.now();
  try {
    const s = await api(action === 'refresh' ? 'status' : action, { turn: prev?.turn, ...extra });
    state = s;
    if (mode === 'daily') daily = s;
    $('time').textContent = dateLabel(s.day);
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
    const moved = s.history.length > (prev?.history?.length || 0) && action !== 'start';
    const gain = moved ? s.history.at(-1)?.points : 0;
    world.className = s.phase === 'finish' && !moved ? 'final' : 'flying';
    fly(s, gain);
    if (moved) effect(gain ? 'jump' : 'miss');
    else if (action !== 'status') effect();
    if (s.phase === 'ask') {
      s.remaining = Math.max(0, s.remaining - (performance.now() - t) / 2);
      ask(s);
    }
    if (s.phase === 'result' || (s.phase === 'finish' && moved)) result(s);
    else if (s.phase === 'finish') {
      finish(s);
      if (action === 'publish' && s.posted) {
        try {
          localStorage.phName = s.posted.name;
        } catch {}
        board();
      }
    }
    if (action !== 'publish' && action !== 'refresh') window.scrollTo(0, 0);
  } catch (err) {
    if (extra.expired) deadline = performance.now() + 3000;
    toast(err.name === 'Error' ? err.message : 'Verbinding kwijt. Probeer het opnieuw.');
  } finally {
    busy = false;
  }
}
function dialog(title, content) {
  $('dialog section').innerHTML = '<h2 id="modal-title">' + title + '</h2>' + content;
  if (!modal.open) modal.showModal();
}
$('#close').onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal) modal.close();
};
$('#help').onclick = () => {
  boardVersion++;
  dialog(
    'Hoe vlieg je?',
    `<ol><li>Elke dag dezelfde zeven vragen voor iedereen. Je hebt <b>30 seconden</b> per vraag.</li><li>Een goed antwoord telt meteen. Bij rood probeer je het gewoon opnieuw. Alleen als de tijd op is, krijg je nul punten.</li><li>Typ minstens drie letters en druk op <b>Tab</b> om aan te vullen. Zie je een verbetering? Bevestig met Enter of Vlieg!</li><li>Hoe minder voor de hand liggend, hoe hoger. Eén punt is tien meter. De top ligt op <b>2.100 meter</b>.</li></ol><div class="raritybar">` +
      points.map((n) => '<b data-tier="' + n + '">' + n + '</b>').join('') +
      `</div><p>De punten liggen vooraf vast. We schatten in welke antwoorden mensen het eerst bedenken. Na afloop zie je de echte verdeling van de voltooide dagvluchten.</p><details><summary>Spelers, bronnen en privacy</summary><p>Elke nacht om 00.00 uur in Nederland start een nieuwe vlucht. Je kunt één keer per browser meedoen. Oefenvluchten blijven buiten het klassement.</p><p>Een cookie onthoudt je speler-ID. We bewaren je spel, tellingen en score acht dagen na de laatste wijziging. Alleen als je zelf een naam kiest en je score plaatst, verschijnt die in het klassement. Geluid en je naam onthouden we lokaal.</p><p>Bronnen zijn onder andere CBS 2025, Beeld & Geluid, Rijksoverheid en de Nederlandse Top 40. We gebruiken een eigen selectie. Een geldig antwoord kan nog ontbreken.</p></details>` +
      (world.className ? btn('home', 'Startscherm', 'plain') : ''),
  );
};

async function board(yesterday = false) {
  const version = ++boardVersion;
  const tabs =
    '<div class="buttons tabs">' +
    btn('today', 'Vandaag', 'small') +
    btn('yesterday', 'Gisteren', 'small') +
    '</div>';
  dialog('Klassement', tabs + '<div id="rows">Laden…</div>');
  $('[data-action=' + (yesterday ? 'yesterday' : 'today') + ']').setAttribute('aria-pressed', 'true');
  try {
    const s = await api('board', { yesterday });
    if (version !== boardVersion) return;
    $('#rows').innerHTML =
      '<div class="sub">' +
      dateLabel(s.day) +
      '</div>' +
      (s.rows.length
        ? s.rows
            .map(
              (r) =>
                '<div class="line ' +
                (r.me ? 'me' : '') +
                '"><strong>#' +
                r.place +
                '</strong><span>' +
                escapeText(r.name) +
                (r.me ? ' (jij)' : '') +
                '</span>' +
                r.score +
                ' pt</div>',
            )
            .join('')
        : yesterday
          ? 'Gisteren zijn er geen scores geplaatst.'
          : 'Nog geen scores. Pak jij de eerste plek?');
  } catch {
    if (version === boardVersion) $('#rows').textContent = 'Laden mislukt. Probeer het opnieuw.';
  }
}
$('#board').onclick = () => board();

async function share() {
  const tiles = state.history.map((r) => ['⬜', '🟫', '🟩', '🟦', '🟪', '🟥', '🟨'][r.points / 5]).join('');
  const text =
    '🐸 Polderhop · ' +
    (mode === 'practice' ? 'Oefenvlucht' : dateLabel(state.day)) +
    ' · ' +
    state.score +
    '/210 pt · ' +
    alt(state) +
    '\n' +
    tiles +
    '\nVlieg jij hoger? ' +
    location.origin +
    '/polderhop/';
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
  if (!button || busy) return;
  switch (button.dataset.action) {
    case 'home':
      modal.close();
      home();
      window.scrollTo(0, 0);
      break;
    case 'daily':
      mode = 'daily';
      send('start');
      break;
    case 'practice':
      mode = 'practice';
      send('start', { reset: true });
      break;
    case 'next':
      if (state.phase === 'finish') {
        world.className = 'final';
        finish(state);
        window.scrollTo(0, 0);
      } else send('next');
      break;
    case 'refresh':
      send('refresh');
      break;
    case 'complete':
      send('complete', { answer: $('.ask input').value });
      break;
    case 'board':
    case 'today':
      board();
      break;
    case 'yesterday':
      board(true);
      break;
    case 'share':
      share();
      break;
  }
});
home();
send('status');
setInterval(() => {
  if (
    !world.className &&
    !modal.open &&
    !document.hidden &&
    daily?.day !== new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date())
  )
    send('status');
}, 60000);
