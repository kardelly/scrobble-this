// Roda só na página do painel do site. Faz a ponte entre o painel e a extensão:
//  - avisa o painel que a extensão está instalada (para ele mostrar "Conectar extensão");
//  - repassa o token que o painel acabou de gerar, sem a pessoa copiar e colar nada.
// Só aceita mensagens da própria página, do domínio do projeto e com token no formato certo.
(() => {
  const { SITE_ORIGIN, TOKEN_RE } = globalThis.SCROBBLER_CONFIG;
  const version = chrome.runtime.getManifest().version;
  // Diz ao painel se esta extensão já tem uma conexão (sem revelar o token).
  const announce = async () => {
    const { token } = await chrome.storage.local.get('token');
    window.postMessage({ type: 'scrobble-this:extension-present', version, connected: Boolean(token) }, SITE_ORIGIN);
  };

  announce();

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== SITE_ORIGIN) return;
    const msg = event.data;

    // O painel pergunta de novo se carregou depois deste script.
    if (msg?.type === 'scrobble-this:ping') {
      announce();
      return;
    }

    if (msg?.type !== 'scrobble-this:connect' || !TOKEN_RE.test(msg.token ?? '')) return;
    chrome.runtime.sendMessage({ type: 'connect', token: msg.token }, (reply) => {
      window.postMessage({ type: 'scrobble-this:connected', ok: reply?.ok === true }, SITE_ORIGIN);
    });
  });
})();
