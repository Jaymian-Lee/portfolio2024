'use strict';
const { identity, accountAction, guestName, profileKey } = require('./identity');
const { advance, preview, nonce, dayKey, closesAt, report, scaleFor } = require('./game');
const { kvCommand, kvPipeline, polderhopCommit, ensurePolderhopTotals } = require('../kv');
const { catalog, playerId, monday, prepare, inventory, publicCard } = require('./progress');
const { practiceDeck, savePractice } = require('./practice');
const gzip = require('node:util').promisify(require('node:zlib').gzip);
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
async function publicPilots(day, ids, grouped) {
  if (!ids.length) return [];
  const flights = grouped ? [] : await kvPipeline(
    ids.map(id => ['GET', 'polderhop:flight:' + day + ':daily:' + id]),
  );
  const records = flights.map(raw => raw && JSON.parse(raw));
  const owners = ids.map((id, i) => grouped ? (id.startsWith('a') && id.slice(1)) : records[i]?.owner);
  const accounts = [...new Set(owners.filter(Boolean))];
  // Resolve guest outfits in the same round trip. A removed account must
  // never inherit the current outfit of another player on that device.
  const guests = ids.map((id, i) => owners[i] ? null : grouped ? id : 'g' + id);
  const guestIds = [...new Set(guests.filter(Boolean))];
  const reads = accounts.flatMap(id => [
    ['GET', profileKey(id)], ['GET', 'polderhop:purse:a' + id],
  ]);
  for (const id of guestIds) reads.push(['GET', 'polderhop:purse:' + id]);
  const data = await kvPipeline(reads);
  function outfit(p) {
    if (!p?.equipped) return;
    const { pilot, balloon, basket } = p.equipped;
    return { pilot, balloon, basket };
  }
  const outfits = new Map(guestIds.map((id, i) => [
    id, outfit(JSON.parse(data[2 * accounts.length + i] || 'null')),
  ]));
  const pilots = new Map();
  const today = dayKey(Date.now());
  accounts.forEach((id, i) => {
    const name = JSON.parse(data[2*i] || 'null')?.name;
    if (!name) return;
    const p = JSON.parse(data[2*i+1] || 'null');
    const pilot = { name };
    if (p?.dailyOnly && p.pilotStats?.days) {
      pilot.card = { ...publicCard(p, today), equipped: outfit(p) };
    } else if (p?.equipped) pilot.equipped = outfit(p);
    pilots.set(id, pilot);
  });
  return ids.map((id, i) => pilots.get(owners[i]) || {
    name: records[i]?.posted || guestName(grouped ? id.slice(1) : id, day),
    ...(outfits.get(guests[i]) && { equipped: outfits.get(guests[i]) }),
  });
}
function rankRows(raw, player, pilots, offset, first) {
  let last, place = first;
  return pilots.map((pilot, i) => {
    const score = Number(raw[2 * i + 1]);
    if (i && last !== score) place = offset + i + 1;
    last = score;
    return { ...pilot, score, place, me: raw[2 * i] === player };
  });
}
async function leaderboard(day, all, player, body, grouped = false) {
  const limit = body.compact === true ? 3 : 20;
  const offset = Number.isSafeInteger(body.offset) && body.offset > 0 && body.offset < 1e9 ? body.offset : 0;
  const [raw, mine, size] = await kvPipeline([
    ['ZRANGE', all, String(offset), String(offset + limit - 1), 'REV', 'WITHSCORES'],
    ['ZSCORE', all, player],
    ['ZCARD', all],
  ]);
  return rankPage({ day, all, player, grouped, offset, limit, raw, mine, size });
}
async function rankPage({ day, all, player, grouped = false, offset = 0, limit = 20, raw, mine, size }) {
  const tail = limit === 20 && mine != null && !raw.includes(player);
  // A tie may start on a previous page. Count strictly higher scores.
  const counts = [];
  if (offset && raw.length) counts.push(['ZCOUNT', all, '(' + raw[1], '+inf']);
  if (tail) counts.push(['ZCOUNT', all, '(' + mine, '+inf']);
  if (tail) raw.push(player, mine);
  const [ranks, pilots] = await Promise.all([
    counts.length ? kvPipeline(counts) : [],
    publicPilots(day, raw.filter((_, i) => !(i % 2)), grouped),
  ]);
  const rows = rankRows(raw, player, pilots, offset, Number(ranks[0] || 0) + 1);
  if (tail) rows.at(-1).place = Number(ranks.at(-1)) + 1;
  return { day, rows, total: Number(size), offset, limit, pinned: tail };
}
// Bind only a started flight. Looking at the board on another device must
// never reserve the account's daily attempt or replace an earlier score.
async function dailyPlayer(prefix, user, action) {
  if (!user.account) return { player: user.device };
  const link = prefix + 'account:' + user.account;
  // Most account flights live under either this device or the account itself.
  // Fetch both alongside the binding, but only use the bound flight.
  // A verified account's display name and its flight are independent reads.
  // Wait for both before binding any attempt, so a failed name lookup cannot
  // reserve an attempt earlier than before. Moves still defer unneeded names.
  const eagerName = (action === 'status' || action === 'start') && user.loadName && !user.name;
  const [[known, raw, accountRaw]] = await Promise.all([
    kvPipeline([
      ['GET', link],
      ['GET', prefix + 'daily:' + user.device],
      ...(action === 'board' ? [] : [['GET', prefix + 'daily:' + user.account]]),
    ]),
    eagerName ? user.loadName() : undefined,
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
  if (body.action === 'practiceDeck') return practiceDeck(user, day, await getSeed(), body.previous);
  if (body.action === 'savePractice') return savePractice(user, body, day);
  if (body.action === 'seenPrizes') {
    if (user.account) await inventory(user, day, body);
    return { ok: true };
  }
  if (body.action === 'collect') return inventory(user, day, body);
  if (body.action === 'shop' || body.action === 'wear') {
    const s = await inventory(user, day, body.action === 'wear' ? body : null);
    return { ...s, catalog };
  }
  if (body.action === 'board' && body.allTime) {
    await ensurePolderhopTotals();
    return leaderboard(day, 'polderhop:alltime', playerId(user), body, true);
  }
  if (body.action === 'board' && body.week) {
    const week = monday(day, body.yesterday ? -1 : 0);
    return leaderboard(week, 'polderhop:week:' + week, playerId(user), body, true);
  }
  if (body.action === 'board' && body.yesterday)
    day = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
  const prefix = 'polderhop:flight:' + day + ':';
  const mode = body.mode === 'practice' ? 'practice' : 'daily';
  const { player, saved } =
    mode === 'daily' || body.action === 'board' ? await dailyPlayer(prefix, user, body.action) : { player: user.device };
  if (body.action === 'board') return leaderboard(day, prefix + 'all', player, body);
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
    // Compare before advance mutates the flight. Resumes, stale-turn retries
    // and landings always send a complete snapshot to repair client state.
    const incremental = isMove(body) && previous?.turn === body.turn &&
      previous.history.length === body.known;
    const { view, g, changed, completed } = advance(previous, body, day, salt, mode, player, now);
    const claim =
      mode === 'daily' &&
      user.account &&
      g &&
      (user.provider === 'supabase' ? !g.authOwner : view.phase === 'finish' && !g.owner);
    const compact = incremental && !claim && view.phase !== 'finish';
    if (!compact && user.loadName && !user.name) await user.loadName();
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
    // Load the home page in one HTTP round trip. A completed flight already
    // reads the leaders for its report, so reuse that query below.
    const home = body.action === 'status' && body.board === true && mode === 'daily';
    const firstPage = home && view.phase !== 'finish'
      ? leaderboard(day, prefix + 'all', player, {}).catch(() => null)
      : null;
    if (purse) {
      view.progress = purse.progress;
      view.advances = purse.advances;
    } else if (body.action === 'status' || body.action === 'start' || view.phase === 'finish')
      view.progress = (await inventory(user, day)).progress;
    if (firstPage) view.board = await firstPage;
    if (body.action === 'status' && body.stock === true) view.catalog = catalog;
    if (compact) {
      view.historyFrom = body.known;
      view.history = view.history.slice(body.known);
      return view;
    }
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
        const statsPage = await stats(prefix, g, day, player, home);
        view.report = statsPage.report;
        if (home) view.board = statsPage.board;
        const mine = (view.board?.rows || view.report.top).find((r) => r.me);
        view.posted = {
          name: mine?.name || (await publicPilots(day, [player]))[0].name,
          place: view.report.place,
          guest: !g.owner && !g.posted,
        };
      }
    }
    return view;
  }
  throw Error('Concurrent game update');
}
function isMove(body) {
  return (body.action === 'next' || body.action === 'answer') && typeof body.turn === 'string' &&
    Number.isInteger(body.known) && body.known >= 0;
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
  const deck = body?.action === 'practiceDeck';
  const bucket = deck ? 'practiceDeck:' + ip : auth ? 'account:' + ip : body?.action === 'complete' ? 'hint:' + ip : ip;
  hits.set(bucket, (hits.get(bucket) || 0) + 1);
  if (hits.get(bucket) > (deck ? 24 : auth ? 40 : 240)) return res.status(429).json({ error: 'rate' });
  if (
    ![
      'practiceDeck', 'savePractice',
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
    JSON.stringify(body).length > (body.action === 'verify' ? 32768 : body.action === 'savePractice' ? 2048 : 1024)
  )
    return res.status(400).json({ error: 'action' });
  try {
    const hintOnly = body.action === 'complete' && body.preview === true;
    // The board already fetches names for the ranked accounts as one batch.
    const user = await identity(req, res, deck || hintOnly || body.action === 'board', isMove(body) ||
      (body.mode !== 'practice' && (body.action === 'status' || body.action === 'start')));
    if (auth) return res.status(200).json(await accountAction(req, res, user, body));
    const result = await run(user, body, now, hintOnly);
    res.setHeader('Server-Timing', 'game;dur=' + Math.max(0, Date.now() - now));
    if (deck && (req.headers['accept-encoding'] || '').split(',').some(t => /^gzip(?:;\s*q=1)?$/i.test(t.trim()))) {
      const bytes = await gzip(JSON.stringify(result), { level: 2 });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', bytes.length);
      return res.status(200).end(bytes);
    }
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
async function stats(prefix, g, day, player, includePage) {
  const all = prefix + 'all';
  const size = (scaleFor(g).at(-1) * g.ids.length) / 5 + 1;
  // New flights count scores atomically with answers. Earlier days only
  // have the sorted set, so keep the old query for their distribution.
  const histogram = g.scoring === 2;
  const [raw, leaders, ...buckets] = await kvPipeline([
    ['HGETALL', prefix + 'counts'],
    ['ZRANGE', all, '0', includePage ? '19' : '9', 'REV', 'WITHSCORES'],
    ...(includePage ? [['ZSCORE', all, player], ['ZCARD', all]] : []),
    ...Array.from({ length: histogram ? 0 : size }, (_, i) => ['ZCOUNT', all, String(i * 5), String(i * 5)]),
  ]);
  const [mine, sizeOfBoard] = includePage ? buckets.splice(0, 2) : [];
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
  const board = includePage
    ? await rankPage({ day, all, player, raw: leaders, mine, size: sizeOfBoard })
    : null;
  info.top = board ? board.rows.slice(0, 10)
    : rankRows(leaders, player, await publicPilots(day, leaders.filter((_, i) => !(i % 2)), false), 0, 1);
  info.leader = info.top[0];
  return { report: info, board };
}
