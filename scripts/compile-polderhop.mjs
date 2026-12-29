import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const { groups } = await import(pathToFileURL(process.argv[2]));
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
dictionary.push(...[...words].sort());
const idx = new Map(dictionary.map((name, i) => [name, i]));
const compiled = groups.map((g) =>
  g.map(({ id, title, sub, tag, answers, retired }) => {
    const digests = {};
    for (const [key, { name, points }] of answers) {
      if (![5, 10, 15, 20, 25, 30].includes(points) || !key || !name || /[<>]/.test(name)) throw Error(title);
      const digest = createHash('sha256')
        .update(id + ':' + key)
        .digest('base64url');
      digests[digest] = [idx.get(name), points, idx.get(key)];
    }
    if (!Object.values(digests).some((a) => a[1] === 30)) throw Error(title);
    return { id, title, sub, tag, ...(retired ? { retired: true } : {}), digests };
  }),
);
writeFileSync('backend/polderhop/lexicon.br', brotliCompressSync(Buffer.from(JSON.stringify(dictionary))));
writeFileSync('backend/polderhop/questions.json', JSON.stringify(compiled));
