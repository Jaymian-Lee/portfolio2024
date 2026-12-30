'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dayKey } = require('../backend/polderhop/game');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const src = readFileSync(join(__dirname, '../public/polderhop/seasons.js'));
const moduleReady = import('data:text/javascript;base64,' + src.toString('base64'));

test('The sky follows the same Amsterdam day as the server across DST and New Year', async () => {
  const { localDay } = await moduleReady;
  for (const [stamp, day] of [
    ['2026-12-31T22:59:59Z', '2026-12-31'],
    ['2026-12-31T23:00:00Z', '2027-01-01'],
    ['2027-03-28T01:00:00Z', '2027-03-28'],
    ['2027-05-31T22:00:00Z', '2027-06-01'],
    ['2027-10-31T01:00:00Z', '2027-10-31'],
  ]) {
    assert.equal(localDay(new Date(stamp)), day);
    assert.equal(localDay(new Date(stamp)), dayKey(Date.parse(stamp)));
  }
});

test('Four meteorological seasons, including leap day and their boundaries', async () => {
  const { scenery } = await moduleReady;
  for (const [date, season] of Object.entries({
    '02-29': 'winter',
    '03-01': 'lente',
    '05-31': 'lente',
    '06-01': 'zomer',
    '08-31': 'zomer',
    '09-01': 'herfst',
    '11-30': 'herfst',
    '12-01': 'winter',
  }))
    assert.equal(scenery('2028-' + date).season, season);
});

test('Dutch movable dates follow the year, including Sunday substitution and coincident holidays', async () => {
  const { scenery } = await moduleReady;
  for (const [day, event] of Object.entries({
    '2025-04-26': 'Koningsdag',
    '2025-04-27': 'Lente',
    '2026-04-27': 'Koningsdag',
    '2027-02-09': 'Carnaval',
    '2027-02-10': 'Winter',
    '2027-03-26': 'Goede Vrijdag',
    '2027-03-28': 'Pasen',
    '2027-03-29': 'Pasen',
    '2027-03-30': 'Lente',
    '2027-05-06': 'Hemelvaart',
    '2027-05-16': 'Pinksteren',
    '2027-05-17': 'Pinksteren',
    '2028-04-16': 'Pasen',
    '2028-05-25': 'Hemelvaart',
    '2028-06-05': 'Pinksteren',
    '2026-12-05': 'Pakjesavond',
    '2026-12-24': 'Kerstavond',
    '2026-12-26': 'Kerstmis',
    '2026-12-27': 'Winterlicht',
    '2026-12-30': 'Winterlicht',
    '2026-12-31': 'Oudejaarsavond',
    '2027-01-01': 'Nieuwjaarsdag',
    '2027-01-02': 'Winter',
  }))
    assert.equal(scenery(day).name, event, day);
  assert.deepEqual(scenery('2016-05-05').effects, ['freedom', 'kites']);
});

test('All calendar events resolve to the correct season and include both ends of each interval', async () => {
  const { calendar, scenery } = await moduleReady;
  for (let year = 2025; year <= 2050; year++) {
    const events = calendar(year);
    assert.equal(events.length, 18);
    for (const event of events)
      for (const day of [event.day, event.until]) {
        const current = scenery(day);
        assert.ok(current.effects.includes(event.effect), day);
        assert.equal(current.sky.length, 5);
        assert.equal(current.water.length, 4);
        assert.ok(current.line);
      }
  }
});

test('The daily theme label is informational on regular and special days', async () => {
  const { scenery } = await moduleReady;
  const source = readFileSync(join(__dirname, '../public/polderhop/almanac.js'));
  const { ribbon } = await import('data:text/javascript;base64,' + source.toString('base64'));
  for (const day of ['2026-07-12', '2026-12-30', '2026-12-31', '2027-01-01']) {
    const theme = scenery(day);
    const label = ribbon(theme);
    assert.ok(label.includes(theme.name));
    assert.doesNotMatch(label, /<(button|select|a)\b|data-action|tabindex|onclick/i);
  }
});
