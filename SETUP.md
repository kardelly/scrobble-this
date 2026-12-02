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

## 4. Entrar e gerar o token
Abra `painel.html` no seu site, entre com o Bluesky, clique em **Gerar token** e cole o token e a
URL da API nas configurações da extensão. A fila acumulada enquanto a extensão estava sem
configuração é enviada em até 1 minuto.

O script `scripts/create-token.js` continua existindo como alternativa para desenvolvimento,
sem passar pelo login.

## Conferir
No painel do Supabase: **Table Editor → scrobbles** deve mostrar as músicas ouvidas.
