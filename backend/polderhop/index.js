'use strict';
const { identity, accountAction, guestName, profileKey } = require('./identity');
const { advance, preview, nonce, dayKey, closesAt, report, scaleFor } = require('./game');
const { kvCommand, kvPipeline, polderhopCommit } = require('../kv');
const { catalog, playerId, monday, prepare, inventory } = require('./progress');
const authActions = ['begin', 'verify', 'logout', 'deleteProfile'];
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
// The immutable player ID is ranked exactly once. Resolve the display name
// separately, including guest finishes recorded before automatic listing.
async function namesFor(day, ids) {
  if (!ids.length) return [];
  const games = await kvPipeline(ids.map((id) => ['GET', 'polderhop:flight:' + day + ':daily:' + id]));
  const records = games.map((raw) => raw && JSON.parse(raw));
  const owners = [...new Set(records.map((g) => g?.owner).filter(Boolean))];
  const profiles = owners.length ? await kvPipeline(owners.map((id) => ['GET', profileKey(id)])) : [];
  const names = new Map(owners.map((id, i) => [id, profiles[i] && JSON.parse(profiles[i]).name]));
  return records.map((g, i) => names.get(g?.owner) || g?.posted || guestName(ids[i], day));
}
async function weekNames(week, ids) {
  if (!ids.length) return [];
  const names = await kvPipeline(ids.map((id) => ['GET', profileKey(id.slice(1))]));
  return ids.map((id, i) =>
    id.startsWith('a') && names[i] ? JSON.parse(names[i]).name : guestName(id.slice(1), week),
  );
}
async function ranked(day, raw, player, labels = namesFor) {
  const ids = raw.filter((_, i) => !(i % 2));
  const names = await labels(day, ids);
  let last, place;
  return ids.map((id, i) => {
    const score = Number(raw[2 * i + 1]);
    if (last !== score) place = i + 1;
    last = score;
    return { name: names[i], score, place, me: id === player };
  });
}
async function leaderboard(day, all, player, labels = namesFor) {
  const [raw, mine] = await kvPipeline([
    ['ZRANGE', all, '0', '19', 'REV', 'WITHSCORES'],
    ['ZSCORE', all, player],
  ]);
  const tail = mine != null && !raw.includes(player);
  const [rows, count, fallback] = await Promise.all([
    ranked(day, raw, player, labels),
    tail ? kvPipeline([['ZCOUNT', all, '(' + mine, '+inf']]) : null,
    tail ? labels(day, [player]) : null,
  ]);
  if (tail) rows.push({ place: Number(count[0]) + 1, name: fallback[0], score: Number(mine), me: true });
  return { day, rows };
}
// Bind only a started flight. Looking at the board on another device must
// never reserve the account's daily attempt or replace an earlier score.
async function dailyPlayer(prefix, user, action) {
  if (!user.account) return { player: user.device };
  const link = prefix + 'account:' + user.account;
  // Most account flights live under either this device or the account itself.
  // Fetch both alongside the binding, but only use the bound flight.
  const [known, raw, accountRaw] = await kvPipeline([
    ['GET', link],
    ['GET', prefix + 'daily:' + user.device],
    ...(action === 'board' ? [] : [['GET', prefix + 'daily:' + user.account]]),
  ]);
  if (known) return {
    player: known,
    saved: known === user.device ? raw : known === user.account ? accountRaw : undefined,
  };
  const owner = raw && JSON.parse(raw).owner;
  const id =
    user.provider === 'supabase' && !raw
      ? user.account
      : owner && owner !== user.account
        ? user.account
        : user.device;
  if (action === 'board' || (!raw && action !== 'start')) return { player: id };
  const [, bound] = await kvPipeline([
    ['SET', link, id, 'NX', 'EX', 691200],
    ['GET', link],
  ]);
  return { player: bound };
}
async function run(user, body, now, hintOnly) {
  let day = dayKey(now);
  if (body.action === 'seenPrizes') {
    if (user.account) await inventory(user, day, body);
    return { ok: true };
  }
  if (body.action === 'collect') return inventory(user, day, body);
  if (body.action === 'shop' || body.action === 'wear') {
    const s = await inventory(user, day, body.action === 'wear' ? body : null);
    return { ...s, catalog };
  }
  if (body.action === 'board' && body.week) {
    const week = monday(day, body.yesterday ? -1 : 0);
    return leaderboard(week, 'polderhop:week:' + week, playerId(user), weekNames);
  }
  if (body.action === 'board' && body.yesterday)
    day = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
  const prefix = 'polderhop:flight:' + day + ':';
  const mode = body.mode === 'practice' ? 'practice' : 'daily';
  const { player, saved } =
    mode === 'daily' || body.action === 'board' ? await dailyPlayer(prefix, user, body.action) : { player: user.device };
  if (body.action === 'board') return leaderboard(day, prefix + 'all', player);
  const key = prefix + mode + ':' + player;
  const [firstRead, salt] = await Promise.all([
    saved === undefined ? kvCommand(['GET', key]) : saved,
    body.action === 'start' ? getSeed() : '',
  ]);
  for (let i = 0; i < 3; i++) {
    const raw = i === 0 ? firstRead : await kvCommand(['GET', key]);
    const previous = raw && JSON.parse(raw);
    if (previous?.authOwner && previous.authOwner !== user.account)
      throw Object.assign(Error('account required'), { status: 401 });
    if (hintOnly) return preview(previous, body, now);
    const { view, g, changed, completed } = advance(previous, body, day, salt, mode, player, now);
    const claim =
      mode === 'daily' &&
      user.account &&
      g &&
      (user.provider === 'supabase' ? !g.authOwner : view.phase === 'finish' && !g.owner);
    if (claim) {
      g.owner = user.account;
      if (user.provider === 'supabase') g.authOwner = user.account;
      delete g.posted;
    }
    // Also credit the current day's completed flights from before the shop opened.
    const landing =
      view.phase === 'finish' &&
      !g.reward &&
      (changed || (mode === 'daily' && (!g.owner || g.owner === user.account)));
    const purse = landing
      ? await prepare(user, day, { daily: mode === 'daily', score: g.score, history: g.history })
      : null;
    if (landing) g.reward = purse.reward;
    if (changed || claim || landing) {
      const saved = await polderhopCommit(
        key,
        raw,
        JSON.stringify(g),
        completed ? { player, score: g.score, choices: g.history.map((r) => r.choice), closesAt: closesAt(day) } : null,
        purse?.write,
      );
      if (saved === -1) return run(user, { action: 'status' }, Date.now(), false);
      if (!saved) continue;
    }
    if (purse) {
      view.progress = purse.progress;
      view.advances = purse.advances;
    } else if (body.action === 'status' || body.action === 'start' || view.phase === 'finish')
      view.progress = (await inventory(user, day)).progress;
    if (body.action === 'status' && body.stock === true) view.catalog = catalog;
    const signedIn = Boolean(user.account);
    view.profile = {
      signedIn,
      name: user.name || guestName(user.device, day),
      ...(signedIn ? { provider: user.provider } : {}),
      ...(user.chooseName ? { chooseName: true } : {}),
    };
    if (view.phase === 'finish') {
      // Old saved flights include the provisional #1 amount. Only show
      // landing earnings here; closed-board prizes have their own notice.
      view.reward = g.reward?.bonus
        ? { ...g.reward, earned: g.reward.earned - g.reward.bonus, bonus: 0 }
        : g.reward;
      if (mode === 'practice') view.report = report(g);
      else {
        view.report = await stats(prefix, g, day, player);
        const mine = view.report.top.find((r) => r.me);
        view.posted = {
          name: mine?.name || (await namesFor(day, [player]))[0],
          place: view.report.place,
          guest: !g.owner && !g.posted,
        };
      }
    }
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
  const auth = authActions.includes(body?.action);
  const bucket = auth ? 'account:' + ip : body?.action === 'complete' ? 'hint:' + ip : ip;
  hits.set(bucket, (hits.get(bucket) || 0) + 1);
  if (hits.get(bucket) > (auth ? 40 : 240)) return res.status(429).json({ error: 'rate' });
  if (
    ![
      'status',
      'board',
      'start',
      'next',
      'answer',
      'complete',
      'shop',
      'wear',
      'collect',
      'seenPrizes',
      ...authActions,
    ].includes(body?.action) ||
    JSON.stringify(body).length > (body.action === 'verify' ? 32768 : 1024)
  )
    return res.status(400).json({ error: 'action' });
  try {
    const hintOnly = body.action === 'complete' && body.preview === true;
    const user = await identity(req, res, hintOnly);
    if (auth) return res.status(200).json(await accountAction(req, res, user, body));
    const result = await run(user, body, now, hintOnly);
    res.setHeader('Server-Timing', 'game;dur=' + Math.max(0, Date.now() - now));
    return res.status(200).json(result);
  } catch (error) {
    if (error.status === 401) {
      const current = res.getHeader('Set-Cookie');
      res.setHeader('Set-Cookie', [
        ...(current ? [].concat(current) : []),
        'ph=; HttpOnly; SameSite=Strict; Path=/api/polderhop; Max-Age=0' +
          (process.env.NODE_ENV === 'production' ? '; Secure' : ''),
      ]);
      return res.status(401).json({ error: 'Je sessie is verlopen. Log opnieuw in.' });
    }
    // Keep diagnostics free of names, answers, tokens and provider messages.
    console.warn('Polderhop unavailable', body.action, error.name, Date.now() - now);
    return res.status(503).json({ error: 'Tijdelijk niet beschikbaar' });
  }
};
async function stats(prefix, g, day, player) {
  const all = prefix + 'all';
  const size = (scaleFor(g).at(-1) * g.ids.length) / 5 + 1;
  // New flights count scores atomically with answers. Earlier days only
  // have the sorted set, so keep the old query for their distribution.
  const histogram = g.scoring === 2;
  const [raw, leaders, ...buckets] = await kvPipeline([
    ['HGETALL', prefix + 'counts'],
    ['ZRANGE', all, '0', '9', 'REV', 'WITHSCORES'],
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
  const info = report(g, counts, total, lower, Math.max(0, distribution.findLastIndex(Boolean) * 5), day);
  info.distribution = distribution;
  info.place = total - lower - distribution[g.score / 5] + 1;
  info.top = await ranked(day, leaders, player);
  info.leader = info.top[0];
  return info;
}
