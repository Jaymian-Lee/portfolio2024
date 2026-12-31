// When the device briefly drops offline, wait for the connection to return
// instead of immediately spending the one retry on an unreachable server.
function waitToRetry() {
  if (globalThis.navigator?.onLine !== false)
    return new Promise((resolve) => setTimeout(resolve, 120));
  return new Promise((resolve) => {
    const timer = setTimeout(resume, 3000);
    function resume() {
      clearTimeout(timer);
      window.removeEventListener('online', resume);
      resolve();
    }
    window.addEventListener('online', resume, { once: true });
  });
}

export function homeRequest() {
  return gameRequest({ action: 'status', mode: 'daily', stock: true, board: true });
}

// Only repeat reads and turn-bound moves. The server consumes a turn once,
// so a lost response after a commit returns the saved result on the retry.
export async function gameRequest(data, abort) {
  const body = JSON.stringify(data);
  const retryable = ['status', 'board', 'shop', 'savePractice'].includes(data.action) ||
    (data.action === 'start' && !data.reset) ||
    (data.turn && ['answer', 'next'].includes(data.action));
  for (let attempt = 0; ; attempt++) {
    const retry = retryable && !attempt;
    const timeout = data.preview ? 1800 : retry ? 2500 : retryable ? 6000 : 9000;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (abort?.aborted) throw abort.reason;
    abort?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, timeout);
    const start = performance.now();
    let response;
    try {
      response = await fetch('/api/polderhop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Polderhop': '1' },
        body,
        signal: controller.signal,
        priority: data.preview || data.background ? 'low' : ['answer', 'start', 'next'].includes(data.action) ? 'high' : 'auto',
      });
      if (response.ok) {
        const result = await response.json();
        // A replayed 'next' already includes time spent on the first attempt.
        if (result.phase === 'ask') {
          const elapsed = performance.now() - start;
          const server = Number(response.headers.get('Server-Timing')?.match(/game;dur=([\d.]+)/)?.[1]) || 0;
          result.remaining = Math.max(0, result.remaining - (elapsed + Math.min(server, elapsed)) / 2);
        }
        return result;
      }
    } catch (error) {
      if (abort?.aborted) throw error;
      if (!retry) throw Error('Verbinding onderbroken. Probeer het opnieuw.');
    } finally {
      clearTimeout(timer);
      abort?.removeEventListener('abort', cancel);
    }
    if (response?.status === 401) {
      if (data.action !== 'practiceDeck' && data.action !== 'savePractice') location.reload();
      throw Error('Je sessie is verlopen. Log opnieuw in.');
    }
    if (response?.status === 429) throw Error('Even rustig aan. Probeer het over een minuut.');
    if (!retry || (response && !response.ok && response.status < 500 && response.status !== 408))
      throw Error('Polderhop kan je verzoek nu niet verwerken. Probeer het opnieuw.');
    await waitToRetry();
  }
}
