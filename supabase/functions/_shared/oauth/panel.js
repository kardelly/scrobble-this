const SESSION_TTL_MS = 30 * 24 * 60 * 60_000; // 30 dias

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const toBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Painel: sessão de quem entrou pelo Bluesky e as ações da conta (ver, gerar token, apagar).
 * A sessão é um token aleatório que o navegador guarda e o banco guarda só como hash.
 * Autenticação por cabeçalho Authorization (sem cookies), então não há CSRF.
 */
export function createPanel({
  db,
  siteUrl,
  startConnect, // ({did, userId, feature}) => URL do Bluesky pedindo a permissão ('post' ou 'teal'); ausente = recurso indisponível
  revokeSession = async () => {}, // did => revoga no Bluesky a sessão guardada (melhor esforço)
  now = () => Date.now(),
  randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n)),
}) {
  const origin = new URL(siteUrl).origin;

  const corsHeaders = (request) => {
    const headers = { vary: 'Origin' };
    if (request.headers.get('origin') === origin) headers['access-control-allow-origin'] = origin;
    return headers;
  };

  const reply = (request, body, status = 200) =>
    new Response(body === null ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...corsHeaders(request) },
    });

  async function authenticate(request) {
    const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const tokenHash = await sha256Hex(token);
    const session = await db.findSession(tokenHash);
    if (!session || Date.parse(session.expires_at) <= now()) return null;
    const user = await db.getUser(session.user_id);
    return user ? { user, tokenHash } : null;
  }

  /** Depois que o Bluesky confirmou a conta: cria o usuário e a sessão, e volta ao painel. */
  async function finishLogin({ did, handle }) {
    const { id } = await db.upsertUser({ did, handle });
    await db.purgeSessions(new Date(now()).toISOString());

    const sessionToken = `ps_${toBase64Url(randomBytes(32))}`;
    await db.createSession({
      userId: id,
      tokenHash: await sha256Hex(sessionToken),
      expiresAt: new Date(now() + SESSION_TTL_MS).toISOString(),
    });

    // O token vai no fragmento (#), que o navegador não envia a servidor nenhum.
    return new Response(null, {
      status: 302,
      headers: { location: `${siteUrl}/painel.html#s=${sessionToken}`, 'cache-control': 'no-store' },
    });
  }

  const ROUTES = new Set(['/me', '/me/scrobbles', '/me/token', '/logout', '/me/weekly/connect', '/me/weekly/disconnect', '/me/weekly/lang', '/me/teal/connect', '/me/teal/disconnect']);
  const POST_LANGS = new Set(['en', 'pt']);
  const DEFAULT_PAGE = 50;
  const MAX_PAGE = 100;

  async function readJson(request) {
    try {
      return await request.json();
    } catch {
      return null; // corpo ausente ou inválido
    }
  }

  /** Revoga no Bluesky (melhor esforço) e apaga a sessão guardada de qualquer jeito. */
  async function dropBlueskySession(did) {
    try {
      await revokeSession(did);
    } catch (err) {
      console.error('painel: não consegui revogar a sessão do Bluesky:', err?.message);
    }
    await db.deleteSessionByDid(did);
  }

  /** Devolve null quando a rota não é do painel. */
  async function handle(request, route) {
    if (!ROUTES.has(route)) return null;

    if (request.method === 'OPTIONS') {
      const allowed = request.headers.get('origin') === origin;
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(request),
          ...(allowed
            ? { 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' }
            : {}),
        },
      });
    }

    try {
      const auth = await authenticate(request);
      if (!auth) return reply(request, { ok: false, error: 'sessao_invalida' }, 401);
      const { user, tokenHash } = auth;

      if (route === '/me' && request.method === 'GET') {
        const [stats, weekly, teal] = await Promise.all([db.scrobbleStats(user.id), db.getWeekly(user.id), db.getTeal(user.id)]);
        return reply(request, {
          ok: true,
          did: user.did,
          handle: user.handle,
          has_token: user.has_token,
          member_since: user.created_at,
          scrobbles: stats.total,
          last_scrobble_at: stats.last,
          weekly: { available: Boolean(startConnect), ...weekly },
          teal: { available: Boolean(startConnect), ...teal },
        });
      }

      if (route === '/me/scrobbles' && request.method === 'GET') {
        // Histórico em páginas: "before" é o played_at do último item já mostrado.
        const params = new URL(request.url).searchParams;
        const before = params.get('before');
        if (before !== null && !Number.isFinite(Date.parse(before))) return reply(request, { ok: false, error: 'data_invalida' }, 400);
        const asked = Number.parseInt(params.get('limit') ?? '', 10);
        const limit = Number.isFinite(asked) && asked > 0 ? Math.min(asked, MAX_PAGE) : DEFAULT_PAGE;
        // Pede um a mais só para saber se existe outra página.
        const rows = await db.listScrobbles(user.id, { before: before && new Date(before).toISOString(), limit: limit + 1 });
        const items = rows.slice(0, limit);
        return reply(request, { ok: true, items, next: rows.length > limit ? items.at(-1).played_at : null });
      }

      if (route === '/me' && request.method === 'DELETE') {
        let body = null;
        try {
          body = await request.json();
        } catch {
          // corpo ausente ou inválido cai na checagem abaixo
        }
        if (body?.confirm !== 'apagar-tudo') return reply(request, { ok: false, error: 'confirmacao_ausente' }, 400);
        // Revoga no Bluesky a permissão de postar antes de apagar, para não sobrar acesso por aí.
        try {
          await revokeSession(user.did);
        } catch (err) {
          console.error('painel: não consegui revogar a sessão do Bluesky:', err?.message);
        }
        await db.deleteUser(user.id);
        return reply(request, null, 204);
      }

      if (route === '/me/weekly/lang' && request.method === 'POST') {
        const body = await readJson(request);
        if (!POST_LANGS.has(body?.lang)) return reply(request, { ok: false, error: 'idioma_invalido' }, 400);
        await db.setPostLang(user.id, body.lang);
        return reply(request, { ok: true, post_lang: body.lang });
      }

      if (route === '/me/weekly/connect' && request.method === 'POST') {
        if (!startConnect) return reply(request, { ok: false, error: 'post_indisponivel' }, 503);
        // O idioma escolhido no painel vale a partir do primeiro post (opcional).
        const body = await readJson(request);
        if (body?.lang !== undefined) {
          if (!POST_LANGS.has(body.lang)) return reply(request, { ok: false, error: 'idioma_invalido' }, 400);
          await db.setPostLang(user.id, body.lang);
        }
        try {
          const url = await startConnect({ did: user.did, userId: user.id, feature: 'post' });
          return reply(request, { ok: true, url: String(url) });
        } catch (err) {
          console.error('painel: não consegui iniciar a permissão de postar:', err?.message);
          return reply(request, { ok: false, error: 'login_indisponivel' }, 502);
        }
      }

      if (route === '/me/teal/connect' && request.method === 'POST') {
        if (!startConnect) return reply(request, { ok: false, error: 'teal_indisponivel' }, 503);
        try {
          const url = await startConnect({ did: user.did, userId: user.id, feature: 'teal' });
          return reply(request, { ok: true, url: String(url) });
        } catch (err) {
          console.error('painel: não consegui iniciar a permissão do Teal:', err?.message);
          return reply(request, { ok: false, error: 'login_indisponivel' }, 502);
        }
      }

      // Desligar uma opção só revoga a sessão do Bluesky quando a outra também está desligada:
      // as duas usam a mesma sessão guardada.
      if (route === '/me/weekly/disconnect' && request.method === 'POST') {
        if (!user.teal_enabled) await dropBlueskySession(user.did);
        await db.setWeekly(user.id, { enabled: false });
        return reply(request, null, 204);
      }

      if (route === '/me/teal/disconnect' && request.method === 'POST') {
        if (!user.weekly_post) await dropBlueskySession(user.did);
        await db.setTeal(user.id, { enabled: false });
        return reply(request, null, 204);
      }

      if (route === '/me/token' && request.method === 'POST') {
        const token = `sc_${toHex(randomBytes(24))}`;
        await db.setTokenHash(user.id, await sha256Hex(token));
        // O token só existe aqui: o banco guarda o hash e não há como mostrá-lo de novo.
        return reply(request, { ok: true, token });
      }

      if (route === '/logout' && request.method === 'POST') {
        await db.deleteSession(tokenHash);
        return reply(request, null, 204);
      }

      return reply(request, { ok: false, error: 'metodo_nao_permitido' }, 405);
    } catch (err) {
      console.error('painel falhou:', err?.message);
      return reply(request, { ok: false, error: 'erro_interno' }, 500);
    }
  }

  return { finishLogin, handle };
}
