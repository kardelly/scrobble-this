// Traduz as páginas da extensão (popup e opções) com o sistema de idiomas do Chrome:
// o texto vem de _locales/<idioma>/messages.json conforme o idioma do navegador.
//   data-i18n="chave"              -> textContent
//   data-i18n-placeholder="chave"  -> placeholder
//   <meta name="i18n-title" content="chave"> -> título da página
(() => {
  const t = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key;
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  const titleKey = document.querySelector('meta[name="i18n-title"]')?.content;
  if (titleKey) document.title = t(titleKey);
  globalThis.t = t;
})();
