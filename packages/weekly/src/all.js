import { buildWeeklyPost } from './weekly.js';
import { weekWindow } from './week.js';

/** Erro que invalida a execução inteira (segredo recusado, função fora do ar), não só uma pessoa. */
export class FatalJobError extends Error {}

/** Chave da semana (a data de fim, no fuso do projeto): impede dois posts da mesma semana. */
export function weekKey(date, timeZone = 'America/Sao_Paulo') {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * Roda o resumo semanal para todas as pessoas com o post ligado.
 * - source: { listWeeklyUsers(), scrobbles(userId, since, until) }
 * - send(payload): entrega o post pronto à função que publica; devolve { status }.
 *
 * O log nunca traz nome, handle ou DID: o log do GitHub Actions é público neste projeto.
 */
export async function runAll({
  source,
  send,
  publish = false,
  now = new Date(),
  timeZone = 'America/Sao_Paulo',
  profileUrl,
  minTracks,
  render,
  log = console.log,
}) {
  const users = await source.listWeeklyUsers();
  const { since, until } = weekWindow(now);
  const week = weekKey(until, timeZone);
  const summary = { users: users.length, posted: 0, already: 0, skipped: 0, drafts: 0, reauth: 0, failed: 0 };

  for (const user of users) {
    try {
      const scrobbles = await source.scrobbles(user.id, since, until);
      const built = await buildWeeklyPost({ scrobbles, until, timeZone, profileUrl, minTracks, render, lang: user.post_lang ?? 'pt' });
      if (built.status === 'skipped') {
        summary.skipped++;
        continue;
      }
      if (!publish) {
        summary.drafts++;
        continue;
      }

      const result = await send({
        did: user.did,
        week,
        text: built.text,
        alt: built.alt,
        width: built.width,
        height: built.height,
        imageB64: built.image.toString('base64'),
      });

      if (result.status === 'posted') summary.posted++;
      else if (result.status === 'already_posted') summary.already++;
      else if (result.status === 'skipped') summary.skipped++;
      else if (result.status === 'reauth') summary.reauth++;
      else summary.failed++;
    } catch (err) {
      if (err instanceof FatalJobError) throw err;
      summary.failed++;
      // Só o tipo do erro: a mensagem pode trazer identificadores vindos de fora (URLs, DIDs).
      log(`uma pessoa falhou (${err?.name ?? 'Error'})`);
    }
  }
  return { week, ...summary };
}
