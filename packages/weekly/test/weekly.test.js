import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateWeek, buildSummary, formatListening } from '../src/aggregate.js';
import { formatRange, weekWindow } from '../src/week.js';
import { buildPostText, countGraphemes } from '../src/text.js';
import { publishPost } from '../src/bluesky.js';
import { createDataSource } from '../src/data.js';
import { runWeekly } from '../src/weekly.js';

const sc = (artist, over = {}) => ({
  artist,
  track: 't',
  cover_url: null,
  duration_s: 200,
  played_at: '2026-11-30T20:00:00Z',
  ...over,
});

test('agrupa artistas ignorando maiúsculas e ordena por plays', () => {
  const r = aggregateWeek([sc('Banda B'), sc('banda a'), sc('Banda A'), sc('Banda A')]);
  assert.deepEqual(r.artists.map((a) => [a.name, a.plays]), [['Banda A', 3], ['Banda B', 1]]);
  assert.equal(r.totalTracks, 4);
  assert.equal(r.totalSeconds, 800);
});

test('grafias empatadas: fica a primeira que apareceu', () => {
  const r = aggregateWeek([sc('banda a'), sc('Banda A')]);
  assert.equal(r.artists[0].name, 'banda a');
});

test('usa a grafia mais frequente e a capa mais frequente', () => {
  const r = aggregateWeek([
    sc('Banda A', { cover_url: 'https://c/1.jpg' }),
    sc('banda a', { cover_url: 'https://c/2.jpg' }),
    sc('Banda A', { cover_url: 'https://c/2.jpg' }),
  ]);
  assert.equal(r.artists[0].name, 'Banda A');
  assert.equal(r.artists[0].cover, 'https://c/2.jpg');
});

test('empate em plays: o ouvido mais recentemente vem primeiro', () => {
  const r = aggregateWeek([
    sc('Antiga', { played_at: '2026-11-25T10:00:00Z' }),
    sc('Recente', { played_at: '2026-11-30T10:00:00Z' }),
  ]);
  assert.deepEqual(r.artists.map((a) => a.name), ['Recente', 'Antiga']);
});

test('artista sem nenhuma capa fica com cover undefined', () => {
  assert.equal(aggregateWeek([sc('X')]).artists[0].cover, undefined);
});

test('resumo de escuta em minutos e em horas', () => {
  assert.equal(formatListening(45 * 60), '45 min de escuta');
  assert.equal(formatListening(9 * 3600 + 12 * 60), '9h12 de escuta');
  assert.equal(buildSummary({ totalTracks: 142, totalSeconds: 9 * 3600 + 12 * 60 }), '142 músicas · 9h12 de escuta');
  assert.equal(buildSummary({ totalTracks: 1, totalSeconds: 300 }), '1 música · 5 min de escuta');
});

test('rótulo da semana: mesmo mês e virada de mês', () => {
  assert.equal(formatRange(new Date('2026-11-30T15:00:00Z')), '24 a 30 nov');
  assert.equal(formatRange(new Date('2026-12-04T15:00:00Z')), '28 nov a 4 dez');
});

test('janela de 7 dias termina em "agora"', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const { since, until } = weekWindow(now);
  assert.equal(until, now);
  assert.equal(since.toISOString(), '2026-11-24T00:00:00.000Z');
});

test('tempo de escuta: cada música vale no máximo o intervalo até a próxima começar', () => {
  // album sem pausa entre faixas: a extensão antiga gravava a duração acumulada
  const at = (min) => new Date(Date.UTC(2026, 11, 2, 15, min)).toISOString();
  const r = aggregateWeek([
    { artist: 'Q', played_at: at(0), duration_s: 300 },
    { artist: 'Q', played_at: at(5), duration_s: 660 }, // gravou 11 min, mas a próxima veio 5 min depois
    { artist: 'Q', played_at: at(10), duration_s: 240 },
    { artist: 'Q', played_at: at(60), duration_s: 200 }, // última: vale a duração gravada
  ]);
  assert.equal(r.totalSeconds, 300 + 300 + 240 + 200);
});

test('tempo de escuta não depende da ordem em que os scrobbles chegam', () => {
  const at = (min) => new Date(Date.UTC(2026, 11, 2, 15, min)).toISOString();
  const r = aggregateWeek([
    { artist: 'Q', played_at: at(5), duration_s: 660 },
    { artist: 'Q', played_at: at(0), duration_s: 300 },
    { artist: 'Q', played_at: at(10), duration_s: 240 },
  ]);
  assert.equal(r.totalSeconds, 300 + 300 + 240);
});

test('texto do post cabe em 300 caracteres mesmo com nomes enormes', () => {
  const big = 'A'.repeat(200);
  const text = buildPostText({
    summary: '142 músicas · 9h12 de escuta',
    artists: [{ name: big, plays: 9 }, { name: big, plays: 8 }, { name: big, plays: 7 }],
    profileUrl: 'https://exemplo.com/perfil',
  });
  assert.ok(countGraphemes(text) <= 300);
  assert.match(text, /142 músicas/);
  assert.match(text, /exemplo\.com\/perfil/);
});

test('texto normal traz os três primeiros e o resumo', () => {
  const text = buildPostText({
    summary: 'S',
    artists: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, plays: 9 - i })),
  });
  assert.equal(text, 'Minha semana no YouTube Music 🎧\n1. A (9)\n2. B (8)\n3. C (7)\nS\nvia @scrobblethis.bsky.social');
});

test('a assinatura com o perfil do scrobble this nunca sai, nem quando o texto é cortado', () => {
  const big = 'A'.repeat(200);
  const text = buildPostText({ summary: 'S', artists: [{ name: big, plays: 9 }, { name: big, plays: 8 }], lang: 'en' });
  assert.ok(text.endsWith('\nvia @scrobblethis.bsky.social'));
  assert.ok(countGraphemes(text) <= 300);
});

test('publishPost envia a imagem com alt cortado e aspectRatio', async () => {
  const calls = {};
  const agent = {
    uploadBlob: async (bytes, opts) => ((calls.upload = { bytes, opts }), { data: { blob: { ref: 'blob-1' } } }),
    post: async (record) => ((calls.post = record), { uri: 'at://x/post/1' }),
    resolveHandle: async () => assert.fail('não deveria resolver menções'),
  };
  const res = await publishPost(agent, {
    text: 'oi https://exemplo.com',
    image: Buffer.from('jpg'),
    mimeType: 'image/jpeg',
    alt: 'a'.repeat(5000),
    width: 1080,
    height: 935,
  });
  assert.equal(res.uri, 'at://x/post/1');
  assert.deepEqual(calls.upload.opts, { encoding: 'image/jpeg' });
  const [img] = calls.post.embed.images;
  assert.equal(calls.post.embed.$type, 'app.bsky.embed.images');
  assert.equal(img.alt.length, 1000);
  assert.deepEqual(img.aspectRatio, { width: 1080, height: 935 });
  assert.deepEqual(img.image, { ref: 'blob-1' });
  assert.ok(calls.post.facets?.length >= 1, 'o link deve virar facet clicável');
});

test('fonte de dados pagina de 1000 em 1000', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    const offset = Number(new URL(url).searchParams.get('offset'));
    const n = offset === 0 ? 1000 : 3;
    return new Response(JSON.stringify(Array.from({ length: n }, () => sc('X'))), { status: 200 });
  };
  const src = createDataSource({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'k', fetchImpl });
  const rows = await src.scrobbles('u1', new Date('2026-11-24T00:00:00Z'), new Date('2026-12-01T00:00:00Z'));
  assert.equal(rows.length, 1003);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /played_at=gte\.2026-11-24/);
});

test('findUser procura por DID quando recebe um DID e por handle nos outros casos', async () => {
  const urls = [];
  const fetchImpl = async (url) => (urls.push(url), new Response(JSON.stringify([{ id: 'u1', handle: 'x' }]), { status: 200 }));
  const src = createDataSource({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'k', fetchImpl });
  assert.deepEqual(await src.findUser('did:plc:abc123'), { id: 'u1', handle: 'x' });
  await src.findUser('fulano.bsky.social');
  assert.match(urls[0], /users\?did=eq\.did%3Aplc%3Aabc123&/);
  assert.match(urls[1], /users\?handle=eq\.fulano\.bsky\.social&/);
});

test('fonte de dados falha com mensagem clara e sem vazar a chave', async () => {
  const fetchImpl = async () => new Response('x', { status: 500 });
  const src = createDataSource({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'SEGREDO', fetchImpl });
  await assert.rejects(src.findUser('a'), (e) => /supabase 500/.test(e.message) && !e.message.includes('SEGREDO'));
});

// --- fluxo completo ---
const fakeRender = async ({ artists }) => ({
  image: Buffer.from('img'),
  mimeType: 'image/jpeg',
  width: 1080,
  height: 935,
  alt: `alt ${artists.length}`,
});

const sourceWith = (rows, user = { id: 'u1' }) => ({
  findUser: async () => user,
  scrobbles: async () => rows,
});

const week = Array.from({ length: 6 }, (_, i) => sc(`Banda ${i % 3}`));

test('sem publish gera rascunho e NÃO chama post', async () => {
  let posted = false;
  const r = await runWeekly({
    source: sourceWith(week),
    handle: 'eu',
    render: fakeRender,
    post: async () => ((posted = true), {}),
  });
  assert.equal(r.status, 'draft');
  assert.equal(posted, false);
  assert.match(r.text, /Minha semana/);
});

test('com publish chama post com texto e imagem', async () => {
  let payload;
  const r = await runWeekly({
    source: sourceWith(week),
    handle: 'eu',
    publish: true,
    render: fakeRender,
    post: async (p) => ((payload = p), { uri: 'at://x/1' }),
  });
  assert.equal(r.status, 'published');
  assert.equal(r.postUri, 'at://x/1');
  assert.equal(payload.width, 1080);
  assert.ok(payload.text.includes('Banda'));
});

test('semana com poucas músicas pula, mesmo com publish', async () => {
  let posted = false;
  const r = await runWeekly({
    source: sourceWith(week.slice(0, 2)),
    handle: 'eu',
    publish: true,
    render: fakeRender,
    post: async () => ((posted = true), {}),
  });
  assert.equal(r.status, 'skipped');
  assert.match(r.reason, /só 2 músicas/);
  assert.equal(posted, false);
});

test('usuário inexistente pula sem erro', async () => {
  const r = await runWeekly({ source: sourceWith([], null), handle: 'ninguem', render: fakeRender });
  assert.equal(r.status, 'skipped');
  assert.match(r.reason, /não encontrado/);
});

test('publish sem função post é erro de programação, não post silencioso', async () => {
  await assert.rejects(
    runWeekly({ source: sourceWith(week), handle: 'eu', publish: true, render: fakeRender }),
    /exige a função post/,
  );
});


// ---------- post em inglês ----------
import { buildWeeklyPost } from '../src/weekly.js';
import { buildAltText } from '@scrobbler/collage';

test('resumo, período e tempo de escuta em inglês', () => {
  assert.equal(buildSummary({ totalTracks: 142, totalSeconds: 9 * 3600 + 12 * 60 }, 'en'), '142 songs · 9h 12m of listening');
  assert.equal(buildSummary({ totalTracks: 1, totalSeconds: 300 }, 'en'), '1 song · 5 min of listening');
  assert.equal(formatRange(new Date('2026-11-30T15:00:00Z'), 'America/Sao_Paulo', 'en'), 'Nov 24 to 30');
  assert.equal(formatRange(new Date('2026-12-04T15:00:00Z'), 'America/Sao_Paulo', 'en'), 'Nov 28 to Dec 4');
});

test('texto do post em inglês e o padrão continua português', () => {
  const artists = [{ name: 'A', plays: 3 }];
  assert.match(buildPostText({ summary: 'S', artists, lang: 'en' }), /^My week on YouTube Music 🎧/);
  assert.match(buildPostText({ summary: 'S', artists }), /^Minha semana no YouTube Music 🎧/);
  assert.match(buildPostText({ summary: 'S', artists, lang: 'xx' }), /^Minha semana/, 'idioma desconhecido cai no padrão');
});

test('texto alternativo da montagem em inglês', () => {
  assert.equal(buildAltText([{ name: 'A', plays: 2 }, { name: 'B', plays: 1 }], 'Nov 24 to 30', 'en'), 'Collage of the most-played artists (Nov 24 to 30): 1. A, 2 plays; 2. B, 1 play.');
});

test('buildWeeklyPost passa o idioma para a montagem e para o texto', async () => {
  let renderArgs;
  const render = async (args) => ((renderArgs = args), { image: Buffer.from('x'), mimeType: 'image/jpeg', width: 1, height: 1, alt: 'a' });
  const built = await buildWeeklyPost({ scrobbles: week, until: new Date('2026-11-30T15:00:00Z'), render, lang: 'en' });
  assert.equal(renderArgs.lang, 'en');
  assert.equal(renderArgs.rangeLabel, 'Nov 24 to 30');
  assert.match(renderArgs.summary, /songs/);
  assert.match(built.text, /^My week on YouTube Music/);
});

test('runWeekly usa o idioma guardado do usuário', async () => {
  let renderArgs;
  const render = async (args) => ((renderArgs = args), { image: Buffer.from('x'), mimeType: 'image/jpeg', width: 1, height: 1, alt: 'a' });
  const r = await runWeekly({ source: sourceWith(week, { id: 'u1', post_lang: 'en' }), handle: 'eu', render });
  assert.equal(renderArgs.lang, 'en');
  assert.match(r.text, /^My week/);
});
