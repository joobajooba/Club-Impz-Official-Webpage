-- Database rule checks on the live project. Pretends to be visitors and players and tries to
-- break the rules, then ends with an error ON PURPOSE so every change is cancelled. The error
-- message carries the results: any word in CAPITALS (ALLOWED, SAVED, READABLE...) is a problem.
-- Run: npx supabase@latest db query --remote --yes -f tests/database-check.sql
-- Needs at least one real profile (the oldest one is used as "the victim").
do $$
declare
  victim uuid := (select id from public.profiles order by created_at limit 1);
  other uuid := gen_random_uuid();
  r text := '';
  n int;
  terms text := public.current_terms_version();
  ok jsonb := jsonb_build_object('username', 'dbcheck_ok', 'age_group', '18_plus', 'terms_accepted', true, 'terms_version', terms);
  t record;
begin
  if victim is null then raise exception 'No profiles to test against'; end if;

  -- 1. Sign-up gatekeeper: what the database does even if the website and bot check are skipped.
  for t in select * from (values
    ('under 13',            ok || '{"age_group":"under_13"}'),
    ('no age',              ok - 'age_group'),
    ('made-up age',         ok || '{"age_group":"0_5"}'),
    ('terms not ticked',    ok || '{"terms_accepted":false}'),
    ('fake terms version',  ok || '{"terms_version":"1999"}'),
    ('short username',      ok || '{"username":"ab"}'),
    ('symbols in username', ok || '{"username":"bad name!"}'),
    ('taken username',      ok || jsonb_build_object('username', upper((select username from public.profiles where id = victim)))),
    ('bad country',         ok || '{"country":"Narnia"}')
  ) as v(name, meta) loop
    begin
      insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'dbcheck-' || gen_random_uuid() || '@example.com', t.meta);
      r := r || t.name || ': SAVED | ';
    exception when others then
      r := r || t.name || ': refused | ';
    end;
  end loop;
  insert into auth.users (id, email, raw_user_meta_data) values (other, 'dbcheck-other@example.com', ok);
  select count(*) into n from public.profiles where id = other and age_group = '18_plus';
  r := r || 'valid sign-up makes profile: ' || n || ' | ';

  -- 2. Signed-out visitor
  execute 'set local role anon';
  begin
    select count(*) into n from public.profiles;  r := r || 'signed-out: profiles READABLE | ';
  exception when insufficient_privilege then      r := r || 'signed-out: read denied | ';
  end;
  begin
    update public.profiles set country = 'FR' where id = victim; r := r || 'signed-out: update ALLOWED | ';
  exception when insufficient_privilege then      r := r || 'signed-out: update denied | ';
  end;
  execute 'reset role';

  -- 3. A different signed-in player
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.profiles where id = victim;  r := r || 'other player: sees victim rows ' || n || ' | ';
  update public.profiles set country = 'FR' where id = victim; get diagnostics n = row_count; r := r || 'other player: changed ' || n || ' | ';
  begin
    delete from public.profiles where id = victim;  r := r || 'other player: delete ALLOWED | ';
  exception when insufficient_privilege then        r := r || 'other player: delete denied | ';
  end;

  -- 4. The player themself
  perform set_config('request.jwt.claims', json_build_object('sub', victim, 'role', 'authenticated')::text, true);
  for t in select * from (values
    ('age group',     'update public.profiles set age_group = ''13_17'' where id = $1'),
    ('username',      'update public.profiles set username = ''someone_else'' where id = $1'),
    ('terms date',    'update public.profiles set terms_accepted_at = now() - interval ''1 year'' where id = $1'),
    ('terms version', 'update public.profiles set terms_version = ''fake'' where id = $1')
  ) as v(name, sql) loop
    begin
      execute t.sql using victim;  r := r || 'own ' || t.name || ' change ALLOWED | ';
    exception when insufficient_privilege then r := r || 'own ' || t.name || ' change denied | ';
    end;
  end loop;
  begin
    perform count(*) from public.login_attempts;  r := r || 'login_attempts READABLE | ';
  exception when insufficient_privilege then      r := r || 'login_attempts denied | ';
  end;
  begin
    perform public.get_login_email('anyone');     r := r || 'email lookup ALLOWED | ';
  exception when insufficient_privilege then      r := r || 'email lookup denied | ';
  end;
  update public.profiles set country = 'GB' where id = victim; get diagnostics n = row_count;
  r := r || 'own country change: ' || n || ' | ';

  -- 5. Members page: players can't claim a wallet, change the counts or call the server's helpers.
  for t in select * from (values
    ('add a wallet',        'insert into public.wallets (address, user_id) values (''0x'' || repeat(''a'', 40), $1)'),
    ('take a wallet',       'update public.wallets set user_id = $1'),
    ('read counts',         'select $1, count(*) from public.impz_holdings'),
    ('change counts',       'update public.impz_holdings set total = 999 where $1 is not null'),
    ('read refresh times',  'select $1, count(*) from public.impz_sync'),
    ('start a refresh',     'select $1, public.claim_impz_sync()'),
    ('save counts',         'select $1, public.save_impz_holdings(''[]'')'),
    ('list members',        'select $1, public.list_members(1, 0)')
  ) as v(name, sql) loop
    begin
      execute t.sql using victim;  r := r || t.name || ' ALLOWED | ';
    exception when insufficient_privilege then r := r || t.name || ' denied | ';
    end;
  end loop;
  execute 'reset role';
  if public.list_members(100, 0)::text ~ '@|0x[0-9a-f]{40}|13_17|18_plus' then
    r := r || 'member list: private details READABLE';
  else
    r := r || 'member list: public details only';
  end if;

  raise exception 'TEST RESULT (all changes cancelled): %', r;
end $$;
