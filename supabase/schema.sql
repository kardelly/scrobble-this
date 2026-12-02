-- Usuários: identificados pelo DID do Bluesky. O token da extensão é guardado só como hash.
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  did text unique not null,
  handle text,
  token_hash text unique not null,
  weekly_post boolean not null default false,
  post_weekday smallint not null default 0 check (post_weekday between 0 and 6),
  post_hour smallint not null default 20 check (post_hour between 0 and 23),
  created_at timestamptz not null default now()
);

create table if not exists scrobbles (
  id bigint generated always as identity primary key,
  user_id uuid not null references users(id) on delete cascade,
  artist text not null,
  track text not null,
  album text,
  cover_url text,
  duration_s integer,
  played_at timestamptz not null,
  unique (user_id, played_at, artist, track)
);

create index if not exists scrobbles_user_played_idx on scrobbles (user_id, played_at desc);

-- Acesso só pelo service role (Worker e rotina semanal); nada de leitura pública.
alter table users enable row level security;
alter table scrobbles enable row level security;
