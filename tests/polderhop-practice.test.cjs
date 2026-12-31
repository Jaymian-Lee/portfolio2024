'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { questions, norm, scaleFor, advance, preview, route, themes } = require('../backend/polderhop/game');
const { pack } = require('../backend/polderhop/practice');
const { unpack, practiceFlight, practiceHistory } = require('../public/polderhop/practice.mjs');

test('practice exhausts each theme, keeps a rolling gap and survives page reloads', () => {
  const day = '2027-01-03', daily = route(day, 'seed');
  const pools = Object.values(themes).map(ids => ids.filter(id => !daily.includes(id)));
  const seen = pools.map(() => new Set());
  let saved;
  const storage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  let history = practiceHistory(storage);
  for (let i = 0; i < 250; i++) {
    if (i % 5 === 0) history = practiceHistory(storage);
    const previous = history.read();
    assert.equal(previous.round, i);
    assert.ok(JSON.stringify({ action: 'practiceDeck', mode: 'practice', background: true, previous }).length < 1024);
    const ids = route(day, 'seed', 'ticket-' + i, previous);
    assert.equal(ids.length, 7);
    assert.ok(ids.every(id => !daily.includes(id) && !previous.recent.slice(-63).includes(id)));
    pools.forEach((pool, k) => {
      const id = ids.find(n => pool.includes(n));
      assert.notEqual(id, undefined);
      assert.ok(!seen[k].has(id));
      seen[k].add(id);
      if (seen[k].size === pool.length) seen[k].clear();
    });
    history.started(ids);
  }
  assert.equal(history.read().recent.length, 210);
  assert.deepEqual(route(day, 'seed'), daily);
});

test('practice skips recent prompts across midnight without storage and ignores invalid history', () => {
  const denied = () => { throw Error('unavailable'); };
  const history = practiceHistory({ getItem: denied, setItem: denied });
  const first = route('2026-12-31', 'seed', 'practice');
  history.started(first);
  const day = '2027-01-01', daily = route(day, 'seed');
  const next = route(day, 'seed', 'practice', history.read());
  assert.ok(next.every(id => !first.includes(id) && !daily.includes(id)));
  const corrupt = practiceHistory({ getItem: () => '{"round":3,"recent":["oops"]}' });
  assert.deepEqual(corrupt.read(), { round: 0, recent: [] });
  const all = route(day, 'seed', 'ticket', { round: 20, recent: questions.map(q => q.id) });
  assert.equal(new Set(all).size, 7);
  assert.ok(all.every(id => !daily.includes(id) && !questions[id].retired));
});

test('packed practice answers match server names, tiers and aliases across all current questions', () => {
  for (const question of questions) {
    if (question.retired) continue;
    const local = unpack(pack(question));
    assert.equal(local.entries.size, question.entries.size, question.title);
    for (const [k, item] of question.entries) {
      assert.equal(local.entries.get(k)?.name, item.name, k);
      assert.equal(local.entries.get(k)?.tier, item.tier, k);
    }
  }
});

test('practice scoring, examples, corrections and timeouts match the server, including screenshot inputs', () => {
  const ids = [169, 79, 156, 174, 73, 91, 79];
  const inputs = ['Inazuma Eleven', 'infectie tikkertje', 'Berg en Terblijt', 'citroen mayonase',
    'Inazuma 11', 'tennissen', 'voetballen'];
  const day = '2026-12-31';
  const step = (g, action, answer, now = 0) => advance(g, { action, turn: g?.turn, answer }, day,
    'test', 'practice', 'player', now);
  const { g } = step(null, 'start');
  g.ids = ids;
  const f = practiceFlight({ day, ticket: 'ticket', scale: scaleFor(g), deck: ids.map(id => pack(questions[id])) });
  for (const [i, raw] of inputs.entries()) {
    if (i) step(g, 'next');
    const question = f.ask();
    assert.equal(question.remaining, 30000);
    for (const answer of ['xyyzzyzzzzz', raw.slice(0, 3), raw.slice(0, -1), raw]) {
      const expected = preview(g, { answer, turn: g.turn, check: true }, 0);
      assert.deepEqual(f.check(answer), { exact: expected.exact, feedback: expected.feedback });
    }
    assert.ok(f.answer('zzzzzqqqqqqq', false).feedback.error);
    assert.equal(f.answers.length, i);
    assert.equal(f.check(raw).exact, true, raw);
    const expired = i === 6;
    const expected = step(g, 'answer', raw, expired ? 30001 : 1).view;
    const actual = f.answer(raw, expired);
    assert.equal(actual.phase, expected.phase);
    assert.equal(actual.score, expected.score);
    assert.deepEqual(actual.history, expected.history);
    assert.deepEqual(actual.examples, expected.examples);
    assert.equal(f.answers[i], expired ? null : norm(raw));
    assert.equal(f.answer(raw, false), undefined);
  }
  assert.ok(!questions[79].entries.has('onzintikkertje'));
  for (const name of ['Infectietikkertje', 'infectie tikker', 'Infectie-tikkertje', 'besmettingstikkertje'])
    assert.equal(questions[79].entries.get(norm(name)).name, 'Infectietikkertje');
});
