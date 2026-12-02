// Permissões pedidas ao Bluesky quando a pessoa liga o post semanal: criar posts e enviar
// imagens, nada mais. (O login comum pede só `atproto`.)
export const POST_SCOPE = 'atproto repo:app.bsky.feed.post?action=create blob:image/*';

const DID_RE = /^did:(plc|web):[a-zA-Z0-9._:%-]+$/;
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_IMAGE_BYTES = 950_000; // o Bluesky aceita ~1 MB por imagem
const MAX_TEXT_GRAPHEMES = 300;
const MAX_ALT = 1000;
const segmenter = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
const countGraphemes = (text) => [...segmenter.segment(text)].length;

// Perfil oficial citado no fim de cada post. O DID não muda se o handle mudar.
const APP_MENTION = '@scrobblethis.bsky.social';
const APP_DID = 'did:plc:jqvi4acil2t6usrd4bizdy6n';

/**
 * O Bluesky não transforma texto em link sozinho: menções precisam de "facets",
 * com início e fim contados em bytes UTF-8 (não em caracteres).
 */
export function mentionFacets(text) {
  const at = text.lastIndexOf(APP_MENTION);
  if (at < 0) return [];
  const enc = new TextEncoder();
  const byteStart = enc.encode(text.slice(0, at)).length;
  return [{
    index: { byteStart, byteEnd: byteStart + enc.encode(APP_MENTION).length },
    features: [{ $type: 'app.bsky.richtext.facet#mention', did: APP_DID }],
  }];
}

/**
 * O Bluesky deixa a pessoa recusar parte das permissões. Só liga o post se vieram as duas
 * (ou a permissão ampla antiga, que as inclui).
 */
export function hasPostPermission(scope) {
  const granted = String(scope ?? '').split(/\s+/).filter(Boolean);
  if (granted.includes('transition:generic')) return true;
  const canPost = granted.some((s) => s === 'repo:*' || s === 'repo:app.bsky.feed.post' || s.startsWith('repo:app.bsky.feed.post?'));
  const canUpload = granted.some((s) => s === 'blob:image/*' || s === 'blob:*/*');
  return canPost && canUpload;
}

function decodeBase64(text) {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Valida o que o job enviou. Devolve {ok, value} ou {ok:false, error}. */
export function validatePostInput(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'corpo_invalido' };
  const { did, week, text, alt, width, height, imageB64 } = input;

  if (typeof did !== 'string' || !DID_RE.test(did)) return { ok: false, error: 'did_invalido' };
  if (typeof week !== 'string' || !WEEK_RE.test(week)) return { ok: false, error: 'semana_invalida' };
  if (typeof text !== 'string' || !text.trim() || countGraphemes(text) > MAX_TEXT_GRAPHEMES) return { ok: false, error: 'texto_invalido' };
  if (typeof alt !== 'string' || !alt.trim()) return { ok: false, error: 'alt_invalido' };
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 4000)) return { ok: false, error: 'dimensoes_invalidas' };
  if (typeof imageB64 !== 'string') return { ok: false, error: 'imagem_invalida' };

  const image = decodeBase64(imageB64);
  if (!image || image.length === 0 || image.length > MAX_IMAGE_BYTES) return { ok: false, error: 'imagem_invalida' };
  // Só JPEG: é o que o gerador produz, e barra qualquer outro arquivo.
  if (!(image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff)) return { ok: false, error: 'imagem_invalida' };

  return { ok: true, value: { did, week, text, alt: alt.slice(0, MAX_ALT), width, height, image } };
}

/**
 * Publicador do post semanal.
 * - restore(did): devolve a sessão do Bluesky já restaurada (e renovada, se preciso).
 * - isAuthError(err): true quando a sessão não vale mais e a pessoa precisa reconectar.
 */
export function createPoster({ db, restore, isAuthError = () => false, now = () => new Date() }) {
  async function post(input) {
    const checked = validatePostInput(input);
    if (!checked.ok) return { status: 'invalid', error: checked.error };
    const { did, week, text, alt, width, height, image } = checked.value;

    const user = await db.getUserByDid(did);
    if (!user || !user.weekly_post) return { status: 'skipped', reason: 'desligado' };

    // Reserva a semana antes de qualquer chamada ao Bluesky: duas execuções ao mesmo tempo,
    // ou uma reexecução do job, nunca postam duas vezes.
    if (!(await db.claimWeek(user.id, week))) return { status: 'already_posted' };

    let session;
    try {
      session = await restore(did);
      const info = await session.getTokenInfo(false);
      if (!hasPostPermission(info.scope)) throw Object.assign(new Error('permissão insuficiente'), { authError: true });
    } catch (err) {
      await db.releaseWeek(user.id, week);
      if (err?.authError || isAuthError(err)) {
        await db.setWeekly(user.id, { enabled: true, error: 'reauth' });
        return { status: 'reauth' };
      }
      return { status: 'failed', error: 'sessao_indisponivel' };
    }

    let uri;
    try {
      const uploaded = await session.fetchHandler('/xrpc/com.atproto.repo.uploadBlob', {
        method: 'POST',
        headers: { 'content-type': 'image/jpeg' },
        body: image,
      });
      if (!uploaded.ok) throw new Error(`uploadBlob ${uploaded.status}`);
      const { blob } = await uploaded.json();

      const created = await session.fetchHandler('/xrpc/com.atproto.repo.createRecord', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          repo: did,
          collection: 'app.bsky.feed.post',
          record: {
            $type: 'app.bsky.feed.post',
            text,
            facets: mentionFacets(text),
            createdAt: now().toISOString(),
            embed: { $type: 'app.bsky.embed.images', images: [{ image: blob, alt, aspectRatio: { width, height } }] },
          },
        }),
      });
      if (!created.ok) throw new Error(`createRecord ${created.status}`);
      uri = (await created.json()).uri;
    } catch (err) {
      // Nada foi publicado: libera a semana para uma nova tentativa.
      await db.releaseWeek(user.id, week);
      await db.setWeekly(user.id, { enabled: true, error: 'falha_post' });
      return { status: 'failed', error: 'falha_post' };
    }

    // Depois de publicado, a reserva NÃO é liberada, mesmo que o registro abaixo falhe.
    try {
      await db.setPostUri(user.id, week, uri);
      await db.setWeekly(user.id, { enabled: true, error: null });
    } catch {
      // o post existe; só o registro local ficou incompleto
    }
    return { status: 'posted', uri };
  }

  return { post };
}

/** Comparação de segredos em tempo constante (não vaza onde as strings diferem). */
export async function secretsMatch(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || !expected) return false;
  const hash = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([hash(given), hash(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
