// Acesso a usuários, sessões do painel, sessões do Bluesky e reservas do post semanal pela
// API REST do Supabase. Nada aqui devolve token ou hash: quem chama só recebe o que o
// painel pode mostrar.

export function createUserDb({ supabaseUrl, serviceKey, fetchImpl = fetch }) {
  const enc = encodeURIComponent;
  const call = (path, init = {}) =>
    fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        'content-type': 'application/json',
        ...init.headers,
      },
    });
  const ok = async (pending, what) => {
    const res = await pending;
    if (!res.ok) throw new Error(`${what}: ${res.status}`);
    return res;
  };
  const rows = async (pending, what) => (await (await ok(pending, what)).json());

  return {
    /** Cria o usuário pelo DID ou atualiza o handle. Sem handle, não apaga o que já existe. */
    async upsertUser({ did, handle }) {
      const res = await ok(
        call('users?on_conflict=did&select=id', {
          method: 'POST',
          headers: { prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(handle ? { did, handle } : { did }),
        }),
        'usuário gravar',
      );
      return (await res.json())[0];
    },

    async getUser(id) {
      const [user] = await rows(call(`users?id=eq.${enc(id)}&select=id,did,handle,created_at,token_hash,weekly_post,teal_enabled&limit=1`), 'usuário ler');
      if (!user) return null;
      return {
        id: user.id, did: user.did, handle: user.handle, created_at: user.created_at,
        has_token: user.token_hash != null, weekly_post: user.weekly_post === true,
        teal_enabled: user.teal_enabled === true,
      };
    },

    async getUserByDid(did) {
      const [user] = await rows(call(`users?did=eq.${enc(did)}&select=id,did,handle,weekly_post&limit=1`), 'usuário ler por DID');
      return user ? { id: user.id, did: user.did, handle: user.handle, weekly_post: user.weekly_post === true } : null;
    },

    async setTokenHash(id, tokenHash) {
      await ok(call(`users?id=eq.${enc(id)}`, { method: 'PATCH', body: JSON.stringify({ token_hash: tokenHash }) }), 'token gravar');
    },

    async deleteUser(id) {
      // As sessões, as reservas e os scrobbles saem junto (on delete cascade).
      await ok(call(`users?id=eq.${enc(id)}`, { method: 'DELETE' }), 'usuário apagar');
    },

    // ---------- sessões do painel ----------
    async createSession({ userId, tokenHash, expiresAt }) {
      await ok(
        call('panel_sessions', {
          method: 'POST',
          headers: { prefer: 'return=minimal' },
          body: JSON.stringify({ user_id: userId, token_hash: tokenHash, expires_at: expiresAt }),
        }),
        'sessão criar',
      );
    },

    async findSession(tokenHash) {
      const [session] = await rows(call(`panel_sessions?token_hash=eq.${enc(tokenHash)}&select=user_id,expires_at&limit=1`), 'sessão ler');
      return session ?? null;
    },

    async deleteSession(tokenHash) {
      await ok(call(`panel_sessions?token_hash=eq.${enc(tokenHash)}`, { method: 'DELETE' }), 'sessão apagar');
    },

    async purgeSessions(beforeIso) {
      await ok(call(`panel_sessions?expires_at=lt.${enc(beforeIso)}`, { method: 'DELETE' }), 'sessões limpar');
    },

    /** Quantidade total e o horário do último scrobble. */
    async scrobbleStats(userId) {
      const res = await ok(
        call(`scrobbles?user_id=eq.${enc(userId)}&select=played_at&order=played_at.desc&limit=1`, { headers: { prefer: 'count=exact' } }),
        'scrobbles contar',
      );
      const list = await res.json();
      const total = Number((res.headers.get('content-range') ?? '').split('/')[1]);
      return { total: Number.isFinite(total) ? total : list.length, last: list[0]?.played_at ?? null };
    },

    /** Scrobbles da pessoa, do mais recente para o mais antigo, opcionalmente antes de uma data. */
    async listScrobbles(userId, { before = null, limit }) {
      const cut = before ? `&played_at=lt.${enc(before)}` : '';
      return rows(
        call(`scrobbles?user_id=eq.${enc(userId)}&select=artist,track,album,cover_url,played_at&order=played_at.desc&limit=${limit}${cut}`),
        'scrobbles listar',
      );
    },

    // ---------- sessões do Bluesky (conteúdo já cifrado) ----------
    async getSession(did) {
      const [row] = await rows(call(`oauth_sessions?did=eq.${enc(did)}&select=value,scope&limit=1`), 'sessão bluesky ler');
      return row ?? null;
    },

    async saveSession({ did, value, scope }) {
      const [user] = await rows(call(`users?did=eq.${enc(did)}&select=id&limit=1`), 'sessão bluesky usuário');
      if (!user) throw new Error('sessão bluesky: usuário não encontrado');
      await ok(
        call('oauth_sessions?on_conflict=did', {
          method: 'POST',
          headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ did, user_id: user.id, value, scope, updated_at: new Date().toISOString() }),
        }),
        'sessão bluesky gravar',
      );
    },

    async deleteSessionByDid(did) {
      await ok(call(`oauth_sessions?did=eq.${enc(did)}`, { method: 'DELETE' }), 'sessão bluesky apagar');
    },

    // ---------- post semanal ----------
    async setWeekly(userId, { enabled, error = null }) {
      await ok(
        call(`users?id=eq.${enc(userId)}`, { method: 'PATCH', body: JSON.stringify({ weekly_post: enabled, weekly_post_error: error }) }),
        'post semanal gravar',
      );
    },

    /** Estado do post semanal para o painel (nunca devolve a sessão em si). */
    async getWeekly(userId) {
      const [user] = await rows(call(`users?id=eq.${enc(userId)}&select=weekly_post,weekly_post_error,post_lang&limit=1`), 'post semanal ler');
      const sessions = await rows(call(`oauth_sessions?user_id=eq.${enc(userId)}&select=did&limit=1`), 'post semanal sessão');
      const [last] = await rows(call(`weekly_posts?user_id=eq.${enc(userId)}&post_uri=not.is.null&select=created_at&order=created_at.desc&limit=1`), 'post semanal último');
      return {
        enabled: user?.weekly_post === true,
        connected: sessions.length > 0,
        error: user?.weekly_post_error ?? null,
        last_posted_at: last?.created_at ?? null,
        post_lang: user?.post_lang === 'pt' ? 'pt' : 'en',
      };
    },

    /** Idioma do post semanal ('en' ou 'pt'). */
    async setPostLang(userId, lang) {
      await ok(call(`users?id=eq.${enc(userId)}`, { method: 'PATCH', body: JSON.stringify({ post_lang: lang }) }), 'idioma do post gravar');
    },

    /** Reserva a semana antes de postar. Devolve false se já estava reservada. */
    async claimWeek(userId, week) {
      const claimed = await rows(
        call('weekly_posts?on_conflict=user_id,week&select=id', {
          method: 'POST',
          headers: { prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify({ user_id: userId, week }),
        }),
        'semana reservar',
      );
      return claimed.length === 1;
    },

    async setPostUri(userId, week, uri) {
      await ok(call(`weekly_posts?user_id=eq.${enc(userId)}&week=eq.${enc(week)}`, { method: 'PATCH', body: JSON.stringify({ post_uri: uri }) }), 'post uri gravar');
    },

    // ---------- envio ao Teal.fm ----------
    /** Liga ou desliga. Ao ligar, só vão as músicas a partir de agora (`since`). */
    async setTeal(userId, { enabled, error = null, since }) {
      const patch = { teal_enabled: enabled, teal_error: error };
      if (since !== undefined) patch.teal_since = since;
      await ok(call(`users?id=eq.${enc(userId)}`, { method: 'PATCH', body: JSON.stringify(patch) }), 'teal gravar');
    },

    /** Estado do envio ao Teal para o painel. */
    async getTeal(userId) {
      const [user] = await rows(call(`users?id=eq.${enc(userId)}&select=teal_enabled,teal_error,teal_since&limit=1`), 'teal ler');
      const sessions = await rows(call(`oauth_sessions?user_id=eq.${enc(userId)}&select=did&limit=1`), 'teal sessão');
      const [last] = await rows(call(`scrobbles?user_id=eq.${enc(userId)}&teal_sent_at=not.is.null&select=teal_sent_at&order=teal_sent_at.desc&limit=1`), 'teal último');
      return {
        enabled: user?.teal_enabled === true,
        connected: sessions.length > 0,
        error: user?.teal_error ?? null,
        since: user?.teal_since ?? null,
        last_sent_at: last?.teal_sent_at ?? null,
      };
    },

    /** Quem ligou o envio e não está esperando reconexão, em ordem estável para o cursor. */
    async listTealUsers({ offset, limit }) {
      return rows(
        call(`users?teal_enabled=eq.true&or=(teal_error.is.null,teal_error.neq.reauth)&select=id,did,teal_since,teal_error&order=id.asc&offset=${offset}&limit=${limit}`),
        'teal pessoas',
      );
    },

    /** Scrobbles ainda não enviados, do mais antigo para o mais novo, desde que a pessoa ligou. */
    async pendingTeal(userId, { since, limit }) {
      if (!since) return [];
      return rows(
        call(`scrobbles?user_id=eq.${enc(userId)}&teal_sent_at=is.null&played_at=gte.${enc(since)}&select=id,artist,track,album,duration_s,played_at&order=played_at.asc&limit=${limit}`),
        'teal pendentes',
      );
    },

    async markTealSent(ids, at) {
      const list = ids.map((id) => Number(id)).filter(Number.isInteger);
      if (list.length === 0) return;
      await ok(call(`scrobbles?id=in.(${list.join(',')})`, { method: 'PATCH', body: JSON.stringify({ teal_sent_at: at }) }), 'teal marcar');
    },

    async releaseWeek(userId, week) {
      await ok(call(`weekly_posts?user_id=eq.${enc(userId)}&week=eq.${enc(week)}`, { method: 'DELETE' }), 'semana liberar');
    },
  };
}
