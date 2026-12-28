-- Profile pictures: a player may show one Impling that their linked wallet holds.
-- The "wallet" server function checks ownership on the blockchain; only it can set the picture.
-- The website can read a player's own picture number, but never write it.

-- The Impling's number (1 to 2,222). Only allowed while a wallet is linked. ------
alter table public.profiles
  add column avatar_imp smallint check (avatar_imp between 1 and 2222),
  add constraint profiles_avatar_needs_wallet check (avatar_imp is null or wallet_address is not null);

-- The column-by-column update grant (country, news_opt_in) already keeps it out of reach.
-- Second lock: refuse picture changes from the website roles even if a grant is ever widened.
-- (Sign-up already ignores it: handle_new_user only copies the fields it names.)
create function public.protect_avatar_column()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (tg_op = 'INSERT' and new.avatar_imp is not null
          or tg_op = 'UPDATE' and new.avatar_imp is distinct from old.avatar_imp) then
    raise exception 'Profile pictures can only be changed by the server.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_avatar
  before insert or update on public.profiles
  for each row execute function public.protect_avatar_column();

-- Set or clear a player's picture, only while their profile still has the wallet that was checked.
-- True if it was saved.
create function public.set_avatar(p_user uuid, p_wallet text, p_imp smallint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
     set avatar_imp = p_imp
   where id = p_user and wallet_address = p_wallet;
  return found;
end;
$$;

-- Disconnecting a wallet also takes its picture down (same as before, plus avatar_imp).
create or replace function public.unlink_wallet(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
     set wallet_address = null, wallet_verified_at = null, avatar_imp = null
   where id = p_user and wallet_address is not null;
  if not found then
    return false;
  end if;
  insert into public.wallet_log (user_id, action) values (p_user, 'disconnected');
  return true;
end;
$$;

-- Server only. -----------------------------------------------------------------
revoke execute on function public.protect_avatar_column() from public, anon, authenticated;
revoke execute on function public.set_avatar(uuid, text, smallint) from public, anon, authenticated;
revoke execute on function public.unlink_wallet(uuid) from public, anon, authenticated;
grant execute on function public.set_avatar(uuid, text, smallint) to service_role;
grant execute on function public.unlink_wallet(uuid) to service_role;
