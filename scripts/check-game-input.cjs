'use strict';
// Run with Playwright after a production build. Uses local game logic and a
// temporary practice session. No real accounts, scores or external requests.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { createServer } = require('../deployment/server.cjs');
const { advance, preview, questions, dayKey, norm } = require('../backend/polderhop/game');
const { loadDictionary } = require('../backend/wordlee/dictionary');
const { getDailyWord } = require('../backend/wordlee/game');
const guess = require('../backend/wordlee/guess');

async function run() {
  let game, checks = [], answers = 0, notices;
  const hints = [];
  let todayReads = 0, boardDelay = 0, holdStatus, releaseStatus;
  let delayedHint, releaseHint, delayedMove, releaseMove;
  const server = await createServer({
    dispatch: async (req, res) => {
      if (req.query.path === 'wordlee/guess') {
        checks.push(req.query.guess);
        if (req.query.guess === 'zzzzz') await new Promise(resolve => setTimeout(resolve, 180));
        return guess(req, res);
      }
      if (req.query.path !== 'polderhop') return res.status(200).json({ entries: [], players: [] });
      const now = Date.now(), input = req.body;
      let board;
      if (input.action === 'board' || input.board) {
        if (input.action === 'board' && !input.allTime && !input.yesterday && !input.week) {
          todayReads++;
          assert.ok(!input.compact);
          if (boardDelay) await new Promise(resolve => setTimeout(resolve, boardDelay));
        }
        const rows = Array.from({ length: 4 }, (_, i) => ({
          place: i + 1, name: i ? 'Gast ' + i : 'Testpiloot', score: 500 - i * 50,
          card: i ? undefined : { days: 2, best: 500, points: 900, streak: 2, stars: 2, equipped: { pilot: 'king' } },
          equipped: i ? { pilot: ['koos', 'captain', 'pirate', 'wizard'][i] } : undefined,
        }));
        board = { day: dayKey(now), rows, total: rows.length, limit: 20 };
        if (input.action === 'board') return res.status(200).json(board);
      }
      if (notices && input.action === 'seenPrizes') {
        notices = notices.filter(p => !input.ids.includes(p.id));
        return res.status(200).json({ ok: true });
      }
      if (notices && input.action === 'status') {
        if (holdStatus) await holdStatus;
        const { view } = advance(null, input, dayKey(now), 'test', 'daily', 'test', now);
        view.board = board;
        view.profile = { signedIn: true, name: 'Testpiloot' };
        view.progress = { canEarn: true, equipped: {}, coins: 73, prizes: notices };
        return res.status(200).json(view);
      }
      if (input.preview) {
        hints.push(input.answer);
        const reply = preview(game, input, now);
        if (delayedHint) await delayedHint;
        return res.status(200).json(reply);
      }
      if (input.action === 'answer') {
        answers++;
        if (delayedMove) await delayedMove;
      }
      if (input.action === 'start' && input.mode === 'practice') {
        game = advance(game, input, dayKey(now), 'test', input.mode, 'test', now).g;
        game.ids = [89, 78, 0, 142, 125, 120, 80];
        return res.status(200).json(advance(game, { action: 'status' }, dayKey(now), 'test', input.mode, 'test', now).view);
      }
      const { view, g } = advance(game, input, dayKey(now), 'test', input.mode, 'test', now);
      if (board) view.board = board;
      if (input.known != null && view.phase !== 'finish') {
        view.historyFrom = input.known;
        view.history = view.history.slice(input.known);
      }
      game = g;
      res.status(200).json(view);
    }
  });
  const browser = await chromium.launch();
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://**', route => route.abort());
    await Promise.all(['nl', 'en'].map(loadDictionary));
    const saver = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await saver.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    await saver.route('https://**', route => route.abort());
    await saver.goto(base + '/nl');
    await saver.waitForSelector('.fud-wordlee');
    await saver.waitForTimeout(650);
    assert.equal(await saver.locator('link[rel=prefetch],link[href*="DailyWordPage"]').count(), 0);
    await saver.click('.fud-wordlee');
    await saver.waitForSelector('.daily-grid');
    await saver.close();
    const gameRequests = [];
    page.on('request', request => {
      if (request.url().includes('/api/wordlee/')) gameRequests.push(request.url());
    });
    await page.goto(base + '/nl');
    await page.waitForFunction(() => Array.from(document.styleSheets)
      .some(sheet => sheet.href?.includes('DailyWordPage')));
    assert.deepEqual(gameRequests, []);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('daily-word:'))), false);
    console.log('Visible Word-Lee link loads without game data, data saver waits until click');
    await page.click('.fud-wordlee');
    await page.waitForSelector('.daily-grid');
    await page.keyboard.type('zzzzz');
    await page.keyboard.press('Backspace');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
    const day = await page.evaluate(() => Object.keys(localStorage).find(k => k.startsWith('daily-word:nl:')).slice(-10));
    const word = getDailyWord('nl', day) === 'water' ? 'plant' : 'water';
    const response = page.waitForResponse(r => r.url().includes('guess=' + word));
    await page.keyboard.type(word);
    await response;
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.tile:not(.empty)').count(), 0);
    const persisted = () => page.evaluate(day => JSON.parse(localStorage['daily-word:nl:' + day]).guesses, day);
    assert.deepEqual(await persisted(), []);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.tile:not(.empty)');
    assert.deepEqual(await persisted(), [word]);
    assert.equal(checks.filter(key => key === word).length, 1);
    await page.reload();
    await page.waitForSelector('.tile:not(.empty)');
    for (let i = 0; i < 5; i++) await page.locator('.key').filter({ hasText: /^z$/i }).first().click();
    await page.keyboard.press('Enter');
    await page.waitForSelector('.daily-row.invalid');
    assert.deepEqual(await persisted(), [word]);
    await page.setViewportSize({ width: 1366, height: 850 });
    await page.getByRole('button', { name: 'Toggle language' }).click();
    await page.waitForURL(base + '/word-lee');
    await page.waitForSelector('html[lang=en] .daily-grid');
    await page.waitForSelector('.daily-grid');
    assert.equal(await page.locator('.daily-grid').innerText().then(s => s.trim()), '');
    await page.keyboard.type('water');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.tile:not(.empty)');
    assert.deepEqual(await persisted(), [word]);
    console.log('Word-Lee keyboard, taps, edits, delayed lookup, single confirmation, reload and language passed');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/polderhop/');
    await page.click('[data-action=practice]');
    await page.waitForSelector('.ask input');
    const input = page.locator('.ask input');
    const hint = page.waitForResponse(r => r.url().endsWith('/api/polderhop') && r.request().postDataJSON()?.preview);
    await input.fill('zzzzzzzzzz');
    await hint;
    await page.waitForTimeout(40);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.ask.bad');
    assert.equal(answers, 0);
    const variants = ['PCL', 'The Music Factory', 'Zoë Livay', 'Wednesday', 'VV Schaesberg', 'spruitjes', 'citroen mayonase'];
    for (let i = 0; i < variants.length; i++) {
      await page.waitForSelector('.ask input');
      const q = questions[game.ids[i]];
      const expected = q.entries.get(norm(variants[i]));
      if (i === 1) {
        // A whole burst should produce one check, even on a later question.
        const before = hints.length;
        await input.pressSequentially(variants[i], { delay: 82 });
        await page.waitForSelector('#message.confirm');
        assert.deepEqual(hints.slice(before), [variants[i]]);
      } else if (i === 5) {
        delayedHint = new Promise(resolve => { releaseHint = resolve; });
        delayedMove = new Promise(resolve => { releaseMove = resolve; });
        const started = page.waitForRequest(r => r.url().endsWith('/api/polderhop') && r.postDataJSON()?.preview);
        await input.fill('spruit');
        await started;
        await input.fill(variants[i]);
      } else {
        await input.fill(variants[i]);
        await page.waitForSelector('#message.confirm');
      }
      if (!i) assert.equal(await page.textContent('#message'), 'Herkend als ParkCity Live');
      if (i === 6) assert.equal(await page.textContent('#message'), 'Herkend als Citroenmayonaise');
      assert.equal(await input.inputValue(), variants[i]);
      assert.equal(answers, i);
      const request = page.waitForRequest(r => r.url().endsWith('/api/polderhop') && r.postDataJSON()?.action === 'answer');
      await page.keyboard.press('Enter');
      assert.equal((await request).postDataJSON().known, i);
      if (i === 5) {
        assert.equal(await page.textContent('#message'), 'Antwoord versturen…');
        await page.keyboard.press('Enter');
        releaseHint();
        releaseMove();
      }
      await page.waitForSelector('.result');
      assert.equal(await page.locator('.steps i[data-tier]').count(), i + 1);
      assert.equal(answers, i + 1);
      assert.equal(game.history.at(-1).answer, expected.name);
      if (i < 6) await page.click('[data-action=next]');
    }
    assert.deepEqual(errors, []);
    console.log('Polderhop negative check and seven confirmed practice turns passed');
    notices = [
      { id: 'day-2027-01-03', period: 'day', date: '2027-01-03', score: 360, amount: 10, credit: 10 },
      { id: 'week-2026-12-28', period: 'week', date: '2026-12-28', score: 900, amount: 50, credit: 50 },
    ];
    const seen = page.waitForResponse(r => r.url().endsWith('/api/polderhop') && r.request().postDataJSON()?.action === 'seenPrizes');
    await page.reload();
    await page.waitForSelector('dialog[open] .prizes');
    assert.match(await page.textContent('.prizes'), /Dag- en weekwinnaar!/);
    assert.match(await page.textContent('.prizes'), /60 druppels/);
    await seen;
    assert.equal(notices.length, 0);
    await page.click('.prizes button');
    const boardResponse = () => page.waitForResponse(r => r.url().endsWith('/api/polderhop') && r.request().postDataJSON()?.action === 'board');
    const snapshot = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ph:today:top3')));
    assert.equal(snapshot.rows.length, 3);
    assert.ok(snapshot.rows.every(row => !('me' in row) && !('card' in row)));
    await page.setViewportSize({ width: 1280, height: 800 });
    const readsBeforeReload = todayReads;
    holdStatus = new Promise(resolve => { releaseStatus = resolve; });
    const warmBoard = page.waitForResponse(r => r.url().endsWith('/api/polderhop') && r.request().postDataJSON()?.board);
    await page.reload();
    await page.waitForSelector('.dock-list button');
    assert.equal(await page.locator('.dock-list button').count(), 3);
    await page.locator('.dock-link span:last-child').click();
    await page.waitForSelector('dialog[open] #rows');
    releaseStatus();
    await warmBoard;
    await page.waitForSelector('#rows .pilot-row');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.menu')?.textContent.includes('Testpiloot'));
    assert.equal(todayReads, readsBeforeReload);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForSelector('.stall');
    assert.equal(await page.locator('header #board, header [data-action=board]').count(), 0);
    assert.equal(await page.locator('[data-action=board]:visible').count(), 1);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.deepEqual(errors, []);
    console.log('Polderhop shared prize dialog and acknowledgement survived reload');
    const reads = todayReads;
    const openFromDock = () => page.evaluate(() => {
      const start = performance.now();
      document.querySelector('.dock-link').click();
      const rows = document.querySelectorAll('#rows .pilot-row').length;
      return { rows, ms: performance.now() - start };
    });
    const warm = await openFromDock();
    assert.equal(warm.rows, 4);
    assert.equal(await page.locator('#rows .pilot-row').count(), 4);
    const portraits = selector => page.locator(selector).evaluateAll(nodes => nodes.map(c => c.toDataURL()));
    const allPilots = await portraits('#rows .pilot-row canvas');
    assert.equal(new Set(allPilots).size, 4);
    await page.click('[data-period=alltime]');
    await page.locator('#rows .pilot-row').first().click();
    assert.equal(todayReads, reads);
    assert.match(await page.textContent('.public-pass'), /900 pt/);
    await page.click('[data-action=backBoard]');
    await page.waitForSelector('[data-period=alltime][aria-pressed=true]');
    await page.click('#close');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForSelector('.dock-list button');
    assert.equal(await page.locator('.dock-list button').count(), 3);
    assert.deepEqual(await portraits('.dock-list canvas'), allPilots.slice(0, 3));
    await page.focus('#help');
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('.stall:focus-visible').count());
    const outline = selector => page.locator(selector).evaluate(el => getComputedStyle(el).outlineStyle);
    assert.equal(await outline('.stall'), 'none');
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('.dock-link:focus-visible').count());
    assert.equal(await outline('.dock-link'), 'none');
    assert.equal(await outline('.score-dock'), 'none');
    await page.keyboard.press('Enter');
    await page.waitForSelector('dialog[open] #rows');
    await page.keyboard.press('Escape');
    assert.equal(await outline('.score-dock'), 'none');
    // Let the ten-second freshness window expire without slowing down CI.
    await page.evaluate(() => {
      const now = performance.now.bind(performance);
      performance.now = () => now() + 11000;
    });
    boardDelay = 800;
    const refreshed = boardResponse();
    const stale = await openFromDock();
    assert.equal(stale.rows, 4);
    await refreshed;
    assert.equal(todayReads, reads + 1);
    console.log('Board click to four DOM rows in ms (mobile, desktop during 800ms refresh)', warm.ms.toFixed(1), stale.ms.toFixed(1));
    await page.keyboard.press('Escape');
    await page.locator('.dock-list button').first().click();
    assert.match(await page.textContent('.public-pass'), /Testpiloot/);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 568, height: 320 });
    assert.equal(await page.locator('[data-action=board]:visible').count(), 1);
    await page.locator('.menu .compact-board').click();
    await page.waitForSelector('#rows .pilot-row');
    assert.deepEqual(errors, []);
    console.log('Polderhop top three, full board, public pilot card and return to all-time passed');
  } finally {
    releaseHint?.();
    releaseMove?.();
    await browser.close();
    server.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
