-- Stage 1: player accounts.
-- Every rule here is enforced by the database itself, so it also applies to anyone
-- who skips the website and calls Supabase directly.

-- Terms version players must agree to. Keep in step with src/lib/terms.js.
create function public.current_terms_version()
returns text
language sql
immutable
set search_path = ''
as $$ select '2026-12-22-draft' $$;


-- One private row per player. ------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  username          text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  age_group         text not null check (age_group in ('13_17', '18_plus')),  -- under 13 can never be stored
  country           text check (country ~ '^[A-Z]{2}$'),                      -- optional, 2-letter code
  news_opt_in       boolean not null default false,
  terms_version     text not null,
  terms_accepted_at timestamptz not null default now(),                       -- set by the server, not the browser
  created_at        timestamptz not null default now()
);

-- Usernames are unique, ignoring capitals.
create unique index profiles_username_lower_key on public.profiles (lower(username));

alter table public.profiles enable row level security;

-- New tables are open to the website roles by default: close it, then allow only what is needed.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (country, news_opt_in) on public.profiles to authenticated;  -- not age group, terms or username

create policy "Players read only their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Players update only their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);


-- Failed logins, used only by the login server function to slow down guessing. --
create table public.login_attempts (
  id         bigint generated always as identity primary key,
  username   text not null,           -- lower-case username that was tried
  ip_hash    text,                    -- SHA-256 of the IP address, not the address itself
  created_at timestamptz not null default now()
);

create index login_attempts_username_idx on public.login_attempts (username, created_at);
create index login_attempts_ip_idx on public.login_attempts (ip_hash, created_at);

alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;
-- No policies on purpose: only the server function (secret key) can read or write it.


-- Sign-up gatekeeper. ---------------------------------------------------------
-- Runs inside the same database transaction that creates the account. If it raises an
-- error, the whole sign-up is cancelled and nothing is saved, not even the email.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if m ->> 'age_group' is distinct from '13_17' and m ->> 'age_group' is distinct from '18_plus' then
    raise exception 'Players must be 13 or older.' using errcode = 'check_violation';
  end if;

  if m ->> 'terms_accepted' is distinct from 'true'
     or m ->> 'terms_version' is distinct from public.current_terms_version() then
    raise exception 'The current Terms and Privacy Policy must be accepted.' using errcode = 'check_violation';
  end if;

  -- Username format and uniqueness are checked by the table's own rules on insert.
  insert into public.profiles (id, username, age_group, country, news_opt_in, terms_version)
  values (
    new.id,
    m ->> 'username',
    m ->> 'age_group',
    nullif(m ->> 'country', ''),
    coalesce((m ->> 'news_opt_in')::boolean, false),
    m ->> 'terms_version'
  );

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- Small helpers. ----------------------------------------------------------------

-- Sign-up form: is this username free? (Answers only yes or no.)
create function public.is_username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_username ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles where lower(username) = lower(p_username));
$$;

-- Login server function only: the email behind a username. Never callable from the website.
create function public.get_login_email(p_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(p.username) = lower(p_username);
$$;

-- Supabase lets the website roles run new functions by default: lock each one down.
revoke execute on function public.current_terms_version() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.get_login_email(text) from public, anon, authenticated;
grant execute on function public.get_login_email(text) to service_role;
revoke execute on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;
