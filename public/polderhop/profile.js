// All credential and account checks take place on the server. Keep guest
// play available even if this browser doesn't provide a passkey picker.
export async function usePasskey(api, name) {
  if (!window.PublicKeyCredential || !navigator.credentials) {
    throw Error('Geen passkeys in deze browser. Open in een recente browser of blijf gast.');
  }
  let credential;
  if (location.origin === 'https://polderhop.jaymian-lee.nl') {
    credential = await legacyPrompt(api);
  } else {
    const register = name !== undefined;
    const { options, error } = await api('begin', { register, name });
    if (error) throw Error(error);
    credential = await promptCredential(options, register);
  }
  const result = await api('verify', { credential });
  if (result.error) throw Error(result.error);
}

// Keep session cookies and all game requests on the game origin. Only the
// public challenge and signed answer pass through the original passkey site.
function legacyPrompt(api) {
  const origin = 'https://www.jaymian-lee.nl';
  const popup = window.open(origin + '/polderhop/passkey.html', '_blank', 'popup,width=460,height=420');
  if (!popup) throw Error('Sta pop-ups toe om je bestaande passkey te gebruiken.');
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(cancel, 120000);
    const closed = setInterval(() => { if (popup.closed) cancel(); }, 500);
    function finish() {
      clearInterval(closed);
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      popup.close();
    }
    function cancel() {
      finish();
      reject(new DOMException('Passkey geannuleerd', 'AbortError'));
    }
    async function receive(event) {
      if (event.origin !== origin || event.source !== popup) return;
      if (event.data?.type === 'passkey-ready') {
        try {
          const { options, error } = await api('begin', { register: false });
          if (error) throw Error(error);
          popup.postMessage({ type: 'passkey-options', options }, origin);
        } catch (error) {
          finish();
          reject(error);
        }
      } else if (event.data?.type === 'passkey-result') {
        if (!event.data.credential) return cancel();
        finish();
        resolve(event.data.credential);
      }
    }
    window.addEventListener('message', receive);
  });
}

export async function promptCredential(options, register = false) {
  const challenge = decode(options.challenge);
  const publicKey = register
    ? { ...options, challenge, user: { ...options.user, id: decode(options.user.id) } }
    : { ...options, challenge };
  const key = register
    ? await navigator.credentials.create({ publicKey })
    : await navigator.credentials.get({ publicKey });
  if (!key) throw Error('Geen passkey gekozen. Je kunt gewoon als gast spelen.');
  return key.toJSON ? key.toJSON() : serialize(key);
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
