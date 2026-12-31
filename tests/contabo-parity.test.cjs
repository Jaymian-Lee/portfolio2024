'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const http = require('node:http');
const { createServer } = require('../deployment/server.cjs');
const { fixture } = require('./fixtures/upstash-rest.cjs');
const { getDailyWord } = require('../backend/wordlee/game');

async function prepare(t) {
  const temp = await mkdtemp(join(tmpdir(), 'portfolio-contabo-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries({
    'index.html': '<title>Home</title>',
    '404.html': '<meta name="robots" content="noindex,follow"><title>Not found</title>',
    'word-lee/index.html': '<link rel="canonical" href="https://www.jaymian-lee.nl/word-lee">',
    'nl/word-lee/index.html': '<link rel="canonical" href="https://www.jaymian-lee.nl/nl/word-lee">',
    'static/js/main.1234abcd.js': 'plain',
    'static/js/main.1234abcd.js.br': 'encoded',
    'static/css/42.56789abc.chunk.css': 'style',
    'static/css/42.56789abc.chunk.css.br': 'compressed style',
    'static/js/app.js': 'unversioned',
    'polderhop/pilot.js': 'sprite',
    'polderhop/pilot.js.br': 'compressed sprite',
    'polderhop/badges.svg': 'badges',
    'polderhop/badges.svg.br': 'compressed badges',
    'static/demo.mp4': '1234567890'
  })) {
    const target = join(temp, file);
    await mkdir(require('node:path').dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  return temp;
}

async function start(build, dispatch) {
  const server = await createServer({ build, dispatch });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  const call = (path, options = {}) => new Promise((resolve, reject) => {
    const request = http.request({ hostname: '127.0.0.1', port, path, ...options }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers,
        text: Buffer.concat(chunks).toString(), json() { return JSON.parse(this.text); } }));
    });
    request.on('error', reject);
    request.end(options.body);
  });
  return { call, close: () => new Promise(resolve => server.close(resolve)) };
}

test('Vercel rewrite, 404, locale redirect, static HEAD and byte-range contracts', async t => {
  const app = await start(await prepare(t), (req, res) =>
    res.status(200).json({ query: req.query, url: req.url, body: req.body }));
  t.after(app.close);
  for (const [file, body] of [['/static/js/main.1234abcd.js', 'encoded'], ['/static/css/42.56789abc.chunk.css', 'compressed style']]) {
    const asset = await app.call(file, { headers: { 'Accept-Encoding': 'gzip, br' } });
    assert.equal(asset.text, body);
    assert.equal(asset.headers['content-encoding'], 'br');
    assert.match(asset.headers['cache-control'], /immutable/);
    assert.equal(asset.headers.vary, 'Accept-Encoding');
    assert.equal((await app.call(file, { headers: { 'Accept-Encoding': 'br;q=0' } })).headers['content-encoding'], undefined);
  }
  assert.doesNotMatch((await app.call('/static/js/app.js')).headers['cache-control'], /immutable/);
  for (const [file, body] of [['pilot.js', 'compressed sprite'], ['badges.svg', 'compressed badges']]) {
    const asset = await app.call('/polderhop/' + file, { headers: { 'Accept-Encoding': 'br' } });
    assert.equal(asset.text, body);
    assert.equal(asset.headers['content-encoding'], 'br');
    assert.doesNotMatch(asset.headers['cache-control'], /immutable/);
  }
  const a = await app.call('/api/health?path=wrong&path=wrong2&k=1&k=2&k[x]=3');
  assert.deepEqual(a.json().query, { path: 'health', k: ['1', '2'], 'k[x]': '3' });
  assert.equal((await app.call('/api?path=health')).json().query.path, 'health');
  for (const [url, host, status, expected] of [
    ['/nl/daily-word?q=1', 'www.jaymian-lee.nl', 308, '/nl/word-lee?q=1'],
    ['/Daily-Word?q=1', 'www.jaymian-lee.nl', 308, '/word-lee?q=1'],
    ['/api/health?q=1', 'jaymian-lee.nl', 307, 'https://www.jaymian-lee.nl/api/health?q=1']
  ]) {
    const response = await app.call(url, { headers: { Host: host } });
    assert.equal(response.status, status);
    assert.equal(response.headers.location, expected);
  }
  for (const url of ['/word-lee', '/word-lee/']) {
    assert.match((await app.call(url)).text, /href="https:\/\/www\.jaymian-lee\.nl\/word-lee"/);
  }
  assert.match((await app.call('/nl/word-lee')).text, /\/nl\/word-lee/);
  for (const url of ['/daily-word/', '/nonexistent', '/%2e%2e/%2e%2e/package.json', '/%00', '/%E0%A4%A']) {
    const response = await app.call(url);
    assert.equal(response.status, 404, url);
    assert.match(response.text, /noindex,follow/);
  }
  const head = await app.call('/static/demo.mp4', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers['content-type'], 'video/mp4');
  assert.equal(head.headers['content-length'], '10');
  assert.equal(head.text, '');
  const range = await app.call('/static/demo.mp4', { headers: { Range: 'bytes=1-3' } });
  assert.equal(range.status, 206);
  assert.equal(range.text, '234');
  assert.equal(range.headers['content-range'], 'bytes 1-3/10');
  assert.equal((await app.call('/static/demo.mp4', { headers: { 'If-None-Match': head.headers.etag } })).status, 304);
});

test('Vercel lazy JSON parsing and content types', async t => {
  const app = await start(await prepare(t), (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ skipped: true });
    try { return res.status(200).json({ body: req.body }); }
    catch (error) { return res.status(400).json({ caughtByHandler: error instanceof SyntaxError }); }
  });
  t.after(app.close);
  const post = (body, type, method = 'POST') => app.call('/api/test',
    { method, body, headers: { 'Content-Length': Buffer.byteLength(body), ...(type ? { 'Content-Type': type } : {}) } });
  assert.deepEqual((await post('', 'application/json')).json(), { body: {} });
  assert.deepEqual((await post('{"test":1}', 'application/json; charset=utf-8')).json(), { body: { test: 1 } });
  assert.deepEqual((await post('{', 'application/json')).json(), { caughtByHandler: true });
  assert.deepEqual((await post('{', 'application/json', 'PUT')).json(), { skipped: true });
  assert.deepEqual((await post('hello')).json(), { body: 'hello' });
  assert.deepEqual((await post('k=a&k=b', 'application/x-www-form-urlencoded')).json(), { body: { k: ['a','b'] } });
  assert.deepEqual((await post('a', 'application/octet-stream')).json(), { body: { type: 'Buffer', data: [97] } });
  assert.deepEqual((await post('a', 'application/xml')).json(), {});
});

test('Actual live handlers retain synthetic historical identity, record and canonical name after restart', async t => {
  const temp = await prepare(t);
  const file = join(temp, 'store.json');
  let kv = fixture(file);
  const originFetch = global.fetch;
  const env = {
    KV_BACKEND: 'upstash',
    KV_REST_API_URL: 'https://redis-fixture.invalid',
    KV_REST_API_TOKEN: 'synthetic-token',
    OPENAI_MODEL: 'gpt-4.1-nano'
  };
  const old = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  global.fetch = (url, opts) => {
    const origin = new URL(url).origin;
    if (origin === env.KV_REST_API_URL) return kv.fetch(url, opts);
    if (origin === 'https://decapi.me') return Promise.resolve(new Response('offline'));
    throw new Error('All real provider traffic is disabled');
  };
  t.after(() => {
    global.fetch = originFetch;
    Object.entries(old).forEach(([key, value]) => value === undefined ? delete process.env[key] : process.env[key] = value);
  });

  const day = '2024-06-17', name = 'Fixture É / Mo';
  const member = Buffer.from(name.toLowerCase(), 'utf8').toString('base64url');
  const keys = { lb: `wordlee:lb:${day}:nl`, names: `wordlee:names:${day}:nl`,
    history: `wordlee:user:nl:${member}`, players: 'wordlee:players:nl' };
  kv.command(['ZADD', keys.lb, '31718600000000', member]);
  kv.command(['HSET', keys.names, member, name]);
  kv.command(['HSET', keys.history, day, JSON.stringify({
    dateKey: day, language: 'nl', attempts: 3, durationMs: null, result: 'won', submittedAt: 1718600000000
  })]);
  kv.command(['HSET', keys.players, member, name]);

  let app = await start(temp);
  t.after(() => app.close());
  assert.equal((await app.call('/api/health')).json().hasKv, true);
  assert.equal((await app.call('/api/health?path=bogus')).status, 200);
  assert.equal((await app.call('/api/health/')).status, 200);
  assert.equal((await app.call('/api?path=health')).status, 200);
  for (const path of ['/api', '/api/HEALTH', '/api/market/sp500-current', '/api/stream/youtube/auth/url']) {
    const response = await app.call(path);
    assert.equal(response.status, 404, path);
    assert.deepEqual(response.json(), { error: 'API route not found' });
  }
  assert.equal((await app.call('/api/stream/twitch/live')).json().live, false);
  assert.match((await app.call('/api/stream/chat/config')).headers['cache-control'], /no-store/);
  assert.equal((await app.call('/api/stream/chat/messages?platforms=twitch')).status, 200);
  assert.equal((await app.call('/api/wordlee/leaderboard?date=nope')).status, 400);

  const get = language => app.call(`/api/wordlee/leaderboard?date=${day}&language=${language}`);
  const answer = getDailyWord('nl', day);
  const wrong = answer === 'abcde' ? 'fghij' : 'abcde';
  const post = (guesses, durationMs, type = 'application/json') => app.call('/api/wordlee/leaderboard',
    { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({
      name: `  ${name.toUpperCase()}  `, dateKey: day, language: 'nl', durationMs, guesses
    }) });

  const oldEntry = (await get('nl')).json().entries[0];
  assert.equal(oldEntry.name, name);
  assert.equal(oldEntry.attempts, 3);
  assert.equal(oldEntry.durationMs, null);
  assert.deepEqual((await get('en')).json().entries, []);
  assert.equal((await post([wrong], 3000)).status, 400);
  assert.equal((await post([answer], 500)).status, 400);
  assert.equal((await post([wrong, answer], 2000, 'text/plain')).status, 200);
  let board = (await get('nl')).json();
  assert.equal(board.entries.length, 1);
  assert.equal(board.entries[0].name, name);
  assert.equal(board.entries[0].attempts, 2);
  assert.equal(board.entries[0].durationMs, 2000);
  assert.deepEqual(board.top3, board.entries);
  assert.equal((await post([wrong, answer], 4000)).status, 200);
  assert.equal((await get('nl')).json().entries[0].durationMs, 2000);
  const overview = (await app.call(`/api/wordlee/leaderboard?date=${day}&language=nl&overview=1`)).json();
  assert.equal(overview.weeklyTopDays[0].dateKey, day);
  assert.equal(overview.monthlyWorldRecord.name, name);

  await app.close();
  // Clear the dispatcher and its route modules so no JS state survives restart.
  for (const key of Object.keys(require.cache)) if (key.includes('/backend/') || key.endsWith('/api/index.js')) delete require.cache[key];
  kv = fixture(file, { hashAsArray: true, wrappedPipeline: true });
  app = await start(temp);
  board = (await get('nl')).json();
  assert.equal(board.entries.length, 1);
  assert.equal(board.entries[0].name, name);
  assert.equal(board.entries[0].durationMs, 2000);
  assert.deepEqual(kv.command(['HGETALL', keys.players]), [member, name]);
  const history = (await app.call(`/api/wordlee/history?language=nl&name=${encodeURIComponent(name.toUpperCase())}`)).json();
  assert.equal(history.records.length, 1);
  assert.equal(history.records[0].isPR, true);
  const players = await app.call('/api/wordlee/players?language=nl&q=fixture');
  assert.equal(players.status, 200);
  assert.match(players.text, /Fixture É \/ Mo/);
  const message = { text: 'synthetic only', author: 'fixture', platform: 'twitch' };
  for (const path of ['/api/stream/chat/mock', '/api/stream/chat/ingest']) {
    const response = await app.call(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message)
    });
    assert.equal(response.status, 200, response.text);
  }
  const read = await app.call('/api/stream/chat/messages?platforms=twitch');
  assert.equal(read.status, 200);
  assert.match(read.text, /synthetic only/);
});

test('Actual OpenAI and dictionary handler logic with strictly local dependency doubles', async t => {
  const { registerHooks } = require('node:module');
  const { pathToFileURL } = require('node:url');
  const temp = await prepare(t);
  const old = Object.fromEntries(['OPENAI_API_KEY', 'OPENAI_MODEL', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']
    .map(key => [key, process.env[key]]));
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  process.env.OPENAI_API_KEY = 'synthetic-only';
  process.env.OPENAI_MODEL = 'gpt-4.1-nano';
  const fallback = global.fetch;
  global.fetch = () => { throw new Error('Any provider network I/O is forbidden'); };
  const names = ['openai', 'nspell', 'dictionary-nl', 'dictionary-en'];
  const date = '2024-06-17';
  const en = getDailyWord('en', date), nl = getDailyWord('nl', date);
  const modules = [
    `module.exports = class FixtureOpenAI {
      constructor(options) {
        if (options.apiKey !== 'synthetic-only') throw new Error('Not a synthetic key');
        this.responses = { create: async request => {
          if (request.model !== 'gpt-4.1-nano') throw new Error('Wrong model');
          if (request.input[0].role !== 'system' || request.input[2].role !== 'user')
            throw new Error('Wrong message filtering');
          if (request.input[2].content === 'empty synthetic') return {output_text:''};
          return {output_text:'  synthetic answer  '};
        }};
      }
    };`,
    'module.exports = words => ({ correct: word => words.includes(word) });',
    `export default ${JSON.stringify([nl, 'tafel'])};`,
    `export default ${JSON.stringify([en, 'table'])};`
  ];
  const aliases = {};
  for (const [i, name] of names.entries()) {
    const target = join(temp, name + (i > 1 ? '.mjs' : '.cjs'));
    await writeFile(target, modules[i]);
    aliases[name] = pathToFileURL(target).href;
  }
  const hook = registerHooks({ resolve(specifier, context, next) {
    return Object.hasOwn(aliases, specifier) ? { url: aliases[specifier], shortCircuit: true } :
      next(specifier, context);
  } });
  t.after(() => {
    hook.deregister();
    global.fetch = fallback;
    Object.entries(old).forEach(([key, value]) => value === undefined ? delete process.env[key] : process.env[key] = value);
  });
  const app = await start(temp);
  t.after(app.close);
  assert.equal((await app.call('/api/chat')).status, 405);
  const chat = content => app.call('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'system', content: 'discard test' }, { role: 'user', content }] }) });
  assert.deepEqual((await chat('fixture')).json(), { answer: 'synthetic answer' });
  assert.equal((await chat('empty synthetic')).status, 502);
  assert.deepEqual((await app.call('/api/wordlee/validate-word?language=en&word=table')).json(),
    { language: 'en', normalizedWord: 'table', valid: true });
  assert.deepEqual((await app.call('/api/wordlee/validate-word?language=nl&word=tafel')).json(),
    { language: 'nl', normalizedWord: 'tafel', valid: true });
  for (const [language, answer] of [['en', en], ['nl', nl]]) {
    assert.deepEqual((await app.call(`/api/wordlee/guess?language=${language}&date=${date}&guess=${answer}`)).json(),
      { language, valid: true, evaluation: Array(5).fill('correct'), solved: true, answer });
  }
});
