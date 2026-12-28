-- The first real Terms and Privacy Policy. New accounts must agree to this version.
-- Keep in step with src/lib/terms.js: sign-up fails while the two differ.
create or replace function public.current_terms_version()
returns text
language sql
immutable
set search_path = ''
as $$ select '2026-12-28' $$;
