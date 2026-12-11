import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const SITE = new URL('../../../site/', import.meta.url);
const read = (name) => readFileSync(new URL(name, SITE), 'utf8');

/** Roda site/i18n.js num ambiente falso de navegador e devolve window.I18N. */
function loadI18n({ browserLang = 'en-US', saved = null } = {}) {
  const store = new Map(saved ? [['scrobble.lang', saved]] : []);
  const window = {};
  const sandbox = {
    window,
    navigator: { language: browserLang, languages: [browserLang] },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    sessionStorage: { getItem: () => null },
    document: { documentElement: {}, querySelectorAll: () => [], querySelector: () => null, title: '' },
  };
  vm.runInNewContext(read('i18n.js'), sandbox);
  return window.I18N;
}

const { STRINGS } = loadI18n();
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('inglês e português têm as mesmas chaves e os mesmos marcadores', () => {
  assert.deepEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.pt).sort());
  for (const key of Object.keys(STRINGS.en)) {
    assert.deepEqual(placeholders(STRINGS.en[key]), placeholders(STRINGS.pt[key]), key);
    assert.ok(STRINGS.en[key].trim() && STRINGS.pt[key].trim(), `${key} vazio`);
  }
});

test('toda chave usada nas páginas e no painel existe no dicionário', () => {
  const used = new Set();
  const pages = readdirSync(SITE).filter((f) => f.endsWith('.html'));
  for (const page of pages) {
    const html = read(page);
    for (const re of [/data-i18n="(\w+)"/g, /data-i18n-html="(\w+)"/g, /data-auth-link="(\w+)"/g, /name="i18n-title" content="(\w+)"/g]) {
      for (const m of html.matchAll(re)) used.add(m[1]);
    }
    for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
      for (const pair of m[1].split(';')) used.add(pair.split(':')[1].trim());
    }
  }
  for (const m of read('painel.js').matchAll(/\bt\('(\w+)'/g)) used.add(m[1]);
  for (const m of read('painel.js').matchAll(/\bt\([^)]*\?\s*'(\w+)'\s*:\s*'(\w+)'/g)) used.add(m[1]).add(m[2]);
  assert.ok(used.size > 60, `poucas chaves encontradas (${used.size}): a busca pode estar quebrada`);
  for (const key of used) assert.ok(key in STRINGS.en, `falta "${key}" no dicionário`);
});

test('todo código de erro que o servidor devolve tem texto nos dois idiomas', () => {
  const server = readFileSync(new URL('../../../supabase/functions/_shared/oauth/handler.js', import.meta.url), 'utf8');
  // todos os códigos entre aspas dentro de fail(...), inclusive os de um ternário
  const codes = new Set(
    [...server.matchAll(/\bfail\(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((q) => q[1])),
  );
  // códigos montados com o nome da opção: `${feature}_cancelado` vale para post e teal
  const features = [...server.matchAll(/^\s+(\w+): \{ has: /gm)].map((m) => m[1]);
  assert.deepEqual(features, ['post', 'teal']);
  const templated = (re) => [...server.matchAll(re)].flatMap((m) => features.map((f) => `${f}_${m[1]}`));
  for (const code of templated(/\bfail\([^)]*`\$\{feature\}_(\w+)`/g)) codes.add(code);
  assert.ok(codes.has('teal_nao_autorizado'), 'a busca precisa pegar os códigos montados');
  assert.ok(codes.has('post_cancelado') && codes.has('login_cancelado'), 'a busca precisa pegar os códigos do ternário');
  codes.add('sessao_expirada'); // vem do painel, quando a sessão vence
  assert.ok(codes.size >= 8);
  for (const code of codes) {
    assert.ok(STRINGS.en[`err_${code}`], `inglês sem texto para o erro ${code}`);
    assert.ok(STRINGS.pt[`err_${code}`], `português sem texto para o erro ${code}`);
  }
  for (const m of server.matchAll(/succeed\('(\w+)'\)/g)) assert.ok(STRINGS.en[`ok_${m[1]}`], `sem texto para o sucesso ${m[1]}`);
  for (const code of templated(/succeed\(`\$\{feature\}_(\w+)`\)/g)) {
    assert.ok(STRINGS.en[`ok_${code}`] && STRINGS.pt[`ok_${code}`], `sem texto para o sucesso ${code}`);
  }
});

test('textos com HTML não carregam script nem eventos', () => {
  for (const lang of ['en', 'pt']) {
    for (const [key, text] of Object.entries(STRINGS[lang])) {
      assert.ok(!/<script|\son\w+=|javascript:/i.test(text), `${lang}:${key}`);
    }
  }
});

test('idioma: navegador em português abre em português, o resto em inglês', () => {
  assert.equal(loadI18n({ browserLang: 'pt-BR' }).lang, 'pt');
  assert.equal(loadI18n({ browserLang: 'pt-PT' }).lang, 'pt');
  assert.equal(loadI18n({ browserLang: 'en-US' }).lang, 'en');
  assert.equal(loadI18n({ browserLang: 'es-ES' }).lang, 'en');
  assert.equal(loadI18n({ browserLang: 'pt-BR' }).locale, 'pt-BR');
});

test('idioma: a escolha no botão vale mais que o idioma do navegador', () => {
  assert.equal(loadI18n({ browserLang: 'pt-BR', saved: 'en' }).lang, 'en');
  assert.equal(loadI18n({ browserLang: 'en-US', saved: 'pt' }).lang, 'pt');
  assert.equal(loadI18n({ browserLang: 'en-US', saved: 'lixo' }).lang, 'en', 'valor inválido é ignorado');
});

test('tradução com marcadores e chave desconhecida', () => {
  const pt = loadI18n({ browserLang: 'pt-BR' });
  assert.equal(pt.t('stats_many', { n: 128 }), '128 músicas registradas.');
  const en = loadI18n({ browserLang: 'en-US' });
  assert.equal(en.t('stats_one', { n: 1 }), '1 song scrobbled.');
  assert.equal(en.t('chave_que_nao_existe'), 'chave_que_nao_existe');
});

test('o HTML vem em inglês por padrão (quem não roda JavaScript também entende)', () => {
  for (const page of ['index.html', 'painel.html', 'privacidade.html']) {
    assert.match(read(page), /<html lang="en">/, page);
  }
  assert.match(read('privacidade.html'), /data-lang="pt"[^>]*hidden/, 'o bloco em português começa escondido');
});

// O painel quebrou uma vez porque uma variável chamada "history" escondia o window.history,
// e o login deixou de guardar a sessão. Nomes de objetos do navegador ficam proibidos.
test('o painel não declara variáveis com nomes de objetos do navegador', () => {
  const source = readFileSync(new URL('../../../site/painel.js', import.meta.url), 'utf8');
  const shadowed = [...source.matchAll(/\b(?:const|let|var|function)\s+(history|location|navigator|document|window|name|status|open|close|top|parent|self|screen|origin|length)\b/g)].map((m) => m[1]);
  assert.deepEqual(shadowed, []);
});
