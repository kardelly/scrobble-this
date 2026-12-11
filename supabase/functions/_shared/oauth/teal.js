// Envio dos scrobbles para o Teal.fm. O Teal não tem servidor próprio de escrita: cada música
// vira um registro `fm.teal.feed.play` dentro da conta do Bluesky da pessoa (o "repositório"
// dela), e o Teal lê de lá. Para gravar, pedimos ao Bluesky só a permissão de criar esse tipo
// de registro, nada mais.

import { POST_SCOPE } from './post.js';

export const TEAL_COLLECTION = 'fm.teal.feed.play';
export const TEAL_SCOPE = `repo:${TEAL_COLLECTION}?action=create`;

/**
 * As duas opções dividem a mesma sessão guardada do Bluesky, então o pedido de permissão
 * soma o que cada opção ligada precisa.
 */
export function connectScope({ weekly = false, teal = false } = {}) {
  const parts = ['atproto'];
  if (weekly) parts.push(...POST_SCOPE.split(' ').filter((s) => s !== 'atproto'));
  if (teal) parts.push(TEAL_SCOPE);
  return parts.join(' ');
}

/** Tudo o que o app pode pedir: é o escopo declarado nos metadados públicos. */
export const CLIENT_SCOPE = connectScope({ weekly: true, teal: true });
const AGENT = 'io.github.kardelly.scrobble-this/1';
const SERVICE_URI = 'https://music.youtube.com';
const MAX_BYTES = 256; // limite do formato do Teal para nomes (em bytes UTF-8)
const BATCH = 50; // registros por pessoa a cada execução
const MAX_USERS = 20; // pessoas por chamada; o job chama de novo com o cursor

/** A permissão de gravar no Teal (ou a ampla antiga, que a inclui). */
export function hasTealPermission(scope) {
  const granted = String(scope ?? '').split(/\s+/).filter(Boolean);
  if (granted.includes('transition:generic')) return true;
  return granted.some((s) => s === 'repo:*' || s === `repo:${TEAL_COLLECTION}` || s.startsWith(`repo:${TEAL_COLLECTION}?`));
}

const encoder = new TextEncoder();

/** Corta o texto em até `max` bytes UTF-8 sem partir um caractere no meio. */
export function clipBytes(text, max = MAX_BYTES) {
  if (encoder.encode(text).length <= max) return text;
  let out = '';
  let size = 0;
  for (const char of text) {
    const n = encoder.encode(char).length;
    if (size + n > max) break;
    out += char;
    size += n;
  }
  return out;
}

const TID_ALPHABET = '234567abcdefghijklmnopqrstuvwxyz';

/**
 * Chave do registro no formato TID do AT Protocol (13 caracteres): o horário em microssegundos
 * e 10 bits de "relógio". Os dois vêm do próprio scrobble, então a mesma música gera sempre a
 * mesma chave: reenviar depois de uma falha não cria registro duplicado no Teal.
 */
export async function tealRecordKey({ played_at, artist, track }) {
  const micros = BigInt(Date.parse(played_at)) * 1000n;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`${artist}\u0000${track}`)));
  const clock = BigInt(((digest[0] << 2) | (digest[1] & 3)) & 0x3ff);
  let n = (micros << 10n) | clock;
  let out = '';
  for (let i = 0; i < 13; i++) {
    out = TID_ALPHABET[Number(n & 31n)] + out;
    n >>= 5n;
  }
  return out;
}

/** O registro que vai para o Teal, a partir de uma linha da tabela de scrobbles. */
export function tealRecord({ artist, track, album, duration_s, played_at }) {
  const record = {
    $type: TEAL_COLLECTION,
    trackName: clipBytes(track),
    artists: [{ artistName: clipBytes(artist) }],
    playedTime: new Date(played_at).toISOString(),
    musicServiceUri: SERVICE_URI,
    submissionClientAgent: AGENT,
  };
  if (album) record.releaseName = clipBytes(album);
  if (Number.isInteger(duration_s) && duration_s > 0) record.duration = duration_s;
  return record;
}

/**
 * Envia ao Teal os scrobbles ainda não enviados de quem ligou a opção.
 * - db: listTealUsers, pendingTeal, markTealSent, setTeal (ver user-db.js).
 * - restore(did): a sessão do Bluesky já restaurada.
 * - isAuthError(err): true quando a sessão não vale mais e a pessoa precisa reconectar.
 * Devolve só contagens: o log do job é público.
 */
export function createTealSync({ db, restore, isAuthError = () => false, now = () => new Date() }) {
  async function createOne(session, did, write) {
    const res = await session.fetchHandler('/xrpc/com.atproto.repo.createRecord', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repo: did, collection: TEAL_COLLECTION, rkey: write.rkey, record: write.value }),
    });
    if (res.ok) return true;
    // Já existe (um envio anterior deu certo, mas não chegou a ser marcado): conta como enviado.
    const query = new URLSearchParams({ repo: did, collection: TEAL_COLLECTION, rkey: write.rkey });
    const found = await session.fetchHandler(`/xrpc/com.atproto.repo.getRecord?${query}`, { method: 'GET' });
    return found.ok;
  }

  async function syncUser(user) {
    const pending = await db.pendingTeal(user.id, { since: user.teal_since, limit: BATCH });
    if (pending.length === 0) return { sent: 0, more: false };

    let session;
    try {
      session = await restore(user.did);
      const info = await session.getTokenInfo(false);
      if (!hasTealPermission(info.scope)) throw Object.assign(new Error('permissão insuficiente'), { authError: true });
    } catch (err) {
      if (err?.authError || isAuthError(err)) {
        await db.setTeal(user.id, { enabled: true, error: 'reauth' });
        return { reauth: true, sent: 0, more: false };
      }
      return { failed: true, sent: 0, more: false };
    }

    const writes = await Promise.all(pending.map(async (row) => ({
      $type: 'com.atproto.repo.applyWrites#create',
      collection: TEAL_COLLECTION,
      rkey: await tealRecordKey(row),
      value: tealRecord(row),
    })));

    // Tudo de uma vez; se falhar (por exemplo, um registro já existia), tenta um por um.
    let sentIds = [];
    const batch = await session.fetchHandler('/xrpc/com.atproto.repo.applyWrites', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repo: user.did, writes }),
    });
    if (batch.ok) {
      sentIds = pending.map((row) => row.id);
    } else {
      for (let i = 0; i < writes.length; i++) {
        try {
          if (await createOne(session, user.did, writes[i])) sentIds.push(pending[i].id);
        } catch {
          // fica pendente para a próxima execução
        }
      }
    }

    if (sentIds.length > 0) await db.markTealSent(sentIds, now().toISOString());
    if (sentIds.length < pending.length) {
      await db.setTeal(user.id, { enabled: true, error: 'falha_envio' });
      return { failed: true, sent: sentIds.length, more: false };
    }
    if (user.teal_error) await db.setTeal(user.id, { enabled: true, error: null });
    return { sent: sentIds.length, more: pending.length === BATCH };
  }

  /** Processa até MAX_USERS pessoas a partir do cursor. */
  async function sync({ cursor = 0 } = {}) {
    const start = Number.isInteger(cursor) && cursor >= 0 ? cursor : 0;
    const users = await db.listTealUsers({ offset: start, limit: MAX_USERS + 1 });
    const batch = users.slice(0, MAX_USERS);
    const totals = { users: batch.length, sent: 0, failed: 0, reauth: 0, more_pending: 0 };
    for (const user of batch) {
      try {
        const result = await syncUser(user);
        totals.sent += result.sent;
        if (result.failed) totals.failed++;
        if (result.reauth) totals.reauth++;
        if (result.more) totals.more_pending++;
      } catch {
        totals.failed++;
      }
    }
    return { ...totals, next: users.length > MAX_USERS ? start + MAX_USERS : null };
  }

  return { sync };
}
