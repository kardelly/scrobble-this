// Gera um token pessoal e o SQL para cadastrar o usuário de teste.
// Só o hash vai para o banco; o token em si você cola na extensão.
//
//   node scripts/create-token.js [handle]
import { createHash, randomBytes } from 'node:crypto';

const handle = (process.argv[2] ?? 'teste').replace(/[^a-zA-Z0-9._-]/g, '');
const token = `sc_${randomBytes(24).toString('hex')}`;
const hash = createHash('sha256').update(token).digest('hex');

console.log('Cole este token nas configurações da extensão (guarde, não será mostrado de novo):\n');
console.log(`  ${token}\n`);
console.log('Rode este SQL no SQL Editor do Supabase:\n');
console.log(
  `  insert into users (did, handle, token_hash)\n  values ('did:test:${handle}', '${handle}', '${hash}');\n`,
);
