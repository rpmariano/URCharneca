-- Quem já entrou na app e quando foi o último acesso: só o administrador vê (lista de atletas em Gerir).
-- Último acesso = o mais recente entre o último login e a última renovação da sessão (a app aberta renova-a).
-- Devolve só o id da ficha e duas datas; nunca emails, IPs nem dados da sessão.

create or replace function public.admin_access_overview()
returns table (person_id text, last_sign_in timestamptz, last_access timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Só o administrador pode ver os acessos.';
  end if;
  return query
    with people as (
      select p.id, p.auth_user_id from public.profiles p where p.auth_user_id is not null
      union all
      select y.id, y.auth_user_id from public.youth_athletes y where y.auth_user_id is not null
    )
    select pe.id,
           u.last_sign_in_at,
           greatest(u.last_sign_in_at, (select max(s.updated_at) from auth.sessions s where s.user_id = pe.auth_user_id))
      from people pe
      join auth.users u on u.id = pe.auth_user_id;
end $$;
revoke execute on function public.admin_access_overview() from public, anon;
grant execute on function public.admin_access_overview() to authenticated;
