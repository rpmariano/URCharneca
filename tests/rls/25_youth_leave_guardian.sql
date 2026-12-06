-- 25: so o admin cria/apaga menores; o responsavel tira-se a si proprio (leave_youth_guardianship)
-- e associa-se a uma crianca com menos de 2 responsaveis (join_youth_guardianship).
-- Fixtures proprias, apagadas no fim (o 50 conta os menores test-*).
set local session_replication_role = replica;
insert into public.youth_athletes (id, name, can_self_manage, associated_adult_ids) values
 ('test-kid-two', 'Teste Menor Dois', false, array['test-ath-a','test-ath-b']),
 ('test-kid-one', 'Teste Menor Um',   false, array['test-ath-a']);
set local session_replication_role = origin;

-- criar e apagar: so admin
select pg_temp.chk('admin cria menor', pg_temp.t_exec('00000000-0000-4000-8000-0000000000a1',
  $q$insert into public.youth_athletes (id,name,associated_adult_ids) values ('test-kid-adm','x',array['test-ath-a'])$q$), 'OK 1');
select pg_temp.chk('A nao apaga menor criado pelo admin', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$delete from public.youth_athletes where id='test-kid-adm'$q$), 'OK 0');
select pg_temp.chk('admin apaga menor', pg_temp.t_exec('00000000-0000-4000-8000-0000000000a1',
  $q$delete from public.youth_athletes where id='test-kid-adm'$q$), 'OK 1');

-- deixar de ser responsavel
select pg_temp.chk('A nao se tira por update direto', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$update public.youth_athletes set associated_adult_ids=array['test-ath-b'] where id='test-kid-two'$q$), 'ERR%');
select pg_temp.chk('A nao tira B mesmo com a flag ligada', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select set_config('app.leaving_guardian','on',true); update public.youth_athletes set associated_adult_ids=array['test-ath-a'] where id='test-kid-two'$q$), 'ERR%');
select pg_temp.chk('com a flag, A nao muda outras colunas', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select set_config('app.leaving_guardian','on',true); update public.youth_athletes set associated_adult_ids=array['test-ath-b'], dorsal_trofeu='7' where id='test-kid-two'$q$), 'ERR%');
select set_config('app.leaving_guardian', 'off', true); -- repor a flag (transacao unica)
select pg_temp.chk('anon nao chama leave', pg_temp.t_exec(null,
  $q$select public.leave_youth_guardianship('test-kid-two')$q$), 'ERR%');
select pg_temp.chk('revogado nao chama leave', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b3',
  $q$select public.leave_youth_guardianship('test-kid-two')$q$), 'ERR%');
select pg_temp.chk('B nao sai de menor que nao e seu', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b2',
  $q$select public.leave_youth_guardianship('test-kid-one')$q$), 'ERR%');
select pg_temp.chk('adultos de test-kid-one intactos', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000a1',
  $q$select array_to_string(associated_adult_ids, ',') from public.youth_athletes where id='test-kid-one'$q$), 'test-ath-a');
select pg_temp.chk('A sai de test-kid-two', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select public.leave_youth_guardianship('test-kid-two')$q$), 'OK 1');
select pg_temp.chk('test-kid-two fica so com B', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000a1',
  $q$select array_to_string(associated_adult_ids, ',') from public.youth_athletes where id='test-kid-two'$q$), 'test-ath-b');
select pg_temp.chk('A ja nao ve test-kid-two', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000b1',
  $q$select count(*) from public.youth_athletes where id='test-kid-two'$q$), '0');
select pg_temp.chk('A sai outra vez: erro', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select public.leave_youth_guardianship('test-kid-two')$q$), 'ERR%');
select pg_temp.chk('A sai de test-kid-one (unico responsavel)', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select public.leave_youth_guardianship('test-kid-one')$q$), 'OK 1');
select pg_temp.chk('test-kid-one fica sem adultos', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000a1',
  $q$select cardinality(associated_adult_ids)::text from public.youth_athletes where id='test-kid-one'$q$), '0');
select pg_temp.chk('flag desligada depois do leave', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$update public.youth_athletes set associated_adult_ids=array['test-ath-a','test-ath-b'] where id='test-kid-a1'$q$), 'ERR%');

-- associar existente (list_linkable_youth / join_youth_guardianship)
-- estado aqui: test-kid-two = [B], test-kid-one = [], test-kid-a1 = [A], test-kid-b1 = [B]
select pg_temp.chk('anon nao lista', pg_temp.t_exec(null, $q$select * from public.list_linkable_youth()$q$), 'ERR%');
select pg_temp.chk('revogado lista vazia', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000b3',
  $q$select count(*) from public.list_linkable_youth()$q$), '0');
select pg_temp.chk('A ve test-kid-one na lista', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000b1',
  $q$select count(*) from public.list_linkable_youth() where id='test-kid-one'$q$), '1');
select pg_temp.chk('A nao ve o seu menor na lista', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000b1',
  $q$select count(*) from public.list_linkable_youth() where id='test-kid-a1'$q$), '0');
select pg_temp.chk('lista so tem nome e escalao', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000b1',
  $q$select string_agg(parameter_name, ',' order by ordinal_position) from information_schema.parameters where specific_schema='public' and specific_name like 'list_linkable_youth%' and parameter_mode='OUT'$q$), 'id,name,escalao,guardians');
select pg_temp.chk('A associa-se a test-kid-two', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select public.join_youth_guardianship('test-kid-two')$q$), 'OK 1');
select pg_temp.chk('test-kid-two fica com B e A', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000a1',
  $q$select array_to_string(associated_adult_ids, ',') from public.youth_athletes where id='test-kid-two'$q$), 'test-ath-b,test-ath-a');
select pg_temp.chk('A ve a ficha de test-kid-two', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000b1',
  $q$select count(*) from public.youth_athletes where id='test-kid-two'$q$), '1');
select pg_temp.chk('A associa-se outra vez: erro', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select public.join_youth_guardianship('test-kid-two')$q$), 'ERR%');
select pg_temp.chk('menor com 2 responsaveis sai da lista', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000a1',
  $q$select count(*) from public.list_linkable_youth() where id='test-kid-two'$q$), '0');
select pg_temp.chk('terceiro nao entra com 2 responsaveis', pg_temp.t_exec('00000000-0000-4000-8000-0000000000a1',
  $q$select public.join_youth_guardianship('test-kid-two')$q$), 'ERR%');
select pg_temp.chk('revogado nao se associa', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b3',
  $q$select public.join_youth_guardianship('test-kid-one')$q$), 'ERR%');
select pg_temp.chk('anon nao se associa', pg_temp.t_exec(null,
  $q$select public.join_youth_guardianship('test-kid-one')$q$), 'ERR%');
select pg_temp.chk('com a flag, A nao associa B', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select set_config('app.joining_guardian','on',true); update public.youth_athletes set associated_adult_ids=array['test-ath-a','test-ath-b'] where id='test-kid-a1'$q$), 'ERR%');
select set_config('app.joining_guardian', 'off', true);
select pg_temp.chk('A associa-se a test-kid-one (sem adultos)', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$select public.join_youth_guardianship('test-kid-one')$q$), 'OK 1');
select pg_temp.chk('flag desligada depois do join', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b1',
  $q$update public.youth_athletes set dorsal_trofeu='5' where id='test-kid-one'$q$), 'ERR%');

set local session_replication_role = replica;
delete from public.youth_athletes where id in ('test-kid-two','test-kid-one');
set local session_replication_role = origin;
