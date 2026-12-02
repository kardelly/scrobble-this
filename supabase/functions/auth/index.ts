import { OAuthClient, isExpectedSessionError } from 'npm:@atproto/oauth-client@0.10.0';
import { JoseKey } from 'npm:@atproto/jwk-jose@0.2.5';
import { createAuthHandler, createHandleLookup } from '../_shared/oauth/handler.js';
import { createGuardedFetch } from '../_shared/oauth/guarded-fetch.js';
import { createMemoryStore, createStateDb, createStateStore } from '../_shared/oauth/stores.js';
import { createUserDb } from '../_shared/oauth/user-db.js';
import { createPanel } from '../_shared/oauth/panel.js';
import { createCipher } from '../_shared/oauth/crypto.js';
import { createSessionStore } from '../_shared/oauth/session-store.js';
import { POST_SCOPE, createPoster } from '../_shared/oauth/post.js';

// Publicada no GitHub Pages; o Bluesky busca este mesmo endereço para conhecer o app.
const DEFAULT_CLIENT_ID = 'https://kardelly.github.io/scrobble-this/oauth/client-metadata.json';
const SITE_URL = 'https://kardelly.github.io/scrobble-this';

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`variável de ambiente ausente: ${name}`);
  return value;
}

const jsonHeaders = { 'content-type': 'application/json' };
const importKey = (jwk: Record<string, unknown>) => JoseKey.fromImportable(jwk as never);

async function build() {
  const guardedFetch = createGuardedFetch();
  const clientId = Deno.env.get('OAUTH_CLIENT_ID') ?? DEFAULT_CLIENT_ID;
  const supabaseUrl = required('SUPABASE_URL');
  const serviceKey = required('SUPABASE_SERVICE_ROLE_KEY');

  // Uma única fonte de verdade para os metadados: o arquivo público que o Bluesky também lê.
  const clientMetadata = await OAuthClient.fetchMetadata({ clientId, fetch: guardedFetch });

  const privateJwk = JSON.parse(atob(required('OAUTH_PRIVATE_JWK_B64')));
  const appKey = await JoseKey.fromImportable(privateJwk, privateJwk.kid);

  const stateDb = createStateDb({ supabaseUrl, serviceKey });
  const stateStore = createStateStore({ db: stateDb, importKey });
  const userDb = createUserDb({ supabaseUrl, serviceKey });

  const runtimeImplementation = {
    createKey: (algs: string[]) => JoseKey.generate(algs),
    getRandomValues: (length: number) => crypto.getRandomValues(new Uint8Array(length)),
    digest: async (bytes: Uint8Array<ArrayBuffer>, alg: { name: string }) =>
      new Uint8Array(await crypto.subtle.digest(alg.name.replace('sha', 'SHA-'), bytes)),
  };
  const makeClient = (sessionStore: unknown) =>
    new OAuthClient({
      responseMode: 'query',
      clientMetadata,
      keyset: [appKey],
      handleResolver: 'https://bsky.social',
      stateStore,
      sessionStore: sessionStore as never,
      fetch: guardedFetch,
      runtimeImplementation,
    });

  // Login comum: só identidade, nada fica guardado.
  const loginClient = makeClient(createMemoryStore());

  // Post semanal: precisa da chave de criptografia. Sem ela o recurso fica desligado
  // (o painel esconde o botão) e o login continua funcionando.
  let startConnect;
  let revokeSession;
  let connect;
  let poster;
  const encryptionKey = Deno.env.get('SESSION_ENC_KEY');
  if (encryptionKey) {
    const cipher = await createCipher(encryptionKey);
    const postClient = makeClient(createSessionStore({ db: userDb, cipher, importKey }));

    startConnect = ({ did, userId }: { did: string; userId: string }) =>
      postClient.authorize(did, { scope: POST_SCOPE, state: `post:${userId}` });

    revokeSession = async (did: string) => {
      if (!(await userDb.getSession(did))) return; // nada guardado, nada a revogar
      const session = await postClient.restore(did, false);
      await session.signOut(); // revoga no Bluesky e apaga a sessão do banco
    };

    connect = {
      client: postClient,
      peekAppState: (key: string) => stateStore.appState(key),
      getUser: (id: string) => userDb.getUser(id),
      onConnected: ({ userId }: { userId: string }) => userDb.setWeekly(userId, { enabled: true, error: null }),
    };

    poster = createPoster({
      db: userDb,
      restore: (did: string) => postClient.restore(did),
      isAuthError: isExpectedSessionError,
    });
  }

  const panel = createPanel({ db: userDb, siteUrl: SITE_URL, startConnect, revokeSession });
  const back = (param: string, code: string) => Response.redirect(`${SITE_URL}/painel.html?${param}=${encodeURIComponent(code)}`, 302);

  return createAuthHandler({
    client: loginClient,
    lookupHandle: createHandleLookup(guardedFetch),
    purgeOldStates: () => stateDb.purge(new Date(Date.now() - 60 * 60_000).toISOString()),
    onLoginSuccess: panel.finishLogin,
    // Quem está no navegador volta ao painel com uma mensagem, em vez de ver JSON.
    fail: (code: string) => back('erro', code),
    succeed: (code: string) => back('ok', code),
    panel,
    connect,
    poster,
    jobSecret: Deno.env.get('WEEKLY_JOB_SECRET'),
  });
}

let handler: Promise<(request: Request) => Promise<Response>> | null = null;

// Deploy sem verificação de JWT: as rotas são públicas (quem entra ainda não tem sessão) e
// o endpoint interno do job se protege com o segredo próprio.
//   supabase functions deploy auth --no-verify-jwt
Deno.serve(async (request: Request) => {
  try {
    handler ??= build();
    return await (await handler)(request);
  } catch (err) {
    handler = null; // permite tentar de novo no próximo pedido
    console.error('auth: falha ao iniciar:', (err as Error).message);
    return new Response(JSON.stringify({ ok: false, error: 'erro_interno' }), { status: 500, headers: jsonHeaders });
  }
});
