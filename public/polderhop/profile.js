// All credential and account checks take place on the server. Keep guest
// play available even if this browser doesn't provide a passkey picker.
export async function usePasskey(api, name) {
  if (!window.PublicKeyCredential || !navigator.credentials) {
    throw Error('Geen passkeys in deze browser. Open in een recente browser of blijf gast.');
  }
  const register = name !== undefined;
  const { options, error } = await api('begin', { register, name });
  if (error) throw Error(error);
  const challenge = decode(options.challenge);
  const publicKey = register
    ? { ...options, challenge, user: { ...options.user, id: decode(options.user.id) } }
    : { ...options, challenge };
  const key = register
    ? await navigator.credentials.create({ publicKey })
    : await navigator.credentials.get({ publicKey });
  if (!key) throw Error('Geen passkey gekozen. Je kunt gewoon als gast spelen.');
  const result = await api('verify', { credential: key.toJSON ? key.toJSON() : serialize(key) });
  if (result.error) throw Error(result.error);
}
function decode(s) {
  return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
}
// Older passkey-capable browsers don't expose PublicKeyCredential.toJSON.
function serialize(key) {
  const encode = (v) =>
    btoa(String.fromCharCode(...new Uint8Array(v)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
  const r = key.response;
  const response = { clientDataJSON: encode(r.clientDataJSON) };
  for (const field of ['attestationObject', 'authenticatorData', 'signature', 'userHandle']) {
    if (r[field]) response[field] = encode(r[field]);
  }
  return {
    id: key.id,
    type: key.type,
    rawId: encode(key.rawId),
    response,
    clientExtensionResults: key.getClientExtensionResults(),
  };
}
