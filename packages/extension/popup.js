const $ = (id) => document.getElementById(id);
const STALE_MS = 10_000;
const { PANEL_URL } = globalThis.SCROBBLER_CONFIG;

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
  if (np.scrobbled) hint = connected ? 'Registrado' : 'Guardado na fila até conectar';
  else if (!np.playing) hint = 'Pausado';
  else if (np.needed) hint = `Registra em ${fmt(Math.max(0, np.needed - np.played))}`;
  else hint = 'Faixa curta demais para registrar';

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

  $('today').textContent = `Hoje: ${today}`;
  $('queue').textContent = queued ? `Na fila: ${queued}` : '';

  const invalidToken = connected && data.status === 'invalid-token';
  if (!connected) setStatus('warn', 'Não conectada');
  else if (invalidToken) setStatus('err', 'Conexão expirada');
  else if (data.status === 'offline' || queued) setStatus('warn', 'Sem conexão com a API');
  else setStatus('ok', 'Conectado');

  const connectAction = { label: 'Conectar', onClick: openPanel };
  if (!connected) {
    return renderEmpty('Conecte a extensão', 'Entre no painel com o seu Bluesky e clique em "Conectar extensão". As músicas ouvidas até lá ficam guardadas.', connectAction);
  }
  if (invalidToken) {
    return renderEmpty('Conecte de novo', 'A conexão desta extensão não vale mais. Entre no painel e clique em "Conectar extensão".', connectAction);
  }

  const np = data.nowPlaying;
  if (np && Date.now() - np.updatedAt < STALE_MS) renderTrack(np, connected);
  else renderEmpty('Nada tocando', 'Abra o YouTube Music e dê o play em uma música.');
}

$('open-panel').addEventListener('click', openPanel);
chrome.storage.onChanged.addListener(render);
setInterval(render, 5000); // detecta quando o nowPlaying fica velho
render();
