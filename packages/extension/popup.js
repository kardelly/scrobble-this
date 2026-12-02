const $ = (id) => document.getElementById(id);
const STALE_MS = 10_000;
const { PANEL_URL } = globalThis.SCROBBLER_CONFIG;
const t = globalThis.t; // de i18n.js

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const openPanel = () => chrome.tabs.create({ url: PANEL_URL });

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function setStatus(kind, text) {
  $('dot').className = `dot ${kind}`;
  $('status').textContent = text;
}

function renderEmpty(title, body, action) {
  const box = el('div', 'empty');
  box.append(el('div', 'title', title), el('p', 'muted', body));
  if (action) {
    const btn = el('button', 'btn primary', action.label);
    btn.type = 'button';
    btn.addEventListener('click', action.onClick);
    box.append(btn);
  }
  $('now').replaceChildren(box);
}

function renderTrack(np, connected) {
  const cover = el('img', 'cover');
  cover.alt = '';
  if (np.cover?.startsWith('https://')) cover.src = np.cover;

  const bar = el('div', `bar${np.scrobbled ? ' done' : ''}`);
  const fill = el('span');
  const pct = np.needed ? Math.min(100, (np.played / np.needed) * 100) : 0;
  fill.style.width = `${np.scrobbled ? 100 : pct}%`;
  bar.append(fill);

  let hint;
  if (np.scrobbled) hint = connected ? t('hintScrobbled') : t('hintQueuedUntilConnect');
  else if (!np.playing) hint = t('hintPaused');
  else if (np.needed) hint = t('hintScrobblesIn', [fmt(Math.max(0, np.needed - np.played))]);
  else hint = t('hintTooShort');

  const meta = el('div', 'meta');
  meta.append(el('div', 'title', np.title), el('div', 'artist', np.artist), bar, el('div', 'hint', hint));

  const row = el('div', 'track');
  row.append(cover, meta);
  $('now').replaceChildren(row);
}

async function render() {
  const data = await chrome.storage.local.get(['token', 'nowPlaying', 'today', 'status', 'queue']);
  const connected = Boolean(data.token);
  const today = data.today?.date === new Date().toLocaleDateString('sv-SE') ? data.today.count : 0;
  const queued = data.queue?.length ?? 0;

  $('today').textContent = t('todayCount', [String(today)]);
  $('queue').textContent = queued ? t('queueCount', [String(queued)]) : '';

  const invalidToken = connected && data.status === 'invalid-token';
  if (!connected) setStatus('warn', t('statusNotConnected'));
  else if (invalidToken) setStatus('err', t('statusExpired'));
  else if (data.status === 'offline' || queued) setStatus('warn', t('statusOffline'));
  else setStatus('ok', t('statusConnected'));

  const connectAction = { label: t('connectButton'), onClick: openPanel };
  if (!connected) return renderEmpty(t('emptyConnectTitle'), t('emptyConnectBody'), connectAction);
  if (invalidToken) return renderEmpty(t('emptyReconnectTitle'), t('emptyReconnectBody'), connectAction);

  const np = data.nowPlaying;
  if (np && Date.now() - np.updatedAt < STALE_MS) renderTrack(np, connected);
  else renderEmpty(t('emptyIdleTitle'), t('emptyIdleBody'));
}

$('open-panel').addEventListener('click', openPanel);
chrome.storage.onChanged.addListener(render);
setInterval(render, 5000); // detecta quando o nowPlaying fica velho
render();
