-- Troféu: atualização automática das classificações.
--
-- Regras (decididas na Edge Function trofeu-sync, planAutoSync em parse.ts):
-- - dia da prova, do início da primeira prova (races.start_time, normalmente 09:30) até às 13:00
--   (hora de Lisboa): de 5 em 5 minutos, só a classificação da prova do dia (as tabelas da época
--   atualizam-se na diária ou no pedido manual);
-- - depois, uma vez por dia (21:00), tudo com a geral oficial do Troféu, até a geral incluir a prova
--   ("classificação limpa"), no máximo 14 dias depois da prova;
-- - a atualização manual (botão "Atualizar classificação") mantém-se e não passa por aqui.
--
-- O cron corre de 5 em 5 minutos, mas só chama a função nas janelas acima (o resto do tempo não faz
-- nada). A função confirma as regras e aceita a chamada só com o segredo desta tabela (x-trofeu-cron).
-- Nenhum segredo passa pelo repositório.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Estado (uma linha). RLS sem políticas: só o service role (a função) a lê e escreve.
create table if not exists public.trofeu_sync_auto (
  id boolean primary key default true check (id),
  hook_secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  -- provas já incluídas na geral oficial gravada (trofeu_general_standings) e a sua época
  general_season text,
  general_stages text[],
  -- dia da última atualização diária (AAAA-MM-DD, Lisboa)
  last_daily_on text,
  updated_at timestamptz not null default now()
);
alter table public.trofeu_sync_auto enable row level security;
revoke all on table public.trofeu_sync_auto from anon, authenticated;
insert into public.trofeu_sync_auto (id) values (true) on conflict (id) do nothing;

create or replace function public.trofeu_auto_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare
  s text;
  t text := to_char(now() at time zone 'Europe/Lisbon', 'HH24:MI');
  d date := (now() at time zone 'Europe/Lisbon')::date;
  ds text := to_char(d, 'YYYY-MM-DD');
begin
  if not (
    -- dia da prova, do início às 13:00
    exists (
      select 1 from public.races
       where category = 'trofeu_cascais' and date = ds
         and t >= case when start_time ~ '^\d{2}:\d{2}$' then start_time else '09:30' end
         and t < '13:00'
    )
    -- atualização diária: a função decide se ainda há provas à espera da geral oficial
    or (
      t >= '21:00' and t < '21:30'
      and exists (
        select 1 from public.races
         where category = 'trofeu_cascais' and date <= ds and date >= to_char(d - 14, 'YYYY-MM-DD')
      )
    )
  ) then
    return;
  end if;
  select hook_secret into s from public.trofeu_sync_auto where id;
  if s is null then return; end if;
  perform net.http_post(
    url := 'https://iflwqojmcrazprehzzpb.supabase.co/functions/v1/trofeu-sync',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-trofeu-cron', s),
    timeout_milliseconds := 120000
  );
exception when others then
  raise warning 'trofeu_auto_tick: %', sqlerrm;
end $$;
revoke all on function public.trofeu_auto_tick() from public, anon, authenticated;

select cron.schedule('trofeu-atualizacao-automatica', '*/5 * * * *', $job$ select public.trofeu_auto_tick() $job$);
