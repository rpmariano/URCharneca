-- Crianças a cargo: só o administrador cria e apaga; o responsável pode deixar de o ser.
--
-- 1) youth_insert passa a só admin (antes: qualquer adulto criava um menor a seu cargo).
--    youth_delete já era só admin (is_admin()) e não muda.
-- 2) leave_youth_guardianship(p_child_id): o adulto autenticado tira-se a si próprio de
--    associated_adult_ids. O guard_youth continua a reservar associated_adult_ids ao admin,
--    exceto durante esta função (flag de transação app.leaving_guardian), e mesmo aí só aceita
--    retirar o próprio id, sem mexer em mais nenhuma coluna.
--    Se era o único responsável, a criança fica sem adulto associado (o admin volta a associá-la).

drop policy if exists youth_insert on public.youth_athletes;
create policy youth_insert on public.youth_athletes for insert to authenticated
  with check (public.is_admin());

create or replace function public.guard_youth() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() or current_setting('app.claiming', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'Só o administrador cria perfis de crianças.';
  end if;
  if current_setting('app.leaving_guardian', true) = 'on' then
    if public.my_profile_id() = any (old.associated_adult_ids)
       and new.associated_adult_ids is not distinct from array_remove(old.associated_adult_ids, public.my_profile_id())
       and (to_jsonb(new) - 'associated_adult_ids') = (to_jsonb(old) - 'associated_adult_ids') then
      return new;
    end if;
    raise exception 'Só podes deixar de ser responsável por uma criança a teu cargo.';
  end if;
  if new.id is distinct from old.id or new.auth_user_id is distinct from old.auth_user_id
     or new.can_self_manage is distinct from old.can_self_manage
     or new.login_email is distinct from old.login_email
     or new.login_provider is distinct from old.login_provider
     or new.login_activated_at is distinct from old.login_activated_at
     or new.associated_adult_ids is distinct from old.associated_adult_ids
     or new.dorsal_trofeu is distinct from old.dorsal_trofeu
     or new.dorsais_trofeu is distinct from old.dorsais_trofeu then
    raise exception 'Alteração reservada ao administrador.';
  end if;
  return new;
end $$;
revoke execute on function public.guard_youth() from public, anon, authenticated;

create or replace function public.leave_youth_guardianship(p_child_id text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me text := public.my_profile_id();
  n int;
begin
  if v_me is null then
    raise exception 'Sessão sem ficha de atleta ativa.';
  end if;
  perform set_config('app.leaving_guardian', 'on', true);
  update public.youth_athletes
     set associated_adult_ids = array_remove(associated_adult_ids, v_me)
   where id = p_child_id and v_me = any (associated_adult_ids);
  get diagnostics n = row_count;
  perform set_config('app.leaving_guardian', 'off', true);
  if n = 0 then
    raise exception 'Não és responsável por esta criança.';
  end if;
end $$;
revoke execute on function public.leave_youth_guardianship(text) from public, anon;
grant execute on function public.leave_youth_guardianship(text) to authenticated;
