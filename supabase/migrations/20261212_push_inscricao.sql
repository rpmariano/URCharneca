-- Alertas de inscrição confirmada: só para quem foi inscrito (e os responsáveis, se for um menor).
-- Antes, a confirmação gerava um comunicado da equipa e cada comunicado mandava alerta a todos.
-- Agora:
--  1. notifications.push: o comunicado só gera alerta se push = true (por omissão true; a app envia
--     false nos comunicados de inscrições confirmadas, que ficam visíveis na app mas sem alerta geral);
--  2. cada inscrição que passa a 'enrolled_by_admin' (confirmação ou inscrição feita pelo clube)
--     gera um alerta 'inscricao' só para o atleta inscrito e os responsáveis (send-push).

alter table public.notifications add column if not exists push boolean not null default true;

create or replace function public.push_on_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.push then
    perform public.push_enqueue('comunicado', new.id);
  end if;
  return null;
end $$;

create or replace function public.push_on_enrollment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'enrolled_by_admin' and (tg_op = 'INSERT' or old.status is distinct from 'enrolled_by_admin') then
    perform public.push_enqueue('inscricao', new.id);
  end if;
  return null;
end $$;
revoke all on function public.push_on_enrollment() from public, anon, authenticated;

drop trigger if exists push_enrollment_insert on public.race_registrations;
create trigger push_enrollment_insert after insert on public.race_registrations
  for each row when (new.status = 'enrolled_by_admin')
  execute function public.push_on_enrollment();

drop trigger if exists push_enrollment_update on public.race_registrations;
create trigger push_enrollment_update after update of status on public.race_registrations
  for each row when (new.status = 'enrolled_by_admin' and old.status is distinct from 'enrolled_by_admin')
  execute function public.push_on_enrollment();
