-- Idioma do post semanal de cada pessoa ('en' ou 'pt').
alter table users add column if not exists post_lang text not null default 'en'
  check (post_lang in ('en', 'pt'));

-- Quem já usava o serviço recebia o post em português: continua assim.
update users set post_lang = 'pt' where created_at < now();
