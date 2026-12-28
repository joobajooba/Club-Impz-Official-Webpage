-- Members page: show each member's profile picture (their chosen Impling), 18 and over only,
-- and take down pictures of Impz that have left the player's wallet whenever the page refreshes
-- its copy of the blockchain (at most every 5 minutes).

-- Same as before, plus "picture".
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
           -- The chosen Impling, 18 and over only: its number would lead to the full wallet address.
           case when p.age_group = '18_plus' then p.avatar_imp end as picture,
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
    select username, picture, country, address, joined, total, t1, t2, t3,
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

-- p_owners[n] is the current owner of Impling #n (null if it has none), read from the blockchain
-- by the "members" function. Clears every picture whose Impling the player's wallet no longer holds.
create function public.clear_sold_pictures(p_owners text[])
returns int
language sql
security definer
set search_path = ''
as $$
  with cleared as (
    update public.profiles
       set avatar_imp = null
     where avatar_imp is not null
       and array_length(p_owners, 1) = 2222  -- a partial list clears nothing
       and p_owners[avatar_imp] is distinct from wallet_address
    returning 1
  )
  select count(*)::int from cleared;
$$;

-- Server only. -----------------------------------------------------------------
revoke execute on function public.list_members(int, int) from public, anon, authenticated;
revoke execute on function public.clear_sold_pictures(text[]) from public, anon, authenticated;
grant execute on function public.list_members(int, int) to service_role;
grant execute on function public.clear_sold_pictures(text[]) to service_role;
