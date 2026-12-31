'use strict';
const { createHash } = require('node:crypto');
const { route, nonce, questions, scaleFor, norm, dayKey } = require('./game');
const { kvCommand, polderhopCommit } = require('../kv');
const { prepare, inventory } = require('./progress');

// Only practice gets a local dictionary. Exclude the current daily prompts
// server-side, even when a client supplies its own ids, date or mode.
const packs = new Map();
function pack(q) {
  if (packs.has(q.id)) return packs.get(q.id);
  const items = new Map();
  for (const item of q.byId.values()) items.set(item, [item.name, item.tier]);
  for (const [key, item] of q.entries)
    if (key !== norm(item.name)) items.get(item).push(key);
  const data = { question: { title: q.title, tag: q.tag, sub: q.sub }, surnames: q.surnames,
    rows: [...items.values()] };
  packs.set(q.id, data);
  return data;
}

function keyFor(day, device, ticket) {
  const id = createHash('sha256').update(device + ':' + ticket).digest('hex');
  return 'polderhop:flight:' + day + ':practice:' + id;
}
async function practiceDeck(user, day, seed, previous) {
  const ticket = nonce();
  const ids = route(day, seed, ticket, previous);
  const data = JSON.stringify({ ids, account: user.account || null });
  await kvCommand(['SET', keyFor(day, user.device, ticket), data, 'EX', '3600']);
  return { day, ticket, ids, scale: scaleFor({ scoring: 2 }), deck: ids.map(id => pack(questions[id])) };
}

// A practice landing is one compare-and-set with the wallet. Neither
// supplied points nor client clocks can write daily scores or prize data.
async function savePractice(user, body, day) {
  const { ticket, answers } = body;
  if (typeof ticket !== 'string' || !/^[a-f0-9]{32}$/.test(ticket) ||
      !Array.isArray(answers) || answers.length !== 7 ||
      answers.some(a => a !== null && (typeof a !== 'string' || !/^[a-z0-9]{1,180}$/.test(a))))
    return { saved: false };
  // A flight begun just before midnight can finish on the new day. Redis
  // expires unused tickets after one hour. Never trust a client-supplied date.
  const yesterday = dayKey(Date.parse(day + 'T12:00Z') - 86400000);
  const key = keyFor(body.day === yesterday ? yesterday : day, user.device, ticket);
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await kvCommand(['GET', key]);
    const flight = raw && JSON.parse(raw);
    if (!flight || flight.account !== (user.account || null)) return { saved: false };
    if (flight.saved) return { saved: true, progress: (await inventory(user, day)).progress };
    const scale = scaleFor({ scoring: 2 });
    let score = 0;
    for (const [i, key] of answers.entries()) {
      if (key === null) continue;
      const item = questions[flight.ids[i]].entries.get(key);
      if (!item) return { saved: false };
      score += scale[item.tier];
    }
    const purse = await prepare(user, day, { daily: false, score, history: [] });
    const receipt = JSON.stringify({ saved: true, account: flight.account });
    if (await polderhopCommit(key, raw, receipt, null, purse.write))
      return { saved: true, advances: purse.advances, progress: purse.progress };
  }
  throw Error('Concurrent practice update');
}
module.exports = { pack, practiceDeck, savePractice };
