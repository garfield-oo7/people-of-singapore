-- People of Singapore — invite codes from the server's strong random source (security audit 2026-11-24, invite-code
-- lead; owner Q8). gen_invite_code drew from random(), whose sequence a session can reproduce with setseed().
-- Codes keep their format (SGP- and 6 of 31 characters) so existing codes, the CHECK and the client are unchanged.
-- The bytes come from gen_random_uuid() (core Postgres, pg_strong_random), skipping the version and variant bytes;
-- a byte of 248 or more is skipped (248 = 8 x 31), so every character is equally likely.
-- Was 20261003193100_access.sql; create or replace keeps its revoked grants. Safe to re-run.

create or replace function public.gen_invite_code() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
  b bytea;
  i int;
  v int;
begin
  loop
    c := 'SGP-';
    while char_length(c) < 10 loop
      b := uuid_send(gen_random_uuid());
      foreach i in array array[0, 1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13, 14, 15] loop
        v := get_byte(b, i);
        if v < 248 and char_length(c) < 10 then
          c := c || substr(alphabet, 1 + v % 31, 1);
        end if;
      end loop;
    end loop;
    exit when not exists (select 1 from public.invites where code = c);
  end loop;
  return c;
end $$;
