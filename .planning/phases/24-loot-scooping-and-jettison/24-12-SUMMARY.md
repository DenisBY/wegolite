---
phase: 24-loot-scooping-and-jettison
plan: 12
subsystem: simulation
tags: [npc, cargo, pods, jettison, schedule, snapshot, content, import-cycles]

requires:
  - phase: 24-06
    provides: "npcHoldFront, npcHoldCommitDump, npcHoldScoop, the hold deltas in hash and snapshot"
  - phase: 24-10
    provides: "ejectPod with the broadcast, the reaction by mass and the debris gate; CARGO_DUMP_SPACING_TICKS"
provides:
  - "aftEjectPosition in the compiled NPC ship records (Oolite's axes) and in NpcFlightStats (Wegolite's axes)"
  - "src/sim/world/npc-dump.ts: dumpOneNpcPod, scheduleNpcDump and stepNpcDumps"
  - "Entity.dumpDue and Entity.lastDumpTick, hashed, snapshotted and sanitized (pristine-omit, version 5)"
  - "MAX_NPC_DUMP_QUEUE (256) in src/sim/world/limits.ts"
  - "hullOf and hullMassOf exported from src/sim/world/debris.ts"
  - "tests/guards/import-cycles.test.ts: no runtime import cycle in src"
affects: [24-13, 24-14]

actuals:
  tokens: 12641
  tasks: 2
  commits: 3
plan_head_before: f4dea1fd1c3f28d8aca283e198bd8842615e339e
plan_head_after: d8fa3604dfd73594379d58e63a8e7b2f8597e8ac

tech-stack:
  added: []
  patterns:
    - "An optional compiled field uses zod's exactOptional, so its key is absent or valid, never undefined"
    - "Delayed engine calls are stored as one tick per call, and each is used up whatever its outcome"

key-files:
  created:
    - src/sim/world/npc-dump.ts
    - tests/sim/world/npc-dump.test.ts
    - tests/guards/import-cycles.test.ts
  modified:
    - tools/oolite-ingest/convert/npc-ships.ts
    - tools/oolite-ingest/convert/npc-ships.test.ts
    - src/content/schemas/ship-npc.ts
    - src/content/generated/ships-npc.json
    - src/content/generated/manifest.json
    - tests/golden/content/ships-npc.json
    - tests/content/ships-npc.test.ts
    - src/sim/npc/stats.ts
    - src/sim/world/debris.ts
    - src/sim/world/entity.ts
    - src/sim/world/limits.ts
    - src/sim/world/sanitize.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/step.ts
    - src/sim/world/world.ts
    - tests/sim/world/snapshot-codec.test.ts

key-decisions:
  - "stepNpcDumps runs after the debris pass and before the first AI drain: a pod first drifts on the next tick, and a pirate hears of it before it thinks"
  - "The player's and the NPCs' dumps share one 0.5 s constant (CARGO_DUMP_SPACING_TICKS)"
  - "The schedule is its own hash segment (dump:), after hold:"

patterns-established:
  - "src has no runtime import cycle, and a guard keeps it so"

requirements-completed: []

coverage:
  - id: D1
    description: "A trader throws the front pod of its hold out of its compiled eject point, and is pushed back by its own mass"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-dump.test.ts#dumpOneNpcPod"
        status: pass
    human_judgment: false
  - id: D2
    description: "A dump the world is too full for changes nothing and tells nobody"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-dump.test.ts#should keep the pod and tell nobody when the world is too full"
        status: pass
    human_judgment: false
  - id: D3
    description: "Pods leave at t, t+90 and t+180; overlapping schedules add up; every call is used up; the spacing is strict"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-dump.test.ts#scheduleNpcDump"
        status: pass
    human_judgment: false
  - id: D4
    description: "The schedule survives a snapshot with an equal hash, and a ship that never dumped adds no segment or key"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#the dump schedule in the hash and the snapshot (plan 24-12, D-08 amendment)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The files under src form no runtime import cycle"
    verification:
      - kind: unit
        ref: "tests/guards/import-cycles.test.ts"
        status: pass
    human_judgment: false

duration: 75min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 12: NPC cargo dumps Summary

**An NPC can throw the pods of its hold out of its own compiled eject point, one at once and one every 0.75 s, on a stored schedule that a snapshot keeps and every frame rate hashes alike.**

## Performance

- **Started:** 2026-12-07T18:50:45Z
- **Completed:** 2026-12-07T20:05Z, of which about 36 minutes were a wait for the remote machine
- **Tasks:** 2 of 2
- **Files changed:** 20 (this file not)

`actuals.tokens` is the changed lines, generated content included (50,566 characters / 4). `actuals.commits` does not include the commit of this file.

## Accomplishments

- The converter compiles `aft_eject_position`. `flightTableFrom` turns it into Wegolite's axes and leaves it out when it is missing or not finite.
- `dumpOneNpcPod` reads the front pod, ejects it through `ejectPod` and takes it out of the hold only once it exists.
- `scheduleNpcDump` and `stepNpcDumps` port `dumpCargo(n)`.
- The import-cycle guard found no cycle in the tree, so none had to be broken.
- Nothing calls `scheduleNpcDump` in the game yet (24-13 does), so there is no CHANGELOG entry.

## Task Commits

1. **Task 1: one pod from the eject point (tracer)** - `8feff326` (feat). Its verify passed again after the commit (87 files, 2452 tests).
2. **Task 2: the schedule** - `a610e8c6` (test), `d8fa3604` (feat)

## TDD evidence

- **Task 2 RED:** 49 of 637 cases failed in `npc-dump.test.ts` and `snapshot-codec.test.ts`, because the two functions, the fields and the spacing did not exist.
- **GREEN:** the task's vitest list with the cycle guard, 1215 passed.

## FIDELITY (for the orchestrator; FIDELITY.md was not edited)

**Moved citations of `src/sim/world/step.ts`:**

| FIDELITY.md line at the base | Old       | New       |
| ---------------------------- | --------- | --------- |
| 126                          | `383`     | `390`     |
| 185                          | `159-160` | `160-161` |
| 333                          | `299`     | `306`     |

The row at line 185 is about the drift pass, but its citation already pointed at the comment above the steering loop. The pass itself is now at `203-204`. No citation of `ship-npc.ts` or `debris.ts` moved.

**One row is missing.** Oolite delays the later dumps with `performSelector:afterDelay:`, a run-loop timer that counts real time, while the 0.5 s spacing counts game time. Wegolite counts both in ticks. The plan does not record this. It is read from the C and was not measured in a running Oolite. Proposed row, with the next free evidence id:

> | The later pods of an NPC's dump are timed by the game clock (plan 24-12) | `src/sim/world/npc-dump.ts:97` | `src/Core/Scripting/OOJSShip.m:2186-2188` | divergence: Oolite queues them with `performSelector:afterDelay:`, 0.75 s apart in real time, so the delay does not follow the game clock when that stops or runs at another rate. Wegolite stores the tick of each call and makes it 90 ticks after the one before. Reason: the simulation is deterministic, and a schedule must survive a snapshot. The stored list is bounded at 256 calls (`MAX_NPC_DUMP_QUEUE`), which no reachable state comes near; Oolite has no bound | E-355 |

Evidence for it:

```objc
        for (i = 1; i < count; i++) {
            [thisEnt performSelector:@selector(dumpCargo) withObject:nil afterDelay:0.75 * i]; // drop 3 canisters per 2 seconds
        }
```

## Goldens

`tests/golden/content/ships-npc.json` gained the field in its 15 examples, as the plan says. No twin hash and no debris golden was re-pinned.

## Deviations from Plan

**1. No compiled kind lacks `aft_eject_position`.** All 29 have one, so the plan's fallback case on such a kind does not exist. The fallback is tested on the Cobra's compiled box with a flight record without the field, against a literal worked out by hand from `oolite_cobra3.dat` (37.9071 + 5.7986 = 43.7057). In the game it serves only a step without a flight row, or a future kind.

**2. The content golden was extended by hand.** The plan says to update it from the regenerated file, but it is an independent reading of `shipdata.plist`. The values were read from the plist templates.

**3. [Rule 3 - Blocking] The schema field is `POSITION.exactOptional()`, not `.optional()`.** With `.optional()` the inferred type admits `undefined`, and `canonicalJson(records)` in `emitNpcShips` no longer typechecks. `exactOptional` also makes the `| undefined` on `FlightRecord` unnecessary (R5-6). `traffic.ts` did not change.

**4. The cycle guard reads imports with the TypeScript parser,** not with `withoutComments` and a pattern. A type-only import, a comment and a dynamic `import()` each have a case.

**5. Files beyond the plan's list:** `manifest.json` (regenerated), `npc-ships.test.ts` and `tests/content/ships-npc.test.ts` (the new field), `world.ts` (the spawn default) and `limits.ts` (the queue bound, next to the other snapshot bounds).

**6. Ticks in the schedule are held to uint32,** like every other stored tick; the plan asks for finite non-negative integers.

**7. The commit ledger file was not written.** The worktree hook refuses writes into the git directory, so `plan_head_before` is the base verified at the start and `commits` is `git rev-list --count` from it.

## Verification

- Local, in Docker: both tasks' test lists, `assets:check` (no differences), `typecheck` and the full `lint` pass. `tests/sim/world`, `tests/sim/combat`, `tests/contract` and `tests/app/session` together: 5139 passed, 3 skipped.
- Remote full unit suite at `d8fa3604`: 455 files passed, 1 skipped; 14,666 tests passed, 87 skipped; exit 0.
- No browser run: nothing calls the schedule in the game yet, and no pinned hash moved in Node.
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so the plan's "21 of 21" criterion is still open.

## Known Stubs

None. `scheduleNpcDump` has no caller in the game until plan 24-13, as planned.

## Next Phase Readiness

- **24-13:** call `scheduleNpcDump(world, entity, count, tick, exit.npc, getView)`. The first pod leaves inside the call. `npc-dump.ts` loads neither the AI controller nor `control-impl.ts`, so importing it there makes no cycle.
- **24-14:** `scoopPosition` is compiled but not in the flight table. `ejectPointOf` in `stats.ts` shows the conversion.
- LAW-06 stays open: other plans declare it too.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest` and `javascript-testing-expert`.

## Self-Check: PASSED

The three created files exist, the three commits are on the branch, no file was deleted, and the plan's acceptance greps hold.

## Post-merge (orchestrator)

- **20-seed NPC acceptance** on the remote test machine at merge commit adc2ae4f, which holds plans 24-11 and 24-12
  (`npm run test:acceptance`): 21/21 passed, exit 0, 88 s. This closes the plan's "21 of 21" criterion. The totals are
  the same as after the earlier plans of this phase.
- **`verify`** at 1e5b5f81: exit 0, 14,708 unit tests and 28 Chromium smoke tests passed.
- **FIDELITY:** the proposed row is applied as E-356 (E-355 went to plan 24-11), with a PROJECT.md Key Decisions row. The
  `step.ts` citations are moved; the drift row now cites lines 203-204.
