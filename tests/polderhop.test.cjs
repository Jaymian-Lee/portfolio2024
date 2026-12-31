const test = require('node:test');
const assert = require('node:assert/strict');
const { advance, route, dayKey, nickname, report, questions, norm, suggest } = require('../backend/polderhop/game');
const day = '2026-12-29';
test('leaderboard close follows Dutch midnight even when the clock changes', () => {
  const { closesAt } = require('../backend/polderhop/game');
  for (const [date, hour] of [['2026-12-31', 23], ['2027-03-28', 22], ['2027-10-31', 23]]) {
    const close = closesAt(date) * 1000;
    assert.equal(close, Date.parse(date + 'T' + hour + ':00:00Z'));
    assert.equal(dayKey(close - 1), date);
    assert.notEqual(dayKey(close), date);
  }
});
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
    assert.equal(timed.scale[questions[g.ids[0]].entries.get(norm(example.name)).tier], example.points);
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
  assert.equal(run(g, payload, 3000).view.score, hit.tier * 5);
  assert.equal(g.history.length, 1);
});
test('maximum, one automatic finish and no client-supplied leaderboard name', () => {
  const { g } = run(null, { action: 'start' });
  assert.ok(!run(g, { action: 'publish', name: 'Piet' }).changed);
  for (let n = 0; n < 7; n++) {
    const q = questions[g.ids[n]];
    const { view, completed } = run(g, { action: 'answer', turn: g.turn, answer: q.example });
    assert.equal(completed, n === 6);
    assert.equal(view.score, (n + 1) * 30);
    assert.equal(view.history.length, n + 1);
    assert.equal(view.examples[0].name, q.example);
    if (n < 6) run(g, { action: 'next', turn: g.turn });
  }
  for (const body of [
    { action: 'publish', name: 'Piet' },
    { action: 'status' },
    { action: 'answer', turn: g.turn, name: 'Piet' },
  ]) {
    const replay = run(g, body);
    assert.ok(!replay.changed && !replay.completed);
    assert.equal(g.posted, undefined);
    assert.equal(g.score, 210);
  }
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
test('all display names round-trip and all questions offer the highest rarity', () => {
  assert.ok(questions.length >= 100);
  questions.forEach((q, i) => {
    assert.equal(q.id, i);
    assert.equal(q.entries.get(norm(q.example)).tier, 6);
    for (const a of q.entries.values()) {
      assert.equal(q.entries.get(norm(a.name))?.id, a.id, q.tag + ' display mismatch');
      assert.ok(Number.isInteger(a.tier) && a.tier >= 1 && a.tier <= 6);
    }
  });
});

test('The Common Linnets can be completed or corrected without scoring until confirmed', () => {
  const { g } = run(null, { action: 'start' });
  g.ids[0] = 5;
  assert.ok(questions[5].byId.size >= 600);
  for (const [action, answer] of [
    ['complete', 'co'],
    ['complete', 'comm'],
    ['complete', 'de commen'],
    ['answer', 'de commen linnens'],
    ['answer', 'the commen linnens'],
    ['answer', 'Linnets'],
  ]) {
    const { view, changed } = run(g, { action, answer, turn: g.turn }, 5000);
    assert.equal(view.phase, 'ask');
    assert.equal(changed, false);
    assert.equal(view.remaining, 25000);
    assert.equal(view.score, 0);
    assert.ok(view.feedback.suggestion);
    if (answer !== 'co') assert.equal(view.feedback.suggestion, 'The Common Linnets');
    assert.equal(view.examples, undefined);
    assert.equal(view.report, undefined);
  }
  const v = run(g, { action: 'answer', answer: 'Common Linnets', turn: g.turn }, 6000).view;
  assert.equal(v.history[0].answer, 'The Common Linnets');
  assert.equal(v.score, 20);
});
test('broad daily and practice pools include familiar current answers', () => {
  const active = questions.filter((q) => !q.retired);
  assert.ok(new Set(active.flatMap((q) => [...q.byId.keys()])).size > 20000);
  for (const q of active) {
    assert.ok(q.byId.size >= 20, q.title);
    assert.equal(new Set([...q.byId.values()].map((v) => v.tier)).size, 6, q.title);
  }
  for (let n = 0; n < 366; n++) {
    const date = new Date(Date.parse('2026-12-30') + 86400000 * n).toISOString().slice(0, 10);
    for (const id of [...route(date, 'seed'), ...route(date, 'seed', 'practice')])
      assert.ok(!questions[id].retired);
  }
  for (const [id, input] of [
    [5, 'Suzan en Freek'],
    [5, 'Nick en Simon'],
    [5, 'Chef’special'],
    [75, 'Switch'],
    [75, 'PS5'],
    [77, 'iPhone 15'],
    [58, 'Tokio'],
    [91, 'zwemmen'],
    [98, 'hond'],
    [104, 'Den Bosch'],
    [112, 'Verenigde Staten'],
    [120, 'banaan'],
    [130, 'bakker'],
  ]) {
    const { g } = run(null, { action: 'start' });
    g.ids[0] = id;
    const res = run(g, { action: 'answer', answer: input, turn: g.turn });
    assert.ok(res.view.score > 0, input);
  }
});

test('Dutch majority and two international themes on every daily and practice flight', () => {
  const { themes } = require('../backend/polderhop/game');
  const pools = Object.values(themes);
  const active = questions.filter((q) => !q.retired).map((q) => q.id);
  assert.deepEqual(
    pools.flat().sort((a, b) => a - b),
    active,
  );
  assert.deepEqual(route(day, 'seed'), [88, 75, 36, 94, 61, 80, 6]);
  assert.deepEqual(route('2026-12-31', 'seed'), [118, 90, 94, 1, 73, 103, 97]);
  const start = Date.parse('2026-12-30');
  for (const seed of ['seed', 'new-site', 'another-seed']) {
    const seen = new Set();
    let previous = route(day, seed);
    for (let n = 0; n < 366; n++) {
      const date = new Date(start + n * 86400000).toISOString().slice(0, 10);
      const daily = route(date, seed),
        practice = route(date, seed, 'try-' + n);
      for (const pool of pools) {
        for (const flight of [daily, practice]) {
          assert.equal(flight.filter((id) => pool.includes(id)).length, 1);
        }
      }
      assert.ok(daily.every((id) => !previous.includes(id)));
      assert.ok(practice.every((id) => !daily.includes(id)));
      daily.forEach((id) => seen.add(id));
      previous = daily;
    }
    assert.equal(seen.size, active.length);
  }
});
test('International and local answers share the normal spelling and rarity rules', () => {
  for (const [id, answer, display] of [
    [141, 'Beyonce', 'Beyoncé'],
    [141, 'The Weeknd', 'The Weeknd'],
    [141, 'The Common Linnets', 'The Common Linnets'],
    [142, 'GOT', 'Game of Thrones'],
    [142, 'GTST', 'Goede Tijden Slechte Tijden'],
    [142, 'Money Heist', 'La Casa de Papel'],
    [143, 'blokjes kaas', 'Blokje kaas'],
    [144, 'O zo snel', 'Ozosnel'],
    [145, 'Game Boy', 'Game Boy'],
  ]) {
    const { g } = run(null, { action: 'start' });
    g.ids[0] = id;
    const { view } = run(g, { action: 'answer', turn: g.turn, answer });
    assert.equal(view.history[0]?.answer, display, answer);
    assert.ok(view.score >= 5 && view.score <= 30);
    assert.equal(view.score, view.scale[questions[id].entries.get(norm(display)).tier]);
  }
});

test('New practice flights and the next day award increasing bonuses up to 700', () => {
  const scale = [0, 10, 20, 35, 50, 70, 100];
  const labels = ['Tijd om', 'Veelgehoord', 'Bekend', 'Origineel', 'Bijzonder', 'Zeldzaam', 'Legendarisch'];
  for (const [date, mode, tiers] of [
    [day, 'practice', [1, 2, 3, 4, 5, 6, 0]],
    ['2026-12-30', 'daily', [6, 6, 6, 6, 6, 6, 6]],
    ['2026-12-30', 'daily', [1, 2, 3, 4, 5, 6, 0]],
  ]) {
    let now = 0;
    const play = (old, body) => advance(old, body, date, 'seed', mode, 'test', now);
    const { g } = play(null, { action: 'start' });
    let total = 0;
    const counts = {};
    for (const [i, tier] of tiers.entries()) {
      const q = questions[g.ids[i]];
      const item = [...q.byId.values()].find((a) => a.tier === tier);
      if (!tier) now += 30000;
      const { view } = play(g, { action: 'answer', turn: g.turn, answer: item?.name, points: 999 });
      total += scale[tier];
      assert.deepEqual(view.scale, scale);
      assert.equal(view.score, total);
      assert.equal(view.history[i].label, labels[tier]);
      assert.equal(view.history[i].points, scale[tier]);
      assert.deepEqual(
        view.examples.map((x) => x.points),
        [100, 70, 50, 35, 20, 10],
      );
      if (item) counts[i + '-' + item.id] = 1;
      if (i < 6) play(g, { action: 'next', turn: g.turn });
    }
    assert.equal(g.score, tiers[0] === 6 ? 700 : 285);
    const result = report(g, counts, 1);
    result.breakdown.forEach(({ rows }, i) => assert.equal(rows[0]?.points || 0, scale[tiers[i]]));
  }
});
test('Previously saved games keep the classic points and examples', () => {
  const { g } = run(null, { action: 'start' });
  delete g.scoring;
  const q = questions[g.ids[0]];
  const { view } = run(g, { action: 'answer', turn: g.turn, answer: q.example });
  assert.equal(view.score, 30);
  assert.deepEqual(
    view.examples.map((x) => x.points),
    [30, 25, 20, 15, 10, 5],
  );
  assert.equal(report(g, { ['0-' + g.history[0].choice]: 1 }, 1).breakdown[0].rows[0].points, 30);
});

test('fuzzy search preserves swap, tie, edit limit and first-word behavior', () => {
  const search = new Map(['golden', 'garden', 'abcdefghi', 'abcdefghij', 'car', 'cat'].map(name => [name, { name }]));
  const q = { search, completions: new Map(), firstWords: new Map([['dutch', 'Dutch example']]) };
  assert.equal(suggest(q, 'godlen'), 'golden');
  assert.equal(suggest(q, 'glden'), 'golden');
  assert.equal(suggest(q, 'cap'), 'car');
  assert.equal(suggest(q, 'abdcefghx'), 'abcdefghi');
  assert.equal(suggest(q, 'abxyzfghij'), 'abcdefghij');
  assert.equal(suggest(q, 'abxyzwghij'), undefined);
  assert.equal(suggest(q, 'duthc'), 'Dutch example');
});

test('citroen mayo previews and scores immediately with one shared answer per question', () => {
  const { preview } = require('../backend/polderhop/game');
  for (const id of [80, 82, 121, 122, 133, 140, 143, 174]) {
    const item = questions[id].entries.get('citroenmayonaise');
    for (const answer of ['citroen mayonase', 'citroen mayo', 'citroen-majo', 'mayo met citroen', 'lemon mayo']) {
      const { g } = run(null, { action: 'start' });
      g.ids[0] = id;
      const input = { turn: g.turn, answer, check: true };
      const check = preview(g, input, 10);
      assert.equal(check.exact, true, id + ' ' + answer);
      assert.equal(check.feedback.suggestion, 'Citroenmayonaise');
      assert.equal(g.history.length, 0);
      const { view } = run(g, { ...input, action: 'answer' }, 20);
      assert.equal(g.history[0].choice, item.id);
      assert.equal(view.score, view.scale[item.tier]);
    }
  }
});

test('expanded themes accept their own variants and reject unrelated choices', () => {
  for (const [id, yes, no] of [
    [148, 'Broederliefde', 'Eminem'], [149, 'Van Persie', 'Messi'],
    [152, 'Schiedam', 'Utrecht'], [155, 'Gouda', 'Eindhoven'],
    [163, 'Lisboa', 'Paris'], [166, 'Bruxelles', 'Den Haag'],
    [169, 'Pokémon', 'Breaking Bad'], [172, 'Labrador', 'Maine coon'],
    [174, 'wasabi mayo', 'fiets mayo'], [175, 'mozzarella', 'schroevendraaier'],
    [177, 'tomaat', 'latte'], [178, 'pistache-ijs', 'labrador'],
    [179, 'capuccino', 'cola'], [180, 'Esma', 'kroket'],
  ]) {
    assert.ok(questions[id].entries.has(norm(yes)), yes);
    assert.ok(!questions[id].entries.has(norm(no)), no);
  }
  const { g } = run(null, { action: 'start' });
  g.ids[0] = 80;
  for (const action of ['answer', 'complete']) {
    const { view } = run(g, { action, turn: g.turn, answer: 'xyzxyzxyzxyzxyz' });
    assert.match(view.feedback.error, /Niet herkend/);
    assert.equal(g.history.length, 0);
  }
});

test('regional festivals, stage names and alternate spellings score in one submission', () => {
  for (const [id, ...spellings] of [
    [80, 'friet met citroenmayonaise', 'patatje citroen mayo', 'frietje met citroen mayonase'],
    [80, 'truffelmayo', 'truffelmayonaise'],
    [122, 'pizza quattro formaggi', 'pizza vier kazen'],
    [89, 'ParkCity Live', 'park city live', 'PCL', 'ParkCity Live Heerlen', 'ParkCity Live Festival'],
    [89, 'Palooza', 'Palooza Festival', 'Palooza Kerkrade'],
    [89, 'De Zwarte Cross', 'Zwarte Cross', 'Zwarte Cross Festival'],
    [89, 'Defqon.1', 'Defqon', 'Defqon 1 Festival'],
    [89, 'Down The Rabbit Hole', 'DTRH', 'Down the Rabbit Hole Festival'],
    [89, 'Pinkpop', 'Pink Pop Festival', 'Pinkpop Landgraaf'],
    [0, 'Froukje', 'Froukje Veenstra'],
    [0, 'Bankzitters', 'De Bankzitters'],
    [0, 'Joost Klein', 'Joost'],
    [0, 'Zoë Livay', 'Zoe Livay'],
    [78, 'TMF', 'The Music Factory'],
    [78, 'Prime Video', 'Amazon Prime Video'],
    [125, 'Roda JC', 'Roda JC Kerkrade'],
    [120, 'Aardbei', 'Aardbeien'],
  ]) {
    const item = questions[id].entries.get(norm(spellings[0]));
    for (const answer of spellings) {
      const play = (old, body) => advance(old, body, '2027-01-01', 'seed', 'practice', 'test', 0);
      const { g } = play(null, { action: 'start' });
      g.ids[0] = id;
      const { view } = play(g, { action: 'answer', turn: g.turn, answer });
      assert.equal(view.phase, 'result', answer);
      assert.equal(g.history[0].choice, item.id, answer);
      assert.equal(view.score, view.scale[item.tier], answer);
    }
  }
});

test('broader pools respect category boundaries and contemporary familiarity', () => {
  const entry = (id, name) => questions[id].entries.get(norm(name));
  for (const id of [0, 4, 141]) {
    for (const name of ['Roxy Dekker', 'Frenna', '3JS', 'Samuel Welten', 'Rowwen Hèze', 'John Tana'])
      assert.ok(entry(id, name), id + ' ' + name);
  }
  for (const name of ['Rock Werchter', 'Tomorrowland', 'Pukkelpop', 'Coachella', 'festival'])
    assert.equal(entry(89, name), undefined, name);
  for (const name of ['Rihanna', 'Taylor Swift', 'Kendrick Lamar']) {
    assert.equal(entry(0, name), undefined, name);
    assert.ok(entry(141, name), name);
  }
  for (const [id, known, rarer] of [
    [78, 'Netflix', 'TMF'], [78, 'Videoland', 'TMF'], [89, 'Pinkpop', 'ParkCity Live'],
    [89, 'Lowlands', 'Palooza'], [0, 'Bankzitters', 'De Kift'], [142, 'Wednesday', '19-2'],
  ]) assert.ok(entry(id, known).tier < entry(id, rarer).tier, known);
  for (const [id, name] of [
    [89, 'Cultura Nova'], [89, 'Bevrijdingsfestival Limburg'], [89, 'Mystic Garden'],
    [103, 'Station Heerlen'], [106, 'Schaesberg'], [135, 'Block Blast'],
    [92, 'Block Blast'], [132, 'Melkopschuimer'], [80, 'Friet zuurvlees'], [97, 'Trapsensor'],
    [94, 'Hitster'], [125, 'VV Schaesberg'], [127, 'Fatbike'], [77, 'Samsung Galaxy S24 Ultra'],
  ]) assert.ok(entry(id, name), name);
});

test('catalogue update preserves the daily tiers but practice uses new weights immediately', () => {
  for (const [date, mode, points] of [
    ['2026-12-31', 'daily', 10],
    ['2026-12-31', 'practice', 70],
    ['2027-01-01', 'daily', 70],
  ]) {
    const play = (old, body) => advance(old, body, date, 'seed', mode, 'test', 0);
    const { g } = play(null, { action: 'start' });
    g.ids[0] = 78;
    const { view } = play(g, { action: 'answer', turn: g.turn, answer: 'The Music Factory' });
    assert.equal(view.score, points);
    assert.equal(view.examples.find(x => x.name === 'TMF').points, points);
    const counts = { ['0-' + g.history[0].choice]: 1 };
    const info = report(g, counts, 1, 0, points, mode === 'daily' ? date : null);
    assert.equal(info.breakdown[0].rows[0].points, points);
  }
});

test('former and current dictionary IDs share one observed count without changing a saved score', () => {
  const dictionary = JSON.parse(require('node:zlib').brotliDecompressSync(
    require('node:fs').readFileSync(require.resolve('../backend/polderhop/lexicon.br'))));
  const old = dictionary.indexOf('Zwarte Cross Festival');
  const current = questions[89].entries.get('zwartecross').id;
  assert.ok(old >= 0 && old !== current);
  const g = { ids: [89], scoring: 2, history: [{ choice: old, points: 100 }], score: 100 };
  const { rows, correct, mine } = report(g, { ['0-' + old]: 1, ['0-' + current]: 3 }, 4).breakdown[0];
  assert.equal(rows.length, 1);
  assert.equal(correct, 4);
  assert.equal(mine, 4);
  assert.equal(g.score, 100);
});
