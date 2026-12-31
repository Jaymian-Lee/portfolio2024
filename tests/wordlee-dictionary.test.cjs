'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadDictionary } = require('../backend/wordlee/dictionary');
const pool = require('../backend/wordlee/dailyWords');

for (const language of ['nl', 'en']) {
  test('Word-Lee accepts every scheduled answer in ' + language, async () => {
    const dictionary = await loadDictionary(language);
    for (const answer of pool[language]) {
      assert.match(answer, /^[a-z]{5}$/);
      assert.equal(dictionary.correct(answer), true, answer);
    }
    assert.equal(dictionary.correct('zzzzz'), false);
  });
}
