'use strict';

// Run after CI=true npm run build, with Playwright and its Chromium installed
// in the test environment. Accept a checkout path to benchmark another build.
// The browser uses a fresh profile and no live APIs, accounts or third-party assets.
const { once } = require('node:events');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const checkout = process.argv.slice(2).find(arg => !arg.startsWith('--'));
const root = resolve(checkout || resolve(__dirname, '..'));
const { createServer } = require(resolve(root, 'deployment/server.cjs'));
const { questions, suggest } = require(resolve(root, 'backend/polderhop/game.js'));

function median(samples) {
  return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)];
}

function benchmarkSuggestions() {
  const cases = [];
  for (const q of questions.filter(q => q.byId.size >= 1000)) {
    const keys = [...q.entries.keys()];
    const queries = new Set(['abcdef', 'elephant', 'aaaaaaaa', 'qwerty', 'typo', 'xxxxxxxxxxx', '0o', 'abcd12345']);
    for (let i = 0; i < keys.length; i += Math.floor(keys.length / 14)) {
      const key = keys[i];
      const mid = Math.floor(key.length / 2);
      const left = key.slice(0, mid);
      queries.add(key);
      queries.add(left);
      queries.add(left + 'x' + key.slice(mid));
      queries.add(left + key.slice(mid + 1));
      queries.add(left + key.slice(mid, mid + 2).split('').reverse().join('') + key.slice(mid + 2));
      queries.add(left + 'at' + key.slice(mid + 2));
      queries.add('p' + key.slice(1, -1) + 'y');
    }
    for (const query of queries) cases.push([q, query]);
  }
  const run = () => {
    const start = performance.now();
    for (const [q, query] of cases) suggest(q, query);
    return performance.now() - start;
  };
  const first = run();
  console.log('Polderhop', cases.length, 'first pass including lazy indexes, ms', first.toFixed(1));
  console.log('Polderhop', cases.length, 'repeated lookups, median ms', median([run(), run(), run()]).toFixed(1));
}

function seedHistory(size) {
  const results = Array.from({ length: size }, (_, id) => ({
    id: String(id), day: '2026-12-01', date: '2026-12-01', mode: 'time', language: 'en',
    wpm: 40, raw: 45, accuracy: 90, consistency: 95, elapsed: 30, wordTotal: 20,
    xp: 50, maxCombo: 10, correct: 105, incorrect: 5, extra: 1, missed: 4, samples: [], mistakes: { test: 1 }
  }));
  localStorage.setItem('type-lee-v1', JSON.stringify({ results }));
}

async function benchmarkBrowser() {
  const { chromium } = require('playwright');
  const server = await createServer({
    build: resolve(root, 'build'),
    dispatch: (_, res) => res.status(200).json({ entries: [], messages: [], players: [] })
  });
  const browser = await chromium.launch();
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs', { urls: ['https://*'] });
    await cdp.send('Performance.enable');
    const scriptMs = async () => {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find(m => m.name === 'ScriptDuration').value * 1000;
    };

    await page.goto(base);
    await page.waitForSelector('.project-entry');
    await page.waitForLoadState('networkidle');
    const bytes = await page.evaluate(() => [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
      .filter(r => r.name.startsWith(location.origin)).reduce((sum, r) => sum + r.encodedBodySize, 0));
    console.log('Home, local bytes including document before scrolling', bytes);

    await page.goto(base + '/sp500-calculator');
    const chart = page.locator('.growth-chart');
    await chart.scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    const box = await chart.boundingBox();
    const sweeps = [];
    for (let i = 0; i < 3; i++) {
      const start = await scriptMs();
      for (let n = 0; n < 40; n++) {
        await page.mouse.move(box.x + box.width * (0.09 + 0.88 * n / 40), box.y + box.height / 2);
      }
      await page.waitForTimeout(100);
      sweeps.push(await scriptMs() - start);
    }
    console.log('Chart, 40 pointer moves, median JS ms', median(sweeps).toFixed(1));

    await page.goto(base + '/type-lee');
    const text = 'this is a speed test with some words now ';
    const timings = new Map([[0, []], [100, []], [500, []]]);
    for (let run = 0; run < 3; run++) {
      for (const [size, times] of timings) {
        await page.evaluate(seedHistory, size);
        await page.reload();
        await page.locator('.tl-input').focus();
        await page.keyboard.type('go ');
        await page.waitForTimeout(150);
        const start = await scriptMs();
        await page.keyboard.type(text);
        times.push(await scriptMs() - start);
        assert.equal(await page.locator('.tl-word.is-typed').count(), 10);
      }
    }
    for (const [size, times] of timings) {
      console.log('Type-Lee', size, 'results,', text.length, 'keys, median JS ms', median(times).toFixed(1));
    }
  } finally {
    await browser.close();
    server.close();
  }
}

benchmarkSuggestions();
if (!process.argv.includes('--suggestions-only')) {
  benchmarkBrowser().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
