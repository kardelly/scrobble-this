const $ = (id) => document.getElementById(id);
const STALE_MS = 10_000;

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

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

function renderTrack(np, configured) {
  const cover = el('img', 'cover');
  cover.alt = '';
  if (np.cover?.startsWith('https://')) cover.src = np.cover;

  const bar = el('div', `bar${np.scrobbled ? ' done' : ''}`);
  const fill = el('span');
  const pct = np.needed ? Math.min(100, (np.played / np.needed) * 100) : 0;
  fill.style.width = `${np.scrobbled ? 100 : pct}%`;
  bar.append(fill);

  let hint;
  if (np.scrobbled) hint = configured ? 'Registrado' : 'Guardado na fila até configurar';
  else if (!np.playing) hint = 'Pausado';
  else if (np.needed) hint = `Registra em ${fmt(Math.max(0, np.needed - np.played))}`;
  else hint = 'Faixa curta demais para registrar';
  if (!configured && !np.scrobbled) hint += ' · sem configuração';

  const meta = el('div', 'meta');
  meta.append(el('div', 'title', np.title), el('div', 'artist', np.artist), bar, el('div', 'hint', hint));

  const row = el('div', 'track');
  row.append(cover, meta);
  $('now').replaceChildren(row);
}

async function render() {
  const data = await chrome.storage.local.get(['apiUrl', 'token', 'nowPlaying', 'today', 'status', 'queue']);
  const configured = Boolean(data.apiUrl && data.token);
  const today = data.today?.date === new Date().toLocaleDateString('sv-SE') ? data.today.count : 0;
  const queued = data.queue?.length ?? 0;

  $('today').textContent = `Hoje: ${today}`;
  $('queue').textContent = queued ? `Na fila: ${queued}` : '';

  if (!configured) setStatus('warn', 'Não configurado');
  else if (data.status === 'invalid-token') setStatus('err', 'Token inválido');
  else if (data.status === 'offline' || queued) setStatus('warn', 'Sem conexão com a API');
  else setStatus('ok', 'Conectado');

  // A faixa aparece mesmo sem configuração, para dar para conferir a captura.
  const np = data.nowPlaying;
  if (np && Date.now() - np.updatedAt < STALE_MS) renderTrack(np, configured);
  else if (!configured) {
    renderEmpty('Quase lá', 'Informe a URL da API e o seu token para começar a registrar.', {
      label: 'Configurar',
      onClick: () => chrome.runtime.openOptionsPage(),
    });
  } else renderEmpty('Nada tocando', 'Abra o YouTube Music e dê o play em uma música.');
}

$('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
chrome.storage.onChanged.addListener(render);
setInterval(render, 5000); // detecta quando o nowPlaying fica velho
render();
