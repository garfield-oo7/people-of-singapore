#!/usr/bin/env bash
# Proves the gate stops when the local and remote `singapore` merge-bases have diverged, rather than pick one
# and miss a migration only the other has. Works in a throwaway clone (refs here are never touched):
#   local singapore   = HEAD + a docs-only commit
#   origin/singapore  = HEAD + a commit that adds a migration
#   the checkout      = a merge of both
# Expects exit 1 naming both merge-bases, and exit 0 once --base names one.
#
# Usage: scripts/check-migrations/diverged-base.sh
set -u
# Setup must not fall through: every later step moves refs, and it has to be the throwaway clone's refs it moves.
die() { echo "diverged-base: setup failed: $*" >&2; exit 2; }
root=$(git rev-parse --show-toplevel) || die "not in a git checkout"
work=$(mktemp -d "${XDG_CACHE_HOME:-$HOME/.cache}/check-migrations-diverged.XXXXXX") || die "mktemp"
[ -n "$work" ] && [ -d "$work" ] || die "no work directory"
trap '[ -n "${KEEP:-}" ] || rm -rf "$work"' EXIT
git clone -q --shared --no-checkout "$root" "$work/repo" || die "git clone"
cd "$work/repo" || die "cd into the clone"
[ "$(git rev-parse --show-toplevel)" = "$(cd "$work/repo" && pwd -P)" ] || die "not inside the throwaway clone"
git checkout -q --detach "$(git -C "$root" rev-parse HEAD)"
ln -s "$root/node_modules" node_modules
g() { git -c user.name=check -c user.email=check@example.invalid "$@"; }

start=$(git rev-parse HEAD)
echo "docs only" > diverged-note.md && g add diverged-note.md && g commit -q -m "local: docs only"
local_tip=$(git rev-parse HEAD)
git checkout -q --detach "$start"
echo "select 1;" > supabase/migrations/29991231000001_remote_only.sql
g add supabase/migrations && g commit -q -m "remote: a migration"
remote_tip=$(git rev-parse HEAD)
g merge -q --no-edit "$local_tip"
git update-ref refs/heads/singapore "$local_tip"
git update-ref refs/remotes/origin/singapore "$remote_tip"

# test the gate as it is in the working tree, committed or not
cp "$root/scripts/check-migrations.mjs" scripts/ && cp -r "$root/scripts/check-migrations/." scripts/check-migrations/

out=$(node scripts/check-migrations.mjs 2>&1); code=$?
echo "== default base: exit $code"; printf '%s\n' "$out" | grep -E 'diverged' | head -1
bad=0
[ "$code" -eq 1 ] && printf '%s' "$out" | grep -q "${local_tip:0:7}" && printf '%s' "$out" | grep -q "${remote_tip:0:7}" || bad=1

out=$(node scripts/check-migrations.mjs --base "$remote_tip" 2>&1); code=$?
echo "== --base origin/singapore's tip: exit $code"; printf '%s\n' "$out" | head -1
[ "$code" -eq 0 ] || bad=1

[ "$bad" -eq 0 ] && echo "diverged-base: ok" || echo "diverged-base: FAILED"
exit "$bad"
