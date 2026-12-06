---
phase: quick-261206-ft3
plan: 01
subsystem: sim/npc
status: incomplete
incomplete_reason: "Task 3 stop condition: the remote populated soak exited 1 because its wake check lists ships. The fix works (pirate Mamba 203 now lands, retired as landed at about tick 220 091), but every pirate-tree lander is flagged for the finite span of its landing, because the pirate behaviourLandOnPlanet cancels the AI wake as Oolite does. Task 3's records and the todo close were not done."
tags: [npc, landing, fidelity, divergence]
requires: []
provides:
  - "behaviourLandOnPlanet backs in only while the nose points away from the planet's centre (FIDELITY E-273)"
  - "land.test.ts: nose-at-the-planet lander case with the real NPC flight table; noseDown() helper"
affects:
  - tests/measure/soak.measure.ts (its wake check; not changed here)
tech-stack:
  added: []
  patterns: []
key-files:
  created: []
  modified:
    - tests/sim/npc/land.test.ts
    - src/sim/npc/behaviours/land.ts
    - CHANGELOG.md
    - FIDELITY.md
    - .planning/PROJECT.md
decisions:
  - "Sign check before the backward push: dot(forward, planet - position) < 0 (owner decision 2026-12-06, FIDELITY E-273)"
metrics:
  duration: "about 95 min (including about 45 min of remote runs and a 10 min local scratch replay)"
  completed: 2026-12-06
estimate:
  tokens: 80000
  tasks: 3
actuals:
  tokens: 17000
  tasks: 2
  commits: 3
plan_head_before: 666f0f56db0aca5ef237633c56bcb937a78dd6f6
plan_head_after: f566e0f0
---

# Quick 261206-ft3 Plan 01: Fix the landing nose-down quirk (incomplete)

A landing NPC now backs into the planet only when Oolite's squared retreat confidence passes, the ship
has stopped, and its nose points away from the planet's centre. A ship that stops with its nose at the
planet keeps turning and then lands. The fix is red-then-green in a unit test and recorded as FIDELITY
E-273. The remote suite and the 20-seed acceptance run pass. The populated soak still fails its wake
check, so Task 3 stopped before its records and before closing the todo (see "Stop condition").

## Tasks

| Task | Status | Commit |
| ---- | ------ | ------ |
| 1 RED: nose-at-the-planet lander case | done | `37bda4e3` |
| 1 GREEN: sign check + CHANGELOG | done | `1a2e17ee` |
| 2 FIDELITY E-273 + PROJECT.md amendment | done | `f566e0f0` |
| 3 remote runs, records, todo close | stopped at the soak (stop condition) | none |

## Red and green evidence

- RED (`/tmp/261206-ft3/red.log`, unfixed `land.ts`, exit=1): the new case
  "should turn a ship stopped with its nose at the planet and land it, not back it away (FIDELITY E-273)"
  failed at `tests/sim/npc/land.test.ts:155:25`, `expect(lander.dead).toBe(true)`, with
  `AssertionError: expected false to be true`. Tests: 1 failed, 10 passed (11). The existing tail-first case,
  now really starting nose down via `noseDown()`, passed on the unfixed code, as the planner measured.
- GREEN (`/tmp/261206-ft3/green.log`, exit=0): `land.test.ts`, `steering.property.test.ts`,
  `oracle-coverage.test.ts` and `departures.scenario.test.ts` gave 4 files and 88 tests passed. Lint and
  typecheck were clean.
- `tests/contract/fidelity.test.ts`: 23 passed, 1 skipped. `git diff --numstat -- FIDELITY.md` read `1 1`
  before the Task 2 commit.

## Remote results (snapshot `f566e0f0`)

- Full suite (`/tmp/261206-ft3/remote-suite.log`): `exit=0`. Test Files 441 passed, 1 skipped (442).
  Tests 14268 passed, 87 skipped (522.6 s). No twin hash or golden moved, so nothing was re-pinned.
- 20-seed acceptance (`/tmp/261206-ft3/remote-acceptance.log`): `exit=0`. 1 file, 21 tests passed (97.7 s).
- Populated soak (`/tmp/261206-ft3/remote-soak.log`): `exit=1`. 3 of 3 tests failed, each only at
  `expect(report.asleep).toEqual([])` (`soak.measure.ts:1050`). The list holds 21 entries, the first 20
  `tick 218824..218843: 203 (mamba) next 4294967295 wake 0` and then `...`.

Every other soak pass rule holds and matches the 23.1-18 baselines:

| Run | Final hash | Classes | Retire reasons | Other checks |
| --- | --- | --- | --- | --- |
| reading 1 | 3163e322 | 1a 6, 1b 2, 2 1, 3 0, 4 4, 5 0 | jumped 3, docked 39, landed 12 | faulted 0, dropped 0, repairs 0, nonFinite 0, unaccounted 0, d28OutsideShape 0, bias 0, hits 0, ticks 432 000 |
| reading 2 | 3163e322 (equal) | same | same | same |
| listener | 1116c8c4 | same | jumped 2, docked 39, landed 12 | player alive, comms 1 (floor 1), all faults 0 |

23.1-18 had 36 docked and 4 landed per reading run. The fix changes the trajectory after tick 218 824, so
more ships land.

## Stop condition: what the wake check sees

The soak's asleep list is capped at 20 entries (`KEEP`), so it cannot show whether 203 recovers. A scratch
replay of reading run 1 (`/tmp/261206-ft3/scratch/soak203.measure.ts`, mounted into the container, stopped
at tick 236 000, log `/tmp/261206-ft3/scratch-soak203.log`) recorded each asleep span:

| Ship | Asleep from to | Ticks | Behaviour | Outcome |
| --- | --- | --- | --- | --- |
| 203 mamba | 218 824 to 220 090 | 1 267 | LAND_ON_PLANET | retired `landed` |
| 206 mamba | 223 138 to 223 796 | 659 | LAND_ON_PLANET | gone by the end tick |
| 193 cobramk1 | 231 057 to 231 861 | 805 | LAND_ON_PLANET | gone by the end tick |
| 195 cobramk1 | 233 819 to 234 811 | 993 | LAND_ON_PLANET | gone by the end tick |

The fix works: 203 no longer drifts off. It lands about 10.6 s after it starts. Pirate-tree landers
(`behaviourLandOnPlanet` in `src/sim/ai/priority/behaviours-pirate.ts:124-128`, and the same pair in
`responses.ts:637-638`) set `wakeTick = 0`, as `oolite-priorityai.js:3388-3395` does. The soak's
"every live AI has a pending wake" check therefore flags every such ship for its whole landing, even when
the landing ends in a retire. Before the fix, 203 never left, so it filled all 20 slots and hid any later
lander. The plan assumed the wake check would be clean once 203 landed. That assumption does not hold.

The next step needs a decision on the soak's wake check, which is a header change of a measurement and a
test decision (model consensus):
- (a) Teach the wake check that a ship in LAND_ON_PLANET whose landing cancelled its wake is Oolite's state,
  provided that it later retires as `landed` (or within a bound). The todo named this option for the "keep"
  branch.
- (b) Keep the check strict and accept a recorded known list. This is not recommended: the list now changes
  with the trajectory.

Not done, pending that decision: the `docs/PERFORMANCE.md` line 241 sentence, the 23.1-18-SUMMARY update
note, and moving the todo `2026-12-06-landing-ship-nosed-at-planet-backs-away.md` to completed. Each would
claim a clean wake check.

## Deviations from Plan

- [Rule 3 - Blocking] The skill-gate hook required Read-tool reads of the main checkout's skill paths. I
  had first read the worktree copies with `cat`. I re-read them with Read. No code impact.
- The Task 3 stop condition fired, so Task 3 steps 4-7 were not run (see above). No soak, threshold,
  detector or fixture was changed.

## Deleted files

None. The todo `git mv` was not done, because Task 3 stopped before it.

## Known Stubs

None.

## Self-Check: PASSED

- Commits `37bda4e3`, `1a2e17ee` and `f566e0f0` are ancestors of HEAD.
- `src/sim/npc/behaviours/land.ts` contains `nosePointsAway`. `tests/sim/npc/land.test.ts` contains
  `noseDown` and `realNpcFlightTable`. The FIDELITY E-273 row contains `9581-9582`, `2026-12-06` and
  `land.ts:132`.
