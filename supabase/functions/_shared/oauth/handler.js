const SCOPE = 'atproto'; // só identidade: nenhum acesso à conta além de confirmar quem é

const HANDLE_RE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeHandle(input) {
  const handle = String(input ?? '').trim().replace(/^@/, '').toLowerCase();
  return HANDLE_RE.test(handle) ? handle : null;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * Rotas do login e do painel. O cliente OAuth é injetado: em produção é o da biblioteca
 * oficial, nos testes é um falso. A confirmação de que a conta é de quem diz ser (DID,
 * servidor da conta e emissor) acontece dentro de `client.callback`, nunca aqui.
 *
 * - onLoginSuccess({did, handle}): o que fazer com a conta confirmada (padrão: devolver JSON).
 * - fail(code, status): como mostrar um erro (padrão: JSON; em produção, volta ao site).
 * - panel.handle(request, route): rotas do painel; devolve null se a rota não for dele.
 */
export function createAuthHandler({
  client,
  lookupHandle,
  purgeOldStates = async () => {},
  onLoginSuccess,
  fail = (code, status) => json({ ok: false, error: code }, status),
  panel,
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

  async function callback(url) {
    // A pessoa recusou ou o Bluesky devolveu erro: não há o que confirmar.
    if (url.searchParams.get('error')) return fail('login_cancelado', 400);

    let session;
    try {
      ({ session } = await client.callback(url.searchParams));
    } catch (err) {
      // Não registra os parâmetros: eles carregam o código de autorização.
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

  return async function handle(request) {
    const url = new URL(request.url);
    const route = url.pathname.match(/(?:^|\/)auth(\/.*)?$/)?.[1] ?? url.pathname;

    if (panel) {
      const response = await panel.handle(request, route);
      if (response) return response;
    }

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
