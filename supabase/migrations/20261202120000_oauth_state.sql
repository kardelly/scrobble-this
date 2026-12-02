-- Estado temporário do login com Bluesky (vive minutos; contém a chave DPoP do login).
create table if not exists oauth_state (
  key text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists oauth_state_created_idx on oauth_state (created_at);

-- Sem políticas: só a chave de serviço (a Edge Function) acessa.
alter table oauth_state enable row level security;
