'use strict';
const { createHash, randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { brotliDecompressSync } = require('node:zlib');
const words = JSON.parse(brotliDecompressSync(readFileSync(__dirname + '/lexicon.br')));
const groups = require('./questions.json');
const questions = groups.flat().sort((a, b) => a.id - b.id);
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' });
const dayKey = (time) => dayFormat.format(time);
// The Amsterdam day ends at 22:00 UTC in summer and 23:00 UTC in winter.
// Check the offset at the end of the day, including on both DST Sundays.
function closesAt(day) {
  const summer = Date.parse(day + 'T22:00:00Z');
  return summer / 1000 + (dayKey(summer) === day ? 3600 : 0);
}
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
const classic = [0, 5, 10, 15, 20, 25, 30];
const expanded = [0, 10, 20, 35, 50, 70, 100];
// Existing flights, including those saved before the update, keep their scale.
function scaleFor(g) {
  return g.scoring === 2 ? expanded : classic;
}
const duration = 30000;
const original = groups.map((group) => group.filter((q) => q.id < 102));
// Each flight gets four Dutch themes, a world trip, international popular
// culture and one everyday question. Keep the original groups for saved days.
const themes = {
  people: [0, 1, 2, 3, 4, 5, 6, 102],
  places: [103, 104, 105, 106, 107, 108, 109, 110, 111],
  culture: [49, 86, 88, 89, 90, 125, 126, 144],
  polder: [79, 80, 82, 85, 87, 97, 128, 140, 143, 145],
  world: [58, 72, 112, 113, 114, 115, 116, 117, 118, 119],
  pop: [73, 75, 76, 77, 78, 93, 123, 135, 141, 142],
  everyday: [
    81, 83, 84, 91, 92, 94, 95, 96, 98, 120, 121, 122, 124, 127, 129, 130, 131, 132, 133, 134, 136, 137, 138,
    139,
  ],
};
const previousPools = Object.values(themes).map((ids) => ids.map((id) => questions[id]));
// Starting with question 146 the editorial file groups new questions by
// the seven current themes. Legacy IDs keep their original group positions.
const current = Object.values(themes).map((ids, i) => {
  for (const q of groups[i]) if (q.id >= 146 && !q.retired) ids.push(q.id);
  return ids.map((id) => questions[id]);
});
for (const q of questions) {
  q.entries = new Map();
  q.byId = new Map();
  // The compiled dictionary encodes rarity in the original five-point steps.
  for (const [id, weight, k] of q.rows) {
    const item = q.byId.get(id) || { id, tier: weight / 5, name: words[id] };
    q.entries.set(words[k], item);
    q.byId.set(id, item);
    if (item.tier === 6 && !q.example) q.example = words[id];
  }
  for (const v of q.byId.values()) if (!q.entries.has(norm(v.name))) q.entries.set(norm(v.name), v);
  // Keep the first representative for each rarity in original dictionary order.
  // Substitute the player's own answer only after the turn has been scored.
  q.representatives = [];
  for (const item of q.byId.values()) q.representatives[item.tier] ??= item.name;
  // A mid-day catalogue update may add spellings immediately, while keeping
  // the existing daily players on the same weights until Amsterdam midnight.
  if (q.previous) {
    const prev = q.previous;
    prev.tiers = new Map(prev.weights.map(([id, weight]) => [id, weight / 5]));
    delete prev.weights;
    prev.representatives = [];
    for (const item of q.byId.values())
      prev.representatives[prev.tiers.get(item.id) ?? item.tier] ??= item.name;
  }
  delete q.rows;
}
function tierFor(q, item, day) {
  return day && day === q.previous?.day ? q.previous.tiers.get(item.id) ?? item.tier : item.tier;
}
function examplesFor(q, day) {
  return day && day === q.previous?.day ? q.previous.representatives : q.representatives;
}
// Lazy for scripts and tests. The production server primes these before listening.
function prepareSearch(q) {
  if (q.search) return;
  // Keep alternative spellings tied to the original score and counter.
  q.search = new Map(q.entries);
  const variants = new Map();
  q.firstWords = new Map();
  for (const v of q.byId.values()) {
    const title = v.name.replace(/^(de|het|een|the|a|an)\s+/i, '');
    const first = norm(title.split(' ')[0]);
    if (first.length >= 5 && first !== norm(title) && !q.firstWords.has(first))
      q.firstWords.set(first, v.name);
    const choices = [title, title.replace(/\s+en\s+|&/gi, ''), title.replace(/&/g, ' en ')];
    if (themes.people.includes(q.id) || q.id === 126 || q.id === 141) {
      const last = title.split(' ').at(-1);
      if (norm(last).length >= 4) choices.push(last);
    }
    for (const variant of choices) {
      const key = norm(variant);
      if (key && !q.entries.has(key))
        variants.set(key, variants.has(key) && variants.get(key) !== v ? null : v);
    }
  }
  for (const [key, v] of variants) if (v) q.search.set(key, v);
  // Group by the first two letters without changing tie order or exposing
  // any answers to the client. Most keystrokes now examine a single bucket.
  q.completions = new Map();
  for (const entry of [...q.search].sort((a, b) => a[1].tier - b[1].tier)) {
    const bucket = entry[0].slice(0, 2);
    if (!q.completions.has(bucket)) q.completions.set(bucket, []);
    q.completions.get(bucket).push(entry);
  }
}
const schedules = new Map();
function route(day, seed, practice = '') {
  const shuffle = (ids) => ids.sort((a, b) => hash(day + practice + a) - hash(day + practice + b));
  if (practice) {
    const daily = new Set(route(day, seed));
    return shuffle(
      current.map((group, i) => {
        const options = group.filter((q) => !daily.has(q.id));
        return options[hash(practice + i) % options.length].id;
      }),
    );
  }
  // Keep the live day consistent for people joining before and after deployment.
  const updated = day >= '2027-01-01';
  const start = updated ? '2027-01-01' : '2026-12-30';
  const legacy = day < '2026-12-30';
  const index = (Date.parse(day) - (legacy ? 0 : Date.parse(start))) / 86400000;
  const pool = legacy ? original : updated ? current : previousPools;
  // A different order per lap prevents small categories from repeating as a set.
  const selected = pool.map((g, i) => {
    const offset = legacy ? index + i * 3 : index,
      lap = Math.floor(offset / g.length);
    const keyFor = (n) => (legacy ? '' : updated ? 'mix2-' : 'mix-') + seed + '-' + i + '-' + n;
    const key = keyFor(lap);
    if (!schedules.has(key)) {
      if (schedules.size > 80) schedules.clear();
      const orderFor = (key) => g.map((q) => q.id).sort((a, b) => hash(key + '-' + a) - hash(key + '-' + b));
      const order = orderFor(key);
      if (legacy) {
        const last = lap % 2 === 0 ? 0 : 1;
        order.push(...order.splice(order.indexOf(g[last].id), 1));
        if (order[0] === g[1 - last].id) order.unshift(...order.splice(1, 1));
      } else {
        // Keep the last question in place, so the next lap can reproduce
        // yesterday's choice without iterating through all earlier laps.
        const blocked = lap === 0
          ? route(updated ? '2026-12-31' : '2026-12-29', seed)
          : [orderFor(keyFor(lap - 1)).at(-1)];
        const first = order.findIndex((id) => !blocked.includes(id));
        if (first > 0) order.unshift(...order.splice(first, 1));
      }
      schedules.set(key, order);
    }
    const order = schedules.get(key);
    return order[offset % g.length];
  });
  return shuffle(selected);
}
// The same query is compared with many candidates. Reuse three rows (the
// third is needed for adjacent swaps) and only compute the reachable band.
function distanceTo(key) {
  const size = key.length + 1;
  let before = new Uint16Array(size), previous = new Uint16Array(size), row = new Uint16Array(size);
  let letters = 0;
  for (let j = 0; j < key.length; j++) letters |= 1 << (key.charCodeAt(j) & 31);

  return (candidate, limit) => {
    const miss = limit + 1;
    if (Math.abs(candidate.length - key.length) > limit) return miss;
    // Each character absent from the query needs at least one edit. Bit
    // collisions only allow extra candidates through to the exact check.
    let absent = 0;
    for (let i = 0; i < candidate.length; i++) {
      if (!(letters & (1 << (candidate.charCodeAt(i) & 31))) && ++absent > limit) return miss;
    }
    for (let j = 0; j <= Math.min(key.length, limit + 1); j++) previous[j] = j;
    for (let i = 1; i <= candidate.length; i++) {
      const start = Math.max(1, i - limit);
      const end = Math.min(key.length, i + limit);
      row[start - 1] = start === 1 ? i : miss;
      if (end < key.length) row[end + 1] = miss;
      let best = miss;
      for (let j = start; j <= end; j++) {
        let d = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + Number(candidate[i - 1] !== key[j - 1]));
        if (i > 1 && j > 1 && candidate[i - 1] === key[j - 2] && candidate[i - 2] === key[j - 1])
          d = Math.min(d, before[j - 2] + 1);
        row[j] = d;
        best = Math.min(best, d);
      }
      if (best > limit) return miss;
      const spare = before;
      before = previous;
      previous = row;
      row = spare;
    }
    return previous[key.length];
  };
}
function warmQuestions() {
  for (const q of questions) prepareSearch(q);
}

function suggest(q, key) {
  // Common prefixes and recurring typos are independent of any player's state.
  // Bound memory per question. Never cache a score, session or a whole turn.
  if (key.length < 2) return;
  if (!q.recent) q.recent = new Map();
  if (q.recent.has(key)) return q.recent.get(key);
  const name = findSuggestion(q, key);
  if (q.recent.size >= 128) q.recent.delete(q.recent.keys().next().value);
  q.recent.set(key, name);
  return name;
}
function findSuggestion(q, key) {
  prepareSearch(q);
  if (q.search.has(key)) return q.search.get(key).name;
  const prefix = q.completions.get(key.slice(0, 2))?.find(([k]) => k.startsWith(key))?.[1].name;
  if (prefix || key.length === 2) return prefix;
  const distance = distanceTo(key);
  let near;
  const limit = key.length >= 10 ? 3 : key.length >= 6 ? 2 : key.length >= 3 ? 1 : 0;
  let min = limit + 1;
  for (const [k, v] of q.search) {
    if (!limit || k.length < 3 || Math.abs(key.length - k.length) >= min) continue;
    const d = distance(k, min - 1);
    if (d < min) {
      near = v.name;
      min = d;
      if (d === 1) return v.name;
    }
  }
  if (min > 1 && key.length >= 5) {
    for (const [first, name] of q.firstWords) if (distance(first, 1) <= 1) return name;
  }
  return near;
}
function match(q, raw) {
  const key = norm(raw);
  const exact = q.entries.get(key);
  if (exact) return { exact, suggestion: exact.name };
  prepareSearch(q);
  const bare = norm(raw.trim().replace(/^(de|het|een|the|a|an)\s+/i, ''));
  const keys = bare && bare !== key ? [key, bare] : [key];
  for (const k of keys) {
    const alias = q.search.get(k);
    if (alias) return { suggestion: alias.name };
  }
  // Also understand regular plurals and common diminutives. Always confirm
  // a heuristic match instead of silently turning it into another answer.
  const singular = key.replace(/(tjes|jes|en|s)$/, '');
  if (singular.length >= 3 && q.search.has(singular)) return { suggestion: q.search.get(singular).name };
  for (const k of keys.reverse()) {
    const suggestion = suggest(q, k);
    if (suggestion) return { suggestion };
  }
  return {};
}
function noMatch(raw) {
  return { error: norm(raw).length < 3 ? 'Typ nog wat letters.' : 'Niet herkend. Probeer een andere spelling.' };
}
// Read-only typing checks never build history/examples or advance an expired
// turn. An alias can be exact even when the displayed spelling is different.
function preview(g, body, now) {
  const turn = g?.turn;
  if (!g?.ends || now >= g.ends || body.turn !== turn) return { turn };
  const raw = typeof body.answer === 'string' ? body.answer.slice(0, 90) : '';
  const { exact, suggestion } = match(questions[g.ids[g.history.length]], raw);
  return {
    turn,
    feedback: suggestion ? { suggestion } : noMatch(raw),
    ...(body.check === true ? { exact: Boolean(exact) } : {}),
  };
}
function nickname(s) {
  const name = typeof s === 'string' ? s.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  return /^[\p{L}\d][\p{L}\d _-]{1,17}$/u.test(name) ? name : '';
}
function advance(old, body, day, seed, mode, player, now) {
  const practice = mode === 'practice';
  const scoring = practice || day >= '2026-12-30' ? 2 : 1;
  const { action, turn } = body;
  let g = old,
    feedback,
    completed = false;
  if (action === 'start' && (!g || (practice && body.reset))) {
    g = {
      scoring,
      ids: route(day, seed, practice ? nonce() : ''),
      history: [],
      score: 0,
      turn: nonce(),
      ends: now + duration,
    };
  }
  const scale = scaleFor(g || { scoring });
  if (!g) return { view: { day, phase: 'home', scale } };
  const h = g.history;
  let changed = old !== g;
  const q = questions[g.ids[h.length]];
  const active = g.ends && q;
  const expired = active && now >= g.ends;
  if (expired || (active && turn === g.turn && ['answer', 'complete'].includes(action))) {
    const raw = typeof body.answer === 'string' ? body.answer.slice(0, 90) : '';
    const { exact: hit, suggestion } = expired ? {} : match(q, raw);
    if (!expired && (action === 'complete' || !hit)) {
      feedback = suggestion ? { suggestion } : noMatch(raw);
    } else {
      const tier = hit ? tierFor(q, hit, practice ? null : day) : 0;
      const points = scale[tier];
      g.score += points;
      h.push({
        tag: q.tag,
        title: q.title,
        answer: hit?.name || '',
        points,
        label: labels[tier],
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
  const phase = g.ends ? 'ask' : done ? 'finish' : 'result';
  const view = {
    day,
    mode,
    phase,
    turn: g.turn,
    score: g.score,
    scale,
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
    const last = h.at(-1);
    view.examples = [];
    for (let tier = scale.length - 1; tier > 0; tier--) {
      const points = scale[tier];
      const name = points === last.points ? last.answer : examplesFor(previous, practice ? null : day)[tier];
      if (name) view.examples.push({ points, name, label: labels[tier] });
    }
  }
  return { view, changed, g, completed };
}
// A former display name can now be an alias. Resolve old counter IDs through
// the same dictionary as new submissions without rewriting any saved scores.
function countedAnswer(q, id) {
  return q.byId.get(id) ?? (words[id] && q.entries.get(norm(words[id])));
}
function report(g, counts = {}, total = 0, lower = 0, best = 0, day = null) {
  const scale = scaleFor(g);
  // Only process answers actually given. A practice round has no distribution.
  const answers = g.history.map(() => new Map());
  for (const [key, value] of Object.entries(counts)) {
    const pair = /^(\d+)-(\d+)$/.exec(key);
    if (!pair) continue;
    const i = Number(pair[1]);
    if (i >= answers.length) continue;
    const q = questions[g.ids[i]];
    const entry = countedAnswer(q, Number(pair[2]));
    if (!entry || !Number(value)) continue;
    const row = answers[i].get(entry.id);
    if (row) row.count += Number(value);
    else answers[i].set(entry.id, { name: entry.name, points: scale[tierFor(q, entry, day)], count: Number(value) });
  }
  const breakdown = g.history.map((r, i) => {
    const q = questions[g.ids[i]];
    const rows = [...answers[i].values()];
    const choice = countedAnswer(q, r.choice);
    rows.sort((a, b) => a.count - b.count || b.points - a.points || a.name.localeCompare(b.name, 'nl'));
    const correct = rows.reduce((n, r) => n + r.count, 0);
    let example = examplesFor(q, day)[6];
    if (choice?.name === example) {
      for (const entry of q.byId.values()) {
        if (tierFor(q, entry, day) === 6 && entry.id !== choice.id) {
          example = entry.name;
          break;
        }
      }
    }
    return { example, rows, correct, mine: answers[i].get(choice?.id)?.count ?? 0 };
  });
  return {
    breakdown,
    total,
    lower,
    best,
    percent: total > 1 ? Math.round((lower * 100) / (total - 1)) : null,
  };
}
module.exports = {
  advance,
  preview,
  route,
  questions,
  themes,
  nonce,
  nickname,
  report,
  dayKey,
  closesAt,
  norm,
  suggest,
  warmQuestions,
  scaleFor,
};
