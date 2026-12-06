-- 25: so o admin cria/apaga menores; o responsavel tira-se a si proprio (leave_youth_guardianship).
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

set local session_replication_role = replica;
delete from public.youth_athletes where id in ('test-kid-two','test-kid-one');
set local session_replication_role = origin;
