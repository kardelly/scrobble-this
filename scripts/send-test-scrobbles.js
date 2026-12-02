// Envia scrobbles de teste para a API usando o token de UMA conta. Serve para testar uma
// conta nova sem ouvir músicas de verdade. Os dados são falsos ("Banda Teste N") e só
// existem na conta dona do token; apague depois pelo botão "Apagar meus dados" do painel.
//
//   export SCROBBLER_TOKEN=...       (use `read -s`, para o token não ficar no histórico)
//   node scripts/send-test-scrobbles.js [quantidade] [--dry-run]
import { readFileSync } from 'node:fs';

const count = Math.min(Math.max(Number(process.argv.find((a) => /^\d+$/.test(a))) || 6, 1), 30);
const dryRun = process.argv.includes('--dry-run');
const token = process.env.SCROBBLER_TOKEN ?? '';

if (!dryRun && !token.startsWith('sc_')) {
  console.error('Defina SCROBBLER_TOKEN com o token da conta (começa com sc_).');
  process.exit(1);
}

const apiUrl =
  process.env.API_URL ??
  `https://${readFileSync('supabase/.temp/project-ref', 'utf8').trim()}.supabase.co/functions/v1/api`;

// Horários espalhados pelos últimos 5 dias, em ordem, sem repetir (o banco ignora duplicatas).
const now = Date.now();
const scrobbles = Array.from({ length: count }, (_, i) => ({
  artist: `Banda Teste ${(i % 3) + 1}`,
  track: `Faixa de teste ${i + 1}`,
  album: 'Álbum de teste',
  durationS: 180 + i,
  playedAt: new Date(now - (i + 1) * 6 * 3600_000).toISOString(),
}));

if (dryRun) {
  console.log(`(simulação) enviaria ${count} scrobbles para ${apiUrl}/scrobble`);
  process.exit(0);
}

let ok = 0;
for (const item of scrobbles) {
  const res = await fetch(`${apiUrl}/scrobble`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(item),
  });
  if (res.ok) ok++;
  else console.error(`falha (${res.status}) em "${item.track}"`);
}
console.log(`${ok} de ${count} scrobbles de teste enviados.`);
if (ok < count) process.exitCode = 1;
