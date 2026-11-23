#!/usr/bin/env bash
# Fails while any Bengaluru identity is left in the code (src shared realtime supabase) that isn't in
# scripts/check-city.allow. The pattern is CUSTOMIZATION.md's grep, case-insensitive (so KORAMANGALA on
# a button counts), plus upstream's unbuilt district names and the Kannada script block, so the Kannada
# sign text waiting for the reskin is tracked line by line.
#
# The allowlist is keyed on file and line text, not line numbers, so edits elsewhere don't break it.
# An entry that no longer matches anything also fails: delete it when the line it covered is gone.
#
# Usage: scripts/check-city.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

allow=scripts/check-city.allow
pattern='Bengaluru|peopleofbengaluru|Koramangala|HSR|Kannada|BLR|Bellandur|Whitefield|Domlur|[\x{0C80}-\x{0CFF}]'

hits=$(git grep --untracked -n -I -i -P "$pattern" -- src shared realtime supabase || true)

# hit:   path:line:text          → key "path | text"
# allow: tag | path | text       → key "path | text"   (# comments and blank lines skipped)
printf '%s\n' "$hits" | awk -v allow="$allow" '
  function trim(s) { sub(/^[ \t]+/, "", s); sub(/[ \t\r]+$/, "", s); return s }
  BEGIN {
    while ((getline line < allow) > 0) {
      if (line ~ /^[ \t]*(#|$)/) continue
      n = index(line, " | "); rest = substr(line, n + 3)
      m = index(rest, " | ")
      if (!n || !m) { print "check-city: bad allowlist line: " line > "/dev/stderr"; bad = 1; continue }
      key = trim(substr(rest, 1, m - 1)) " | " trim(substr(rest, m + 3))
      allowed[key] = 1
    }
  }
  NF {
    path = $0; sub(/:.*/, "", path)
    rest = substr($0, length(path) + 2); lineno = rest; sub(/:.*/, "", lineno)
    text = trim(substr(rest, length(lineno) + 2))
    key = path " | " text
    if (key in allowed) used[key] = 1
    else { print "not allowlisted: " path ":" lineno ": " text; bad = 1 }
  }
  END {
    for (k in allowed) if (!(k in used)) { print "stale allowlist entry (matches nothing): " k; bad = 1 }
    exit bad
  }
' && echo "check-city: clean (every remaining match is allowlisted)"
