'use strict';

// Build once in the dependencies layer, outside the public directory. Ask
// nspell itself for every possible normalized guess, including compounds and
// Dutch ij conversions. Reading dictionary entries alone misses valid forms.
const { writeFileSync } = require('node:fs');
const nspell = require('nspell');

async function compile(language) {
  const source = await import('dictionary-' + language);
  const dictionary = nspell(source.default || source);
  const words = [];
  const alphabet = 'abcdefghijklmnopqrstuvwxyz';
  for (const a of alphabet) for (const b of alphabet) for (const c of alphabet) {
    const prefix = a + b + c;
    for (const d of alphabet) for (const e of alphabet) {
      const word = prefix + d + e;
      if (dictionary.correct(word)) words.push(word);
    }
  }
  if (!words.length) throw Error('Empty Word-Lee dictionary');
  console.log('Word-Lee', language, words.length, 'valid guesses');
  return words;
}

async function main() {
  const output = process.argv[2];
  if (!output) throw Error('Specify a private output file');
  const data = { nl: await compile('nl'), en: await compile('en') };
  writeFileSync(output, JSON.stringify(data), { flag: 'wx' });
}
main().catch(error => { console.error(error); process.exitCode = 1; });
