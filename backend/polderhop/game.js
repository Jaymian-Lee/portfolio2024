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
const { norm, labels, prepareSearch, suggest, match, noMatch } = require('../../public/polderhop/matching.mjs');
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
  q.surnames = themes.people.includes(q.id) || q.id === 126 || q.id === 141;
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
const schedules = new Map();
// Prefer a different kind of question when several unused prompts fit.
// In particular, two different regions or letter filters can feel identical.
const related = new Map([
  [0, 5, 6, 148, 141, 168], [1, 102, 147], [2, 149, 150, 151, 137],
  [104, 109, 110], [105, 106, 107, 108], [152, 153], [154, 155], [156, 157],
  [49, 90, 158], [88, 144], [82, 85, 87, 95, 134], [128, 138, 139, 183],
  [112, 113, 114, 115, 116], [117, 118, 119], [162, 163, 164, 165, 166, 167],
  [73, 76, 169], [142, 159, 170, 171], [92, 123, 135], [98, 129, 172, 173],
].flatMap(group => group.map(id => [id, group[0]])));
function practiceRoute(day, seed, ticket, previous) {
  const daily = new Set(route(day, seed));
  const recent = Array.isArray(previous?.recent) ? previous.recent.slice(-210) : [];
  const round = Number.isSafeInteger(previous?.round) && previous.round >= 0 ? previous.round : 0;
  const avoid = new Set(recent.slice(-7).map(id => related.get(id)));
  const selected = current.map((group, i) => {
    const options = group.filter(q => !daily.has(q.id));
    // One draw per theme per flight. Finish a shuffled lap before reusing a
    // prompt, and keep a rolling exclusion across the boundary between laps.
    const n = options.length;
    const window = Math.min(n - 1, Math.max(9, round % n));
    const blocked = new Set(recent.slice(-7 * window));
    const fresh = options.filter(q => !blocked.has(q.id));
    const varied = fresh.filter(q => !related.has(q.id) || !avoid.has(related.get(q.id)));
    // History is a preference, never a source of valid question IDs.
    const pool = varied.length ? varied : fresh.length ? fresh : options;
    const id = pool[hash(ticket + ':' + i) % pool.length].id;
    if (related.has(id)) avoid.add(related.get(id));
    return id;
  });
  return selected;
}
function route(day, seed, practice = '', previous) {
  const shuffle = (ids) => ids.sort((a, b) => hash(day + practice + a) - hash(day + practice + b));
  if (practice) return shuffle(practiceRoute(day, seed, practice, previous));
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
function warmQuestions() {
  for (const q of questions) prepareSearch(q);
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
      ids: route(day, seed, practice ? nonce() : '', practice && { recent: old?.ids }),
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
