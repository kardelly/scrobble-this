// Uso:
//   node src/run-all.js              gera os resumos e conta, sem publicar nada
//   node src/run-all.js --publish    publica o post de cada pessoa com o post semanal ligado
//
// Variáveis de ambiente (nunca no código):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   ler os scrobbles e a lista de pessoas
//   WEEKLY_JOB_SECRET                         só para --publish: autoriza o job na função que publica
//   AUTH_API_URL (opcional)                   padrão: SUPABASE_URL/functions/v1/auth
//   PROFILE_URL (opcional), TZ_LABEL (opcional), MIN_TRACKS (opcional, padrão 5)
import { pathToFileURL } from 'node:url';
import { createDataSource } from './data.js';
import { FatalJobError, runAll } from './all.js';

function requireEnv(...names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) {
    console.error(`Faltam variáveis de ambiente: ${missing.join(', ')}`);
    process.exit(1);
  }
}

/** Entrega o post pronto à função do Supabase, que tem as sessões do Bluesky e publica. */
export function createSender({ baseUrl, secret, fetchImpl = fetch }) {
  return async function send(payload) {
    const res = await fetchImpl(`${baseUrl}/internal/post`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-job-secret': secret },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90_000),
    });
    // Estes códigos afetam todo mundo, então param a execução em vez de contar como falha de uma pessoa.
    if (res.status === 401 || res.status === 404 || res.status === 503) {
      throw new FatalJobError(`a função que publica respondeu ${res.status}`);
    }
    const body = await res.json().catch(() => ({}));
    return { status: body.status ?? 'failed', http: res.status };
  };
}

async function main() {
  const publish = process.argv.includes('--publish');
  requireEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY');
  if (publish) requireEnv('WEEKLY_JOB_SECRET');

  const source = createDataSource({
    supabaseUrl: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const send = publish
    ? createSender({
        baseUrl: process.env.AUTH_API_URL || `${process.env.SUPABASE_URL}/functions/v1/auth`,
        secret: process.env.WEEKLY_JOB_SECRET,
      })
    : async () => ({ status: 'failed' });

  const result = await runAll({
    source,
    send,
    publish,
    profileUrl: process.env.PROFILE_URL,
    timeZone: process.env.TZ_LABEL || 'America/Sao_Paulo',
    minTracks: Number(process.env.MIN_TRACKS) || undefined,
  });

  console.log(`Semana ${result.week}: ${result.users} pessoas com o post ligado.`);
  console.log(
    publish
      ? `Publicados: ${result.posted} | já publicados: ${result.already} | pulados: ${result.skipped} | reconectar: ${result.reauth} | falhas: ${result.failed}`
      : `Rascunhos prontos: ${result.drafts} | pulados: ${result.skipped} | falhas: ${result.failed} (nada foi publicado)`,
  );
  if (result.failed > 0) process.exitCode = 1; // o GitHub mostra a execução como falha
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`Erro: ${err.message}`);
    process.exit(1);
  });
}
