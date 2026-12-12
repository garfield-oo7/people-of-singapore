-- Public avatar colours travel with the profile. The optional reflection
-- belongs to the separate, owner-only settings row and never to the directory.
alter table public.profiles add column look jsonb
  check (look is null or (jsonb_typeof(look) = 'object' and octet_length(look::text) <= 512));
grant update (look) on public.profiles to authenticated;
alter table public.member_settings add column philosophy text
  check (char_length(philosophy) <= 160);
