import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLIENT_SCOPE, TEAL_COLLECTION, TEAL_SCOPE, clipBytes, connectScope, createTealSync, hasTealPermission, tealRecord, tealRecordKey,
} from '../../../supabase/functions/_shared/oauth/teal.js';
import { POST_SCOPE } from '../../../supabase/functions/_shared/oauth/post.js';
import { createAuthHandler } from '../../../supabase/functions/_shared/oauth/handler.js';
import { createPanel } from '../../../supabase/functions/_shared/oauth/panel.js';
import { createUserDb } from '../../../supabase/functions/_shared/oauth/user-db.js';

const DID = 'did:plc:abc123';
const SITE = 'https://kardelly.github.io/scrobble-this';
const row = (over = {}) => ({ id: 1, artist: 'Sepultura', track: 'Territory', album: 'Chaos A.D.', duration_s: 287, played_at: '2026-12-02T19:11:22.116Z', ...over });

// ---------- permissões ----------
test('permissão do Teal: exige criar fm.teal.feed.play, ou a ampla antiga', () => {
  assert.equal(hasTealPermission(`atproto ${TEAL_SCOPE}`), true);
  assert.equal(hasTealPermission('atproto repo:fm.teal.feed.play'), true);
  assert.equal(hasTealPermission('atproto transition:generic'), true);
  assert.equal(hasTealPermission('atproto repo:*'), true);
  assert.equal(hasTealPermission(POST_SCOPE), false);
  assert.equal(hasTealPermission('atproto repo:fm.teal.feed.playlist'), false, 'outra coleção com o mesmo começo');
  assert.equal(hasTealPermission(undefined), false);
});

test('escopo pedido soma só as opções ligadas', () => {
  assert.equal(connectScope({ weekly: true }), POST_SCOPE);
  assert.equal(connectScope({ teal: true }), `atproto ${TEAL_SCOPE}`);
  assert.equal(connectScope({ weekly: true, teal: true }), `${POST_SCOPE} ${TEAL_SCOPE}`);
  assert.equal(CLIENT_SCOPE, `${POST_SCOPE} ${TEAL_SCOPE}`);
  assert.equal(connectScope({}), 'atproto');
});

// ---------- registro ----------
test('corta em 256 bytes UTF-8 sem partir caractere', () => {
  assert.equal(clipBytes('abc'), 'abc');
  const cut = clipBytes('ã'.repeat(200)); // 2 bytes cada
  assert.equal(new TextEncoder().encode(cut).length, 256);
  const emoji = clipBytes('a' + '🎸'.repeat(100)); // 4 bytes cada
  assert.ok(new TextEncoder().encode(emoji).length <= 256);
  assert.ok(!emoji.includes('�'));
  assert.equal([...emoji].length, 64);
});

test('registro no formato do Teal, sem campos vazios', () => {
  assert.deepEqual(tealRecord(row()), {
    $type: TEAL_COLLECTION,
    trackName: 'Territory',
    artists: [{ artistName: 'Sepultura' }],
    releaseName: 'Chaos A.D.',
    duration: 287,
    playedTime: '2026-12-02T19:11:22.116Z',
    musicServiceUri: 'https://music.youtube.com',
    submissionClientAgent: 'io.github.kardelly.scrobble-this/1',
  });
  const bare = tealRecord(row({ album: null, duration_s: null, played_at: '2026-12-02 19:11:22.116+00' }));
  assert.equal('releaseName' in bare, false);
  assert.equal('duration' in bare, false);
  assert.equal(bare.playedTime, '2026-12-02T19:11:22.116Z', 'data do Postgres vira ISO');
});

test('chave do registro: TID de 13 caracteres, estável e ordenada pelo horário', async () => {
  const a = await tealRecordKey(row());
  assert.match(a, /^[234567a-j][234567a-z]{12}$/);
  assert.equal(await tealRecordKey(row()), a, 'reenviar gera a mesma chave');
  assert.notEqual(await tealRecordKey(row({ track: 'Amen' })), a, 'outra música no mesmo instante');
  const later = await tealRecordKey(row({ played_at: '2026-12-02T19:15:00Z' }));
  assert.ok(later > a, 'ordem alfabética segue o horário');
  // Os bits do horário voltam ao horário original (microssegundos).
  let n = 0n;
  for (const c of a) n = (n << 5n) | BigInt('234567abcdefghijklmnopqrstuvwxyz'.indexOf(c));
  assert.equal(Number(n >> 10n) / 1000, Date.parse('2026-12-02T19:11:22.116Z'));
});

// ---------- envio ----------
function syncEnv({ users = [{ id: 'u1', did: DID, teal_since: '2026-12-01T00:00:00Z', teal_error: null }], pending = [row()], scope = `atproto ${TEAL_SCOPE}`, batchOk = true, createOk = () => true, exists = () => false, restoreError = null } = {}) {
  const calls = { restore: 0, fetch: [], marked: [], setTeal: [], pendingArgs: [] };
  const session = {
    getTokenInfo: async () => ({ scope }),
    fetchHandler: async (path, init) => {
      calls.fetch.push({ path, body: init.body ? JSON.parse(init.body) : null });
      if (path.endsWith('applyWrites')) return new Response('{}', { status: batchOk ? 200 : 400 });
      if (path.endsWith('createRecord')) {
        const { rkey } = JSON.parse(init.body);
        return new Response('{}', { status: createOk(rkey) ? 200 : 400 });
      }
      if (path.includes('getRecord')) return new Response('{}', { status: exists(new URL(`https://x${path}`).searchParams.get('rkey')) ? 200 : 400 });
      throw new Error(`inesperado: ${path}`);
    },
  };
  const db = {
    listTealUsers: async ({ offset, limit }) => users.slice(offset, offset + limit),
    pendingTeal: async (id, args) => (calls.pendingArgs.push([id, args]), typeof pending === 'function' ? pending(id) : pending),
    markTealSent: async (ids, at) => void calls.marked.push([ids, at]),
    setTeal: async (id, s) => void calls.setTeal.push([id, s]),
  };
  const sync = createTealSync({
    db,
    restore: async () => {
      calls.restore++;
      if (restoreError) throw restoreError;
      return session;
    },
    isAuthError: (err) => err?.message === 'sessao_morta',
    now: () => new Date('2026-12-11T12:00:00Z'),
  });
  return { sync, calls };
}

test('envio: manda tudo numa chamada só, com chave estável, e marca como enviado', async () => {
  const env = syncEnv({ pending: [row(), row({ id: 2, track: 'Amen', played_at: '2026-12-02T19:19:05Z' })] });
  const result = await env.sync.sync();
  assert.deepEqual(result, { users: 1, sent: 2, failed: 0, reauth: 0, more_pending: 0, next: null });
  assert.equal(env.calls.fetch.length, 1);
  const { body } = env.calls.fetch[0];
  assert.equal(body.repo, DID);
  assert.equal(body.writes[0].$type, 'com.atproto.repo.applyWrites#create');
  assert.equal(body.writes[0].collection, TEAL_COLLECTION);
  assert.equal(body.writes[0].rkey, await tealRecordKey(row()));
  assert.equal(body.writes[1].value.trackName, 'Amen');
  assert.deepEqual(env.calls.marked, [[[1, 2], '2026-12-11T12:00:00.000Z']]);
  assert.deepEqual(env.calls.pendingArgs, [['u1', { since: '2026-12-01T00:00:00Z', limit: 50 }]]);
});

test('envio: sem nada pendente, nem abre a sessão do Bluesky', async () => {
  const env = syncEnv({ pending: [] });
  const result = await env.sync.sync();
  assert.equal(result.sent, 0);
  assert.equal(env.calls.restore, 0);
});

test('envio: se o lote falhar, tenta um por um e o que já existia conta como enviado', async () => {
  const rows = [row(), row({ id: 2, track: 'Amen' }), row({ id: 3, track: 'Refuse / Resist' })];
  const keys = await Promise.all(rows.map((r) => tealRecordKey(r)));
  const env = syncEnv({ pending: rows, batchOk: false, createOk: (k) => k !== keys[1], exists: (k) => k === keys[1] });
  const result = await env.sync.sync();
  assert.equal(result.sent, 3);
  assert.deepEqual(env.calls.marked[0][0], [1, 2, 3]);
  assert.deepEqual(env.calls.setTeal, [], 'sem erro, nada a registrar');
});

test('envio: o que falhou de verdade fica pendente e o painel mostra o aviso', async () => {
  const rows = [row(), row({ id: 2, track: 'Amen' })];
  const bad = await tealRecordKey(rows[1]);
  const env = syncEnv({ pending: rows, batchOk: false, createOk: (k) => k !== bad });
  const result = await env.sync.sync();
  assert.equal(result.sent, 1);
  assert.equal(result.failed, 1);
  assert.deepEqual(env.calls.marked[0][0], [1]);
  assert.deepEqual(env.calls.setTeal, [['u1', { enabled: true, error: 'falha_envio' }]]);
});

test('envio: depois de uma falha, o próximo envio certo limpa o aviso', async () => {
  const env = syncEnv({ users: [{ id: 'u1', did: DID, teal_since: 'x', teal_error: 'falha_envio' }] });
  await env.sync.sync();
  assert.deepEqual(env.calls.setTeal, [['u1', { enabled: true, error: null }]]);
});

test('envio: sessão vencida ou permissão retirada pedem reconexão, sem enviar nada', async () => {
  for (const env of [syncEnv({ restoreError: new Error('sessao_morta') }), syncEnv({ scope: POST_SCOPE })]) {
    const result = await env.sync.sync();
    assert.equal(result.reauth, 1);
    assert.deepEqual(env.calls.setTeal, [['u1', { enabled: true, error: 'reauth' }]]);
    assert.equal(env.calls.fetch.length, 0);
    assert.equal(env.calls.marked.length, 0);
  }
});

test('envio: falha de rede ao restaurar não pede reconexão', async () => {
  const env = syncEnv({ restoreError: new Error('timeout') });
  const result = await env.sync.sync();
  assert.equal(result.failed, 1);
  assert.equal(result.reauth, 0);
  assert.deepEqual(env.calls.setTeal, []);
});

test('envio: lote cheio avisa que há mais, e o cursor passa das 20 primeiras pessoas', async () => {
  const users = Array.from({ length: 25 }, (_, i) => ({ id: `u${i}`, did: `did:plc:p${i}`, teal_since: 's', teal_error: null }));
  const full = Array.from({ length: 50 }, (_, i) => row({ id: i + 1, track: `t${i}` }));
  const env = syncEnv({ users, pending: (id) => (id === 'u0' ? full : []) });
  const first = await env.sync.sync();
  assert.equal(first.users, 20);
  assert.equal(first.more_pending, 1);
  assert.equal(first.next, 20);
  const second = await env.sync.sync({ cursor: first.next });
  assert.equal(second.users, 5);
  assert.equal(second.next, null);
});

test('envio: o erro de uma pessoa não impede as outras', async () => {
  const users = [{ id: 'u1', did: DID, teal_since: 's' }, { id: 'u2', did: 'did:plc:outra', teal_since: 's' }];
  const env = syncEnv({ users, pending: (id) => { if (id === 'u1') throw new Error('banco'); return [row()]; } });
  const result = await env.sync.sync();
  assert.equal(result.failed, 1);
  assert.equal(result.sent, 1);
});

// ---------- endpoint interno ----------
const teal = (body, secret = 'segredo-do-job') =>
  new Request('https://p.supabase.co/functions/v1/auth/internal/teal', {
    method: 'POST', headers: secret ? { 'x-job-secret': secret } : {}, body: body === undefined ? undefined : JSON.stringify(body),
  });
const stubClient = () => ({ authorize: async () => new URL('https://bsky.social/x'), callback: async () => ({}) });
const tealHandler = (tealSync, extra = {}) =>
  createAuthHandler({ client: stubClient(), lookupHandle: async () => null, tealSync, jobSecret: 'segredo-do-job', log: () => {}, ...extra });

test('interno do Teal: exige o segredo e repassa o cursor', async () => {
  const seen = [];
  const h = tealHandler({ sync: async (args) => (seen.push(args), { users: 1, sent: 3, next: null }) });
  assert.equal((await h(teal({}, 'errado'))).status, 401);
  assert.equal((await h(teal({}, null))).status, 401);
  assert.equal(seen.length, 0);
  const res = await h(teal({ cursor: 20 }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, users: 1, sent: 3, next: null });
  assert.deepEqual(seen, [{ cursor: 20 }]);
  assert.equal((await h(teal())).status, 200, 'sem corpo começa do início');
});

test('interno do Teal: desligado sem segredo ou sem envio configurado, e erros sem detalhe', async () => {
  assert.equal((await tealHandler(undefined)(teal({}))).status, 503);
  assert.equal((await tealHandler({ sync: async () => ({}) }, { jobSecret: undefined })(teal({}, ''))).status, 503);
  const broken = await tealHandler({ sync: async () => { throw new Error('postgres://segredo'); } })(teal({}));
  assert.equal(broken.status, 500);
  assert.ok(!(await broken.text()).includes('segredo'));
  const bad = new Request('https://p.supabase.co/functions/v1/auth/internal/teal', { method: 'POST', headers: { 'x-job-secret': 'segredo-do-job' }, body: '{' });
  assert.equal((await tealHandler({ sync: async () => ({}) })(bad)).status, 400);
});

// ---------- retorno do pedido de permissão do Teal ----------
function connectEnv({ scope = `atproto ${TEAL_SCOPE}`, user = { id: 'u1', did: DID, weekly_post: false, teal_enabled: false }, appState = 'teal:u1', did = DID } = {}) {
  const calls = { signOut: 0, connected: [] };
  const session = { did, getTokenInfo: async () => ({ scope }), signOut: async () => void calls.signOut++ };
  const codes = [];
  const handler = createAuthHandler({
    client: stubClient(), lookupHandle: async () => null, log: () => {},
    connect: {
      client: { callback: async () => ({ session, state: appState }) },
      peekAppState: async () => appState,
      getUser: async (id) => (id === user.id ? user : null),
      onConnected: async (info) => void calls.connected.push(info),
    },
    fail: (code, status) => (codes.push(['fail', code, status]), new Response(null, { status: 302 })),
    succeed: (code) => (codes.push(['ok', code]), new Response(null, { status: 302 })),
  });
  return { handler, calls, codes };
}
const cb = (query = 'code=c&state=s&iss=i') => new Request(`https://p.supabase.co/functions/v1/auth/callback?${query}`);

test('Teal: permissão concedida liga o envio e mantém a sessão', async () => {
  const env = connectEnv();
  await env.handler(cb());
  assert.deepEqual(env.codes, [['ok', 'teal_ligado']]);
  assert.deepEqual(env.calls.connected, [{ userId: 'u1', did: DID, feature: 'teal', scope: `atproto ${TEAL_SCOPE}` }]);
  assert.equal(env.calls.signOut, 0);
});

test('Teal: cancelar no Bluesky volta com o erro do Teal', async () => {
  const env = connectEnv();
  await env.handler(cb('error=access_denied&state=s'));
  assert.deepEqual(env.codes, [['fail', 'teal_cancelado', 400]]);
});

test('Teal: recusar a permissão sem outra opção ligada revoga a sessão', async () => {
  const env = connectEnv({ scope: 'atproto' });
  await env.handler(cb());
  assert.deepEqual(env.codes, [['fail', 'teal_nao_autorizado', 400]]);
  assert.equal(env.calls.signOut, 1);
  assert.equal(env.calls.connected.length, 0);
});

test('Teal: recusar só a parte nova mantém a sessão que ainda serve ao post semanal', async () => {
  const env = connectEnv({ scope: POST_SCOPE, user: { id: 'u1', did: DID, weekly_post: true, teal_enabled: false } });
  await env.handler(cb());
  assert.deepEqual(env.codes, [['fail', 'teal_nao_autorizado', 400]]);
  assert.equal(env.calls.signOut, 0, 'o post semanal continua funcionando');
});

test('Teal: conta diferente da logada é recusada e revogada, mesmo com o post ligado', async () => {
  const env = connectEnv({ did: 'did:plc:outra', scope: `${POST_SCOPE} ${TEAL_SCOPE}`, user: { id: 'u1', did: DID, weekly_post: true } });
  await env.handler(cb());
  assert.deepEqual(env.codes, [['fail', 'teal_nao_autorizado', 400]]);
  assert.equal(env.calls.signOut, 1);
});

test('estado desconhecido não é tratado como pedido de permissão', async () => {
  let loginUsed = false;
  const h = createAuthHandler({
    client: { authorize: async () => new URL('https://bsky.social/x'), callback: async () => ((loginUsed = true), { session: { did: DID, signOut: async () => {} } }) },
    lookupHandle: async () => null, log: () => {},
    connect: { client: { callback: async () => { throw new Error('não deveria'); } }, peekAppState: async () => 'outra:u1', getUser: async () => null, onConnected: async () => {} },
  });
  await h(cb());
  assert.equal(loginUsed, true);
});

// ---------- painel ----------
function panelEnv(user = {}) {
  const state = { sessions: new Map(), revoked: [], deleted: [], setTeal: [], setWeekly: [], connects: [] };
  const db = {
    upsertUser: async () => ({ id: 'u1' }), purgeSessions: async () => {},
    createSession: async ({ tokenHash, expiresAt }) => void state.sessions.set(tokenHash, { user_id: 'u1', expires_at: expiresAt }),
    findSession: async (h) => state.sessions.get(h) ?? null,
    getUser: async () => ({ id: 'u1', did: DID, handle: 'f', created_at: 'c', has_token: false, weekly_post: false, teal_enabled: false, ...user }),
    setTeal: async (id, s) => void state.setTeal.push(s),
    setWeekly: async (id, s) => void state.setWeekly.push(s),
    deleteSessionByDid: async (did) => void state.deleted.push(did),
  };
  const panel = createPanel({
    db, siteUrl: SITE,
    startConnect: async (who) => (state.connects.push(who), new URL('https://bsky.social/oauth/authorize')),
    revokeSession: async (did) => void state.revoked.push(did),
  });
  return { panel, state };
}
const login = async (env) => new URL((await env.panel.finishLogin({ did: DID, handle: 'f' })).headers.get('location')).hash.slice(3);
const call = (env, method, route, token) =>
  env.panel.handle(new Request(`https://p.supabase.co/functions/v1/auth${route}`, { method, headers: { authorization: `Bearer ${token}` } }), route);

test('painel: ligar o Teal pede a permissão do Teal', async () => {
  const env = panelEnv();
  const res = await call(env, 'POST', '/me/teal/connect', await login(env));
  assert.equal(res.status, 200);
  assert.deepEqual(env.state.connects, [{ did: DID, userId: 'u1', feature: 'teal' }]);
});

test('painel: desligar o Teal sozinho revoga a sessão; com o post ligado, mantém', async () => {
  const alone = panelEnv({ teal_enabled: true });
  assert.equal((await call(alone, 'POST', '/me/teal/disconnect', await login(alone))).status, 204);
  assert.deepEqual(alone.state.revoked, [DID]);
  assert.deepEqual(alone.state.deleted, [DID]);
  assert.deepEqual(alone.state.setTeal, [{ enabled: false }]);

  const both = panelEnv({ teal_enabled: true, weekly_post: true });
  assert.equal((await call(both, 'POST', '/me/teal/disconnect', await login(both))).status, 204);
  assert.deepEqual(both.state.revoked, []);
  assert.deepEqual(both.state.deleted, []);
  assert.deepEqual(both.state.setTeal, [{ enabled: false }]);
});

test('painel: desligar o post com o Teal ligado mantém a sessão', async () => {
  const env = panelEnv({ teal_enabled: true, weekly_post: true });
  assert.equal((await call(env, 'POST', '/me/weekly/disconnect', await login(env))).status, 204);
  assert.deepEqual(env.state.revoked, []);
  assert.deepEqual(env.state.setWeekly, [{ enabled: false }]);
});

test('painel: rotas do Teal exigem sessão', async () => {
  const env = panelEnv();
  for (const route of ['/me/teal/connect', '/me/teal/disconnect']) {
    assert.equal((await call(env, 'POST', route, 'ps_invalido')).status, 401, route);
  }
});

// ---------- camada de dados ----------
function rec(responder = () => new Response('[]', { status: 200 })) {
  const calls = [];
  return { calls, fetchImpl: async (url, init = {}) => (calls.push({ url, init }), responder(url, init)) };
}
const dbWith = (r) => createUserDb({ supabaseUrl: 'https://p.supabase.co', serviceKey: 'svc', fetchImpl: r.fetchImpl });

test('dados: lista quem ligou o Teal, sem quem espera reconexão, em ordem estável', async () => {
  const r = rec();
  await dbWith(r).listTealUsers({ offset: 20, limit: 21 });
  const url = decodeURIComponent(r.calls[0].url);
  assert.match(url, /teal_enabled=eq\.true/);
  assert.match(url, /or=\(teal_error\.is\.null,teal_error\.neq\.reauth\)/);
  assert.match(url, /order=id\.asc&offset=20&limit=21/);
});

test('dados: pendentes só desde que ligou, do mais antigo ao mais novo; sem data, nada', async () => {
  const r = rec();
  const db = dbWith(r);
  assert.deepEqual(await db.pendingTeal('u1', { since: null, limit: 50 }), []);
  assert.equal(r.calls.length, 0);
  await db.pendingTeal('u1', { since: '2026-12-11T10:00:00+00:00', limit: 50 });
  const url = r.calls[0].url;
  assert.match(url, /teal_sent_at=is\.null/);
  assert.match(url, /played_at=gte\.2026-12-11T10%3A00%3A00%2B00%3A00/, 'o + do fuso precisa ir codificado');
  assert.match(url, /order=played_at\.asc&limit=50/);
});

test('dados: marcar enviados aceita só ids numéricos', async () => {
  const r = rec(() => new Response(null, { status: 204 }));
  const db = dbWith(r);
  await db.markTealSent([1, '2', 'x);drop'], '2026-12-11T12:00:00Z');
  assert.match(r.calls[0].url, /scrobbles\?id=in\.\(1,2\)$/);
  assert.deepEqual(JSON.parse(r.calls[0].init.body), { teal_sent_at: '2026-12-11T12:00:00Z' });
  await db.markTealSent([], 'x');
  assert.equal(r.calls.length, 1);
});

test('dados: ligar grava a data de início; reconectar sem data não mexe nela', async () => {
  const r = rec(() => new Response(null, { status: 204 }));
  const db = dbWith(r);
  await db.setTeal('u1', { enabled: true, since: '2026-12-11T12:00:00Z' });
  await db.setTeal('u1', { enabled: true, error: 'reauth' });
  assert.deepEqual(JSON.parse(r.calls[0].init.body), { teal_enabled: true, teal_error: null, teal_since: '2026-12-11T12:00:00Z' });
  assert.deepEqual(JSON.parse(r.calls[1].init.body), { teal_enabled: true, teal_error: 'reauth' });
});

// ---------- workflow ----------
test('o workflow do Teal é só manual (o cron fica no Supabase) e não imprime nada da pessoa', () => {
  const wf = readFileSync(new URL('../../../.github/workflows/teal-sync.yml', import.meta.url), 'utf8');
  assert.match(wf, /workflow_dispatch:/);
  assert.ok(!/^\s*schedule:/m.test(wf), 'o agendamento é do pg_cron, não do GitHub');
  assert.match(wf, /internal\/teal/);
  assert.match(wf, /secrets\.WEEKLY_JOB_SECRET/);
  assert.ok(!/set -x/.test(wf), 'set -x imprimiria o segredo e as respostas');
});
