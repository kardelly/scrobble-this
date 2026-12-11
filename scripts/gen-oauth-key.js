// Gera o par de chaves do app para o login com Bluesky.
//  - a chave PÚBLICA vai para site/oauth/client-metadata.json (arquivo público);
//  - a chave PRIVADA vai direto para os segredos do Supabase e não é impressa nem salva.
//
//   node scripts/gen-oauth-key.js            cria (recusa se já existir)
//   node scripts/gen-oauth-key.js --rotate   troca a chave por uma nova
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SITE = 'https://kardelly.github.io/scrobble-this';
const METADATA_PATH = 'site/oauth/client-metadata.json';

if (existsSync(METADATA_PATH) && !process.argv.includes('--rotate')) {
  console.error(`${METADATA_PATH} já existe. Use --rotate se quiser trocar a chave.`);
  process.exit(1);
}

const projectRef = readFileSync('supabase/.temp/project-ref', 'utf8').trim();
const kid = `k-${randomBytes(6).toString('hex')}`;
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
// A pública declara `use: sig`; a privada não leva `use` (a biblioteca vai rejeitar isso).
const publicMeta = (jwk) => ({ ...jwk, kid, alg: 'ES256', use: 'sig' });
const privateMeta = (jwk) => ({ ...jwk, kid, alg: 'ES256' });

const metadata = {
  client_id: `${SITE}/oauth/client-metadata.json`,
  client_name: 'scrobble this',
  client_uri: `${SITE}/`,
  policy_uri: `${SITE}/privacidade.html`,
  application_type: 'web',
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  // Todas as permissões que o app pode pedir. Precisa bater com CLIENT_SCOPE em
  // supabase/functions/_shared/oauth/teal.js (há um teste que confere).
  scope: 'atproto repo:app.bsky.feed.post?action=create blob:image/* repo:fm.teal.feed.play?action=create',
  redirect_uris: [`https://${projectRef}.supabase.co/functions/v1/auth/callback`],
  token_endpoint_auth_method: 'private_key_jwt',
  token_endpoint_auth_signing_alg: 'ES256',
  dpop_bound_access_tokens: true,
  jwks: { keys: [publicMeta(publicKey.export({ format: 'jwk' }))] },
};

// A privada nunca passa por argumento de linha de comando nem por saída: vai por
// arquivo temporário (só do dono) que é apagado em seguida.
const dir = mkdtempSync(join(tmpdir(), 'oauth-key-'));
const envFile = join(dir, 'secrets.env');
try {
  const b64 = Buffer.from(JSON.stringify(privateMeta(privateKey.export({ format: 'jwk' })))).toString('base64');
  writeFileSync(envFile, `OAUTH_PRIVATE_JWK_B64=${b64}\n`, { mode: 0o600 });
  // stdio herdado: o CLI pede a sua confirmação antes de alterar o projeto de produção.
  // Ele mostra o nome do segredo, nunca o valor.
  const result = spawnSync('supabase', ['secrets', 'set', '--env-file', envFile, `--remote=${projectRef}`], { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error('\nO segredo NÃO foi gravado. Nenhum arquivo foi criado; corrija o erro acima e rode de novo.');
    process.exit(1);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

mkdirSync('site/oauth', { recursive: true });
writeFileSync(METADATA_PATH, `${JSON.stringify(metadata, null, 2)}\n`);
console.log(`Chave criada (kid ${kid}).`);
console.log('Segredo OAUTH_PRIVATE_JWK_B64 gravado no Supabase. Metadados públicos em', METADATA_PATH);
