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
  const apiUrl = $('apiUrl').value.trim().replace(/\/$/, '');
  const token = $('token').value.trim();

  if (!/^https:\/\//.test(apiUrl)) return show('err', 'A URL precisa começar com https://');
  if (!token) return show('err', 'Informe o token.');

  await chrome.storage.local.set({ apiUrl, token, status: 'ok' });

  show('', 'Testando…');
  try {
    const res = await fetch(`${apiUrl}/health`);
    show(res.ok ? 'ok' : 'err', res.ok ? 'Salvo. API respondendo.' : `Salvo, mas a API respondeu ${res.status}.`);
  } catch {
    show('err', 'Salvo, mas não consegui alcançar a API.');
  }
});
