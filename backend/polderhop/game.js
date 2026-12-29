'use strict';
const { createHash, randomBytes } = require('node:crypto');
const groups = require('./questions.json');
const questions = groups.flat().sort((a, b) => a.id - b.id);
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' });
const dayKey = (time) => dayFormat.format(time);
const hash = (s) => createHash('sha256').update(s).digest().readUInt32LE(0);
const nonce = () => randomBytes(16).toString('hex');
const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/ĳ/g, 'ij')
    .replace(/[^a-z0-9]/g, '');
const first =
  'Vlotte Wilde Zonnige Blije Gladde Snelle Bonte Grappige Dappere Stoere Slimme Vrolijke Rozige Natte Gouden Flinke Mooie Zilte Frisse'.split(
    ' ',
  );
const last =
  'Kikker Molen Tulp Klomp Otter Kreeft Sprinter Meeuw Fietser Kaaskop Eend Reiger Paling Kluut Weidevogel Bever Oliebol Dijkwachter Stroopwafel'.split(
    ' ',
  );
function names(id) {
  return [0, 1, 2].map((i) => {
    const n = hash(id + i);
    return (
      first[n % first.length] + ' ' + last[Math.floor(n / first.length) % last.length] + ' ' + (10 + (n % 90))
    );
  });
}

function route(day, seed, practice = '') {
  const index = Date.parse(day) / 86400000;
  const selected = groups.map((g, i) => {
    const sorted = g.slice().sort((a, b) => hash(seed + a.title) - hash(seed + b.title));
    const daily = sorted[(index + 3 * i) % g.length];
    if (!practice) return daily.id;
    const pool = g.filter((q) => q !== daily);
    return pool[hash(practice + i) % pool.length].id;
  });
  return selected.sort((a, b) => hash(day + practice + a) - hash(day + practice + b));
}

function* corrections(k) {
  for (let i = 0; i <= k.length; i++) {
    const left = k.slice(0, i),
      right = k.slice(i);
    if (i < k.length && k.length > 6) yield left + right.slice(1);
    if (right.length >= 2) yield left + right[1] + right[0] + right.slice(2);
    for (const c of 'abcdefghijklmnopqrstuvwxyz') {
      yield left + c + right;
      if (right) yield left + c + right.slice(1);
    }
  }
}
function judge(q, value) {
  const key = norm(value);
  const lookup = (k) =>
    q.digests[
      createHash('sha256')
        .update(q.id + ':' + k)
        .digest('base64url')
    ];
  let hit = lookup(key);
  if (hit) return hit;
  if (key.length < 6 || key.length > 35 || /\d/.test(key)) return;
  for (const candidate of corrections(key)) {
    const match = lookup(candidate);
    if (!match) continue;
    if (hit && hit[1] !== match[1]) return;
    hit = match;
  }
  return hit;
}
const distances = [10, 25, 50, 75, 100];
const tiers = ['Bekend', 'Lekker bezig', 'Verrassend', 'Zeldzaam', 'Buitengewoon'];
function advance(old, body, day, seed, mode, player, now) {
  const { action, turn } = body;
  const practice = mode === 'practice';
  let g = old;
  if (action === 'start' && (!g || (practice && body.reset))) {
    g = {
      ids: route(day, seed, practice ? nonce() : ''),
      history: [],
      score: 0,
      turn: nonce(),
      ends: now + 25000,
    };
  }
  if (!g) return { view: { day, phase: 'home' } };
  const h = g.history;
  const current = questions[g.ids[h.length]];
  const active = g.ends && current;
  const expired = active && now > g.ends + 750;
  let changed = old !== g;
  if (expired || (active && action === 'answer' && turn === g.turn)) {
    const value = expired || typeof body.answer !== 'string' ? '' : body.answer.trim().slice(0, 80);
    const hit = judge(current, value);
    const double = body.boost === true && !h.some((x) => x.double) && !expired && !!value;
    const distance = hit ? distances[hit[0]] * (double ? 2 : 1) : 0;
    g.score += distance;
    h.push({
      tag: current.tag,
      title: current.title,
      answer: hit ? value.replace(/[^\p{L}\d .’'&-]/gu, '') : '',
      detail: hit?.[2] || '',
      distance,
      double,
      label: hit ? tiers[hit[0]] : expired || body.timeout ? 'Tijd om' : value ? 'Plons!' : 'Overgeslagen',
    });
    g.ends = 0;
    g.turn = nonce();
    changed = true;
  } else if (!active && action === 'next' && turn === g.turn && h.length < g.ids.length) {
    g.ends = now + 25000;
    g.turn = nonce();
    changed = true;
  }
  const done = h.length === g.ids.length;
  const choices = names(player);
  let publish = false;
  if (action === 'publish' && done && !practice && !g.posted && choices.includes(body.name)) {
    g.posted = body.name;
    changed = true;
    publish = true;
  }
  const phase = g.ends ? 'ask' : done ? 'finish' : 'result';
  const q = questions[g.ids[h.length]];
  const view = {
    day,
    mode,
    phase,
    turn: g.turn,
    score: g.score,
    history: h,
    total: g.ids.length,
    ...(phase === 'ask'
      ? { question: { title: q.title, tag: q.tag, sub: q.sub }, remaining: Math.max(0, g.ends - now) }
      : {}),
    ...(done && !practice ? { names: choices } : {}),
  };
  return { view, changed, publish, g };
}
module.exports = { advance, route, judge, dayKey, questions, nonce };
