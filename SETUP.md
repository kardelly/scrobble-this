# Colocar tudo no ar (Supabase + GitHub Pages)

Você precisa de um projeto Supabase, do Supabase CLI e de um repositório com GitHub Pages ligado
(*Settings → Pages → Source: GitHub Actions*). Nenhuma chave vai para o repositório.

O Supabase CLI não altera o projeto de produção sem a sua confirmação: ele pergunta no terminal,
e é por isso que estes passos rodam na sua máquina.

## 1. Criar as tabelas
No **SQL Editor** do Supabase, rode nesta ordem, colando o conteúdo de cada arquivo:

1. `supabase/schema.sql`
2. `supabase/migrations/20261202120000_oauth_state.sql`
3. `supabase/migrations/20261202130000_users_panel.sql`
4. `supabase/migrations/20261202140000_weekly_post.sql`
5. `supabase/migrations/20261202150000_post_lang.sql`
6. `supabase/migrations/20261211120000_teal.sql`

## 2. Publicar as funções

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy api --no-verify-jwt
supabase functions deploy auth --no-verify-jwt
```

`SEU_PROJECT_REF` é o trecho da URL do projeto: `https://SEU_PROJECT_REF.supabase.co`.
O `--no-verify-jwt` é necessário: a autenticação é o token da extensão (`api`) ou o login com Bluesky (`auth`).

- URL da API da extensão: `https://SEU_PROJECT_REF.supabase.co/functions/v1/api`
- URL do login: `https://SEU_PROJECT_REF.supabase.co/functions/v1/auth`

## 3. Chave do login com Bluesky
Gera o par de chaves do app: a pública vai para `site/oauth/client-metadata.json` e a privada
vai direto para os segredos do Supabase, sem aparecer na tela.

```bash
node scripts/gen-oauth-key.js
```

Depois envie o arquivo gerado ao GitHub. O Bluesky o lê no endereço público do seu site, que
precisa bater com o `client_id` do arquivo.

## 4. Segredos do post semanal
Cria a chave que criptografa as sessões do Bluesky (só no Supabase) e a senha entre o job do
GitHub e a função que publica (Supabase e GitHub). Nenhum valor aparece na tela. **Rode antes de
publicar a função**, porque ela só lê os segredos ao iniciar.

```bash
node scripts/gen-post-secrets.js
supabase functions deploy auth --no-verify-jwt
```

A `SESSION_ENC_KEY` nunca é trocada por esse script: trocá-la tornaria ilegíveis as sessões já guardadas.

## 5. Entrar, gerar o token e ligar o post semanal
Abra `painel.html` no seu site, entre com o Bluesky, clique em **Gerar token** e cole o token e a
URL da API nas configurações da extensão. A fila acumulada enquanto a extensão estava sem
configuração é enviada em até 1 minuto. Para o post de domingo, clique em **Ligar post semanal** no painel.

O script `scripts/create-token.js` continua existindo como alternativa para desenvolvimento,
sem passar pelo login.

## Job de domingo
O workflow `weekly-post-all.yml` roda aos domingos às 20h de Brasília. Ele só publica quando a
variável `PUBLISH_WEEKLY` do repositório for `true` (interruptor geral); numa execução manual
só publica se a caixa "publish" estiver marcada. Precisa dos segredos `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY` e `WEEKLY_JOB_SECRET` no GitHub.

## Conferir
No painel do Supabase: **Table Editor → scrobbles** deve mostrar as músicas ouvidas.

## Envio ao Teal.fm
Quem liga **Enviar ao Teal.fm** no painel dá ao app a permissão de criar registros
`fm.teal.feed.play` na própria conta do Bluesky. Quem chama a função `auth` a cada 15 minutos
é o `pg_cron` do Supabase (o cron do GitHub atrasava e pulava execuções). A função precisa da
`SESSION_ENC_KEY` e do `WEEKLY_JOB_SECRET`, o mesmo segredo do post semanal.

Agendamento, uma vez só, no SQL Editor (troque o segredo pelo valor de `WEEKLY_JOB_SECRET`, que
nunca deve ir para o repositório):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('COLE_AQUI_O_SEGREDO', 'teal_job_secret', 'Segredo do /internal/teal');

select cron.schedule('teal-sync', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://<ref-do-projeto>.supabase.co/functions/v1/auth/internal/teal',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-job-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'teal_job_secret')
    ),
    body := '{"cursor":0}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
```

Cada chamada processa até 20 pessoas. Ao trocar o `WEEKLY_JOB_SECRET`, atualize também o
segredo no Vault. Para desligar: `select cron.unschedule('teal-sync');`. O workflow
`teal-sync.yml` ficou só como disparo manual (usa `SUPABASE_URL` e `WEEKLY_JOB_SECRET`).
