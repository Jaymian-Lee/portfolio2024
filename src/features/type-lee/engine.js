import { DEFAULT_SETTINGS, MODES, PASSAGES, THEMES, WORDS } from './content';

export const STORAGE_KEY = 'type-lee-v1';
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayKey = (date = new Date()) => dayFormat.format(date);
export function seededRandom(seed) {
  let value = [...String(seed)].reduce((hash, char) => Math.imul(31, hash) + char.charCodeAt(0) | 0, 0);
  return () => { value |= 0; value = value + 0x6D2B79F5 | 0; let t = Math.imul(value ^ (value >>> 15), 1 | value); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const bounded = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback;
export function validateSettings(input = {}) {
  const clean = { ...DEFAULT_SETTINGS };
  if (!input || typeof input !== 'object') return clean;
  Object.keys(clean).forEach(key => { if (typeof clean[key] === 'boolean' && typeof input[key] === 'boolean') clean[key] = input[key]; });
  const enums = { mode: MODES, language: ['nl', 'en'], dictionary: ['common', 'extended', 'code'], difficulty: ['normal', 'expert', 'master'], stopOnError: ['off', 'word', 'letter'], confidence: ['off', 'word', 'max'], modifier: ['off', 'capitals', 'reverse', 'binary', 'mixed'], theme: Object.keys(THEMES), font: ['mono', 'sans', 'serif'], caret: ['line', 'block', 'underline', 'outline'], timer: ['bar', 'text', 'off'], keyboard: ['off', 'next', 'react', 'static'], layout: ['qwerty', 'azerty', 'dvorak', 'colemak'], sound: ['off', 'click', 'pop', 'beep'], typedEffect: ['keep', 'fade', 'hide'], unit: ['wpm', 'cpm'], quoteLength: ['short', 'medium', 'long'] };
  Object.entries(enums).forEach(([key, values]) => { if (values.includes(input[key])) clean[key] = input[key]; });
  Object.entries({ time: [5, 600], wordCount: [1, 500], fontSize: [18, 44], pace: [0, 250], minWpm: [0, 250], minAccuracy: [0, 100], volume: [0, 100] }).forEach(([key, [min, max]]) => { if (input[key] !== undefined) clean[key] = Math.round(bounded(input[key], min, max, clean[key])); });
  if (typeof input.customText === 'string') clean.customText = input.customText.slice(0, 10000);
  return clean;
}

export function validResult(r) {
  return Boolean(r && typeof r.id === 'string' && typeof r.date === 'string' && Number.isFinite(Date.parse(r.date)) && typeof r.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.day) && MODES.includes(r.mode) && ['nl', 'en'].includes(r.language)
    && ['wpm', 'raw', 'accuracy', 'consistency', 'elapsed', 'wordTotal', 'xp', 'maxCombo', 'correct', 'incorrect', 'extra', 'missed'].every(key => Number.isFinite(r[key]) && r[key] >= 0)
    && r.accuracy <= 100 && r.consistency <= 100
    && Array.isArray(r.samples) && r.samples.every(s => s && ['second', 'wpm', 'raw', 'burst'].every(key => Number.isFinite(s[key]) && s[key] >= 0))
    && r.mistakes && typeof r.mistakes === 'object' && !Array.isArray(r.mistakes) && Object.values(r.mistakes).every(n => Number.isFinite(n) && n >= 0));
}

export function readProfile() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { settings: validateSettings(data.settings), results: Array.isArray(data.results) ? data.results.filter(validResult).slice(0, 500) : [], xp: Number.isFinite(data.xp) ? Math.max(0, data.xp) : 0 };
  } catch { return { settings: { ...DEFAULT_SETTINGS }, results: [], xp: 0 }; }
}

export function testConfig(settings) {
  if (settings.mode === 'daily') return { ...settings, time: 60, dictionary: 'common', punctuation: false, numbers: false, modifier: 'off', difficulty: 'normal', stopOnError: 'off', confidence: 'off', lazy: false, minWpm: 0, minAccuracy: 0 };
  if (settings.mode === 'survival') return { ...settings, time: 60, difficulty: 'normal' };
  return settings;
}

export function generateWords(settings, seed = Math.random(), practiceWords) {
  const s = testConfig(settings);
  const random = seededRandom(s.mode === 'daily' ? `type-lee-${dayKey()}-${s.language}` : seed);
  if (practiceWords?.length) return Array.from({ length: 25 }, (_, i) => practiceWords[i % practiceWords.length]);
  if (s.mode === 'custom') return s.customText.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (s.mode === 'quote') {
    const passages = PASSAGES[s.language];
    const index = Math.floor(random() * passages.length);
    const text = s.quoteLength === 'long' ? `${passages[index]} ${passages[(index + 1) % passages.length]} ${passages[(index + 2) % passages.length]}` : passages[index];
    return (s.quoteLength === 'short' ? text.split(/(?<=[.!?])\s/)[0] : text).split(' ');
  }
  if (s.mode === 'zen') return [];
  const dictionary = WORDS[s.language];
  const pool = s.dictionary === 'extended' ? [...dictionary.common, ...dictionary.extended] : dictionary[s.dictionary];
  const count = s.mode === 'words' ? s.wordCount : s.mode === 'race' ? 50 : 2400;
  let previous = '';
  return Array.from({ length: count }, (_, i) => {
    let word = pool[Math.floor(random() * pool.length)];
    if (word === previous) word = pool[(pool.indexOf(word) + 1) % pool.length];
    previous = word;
    if (s.numbers && random() < .17) word = String(Math.floor(random() * 999));
    if (s.punctuation && (i === 0 || random() < .1)) word = word[0].toUpperCase() + word.slice(1);
    if (s.punctuation && random() < .22) word += [',', '.', '!', '?', ':', ';'][Math.floor(random() * 6)];
    if (s.modifier === 'capitals') word = word.toUpperCase();
    if (s.modifier === 'reverse') word = [...word].reverse().join('');
    if (s.modifier === 'binary') word = Array.from({ length: 4 + Math.floor(random() * 5) }, () => Math.round(random())).join('');
    if (s.modifier === 'mixed') word = [...word].map(c => random() > .5 ? c.toUpperCase() : c).join('');
    return word;
  });
}

export const normalize = (text, lazy = false) => lazy ? text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae') : text;
export const equivalent = (actual, expected, lazy = false) => normalize(actual, lazy) === normalize(expected, lazy);
export const newRun = (words) => ({ words, entries: [], current: '', status: 'ready', startedAt: null, elapsed: 0, presses: 0, correctPresses: 0, errors: 0, combo: 0, maxCombo: 0, hearts: 3, samples: [], mistakes: {}, touchedError: false, failed: false, reason: '' });

// Entries are immutable between spaces. Keep their totals across keystrokes
// and timer ticks without retaining finished sessions or changing saved data.
const submitted = new WeakMap();
function submittedTotals(run, lazy, previous) {
  const cached = submitted.get(run.entries);
  if (cached?.words === run.words && cached.lazy === lazy) return cached;
  const prior = previous && submitted.get(previous.entries);
  const extend = prior && prior.words === previous.words && prior.lazy === lazy;
  let { correct, incorrect, extra, missed, correctWordChars, rawChars } = extend ? prior :
    { correct: 0, incorrect: 0, extra: 0, missed: 0, correctWordChars: 0, rawChars: 0 };
  for (let index = extend ? previous.entries.length : 0; index < run.entries.length; index++) {
    const entry = run.entries[index];
    const target = run.words[index] ?? entry;
    rawChars += entry.length + 1;
    if (equivalent(entry, target, lazy)) correctWordChars += target.length + 1;
    for (let i = 0; i < Math.max(entry.length, target.length); i++) {
      if (i >= entry.length) missed++;
      else if (i >= target.length) extra++;
      else if (equivalent(entry[i], target[i], lazy)) correct++;
      else incorrect++;
    }
    correct++; // submitted spaces
  }
  const totals = { words: run.words, lazy, correct, incorrect, extra, missed, correctWordChars, rawChars };
  submitted.set(run.entries, totals);
  return totals;
}

export function metrics(run, lazy = false) {
  const seconds = Math.max(.001, run.elapsed);
  let { correct, incorrect, extra, missed, correctWordChars, rawChars } = submittedTotals(run, lazy);
  const target = run.words[run.entries.length] ?? run.current;
  for (let i = 0; i < run.current.length; i++) {
    if (i >= target.length) extra++;
    else if (equivalent(run.current[i], target[i], lazy)) correct++;
    else incorrect++;
  }
  if (equivalent(run.current, target, lazy)) correctWordChars += run.current.length;
  else { for (let i = 0; i < Math.min(run.current.length, target.length) && equivalent(run.current[i], target[i], lazy); i++) correctWordChars++; }
  rawChars += run.current.length;
  const rates = run.samples.map(s => s.burst);
  const average = rates.reduce((a, b) => a + b, 0) / Math.max(1, rates.length);
  const deviation = Math.sqrt(rates.reduce((sum, n) => sum + (n - average) ** 2, 0) / Math.max(1, rates.length));
  return { wpm: correctWordChars / 5 * 60 / seconds, raw: rawChars / 5 * 60 / seconds, accuracy: run.presses ? run.correctPresses / run.presses * 100 : 100, consistency: average && rates.length > 1 ? Math.max(0, 100 * (1 - deviation / average)) : 100, correct, incorrect, extra, missed, wordTotal: run.entries.length + (run.current ? 1 : 0) };
}

function fail(run, reason) { return { ...run, status: 'finished', failed: true, reason }; }
export function typeCharacter(run, char, settings, now) {
  settings = testConfig(settings);
  if (run.status === 'finished') return run;
  let next = { ...run, status: 'running', startedAt: run.startedAt ?? now, elapsed: run.startedAt === null ? 0 : (now - run.startedAt) / 1000 };
  const zen = settings.mode === 'zen';
  const target = run.words[run.entries.length] || '';
  if (char === ' ') {
    if (!run.current && !settings.strictSpace) return run;
    const valid = zen || equivalent(run.current, target, settings.lazy);
    next.presses++; if (valid) next.correctPresses++; else next.errors++;
    if (!valid && settings.difficulty === 'master') return fail(next, 'master');
    if (!valid && settings.stopOnError !== 'off') return { ...next, touchedError: true, combo: 0 };
    if (!valid && settings.difficulty === 'expert') return fail(next, 'expert');
    const combo = valid && !run.touchedError ? run.combo + 1 : 0;
    const mistakes = { ...run.mistakes };
    if (!valid && target) mistakes[target] = (mistakes[target] || 0) + 1;
    next = { ...next, entries: [...run.entries, run.current], words: zen ? [...run.words, run.current] : run.words, current: '', combo, maxCombo: Math.max(run.maxCombo, combo), mistakes, touchedError: false, hearts: settings.mode === 'survival' && !valid ? run.hearts - 1 : run.hearts };
    submittedTotals(next, settings.lazy, run);
    if (next.hearts <= 0) return fail(next, 'hearts');
    if (!zen && next.entries.length >= next.words.length) return { ...next, status: 'finished' };
    return next;
  }
  const valid = zen || equivalent(char, target[run.current.length] || '', settings.lazy);
  next.presses++; if (valid) next.correctPresses++; else next.errors++;
  if (!valid) {
    next.touchedError = true; next.combo = 0;
    next.mistakes = { ...run.mistakes, [target]: (run.mistakes[target] || 0) + 1 };
    if (settings.difficulty === 'master') return fail({ ...next, current: run.current + char }, 'master');
    if (settings.stopOnError === 'letter') return next;
  }
  next.current = (run.current + char).slice(0, Math.max(80, target.length + 30));
  if (!zen && run.entries.length === run.words.length - 1 && (equivalent(next.current, target, settings.lazy) || (settings.quickEnd && next.current.length >= target.length))) {
    if (!equivalent(next.current, target, settings.lazy) && settings.difficulty === 'expert') return fail(next, 'expert');
    if (settings.stopOnError !== 'off' && !equivalent(next.current, target, settings.lazy)) return next;
    const combo = !next.touchedError && equivalent(next.current, target, settings.lazy) ? run.combo + 1 : 0;
    return { ...next, status: 'finished', combo, maxCombo: Math.max(next.maxCombo, combo) };
  }
  return next;
}

export function erase(run, settings, wholeWord = false) {
  settings = testConfig(settings);
  if (run.status === 'finished' || settings.confidence === 'max') return run;
  if (run.current) return { ...run, current: wholeWord ? '' : run.current.slice(0, -1) };
  if (!run.entries.length || settings.confidence === 'word') return run;
  const previous = run.entries[run.entries.length - 1];
  if (!settings.freedom && equivalent(previous, run.words[run.entries.length - 1], settings.lazy)) return run;
  return { ...run, entries: run.entries.slice(0, -1), current: wholeWord ? '' : previous, combo: 0, touchedError: true };
}

export const duration = s => ['time', 'daily', 'survival'].includes(s.mode) ? (s.mode === 'time' ? s.time : 60) : null;
export function tick(run, settings, now) {
  settings = testConfig(settings);
  if (run.status !== 'running') return run;
  const limit = duration(settings);
  const elapsed = Math.max(0, Math.min(limit || Infinity, (now - run.startedAt) / 1000));
  let next = { ...run, elapsed };
  if (Math.floor(elapsed) > (run.samples.at(-1)?.second || 0)) {
    const stat = metrics(next, settings.lazy);
    const previousChars = run.samples.at(-1)?.chars || 0;
    const chars = submittedTotals(run, settings.lazy).rawChars + run.current.length;
    next.samples = [...run.samples, { second: Math.floor(elapsed), wpm: stat.wpm, raw: stat.raw, burst: Math.max(0, chars - previousChars) * 12, errors: run.errors - (run.samples.at(-1)?.totalErrors || 0), totalErrors: run.errors, chars }];
    if (elapsed >= 5 && settings.minAccuracy > stat.accuracy) return fail(next, 'accuracy');
    if (elapsed >= 5 && settings.minWpm > stat.wpm) return fail(next, 'speed');
  }
  if (limit && elapsed >= limit) next.status = 'finished';
  return next;
}

export function resultFor(run, settings) {
  const config = testConfig(settings);
  const stat = metrics(run, config.lazy);
  const xp = run.failed ? 0 : Math.min(500, Math.round(stat.correct / 6 + stat.accuracy / 5 + run.maxCombo * 2));
  return { ...stat, id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, date: new Date().toISOString(), day: dayKey(), mode: config.mode, language: config.language, dictionary: config.dictionary, time: config.time, wordCount: config.wordCount, quoteLength: config.quoteLength, customSeed: config.mode === 'custom' ? [...config.customText].reduce((hash, c) => Math.imul(hash, 31) + c.charCodeAt(0) | 0, 0) : '', difficulty: config.difficulty, punctuation: config.punctuation, numbers: config.numbers, modifier: config.modifier, practice: Boolean(settings.practice), blind: config.blind, lazy: config.lazy, confidence: config.confidence, stopOnError: config.stopOnError, freedom: config.freedom, strictSpace: config.strictSpace, quickEnd: config.quickEnd, minWpm: config.minWpm, minAccuracy: config.minAccuracy, failed: run.failed, elapsed: run.elapsed, maxCombo: run.maxCombo, xp, won: config.mode === 'race' && stat.raw > (config.pace || 60) && stat.accuracy >= 95, samples: run.samples, mistakes: run.mistakes };
}

export const recordKey = r => [r.mode, r.language, r.dictionary, r.mode === 'time' ? r.time : r.mode === 'words' ? r.wordCount : r.mode === 'quote' ? r.quoteLength : r.mode === 'custom' ? r.customSeed : r.mode === 'daily' ? r.day : '', r.difficulty, r.punctuation, r.numbers, r.modifier, r.blind, r.lazy, r.confidence, r.stopOnError, r.freedom, r.strictSpace, r.quickEnd, r.minWpm, r.minAccuracy, r.practice].join(':');
export function streak(results, today = dayKey()) {
  const days = new Set(results.filter(r => !r.failed && r.wordTotal >= 1).map(r => r.day));
  let cursor = new Date(`${today}T12:00:00Z`), count = 0;
  if (!days.has(dayKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (days.has(dayKey(cursor))) { count++; cursor.setUTCDate(cursor.getUTCDate() - 1); }
  return count;
}
