'use strict';

const http = require('node:http');
const { stat, realpath, readFile } = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');
const querystring = require('node:querystring');

const limit = 4_500_000;
const cacheControl = 'public, max-age=0, must-revalidate';
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.map': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
  '.pdf': 'application/pdf', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json'
};

function json(res, body) {
  const bytes = Buffer.from(JSON.stringify(body));
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', bytes.length);
  res.end(bytes);
}

function parseBody(raw, contentType) {
  const type = (contentType || 'text/plain').split(';', 1)[0].trim().toLowerCase();
  if (type === 'application/json') return raw.length ? JSON.parse(raw.toString()) : {};
  if (type === 'text/plain') return raw.toString();
  if (type === 'application/x-www-form-urlencoded') return querystring.parse(raw.toString());
  if (type === 'application/octet-stream') return raw;
  return undefined;
}

async function bufferRequest(req) {
  const chunks = [];
  let length = 0;
  if (Number(req.headers['content-length']) > limit) return null;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

function getRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? false : { start, end };
}

async function getFile(root, rel) {
  try {
    const file = await realpath(path.join(root, rel));
    if (!file.startsWith(root + path.sep)) return null;
    const info = await stat(file);
    return info.isFile() ? { file, info } : null;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) return null;
    throw error;
  }
}

function sendFile(req, res, entry, status) {
  const { file, info } = entry;
  const tag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  res.statusCode = status;
  res.setHeader('Content-Type', mime[entry.originalType || path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('ETag', tag);
  res.setHeader('Last-Modified', info.mtime.toUTCString());
  res.setHeader('Accept-Ranges', 'bytes');
  const noneMatch = req.headers['if-none-match'];
  if (status === 200 && (noneMatch ? noneMatch.split(/\s*,\s*/).some(v => v === tag || v === '*') :
    Math.floor(info.mtimeMs / 1000) * 1000 <= Date.parse(req.headers['if-modified-since'] || ''))) {
    res.statusCode = 304;
    return res.end();
  }
  const ifRange = req.headers['if-range'];
  const range = status === 200 && (!ifRange || ifRange === info.mtime.toUTCString()) ?
    getRange(req.headers.range, info.size) : null;
  if (range === false) {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${info.size}`);
    return res.end();
  }
  if (range) {
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${info.size}`);
  }
  res.setHeader('Content-Length', range ? range.end - range.start + 1 : info.size);
  if (req.method === 'HEAD') return res.end();
  if (entry.bytes) return res.end(range ? entry.bytes.subarray(range.start, range.end + 1) : entry.bytes);
  const stream = createReadStream(file, range || {});
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

async function createServer({ build = path.resolve(__dirname, '../build'),
  dispatch = require('../api/index.js'), canonicalizeApex = true } = {}) {
  const root = await realpath(build);
  // A deployed container has a read-only build tree. Bound cached bytes and
  // entries, and never cache API responses or misses.
  const files = new Map();
  let budget = 16 * 1024 * 1024;
  async function asset(relative) {
    const key = path.normalize(relative);
    if (files.has(key)) return files.get(key);
    const entry = await getFile(root, key);
    if (entry && files.size < 2048) {
      files.set(key, entry);
      if (entry.info.size <= Math.min(256 * 1024, budget) && /\.(br|woff2|webp|svg|html)$/.test(key)) {
        budget -= entry.info.size;
        entry.bytes = await readFile(entry.file);
      }
    }
    return entry;
  }
  async function serve(req, res, entry) {
    const type = path.extname(entry.file).toLowerCase();
    const relative = path.relative(root, entry.file).split(path.sep).join('/');
    const hashed = /^(?:static\/(?:css|js)\/[\w.-]+\.[a-f0-9]{8}(?:\.chunk)?\.(?:js|css)|polderhop\/game-[a-f0-9]{16}\.(?:js|css))$/.test(relative);
    if (hashed) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (type === '.html' && entry.info.size > 0) {
      // Revalidate the document on reload. Back/forward and short repeat visits
      // can reuse a self-contained page, including its initial scripts.
      res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
    } else if (/^\.(?:webp|woff2|svg|png|jpg|ico)$/.test(type))
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    if (hashed || type === '.html' || relative === 'polderhop/pilot.js' || type === '.svg') {
      res.setHeader('Vary', 'Accept-Encoding');
      const br = (req.headers['accept-encoding'] || '').split(',').some(token =>
        /^br(?:\s*;\s*q=(?:1(?:\.0+)?|0?\.\d*[1-9]\d*))?$/i.test(token.trim()));
      if (br && !req.headers.range) {
        const encoded = await asset(relative + '.br');
        if (encoded) {
          res.setHeader('Content-Encoding', 'br');
          return sendFile(req, res, { ...encoded, originalType: type }, 200);
        }
      }
    }
    return sendFile(req, res, entry, 200);
  }
  const missing = await asset('404.html');
  if (!missing) throw new Error('Production build is missing generated 404.html');
  return http.createServer({ requestTimeout: 45_000 }, async (req, res) => {
    res.setHeader('Cache-Control', cacheControl);
    try {
      const [pathname, search] = req.url.split(/\?(.*)/s, 2);
      const querySuffix = search === undefined ? '' : `?${search}`;
      const host = (req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
      const gameHost = host === 'polderhop.jaymian-lee.nl';
      const portfolioHost = host === 'jaymian-lee.nl' || host === 'www.jaymian-lee.nl';
      const read = req.method === 'GET' || req.method === 'HEAD';
      if (read && (portfolioHost || gameHost)) {
        // Canonicalize playable documents only. The portfolio also uses the pilot and balloon assets.
        let route;
        try { route = decodeURIComponent(pathname).replace(/\/{2,}/g, '/'); } catch { /* use 404 */ }
        if (/^\/(?:nl\/)?polderhop(?:\/(?:index\.html)?)?$/i.test(route) ||
            (gameHost && route === '/index.html')) {
          res.statusCode = 308;
          res.setHeader('Location', (gameHost ? '/' : 'https://polderhop.jaymian-lee.nl/') + querySuffix);
          return res.end();
        }
        if (portfolioHost && /^\/polderhop\/(?:bronnen|privacy)\.html$/.test(route)) {
          res.statusCode = 308;
          res.setHeader('Location', 'https://polderhop.jaymian-lee.nl' + route + querySuffix);
          return res.end();
        }
      }
      if (canonicalizeApex && host === 'jaymian-lee.nl') {
        res.statusCode = 307;
        res.setHeader('Location', `https://www.jaymian-lee.nl${pathname.startsWith('/') ? pathname : '/'}${querySuffix}`);
        return res.end();
      }
      if (gameHost) {
        // Keep the game and its API on this origin, without serving unrelated portfolio APIs.
        if (read && (pathname === '/' || pathname === '/sitemap.xml')) {
          const entry = await asset(pathname === '/' ? 'polderhop/index.html' : 'polderhop/sitemap.xml');
          return entry ? await serve(req, res, entry) : sendFile(req, res, missing, 404);
        }
        if (['/lab', '/lab/', '/nl/lab', '/nl/lab/'].includes(pathname) && ['GET', 'HEAD'].includes(req.method)) {
          res.statusCode = 307;
          res.setHeader('Location', 'https://www.jaymian-lee.nl' + pathname + querySuffix);
          return res.end();
        }
        if (!pathname.startsWith('/polderhop/') && !['/api/polderhop', '/api/polderhop/account'].includes(pathname)) {
          if (pathname === '/robots.txt' && ['GET', 'HEAD'].includes(req.method)) {
            const body = 'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://polderhop.jaymian-lee.nl/sitemap.xml\n';
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            return res.end(req.method === 'HEAD' ? undefined : body);
          }
          res.statusCode = 404;
          if (pathname.startsWith('/api')) return json(res, {error:'API route not found'});
          res.setHeader('X-Robots-Tag', 'noindex');
          return sendFile(req, res, missing, 404);
        }
      }
      const legacy = /^\/(nl\/)?daily-word$/i.exec(pathname);
      if (legacy) {
        res.statusCode = 308;
        res.setHeader('Location', `/${legacy[1] ? 'nl/' : ''}word-lee${querySuffix}`);
        return res.end();
      }
      if (/^\/api(?:\/|$)/.test(pathname)) {
        res.status = status => { res.statusCode = status; return res; };
        res.json = body => json(res, body);
        req.query = querystring.parse(search || '', '&', '=', { maxKeys: 0 });
        const capture = pathname.slice('/api/'.length);
        if (capture) {
          try { req.query.path = decodeURIComponent(capture); }
          catch { req.query.path = capture; }
        }
        // Response from untouched handlers, with Vercel-style lazy body errors.
        const raw = await bufferRequest(req);
        if (raw === null) {
          req.resume();
          res.setHeader('Connection', 'close');
          return res.status(413).json({ error: 'Request body too large' });
        }
        let parsed = false, body;
        Object.defineProperty(req, 'body', { get() {
          if (!parsed) { body = parseBody(raw, req.headers['content-type']); parsed = true; }
          return body;
        } });
        await dispatch(req, res);
        return;
      }
      let relative = '';
      try { relative = decodeURIComponent(pathname).slice(1); } catch { /* use 404 */ }
      if (pathname === '/' || (relative && !relative.includes('\\') && !relative.includes('\0') &&
          !relative.split('/').some(part => part.startsWith('.')))) {
        const exact = relative && !relative.endsWith('/') ? await asset(relative) : null;
        const entry = exact || await asset(path.join(relative, 'index.html'));
        if (entry && read) return await serve(req, res, entry);
      }
      return sendFile(req, res, missing, 404);
    } catch (error) {
      // Avoid exposing runtime errors or logged provider secrets to visitors.
      if (res.headersSent) return res.destroy();
      res.statusCode = 500;
      return json(res, { error: 'Internal Server Error' });
    }
  });
}

module.exports = { createServer };

if (require.main === module) {
  // Pay the synchronous dictionary and question indexing cost during container
  // startup, before the health check can route the first player here.
  const { loadDictionary } = require('../backend/wordlee/dictionary');
  require('../backend/polderhop/game').warmQuestions();
  Promise.all([loadDictionary('nl'), loadDictionary('en'), createServer()])
    .then(([, , server]) => server.listen(Number(process.env.PORT || 3000), '0.0.0.0'))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
