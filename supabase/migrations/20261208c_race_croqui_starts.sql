-- Partidas lidas do croqui oficial (hora, metros, escalões), gravadas pela trofeu-sync.
-- Aplicar ANTES de publicar a função que as lê/grava (o select da trofeu-sync pede esta coluna).
alter table public.races add column if not exists croqui_starts jsonb;
