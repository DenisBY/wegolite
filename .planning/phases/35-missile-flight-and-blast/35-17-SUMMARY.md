---
phase: 35-missile-flight-and-blast
plan: 17
subsystem: simulation
status: complete
tags: [missile, launch, world-step, refusals, ai-events, tripwire]

requires:
  - phase: 35-missile-flight-and-blast
    provides: "35-02: requestMissileLaunch, releaseMissiles, missileLaunchPose and the launch queue"
provides:
  - "The refusals of a launch, in Oolite's order, without an event and without a throw"
  - "Launches at the main station and the buoys: the drain takes its targets from the step's view"
  - "A fixed order: ascending launcher id, then the order of the requests"
  - "shipFiredMissile and shipAttackedWithMissile in the step of the launch, and the launcher as the target's primary aggressor"
affects: [35-07, 35-09, 35-16, 35-21, phase-36, phase-38]

estimate:
  tokens: 75000
  tasks: 2
actuals:
  tokens: 10788
  tasks: 2
  commits: 2
plan_head_before: a3bae60eb91b17790ebf946e403af92339a7e331
plan_head_after: f701ce6dc3e756e1925364866b914106d5acdf22

tech-stack:
  added: []
  patterns:
    - "A launch request made by an event handler is dropped where a fire request is, by cutting the queue back to its length on entry"

key-files:
  created: []
  modified:
    - src/sim/world/missile-launch.ts
    - src/sim/world/step.ts
    - tests/sim/world/missile-launch.test.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tools/ai-harness/ai-reach.ts
    - .planning/todos/pending/2026-12-22-new-ship-destination-default.md

key-decisions:
  - "The drain reads its targets from the step's WorldView, not from the layout: one scan-class test then refuses the planet, the sun and a wreck, and the station and the buoys are found."
  - "A docked or dead player is no target of a launch (Oolite's isValidTarget and the scanner's rule); a player in its escape pod is one."

requirements-completed: [AI-06]

coverage:
  - id: D1
    description: "Every refusal leaves the hash, the live ids and the events as in the same step without the request; 25,600 m is served, 25,600.01 m is not"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-launch.test.ts, what refuses a launch"
        status: pass
    human_judgment: false
  - id: D2
    description: "A launch at the main station and at a buoy spawns a missile that aims at it"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-launch.test.ts, launches at the main station / a buoy"
        status: pass
    human_judgment: false
  - id: D3
    description: "The missiles are spawned by ascending launcher id, then in the order of the requests; any list of requests ends with an empty queue and at most 256 live entities"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/sim/world/missile-launch.test.ts, the order of the launches; any list of requests (fast-check, 200 runs)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Both ships hear of the launch in the same step, and a launch that a handler asks for in a late drain is dropped"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-launch.test.ts, both ships hear of the launch; a launch asked for by an event handler"
        status: pass
    human_judgment: false
  - id: D5
    description: "Worlds without a missile hash as before; no golden, twin hash or frozen run moved"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "full Vitest suite on test-machine, snapshot f701ce6d; git diff on tests/golden, tests/acceptance and tests/measure is empty"
        status: pass
    human_judgment: false

duration: 93min
completed: 2026-12-24
---

# Phase 35 Plan 17: Launch refusals, order and events Summary

**A missile launch is refused where Oolite refuses it, is served in a fixed order, can be aimed at the main station, and tells both ships in the step it happens**

## Performance

- **Duration:** about 93 min, most of it waiting for the test machine
- **Completed:** 2026-12-24
- **Tasks:** 2
- **Files:** 8 (none new)
- **`$START`:** `a3bae60eb91b17790ebf946e403af92339a7e331`

## Accomplishments

- `releaseMissiles` refuses, in Oolite's order: a launcher that is gone, or a player that is docked, dead or in its pod; no target, the launcher itself, a dead target, and a target of `CLASS_NO_DRAW` (planet, sun, wreck); a target beyond 25,600 m; a type without a warhead row; a full store or a pose that is not finite. A refusal is silent.
- The gap that 35-02 reported is closed. The drain now gets the step's view, and a launch at the main station and one at the witchpoint buoy are proven by tests.
- The module doc names the refusals that belong to the caller in Phases 36 and 38: the time between launches, an empty load, a jamming target and the missile's removal from the load.
- `stepWorld` delivers `shipFiredMissile` and `shipAttackedWithMissile` right after the launches. A pirate with the real AI targets the missile in the same step.
- A launch that a handler asks for is dropped in the drain after the launches, in `drainAiEventsNow` and in `deliverAiEventNow`.

## Task Commits

1. **Task 1: Oolite's refusals and a fixed order** - `7e2eefd9` (feat)
2. **Task 2: the events of a launch, and the late drains** - `f701ce6d` (feat)

## Verification

All commands ran on test-machine, on this worktree's files.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>` (missile-launch, step, two tripwires, plus dead-mode-gates; typecheck) | 0 | 186 tests passed; typecheck clean |
| Task 1 lint | 0 | "All matched files use Prettier code style!" |
| Task 2 `<automated>` (10 files, typecheck, lint) | 0 | 1,110 tests passed, 2 skipped (they need the Oolite tree); typecheck and lint clean |
| `tests/guards` before the Task 2 commit | 0 | 50 files, 753 tests passed |
| Full Vitest suite, `snapshot f701ce6d` | 0 | 616 files and 20,392 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 1 file, 348 tests passed; `exit=0 elapsed=720s` |

`tests/guards` before the Task 1 commit was not green in one run: 48 of 52 files passed, and the other four passed when they were run again (see Issues).

Acceptance criteria: `25_600` 3 times in the test (2 or more wanted); `missileLaunches.length` on 7 lines of `step.ts` (3 or more wanted); the `jq` check on the manifest prints 2; `git diff --stat $START -- tests/oracles` lists only `manifest.json`; `git diff $START` is empty for `tests/golden`, `tests/acceptance` and `tests/measure`.

"The hash before and after" is checked against a twin. A tick changes the hash by itself, so each refusal is compared with the same step of the same world without the request.

Not run, because the plan does not ask for it: the 20-seed, collisions and traffic runs (plans 35-07, 35-21 and 35-16 own them), the browser tests, and `test:oolite-src` (the phase close).

## TDD Gate Compliance

The plan is `type: execute` with two `tdd="true"` tasks and wants every commit green. Each task was written test first and seen to fail, but test and code went into one commit; there is no separate red commit.

- Task 1: 14 cases failed against the drain of 35-02 (launcher modes, self, wreck, docked or dead player, 25,600.01 m, station, buoy, both order cases, the property). The other refusal rows passed at once, because 35-02 already refused them.
- Task 2: 8 cases failed on behaviour. A ninth, the snapshot refusal, failed on a missing import in the test; it is a regression test, because 35-02 had already built that refusal in `snapshot.ts`.
- One mutation was tried by hand: without `world.missileLaunches.length = 0` in `stepWorld`, exactly the case "is dropped in the drain that follows the launches" fails.

## Decisions Made

- Targets come from the step's view (see the front matter). The plan and 35-02 left the choice between the layout and the view open.
- The docked or dead player as a target is refused although the plan does not list it. Oolite's `isValidTarget` (`ShipEntity.m:8638-8656`) and Wegolite's scanner have the same rule.

## Deviations from Plan

**1. [Rule 3 - Blocking] A file outside the plan's list: `tests/guards/dead-mode-gates.test.ts`**
- **Found during:** Task 1
- **Issue:** the guard pins every file that compares a flight mode. The launcher rules make `missile-launch.ts` such a file, so the guard failed.
- **Fix:** the gates were reviewed for all five modes and the file was added with its review note and the count 0 (all comparisons are positive). The guard's own text asks for this in the same commit. It is a review list, not a golden, twin hash or frozen run (D-10).
- **Commit:** `7e2eefd9`

## Issues Encountered

- **Eight guard cases timed out after 120 s before the Task 1 commit.** The cause was mine: a local guard run, stopped halfway because dev-host was overloaded, left a stale `.probe-lock` in the worktree, and it was sent to the test machine. At the time I took it for load. The lock is gone, and all of `tests/guards` passed afterwards.
- The first version of the case with a real pilot failed because the pirate had not had its first behaviour yet. A pilot hears events only from then on. The test now waits 100 ticks; the code was not changed.

## Known Stubs

None. No file under `src/` calls `requestMissileLaunch` yet, by design (Phases 36 and 38).

## Next Phase Readiness

- **Phase 36, a docked player.** `stepSim` does not step the world while the player is docked, so a request made then stays queued until the next world step, and it blocks a snapshot. The caller must not ask while docked.
- **Phases 36 and 38, the load.** The drain does not report a refusal. A caller that removes the missile from its load must check the same conditions first or look for the new missile.
- **Stale comment.** `src/sim/ai/priority/responses.ts:486` says that `shipAttackedWithMissile` has no producer. It has one now. The file is outside this plan and was left alone.
- **The manifest's function rows.** The handlers of both events keep their status and their "NPCs carry no missiles" reason; only the two event labels changed.

## Self-Check: PASSED

All eight files are in the two commits, both commits are ancestors of HEAD, and the checks above were run.
