// Armazenamento do estado do login. O estado vive poucos minutos, entre o clique em
// "Entrar" e a volta do Bluesky. Ele contém a chave privada DPoP desse login, então
// fica numa tabela só acessível pela chave de serviço e expira rápido.

const STATE_TTL_MS = 10 * 60_000;

/** Acesso à tabela oauth_state pela API REST do Supabase. */
export function createStateDb({ supabaseUrl, serviceKey, fetchImpl = fetch }) {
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

  const ok = async (resPromise, what) => {
    const res = await resPromise;
    if (!res.ok) throw new Error(`oauth_state ${what}: ${res.status}`);
    return res;
  };

  return {
    async upsert(key, value) {
      await ok(
        call('oauth_state?on_conflict=key', {
          method: 'POST',
          headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ key, value, created_at: new Date().toISOString() }),
        }),
        'gravar',
      );
    },
    async read(key) {
      const res = await ok(call(`oauth_state?key=eq.${encodeURIComponent(key)}&select=value,created_at&limit=1`), 'ler');
      const rows = await res.json();
      return rows[0] ?? null;
    },
    async remove(key) {
      await ok(call(`oauth_state?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' }), 'apagar');
    },
    /** Apaga estados antigos que ninguém usou (login abandonado). */
    async purge(olderThanIso) {
      await ok(call(`oauth_state?created_at=lt.${encodeURIComponent(olderThanIso)}`, { method: 'DELETE' }), 'limpar');
    },
  };
}

/**
 * StateStore da biblioteca de OAuth. A chave DPoP é um objeto, então vai para o banco
 * como JWK privado e volta como objeto via `importKey`.
 */
export function createStateStore({ db, importKey, ttlMs = STATE_TTL_MS, now = Date.now }) {
  return {
    /** Lê só o texto que o app guardou no início do login, sem consumir o estado. */
    async appState(key) {
      if (!key) return null;
      const row = await db.read(key);
      if (!row || now() - Date.parse(row.created_at) > ttlMs) return null;
      return row.value?.appState ?? null;
    },
    async set(key, data) {
      const { dpopKey, ...rest } = data;
      await db.upsert(key, { ...rest, dpopJwk: dpopKey.privateJwk });
    },
    async get(key) {
      const row = await db.read(key);
      if (!row) return undefined;
      if (now() - Date.parse(row.created_at) > ttlMs) {
        await db.remove(key);
        return undefined;
      }
      const { dpopJwk, ...rest } = row.value;
      return { ...rest, dpopKey: await importKey(dpopJwk) };
    },
    async del(key) {
      await db.remove(key);
    },
  };
}

/**
 * Sessões do Bluesky: com o escopo só de identidade não guardamos nada. Isto existe
 * porque a biblioteca exige um armazenamento; fica na memória de uma única requisição.
 */
export function createMemoryStore() {
  const map = new Map();
  return {
    get: (key) => map.get(key),
    set: (key, value) => void map.set(key, value),
    del: (key) => void map.delete(key),
  };
}
