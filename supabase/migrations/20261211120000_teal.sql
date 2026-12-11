-- Envio dos scrobbles ao Teal.fm (registros fm.teal.feed.play na conta do Bluesky da pessoa).

-- Ligado ou não, desde quando (só vão as músicas a partir desse momento) e o último erro
-- ('reauth' quando a permissão expirou ou foi retirada, 'falha_envio' quando algo não foi).
alter table users add column if not exists teal_enabled boolean not null default false;
alter table users add column if not exists teal_since timestamptz;
alter table users add column if not exists teal_error text;

-- Quando cada scrobble foi enviado ao Teal (vazio = ainda não foi).
alter table scrobbles add column if not exists teal_sent_at timestamptz;

-- O job procura os pendentes de cada pessoa a partir de uma data.
create index if not exists scrobbles_teal_pending_idx
  on scrobbles (user_id, played_at) where teal_sent_at is null;
