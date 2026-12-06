-- Alertas no telemóvel (Web Push).
--
-- Fluxo: um trigger (comunicado novo, prova nova, dorsal no clube) chama net.http_post
-- para a Edge Function send-push, com um segredo que só existe nesta base de dados.
-- A função lê o evento, escolhe os destinatários e envia o push a cada subscrição.
-- As chaves VAPID são geradas pela própria função na primeira chamada e guardadas em
-- push_config: nenhum segredo passa pelo repositório nem por mãos humanas.

create extension if not exists pg_net with schema extensions;

-- Configuração (uma linha). RLS sem políticas: só o service role (a função) a lê.
create table if not exists public.push_config (
  id boolean primary key default true check (id),
  hook_secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  vapid_keys jsonb,
  vapid_public text,
  updated_at timestamptz not null default now()
);
alter table public.push_config enable row level security;
insert into public.push_config (id) values (true) on conflict (id) do nothing;

-- Comunicados automáticos (prova nova, dorsais, inscrições confirmadas, Troféu) gravam push = false.
-- Os escritos pelo administrador ficam com o valor por omissão e geram alerta.
alter table public.notifications add column if not exists push boolean not null default true;

-- Um evento só gera alertas uma vez (o trigger pode repetir-se, a função também).
create table if not exists public.push_log (
  event_key text primary key,
  recipients int not null default 0,
  sent int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.push_log enable row level security;

-- Subscrições: o jovem com conta própria também subscreve, e o id dele não está em profiles.
alter table public.push_subscriptions drop constraint if exists push_subscriptions_profile_id_fkey;
alter table public.push_subscriptions add column if not exists updated_at timestamptz not null default now();

-- Guardar a subscrição deste dispositivo. O endpoint é do dispositivo: se outra pessoa
-- entrar no mesmo telemóvel, a subscrição passa para ela (por isso não chega a política push_own).
create or replace function public.save_push_subscription(p_profile_id text, p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_profile_id is null or p_profile_id not in (select public.my_ids()) then
    raise exception 'Perfil inválido para esta sessão.';
  end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or char_length(coalesce(p_p256dh, '')) not between 40 and 200
     or char_length(coalesce(p_auth, '')) not between 10 and 100 then
    raise exception 'Subscrição inválida.';
  end if;
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values (p_profile_id, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set profile_id = excluded.profile_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
end $$;

-- Desligar os alertas deste dispositivo (quem tem o endpoint é o próprio dispositivo).
create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;

create or replace function public.get_push_public_key()
returns text language sql stable security definer set search_path = public as $$
  select vapid_public from public.push_config where id;
$$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.delete_push_subscription(text) from public, anon;
revoke all on function public.get_push_public_key() from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;
grant execute on function public.get_push_public_key() to authenticated;

-- Chamar a função. Nunca falha a escrita que a disparou: no pior caso não há alerta.
create or replace function public.push_enqueue(p_type text, p_id text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare s text;
begin
  select hook_secret into s from public.push_config where id;
  if s is null then return; end if;
  perform net.http_post(
    url := 'https://iflwqojmcrazprehzzpb.supabase.co/functions/v1/send-push',
    body := jsonb_build_object('type', p_type, 'id', p_id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'push_enqueue(%, %): %', p_type, p_id, sqlerrm;
end $$;
revoke all on function public.push_enqueue(text, text) from public, anon, authenticated;

create or replace function public.push_on_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.push_enqueue('comunicado', new.id);
  return null;
end $$;

create or replace function public.push_on_race() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.push_enqueue('prova', new.id);
  return null;
end $$;

create or replace function public.push_on_bib() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.bib_status = 'at_club' and old.bib_status is distinct from 'at_club' and new.status <> 'cancelled' then
    perform public.push_enqueue('dorsal', new.id);
  end if;
  return null;
end $$;

revoke all on function public.push_on_notification() from public, anon, authenticated;
revoke all on function public.push_on_race() from public, anon, authenticated;
revoke all on function public.push_on_bib() from public, anon, authenticated;

drop trigger if exists push_notification_insert on public.notifications;
create trigger push_notification_insert after insert on public.notifications
  for each row execute function public.push_on_notification();

drop trigger if exists push_race_insert on public.races;
-- Só provas futuras: a importação do histórico do Troféu não chama a função
create trigger push_race_insert after insert on public.races
  for each row when (new.date >= to_char((now() at time zone 'Europe/Lisbon')::date, 'YYYY-MM-DD'))
  execute function public.push_on_race();

drop trigger if exists push_bib_update on public.race_registrations;
create trigger push_bib_update after update of bib_status on public.race_registrations
  for each row execute function public.push_on_bib();

-- Sem a FK (o jovem com conta não está em profiles), apagar a pessoa apaga as subscrições dela
create or replace function public.push_drop_subscriptions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.push_subscriptions where profile_id = old.id;
  return null;
end $$;
revoke all on function public.push_drop_subscriptions() from public, anon, authenticated;

drop trigger if exists push_profile_delete on public.profiles;
create trigger push_profile_delete after delete on public.profiles
  for each row execute function public.push_drop_subscriptions();
drop trigger if exists push_youth_delete on public.youth_athletes;
create trigger push_youth_delete after delete on public.youth_athletes
  for each row execute function public.push_drop_subscriptions();
