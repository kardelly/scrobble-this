-- Post semanal para outras pessoas.

-- Último erro do post de cada pessoa ('reauth' quando a permissão expirou ou foi revogada).
alter table users add column if not exists weekly_post_error text;

-- Sessões do Bluesky com permissão de postar. O conteúdo é CRIPTOGRAFADO (AES-256-GCM)
-- pela função; a chave fica só nos segredos do Supabase, nunca no banco.
create table if not exists oauth_sessions (
  did text primary key,
  user_id uuid not null references users(id) on delete cascade,
  value text not null,
  scope text,
  updated_at timestamptz not null default now()
);
create index if not exists oauth_sessions_user_idx on oauth_sessions (user_id);
alter table oauth_sessions enable row level security;

-- Uma linha por pessoa e semana: reservar a linha antes de postar impede post duplicado
-- se o job for executado duas vezes.
create table if not exists weekly_posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references users(id) on delete cascade,
  week date not null,
  post_uri text,
  created_at timestamptz not null default now(),
  unique (user_id, week)
);
alter table weekly_posts enable row level security;
