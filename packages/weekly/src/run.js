// Uso:
//   node src/run.js              gera rascunho em out/ (não posta)
//   node src/run.js --publish    posta no Bluesky
//
// Variáveis de ambiente (nunca no código):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   acesso ao banco
//   SCROBBLER_USER                            DID (recomendado, não muda) ou handle do usuário
//   BSKY_HANDLE, BSKY_APP_PASSWORD            só para --publish
//   PROFILE_URL (opcional), TZ_LABEL (opcional, padrão America/Sao_Paulo)
//   MIN_TRACKS (opcional, padrão 5): mínimo de músicas na semana para gerar o post
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createDataSource } from './data.js';
import { login, publishPost } from './bluesky.js';
import { runWeekly } from './weekly.js';

function requireEnv(...names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) {
    console.error(`Faltam variáveis de ambiente: ${missing.join(', ')}`);
    process.exit(1);
  }
}

async function main() {
  // Só testa o login no Bluesky: não lê o banco e não publica nada.
  if (process.argv.includes('--check-login')) {
    requireEnv('BSKY_HANDLE', 'BSKY_APP_PASSWORD');
    const agent = await login({
      identifier: process.env.BSKY_HANDLE,
      password: process.env.BSKY_APP_PASSWORD,
    });
    console.log(`Login OK como ${agent.session?.handle}. Nada foi publicado.`);
    return;
  }

  const publish = process.argv.includes('--publish');
  const quiet = process.argv.includes('--quiet'); // CI público: não imprime o conteúdo do post

  requireEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SCROBBLER_USER');
  if (publish) requireEnv('BSKY_HANDLE', 'BSKY_APP_PASSWORD');

  const source = createDataSource({
    supabaseUrl: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

  let post;
  if (publish) {
    const agent = await login({
      identifier: process.env.BSKY_HANDLE,
      password: process.env.BSKY_APP_PASSWORD,
    });
    post = (payload) => publishPost(agent, payload);
  }

  const result = await runWeekly({
    source,
    handle: process.env.SCROBBLER_USER,
    publish,
    post,
    profileUrl: process.env.PROFILE_URL,
    timeZone: process.env.TZ_LABEL || 'America/Sao_Paulo',
    minTracks: Number(process.env.MIN_TRACKS) || undefined, // só para testes; padrão 5
  });

  if (result.status === 'skipped') {
    console.log(`Nada a postar: ${result.reason}`);
    return;
  }

  console.log(`${result.totals.tracks} músicas, ${result.totals.artists} artistas.`);

  if (!quiet) {
    // Sempre em out/ na raiz do projeto, não importa de onde o comando foi chamado.
    const outDir = new URL('../../../out/', import.meta.url);
    await mkdir(outDir, { recursive: true });
    await writeFile(new URL('weekly.jpg', outDir), result.image);
    await writeFile(new URL('weekly.txt', outDir), `${result.text}\n\nALT: ${result.alt}\n`);
    console.log(`Rascunho salvo em ${outDir.pathname}`);
  }

  console.log(result.status === 'published' ? `Publicado: ${result.postUri}` : 'Rascunho (nada foi publicado).');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`Erro: ${err.message}`);
    process.exit(1);
  });
}
