import { labels, match, noMatch, norm, indexStep } from './matching.mjs';

export const historyKey = 'ph:practice:history';
// Keep only question numbers, never answers, tickets, scores or player data.
// Thirty flights cover the largest theme without growing the request over time.
export function practiceHistory(storage) {
  let history = { round: 0, recent: [] };
  function read() {
    try {
      const saved = JSON.parse((storage ?? localStorage).getItem(historyKey));
      if (Number.isSafeInteger(saved?.round) && saved.round >= history.round &&
          Array.isArray(saved.recent) && saved.recent.length === Math.min(30, saved.round) * 7 &&
          saved.recent.every(id => Number.isInteger(id) && id >= 0 && id < 1000))
        history = saved;
    } catch { /* Storage is optional in private windows. */ }
    return history;
  }
  function started(ids) {
    if (!Array.isArray(ids) || ids.length !== 7) return;
    const previous = read();
    history = { round: previous.round + 1, recent: previous.recent.concat(ids).slice(-210) };
    try { (storage ?? localStorage).setItem(historyKey, JSON.stringify(history)); }
    catch { /* Keep using the in-memory history. */ }
  }
  return { read, started };
}

// Build one question at a time away from the submit/next handlers. The
// active flight is the only one with indexes. Never persist a dictionary.
export function unpack({ rows, question, surnames }) {
  const entries = new Map(), byId = [], examples = [];
  for (const [name, tier, ...aliases] of rows) {
    const item = { name, tier };
    byId.push(item);
    examples[tier] ??= name;
    entries.set(norm(name), item);
    for (const key of aliases) entries.set(key, item);
  }
  return { entries, byId, examples, question, surnames };
}

export function practiceFlight({ day, ticket, scale, deck }, profile) {
  const answers = [], history = [], breakdown = [];
  let score = 0, index = 0, asking = false;
  const indexed = [];
  const get = i => indexed[i] ??= unpack(deck[i]);
  function warm(i) {
    return i < index || i >= deck.length || indexStep(get(i));
  }
  function ask() {
    asking = true;
    const turn = ticket + '-' + index;
    return { day, mode: 'practice', phase: 'ask', question: deck[index].question,
      turn, score, scale, total: deck.length, history, profile, remaining: 30000 };
  }
  function check(raw) {
    const { exact, suggestion } = match(get(index), raw);
    return { exact: !!exact, feedback: suggestion ? { suggestion } : noMatch(raw) };
  }
  function answer(raw, expired) {
    if (!asking) return;
    const q = get(index);
    const key = expired ? null : norm(raw);
    const hit = q.entries.get(key);
    if (!expired && !hit) return { feedback: check(raw).feedback };
    asking = false;
    const points = scale[hit?.tier || 0];
    answers.push(key);
    score += points;
    const { tag, title } = q.question;
    history.push({ tag, title, points, answer: hit?.name || '', label: labels[hit?.tier || 0] });
    const examples = [];
    for (let tier = scale.length - 1; tier > 0; tier--) {
      const name = tier === hit?.tier ? hit.name : q.examples[tier];
      if (name) examples.push({ name, points: scale[tier], label: labels[tier] });
    }
    const example = q.examples[6] === hit?.name
      ? q.byId.find(v => v.tier === 6 && v !== hit)?.name || q.examples[6] : q.examples[6];
    breakdown.push({ example });
    indexed[index] = deck[index] = null;
    const done = ++index === deck.length;
    return { day, mode: 'practice', phase: done ? 'finish' : 'result', score, scale,
      total: deck.length, history, examples, profile, report: { total: 0, breakdown } };
  }
  return { ask, check, answer, warm, ticket, answers };
}
