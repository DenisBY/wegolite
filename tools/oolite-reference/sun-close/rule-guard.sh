#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (c) 2026 Wegolite contributors
#
# rule-guard.sh <base>: fail unless every change to the Phase 28 comparison
# rule (reading.ts), its fixture or this script since <base> is an orchestrator-applied,
# recorded rule change (28-01-PLAN.md, executor brief).
set -euo pipefail
fail() { printf 'rule-guard: %s\n' "$*" >&2; exit 1; }
top=$(git rev-parse --show-toplevel) || fail "not inside a git work tree"
cd "$top"
files=(tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json tools/oolite-reference/sun-close/rule-guard.sh)
summary=.planning/phases/28-close-range-sun/28-01-SUMMARY.md
base=${1:-}
[ -n "$base" ] || fail "usage: rule-guard.sh <base commit>"
git rev-parse --verify --quiet "$base^{commit}" >/dev/null || fail "base '$base' is not a commit"
git merge-base --is-ancestor "$base" HEAD || fail "base $base is not an ancestor of HEAD"
if git rev-parse --verify --quiet refs/heads/main >/dev/null; then
  git merge-base --is-ancestor refs/heads/main HEAD || fail "main is not an ancestor of HEAD: merge or rebase onto main first"
fi
text=$(git show "HEAD:$summary") || fail "$summary is not committed at HEAD"
sec=$(printf '%s\n' "$text" | awk '/^## Rule changes[[:space:]]*$/{f=1;next} /^## /{f=0} f')
commits=$(git log --no-merges --full-history --topo-order --format=%H "$base"..HEAD -- "${files[@]}")
last=$base
for h in $commits; do
  printf '%s\n' "$sec" | grep -qwF -- "$h" || fail "commit $h changes the rule, the fixture or this guard and is not listed under '## Rule changes'"
  git log -1 --format=%s "$h" | grep -qE '^fix\(28-01\): ' || fail "commit $h is listed but its subject is not 'fix(28-01): ...'"
  if [ "$last" = "$base" ]; then last=$h; fi
done
merges=$(git rev-list --merges "$base"..HEAD)
for m in $merges; do
  own=$(git show --cc --format= "$m" -- "${files[@]}")
  [ -z "$own" ] || fail "merge commit $m changes the rule, the fixture or this guard itself"
done
git diff --quiet "$last" HEAD -- "${files[@]}" || fail "the rule, the fixture or this guard at HEAD differs from $last, the newest recorded state"
