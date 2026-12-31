'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const source = readFileSync(require.resolve('../public/polderhop/request.js'), 'utf8');
const request = import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('one retry for a lost turn response or temporary outage uses the original body', async t => {
  const { gameRequest } = await request;
  const sent = [];
  t.mock.method(global, 'fetch', async (_, { body }) => {
    sent.push(body);
    if (sent.length === 1) throw new TypeError('connection reset');
    if (sent.length === 3) return new Response(null, { status: 503 });
    return Response.json({ turn: 'saved' });
  });
  for (const action of ['answer', 'next']) {
    const data = { action, mode: 'practice', turn: 'first', answer: 'voorbeeld' };
    assert.deepEqual(await gameRequest(data), { turn: 'saved' });
    assert.equal(sent.at(-1), JSON.stringify(data));
    assert.equal(sent.at(-2), sent.at(-1));
  }
  assert.equal(sent.length, 4);
});

test('never replay a purchase, reset, hint, account action, or rejected move', async t => {
  const { gameRequest } = await request;
  let status = 503;
  const fetch = t.mock.method(global, 'fetch', async () => new Response(null, { status }));
  for (const action of ['collect', 'wear', 'start', 'complete', 'verify']) {
    await assert.rejects(gameRequest({ action, reset: true, turn: 'abc' }));
  }
  status = 429;
  await assert.rejects(gameRequest({ action: 'answer', turn: 'abc' }), /rustig/);
  status = 403;
  await assert.rejects(gameRequest({ action: 'next', turn: 'abc' }));
  assert.equal(fetch.mock.callCount(), 7);
});
