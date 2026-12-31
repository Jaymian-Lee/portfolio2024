import { DEFAULT_SETTINGS, WORDS } from './content';
import { dayKey, duration, equivalent, erase, generateWords, metrics, newRun, readProfile, recordKey, resultFor, STORAGE_KEY, streak, testConfig, tick, typeCharacter, validateSettings, validResult } from './engine';

const config = patch => ({ ...DEFAULT_SETTINGS, mode: 'words', ...patch });
const type = (text, run = newRun(['cat', 'dog']), settings = config(), now = 1000) => [...text].reduce((next, char, i) => typeCharacter(next, char, settings, now + i * 100), run);

test('long runs, corrections and accent handling agree with a fresh count', () => {
  const settings = config({ freedom: true, lazy: true, stopOnError: 'off' });
  const words = Array(80).fill('café');
  let run = type('cafe caf fooobar '.repeat(22), newRun(words), settings);
  for (const word of ['cafe ', 'cafè ', 'c ']) {
    run = type(word, erase(run, settings, true), settings, 50000);
    for (const lazy of [true, false]) {
      expect(metrics(run, lazy)).toEqual(metrics({ ...run, entries: run.entries.slice() }, lazy));
    }
  }
});

test('both languages have substantial original word sets without duplicate tokens', () => {
  for (const language of ['nl', 'en']) {
    expect(WORDS[language].common.length).toBeGreaterThan(250);
    expect(WORDS[language].extended.length).toBeGreaterThan(150);
    expect(WORDS[language].common.every(word => word && !/\s/.test(word))).toBe(true);
    expect(new Set(WORDS[language].common).size).toBe(WORDS[language].common.length);
  }
});

test('a fixed seed yields the same words and an immediate repeat is prevented', () => {
  const words = generateWords(config({ wordCount: 100 }), 'same');
  expect(words).toEqual(generateWords(config({ wordCount: 100 }), 'same'));
  expect(words).not.toEqual(generateWords(config({ wordCount: 100 }), 'different'));
  expect(words.every((word, i) => i === 0 || word !== words[i - 1])).toBe(true);
});

test('daily words and rules are fixed despite user modifiers', () => {
  const settings = config({ mode: 'daily', modifier: 'binary', punctuation: true, numbers: true, dictionary: 'code', difficulty: 'master', minWpm: 200, minAccuracy: 100, stopOnError: 'letter' });
  expect(generateWords(settings, 1)).toEqual(generateWords(config({ mode: 'daily' }), 999));
  const run = type('x ', newRun(['cat', 'dog']), settings);
  expect(run.status).toBe('running');
  expect(run.entries).toEqual(['x']);
  expect(testConfig(settings).dictionary).toBe('common');
});

test('custom text normalizes whitespace and preserves case, accents and symbols', () => {
  expect(generateWords(config({ mode: 'custom', customText: '  Hé,\n\twereld!  =  42  ' }))).toEqual(['Hé,', 'wereld!', '=', '42']);
  expect(generateWords(config({ mode: 'custom' }))).toEqual([]);
});

test('passage length and word count settings affect generated tests', () => {
  expect(generateWords(config({ wordCount: 10 }))).toHaveLength(10);
  expect(generateWords(config({ mode: 'race' }))).toHaveLength(50);
  expect(generateWords(config({ mode: 'quote', quoteLength: 'long' }), 'seed').length).toBeGreaterThan(generateWords(config({ mode: 'quote', quoteLength: 'short' }), 'seed').length);
  expect(generateWords(config({ mode: 'zen' }))).toEqual([]);
});

test('fun modifiers transform all generated words', () => {
  expect(generateWords(config({ modifier: 'binary' })).every(word => /^[01]+$/.test(word))).toBe(true);
  const normal = generateWords(config(), 'seed');
  expect(generateWords(config({ modifier: 'reverse' }), 'seed')).toEqual(normal.map(word => [...word].reverse().join('')));
  expect(generateWords(config({ modifier: 'capitals' })).every(word => word === word.toUpperCase())).toBe(true);
});

test('test starts on the first actual input, not an ignored space', () => {
  const run = newRun(['cat', 'dog']);
  expect(typeCharacter(run, ' ', config(), 1000)).toBe(run);
  const started = typeCharacter(run, 'c', config(), 5000);
  expect(started.startedAt).toBe(5000);
  expect(started.status).toBe('running');
});

test('last correct letter finishes a word test without a trailing space', () => {
  const run = type('cat dog');
  expect(run.status).toBe('finished');
  expect(run.failed).toBe(false);
  expect(run.entries).toEqual(['cat']);
  expect(run.current).toBe('dog');
  expect(run.maxCombo).toBe(2);
});

test('an incorrect final word requires a space unless quick end is enabled', () => {
  expect(type('cat dig').status).toBe('running');
  expect(type('cat dig ').status).toBe('finished');
  expect(type('cat dig', undefined, config({ quickEnd: true })).status).toBe('finished');
});

test('master fails on one incorrect character while expert permits corrections', () => {
  const master = type('x', undefined, config({ difficulty: 'master' }));
  expect(master.failed).toBe(true);
  expect(master.reason).toBe('master');
  const expert = type('x', undefined, config({ difficulty: 'expert' }));
  expect(expert.status).toBe('running');
  expect(typeCharacter(expert, ' ', config({ difficulty: 'expert' }), 2000).failed).toBe(true);
});

test('letter and word stopping keep correction possible and retain error counts', () => {
  const letter = type('x', undefined, config({ stopOnError: 'letter' }));
  expect(letter.current).toBe(''); expect(letter.errors).toBe(1); expect(letter.presses).toBe(1);
  const word = type('x ', undefined, config({ stopOnError: 'word' }));
  expect(word.current).toBe('x'); expect(word.entries).toHaveLength(0);
  const corrected = type('cat ', erase(word, config({ stopOnError: 'word' })), config({ stopOnError: 'word' }));
  expect(corrected.entries).toEqual(['cat']); expect(corrected.errors).toBeGreaterThan(0);
});

test('correcting a typo does not erase its accuracy cost or restore a clean combo', () => {
  let run = type('cxt');
  run = erase(erase(run, config()), config());
  run = type('at ', run);
  expect(run.entries).toEqual(['cat']);
  expect(metrics(run).accuracy).toBeLessThan(100);
  expect(run.combo).toBe(0);
  expect(run.mistakes.cat).toBe(1);
});

test('backspace policy distinguishes incorrect words, freedom and confidence', () => {
  const correct = type('cat ');
  expect(erase(correct, config())).toBe(correct);
  expect(erase(correct, config({ freedom: true })).current).toBe('cat');
  const wrong = type('cot ');
  expect(erase(wrong, config()).current).toBe('cot');
  expect(erase(wrong, config({ confidence: 'word' }))).toBe(wrong);
  const partial = type('ca');
  expect(erase(partial, config({ confidence: 'max' }))).toBe(partial);
  expect(erase(partial, config(), true).current).toBe('');
});

test('survival loses a life per submitted wrong word and fails at zero', () => {
  const settings = config({ mode: 'survival' });
  const run = type('x x x ', newRun(['cat', 'dog', 'fox', 'bird']), settings);
  expect(run.hearts).toBe(0); expect(run.failed).toBe(true); expect(run.reason).toBe('hearts');
});

test('survival is a one-minute game with normal difficulty', () => {
  const settings = config({ mode: 'survival', difficulty: 'master' });
  expect(type('x', undefined, settings).failed).toBe(false);
  expect(duration(settings)).toBe(60);
});

test('strict space counts an empty submission as a mistake', () => {
  const run = type(' ', undefined, config({ strictSpace: true }));
  expect(run.entries).toEqual(['']); expect(run.errors).toBe(1);
});

test('diacritics may be ignored without ignoring case', () => {
  expect(equivalent('cafe', 'café', true)).toBe(true);
  expect(equivalent('cafe', 'café')).toBe(false);
  expect(equivalent('Cafe', 'café', true)).toBe(false);
});

test('zen accepts original text and never auto-finishes', () => {
  const settings = config({ mode: 'zen' });
  const run = type('my own words ', newRun([]), settings);
  expect(run.status).toBe('running'); expect(run.errors).toBe(0);
  expect(run.words).toEqual(['my', 'own', 'words']);
});

test('net WPM excludes incorrect submitted words, raw WPM includes them', () => {
  const run = { ...type('cat dig '), elapsed: 60 };
  const score = metrics(run);
  expect(score.wpm).toBeCloseTo(.8);
  expect(score.raw).toBeCloseTo(1.6);
  expect(score.correct).toBe(7); expect(score.incorrect).toBe(1);
});

test('character breakdown distinguishes incorrect, extra and missed characters', () => {
  const run = { ...newRun(['cat', 'dog']), entries: ['c', 'doxx'], elapsed: 30 };
  const score = metrics(run);
  expect(score.missed).toBe(2); expect(score.extra).toBe(1); expect(score.incorrect).toBe(1);
});

test('clock uses elapsed monotonic time and caps timed results at the duration', () => {
  const settings = config({ mode: 'time', time: 15 });
  const run = type('cat ', newRun(['cat', 'dog']), settings);
  const expired = tick(run, settings, 99000);
  expect(expired.elapsed).toBe(15); expect(expired.status).toBe('finished');
  expect(tick(newRun(['cat']), settings, 99000).status).toBe('ready');
});

test('minimum speed and accuracy are enforced only after the grace period', () => {
  const settings = config({ mode: 'time', minWpm: 100 });
  const run = type('c', undefined, settings);
  expect(tick(run, settings, 4000).failed).toBe(false);
  expect(tick(run, settings, 7000).reason).toBe('speed');
  expect(tick(type('x'), config({ minAccuracy: 99 }), 7000).reason).toBe('accuracy');
});

test('completed tests are immutable under new input', () => {
  const finished = type('cat dog');
  expect(typeCharacter(finished, 'x', config(), 5000)).toBe(finished);
  expect(erase(finished, config())).toBe(finished);
});

test('personal records separate language, rules, duration, text lengths and practice', () => {
  const base = { ...DEFAULT_SETTINGS, mode: 'time' };
  for (const patch of [{ language: 'en' }, { time: 60 }, { difficulty: 'expert' }, { numbers: true }, { modifier: 'reverse' }, { practice: true }, { blind: true }, { confidence: 'max' }]) expect(recordKey(base)).not.toBe(recordKey({ ...base, ...patch }));
  expect(recordKey({ ...base, mode: 'quote', quoteLength: 'short' })).not.toBe(recordKey({ ...base, mode: 'quote', quoteLength: 'long' }));
  expect(recordKey({ ...base, mode: 'daily', day: '2026-11-10' })).not.toBe(recordKey({ ...base, mode: 'daily', day: '2026-11-11' }));
});

test('a race is won only if you beat its pace with at least 95% accuracy', () => {
  const run = { ...type('cat dog'), elapsed: 10 };
  expect(resultFor(run, config({ mode: 'race', pace: 5 })).won).toBe(true);
  expect(resultFor(run, config({ mode: 'race', pace: 100 })).won).toBe(false);
  expect(resultFor({ ...run, failed: true }, config()).xp).toBe(0);
});

test('invalid settings and corrupt storage recover to safe defaults', () => {
  expect(validateSettings({ theme: 'nope', time: -20, fontSize: 999, mode: 'unknown' })).toMatchObject({ theme: 'lab', time: 5, fontSize: 44, mode: 'time' });
  expect(validateSettings(null)).toEqual(DEFAULT_SETTINGS);
  localStorage.setItem(STORAGE_KEY, '{broken');
  expect(readProfile().results).toEqual([]);
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: { language: 'en' }, results: [null, {}, resultFor({ ...type('cat dog'), elapsed: 10 }, config())], xp: -50 }));
  expect(readProfile()).toMatchObject({ settings: { language: 'en' }, xp: 0 });
  expect(readProfile().results).toHaveLength(1);
  localStorage.removeItem(STORAGE_KEY);
});

test('saved results and backup results reject malformed dates, numbers, charts and mistakes', () => {
  const result = resultFor({ ...type('cat dog'), elapsed: 10 }, config());
  expect(validResult(result)).toBe(true);
  for (const patch of [{ date: 'bad-date' }, { wpm: Infinity }, { accuracy: 101 }, { samples: {} }, { samples: [null] }, { mistakes: ['bad'] }, { language: 'unknown' }]) expect(validResult({ ...result, ...patch })).toBe(false);
});

test('daily keys follow Amsterdam midnight rather than UTC midnight', () => {
  expect(dayKey(new Date('2026-11-10T23:30:00Z'))).toBe('2026-11-11');
  expect(dayKey(new Date('2026-07-10T22:30:00Z'))).toBe('2026-07-11');
});

test('streak counts consecutive local days and permits yesterday as the latest practice', () => {
  const today = dayKey(), yesterday = new Date(`${today}T12:00:00Z`), older = new Date(`${today}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1); older.setUTCDate(older.getUTCDate() - 2);
  expect(streak([{ day: today, wordTotal: 10 }, { day: dayKey(yesterday), wordTotal: 10 }])).toBe(2);
  expect(streak([{ day: dayKey(yesterday), wordTotal: 10 }, { day: dayKey(older), wordTotal: 10 }])).toBe(2);
  expect(streak([{ day: dayKey(older), wordTotal: 10 }])).toBe(0);
});

test('a saved streak expires when the Amsterdam day changes without a new result', () => {
  const scores = [{ day: '2026-03-28', wordTotal: 10 }, { day: '2026-03-29', wordTotal: 10 }];
  expect(streak(scores, dayKey(new Date('2026-03-30T21:59:59Z')))).toBe(2);
  expect(streak(scores, dayKey(new Date('2026-03-30T22:00:00Z')))).toBe(0);
});
