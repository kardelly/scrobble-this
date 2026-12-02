import { renderCollage } from '@scrobbler/collage';
import { aggregateWeek, buildSummary } from './aggregate.js';
import { formatRange, weekWindow } from './week.js';
import { buildPostText } from './text.js';

const MIN_TRACKS = 5; // semana com menos músicas que isso não vira post

/**
 * Transforma os scrobbles da semana em post pronto (texto + imagem), sem publicar nada.
 * @returns {Promise<{status: 'skipped', reason: string} | {status: 'ready', text: string, image: Buffer, mimeType: string, width: number, height: number, alt: string, totals: object}>}
 */
export async function buildWeeklyPost({
  scrobbles,
  until,
  timeZone = 'America/Sao_Paulo',
  profileUrl,
  minTracks = MIN_TRACKS,
  render = renderCollage,
  lang = 'pt', // idioma do post: 'pt' ou 'en'
}) {
  const week = aggregateWeek(scrobbles);

  if (week.totalTracks < minTracks) {
    return { status: 'skipped', reason: `só ${week.totalTracks} ${week.totalTracks === 1 ? 'música' : 'músicas'} na semana (mínimo ${minTracks})` };
  }

  const summary = buildSummary(week, lang);
  const collage = await render({
    lang,
    artists: week.artists,
    rangeLabel: formatRange(until, timeZone, lang),
    summary,
    footerRight: profileUrl ? profileUrl.replace(/^https?:\/\//, '') : '',
  });
  const text = buildPostText({ summary, artists: week.artists, profileUrl, lang });

  return {
    status: 'ready',
    text,
    image: collage.image,
    mimeType: collage.mimeType,
    width: collage.width,
    height: collage.height,
    alt: collage.alt,
    totals: { tracks: week.totalTracks, artists: week.artists.length },
  };
}

/**
 * Monta o resumo da semana de um usuário e, se `publish` for verdadeiro, posta.
 * Sem `publish` só gera o rascunho: nada vai para o Bluesky.
 *
 * @returns {Promise<{status: 'skipped'|'draft'|'published', reason?: string, text?: string, image?: Buffer, alt?: string, totals?: object, postUri?: string}>}
 */
export async function runWeekly({
  source,
  handle,
  publish = false,
  post, // async ({text, image, mimeType, alt, width, height}) => {uri}
  now = new Date(),
  timeZone = 'America/Sao_Paulo',
  profileUrl,
  minTracks = MIN_TRACKS,
  render = renderCollage,
}) {
  const user = await source.findUser(handle);
  if (!user) return { status: 'skipped', reason: `usuário "${handle}" não encontrado` };

  const { since, until } = weekWindow(now);
  const scrobbles = await source.scrobbles(user.id, since, until);
  const built = await buildWeeklyPost({ scrobbles, until, timeZone, profileUrl, minTracks, render, lang: user.post_lang ?? 'pt' });
  if (built.status === 'skipped') return built;

  const { text, image, alt, totals, mimeType, width, height } = built;
  const draft = { text, image, alt, totals };
  if (!publish) return { status: 'draft', ...draft };

  if (!post) throw new Error('publish exige a função post');
  const result = await post({ text, image, mimeType, alt, width, height });
  return { status: 'published', postUri: result?.uri, ...draft };
}
