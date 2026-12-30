const nspell = require('nspell');

const dictionaries = new Map();

// Share in-flight construction between guesses and validation, even on a cold start.
function loadDictionary(language) {
  const key = language === 'nl' ? 'nl' : 'en';
  if (!dictionaries.has(key)) {
    const source = key === 'nl' ? import('dictionary-nl') : import('dictionary-en');
    dictionaries.set(key, source.then(module => nspell(module.default || module)).catch(error => {
      dictionaries.delete(key);
      throw error;
    }));
  }
  return dictionaries.get(key);
}

module.exports = { loadDictionary };
