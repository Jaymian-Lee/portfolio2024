'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const kv = require('../backend/kv');
const store = new Map(),
  weekly = new Map(),
  dailyHigh = new Map();
kv.kvPipeline = (commands) =>
  commands.map(([op, key, member]) => {
    if (op === 'GET') return store.get(key) || null;
    if (op === 'ZRANGE' && key.endsWith(':all'))
      return dailyHigh.has(key) ? ['leader', dailyHigh.get(key)] : [];
    if (op === 'ZSCORE') return weekly.get(member) ?? null;
    if (op === 'ZRANGE') return ['winner', Math.max(...weekly.values())];
    if (op === 'ZCOUNT') return 0;
    throw Error(op);
  });
kv.polderhopSave = async (p) => {
  const key = 'polderhop:purse:' + p.id,
    guest = 'polderhop:purse:' + p.guest;
  if ((store.get(key) || null) !== p.before || (p.guest && (store.get(guest) || null) !== p.other)) return 0;
  store.set(key, p.next);
  if (p.guest) {
    store.delete(guest);
    weekly.delete(p.guest);
  }
  if (p.score !== null) weekly.set(p.id, p.score);
  return 1;
};
const {
  fresh,
  land,
  wear,
  monday,
  catalog,
  prepare,
  inventory,
  merge,
} = require('../backend/polderhop/progress');
test('Monday through Sunday in the Amsterdam calendar, across year and DST boundaries', () => {
  assert.equal(monday('2027-01-03'), '2026-12-28');
  assert.equal(monday('2027-01-04', -1), '2026-12-28');
  assert.equal(monday('2027-03-28'), '2027-03-22');
  assert.equal(monday('2027-03-29'), '2027-03-29');
});
test('Prices and free flight gifts are server controlled for every slot', () => {
  assert.equal(new Set(catalog.map((i) => i.id)).size, catalog.length);
  const p = fresh('2027-01-04');
  assert.ok(wear(p, 'unknown', true));
  assert.ok(wear(p, 'cosmos', true));
  assert.equal(land(p, '2027-01-04', 0, false, true).earned, 0);
  assert.equal(p.flights, 0);
  for (let i = 1; i <= 40; i++) {
    const date = new Date(Date.UTC(2027, 0, 3 + i)).toISOString().slice(0, 10);
    const reward = land(p, date, 700, true, true);
    assert.equal(reward.earned, 17);
    assert.equal(reward.gift, catalog.find((row) => row.flights === i)?.name);
    if (i === 2) assert.ok(wear(p, 'delft', true));
    if (i === 3) assert.equal(wear(p, 'delft', false), undefined);
  }
  assert.equal(Object.keys(p.days).length, 40);
  assert.equal(p.coins, 680);
  assert.ok(wear(p, 'cosmos', false));
  for (const item of catalog) {
    const sample = { ...p, bought: [], coins: 300 };
    assert.equal(wear(sample, item.id, true), undefined);
    assert.equal(wear(sample, item.id, true), undefined);
    assert.equal(sample.equipped[item.slot], item.id);
    assert.equal(sample.coins, 300 - item.cost);
  }
});
test('Merged devices cannot deduct account coins or duplicate a daily score', () => {
  const day = '2027-01-04',
    a = fresh(day),
    b = fresh(day);
  land(a, day, 700, true, true);
  land(b, day, 200, true, true);
  wear(b, 'melon', true);
  merge(a, b);
  assert.equal(a.coins, 17);
  assert.equal(a.flights, 1);
  assert.equal(a.days[day].score, 700);
});
test('Guest flights keep standings and gifts, but cannot mint drops even after signing in', async () => {
  const user = { device: 'guest' },
    day = '2027-01-03';
  for (const daily of [false, false, true]) {
    const { write, reward, progress } = await prepare(user, day, { daily, score: 700, canEarn: true });
    assert.equal(progress.canEarn, false);
    assert.equal(reward.earned, 0);
    assert.equal(progress.coins, 0);
    assert.equal(await kv.polderhopSave(write), 1);
  }
  assert.equal(weekly.get('gguest'), 700);
  const guest = await inventory(user, day, { item: 'delft' });
  assert.ok(guest.error);
  assert.equal(guest.progress.equipped.balloon, 'tulip');
  assert.ok((await inventory(user, day, { item: 'melon', buy: true })).error);
  const next = await inventory(user, '2027-01-04');
  assert.equal(next.progress.weekly, 0);
  assert.equal(next.progress.coins, 0);
  const login = await inventory({ ...user, account: 'new' }, '2027-01-04');
  assert.equal(login.progress.canEarn, true);
  assert.equal(login.progress.coins, 0);
  assert.equal(login.progress.flights, 1);
  assert.equal(login.progress.stats.practice, 2);
  assert.equal(login.progress.equipped.balloon, 'tulip');
});
test('Concurrent orders, legacy guest transfer, weekly sums and tied payouts are idempotent', async () => {
  store.clear();
  weekly.clear();
  const user = { device: 'test' };
  const signed = { ...user, account: 'account' };
  const day = '2027-01-03';
  const legacy = fresh(monday(day));
  legacy.coins = 4;
  store.set('polderhop:purse:gtest', JSON.stringify(legacy));
  assert.equal((await inventory(user, day)).progress.coins, 4);
  assert.equal((await inventory(signed, day)).progress.coins, 4);
  for (const d of ['2027-01-02', day]) {
    const { write, reward } = await prepare(signed, d, { daily: true, score: 400 });
    assert.equal(reward.earned, 14);
    assert.equal(await kv.polderhopSave(write), 1);
  }
  const buy = () => inventory(signed, day, { item: 'bee', buy: true });
  await Promise.all([buy(), buy()]);
  const [a, b] = await Promise.all([inventory(signed, day), inventory(signed, day)]);
  assert.equal(a.progress.coins, 0);
  assert.equal(b.progress.coins, 0);
  assert.equal(a.progress.equipped.balloon, 'bee');
  assert.equal((await inventory(user, day)).progress.coins, 0);
  assert.equal(weekly.size, 1);
  assert.equal(weekly.get('aaccount'), 800);
  weekly.set('tie', 800);
  const next = '2027-01-04';
  const paid = await Promise.all([inventory(signed, next), inventory(signed, next)]);
  assert.equal(
    paid.reduce((n, r) => n + r.progress.weekly, 0),
    50,
  );
  assert.equal((await inventory(signed, next)).progress.coins, 50);
  assert.equal((await inventory(signed, next)).progress.wins, 1);
});

test('Perfect practice flights advance only training ranks, including across signup and concurrent claims', async () => {
  const guest = { device: 'ribbons' };
  const user = { ...guest, account: 'collector' };
  const day = '2027-01-03';
  const save = async (pilot, score = 700) => {
    const history = Array.from({ length: 7 }, () => ({ points: score / 7 }));
    const view = await prepare(pilot, day, { daily: false, score, history });
    if (view.write) assert.equal(await kv.polderhopSave(view.write), 1);
    assert.equal(view.reward.earned, 0);
    assert.equal(view.reward.gift, undefined);
    return view;
  };
  const claim = (pilot, medal) => inventory(pilot, day, { action: 'collect', medal, amount: 9000 });
  await save(guest);
  assert.ok((await claim(guest, 'all')).error);
  const { progress: transferred } = await inventory(user, day);
  assert.equal(transferred.linkedPoints, undefined);
  assert.equal(transferred.stats.practice, 1);
  assert.deepEqual((await save(user, 0)).advances, []);
  for (let n = 2; n <= 5; n++) {
    assert.ok((await claim(user, 'all')).error);
    const { progress: p, advances } = await save(user);
    assert.deepEqual(advances, ['trainer', 'training20', 'training50', 'training100']);
    assert.equal(p.stats.practice, n);
    assert.equal(p.coins, 0);
    assert.equal(p.flights, 0);
    assert.deepEqual(p.owned, transferred.owned);
    assert.equal(p.medals.length, 30);
    assert.ok(p.medals.every((m) => (advances.includes(m.id) ? m.value === n : m.value === 0)));
    for (const key of ['flights', 'best', 'days', 'points', 'stars', 'combo', 'correct', 'streak', 'chain'])
      assert.equal(p.stats[key], 0, key);
  }
  assert.ok((await claim(user, '__proto__')).error);
  const other = { device: 'tablet', account: user.account };
  const claims = await Promise.all([claim(user, 'trainer'), claim(other, 'all')]);
  assert.equal(
    claims.reduce((sum, c) => sum + (c.payout || 0), 0),
    8,
  );
  const sixth = await save(user);
  assert.deepEqual(sixth.advances, ['training20', 'training50', 'training100']);
  assert.equal(sixth.progress.stats.practice, 6);
  assert.equal(sixth.progress.coins, 8);
  assert.equal(sixth.progress.lastMedal, 'trainer');
  assert.ok((await claim(other, 'all')).error);
});

test('Mixed launch data recovers the daily record, keeps purchases and prevents a second payout', async () => {
  const day = '2027-01-06',
    user = { account: 'mixed', device: 'browser' };
  const legacy = {
    ...fresh(monday(day)),
    dailyOnly: undefined,
    coins: 12,
    flights: 6,
    claimed: ['spark'],
    days: { [day]: { score: 210, earned: 12 } },
    pilotStats: {
      flights: 6,
      practice: 5,
      days: 1,
      points: 3710,
      best: 700,
      stars: 36,
      correct: 7,
      combo: 7,
      last: day,
      dates: [day],
      chain: 1,
      streak: 1,
    },
  };
  store.set('polderhop:purse:amixed', JSON.stringify(legacy));
  store.set('polderhop:flight:' + day + ':account:mixed', 'original');
  store.set(
    'polderhop:flight:' + day + ':daily:original',
    JSON.stringify({ score: 210, history: [{ points: 100 }, { points: 70 }, { points: 40 }] }),
  );
  for (let n = 0; n < 2; n++) {
    const { progress: p } = await inventory(user, day);
    assert.equal(p.flights, 1);
    assert.equal(p.stats.practice, 5);
    assert.equal(p.stats.points, 210);
    assert.equal(p.stats.best, 210);
    assert.equal(p.stats.stars, 1);
    assert.equal(p.stats.correct, 3);
    assert.equal(p.stats.combo, 2);
    assert.equal(p.coins, 12);
    assert.ok(p.owned.includes('delft'));
    assert.ok(p.medals.find((m) => m.id === 'spark').claimed);
    assert.equal(p.medals.find((m) => m.id === 'crown').value, 210);
  }
  assert.ok((await inventory(user, day, { action: 'collect', medal: 'spark' })).error);
});
test('Streaks cross Amsterdam calendar boundaries, skip duplicates and reset after missed days', async () => {
  const user = { device: 'streak', account: 'streak' };
  const daily = async (day, points) => {
    const score = points.reduce((s, n) => s + n, 0);
    const v = await prepare(user, day, { daily: true, score, history: points.map((points) => ({ points })) });
    if (v.write) assert.equal(await kv.polderhopSave(v.write), 1);
    return Object.fromEntries(v.progress.medals.map((m) => [m.id, m.value]));
  };
  const first = await daily('2027-03-27', [70, 70, 0, 70]);
  assert.equal(first.comet, 2);
  assert.deepEqual(await daily('2027-03-27', [100, 100, 100]), first);
  await daily('2027-03-28', [100]);
  const third = await daily('2027-03-29', [70, 100, 70]);
  assert.equal(third.comet, 3);
  assert.equal(third.tulips, 3);
  assert.equal(third.week, 3);
  assert.equal(third.stars, 2);
  const after = await daily('2027-03-31', [100]);
  assert.equal(after.week, 3);
  assert.equal(after.islands, 4);
  assert.equal(after.trainer, 0);
});

test('Private summary includes guest days, separates practice from weekly scores and expires idle streaks', async () => {
  const guest = { device: 'summary' };
  const user = { ...guest, account: 'summary' };
  async function fly(pilot, day, daily, score) {
    const history = Array.from({ length: 7 }, () => ({ points: score / 7 }));
    const view = await prepare(pilot, day, { daily, score, history });
    if (view.write) assert.equal(await kv.polderhopSave(view.write), 1);
    return view.progress.stats;
  }
  const mon = '2027-01-04';
  assert.equal(await fly(guest, mon, true, 490), undefined);
  await fly(user, '2027-01-05', true, 0);
  await fly(user, '2027-01-06', true, 700);
  await fly(user, '2027-01-06', true, 490);
  for (let i = 0; i < 4; i++) await fly(user, '2027-01-06', false, 700);
  const stats = async (day) => (await inventory(user, day)).progress.stats;
  assert.deepEqual(await stats('2027-01-07'), {
    flights: 3,
    days: 3,
    practice: 4,
    points: 1190,
    best: 700,
    stars: 7,
    combo: 7,
    correct: 7,
    streak: 3,
    chain: 3,
    today: 3,
    scores: [490, 0, 700, null, null, null, null],
  });
  assert.equal((await stats('2027-01-08')).chain, 0);
  const next = await stats('2027-01-11');
  assert.equal(next.streak, 3);
  assert.deepEqual(next.scores, Array(7).fill(null));
});

function landing(points, letters = 'ABCDEFG') {
  return {
    daily: true,
    score: points.reduce((sum, n) => sum + n, 0),
    history: points.map((points, i) => ({ points, answer: points ? letters[i] + 'test' : '' })),
  };
}

test('Day challenges carry bests across guest transfers, never partial sequences or extra words', async () => {
  const guest = { device: 'secret' }, user = { ...guest, account: 'secret' };
  const day = '2027-01-04';
  const v = await prepare(guest, day, landing([0, 10, 20, 35, 100, 100, 100], 'AÉEBBCD'));
  assert.doesNotMatch(v.write.next, /Btest/);
  await kv.polderhopSave(v.write);
  const get = p => Object.fromEntries(p.medals.map(m => [m.id, m.value]));
  const first = get((await inventory(user, day)).progress);
  assert.equal(first.abc, 4);
  assert.equal(first.climb, 4);
  assert.equal(first.rainbow, 4);
  assert.equal(first.secret1, 1);
  assert.equal(first.secret2, 0);
  assert.equal(first.secret3, 1);
  assert.equal(first.secret4, 1);
  const duplicate = await prepare(user, day, landing([50, 50, 50, 50, 50, 50, 50]));
  assert.deepEqual(get(duplicate.progress), first);
  const second = await prepare(user, '2027-01-05', landing([50, 70, 0, 70, 0, 70, 50]));
  assert.deepEqual(get(second.progress), { ...first, abc: 5, orbit: 2, century: 2, islands: 2,
    tulips: 2, week: 2, fortnight: 2, month: 2, miles: 675 });
});

test('Ties and misses break climbs, and a mirror requires seven scoring answers', () => {
  const { record, album } = require('../backend/polderhop/medals');
  const p = {};
  record(p, '2027-02-01', landing([10, 20, 20, 35, 0, 50, 70]));
  record(p, '2027-02-02', landing([20, 35, 0, 50, 0, 35, 20]));
  const values = Object.fromEntries(album(p).map(m => [m.id, m.value]));
  assert.equal(values.climb, 2);
  assert.equal(values.secret2, 0);
  record(p, '2027-02-03', landing([20, 35, 70, 50, 70, 35, 20]));
  assert.equal(album(p).find(m => m.id === 'secret2').value, 1);
});

test('All thirty rewards are reachable and cannot be reclaimed after subsequent flights', () => {
  const { record, collect, album } = require('../backend/polderhop/medals');
  const wallet = fresh('2027-01-04');
  const history = Array.from({ length: 7 }, () => ({ points: 100 }));
  record(wallet, '2027-01-02', landing([0, 10, 20, 35, 100, 100, 100]));
  record(wallet, '2027-01-03', landing([10, 20, 35, 50, 70, 100, 70]));
  for (let i = 0; i < 200; i++) {
    const day = new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10);
    record(wallet, day, { daily: i < 100, score: 700, history });
  }
  assert.ok(album(wallet).every((m) => m.value === m.goal));
  const expected = album(wallet).reduce((sum, m) => sum + m.amount, 0);
  assert.equal(collect(wallet, 'all').payout, expected);
  assert.equal(wallet.coins, expected);
  assert.ok(album(wallet).every((m) => m.claimed));
  assert.deepEqual(record(wallet, '2027-06-02', { daily: false, score: 700, history }), []);
  assert.ok(collect(wallet, 'all').error);
  assert.equal(wallet.coins, expected);
});

test('Old counters unlock new ranks once, practice never promotes a pilot, and secrets stay private', async () => {
  const { album, collect } = require('../backend/polderhop/medals');
  const { flightPass } = await import('../public/polderhop/flightpass.js');
  const { arrivalCard, publicAlbum, nextMedal } = await import('../public/polderhop/medals.js');
  const wallet = { coins: 8, claimed: ['trainer'], pilotStats: { practice: 20 } };
  assert.equal(collect(wallet, 'all').payout, 12);
  assert.ok(collect(wallet, 'training20').error);
  const stats = require('../backend/polderhop/progress').publicCard(wallet, '2027-01-04');
  const p = { medals: album(wallet), stats, wins: 0, owned: [], coins: wallet.coins };
  assert.match(arrivalCard(p, [], true), /Vliegmeester.*20 \/ 50/);
  const title = () => flightPass(p, 'Koos', null);
  p.medals.filter(m => m.id.startsWith('train')).forEach(m => m.value = m.goal);
  assert.match(title(), /Mandjesmaat/);
  assert.match(title(), /Nog 4 dagmedailles/);
  p.medals.filter(m => !m.id.startsWith('secret')).forEach(m => m.value = m.goal);
  assert.match(nextMedal(p), /geheimen/);
  assert.match(title(), /Luchtadmiraal/);
  p.medals.forEach(m => m.value = m.goal);
  assert.match(title(), /Polderfenomeen/);
  assert.match(arrivalCard(p, ['secret2']), /Geheim ontdekt!.*Spiegelwater/);
  assert.doesNotMatch(publicAlbum('Koos', p.medals), /Spiegelwater|achterstevoren|365 dagpunten/);
});

async function saveFlight(user, day, score, daily) {
  const { write } = await prepare(user, day, { daily, score, history: [{ points: 100 }] });
  assert.equal(await kv.polderhopSave(write), 1);
}
test('only the final daily leaders earn ten, with tied scores and acknowledged notices', async () => {
  const day = '2027-01-05', tomorrow = '2027-01-06';
  const early = { device: 'early', account: 'early' };
  const late = { device: 'late', account: 'late' };
  const tie = { device: 'tie', account: 'tie' };
  const key = 'polderhop:flight:' + day + ':all';
  dailyHigh.set(key, 255);
  await saveFlight(early, day, 255, true);
  assert.equal((await inventory(early, day)).progress.coins, 12);
  dailyHigh.set(key, 360);
  for (const user of [late, tie]) {
    await saveFlight(user, day, 360, true);
    const { progress } = await inventory(user, day);
    assert.equal(progress.coins, 13);
    assert.equal(progress.prizes, undefined);
  }
  const lost = (await inventory(early, tomorrow)).progress;
  assert.equal(lost.coins, 12);
  assert.equal(lost.prizes, undefined);
  for (const user of [late, tie]) {
    const second = { ...user, device: 'separate-device' };
    const reads = await Promise.all([inventory(user, tomorrow), inventory(second, tomorrow)]);
    for (const { progress } of reads) {
      assert.equal(progress.coins, 23);
      assert.deepEqual(progress.prizes, [
        { id: 'day-' + day, period: 'day', date: day, score: 360, amount: 10, credit: 10 },
      ]);
    }
    await inventory(second, tomorrow, { action: 'seenPrizes', ids: ['day-' + day] });
    const { progress } = await inventory(user, tomorrow);
    assert.equal(progress.coins, 23);
    assert.equal(progress.prizes, undefined);
  }
  dailyHigh.delete(key);
});
test('missed days, Sunday and week payouts survive the public day board and settle together once', async () => {
  const user = { device: 'away', account: 'away' };
  weekly.clear();
  for (const day of ['2027-01-02', '2027-01-03']) {
    await saveFlight(user, day, 400, true);
    store.set('polderhop:flight:' + day + ':best', '400');
  }
  weekly.set('tie', 800);
  const visit = () => inventory(user, '2027-01-18');
  const { progress } = await visit();
  assert.equal(progress.coins, 28 + 20 + 50);
  assert.equal(progress.wins, 1);
  assert.deepEqual(progress.prizes.map(p => p.id), ['day-2027-01-02', 'day-2027-01-03', 'week-2026-12-28']);
  await inventory(user, '2027-01-18', { action: 'seenPrizes', ids: ['day-2027-01-02'] });
  assert.equal((await visit()).progress.prizes.length, 2);
  assert.equal((await visit()).progress.coins, 98);
});
test('provisional launch-day bonuses are reserved once without debt or duplicate winnings', async () => {
  const day = '2026-12-31', tomorrow = '2027-01-01';
  dailyHigh.set('polderhop:flight:' + day + ':all', 360);
  for (const [name, score, balance, reserved, final] of [
    ['overtaken', 255, 22, 12, 12], ['leading', 360, 23, 13, 23], ['spent', 360, 3, 0, 3],
  ]) {
    const user = { device: name, account: name };
    const p = fresh(monday(day));
    p.coins = balance;
    p.days[day] = { score, earned: 20 + Math.floor(score / 100) };
    store.set('polderhop:purse:a' + name, JSON.stringify(p));
    for (let i = 0; i < 2; i++) assert.equal((await inventory(user, day)).progress.coins, reserved);
    for (let i = 0; i < 3; i++) {
      const { progress } = await inventory(user, tomorrow);
      assert.equal(progress.coins, final);
      assert.equal(progress.prizes?.length || 0, score === 360 ? 1 : 0);
    }
  }
});
test('Concurrent guest claims transfer only the practice count and keep the account daily exactly once', async () => {
  const day = '2027-01-05',
    user = { device: 'second', account: 'existing' };
  await saveFlight({ ...user, device: 'first' }, day, 210, true);
  await saveFlight({ device: user.device }, day, 700, true);
  await saveFlight({ device: user.device }, day, 350, false);
  await saveFlight({ device: user.device }, day, 200, false);
  const claims = await Promise.all([inventory(user, day), inventory(user, day)]);
  assert.ok(claims.every((c) => !c.progress.linkedPoints));
  for (const { progress: p } of claims) {
    assert.equal(p.flights, 1);
    assert.equal(p.stats.points, 210);
    assert.equal(p.stats.best, 210);
    assert.equal(p.stats.stars, 1);
    assert.equal(p.stats.practice, 2);
    assert.equal(p.coins, 12);
  }
  assert.equal(weekly.get('aexisting'), 210);
  assert.equal((await inventory({ ...user, account: 'someoneElse' }, day)).progress.stats.points, 0);
});
test('An in-progress account flight takes precedence over another device on the same day', async () => {
  const day = '2027-01-06',
    user = { device: 'spare', account: 'midair' };
  store.set('polderhop:flight:' + day + ':account:midair', 'first');
  await saveFlight({ device: user.device }, day, 700, true);
  const { progress } = await inventory(user, day);
  assert.equal(progress.stats.points, 0);
  assert.equal(progress.flights, 0);
  await saveFlight({ ...user, device: 'first' }, day, 250, true);
  assert.equal((await inventory(user, day)).progress.stats.points, 250);
});
test('Legacy guest practice stays separate from the weekly score, including after a week rolls over', async () => {
  const day = '2027-01-10',
    user = { device: 'legacy', account: 'old' };
  store.set(
    'polderhop:purse:glegacy',
    JSON.stringify({
      ...fresh(monday(day)),
      dailyOnly: undefined,
      flights: 2,
      days: { [day]: { score: 400, earned: 0 } },
    }),
  );
  store.set(
    'polderhop:flight:' + day + ':practice:legacy',
    JSON.stringify({ score: 350, reward: { guest: true }, history: [{ points: 100 }] }),
  );
  const { progress: p } = await inventory(user, day);
  assert.equal(p.linkedPoints, 400);
  assert.equal(p.stats.stars, 0);
  assert.equal(p.stats.practice, 1);
  assert.equal((await inventory(user, day)).progress.stats.points, 400);
  assert.equal((await inventory(user, '2027-01-11')).progress.stats.points, 400);
});
test('A guest day from an earlier week fills a streak gap without moving the latest flight', async () => {
  const user = { device: 'sunday', account: 'monday' };
  await saveFlight({ device: user.device }, '2027-01-10', 200, true);
  await saveFlight({ ...user, device: 'other' }, '2027-01-11', 300, true);
  const { progress: p } = await inventory(user, '2027-01-11');
  assert.equal(p.stats.points, 500);
  assert.equal(p.stats.chain, 2);
  assert.equal(p.stats.streak, 2);
  assert.equal(weekly.get('amonday'), 300);
});
