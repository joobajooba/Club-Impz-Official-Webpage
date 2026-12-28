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
  p1 uuid := gen_random_uuid();  -- made-up players for the wallet checks (section 6)
  p2 uuid := gen_random_uuid();
  addr1 text := '0x' || repeat('b', 40);
  addr2 text := '0x' || repeat('c', 40);
  res text;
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

  -- 5. Members page: players can't change the counts or call the server's helpers.
  for t in select * from (values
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
    r := r || 'member list: public details only | ';
  end if;

  -- 6. Wallets. Made-up players only (p1 is 18+, p2 is 13 to 17 until it has been refused); everything is cancelled at the end.
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (p1, 'dbcheck-p1@example.com', now(), ok || jsonb_build_object('username', 'dbcheck_p1', 'wallet_address', addr1, 'wallet_verified_at', '2020-01-01', 'avatar_imp', 7)),
    (p2, 'dbcheck-p2@example.com', now(), ok || '{"username":"dbcheck_p2","age_group":"13_17"}');
  select count(*) into n from public.profiles where id = p1 and wallet_address is null and wallet_verified_at is null;
  r := r || case when n = 1 then 'wallet slipped into sign-up: ignored | ' else 'wallet slipped into sign-up: SAVED | ' end;
  select count(*) into n from public.profiles where id = p1 and avatar_imp is null;
  r := r || case when n = 1 then 'picture slipped into sign-up: ignored | ' else 'picture slipped into sign-up: SAVED | ' end;

  -- The server's own helpers (run here as the database owner, like the server function).
  res := public.link_wallet(p1, addr1);  r := r || 'server link: ' || res || ' | ';
  res := public.link_wallet(p2, addr2);  r := r || case when res = 'under_18' then 'under-18 wallet refused | ' else 'under-18 wallet SAVED | ' end;
  begin
    update public.profiles set wallet_address = addr2, wallet_verified_at = now() where id = p2;  r := r || 'under-18 wallet written directly SAVED | ';
  exception when check_violation then                                                            r := r || 'under-18 wallet written directly refused | ';
  end;
  update public.profiles set age_group = '18_plus' where id = p2;  -- the rest needs a second player who may link
  res := public.link_wallet(p2, addr1);  r := r || 'same wallet, second account: ' || res || ' | ';
  res := public.link_wallet(p1, addr2);  r := r || 'second wallet, same account: ' || res || ' | ';
  begin
    perform public.link_wallet(p2, '0x' || repeat('0', 40));  r := r || 'zero address SAVED | ';
  exception when check_violation then                         r := r || 'zero address refused | ';
  end;
  begin
    perform public.link_wallet(p2, '0xABC');                  r := r || 'bad address SAVED | ';
  exception when check_violation then                         r := r || 'bad address refused | ';
  end;
  begin
    update public.profiles set wallet_verified_at = null where id = p1;  r := r || 'address without date SAVED | ';
  exception when check_violation then                                    r := r || 'address without date refused | ';
  end;
  res := public.link_wallet(p2, addr2);
  r := r || case when public.list_members(1000, 0)::text like '%"0xbbbb…bbbbb"%' then 'adult short address shown | ' else 'adult short address MISSING | ' end;

  -- As p2, a signed-in player, skipping the website.
  perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.profiles where id = p1;          r := r || 'other players'' addresses visible: ' || n || ' | ';
  select count(*) into n from public.profiles where id = p2 and wallet_address = addr2;  r := r || 'own address readable: ' || n || ' | ';
  for t in select * from (values
    ('write own address',       'update public.profiles set wallet_address = ''0x'' || repeat(''d'', 40) where id = $1'),
    ('clear own address',       'update public.profiles set wallet_address = null, wallet_verified_at = null where id = $1'),
    ('change own verified date','update public.profiles set wallet_verified_at = now() where id = $1'),
    ('read requests',           'select $1, count(*) from public.wallet_requests'),
    ('read attempts',           'select $1, count(*) from public.wallet_attempts'),
    ('read wallet log',         'select $1, count(*) from public.wallet_log'),
    ('write wallet log',        'insert into public.wallet_log (user_id, action) values ($1, ''linked'')'),
    ('add a request',           'insert into public.wallet_requests (id, user_id, session_id, address, origin, chain_id, message, expires_at) values (gen_random_uuid(), $1, gen_random_uuid(), ''0x'' || repeat(''d'', 40), ''x'', 4663, ''x'', now())'),
    ('call link_wallet',        'select public.link_wallet($1, ''0x'' || repeat(''e'', 40))'),
    ('call unlink_wallet on someone else', 'select $1, public.unlink_wallet((select id from public.profiles order by created_at limit 1))'),
    ('call clean_wallet_tables','select $1, public.clean_wallet_tables()')
  ) as v(name, sql) loop
    begin
      execute t.sql using p2;  r := r || t.name || ' ALLOWED | ';
    exception when insufficient_privilege then r := r || t.name || ' denied | ';
    end;
  end loop;
  execute 'reset role';

  -- As a visitor who isn't logged in.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  begin
    perform wallet_address from public.profiles;  r := r || 'visitor reads addresses ALLOWED | ';
  exception when insufficient_privilege then      r := r || 'visitor reads addresses denied | ';
  end;
  begin
    update public.profiles set wallet_address = addr2 where true;  r := r || 'visitor writes address ALLOWED | ';
  exception when insufficient_privilege then                       r := r || 'visitor writes address denied | ';
  end;
  execute 'reset role';

  -- Second lock: even if someone widened the update grant by mistake, the trigger still refuses.
  execute 'grant update (wallet_address, wallet_verified_at) on public.profiles to authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.profiles set wallet_address = '0x' || repeat('d', 40) where id = p2;  r := r || 'trigger lock: write ALLOWED | ';
  exception when insufficient_privilege then                                          r := r || 'trigger lock: write refused | ';
  end;
  execute 'reset role';

  -- 7. Profile pictures. Same made-up players: p1 has addr1, p2 has addr2.
  r := r || 'server sets picture: ' || public.set_avatar(p1, addr1, 7::smallint) || ' | ';
  r := r || case when public.set_avatar(p1, addr2, 8::smallint) then 'picture for a wallet the player no longer has SAVED | '
                 else 'picture for a wallet the player no longer has refused | ' end;
  begin
    perform public.set_avatar(p1, addr1, 0::smallint);     r := r || 'picture 0 SAVED | ';
  exception when check_violation then                      r := r || 'picture 0 refused | ';
  end;
  begin
    perform public.set_avatar(p1, addr1, 2223::smallint);  r := r || 'picture 2223 SAVED | ';
  exception when check_violation then                      r := r || 'picture 2223 refused | ';
  end;
  perform public.set_avatar(p2, addr2, 9::smallint);
  begin
    update public.profiles set wallet_address = null, wallet_verified_at = null where id = p2;  r := r || 'picture without a wallet SAVED | ';
  exception when check_violation then                                                         r := r || 'picture without a wallet refused | ';
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.profiles where id = p2 and avatar_imp = 9;  r := r || 'own picture readable: ' || n || ' | ';
  for t in select * from (values
    ('write own picture',  'update public.profiles set avatar_imp = 1 where id = $1'),
    ('clear own picture',  'update public.profiles set avatar_imp = null where id = $1'),
    ('call set_avatar',    'select public.set_avatar($1, ''0x'' || repeat(''c'', 40), 1::smallint)')
  ) as v(name, sql) loop
    begin
      execute t.sql using p2;  r := r || t.name || ' ALLOWED | ';
    exception when insufficient_privilege then r := r || t.name || ' denied | ';
    end;
  end loop;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  begin
    perform avatar_imp from public.profiles;  r := r || 'visitor reads pictures ALLOWED | ';
  exception when insufficient_privilege then  r := r || 'visitor reads pictures denied | ';
  end;
  execute 'reset role';
  execute 'grant update (avatar_imp) on public.profiles to authenticated'; -- a mistake on purpose: the trigger must still refuse
  perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.profiles set avatar_imp = 1 where id = p2;  r := r || 'trigger lock: picture ALLOWED | ';
  exception when insufficient_privilege then                  r := r || 'trigger lock: picture refused | ';
  end;
  execute 'reset role';

  -- Members page pictures: adults only; sold Impz come down when the page refreshes its blockchain copy.
  perform public.set_avatar(p1, addr1, 7::smallint);   -- p2 still has #9
  r := r || case when public.list_members(1000, 0)::text like '%"picture": 7%' then 'adult picture shown | ' else 'adult picture MISSING | ' end;
  r := r || case when public.clear_sold_pictures(array_fill(null::text, array[100])) = 0
                 then 'partial owner list clears nothing | ' else 'partial owner list cleared pictures: SAVED | ' end;
  perform public.clear_sold_pictures(array_fill(addr1, array[2222]));  -- every Impz held by addr1: p1 keeps #7, p2 (addr2) loses #9
  select count(*) into n from public.profiles where (id = p1 and avatar_imp = 7) or (id = p2 and avatar_imp is null);
  r := r || case when n = 2 then 'sold pictures come down, held ones stay | ' else 'sold picture still SHOWN | ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.clear_sold_pictures(array[]::text[]);  r := r || 'call clear_sold_pictures ALLOWED | ';
  exception when insufficient_privilege then              r := r || 'call clear_sold_pictures denied | ';
  end;
  execute 'reset role';

  -- Disconnect, and the log of both events.
  r := r || 'server disconnect: ' || public.unlink_wallet(p1) || ' | ';
  select count(*) into n from public.profiles where id = p1 and avatar_imp is not null;
  r := r || case when n = 0 then 'disconnect takes the picture down | ' else 'picture after disconnect SHOWN | ' end;
  select string_agg(action, ',' order by id) into res from public.wallet_log where user_id = p1;
  r := r || 'log: ' || coalesce(res, 'EMPTY') || ' | ';

  -- Every new table has Row Level Security; every new helper is server-only with an empty search_path.
  select string_agg(relname, ',') into res from pg_class
   where relnamespace = 'public'::regnamespace and relname in ('wallet_requests', 'wallet_attempts', 'wallet_log') and not relrowsecurity;
  r := r || coalesce('RLS OFF on ' || res, 'RLS on for wallet tables') || ' | ';
  select string_agg(p.proname, ',') into res from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('link_wallet', 'unlink_wallet', 'clean_wallet_tables', 'list_members', 'protect_wallet_columns', 'set_avatar', 'protect_avatar_column', 'clear_sold_pictures')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
          or not coalesce(p.proconfig @> array['search_path=""'], false));
  r := r || coalesce('helpers OPEN or unpinned: ' || res, 'wallet helpers server-only, search_path empty');

  -- The command-line tool shows only about 1,000 characters, so the headline is a count plus any problems.
  -- The full list follows; read it with: ... | grep -o 'ALL:.*'
  select count(*), string_agg(item, ' | ') filter (where item ~ '\m(ALLOWED|SAVED|READABLE|SHOWN|MISSING|OPEN|OFF|EMPTY)\M')
    into n, res
    from unnest(string_to_array(r, ' | ')) as item where item <> '';
  raise exception 'TEST RESULT (all changes cancelled): % checks, problems: % ALL: %', n, coalesce(res, 'none'), r;
end $$;
