const test = require('node:test');
const assert = require('node:assert/strict');
const { advance, route, judge, dayKey, questions } = require('../backend/polderhop/game');
const day = '2026-12-29';
const run = (g, body, now = 0, mode = 'daily') => advance(g, body, day, 'test-seed', mode, 'test', now);
test('Amsterdam midnight, daily variation and practice isolation', () => {
  assert.equal(dayKey(Date.parse('2026-12-28T22:59Z')), '2026-12-28');
  assert.equal(dayKey(Date.parse('2026-12-28T23:00Z')), day);
  assert.equal(dayKey(Date.parse('2026-06-30T22:00Z')), '2026-07-01');
  const all = new Set();
  for (let n = 0; n < 366; n++) {
    const date = new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
    const ids = route(date, 'seed');
    assert.deepEqual(route(date, 'seed'), ids);
    assert.equal(new Set(ids).size, 6);
    assert.ok(route(date, 'seed', 'practice').every((i) => !ids.includes(i)));
    all.add(ids.join());
  }
  assert.equal(all.size, 366);
});
test('server controls clock and reveals only one prompt at a time', () => {
  const { g, view } = run(null, { action: 'start' });
  assert.equal(view.remaining, 25000);
  assert.ok(!JSON.stringify(view).match(/digests|ids|tier|seed/));
  assert.equal(run(g, { action: 'answer', turn: 'old', score: 9000 }).view.history.length, 0);
  const timed = run(g, { action: 'start' }, 26000).view;
  assert.equal(timed.phase, 'result');
  assert.equal(timed.history[0].distance, 0);
  assert.equal(timed.history[0].label, 'Tijd om');
  assert.ok(!timed.question);
});
test('one boost, no injected scores, publishing only after daily finish', () => {
  let { g } = run(null, { action: 'start' });
  assert.ok(!run(g, { action: 'publish', score: 999 }).publish);
  for (let n = 0; n < 6; n++) {
    const { view } = run(g, { action: 'answer', turn: g.turn, score: 999, boost: true, answer: '???' });
    assert.equal(view.score, 0);
    assert.equal(view.history.length, n + 1);
    assert.equal(view.history[n].double, n === 0);
    if (n < 5) run(g, { action: 'next', turn: g.turn });
  }
  const view = run(g, { action: 'status' }).view;
  assert.equal(view.phase, 'finish');
  assert.ok(!run(g, { action: 'publish', name: '<script>' }).publish);
  assert.ok(!run(g, { action: 'publish', name: view.names[0] }, 0, 'practice').publish);
  assert.ok(run(g, { action: 'publish', name: view.names[0] }).publish);
  assert.ok(!run(g, { action: 'publish', name: view.names[1] }).publish);
});
test('synthetic validation including diacritics, typo, invalid and ambiguous answers', () => {
  const hash = (k) =>
    require('node:crypto')
      .createHash('sha256')
      .update('0:' + k)
      .digest('base64url');
  const q = { id: 0, digests: { [hash('fictief')]: [2, 0, ''], [hash('fictieg')]: [1, 1, ''] } };
  assert.equal(judge(q, 'Fíc-tief')[0], 2);
  assert.equal(judge(q, 'Fictiefx')[0], 2);
  assert.equal(judge(q, 'Fictiez'), undefined);
  assert.equal(judge(q, '1234'), undefined);
  assert.ok(questions.length >= 180);
  assert.ok(questions.every((q, i) => q.id === i && Object.keys(q.digests).length >= 5));
});
