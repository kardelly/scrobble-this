const PAGE = 1000; // o PostgREST devolve no máximo 1000 linhas por chamada

export function createDataSource({ supabaseUrl, serviceKey, fetchImpl = fetch }) {
  async function get(path) {
    const res = await fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
    });
    if (!res.ok) throw new Error(`supabase ${res.status} em ${path.split('?')[0]}`);
    return res.json();
  }

  return {
    /** Pessoas com o post semanal ligado. */
    async listWeeklyUsers() {
      return get('users?weekly_post=eq.true&select=id,did,handle,post_lang&order=created_at.asc');
    },

    /** Aceita o DID (estável, recomendado) ou o handle (pode mudar). */
    async findUser(identifier) {
      const column = String(identifier).startsWith('did:') ? 'did' : 'handle';
      const rows = await get(`users?${column}=eq.${encodeURIComponent(identifier)}&select=id,handle,post_lang&limit=1`);
      return rows[0] ?? null;
    },

    async scrobbles(userId, since, until) {
      const all = [];
      for (let offset = 0; ; offset += PAGE) {
        const rows = await get(
          `scrobbles?user_id=eq.${userId}` +
            `&played_at=gte.${encodeURIComponent(since.toISOString())}` +
            `&played_at=lt.${encodeURIComponent(until.toISOString())}` +
            `&select=artist,track,cover_url,duration_s,played_at` +
            `&order=played_at.asc&limit=${PAGE}&offset=${offset}`,
        );
        all.push(...rows);
        if (rows.length < PAGE) return all;
      }
    },
  };
}
