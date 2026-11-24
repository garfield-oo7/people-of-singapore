#!/usr/bin/env bash
# Proves the migration gate fails when it should. Each case adds one temporary file to the tree (or edits a
# deployed migration), runs scripts/check-migrations.mjs, expects exit 1, and puts the tree back.
# Exits non-zero if any case passes the gate.
#
# Usage: scripts/check-migrations/negatives.sh
set -u
cd "$(git rev-parse --show-toplevel)"

NEW=supabase/migrations/29991231000000_negative_case.sql
ASSERT=scripts/check-migrations/assert/zz_negative_case.mjs
DEPLOYED=supabase/migrations/20261017120000_chat_digest_once.sql
EARLY=supabase/migrations/20261001000000_negative_case.sql
# the same version as the newest migration in the tree, under another name
TWIN=supabase/migrations/$(ls supabase/migrations | tail -1 | cut -c1-14)_negative_case.sql
bad=0

expect_failure() {
  local out code
  out=$(node scripts/check-migrations.mjs 2>&1)
  code=$?
  echo "== $1: exit $code"
  printf '%s\n' "$out" | grep -E '^  - ' | head -2
  [ "$code" -eq 1 ] || bad=1
  rm -f "$NEW" "$ASSERT" "$EARLY" "$TWIN"
  git checkout -q -- "$DEPLOYED"
}

echo "create tabel oops (id int);" > "$NEW"
expect_failure "syntax error in a new migration"

echo "alter table public.invites add constraint invites_have_owner check (owner is not null);" > "$NEW"
expect_failure "passes fresh, fails on seeded rows (a founder code has no owner)"

echo "grant update (status) on public.profiles to authenticated;" > "$NEW"
expect_failure "members may approve themselves"

printf '%s\n' 'drop policy "members hear their own topic" on realtime.messages;' \
  'create policy anyone on realtime.messages for select to authenticated using (true);' > "$NEW"
expect_failure "realtime topic policy opened"

echo 'create or replace function public.notify_user(p_user uuid, p_event text, p_payload jsonb) returns void language sql as $$ select $$;' > "$NEW"
expect_failure "broadcasts silently dropped"

printf '%s\n' 'drop policy "members hear their own topic" on realtime.messages;' \
  "create policy \"members hear their own topic\" on realtime.messages for select to authenticated using (realtime.topic() = 'user:' || auth.uid()::text and private);" > "$NEW"
expect_failure "topic policy that also requires private (Realtime's join probe row isn't private)"

echo 'create or replace function public.notify_user(p_user uuid, p_event text, p_payload jsonb) returns void language plpgsql security definer set search_path = public as $$ begin perform realtime.send(p_payload, p_event, '"'"'user:'"'"' || p_user::text, false); end $$;' > "$NEW"
expect_failure "broadcasts sent public"

echo "export default async (t) => t.eq(1 + 1, 3, 'a deliberately failing assertion');" > "$ASSERT"
expect_failure "a failing assertion"

echo "export default async (t) => { await t.rpc('anon', 'no_such_function'); };" > "$ASSERT"
expect_failure "an assertion that throws"

echo "-- edited" >> "$DEPLOYED"
expect_failure "a deployed migration edited in place"

echo "select 1;" > "$EARLY"
expect_failure "a new migration older than the newest deployed one"

echo "select 1;" > "$TWIN"
expect_failure "two migrations share a version"

[ "$bad" -eq 0 ] && echo "negatives: every case failed the gate" || echo "negatives: a case passed the gate"
exit "$bad"
