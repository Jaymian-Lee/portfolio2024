const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readRankings } = require('../backend/wordlee/rankings');

test('overview batches repeat players, preserving sparse dates, ties, legacy data and names', async () => {
  const calls = [];
  const dates = ['2026-03-30', '2026-03-31', '2026-04-01'];
  const pipeline = async commands => {
    calls.push(commands);
    return commands.map(([op, key, ...fields]) => {
      if (op === 'ZRANGE') {
        if (key.includes(dates[0])) return ['a', '100', 'b', '100'];
        if (key.includes(dates[2])) return ['b', '200', 'c', '300'];
        return [];
      }
      assert.equal(op, 'HMGET');
      if (key.includes(':names:')) return key.includes(dates[0]) ? ['A', 'B'] : ['Bee', null];
      if (key.endsWith(':b')) {
        assert.deepEqual(fields, [dates[0], dates[2]]);
        return ['{"result":"failed"}', '{"result":"won"}'];
      }
      return [key.endsWith(':c') ? '{invalid' : null];
    });
  };
  const rows = await readRankings(dates, 'nl', pipeline, entries => entries.map(e => [e.name, e.score, e.result]));
  assert.deepEqual(calls.map(batch => batch.length), [3, 2, 3]);
  assert.deepEqual(rows.map(row => row.entries), [
    [['A', 100, undefined], ['B', 100, 'failed']], [], [['Bee', 200, 'won'], ['c', 300, undefined]]
  ]);
});

test('one broken history key does not discard other players or reorder batches', async () => {
  const members = Array.from({ length: 70 }, (_, i) => String(i));
  const pipeline = async commands => {
    if (commands[0][0] === 'ZRANGE') return [members.flatMap(id => [id, '10'])];
    if (commands[0][1].includes(':names:')) return [members];
    assert.ok(commands.length <= 64);
    if (commands.some(([, key]) => key.endsWith(':2'))) throw Error('missing');
    return commands.map(() => ['{"result":"won"}']);
  };
  const [row] = await readRankings(['2026-03-29'], 'en', pipeline, entries => entries);
  assert.deepEqual(row.entries.map(entry => entry.name), members);
  assert.deepEqual(row.entries.filter(entry => !entry.result).map(entry => entry.name), ['2']);
});
