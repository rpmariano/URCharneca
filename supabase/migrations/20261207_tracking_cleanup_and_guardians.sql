-- 1) A ligação em direto apaga-se sozinha no dia seguinte à prova.
--    Corre todos os dias às 03:00 UTC (03:00 ou 04:00 em Lisboa) e limpa as ligações
--    de provas com data anterior a hoje (hora de Lisboa). races.date é texto YYYY-MM-DD.
--    O guard_registration não bloqueia tracking_url, por isso o job (postgres) passa.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'limpar-ligacoes-em-direto',
  '0 3 * * *',
  $job$
    update public.race_registrations r
       set tracking_url = null
      from public.races x
     where x.id = r.race_id
       and r.tracking_url is not null
       and x.date < to_char((now() at time zone 'Europe/Lisbon')::date, 'YYYY-MM-DD')
  $job$
);

-- 2) O segundo responsável (e o jovem com conta própria) também altera a inscrição
--    do menor, mesmo que tenha sido o outro responsável a criá-la (athlete_id = outro adulto).
--    O guard_registration continua a impedir mudar athlete_id, dependent_id, race_id,
--    dorsais e resultados; regs_insert e regs_delete não mudam.
drop policy if exists regs_update on public.race_registrations;
create policy regs_update on public.race_registrations for update to authenticated
  using (
    public.is_admin()
    or athlete_id in (select public.my_ids())
    or dependent_id in (select public.my_ids())
  )
  with check (
    public.is_admin()
    or (athlete_id in (select public.my_ids())
        and (dependent_id is null or dependent_id in (select public.my_ids())))
    or (dependent_id is not null and dependent_id in (select public.my_ids()))
  );
