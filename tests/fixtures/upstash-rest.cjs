'use strict';

const { readFileSync, writeFileSync } = require('node:fs');

function fixture(file, { hashAsArray = false, wrappedPipeline = false } = {}) {
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; data = {}; }
  function command([op, key, ...args]) {
    const current = data[key] || {};
    const [arg, value] = args;
    let result;
    switch (op.toUpperCase()) {
      case 'HGET': return current[arg] ?? null;
      case 'HGETALL': return hashAsArray ? Object.entries(current).flat() : current;
      case 'HMGET': return args.map(field => current[field] ?? null);
      case 'HSET': data[key] = { ...current, [arg]: value }; result = 1; break;
      case 'ZADD': data[key] = { ...current, [value]: Number(arg) }; result = 1; break;
      case 'ZSCORE': return current[arg] == null ? null : String(current[arg]);
      case 'ZRANGE': return Object.entries(current).sort((a, b) => a[1] - b[1] ||
        Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0]))).flatMap(([member, score]) =>
          args[2]?.toUpperCase() === 'WITHSCORES' ? [member, String(score)] : [member]);
      case 'GET': return data[key] ?? null;
      case 'SET': data[key] = arg; result = 'OK'; break;
      case 'LPUSH': data[key] = [arg, ...(data[key] || [])]; result = data[key].length; break;
      case 'LRANGE': return (data[key] || []).slice(Number(arg), Number(value) + 1);
      case 'LTRIM': data[key] = (data[key] || []).slice(Number(arg), Number(value) + 1); result = 'OK'; break;
      default: throw new Error(`Unhandled synthetic Redis operation ${op}`);
    }
    writeFileSync(file, JSON.stringify(data));
    return result;
  }
  async function fetch(url, options) {
    if (options.headers.Authorization !== 'Bearer synthetic-token') throw new Error('Non-fixture credentials rejected');
    const body = options.body ? JSON.parse(options.body) : new URL(url).pathname.slice(1).split('/').map(decodeURIComponent);
    if (new URL(url).pathname === '/pipeline') {
      const result = body.map(entry => ({ result: command(entry) }));
      return Response.json(wrappedPipeline ? { result } : result);
    }
    return Response.json({ result: command(body) });
  }
  return { command, fetch };
}
module.exports = { fixture };
