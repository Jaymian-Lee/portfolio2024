const { existsSync, readFileSync } = require('node:fs');
const dailyWords = require('./dailyWords');

const dictionaries = new Map();
const file = __dirname + '/wordlee.json';
if (existsSync(file)) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (const language of ['nl', 'en']) {
    const words = new Set(data[language]);
    if (!words.size) throw Error('Missing compiled Word-Lee dictionary');
    for (const word of dailyWords[language]) words.add(word);
    dictionaries.set(language, Promise.resolve({ correct: word => words.has(word) }));
  }
}

// Share in-flight construction between guesses and validation, even on a cold start.
function loadDictionary(language) {
  const key = language === 'nl' ? 'nl' : 'en';
  if (!dictionaries.has(key)) {
    const source = key === 'nl' ? import('dictionary-nl') : import('dictionary-en');
    dictionaries.set(key, source.then(module => {
      const dictionary = require('nspell')(module.default || module);
      // The curated answer pool must be playable even if nspell omits a word.
      const answers = new Set(dailyWords[key]);
      return { correct: word => answers.has(word) || dictionary.correct(word) };
    }).catch(error => {
      dictionaries.delete(key);
      throw error;
    }));
  }
  return dictionaries.get(key);
}

module.exports = { loadDictionary };
