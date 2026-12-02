import { renderCollage } from '@scrobbler/collage';
import { aggregateWeek, buildSummary } from './aggregate.js';
import { formatRange, weekWindow } from './week.js';
import { buildPostText } from './text.js';

const MIN_TRACKS = 5; // semana com menos músicas que isso não vira post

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
  const week = aggregateWeek(scrobbles);

  if (week.totalTracks < minTracks) {
    return { status: 'skipped', reason: `só ${week.totalTracks} músicas na semana (mínimo ${minTracks})` };
  }

  const summary = buildSummary(week);
  const collage = await render({
    artists: week.artists,
    rangeLabel: formatRange(until, timeZone),
    summary,
    footerRight: profileUrl ? profileUrl.replace(/^https?:\/\//, '') : '',
  });
  const text = buildPostText({ summary, artists: week.artists, profileUrl });
  const totals = { tracks: week.totalTracks, artists: week.artists.length };
  const draft = { text, image: collage.image, alt: collage.alt, totals };

  if (!publish) return { status: 'draft', ...draft };

  if (!post) throw new Error('publish exige a função post');
  const result = await post({ text, ...collage });
  return { status: 'published', postUri: result?.uri, ...draft };
}
