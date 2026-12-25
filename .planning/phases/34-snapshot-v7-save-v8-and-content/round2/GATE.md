# Phase 34 gate record

Plan 34-14 (round 2), with the checks of round 1 (plan 34-07) beside them.

The phase's last code commit is `0d62e345`. Outside `.planning/`, the commits `70970b86` and `21ad9c8e` are identical to it (`git diff --quiet`), so every round-2 row ran on the finished phase's code.

Remote runs went to test-machine through `~/.claude/scripts/wegolite-remote-run.sh`, one at a time; "local" marks a run on dev-host. Commands are `docker compose` arguments unless written otherwise. The duration of a remote run is the wrapper's elapsed time.

## Checks

| name | command | commit | snapshot | duration | exit | result |
|---|---|---|---|---|---|---|
| r1 vitest | `run --rm test` | d208efdd | d208efdd | 697 s | exit 0 | the run of plan 34-06 at `d208efdd`, which 34-07-SUMMARY.md cites instead of a new run: 20079 passed, 184 skipped; second project 348 passed |
| r1 goldens | `sha256sum -c baseline/goldens.sha256` | 36dc0e58 | local | not measured | exit 0 | 21 of 21 verify |
| r1 content-goldens | `sha256sum -c baseline/content-goldens.sha256` | 36dc0e58 | local | not measured | exit 0 | 14 of 14 verify |
| r1 fixtures | `sha256sum -c baseline/fixtures.sha256` | 36dc0e58 | local | not measured | exit 0 | 334 of 334 verify |
| r1 hash-literals | inventory and `comm -23` (baseline/COMMANDS.md) | 36dc0e58 | local | not measured | exit 0 | no baseline line gone; 157 lines, identical |
| r1 acceptance | `run --rm test npm run test:acceptance` | 81c0cd60 | 81c0cd60 | 104 s | exit 0 | 21 passed, equal to the baseline |
| r1 collisions | `run --rm test npm run test:acceptance:collisions` | 81c0cd60 | 81c0cd60 | 108 s | exit 0 | 21 passed, equal to the baseline |
| r1 traffic | `run --rm test npm run test:acceptance:traffic` | 81c0cd60 | 81c0cd60 | 2153 s | exit 0 | 21 passed, equal to the baseline |
| r2 vitest | `run --rm test` | 70970b86 | 70970b86 | 755 s | exit 0 | 612 files passed, 1 skipped; 20237 passed, 184 skipped; second project 348 passed |
| r2 goldens | `sha256sum -c baseline/goldens.sha256` | 70970b86 | local | not measured | exit 0 | 21 of 21 verify (`goldens.check`) |
| r2 content-goldens | `sha256sum -c baseline/content-goldens.sha256` | 70970b86 | local | not measured | exit 1 | expected: 12 verify, `ships.json` and `ships-npc.json` fail and nothing else (`content-goldens.check`) |
| r2 fixtures | `sha256sum -c baseline/fixtures.sha256` | 70970b86 | local | not measured | exit 0 | 334 of 334 verify (`fixtures.check`) |
| r2 hash-literals | inventory and `comm -23` (baseline/COMMANDS.md) | 70970b86 | local | not measured | exit 0 | no baseline line gone; 157 lines, identical |
| r2 re-pin search | `rg -n -i 're-pin' 34-*-SUMMARY.md` | 70970b86 | local | not measured | exit 0 | no recorded re-pin; the one hit (34-03) names the PROJECT.md approval row |
| r2 acceptance | `run --rm test npm run test:acceptance` | 70970b86 | 70970b86 | 107 s | exit 0 | 21 passed, equal to the baseline |
| r2 collisions | `run --rm test npm run test:acceptance:collisions` | 70970b86 | 70970b86 | 112 s | exit 0 | 21 passed, equal to the baseline |
| r2 traffic | `run --rm test npm run test:acceptance:traffic` | 21ad9c8e | 21ad9c8e | 2219 s | exit 0 | 21 passed, equal to the baseline, the 20 final hashes included |
| r2 companion | `run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/ejection-staging.measure.ts tests/measure/ejection-soak.measure.ts` | 21ad9c8e | 21ad9c8e | 525 s | exit 1 | expected: 1 failed, 6 passed, 4 skipped (11); the one miss is `placedDocked` (details below) |
| r2 verify-full | `run --rm verify-full` | 21ad9c8e | 21ad9c8e | 2882 s | exit 0 | lint, typecheck, `assets:check`; 20237 and 348 unit tests; `check:dist`; 236 Chromium, 2 seam and 2 production smoke tests passed, none flaky |
| r2 oolite-src | `run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src` | 21ad9c8e | local | 55 s | exit 0 | 8 files, 1629 passed, against Oolite `7437f22a` (1116 files of `src` and `Resources`) |

## Companion run

The result lines are in `companion.txt`. The test stops at the first failed floor and its file is frozen, so the floors are judged here from the printed line `EJECTION-SOAK floors:` with the limits of `EJECTION_SOAK_FLOORS`.

| Floor | Needed | Got | Verdict |
|---|---|---|---|
| `abandonments` | at least 8 | 9 | met |
| `perClass` "trader mother" | at least 1 | 2 | met |
| `placedDocked` | at least 1 | 0 | missed: the one expected miss |
| `placedLanded` | at least 1 | 1 | met |
| `survivalObserved` | at least 1 | 2 | met |
| `selfDestructObserved` | at least 1 only when `selfDestructFloorApplied` | 6, floor not applied | met |

Final hashes `869269d6` (Dizaoner) and `68b4c193` (Lave), no fault and no breach. These are the values at the end of v2.5 (33-RUNS.md, "Final runs"). The floor itself belongs to the first plan of Phase 38 (D-05, QUAL-19).

## Goldens

- Changed content goldens, the two that the phase's plans name: `tests/golden/content/ships.json` and `tests/golden/content/ships-npc.json`.
- New goldens, not in the baseline lists: `tests/golden/content/ships-missiles.json`, `tests/golden/content/ships-missile-hulls.json` and `tests/golden/save/v7-docked.json`.
- No behaviour golden, recorded fixture or baseline hash literal moved.

## Browser times against the 60 % rule

The times of plans 34-09 and 34-13, and the same cases in this round's `verify-full`.

| Changed or added case | Plan | Time in the plan | Time in r2 verify-full | Timeout | Share of the timeout (plan time) |
|---|---|---|---|---|---|
| `save-load`: format-6 and format-7 saves reported on the title | 34-09 | 3.9 s | 3.1 s | 360 s | 1 % |
| `save-load`: mixed missile rack survives Continue and Save | 34-09 | 2.4 s | 2.2 s | 360 s | 1 % |
| `save-load`: manual Save writes the one committed slot | 34-09 | 12.6 s | 10.1 s | 360 s | 4 % |
| `save-load`: in-session Load after a flight (comment only) | 34-09 | 23.5 s | 18.0 s | 480 s | 5 % |
| `hyperspace`: chart target, countdown, abort, refusal, arrival and reload | 34-09 | 3.4 min | 3.1 min | 1920 s | 11 % |
| `budget`: traffic-off cold start | 34-13 | 26.9 s | 24.7 s | 420 s | 6 % |
| `traffic`: traffic-on cold start | 34-13 | 118.2 s | 1.5 min | 900 s | 13 % |

All are far under 60 %. The review fixes changed the rack of the mixed-rack case after plan 34-09; the r2 time is that of the final case.

## First load

Measured in plan 34-13 at snapshot `f7065680`, before the code review fixes: 9,018,019 bytes with traffic off and 9,051,858 bytes with traffic on, under the unchanged ceiling of 9,437,184 bytes (docs/PERFORMANCE.md). Both cold-start checks, the ceiling and the missile-asset exclusion included, passed again in r2 `verify-full` at `21ad9c8e`; its list output prints no byte count, so the figures were not re-read.

## Standing todos

These stay in `.planning/todos/pending/`: `2026-11-16-phase-14-review-followups`, `2026-11-16-ci-e2e-timeout-margins` and `2026-11-25-missiles-and-ecm`.

## CI on a draft pull request

Owner's answer, given on 2026-12-23 and written here before any push: yes, the v2.6 commits may go to the public branch `ci/v2.6-draft` with a draft pull request into `main`, after a scan of the whole range that finds nothing. `main` on GitHub stays untouched (34-DISCUSSION-LOG.md).

- **Scan:** `origin/main` (`bf06ea64`) to `5dc3b803`: 113 commits, 340 blobs, 264 paths, read whole for key shapes, credential files, private addresses, logins, private mail and new author addresses: no hit. The scanner first found every planted case in a throwaway repository.
- **Push:** `5dc3b803` to `ci/v2.6-draft`, by its id. Outside `.planning/` it is identical to `0d62e345`. Pull request 14 is a draft without a reviewer and stays open for the later phases.
- **`origin/main`:** `bf06ea64` before and after.
- **Run 51460845560 (`verify`), success** in 35.5 minutes:

| Job | Time | Result |
|---|---|---|
| checks (release gate without the Chromium suite) | 2106 s | success; 20237 and 348 unit tests, 2 seam and 2 production smoke tests |
| chromium shard 1/9 | 746 s | success |
| chromium shard 2/9 | 1378 s | success |
| chromium shard 3/9 | 660 s | success |
| chromium shard 4/9 | 806 s | success |
| chromium shard 5/9 | 1108 s | success |
| chromium shard 6/9 | 361 s | success |
| chromium shard 7/9 | 527 s | success |
| chromium shard 8/9 | 304 s | success |
| chromium shard 9/9 | 540 s | success |
| verify (aggregate) | 3 s | success |

The nine shards ran 236 Chromium tests, none failed or flaky. The `audit` workflow passed too (run 51460845126).
