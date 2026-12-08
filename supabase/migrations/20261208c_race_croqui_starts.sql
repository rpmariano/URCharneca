-- Partidas e mapas lidos do croqui oficial, gravados pela trofeu-sync.
-- Aplicar ANTES de publicar a função (o select da trofeu-sync pede estas colunas).
alter table public.races add column if not exists croqui_starts jsonb;
-- [{ url, times: ['09:30', ...] }]: um mapa por percurso, com as horas das partidas desse percurso
alter table public.races add column if not exists course_maps jsonb;

-- Mapas dos percursos (imagens públicas, já publicadas pelo Troféu no croqui). Só a função grava (service role).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('croquis', 'croquis', true, 2097152, array['image/jpeg'])
on conflict (id) do nothing;
