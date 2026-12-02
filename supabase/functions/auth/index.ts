import { OAuthClient } from 'npm:@atproto/oauth-client@0.10.0';
import { JoseKey } from 'npm:@atproto/jwk-jose@0.2.5';
import { createAuthHandler, createHandleLookup } from '../_shared/oauth/handler.js';
import { createGuardedFetch } from '../_shared/oauth/guarded-fetch.js';
import { createMemoryStore, createStateDb, createStateStore } from '../_shared/oauth/stores.js';
import { createUserDb } from '../_shared/oauth/user-db.js';
import { createPanel } from '../_shared/oauth/panel.js';

// Publicada no GitHub Pages; o Bluesky busca este mesmo endereço para conhecer o app.
const DEFAULT_CLIENT_ID = 'https://kardelly.github.io/scrobble-this/oauth/client-metadata.json';
const SITE_URL = 'https://kardelly.github.io/scrobble-this';

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`variável de ambiente ausente: ${name}`);
  return value;
}

const jsonHeaders = { 'content-type': 'application/json' };

async function build() {
  const guardedFetch = createGuardedFetch();
  const clientId = Deno.env.get('OAUTH_CLIENT_ID') ?? DEFAULT_CLIENT_ID;

  // Uma única fonte de verdade para os metadados: o arquivo público que o Bluesky também lê.
  const clientMetadata = await OAuthClient.fetchMetadata({ clientId, fetch: guardedFetch });

  const privateJwk = JSON.parse(atob(required('OAUTH_PRIVATE_JWK_B64')));
  const appKey = await JoseKey.fromImportable(privateJwk, privateJwk.kid);

  const db = createStateDb({
    supabaseUrl: required('SUPABASE_URL'),
    serviceKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  });

  const client = new OAuthClient({
    responseMode: 'query',
    clientMetadata,
    keyset: [appKey],
    handleResolver: 'https://bsky.social',
    stateStore: createStateStore({ db, importKey: (jwk: Record<string, unknown>) => JoseKey.fromImportable(jwk as never) }),
    sessionStore: createMemoryStore(),
    fetch: guardedFetch,
    runtimeImplementation: {
      createKey: (algs: string[]) => JoseKey.generate(algs),
      getRandomValues: (length: number) => crypto.getRandomValues(new Uint8Array(length)),
      digest: async (bytes: Uint8Array<ArrayBuffer>, alg: { name: string }) =>
        new Uint8Array(await crypto.subtle.digest(alg.name.replace('sha', 'SHA-'), bytes)),
    },
  });

  const userDb = createUserDb({
    supabaseUrl: required('SUPABASE_URL'),
    serviceKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  });
  const panel = createPanel({ db: userDb, siteUrl: SITE_URL });

  return createAuthHandler({
    client,
    lookupHandle: createHandleLookup(guardedFetch),
    purgeOldStates: () => db.purge(new Date(Date.now() - 60 * 60_000).toISOString()),
    onLoginSuccess: panel.finishLogin,
    // Quem está no navegador volta ao painel com uma mensagem, em vez de ver JSON.
    fail: (code: string) => Response.redirect(`${SITE_URL}/painel.html?erro=${encodeURIComponent(code)}`, 302),
    panel,
  });
}

let handler: Promise<(request: Request) => Promise<Response>> | null = null;

// Deploy sem verificação de JWT: as rotas são públicas (quem entra ainda não tem sessão).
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
