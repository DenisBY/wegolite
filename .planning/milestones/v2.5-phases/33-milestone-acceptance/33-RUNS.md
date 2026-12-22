# Phase 33: ledger of the long runs

Every long run of this phase has a row here, and the row is committed right after the run, whatever the run showed. The rules are in `tests/measure/abandonment-thresholds.ts` (module comment) and were frozen before any of these runs.

## Rehearsal

One session of each type and the measure at full size, on discarded data (2026-12-22, plan 33-06). Looked at for completeness only.

| Run | Exit code | Ended within its timeout | Records and trials | Faults (case, kind) | Removals by the filter | Largest frame step |
|---|---|---|---|---|---|---|
| `rehearsal-a` | 0 | yes | complete, C0 to C4 and C6 | none | present | 0.2500 s (C0); at most 0.2287 s in the other cases |
| `rehearsal-b` | 0 | yes | complete, C5 | none | present | 0.2500 s |
| Wegolite, mode `rehearsal` | 0 | no timeout set | complete, C0 to C6 | none | not printed | fixed step |

All three are discarded: no number of a judged quantity was printed, read or noted.

The measure read a reference of the judged size: `rehearsal-a` three times, `rehearsal-b` ten times, and one void row of each type from a copy without its end line, which the derivation refused as it should.

After the Oolite sessions, an independent check of the instruments (two reviewers, three rounds, the last without a finding) led to corrections in `derive.mjs`, `abandonment-stage.ts` and `abandonment.measure.ts` (33-06-SUMMARY.md, "Task 3"). No probe and no session script changed, so both sessions stand. They and the kept smoke sessions were read again with the corrected `derive.mjs`, and the measure ran again at full size on the final code; the row above is that last run. An earlier complete run on the code between two rounds is superseded.

## Instruments

Frozen on 2026-12-22 at commit `551c380e`, before the first judged Oolite session. They change only by the instrument rule in the module comment of `tests/measure/abandonment-thresholds.ts`.

```text
4e27797a481fa3c2afbab957c4c6cacc485da1d4440ada1d796dc8eaf7cea215  tests/measure/abandonment-stage.ts
7ff71eb85d5fa27c4932f28b8b00d57aca135ce2b3377bb09b72c2ce626b459f  tests/measure/abandonment.measure.ts
ff11aafcde96b094517b66f3b02d83f9f74c466ff22675c84bf682e386381758  tests/measure/abandonment-reference.ts
75d00c78f03cae2ed82e076251420bc406cee958a8143a96882756a3195c180b  tools/oolite-reference/steps/abandonment-staged.steps
37cf9f75b934399310215d4398be436e507521726c1c31f21e28408896887e73  tools/oolite-reference/steps/capsule-journey.steps
943960c9b894371726e715c563058b613adf0b0a73a538bfe147a89705eb2808  /home/opencode/oolite-probes/abandonment-src/type-a/wegolite-abandonment.oxp/Config/script.js
53e075f01f86b1a408fa49efdb40d511e3515c9467b65bd4b1b8ea09c228439b  /home/opencode/oolite-probes/abandonment-src/type-b/wegolite-capsule-journey.oxp/Config/script.js
798120919e33665c4da607f6fc8909ae86fb769c67898e239594b218196e4190  /home/opencode/oolite-probes/abandonment-src/derive.mjs
```

The thresholds file itself is pinned in `tests/guards/frozen-harness.test.ts`. A line that is replaced under the instrument rule stays here with "void since" and the date in front of it, so that the check no longer reads it.

## Oolite sessions

The judged sessions of plan 33-05, each a new start of Oolite. "Hashes" is the check of the eight instruments right before the start. The length is wall-clock time.

| Id | Type | Start (UTC) | Hashes | Tool commit | `tool_tree` | Image | Exit | Length | Largest frame step | Counts |
|---|---|---|---|---|---|---|---|---|---|---|
| `a1` | A | 2026-12-22 01:51 | 8 OK | `fa4a17ff` | clean | `sha256:6429198e1979` | 0 | 350 s | 0.2500 s, at the clamp | valid |
| `a2` | A | 2026-12-22 01:57 | 8 OK | `f3f77c2d` | clean | `sha256:6429198e1979` | 0 | 349 s | 0.2500 s, at the clamp | valid |
| `a3` | A | 2026-12-22 02:03 | 8 OK | `ac827ef8` | clean | `sha256:6429198e1979` | 0 | 349 s | 0.2500 s, at the clamp | valid |
| `b01` | B | 2026-12-22 02:09 | 8 OK | `a61a1b19` | clean | `sha256:6429198e1979` | 0 | 333 s | 0.2500 s, at the clamp | valid |
| `b02` | B | 2026-12-22 02:14 | 8 OK | `e3a7d16d` | clean | `sha256:6429198e1979` | 0 | 333 s | 0.2500 s, at the clamp | valid |
| `b03` | B | 2026-12-22 02:20 | 8 OK | `56781afc` | clean | `sha256:6429198e1979` | 0 | 333 s | 0.2500 s, at the clamp | valid |
| `b04` | B | 2026-12-22 02:26 | 8 OK | `706d80ba` | clean | `sha256:6429198e1979` | 0 | 334 s | 0.2500 s, at the clamp | valid |
| `b05` | B | 2026-12-22 02:31 | 8 OK | `56353a57` | clean | `sha256:6429198e1979` | 0 | 330 s | 0.2500 s, at the clamp | valid |
| `b06` | B | 2026-12-22 02:37 | 8 OK | `eb430f0f` | clean | `sha256:6429198e1979` | 0 | 325 s | 0.2500 s, at the clamp | valid |
| `b07` | B | 2026-12-22 02:42 | 8 OK | `49fcb367` | clean | `sha256:6429198e1979` | 0 | 400 s | 0.2500 s, at the clamp | valid |
| `b08` | B | 2026-12-22 02:49 | 8 OK | `52075fca` | clean | `sha256:6429198e1979` | 0 | 330 s | 0.2500 s, at the clamp | valid |
| `b09` | B | 2026-12-22 02:54 | 8 OK | `97cdf18a` | clean | `sha256:6429198e1979` | 0 | 409 s | 0.2500 s, at the clamp | valid |
| `b10` | B | 2026-12-22 03:01 | 8 OK | `bfe798b8` | clean | `sha256:6429198e1979` | 0 | 335 s | 0.2500 s, at the clamp | valid |

## Wegolite runs

The judged epochs on the remote test machine (plan 33-07, Task 1). The eight hashes were checked before each run and after the second.

| Run | Commit | Start (UTC) | Hashes | Exit | Length | C0 | C1a, C1b | C1c | C2 | C3 | C4 N, W0 | C4 P | C5 | C6 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| judged 1 | `5e29c36b` | 2026-12-22 03:28 | 8 OK | 0 | 82 s | agrees | agrees | agrees | agrees | differs: distance at 30 s for `cobra3-trader` and `python`; the other 22 rows agree | agrees | agrees | agrees | agrees |
| judged 2 | `5e29c36b` | 2026-12-22 03:30 | 8 OK | 0 | 80 s | the same | the same | the same | the same | the same | the same | the same | the same | the same |
| judged 3, after the fix of C3 | `74933ee8` | 2026-12-22 03:59 | 8 OK | 0 | 82 s | the same | the same | the same | the same | agrees: all 24 rows | the same | the same | the same | the same |
| judged 4, after the fix was narrowed | `a81d9e29` | 2026-12-22 06:56 | 8 OK | 0 | 82 s | the same | the same | the same | the same | agrees: all 24 rows | the same | the same | the same | the same |

All 222 output lines of the first two runs are identical. The third, the whole measure on the fixing commit (33-COMPARISON.md, "After the fix"), differs from them only in the twelve distances of C3. The fourth, on the commit that moved the fix from `spawnCapsule` to `abandonShip` (33-REVIEW.md, WR-01), is line for line the third. In all four runs all 18 random tests agree (C0 four, C1a three, C1b three, N three, W0 three, C5 two), so no confirmation sample is due.

## CI runs

Plan 33-08. Before the first push `verify` and `e2e-cross` ran on the remote test machine at `80e48b7c` (2026-12-22): `verify` exit 0 in 957 s (19,702 unit tests, 33 browser tests), `e2e-cross` exit 0 in 98 s (18 passed; its first run in v2.5).

Each push sends one scanned commit by its id to `ci/v2.5-draft`. "Scan" is the result of the secrets scan over exactly the range that the push made public.

| Push | Scanned range | Scan | Run | Start (UTC) | Result | Jobs |
|---|---|---|---|---|---|---|
| 1 | `6814a20d..aa3e6868`: 692 commits, 2,377 blobs, 1,015 paths | no hit | 50973063191 | 2026-12-22 04:33 | red: `combat.spec.ts:640`, a 30 s wait for 30 rendered frames; the other 238 tests passed | checks 40.4 min; shards 1 to 6: 29.1, 27.3, 30.1, 10.1, 16.6, 11.5 min |
| 2 | `aa3e6868..87e1b3b0`: 2 commits, 3 blobs, 8 paths | no hit | 50980185513 | 2026-12-22 05:21 | green, 239 tests passed; shard 1 over the 35 min limit, `autosave.spec.ts:472` (70 %) and `capsule-collapse.spec.ts` (64 %) over 60 % of their timeouts | checks 43.2 min; shards 1 to 6: 37.2, 16.4, 23.2, 9.3, 13.6, 12.9 min |
| 3 | `87e1b3b0..090a658c`: 8 commits, 37 blobs, 42 paths | no hit | 50989898808 | 2026-12-22 06:24 | green, 239 tests passed; no share over 56 %, longest shard 20.9 min | checks 42.3 min; shards 1 to 9: 14.4, 20.9, 15.5, 12.4, 15.7, 4.5, 12.7, 8.8, 9.0 min |
| 4 | `090a658c..5fef093d`: 5 commits, 18 blobs, 32 paths | no hit | 50997784875 | 2026-12-22 07:12 | red: `loot-loop.spec.ts:348`, a 120 s wait for 200 rendered frames; the other 238 tests passed, no share over 60 % | checks 30.6 min; shards 1 to 9: 12.5, 21.4, 18.1, 18.2, 19.9, 5.4, 11.6, 7.5, 9.3 min |
| 5 | `5fef093d..11668ea3`: 8 commits, 12 blobs, 13 paths | no hit | 51008084970 | 2026-12-22 08:13 | green, 239 tests passed; no share over 49 %, longest shard 23.7 min | checks 35.9 min; shards 1 to 9: 20.6, 20.9, 23.7, 19.0, 11.8, 5.2, 14.2, 9.5, 13.1 min |

## Final runs

Plan 33-10, on the remote test machine, from a detached worktree at the frozen commit. The pinned Oolite tree is on the remote as `oolite-7437f22` in the home directory: 1,116 files, tree hash `3db8730e…2632`, equal to the local pin.

Frozen commit: 11668ea3

| Run | Commit | Start (UTC) | Exit | Length | Tests |
|---|---|---|---|---|---|
| `test:oolite-src` | `11668ea3` | 2026-12-22 08:49 | 0 | 31 s | Tests 1629 passed (1629) |
| 20-seed run | `11668ea3` | 2026-12-22 08:50 | 0 | 103 s | Tests 21 passed (21) |
| collisions run | `11668ea3` | 2026-12-22 08:52 | 0 | 106 s | Tests 21 passed (21) |
| `e2e-cross` | `11668ea3` | 2026-12-22 08:54 | 0 | 98 s | 18 passed (1.6m) |
| traffic run | `11668ea3` | 2026-12-22 08:55 | 0 | 2170 s | Tests 21 passed (21) |
| `verify-full` | `11668ea3` | 2026-12-22 09:32 | 0 | 3125 s | Tests 19703 passed , 184 skipped (19887);Tests 348 passed (348);235 passed (37.6m);2 passed (48.7s);2 passed (5.6s) |
| companion ejection run | `11668ea3` | 2026-12-22 10:24 | 1 | 535 s | Tests 1 failed , 6 passed , 4 skipped (11) |

This commit was frozen after its CI run 5 was green. Six of the seven final runs passed; the companion run missed one floor.

**The companion run** gave what the section below expected before it started: exit 1, the floor `placedDocked` (needed 1, got 0) missed and nothing else, final hashes `869269d6` (Dizaoner) and `68b4c193` (Lave), equal in both runs of each world, no fault and no breach. The cause is explained below. It was not repeated, and no rule of it was changed.

**The traffic run:** 0 violations in 20 seeds. `readings.shipsPerTree.shuttle` is 1 in `g0-s18` epochs 4, 8 and 9 and 0 in the other 17 seeds, as in Phase 32.

### Earlier frozen commit 5fef093d (its CI run was red, and the companion run missed a floor)

The outputs are saved as `final-5fef093d-<run>.txt`. The traffic run and `verify-full` did not start.

| Run | Commit | Start (UTC) | Exit | Length | Tests |
|---|---|---|---|---|---|
| `test:oolite-src` | `5fef093d` | 2026-12-22 07:12 | 0 | 32 s | Tests 1629 passed (1629) |
| 20-seed run | `5fef093d` | 2026-12-22 07:13 | 0 | 102 s | Tests 21 passed (21) |
| collisions run | `5fef093d` | 2026-12-22 07:15 | 0 | 107 s | Tests 21 passed (21) |
| `e2e-cross` | `5fef093d` | 2026-12-22 07:16 | 0 | 98 s | 18 passed (1.6m) |
| companion ejection run | `5fef093d` | 2026-12-22 07:18 | 1 | 528 s | Tests 1 failed , 6 passed , 4 skipped (11) |

**CI.** This commit was frozen before its CI run had ended. The run was red on a frame wait too short for a slow runner. `a634221b` gives that wait and one like it more time, which makes a new frozen commit.

**The companion run** missed one floor: capsules placed near a station and docked, needed 1, got 0. Everything else in it held. Cause, measured: since `74933ee8` a launched capsule starts toward the witchpoint, as in Oolite. That moves the path of Lave's capsule 134, the only one that docked in Phase 32, and a passing trader takes it in tow 1,267 m from the station at tick 37,529 (a scoop on contact, as in Oolite, `ShipEntity.m:11035-11042`). A scratch run without that one line docks it at tick 49,462, as in Phase 32. Over twelve epochs of Lave 7 of 16 placed capsules dock with the line and 8 of 16 without it, and only capsule 134 of epoch 1 ends differently. So it is the chance end of one capsule, not a broken journey.

Four models voted alike (Opus, Codex, DeepSeek; SubQ too, but it had read this record): the rules of the run are frozen and stay as they are; the run goes again at the new frozen commit and its result is recorded as it is. **Expected there:** exit 1, the floor `placedDocked` missed and nothing else, final hashes `869269d6` (Dizaoner) and `68b4c193` (Lave). Anything else is a new finding. A better floor is the todo `2026-12-22-companion-run-docked-floor`.
