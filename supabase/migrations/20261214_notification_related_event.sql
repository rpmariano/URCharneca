-- Comunicados de treinos, reuniões e eventos: ligação ao evento, para o botão "abrir" (como já acontece com as provas).
-- Só acrescenta a coluna; as políticas RLS de notifications mantêm-se.
alter table public.notifications
  add column if not exists related_event_id text references public.team_events(id) on delete set null;
create index if not exists idx_notifications_related_event_id
  on public.notifications (related_event_id) where related_event_id is not null;
