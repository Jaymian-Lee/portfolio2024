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
  boost = false,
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
function jump(good = true) {
  const f = $('#frog');
  f.className = '';
  void f.offsetWidth;
  f.className = good ? 'leap' : 'splash';
  effect(good ? 'jump' : 'miss');
}
$('#frog').onclick = () => jump();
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
function home() {
  clearInterval(timer);
  mode = 'daily';
  world.className = '';
  document.querySelector('#pond').style.left = '';
  const label =
    daily?.phase === 'finish'
      ? 'Bekijk je score'
      : daily && daily.phase !== 'home'
        ? 'Speel verder'
        : 'Speel vandaag';
  main.innerHTML =
    '<div class="home"><h1>' +
    pic('logo', 'Polderhop') +
    '</h1><p class="intro">6 vragen over Nederland.<br>Hoe zeldzamer je antwoord, <br class="wide-break">hoe verder je springt!</p><div class="buttons">' +
    btn('daily', pic('play') + label, 'primary') +
    btn('practice', pic('gamepad') + 'Oefenen', 'practice') +
    '</div></div>';
}
function hud(s) {
  return (
    '<div class="status"><span>' +
    (mode === 'daily' ? 'Vandaag' : 'Oefenen') +
    ' · ' +
    Math.min(s.total, s.history.length + (s.phase === 'ask' ? 1 : 0)) +
    '/' +
    s.total +
    '</span><span id="clock"></span><span>' +
    pic('star') +
    s.score +
    ' m</span></div>'
  );
}
function ask(s) {
  const q = s.question;
  boost = false;
  main.innerHTML =
    '<section class="card">' +
    hud(s) +
    '<div class="meter"><i></i></div><p class="tag">' +
    q.tag +
    '</p><h2>' +
    q.title +
    '</h2><p class="sub">' +
    q.sub +
    '</p><form class="ask"><input autofocus autocomplete="off" spellcheck="false" maxlength="80" aria-label="Je antwoord" placeholder="Typ je antwoord…" required><button class="primary">Hop!</button></form><div class="actions">' +
    (s.history.some((x) => x.double)
      ? '<span>2× gebruikt</span>'
      : btn('boost', pic('star') + 'Dubbele sprong', 'small')) +
    btn('skip', 'Overslaan', 'plain') +
    '</div></section>';
  const input = $('input');
  input.focus({ preventScroll: true });
  $('form').onsubmit = (e) => {
    e.preventDefault();
    if (input.value.trim()) send('answer', { answer: input.value, boost });
  };
  const deadline = performance.now() + s.remaining;
  const bar = $('.meter i');
  function tick() {
    const left = Math.max(0, deadline - performance.now());
    $('#clock').textContent = Math.ceil(left / 1000) + ' s';
    bar.style.transform = 'scaleX(' + left / 25000 + ')';
    if (left < 6000) bar.style.background = '#ff6e36';
    if (!left && !busy) {
      clearInterval(timer);
      send('answer', { timeout: true });
    }
  }
  timer = setInterval(tick, 100);
  tick();
}
function result(s) {
  const r = s.history.at(-1);
  main.innerHTML =
    '<section class="card result" aria-live="polite">' +
    hud(s) +
    '<h3>' +
    r.label +
    '</h3><h2 class="' +
    (r.distance ? '' : 'miss') +
    '">+' +
    r.distance +
    ' m</h2><p>' +
    (r.answer || 'Geen sprong deze keer.') +
    (r.double ? ' · 2×' : '') +
    '</p><p class="sub">' +
    (r.detail || '') +
    '</p>' +
    btn('next', 'Volgende vraag ' + pic('play'), 'primary') +
    '</section>';
  $('[data-action=next]').focus({ preventScroll: true });
}
function finish(s) {
  const hits = s.history.filter((r) => r.distance);
  const last = s.history.at(-1);
  const publish =
    mode === 'practice'
      ? '<p class="sub">Oefenronde · telt niet mee voor het klassement</p>'
      : s.posted
        ? btn('board', 'Jouw plek · #' + s.posted.place, 'small')
        : '<p>Kies je naam voor het dagklassement</p><div class="buttons"><select aria-label="Spelersnaam">' +
          s.names.map((n) => '<option>' + n + '</option>').join('') +
          '</select>' +
          btn('publish', 'Plaats score', 'small') +
          '</div>';
  main.innerHTML =
    '<section class="card finish"><p class="tag">' +
    last.label +
    ' · ' +
    (last.answer ? last.answer + ' · ' : '') +
    '+' +
    last.distance +
    ' m</p><h2>' +
    (hits.length === 6
      ? 'Zes op een rij!'
      : hits.length >= 3
        ? 'Lekker gesprongen!'
        : 'De overkant bereikt!') +
    '</h2><div class="score">' +
    s.score +
    ' m</div><p class="sub">' +
    hits.length +
    ' van 6 goed · ' +
    dateLabel(s.day) +
    '</p>' +
    publish +
    '<details><summary>Jouw zes sprongen</summary>' +
    s.history
      .map(
        (r) =>
          '<div class="line"><span>' +
          r.tag +
          '<br>' +
          r.title +
          '</span><strong>' +
          (r.answer || r.label) +
          '<br>' +
          (r.double ? '2× · ' : '') +
          r.distance +
          ' m</strong></div>',
      )
      .join('') +
    '</details><div class="buttons">' +
    btn('share', 'Deel score', 'primary small') +
    btn('practice', 'Oefenen', 'small') +
    btn('home', 'Startscherm', 'plain') +
    '</div></section>';
}
async function send(action, extra = {}) {
  if (busy) return;
  busy = true;
  const prev = state;
  try {
    const s = await api(action, { turn: state?.turn, ...extra });
    clearInterval(timer);
    state = s;
    if (mode === 'daily') daily = s;
    $('time').textContent = dateLabel(s.day);
    if (action === 'status' || s.phase === 'home') {
      home();
      if (action !== 'status') toast('Een nieuwe dag! Je kunt weer spelen.');
      return;
    }
    world.className = 'playing';
    const pond = document.querySelector('#pond');
    pond.style.left = 27 + (s.score / 700) * 46 + '%';
    if (!pond.querySelector('.distance'))
      pond.insertAdjacentHTML('beforeend', '<span class="distance"></span>');
    pond.querySelector('.distance').textContent = s.score + ' m';
    if (s.phase === 'ask') ask(s);
    if (s.phase === 'result') result(s);
    if (s.phase === 'finish') finish(s);
    if (action === 'answer' && prev?.turn !== s.turn) jump(!!s.history.at(-1)?.distance);
    else if (action !== 'status') effect();
    if (action === 'publish') board();
  } catch (err) {
    toast(err.name === 'Error' ? err.message : 'Verbinding kwijt. Probeer het opnieuw.');
    if (action === 'answer' && extra.timeout)
      timer = setTimeout(() => send('answer', { timeout: true }), 3500);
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
    'Hoe speel je?',
    `<ol><li>Iedereen krijgt dezelfde zes vragen. Typ binnen <b>25 seconden</b> één goed antwoord en druk op Hop!</li><li>Kies iets wat minder mensen zouden bedenken. Een goed antwoord brengt je <b>10, 25, 50, 75 of 100 meter</b> verder.</li><li>Zet vóór je antwoord één keer de <b>dubbele sprong</b> aan. Mis? Dan ben je hem kwijt.</li></ol><p>Om middernacht in Nederland begint een nieuwe ronde. Oefen zo vaak je wilt. Alleen je dagscore telt mee.</p><details><summary>Hoe werkt de score?</summary><p>De vijf niveaus liggen vooraf vast. Ze zijn een inschatting op basis van bekendheid, ranglijsten en de volgorde in de vragenbank. Ze zijn geen gemeten percentages. Het maximum is 700 meter.</p><p>Hoofdletters, accenten en leestekens maken niet uit. We herkennen een aantal alternatieve namen en kleine tikfouten. Een geldig antwoord kan nog ontbreken.</p></details><details><summary>Gegevens en privacy</summary><p>Onder meer CBS (woonplaatsen en inwonertallen 2025), SVB (kindernamen 2025), Rijden de Treinen (september 2023), KNVB, Efteling en Rijksoverheid.</p><p>Een functionele cookie bewaart je speler-ID. Je spel en eventuele openbare score bewaren we acht dagen na de laatste wijziging. Je kiest zelf of je score met een speelse naam in de lijst komt. Je geluidskeuze blijft op dit apparaat.</p></details>` +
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
                r.name +
                (r.me ? ' (jij)' : '') +
                '</span>' +
                r.score +
                ' m</div>',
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
  const tiles = state.history
    .map((r) =>
      r.distance === 0 ? '🟦' : r.double ? '⭐' : r.distance >= 75 ? '🟧' : r.distance >= 50 ? '🟨' : '🟩',
    )
    .join('');
  const text =
    '🐸 Polderhop · ' +
    (mode === 'practice' ? 'Oefenronde' : dateLabel(state.day)) +
    ' · ' +
    state.score +
    ' m\n' +
    tiles +
    '\nSpring jij verder? ' +
    location.origin +
    location.pathname;
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      toast('Score gekopieerd!');
    }
  } catch (e) {
    if (e.name !== 'AbortError') dialog('Deel je score', '<p>' + text + '</p>');
  }
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (!button || busy) return;
  switch (button.dataset.action) {
    case 'home':
      modal.close();
      home();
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
      send('next');
      break;
    case 'skip':
      send('answer');
      break;
    case 'boost':
      boost = !boost;
      button.setAttribute('aria-pressed', String(boost));
      button.innerHTML = pic('star') + (boost ? '2× actief' : 'Dubbele sprong');
      $('input').focus();
      effect();
      break;
    case 'publish':
      send('publish', { name: $('select').value });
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
