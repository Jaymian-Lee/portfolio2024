import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const { groups } = await import(pathToFileURL(process.argv[2]));
const existing = JSON.parse(readFileSync('backend/polderhop/questions.json', 'utf8'));
const ids = groups.map(group => group.map(q => q.id));
if (new Set(ids.flat()).size !== ids.flat().length ||
    existing.some((group, i) => group.some((q, j) => ids[i]?.[j] !== q.id))) {
  throw Error('Keep existing question IDs and group positions when recompiling saved routes');
}
// Keep the autocomplete lexicon in a separate server-only binary, without question associations.
const words = new Set();
for (const q of groups.flat())
  for (const [k, v] of q.answers) {
    words.add(k);
    words.add(v.name);
  }
// The daily score counters store dictionary indexes. Appending keeps older
// choices attached to the right answer when new words are added mid-flight.
const path = 'backend/polderhop/lexicon.br';
const dictionary = JSON.parse(brotliDecompressSync(readFileSync(path)));
for (const word of dictionary) words.delete(word);
for (const word of [...words].sort()) dictionary.push(word);
const idx = new Map(dictionary.map((name, i) => [name, i]));
const compiled = groups.map((g) =>
  g.map(({ id, title, sub, tag, answers, retired, previous }) => {
    const rows = [];
    const weights = new Map();
    for (const [key, { name, points }] of answers) {
      if (![5, 10, 15, 20, 25, 30].includes(points) || !key || !name || /[<>]/.test(name)) throw Error(title);
      if (weights.has(name) && weights.get(name) !== points) throw Error('Conflicting alias weights in ' + title);
      weights.set(name, points);
      rows.push([idx.get(name), points, idx.get(key)]);
    }
    const tiers = new Set(weights.values());
    if (!tiers.has(30) || (!retired && tiers.size !== 6)) throw Error('Missing rarity in ' + title);
    const question = { id, title, sub, tag, ...(retired ? { retired: true } : {}), rows };
    if (previous) {
      question.previous = { day: previous.day, weights: [...previous.weights].map(([name, weight]) => {
        if (!weights.has(name) || ![5, 10, 15, 20, 25, 30].includes(weight)) throw Error(title);
        return [idx.get(name), weight];
      }) };
    }
    return question;
  }),
);
writeFileSync(path, brotliCompressSync(Buffer.from(JSON.stringify(dictionary))));
writeFileSync('backend/polderhop/questions.json', JSON.stringify(compiled));
