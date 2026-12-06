---
phase: quick-261206-ft3
plan: 01
subsystem: sim/npc
status: complete
tags: [npc, landing, fidelity, divergence, soak]
requires: []
provides:
  - "behaviourLandOnPlanet backs in only while the nose points away from the planet's centre (FIDELITY E-273)"
  - "land.test.ts: nose-at-the-planet lander case with the real NPC flight table; noseDown() helper"
  - "soak landing-wake rule: cancelled-wake landers exempt per step, judged at run end (uncapped reading)"
affects:
  - tests/measure/soak.measure.ts
tech-stack:
  added: []
  patterns: ["sanctioned header-only commit before a measurement rule change"]
key-files:
  created: []
  modified:
    - tests/sim/npc/land.test.ts
    - src/sim/npc/behaviours/land.ts
    - CHANGELOG.md
    - FIDELITY.md
    - .planning/PROJECT.md
    - tests/measure/soak.measure.ts
    - docs/PERFORMANCE.md
    - .planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-18-SUMMARY.md
    - .planning/todos/completed/2026-12-06-landing-ship-nosed-at-planet-backs-away.md
decisions:
  - "Sign check before the backward push: dot(forward, planet - position) < 0 (owner decision 2026-12-06, FIDELITY E-273)"
  - "Soak wake check: a ship in LAND_ON_PLANET with a cancelled wake is exempt per step and must retire as landed or be killed by the run's end (test-decision consensus 3:0, option A; no time bound, deepseek dissenting)"
metrics:
  duration: "about 3 h 15 min (most of it remote runs: suite 9 min, acceptance 2 min, two soaks of about 32 min each; local scratch replays about 25 min)"
  completed: 2026-12-06
estimate:
  tokens: 80000
  tasks: 3
actuals:
  tokens: 25000
  tasks: 3
  commits: 8
plan_head_before: 666f0f56db0aca5ef237633c56bcb937a78dd6f6
plan_head_after: e09e82af
---

# Quick 261206-ft3 Plan 01: Fix the landing nose-down quirk Summary

A landing NPC now backs into the planet only when three things hold: Oolite's squared retreat
confidence passes, the ship has stopped, and its nose points away from the planet's centre. A ship
that stops with its nose at the planet keeps turning and then lands. The change is red-then-green in a
unit test and is recorded as FIDELITY E-273. The populated soak's wake check has a consensus-approved
exemption for ships whose landing cancelled their wake. The remote suite, the 20-seed acceptance run
and the soak all pass.

## Commits

| Commit | What |
| ------ | ---- |
| `37bda4e3` | test: nose-at-the-planet lander case (red) |
| `1a2e17ee` | fix: nose-away sign check in `behaviourLandOnPlanet`, CHANGELOG Fixed |
| `f566e0f0` | docs: FIDELITY E-273 divergence, PROJECT.md landing row amended |
| `7103fc2b` | docs: first (incomplete) SUMMARY, superseded by this file |
| `2b8f5956` | test: soak header only, the landing-wake rule as the second sanctioned edit |
| `e66e87e7` | test: soak landing-wake exemption, uncapped reading and end-of-run rule |
| `b8143e51` | docs: PROJECT.md Key Decisions row "Soak wake check and landing ships (quick task 261206-ft3)" |
| `e09e82af` | docs: PERFORMANCE.md and 23.1-18-SUMMARY notes, todo closed |

## Red and green evidence

- RED (`/tmp/261206-ft3/red.log`, unfixed `land.ts`, exit=1): the new case
  "should turn a ship stopped with its nose at the planet and land it, not back it away (FIDELITY E-273)"
  failed at `tests/sim/npc/land.test.ts:155:25` (`expect(lander.dead).toBe(true)`) with
  `AssertionError: expected false to be true`. Tests: 1 failed, 10 passed.
- GREEN (`/tmp/261206-ft3/green.log`, exit=0): `land.test.ts`, `steering.property.test.ts`,
  `oracle-coverage.test.ts` and `departures.scenario.test.ts` gave 4 files and 88 tests passed. Lint and
  typecheck were clean, and `tests/contract/fidelity.test.ts` passed (23 passed, 1 skipped).

## Remote results

- Full suite at `f566e0f0` (`/tmp/261206-ft3/remote-suite.log`): `exit=0`. 441 files passed and 1 skipped;
  14268 tests passed and 87 skipped. Nothing was re-pinned: no twin hash or golden moved.
- 20-seed acceptance at `f566e0f0` (`/tmp/261206-ft3/remote-acceptance.log`): `exit=0`, 21/21.
- Populated soak, first run at `f566e0f0` (`/tmp/261206-ft3/remote-soak.log`): `exit=1`. Only the
  pending-wake assertion failed, which led to the consensus vote below.
- Populated soak, rerun at `b8143e51` (`/tmp/261206-ft3/remote-soak2.log`): `exit=0`, 3/3 passed, and every
  run's `asleep` list is `[]`.
  - Verdict lines: `SOAK-SUMMARY reading 1: ticks 432000, peak 149 live, stepSim mean 1.403 ms p99
    2.122 ms (budget 8.3), destroyed 13 {"2":1,"3":0,"4":4,"5":0,"1a":6,"1b":2}, hash 3163e322`.
    Reading 2 is the same with hash `3163e322`, and the listener's hash is `1116c8c4`.
    `SOAK-FLOOD no flood: at most 1 messages within 540 ticks`.
  - Exemption reading (identical in all three runs): 6 exempted ships, all `landed`.

    | Ship | Exempted ticks | Count |
    | ---- | -------------- | ----- |
    | 203 mamba | 218824-220090 | 1267 |
    | 206 mamba | 223138-223796 | 659 |
    | 193 cobramk1 | 231057-231861 | 805 |
    | 195 cobramk1 | 233819-234811 | 993 |
    | 212 mamba | 285031-285980 | 950 |
    | 213 cobramk1 | 288015-289191 | 1177 |

  - Against 23.1-18: classes 1-3 are clean, class 4 is the 4 D-28 station kills with `d28OutsideShape` 0,
    and class 5 is 0. Faults, drops, repairs, non-finite values and unaccounted ships are all 0. Retire
    reasons per reading run are jumped 3, docked 39 and landed 12 (23.1-18 had 36 docked and 4 landed,
    because the fix changes the run's course after tick 218824).
- The 20-seed acceptance run was not repeated after the soak commits. Those commits touch only
  `tests/measure/soak.measure.ts`, which no suite or acceptance run loads.

## Scratch check: the new rule against the pre-fix tree

Both runs used reading run 1 cut at tick 236000 with the end rule applied. The scratch file
`/tmp/261206-ft3/scratch2/soakrule.measure.ts` was mounted, and for the pre-fix run the parent `land.ts`
(`/tmp/261206-ft3/prefix/land.ts`, from `666f0f56`) was mounted over the source file.
- Pre-fix (`/tmp/261206-ft3/scratch-rule-prefix.log`, exit=1): `"end: 203 (mamba) still live in
  LAND_ON_PLANET after its exempted ticks 218824-236001"` (17178 ticks). 193 and 195 landed.
- Fixed (`/tmp/261206-ft3/scratch-rule-fixed.log`): 4 exempted ships (203, 206, 193, 195), all landed, and
  the wake check passed. The only failure was the shortened run's expected
  `ticksFlown === SOAK_STEPS` assertion.

## Deviations from Plan

**1. [Test decision, consensus] The soak's wake check gained a landing-wake exemption.**
- **Found during:** Task 3. The first remote soak exited 1: every pirate-tree lander was "asleep" while
  it landed, because `behaviourLandOnPlanet` (`src/sim/ai/priority/behaviours-pirate.ts:124-128`,
  `responses.ts:637-638`) cancels the wake, as Oolite's `oolite-priorityai.js:3388-3395` does. A capped
  scratch replay showed that 203 now lands (retired `landed` after 1267 ticks).
- **Vote:** test-decision consensus 3:0 for option A (deepseek-v4.1-flash, nemotron-3-ultra#high,
  step-5-preview#max; answers in `/tmp/261206-ft3/consensus/`).
- **Rule:** exempt the ship per step only while it is in `LAND_ON_PLANET` with `wakeTick` 0 and
  `nextThinkTick` `MAX_AI_TICK`. Record every exempted ship uncapped and report it as a reading. At the end
  of the run, each must have a `landed` retire or a kill; one still live is a violation. The exception is a
  landing still in progress when the listener run ended early at a `playerDestroyed` (step-5's refinement).
- **Dissent:** no time bound, by 2:1. Deepseek dissented for a bound of about 1900 ticks, to avoid a false
  positive for a lander that starts in a run's final seconds. That case did not fire: the last exempted
  landing ended at tick 289191 of 432000.
- **Commits:** `2b8f5956` (header only, the second sanctioned edit, evidence in its message), `e66e87e7`
  (code), `b8143e51` (PROJECT.md row).

**2. [Rule 3 - Blocking] Skill gate.** The hook required Read-tool reads of the main checkout's skill
paths. I had first read the worktree copies with `cat`, so I re-read them. No code impact.

## Deleted files

- `.planning/todos/pending/2026-12-06-landing-ship-nosed-at-planet-backs-away.md` was moved with `git mv`
  to `.planning/todos/completed/` and given a Resolution section.

## Known Stubs

None.

## Threat Flags

None. The change is deterministic sim logic plus a measurement outside every gate.

## Self-Check: PASSED

- Commits `37bda4e3`, `1a2e17ee`, `f566e0f0`, `2b8f5956`, `e66e87e7`, `b8143e51` and `e09e82af` are
  ancestors of HEAD.
- `land.ts` has `nosePointsAway`; `land.test.ts` has `noseDown` and `realNpcFlightTable`.
- FIDELITY E-273 has `9581-9582`, `2026-12-06` and `land.ts:132`.
- The todo is in `completed/` (not in `pending/`) with one `## Resolution`.
- `docs/PERFORMANCE.md` and the 23.1-18 SUMMARY each mention `261206-ft3`.
