---
created: 2026-11-16T12:00:00.000Z
title: Watch the CI e2e timeout margins and shard when the run gets long
area: tests
severity: minor
files:
  - .github/workflows/verify.yml
  - playwright.config.ts
  - compose.yaml
  - tests/e2e/autosave.spec.ts
  - tests/e2e/hyperspace.spec.ts
  - tests/e2e/hud.spec.ts
  - tests/e2e/scene.spec.ts
  - tests/e2e/probe-shape.spec.ts
  - tests/e2e/core-loop.spec.ts
  - tests/e2e/budget.spec.ts
  - tests/e2e/save-load.spec.ts
  - tests/e2e/station-tabs.spec.ts
  - tests/e2e/throttle.spec.ts
  - tests/e2e/settings.spec.ts
  - tests/e2e/station.spec.ts
  - tests/e2e/helpers/probe.ts
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

The GitHub `verify` job (`ubuntu-latest`, 4 vCPU, `verify-full`) ran the release 0.4.0 in 23.9 minutes.
Its Chromium specs run about 2.5 to 3 times slower than on the remote test machine (for example
`hyperspace.spec.ts:194` 252 s against 90 s, `settings.spec.ts:259` 28 s against 11 s), because the
runner has no GPU and WebGL runs on SwiftShader.

Measured on that run (134 specs), the share of each test's own timeout that it used:
the largest are `probe-shape.spec.ts:286` (49% of the 30 s default), `compliance-shipped.spec.ts:111` (46%),
`scene.spec.ts:15` (46%), `autosave.spec.ts:433` (44% of 600 s) and `hyperspace.spec.ts:194` (42% of 600 s).
No test is within 40% of its timeout, so no timeout was changed. The failures seen so far came from
inner waits that depend on simulation timing (`launch.spec.ts:129`, fixed in 55bf6f6), not from the
test timeout.

## Rule

- When a spec uses 60% or more of its timeout on CI, raise the timeout (or fix the wait) in the same change.
- When the CI `verify` job passes 35 to 40 minutes, shard the browser run (`--shard=n/4` in a job matrix, each job
  with its own runner) instead of buying larger runners (paid only; self-hosted runners are unsafe on a public repo).

## Status (2026-11-17, quick task 261117-v1v)

- **Sharding is done.** The CI `verify` job had grown to about 37 min (e2e 30.6 min), inside the 35 to 40 min
  threshold. `.github/workflows/verify.yml` now runs a `checks` job (`docker compose run --rm verify-checks`,
  verify-full without the full Chromium stage) and a four-leg Chromium matrix (`--shard=N/4`, `fail-fast: false`,
  each leg on its own `ubuntu-latest` runner and building its own bundle), behind an aggregate `verify` job.
  The shards split by file (`fullyParallel: false`): at a055a78, 1/4 = 38 tests in 6 files, 2/4 = 33 in 11,
  3/4 = 32 in 9, 4/4 = 34 in 5 (137 in total). Shard 2 holds the three longest tests (`hyperspace.spec.ts:194`,
  `core-loop.spec.ts:265`, the HUD message line), so it is expected to be the slowest.
- **The trigger-matrix failure is explained.** On run 44081312313, `autosave.spec.ts` timed out in the arrival wait
  after the restarted countdown (180 s). The wait is frame-bound: at most 5 fixed steps of 1/120 s per rendered
  frame, so the 15 s countdown needs at least 360 rendered frames, and SwiftShader on CI fell below 2 fps.
- **Raised timeouts** (worst share on runs 44125946218, 44104008208 and 44081312313):
  - the autosave trigger matrix, 75 % of 600 s: per-test 1,200 s, fly-away 240 s to 480 s, arrival 180 s to 360 s
    (a timeout now reports renders, countdown, systemId and the last refusal);
  - `hyperspace.spec.ts:194`, 71 % of 600 s: per-test 1,200 s, fly-away 480 s, commit wait 360 s (the blocked-refusal
    test's countdown wait also 360 s);
  - the HUD message line, 64 % of 330 s: 480 s budget, 450 s wait;
  - `scene.spec.ts:15`, 76 % of 30 s: 60 s;
  - the in-flight probe shape, 79 % of 30 s: 60 s.
- **The watch continues.** After the first sharded CI runs, re-measure each test's share of its timeout per shard
  and apply the Rule above.

## Status (2026-11-20, quick task 261120-ryc)

- **Cause.** Quick tasks 261118-os8 (the 1.5 s pre-roll inside the dock slot) and 261118-spu (the HUD drawn during the
  launch) and Phase 18's cockpit launch view lengthened the full launch. The first launch of a fresh browser profile
  cannot be skipped (`launchSeen` is false in fresh settings, `src/app/session/start-session.ts`), and on CI the
  session is frame-bound (at most 5 fixed steps of 1/120 s per rendered frame on SwiftShader), so the full launch takes
  about 70 s of real time (`launch.spec.ts:72` passed in 1.2 min, 60 % of its old 120 s).
- **The run.** PR #1 CI run 44796363344 failed 17 tests, all at an inner launch wait of 30 s or 60 s, or at the 30 s
  default test timeout around `compliance-shipped.spec.ts:111`'s 120 s wait.
- **The fix.** `FIRST_LAUNCH_WAIT_MS = 180_000` in `tests/e2e/helpers/probe.ts`, plus the budget rule: a test or file
  timeout covering such a wait is its non-launch budget plus one `FIRST_LAUNCH_WAIT_MS` per unskipped launch, written
  as an expression in code. Test-only: no product code, launch sequence, `launchSeen` seeding or assertion changed.
- **Tests changed** (new budgets at scale 1; the shared helpers also serve tests that passed on that run):
  - `scene.spec.ts:15`: wait and budget 30 s + 180 s = 210 s;
  - `context-loss.spec.ts`: `waitForMode` 180 s, file budget 540 s + 180 s = 720 s;
  - `core-loop.spec.ts`: `waitForMode` `scaled(180 s)`, file budget `scaled(1,140 s + 180 s)` = 1,320 s;
  - `docking.spec.ts`: `waitForMode` 180 s; the aligned-pose test gains 90 s + 180 s = 270 s; the bounce and the two
    Shift+C tests 150 s + 180 s = 330 s; the file default of 120 s stays for the non-launching tests;
  - `flight.spec.ts`: `bootToFlight` 180 s, file budget 60 s + 180 s = 240 s;
  - `hud.spec.ts`: `launch()` 180 s; the scanner and the eleven-element tests 60 s + 180 s = 240 s; the message-line
    test 450 s + 180 s = 630 s (its 450 s message wait is unchanged);
  - `launch.spec.ts`: `waitForMode` 180 s (`waitForPreRoll` stays 30 s), file budget 90 s + 180 s = 270 s;
  - `probe-shape.spec.ts:294`: `waitForState` gains an optional timeout, the in-flight call passes 180 s, budget
    30 s + 180 s = 210 s;
  - `settings.spec.ts`: `startAndLaunch` 180 s; budgets 420 s (two launches, two tests), 240 s (two tests), 300 s,
    480 s (two launches) and 360 s;
  - `station.spec.ts:281` and `:823`: in-flight wait 180 s, budget 150 s + 180 s = 330 s each;
  - `compliance-shipped.spec.ts:111`: in-flight wait 180 s, budget 30 s + 180 s = 210 s.
- **Remote result.** The eleven changed specs, Chromium, committed snapshot 03faf01: 54 passed, 0 failed, 5.5 min
  (script elapsed 334 s).
- **The watch continues.** After the next sharded CI run, re-measure each launch-spanning test's share of its new
  budget and apply the Rule above. The specs that passed on run 44796363344 with their own launch waits
  (`station.spec.ts:847`, `save-load.spec.ts:721`, the `SLOW`-constant specs) were left unchanged and are the first to
  check.

## Status (2026-11-21, quick task 261121-bjl)

- **The run.** Main CI run 44812771006 at 20a9942: shard 2 took 16.4 min against about 10 min for the others.
  `hyperspace.spec.ts:196` and `:614` timed out in `waitForMode` (60 s) right after the first launch; 261120-ryc missed
  them because that file passed on run 44796363344. `core-loop.spec.ts:269` timed out in the 180 s arrival wait after
  the 15 s countdown, a frame-bound wait (at most 5 fixed steps of 1/120 s per rendered frame on SwiftShader, so at
  least 360 rendered frames) that `hyperspace.spec.ts` and the autosave trigger matrix already give 360 s.
- **The fix.** Every wait that spans an unskipped launch in real time now uses `FIRST_LAUNCH_WAIT_MS`, with the governing
  budget written as its non-launch part plus one constant per launch. Test-only: no product code, launch sequence, skip
  key, `launchSeen` seeding or assertion changed; no timeout was lowered.
  - `hyperspace.spec.ts`: `waitForMode` 180 s; the chart-target test 1,140 s + 180 s = 1,320 s; the blocked-refusal
    test gains 540 s + 180 s = 720 s; the file-level 600 s stays for the non-launching arrow-key test;
  - `core-loop.spec.ts`: the Diso arrival wait `scaled(360 s)` (was 180 s); file budget `scaled(1,320 s + 180 s)` =
    1,500 s (the non-launch part rises by the same 180 s);
  - `autosave.spec.ts`: `waitForMode` 180 s; the tainted-dock test gains 540 s + 180 s = 720 s; the trigger matrix
    1,140 s + 180 s = 1,320 s; file-level 600 s stays;
  - `budget.spec.ts`: `waitForMode` 180 s; file budget 240 s + 180 s = 420 s (three tests, one launch each);
  - `save-load.spec.ts`: `waitForMode` 180 s; the F2-in-flight and in-flight Load tests gain 300 s + 180 s = 480 s each;
  - `station-tabs.spec.ts` (found by the planner's sweep): `waitForMode` 180 s; the Launch-tab, in-flight chart and
    header-balance tests gain 120 s + 180 s = 300 s each;
  - `throttle.spec.ts`: `waitForMode` 180 s; file budget 540 s + 180 s = 720 s;
  - `settings.spec.ts` (Show FPS toggle) and `station.spec.ts:857`: both launches wait 180 s, because the launch after the
    reload also plays in full (`launchSeen` only enables the skip key); budgets 120 s + 2 x 180 s = 480 s and
    60 s + 2 x 180 s = 420 s.
- **Waits left unchanged, and why.**
  - probe-shape (except the in-flight call 261120-ryc changed), combat, laser-shots, statics, npc-flight, tick-hook and
    traffic `SLOW` = 30 s waits: they boot with `?test=1&clock=manual` and step the launch with `advanceTicks`; the
    in-flight wait only waits for a frame to publish the probe (tick-hook's `?clock=manual&traffic=1` case does not launch);
  - `engine.spec.ts:119` (90 s): ends when the sim launch starts after the 1.5 s pre-roll, not when the launch view ends;
  - `docking.spec.ts:252` (60 s): the 2 s departure wait after `waitForMode` inFlight returned; the relaunch at line 358
    is skipped with the x key;
  - autosave `launchAndAwaitCommit` (90 s), the autosave launching waits, `save-load.spec.ts:398` `waitForCommitted(3)`,
    the `station.spec.ts` save wait and the New-game commit wait: the pre-launch anchor is written on the fixed step that
    ends the 1.5 s pre-roll (quick 261118-os8), before the launch view plays;
  - `hyperspace.spec.ts:375` (60 s): the arrival-save commit wait after the jump, no launch;
  - `save-load.spec.ts:717-721`, `hyperspace-failure.spec.ts:117`, `autosave.spec.ts:661`: Continue or Load straight into
    flight, no launch.
- **Remote result.** The nine changed specs, Chromium, committed snapshot 191639a: 70 passed, 0 failed, 8.1 min (script
  elapsed 491 s). Local lint, typecheck and the full unit suite (269 files) passed before the last spec commit.
- **The watch continues.** After the next sharded CI run, re-measure each launch-spanning test's share of its budget per
  shard and apply the Rule above.

## Status (2026-11-23, Phase 20 plan 20-09)

- **The specs.** `tests/e2e/death-and-reload.spec.ts` (two tests) and `tests/e2e/game-over-guard.spec.ts` (one test),
  the two browser specs of the player-death phase. Both start in flight from a seeded save (`writeRaw`, then Continue),
  so neither plays an unskipped launch and no `FIRST_LAUNCH_WAIT_MS` enters a budget.
- **Budgets** (each an expression in code, the non-launch budget only):
  - death-and-reload, both tests: `4 * SLOW` = 4 x 30 s = 120 s (the first load, the seeded reload with Continue, the
    1,682 manual ticks with the dead page, the exit reload);
  - game-over-guard: `3 * SLOW + DEATH_WAIT_MS + 3 * SLOW` with `DEATH_WAIT_MS` = the twin's 1,682 ticks / 120 per second
    x 1000 ms x 10 (a loop at one tenth of real time) = 140.2 s, so about 320 s.
- **Measured on the remote machine** (Chromium, GPU, snapshots 81307c2 and 11a4064): death-and-reload 5.3 s and 5.1 s
  (6.4 s on the first run), game-over-guard 20.7 s (the real-time run to the death at 14 s of sim time, the 5 km seed
  being the dominant part). Three times those is 19 s (16 % of 120 s) and 62 s (19 % of 320 s), inside the 60 % rule.
- **The watch continues.** After the next sharded CI run, re-measure the three tests per shard. The one to check first
  is game-over-guard: its run to the death is frame-bound on SwiftShader (at most 5 fixed steps of 1/120 s per rendered
  frame), 14 s of sim time against the 140 s wait.

## 2026-11-25: laser-shots timed out on CI (release 0.8.1)

- **What failed.** `tests/e2e/laser-shots.spec.ts:80` (chromium shard 2/4, run 45587489443) hit the default 30 s
  test timeout; it took 22.1 s in the 0.8.0 run (74 % of 30 s). The spec had no `test.setTimeout` of its own, while
  its inner waits are already 30 s each.
- **Fix.** `test.setTimeout(120_000)`: four `SLOW` bounds; the launch is stepped on the manual clock, so no
  `FIRST_LAUNCH_WAIT_MS`. 22.1 s is 18 % of 120 s, inside the 60 % rule.

## Update (2026-12-01, release 0.9.0)

The first CI run after Phases 22.1 to 22.3 (run 46686714324, the HDR output route on SwiftShader) failed two
traffic specs on their timeouts and the rerun failed one again: `docking-traffic.spec.ts:260` ran 3.2 min (once
past 4 min) of 240 s, and `traffic.spec.ts:450` did not reach its 600-frame window within 240 s, against 1.5 and
1.6 min on the remote machine. Both budgets were raised under the 60 % rule (480 s; a 600 s window in a 900 s
test). The CI-to-remote ratio is now about 2 to 4 for traffic-on specs, not 2.5 to 3; re-measure the shard times
on the next green run.

## Status (2026-12-11, Phase 26 plan 26-17)

The rule applied to the two browser specs of Phase 26. Both continue an in-flight save on the manual clock, so no
`FIRST_LAUNCH_WAIT_MS` enters a budget. Measured on the remote machine, three repeats in one wrapper call with two
workers (snapshot 51180641):

- **`milestone-journey.spec.ts`** (plan 26-17), each budget the sum of its named waits plus the flight's bounds:
  - leg A: worst 289.5 s (runs of 289.5, 288.9 and 249.1 s), 36.7 % of the 789 s it had then. It flies 1,006 input
    segments and 5,764 ticks; a segment with its key events and its `advanceTicks` call costs about 0.29 s. At the
    2 to 4 times of GitHub's runners that is 580 to 1,160 s, so the bound per segment was raised from 250 ms to 1 s
    in the same plan: the budget is now 1,544 s (about 19 % on the remote, 37 to 75 % at that ratio);
  - leg B: worst 9.8 s of 325 s (3.0 %); it is 2,459 ticks and 3 segments (now 327 s);
  - inner waits: the worst are the F5 overlay's closing, 2.98 s of 30 s (9.9 %), and the frame wait after a flight,
    1.9 s of 30 s (6.4 %).
- **`repopulation.spec.ts`** (plan 26-12): worst 16.6 s of 300 s (5.5 %), unchanged.
- **The watch continues.** Leg A is the longest single browser test (about 5 minutes on the remote) and is the first to
  check on the next CI run, shard by shard.

## Status (2026-12-22, Phase 33, plan 33-08)

CI runs of milestone v2.5 on the draft pull request 13 (jobs and times: 33-RUNS.md, "CI runs"). The shares below are of
the third run.

- **The runners differ, and the shard decides which one a spec gets.** Against the remote machine a shard's tests took
  1.9 to 4.4 times as long, nearly the same factor for all tests of one shard: 3.4, 3.9, 3.0, 4.0, 4.0, 2.3 on run
  50973063191, 4.4, 2.3, 2.3, 3.4, 3.0, 2.5 on run 50980185513 and 1.9, 4.0, 2.5, 2.0, 2.4, 2.4, 2.8, 3.9, 2.4 on run
  50989898808. So a share of 40 % on a fast runner can be 80 % on a slow one. **Read a share together with its shard's
  factor**, and scale it to 4.4 before calling it safe.
- **Red twice, both on a wait for rendered frames with a fixed limit.** `combat.spec.ts` ("CBT-08 end to end") waited 30 s for 30 rendered frames after a kill, on a runner 3.9
  times slower (run 50973063191). The wait now scales with its frames (4 s each).
  `loot-loop.spec.ts` ("held pods keep their rotated order") waited 120 s for 200 frames (run 50997784875); it has 360 s
  now, and the 30-frame wait of `traffic.spec.ts` scales as in `combat.spec.ts`. The other frame waits are for 12 frames
  or fewer, run on the light docked scene, or have no limit of their own. The shares of whole tests do not show this
  kind of risk: look at the inner waits too.
- **Raised, over 60 % as measured:** docking-traffic 480 to 720 s (354 s measured), the autosave trigger matrix 1,320 to
  1,860 s (918 s), capsule-collapse 1,800 to 2,400 s (1,146 s).
- **Raised, over 60 % when scaled to 4.4:** loot-loop 480 to 780 s, the hyperspace journey 1,320 to 1,920 s, core-loop
  1,500 to 1,900 s, docking's bounce 330 to 450 s, capsule-rescue 600 to 780 s, milestone-journey's segment bound 1 to
  1.5 s (leg A 1,544 to about 2,047 s). combat has 480 s instead of 240 s, for its longer wait.
- **Shards:** four, then six (33-03), now nine: shard 1 of 6 took 37.2 min on a runner 4.4 times slower, over the owner's
  35 min. On such a runner eight shards would leave one at about 40 min and nine none above 34. The longest of nine took
  20.9 min.
- **The checks job** took 40.4, 43.2 and 42.3 min, more than any shard, with a job limit of 60 min. The unit tests with
  coverage are 33 to 36 min of it; sharding them is the next step if the job passes 50 min.

Shares on run 50989898808, tests at 40 % or more of the timeout they had then:

| Test | Shard, factor | Time | Timeout | Share | Timeout now |
|---|---|---|---|---|---|
| `capsule-rescue.spec.ts`, the three capsules | 2/9, 4.0 | 336 s | 600 s | 56 % | 780 s |
| `capsule-collapse.spec.ts` | 2/9, 4.0 | 1,116 s | 2,400 s | 46 % | same |
| `milestone-journey.spec.ts`, leg A | 5/9, 2.4 | 702 s | 1,544 s | 45 % | about 2,047 s |
| `cabin-heat.spec.ts`, the ship near the sun | 2/9, 4.0 | 102 s | 240 s | 42 % | same |
| `compliance-shipped.spec.ts`, the CSP boot | 2/9, 4.0 | 84 s | 210 s | 40 % | same |

- **The watch continues.** The next ones to look at, scaled to 4.4: game-over-guard 59 %, the blocked jump of
  hyperspace, anarchy and docking-traffic 57 %, flight 56 %, jettison 54 %.

**2026-12-22, after the release of 0.11.0.** CI run 51086484186 on `main` failed twice in `save-load.spec.ts`, "F2 is
inert while paused and in flight": the docked screen did not come within the default 5 s after New game. The start is
slow there and does not hang: on the remote test machine, held to two cores, the same shard passed, and this start took
4.0 s, the longest of nine (the others 2.0 to 3.3 s). It runs beside the first scene of `scene.spec.ts`. The wait after New
game and Continue is now `START_WAIT_MS`, 30 s, at 12 places in ten specs (pull request 12). Other `toBeVisible` waits
on `#docked`, after a reload or a docking, keep the 5 s.

**2026-12-25, plan 35-15.** New spec `missile.spec.ts`: its longest test, the 26 pictures, takes about 70 s on the test
machine and 102 s with another browser beside it, 450 s scaled to 4.4, 50 % of its 900 s timeout. `anarchy.spec.ts` has
two more readings and takes about 75 s, 330 s scaled; its timeout went from 480 s to 600 s, a share of 55 %.
