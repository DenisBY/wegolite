---
phase: 26-repopulation-and-milestone-acceptance
plan: 07
subsystem: sim-world-station
status: complete
tags: [station-launch, launch-queue, snapshot-v5, sanitizer, hash, persistence, WORLD-19]

requires:
  - phase: 26-05
    provides: the 30 repopulator gates (REPOP_GATE_COUNT, REPOPULATOR_GATES), the gate index range of a traffic entry
  - phase: 25-12
    provides: the station record's pending queue in snapshot v5 (police and defence launches), MAX_STATION_PENDING, releasePending
provides:
  - "StationPending as a union: StationTargetedLaunch (police, defence), StationPatrolLaunch (role only) and StationTrafficLaunch (roll, gate, member, group?)"
  - MAX_STATION_TRAFFIC_PENDING (16), beside MAX_STATION_PENDING (8), which now bounds police, defence and patrol entries only
  - "The persistence of every queue kind inside snapshot v5: hash tokens patrol.<role> and traffic.<roll>.<gate>.<member>[.<group>], decoder bounds, per-entry sanitizer repair"
  - A defined release of a traffic entry (dropped, counter untouched) and a patrol entry (dropped, counted down) until 26-09 and 26-11 build them
affects: [26-09 (queues traffic, writes group, builds the traffic release), 26-11 (queues and builds the patrol), 26-08 (hasRoomFor counts queued traffic)]

actuals:
  tokens: 9000
  tasks: 2
  commits: 4
plan_head_before: 5a0dc4389bfeb2427c58edfa8c6e87eef5ec45b1
plan_head_after: 00fae88194854fb87f43642feda4dc2ffd474db8

tech-stack:
  added: []
  patterns:
    - "A queued entry is a discriminated union by kind: the hash token, the decoder keys and the sanitizer check all branch on it"
    - "The sanitizer repairs the launch queue entry by entry (drop a malformed or surplus entry, keep the rest), one repair in all, with the array kept when nothing changes"

key-files:
  created: []
  modified:
    - src/sim/world/world.ts
    - src/sim/world/limits.ts
    - src/sim/world/station-launch.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/sanitize.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/sim/world/sanitize.test.ts
    - tests/sim/world/station-launch.test.ts
    - tests/sim/world/v5-hash.test.ts
    - tests/sim/world/station-law-record.test.ts

key-decisions:
  - "STATION_PENDING_KINDS now lists all four kinds (police, defence, patrol, traffic); the police and defence shape keeps its own list, STATION_TARGETED_KINDS"
  - "A patrol entry's role is the ship role launchPatrol draws (police or interceptor, STATION_PENDING_ROLES); the primary role police-station-patrol stays out of the vocabulary"
  - "A traffic or patrol entry is dropped only when a release is due (past the launch block, with the port and facts), before the station group record is touched"
  - "The sanitizer changes a queue entry by entry where it used to delete the whole queue: past a bound, the first 16 traffic and the first 8 other entries stay"

patterns-established:
  - "Two per-class bounds on one queue (16 traffic, 8 others) so that traffic never refuses a police launch"

requirements-completed: [WORLD-19]

coverage:
  - id: D1
    description: "The station's launch queue can hold traffic entries (roll, gate, member, group?) and patrol entries (role, no target) beside police and defence entries, through the hash line, the snapshot codec and the sanitizer, unchanged"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#the station's traffic and patrol launches through every persistence layer (plan 26-07)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/station-law-record.test.ts#should always round-trip a record with its hash"
        status: pass
    human_judgment: false
  - id: D2
    description: "A police and defence queue prints and encodes the same bytes as before the widening; no existing hash or golden moved"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#should print and encode a police and defence queue in the same bytes as before the widening"
        status: pass
      - kind: integration
        ref: "wegolite-remote-run.sh run --rm verify-full (00fae881)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The decoder refuses malformed traffic and patrol entries, a 17th traffic entry and a 9th entry of the other kinds; the sanitizer drops them, keeps the rest, and removes a traffic group not below nextId (T-26-15)"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#the station's traffic and patrol launches at the snapshot boundary (plan 26-07, T-26-15)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/sanitize.test.ts#sanitizeStation on the launch queue (plan 26-07)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Queued traffic never refuses a police launch; MAX_STATION_PENDING (8) bounds police, defence and patrol entries only"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/station-launch.test.ts#should queue police launches in front of 16 traffic entries, which count towards no bound"
        status: pass
    human_judgment: false
  - id: D5
    description: "Until 26-09 and 26-11, a released traffic entry is dropped without touching station.launched and a released patrol entry is dropped as an unlaunchable police entry"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/station-launch.test.ts#should drop a released traffic entry without touching the counter or the store (until plan 26-09 builds it)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/station-launch.test.ts#should drop and uncount a released patrol entry as an unlaunchable police entry (until plan 26-11 builds it)"
        status: pass
    human_judgment: false

duration: about 1 h 45 min (code about 25 min from the first commit, then the remote gates)
completed: 2026-12-11
---

# Phase 26 Plan 07: The station queue's traffic and patrol entries Summary

**The station's launch queue holds repopulator traffic (roll, gate, member, group?) and patrol entries (role, no target) inside snapshot v5: hash tokens, range-checked decoder, per-entry sanitizer repair, 16 traffic beside 8 other entries so traffic never refuses a police launch.**

## Performance

- **Started:** not recorded; first commit 2026-12-11T07:23Z
- **Completed:** 2026-12-11T09:22Z (the last remote gate)
- **Tasks:** 2 (both TDD)
- **Files modified:** 11

## Accomplishments

- `StationPending` (`src/sim/world/world.ts`) is now a union by `kind`: the police and defence launches keep their role and target, a patrol launch has only its role (`launchPatrol` sets no target, `StationEntity.m:1664-1712`), and a traffic launch has `roll`, `gate` (index in the 30 repopulator gates), `member` (0 to 16 in the gate's rebuilt plan) and an optional `group` (the founder's entity id, which 26-09 writes). No kit, cargo or AI state is kept.
- The hash line prints `traffic.<roll>.<gate>.<member>[.<group>]` and `patrol.<role>` in the `;pend:` segment. The codec checks exactly the keys of each kind and their ranges. A police and defence queue keeps its exact bytes. No hash or golden moved (full suite and `verify-full`, no re-pin).
- The queue has two bounds: `MAX_STATION_TRAFFIC_PENDING` (16) for traffic and `MAX_STATION_PENDING` (8) for police, defence and patrol entries together. A police launch is refused only by 8 entries of those kinds, whatever the traffic. The decoder refuses a 17th traffic or a 9th other entry. The sanitizer drops each malformed or surplus entry, keeps the rest in order, and removes a traffic group that is not below the store's `nextId` (its entry stays, ungrouped).
- `releasePending` defines the release of the new kinds until 26-09 and 26-11 build them. A traffic entry leaves the queue and the counter stays as it is. A patrol entry leaves it as an unlaunchable police entry does (the counter down by one, floored at 0). Tests assert both, so those plans must change them.

## Task Commits

1. **Task 1: one traffic entry through the hash line, the codec and the sanitizer, with a defined release (tracer)**: RED `24a7d765` (test), GREEN `82ac8c49` (feat)
2. **Task 2: the two bounds, the rejection and repair rows, the hash cases and the remote gates**: RED `d7b6b145` (test), GREEN `00fae881` (feat)

## TDD evidence

| Task | RED commit | RED failure | Classifier | GREEN |
| ---- | ---------- | ----------- | ---------- | ----- |
| 1 | `24a7d765` | 6 of 674 failed on the planned assertions: the `;pend:` tokens were missing (the sanitizer deleted a queue with an unknown kind), and a released traffic entry lowered the counter from 1 to 0 | RED_EVIDENCE_OK | `82ac8c49` |
| 2 | `d7b6b145` | 7 failed: the sanitizer deleted the whole queue instead of the bad entry, the decoder refused 16 traffic beside 8 others ("more than 8 launches"), and `queuePolice` queued 0 in front of 16 traffic entries (expected 4) | RED_EVIDENCE_OK | `00fae881` |

The Task 2 record was made from a rerun of the target file alone (`station-launch.test.ts`). In the five-file report, Vitest's TAP reporter printed the multi-line deep-equal values without indentation, and the classifier rejects that as malformed TAP. Semantic assessment: the target tests ran and failed on the planned assertion, for the missing behaviour.

Mutation checks against the Task 2 GREEN code (each restored and compared byte for byte):

- the traffic bound in the sanitizer raised to 17: `should drop the traffic entries past the 16th` fails;
- the group repair removed: `should remove a group not below nextId` fails.

Tracer gate: after the Task 1 GREEN commit, the task's verify command passed (769 tests, typecheck 0) before Task 2 started.

## Verification

Local (Docker, this worktree):

| Command | Result |
| ------- | ------ |
| `docker compose run --rm test npx vitest run tests/sim/world tests/guards` | exit 0: 121 files, 4233 passed, 2 skipped (includes `world-record-repair`, `entity-id-scope`, `station-approach-queue-tripwire`, `import-cycles`, `station-patrol-tripwire`) |
| `docker compose run --rm typecheck` | exit 0 |
| `docker compose run --rm lint` | exit 0 |

Remote (`wegolite-remote-run.sh`, committed HEAD `00fae881`):

| Command | Result |
| ------- | ------ |
| `run --rm test` (full Vitest suite) | exit 0: 493 files passed, 1 skipped (513 s) |
| `run --rm test npm run test:acceptance` (20-seed run) | exit 0: 21 of 21 (92 s) |
| `run --rm verify-full` | exit 0 (2358 s): Chromium suite 199 passed, plus the 2 hyperspace-failure specs |

Acceptance greps:

- `rg -c '"traffic"' src/sim/world/world.ts` = 2;
- `rg -c traffic src/sim/world/snapshot.ts` = 5;
- `rg -c MAX_STATION_TRAFFIC_PENDING src`: 4 files, 10 lines.

Nothing in play queues a traffic or patrol entry: the only writer of the queue is still `enqueue` (police and defence).

## Decisions Made

See `key-decisions` in the frontmatter. The release branch sits after the launch-block, port and facts checks, so an entry is dropped only when the dock would release it, and the station's group record is not touched for it.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The station record's property test generated the new kinds with the old shape**

- **Found during:** Task 1
- **Issue:** `tests/sim/world/station-law-record.test.ts` builds queues from `STATION_PENDING_KINDS` with a role and a target. With the kinds widened, it generated malformed traffic and patrol entries, so its round-trip and sanitizer properties failed.
- **Fix:** Its arbitrary now generates every kind in its own shape (targeted, patrol, traffic), so both properties cover the widening.
- **Files modified:** `tests/sim/world/station-law-record.test.ts` (not in the plan's file list)
- **Commit:** `82ac8c49`

**2. [Plan contract] A test row of plan 25-12 asserted the old whole-queue removal**

- **Found during:** Task 2
- **Issue:** The same file asserted that a queue of 9 police entries is removed whole. The plan's contract is now to drop the surplus entry and keep the rest, so the row would be wrong.
- **Fix:** The row is gone. The new behaviour is asserted in `tests/sim/world/sanitize.test.ts` (the 9th entry dropped, the first 8 and all traffic kept).
- **Files modified:** `tests/sim/world/station-law-record.test.ts`
- **Commit:** `d7b6b145`

**3. [Rule 2] The totality property of the world records did not cover the queue**

- **Found during:** Task 2
- **Issue:** The property that a sanitized record always parses (`sanitize.test.ts`) generated no `pending`.
- **Fix:** It now generates queues of every kind, well formed or not, past both bounds.
- **Files modified:** `tests/sim/world/sanitize.test.ts`
- **Commit:** `00fae881`

**Total deviations:** 3 (one blocking, one contract change in an existing test, one added property). No source change beyond the plan's files.

## Issues Encountered

- The local lint run that overlapped the guard tests failed once. A guard test writes a temporary probe file under `src/sim/ai/`, and Prettier tried to read it after it was gone. A rerun of lint alone passed.

## Notes for later plans

- 26-09: queue traffic at the back of `world.station.pending` yourself. `enqueue` (front, counted) is typed for police and defence launches only, and traffic must not be counted. Write `group` only once the founder has launched: the sanitizer removes any group id not below `store.nextId`, so a guessed or future id is lost at the next hash, snapshot or step. Replace the traffic branch in `releasePending` and its test.
- 26-11: a patrol entry's `role` is `police` or `interceptor`. The counter drops by one when it is dropped, so the writer must count it, as police does.
- The decoder checks a group's range (`FIRST_DYNAMIC_ID..MAX_UINT32`). The sanitizer checks it against `nextId`.

## Known Stubs

None. The release drops of traffic and patrol entries are planned interim behaviour, each asserted by a test. 26-09 and 26-11 replace them.

## Threat Flags

None. The only new trust-boundary surface is the widened queue record, which T-26-15 covers.

## CHANGELOG

No entry: nothing user-visible changes until 26-09 queues traffic.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (SKILL.md files), vitest and javascript-testing-expert (Skill tool).

## Self-Check: PASSED

- Files: the 11 modified files exist.
- Commits: 24a7d765, 82ac8c49, d7b6b145 and 00fae881 are all in `5a0dc438..HEAD` (4 commits).
