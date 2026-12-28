-- Wallets are for players aged 18 and over (J00BA, 2026-12-28).
-- Under-18s keep their account; they just can't have a wallet on it. The "wallet" server function
-- refuses them first, link_wallet refuses them here, and the table's own rule is the last lock.

-- See who this affects BEFORE running it (the wallet and Imp picture of each one is removed for good):
--   select count(*) from public.profiles where age_group <> '18_plus' and wallet_address is not null;

-- Disconnect any under-18 wallets linked under the old rule, and take their pictures down. --
with old_links as (
  update public.profiles
     set wallet_address = null, wallet_verified_at = null, avatar_imp = null
   where age_group <> '18_plus' and wallet_address is not null
  returning id
)
insert into public.wallet_log (user_id, action) select id, 'disconnected' from old_links;

delete from public.wallet_requests r using public.profiles p
 where p.id = r.user_id and p.age_group <> '18_plus';

alter table public.profiles
  add constraint profiles_wallet_18_plus check (wallet_address is null or age_group = '18_plus');

-- Same as before, plus the answer 'under_18'.
create or replace function public.link_wallet(p_user uuid, p_address text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = p_user and age_group = '18_plus') then
    return 'under_18';
  end if;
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

-- Server only. -----------------------------------------------------------------
revoke execute on function public.link_wallet(uuid, text) from public, anon, authenticated;
grant execute on function public.link_wallet(uuid, text) to service_role;
