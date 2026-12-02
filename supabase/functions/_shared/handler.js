import { validateScrobble } from './scrobble.js';

const MAX_BODY_BYTES = 4 * 1024;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Handler HTTP usando só APIs web padrão, para rodar igual na Edge Function
 * (Deno) e nos testes (Node) com um fetch simulado.
 */
export function createHandler({ supabaseUrl, serviceKey, fetchImpl = fetch }) {
  const db = (path, init = {}) =>
    fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        'content-type': 'application/json',
        ...init.headers,
      },
    });

  async function findUserId(token) {
    const hash = await sha256Hex(token);
    const res = await db(`users?token_hash=eq.${hash}&select=id&limit=1`);
    if (!res.ok) throw new Error(`supabase users: ${res.status}`);
    const rows = await res.json();
    return rows[0]?.id ?? null;
  }

  async function scrobble(request) {
    const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'token ausente' }, 401);

    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: 'corpo grande demais' }, 413);

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: 'JSON inválido' }, 400);
    }

    const parsed = validateScrobble(body);
    if (!parsed.ok) return json({ error: parsed.error }, 400);

    const userId = await findUserId(token);
    if (!userId) return json({ error: 'token inválido' }, 401);

    // Duplicata (mesmo user/horário/artista/faixa) é ignorada, então reenviar é seguro.
    const res = await db('scrobbles?on_conflict=user_id,played_at,artist,track', {
      method: 'POST',
      headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: userId, ...parsed.value }),
    });
    if (!res.ok) return json({ error: 'falha ao gravar' }, 502);
    return json({ ok: true }, 201);
  }

  return async function handle(request) {
    // A função se chama "api". Dependendo de quem encaminha, o caminho chega como
    // /api/scrobble, /functions/v1/api/scrobble ou só /scrobble; tudo vira /scrobble.
    const { pathname } = new URL(request.url);
    const match = pathname.match(/(?:^|\/)api(\/.*)?$/);
    const route = match ? match[1] || '/' : pathname;
    try {
      if (request.method === 'POST' && route === '/scrobble') return await scrobble(request);
      if (request.method === 'GET' && route === '/health') return json({ ok: true });
      return json({ error: 'não encontrado' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: 'erro interno' }, 500);
    }
  };
}
