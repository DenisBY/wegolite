---
phase: 31-player-escape-pod
plan: 03
subsystem: sim-player
tags: [escape-pod, eject, rescue, ident, immunity, rng, guards, tdd]

requires:
  - phase: 31-player-escape-pod plan 02
    provides: "enterDocked(state, layout, via, clockDelta), the one docked entry the rescue goes through"
provides:
  - "src/sim/player/escape-pod.ts: ejectEscapePod, rescueClockDelta, rescueDeltaForDraw, ESCAPE_SEQUENCE_TICKS (1200), ESCAPE_EXPLOSION_TAIL_TICKS (180), ESCAPE_RESCUE_TICKS (1380), ESCAPE_POD_ENERGY (25)"
  - "The command ejectEscapePod, handled by stepSim before stepFlight, after the tick's start reads, the sanitiser and the dt check"
  - "The events escapePodLaunched and ejectRefused (reasons noPod, podDamaged)"
  - "EscapePodStatus, escapePodStatusFor and withoutEscapePod in src/sim/player/outfitting.ts; StepOptions.escapePod; FlightTickFacts.escapeRescue; requireStepDt"
  - "The rescue on tick E+1380 (forward shot timer >= 1,380 at the start of the tick) through enterDocked with via escapePod"
  - "The pod branch of updateIdentTarget (optional trailing dt and podStartPosition) and the ledger's skip of a player in the pod"
  - "The escape-pod review paragraph of tests/guards/dead-mode-gates.test.ts"
affects: [31-04, 31-05, 31-06, 31-07, 31-08]

actuals:
  tokens: 31567
  tasks: 3
  commits: 4
plan_head_before: 1da03dc116613ca057022a231020651cfaaf3c89
plan_head_after: 470620095414fd6db2b15120944e9afeb3fb8fed

tech-stack:
  added: []
  patterns:
    - "A start-of-tick block in stepSim for state changes that need the combat state and the world, behind one shared guard (sanitiser, then the dt check)"
    - "A keyed, stateless draw: forkSeed(worldSeed, PLAYER_ID, purpose) mixed with the tick that decides it (the dockFineDraw shape)"
    - "A case that shows something does not happen in the pod is paired with the same setup in flight, where it does"

key-files:
  created:
    - src/sim/player/escape-pod.ts
    - tests/sim/escape-pod.test.ts
    - tests/sim/escape-pod-rescue-draws.test.ts
    - tests/contract/escape-explosion-tail.test.ts
  modified:
    - src/sim/sim.ts
    - src/sim/flight/step.ts
    - src/sim/flight/state.ts
    - src/sim/combat/step.ts
    - src/sim/combat/ident.ts
    - src/sim/combat/ledger.ts
    - src/sim/player/outfitting.ts
    - src/sim/commands.ts
    - src/sim/events.ts
    - src/sim/rng.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/guards/escape-pod-mode-tripwire.test.ts
    - tests/guards/v25-seams-tripwire.test.ts
    - tests/guards/damaged-equipment-in-use.test.ts
    - tests/sim/combat/ledger.test.ts
    - tests/sim/player/outfitting.test.ts

key-decisions:
  - "The ride timer is combat.shotTicks.fore, read live after the eject block and compared with >= at the start of a tick; no new hashed field, no snapshot bump (D-13)"
  - "The rescue's clock advance is keyed on the eject tick E, recovered as the rescue tick minus the timer; no field stores E"
  - "The eject tick drains no other command and reads no control intent: stepFlight and the combat step already see the pod on tick E"
  - "The four shot timers are reset in a loop over FACINGS, because the broadside-unreachable guard reads an object literal with port and starboard written from 0 as a weapon-mount write"
  - "In the pod, identLost is posted only when the pod's own move or the target's own Newtonian velocity carried a still-existing target out of scanner range (Oolite's frame order); every other drop is silent"

patterns-established:
  - "Pod gates are positive comparisons with \"escapePod\", so no pin of dead-mode-gates moves"
  - "A literal that mirrors compiled content is pinned by a contract test under tests/contract"

requirements-completed: [DEATH-02, DEATH-09]

coverage:
  - id: D1
    description: "An eject in flight with a working pod puts the player in the pod on tick E, the pod rides to tick E+1379 and tick E+1380 docks it through enterDocked with via escapePod, full shields and energy and the rescue's clock advance"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/escape-pod.test.ts#should eject on tick E, ride to tick E+1379 and dock on tick E+1380 with the rescue's clock advance"
        status: pass
    human_judgment: false
  - id: D2
    description: "The eject writes Oolite's values in Oolite's order: pose offset by the hull box, speed and rates 0, torus off, countdown cleared with no cancel event, drift 15 up and 90 back, hold empty, legal status 0, energy 25, four shot timers 0, view fore, ident lock kept"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/sim/escape-pod.test.ts#ejectEscapePod, in Oolite's order (DEATH-02, PlayerEntity.m:5806-5926)"
        status: pass
      - kind: integration
        ref: "tests/sim/escape-pod.test.ts#the end of the eject tick E"
        status: pass
    human_judgment: false
  - id: D3
    description: "The eject is refused with noPod or podDamaged in flight and is silent while docked, launching, dead, riding the pod and on a step without combat, world or dock geometry; a refused tick differs from the same tick without the command by the one event"
    requirement: DEATH-09
    verification:
      - kind: integration
        ref: "tests/sim/escape-pod.test.ts#the eject command where no pod launches (D-09, DEATH-09)"
        status: pass
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#escapePodStatusFor (DEATH-09, D-09)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Nothing reaches the player in the pod: no laser hit, no collision, no ledger record, no death on the tick another ship's lethal shot resolves or during a whole ride under fire"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/escape-pod.test.ts#the pod's immunity (D-05: Oolite's pod cannot collide)"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/ledger.test.ts#applyLedger records on the player (Phase 31, D-05)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The ident lock in the pod is kept while valid, cleared at the rescue, reported lost for the pod's drift and the target's velocity, dropped silently for a thrust departure and a kill, and nothing is acquired"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/escape-pod.test.ts#the ident lock in the pod (Oolite runs doBookkeeping:, never updateTargeting)"
        status: pass
    human_judgment: false
  - id: D6
    description: "The rescue advance is 43,200 s plus 0 to 127 steps of 5,400 s, both ends drawn, from the rescue stream keyed on the eject tick; the explosion tail equals the compiled effect's duration"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/sim/escape-pod-rescue-draws.test.ts"
        status: pass
      - kind: unit
        ref: "tests/contract/escape-explosion-tail.test.ts"
        status: pass
    human_judgment: false
  - id: D7
    description: "The eject and the rescue run after the sanitiser and the dt check: an eject on a poisoned pose acts on the sanitised one, and a bad dt throws before anything changed"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/escape-pod.test.ts#the order of the eject and the rescue in the tick"
        status: pass
    human_judgment: false

duration: 53min
completed: 2026-12-18
status: complete
---

# Phase 31 Plan 03: Eject, Ride and Rescue in the Simulation Summary

**The escape pod works end to end in `stepSim`: `ejectEscapePod` in Oolite's order, a ride timed by the forward shot timer, immunity from every hit, a faithful ident lock, and a rescue on tick E+1380 through `enterDocked` with Oolite's 12 h to 8.4 day clock advance from the keyed "rescue" stream.**

## Performance

- **Duration:** 53 min
- **Started:** 2026-12-18T20:05:09Z
- **Completed:** 2026-12-18T20:59:06Z
- **Tasks:** 3
- **Files modified:** 20 (4 created, 16 modified)
- **PLAN_START:** `1da03dc116613ca057022a231020651cfaaf3c89`

## Accomplishments

- `src/sim/player/escape-pod.ts` holds the eject (`launchEscapeCapsule`, `PlayerEntity.m:5806-5926`), the rescue's clock rule (`43200 + 5400 * (draw & 127)`, `:5830`) and the ride's tick constants.
- `stepSim` handles the eject and the end of the ride in one block before `stepFlight`, behind one shared guard (the sanitiser, then the dt check). The world step and the combat bookkeeping (without the cabin heat) run for the pod; `stepFlight` coasts the pod and docks it through `enterDocked`.
- Nothing reaches the pod: the shot-target, collider and blast gates already fail closed, and the ledger now skips a player in the pod.
- The pod branch of `updateIdentTarget` follows Oolite's frame order (cause table below).
- Guards: every negative mode gate has a verdict for the pod, the mode tripwire is narrowed to files outside `src/sim`, seam rule (b) is retired and the "rescue" purpose is allowed in its one consumer.
- No hash, golden, twin or fixture moved.

## Task Commits

1. **Task 1 (tracer): End-to-end eject, ride, rescue through stepSim** - `5f11bb8f` (feat)
2. **Task 2: Oolite's eject order, the refusals and the pod's immunity** - `bf040c90` (test, RED), `2c35cfc5` (feat, GREEN)
3. **Task 3: The rescue clock follows Oolite's rule from the rescue stream** - `47062009` (test)

## Verification Results

| Check | Where | Result |
| ----- | ----- | ------ |
| Task 1 set: `tests/sim tests/guards tests/golden tests/app/session/tick-parity.test.ts` | remote, `5f11bb8f` | 340 files, 10,332 tests passed, exit 0 (the tracer gate, before Task 2) |
| Full Vitest suite `wegolite-remote-run.sh run --rm test` | remote, `47062009` | 556 files passed, 1 skipped; 18,565 tests passed, 176 skipped; exit 0 |
| 20-seed acceptance `npm run test:acceptance` | remote, `2c35cfc5` | 21 tests passed, exit 0 |
| Collisions acceptance `npm run test:acceptance:collisions` | remote, `2c35cfc5` | 21 tests passed, exit 0 |
| `docker compose run --rm lint`, `typecheck` | local, `47062009` tree | exit 0 |
| Preservation gate (package files, goldens, generated content, `src/app`, `src/render`, `src/input`, `src/sim/dock`, `docked-entry.test.ts`) against PLAN_START | local | exit 0 |
| `tests/sim/combat/ident.test.ts` unchanged against PLAN_START | local | exit 0 |

`2c35cfc5` is the last commit that changes `src/`; `47062009` adds tests only, so the acceptance results hold for the final tree. No traffic run is owed: nothing under `src/sim/npc/**` or `src/sim/world/**` changed. No threshold or detector changed.

Guard mutations, each applied, observed and reverted:

| Mutation | Failing cases |
| -------- | ------------- |
| Strict `>` in the rescue test | the tracer (no `docked` on tick E+1380) |
| Timer read before the eject block | the tracer (docked on tick E) |
| Eject after the shot resolution | the same-tick lethal shot case, and 7 more |
| No sanitiser before the eject | the poisoned-pose case |
| dt check left to `stepFlight` | the four eject dt cases and the rescue-tick dt case |
| Guard only on a tick with the eject command | the rescue-tick dt case |
| Pod branch of `updateIdentTarget` removed | thrust, destroyed (drift and velocity still pass) |
| Validity cut to the target's existence | drift, velocity, thrust |
| Drop whatever the validity | held-lock, drift, velocity, thrust, destroyed |
| End-of-tick pod position | drift (velocity and thrust still pass) |
| Position not passed from `stepSim` | drift, velocity |
| Silent drop of every invalid lock | drift, velocity |
| `identLost` whenever the target exists | thrust |
| Velocity back-out removed | velocity (drift and thrust still pass) |
| Back-out with the total velocity | thrust (drift and velocity still pass) |
| Rescue draw keyed on the rescue tick | the keyed case, the tracer, the keyed boundary case |
| 127 parts, or no tick key | boundary, property, scan and keyed cases |

## The negative mode gates, reviewed for the pod

The lines are those of commit `ec12eb54`. The paragraph in `tests/guards/dead-mode-gates.test.ts` is the source.

| Gate | Verdict |
| ---- | ------- |
| `src/sim/flight/controller.ts:92` | stops: no control intent in the pod (D-03) |
| `src/sim/flight/launch.ts:104` | stops: no launch from the pod |
| `src/sim/flight/step.ts:267`, `:308` (two) | stop: no docking computer, no jump |
| `src/sim/flight/step.ts:518` | passes: the clock runs through the ride |
| `src/sim/dock/step.ts:177`, `src/sim/dock/computer.ts:59` | stop: the rescue docks through the pod branch only |
| `src/app/session/start-session.ts:465`, `:1043`, `:1070` | stop: launch pre-roll, Launch and refuel buttons |
| `src/app/session/save-controller.ts:238`, `:857`, `src/persistence/autosave.ts:101` | stop: the pod is never saved (D-12) |
| `src/ui/station-tabs.ts:151`, `src/ui/station-nav.ts:173` | stop |
| `src/app/hints.ts:246` | passes: marks the launch hint seen |
| `src/app/hints.ts:256`, `:260` | stop: no in-flight hints (D-04) |
| `src/sim/npc/proximity.ts:375` | rewrite: plan 31-04 pushes the pod's body with `canCollide: false` |
| `src/app/session/station-controller.ts:875`, `:1036`, `:1088`, `:1113`, `:1205` | stop |
| `src/app/session/sim-driver.ts:489` | passes (benign): the ride steps at `:482-484` |
| `src/app/session/sim-driver.ts:711` | passes: the manual-clock hook runs the ride |
| `src/app/session/flight-start.ts:162` | stops |
| `src/app/session/probe-publisher.ts:242`, `:273`, `:303`, `:339`, `:366` | stop: no test spawn hook during the ride |
| `src/sim/world/departure.ts:1013` (and `:1313`) | passes: the pod is in the departure checks as any undocked ship |
| `src/sim/combat/ident.ts:231` | stops: no ident step in the pod |
| `src/sim/combat/step.ts:1518-1519` | passes: the post-world ident call, with the pod rule below |
| `src/sim/combat/death.ts:94` | stops: `killPlayer` is never reached from the pod (D-11) |
| `src/app/session/probe-publisher.ts:590` (positive ternary) | passes (benign) |
| `src/sim/world/control-impl.ts:287` (positive ternary) | passes (benign): the pod keeps `playerLaw` |

## The ident lock in the pod

Oolite's escape sequence runs `doBookkeeping:` and never `updateTargeting` (`PlayerEntity.m:2419-2425, 3222-3227, 3417`).

| Cause of the loss | Oolite | Wegolite |
| ----------------- | ------ | -------- |
| The pod's own move | "target-lost" | `identLost` |
| The target's own Newtonian velocity | "target-lost" | `identLost` |
| The target's own thrust move | silent | silent |
| The target removed or destroyed | silent | silent |

Rule: `identLost` is posted, only while ident is engaged, when the target still exists and its position minus its own Newtonian velocity x `dt` lies within scanner range (inclusive) of the pod's start-of-tick position, which `stepSim` copies before the eject.

Five residuals of tick granularity remain. They are a divergence for plan 31-08's FIDELITY row on the pod's target-lost frame order:

- (a) a tick in which the pod's move and the target's own move cross the range together;
- (b) a velocity or position change after the drift stage of the same tick (a collision's response, a blast push);
- (c) a target that crossed inward by its own velocity in the previous tick: Oolite drops it silently, Wegolite keeps it;
- (d) a target carried out of range by its own velocity and back before Oolite's next range check: Oolite keeps it, Wegolite drops it with `identLost`;
- (e) a position forged outside the simulation: Oolite would report it, Wegolite reads it as a move of the target's own.

The doc of `updateIdentTarget` carries the same table and list. It names plan 31-08's row without an E-number, which plan 31-08 assigns.

## Flagged assumption (DEATH-09)

The silent refusals (docked, launching, dead, in the pod) rest on Oolite polling the eject key only in the in-flight poll: `PlayerEntityControls.m:1434-1463` is reached from `pollFlightControls` (`:658-663`) and from nowhere else. Its `hasEscapePod` test at `:1439` is also why a damaged pod does not launch. Oolite prints nothing for a missing or damaged pod; the `ejectRefused` events are Wegolite's own (D-09), for plan 31-05 to route.

## Decisions Made

- The eject tick ignores every other command and the control intent of that tick, because `stepFlight` and the combat step run after the eject and see the pod. A test pins it.
- `requireStepDt` is exported from `src/sim/flight/step.ts`, so the pod block and `stepFlight` share one dt check and one message.
- `rescueDeltaForDraw` holds a draw outside [0, 1) to the nearest end, so the advance is always an integer in the range (T-31-06).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The broadside-unreachable guard read the shot-timer reset as a weapon write**
- **Found during:** Task 1
- **Issue:** `combat.shotTicks = { fore: 0, aft: 0, port: 0, starboard: 0 }` in `escape-pod.ts` matched the guard's "port or starboard mount written from 0" rule.
- **Fix:** the reset is a loop over `FACINGS`; the guard is unchanged.
- **Files modified:** `src/sim/player/escape-pod.ts`
- **Committed in:** `5f11bb8f`

**2. [Rule 1 - Bug] Oolite line numbers in the plan were off by a few lines**
- **Found during:** Task 1
- **Issue:** the checkout has the hull offsets at `PlayerEntity.m:5850-5853`, the stop at `:5865-5870`, the launch vector at `:5877-5880`, the hold at `:5910`, the energy at `:5912`, the message at `:5913`, the shot timers at `:5918-5921`, and the departure check at `DockEntity.m:939`.
- **Fix:** the code comments and the guard paragraph cite the checkout's lines.
- **Committed in:** `5f11bb8f`

### TDD notes

- **Task 2 RED evidence.** The full run of both files (exit 1, 5 failing of 111: the thrust departure, the destroyed target and the three ledger cases) holds multi-line diffs that the TAP adapter refuses, so the target case was rerun alone with `-t "under its own thrust" --reporter=tap-flat`: `RED_EVIDENCE_OK`, expected 0 `identLost`, actual 1.
- **Task 3 has no GREEN commit.** The tracer of Task 1 already held `rescueClockDelta` and the constants, as the plan's task order makes it, so Task 3's cases passed on their first run. Each is shown to discriminate by its mutation (table above).
- The tracer gate ran on the remote. Task 2's tests were written while it ran; nothing of Task 2 was committed before it passed.

**Total deviations:** 2 auto-fixed (1 blocking, 1 citation fix). **Impact on plan:** none on behaviour or scope.

## Issues Encountered

None.

## Notes for Later Plans

- `stepSim` posts `legalStatusChanged` on tick E when the eject clears a status whose word is not "Clean", and on the rescue tick when the rescue clears one picked up during the ride. The app's `announceLegalStatus` is flight-only; plans 31-05 to 31-07 decide what the pod shows.
- The doc of `FlightState.doppelgangerId` still says Phase 31 must clear the id; plan 31-04 owns it.
- Out of scope, not fixed: the header of `tests/sim/v6-player-cadence.test.ts` still says the world steps only while launching or in flight and that the escape-pod mode has no defined step.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 31-04 can spawn and explode the doppelganger in the pod block (tick E+1200 by the same timer) and rewrite `npc/proximity.ts:375`.
- Plans 31-05 and 31-06 can route `escapePodLaunched` (with `withoutEscapePod`) and `ejectRefused`, and pass `StepOptions.escapePod` from `escapePodStatusFor`.
- DEATH-02 and DEATH-09 are met at the simulation boundary only; the key, the HUD, the camera and the texts are plans 31-05 to 31-07.

## Self-Check: PASSED

- Created files found: `src/sim/player/escape-pod.ts`, `tests/sim/escape-pod.test.ts`, `tests/sim/escape-pod-rescue-draws.test.ts`, `tests/contract/escape-explosion-tail.test.ts`.
- Commits found on the branch: `5f11bb8f`, `bf040c90`, `2c35cfc5`, `47062009`.
- `requirements.ready-ids` reports DEATH-02 and DEATH-09 blocked (shared with plans 31-04 to 31-08), so `REQUIREMENTS.md` is not marked by this plan.

---
*Phase: 31-player-escape-pod*
*Completed: 2026-12-18*
