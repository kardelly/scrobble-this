// Acesso a usuários, sessões do painel e contagem de scrobbles pela API REST do Supabase.
// Nada aqui devolve token ou hash: quem chama só recebe o que o painel pode mostrar.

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
      const res = await ok(call(`users?id=eq.${enc(id)}&select=id,did,handle,created_at,token_hash&limit=1`), 'usuário ler');
      const user = (await res.json())[0];
      if (!user) return null;
      return { id: user.id, did: user.did, handle: user.handle, created_at: user.created_at, has_token: user.token_hash != null };
    },

    async setTokenHash(id, tokenHash) {
      await ok(call(`users?id=eq.${enc(id)}`, { method: 'PATCH', body: JSON.stringify({ token_hash: tokenHash }) }), 'token gravar');
    },

    async deleteUser(id) {
      // As sessões e os scrobbles saem junto (on delete cascade).
      await ok(call(`users?id=eq.${enc(id)}`, { method: 'DELETE' }), 'usuário apagar');
    },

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
      const res = await ok(call(`panel_sessions?token_hash=eq.${enc(tokenHash)}&select=user_id,expires_at&limit=1`), 'sessão ler');
      return (await res.json())[0] ?? null;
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
      const rows = await res.json();
      const total = Number((res.headers.get('content-range') ?? '').split('/')[1]);
      return { total: Number.isFinite(total) ? total : rows.length, last: rows[0]?.played_at ?? null };
    },
  };
}
