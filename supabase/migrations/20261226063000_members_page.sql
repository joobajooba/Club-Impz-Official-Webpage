-- Members page: linked wallets, how many Impz each wallet holds, and the public member list.
-- The website can read none of these tables directly. Only the "members" server function can,
-- and it hands out public details only: never email, age group or wallet address.

-- Wallets players have proved they own by signing a message. -------------------
-- Rows may only be added by a server function AFTER it has checked the signature.
create table public.wallets (
  address     text primary key check (address ~ '^0x[0-9a-f]{40}$'),  -- lower case; one player per wallet
  user_id     uuid not null references public.profiles (id) on delete cascade,
  verified_at timestamptz not null default now()
);
create index wallets_user_id_idx on public.wallets (user_id);

alter table public.wallets enable row level security;
revoke all on public.wallets from anon, authenticated;
grant select on public.wallets to authenticated;
create policy "Players read only their own wallets"
  on public.wallets for select to authenticated
  using ((select auth.uid()) = user_id);


-- Impz held by each address on the blockchain (a public fact, copied here for speed). --
create table public.impz_holdings (
  address text primary key check (address ~ '^0x[0-9a-f]{40}$'),
  total   int not null check (total > 0),
  t1      int not null,
  t2      int not null,
  t3      int not null
);
alter table public.impz_holdings enable row level security;
revoke all on public.impz_holdings from anon, authenticated;

-- One row: when the copy was last started and last finished.
create table public.impz_sync (
  only_row   boolean primary key default true check (only_row),
  started_at timestamptz,
  synced_at  timestamptz
);
insert into public.impz_sync default values;
alter table public.impz_sync enable row level security;
revoke all on public.impz_sync from anon, authenticated;


-- Server-only helpers. ----------------------------------------------------------

-- True for one caller only when a refresh is due, so a busy page never starts two at once.
-- Due: the copy is over 5 minutes old, and nobody has tried in the last minute.
create function public.claim_impz_sync()
returns boolean
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    update public.impz_sync set started_at = now()
    where (synced_at is null or synced_at < now() - interval '5 minutes')
      and (started_at is null or started_at < now() - interval '1 minute')
    returning 1
  )
  select exists (select 1 from claimed);
$$;

-- Swap in a fresh copy in one step: visitors see the old counts or the new ones, never a mix.
create function public.save_impz_holdings(p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'Refusing to replace the Impz counts with nothing';
  end if;
  delete from public.impz_holdings where true;
  insert into public.impz_holdings (address, total, t1, t2, t3)
    select address, total, t1, t2, t3
    from jsonb_to_recordset(p_rows) as r(address text, total int, t1 int, t2 int, t3 int);
  update public.impz_sync set synced_at = now() where only_row;
end;
$$;

-- One page of the member list, biggest collections first.
-- Impz counts are null when the player has no linked wallet, or before the first copy exists.
create function public.list_members(p_limit int, p_offset int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with sync as (select synced_at from public.impz_sync),
  held as (
    select w.user_id,
           coalesce(sum(h.total), 0) as total, coalesce(sum(h.t1), 0) as t1,
           coalesce(sum(h.t2), 0) as t2,       coalesce(sum(h.t3), 0) as t3
    from public.wallets w
    left join public.impz_holdings h using (address)
    where (select synced_at from sync) is not null
    group by w.user_id
  ),
  members as (
    select p.username,
           case when p.age_group = '18_plus' then p.country end as country, -- never shown for 13 to 17s
           p.created_at::date as joined,
           h.total, h.t1, h.t2, h.t3,
           row_number() over (order by h.total desc nulls last, p.created_at, p.id) as place
    from public.profiles p
    join auth.users u on u.id = p.id and u.email_confirmed_at is not null -- real, confirmed accounts only
    left join held h on h.user_id = p.id
  )
  select jsonb_build_object(
    'count', (select count(*) from members),
    'synced_at', (select synced_at from sync),
    'members', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.place)
      from members m
      where m.place > greatest(p_offset, 0)
        and m.place <= greatest(p_offset, 0) + least(greatest(p_limit, 1), 100)
    ), '[]'::jsonb)
  );
$$;

revoke execute on function public.claim_impz_sync() from public, anon, authenticated;
revoke execute on function public.save_impz_holdings(jsonb) from public, anon, authenticated;
revoke execute on function public.list_members(int, int) from public, anon, authenticated;
grant execute on function public.claim_impz_sync() to service_role;
grant execute on function public.save_impz_holdings(jsonb) to service_role;
grant execute on function public.list_members(int, int) to service_role;
