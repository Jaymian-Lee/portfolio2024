'use strict';

// Fetch each day's scores once, then look up only the dates each player played.
// The same read path serves the production adapter and the local Express server.
async function readRankings(dates, language, pipeline, rank) {
  const scores = await pipeline(dates.map(date => ['ZRANGE', 'wordlee:lb:' + date + ':' + language, '0', '-1', 'WITHSCORES']));
  const players = new Map();
  const names = [];
  const rows = dates.map((dateKey, index) => {
    const pairs = scores[index] || [];
    const entries = [];
    for (let i = 0; i < pairs.length; i += 2) {
      const member = String(pairs[i]);
      const entry = { member, dateKey, score: Number(pairs[i + 1]) };
      entries.push(entry);
      if (!players.has(member)) players.set(member, []);
      players.get(member).push(entry);
    }
    if (entries.length) names.push({ dateKey, entries });
    return { dateKey, entries };
  });

  if (names.length) {
    const values = await pipeline(names.map(({ dateKey, entries }) =>
      ['HMGET', 'wordlee:names:' + dateKey + ':' + language, ...entries.map(entry => entry.member)]));
    names.forEach(({ entries }, i) => entries.forEach((entry, j) => {
      entry.name = values[i]?.[j] || entry.member;
    }));
  }

  // Bound the amount of history (including replay data) in any one response.
  const groups = [...players.values()];
  for (let start = 0; start < groups.length; start += 64) {
    const batch = groups.slice(start, start + 64);
    const commands = batch.map(entries =>
      ['HMGET', 'wordlee:user:' + language + ':' + entries[0].member, ...entries.map(entry => entry.dateKey)]);
    const histories = await pipeline(commands).catch(() =>
      // Preserve the per-player fallback when a single history key is unavailable.
      Promise.all(commands.map(command => pipeline([command]).then(([history]) => history).catch(() => null))));
    batch.forEach((entries, i) => entries.forEach((entry, j) => {
      const raw = histories[i]?.[j];
      if (!raw) return;
      try { entry.result = JSON.parse(raw)?.result; } catch { /* Legacy score without a replay. */ }
    }));
  }

  return rows.map(({ dateKey, entries }) => ({ dateKey, entries: rank(entries) }));
}

module.exports = { readRankings };
