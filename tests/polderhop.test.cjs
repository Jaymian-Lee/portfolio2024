const test = require('node:test');
const assert = require('node:assert/strict');
const { advance, route, dayKey, nickname, report, questions, norm } = require('../backend/polderhop/game');
const day = '2026-12-29';
const run = (g, body, now = 0, mode = 'daily') => advance(g, body, day, 'test-seed', mode, 'test', now);
test('Amsterdam midnight, daily variation and practice isolation for a full year', () => {
  assert.equal(dayKey(Date.parse('2026-12-28T22:59Z')), '2026-12-28');
  assert.equal(dayKey(Date.parse('2026-12-28T23:00Z')), day);
  assert.equal(dayKey(Date.parse('2026-06-30T22:00Z')), '2026-07-01');
  const all = new Set();
  let yesterday = [];
  for (let n = 0; n < 366; n++) {
    const date = new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
    const ids = route(date, 'seed');
    assert.deepEqual(route(date, 'seed'), ids);
    assert.equal(new Set(ids).size, 7);
    assert.ok(ids.every((id) => !yesterday.includes(id)));
    assert.ok(route(date, 'seed', 'practice').every((i) => !ids.includes(i)));
    all.add(ids.join());
    yesterday = ids;
  }
  assert.equal(all.size, 366);
});
test('server controls clock, ignores wrong answers and never leaks other prompts or statistics', () => {
  const { g, view } = run(null, { action: 'start' });
  assert.equal(view.remaining, 30000);
  assert.equal(view.examples, undefined);
  assert.ok(!JSON.stringify(view).match(/digests|ids|tier|seed|report|entries/));
  for (const attempt of [
    { action: 'answer', turn: 'old', score: 9000 },
    { action: 'answer', turn: g.turn, answer: 'zzzzzzzz', timeout: true },
    { action: 'next', turn: g.turn },
  ]) {
    const res = run(g, attempt, 29999);
    assert.equal(res.view.history.length, 0);
    assert.equal(res.view.remaining, 1);
    assert.equal(res.view.phase, 'ask');
    assert.equal(res.changed, false);
  }
  const timed = run(g, { action: 'start' }, 30000).view;
  assert.equal(timed.phase, 'result');
  assert.equal(timed.history[0].points, 0);
  assert.equal(timed.history[0].label, 'Tijd om');
  assert.ok(!timed.question);
  assert.ok(timed.examples.length <= 6);
  assert.equal(timed.examples[0].points, 30);
  for (const example of timed.examples)
    assert.equal(questions[g.ids[0]].entries.get(norm(example.name)).points, example.points);
  assert.equal(run(g, { action: 'next', turn: g.turn }, 31000).view.examples, undefined);
});
test('Tab and typo only propose an answer, next Enter confirms it once', () => {
  const { g } = run(null, { action: 'start' });
  const q = questions.find((q) => q.tag === 'Stedentrip');
  g.ids[0] = q.id;
  const hit = [...q.byId.values()].find((x) => x.name.length > 6);
  const turn = g.turn;
  for (const [action, answer] of [
    ['complete', hit.name.slice(0, 4)],
    ['answer', hit.name + 'x'],
  ]) {
    const { view } = run(g, { turn, action, answer }, 1000);
    assert.equal(view.feedback.suggestion, hit.name);
    assert.equal(view.history.length, 0);
    assert.equal(view.turn, turn);
  }
  const payload = { turn, action: 'answer', answer: hit.name, boost: true, score: 999 };
  run(g, payload, 2000);
  assert.equal(run(g, payload, 3000).view.score, hit.points);
  assert.equal(g.history.length, 1);
});
test('maximum, optional name and one daily score', () => {
  const { g } = run(null, { action: 'start' });
  assert.ok(!run(g, { action: 'publish', name: 'Piet' }).publish);
  for (let n = 0; n < 7; n++) {
    const q = questions[g.ids[n]];
    const { view, completed } = run(g, { action: 'answer', turn: g.turn, answer: q.example });
    assert.equal(completed, n === 6);
    assert.equal(view.score, (n + 1) * 30);
    assert.equal(view.history.length, n + 1);
    assert.equal(view.examples[0].name, q.example);
    if (n < 6) run(g, { action: 'next', turn: g.turn });
  }
  assert.ok(!run(g, { action: 'publish', name: '<script>' }).publish);
  assert.ok(!run(g, { action: 'publish', name: 'Piet' }, 0, 'practice').publish);
  assert.ok(run(g, { action: 'publish', name: 'Piet' }).publish);
  assert.ok(!run(g, { action: 'publish', name: 'Piet2' }).publish);
  assert.equal(nickname('  René_93  '), 'René_93');
  assert.equal(nickname('bad|name'), '');
});
test('comparison excludes the player and ties, rarest uses observed counts', () => {
  const { g } = run(null, { action: 'start' });
  const [a, b] = questions[g.ids[0]].byId.values();
  run(g, { turn: g.turn, action: 'answer', answer: a.name });
  assert.equal(report(g, {}, 1).percent, null);
  const info = report(g, { ['0-' + a.id]: 3, ['0-' + b.id]: 1 }, 5, 2, 170);
  assert.equal(info.percent, 50);
  assert.equal(info.breakdown[0].mine, 3);
  assert.equal(info.breakdown[0].rows[0].name, b.name);
  assert.equal(info.breakdown[0].correct, 4);
});
test('all display names round-trip and all questions allow 30 points', () => {
  assert.ok(questions.length >= 100);
  questions.forEach((q, i) => {
    assert.equal(q.id, i);
    assert.equal(q.entries.get(norm(q.example)).points, 30);
    for (const a of q.entries.values()) {
      assert.equal(q.entries.get(norm(a.name))?.id, a.id, q.tag + ' display mismatch');
      assert.ok(a.points >= 5 && a.points <= 30 && a.points % 5 === 0);
    }
  });
});
