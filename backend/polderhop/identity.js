'use strict';
const { createHash } = require('node:crypto');
const passwordAuth = require('./account');
const { nonce, nickname } = require('./game');
const { kvCommand, polderhopProfile } = require('../kv');

const hash = (value) => createHash('sha256').update(value).digest('hex');
const { nameKey, chosen: chosenName } = require('./names');
const profileKey = (id) => 'polderhop:profile:' + id;
const first = [
  'Polder',
  'Dijk',
  'Klomp',
  'Tulp',
  'Kaas',
  'Kroket',
  'Stroop',
  'Pinda',
  'Vlieg',
  'Regen',
  'Oranje',
  'Sloot',
  'Duin',
  'Wind',
  'Kikker',
  'Wolk',
  'Fiets',
  'Molen',
  'Drop',
  'Poffertjes',
  'Bitterbal',
  'Hagel',
  'Boter',
  'Snoep',
  'Wafel',
  'Bliksem',
  'Kano',
  'Riet',
  'Flits',
  'Klap',
  'Super',
  'Lucht',
];
const last = [
  'baas',
  'held',
  'hopper',
  'vlieger',
  'vos',
  'gans',
  'das',
  'piloot',
  'meester',
  'raket',
  'koning',
  'ridder',
  'kanjer',
  'kapitein',
  'tijger',
  'baars',
  'adelaar',
  'kampioen',
  'duiker',
  'ster',
  'sprinter',
  'uil',
  'haas',
  'reiger',
  'piraat',
  'draak',
  'bij',
  'valk',
  'eend',
  'muis',
  'panda',
  'prins',
];
function guestName(player, day) {
  const n = parseInt(hash(day + ':' + player).slice(0, 12), 16);
  return (
    first[n % first.length] +
    last[Math.floor(n / first.length) % last.length] +
    '-' +
    String(Math.floor(n / (first.length * last.length)) % 10000).padStart(4, '0')
  );
}
function cookie(req, name) {
  return req.headers.cookie?.match(new RegExp('(?:^|; *)' + name + '=([0-9a-f]{32})(?:;|$)'))?.[1];
}
function setCookie(res, name, value, age) {
  const entry =
    name +
    '=' +
    value +
    '; HttpOnly; SameSite=Strict; Path=/api/polderhop; Max-Age=' +
    age +
    (process.env.NODE_ENV === 'production' ? '; Secure' : '');
  res.setHeader('Set-Cookie', [...(res.getHeader('Set-Cookie') || []), entry]);
}
async function identity(req, res, hintOnly = false, deferName = false) {
  let id = cookie(req, 'ph');
  if (!id) {
    id = nonce();
    setCookie(res, 'ph', id, 31536000);
  }
  const device = hash(id);
  if (passwordAuth.enabled() && passwordAuth.hasSession(req)) {
    // Always verify the session. A normal move within a flight doesn't
    // display the account profile again, so defer only the name lookup.
    const session = await passwordAuth.resolveSession(req, res, hintOnly || deferName);
    if (!session) throw Object.assign(Error('session expired'), { status: 401 });
    const account = passwordAuth.playerId(session.user.id);
    if (hintOnly) return { device, account, provider: 'supabase' };
    // Never use Google's full name, picture or email as a public leaderboard identity.
    const user = { device, account, provider: 'supabase' };
    async function loadName() {
      const chosen = deferName ? await chosenName(session.user.id) : session.user.username;
      const name = chosen || guestName(account, 'pilot');
      // A concurrent request without a name must never overwrite a claimed name.
      if (!chosen) await kvCommand(['SET', profileKey(account), JSON.stringify({name, provider:'supabase'}), 'NX']);
      user.name = name;
      user.chooseName = !chosen;
    }
    if (deferName) user.loadName = loadName;
    else await loadName();
    return user;
  }
  const token = cookie(req, 'ph_session');
  if (!token) return { device };
  const session = 'polderhop:session:' + hash(device + token);
  const account = await kvCommand(['GET', session]);
  if (!account) return { device };
  const raw = await kvCommand(['GET', profileKey(account)]);
  if (!raw) return { device };
  return { device, session, account, raw, name: JSON.parse(raw).name, provider: 'passkey' };
}
function relyingParty(req) {
  const origin = req.headers.origin;
  // Only the credential prompt runs on www, where the original passkeys were created.
  // The game issues the challenge and owns its session on the subdomain.
  if (origin === 'https://polderhop.jaymian-lee.nl') {
    return { origin, rpID: 'www.jaymian-lee.nl', promptOrigin: 'https://www.jaymian-lee.nl' };
  }
  if (
    origin === 'https://www.jaymian-lee.nl' ||
    (process.env.NODE_ENV !== 'production' && /^http:\/\/localhost(:\d+)?$/.test(origin))
  ) {
    return { origin, rpID: new URL(origin).hostname };
  }
}
const failed = { error: 'Dat lukte niet. Probeer je passkey opnieuw of speel als gast.' };
async function accountAction(req, res, user, body) {
  const rp = relyingParty(req);
  if (!rp) return { error: 'Open Polderhop op de officiële site om in te loggen.' };
  const { device, session, account, raw } = user;
  if (user.provider === 'supabase') return { error: 'Gebruik je accountinstellingen.' };
  if (body.action === 'logout' || body.action === 'deleteProfile') {
    if (body.action === 'deleteProfile' && account) {
      if (!(await polderhopProfile(account, nameKey(user.name), raw, null))) return failed;
    }
    if (session) await kvCommand(['DEL', session]);
    setCookie(res, 'ph_session', '', 0);
    return { ok: true };
  }
  if (account) return { error: 'Je bent al ingelogd. Vernieuw de pagina.' };
  const wa = require('@simplewebauthn/server');
  const { origin, rpID, promptOrigin } = rp;
  const challengeKey = 'polderhop:challenge:' + (promptOrigin ? 'game:' : '') + device;
  if (body.action === 'begin') {
    const register = body.register === true;
    if (register && promptOrigin) return failed;
    const name = register ? nickname(body.name) : '';
    if (register) {
      if (!name || /-\d{4}$/.test(name))
        return { error: 'Kies 2–18 letters, cijfers, spaties, - of _. Laat het gastnummer weg.' };
      if (await kvCommand(['GET', 'polderhop:name:' + nameKey(name)]))
        return { error: 'Deze naam vliegt al mee. Kies een andere of log in.' };
    }
    const options = register
      ? await wa.generateRegistrationOptions({
          rpID,
          rpName: 'Polderhop',
          userName: name,
          attestationType: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        })
      : await wa.generateAuthenticationOptions({ rpID, userVerification: 'required' });
    await kvCommand([
      'SET',
      challengeKey,
      JSON.stringify({ name, challenge: options.challenge, handle: options.user?.id, origin }),
      'EX',
      120,
    ]);
    return { options };
  }
  const pending = JSON.parse(await kvCommand(['GETDEL', challengeKey]));
  const response = body.credential;
  if (
    !pending ||
    pending.origin !== origin ||
    typeof response?.id !== 'string' ||
    !response.id.length ||
    response.id.length > 1500
  )
    return failed;
  const { name, challenge, handle } = pending;
  const id = hash(response.id);
  const common = {
    response,
    expectedChallenge: challenge,
    expectedOrigin: promptOrigin || origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  };
  if (name) {
    const registration = await wa.verifyRegistrationResponse(common).catch(() => null);
    if (!registration?.verified) return failed;
    const { credential } = registration.registrationInfo;
    if (credential.id !== response.id) return failed;
    const profile = {
      name,
      handle,
      counter: credential.counter,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
    };
    if (!(await polderhopProfile(id, nameKey(name), null, JSON.stringify(profile))))
      return { error: 'Deze naam is al bezet. Probeer een andere.' };
  } else {
    const previous = await kvCommand(['GET', profileKey(id)]);
    if (!previous) return { error: 'Geen profiel gevonden bij deze passkey.' };
    const profile = JSON.parse(previous);
    if (response.response?.userHandle !== profile.handle) return failed;
    const auth = await wa
      .verifyAuthenticationResponse({
        ...common,
        credential: {
          id: response.id,
          publicKey: Buffer.from(profile.publicKey, 'base64url'),
          counter: profile.counter,
        },
      })
      .catch(() => null);
    if (!auth?.verified) return failed;
    profile.counter = auth.authenticationInfo.newCounter;
    if (!(await polderhopProfile(id, nameKey(profile.name), previous, JSON.stringify(profile))))
      return failed;
  }
  const token = nonce(),
    lifetime = 30 * 86400;
  await kvCommand(['SET', 'polderhop:session:' + hash(device + token), id, 'EX', lifetime]);
  setCookie(res, 'ph_session', token, lifetime);
  return { ok: true };
}
module.exports = { identity, accountAction, guestName, profileKey };
