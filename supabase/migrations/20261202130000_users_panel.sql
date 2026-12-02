-- O usuário passa a ser criado pelo login com Bluesky; o token é gerado depois, no painel.
alter table users alter column token_hash drop not null;

-- Sessões do painel: o navegador guarda o token, o banco guarda só o hash.
create table if not exists panel_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists panel_sessions_user_idx on panel_sessions (user_id);
create index if not exists panel_sessions_expires_idx on panel_sessions (expires_at);

-- Sem políticas: só a chave de serviço (a Edge Function) acessa.
alter table panel_sessions enable row level security;
