-- Wallet linking: one proven wallet per account, stored on the profile.
-- Players prove ownership by signing a free message; the "wallet" server function checks it.
-- The website can read a player's own address, but only the server can ever write it.

-- The address and when it was proven. Both filled or both empty. ------------------
alter table public.profiles
  add column wallet_address     text unique  -- one account per wallet
    check (wallet_address ~ '^0x[0-9a-f]{40}$' and wallet_address <> '0x0000000000000000000000000000000000000000'),
  add column wallet_verified_at timestamptz,
  add constraint profiles_wallet_both check ((wallet_address is null) = (wallet_verified_at is null));

-- The column-by-column update grant (country, news_opt_in) already keeps these out of reach.
-- Second lock: refuse wallet changes from the website roles even if a grant is ever widened.
create function public.protect_wallet_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (tg_op = 'INSERT' and (new.wallet_address is not null or new.wallet_verified_at is not null)
          or tg_op = 'UPDATE' and (new.wallet_address is distinct from old.wallet_address
                                   or new.wallet_verified_at is distinct from old.wallet_verified_at)) then
    raise exception 'Wallets can only be changed by the server.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_wallet
  before insert or update on public.profiles
  for each row execute function public.protect_wallet_columns();


-- Move proven wallets from the old "wallets" table (Members page), then remove it. --
do $$
begin
  if exists (select 1 from public.wallets group by user_id having count(*) > 1) then
    raise exception 'A player has more than one wallet in public.wallets: decide which to keep first.';
  end if;
  update public.profiles p
     set wallet_address = w.address, wallet_verified_at = w.verified_at
    from public.wallets w
   where w.user_id = p.id;
end $$;
drop table public.wallets;


-- Server-only tables: the website can neither read nor change them. ---------------

-- Open link requests: the exact message to sign, with a one-time code. One per player.
create table public.wallet_requests (
  id         uuid primary key,
  user_id    uuid not null unique references public.profiles (id) on delete cascade,
  session_id uuid not null,                     -- the login session that asked
  address    text not null check (address ~ '^0x[0-9a-f]{40}$'),
  origin     text not null check (length(origin) <= 200),
  chain_id   int not null check (chain_id = 4663), -- Robinhood Chain
  message    text not null check (length(message) <= 2000),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.wallet_requests enable row level security;
revoke all on public.wallet_requests from anon, authenticated;

-- Every call to the wallet function, recorded before it is checked, to limit attempts.
create table public.wallet_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid,
  ip_hash    text,                              -- keyed hash, not the address itself
  created_at timestamptz not null default now()
);
create index wallet_attempts_user_idx on public.wallet_attempts (user_id, created_at);
create index wallet_attempts_ip_idx on public.wallet_attempts (ip_hash, created_at);
alter table public.wallet_attempts enable row level security;
revoke all on public.wallet_attempts from anon, authenticated;

-- Simple security log: who linked or disconnected a wallet, and when.
create table public.wallet_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  action     text not null check (action in ('linked', 'disconnected')),
  created_at timestamptz not null default now()
);
create index wallet_log_user_idx on public.wallet_log (user_id);
alter table public.wallet_log enable row level security;
revoke all on public.wallet_log from anon, authenticated;


-- Server-only helpers. -------------------------------------------------------------

-- Link a proven wallet in one step. Answers 'linked', 'has_wallet' or 'taken' (by another account).
create function public.link_wallet(p_user uuid, p_address text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
     set wallet_address = p_address, wallet_verified_at = now()
   where id = p_user and wallet_address is null;
  if not found then
    return 'has_wallet';
  end if;
  insert into public.wallet_log (user_id, action) values (p_user, 'linked');
  return 'linked';
exception when unique_violation then
  return 'taken';
end;
$$;

-- Disconnect a player's own wallet. True if there was one.
create function public.unlink_wallet(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
     set wallet_address = null, wallet_verified_at = null
   where id = p_user and wallet_address is not null;
  if not found then
    return false;
  end if;
  insert into public.wallet_log (user_id, action) values (p_user, 'disconnected');
  return true;
end;
$$;

-- Clear finished requests and old attempts.
create function public.clean_wallet_tables()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.wallet_requests where expires_at < now() - interval '1 hour';
  delete from public.wallet_attempts where created_at < now() - interval '1 day';
$$;


-- Members page: read wallets from profiles; show only a shortened address, 18 and over. --
create or replace function public.list_members(p_limit int, p_offset int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with sync as (select synced_at from public.impz_sync),
  members as (
    select p.username,
           case when p.age_group = '18_plus' then p.country end as country, -- never shown for 13 to 17s
           case when p.age_group = '18_plus' and p.wallet_address is not null
                then '0x' || substr(p.wallet_address, 3, 4) || '…' || right(p.wallet_address, 5) end as address,
           p.created_at::date as joined,
           -- Counts only once a wallet is linked and a copy of the blockchain exists.
           case when p.wallet_address is not null and (select synced_at from sync) is not null
                then coalesce(h.total, 0) end as total,
           case when p.wallet_address is not null and (select synced_at from sync) is not null
                then coalesce(h.t1, 0) end as t1,
           case when p.wallet_address is not null and (select synced_at from sync) is not null
                then coalesce(h.t2, 0) end as t2,
           case when p.wallet_address is not null and (select synced_at from sync) is not null
                then coalesce(h.t3, 0) end as t3,
           p.created_at, p.id
    from public.profiles p
    join auth.users u on u.id = p.id and u.email_confirmed_at is not null -- real, confirmed accounts only
    left join public.impz_holdings h on h.address = p.wallet_address
  ),
  ranked as (
    select username, country, address, joined, total, t1, t2, t3,
           row_number() over (order by total desc nulls last, created_at, id) as place
    from members
  )
  select jsonb_build_object(
    'count', (select count(*) from ranked),
    'synced_at', (select synced_at from sync),
    'members', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.place)
      from ranked r
      where r.place > greatest(p_offset, 0)
        and r.place <= greatest(p_offset, 0) + least(greatest(p_limit, 1), 100)
    ), '[]'::jsonb)
  );
$$;


-- Lock every new function to the server only. ------------------------------------
revoke execute on function public.protect_wallet_columns() from public, anon, authenticated;
revoke execute on function public.link_wallet(uuid, text) from public, anon, authenticated;
revoke execute on function public.unlink_wallet(uuid) from public, anon, authenticated;
revoke execute on function public.clean_wallet_tables() from public, anon, authenticated;
revoke execute on function public.list_members(int, int) from public, anon, authenticated;
grant execute on function public.link_wallet(uuid, text) to service_role;
grant execute on function public.unlink_wallet(uuid) to service_role;
grant execute on function public.clean_wallet_tables() to service_role;
grant execute on function public.list_members(int, int) to service_role;
