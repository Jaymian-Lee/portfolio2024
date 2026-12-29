'use strict';
const { createHash, randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { brotliDecompressSync } = require('node:zlib');
const words = JSON.parse(brotliDecompressSync(readFileSync(__dirname + '/lexicon.br')));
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
    .replace(/ø/g, 'o')
    .replace(/[^a-z0-9]/g, '');
const labels = ['Tijd om', 'Veelgehoord', 'Bekend', 'Origineel', 'Bijzonder', 'Zeldzaam', 'Legendarisch'];
const duration = 30000;
for (const q of questions) {
  q.entries = new Map();
  q.byId = new Map();
  for (const [id, points, k] of Object.values(q.digests)) {
    const item = { id, points, name: words[id] };
    q.entries.set(words[k], item);
    q.byId.set(id, item);
    if (points === 30 && !q.example) q.example = words[id];
  }
  for (const v of q.byId.values()) if (!q.entries.has(norm(v.name))) q.entries.set(norm(v.name), v);
  delete q.digests;
}
const schedules = new Map();
function route(day, seed, practice = '') {
  const index = Date.parse(day) / 86400000;
  // A different order per lap prevents small categories from repeating as a set.
  const selected = groups.map((g, i) => {
    const offset = index + i * 3,
      lap = Math.floor(offset / g.length);
    const key = seed + '-' + i + '-' + lap;
    if (!schedules.has(key)) {
      if (schedules.size > 80) schedules.clear();
      const order = g.map((q) => q.id).sort((a, b) => hash(key + '-' + a) - hash(key + '-' + b));
      // Alternate boundary pools so yesterday's prompt never starts a new lap.
      const last = lap % 2 === 0 ? 0 : 1,
        blocked = 1 - last;
      order.push(...order.splice(order.indexOf(g[last].id), 1));
      if (order[0] === g[blocked].id) order.unshift(...order.splice(1, 1));
      schedules.set(key, order);
    }
    const id = schedules.get(key)[offset % g.length];
    if (!practice) return id;
    const rest = g.filter((q) => q.id !== id);
    return rest[hash(practice + i) % rest.length].id;
  });
  return selected.sort((a, b) => hash(day + practice + a) - hash(day + practice + b));
}
function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  return (
    i < a.length &&
    (a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)))
  );
}
function suggest(q, key, tab) {
  if (key.length < 3) return;
  let best,
    ambiguous = false;
  for (const [k, v] of q.entries) {
    if (tab && k.startsWith(key)) return v.name;
    if (k.length < 3 || !oneOff(k, key)) continue;
    if (best && best !== v.name) ambiguous = true;
    best = v.name;
  }
  if (!ambiguous) return best;
}
function nickname(s) {
  const name = typeof s === 'string' ? s.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  return /^[\p{L}\d][\p{L}\d _-]{1,17}$/u.test(name) ? name : '';
}
function advance(old, body, day, seed, mode, player, now) {
  const practice = mode === 'practice';
  const { action, turn } = body;
  let g = old,
    feedback,
    publish = false,
    completed = false;
  if (action === 'start' && (!g || (practice && body.reset))) {
    g = {
      ids: route(day, seed, practice ? nonce() : ''),
      history: [],
      score: 0,
      turn: nonce(),
      ends: now + duration,
    };
  }
  if (!g) return { view: { day, phase: 'home' } };
  const h = g.history;
  let changed = old !== g;
  const q = questions[g.ids[h.length]];
  const active = g.ends && q;
  const expired = active && now >= g.ends;
  if (expired || (active && turn === g.turn && ['answer', 'complete'].includes(action))) {
    const key = norm(typeof body.answer === 'string' ? body.answer.slice(0, 90) : '');
    const hit = expired ? null : q.entries.get(key);
    if (!expired && (action === 'complete' || !hit)) {
      const suggestion =
        action === 'complete' && key.length < 3 ? null : hit?.name || suggest(q, key, action === 'complete');
      feedback = suggestion
        ? { suggestion }
        : { error: action === 'complete' ? 'Typ nog wat letters.' : 'Niet herkend. Probeer iets anders!' };
    } else {
      const points = hit?.points || 0;
      g.score += points;
      h.push({
        tag: q.tag,
        title: q.title,
        answer: hit?.name || '',
        points,
        label: labels[points / 5],
        choice: hit?.id ?? null,
      });
      g.turn = nonce();
      g.ends = 0;
      changed = true;
      completed = !practice && h.length === g.ids.length;
    }
  } else if (!active && q && action === 'next' && turn === g.turn) {
    g.ends = now + duration;
    g.turn = nonce();
    changed = true;
  }
  const done = h.length === g.ids.length;
  if (action === 'publish' && done && !practice && !g.posted) {
    const name = nickname(body.name);
    if (name) {
      g.posted = name;
      publish = true;
      changed = true;
    } else feedback = { error: 'Gebruik 2–18 letters, cijfers, spaties, - of _.' };
  }
  const phase = g.ends ? 'ask' : done ? 'finish' : 'result';
  const view = {
    day,
    mode,
    phase,
    turn: g.turn,
    score: g.score,
    total: g.ids.length,
    feedback,
    history: h.map(({ choice, ...r }) => r),
    ...(phase === 'ask'
      ? { question: { title: q.title, tag: q.tag, sub: q.sub }, remaining: Math.max(0, g.ends - now) }
      : {}),
  };
  // Only release examples once this turn has been irrevocably scored.
  if (phase !== 'ask') {
    const previous = questions[g.ids[h.length - 1]];
    const examples = new Map();
    for (const { points, name } of previous.byId.values()) {
      if (!examples.has(points) || name === h.at(-1).answer)
        examples.set(points, { points, name, label: labels[points / 5] });
    }
    view.examples = [...examples.values()].sort((a, b) => b.points - a.points);
  }
  return { view, changed, g, publish, completed };
}
function report(g, counts = {}, total = 0, lower = 0, best = 0) {
  const breakdown = g.history.map((r, i) => {
    const q = questions[g.ids[i]];
    const rows = [];
    for (const entry of q.byId.values()) {
      const count = Number(counts[i + '-' + entry.id] || 0);
      if (count) rows.push({ name: entry.name, points: entry.points, count });
    }
    rows.sort((a, b) => a.count - b.count || b.points - a.points || a.name.localeCompare(b.name, 'nl'));
    const correct = rows.reduce((n, r) => n + r.count, 0);
    const example = [...q.byId.values()].find((a) => a.points === 30 && a.id !== r.choice)?.name || q.example;
    return { example, rows, correct, mine: Number(counts[i + '-' + r.choice]) || 0 };
  });
  return {
    breakdown,
    total,
    lower,
    best,
    percent: total > 1 ? Math.round((lower * 100) / (total - 1)) : null,
  };
}
module.exports = { advance, route, questions, nonce, nickname, report, dayKey, norm, suggest };
