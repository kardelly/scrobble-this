// Gera o pacote da extensão para enviar à Chrome Web Store, depois de conferir o que
// costuma reprovar na revisão.
//
//   node scripts/pack-extension.js        ->  out/scrobble-this-<versão>.zip
//
// O zip leva só o que a extensão usa (sem testes nem a fonte SVG do ícone).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../packages/extension/', import.meta.url));
const OUT = fileURLToPath(new URL('../out/', import.meta.url));
const EXCLUDE = [/^test\//, /\.test\.js$/, /(^|\/)\.DS_Store$/, /^icons\/icon\.svg$/];

const problems = [];
const check = (ok, message) => ok || problems.push(message);

const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));

// ---------- manifest ----------
check(manifest.manifest_version === 3, 'manifest_version precisa ser 3');
check(/^\d+(\.\d+){0,3}$/.test(manifest.version), `versão inválida: ${manifest.version}`);
check(manifest.name && manifest.name.length <= 75, 'nome ausente ou com mais de 75 caracteres');
check(manifest.description && manifest.description.length <= 132, 'descrição ausente ou com mais de 132 caracteres');
for (const size of ['16', '32', '48', '128']) check(manifest.icons?.[size], `falta o ícone de ${size} px no manifest`);

// todo arquivo citado no manifest precisa existir
const referenced = [
  ...Object.values(manifest.icons ?? {}),
  ...Object.values(manifest.action?.default_icon ?? {}),
  manifest.action?.default_popup,
  manifest.options_ui?.page,
  manifest.background?.service_worker,
  ...(manifest.content_scripts ?? []).flatMap((s) => s.js ?? []),
].filter(Boolean);
for (const file of referenced) check(existsSync(join(ROOT, file)), `o manifest cita ${file}, que não existe`);

// nenhuma permissão ampla
for (const host of manifest.host_permissions ?? []) {
  check(!/^(\*|<all_urls>)|:\/\/\*\//.test(host), `permissão ampla demais: ${host}`);
}

// ---------- arquivos ----------
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [relative(ROOT, full)];
  });
}
const files = walk(ROOT).filter((f) => !EXCLUDE.some((re) => re.test(f))).sort();

// código remoto é proibido no Manifest V3: nada de <script src="http...">, eval ou new Function
for (const file of files.filter((f) => /\.(js|html)$/.test(f))) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  check(!/<script[^>]+src=["']https?:/i.test(text), `${file} carrega script de fora`);
  check(!/\beval\s*\(|new\s+Function\s*\(/.test(text), `${file} usa eval ou new Function`);
  check(!/import\s*\(\s*["']https?:/.test(text), `${file} importa código de fora`);
}

if (problems.length) {
  console.error('O pacote NÃO foi gerado. Corrija antes:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}

// ---------- zip ----------
mkdirSync(OUT, { recursive: true });
const zipPath = join(OUT, `scrobble-this-${manifest.version}.zip`);
rmSync(zipPath, { force: true });
const zip = spawnSync('zip', ['-X', '-q', zipPath, ...files], { cwd: ROOT, encoding: 'utf8' });
if (zip.status !== 0) {
  console.error('Falha ao gerar o zip (o comando `zip` está instalado?):', zip.stderr);
  process.exit(1);
}

console.log(`Pacote: ${relative(process.cwd(), zipPath)} (${(statSync(zipPath).size / 1024).toFixed(1)} KB)`);
console.log(`${manifest.name} ${manifest.version}, ${files.length} arquivos:`);
for (const f of files) console.log(`  ${f}`);
