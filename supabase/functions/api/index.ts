import { createHandler } from '../_shared/handler.js';

// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem no ambiente das Edge Functions.
// Deploy sem verificação de JWT, porque a autenticação é o token pessoal da extensão:
//   supabase functions deploy api --no-verify-jwt
Deno.serve(
  createHandler({
    supabaseUrl: Deno.env.get('SUPABASE_URL')!,
    serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  }),
);
