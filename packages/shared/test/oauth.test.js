import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSafeUrl, createGuardedFetch } from '../../../supabase/functions/_shared/oauth/guarded-fetch.js';
import { createStateStore, createStateDb, createMemoryStore } from '../../../supabase/functions/_shared/oauth/stores.js';
import { createAuthHandler, normalizeHandle } from '../../../supabase/functions/_shared/oauth/handler.js';

// ---------- filtro de requisições ----------
test('só deixa passar HTTPS público na porta padrão', () => {
  assert.equal(isSafeUrl('https://bsky.social/xrpc/x'), true);
  assert.equal(isSafeUrl('https://pds.exemplo.com.br/'), true);
});

test('bloqueia endereços internos, IPs literais e esquemas inseguros', () => {
  const bad = [
    'http://bsky.social/',
    'https://localhost/',
    'https://127.0.0.1/',
    'https://10.0.0.5/',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/',
    'https://0x7f000001/',
    'https://servidor/',
    'https://api.internal/',
    'https://nas.local/',
    'https://exemplo.com:8443/',
    'https://user:senha@exemplo.com/',
    'file:///etc/passwd',
    'not a url',
  ];
  for (const u of bad) assert.equal(isSafeUrl(u), false, u);
});

test('fetch protegido barra o alvo ruim sem chamar a rede', async () => {
  let called = false;
  const guarded = createGuardedFetch(async () => ((called = true), new Response('x')));
  await assert.rejects(guarded('https://169.254.169.254/'), /bloqueada/);
  assert.equal(called, false);
});

test('fetch protegido não segue redirecionamento', async () => {
  const guarded = createGuardedFetch(async () => new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/' } }));
  await assert.rejects(guarded('https://bsky.social/'), /redirecionamento/);
});

test('fetch protegido repassa redirect manual e aceita Request', async () => {
  let seen;
  const guarded = createGuardedFetch(async (_i, init) => ((seen = init), new Response('ok')));
  const res = await guarded(new Request('https://bsky.social/x'));
  assert.equal(await res.text(), 'ok');
  assert.equal(seen.redirect, 'manual');
});

// ---------- armazenamento do estado ----------
function memoryDb(initialNow = Date.now()) {
  const rows = new Map();
  let clock = initialNow;
  return {
    rows,
    tick: (ms) => (clock += ms),
    now: () => clock,
    upsert: async (k, v) => void rows.set(k, { value: v, created_at: new Date(clock).toISOString() }),
    read: async (k) => rows.get(k) ?? null,
    remove: async (k) => void rows.delete(k),
  };
}

test('estado: grava a chave DPoP como JWK e devolve como objeto', async () => {
  const db = memoryDb();
  const store = createStateStore({ db, now: db.now, importKey: async (jwk) => ({ imported: jwk }) });
  const dpopKey = { privateJwk: { kty: 'EC', d: 'segredo', kid: 'k1' } };
  await store.set('abc', { iss: 'https://bsky.social', verifier: 'v', authMethod: 'none', dpopKey });

  assert.deepEqual(db.rows.get('abc').value.dpopJwk, dpopKey.privateJwk);
  assert.equal(db.rows.get('abc').value.dpopKey, undefined, 'o objeto da chave não pode ir ao banco');

  const back = await store.get('abc');
  assert.equal(back.iss, 'https://bsky.social');
  assert.deepEqual(back.dpopKey, { imported: dpopKey.privateJwk });
});

test('estado: expira depois do prazo e some do banco', async () => {
  const db = memoryDb();
  const store = createStateStore({ db, now: db.now, ttlMs: 10 * 60_000, importKey: async (j) => j });
  await store.set('x', { iss: 'i', verifier: 'v', authMethod: 'none', dpopKey: { privateJwk: {} } });
  db.tick(9 * 60_000);
  assert.ok(await store.get('x'), 'ainda vale aos 9 minutos');
  db.tick(2 * 60_000);
  assert.equal(await store.get('x'), undefined);
  assert.equal(db.rows.has('x'), false);
});

test('estado: chave inexistente devolve undefined e del apaga', async () => {
  const db = memoryDb();
  const store = createStateStore({ db, now: db.now, importKey: async (j) => j });
  assert.equal(await store.get('nada'), undefined);
  await store.set('k', { iss: 'i', verifier: 'v', authMethod: 'none', dpopKey: { privateJwk: {} } });
  await store.del('k');
  assert.equal(db.rows.has('k'), false);
});

test('banco do estado usa a API REST com a chave de serviço e codifica a chave', async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => (calls.push({ url, init }), new Response('[]', { status: 200 }));
  const db = createStateDb({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'svc', fetchImpl });
  await db.read('a/b?c');
  assert.match(calls[0].url, /oauth_state\?key=eq\.a%2Fb%3Fc&select=value,created_at&limit=1/);
  assert.equal(calls[0].init.headers.apikey, 'svc');
  await db.purge('2026-12-02T10:00:00.000Z');
  assert.match(calls[1].url, /created_at=lt\.2026-12-02T10%3A00%3A00\.000Z/);
  assert.equal(calls[1].init.method, 'DELETE');
});

test('banco do estado falha com mensagem que não vaza a chave', async () => {
  const db = createStateDb({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'SEGREDO', fetchImpl: async () => new Response('x', { status: 500 }) });
  await assert.rejects(db.read('k'), (e) => /500/.test(e.message) && !e.message.includes('SEGREDO'));
});

test('armazenamento em memória guarda e apaga', () => {
  const s = createMemoryStore();
  s.set('a', 1);
  assert.equal(s.get('a'), 1);
  s.del('a');
  assert.equal(s.get('a'), undefined);
});

// ---------- rotas do login ----------
test('handle: normaliza e rejeita o que não é um handle', () => {
  assert.equal(normalizeHandle('  @Fulano.Bsky.Social '), 'fulano.bsky.social');
  for (const bad of ['', 'fulano', 'a b.com', 'https://x.com', 'did:plc:abc', '.com', 'x..com', null, 'a.b'.repeat(200)]) {
    assert.equal(normalizeHandle(bad), null, String(bad).slice(0, 20));
  }
});

const mkClient = (over = {}) => ({
  authorize: async (handle, opts) => new URL(`https://bsky.social/oauth/authorize?h=${handle}&scope=${opts.scope}`),
  callback: async () => ({ session: { did: 'did:plc:abc123', signOut: async () => {} }, state: null }),
  ...over,
});
const handlerWith = (client, extra = {}) =>
  createAuthHandler({ client, lookupHandle: async () => 'fulano.bsky.social', log: () => {}, ...extra });
const get = (path) => new Request(`https://p.supabase.co/functions/v1/auth${path}`);

test('login redireciona ao Bluesky pedindo só o escopo atproto', async () => {
  let seen;
  const h = handlerWith(mkClient({ authorize: async (handle, opts) => ((seen = { handle, opts }), new URL('https://bsky.social/oauth/authorize')) }));
  const res = await h(get('/login?handle=@Fulano.bsky.social'));
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://bsky.social/oauth/authorize');
  assert.deepEqual(seen, { handle: 'fulano.bsky.social', opts: { scope: 'atproto' } });
});

test('login recusa handle inválido sem chamar o Bluesky', async () => {
  let called = false;
  const h = handlerWith(mkClient({ authorize: async () => ((called = true), new URL('https://x.com')) }));
  const res = await h(get('/login?handle=nao_e_handle'));
  assert.equal(res.status, 400);
  assert.equal(called, false);
});

test('login: falha do Bluesky vira 502 genérico, sem detalhe interno', async () => {
  const h = handlerWith(mkClient({ authorize: async () => { throw new Error('detalhe interno https://10.0.0.1'); } }));
  const res = await h(get('/login?handle=a.bsky.social'));
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { ok: false, error: 'login_indisponivel' });
});

test('login limpa estados antigos antes de começar', async () => {
  let purged = 0;
  const h = handlerWith(mkClient(), { purgeOldStates: async () => void purged++ });
  await h(get('/login?handle=a.bsky.social'));
  assert.equal(purged, 1);
});

test('callback bem-sucedido devolve o DID verificado e encerra a sessão', async () => {
  let signedOut = false;
  const h = handlerWith(mkClient({
    callback: async () => ({ session: { did: 'did:plc:abc123', signOut: async () => void (signedOut = true) }, state: null }),
  }));
  const res = await h(get('/callback?code=x&state=y&iss=https%3A%2F%2Fbsky.social'));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, did: 'did:plc:abc123', handle: 'fulano.bsky.social' });
  assert.equal(signedOut, true, 'com escopo só de identidade nenhuma sessão deve ficar viva');
});

test('callback: falha ao encerrar a sessão ou ao buscar o handle não derruba o login', async () => {
  const h = createAuthHandler({
    client: mkClient({ callback: async () => ({ session: { did: 'did:plc:abc123', signOut: async () => { throw new Error('x'); } } }) }),
    lookupHandle: async () => { throw new Error('fora do ar'); },
    log: () => {},
  });
  const body = await (await h(get('/callback?code=x&state=y'))).json();
  assert.deepEqual(body, { ok: true, did: 'did:plc:abc123', handle: null });
});

test('callback: a verificação da biblioteca falhou, então não há login', async () => {
  const logs = [];
  const h = handlerWith(mkClient({ callback: async () => { throw Object.assign(new Error('sub inválido'), { name: 'OAuthCallbackError' }); } }), { log: (...a) => logs.push(a.join(' ')) });
  const res = await h(get('/callback?code=SEGREDO123&state=y'));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { ok: false, error: 'login_falhou' });
  assert.ok(!logs.join(' ').includes('SEGREDO123'), 'o código de autorização não pode ir para o log');
});

test('callback: pessoa recusou no Bluesky', async () => {
  let called = false;
  const h = handlerWith(mkClient({ callback: async () => ((called = true), {}) }));
  const res = await h(get('/callback?error=access_denied&state=y'));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { ok: false, error: 'login_cancelado' });
  assert.equal(called, false);
});

test('rotas: só GET, health responde e o resto é 404', async () => {
  const h = handlerWith(mkClient());
  assert.equal((await h(new Request('https://p.supabase.co/functions/v1/auth/login', { method: 'POST' }))).status, 405);
  assert.equal((await h(get('/health'))).status, 200);
  assert.equal((await h(get('/qualquer'))).status, 404);
});
