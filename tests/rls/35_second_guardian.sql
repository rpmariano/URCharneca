-- 35: segundo responsavel. D = ...b4, segundo responsavel do test-kid-a1 (o primeiro e A).
-- Fixtures proprias (como postgres): o resto da suite nao conhece D.
set local session_replication_role = replica;
insert into public.profiles (id, name, role, login_authorized, login_email, auth_user_id, phone) values
 ('test-ath-d', 'Teste Responsavel D', 'athlete', true, 'd@test.invalid', '00000000-0000-4000-8000-0000000000b4', '');
update public.youth_athletes set associated_adult_ids = array['test-ath-a','test-ath-d'] where id = 'test-kid-a1';
-- inscricao do menor criada por A (athlete_id = A), e uma do jovem com conta propria criada por A
insert into public.race_registrations (id, race_id, athlete_id, dependent_id, is_dependent, athlete_name, escalao, distance, created_at) values
 ('test-reg-kid-by-a', 'test-race-trofeu', 'test-ath-a', 'test-kid-a1', true, 'Teste Menor A1', 'Benjamins', '1 km', '2030-01-01'),
 ('test-reg-teen-by-a','test-race-trofeu', 'test-ath-a', 'test-teen',   true, 'Teste Jovem',    'Juvenis',   '5 km', '2030-01-01');
set local session_replication_role = origin;

select pg_temp.chk('D poe ligacao na inscricao do menor criada por A', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b4',
  $q$update public.race_registrations set tracking_url='https://livetrack.garmin.com/session/x' where id='test-reg-kid-by-a'$q$), 'OK 1');
select pg_temp.chk('D cancela inscricao do menor criada por A', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b4',
  $q$update public.race_registrations set status='cancelled' where id='test-reg-kid-by-a'$q$), 'OK 1');
select pg_temp.chk('D altera inscricao do menor criada pelo proprio menor', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b4',
  $q$update public.race_registrations set tracking_url='https://strava.app.link/x' where id='test-reg-kid-a1'$q$), 'OK 1');
select pg_temp.chk('D nao mexe na inscricao propria de A', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b4',
  $q$update public.race_registrations set tracking_url='https://strava.app.link/x' where id='test-reg-a'$q$), 'OK 0');
select pg_temp.chk('D nao muda dependent_id para si', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b4',
  $q$update public.race_registrations set dependent_id='test-ath-d' where id='test-reg-kid-by-a'$q$), 'ERR%');
select pg_temp.chk('D nao muda athlete_id para si', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b4',
  $q$update public.race_registrations set athlete_id='test-ath-d' where id='test-reg-kid-by-a'$q$), 'ERR%');
select pg_temp.chk('B nao mexe na inscricao do menor de A', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b2',
  $q$update public.race_registrations set tracking_url='https://strava.app.link/x' where id='test-reg-kid-by-a'$q$), 'OK 0');
select pg_temp.chk('Jovem com conta altera a sua inscricao criada por A', pg_temp.t_exec('00000000-0000-4000-8000-0000000000c1',
  $q$update public.race_registrations set tracking_url='https://maps.app.goo.gl/x' where id='test-reg-teen-by-a'$q$), 'OK 1');
select pg_temp.chk('ligacao invalida recusada (check)', pg_temp.t_exec('00000000-0000-4000-8000-0000000000b4',
  $q$update public.race_registrations set tracking_url='http://x.pt' where id='test-reg-kid-a1'$q$), 'ERR%');
-- estado final: athlete_id de A intacto
select pg_temp.chk('athlete_id da inscricao do menor intacto', pg_temp.t_scalar('00000000-0000-4000-8000-0000000000a1',
  $q$select athlete_id from public.race_registrations where id='test-reg-kid-by-a'$q$), 'test-ath-a');
