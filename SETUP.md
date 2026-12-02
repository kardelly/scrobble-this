# Colocar a API no ar (Supabase)

Você precisa de um projeto Supabase e do Supabase CLI. Nenhuma chave vai para o repositório.

## 1. Criar as tabelas
No painel do Supabase: **SQL Editor** → New query → cole o conteúdo de `supabase/schema.sql` → Run.

## 2. Publicar a função

```bash
brew install supabase/tap/supabase   # se ainda não tiver
supabase login
supabase init                        # cria supabase/config.toml (não apaga nada)
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy api --no-verify-jwt
```

`SEU_PROJECT_REF` é o trecho da URL do projeto: `https://SEU_PROJECT_REF.supabase.co`.
O `--no-verify-jwt` é necessário: a autenticação é o token pessoal da extensão, não um JWT do Supabase.

A URL da API fica: `https://SEU_PROJECT_REF.supabase.co/functions/v1/api`

## 3. Criar o seu token

```bash
node scripts/create-token.js seu-apelido
```

O script imprime o token (cole na extensão) e um SQL com o hash dele (rode no SQL Editor).
O banco guarda só o hash.

## 4. Configurar a extensão
Ícone da extensão → Configurações → cole a URL da API e o token → **Salvar e testar**.
A fila acumulada enquanto a extensão estava sem configuração é enviada em até 1 minuto.

## Conferir
No painel: **Table Editor → scrobbles** deve mostrar as músicas ouvidas.
