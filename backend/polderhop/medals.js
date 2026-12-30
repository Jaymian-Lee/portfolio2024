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
    value: Math.min(goal, stats[key] || 0),
    claimed: p.claimed?.includes(id) || false,
  }));
}

// Only called as part of the same conditional write as a scored, signed-in landing.
function record(p, day, { daily, score, history = [] }) {
  const old = album(p);
  const stats = (p.pilotStats ??= {});
  stats.flights = (stats.flights || 0) + 1;
  stats.points = (stats.points || 0) + score;
  stats.best = Math.max(stats.best || 0, score);
  stats.correct = Math.max(stats.correct || 0, history.filter((r) => r.points > 0).length);
  let combo = 0;
  for (const { points } of history) {
    if (points === 100) stats.stars = (stats.stars || 0) + 1;
    combo = points >= 70 ? combo + 1 : 0;
    stats.combo = Math.max(stats.combo || 0, combo);
  }
  if (daily) {
    stats.days = (stats.days || 0) + 1;
    stats.chain = Date.parse(day) - Date.parse(stats.last) === 86400000 ? stats.chain + 1 : 1;
    stats.last = day;
    stats.streak = Math.max(stats.streak || 0, stats.chain);
  } else stats.practice = (stats.practice || 0) + 1;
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
module.exports = { album, record, collect };
