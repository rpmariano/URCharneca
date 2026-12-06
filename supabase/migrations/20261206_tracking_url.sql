-- Ligação para acompanhar o atleta em direto durante a prova (Strava Beacon, Garmin LiveTrack, Google Maps...).
-- Opcional, escrita pelo próprio atleta (ou pelo responsável do menor) na sua inscrição.
-- A guarda guard_registration NÃO bloqueia esta coluna; a leitura herda as políticas RLS de race_registrations
-- (só membros da equipa com sessão). Só aceita https:// para nunca guardar esquemas perigosos (javascript:, data:).
alter table public.race_registrations add column if not exists tracking_url text;
alter table public.race_registrations drop constraint if exists race_registrations_tracking_url_check;
alter table public.race_registrations add constraint race_registrations_tracking_url_check
  check (tracking_url is null or (tracking_url ~ '^https://[^[:space:]]+$' and char_length(tracking_url) <= 500));
