import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCipher } from '../../../supabase/functions/_shared/oauth/crypto.js';
import { createSessionStore } from '../../../supabase/functions/_shared/oauth/session-store.js';
import {
  POST_SCOPE, createPoster, hasPostPermission, mentionFacets, secretsMatch, validatePostInput,
} from '../../../supabase/functions/_shared/oauth/post.js';
import { createAuthHandler } from '../../../supabase/functions/_shared/oauth/handler.js';
import { createPanel } from '../../../supabase/functions/_shared/oauth/panel.js';
import { createUserDb } from '../../../supabase/functions/_shared/oauth/user-db.js';
import { createStateStore } from '../../../supabase/functions/_shared/oauth/stores.js';

const KEY = Buffer.alloc(32, 7).toString('base64');
const DID = 'did:plc:abc123';
const SITE = 'https://kardelly.github.io/scrobble-this';

// ---------- criptografia ----------
test('cifra e decifra, e o texto cifrado não contém o original', async () => {
  const cipher = await createCipher(KEY);
  const blob = await cipher.encrypt('{"access_token":"SEGREDO"}', DID);
  assert.ok(blob.startsWith('v1.'));
  assert.ok(!blob.includes('SEGREDO'));
  assert.equal(await cipher.decrypt(blob, DID), '{"access_token":"SEGREDO"}');
});

test('cada cifragem usa um IV novo', async () => {
  const cipher = await createCipher(KEY);
  assert.notEqual(await cipher.encrypt('x', DID), await cipher.encrypt('x', DID));
});

test('o valor de uma pessoa não decifra na linha de outra (aad)', async () => {
  const cipher = await createCipher(KEY);
  const blob = await cipher.encrypt('x', 'did:plc:alice');
  await assert.rejects(cipher.decrypt(blob, 'did:plc:bob'));
});

test('adulteração, chave errada e formato inválido são rejeitados', async () => {
  const cipher = await createCipher(KEY);
  const blob = await cipher.encrypt('conteudo', DID);
  const parts = blob.split('.');
  const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
  await assert.rejects(cipher.decrypt(tampered, DID));
  const other = await createCipher(Buffer.alloc(32, 9).toString('base64'));
  await assert.rejects(other.decrypt(blob, DID));
  await assert.rejects(cipher.decrypt('lixo', DID), /formato/);
});

test('chave com tamanho errado ou inválida é recusada', async () => {
  await assert.rejects(createCipher(Buffer.alloc(16).toString('base64')), /32 bytes/);
  await assert.rejects(createCipher('%%%'), /inválida/);
});

// ---------- armazenamento da sessão ----------
function memorySessionDb() {
  const rows = new Map();
  return {
    rows,
    getSession: async (did) => rows.get(did) ?? null,
    saveSession: async ({ did, value, scope }) => void rows.set(did, { value, scope }),
    deleteSessionByDid: async (did) => void rows.delete(did),
  };
}

test('sessão: o banco recebe só texto cifrado e a leitura devolve o objeto original', async () => {
  const db = memorySessionDb();
  const store = createSessionStore({ db, cipher: await createCipher(KEY), importKey: async (jwk) => ({ restored: jwk }) });
  const session = {
    dpopKey: { privateJwk: { kty: 'EC', d: 'CHAVE_PRIVADA' } },
    authMethod: { method: 'private_key_jwt', kid: 'k1' },
    tokenSet: { access_token: 'ACESSO', refresh_token: 'RENOVACAO', scope: POST_SCOPE, sub: DID },
  };
  await store.set(DID, session);

  const saved = db.rows.get(DID);
  assert.equal(saved.scope, POST_SCOPE);
  for (const secret of ['ACESSO', 'RENOVACAO', 'CHAVE_PRIVADA']) assert.ok(!saved.value.includes(secret), secret);

  const back = await store.get(DID);
  assert.deepEqual(back.tokenSet, session.tokenSet);
  assert.deepEqual(back.dpopKey, { restored: { kty: 'EC', d: 'CHAVE_PRIVADA' } });
  assert.deepEqual(back.authMethod, session.authMethod);
});

test('sessão: sem linha devolve undefined e del apaga', async () => {
  const db = memorySessionDb();
  const store = createSessionStore({ db, cipher: await createCipher(KEY), importKey: async (j) => j });
  assert.equal(await store.get('did:plc:nada'), undefined);
  await store.set(DID, { dpopKey: { privateJwk: {} }, authMethod: {}, tokenSet: { scope: 'x' } });
  await store.del(DID);
  assert.equal(db.rows.size, 0);
});

test('sessão: linha corrompida não vira sessão válida', async () => {
  const db = memorySessionDb();
  const cipher = await createCipher(KEY);
  const store = createSessionStore({ db, cipher, importKey: async (j) => j });
  db.rows.set(DID, { value: await cipher.encrypt('{}', 'did:plc:outro'), scope: 'x' });
  await assert.rejects(store.get(DID));
});

// ---------- permissões ----------
test('permissão: exige postar e enviar imagem, ou a ampla antiga', () => {
  assert.equal(hasPostPermission(POST_SCOPE), true);
  assert.equal(hasPostPermission('atproto transition:generic'), true);
  assert.equal(hasPostPermission('atproto'), false, 'só identidade não basta');
  assert.equal(hasPostPermission('atproto repo:app.bsky.feed.post?action=create'), false, 'falta enviar imagem');
  assert.equal(hasPostPermission('atproto blob:image/*'), false, 'falta postar');
  assert.equal(hasPostPermission('atproto repo:app.bsky.graph.follow blob:image/*'), false, 'outra coleção');
  assert.equal(hasPostPermission(undefined), false);
});

// ---------- validação do post ----------
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const goodInput = (over = {}) => ({
  did: DID, week: '2026-12-06', text: 'Minha semana no YouTube Music', alt: 'Montagem dos artistas',
  width: 1080, height: 678, imageB64: JPEG.toString('base64'), ...over,
});

test('validação aceita o post correto', () => {
  const r = validatePostInput(goodInput());
  assert.equal(r.ok, true);
  assert.equal(r.value.image.length, JPEG.length);
});

test('validação recusa cada campo ruim com um código', () => {
  const cases = [
    [{ did: 'fulano' }, 'did_invalido'],
    [{ week: '06/12/2026' }, 'semana_invalida'],
    [{ text: '' }, 'texto_invalido'],
    [{ text: 'a'.repeat(301) }, 'texto_invalido'],
    [{ alt: '  ' }, 'alt_invalido'],
    [{ width: 0 }, 'dimensoes_invalidas'],
    [{ height: 99999 }, 'dimensoes_invalidas'],
    [{ imageB64: 12 }, 'imagem_invalida'],
    [{ imageB64: '%%%' }, 'imagem_invalida'],
    [{ imageB64: Buffer.from('não sou jpeg').toString('base64') }, 'imagem_invalida'],
    [{ imageB64: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1_000_000)]).toString('base64') }, 'imagem_invalida'],
  ];
  for (const [over, code] of cases) assert.equal(validatePostInput(goodInput(over)).error, code, code);
  assert.equal(validatePostInput(null).error, 'corpo_invalido');
});

test('texto de 300 emojis é aceito e 301 não (conta caracteres visíveis, não bytes)', () => {
  assert.equal(validatePostInput(goodInput({ text: '🎧'.repeat(300) })).ok, true);
  assert.equal(validatePostInput(goodInput({ text: '🎧'.repeat(301) })).ok, false);
});

test('alt muito longo é cortado em 1000', () => {
  assert.equal(validatePostInput(goodInput({ alt: 'a'.repeat(5000) })).value.alt.length, 1000);
});

test('comparação de segredo em tempo constante', async () => {
  assert.equal(await secretsMatch('abc', 'abc'), true);
  assert.equal(await secretsMatch('abc', 'abd'), false);
  assert.equal(await secretsMatch('', ''), false, 'segredo vazio nunca confere');
  assert.equal(await secretsMatch(undefined, 'abc'), false);
  assert.equal(await secretsMatch('abc', undefined), false);
});

// ---------- menção ao perfil do scrobble this ----------
test('a menção ao perfil vira facet clicável, com posições em bytes UTF-8', () => {
  const text = 'Minha semana 🎧 ção\nvia @scrobblethis.bsky.social';
  const facets = mentionFacets(text);
  assert.equal(facets.length, 1);
  const { byteStart, byteEnd } = facets[0].index;
  const bytes = new TextEncoder().encode(text);
  assert.equal(new TextDecoder().decode(bytes.slice(byteStart, byteEnd)), '@scrobblethis.bsky.social');
  assert.deepEqual(facets[0].features, [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:jqvi4acil2t6usrd4bizdy6n' }]);
  assert.deepEqual(mentionFacets('sem menção'), []);
});

test('publicador: o post sai com a menção clicável', async () => {
  const env = fakePosterEnv();
  const poster = createPoster({ db: env.db, restore: async () => env.session, now: () => new Date('2026-12-06T23:00:00Z') });
  await poster.post({ ...goodInput(), text: 'Minha semana\nvia @scrobblethis.bsky.social' });
  const body = JSON.parse(env.log.fetches[1].init.body);
  assert.equal(body.record.facets[0].features[0].did, 'did:plc:jqvi4acil2t6usrd4bizdy6n');
});

// ---------- publicador ----------
function fakePosterEnv({ user = { id: 'u1', did: DID, weekly_post: true }, scope = POST_SCOPE } = {}) {
  const log = { claims: new Set(), released: [], weekly: [], uris: [], fetches: [] };
  const db = {
    getUserByDid: async () => user,
    claimWeek: async (id, week) => (log.claims.has(`${id}:${week}`) ? false : (log.claims.add(`${id}:${week}`), true)),
    releaseWeek: async (id, week) => (log.released.push(week), log.claims.delete(`${id}:${week}`)),
    setWeekly: async (id, state) => void log.weekly.push(state),
    setPostUri: async (id, week, uri) => void log.uris.push([week, uri]),
  };
  const session = {
    getTokenInfo: async () => ({ scope }),
    fetchHandler: async (path, init) => {
      log.fetches.push({ path, init });
      if (path.endsWith('uploadBlob')) return new Response(JSON.stringify({ blob: { $type: 'blob', ref: 'b1' } }), { status: 200 });
      return new Response(JSON.stringify({ uri: 'at://did:plc:abc123/app.bsky.feed.post/3x', cid: 'c' }), { status: 200 });
    },
  };
  return { db, session, log };
}

test('publicador: reserva, envia a imagem, cria o post com alt e proporção, e registra a URI', async () => {
  const env = fakePosterEnv();
  const poster = createPoster({ db: env.db, restore: async () => env.session, now: () => new Date('2026-12-06T23:00:00Z') });
  const r = await poster.post(goodInput());
  assert.deepEqual(r, { status: 'posted', uri: 'at://did:plc:abc123/app.bsky.feed.post/3x' });

  const [upload, create] = env.log.fetches;
  assert.equal(upload.path, '/xrpc/com.atproto.repo.uploadBlob');
  assert.equal(upload.init.headers['content-type'], 'image/jpeg');
  assert.equal(create.path, '/xrpc/com.atproto.repo.createRecord');
  const body = JSON.parse(create.init.body);
  assert.equal(body.repo, DID);
  assert.equal(body.collection, 'app.bsky.feed.post');
  assert.equal(body.record.createdAt, '2026-12-06T23:00:00.000Z');
  assert.deepEqual(body.record.embed.images[0].aspectRatio, { width: 1080, height: 678 });
  assert.equal(body.record.embed.images[0].alt, 'Montagem dos artistas');
  assert.deepEqual(body.record.embed.images[0].image, { $type: 'blob', ref: 'b1' });
  assert.deepEqual(env.log.uris, [['2026-12-06', 'at://did:plc:abc123/app.bsky.feed.post/3x']]);
  assert.deepEqual(env.log.weekly.at(-1), { enabled: true, error: null });
});

test('publicador: o mesmo post duas vezes na mesma semana só publica uma', async () => {
  const env = fakePosterEnv();
  const poster = createPoster({ db: env.db, restore: async () => env.session });
  assert.equal((await poster.post(goodInput())).status, 'posted');
  const fetchesAfterFirst = env.log.fetches.length;
  assert.equal((await poster.post(goodInput())).status, 'already_posted');
  assert.equal(env.log.fetches.length, fetchesAfterFirst, 'a segunda chamada nem toca no Bluesky');
});

test('publicador: duas chamadas ao mesmo tempo também só publicam uma', async () => {
  const env = fakePosterEnv();
  const poster = createPoster({ db: env.db, restore: async () => env.session });
  const results = await Promise.all([poster.post(goodInput()), poster.post(goodInput())]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['already_posted', 'posted']);
});

test('publicador: pessoa com o post desligado ou inexistente é pulada sem reservar nada', async () => {
  for (const user of [null, { id: 'u1', did: DID, weekly_post: false }]) {
    const env = fakePosterEnv({ user });
    const r = await createPoster({ db: env.db, restore: async () => env.session }).post(goodInput());
    assert.equal(r.status, 'skipped');
    assert.equal(env.log.claims.size, 0);
  }
});

test('publicador: entrada inválida é recusada antes de tocar no banco', async () => {
  const env = fakePosterEnv();
  env.db.getUserByDid = async () => { throw new Error('não deveria consultar'); };
  const r = await createPoster({ db: env.db, restore: async () => env.session }).post(goodInput({ did: 'x' }));
  assert.deepEqual(r, { status: 'invalid', error: 'did_invalido' });
});

test('publicador: sessão expirada pede reconexão e libera a semana', async () => {
  const env = fakePosterEnv();
  const expired = Object.assign(new Error('refresh falhou'), { name: 'TokenRefreshError' });
  const poster = createPoster({ db: env.db, restore: async () => { throw expired; }, isAuthError: (e) => e.name === 'TokenRefreshError' });
  assert.equal((await poster.post(goodInput())).status, 'reauth');
  assert.deepEqual(env.log.weekly.at(-1), { enabled: true, error: 'reauth' });
  assert.equal(env.log.claims.size, 0, 'a semana volta a ficar livre');
});

test('publicador: falha de rede ao restaurar não marca reconexão', async () => {
  const env = fakePosterEnv();
  const poster = createPoster({ db: env.db, restore: async () => { throw new Error('timeout'); }, isAuthError: () => false });
  const r = await poster.post(goodInput());
  assert.deepEqual(r, { status: 'failed', error: 'sessao_indisponivel' });
  assert.equal(env.log.weekly.length, 0, 'não troca o estado da pessoa por uma falha passageira');
  assert.equal(env.log.claims.size, 0);
});

test('publicador: permissão que sumiu (pessoa revogou parte) vira reconexão e nada é postado', async () => {
  const env = fakePosterEnv({ scope: 'atproto' });
  const r = await createPoster({ db: env.db, restore: async () => env.session }).post(goodInput());
  assert.equal(r.status, 'reauth');
  assert.equal(env.log.fetches.length, 0);
});

test('publicador: falha no envio da imagem libera a semana e registra o erro', async () => {
  const env = fakePosterEnv();
  env.session.fetchHandler = async () => new Response('x', { status: 500 });
  const r = await createPoster({ db: env.db, restore: async () => env.session }).post(goodInput());
  assert.deepEqual(r, { status: 'failed', error: 'falha_post' });
  assert.equal(env.log.claims.size, 0);
  assert.deepEqual(env.log.weekly.at(-1), { enabled: true, error: 'falha_post' });
});

test('publicador: depois de publicado, falha no registro NÃO libera a semana', async () => {
  const env = fakePosterEnv();
  env.db.setPostUri = async () => { throw new Error('banco fora do ar'); };
  const r = await createPoster({ db: env.db, restore: async () => env.session }).post(goodInput());
  assert.equal(r.status, 'posted');
  assert.equal(env.log.claims.size, 1, 'a reserva continua, então não há como duplicar');
  assert.equal(env.log.released.length, 0);
});

// ---------- endpoint interno ----------
const internal = (body, secret = 'segredo-do-job') =>
  new Request('https://p.supabase.co/functions/v1/auth/internal/post', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secret ? { 'x-job-secret': secret } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const stubClient = () => ({ authorize: async () => new URL('https://bsky.social/x'), callback: async () => ({}) });
const handlerWithPoster = (poster, extra = {}) =>
  createAuthHandler({ client: stubClient(), lookupHandle: async () => null, poster, jobSecret: 'segredo-do-job', log: () => {}, ...extra });

test('interno: sem segredo ou com segredo errado, 401 e nada é publicado', async () => {
  let called = false;
  const h = handlerWithPoster({ post: async () => ((called = true), { status: 'posted' }) });
  assert.equal((await h(internal(goodInput(), null))).status, 401);
  assert.equal((await h(internal(goodInput(), 'errado'))).status, 401);
  assert.equal(called, false);
});

test('interno: sem segredo configurado o endpoint fica desligado (503), mesmo com cabeçalho vazio', async () => {
  const h = handlerWithPoster({ post: async () => ({ status: 'posted' }) }, { jobSecret: undefined });
  assert.equal((await h(internal(goodInput(), ''))).status, 503);
});

test('interno: traduz o resultado do publicador em códigos HTTP', async () => {
  const cases = [['posted', 200], ['already_posted', 200], ['skipped', 200], ['reauth', 409], ['invalid', 400], ['failed', 502]];
  for (const [status, http] of cases) {
    const h = handlerWithPoster({ post: async () => ({ status }) });
    const res = await h(internal(goodInput()));
    assert.equal(res.status, http, status);
    assert.equal((await res.json()).status, status);
  }
});

test('interno: corpo inválido (400), grande demais (413) e erro interno sem vazar detalhe', async () => {
  const h = handlerWithPoster({ post: async () => { throw new Error('postgres://segredo'); } });
  assert.equal((await h(internal('{quebrado'))).status, 400);
  assert.equal((await h(internal('x'.repeat(1_800_000)))).status, 413);
  const res = await h(internal(goodInput()));
  assert.equal(res.status, 500);
  assert.ok(!(await res.text()).includes('segredo'));
});

test('interno: só aceita POST (GET cai na regra de rota desconhecida)', async () => {
  const h = handlerWithPoster({ post: async () => ({ status: 'posted' }) });
  const res = await h(new Request('https://p.supabase.co/functions/v1/auth/internal/post', { headers: { 'x-job-secret': 'segredo-do-job' } }));
  assert.equal(res.status, 404);
});

// ---------- retorno do pedido de permissão de postar ----------
function connectEnv({ did = DID, scope = POST_SCOPE, userDid = DID, appState = 'post:u1' } = {}) {
  const calls = { signOut: 0, connected: [], callback: 0 };
  const session = { did, getTokenInfo: async () => ({ scope }), signOut: async () => void calls.signOut++ };
  const connect = {
    client: { callback: async () => (calls.callback++, { session, state: appState }) },
    peekAppState: async () => appState,
    getUser: async (id) => (id === 'u1' ? { id: 'u1', did: userDid } : null),
    onConnected: async (info) => void calls.connected.push(info),
  };
  const codes = [];
  const handler = createAuthHandler({
    client: { authorize: async () => new URL('https://bsky.social/x'), callback: async () => { throw new Error('login comum não deveria ser usado'); } },
    lookupHandle: async () => null, connect, log: () => {},
    fail: (code, status) => (codes.push(['fail', code, status]), new Response(null, { status: 302, headers: { location: `x?erro=${code}` } })),
    succeed: (code) => (codes.push(['ok', code]), new Response(null, { status: 302, headers: { location: `x?ok=${code}` } })),
  });
  return { handler, calls, codes };
}
const cb = (query = 'code=c&state=s&iss=i') => new Request(`https://p.supabase.co/functions/v1/auth/callback?${query}`);

test('permissão de postar: conta certa e escopo completo ligam o post e mantêm a sessão', async () => {
  const env = connectEnv();
  await env.handler(cb());
  assert.deepEqual(env.calls.connected, [{ userId: 'u1', did: DID, feature: 'post', scope: POST_SCOPE }]);
  assert.deepEqual(env.codes, [['ok', 'post_ligado']]);
  assert.equal(env.calls.signOut, 0, 'a sessão precisa ficar guardada para o job semanal');
});

test('permissão de postar: conta diferente da logada no painel é recusada e a sessão revogada', async () => {
  const env = connectEnv({ did: 'did:plc:outra', userDid: DID });
  await env.handler(cb());
  assert.deepEqual(env.codes, [['fail', 'post_nao_autorizado', 400]]);
  assert.equal(env.calls.signOut, 1);
  assert.equal(env.calls.connected.length, 0);
});

test('permissão de postar: pessoa que recusou parte das permissões não liga o post', async () => {
  const env = connectEnv({ scope: 'atproto repo:app.bsky.feed.post?action=create' });
  await env.handler(cb());
  assert.deepEqual(env.codes, [['fail', 'post_nao_autorizado', 400]]);
  assert.equal(env.calls.signOut, 1);
  assert.equal(env.calls.connected.length, 0);
});

test('permissão de postar: usuário do estado inexistente é recusado', async () => {
  const env = connectEnv({ appState: 'post:u999' });
  await env.handler(cb());
  assert.deepEqual(env.codes, [['fail', 'post_nao_autorizado', 400]]);
  assert.equal(env.calls.signOut, 1);
});

test('permissão de postar: cancelar no Bluesky volta com erro próprio, sem chamar a biblioteca', async () => {
  const env = connectEnv();
  await env.handler(cb('error=access_denied&state=s'));
  assert.deepEqual(env.codes, [['fail', 'post_cancelado', 400]]);
  assert.equal(env.calls.callback, 0);
});

test('permissão de postar: erro da biblioteca vira post_falhou sem vazar o código de autorização', async () => {
  const logs = [];
  const handler = createAuthHandler({
    client: stubClient(), lookupHandle: async () => null, log: (...a) => logs.push(a.join(' ')),
    connect: {
      client: { callback: async () => { throw new Error('sub inválido'); } },
      peekAppState: async () => 'post:u1', getUser: async () => null, onConnected: async () => {},
    },
    fail: (code) => new Response(null, { status: 302, headers: { location: `x?erro=${code}` } }),
  });
  const res = await handler(cb('code=CODIGO_SECRETO&state=s'));
  assert.equal(res.headers.get('location'), 'x?erro=post_falhou');
  assert.ok(!logs.join(' ').includes('CODIGO_SECRETO'));
});

test('retorno de login comum não é desviado para o fluxo de permissão', async () => {
  let loginUsed = false;
  const h = createAuthHandler({
    client: { authorize: async () => new URL('https://bsky.social/x'), callback: async () => ((loginUsed = true), { session: { did: DID, signOut: async () => {} } }) },
    lookupHandle: async () => null, log: () => {},
    connect: { client: { callback: async () => { throw new Error('não deveria'); } }, peekAppState: async () => null, getUser: async () => null, onConnected: async () => {} },
  });
  const res = await h(cb());
  assert.equal((await res.json()).did, DID);
  assert.equal(loginUsed, true);
});

// ---------- painel: ligar e desligar ----------
function panelEnv({ startConnect, revoked = [], revokeFails = false } = {}) {
  const state = { weekly: { enabled: false, connected: false, error: null, last_posted_at: null }, teal: { enabled: false, connected: false, error: null, since: null, last_sent_at: null }, setTeal: [], deletedSessions: [], setWeekly: [], users: new Map([['u1', { id: 'u1', did: DID, handle: 'f.bsky.social', created_at: 'c', has_token: false }]]), sessions: new Map() };
  const db = {
    upsertUser: async () => ({ id: 'u1' }), purgeSessions: async () => {},
    createSession: async ({ tokenHash, expiresAt }) => void state.sessions.set(tokenHash, { user_id: 'u1', expires_at: expiresAt }),
    findSession: async (h) => state.sessions.get(h) ?? null,
    getUser: async (id) => state.users.get(id) ?? null,
    scrobbleStats: async () => ({ total: 3, last: null }),
    getWeekly: async () => state.weekly,
    getTeal: async () => state.teal,
    setTeal: async (id, s) => void state.setTeal.push(s),
    setWeekly: async (id, s) => void state.setWeekly.push(s),
    deleteSessionByDid: async (did) => void state.deletedSessions.push(did),
    deleteUser: async (id) => void state.users.delete(id),
    deleteSession: async () => {},
  };
  const revokeSession = async (did) => {
    if (revokeFails) throw new Error('bluesky fora do ar');
    revoked.push(did);
  };
  const panel = createPanel({ db, siteUrl: SITE, startConnect, revokeSession });
  return { state, panel, revoked };
}
const panelLogin = async (env) => new URL((await env.panel.finishLogin({ did: DID, handle: 'f' })).headers.get('location')).hash.slice(3);
const panelCall = (env, method, route, token, body) =>
  env.panel.handle(new Request(`https://p.supabase.co/functions/v1/auth${route}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }), route);

test('painel: /me informa se o post semanal está disponível e o estado dele', async () => {
  const env = panelEnv({ startConnect: async () => 'x' });
  env.state.weekly = { enabled: true, connected: true, error: null, last_posted_at: '2026-12-06T23:00:00Z' };
  const body = await (await panelCall(env, 'GET', '/me', await panelLogin(env))).json();
  assert.deepEqual(body.weekly, { available: true, enabled: true, connected: true, error: null, last_posted_at: '2026-12-06T23:00:00Z' });
});

test('painel: ligar devolve o endereço do Bluesky para a pessoa autorizar', async () => {
  let seen;
  const env = panelEnv({ startConnect: async (who) => ((seen = who), new URL('https://bsky.social/oauth/authorize?x=1')) });
  const res = await panelCall(env, 'POST', '/me/weekly/connect', await panelLogin(env));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, url: 'https://bsky.social/oauth/authorize?x=1' });
  assert.deepEqual(seen, { did: DID, userId: 'u1', feature: 'post' });
});

test('painel: ligar sem o recurso configurado dá 503, e erro do Bluesky dá 502 sem detalhe', async () => {
  const off = panelEnv({});
  assert.equal((await panelCall(off, 'POST', '/me/weekly/connect', await panelLogin(off))).status, 503);
  const broken = panelEnv({ startConnect: async () => { throw new Error('detalhe https://10.0.0.1'); } });
  const res = await panelCall(broken, 'POST', '/me/weekly/connect', await panelLogin(broken));
  assert.equal(res.status, 502);
  assert.ok(!(await res.text()).includes('10.0.0.1'));
});

test('painel: desligar revoga no Bluesky, apaga a sessão guardada e desliga o post', async () => {
  const env = panelEnv({ startConnect: async () => 'x' });
  const res = await panelCall(env, 'POST', '/me/weekly/disconnect', await panelLogin(env));
  assert.equal(res.status, 204);
  assert.deepEqual(env.revoked, [DID]);
  assert.deepEqual(env.state.deletedSessions, [DID]);
  assert.deepEqual(env.state.setWeekly, [{ enabled: false }]);
});

test('painel: desligar funciona mesmo se a revogação no Bluesky falhar', async () => {
  const env = panelEnv({ startConnect: async () => 'x', revokeFails: true });
  const res = await panelCall(env, 'POST', '/me/weekly/disconnect', await panelLogin(env));
  assert.equal(res.status, 204);
  assert.deepEqual(env.state.deletedSessions, [DID], 'a sessão guardada é apagada de qualquer jeito');
  assert.deepEqual(env.state.setWeekly, [{ enabled: false }]);
});

test('painel: apagar a conta continua funcionando se a revogação no Bluesky falhar', async () => {
  const env = panelEnv({ startConnect: async () => 'x', revokeFails: true });
  const res = await panelCall(env, 'DELETE', '/me', await panelLogin(env), { confirm: 'apagar-tudo' });
  assert.equal(res.status, 204);
  assert.equal(env.state.users.size, 0);
});

test('painel: apagar a conta revoga a permissão de postar antes de apagar', async () => {
  const env = panelEnv({ startConnect: async () => 'x' });
  const token = await panelLogin(env);
  const res = await panelCall(env, 'DELETE', '/me', token, { confirm: 'apagar-tudo' });
  assert.equal(res.status, 204);
  assert.deepEqual(env.revoked, [DID]);
  assert.equal(env.state.users.size, 0);
});

test('painel: rotas do post semanal exigem sessão', async () => {
  const env = panelEnv({ startConnect: async () => 'x' });
  for (const route of ['/me/weekly/connect', '/me/weekly/disconnect']) {
    assert.equal((await panelCall(env, 'POST', route, 'ps_invalido')).status, 401, route);
  }
});

// ---------- camada de dados ----------
function rec(responder = () => new Response('[]', { status: 200 })) {
  const calls = [];
  return { calls, fetchImpl: async (url, init = {}) => (calls.push({ url, init }), responder(url, init)) };
}
const dbWith = (r) => createUserDb({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'svc', fetchImpl: r.fetchImpl });

test('dados: reservar a semana usa ignore-duplicates e diz se conseguiu', async () => {
  const won = rec(() => new Response('[{"id":1}]', { status: 201 }));
  assert.equal(await dbWith(won).claimWeek('u1', '2026-12-06'), true);
  assert.match(won.calls[0].url, /weekly_posts\?on_conflict=user_id,week/);
  assert.equal(won.calls[0].init.headers.prefer, 'resolution=ignore-duplicates,return=representation');
  const lost = rec(() => new Response('[]', { status: 201 }));
  assert.equal(await dbWith(lost).claimWeek('u1', '2026-12-06'), false);
});

test('dados: salvar a sessão resolve o usuário pelo DID e grava com on_conflict', async () => {
  const r = rec((url) => (url.includes('/users?') ? new Response('[{"id":"u1"}]', { status: 200 }) : new Response(null, { status: 201 })));
  await dbWith(r).saveSession({ did: DID, value: 'v1.x.y', scope: 'atproto' });
  assert.match(r.calls[0].url, /users\?did=eq\.did%3Aplc%3Aabc123/);
  assert.match(r.calls[1].url, /oauth_sessions\?on_conflict=did/);
  const body = JSON.parse(r.calls[1].init.body);
  assert.equal(body.user_id, 'u1');
  assert.equal(body.value, 'v1.x.y');
});

test('dados: salvar a sessão de um DID sem usuário falha', async () => {
  await assert.rejects(dbWith(rec()).saveSession({ did: DID, value: 'v', scope: null }), /usuário não encontrado/);
});

test('dados: getWeekly junta flag, sessão e último post, sem expor a sessão', async () => {
  const r = rec((url) => {
    if (url.includes('/users?')) return new Response('[{"weekly_post":true,"weekly_post_error":"reauth"}]', { status: 200 });
    if (url.includes('/oauth_sessions?')) return new Response('[{"did":"d"}]', { status: 200 });
    return new Response('[{"created_at":"2026-12-06T23:00:00Z"}]', { status: 200 });
  });
  const w = await dbWith(r).getWeekly('u1');
  assert.deepEqual(w, { enabled: true, connected: true, error: 'reauth', last_posted_at: '2026-12-06T23:00:00Z', post_lang: 'en' });
  assert.ok(r.calls.every((c) => !c.url.includes('value')), 'nunca seleciona o conteúdo cifrado');
});

test('dados: getUser agora informa weekly_post sem expor o hash', async () => {
  const r = rec(() => new Response('[{"id":"u1","did":"d","handle":"h","created_at":"c","token_hash":"SEGREDO","weekly_post":true}]', { status: 200 }));
  const user = await dbWith(r).getUser('u1');
  assert.equal(user.weekly_post, true);
  assert.ok(!JSON.stringify(user).includes('SEGREDO'));
});

test('estado do login: appState é lido sem consumir e respeita o prazo', async () => {
  const rows = new Map([['k1', { value: { appState: 'post:u1' }, created_at: new Date().toISOString() }]]);
  let removed = 0;
  const db = { read: async (k) => rows.get(k) ?? null, remove: async () => void removed++, upsert: async () => {} };
  const store = createStateStore({ db, importKey: async (j) => j });
  assert.equal(await store.appState('k1'), 'post:u1');
  assert.equal(removed, 0, 'espiar não apaga o estado');
  assert.equal(await store.appState('nao-existe'), null);
  assert.equal(await store.appState(null), null);
  rows.set('velho', { value: { appState: 'post:u1' }, created_at: new Date(Date.now() - 11 * 60_000).toISOString() });
  assert.equal(await store.appState('velho'), null);
});

// ---------- consistência entre arquivos ----------
import { existsSync, readFileSync } from 'node:fs';
import { CLIENT_SCOPE, connectScope } from '../../../supabase/functions/_shared/oauth/teal.js';

test('o escopo declarado nos metadados públicos é exatamente o que o servidor pode pedir', () => {
  const metadata = JSON.parse(readFileSync(new URL('../../../site/oauth/client-metadata.json', import.meta.url), 'utf8'));
  assert.equal(metadata.scope, CLIENT_SCOPE, 'se divergir, o Bluesky recusa o pedido de permissão');
  const script = readFileSync(new URL('../../../scripts/gen-oauth-key.js', import.meta.url), 'utf8');
  assert.ok(script.includes(`'${CLIENT_SCOPE}'`), 'o script que gera os metadados precisa pedir o mesmo escopo');
  // Cada pedido feito pelo painel cabe no que os metadados declaram.
  const declared = new Set(CLIENT_SCOPE.split(' '));
  for (const combo of [{ weekly: true }, { teal: true }, { weekly: true, teal: true }]) {
    for (const part of connectScope(combo).split(' ')) assert.ok(declared.has(part), part);
  }
  assert.ok(connectScope({ weekly: true }).split(' ').every((p) => POST_SCOPE.split(' ').includes(p)), 'só o post pede o mesmo de antes');
});

test('os metadados públicos não carregam chave privada', () => {
  const metadata = JSON.parse(readFileSync(new URL('../../../site/oauth/client-metadata.json', import.meta.url), 'utf8'));
  for (const key of metadata.jwks.keys) assert.equal('d' in key, false);
});

test('o workflow do post semanal agenda domingo e só publica por input ou pelo interruptor', () => {
  const wf = readFileSync(new URL('../../../.github/workflows/weekly-post-all.yml', import.meta.url), 'utf8');
  assert.match(wf, /cron: '0 23 \* \* 0'/, 'domingo 20h de Brasília');
  assert.match(wf, /github\.event_name == 'workflow_dispatch' && inputs\.publish/);
  assert.match(wf, /github\.event_name == 'schedule' && vars\.PUBLISH_WEEKLY == 'true'/);
  // A variável só vale quando o evento é o agendamento: nunca numa execução manual.
  assert.ok(!/vars\.PUBLISH_WEEKLY == 'true'\s*\}\}/.test(wf.replace(/\(github\.event_name == 'schedule' && vars\.PUBLISH_WEEKLY == 'true'\)/, '')), 'a variável não pode valer fora do agendamento');
});

test('o workflow antigo (senha de app) foi removido', () => {
  assert.equal(existsSync(new URL('../../../.github/workflows/weekly-post.yml', import.meta.url)), false);
});


// ---------- idioma do post ----------
function langPanelEnv() {
  const state = { lang: [], sessions: new Map(), connectCalls: [] };
  const db = {
    upsertUser: async () => ({ id: 'u1' }), purgeSessions: async () => {},
    createSession: async ({ tokenHash, expiresAt }) => void state.sessions.set(tokenHash, { user_id: 'u1', expires_at: expiresAt }),
    findSession: async (h) => state.sessions.get(h) ?? null,
    getUser: async () => ({ id: 'u1', did: DID, handle: 'f', created_at: 'c', has_token: false }),
    setPostLang: async (id, lang) => void state.lang.push(lang),
  };
  const panel = createPanel({ db, siteUrl: SITE, startConnect: async (who) => (state.connectCalls.push({ ...who, langAtThatMoment: state.lang.at(-1) }), new URL('https://bsky.social/oauth/authorize')) });
  return { panel, state };
}

test('idioma do post: grava en ou pt e recusa o resto', async () => {
  const env = langPanelEnv();
  const token = await panelLogin(env);
  const ok = await panelCall(env, 'POST', '/me/weekly/lang', token, { lang: 'pt' });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, post_lang: 'pt' });
  for (const bad of [{ lang: 'es' }, { lang: '' }, {}, { lang: ['pt'] }]) {
    assert.equal((await panelCall(env, 'POST', '/me/weekly/lang', token, bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await panelCall(env, 'POST', '/me/weekly/lang', token)).status, 400, 'sem corpo');
  assert.deepEqual(env.state.lang, ['pt']);
});

test('idioma do post: ligar o post grava o idioma ANTES de pedir a permissão', async () => {
  const env = langPanelEnv();
  const token = await panelLogin(env);
  const res = await panelCall(env, 'POST', '/me/weekly/connect', token, { lang: 'en' });
  assert.equal(res.status, 200);
  assert.equal(env.state.connectCalls[0].langAtThatMoment, 'en');
});

test('idioma do post: ligar sem idioma não mexe no que já estava; idioma inválido é recusado', async () => {
  const env = langPanelEnv();
  const token = await panelLogin(env);
  assert.equal((await panelCall(env, 'POST', '/me/weekly/connect', token)).status, 200);
  assert.deepEqual(env.state.lang, []);
  assert.equal((await panelCall(env, 'POST', '/me/weekly/connect', token, { lang: 'fr' })).status, 400);
  assert.equal(env.state.connectCalls.length, 1, 'com idioma inválido nem pede a permissão');
});

test('idioma do post: rota exige sessão', async () => {
  const env = langPanelEnv();
  assert.equal((await panelCall(env, 'POST', '/me/weekly/lang', 'ps_invalido', { lang: 'pt' })).status, 401);
});

test('dados: setPostLang usa PATCH no usuário', async () => {
  const r = rec(() => new Response(null, { status: 204 }));
  await dbWith(r).setPostLang('u1', 'pt');
  assert.match(r.calls[0].url, /users\?id=eq\.u1/);
  assert.equal(r.calls[0].init.method, 'PATCH');
  assert.deepEqual(JSON.parse(r.calls[0].init.body), { post_lang: 'pt' });
});
