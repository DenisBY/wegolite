---
phase: 26-repopulation-and-milestone-acceptance
plan: 15
subsystem: testing
status: complete
tags: [acceptance, traffic, repopulation, frozen-harness, QUAL-12, AI-13, IN-05]

requires:
  - phase: 26-01
    provides: "tests/acceptance/thresholds-traffic.ts (seeds, horizon, idle window, R1 to R8, run floors) and the frozen-harness guard with TRAFFIC_HARNESS_FILES"
  - phase: 26-12
    provides: "repopulation in a repop=1 session and the twin's repop option"
provides:
  - "tests/acceptance/traffic-run.ts: the traffic runner (sampling, one judge per rule, floors, readings, two runs per seed for R8)"
  - "tests/acceptance/traffic.traffic.ts: 20 seed cases and the run floors case (21)"
  - "vitest.acceptance-traffic.config.ts and npm run test:acceptance:traffic"
  - "A guard pin kind for one npm script's line of package.json; four new pins in TRAFFIC_HARNESS_FILES"
  - "The first full traffic run: 21 of 21 at d6af0666"
affects: [26-17, 26-18]

actuals:
  tokens: 14972
  tasks: 2
  commits: 3
plan_head_before: c668b7d671bf081bcccebb2e496b847d2fd0cb04
plan_head_after: 6e43b967

tech-stack:
  added: []
  patterns:
    - "An acceptance runner judges plain per-step samples, so a planted fault in a copy of one proves each rule can fail"

key-files:
  created:
    - tests/acceptance/traffic-run.ts
    - tests/acceptance/traffic-run.test.ts
    - tests/acceptance/traffic.traffic.ts
    - vitest.acceptance-traffic.config.ts
  modified:
    - package.json
    - tests/guards/frozen-harness.test.ts
    - .planning/todos/pending/2026-11-16-phase-14-review-followups.md

key-decisions:
  - "The player rests at the populated soak's far point (placePlayerNear before the first step), the placement that keeps it out of every ship's reach; a targeted, hit or lost player fails the seed as 'player', apart from R1 to R8"
  - "The think floor judges a priority ship by its steps outside its launch pause (the R4 exemption), decided before the first run; the run shows the choice changed nothing (0 unjudged ships without a think in all 20 seeds)"
  - "R5 counts consecutive steps that are idle and have a target or a leader at the same time; a leader is the live escort mother, the main station for its group, or the live leader of the group record"
  - "R7 counts the room itself (live entities plus queued traffic and patrol entries, before the step) and adds each created group's size from planForGate in gate order, independent of hasRoomFor"
  - "The npm script is pinned by its package.json line, extracted exactly once (a missing or doubled entry throws)"

requirements-completed: []

coverage:
  - id: D1
    description: "Every rule (R1 to R8) and the run's player condition fail on a planted fault in a copy of a real sampled step; the exact window boundaries hold (R5 21,600 passes, 21,601 fails; R6 256 passes, 257 fails; R7 at the limit passes, one over fails)"
    requirement: AI-13
    verification:
      - kind: unit
        ref: "tests/acceptance/traffic-run.test.ts#TrafficObserver"
        status: pass
    human_judgment: false
  - id: D2
    description: "The runner, spec, config and npm script are pinned before the first run; a one-character change of each is seen"
    requirement: QUAL-12
    verification:
      - kind: unit
        ref: "tests/guards/frozen-harness.test.ts#frozen harness pins (security item 5, D-02)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The traffic acceptance scenario runs 20 seeds against the committed thresholds and meets the run floors"
    requirement: QUAL-12
    verification:
      - kind: integration
        ref: "tests/acceptance/traffic.traffic.ts (npm run test:acceptance:traffic, remote, d6af0666)"
        status: pass
    human_judgment: false
  - id: D4
    description: "No priority ship faults, falls asleep or idles with a target or leader past the window in ordinary traffic (IN-05)"
    requirement: AI-13
    verification:
      - kind: integration
        ref: "tests/acceptance/traffic.traffic.ts R1, R4, R5 tallies (all 0)"
        status: pass
    human_judgment: false

duration: 106min
completed: 2026-12-11
---

# Phase 26 Plan 15: The traffic acceptance scenario Summary

**The traffic acceptance run exists, was pinned before its first run, and passed 21 of 21 on the remote machine: 20 seeds of full traffic with every rule at 0 and all five run floors met.**

## Task commits

| Task | Commit | What |
| --- | --- | --- |
| 1 RED | `2f6f4eb2` | planted-fault cases, runner with judgement stubbed, config (not pinned, no run) |
| 1 GREEN | `d6af0666` | runner, spec, npm script, guard pins (the freeze); then the tracer run |
| 2 | `6e43b967` | the todo's status note (IN-02, IN-05, boundary test) |

## The run

`wegolite-remote-run.sh run --rm test npm run test:acceptance:traffic` at `d6af0666`: exit 0, **21 passed of 21**, 1,953 s (32.6 min; seeds 33 s to 157 s, two runs each). The tracer before it (`-t "seed g0-s219 epoch 1$"`, same snapshot): exit 0, 1 passed and 20 skipped, 99.5 s.

Every rule's tally is 0 in every seed: R1 to R8 and the player condition. The R8 final hashes of each seed's two runs matched.

| Seed | Witchpoint arrivals | Station traffic launches | Planet launches | Kills | Fewest thinks | Peak live | Longest idle (steps) | Launch-pause ship-steps | Judged ships | Final hash | s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| g0-s219 e1 | 0 | 3 | 5 | 1 | 6 | 91 | 191 | 1127 | 88 | b3bcccda | 100 |
| g0-s219 e2 | 0 | 0 | 0 | 0 | 6 | 105 | 192 | 0 | 105 | cae21c54 | 120 |
| g0-s219 e3 | 1 | 1 | 4 | 0 | 2 | 84 | 186 | 601 | 85 | 133b10ef | 87 |
| g0-s219 e4 | 0 | 1 | 6 | 0 | 2 | 65 | 191 | 401 | 65 | 458d7169 | 66 |
| g0-s219 e5 | 3 | 0 | 6 | 0 | 6 | 118 | 192 | 0 | 105 | 951078c7 | 124 |
| g0-s219 e6 | 0 | 6 | 0 | 1 | 3 | 117 | 189 | 2852 | 110 | 80b74081 | 137 |
| g0-s219 e7 | 3 | 0 | 5 | 0 | 2 | 95 | 189 | 0 | 91 | 097a5ce5 | 103 |
| g0-s219 e8 | 1 | 0 | 0 | 3 | 6 | 89 | 2820 | 0 | 89 | 407f4dff | 104 |
| g0-s219 e9 | 0 | 0 | 7 | 0 | 2 | 97 | 181 | 0 | 97 | c7c767ce | 105 |
| g0-s219 e10 | 0 | 0 | 0 | 0 | 6 | 123 | 1858 | 0 | 115 | 26abce6f | 157 |
| g0-s18 e1 | 0 | 3 | 3 | 0 | 2 | 31 | 192 | 1078 | 34 | aead4658 | 33 |
| g0-s18 e2 | 0 | 2 | 0 | 3 | 3 | 72 | 190 | 726 | 70 | 5f3de0ed | 85 |
| g0-s18 e3 | 0 | 2 | 0 | 0 | 6 | 70 | 192 | 752 | 70 | 95398046 | 79 |
| g0-s18 e4 | 1 | 7 | 0 | 3 | 2 | 63 | 192 | 2853 | 68 | 55d1bbff | 75 |
| g0-s18 e5 | 1 | 2 | 0 | 0 | 2 | 79 | 192 | 752 | 80 | 504fd9a5 | 108 |
| g0-s18 e6 | 1 | 0 | 3 | 0 | 5 | 74 | 192 | 0 | 74 | 0adeb995 | 85 |
| g0-s18 e7 | 0 | 1 | 0 | 0 | 2 | 68 | 192 | 401 | 69 | 6d7a756a | 86 |
| g0-s18 e8 | 1 | 0 | 2 | 3 | 3 | 81 | 190 | 0 | 84 | d93af3be | 100 |
| g0-s18 e9 | 0 | 6 | 0 | 3 | 3 | 95 | 1201 | 2555 | 92 | b4bc9487 | 112 |
| g0-s18 e10 | 0 | 1 | 0 | 0 | 4 | 76 | 1201 | 462 | 75 | 776026fc | 88 |

Arrivals and launches count ships. "Longest idle" counts the longest streak of R5's kind (idle with a target or leader); the window is 21,600, and the longest seen is 2,820 (23.5 s). No ship used the landing exemption of R4 in any seed.

**Floors (TRAFFIC-TOTALS):** witchpoint arrivals 12, station traffic launches 35, planet launches 41, ships destroyed 17, fewest thinks of a judged priority ship 2. All meet their minimum of 1.

**Trees that thought (reading):** every seed had `pirate`, `police-station-patrol` (the one initial patrol) and `trader`. Onisqu added `escort`, `hunter`, `pirate-fighter`, `pirate-freighter-local` and `-outbound`, `pirate-interceptor-local`, `trader-courier` and `trader-smuggler`. Teanrebi added `police` (13 to 46 ships a seed), `hunter`, `pirate-freighter-away` and `pirate-interceptor-away`. Per-seed counts are in the `TRAFFIC-SEED` lines of the run log.

**Patrol replacement (reading):** none. No station patrol ship was launched in any seed: the initial patrol survived 300 s each time. Plan 26-11's scenario covers the replacement.

**Run time against A7:** about 47 s a run was expected; the remote took 33 s to 157 s per seed (two runs plus sampling), 32.6 min in all, inside the expected 30 to 40 min.

## Deviations from Plan

**1. RED before the pins.** Task 1 is `tdd="true"`, so the runner (with `violate` stubbed out), the planted-fault test file and the config were committed first (`2f6f4eb2`), unpinned. The spec, the npm script and every pin came in `d6af0666`, which changed the runner to its judging form. No run of any kind happened between the two commits; the first remote run was at `d6af0666`. The guard's "in the commit that creates them" is read as "pinned before the first run".

**2. [Rule 1] Station traffic launch floor missed same-step releases.** Found while exercising the runner, before the freeze: a traffic group queued and released in the same step left the queue empty before and after, so a key-set comparison counted no launch. The floor now counts a new launching ship as traffic when the queued traffic count (before, plus this step's station admissions) went down. A unit case covers both forms. Fixed in `d6af0666`.

**3. Pre-freeze probe of the runner on a non-acceptance seed.** To avoid freezing a runner bug, the runner ran once locally on Lave (`g0-s7`, epoch 3, full 36,000-step horizon, scratch file under `/tmp`, not the npm script): no violations, 87 s. No acceptance seed was run before the freeze.

**4. Assertions as joined strings.** Vitest's `tap-flat` reporter writes multi-line array diffs that break TAP, which the RED-evidence check rejects. The planted-fault cases therefore compare the failed rule ids as one comma-joined string (`toBe("R1")`).

**5. Requirements not marked.** `requirements.ready-ids` reports QUAL-12 and AI-13 as blocked (other plans of the phase still cover them), so REQUIREMENTS.md was not changed. The plan delivers its share of both.

## Interpretations recorded before the first run

- **The player's placement.** The thresholds say "parked as the populated soak parks it ... and never targeted". The soak's reading runs put the player at rest at `FAR_POINT` before the first step (the listener run parks near a pirate and is targeted), so the runner uses the reading-run placement.
- **Think floor.** The runner judges a priority ship that lived at least 120 steps outside its launch pause. The literal reading (120 steps of life) would also judge a ship launched in the last seconds that has not reached its launch end. The run's `unjudgedWithoutThink` reading is 0 in every seed, so both readings give the same verdict.
- **R5.** Idle, with a target or leader at the same time, for consecutive steps; a busy step resets the count.

## TDD Gate Compliance

- RED: `2f6f4eb2`. Evidence `.gsd/tdd-evidence/26-15/task1-red.json` (ignored), command `docker compose run --rm -T test npx vitest run tests/acceptance/traffic-run.test.ts --reporter=tap-flat`, exit 1, 21 of 42 cases failed on their assertions, target `TrafficObserver > should fail R1 on an AI fault at think` (expected `R1`, got the empty string). `gsd_run check tdd-red-evidence`: `RED_EVIDENCE_OK` (`target_test_failed`).
- GREEN: `d6af0666`, 42 of 42 (the launch-floor case covers the same-step release).
- Tracer gate: end-of-phase mode, automated verify. The tracer's verify was run after the GREEN commit: local guard and runner tests and typecheck green, remote tracer green. Then expansion continued.

## Verification

| Command | Result |
| --- | --- |
| local `vitest run tests/guards/frozen-harness.test.ts tests/acceptance/traffic-run.test.ts` at the GREEN content | exit 0, 78 passed |
| local `vitest list --no-static-parse --config vitest.acceptance-traffic.config.ts` (collection only) | 21 cases; `-t "seed g0-s219 epoch 1$"` selects exactly one |
| local `typecheck` | exit 0 |
| local `lint` (full: eslint and prettier) | exit 0 |
| remote tracer `npm run test:acceptance:traffic -- -t "seed g0-s219 epoch 1$"` at `d6af0666` | exit 0, 1 passed, 20 skipped, 99.5 s |
| remote `npm run test:acceptance:traffic` at `d6af0666` | exit 0, 21 passed, 1,953 s |
| local `vitest run tests/guards/frozen-harness.test.ts` after Task 2 | exit 0, 36 passed |

Acceptance greps: `rg -c "test:acceptance:traffic" package.json` = 1; `rg -c "traffic-run|traffic.traffic" tests/guards/frozen-harness.test.ts` = 2; `rg -c "acceptance-traffic" tests/guards/frozen-harness.test.ts` = 2; `tests/acceptance/traffic-run.test.ts` exists; `rg -c "IN-05"` on the todo = 3.

No `src/` change, so the frozen 20-seed and collisions runs were not rerun. No frozen file was edited.

## Pins (SHA-256 at d6af0666)

| Text | SHA-256 |
| --- | --- |
| tests/acceptance/traffic-run.ts | 0eb304d6f0a828545eb903a00391299009b9f6ee6cc30cd28463cf9f638f299b |
| tests/acceptance/traffic.traffic.ts | 90ea7711b04a9731811555e1c16820cf63ef2118ce82c00362ecc500935757af |
| vitest.acceptance-traffic.config.ts | 9a6c85141017e63cab20b15d671aa05fb4813ed93730fde6e3c743ea3b8a9796 |
| package.json#test:acceptance:traffic | 985490e5cd7304c40d14a36b608c74e6af18875c24372213e2767cd66b3c7ebe |

From the first run on, these change only with the owner's `Detector-change-approved-by-owner` trailer.

## Known Stubs

None.

## Threat Flags

None: tests only.

## Self-Check: PASSED

All four created files and the SUMMARY exist; commits 2f6f4eb2, d6af0666, 6e43b967 and a6ac11cc are ancestors of HEAD.
