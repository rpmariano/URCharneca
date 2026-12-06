-- Quem tem alertas no telemóvel ligados: só o administrador vê (para lembrar quem falta).
-- Devolve só o id da pessoa, quantos dispositivos e quando foi a última renovação; nunca o endpoint nem as chaves.

create or replace function public.admin_push_coverage()
returns table (profile_id text, devices int, last_seen timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Só o administrador pode ver quem tem alertas.';
  end if;
  return query
    select s.profile_id, count(*)::int, max(s.updated_at)
      from public.push_subscriptions s
     group by s.profile_id;
end $$;
revoke execute on function public.admin_push_coverage() from public, anon;
grant execute on function public.admin_push_coverage() to authenticated;
