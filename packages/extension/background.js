// Envia scrobbles para a API. Se falhar (offline, API fora), guarda numa fila
// local e tenta de novo no próximo scrobble ou a cada minuto.

import './config.js';
import { computeIconState, iconKey } from './icon-state.js';
import { drawToolbarIcon } from './icon-draw.js';

const QUEUE_KEY = 'queue';
const { API_URL, SITE_ORIGIN, PANEL_URL, TOKEN_RE } = globalThis.SCROBBLER_CONFIG;
const MAX_QUEUE = 500;

async function getConfig() {
  const { apiUrl, token } = await chrome.storage.local.get(['apiUrl', 'token']);
  // A URL vem embutida; o campo nas opções avançadas só existe para testes.
  return { apiUrl: (apiUrl || API_URL).replace(/\/$/, ''), token };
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
  // Fila vazia tira o aviso de "sem conexão", mesmo quando os itens saíram por descarte
  // (e não por um envio bem-sucedido). O aviso de token inválido não é apagado aqui.
  const { status } = await chrome.storage.local.get('status');
  let nextStatus = status;
  if (remaining.length) nextStatus = 'offline';
  else if (status === 'offline') nextStatus = 'ok';
  await chrome.storage.local.set({ [QUEUE_KEY]: remaining, status: nextStatus });
}

async function enqueue(payload) {
  const { [QUEUE_KEY]: queue = [] } = await chrome.storage.local.get(QUEUE_KEY);
  queue.push(payload);
  await chrome.storage.local.set({ [QUEUE_KEY]: queue.slice(-MAX_QUEUE) });
  await flush();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'scrobble') {
    // Só aceita scrobbles vindos do YouTube Music.
    if (sender.origin === 'https://music.youtube.com') enqueue(message.payload);
    return false;
  }

  if (message?.type === 'connect') {
    // Só aceita o token vindo da página do painel do projeto, e no formato certo.
    const fromPanel = sender.origin === SITE_ORIGIN && String(sender.url ?? '').startsWith(PANEL_URL);
    if (!fromPanel || !TOKEN_RE.test(message.token ?? '')) {
      sendResponse({ ok: false });
      return false;
    }
    chrome.storage.local
      .set({ token: message.token, status: 'ok' })
      .then(() => chrome.storage.local.remove('apiUrl')) // volta para a URL embutida
      .then(() => flush())
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true; // resposta assíncrona
  }
  return false;
});

chrome.alarms?.create?.('flush', { periodInMinutes: 1 });
chrome.alarms?.onAlarm.addListener((a) => a.name === 'flush' && flush());

// ---------- ícone da barra ----------
// O desenho só é refeito quando o estado visual muda (passo do anel, ponto); a dica pode
// mudar a cada atualização do player sem custo de redesenho.
const t = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key;
let lastIcon = null;
let lastTitle = null;

async function refreshIcon() {
  const data = await chrome.storage.local.get(['apiUrl', 'token', 'status', QUEUE_KEY, 'nowPlaying']);
  const state = computeIconState({
    configured: Boolean(data.token),
    status: data.status,
    queueLength: data[QUEUE_KEY]?.length ?? 0,
    nowPlaying: data.nowPlaying,
    now: Date.now(),
  }, t);

  const key = iconKey(state);
  if (key !== lastIcon) {
    lastIcon = key;
    await chrome.action.setIcon({ imageData: { 16: drawToolbarIcon(16, state), 32: drawToolbarIcon(32, state) } });
  }
  const title = t('iconTitle', [state.title]);
  if (title !== lastTitle) {
    lastTitle = title;
    await chrome.action.setTitle({ title });
  }
}

const ICON_KEYS = ['apiUrl', 'token', 'status', QUEUE_KEY, 'nowPlaying'];
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ICON_KEYS.some((k) => k in changes)) refreshIcon().catch(() => {});
});

// Quando a aba do YouTube Music fecha, o player para de dar notícia; a checagem periódica
// leva o ícone de volta para "ocioso" (o Chrome não deixa alarmes mais frequentes que 30s).
chrome.alarms?.create?.('icon', { periodInMinutes: 0.5 });
chrome.alarms?.onAlarm.addListener((a) => a.name === 'icon' && refreshIcon().catch(() => {}));
chrome.runtime.onStartup?.addListener(() => refreshIcon().catch(() => {}));
chrome.runtime.onInstalled?.addListener(() => refreshIcon().catch(() => {}));
refreshIcon().catch(() => {});
