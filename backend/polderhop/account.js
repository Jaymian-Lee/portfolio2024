'use strict';

const { createHash, randomBytes } = require('node:crypto');
const kv = require('../kv');
const names = require('./names');
const GOOGLE_ID = '1019860710898-6883m2t8e61mf29pc6co5goqktbeotd9.apps.googleusercontent.com';
const CHALLENGE = 'ph_google', LINK = 'ph_google_link';
const googleKey = (kind, token) => 'polderhop:google:' + kind + ':' + digest(token);
const random = () => randomBytes(32).toString('hex');
const YEAR = 365 * 86400;
const ACCESS = 'ph_access', REFRESH = 'ph_refresh';
const tokenPattern = /^[A-Za-z0-9._~+\/-]{8,4096}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usernamePattern = /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,16}[\p{L}\p{N}]$/u;
const digest = value => createHash('sha256').update(value).digest('hex');
const enabled = () => Boolean(process.env.POLDERHOP_AUTH_URL);

function cookies(req) {
  const values = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    const value = rest.join('=');
    if ([ACCESS, REFRESH, CHALLENGE, LINK].includes(key) && tokenPattern.test(value)) values[key] = value;
  }
  return values;
}
function hasSession(req) {
  const c = cookies(req);
  return Boolean(c[REFRESH] || c[ACCESS]);
}
function appendCookie(res, name, value, age) {
  const old = res.getHeader('Set-Cookie');
  const cookie = name + '=' + value + '; Path=/api/polderhop; HttpOnly; SameSite=Strict; Max-Age=' + age +
    (process.env.NODE_ENV === 'production' ? '; Secure' : '');
  res.setHeader('Set-Cookie', [...(old ? [].concat(old) : []), cookie]);
}
function clearSession(res) {
  appendCookie(res, ACCESS, '', 0);
  appendCookie(res, REFRESH, '', 0);
  appendCookie(res, CHALLENGE, '', 0);
  appendCookie(res, LINK, '', 0);
  appendCookie(res, 'ph', '', 0);
  appendCookie(res, 'ph_session', '', 0);
}
function setSession(res, data) {
  if (!tokenPattern.test(data?.access_token || '') || !tokenPattern.test(data?.refresh_token || '')) throw Error('session');
  appendCookie(res, ACCESS, data.access_token, Math.min(3600, Math.max(1, Number(data.expires_in) || 3600)));
  appendCookie(res, REFRESH, data.refresh_token, YEAR);
}
function profile(u) {
  if (!uuidPattern.test(u?.id || '') || typeof u?.email !== 'string') return null;
  const name = u.user_metadata?.username;
  return { id: u.id, username: typeof name === 'string' && usernamePattern.test(name) ? name : null, email: u.email };
}
async function verifiedProfile(u) {
  const p = profile(u);
  if (!p) return null;
  p.username = await names.chosen(p.id);
  return p;
}
function publicProfile(u) {
  return u ? { username: u.username, email: u.email } : null;
}
async function auth(path, body, access, method = body === undefined ? 'GET' : 'POST') {
  const url = process.env.POLDERHOP_AUTH_URL;
  if (!url) throw Error('not configured');
  const r = await fetch(url.replace(/\/$/, '') + path, {
    method,
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(access ? { Authorization: 'Bearer ' + access } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(4500), redirect: 'error',
  });
  const result = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data: result };
}
// Share only pending GoTrue requests for the same credential. A typing hint
// and Enter may overlap, but a completed verification is never cached.
const verifications = new Map();
const refreshes = new Map();
function pending(requests, token, send) {
  const key = digest(token);
  if (!requests.has(key)) {
    requests.set(key, send().finally(() => requests.delete(key)));
  }
  return requests.get(key);
}
async function resolveSession(req, res, hintOnly = false) {
  // A hint needs a verified identity, never the displayed name. Still check
  // with GoTrue on every request, including revocation and expiry.
  const readProfile = hintOnly ? profile : verifiedProfile;
  const c = cookies(req);
  if (!hasSession(req)) return null;
  if (c[ACCESS]) {
    const result = await pending(verifications, c[ACCESS], () => auth('/user', undefined, c[ACCESS]));
    if (result.ok) {
      const u = await readProfile(result.data);
      if (!u) throw Error('identity');
      return { user: u, access: c[ACCESS] };
    }
    if (![401, 403].includes(result.status)) throw Error('auth unavailable');
  }
  if (c[REFRESH]) {
    const result = await pending(refreshes, c[REFRESH], () =>
      auth('/token?grant_type=refresh_token', { refresh_token: c[REFRESH] }));
    if (result.ok) {
      const u = await readProfile(result.data.user);
      if (!u) throw Error('identity');
      setSession(res, result.data);
      return { user: u, access: result.data.access_token };
    }
    if (![400, 401, 403].includes(result.status)) throw Error('auth unavailable');
  }
  clearSession(res);
  return null;
}
function sameOrigin(req) {
  const type = String(req.headers['content-type'] || '');
  const origin = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  return req.method === 'POST' && req.headers['x-polderhop'] === '1' &&
    type.split(';')[0].trim().toLowerCase() === 'application/json' &&
    !['cross-site', 'same-site'].includes(site) &&
    (!origin || origin === 'https://' + req.headers.host ||
      (process.env.NODE_ENV !== 'production' && origin === 'http://' + req.headers.host));
}
const hits = new Map();
const windowMs = 10 * 60 * 1000;
function limit(key, maximum) {
  const now = Date.now();
  if (hits.size > 20000) for (const [k,v] of hits) if (v.until <= now) hits.delete(k);
  if (hits.size > 22000 && !hits.has(key)) return false;
  let row = hits.get(key);
  if (!row || row.until <= now) row = { count: 0, until: now + windowMs };
  row.count++;
  hits.set(key, row);
  return row.count <= maximum;
}
async function google(req, res, body) {
  const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
  if (!limit('google:' + digest(String(ip)), 120))
    return res.status(429).json({error:'Even rustig aan. Probeer het later opnieuw.'});
  if (body.action === 'googleStart') {
    const nonce = random();
    await kv.kvCommand(['SET', googleKey('nonce', nonce), '1', 'EX', 600]);
    appendCookie(res, CHALLENGE, nonce, 600);
    return res.status(200).json({ clientId: GOOGLE_ID, nonce: digest(nonce) });
  }
  const nonce = cookies(req)[CHALLENGE];
  const token = body.credential;
  if (!nonce || typeof token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ||
      !(await kv.kvCommand(['GETDEL',googleKey('nonce', nonce)])))
    return res.status(400).json({error:'Je Google-aanmelding is verlopen. Kies je account opnieuw.'});
  appendCookie(res, CHALLENGE, '', 0);
  // Only Supabase validates the ID token, its audience and its binding to this browser.
  const result = await auth('/token?grant_type=id_token',{provider:'google', id_token:token, nonce});
  if (!result.ok) return res.status(result.status >= 500 ? 503 : 400).json({
    error: 'Inloggen met Google lukt nu niet. Probeer opnieuw of gebruik je e-mailadres.'
  });
  const u = profile(result.data.user);
  const identities = result.data.user?.identities;
  if (!u || !identities?.some(i => i.provider === 'google')) throw Error('identity');
  // Password registration is auto-confirmed. Require proof of both logins before
  // handing out a game session for an existing password account.
  if ((u.username || identities.some(i => i.provider === 'email')) &&
      !(await kv.kvCommand(['GET',googleKey('linked',u.id)]))) {
    await auth('/logout?scope=local', {}, result.data.access_token);
    const proof = random();
    await kv.kvCommand(['SET',googleKey('proof',proof),digest(u.id),'EX',300]);
    appendCookie(res, LINK, proof, 300);
    return res.status(200).json({ confirmPassword: true, email:u.email });
  }
  setSession(res, result.data);
  appendCookie(res, 'ph_session', '', 0);
  return res.status(200).json({user:publicProfile(await verifiedProfile(result.data.user))});
}

async function account(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!sameOrigin(req)) return res.status(403).json({ error: 'origin' });
  if (!enabled()) return res.status(503).json({ error: 'Accounts zijn tijdelijk niet beschikbaar.' });
  let body;
  try { body = req.body; } catch { return res.status(400).json({ error: 'Ongeldige invoer.' }); }
  if (!body || JSON.stringify(body).length > (body.action === 'google' ? 8192 : 1600) ||
      !['status','register','login','logout','googleStart','google','googleLink','pilotName'].includes(body.action))
    return res.status(400).json({ error: 'Ongeldige invoer.' });
  try {
    if (body.action === 'googleStart' || body.action === 'google') return await google(req,res,body);
    if (body.action === 'pilotName') {
      const session = await resolveSession(req,res);
      if (!session) return res.status(403).json({error:'Log opnieuw in.'});
      if (session.user.username) return res.status(409).json({error:'Je hebt al een spelersnaam. Vernieuw de pagina.'});
      const name = names.nameInput(body.username);
      if (!names.allowed(name)) return res.status(400).json({error:'Kies 2–18 tekens. Begin en eindig met een letter of cijfer, zonder gastnummer.'});
      if (!await names.claim(session.user.id,name)) return res.status(409).json({error:names.unavailable});
      return res.status(200).json({ok:true});
    }
    if (body.action === 'status') {
      const existing = await resolveSession(req, res);
      if (!existing && !hasSession(req)) {
        const health = await auth('/health');
        if (!health.ok) throw Error('auth unavailable');
      }
      return res.status(200).json({ user: publicProfile(existing?.user) });
    }
    if (body.action === 'logout') {
      const existing = await resolveSession(req, res);
      if (existing) {
        const r = await auth('/logout?scope=local', {}, existing.access);
        if (!r.ok && r.status !== 401) throw Error('logout');
      }
      clearSession(res);
      return res.status(200).json({ user: null });
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const username = names.nameInput(body.username);
    const registering = body.action === 'register';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || Buffer.byteLength(password, 'utf8') > 72 ||
        password.length < (registering ? 10 : 1) || (registering && !names.allowed(username)))
      return res.status(400).json({ error: registering ? 'Kies een gebruikersnaam van 2–18 tekens, een geldig e-mailadres en een wachtwoord van minimaal 10 tekens.' : 'Vul je e-mailadres en wachtwoord in.' });
    const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
    if (!limit('ip:' + digest(String(ip)), 35) || !limit('email:' + digest(email), 12))
      return res.status(429).json({ error: 'Even rustig aan. Probeer het over tien minuten.' });
    const reservation = registering ? await names.reserve(username) : null;
    if (registering && !reservation) return res.status(409).json({error:names.unavailable});
    const result = registering
      ? await auth('/signup', { email, password, data: { username } })
      : await auth('/token?grant_type=password', { email, password });
    if (!result.ok || !result.data?.access_token || !result.data?.refresh_token) {
      if (reservation && !result.ok && result.status < 500) await names.release(username,reservation);
      return res.status(result.status >= 500 ? 503 : result.status === 429 ? 429 : 400).json({
        error: result.status === 429 ? 'Even rustig aan. Probeer het later opnieuw.' : registering
          ? 'Registreren lukt niet. Probeer in te loggen of gebruik een ander e-mailadres.'
          : 'E-mailadres of wachtwoord klopt niet.',
      });
    }
    const u = profile(result.data.user);
    if (!u) throw Error('identity');
    if (registering && !await names.claim(u.id,username,reservation)) {
      await auth('/logout?scope=local',{},result.data.access_token);
      return res.status(409).json({error:names.unavailable});
    }
    if (body.action === 'googleLink') {
      const proof = cookies(req)[LINK];
      appendCookie(res, LINK, '', 0);
      if (!proof || await kv.kvCommand(['GETDEL',googleKey('proof',proof)]) !== digest(u.id)) {
        await auth('/logout?scope=local',{},result.data.access_token);
        return res.status(400).json({error:'Koppeling verlopen. Kies opnieuw je Google-account.'});
      }
      await kv.kvCommand(['SET',googleKey('linked',u.id),'1']);
    }
    setSession(res, result.data);
    appendCookie(res, 'ph_session', '', 0);
    return res.status(200).json({ user: publicProfile(await verifiedProfile(result.data.user)) });
  } catch {
    return res.status(503).json({ error: 'Accounts zijn tijdelijk niet beschikbaar. Probeer het opnieuw.' });
  }
}
module.exports = account;
module.exports.resolveSession = resolveSession;
module.exports.hasSession = hasSession;
module.exports.playerId = names.playerId;
module.exports.enabled = enabled;
