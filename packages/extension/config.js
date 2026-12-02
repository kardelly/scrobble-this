// Endereços fixos do projeto. Ficam aqui para a pessoa não precisar configurar nada:
// basta entrar no painel e clicar em "Conectar extensão".
globalThis.SCROBBLER_CONFIG = Object.freeze({
  API_URL: 'https://hakkzimswrcgyieptykr.supabase.co/functions/v1/api',
  SITE_ORIGIN: 'https://kardelly.github.io',
  PANEL_URL: 'https://kardelly.github.io/scrobble-this/painel.html',
  TOKEN_RE: /^sc_[0-9a-f]{48}$/,
});
