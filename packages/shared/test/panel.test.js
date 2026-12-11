import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createPanel } from '../../../supabase/functions/_shared/oauth/panel.js';
import { createUserDb } from '../../../supabase/functions/_shared/oauth/user-db.js';
import { createAuthHandler } from '../../../supabase/functions/_shared/oauth/handler.js';

const SITE = 'https://kardelly.github.io/scrobble-this';
const sha = (s) => createHash('sha256').update(s).digest('hex');

/** Banco falso em memória com a mesma interface do user-db. */
function fakeDb() {
  const users = new Map();
  const sessions = new Map();
  const calls = { purge: 0 };
  let seq = 0;
  return {
    users, sessions, calls,
    upsertUser: async ({ did, handle }) => {
      let u = [...users.values()].find((x) => x.did === did);
      if (!u) { u = { id: `u${++seq}`, did, handle: null, created_at: '2026-12-02T10:00:00Z', token_hash: null }; users.set(u.id, u); }
      if (handle) u.handle = handle;
      return { id: u.id };
    },
    getUser: async (id) => { const u = users.get(id); return u ? { id: u.id, did: u.did, handle: u.handle, created_at: u.created_at, has_token: u.token_hash != null } : null; },
    setTokenHash: async (id, h) => void (users.get(id).token_hash = h),
    deleteUser: async (id) => { users.delete(id); for (const [k, s] of sessions) if (s.user_id === id) sessions.delete(k); },
    createSession: async ({ userId, tokenHash, expiresAt }) => void sessions.set(tokenHash, { user_id: userId, expires_at: expiresAt }),
    findSession: async (h) => sessions.get(h) ?? null,
    deleteSession: async (h) => void sessions.delete(h),
    purgeSessions: async () => void calls.purge++,
    scrobbleStats: async () => ({ total: 7, last: '2026-12-02T11:00:00Z' }),
    getWeekly: async () => ({ enabled: false, connected: false, error: null, last_posted_at: null }),
    getTeal: async () => ({ enabled: false, connected: false, error: null, since: null, last_sent_at: null }),
    setWeekly: async () => {},
    deleteSessionByDid: async () => {},
    listCalls: [],
    scrobbleRows: [],
    async listScrobbles(userId, opts) {
      this.listCalls.push({ userId, ...opts });
      return this.scrobbleRows.slice(0, opts.limit);
    },
  };
}

function setup({ nowMs = Date.parse('2026-12-02T12:00:00Z') } = {}) {
  const db = fakeDb();
  const clock = { now: nowMs };
  let counter = 0;
  const randomBytes = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + ++counter) % 256);
  const panel = createPanel({ db, siteUrl: SITE, now: () => clock.now, randomBytes });
  return { db, panel, clock };
}

async function login(ctx, did = 'did:plc:abc', handle = 'fulano.bsky.social') {
  const res = await ctx.panel.finishLogin({ did, handle });
  const token = new URL(res.headers.get('location')).hash.slice(3);
  return { res, token };
}

const call = (ctx, method, route, { token, origin = 'https://kardelly.github.io', body } = {}) =>
  ctx.panel.handle(
    new Request(`https://p.supabase.co/functions/v1/auth${route}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(origin ? { origin } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
    route.split('?')[0], // o roteador passa só o caminho; a query fica na URL da requisição
  );

test('login cria o usuário e uma sessão, e volta ao painel com o token no fragmento', async () => {
  const ctx = setup();
  const { res, token } = await login(ctx);
  assert.equal(res.status, 302);
  assert.ok(res.headers.get('location').startsWith(`${SITE}/painel.html#s=ps_`));
  assert.equal(new URL(res.headers.get('location')).search, '', 'o token não pode ir na query, que o servidor veria');
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const [hash, session] = [...ctx.db.sessions.entries()][0];
  assert.equal(hash, sha(token), 'o banco guarda o hash');
  assert.notEqual(hash, token);
  assert.equal(Date.parse(session.expires_at) - ctx.clock.now, 30 * 24 * 60 * 60_000, 'sessão dura 30 dias');
  assert.equal(ctx.db.calls.purge, 1, 'limpa sessões vencidas');
  assert.equal([...ctx.db.users.values()][0].handle, 'fulano.bsky.social');
});

test('entrar de novo com o mesmo DID reaproveita o usuário e mantém o token já gerado', async () => {
  const ctx = setup();
  await login(ctx);
  const first = [...ctx.db.users.values()][0];
  first.token_hash = 'hash-existente';
  await login(ctx, 'did:plc:abc', 'novo.handle.com');
  assert.equal(ctx.db.users.size, 1);
  assert.equal(first.token_hash, 'hash-existente');
  assert.equal(first.handle, 'novo.handle.com');
});

test('GET /me devolve o perfil sem expor hash nem sessão', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  const res = await call(ctx, 'GET', '/me', { token });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, {
    ok: true, did: 'did:plc:abc', handle: 'fulano.bsky.social', has_token: false,
    member_since: '2026-12-02T10:00:00Z', scrobbles: 7, last_scrobble_at: '2026-12-02T11:00:00Z',
    weekly: { available: false, enabled: false, connected: false, error: null, last_posted_at: null },
    teal: { available: false, enabled: false, connected: false, error: null, since: null, last_sent_at: null },
  });
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('sem sessão, com sessão errada ou vencida: 401', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  assert.equal((await call(ctx, 'GET', '/me')).status, 401);
  assert.equal((await call(ctx, 'GET', '/me', { token: 'ps_invalido' })).status, 401);
  ctx.clock.now += 30 * 24 * 60 * 60_000 + 1;
  const expired = await call(ctx, 'GET', '/me', { token });
  assert.equal(expired.status, 401);
  assert.deepEqual(await expired.json(), { ok: false, error: 'sessao_invalida' });
});

test('POST /me/token gera um token novo, guarda só o hash e o segundo gera outro', async () => {
  const ctx = setup();
  const { token: session } = await login(ctx);
  const a = await (await call(ctx, 'POST', '/me/token', { token: session })).json();
  assert.match(a.token, /^sc_[0-9a-f]{48}$/);
  const user = [...ctx.db.users.values()][0];
  assert.equal(user.token_hash, sha(a.token));

  const second = await call(ctx, 'POST', '/me/token', { token: session });
  assert.equal(second.headers.get('cache-control'), 'no-store');
  const b = await second.json();
  assert.notEqual(a.token, b.token);
  assert.equal(user.token_hash, sha(b.token), 'o anterior deixa de valer');

  const me = await (await call(ctx, 'GET', '/me', { token: session })).json();
  assert.equal(me.has_token, true);
  assert.ok(!JSON.stringify(me).includes(b.token), '/me nunca devolve o token');
});

test('o token gerado é aceito pela API de scrobbles (mesmo formato do hash)', async () => {
  // A API faz sha256 hex do Bearer e compara com users.token_hash: o painel precisa gravar igual.
  const ctx = setup();
  const { token: session } = await login(ctx);
  const { token } = await (await call(ctx, 'POST', '/me/token', { token: session })).json();
  const stored = [...ctx.db.users.values()][0].token_hash;
  assert.equal(stored, createHash('sha256').update(token).digest('hex'));
});

test('DELETE /me exige confirmação e apaga usuário e sessões', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  assert.equal((await call(ctx, 'DELETE', '/me', { token })).status, 400);
  assert.equal((await call(ctx, 'DELETE', '/me', { token, body: { confirm: 'sim' } })).status, 400);
  assert.equal(ctx.db.users.size, 1, 'sem confirmação correta nada é apagado');

  const ok = await call(ctx, 'DELETE', '/me', { token, body: { confirm: 'apagar-tudo' } });
  assert.equal(ok.status, 204);
  assert.equal(ctx.db.users.size, 0);
  assert.equal((await call(ctx, 'GET', '/me', { token })).status, 401);
});

test('POST /logout encerra a sessão', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  assert.equal((await call(ctx, 'POST', '/logout', { token })).status, 204);
  assert.equal((await call(ctx, 'GET', '/me', { token })).status, 401);
  assert.equal(ctx.db.users.size, 1, 'sair não apaga a conta');
});

test('método errado numa rota do painel dá 405', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  assert.equal((await call(ctx, 'GET', '/me/token', { token })).status, 405);
});

test('CORS: só o site do projeto recebe permissão', async () => {
  const ctx = setup();
  const { token } = await login(ctx);

  const good = await call(ctx, 'GET', '/me', { token });
  assert.equal(good.headers.get('access-control-allow-origin'), 'https://kardelly.github.io');

  const evil = await call(ctx, 'GET', '/me', { token, origin: 'https://evil.example' });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);

  const none = await call(ctx, 'GET', '/me', { token, origin: null });
  assert.equal(none.headers.get('access-control-allow-origin'), null);

  const pre = await call(ctx, 'OPTIONS', '/me', {});
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://kardelly.github.io');
  assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);
  assert.match(pre.headers.get('access-control-allow-methods'), /DELETE/);

  const preEvil = await call(ctx, 'OPTIONS', '/me', { origin: 'https://evil.example' });
  assert.equal(preEvil.headers.get('access-control-allow-origin'), null);
  assert.equal(preEvil.headers.get('access-control-allow-methods'), null);
});

test('rota desconhecida devolve null para o roteador seguir', async () => {
  const ctx = setup();
  assert.equal(await ctx.panel.handle(new Request('https://p/x'), '/login'), null);
});

test('erro do banco vira 500 genérico, sem vazar detalhe', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  ctx.db.findSession = async () => { throw new Error('connection string postgres://segredo'); };
  const res = await call(ctx, 'GET', '/me', { token });
  assert.equal(res.status, 500);
  const text = await res.text();
  assert.ok(!text.includes('segredo'));
  assert.deepEqual(JSON.parse(text), { ok: false, error: 'erro_interno' });
});

// ---------- histórico de scrobbles ----------
const row = (min) => ({ artist: `A${min}`, track: `T${min}`, album: null, cover_url: null, played_at: new Date(Date.UTC(2026, 11, 2, 12, 60 - min)).toISOString() });

test('GET /me/scrobbles devolve os mais recentes da própria conta e o cursor da próxima página', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  ctx.db.scrobbleRows = [row(1), row(2), row(3)];
  const res = await call(ctx, 'GET', '/me/scrobbles?limit=2', { token });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.items.map((s) => s.track), ['T1', 'T2']);
  assert.equal(body.next, row(2).played_at, 'a próxima página começa antes do último item mostrado');
  assert.deepEqual(ctx.db.listCalls[0], { userId: 'u1', before: null, limit: 3 }, 'pede um a mais para saber se há outra página');
});

test('GET /me/scrobbles: última página vem sem cursor, e "before" é repassado', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  ctx.db.scrobbleRows = [row(5)];
  const before = '2026-12-02T12:00:00.000Z';
  const body = await (await call(ctx, 'GET', `/me/scrobbles?before=${encodeURIComponent(before)}`, { token })).json();
  assert.equal(body.next, null);
  assert.deepEqual(ctx.db.listCalls[0], { userId: 'u1', before, limit: 51 }, 'padrão: 50 por página');
});

test('GET /me/scrobbles valida os parâmetros', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  const bad = await call(ctx, 'GET', '/me/scrobbles?before=ontem', { token });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error, 'data_invalida');
  await call(ctx, 'GET', '/me/scrobbles?limit=9999', { token });
  await call(ctx, 'GET', '/me/scrobbles?limit=abc', { token });
  assert.deepEqual(ctx.db.listCalls.map((c) => c.limit), [101, 51], 'limite máximo 100; inválido vira o padrão');
});

test('GET /me/scrobbles exige sessão', async () => {
  const ctx = setup();
  assert.equal((await call(ctx, 'GET', '/me/scrobbles')).status, 401);
});

test('listScrobbles: só da pessoa, mais recentes primeiro, com corte por data', async () => {
  const rec = restRecorder();
  const db = dbWith(rec);
  await db.listScrobbles('u 1', { before: '2026-12-02T12:00:00.000Z', limit: 51 });
  await db.listScrobbles('u1', { before: null, limit: 51 });
  const [a, b] = rec.calls.map((c) => c.url);
  assert.match(a, /scrobbles\?user_id=eq\.u%201&select=artist,track,album,cover_url,played_at&order=played_at\.desc&limit=51&played_at=lt\.2026-12-02T12%3A00%3A00\.000Z/);
  assert.ok(!b.includes('played_at=lt'));
});

// ---------- camada de dados (formato das chamadas REST) ----------
function restRecorder(responder = () => new Response('[]', { status: 200 })) {
  const calls = [];
  return { calls, fetchImpl: async (url, init = {}) => (calls.push({ url, init }), responder(url, init)) };
}
const dbWith = (rec) => createUserDb({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'svc', fetchImpl: rec.fetchImpl });

test('upsertUser usa on_conflict=did e não envia handle quando ele é nulo', async () => {
  const rec = restRecorder(() => new Response('[{"id":"u1"}]', { status: 200 }));
  const db = dbWith(rec);
  assert.deepEqual(await db.upsertUser({ did: 'did:plc:a', handle: null }), { id: 'u1' });
  assert.match(rec.calls[0].url, /users\?on_conflict=did&select=id/);
  assert.equal(rec.calls[0].init.headers.prefer, 'resolution=merge-duplicates,return=representation');
  assert.deepEqual(JSON.parse(rec.calls[0].init.body), { did: 'did:plc:a' });
  await db.upsertUser({ did: 'did:plc:a', handle: 'x.bsky.social' });
  assert.deepEqual(JSON.parse(rec.calls[1].init.body), { did: 'did:plc:a', handle: 'x.bsky.social' });
});

test('getUser devolve has_token e nunca o hash', async () => {
  const rec = restRecorder(() => new Response(JSON.stringify([{ id: 'u1', did: 'd', handle: 'h', created_at: 'c', token_hash: 'SEGREDO' }]), { status: 200 }));
  const user = await dbWith(rec).getUser('u1');
  assert.equal(user.has_token, true);
  assert.ok(!JSON.stringify(user).includes('SEGREDO'));
});

test('scrobbleStats lê o total do content-range', async () => {
  const rec = restRecorder(() => new Response('[{"played_at":"2026-12-02T11:00:00Z"}]', { status: 206, headers: { 'content-range': '0-0/42' } }));
  assert.deepEqual(await dbWith(rec).scrobbleStats('u1'), { total: 42, last: '2026-12-02T11:00:00Z' });
  assert.equal(rec.calls[0].init.headers.prefer, 'count=exact');
});

test('consultas codificam os valores e usam o método certo', async () => {
  const rec = restRecorder();
  const db = dbWith(rec);
  await db.findSession('a/b?c');
  await db.deleteSession('h1');
  await db.deleteUser('u 1');
  await db.setTokenHash('u1', 'h2');
  assert.match(rec.calls[0].url, /token_hash=eq\.a%2Fb%3Fc/);
  assert.equal(rec.calls[1].init.method, 'DELETE');
  assert.match(rec.calls[2].url, /users\?id=eq\.u%201/);
  assert.equal(rec.calls[3].init.method, 'PATCH');
  assert.deepEqual(JSON.parse(rec.calls[3].init.body), { token_hash: 'h2' });
});

test('erro do REST não vaza a chave de serviço', async () => {
  const db = createUserDb({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'SEGREDO', fetchImpl: async () => new Response('x', { status: 500 }) });
  await assert.rejects(db.getUser('u1'), (e) => /500/.test(e.message) && !e.message.includes('SEGREDO'));
});

// ---------- integração com o roteador do login ----------
const stubClient = (did = 'did:plc:abc') => ({
  authorize: async () => new URL('https://bsky.social/oauth/authorize'),
  callback: async () => ({ session: { did, signOut: async () => {} } }),
});
const authGet = (path) => new Request(`https://p.supabase.co/functions/v1/auth${path}`);

test('callback chama onLoginSuccess com a conta confirmada e devolve a resposta dele', async () => {
  let got;
  const h = createAuthHandler({
    client: stubClient(), lookupHandle: async () => 'f.bsky.social', log: () => {},
    onLoginSuccess: async (account) => ((got = account), new Response(null, { status: 302, headers: { location: 'https://site/painel.html#s=x' } })),
  });
  const res = await h(authGet('/callback?code=c&state=s'));
  assert.deepEqual(got, { did: 'did:plc:abc', handle: 'f.bsky.social' });
  assert.equal(res.status, 302);
});

test('callback: se abrir a sessão falhar, usa fail e não vaza o erro', async () => {
  const seen = [];
  const h = createAuthHandler({
    client: stubClient(), lookupHandle: async () => null, log: () => {},
    onLoginSuccess: async () => { throw new Error('postgres://segredo'); },
    fail: (code, status) => (seen.push([code, status]), new Response(null, { status: 302, headers: { location: `https://site/painel.html?erro=${code}` } })),
  });
  const res = await h(authGet('/callback?code=c&state=s'));
  assert.deepEqual(seen, [['erro_interno', 500]]);
  assert.ok(!res.headers.get('location').includes('segredo'));
});

test('erros de login usam fail (volta ao site) quando ele é fornecido', async () => {
  const codes = [];
  const fail = (code) => (codes.push(code), new Response(null, { status: 302, headers: { location: `https://site/painel.html?erro=${code}` } }));
  const h = createAuthHandler({ client: stubClient(), lookupHandle: async () => null, log: () => {}, fail });
  assert.equal((await h(authGet('/login?handle=invalido'))).status, 302);
  assert.equal((await h(authGet('/callback?error=access_denied'))).status, 302);
  assert.deepEqual(codes, ['handle_invalido', 'login_cancelado']);
});

test('rotas do painel são atendidas antes da regra de "só GET"', async () => {
  const ctx = setup();
  const { token } = await login(ctx);
  const h = createAuthHandler({ client: stubClient(), lookupHandle: async () => null, panel: ctx.panel, log: () => {} });
  const res = await h(new Request('https://p.supabase.co/functions/v1/auth/me/token', { method: 'POST', headers: { authorization: `Bearer ${token}` } }));
  assert.equal(res.status, 200);
  assert.match((await res.json()).token, /^sc_/);
  // e o que não é do painel continua com as regras antigas
  assert.equal((await h(new Request('https://p.supabase.co/functions/v1/auth/login', { method: 'POST' }))).status, 405);
});
