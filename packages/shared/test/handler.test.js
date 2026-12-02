import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createHandler } from '../../../supabase/functions/_shared/handler.js';

const TOKEN = 'sc_token-de-teste';
const TOKEN_HASH = createHash('sha256').update(TOKEN).digest('hex');
const BASE = 'https://projeto.supabase.co';

/** Simula o REST do Supabase e guarda o que foi chamado. */
function fakeSupabase({ userId = 'u1', insertStatus = 201 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('/rest/v1/users')) {
      const known = url.includes(`token_hash=eq.${TOKEN_HASH}`);
      return new Response(JSON.stringify(known && userId ? [{ id: userId }] : []), { status: 200 });
    }
    if (url.includes('/rest/v1/scrobbles')) return new Response(null, { status: insertStatus });
    return new Response('?', { status: 500 });
  };
  return { fetchImpl, calls };
}

const handlerWith = (opts) => {
  const fake = fakeSupabase(opts);
  const handle = createHandler({ supabaseUrl: BASE, serviceKey: 'service-key', fetchImpl: fake.fetchImpl });
  return { handle, calls: fake.calls };
};

const post = (path, body, token = TOKEN) =>
  new Request(`https://x.supabase.co/functions/v1${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const valid = { artist: 'Banda Alfa', track: 'Música', playedAt: '2026-11-30T20:00:00Z', durationS: 200 };

test('grava um scrobble válido e usa o hash do token, nunca o token', async () => {
  const { handle, calls } = handlerWith();
  const res = await handle(post('/api/scrobble', valid));
  assert.equal(res.status, 201);

  const lookup = calls.find((c) => c.url.includes('/rest/v1/users'));
  assert.ok(lookup.url.includes(TOKEN_HASH));
  assert.ok(!lookup.url.includes(TOKEN));

  const insert = calls.find((c) => c.url.includes('/rest/v1/scrobbles'));
  assert.ok(insert.url.includes('on_conflict=user_id,played_at,artist,track'));
  assert.equal(insert.init.headers.prefer, 'resolution=ignore-duplicates,return=minimal');
  assert.deepEqual(
    { user_id: JSON.parse(insert.init.body).user_id, artist: JSON.parse(insert.init.body).artist },
    { user_id: 'u1', artist: 'Banda Alfa' },
  );
});

test('aceita as três formas de caminho que a função pode receber', async () => {
  const { handle } = handlerWith();
  for (const path of ['/scrobble', '/api/scrobble', '/functions/v1/api/scrobble']) {
    const req = new Request(`https://x.supabase.co${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify(valid),
    });
    assert.equal((await handle(req)).status, 201, path);
  }
});

test('401 sem token e com token desconhecido', async () => {
  const { handle } = handlerWith();
  assert.equal((await handle(post('/api/scrobble', valid, null))).status, 401);
  assert.equal((await handle(post('/api/scrobble', valid, 'outro-token'))).status, 401);
});

test('400 para JSON quebrado e para dados inválidos', async () => {
  const { handle } = handlerWith();
  assert.equal((await handle(post('/api/scrobble', '{quebrado'))).status, 400);
  assert.equal((await handle(post('/api/scrobble', { track: 'x' }))).status, 400);
});

test('413 para corpo grande demais', async () => {
  const { handle } = handlerWith();
  const res = await handle(post('/api/scrobble', JSON.stringify({ ...valid, album: 'x'.repeat(5000) })));
  assert.equal(res.status, 413);
});

test('502 quando o banco recusa a gravação', async () => {
  const { handle } = handlerWith({ insertStatus: 500 });
  assert.equal((await handle(post('/api/scrobble', valid))).status, 502);
});

test('/health responde e rota desconhecida dá 404', async () => {
  const { handle } = handlerWith();
  const ok = await handle(new Request('https://x.supabase.co/functions/v1/api/health'));
  assert.equal(ok.status, 200);
  const nope = await handle(new Request('https://x.supabase.co/functions/v1/api/nada'));
  assert.equal(nope.status, 404);
});
