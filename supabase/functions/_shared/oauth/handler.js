import { hasPostPermission, secretsMatch } from './post.js';

const SCOPE = 'atproto'; // login comum: só identidade, nenhum acesso à conta
const POST_STATE_PREFIX = 'post:'; // marca o retorno do pedido de permissão de postar
const MAX_POST_BODY = 1_700_000; // imagem de até ~950 KB em base64, mais o texto

const HANDLE_RE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeHandle(input) {
  const handle = String(input ?? '').trim().replace(/^@/, '').toLowerCase();
  return HANDLE_RE.test(handle) ? handle : null;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const POST_STATUS_HTTP = { posted: 200, already_posted: 200, skipped: 200, reauth: 409, invalid: 400, failed: 502 };

/**
 * Rotas do login, do painel e do post semanal. O cliente OAuth é injetado: em produção é o
 * da biblioteca oficial, nos testes é um falso. A confirmação de que a conta é de quem diz
 * ser (DID, servidor da conta e emissor) acontece dentro de `client.callback`, nunca aqui.
 *
 * - onLoginSuccess({did, handle}): o que fazer com a conta confirmada (padrão: devolver JSON).
 * - fail(code, status) / succeed(code): como mostrar erro e sucesso (em produção, voltam ao site).
 * - panel.handle(request, route): rotas do painel; devolve null se a rota não for dele.
 * - connect: o pedido de permissão de postar ({client, peekAppState, getUser, onConnected}).
 * - poster + jobSecret: o endpoint interno que o job semanal chama para publicar.
 */
export function createAuthHandler({
  client,
  lookupHandle,
  purgeOldStates = async () => {},
  onLoginSuccess,
  fail = (code, status) => json({ ok: false, error: code }, status),
  succeed = (code) => json({ ok: true, code }),
  panel,
  connect,
  poster,
  jobSecret,
  log = console.error,
}) {
  async function login(url) {
    const handle = normalizeHandle(url.searchParams.get('handle'));
    if (!handle) return fail('handle_invalido', 400);

    try {
      await purgeOldStates();
      const target = await client.authorize(handle, { scope: SCOPE });
      return Response.redirect(target.toString(), 302);
    } catch (err) {
      log('auth/login falhou:', err?.message);
      return fail('login_indisponivel', 502);
    }
  }

  async function isConnectReturn(url) {
    if (!connect) return false;
    try {
      const appState = await connect.peekAppState(url.searchParams.get('state'));
      return typeof appState === 'string' && appState.startsWith(POST_STATE_PREFIX);
    } catch {
      return false;
    }
  }

  /** Volta do Bluesky depois da pessoa autorizar o post semanal. */
  async function callbackConnect(url) {
    let session;
    let appState;
    try {
      ({ session, state: appState } = await connect.client.callback(url.searchParams));
    } catch (err) {
      // Não registra os parâmetros: eles carregam o código de autorização.
      log('auth/callback (post) falhou:', err?.name, err?.message);
      return fail('post_falhou', 400);
    }

    const userId = String(appState).slice(POST_STATE_PREFIX.length);
    let allowed = false;
    try {
      const user = await connect.getUser(userId);
      const info = await session.getTokenInfo(false);
      // A conta que autorizou precisa ser a de quem está no painel, e as duas permissões
      // (postar e enviar imagem) precisam ter sido concedidas.
      allowed = Boolean(user) && user.did === session.did && hasPostPermission(info.scope);
    } catch (err) {
      log('auth/callback (post): não consegui conferir a autorização:', err?.message);
    }

    if (!allowed) {
      try {
        await session.signOut(); // revoga no Bluesky e apaga a sessão guardada
      } catch (err) {
        log('auth/callback (post): não consegui encerrar a sessão:', err?.message);
      }
      return fail('post_nao_autorizado', 400);
    }

    try {
      await connect.onConnected({ userId, did: session.did });
    } catch (err) {
      log('auth/callback (post): falha ao ligar o post semanal:', err?.message);
      try {
        await session.signOut();
      } catch {
        // melhor esforço
      }
      return fail('erro_interno', 500);
    }
    return succeed('post_ligado');
  }

  async function callback(url) {
    const connectReturn = await isConnectReturn(url);

    // A pessoa recusou ou o Bluesky devolveu erro: não há o que confirmar.
    if (url.searchParams.get('error')) return fail(connectReturn ? 'post_cancelado' : 'login_cancelado', 400);
    if (connectReturn) return callbackConnect(url);

    let session;
    try {
      ({ session } = await client.callback(url.searchParams));
    } catch (err) {
      log('auth/callback falhou:', err?.name, err?.message);
      return fail('login_falhou', 400);
    }

    const did = session.did;
    // Só identidade: encerra a sessão no Bluesky e não guarda nenhum token.
    try {
      await session.signOut();
    } catch (err) {
      log('auth/callback: não consegui encerrar a sessão:', err?.message);
    }

    let handle = null;
    try {
      handle = await lookupHandle(did);
    } catch {
      // O handle é só para exibir; a identidade é o DID.
    }

    if (!onLoginSuccess) return json({ ok: true, did, handle });
    try {
      return await onLoginSuccess({ did, handle });
    } catch (err) {
      log('auth/callback: falha ao abrir a sessão do painel:', err?.message);
      return fail('erro_interno', 500);
    }
  }

  /** Endpoint do job semanal: recebe o post pronto (texto + imagem) e publica. */
  async function internalPost(request) {
    if (!poster || !jobSecret) return json({ ok: false, error: 'indisponivel' }, 503);
    if (!(await secretsMatch(request.headers.get('x-job-secret'), jobSecret))) {
      return json({ ok: false, error: 'nao_autorizado' }, 401);
    }

    const raw = await request.text();
    if (raw.length > MAX_POST_BODY) return json({ ok: false, error: 'corpo_grande_demais' }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, error: 'json_invalido' }, 400);
    }

    try {
      const result = await poster.post(body);
      return json({ ok: result.status === 'posted' || result.status === 'already_posted' || result.status === 'skipped', ...result }, POST_STATUS_HTTP[result.status] ?? 500);
    } catch (err) {
      log('auth/internal/post falhou:', err?.message);
      return json({ ok: false, error: 'erro_interno' }, 500);
    }
  }

  return async function handle(request) {
    const url = new URL(request.url);
    const route = url.pathname.match(/(?:^|\/)auth(\/.*)?$/)?.[1] ?? url.pathname;

    if (panel) {
      const response = await panel.handle(request, route);
      if (response) return response;
    }

    if (route === '/internal/post' && request.method === 'POST') return internalPost(request);

    if (request.method !== 'GET') return json({ ok: false, error: 'metodo_nao_permitido' }, 405);
    if (route === '/login') return login(url);
    if (route === '/callback') return callback(url);
    if (route === '/health') return json({ ok: true });
    return json({ ok: false, error: 'nao_encontrado' }, 404);
  };
}

/** Handle exibido ao lado do DID, vindo do índice público do Bluesky. */
export function createHandleLookup(fetchImpl = fetch) {
  return async function lookupHandle(did) {
    const res = await fetchImpl(
      `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(did)}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body.handle === 'string' ? body.handle : null;
  };
}
