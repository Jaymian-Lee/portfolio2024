const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/ĳ/g, 'ij')
    .replace(/ø/g, 'o')
    .replace(/[^a-z0-9]/g, '');
const labels = ['Tijd om', 'Veelgehoord', 'Bekend', 'Origineel', 'Bijzonder', 'Zeldzaam', 'Legendarisch'];
// Lazy for scripts and tests. The production server primes these before listening.
function prepareSearch(q) {
  if (q.ready || (q.search && !q.indexer)) return;
  while (!indexStep(q)) { /* synchronous fallback for the first lookup */ }
}

// Let the browser build the larger city/name indexes in small idle slices.
// A lookup during construction can finish the same iterator without rebuilding.
function indexStep(q) {
  if (q.ready) return true;
  q.indexer ??= buildIndex(q);
  if (!q.indexer.next().done) return false;
  q.ready = true;
  q.indexer = null;
  return true;
}
function* buildIndex(q) {
  let n = 0;
  // Keep alternative spellings tied to the original score and counter.
  q.search = new Map(q.entries);
  const variants = new Map();
  q.firstWords = new Map();
  for (const v of q.byId.values()) {
    if (++n % 512 === 0) yield;
    const title = v.name.replace(/^(de|het|een|the|a|an)\s+/i, '');
    const first = norm(title.split(' ')[0]);
    if (first.length >= 5 && first !== norm(title) && !q.firstWords.has(first))
      q.firstWords.set(first, v.name);
    const choices = [title, title.replace(/\s+en\s+|&/gi, ''), title.replace(/&/g, ' en ')];
    if (q.surnames) {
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
  // Group by the first two letters without changing tie order. Most keystrokes now examine a single bucket.
  q.completions = new Map();
  for (const entry of [...q.search].sort((a, b) => a[1].tier - b[1].tier)) {
    if (++n % 2048 === 0) yield;
    const bucket = entry[0].slice(0, 2);
    if (!q.completions.has(bucket)) q.completions.set(bucket, []);
    q.completions.get(bucket).push(entry);
  }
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
export { norm, labels, indexStep, prepareSearch, suggest, match, noMatch };
