---
phase: 23-priority-ai-traders-and-pirates
plan: 16
subsystem: sim/ai (priority AI configurations of the trader and escort reach)
tags: [priority-ai, oolite-port, replay, fast-check, configurations, witchspace, r2-h3, r2-m7, c4]
requires:
  - phase: 23-06
    provides: ShipControl.appointGroupLeader (not needed by the reach), writeShared
  - phase: 23-07
    provides: the trader, escort and group fixtures (not-profitable-jump, scan-ignores-pod, mother-attacked, mother-attacking, select-station-any/offender)
  - phase: 23-12
    provides: helpers (allied, isAggressive, isFighting, friendlyStation, cruiseSpeed, fineThreshold, targetOf, groupOf, leaderOf, escortGroupShips, targetIsWormhole), flags.ts, eval-replay.ts
  - phase: 23-14
    provides: the ws slot restore ([entry, destination, wormhole]), WorldView.hyperspaceMotor, the route conditions this plan's cuts sit behind
  - phase: 23-34
    provides: WorldView.defenseTargets, groupMembers, escortsOf, hasHostileTarget, groupLeader (weak)
  - phase: 23-35
    provides: setTarget(id, NO_ENTITY) as Oolite's script-side clear (R2-H3), offerToEscort's boolean
provides:
  - "src/sim/ai/priority/configurations.ts: CONFIGURATIONS (19 configurations by Oolite name, frozen), setWitchspaceRouteTo, Configuration"
  - "oolitePark (tests/sim/ai/priority/eval-replay.ts) decodes oolite_witchspaceDestination and oolite_dockingStation"
affects: [23-20, 23-22, 23-23, 23-25, 23-33]
actuals:
  tokens: 18900 # chars/4 over the realized diff (75586 chars)
  tasks: 3
  commits: 5 # git rev-list --count 8d372e0a..c4a5cd32 (task commits; the SUMMARY commit follows)
plan_head_before: 8d372e0a1b56abd5d87739d7508643c0fc767a36
plan_head_after: c4a5cd3259914550e95262959046ab79652e2219
tech-stack:
  added: []
  patterns:
    - "A tagged held target (none, ship, wormhole) read again after every control clear, so no decoded target survives a ctl call (write-through, R2-M7)"
    - "Configuration replays compare the ship sets in order, the scanner read's arguments, the defense-target writes and the comms calls besides the draws, parameters and cache"
key-files:
  created:
    - src/sim/ai/priority/configurations.ts
    - tests/sim/ai/priority/configurations.replay.test.ts
    - tests/sim/ai/priority/configurations.property.test.ts
  modified:
    - tests/sim/ai/priority/eval-replay.ts
key-decisions:
  - "An unset witchspace destination reads as system 0 in SelectWitchspaceDestination's preselection test, as Oolite's System.infoForSystem(galaxy, null) does (JS_ValueToInt32, OOJSSystem.m:1155-1180), and null != system.ID always holds; so an unset destination counts as preselected when system 0 is within the fuel"
  - "A system the view gives no distance for (distanceToSystem -1) counts as out of reach in setWitchspaceRouteTo and the preselection; Oolite's galaxy knows every system"
  - "system.stations is the live main station (one station per v2.4 system, as plan 23-14's FriendlyStationExists reads it)"
  - "LeaveEscortGroup is registered and changes nothing: its only caller, IsEscorting's left-behind branch, never runs in Wegolite, and no ShipControl member removes a ship from an escort group"
  - "EscortGroupLeader (offerToEscort's boolean, :4769-4793) is outside the trader and escort reach (pirate trees only; RESEARCH group B omits it): left deferred-23.1"
  - "The system-name comms param is the reference 'system:<id>' (the sim holds no names); no compiled template uses oolite_selectedWitchspaceDestination or oolite_selectedStation at the pin, so nothing is sent"
patterns-established:
  - "configurationNamed(name) reads the frozen registry by name in tests, so a missing configuration fails its own test rather than the file's import"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "A trader picks its outbound witchspace destination as Oolite does: setWitchspaceRouteTo, SelectWitchspaceDestination (draw :4336 over systemsInRange) and the Outbound choice replay every witchspace eval of the trader and escort fixtures"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/configurations.replay.test.ts#the outbound witchspace choice (trader/not-profitable-jump, :4320-4364)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/configurations.replay.test.ts#setWitchspaceRouteTo (:1242-1280)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The target, scanner and station configurations reproduce every recorded eval of the core, trader, escort and group fixtures (sets, draws, parameters, scanner arguments, defense targets, comms, cache); the unreached ones are pinned with the fixture that would reach them"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/configurations.replay.test.ts#every configuration over the trader, escort, group and core fixtures"
        status: pass
    human_judgment: false
  - id: D3
    description: "Target clears go through ctl.setTarget(self, NO_ENTITY) and the target is read again after a clear; the escort tree's scan ignores the unpowered; the :4233 draw precedes the friendliness test"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/configurations.replay.test.ts#configurationAcquireDefensiveEscortTarget (:4036-4081)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/configurations.replay.test.ts#configurationCheckScanner (:4203-4213)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/configurations.replay.test.ts#configurationSelectRandomTradeStation (:4227-4266)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The three cut configurations take Oolite's no-candidate path, and every configuration is total (200 cases each, every control call addressed to the actor)"
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/configurations.property.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "Lint, typecheck, the AI-zone guard and the full suite on the remote"
    verification:
      - kind: other
        ref: "docker compose run --rm lint (eslint and prettier on the plan files after the fix); docker compose run --rm typecheck; tests/guards"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test (snapshot c4a5cd32)"
        status: pass
    human_judgment: false
duration: about 45 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 16: Configurations of the trader and escort reach Summary

**The 19 priority-AI configurations the trader and escort trees reach, and `setWitchspaceRouteTo`, are ported from `oolite-priorityai.js` (pin 7437f22) into a frozen `CONFIGURATIONS` table and reproduce every recorded configuration eval of the core, trader, escort and group fixtures: the ship sets in order, the draws at `:4233`, `:4242`, `:4258` and `:4336`, the parameter and cache writes, the scanner's arguments and the defense-target writes. A trader picks its outbound system, its station and its target as Oolite does; the wormhole search and the two sun-skimming destinations are documented cuts.**

## Performance

- **Duration:** about 45 min
- **Started:** 2026-12-02T08:55Z (worktree base 8d372e0a)
- **Completed:** 2026-12-02T09:45Z
- **Tasks:** 3 of 3
- **Files:** 4 (3 created, 1 modified)

## Accomplishments

- **Witchspace (`:1242-1280`, `:4320-4364`, `:4685-4690`):** `setWitchspaceRouteTo` (null or negative: choose any; the current system: -1; strictly nearer than the fuel: that system; else the next system of `routeTo`, or -1 without a route, or none when the next is out of reach), `SelectWitchspaceDestination` (no motor: none; a preselected system other than the current one within the fuel is kept; else one draw over `systemsInRange` in the view's order), the Outbound choice and the witchpoint destination. The `ws` slot keeps its entry tick and wormhole entries when the destination is written.
- **Targets (`:3954-4200`):** `AcquireCombatTarget` (ally and cargo or buoy clears, the in-space return, defense targets in range with the out-of-range ones forgotten, then a fighting ship's target from the group and the escort group, each from the last), `AcquireDefensiveEscortTarget` (keep an aggressive target, else the leader's attacker, else each attacker of the leader's defense targets in turn, Oolite's loop that does not return), `AcquireOffensiveEscortTarget` (the leader's hostile target in range, added to the defense targets), `AcquireScannedTarget`. Every clear is `ctl.setTarget(self, NO_ENTITY)`, plan 23-35's script-side clear (R2-H3); a held wormhole counts as an in-space target that is never aggressive.
- **Scanner (`:4203-4214`):** `CheckScanner` reads `view.scanner(self, true)` for the escort tree (`oolite_flag_scanIgnoresUnpowered`) and stores the persistent `scan` slot; the match is forgotten.
- **Stations (`:4227-4266`, `:4433-4529`, `:4636-4645`, `:4710-4741`):** `SelectRandomTradeStation` with its three draw sites in order (the `:4233` draw before the friendliness test, pitfall C4), the main-planet, nearest-friendly, nearest and selected-station destinations, and the two docking-station setters.
- **Cuts (`:4532-4553`, `:4648-4671`):** `SetDestinationToNearestWormhole` (range 0, top speed, then its own position at 1 km: Oolite with an empty `system.wormholes`), `SetDestinationToSunskimStart` and `SetDestinationToSunskimEnd` (the no-sun path). `LeaveEscortGroup` (`:4821-4832`) changes nothing (see Decisions).

## Task Commits

1. **Task 1: the outbound witchspace choice end to end (tracer):** `b580f47e` (feat). Tracer gate: end-of-phase mode, automated-only `<verify>`; the verify was re-run before Task 2 and passed (13/13; the priority folder and the AI-zone guard 469/469).
2. **Task 2: targets, scanner and station configurations** (TDD): RED `09c6462b` (test), GREEN `9bde858f` (feat).
3. **Task 3: the cut configurations and the totality property** (TDD): RED `df037055` (test), GREEN `c4a5cd32` (feat).

## TDD

`workflow.tdd_mode` is false, so the classifier gate was not run; RED precedes GREEN for both TDD tasks.

- **Task 2 RED (`09c6462b`):** 28 of 45 failed, each with `Error: <name> is not registered` or the registry's key list (3 keys against 16). Semantic assessment: every target ran and failed because the configuration was missing; none on a fixture, load or syntax fault. The four unreached sweeps passed at RED (they assert zero recorded evals), as did the draw-site coverage check (it reads the fixtures) and the Task 1 cases.
- **Task 2 GREEN (`9bde858f`):** 47 of 47.
- **Task 3 RED (`df037055`):** 5 of 70 failed: the registry key list, the wormhole case and the two sun-skimming cases (`... is not registered`), and the cut-registration check. The 16 totality properties of the ported configurations passed at RED (200 cases each), as they should.
- **Task 3 GREEN (`c4a5cd32`):** 73 of 73 on the two plan files.

## Mutations (made by hand, run, reverted; each file compared equal to its backup)

| Mutation | Failing tests |
|----------|---------------|
| `systemsInRange` reversed (Task 1 acceptance) | both not-profitable-jump sweeps, the 0.75-draw case, the null/-1 route case (4) |
| The escort's unpowered flag ignored | the CheckScanner sweep, the scan-ignores-pod case |
| The friendliness test before the `:4233` draw | the C4 case |
| The target held across the ally clear (no re-read) | the write-through case (`setTarget 0` twice) |
| `headFor` addresses `setDesiredRange` to `NO_ENTITY` | the totality properties of SetDestinationToMainPlanet and SetDestinationToNearestFriendlyStation |
| The no-wormhole range of 1 km dropped | the wormhole case |

## Configurations without a recorded eval (plan 23-25's manifest)

No fixture of the core, trader, escort or group families records an eval of these; the replay sweep pins each as unreached with its reason, and each has cases read off Oolite's lines:

- `SetDestinationToMainPlanet`, `SetDestinationToSelectedStation`: `templateReturnToBase`'s approach branch (`:6230`, `:6238`, `:6317`, `:6325`); every recorded trader starts within scanner range of its station and docks.
- `SetDestinationToWitchpoint`: the trader's and escort's jump that waits for the witchpoint; no recorded jump flies to it.
- `LeaveEscortGroup`: unreachable (only `conditionIsEscorting`'s left-behind branch calls it).
- Cuts: `SetDestinationToNearestWormhole` (behind `conditionWormholeNearby`, false: no wormhole entities), `SetDestinationToSunskimStart` and `SetDestinationToSunskimEnd` (behind `conditionSunskimPossible` and `conditionReadyToSunskim`, false: no NPC sun-skimming). Plan 23-25's cut rows.
- Outside the reach: `EscortGroupLeader` (pirate trees, deferred-23.1), `SelectWitchspaceDestinationInbound` (`templateWitchspaceJumpInbound`, used by neither tree).

**R2-H3 note:** no recorded eval of the acquisition configurations clears a target (the fixtures' clears happen in responses and behaviours), so no nested self event is recorded inside them; the sets comparison would show any clear. The clear paths are covered by cases (cargo target, calm target, allied target) that assert `setTarget 0` through the control.

## Decisions Made

See `key-decisions`. None needs a new locked decision: the preselection reading is Oolite's own behaviour, and the unreachable `LeaveEscortGroup` difference is already the jumped-leader difference plan 23-33 records in the escort-release FIDELITY row.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The replay harness decoded neither the witchspace destination nor the docking station**
- **Found during:** Task 1 and Task 2
- **Issue:** `expectedAfter` throws for a parameter `oolitePark` does not decode; `oolite_witchspaceDestination` and `oolite_dockingStation` are written by these configurations.
- **Fix:** `oolitePark` decodes `ws[1]` (-1 as null) and the `dockingStation` entry (additive; the 23-12 and 23-14 replays pass unchanged). The replay test reads a recorded -1 destination as null, because the `ws` slot stores Oolite's null and -1 alike (plan 23-14).
- **Files modified:** `tests/sim/ai/priority/eval-replay.ts` (not in the plan's file list)
- **Commits:** `b580f47e`, `09c6462b`

**2. [Rule 3 - Blocking] No control member leaves an escort group**
- **Found during:** Task 2 (`LeaveEscortGroup`)
- **Issue:** `ShipControl` has no writer that removes a ship from its leader's escort group and its group, and `control*.ts` is outside this plan (another executor edits it in parallel).
- **Fix:** none needed for the reach: the only caller never runs in Wegolite (a jumped leader is retired and reads as no leader, plan 23-34). The configuration is registered, changes nothing, and is listed as unreachable for plan 23-25; the difference is the jumped-leader one in plan 23-33's escort-release row.
- **Commit:** `9bde858f`

**3. [Rule 1 - Lint] The property test awaited a synchronous `fc.assert` and read the vector through `Reflect.get` (`any`)**
- **Found during:** Task 3 (full lint)
- **Fix:** a synchronous assert and an `isVec3` guard.
- **Commit:** `c4a5cd32`

### Interpretation notes (for plan 23-25)

- `SelectWitchspaceDestination`'s preselection reads an unset destination as system 0 (Oolite's `JS_ValueToInt32(null)`); an explicit -1 written by `setWitchspaceRouteTo` for the current system is stored as the same -1, where Oolite would read the interstellar system info. In the reach only the Outbound path writes -1, and it does so only when home and destination differ, where `SelectWitchspaceDestination` is not called.
- `setWitchspaceRouteTo` and the preselection treat a system the view has no distance for (-1) as out of reach.
- `AcquireCombatTarget`'s not-in-space branch (`:3978-3982`) cannot occur: every valid entity the view knows is in space. A held wormhole is in space (`STATUS_EFFECT`) and never aggressive, so the escort configurations clear it and `AcquireCombatTarget` keeps it, as Oolite does.
- `SetDestinationToSelectedStation` skips a selected station that is no longer a body (Oolite reads the stale entity's position).
- Nothing is cloaked in Wegolite, so the `isCloaked` tests always pass.

**Total deviations:** 3 auto-fixed (2 blocking, 1 lint). **Impact:** one test-support file extended additively; no source outside the AI zone touched.

## Verification

- Local (Docker): `tests/sim/ai/priority` with `tests/guards/ai-zone.test.ts` (15 files, 529 tests) and `tests/guards` (38 files, 494 tests) pass; `typecheck` exits 0; ESLint and Prettier clean on the plan's files (the full `lint` run found the two Task 3 errors fixed in `c4a5cd32`).
- Remote full suite: snapshot `c4a5cd32` (equal to HEAD), `Test Files 396 passed | 1 skipped (397)`, `Tests 13082 passed | 83 skipped (13165)`, `exit=0 elapsed=376s`.
- QUAL-12: not due; only `src/sim/ai/**` and tests changed.
- No CHANGELOG entry (nothing spawns a priority AI yet) and no FIDELITY row (the cuts and the unreachable configuration are listed for plan 23-25; the jumped-leader difference is plan 23-33's row). No twin hash or golden re-pinned.

## Known Stubs

None that blocks the plan's goal. `configurationLeaveEscortGroup`, `configurationSetDestinationToSunskimStart` and `configurationSetDestinationToSunskimEnd` change nothing by design (unreachable or cut, documented above and in their comments, listed for plan 23-25's cut rows).

## Threat Flags

None. T-23-32 (totality, 200 cases per configuration, control calls addressed to the actor) and T-23-33 (draw counts and order per eval, the reversed-order mutation) are mitigated as planned.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Next Phase Readiness

- Plans 23-20 and 23-22 can take configurations from `CONFIGURATIONS` by Oolite name; plan 23-23 wires them into the trader and escort trees.
- Plan 23-25: the unreached and cut lists above for the manifest and the cut rows; `EscortGroupLeader` deferred-23.1.

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*

## Self-Check: PASSED

- FOUND: `src/sim/ai/priority/configurations.ts`, `tests/sim/ai/priority/configurations.replay.test.ts`, `tests/sim/ai/priority/configurations.property.test.ts`.
- FOUND on this branch (since 8d372e0a): `b580f47e`, `09c6462b`, `9bde858f`, `df037055`, `c4a5cd32`.
- Acceptance re-run: `configurations.ts` exists; the reversed `systemsInRange` mutation fails the replays; every configuration named in the frontmatter has a replayed eval or an unreached entry with its reason; the properties run `numRuns: 200`; `tests/guards/ai-zone.test.ts` passes; typecheck exits 0.
