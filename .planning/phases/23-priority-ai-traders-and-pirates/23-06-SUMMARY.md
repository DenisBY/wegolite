---
phase: 23-priority-ai-traders-and-pirates
plan: 06
subsystem: sim/world (AI write seam)
tags: [priority-ai, oolite-port, shipcontrol, d-16, d-22, d-23, cross-ship, fast-check]
requires:
  - phase: 23-04
    provides: SHARED_PARAM_KEYS and SharedParamKey in src/sim/world/ids.ts
  - phase: 23-08
    provides: the packed priority state and its accessors (isStarted, the cd/prole/crp setters, removeDefenseTarget, primaryAggressor, setPrimaryAggressor)
provides:
  - "ShipControl.writeShared(id, target, key, field, value): field-by-field cross-ship write under a closed per-key table"
  - "ShipControl.standDownEscorts(id, target): the escort-group stand-down of behaviourRepelCurrentTarget"
  - "ShipControl.noteDistraction(id, whom): shipAttackerDistracted to the target read at the call"
  - "ShipControl.appointGroupLeader(id, groupId, leader): the group record's leader"
  - "isValidInWorld(world, id) in src/sim/world/control-impl.ts: WorldView.isValid's rule for world code with no view"
affects: [23-11, 23-12, 23-15, 23-16, 23-20, 23-22, 23-34, 23-35]
actuals:
  tokens: 14100 # chars/4 over the realized diff (56369 chars)
  tasks: 3
  commits: 5
plan_head_before: f4d9509e36aee7bc9232557cb8ab53259bd457b6
plan_head_after: a88ab047b32bdf83fdf8e26c5a082a82363f6ed2
tech-stack:
  added: []
  patterns:
    - "Closed per-key field table with own-property lookup (no prototype names), each field a shape-checked writer through the 23-08 accessor"
    - "Same-tick pins through a real stepWorld with an injected registry under the priority key: scripted thinks per ship id"
key-files:
  created:
    - tests/sim/world/control-shared.property.test.ts
  modified:
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - tests/sim/world/control.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/test-pilot.test.ts
key-decisions:
  - "cargodemandmet is packed as 1 (true) or 0 (false); -1 stays unset (the cd convention of 23-08). Plan 23-34's sharedParam reads the same 1."
  - "A cross-ship cargo count must be finite, non-negative and inside MAX_ENTITY_MAGNITUDE: -1 is the packed unset, so a negative value would be a cross-ship delete, which Oolite never does (it only writes positive demands, :3640-3668)."
  - "A cross-ship player role must be non-empty as well as ROLE_PATTERN within MAX_ROLE_LENGTH: Oolite's value is always an entry of player.roleWeights."
  - "The escort walk orders escorts by formation slot, then id (Wegolite's stand-in for escortGroup.ships order), and counts only ships of kind ship whose owner is the actor and whose AI key is the actor's (D-22)."
  - "isValidInWorld lives in control-impl.ts as the plan asks; it repeats createWorldView's locate rule (player, statics except a destroyed buoy, store.get) and a test pins that it agrees with the view on every id class."
patterns-established:
  - "Every new ShipControl member is added to the two recording fakes (flight-script, test-pilot tests) in the same commit, or typecheck fails"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "writeShared writes one shared field at once under a closed table; the paid flag, the dropped-cargo record and the comms role are refused; same-tick read in both id orders"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#writeShared: the same-tick read (D-16, D-23)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts#writeShared: field by field under a closed table (D-23, R2-M1, T-23-12)"
        status: pass
    human_judgment: false
  - id: D2
    description: "standDownEscorts narrows the actor and its same-key escorts in escort-group order, the lone leader included, with the isValid rule on def; same-tick read in both id orders"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#standDownEscorts (D-22; oolite-priorityai.js:3517-3530, ShipEntity.m:8774-8797)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts#standDownEscorts: the same-tick read in both id orders (D-16, D-22)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts#isValidInWorld: the world-side liveness rule of the def writes (round-5 LOW)"
        status: pass
    human_judgment: false
  - id: D3
    description: "noteDistraction posts shipAttackerDistracted to the target read at the call; delivered in the call's tick in both id orders"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#noteDistraction (D-22; oolite-priorityai.js:1062-1074)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts#noteDistraction: delivered in the tick of the call in both id orders (D-16, D-22)"
        status: pass
    human_judgment: false
  - id: D4
    description: "appointGroupLeader sets the record's leader for live members; the hash moves to the twin's; any call sequence stays in the shared domain"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#appointGroupLeader (D-16; oolite-priorityai.js:4747-4760)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control-shared.property.test.ts"
        status: pass
      - kind: other
        ref: "remote full suite (snapshot a88ab047) and frozen 20-seed acceptance 21/21"
        status: pass
    human_judgment: false
duration: about 31 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 06: The closed cross-ship writes Summary

**`ShipControl` now carries Oolite's four cross-ship effects of the trader and escort reach as closed, synchronous members: `writeShared` (one shared field at a time: `cd` cargodemand, cargodemanded and cargodemandmet, `prole` role, `crp` personality), `standDownEscorts` (the escort-group stand-down of `behaviourRepelCurrentTarget`), `noteDistraction` (`shipAttackerDistracted` to the target read at the call) and `appointGroupLeader`. Every write lands at once, so a higher-id ship reads it in the same tick and a lower-id ship at its next think; this is pinned through a real `stepWorld` in both id orders.**

## Performance

- **Duration:** about 31 min
- **Started:** 2026-12-02T04:31:39Z
- **Completed:** 2026-12-02T05:02:06Z
- **Tasks:** 3 of 3
- **Files:** 6 (1 created, 5 modified)

## Accomplishments

- **`writeShared(id, target, key, field, value)`** (D-16, D-23):
  - A closed per-key table holds the fields Oolite writes on another ship: `cd` `cargodemand` (`:3681`), `cargodemanded` (`:3672`), `cargodemandmet` (`:2081`), `prole` `role` (`:1184`) and `crp` `personality` (`:547`).
  - `cargodemandpaid`, `cargoDropped` and the comms role are not in the table, so they are refused. Lookups go by own property, so `constructor`, `__proto__` and `toString` are refused too.
  - A write is accepted only when `id` is the live actor and the target is a live ship whose AI key is the actor's and whose AI has started (`isStarted`, Oolite's `oolite_intership` after `:52`). The value must have the field's shape. A malformed value is ignored: never clamped, never thrown.
  - Each write goes through plan 23-08's accessor, so the key's other fields stay as they were.
- **`standDownEscorts(id, target)`** (D-22, `:3517-3530`):
  - The walk always starts with the actor, even with no escorts (round-3 R3-M5, `ShipEntity.m:5991-5999`). Then come the live ships the actor owns on the actor's AI key, by formation slot and then id.
  - Each ship walked drops `target` from `def`, through `removeDefenseTarget` with the `isValid` rule.
  - A ship whose target is `target` has its target cleared and its aggressor cleared when that is `target`, and gets one `shipTargetLost` (`a` and `b` = `target`; `noteLostTarget`, `ShipEntity.m:8774-8797`).
- **`isValidInWorld(world, id)`**: `createWorldView`'s `isValid` rule for world code without a view: the player, a static unless it is a destroyed buoy, or a live dynamic entity. A test shows it agrees with the view for every id class.
- **`noteDistraction(id, whom)`** (D-22, `:1062-1074`): it posts `shipAttackerDistracted(a = whom)` to the actor's target as it is at the call, when that target is a live ship. It never changes the target.
- **`appointGroupLeader(id, groupId, leader)`** (`:4747-4760`): it sets the group record's leader when the actor and `leader` are live members of that group. The `groups:` line prints it, and no hashed field is added.
- **The domain property:** 300 fast-check runs of arbitrary call sequences over a two-group scene. Nothing throws, `sanitizeEntity` and `sanitizeGroups` repair nothing afterwards, and the world still hashes and snapshots.

## Task Commits

1. **Task 1: writeShared end to end (tracer):** `02efb000` (feat)
2. **Task 2: the stand-down and the distraction notice:** `e97c41ca` (test, RED), `07baaf98` (feat, GREEN)
3. **Task 3: the leader appointment and the domain property:** `d89da52e` (test, RED), `a88ab047` (feat, GREEN)

## Verification

- Task 1: `tests/sim/world/control.test.ts` passes (48 tests). `tests/guards/ai-zone.test.ts` and `tests/guards/priority-ai-unspawned.test.ts` pass (121). The tracer gate re-ran the verify before expanding (end-of-phase mode, automated-only verify), and it passed.
- Task 2: `control.test.ts` passes (60 tests).
- Task 3: `control.test.ts`, `control-shared.property.test.ts`, `groups-prune.test.ts`, `snapshot.test.ts`, `flight-script.test.ts` and `test-pilot.test.ts` pass (143 tests). `typecheck` and `lint` exit 0.
- **Full suite on the remote:** `Test Files 375 passed | 1 skipped (376)`, `Tests 12395 passed | 62 skipped (12457)`, `exit=0 elapsed=358s snapshot=a88ab047`. The snapshot is this worktree's HEAD.
- **QUAL-12 (`src/sim/world/**` changed): the frozen 20-seed acceptance ran on the remote and passed 21 of 21**: `Tests 21 passed (21)`, `exit=0 elapsed=90s snapshot=a88ab047`. Thresholds and detectors were not touched.
- Acceptance greps: `writeShared(`, `standDownEscorts(`, `noteDistraction(` and `appointGroupLeader(` each count 1 in `control.ts`. `SHARED_PARAM_KEYS` counts 2 and `priority/state` counts 1 in `control-impl.ts`. `numRuns: 300` is in the property.
- No CHANGELOG entry: nothing spawns a priority AI yet, so nothing changes for players. No FIDELITY row: no divergence (see the interpretation notes).

### Mutations (made by hand, then reverted; each file compared equal to its backup)

- **The field table admits `cargodemandpaid`:** "refuses a cross-ship write of the paid flag" fails (round-2 R2-M1).
- **The field table admits `cargoDropped`:** "refuses a cross-ship write of the dropped-cargo record" fails.
- **`standDownEscorts` skips the actor** (the walk without the leader): the lone-leader case (round-3 R3-M5) and the group-order case fail.
- **The stand-down's `def` write passes a live-ship test** instead of `isValidInWorld`: "keeps the player's and a static id in def" fails with `expected [] to deeply equal [ 100, 3 ]` (round-5 LOW).
- **`appointGroupLeader` drops the leader-membership check:** the domain property fails. Counterexample: `[{"kind":"appointGroupLeader","actor":101,"id":null,"groupId":101,"leader":0}]`.
  - The first version of the property drew group ids uniformly and did not catch this mutant. Its group ids are now biased to the scene's two groups.
- **`isPersonality` accepts any length:** no test fails. This is expected: `setCommsPersonality` refuses a string over 128 code units itself, so the mutation cannot be observed. The accessor is the second line of defence.

## TDD (Tasks 2 and 3)

`workflow.tdd_mode` is false, so the classifier gate was not run.

- **Task 2 RED (`e97c41ca`):** 13 target tests fail.
  - Most fail with `TypeError: ... standDownEscorts is not a function`, `noteDistraction is not a function` or `isValidInWorld is not a function`.
  - The member record fails on the missing keys.
  - The same-tick cases fail on their assertions, because the scripted thinks faulted and saw the old state.
  - Semantic assessment: the target tests ran and failed because the behaviour was missing, not because of a fixture or syntax fault.
- **Task 2 GREEN (`07baaf98`):** 60 of 60.
- **Task 3 RED (`d89da52e`):** 5 target tests fail, on `appointGroupLeader is not a function` and the member record. The property fails with the same TypeError on its first sequence that holds the call.
- **Task 3 GREEN (`a88ab047`):** 143 of 143 across the verify files. The commit also replaced a hash-line helper that could never match (`hashWorld` returns a digest, not text) with a twin-world hash comparison, and added the group-id bias.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Two recording `ShipControl` fakes outside the plan's file list**
- **Found during:** Task 1 (typecheck)
- **Issue:** `tests/sim/ai/flight-script.test.ts` and `tests/sim/ai/test-pilot.test.ts` build `ShipControl` object literals. Every new member broke typecheck.
- **Fix:** each fake records the new members in the same commit that adds them.
- **Committed in:** `02efb000`, `07baaf98` and `a88ab047`

**2. [Rule 1 - Test bug] The `groups:` line read from `hashWorld`**
- **Found during:** Task 3 GREEN
- **Issue:** `hashWorld` returns a digest, so splitting it into lines found no `groups:` line.
- **Fix:** the test now checks three things: `serializeGroups(world.groups)`, which is the line the hash prints; that the hash moved; and that the hash equals a twin world whose record names the new leader from the start.
- **Committed in:** `a88ab047`

### Interpretation notes (no new locked decision)

- **Narrower value shapes than the plan's wording.** A cargo count must also be non-negative, and a role must also be non-empty. Both narrow only to what Oolite can write, and `key-decisions` states the reason. A wider value would be a cross-ship delete or a non-role.
- **"Live ship" means a live dynamic entity of kind `ship`** for the `writeShared` target, the walked escorts and the `noteDistraction` recipient. The player and the statics are never recipients.
- **`standDownEscorts` with target 0 or a non-uint32 is refused.** Otherwise every escort with no target would "lose" target 0 and get an event.
- **The walk counts only escorts on the actor's AI key** (D-22). Oolite's `escortGroup` holds every escort whatever its AI. In v2.4 every escort of a priority leader runs the priority AI, so nothing differs that can be seen.
- **The aggressor is cleared only together with the target** (`noteLostTarget`). An escort with another target keeps its aggressor and loses only the `def` entry (`:3521`).

**Total deviations:** 2 auto-fixed (1 blocking, 1 test bug). **Impact:** no scope change.

## Known Stubs

None. The four members have no production caller yet. Their consumers are plans 23-12, 23-15, 23-16, 23-20 and 23-22, as planned.

## Threat Flags

None. T-23-12 is mitigated as planned:
- the closed key and field tables, with a mutation-checked refusal for both `cargodemandpaid` and `cargoDropped`;
- writes only to a started live target on the same AI key;
- shape-checked values, never clamped;
- `standDownEscorts` only narrows.

T-23-13 holds: the stand-down posts at most one event per ship in the escort group, and the distraction posts one event per call.

## Open questions

- **Escort order.** `escortGroup.ships` in Oolite is insertion order. Wegolite uses formation slot, then id, which equals insertion order when slots are assigned in join order (plan 23-24's spawn). If a later plan reassigns slots, the stand-down's event order should be checked against an oracle fixture.

## Issues Encountered

- The session scratchpad is shared with the parallel executors. A draft test file there was overwritten by another agent's file of the same name. Nothing in the repository was affected, and the tests were written straight into the repository afterwards.

## User Setup Required

None.

## Next Phase Readiness

- Plan 23-11 can deliver the actor's own `shipTargetLost` from `standDownEscorts` inline. It is posted through `postAiEvent` to the actor's id.
- Plans 23-12, 23-15, 23-16, 23-20 and 23-22 can call `ctx.ctl.writeShared`, `appointGroupLeader`, `standDownEscorts` and `noteDistraction`.
- Plan 23-35 can use `isValidInWorld`, or its own view, for `def` writes.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Self-Check: PASSED

- FOUND: src/sim/world/control.ts, src/sim/world/control-impl.ts, tests/sim/world/control.test.ts, tests/sim/world/control-shared.property.test.ts
- FOUND (ancestors of HEAD): 02efb000, e97c41ca, 07baaf98, d89da52e, a88ab047
- `git rev-list --count f4d9509e..a88ab047` = 5
