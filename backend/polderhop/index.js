'use strict';
const { createHash } = require('node:crypto');
const { advance, nonce, dayKey, report, scaleFor } = require('./game');
const { kvCommand, kvPipeline, polderhopCommit } = require('../kv');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const hits = new Map();
let reset = 0,
  seed;
async function getSeed() {
  if (!seed) {
    const [, value] = await kvPipeline([
      ['SET', 'polderhop:seed', nonce(), 'NX'],
      ['GET', 'polderhop:seed'],
    ]);
    if (!value) throw Error('Missing seed');
    seed = value;
  }
  return seed;
}
async function rank(board, score) {
  const [ahead] = await kvPipeline([['ZCOUNT', board, '(' + score, '+inf']]);
  return Number(ahead) + 1;
}
async function leaderboard(day, board, player) {
  const [raw, game] = await kvPipeline([
    ['ZRANGE', board, '0', '19', 'REV', 'WITHSCORES'],
    ['GET', 'polderhop:flight:' + day + ':daily:' + player],
  ]);
  const rows = [];
  for (let i = 0; i < raw.length; i += 2) {
    const [id, name] = raw[i].split('|');
    const score = Number(raw[i + 1]),
      last = rows.at(-1);
    rows.push({
      place: last?.score === score ? last.place : rows.length + 1,
      score,
      name,
      me: id === player,
    });
  }
  const g = game && JSON.parse(game);
  if (g?.posted && !rows.some((r) => r.me))
    rows.push({ place: await rank(board, g.score), name: g.posted, score: g.score, me: true });
  return { day, rows };
}
async function run(player, body, now) {
  let day = dayKey(now);
  if (body.action === 'board' && body.yesterday)
    day = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
  const prefix = 'polderhop:flight:' + day + ':',
    board = prefix + 'board';
  if (body.action === 'board') return leaderboard(day, board, player);
  const mode = body.mode === 'practice' ? 'practice' : 'daily';
  const key = prefix + mode + ':' + player;
  const salt = body.action === 'start' ? await getSeed() : '';
  // A stale tab may read a turn but cannot score it twice.
  for (let i = 0; i < 3; i++) {
    const raw = await kvCommand(['GET', key]);
    const { view, g, changed, publish, completed } = advance(
      raw && JSON.parse(raw),
      body,
      day,
      salt,
      mode,
      player,
      now,
    );
    if (
      changed &&
      !(await polderhopCommit(
        key,
        board,
        raw,
        JSON.stringify(g),
        publish ? g.score : null,
        publish ? player + '|' + g.posted : null,
        completed ? { player, score: g.score, choices: g.history.map((r) => r.choice) } : null,
      ))
    )
      continue;
    if (view.phase === 'finish') view.report = mode === 'daily' ? await stats(prefix, g) : report(g);
    if (g?.posted) view.posted = { place: await rank(board, g.score), name: g.posted };
    return view;
  }
  throw Error('Concurrent game update');
}
module.exports = async function polderhop(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST' });
  if (
    req.headers['x-polderhop'] !== '1' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) ||
    (req.headers.origin && req.headers.origin.split('/')[2] !== req.headers.host)
  )
    return res.status(403).json({ error: 'origin' });
  const now = Date.now();
  if (now > reset) {
    hits.clear();
    reset = now + 60000;
  }
  let body;
  try {
    body = req.body;
  } catch {
    return res.status(400).json({ error: 'json' });
  }
  // Typing hints must not consume the request allowance for real answers.
  const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress;
  const bucket = body?.action === 'complete' ? 'hint:' + ip : ip;
  hits.set(bucket, (hits.get(bucket) || 0) + 1);
  if (hits.get(bucket) > 240) return res.status(429).json({ error: 'rate' });
  if (
    !['status', 'board', 'start', 'next', 'answer', 'complete', 'publish'].includes(body?.action) ||
    JSON.stringify(body).length > 1024
  )
    return res.status(400).json({ error: 'action' });
  let id = req.headers.cookie?.match(/(?:^|; *)ph=([0-9a-f]{32})(?:;|$)/)?.[1];
  if (!id) {
    id = nonce();
    res.setHeader(
      'Set-Cookie',
      'ph=' +
        id +
        '; HttpOnly; SameSite=Strict; Path=/api/polderhop; Max-Age=31536000' +
        (process.env.NODE_ENV === 'production' ? '; Secure' : ''),
    );
  }
  try {
    return res.status(200).json(await run(hash(id), body, now));
  } catch {
    return res.status(503).json({ error: 'Tijdelijk niet beschikbaar' });
  }
};
async function stats(prefix, g) {
  const all = prefix + 'all';
  const size = (scaleFor(g).at(-1) * g.ids.length) / 5 + 1;
  // New flights count scores atomically with answers. Earlier days only
  // have the sorted set, so keep the old query for their distribution.
  const histogram = g.scoring === 2;
  const [raw, leaders, ...buckets] = await kvPipeline([
    ['HGETALL', prefix + 'counts'],
    ['ZRANGE', prefix + 'board', '0', '9', 'REV', 'WITHSCORES'],
    ...Array.from({ length: histogram ? 0 : size }, (_, i) => ['ZCOUNT', all, String(i * 5), String(i * 5)]),
  ]);
  const counts = Array.isArray(raw)
    ? Object.fromEntries(Array.from({ length: raw.length / 2 }, (_, i) => [raw[2 * i], raw[2 * i + 1]]))
    : raw || {};
  const distribution = histogram
    ? Array.from({ length: size }, (_, i) => Number(counts['score:' + i * 5] || 0))
    : buckets.map(Number);
  const total = distribution.reduce((n, count) => n + count, 0);
  const lower = distribution.slice(0, g.score / 5).reduce((n, count) => n + count, 0);
  const info = report(g, counts, total, lower, Math.max(0, distribution.findLastIndex(Boolean) * 5));
  info.distribution = distribution;
  info.place = total - lower - distribution[g.score / 5] + 1;
  info.top = [];
  for (let i = 0; i < leaders.length; i += 2) {
    const score = Number(leaders[i + 1]);
    const last = info.top.at(-1);
    info.top.push({
      name: leaders[i].split('|')[1],
      score,
      place: last?.score === score ? last.place : info.top.length + 1,
    });
  }
  info.leader = info.top[0];
  return info;
}
