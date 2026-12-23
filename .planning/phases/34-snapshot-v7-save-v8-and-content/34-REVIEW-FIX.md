---
phase: 34
fixed_at: 2026-12-23
review_path: .planning/phases/34-snapshot-v7-save-v8-and-content/34-REVIEW.md
iteration: 2
base: eeac927f
last_code_commit: 0d62e345
findings_in_scope: 8
fixed: 8
skipped: 0
status: all_fixed
---

# Phase 34: Code Review Fix Report

**Fixed at:** 2026-12-23
**Source:** `34-REVIEW.md` (WR-01 to WR-07, IN-01). The table "Not fixed" stays unfixed, except the note it asks for.
**Base:** eeac927f. Oolite reference: `/home/opencode/git/oolite` at 7437f22.

Each finding was checked in the source first; none was wrong. "Failed before" means that the new case ran against the old code and failed there.

## Summary

| ID | Verdict | Commit | Proof |
|---|---|---|---|
| WR-01 | fixed | 47c74d4a | `tests/guards/v26-seams-tripwire.test.ts`: 8 new or changed cases for rules (a), (d), (h), (i), (k) and the new rule (l), all failed before; the tree passes |
| WR-02 | fixed | 4d1876fa | `tests/guards/npc-missiles-tripwire.test.ts`: 2 new cases for rules (a) and (g), both failed before; the tree passes |
| WR-03 | fixed | 44e47a55 | `tests/sim/ai/priority-params.test.ts` "an msl at its defaults in the world": 3 of 6 cases failed before |
| WR-04 | fixed | cc788096 | `tests/sim/world/v7-world-records.test.ts`: 5 of 6 explicit parity cases and both property tests, extended with arrays, failed before |
| WR-05 | fixed | 1bb24c82 | `tests/content/ships-missiles.test.ts` "loadMissileHulls on a file with other hulls": 4 of 5 cases failed before |
| WR-06 | fixed | e54c72fa | `tests/content/ships-npc.test.ts` "refuses the launch position Oolite calls illegal": failed before |
| WR-07 | fixed | 9d2dbde1 | the cadence case fails on two broken copies (below); the browser case passes with a rack that is not its own reverse |
| IN-01 | fixed (comments) | ed8d4e00 | none (comments only); the number of lines is the same in both files |
| Note | added | d0e205a0 | none (`34-PHASE35-TABLES.md`, section 1) |

## Findings

### WR-01: the seams guard

**Fix:** the rules read the comment-stripped file as a whole. `tests/guards/source-scan.ts` has three small helpers for it: `matchLines` (a pattern over the whole text, reported per line), `callSites` (a call with its arguments up to the balancing parenthesis, strings skipped) and `bracedProperty` (a shorthand, a destructured name or a quoted key).
- (a) `shipHitByECM` as a whole word. The response name `missile_shipHitByECM` is another word and passes.
- (d) `kind` in quotes, and the value on the next line.
- (h) any nesting in the arguments of `forkSeed`.
- (i) a quoted `"missiles"` or `"ecm"` in the arguments of `next`, `nextU32` or any function whose name ends in `stream`, in every file; and anywhere else under `src/sim/` outside the four world modules, where `"missiles"` is also the field's key. This covers `Extract<PopulationTag, ...>`.
- (k) `exhaust` destructured over several lines, by shorthand and in quotes.
- (l), new: the key `msl` outside the packed state and `src/sim/ai/types.ts`, the home of the rule of WR-03.

Two expectations of existing cases changed: (a) now also reports the handler's key, as the finding asks, and (i) reports the line of the tag, not the line of the call. No exemption was added for a real consumer.

### WR-02: the missiles guard

**Fix:** rule (a) reads a destructuring over several lines, of a parameter and in a `for ... of`; rule (g) reads a shorthand and a quoted key, for `missiles`, `nextMissileTick` and, in the spawn paths, `hasEcm`. The exemptions are unchanged. A bare argument between two commas looks like a shorthand and trips (g) as well; it would hand on a load too.

### WR-03: an `msl` at its defaults

**Fix:** `isParamAtRest` in `src/sim/ai/types.ts` is the one rule. `storeList` of the packed state, `copyAi` of the spawn, `parseParams` of the snapshot and `cleanParams` of the sanitiser ask it. The world modules import the same file as before and do not name the key. The sanitiser sets `changed` and counts no repair.
**Test:** a spawn, a restore from JSON and a sanitised live world with `[0, 0]` (and `[-0, 0]`) have no key and hash like the world without it; `[0, 1]` and `[5, 0]` survive all three.

### WR-04: the E.C.M. blast

**Fix:** `isEcmBlast` refuses an array for the record and its position and reads x, y and z by name. `hasExactKeys` compared the number of the visible keys, so a foreign key could stand in for a hidden one; it now checks each visible key, as the parser does. Its other callers (the station's distress and its launch queue) change only for an object with a hidden key.

### WR-05: the missile hulls

**Fix:** `loadMissileHulls` parses with the hull catalogue schema and requires each key of `MISSILE_IDENTITIES`, and no other. The tests replace the generated file and go through the loader itself.

### WR-06: the launch position

**Fix:** the schema refuses x = 0, y = 0 and z not above 0. The converter still fails first, with its own message. The change stands below every line of the file that FIDELITY.md cites.

### WR-07: two tests that could not fail

**Fix:** the interrupted replay keeps the world that the restore replaced, and the assertion compares the two. It fails when the restore is left out ("expected ... not to be ...") and when the interruption never happens ("expected undefined to be defined"); both broken copies were mounted into the container. The rack of the browser case is hardened, hardened, plain, count 3.

### IN-01: the fuel accumulator

**Fix:** both comments say that Oolite's own value can rest below 0 when an update takes more than the tank holds (`PlayerEntity.m:2775-2780`, `:2802-2812`), and that the bound cuts it to 0.

## Verification

The local checks ran in Docker in the fixer's isolated worktree, the remote ones on the test-machine from the committed snapshot. ed8d4e00 is the last code commit; d0e205a0 adds only the planning note.

| Check | Where | Result |
|---|---|---|
| `typecheck`, `lint` | worktree, on the content of d0e205a0 just before the commits were split | exit 0, exit 0 |
| Full Vitest suite (`run --rm test`) | test-machine, snapshot d0e205a0 | exit 0, 731 s: 20,235 passed, 184 skipped (612 files), then 348 passed (1 file) |
| `save-load`, `budget`, `traffic` specs on the `build:e2e` bundle | test-machine, snapshot d0e205a0 | exit 0, 221 s: 23 passed |
| `sha256sum -c --quiet` of `baseline/goldens.sha256` and `baseline/fixtures.sha256` | worktree, d0e205a0 | exit 0, exit 0 |
| Lines with a hash literal in `tests/**/*.ts` and `src/**/*.ts`, eeac927f against d0e205a0 | worktree | the same |
| `git diff eeac927f..d0e205a0` on `tests/golden`, `tests/acceptance`, `tests/measure`, `FIDELITY.md` | worktree | empty |
| FIDELITY loop of plan 34-12 Task 3 | worktree, d0e205a0 | `cells 67 stale 0` |

`baseline/content-goldens.sha256` does not match for `ships.json` and `ships-npc.json`. These fixes did not touch either file; both already differed from the baseline at eeac927f.

Not run here: `verify`, `verify-full` and the acceptance runs, which plan 34-14 owes at the gate.

## Second round: a narrow review of the fixes

The same five reviewers read `eeac927f..b0067dbc` (Codex as gpt-6.2-sol high). SubQ found nothing; Opus 2 findings, Fable 4, DeepSeek 2, Codex 4. Only Codex rated any as blocking, so the loop closes with this round.

| Finding | Reviewers | Disposition |
|---|---|---|
| The missiles guard misses `records.map(({ maxMissiles }) => ...)` | Opus, Fable, Codex, DeepSeek | fixed, four cases; they fail on the pattern before |
| The bare text `"missiles"` or `"ecm"` counts as a population tag in all of `src/sim/`, the player's rack included | Opus, Fable, Codex | fixed: watched in `src/sim/world/` only |
| No case fails when rule (i) loses one of its callees | Fable | fixed: one case per callee outside the world; it fails with `populationStream` alone |
| The browser rack equals its own sorted form | Fable, noted by Opus | fixed: four pylons, hardened, plain, hardened, hardened |
| `hasExactKeys` accepts an array with hidden keys as a distress call or a queue entry, which it refused before | Codex; Fable noted the array case | fixed: arrays are refused in `hasExactKeys`; the new case fails on the version before |
| The runtime schema accepts a launch position of `[0, 0, 1e-50]`, which float32 rounds to 0 | Codex | not fixed: the build writes float32 numbers only, so no compiled file can hold it |
| `bracedProperty` also reports a bare name between two commas, in an array, a call or a string | DeepSeek | not fixed: no line of the tree trips it, and a variable of a reserved name is worth a look |

Proof at 0d62e345: `tests/guards`, `tests/contract`, `station-law-record`, `v7-world-records` and `sanitize`: 1582 passed, 1 skipped; lint and typecheck exit 0. The full suite and `verify-full` run at the gate (plan 34-14).

---

_Fixed: 2026-12-23_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 2_
