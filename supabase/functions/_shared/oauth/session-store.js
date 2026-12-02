/**
 * SessionStore da biblioteca de OAuth para a permissão de postar. Cada sessão (tokens do
 * Bluesky e chave DPoP) é cifrada antes de ir ao banco e amarrada ao DID da pessoa.
 * Os tokens de renovação são de uso único: a biblioteca chama `set` a cada renovação, e
 * é isso que mantém o banco com o token novo.
 */
export function createSessionStore({ db, cipher, importKey }) {
  return {
    async get(did) {
      const row = await db.getSession(did);
      if (!row) return undefined;
      const data = JSON.parse(await cipher.decrypt(row.value, did));
      return { dpopKey: await importKey(data.dpopJwk), authMethod: data.authMethod, tokenSet: data.tokenSet };
    },

    async set(did, session) {
      const { dpopKey, authMethod, tokenSet } = session;
      const value = await cipher.encrypt(JSON.stringify({ dpopJwk: dpopKey.privateJwk, authMethod, tokenSet }), did);
      await db.saveSession({ did, value, scope: tokenSet?.scope ?? null });
    },

    async del(did) {
      await db.deleteSessionByDid(did);
    },
  };
}
