// Quem já entrou no painel (nesta aba) vê "Meu painel" em vez de "Entrar".
// Os links que mudam levam o texto novo no atributo data-auth-link.
(() => {
  let loggedIn = false;
  try {
    loggedIn = Boolean(sessionStorage.getItem('scrobble.session'));
  } catch {
    // armazenamento bloqueado: fica o texto padrão
  }
  if (!loggedIn) return;
  for (const link of document.querySelectorAll('[data-auth-link]')) link.textContent = link.dataset.authLink;
})();
