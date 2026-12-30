'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const kv = require('../backend/kv');
const store = new Map(),
  weekly = new Map();
kv.kvPipeline = (commands) =>
  commands.map(([op, key, member]) => {
    if (op === 'GET') return store.get(key) || null;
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
  assert.equal(land(p, '2027-01-04', 0, false, false, true).earned, 0);
  assert.equal(p.flights, 0);
  for (let i = 1; i <= 40; i++) {
    const reward = land(p, '2027-01-04', 700, false, false, true);
    assert.equal(reward.earned, 7);
    assert.equal(reward.gift, catalog.find((row) => row.flights === i)?.name);
    if (i === 2) assert.ok(wear(p, 'delft', true));
    if (i === 3) assert.equal(wear(p, 'delft', false), undefined);
  }
  assert.deepEqual(p.days, {});
  assert.equal(p.coins, 280);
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
  land(a, day, 700, true, true, true);
  land(b, day, 200, true, false, true);
  wear(b, 'melon', true);
  merge(a, b);
  assert.equal(a.coins, 27);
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
  assert.equal(guest.progress.equipped.balloon, 'delft');
  assert.ok((await inventory(user, day, { item: 'melon', buy: true })).error);
  const next = await inventory(user, '2027-01-04');
  assert.equal(next.progress.weekly, 0);
  assert.equal(next.progress.coins, 0);
  const login = await inventory({ ...user, account: 'new' }, '2027-01-04');
  assert.equal(login.progress.canEarn, true);
  assert.equal(login.progress.coins, 0);
  assert.equal(login.progress.flights, 3);
  assert.equal(login.progress.equipped.balloon, 'delft');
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
    assert.equal(reward.earned, 24);
    assert.equal(await kv.polderhopSave(write), 1);
  }
  const buy = () => inventory(signed, day, { item: 'bee', buy: true });
  await Promise.all([buy(), buy()]);
  const [a, b] = await Promise.all([inventory(signed, day), inventory(signed, day)]);
  assert.equal(a.progress.coins, 20);
  assert.equal(b.progress.coins, 20);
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
  assert.equal((await inventory(signed, next)).progress.coins, 70);
  assert.equal((await inventory(signed, next)).progress.wins, 1);
});

test('Only account flights advance medals and concurrent claims pay each reward once', async () => {
  const guest = { device: 'ribbons' };
  const user = { ...guest, account: 'collector' };
  const day = '2027-01-03';
  const flight = { daily: false, score: 700, history: Array.from({ length: 7 }, () => ({ points: 100 })) };
  const claim = (pilot, medal) => inventory(pilot, day, { action: 'collect', medal, amount: 9000 });
  const save = async (pilot, entry) => {
    const view = await prepare(pilot, day, entry);
    if (view.write) assert.equal(await kv.polderhopSave(view.write), 1);
    return view;
  };
  await save(guest, flight);
  assert.ok((await claim(guest, 'all')).error);
  assert.ok((await claim(user, 'takeoff')).error);
  assert.ok((await claim(user, '__proto__')).error);
  assert.deepEqual((await save(user, { score: 0, daily: false })).advances, []);
  const result = await save(user, flight);
  const album = result.progress.medals;
  assert.equal(album.length, 16);
  assert.equal(new Set(album.map((m) => m.id)).size, 16);
  assert.equal(result.progress.lastMedal, 'crown');
  assert.equal(result.progress.coins, 7);
  assert.equal(album.find((m) => m.id === 'stars').value, 7);
  assert.equal(album.find((m) => m.id === 'orbit').value, 1);
  assert.ok((await claim(user, 'orbit')).error);
  const other = { device: 'tablet', account: user.account };
  const replies = await Promise.all([claim(user, 'takeoff'), claim(other, 'takeoff')]);
  assert.deepEqual(
    replies.filter((r) => r.payout).map((r) => r.payout),
    [3],
  );
  const all = await Promise.all([claim(user, 'all'), claim(other, 'all'), claim(other, 'seven')]);
  assert.equal(
    all.reduce((sum, r) => sum + (r.payout || 0), 0),
    64,
  );
  assert.ok((await claim(user, 'all')).error);
  const saved = (await inventory(other, day)).progress;
  assert.equal(saved.coins, 74);
  assert.equal(saved.medals.filter((m) => m.claimed).length, 7);
  assert.equal((await save(user, flight)).progress.coins, 81);
  assert.ok((await claim(user, 'all')).error);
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

test('Private flight summary separates week scores from account statistics and expires idle streaks', async () => {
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
    flights: 6,
    days: 2,
    practice: 4,
    points: 3500,
    best: 700,
    stars: 35,
    combo: 7,
    correct: 7,
    streak: 2,
    chain: 2,
    today: 3,
    scores: [490, 0, 700, null, null, null, null],
  });
  assert.equal((await stats('2027-01-08')).chain, 0);
  const next = await stats('2027-01-11');
  assert.equal(next.streak, 2);
  assert.deepEqual(next.scores, Array(7).fill(null));
});

test('All sixteen rewards are reachable and cannot be reclaimed after subsequent flights', () => {
  const { record, collect, album } = require('../backend/polderhop/medals');
  const wallet = fresh('2027-01-04');
  const history = Array.from({ length: 7 }, () => ({ points: 100 }));
  for (let i = 0; i < 100; i++) {
    const day = new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10);
    record(wallet, day, { daily: i < 10, score: 700, history });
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
