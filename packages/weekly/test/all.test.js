import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FatalJobError, runAll, weekKey } from '../src/all.js';
import { createSender } from '../src/run-all.js';
import { createDataSource } from '../src/data.js';

const NOW = new Date('2026-12-06T23:00:00Z');
const sc = (artist, i = 0) => ({ artist, track: `t${i}`, cover_url: null, duration_s: 200, played_at: '2026-12-05T20:00:00Z' });
const week7 = Array.from({ length: 7 }, (_, i) => sc(`Banda ${i % 3}`, i));
const week2 = week7.slice(0, 2);

const render = async () => ({ image: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), mimeType: 'image/jpeg', width: 1080, height: 678, alt: 'montagem' });

const USERS = [
  { id: 'a', did: 'did:plc:aaa', handle: 'ana.bsky.social' },
  { id: 'b', did: 'did:plc:bbb', handle: 'bia.bsky.social' },
  { id: 'c', did: 'did:plc:ccc', handle: 'caio.bsky.social' },
];

function source(byUser = {}) {
  return {
    listWeeklyUsers: async () => USERS,
    scrobbles: async (id) => {
      const v = byUser[id];
      if (v instanceof Error) throw v;
      return v ?? week7;
    },
  };
}

const run = (over = {}) => runAll({ source: source(), send: async () => ({ status: 'posted' }), render, now: NOW, log: () => {}, ...over });

test('chave da semana é a data de Brasília, não a do UTC', () => {
  assert.equal(weekKey(new Date('2026-12-06T23:00:00Z')), '2026-12-06');
  assert.equal(weekKey(new Date('2026-12-07T01:00:00Z')), '2026-12-06', '22h de domingo em Brasília ainda é domingo');
  assert.equal(weekKey(new Date('2026-12-07T03:00:00Z')), '2026-12-07');
});

test('publica para cada pessoa com músicas suficientes e conta o resto', async () => {
  const sent = [];
  const r = await run({
    publish: true,
    source: source({ b: week2 }),
    send: async (p) => (sent.push(p), { status: 'posted' }),
  });
  assert.equal(r.users, 3);
  assert.equal(r.posted, 2);
  assert.equal(r.skipped, 1, 'a pessoa com 2 músicas é pulada');
  assert.deepEqual(sent.map((p) => p.did), ['did:plc:aaa', 'did:plc:ccc']);
  assert.equal(r.week, '2026-12-06');
});

test('o payload tem tudo que a função que publica exige', async () => {
  const sent = [];
  await run({ publish: true, send: async (p) => (sent.push(p), { status: 'posted' }) });
  const p = sent[0];
  assert.deepEqual(Object.keys(p).sort(), ['alt', 'did', 'height', 'imageB64', 'text', 'week', 'width']);
  assert.equal(p.week, '2026-12-06');
  assert.equal(p.width, 1080);
  assert.deepEqual(Buffer.from(p.imageB64, 'base64'), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
  assert.match(p.text, /Minha semana/);
});

test('sem publish só conta rascunhos e nunca chama a função que publica', async () => {
  let called = 0;
  const r = await run({ publish: false, send: async () => (called++, { status: 'posted' }) });
  assert.equal(called, 0);
  assert.equal(r.drafts, 3);
  assert.equal(r.posted, 0);
});

test('traduz cada resultado da função que publica', async () => {
  const statuses = ['posted', 'already_posted', 'reauth'];
  let i = 0;
  const r = await run({ publish: true, send: async () => ({ status: statuses[i++] }) });
  assert.deepEqual([r.posted, r.already, r.reauth, r.failed], [1, 1, 1, 0]);
  const other = await run({ publish: true, send: async () => ({ status: 'qualquer-coisa' }) });
  assert.equal(other.failed, 3, 'status desconhecido conta como falha, nunca como sucesso');
});

test('uma pessoa que falha não impede as outras', async () => {
  const sent = [];
  const logs = [];
  const r = await run({
    publish: true,
    source: source({ a: new Error('banco fora do ar') }),
    send: async (p) => (sent.push(p.did), { status: 'posted' }),
    log: (m) => logs.push(m),
  });
  assert.equal(r.failed, 1);
  assert.equal(r.posted, 2);
  assert.deepEqual(sent, ['did:plc:bbb', 'did:plc:ccc']);
});

test('o log nunca traz nome, handle ou DID (o log do Actions é público)', async () => {
  const logs = [];
  await run({
    publish: true,
    source: source({ a: new Error('falha em did:plc:aaa ana.bsky.social') }),
    log: (m) => logs.push(m),
  });
  // a mensagem do erro pode conter identificadores vindos de fora; o job precisa filtrá-los
  const text = logs.join(' ');
  assert.ok(!/did:plc|bsky\.social/.test(text), text);
});

test('erro fatal interrompe a execução inteira em vez de virar "falha de uma pessoa"', async () => {
  let calls = 0;
  await assert.rejects(
    run({ publish: true, send: async () => { calls++; throw new FatalJobError('segredo recusado'); } }),
    FatalJobError,
  );
  assert.equal(calls, 1, 'não insiste com as outras pessoas');
});

test('lista vazia: nada a fazer, sem erro', async () => {
  const r = await run({ source: { listWeeklyUsers: async () => [], scrobbles: async () => [] }, publish: true });
  assert.deepEqual({ users: r.users, posted: r.posted, failed: r.failed }, { users: 0, posted: 0, failed: 0 });
});

// ---------- envio para a função ----------
function senderWith(responder) {
  const calls = [];
  const send = createSender({
    baseUrl: 'https://p.supabase.co/functions/v1/auth',
    secret: 'segredo-do-job',
    fetchImpl: async (url, init) => (calls.push({ url, init }), responder(url, init)),
  });
  return { send, calls };
}
const reply = (status, body = {}) => () => new Response(JSON.stringify(body), { status });

test('envio: chama /internal/post com o segredo no cabeçalho e o corpo em JSON', async () => {
  const { send, calls } = senderWith(reply(200, { status: 'posted' }));
  const r = await send({ did: 'did:plc:aaa', week: '2026-12-06' });
  assert.deepEqual(r, { status: 'posted', http: 200 });
  assert.equal(calls[0].url, 'https://p.supabase.co/functions/v1/auth/internal/post');
  assert.equal(calls[0].init.headers['x-job-secret'], 'segredo-do-job');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(JSON.parse(calls[0].init.body).did, 'did:plc:aaa');
});

test('envio: 409 vira reauth e 502 vira falha de uma pessoa', async () => {
  assert.equal((await senderWith(reply(409, { status: 'reauth' })).send({})).status, 'reauth');
  assert.equal((await senderWith(reply(502, { status: 'failed' })).send({})).status, 'failed');
  assert.equal((await senderWith(reply(500, {})).send({})).status, 'failed', 'corpo sem status vira falha');
});

test('envio: segredo recusado, função inexistente ou recurso desligado são fatais', async () => {
  for (const status of [401, 404, 503]) {
    await assert.rejects(senderWith(reply(status)).send({}), FatalJobError, String(status));
  }
});

test('envio: erro de rede NÃO é fatal (conta como falha daquela pessoa)', async () => {
  const send = createSender({ baseUrl: 'https://x', secret: 's', fetchImpl: async () => { throw new Error('rede caiu'); } });
  await assert.rejects(send({}), (e) => !(e instanceof FatalJobError));
  const r = await run({ publish: true, send });
  assert.equal(r.failed, 3);
});

// ---------- fonte de dados ----------
test('lista as pessoas com o post ligado pela API REST', async () => {
  const urls = [];
  const fetchImpl = async (url) => (urls.push(url), new Response(JSON.stringify(USERS), { status: 200 }));
  const src = createDataSource({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'k', fetchImpl });
  assert.equal((await src.listWeeklyUsers()).length, 3);
  assert.match(urls[0], /users\?weekly_post=eq\.true&select=id,did,handle/);
});


test('o job usa o idioma de cada pessoa (sem idioma, português)', async () => {
  const sent = [];
  const users = [{ id: 'a', did: 'did:plc:aaa', post_lang: 'en' }, { id: 'b', did: 'did:plc:bbb', post_lang: 'pt' }, { id: 'c', did: 'did:plc:ccc' }];
  await runAll({
    source: { listWeeklyUsers: async () => users, scrobbles: async () => week7 },
    send: async (p) => (sent.push(p), { status: 'posted' }),
    render, now: NOW, log: () => {}, publish: true,
  });
  assert.match(sent[0].text, /^My week on YouTube Music/);
  assert.match(sent[1].text, /^Minha semana no YouTube Music/);
  assert.match(sent[2].text, /^Minha semana no YouTube Music/);
});

test('a fonte de dados pede o idioma do post junto', async () => {
  const urls = [];
  const fetchImpl = async (url) => (urls.push(url), new Response('[]', { status: 200 }));
  const src = createDataSource({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'k', fetchImpl });
  await src.listWeeklyUsers();
  await src.findUser('did:plc:x');
  assert.ok(urls.every((u) => u.includes('post_lang')));
});
