import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { computeIconState as computeRaw, iconKey, DOT_COLORS, STALE_MS } from '../icon-state.js';

// Tradução igual à do Chrome (chrome.i18n.getMessage), lida dos arquivos reais de _locales.
const loadMessages = (locale) => JSON.parse(readFileSync(new URL(`../_locales/${locale}/messages.json`, import.meta.url), 'utf8'));
export function makeT(messages) {
  return (key, subs = []) => {
    const entry = messages[key];
    if (!entry) return key;
    return entry.message.replace(/\$([A-Za-z_]+)\$/g, (_, name) => {
      const ph = entry.placeholders?.[name.toLowerCase()];
      return ph ? String(subs[Number(ph.content.slice(1)) - 1] ?? '') : '';
    });
  };
}
const tPT = makeT(loadMessages('pt_BR'));
const computeIconState = (input) => computeRaw(input, tPT);

const NOW = 1_000_000;
const playing = (over = {}) => ({ title: 'Long Slow Goodbye', played: 50, needed: 100, playing: true, scrobbled: false, updatedAt: NOW - 1000, ...over });
const ok = (over = {}) => computeIconState({ configured: true, status: 'ok', queueLength: 0, nowPlaying: playing(), now: NOW, ...over });

test('sem configuração: atenção, mesmo com música tocando', () => {
  const s = computeIconState({ configured: false, nowPlaying: playing(), now: NOW });
  assert.equal(s.kind, 'attention');
  assert.equal(s.dot, DOT_COLORS.attention);
  assert.equal(s.title, 'Conecte a extensão');
});

test('token inválido: atenção com dica de gerar outro no painel', () => {
  const s = ok({ status: 'invalid-token' });
  assert.equal(s.kind, 'attention');
  assert.match(s.title, /painel/);
});

test('fila com músicas: sem conexão, com a contagem no singular e no plural', () => {
  assert.equal(ok({ queueLength: 1 }).title, '1 música na fila');
  assert.equal(ok({ queueLength: 3 }).title, '3 músicas na fila');
  assert.equal(ok({ queueLength: 3 }).dot, DOT_COLORS.offline);
  assert.equal(ok({ status: 'offline', queueLength: 0 }).title, 'Sem conexão com a API');
});

test('prioridade: atenção vence sem conexão, que vence registrado', () => {
  assert.equal(ok({ status: 'invalid-token', queueLength: 5 }).kind, 'attention');
  assert.equal(ok({ queueLength: 2, nowPlaying: playing({ scrobbled: true }) }).kind, 'offline');
});

test('nada tocando quando o player não dá notícia há 10s ou mais', () => {
  assert.equal(ok({ nowPlaying: null }).kind, 'idle');
  assert.equal(ok({ nowPlaying: playing({ updatedAt: NOW - STALE_MS }) }).kind, 'idle');
  assert.equal(ok({ nowPlaying: playing({ updatedAt: NOW - STALE_MS + 1 }) }).kind, 'playing');
  assert.equal(ok({ nowPlaying: playing({ updatedAt: undefined }) }).kind, 'idle');
  assert.equal(ok({ nowPlaying: null }).title, 'Nada tocando');
  assert.equal(ok({ nowPlaying: null }).dot, null);
});

test('registrado: anel cheio, ponto verde e o nome da faixa na dica', () => {
  const s = ok({ nowPlaying: playing({ scrobbled: true }) });
  assert.deepEqual([s.kind, s.ring, s.dot], ['registered', 'full', DOT_COLORS.registered]);
  assert.equal(s.title, 'Registrado: Long Slow Goodbye');
});

test('tocando: o anel avança em 8 passos e a dica mostra o tempo que falta', () => {
  assert.equal(ok({ nowPlaying: playing({ played: 0 }) }).progress, 0);
  assert.equal(ok({ nowPlaying: playing({ played: 12 }) }).progress, 0, '12% ainda não completa 1/8');
  assert.equal(ok({ nowPlaying: playing({ played: 13 }) }).progress, 0.125);
  assert.equal(ok({ nowPlaying: playing({ played: 50 }) }).progress, 0.5);
  assert.equal(ok({ nowPlaying: playing({ played: 64 }) }).progress, 0.625, 'arredonda para baixo: nunca mostra mais do que houve');
  assert.equal(ok({ nowPlaying: playing({ played: 100 }) }).progress, 1);
  assert.equal(ok({ nowPlaying: playing({ played: 64, needed: 100 }) }).title, 'Registra em 0:36');
  assert.equal(ok({ nowPlaying: playing({ played: 10, needed: 240 }) }).title, 'Registra em 3:50');
});

test('tocando: valores estranhos não quebram o anel', () => {
  assert.equal(ok({ nowPlaying: playing({ played: 500, needed: 100 }) }).progress, 1);
  assert.equal(ok({ nowPlaying: playing({ played: -5 }) }).progress, 0);
  assert.equal(ok({ nowPlaying: playing({ needed: 0 }) }).title, 'Faixa curta demais para registrar');
});

test('pausado: o anel fica onde estava e a dica avisa', () => {
  const s = ok({ nowPlaying: playing({ playing: false, played: 50 }) });
  assert.equal(s.kind, 'playing');
  assert.equal(s.progress, 0.5);
  assert.equal(s.title, 'Pausado');
});

test('a chave do desenho muda com o passo do anel, mas não com a dica', () => {
  const a = ok({ nowPlaying: playing({ played: 64 }) });
  const b = ok({ nowPlaying: playing({ played: 70 }) });
  assert.notEqual(a.title, b.title);
  assert.equal(iconKey(a), iconKey(b), 'mesmo passo: não redesenha');
  assert.notEqual(iconKey(a), iconKey(ok({ nowPlaying: playing({ played: 76 }) })));
});

test('o manifest aponta para ícones que existem', () => {
  const dir = new URL('../', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
  const files = [...Object.values(manifest.icons ?? {}), ...Object.values(manifest.action?.default_icon ?? {})];
  assert.ok(manifest.icons?.['128'], 'a loja exige o ícone de 128');
  assert.ok(files.length >= 5);
  for (const f of files) assert.ok(existsSync(new URL(f, dir)), `falta ${f}`);
});

// ---------- prontidão para a loja e conexão pelo painel ----------
const extDir = new URL('../', import.meta.url);
const manifest = () => JSON.parse(readFileSync(new URL('manifest.json', extDir), 'utf8'));

test('permissão de rede restrita ao YouTube Music e ao projeto (nada de curinga)', () => {
  const hosts = manifest().host_permissions;
  assert.deepEqual(hosts, ['https://music.youtube.com/*', 'https://hakkzimswrcgyieptykr.supabase.co/*']);
  assert.ok(!hosts.some((h) => h.includes('*.') || h.includes('<all_urls>')));
});

test('o script de conexão roda só na página do painel, depois da configuração', () => {
  const scripts = manifest().content_scripts;
  const panel = scripts.find((s) => s.js.includes('connect.js'));
  assert.deepEqual(panel.matches, ['https://kardelly.github.io/scrobble-this/painel.html*']);
  assert.deepEqual(panel.js, ['config.js', 'connect.js']);
  const yt = scripts.find((s) => s.js.includes('content.js'));
  assert.deepEqual(yt.matches, ['https://music.youtube.com/*']);
});

test('o popup carrega a configuração antes do próprio script', () => {
  const html = readFileSync(new URL('popup.html', extDir), 'utf8');
  assert.ok(html.indexOf('config.js') > -1 && html.indexOf('config.js') < html.indexOf('popup.js'));
});

test('o formato de token aceito é exatamente o que o servidor gera', async () => {
  await import('../config.js');
  const { TOKEN_RE, API_URL, PANEL_URL, SITE_ORIGIN } = globalThis.SCROBBLER_CONFIG;
  const { randomBytes } = await import('node:crypto');
  // mesmo formato do painel: sc_ + 24 bytes em hexadecimal
  for (let i = 0; i < 20; i++) assert.match(`sc_${randomBytes(24).toString('hex')}`, TOKEN_RE);
  for (const bad of ['sc_curto', `sc_${'A'.repeat(48)}`, `xx_${'a'.repeat(48)}`, `sc_${'a'.repeat(48)}\n`, '']) {
    assert.equal(TOKEN_RE.test(bad), false, JSON.stringify(bad));
  }
  assert.ok(API_URL.startsWith('https://hakkzimswrcgyieptykr.supabase.co/'));
  assert.ok(PANEL_URL.startsWith(SITE_ORIGIN));
});


// ---------- traduções ----------
const LOCALES = ['en', 'pt_BR'];
const messagesOf = Object.fromEntries(LOCALES.map((l) => [l, loadMessages(l)]));

test('inglês e português têm exatamente as mesmas chaves e os mesmos marcadores', () => {
  const [en, pt] = LOCALES.map((l) => messagesOf[l]);
  assert.deepEqual(Object.keys(en).sort(), Object.keys(pt).sort());
  for (const key of Object.keys(en)) {
    assert.deepEqual(Object.keys(en[key].placeholders ?? {}).sort(), Object.keys(pt[key].placeholders ?? {}).sort(), key);
    for (const [locale, msgs] of Object.entries(messagesOf)) {
      const used = [...msgs[key].message.matchAll(/\$([A-Za-z_]+)\$/g)].map((m) => m[1].toLowerCase()).sort();
      assert.deepEqual(used, Object.keys(msgs[key].placeholders ?? {}).sort(), `${locale}:${key} usa marcador não declarado (ou declara sem usar)`);
    }
  }
});

test('toda chave usada no código existe nos dois idiomas', () => {
  const files = ['popup.js', 'options.js', 'background.js', 'icon-state.js', 'popup.html', 'options.html', 'manifest.json'];
  const used = new Set();
  for (const f of files) {
    const text = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    for (const re of [/\bt\('([A-Za-z0-9_]+)'/g, /getMessage\('([A-Za-z0-9_]+)'/g, /data-i18n(?:-placeholder)?="([A-Za-z0-9_]+)"/g, /name="i18n-title" content="([A-Za-z0-9_]+)"/g, /__MSG_([A-Za-z0-9_]+)__/g]) {
      for (const m of text.matchAll(re)) used.add(m[1]);
    }
  }
  assert.ok(used.size > 30, `poucas chaves encontradas (${used.size}): a busca pode estar quebrada`);
  for (const key of used) for (const l of LOCALES) assert.ok(messagesOf[l][key], `${l} não tem "${key}"`);
});

test('nome e descrição cabem nos limites da loja nos dois idiomas', () => {
  for (const l of LOCALES) {
    assert.ok(messagesOf[l].extName.message.length <= 75, `${l}: nome longo`);
    assert.ok(messagesOf[l].extDescription.message.length <= 132, `${l}: descrição com ${messagesOf[l].extDescription.message.length} caracteres`);
  }
  assert.equal(manifest().default_locale, 'en');
});

test('a dica do ícone sai em inglês para quem usa o navegador em inglês', () => {
  const tEN = makeT(messagesOf.en);
  const s = computeRaw({ configured: true, status: 'ok', queueLength: 0, nowPlaying: playing({ played: 64 }), now: NOW }, tEN);
  assert.equal(s.title, 'Scrobbles in 0:36');
  assert.equal(computeRaw({ configured: true, status: 'ok', queueLength: 3, now: NOW }, tEN).title, '3 songs in the queue');
  assert.equal(computeRaw({ configured: true, status: 'ok', queueLength: 1, now: NOW }, tEN).title, '1 song in the queue');
});
