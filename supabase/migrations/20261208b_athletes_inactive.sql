-- Atletas inativos (aplicar antes do deploy que usa o campo).
-- Atletas inativos: não estão inscritos na época em curso (ex.: só aparecem em classificações antigas do Troféu)
alter table public.profiles add column if not exists inactive boolean not null default false;
alter table public.youth_athletes add column if not exists inactive boolean not null default false;

-- Lista da equipa para todos os membros com conta (não só administradores).
-- Devolve só o necessário para a página Equipa: nome, alcunha, escalão, dorsais do Troféu, foto e telefone.
-- As tabelas continuam fechadas (RLS): esta função é a única porta e exige um perfil com acesso.
-- Os inativos não aparecem. Crianças: sem telefone; em vez disso, os nomes dos responsáveis. Contas de menores: sem telefone.
create or replace function public.team_directory()
returns table (
  kind text,
  id text,
  name text,
  nickname text,
  escalao text,
  phone text,
  dorsal_trofeu text,
  dorsais_trofeu jsonb,
  photo_url text,
  guardians text[]
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select 'adult', p.id, p.name, nullif(p.nickname, ''), p.escalao,
         case when coalesce(p.is_minor_account, false) then null else nullif(btrim(p.phone), '') end,
         nullif(p.dorsal_trofeu, ''), p.dorsais_trofeu, p.photo_url, null::text[]
    from public.profiles p
   where public.my_profile_id() is not null and not p.inactive
  union all
  select 'child', y.id, y.name, null, y.escalao, null,
         nullif(y.dorsal_trofeu, ''), y.dorsais_trofeu, y.photo_url,
         array(select g.name from public.profiles g where g.id = any (y.associated_adult_ids) order by g.name)
    from public.youth_athletes y
   where public.my_profile_id() is not null and not y.inactive
   order by 3;
$$;

revoke all on function public.team_directory() from public, anon;
grant execute on function public.team_directory() to authenticated;
