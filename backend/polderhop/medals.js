'use strict';

// Stable IDs: claimed medals stay claimed when their display names change.
const medals = [
  ['takeoff', 'flights', 1, 3],
  ['sunrise', 'days', 1, 4],
  ['seven', 'correct', 7, 5],
  ['spark', 'stars', 1, 5],
  ['wind', 'best', 350, 7],
  ['trainer', 'practice', 5, 8],
  ['comet', 'combo', 3, 10],
  ['tulips', 'streak', 3, 12],
  ['cloud', 'best', 500, 12],
  ['islands', 'days', 10, 15],
  ['stars', 'stars', 25, 15],
  ['orbit', 'flights', 25, 18],
  ['crown', 'best', 700, 25],
  ['week', 'streak', 7, 25],
  ['miles', 'points', 20000, 30],
  ['century', 'flights', 100, 50],
];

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
  let combo = 0;
  for (const { points } of history) {
    if (points === 100) totals.stars = (totals.stars || 0) + 1;
    combo = points >= 70 ? combo + 1 : 0;
    totals.combo = Math.max(totals.combo || 0, combo);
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
    for (const key of ['best', 'correct', 'combo']) stats[key] = Math.max(stats[key] || 0, totals[key] || 0);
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
module.exports = { album, record, collect, addFlight, credit };
