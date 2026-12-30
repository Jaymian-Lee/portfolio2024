// Only load Google's sign-in button inside an account screen the player opened.
let sdk;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!sdk)
    sdk = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client?hl=nl';
      script.async = true;
      script.onload = () => resolve(window.google.accounts.id);
      script.onerror = () => {
        sdk = undefined;
        script.remove();
        reject(Error());
      };
      document.head.append(script);
    });
  return sdk;
}

export async function showGoogle(host, request, login) {
  function active() {
    return host.isConnected && host.closest('dialog')?.open;
  }
  function retry() {
    if (!active()) return;
    host.innerHTML = '<button type="button" class="plain">Google opnieuw laden</button>';
    host.firstChild.onclick = () => showGoogle(host, request, login);
  }
  host.textContent = 'Google laden…';
  const fallback = setTimeout(retry, 9500);
  try {
    const [google, start] = await Promise.all([loadGoogle(), request('googleStart')]);
    if (!active()) return;
    google.initialize({
      client_id: start.clientId,
      nonce: start.nonce,
      auto_select: false,
      callback: ({ credential }) => {
        if (active() && credential) login('google', { credential });
      },
    });
    host.replaceChildren();
    google.renderButton(host, {
      type: 'standard',
      text: 'continue_with',
      locale: 'nl',
      theme: 'outline',
      size: 'large',
      width: Math.min(400, host.clientWidth),
    });
    // GIS can attach the iframe asynchronously, especially in FedCM browsers.
    setTimeout(() => {
      if (active() && !host.childElementCount) retry();
    }, 3500);
  } catch {
    retry();
  } finally {
    clearTimeout(fallback);
  }
}
