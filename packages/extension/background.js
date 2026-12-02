// Envia scrobbles para a API. Se falhar (offline, API fora), guarda numa fila
// local e tenta de novo no próximo scrobble ou a cada minuto.

const QUEUE_KEY = 'queue';
const MAX_QUEUE = 500;

async function getConfig() {
  const { apiUrl, token } = await chrome.storage.local.get(['apiUrl', 'token']);
  return { apiUrl: apiUrl?.replace(/\/$/, ''), token };
}

const dayKey = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD, horário local

async function recordSuccess(payload) {
  const { today } = await chrome.storage.local.get('today');
  const count = today?.date === dayKey() ? today.count : 0;
  await chrome.storage.local.set({
    today: { date: dayKey(), count: count + 1 },
    last: { artist: payload.artist, track: payload.track, at: Date.now() },
    status: 'ok',
  });
}

async function send(payload, { apiUrl, token }) {
  const res = await fetch(`${apiUrl}/scrobble`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    await recordSuccess(payload);
    return true;
  }
  if (res.status === 401) {
    await chrome.storage.local.set({ status: 'invalid-token' });
    return true; // token errado: repetir não adianta, o popup avisa o usuário
  }
  // Outros 4xx (exceto 429) são rejeição definitiva: descarta. 5xx e 429 voltam para a fila.
  return res.status >= 400 && res.status < 500 && res.status !== 429;
}

async function flush() {
  const config = await getConfig();
  if (!config.apiUrl || !config.token) return;

  const { [QUEUE_KEY]: queue = [] } = await chrome.storage.local.get(QUEUE_KEY);
  const remaining = [];
  for (const item of queue) {
    try {
      if (!(await send(item, config))) remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  await chrome.storage.local.set({
    [QUEUE_KEY]: remaining,
    ...(remaining.length ? { status: 'offline' } : {}),
  });
}

async function enqueue(payload) {
  const { [QUEUE_KEY]: queue = [] } = await chrome.storage.local.get(QUEUE_KEY);
  queue.push(payload);
  await chrome.storage.local.set({ [QUEUE_KEY]: queue.slice(-MAX_QUEUE) });
  await flush();
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'scrobble') enqueue(message.payload);
});

chrome.alarms?.create?.('flush', { periodInMinutes: 1 });
chrome.alarms?.onAlarm.addListener((a) => a.name === 'flush' && flush());
