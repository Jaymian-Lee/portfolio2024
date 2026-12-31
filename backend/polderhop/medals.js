'use strict';
const { norm } = require('../../public/polderhop/matching.mjs');

// Stable IDs: claimed medals stay claimed when their display names change.
const medals = [
  ['takeoff', 'flights', 1, 3],
  ['sunrise', 'days', 1, 4],
  ['seven', 'correct', 7, 5],
  ['spark', 'stars', 1, 5],
  ['wind', 'best', 350, 7],
  ['trainer', 'practice', 5, 8],
  ['training20', 'practice', 20, 12],
  ['training50', 'practice', 50, 16],
  ['training100', 'practice', 100, 24],
  ['comet', 'combo', 3, 10],
  ['tulips', 'streak', 3, 12],
  ['cloud', 'best', 500, 12],
  ['islands', 'days', 10, 15],
  ['stars5', 'stars', 5, 8],
  ['stars', 'stars', 25, 15],
  ['stars100', 'stars', 100, 30],
  ['orbit', 'flights', 25, 18],
  ['crown', 'best', 700, 25],
  ['week', 'streak', 7, 25],
  ['fortnight', 'streak', 14, 30],
  ['month', 'streak', 30, 45],
  ['miles', 'points', 20000, 30],
  ['century', 'flights', 100, 50],
  ['rainbow', 'bands', 6, 15],
  ['climb', 'ascent', 4, 10],
  ['abc', 'initials', 7, 12],
  ['secret1', 'comeback', 1, 10],
  ['secret2', 'mirror', 1, 18],
  ['secret3', 'calendar', 1, 15],
  ['secret4', 'finale', 1, 12],
];

// Keep only the best result per challenge. Never combine partial runs from
// different days or store words or initials on the wallet.
const records = ['best', 'correct', 'combo', 'bands', 'ascent', 'initials', 'comeback', 'mirror', 'calendar', 'finale'];
function mergeRecords(target, source) {
  for (const key of records) {
    if (source[key] > (target[key] || 0)) target[key] = source[key];
  }
}

function album(p) {
  const stats = p.pilotStats || {};
  return medals.map(([id, key, goal, amount]) => ({
    id,
    goal,
    amount,
    value: p.claimed?.includes(id) ? goal : Math.min(goal, stats[key] || 0),
    claimed: p.claimed?.includes(id) || false,
  }));
}

// Daily counters stay separate until dates are deduplicated. A practice
// landing carries only a count, never points or answer statistics.
function addFlight(totals, { score, history = [] }) {
  totals.flights = (totals.flights || 0) + 1;
  totals.points = (totals.points || 0) + score;
  totals.best = Math.max(totals.best || 0, score);
  totals.correct = Math.max(totals.correct || 0, history.filter((r) => r.points > 0).length);
  const bands = new Set(), initials = new Set();
  let combo = 0, climb = 0, previous = 0;
  for (const { points, answer } of history) {
    if (points === 100) totals.stars = (totals.stars || 0) + 1;
    combo = points >= 70 ? combo + 1 : 0;
    totals.combo = Math.max(totals.combo || 0, combo);
    if (points > 0) {
      bands.add(points);
      const letter = norm(answer || '').match(/[a-z]/)?.[0];
      if (letter) initials.add(letter);
    }
    climb = !points ? 0 : points > previous ? climb + 1 : 1;
    previous = points;
    totals.ascent = Math.max(totals.ascent || 0, climb);
  }
  mergeRecords(totals, { bands: bands.size, initials: initials.size });
  if (score === 365) totals.calendar = 1;
  if (history.length === 7) {
    const scores = history.map(r => r.points);
    if (!scores[0] && scores.slice(1).every(n => n > 0)) totals.comeback = 1;
    if (scores.every((n, i) => n > 0 && n === scores[6 - i])) totals.mirror = 1;
    if (scores.slice(-3).every(n => n === 100)) totals.finale = 1;
  }
  return totals;
}

function record(p, day, landing) {
  if (!landing.daily && !landing.score) return [];
  return credit(p, day, landing.daily, landing.daily ? addFlight({}, landing) : { flights: 1 });
}

function credit(p, day, daily, totals) {
  const old = album(p);
  const stats = (p.pilotStats ??= {});
  if (daily) {
    const dates = new Set(stats.dates);
    // Seed the last known streak on accounts from before guest transfers.
    if (!stats.dates && stats.last) {
      for (let i = 0; i < Math.min(365, stats.chain); i++)
        dates.add(new Date(Date.parse(stats.last) - i * 86400000).toISOString().slice(0, 10));
    }
    if (dates.has(day)) return [];
    dates.add(day);
    stats.days = (stats.days || 0) + 1;
    const ordered = [...dates].sort();
    let run = 0,
      previous;
    for (const date of ordered) {
      run = Date.parse(date) - previous === 86400000 ? run + 1 : 1;
      previous = Date.parse(date);
      stats.streak = Math.max(stats.streak || 0, run);
    }
    // Preserve uninterrupted streaks even if older dates have aged out.
    if (Date.parse(day) - Date.parse(stats.last) === 86400000) run = Math.max(run, stats.chain + 1);
    if (!stats.last || day > stats.last) stats.last = day;
    stats.chain = Math.max(run, day < stats.last ? stats.chain : 0);
    stats.streak = Math.max(stats.streak, stats.chain);
    stats.dates = ordered.filter((d) => Date.parse(stats.last) - Date.parse(d) < 365 * 86400000);
    for (const key of ['flights', 'points', 'stars']) stats[key] = (stats[key] || 0) + (totals[key] || 0);
    mergeRecords(stats, totals);
  } else stats.practice = (stats.practice || 0) + totals.flights;
  const advances = album(p).filter((m, i) => m.value > old[i].value);
  const latest = advances.findLast((m) => m.value === m.goal);
  if (latest) p.lastMedal = latest.id;
  return advances.map((m) => m.id);
}

function collect(p, id) {
  const ready = album(p).filter((m) => (id === 'all' || id === m.id) && m.value === m.goal && !m.claimed);
  if (!ready.length) return { error: 'Geen beloning meer klaar. Je vliegpas is bijgewerkt.' };
  const payout = ready.reduce((sum, m) => sum + m.amount, 0);
  p.claimed = [...(p.claimed || []), ...ready.map((m) => m.id)];
  p.coins += payout;
  return { payout };
}
module.exports = { album, record, collect, addFlight, credit, mergeRecords };
