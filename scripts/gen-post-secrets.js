// Cria os dois segredos do post semanal para outras pessoas, sem imprimir nenhum valor:
//  - SESSION_ENC_KEY: chave que criptografa as sessões do Bluesky guardadas no banco
//    (só no Supabase);
//  - WEEKLY_JOB_SECRET: senha entre o job do GitHub e a função que publica (Supabase + GitHub).
//
//   node scripts/gen-post-secrets.js                    cria o que ainda não existe
//   node scripts/gen-post-secrets.js --rotate-job-secret   troca só a senha do job
//
// A SESSION_ENC_KEY nunca é trocada por aqui: trocá-la tornaria ilegíveis as sessões já guardadas.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const projectRef = readFileSync('supabase/.temp/project-ref', 'utf8').trim();
const rotateJob = process.argv.includes('--rotate-job-secret');

const run = (cmd, args, options = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...options });

const listed = run('supabase', ['secrets', 'list', `--remote=${projectRef}`]);
if (listed.status !== 0) {
  console.error('Não consegui listar os segredos do Supabase (você fez `supabase login`?).');
  process.exit(1);
}
const hasEncryptionKey = /SESSION_ENC_KEY/.test(listed.stdout);

const repo = run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).stdout.trim();
if (!repo) {
  console.error('Não consegui descobrir o repositório do GitHub (rode dentro da pasta do projeto, com `gh` logado).');
  process.exit(1);
}

const toSet = {};
if (!hasEncryptionKey) toSet.SESSION_ENC_KEY = randomBytes(32).toString('base64');
else console.log('SESSION_ENC_KEY já existe: mantida (trocá-la apagaria o acesso às sessões guardadas).');

const jobSecret = randomBytes(32).toString('hex');
const jobSecretExists = /WEEKLY_JOB_SECRET/.test(listed.stdout);
if (!jobSecretExists || rotateJob) toSet.WEEKLY_JOB_SECRET = jobSecret;
else console.log('WEEKLY_JOB_SECRET já existe: mantida (use --rotate-job-secret para trocar).');

if (Object.keys(toSet).length === 0) {
  console.log('Nada a fazer.');
  process.exit(0);
}

// Os valores só passam por um arquivo temporário (só do dono) e por stdin; nada vai para a tela.
const dir = mkdtempSync(join(tmpdir(), 'post-secrets-'));
try {
  const envFile = join(dir, 'secrets.env');
  writeFileSync(envFile, Object.entries(toSet).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });

  // stdio herdado: o CLI pede a sua confirmação antes de alterar o projeto de produção.
  const set = spawnSync('supabase', ['secrets', 'set', '--env-file', envFile, `--remote=${projectRef}`], { stdio: 'inherit' });
  if (set.status !== 0) {
    console.error('\nOs segredos NÃO foram gravados no Supabase. Corrija o erro acima e rode de novo.');
    process.exit(1);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (toSet.WEEKLY_JOB_SECRET) {
  const gh = run('gh', ['secret', 'set', 'WEEKLY_JOB_SECRET', '-R', repo], { input: toSet.WEEKLY_JOB_SECRET });
  if (gh.status !== 0) {
    console.error('\nO Supabase recebeu o segredo, mas o GitHub NÃO. Rode de novo com --rotate-job-secret.');
    process.exit(1);
  }
  console.log(`WEEKLY_JOB_SECRET gravado no GitHub (${repo}).`);
}

console.log('Gravado no Supabase:', Object.keys(toSet).join(', '));
