'use strict';
const { album, record, collect, addFlight, credit } = require('./medals');
const catalog = require('./catalog');
const { kvPipeline, polderhopSave } = require('../kv');
const playerId = (user) => (user.account ? 'a' + user.account : 'g' + user.device);
const owns = (item, p) => (item.cost ? p.bought.includes(item.id) : p.flights >= item.flights);
function monday(day, offset = 0) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + offset * 7);
  return date.toISOString().slice(0, 10);
}
// Show actual totals, including progress beyond the last medal threshold.
function pilotSummary(p, day) {
  const s = p.pilotStats || {};
  const today = (Date.parse(day) - Date.parse(p.week)) / 86400000;
  const scores = Array(7).fill(null);
  for (const [date, entry] of Object.entries(p.days)) {
    const index = (Date.parse(date) - Date.parse(p.week)) / 86400000;
    if (index >= 0 && index < 7) scores[index] = entry.score;
  }
  return {
    flights: s.flights || 0,
    days: s.days || 0,
    practice: s.practice || 0,
    best: s.best || 0,
    points: s.points || 0,
    stars: s.stars || 0,
    combo: s.combo || 0,
    correct: s.correct || 0,
    streak: s.streak || 0,
    chain: Date.parse(day) - Date.parse(s.last) <= 86400000 ? s.chain || 0 : 0,
    scores,
    today,
  };
}
function fresh(week) {
  return {
    week,
    days: {},
    coins: 0,
    flights: 0,
    bought: [],
    equipped: { balloon: 'tulip', pilot: 'koos', basket: 'reed' },
    wins: 0,
  };
}
// Settle the closed week lazily. Reading a finished game never earns its reward again.
async function settle(p, id, week) {
  if (p.week === week) return 0;
  let bonus = 0;
  // A guest can rank, but a weekly payout requires an account on the closed board.
  if (id.startsWith('a') && Object.keys(p.days).length) {
    const key = 'polderhop:week:' + p.week;
    const [mine, top] = await kvPipeline([
      ['ZSCORE', key, id],
      ['ZRANGE', key, '0', '0', 'REV', 'WITHSCORES'],
    ]);
    if (mine != null && Number(mine) === Number(top[1])) {
      bonus = 50;
      p.wins++;
      p.coins += bonus;
      p.lastWin = p.week;
    }
  }
  p.days = {};
  p.week = week;
  return bonus;
}
function merge(p, other) {
  let transfer = other.coins;
  p.flights += other.flights;
  const duplicateWin = p.lastWin && p.lastWin === other.lastWin;
  p.wins += other.wins - (duplicateWin ? 1 : 0);
  if (duplicateWin) transfer -= 50;
  if (other.lastWin && (!p.lastWin || other.lastWin > p.lastWin)) p.lastWin = other.lastWin;
  p.bought = [...new Set([...p.bought, ...other.bought])];
  // Only one daily result per account, even when two devices played offline from each other.
  for (const [day, entry] of Object.entries(other.days)) {
    if (p.days[day]) {
      transfer -= entry.earned;
      p.flights--;
    } else p.days[day] = entry;
  }
  p.coins += Math.max(transfer, 0);
}
function land(p, day, score, daily, first, canEarn) {
  if ((daily && p.days[day]) || (!daily && !score)) return { earned: 0 };
  // Scores and flight milestones still count for guests. Never mint spendable
  // drops for a guest, including through later refreshes or account merges.
  const base = canEarn ? (daily ? 10 : 4) : 0;
  const extra = canEarn ? Math.floor(score / (daily ? 100 : 200)) : 0;
  const bonus = canEarn && first ? 10 : 0;
  const earned = base + extra + bonus;
  p.coins += earned;
  p.flights++;
  if (daily) p.days[day] = { score, earned };
  const gift = catalog.find((i) => i.flights === p.flights)?.name;
  return { base, extra, bonus, earned, gift, guest: !canEarn };
}
function wear(p, id, buy) {
  const item = catalog.find((i) => i.id === id);
  if (!item) return 'Dit artikel bestaat niet.';
  if (!owns(item, p)) {
    if (item.flights) return 'Maak eerst ' + item.flights + ' vluchten af.';
    if (!buy || p.coins < item.cost) return 'Je hebt nog niet genoeg druppels.';
    p.coins -= item.cost;
    p.bought.push(id);
  }
  p.equipped[item.slot] = id;
}
// Old wallets already have weekly scores but no counters. Recover the most recent
// practice result and today's answer statistics only from the original server games.
async function pendingFlights(p, day, device, guest) {
  const pending = p.pending ?? { days: {} };
  const missing = Object.entries(p.days).filter(
    ([date, entry]) => !entry.earned && !entry.counted && !pending.days[date],
  );
  const practice = guest && !p.pending && p.flights > Object.keys(p.days).length;
  if (missing.length || practice) {
    const prefix = 'polderhop:flight:' + day + ':';
    const [rawDaily, rawPractice] = await kvPipeline([
      ['GET', prefix + 'daily:' + device],
      ['GET', prefix + 'practice:' + device],
    ]);
    const daily = rawDaily && JSON.parse(rawDaily);
    for (const [date, { score }] of missing) {
      const history = date === day && daily?.score === score && daily.reward?.guest ? daily.history : [];
      pending.days[date] = addFlight({}, { score, history });
    }
    const last = rawPractice && JSON.parse(rawPractice);
    if (practice && last?.reward?.guest && last.score) pending.practice = addFlight({}, last);
  }
  for (const date of Object.keys(pending.days)) {
    if (Date.parse(day) - Date.parse(date) >= 365 * 86400000) delete pending.days[date];
  }
  return pending;
}
async function prepare(user, day, landing, order) {
  const canEarn = Boolean(user.account);
  const week = monday(day),
    id = playerId(user),
    guest = user.account ? 'g' + user.device : '';
  const reads = [['GET', 'polderhop:purse:' + id]];
  if (guest) reads.push(['GET', 'polderhop:purse:' + guest]);
  if (canEarn && landing?.daily)
    reads.push(['ZCOUNT', 'polderhop:flight:' + day + ':all', '(' + landing.score, '+inf']);
  const data = await kvPipeline(reads);
  const before = data[0],
    other = guest ? data[1] : null;
  const temp = other && JSON.parse(other);
  const p = before ? JSON.parse(before) : fresh(week);
  const previousPoints = p.pilotStats?.points || 0;
  let weekly = 0;
  if (canEarn) {
    const apply = (pending, fromGuest) => {
      if (pending.practice) credit(p, day, false, pending.practice);
      for (const date of Object.keys(pending.days).sort()) {
        if (fromGuest && (p.days[date] || p.pilotStats?.dates?.includes(date))) {
          // merge() handles same-week duplicates itself.
          if (!p.days[date]) temp.flights--;
          continue;
        }
        credit(p, date, true, pending.days[date]);
      }
    };
    apply(await pendingFlights(p, day, user.device, false), false);
    weekly = await settle(p, id, week);
    if (temp) {
      const pending = await pendingFlights(temp, day, user.device, true);
      if (temp.days[day] && !p.days[day]) {
        // An already started account game takes precedence over a different browser.
        const [bound] = await kvPipeline([['GET', 'polderhop:flight:' + day + ':account:' + user.account]]);
        if (bound && bound !== user.device) {
          delete temp.days[day];
          delete pending.days[day];
          temp.flights--;
        }
      }
      await settle(temp, guest, week);
      apply(pending, true);
      if (!before) p.equipped = temp.equipped;
      merge(p, temp);
    }
    for (const entry of Object.values(p.days)) if (!entry.earned) entry.counted = true;
  } else {
    p.pending = await pendingFlights(p, day, user.device, true);
    await settle(p, id, week);
  }
  const linkedPoints = (p.pilotStats?.points || 0) - previousPoints;
  const first = canEarn && landing?.daily ? Number(data.at(-1)) === 0 : undefined;
  const reward = landing ? land(p, day, landing.score, landing.daily, first, canEarn) : undefined;
  if (!canEarn && reward?.guest) {
    if (landing.daily) p.pending.days[day] = addFlight({}, landing);
    else addFlight((p.pending.practice ??= {}), landing);
  }
  const advances = reward?.earned ? record(p, day, landing) : [];
  let error, payout;
  if (order?.action === 'collect') {
    if (!canEarn) error = 'Log in om je druppels te claimen.';
    else ({ error, payout } = collect(p, order.medal));
  } else if (order) error = wear(p, order.item, order.buy === true);
  const days = Object.values(p.days);
  const next = JSON.stringify(p);
  const changed = other || (next !== before && (before || landing || (order && !error)));
  return {
    reward,
    payout,
    advances,
    progress: {
      canEarn,
      ...(linkedPoints ? { linkedPoints } : {}),
      medals: canEarn ? album(p) : undefined,
      stats: canEarn ? pilotSummary(p, day) : undefined,
      lastMedal: canEarn ? p.lastMedal : undefined,
      coins: p.coins,
      flights: p.flights,
      available: catalog.filter((i) => i.cost && i.cost <= p.coins && !owns(i, p)).length,
      owned: catalog.filter((i) => owns(i, p)).map((i) => i.id),
      equipped: p.equipped,
      weekly,
      wins: p.wins,
      lastWin: p.lastWin,
    },
    error,
    write: changed
      ? {
          before,
          other,
          id,
          guest,
          next,
          week,
          first,
          landingScore: landing?.score,
          score: days.length ? days.reduce((a, b) => a + b.score, 0) : null,
        }
      : null,
  };
}
async function inventory(user, day, order) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { progress, write, error, payout } = await prepare(user, day, null, order);
    if (!write || (await polderhopSave(write))) return { progress, error, payout };
  }
  throw Error('Concurrent shop update');
}
module.exports = { catalog, playerId, monday, prepare, inventory, land, wear, fresh, merge };
