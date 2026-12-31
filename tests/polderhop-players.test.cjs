const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { questions, nonce, dayKey } = require('../backend/polderhop/game');
const hash = (s) => createHash('sha256').update(s).digest('hex');

// Isolate the HTTP handler from live Redis and keep production cookie,
// identity resolution, score selection and response building in this test.
const store = new Map(),
  scores = new Map(),
  counts = {};
function command([op, key, ...args]) {
  switch (op) {
    case 'GET':
      return store.get(key) || null;
    case 'SET':
      if (args.includes('NX') && store.has(key)) return null;
      store.set(key, args[0]);
      return 'OK';
    case 'ZRANGE':
      assert.match(key, /:all$|:alltime$|:week:\d{4}-\d{2}-\d{2}$/);
      return [...scores]
        .sort((a, b) => b[1] - a[1])
        .slice(Number(args[0]), Number(args[1]) + 1)
        .flat();
    case 'ZCARD':
      return scores.size;
    case 'ZSCORE':
      return scores.get(args[0]) ?? null;
    case 'ZCOUNT':
      return [...scores.values()].filter((n) => n > Number(args[0].slice(1))).length;
    case 'HGETALL':
      return counts;
    case 'DEL':
    case 'GETDEL': {
      const value = store.get(key) || null;
      store.delete(key);
      return value;
    }
    default:
      throw Error(op);
  }
}
const kv = require('../backend/kv');
kv.kvCommand = command;
kv.kvPipeline = (commands) => commands.map(command);
kv.ensurePolderhopTotals = async () => {};
kv.polderhopSave = (p) => {
 store.set('polderhop:purse:'+p.id,p.next);
 if(p.guest)store.delete('polderhop:purse:'+p.guest);
 return 1;
};
kv.polderhopCommit = (key, old, next, finish,purse) => {
  if ((store.get(key) || null) !== old) return 0;
  if(purse)kv.polderhopSave(purse);
  store.set(key, next);
  if (finish) {
    assert.ok(!scores.has(finish.player));
    scores.set(finish.player, finish.score);
    counts['score:' + finish.score] = 1;
  }
  return 1;
};
const handler = require('../backend/polderhop');
const { accountAction, guestName, profileKey } = require('../backend/polderhop/identity');

test('the game can prompt for existing www passkeys without registering new ones or sharing challenges', async () => {
  const device = nonce();
  const begin = (origin, register = false) => accountAction(
    {headers: {origin}}, {}, {device}, {action: 'begin', register, name: 'TestPilot'},
  );
  const game = 'https://polderhop.jaymian-lee.nl';
  const www = 'https://www.jaymian-lee.nl';
  assert.ok((await begin(game, true)).error);
  assert.ok((await begin('https://other.jaymian-lee.nl')).error);
  const {options} = await begin(game);
  assert.equal(options.rpId, 'www.jaymian-lee.nl');
  assert.equal(options.userVerification, 'required');
  const original = await begin(www);
  assert.equal(JSON.parse(store.get('polderhop:challenge:game:' + device)).challenge, options.challenge);
  assert.equal(JSON.parse(store.get('polderhop:challenge:' + device)).challenge, original.options.challenge);
});

function client() {
  const ph = nonce(),
    token = nonce();
  const key = 'polderhop:session:' + hash(hash(ph) + token);
  return {
    connect(id) {
      store.set(key, id);
    },
    async send(action, extra = {}, expected = 200) {
      const req = {
        method: 'POST',
        headers: {
          host: 'www.jaymian-lee.nl',
          origin: 'https://www.jaymian-lee.nl',
          'x-polderhop': '1',
          'content-type': 'application/json',
          cookie: 'ph=' + ph + '; ph_session=' + token,
        },
        body: { action, ...extra },
      };
      let result, code;
      await handler(req, {
        setHeader() {},
        getHeader() {},
        status(s) {
          code = s;
          return this;
        },
        json(data) {
          result = data;
        },
      });
      assert.equal(code, expected, action);
      return result;
    },
  };
}
test('guest names are stable within the day and have no browser identifier', () => {
  const name = guestName('user1', '2026-12-30');
  assert.match(name, /^[a-zA-Z]+-\d{4}$/);
  assert.equal(guestName('user1', '2026-12-30'), name);
  assert.notEqual(guestName('user1', '2026-12-31'), name);
  assert.notEqual(guestName('user2', '2026-12-30'), name);
});
test('typing checks never score, retries recover a saved answer and next without restarting the timer', async t => {
  let now = Date.parse('2027-01-05T13:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const a = client(), mode = 'practice';
  const first = await a.send('start', { mode, reset: true });
  const q = questions.find(q => q.title === first.question.title);
  const move = { mode, turn: first.turn, answer: q.example };
  const check = { ...move, preview: true, check: true };
  const snapshot = [...store];
  assert.equal((await a.send('complete', check)).exact, true);
  assert.equal((await a.send('complete', { ...check, answer: 'zzzzzzzqqqqqqq' })).exact, false);
  assert.deepEqual([...store], snapshot);
  const result = await a.send('answer', move);
  assert.equal(result.history.length, 1);
  assert.deepEqual(await a.send('answer', move), result);
  const next = { mode, turn: result.turn };
  const second = await a.send('next', next);
  now += 1500;
  assert.deepEqual(await a.send('next', next), { ...second, remaining: second.remaining - 1500 });
  assert.deepEqual(await a.send('complete', check), { turn: second.turn });
  const beforeExpiry = [...store];
  now += 30000;
  assert.deepEqual(await a.send('complete', { ...check, turn: second.turn }), { turn: second.turn });
  assert.deepEqual([...store], beforeExpiry);
});
test('compact moves send only the new answer and recover complete history on retries and landing', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2027-01-05T13:00:00Z'));
  const a = client(), mode = 'practice';
  let view = await a.send('start', { mode, reset: true });
  const history = [];
  for (let i = 0; i < 7; i++) {
    const q = questions.find(q => q.title === view.question.title);
    const move = { mode, turn: view.turn, answer: q.example, known: i };
    const result = await a.send('answer', move);
    if (i === 6) {
      assert.equal(result.phase, 'finish');
      assert.equal(result.historyFrom, undefined);
      assert.equal(result.history.length, 7);
      assert.deepEqual(result.history.slice(0, 6), history);
      assert.equal(result.profile.signedIn, false);
      break;
    }
    assert.equal(result.historyFrom, i);
    assert.equal(result.profile, undefined);
    assert.equal(result.history.length, 1);
    history.push(result.history[0]);
    const retry = await a.send('answer', move);
    assert.equal(retry.historyFrom, undefined);
    assert.deepEqual(retry.history, history);
    view = await a.send('next', { mode, turn: result.turn, known: i + 1 });
    assert.equal(view.historyFrom, i + 1);
    assert.deepEqual(view.history, []);
  }
});
test('guest finish, account claim, second device, ranking and logout', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2027-01-03T13:00:00Z'));
  const a = client(),
    b = client();
  const { profile, catalog } = await a.send('status',{stock:true});
  assert.equal(catalog.length,29);
  assert.equal((await a.send('status')).catalog,undefined);
  assert.equal(profile.signedIn, false);
  assert.equal((await a.send('board')).rows.length, 0);
  assert.deepEqual((await a.send('status', {board:true})).board, await a.send('board'));
  async function fly(mode) {
    let view = await a.send('start', { mode,reset:mode==='practice' });
    for (let i = 0; i < 7; i++) {
      const q = questions.find((q) => q.title === view.question.title);
      const before = [...store.entries()];
      const hint = await a.send('complete',{mode,turn:view.turn,preview:true,answer:q.example});
      assert.deepEqual(hint,{turn:view.turn,feedback:{suggestion:q.example}});
      assert.deepEqual([...store.entries()],before);
      view = await a.send('answer', { mode, turn: view.turn, answer: q.example, name: 'Spoof' });
      if (i !== 6) view = await a.send('next', { mode, turn: view.turn });
    }
    return view;
  }
  const practice = await fly('practice');
  assert.equal(practice.posted, undefined);
  assert.equal(practice.progress.coins,0);
  assert.equal(practice.reward.earned,0);
  assert.equal(scores.size, 0);
  const daily = await fly('daily');
  assert.equal(daily.posted.name, profile.name);
  assert.equal(daily.report.top[0].me, true);
  assert.equal(daily.report.total, 1);
  assert.equal(daily.posted.place, 1);
  assert.equal(daily.score, 700);
  assert.equal(daily.reward.bonus,0);
  assert.equal(daily.progress.coins,0);
  const leaders = Array.from({length: 10}, (_, i) => hash('leader' + i));
  for (const id of leaders) scores.set(id, 705);
  assert.equal((await a.send('status')).posted.name, profile.name);
  for (const id of leaders) scores.delete(id);
  assert.equal((await a.send('status')).progress.coins,0);
  const bought=await a.send('wear',{item:'melon',buy:true,cost:0});
  assert.equal(bought.progress.coins,0);
  assert.ok(bought.error);
  assert.deepEqual((await b.send('board')).rows, [
    { name: profile.name, score: 700, place: 1, me: false, equipped: bought.progress.equipped },
  ]);
  await a.send('publish', { name: 'Spoof' }, 400);
  const account = hash('test-public-key');
  store.set(profileKey(account), JSON.stringify({ name: 'LeeMaaster' }));
  a.connect(account);
  const claimed = await a.send('status', {board:true});
  assert.deepEqual(claimed.board, await a.send('board'));
  assert.deepEqual(claimed.board.rows.slice(0, 10), claimed.report.top);
  assert.equal(claimed.posted.name, 'LeeMaaster');
  assert.equal(claimed.report.top[0].name, 'LeeMaaster');
  assert.equal(claimed.report.total, 1);
  assert.equal(claimed.score, 700);
  assert.equal(claimed.progress.linkedPoints, 700);
  assert.equal(claimed.progress.stats.points,700);
  assert.equal(claimed.progress.stats.stars,7);
  assert.equal(claimed.progress.stats.days,1);
  assert.equal(claimed.progress.stats.practice,1);
  assert.equal(claimed.progress.coins,0);
  assert.equal((await fly('practice')).progress.coins,0);
  assert.equal((await a.send('collect',{medal:'sunrise'})).payout,4);
  assert.equal((await a.send('wear',{item:'daisy',buy:true})).progress.coins,0);
  b.connect(account);
  const again = await b.send('start');
  assert.equal(again.phase, 'finish');
  assert.equal(again.progress.coins,0);
  assert.equal(again.progress.stats.points,700);
  assert.equal(again.progress.stats.practice,2);
  assert.equal(again.progress.linkedPoints,undefined);
  assert.equal(again.progress.equipped.pilot,'daisy');
  assert.deepEqual(again.posted, claimed.posted);
  const [pilot] = (await b.send('board')).rows;
  assert.deepEqual(pilot, { name: 'LeeMaaster', score: 700, place: 1, me: true,
    card: { ...again.progress.stats, wins: again.progress.wins, collectionSize: again.progress.owned.length,
      medals: again.progress.medals.map(({ id, value, goal }) => [id, value, goal]),
      equipped: again.progress.equipped } });
  assert.equal(scores.size, 1);
  assert.equal(counts['score:700'], 1);
  await b.send('logout');
  assert.equal((await b.send('status')).profile.signedIn, false);
  assert.equal((await a.send('status')).profile.signedIn, true);
  store.delete(profileKey(account));
  assert.equal((await a.send('board')).rows[0].name, profile.name);
  assert.equal((await a.send('status')).profile.signedIn, false);
  const third = client();
  for (let i = 0; i < 25; i++) scores.set(hash('t' + i), 600);
  const id = hash('tail');
  scores.set(id, 100);
  store.set('polderhop:flight:' + dayKey(Date.now()) + ':account:' + account, id);
  store.set(profileKey(account), JSON.stringify({ name: 'Second' }));
  third.connect(account);
  const board = await third.send('board');
  assert.deepEqual((await third.send('status', { board:true })).board, board);
  assert.equal(board.rows.length, 21);
  assert.equal(board.rows.at(-1).place, 27);
  assert.ok(board.rows.at(-1).me);
  assert.equal(board.total, 27);
  assert.ok(board.pinned);
  const next = await third.send('board', { offset: 20 });
  assert.deepEqual(next.rows.map(r => r.place), [2, 2, 2, 2, 2, 2, 27]);
  assert.ok(!next.pinned);
  const mini = await third.send('board', { compact: true });
  assert.equal(mini.rows.length, 3);
  assert.ok(!mini.rows.some(r => r.me));
  assert.ok(!mini.rows[1].card);
});

test('public passes show the current week and medal progress without private wallet or account fields', async t => {
  let now = Date.parse('2026-12-31T12:00Z');
  t.mock.method(Date, 'now', () => now);
  store.clear();
  scores.clear();
  const viewer = client(), account = hash('pilot'), guest = hash('device');
  const card = { days: 3, best: 200, points: 400, streak: 2, stars: 1,
    equipped: { pilot: 'daisy', balloon: 'tulip', basket: 'reed' } };
  store.set(profileKey(account), JSON.stringify({ name: 'Piloot', credential: 'private' }));
  store.set('polderhop:purse:a' + account, JSON.stringify({
    dailyOnly: true, pilotStats: { ...card, dates: ['2026-12-30'], practice: 12, flights: 3,
      last: '2026-12-30', chain: 2, correct: 6, combo: 1 },
    wins: 2, bought: ['melon'], claimed: ['takeoff'], week: '2026-12-28',
    days: { '2026-12-29': { score: 0 }, '2026-12-30': { score: 200, earned: 12 } },
    equipped: { ...card.equipped, hidden: true }, coins: 25, prizes: ['private'],
  }));
  scores.set('a' + account, 400);
  const all = await viewer.send('board', { allTime: true });
  const { medals, collectionSize } = all.rows[0].card;
  assert.ok(collectionSize > 0);
  assert.equal(medals.length, 30);
  assert.deepEqual(medals.find(([id]) => id === 'training20'), ['training20', 12, 20]);
  assert.ok(medals.every(m => m.length === 3 && typeof m[0] === 'string' && m[1] <= m[2]));
  assert.deepEqual(medals.find(([id]) => id === 'trainer'), ['trainer', 5, 5]);
  assert.deepEqual(all.rows, [{ name: 'Piloot', score: 400, place: 1, me: false,
    card: { ...card, medals, collectionSize, flights: 3, practice: 12, chain: 2, combo: 1,
      correct: 6, wins: 2, scores: [null, 0, 200, null, null, null, null], today: 3 } }]);
  assert.doesNotMatch(JSON.stringify(all.rows), /private|credential|claimed|coins|earned|prizes|melon|dates/);
  scores.set('g' + guest, 90);
  store.set('polderhop:purse:g' + guest, JSON.stringify({
    equipped: { ...card.equipped, hidden: true }, coins: 123, pending: { days: ['private'] },
  }));
  const week = await viewer.send('board', { week: true });
  assert.deepEqual(week.rows[0], all.rows[0]);
  assert.deepEqual(week.rows[1], {
    name: guestName(guest, week.day), score: 90, place: 2, me: false, equipped: card.equipped,
  });
  const snapshot = [...store];
  now = Date.parse('2027-01-04T12:00Z');
  const previous = await viewer.send('board', { week: true, yesterday: true });
  assert.equal(previous.rows[0].card.today, 0);
  assert.equal(previous.rows[0].card.chain, 0);
  assert.deepEqual(previous.rows[0].card.scores, Array(7).fill(null));
  assert.deepEqual([...store], snapshot);
  store.clear();
  scores.clear();
});

test('verified Supabase identity binds a guest flight to the account, resumes on a second device and blocks the old guest cookie', async t => {
  store.clear(); scores.clear(); Object.keys(counts).forEach(k => delete counts[k]);
  t.mock.method(Date, 'now', () => Date.parse('2027-01-04T13:00:00Z'));
  const passwordAuth = require('../backend/polderhop/account');
  t.mock.method(passwordAuth, 'enabled', () => true);
  const verifications = [];
  t.mock.method(passwordAuth, 'resolveSession', async (req, res, skipName) => {
    verifications.push(skipName);
    const id = req.headers.cookie.includes('ph_access=account-token-one') ? 'a' : 'b';
    return {user:{id:'00000000-0000-4000-8000-00000000000'+(id==='a'?'1':'2'),username:id==='a'?'Vliegpiloot':'AnderePiloot'}};
  });
  const a = nonce(), b = nonce(), third = nonce();
  async function send(device, token, action, extra={}, expected=200) {
    const req = {method:'POST',headers:{host:'www.jaymian-lee.nl',origin:'https://www.jaymian-lee.nl','x-polderhop':'1','content-type':'application/json',cookie:'ph='+device+(token?'; ph_access='+token:'')}, body:{action,...extra}};
    let body, status, header = {};
    await handler(req, {setHeader(k,v){header[k]=v;},getHeader(k){return header[k];},status(n){status=n;return this;},json(data){body=data;return this;}});
    assert.equal(status,expected,action);
    return {body,header};
  }
  async function practice(token){
  let v=(await send(a,token,'start',{mode:'practice',reset:true})).body;
  for(let i=0;i<7;i++){
    const q=questions.find(q=>q.title===v.question.title);
    v=(await send(a,token,'answer',{mode:'practice',turn:v.turn,answer:q.example})).body;
    if(i<6)v=(await send(a,token,'next',{mode:'practice',turn:v.turn})).body;
  }
  return v.progress.coins;
  }
  assert.equal(await practice(null),0);
  const guest = (await send(a,null,'start')).body;
  assert.equal(guest.profile.signedIn,false);
  const started = (await send(a,'account-token-one','status')).body;
  assert.equal(started.profile.provider,'supabase');
  assert.equal(started.turn,guest.turn);
  assert.equal(started.profile.name,'Vliegpiloot');
  assert.equal(started.progress.coins,0);
  assert.equal(await practice('account-token-one'),0);
  assert.equal((await send(a,'account-token-one','collect',{medal:'all'})).body.payout,undefined);
  await send(a,'account-token-one','wear',{item:'daisy',buy:true});
  const same = (await send(b,'account-token-one','start')).body;
  assert.equal(same.turn,guest.turn);
  assert.equal(same.progress.coins,0);
  assert.equal(same.progress.stats.practice,2);
  assert.equal(same.progress.stats.points,0);
  assert.equal(same.progress.stats.flights,0);
  assert.equal(same.progress.equipped.pilot,'koos');
  assert.equal(same.profile.name,'Vliegpiloot');
  const blocked = await send(a,null,'status',{},401);
  assert.ok(blocked.header['Set-Cookie'].some(x=>x.startsWith('ph=;')));
  const other = (await send(third,'account-token-two','start')).body;
  assert.notEqual(other.turn,guest.turn);
  assert.equal(other.profile.name,'AnderePiloot');
  const q = questions.find(q => q.title === same.question.title);
  const move = { turn: same.turn, known: 0, answer: q.example };
  verifications.length = 0;
  const result = (await send(b, 'account-token-one', 'answer', move)).body;
  assert.equal(result.historyFrom, 0);
  assert.equal(result.profile, undefined);
  const retry = (await send(b, 'account-token-one', 'answer', move)).body;
  assert.equal(retry.historyFrom, undefined);
  assert.equal(retry.profile.provider, 'supabase');
  assert.deepEqual(retry.history, result.history);
  assert.deepEqual(verifications, [true, true]);
});

test('offline practice has one device-bound receipt, never credits daily scores or accepts made-up answers', async () => {
  const { norm } = require('../backend/polderhop/game');
  const { practiceFlight } = await import('../public/polderhop/practice.mjs');
  const player = client(), other = client();
  const id = hash(nonce());
  store.set(profileKey(id), JSON.stringify({ name: 'Oefenpiloot' }));
  player.connect(id);
  const before = [...scores];
  const daily = await player.send('start');
  const pack = await player.send('practiceDeck', { mode: 'daily', ids: [79] });
  assert.equal(pack.deck.length, 7);
  assert.deepEqual(pack.ids.map(id => questions[id].title), pack.deck.map(q => q.question.title));
  const nextPack = await player.send('practiceDeck', { previous: { round: 1, recent: pack.ids } });
  assert.ok(nextPack.ids.every(id => !pack.ids.includes(id)));
  assert.ok(!pack.deck.some(r => r.question.title === daily.question.title));
  const game = practiceFlight(structuredClone(pack), {});
  const { ticket, answers } = game;
  for (let i = 0; i < 7; i++) {
    game.ask();
    game.warm(i);
    const input = pack.deck[i].rows[0][0];
    assert.equal(game.check(input).exact, true);
    const s = game.answer(input, i === 1);
    assert.equal(s.history[i].answer, i === 1 ? '' : input);
    assert.equal(answers[i], i === 1 ? null : norm(input));
    assert.equal(s.phase, i < 6 ? 'result' : 'finish');
  }
  const payload = { ticket, answers, score: 9999, mode: 'daily' };
  assert.deepEqual(await other.send('savePractice', payload), { saved: false });
  for (const bad of [[], answers.slice(1), [123, ...answers.slice(1)], ['xyzzzzzzzz', ...answers.slice(1)]])
    assert.deepEqual(await player.send('savePractice', { ...payload, answers: bad }), { saved: false });
  const result = await player.send('savePractice', payload);
  assert.equal(result.saved, true);
  assert.equal(result.progress.flights, 0);
  const retry = await player.send('savePractice', payload);
  assert.equal(retry.saved, true);
  assert.equal(JSON.parse(store.get('polderhop:purse:a' + id)).pilotStats.practice, 1);
  assert.deepEqual([...scores], before);
  assert.equal((await player.send('status')).turn, daily.turn);
});

test('a visitor can read progress but only the owner can shop or claim rewards', async () => {
  const { flightPass } = await import('../public/polderhop/flightpass.js');
  const { publicAlbum } = await import('../public/polderhop/medals.js');
  const { publicCard, fresh } = require('../backend/polderhop/progress');
  const { album } = require('../backend/polderhop/medals');
  const p = fresh('2026-12-28');
  p.pilotStats = { days: 1, flights: 1, best: 280, practice: 2 };
  const stats = publicCard(p, '2026-12-31');
  const medals = stats.medals.map(([id, value, goal]) => ({ id, value, goal }));
  const guest = flightPass({ stats, wins: 0, medals, collectionSize: stats.collectionSize },
    'Rik', null, 'Vandaag #1 · 280 pt');
  assert.match(guest, /Dagvluchten deze week/);
  assert.match(guest, /Statistieken/);
  assert.match(guest, /data-action="pilotMedals"/);
  const list = publicAlbum('Rik', medals);
  assert.equal(list.match(/class="award-row/g).length, 30);
  assert.doesNotMatch(guest + list, /druppel|claim|data-medal=|data-action="(?:medals|shop|logout)"/i);
  const own = flightPass({ stats, wins: 0, medals: album(p), owned: [], coins: 32 }, 'Rik', 1);
  assert.match(own, /32 druppels/);
  assert.match(own, /data-action="medals"/);
  assert.match(own, /Claim/);
});
