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
