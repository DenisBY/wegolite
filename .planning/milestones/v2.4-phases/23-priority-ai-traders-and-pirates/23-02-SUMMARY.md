---
phase: 23-priority-ai-traders-and-pirates
plan: 02
subsystem: testing
tags: [oolite-reference, fidelity, wreckage, collision, measurement]

requires:
  - phase: 22.2-station-as-a-collider-for-npc-ships-e-135
    provides: the reference-container bump measurement (bump-3, bump-10) and the probe route
provides:
  - "tests/fixtures/oolite-reference/wreck-lifetime.json: six wreck burn-downs measured in Oolite 1.93.1-255 (numbers only)"
  - "tests/sim/world/wreck-lifetime.oolite.test.ts: wreckHeatDrain replayed at Oolite's frame times, the mean frame time and 1/120 s"
  - "tools/oolite-reference/steps/wreck-lifetime.steps and bump-rotated.steps, with README sections"
  - "E-80 records the measured lifetime; no code change was needed"
  - "the slow-bump jam measured on both sides, with an owner question for Phase 23.1 in the todo"
affects: [23-29 heat-death blast (E-150), 23.1 collision feel, 26 explosion look]

actuals:
  tokens: 9000
  tasks: 3
  commits: 3
plan_head_before: 1c04fdc8c116079c568b71b979e1153609f7edbe
plan_head_after: eaf930b6a8429449e501a9fef304f712c413ee05

tech-stack:
  added: []
  patterns:
    - "A reference probe that cannot make a game object through play builds it with the exact state the engine gives it, and the fixture's source.route says so"

key-files:
  created:
    - tests/fixtures/oolite-reference/wreck-lifetime.json
    - tests/sim/world/wreck-lifetime.oolite.test.ts
    - tools/oolite-reference/steps/wreck-lifetime.steps
    - tools/oolite-reference/steps/bump-rotated.steps
  modified:
    - FIDELITY.md
    - tools/oolite-reference/README.md
    - .planning/todos/pending/2026-11-14-measure-oolite-reference-in-docker.md
    - .planning/todos/pending/2026-11-28-slow-bump-jam-against-rotated-ship.md

key-decisions:
  - "wreckHeatDrain stays as it is: fed Oolite's frame times it matches every measured frame's energy within 0.01 and the dying frame (E-80 amended, no CHANGELOG line)"
  - "The wreck probe builds its wrecks with addWreckageFrom's state, because the container's ~6 FPS closes Oolite's FPS > 8 wreck gate (ShipEntity.m:7939)"
  - "The slow-bump jam is not closed: the worst pose jams in both engines, but differently; the port-or-keep question waits for the owner in Phase 23.1"

patterns-established:
  - "Fixture tests parse measured strings with a zod MeasuredNumber schema and name the FIDELITY row and plan in every failure message"

requirements-completed: [AI-02]

coverage:
  - id: D1
    description: "A wreck's burn-down measured in real Oolite and compared with wreckHeatDrain (E-80)"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/wreck-lifetime.oolite.test.ts"
        status: pass
      - kind: other
        ref: "tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/wreck-lifetime.steps (exit=0, WRECK-DONE)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The slow-bump jam measured in Wegolite (12 rows) and in Oolite (worst pose), with the owner question recorded"
    requirement: AI-02
    verification:
      - kind: other
        ref: "docker compose run --rm -v /tmp/wegolite-23-bump:/scratch test npx tsx /scratch/bump.ts (ROWS 12)"
        status: pass
      - kind: other
        ref: "tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/bump-rotated.steps (exit=0, BUMP-DONE)"
        status: pass
    human_judgment: true
    rationale: "The port-or-keep answer for the jam is the owner's decision (Phase 23.1), by the folded todo's own rule"

duration: 50min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 02: Wreck lifetime and slow-bump jam measured against real Oolite Summary

**Oolite 1.93.1-255 burns six wrecks (energy 50 to 675) out in 1 to 4 frames exactly as `wreckHeatDrain` predicts frame by frame, so E-80 now records the measurement with no code change; the slow-bump jam jams in both engines in the worst pose, and the port-or-keep question waits for the owner in Phase 23.1.**

## Performance

- **Duration:** about 50 min
- **Started:** 2026-12-02T01:46:25Z
- **Completed:** 2026-12-02T02:58Z
- **Tasks:** 3 of 3
- **Files modified:** 8

## Accomplishments

- Wreck burn-down measured in the reference container and committed as a numbers-only fixture; the test replays `wreckHeatDrain` against every frame and passes.
- E-80 amended with the numbers; the Wegolite cell now points at `wreckHeatDrain` (`debris.ts:368`).
- Found and recorded that Oolite makes no wreckage at a frame time of 0.125 s or more, so the reference container (about 6 FPS) can never produce a wreck by an explosion.
- Slow-bump jam measured in Wegolite (12 rows, two engine modes, six lateral offsets per cell) and in Oolite for the worst pose.

## Task Commits

1. **Task 1: one wreck measured end to end (tracer)** - `413b4514` (test)
2. **Task 2: act on the wreck measurement and record it** - `ce220323` (docs)
3. **Task 3: the slow-bump jam, measured on both sides** - `eaf930b6` (docs)

Files per commit: `413b4514` wreck-lifetime.steps, wreck-lifetime.json, wreck-lifetime.oolite.test.ts, README.md; `ce220323` FIDELITY.md, the measure-oolite-reference todo; `eaf930b6` bump-rotated.steps, README.md, the slow-bump todo. No commit touches `src/sim/combat` or `src/sim/world/debris.ts`.

## Wreck lifetime (Task 1 and 2)

Wrecks found with `hasRole("wreckage")`: the pinned `OOJSShip.m` exposes no `isWreck`.

| Energy | Oolite frames | Oolite lifetime (s) | Continuous formula (s) |
| ------ | ------------- | ------------------- | ---------------------- |
| 50     | 1             | 0.25                | 0.050                  |
| 150    | 1             | 0.25                | 0.150                  |
| 300    | 2             | 0.401               | 0.300                  |
| 450    | 3             | 0.548               | 0.451                  |
| 600    | 4             | 0.694               | 0.602                  |
| 675    | 4             | 0.694               | 0.677                  |

Frame times 0.25 (the cap, the spawn hitch), 0.151, 0.147 and 0.146 s. Fed those frame times, `wreckHeatDrain` gives every logged energy within 0.01 (first frame: 50 - 0.25 x 997.5 = -199.375, logged `-199.375`) and the same dying frame. At the mean frame time and at 1/120 s the lifetimes agree within the frame quantisation (tolerance: the longest frame plus one step). Verdict SAME: no code change, no re-pin, no CHANGELOG line.

- Pods and plates still never expire (D-05, D16-06): the rule stands, untouched by this plan.
- The D-05 cap soak runs in Phase 23.1 (carried by plan 23-01).
- QUAL-12: `src/sim/world/debris.ts` did not change, so the frozen 20-seed acceptance run was not required and was not run.

## Slow-bump jam (Task 3)

Wegolite, scratch harness `/tmp/wegolite-23-bump/bump.ts` (not committed): the real `stepSim` with collisions on, `fullHullTable()`, inert Python turned about its up axis, the player 1 m before the first contact, lateral offsets x -20/0/20/40 m and y 0/20 m (the longest jam per cell shown), window 1,500 ticks (12.5 s). Jam = consecutive overlapped ticks from the first contact.

| Python yaw (rad) | Approach (m/s) | Frame rate (Hz) | Idle engine (drift until contact) | Engine held at the approach speed |
| ---------------- | -------------- | --------------- | --------------------------------- | --------------------------------- |
| 0   | 3  | 60  | 3 ticks, 0.025 s         | 547 ticks, 4.558 s (y 20)                    |
| 0   | 3  | 120 | 3 ticks, 0.025 s         | 547 ticks, 4.558 s (y 20)                    |
| 0   | 10 | 60  | 2 ticks, 0.017 s         | 2 ticks, 0.017 s (73 contacts)               |
| 0   | 10 | 120 | 2 ticks, 0.017 s         | 2 ticks, 0.017 s (73 contacts)               |
| 0.5 | 3  | 60  | 4 ticks, 0.033 s (x 40)  | 433 ticks, 3.608 s (y 20)                    |
| 0.5 | 3  | 120 | 4 ticks, 0.033 s (x 40)  | 433 ticks, 3.608 s (y 20)                    |
| 0.5 | 10 | 60  | 13 ticks, 0.108 s (x 40) | 12 ticks, 0.100 s (x 40)                     |
| 0.5 | 10 | 120 | 13 ticks, 0.108 s (x 40) | 12 ticks, 0.100 s (x 40)                     |
| 1   | 3  | 60  | 3 ticks, 0.025 s         | over 1,501 ticks, 12.5 s, still overlapped (x -20) |
| 1   | 3  | 120 | 3 ticks, 0.025 s         | over 1,501 ticks, 12.5 s, still overlapped (x -20) |
| 1   | 10 | 60  | 3 ticks, 0.025 s (x 20)  | 3 ticks, 0.025 s (42 contacts)               |
| 1   | 10 | 120 | 3 ticks, 0.025 s (x 20)  | 3 ticks, 0.025 s (42 contacts)               |

60 and 120 Hz are identical because the sim is tick-indexed (the frame rate only changes how ticks are grouped into frames).

Oolite, `bump-rotated.steps` (worst pose: 1 rad, the Python 20 m to the player's right, engine held at 3 m/s):

| Python yaw (rad) | Approach (m/s) | Frame time | Engine held: jam | Bodies |
| ---------------- | -------------- | ---------- | ---------------- | ------ |
| 1 | 3 | 0.25 s every frame (cap; ~0.45 s wall clock) | 60 consecutive updates, 15.0 s, still in contact after the probe stopped | the player kept 3 m/s and went into the Python (centre 95.78 m to 50.44 m ahead along its nose in 15 s); the Python never moved |

The same pose in Wegolite over 15 s: still overlapped, the player held at the hull (97.05 m to 90.57 m), sliding about 10 m sideways and pushing the Python ahead at 0.23 m/s. Both engines jam for the whole window; how they jam differs, and the Oolite run is at 4 FPS, where the drift brake (32 m/s^2) removes 8 m/s per update, more than the bounce. With the engine idle, Wegolite's jams (at most 0.108 s) are shorter than Oolite's 1.344 s and 3.549 s from Phase 22.2 (a frame-time effect on Oolite's side). The todo stays pending with the line "Owner question for Phase 23.1" (recommendation: keep Wegolite's behaviour and record a FIDELITY row). No collision code changed.

## Decisions Made

See key-decisions in the frontmatter. No new PROJECT.md Key Decision: the wreck result confirms the existing row, and the jam decision is the owner's.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The wreck probe builds its wrecks instead of exploding ships**
- **Found during:** Task 1
- **Issue:** Run 1 (probe 0.0.1, as planned) exploded seven Pythons 100 km off the player; all seven logged `NO-WRECK`. Every in-flight frame took about 0.163 s on llvmpipe, and Oolite creates wreckage only when `[UNIVERSE getTimeDelta] < 0.125` (`ShipEntity.m:7939`, "FPS > 8"), so no explosion in this container can ever leave a wreck. The plan's "ten kills with no wreck is a failure to report" would have ended the task with no measurement.
- **Fix:** Probe 0.0.2 builds six wrecks with the exact state `-[Universe addWreckageFrom:...]` gives one (`Universe.m:5503-5517`): `wreckage-component`, temperature 1000, heat insulation 1e7, energy the half-lifetime, at rest. Only `isWreckage` stays unset, and the burn-down (`ShipEntity.m:2254-2272`) does not read it. The fixture's `source.route` and `noWreckRun` record this and the seven NO-WRECK kills with their frame times. Two container runs out of the three allowed.
- **Files modified:** the probe (outside the repository), wreck-lifetime.steps header, fixture, README
- **Committed in:** `413b4514`

**2. [Rule 2 - Correctness] E-80's Wegolite cell pointed at the wrong line**
- **Found during:** Task 2
- **Issue:** The row cited `src/sim/world/debris.ts:275` (the debris gate comment); `wreckHeatDrain` is at line 368.
- **Fix:** Cell now `src/sim/world/debris.ts:368`.
- **Committed in:** `ce220323`

**3. [Rule 3 - Blocking] The README section for the wreck run was written in Task 1, not Task 3**
- **Found during:** Task 1. The test's header cites the README section, so it went into the same commit. Task 3 added the bump-rotated section.

**4. [Scope note] "Engine running" in Task 3 measured as two modes**
- The plan names "idle, and a small forward thrust". Measured as "idle engine" (speed 0, the approach a drift asserted until contact, the 22.2 setup) and "engine held at the approach speed" (the player holding the throttle). Lateral offsets were added because the 0-offset poses did not reproduce the 22.2 scratch's long jam. "60 and 120 Hz" are frame rates through the fixed-step accumulator; the kernel's nudge uses the fixed `DT`, so a 1/60 s tick would not be a game mode.

---

**Total deviations:** 4 (2 blocking, 1 correctness, 1 scope note). **Impact:** the wreck measurement is of the burn-down mechanism, which is what E-80 covers; the creation gate is recorded as a separate fact. No scope creep into code.

## Issues Encountered

- The first remote full-suite run synced another agent's worktree (`snapshot e04d4d1f`, the wrapper resolved the checkout from a background shell's working directory). It was discarded and rerun from this worktree; see Self-Check.
- The reference container's frame time (0.15 to 0.25 s, capped at 0.25) is far from a normal Oolite; any measurement that depends on the frame time (the drift brake, the collision nudge, the wreck gate) is a 4 to 7 FPS Oolite, not a 60 FPS one.

## Open questions (not for the owner)

- None for tests or goldens. The test-golden questions are settled: no pin moved.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md
- vitest (Skill tool, named by Tasks 1 and 2)

## Verification

- `docker compose run --rm test npx vitest run tests/sim/world/wreck-lifetime.oolite.test.ts tests/sim/world/debris.test.ts tests/sim/world/debris-cadence.test.ts`: 3 files, 87 tests passed.
- `docker compose run --rm lint`: clean. `docker compose run --rm typecheck`: exit 0.
- Reference runs: wreck-lifetime run 2 `exit=0 container_exit=0 elapsed=40s` (WRECK-DONE); bump-rotated `exit=0 container_exit=0 elapsed=76s` (BUMP-DONE).
- Licence guard (`git ls-files -co --exclude-standard | rg -c "Latest\.log|\.oxp/|\.oolite-save"`): prints nothing.
- Remote full suite (`~/.claude/scripts/wegolite-remote-run.sh run --rm test`, snapshot `eaf930b6`): 362 files passed, 1 skipped; 11,577 tests passed, 16 skipped; exit 0, 356 s.

## Next Phase Readiness

- Plan 23-29 (E-150 heat-death blast) can build on a measured burn-down.
- Phase 23.1 has the jam numbers and the owner question.
- Phase 26 keeps the explosion-look captures; note that the container cannot produce wreckage by explosion (FPS gate).

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*

## Self-Check: PASSED

- FOUND: tests/fixtures/oolite-reference/wreck-lifetime.json, tests/sim/world/wreck-lifetime.oolite.test.ts, tools/oolite-reference/steps/wreck-lifetime.steps, tools/oolite-reference/steps/bump-rotated.steps
- FOUND commits on this branch: 413b4514, ce220323, eaf930b6 (`git rev-list --count 1c04fdc8..HEAD` = 3 before this SUMMARY commit)
- No plan commit changes a file under `src/` (Task 3 acceptance: nothing under `src/sim/combat`)
- `rg -c "23-02" FIDELITY.md` = 2; the slow-bump todo contains "Owner question for Phase 23.1"; the measurement todo names plan 23-02
- Licence guard prints nothing
