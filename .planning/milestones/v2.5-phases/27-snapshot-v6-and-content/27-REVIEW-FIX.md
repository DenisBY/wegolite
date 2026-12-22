---
phase: 27-snapshot-v6-and-content
fixed_at: 2026-12-14T06:30:00Z
review_path: .planning/phases/27-snapshot-v6-and-content/27-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 5
skipped: 0
deferred: 1
status: all_fixed
---

# Phase 27: Code Review Fix Report

**Source review:** `.planning/phases/27-snapshot-v6-and-content/27-REVIEW.md`
**Scope:** all six findings (WR-01, WR-02, IN-01 to IN-04), edited and committed on `main` in the main checkout (no worktree).

| Finding | Outcome | Commit | Note |
|---|---|---|---|
| WR-01 | fixed | `cd2abb15` | `isCrewRecord` and `isMalformedCrew` check each seed index as an own property, so a sparse seed is malformed at spawn, repaired to null (or stripped from a pod) by the sanitiser and refused by the parser; tests in `crew`, `spawn-refusal`, `sanitize` and `snapshot-codec` (all five new cases fail without the fix). |
| WR-02 | fixed | `c7d0a9e1` | `requireFiniteEntity` checks the nine crew numbers of the entity and of each scooped pod (`requireFiniteCrew`); a test asserts reason `non-finite` at capture (fails without the fix). |
| IN-01 | deferred (Phase 30) | `6e423938` | Todo `2026-12-14-player-heat-fuel-persistence.md` plus `tests/guards/player-heat-fuel-persistence-tripwire.test.ts`: fails once a `src/` file outside the declaring, sanitising and hashing modules writes either player field, naming the todo. |
| IN-02 | fixed | `9f151186` | Doc only: the `?test=1` equipment hook doc says it also grants the escape pod and the heat shield, which F3 does not sell yet and the repair door hides; the two outfitting docs say six of the eight single-instance keys are sold by F3. |
| IN-03 | fixed (partly) | `59666503` | `parseCrew` uses `SEED_BYTES` exported from `crew.ts`. `copyCrewSnapshot` stays: `copyCrew` returns a `CrewRecord` with a readonly seed tuple, which does not assign to `CrewSnapshot`'s mutable seed without a cast. |
| IN-04 | fixed | `58eba68f` | Comment only: the texture-owner dedupe can reorder the references of the shared `oolite_cobra3_*` textures, which nothing reads beyond the first entry, so the build output is unchanged. |

No hash, golden, twin hash or pinned literal moved (D-02).

## Verification

- Local (main checkout, Docker): targeted Vitest files for each fix, `tests/sim/world/` in full (89 files, 4047 passed), `typecheck` and `lint` green.
- Remote test machine, at the committed HEAD `6e423938` (synced by `wegolite-remote-run.sh`):
  - `docker compose run --rm test`: exit 0, 532 files passed (1 skipped), 17533 tests passed (175 skipped), 586 s.
  - `docker compose run --rm verify`: exit 0 (lint, typecheck, content drift, unit tests, build, e2e smoke 33 passed), 833 s.

---

_Fixer: Claude (gsd-code-fixer)_
