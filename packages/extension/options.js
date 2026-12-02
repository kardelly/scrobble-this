const $ = (id) => document.getElementById(id);

function show(kind, text) {
  $('result').className = kind;
  $('result').textContent = text;
}

chrome.storage.local.get(['apiUrl', 'token']).then(({ apiUrl, token }) => {
  $('apiUrl').value = apiUrl ?? '';
  $('token').value = token ?? '';
});

$('save').addEventListener('click', async () => {
  const typed = $('apiUrl').value.trim().replace(/\/$/, '');
  const apiUrl = typed || globalThis.SCROBBLER_CONFIG.API_URL;
  const token = $('token').value.trim();

  if (!/^https:\/\//.test(apiUrl)) return show('err', 'A URL precisa começar com https://');
  if (!token) return show('err', 'Informe o token.');

  // URL em branco = endereço padrão (não grava, para acompanhar mudanças futuras).
  if (typed) await chrome.storage.local.set({ apiUrl: typed });
  else await chrome.storage.local.remove('apiUrl');
  await chrome.storage.local.set({ token, status: 'ok' });

  show('', 'Testando…');
  try {
    const res = await fetch(`${apiUrl}/health`);
    show(res.ok ? 'ok' : 'err', res.ok ? 'Salvo. API respondendo.' : `Salvo, mas a API respondeu ${res.status}.`);
  } catch {
    show('err', 'Salvo, mas não consegui alcançar a API.');
  }
});
