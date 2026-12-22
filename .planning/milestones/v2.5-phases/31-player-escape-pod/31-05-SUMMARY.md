---
phase: 31-player-escape-pod
plan: 05
subsystem: input-session
tags: [escape-pod, eject, double-press, input-context, outfitting, hud-messages, tdd]

requires:
  - phase: 31-player-escape-pod plan 03
    provides: "the ejectEscapePod command, the escapePodLaunched and ejectRefused events, escapePodStatusFor, withoutEscapePod and StepOptions.escapePod"
  - phase: 31-player-escape-pod plan 01
    provides: "the station flow's docked arm and the save-controller deps the session harness builds"
provides:
  - "The double-press tracker in createInputState (options now and ejectAllowed; EJECT_DOUBLE_PRESS_MS 200, strict); createKeyboardInputSource passes the options through"
  - "The session builds the keyboard with ejectAllowed = the live mode is inFlight"
  - "StepOptionsInput.escapePod passed to StepOptions.escapePod; the sim driver fills it from escapePodStatusFor of the live profile on every step"
  - "escapePodLaunched routed to stationFlow, whose arm commits the profile without the pod"
  - "ejectRefused routed to hudMessages with EJECT_REFUSED_TEXT (No escape pod fitted. / Escape pod damaged.) for MESSAGE_DURATION_SECONDS"
  - "The InputContext escapeSequence, listed only on pause"
  - "EQ_ESCAPE_POD in VISIBLE_EQUIPMENT_KEYS right after EQ_FUEL_SCOOPS: F3 sells it and repairs it"
affects: [31-06, 31-07, 31-08]

actuals:
  tokens: 14130
  tasks: 3
  commits: 5
plan_head_before: 536cff005915b9b784a074a5ca012bf77a5397dd
plan_head_after: db711033e6522fe74efe318ada31e83902ded5bb

tech-stack:
  added: []
  patterns:
    - "Wall-clock input timing through an injected now(), so the tracker is tested on a manual clock"
    - "A session-level eject gate (ejectAllowed) beside the input context, because the launch already runs in the flight context"

key-files:
  created:
    - tests/input/eject-double-press.test.ts
    - tests/app/session/event-router-eject.test.ts
  modified:
    - src/input/keyboard.ts
    - src/input/actions.ts
    - src/app/session/start-session.ts
    - src/app/session/step-options.ts
    - src/app/session/sim-driver.ts
    - src/app/session/event-router.ts
    - src/sim/player/outfitting.ts
    - src/persistence/save.ts
    - src/app/session/probe-publisher.ts
    - tests/input/bindings.test.ts
    - tests/input/station-actions.test.ts
    - tests/app/session/sim-driver.test.ts
    - tests/app/session/step-options.test.ts
    - tests/app/session-order.test.ts
    - tests/ui/station-outfitting.test.ts
    - tests/sim/player/outfitting.test.ts

key-decisions:
  - "The tracker clears its armed deadline at every eject press before anything else, so a refused press (ejectAllowed false) and any second press disarm, as Oolite's escapePodKey_pressed = NO does"
  - "The eject command is pushed from the firing loop of keyDown, after the repeat, pause, context and text-field filters, so no separate repeat or screen rule is needed"
  - "EJECT_REFUSED_TEXT is typed on the event's own reason union (Extract<SimEvent, ...>), so a new reason fails to compile until it has a line"

patterns-established:
  - "An input context is named after Oolite's status (escapeSequence), never after the flight mode"

requirements-completed: [DEATH-02, DEATH-09]

coverage:
  - id: D1
    description: "A quick double Escape in flight with a working pod puts the session in the pod one step later, and the pod leaves the profile in the same step while every other key keeps its order"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/app/session/event-router-eject.test.ts#should put a session with a working pod in the pod one step later, and take the pod out of the profile"
        status: pass
      - kind: unit
        ref: "tests/app/session/sim-driver.test.ts#should hand the live profile's escape pod status to the next step, until the pod is damaged (DEATH-09)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Only Oolite's double press counts: 199 ms ejects, 200 ms disarms, a third press arms again; no count from repeats, while paused, on any screen or game over, while launching, or after a screen-closing Escape; blur, focus loss, context change and pause disarm"
    requirement: DEATH-09
    verification:
      - kind: unit
        ref: "tests/input/eject-double-press.test.ts#createInputState and the eject double press (D-10)"
        status: pass
      - kind: unit
        ref: "tests/input/bindings.test.ts#makes a quick double Escape in flight send one eject command and no pause toggle (D-10)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A refused double press shows No escape pod fitted. or Escape pod damaged. once for 4 s; a single Escape prints nothing"
    requirement: DEATH-09
    verification:
      - kind: integration
        ref: "tests/app/session/event-router-eject.test.ts#a double Escape without a working pod (D-09)"
        status: pass
      - kind: unit
        ref: "tests/app/session-order.test.ts#maps each of the 37 routed kinds to exactly one subscriber tuple"
        status: pass
    human_judgment: false
  - id: D4
    description: "The escapeSequence input context lets only pause through"
    requirement: DEATH-09
    verification:
      - kind: unit
        ref: "tests/input/eject-double-press.test.ts#should resolve only the pause key"
        status: pass
      - kind: unit
        ref: "tests/input/station-actions.test.ts#lists the escapeSequence context on pause and on no other action"
        status: pass
    human_judgment: false
  - id: D5
    description: "F3 sells the Escape Pod right after Fuel Scoops for 1,000 credits from raw tech level 6 (not 5), once per ship, for exactly 10,000 decicredits, and repairs a damaged pod from raw 5"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/ui/station-outfitting.test.ts#the Escape Pod at F3 (Phase 31, DEATH-02)"
        status: pass
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#the Escape Pod (Phase 31, DEATH-02)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/station.spec.ts (remote, 13 passed: the Lave lists unchanged)"
        status: pass
    human_judgment: false
  - id: D6
    description: "The two refusal lines are new newcomer text (D-09), to be checked by the reviewers and recorded in plan 31-08's FIDELITY row"
    verification: []
    human_judgment: true
    rationale: "Wording is a reviewer judgement; no test can decide whether the text is right for a newcomer"

duration: 77min
completed: 2026-12-18
status: complete
---

# Phase 31 Plan 05: The Pod at F3 and the Double Escape Summary

**F3 sells Oolite's Escape Pod right after Fuel Scoops; a double Escape within 0.20 s on the flight view sends `ejectEscapePod`, the station flow takes the used pod out of the profile at `escapePodLaunched`, and a refused double press says "No escape pod fitted." or "Escape pod damaged.".**

## Performance

- **Duration:** 77 min (of which about 25 min waiting for the shared remote machine)
- **Started:** 2026-12-18T21:04:22Z
- **Completed:** 2026-12-18T22:21:02Z
- **Tasks:** 3
- **Files modified:** 18 (2 created, 16 modified)
- **PLAN_START:** `536cff005915b9b784a074a5ca012bf77a5397dd`

## Accomplishments

- `createInputState(bindings, { now, ejectAllowed })` tracks the eject press as Oolite does (`PlayerEntityControls.m:1434-1463`): unarmed, a press arms until now + 200 ms; armed, a press disarms and sends the command only when strictly before the deadline. `clearAll`, a real `setContext` change and `setPaused(true)` disarm. The command is sent whatever the equipment; the refusal is the simulation's.
- The session gates the press on the live mode `inFlight` (`start-session.ts`), because the launch already runs in the `flight` input context.
- Every step hands `escapePodStatusFor(profile.equipment, profile.damagedEquipment)` to `StepOptions.escapePod`, beside the heat insulation.
- `escapePodLaunched` is routed to the station flow, whose arm commits `withoutEscapePod(profile)` (Oolite's removal at the launch, `PlayerEntity.m:5883`); no save (D-12). Plan 31-06 adds the rest of the arm.
- `ejectRefused` is routed to the HUD messages with `EJECT_REFUSED_TEXT`.
- The `escapeSequence` input context exists and lists only `pause`.
- `EQ_ESCAPE_POD` is on the F3 list after `EQ_FUEL_SCOOPS`; the docs that deferred the sale (outfitting.ts three places, save.ts, probe-publisher.ts) now say F3 sells all eight single-instance keys.

## Task Commits

1. **Task 1 (tracer): a double Escape with a working pod ejects the session's ship** - `02c5469a` (feat)
2. **Task 2: where the press counts, and what a refused double press says** - `2249df5c` (test, RED), `3641c9b8` (feat, GREEN)
3. **Task 3: the Escape Pod at F3** - `f280ac28` (test, RED), `db711033` (feat, GREEN)

## Verification Results

| Check | Where | Result |
| ----- | ----- | ------ |
| Task 1 set: `tests/input`, `event-router-eject`, `sim-driver`, `step-options`, `session-order`, `tests/guards` | local, the `02c5469a` tree | 56 files, 1,025 tests passed (the tracer gate, before Task 2) |
| Task 2 set: `tests/input`, `tests/app` | local, the `3641c9b8` tree | 72 files, 1,949 passed, 1 skipped |
| Task 3 set: `station-outfitting`, `tests/sim/player`, `station-controller`, `tests/persistence`, `tests/guards` | local, the `db711033` tree | 65 files, 1,318 passed |
| `docker compose run --rm lint`, `typecheck` | local, after each task | exit 0 |
| Full Vitest suite `wegolite-remote-run.sh run --rm test` | remote, `db711033` | 558 files passed, 1 skipped; 18,603 tests passed, 176 skipped; exit 0 |
| `wegolite-remote-run.sh run --rm verify` | remote, `db711033` | exit 0 (871 s) |
| `e2e`: `npm run build:e2e && npx playwright test tests/e2e/station.spec.ts` | remote, `db711033` | 13 passed; exit 0 (the Lave lists did not change) |
| Preservation gate: no diff in `package.json`, lockfile, `tests/golden`, `src/content/generated`, `CHANGELOG.md` since PLAN_START | local | exit 0 |

No hash, golden, twin or fixture moved. `dead-mode-gates` needed no re-pin: the start-session gate is a positive comparison.

Guard mutations, each applied, observed and reverted:

| Mutation | Failing cases |
| -------- | ------------- |
| The `escapePodLaunched` arm's `commitProfile` call removed | "take the pod out of the profile" (the profile still holds 4 keys) |
| The deadline compared with `<=` | "exactly 200 ms apart" and "a late second press only disarms" |

## Acceptance criteria

- Task 1: the test file exists; `ejectEscapePod` in `keyboard.ts` 1; `escapePodStatusFor(` outside comments in `sim-driver.ts` 1; `ejectAllowed` in `start-session.ts` 1; `no escape pod exists` in `bindings.test.ts` 0 (exit 1); `escapePodLaunched` in `event-router.ts` 4. PASS.
- Task 2: `"escapeSequence"` in `actions.ts` 2; `No escape pod fitted\.` in `event-router.ts` 1; `ejectRefused` 4. PASS.
- Task 3: the multiline `EQ_FUEL_SCOOPS` then `EQ_ESCAPE_POD` count 3; `in Phase 31` in `outfitting.ts` 0 (exit 1); the `notOffered` list keeps `EQ_SHIELD_BOOSTER` then `EQ_FUEL_INJECTION` (count 1). PASS.

## Save format

Unchanged. `src/persistence/save.ts` changed in one comment only; the save fields, the format number and the allow-lists are as they were (the pod key was already allowed since Phase 27).

## TDD notes

- **Task 2 RED.** The tracker cases passed on their first run: the Task 1 tracer already held the tracker, as the plan's task order makes it ("fix whatever tracker case fails"). They discriminate by the mutation above. The five RED failures were the `escapeSequence` cases, the routing table and the two refusal lines. Evidence: `-t "should resolve only the pause key" --reporter=tap-flat`, `RED_EVIDENCE_OK`, expected the pause toggle, actual false. The refusal-line run itself was refused by the TAP adapter (a multi-line `expected` block), so the single-line target was used, as in plan 31-03.
- **Task 3 RED.** `-t "lists the pod right after Fuel Scoops" --reporter=tap-flat`: `RED_EVIDENCE_OK`, expected index 2, actual -1 (no pod row). Nine cases failed in all. The sim-side repair case passed already: `checkRepair` does not read the visible list.

## Decisions Made

- The tracker clears its deadline at every eject press first, so any second press and any refused press disarm.
- The command is pushed from `keyDown`'s firing loop, after its repeat, pause, context and text-field filters, so a held key, a pause and every screen context need no rule of their own.
- `EJECT_REFUSED_TEXT` is keyed on the event's reason union, exhaustive like `DOCK_DENIED_TEXT`.

## Deviations from Plan

None in behaviour or scope. Two notes:

- The plan's acceptance for `escapePodLaunched` says "at least 3"; it is 4 (the two tables, the arm and the doc line above the station flow).
- The plan's `<read_first>` lines were read where the symbols had moved since `ffb8c315`.

**Total deviations:** 0. **Impact on plan:** none.

## Issues Encountered

None. The remote runs queued behind plan 31-04's runs on the shared machine; none timed out.

## Known Stubs

- `src/app/session/event-router.ts`, the `escapePodLaunched` arm: it only commits the profile without the pod. The text "Escape sequence active.", the `escapeSequence` input context, the target reset and the pose collapse are plan 31-06's, as the plan states.

## Notes for Later Plans

- Plan 31-06 sets the input context to `escapeSequence` at the eject; that context change disarms the tracker, and the gate `ejectAllowed` keeps any later press from counting while the mode is `escapePod`.
- No CHANGELOG entry here, by the plan: plan 31-06 writes one entry for the loop.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Plans 31-06 and 31-07 can build the ride's texts, the input context switch, the HUD and the camera on a session that ejects from the keyboard and sells the pod at F3.

## Self-Check: PASSED

- Created files found: `tests/input/eject-double-press.test.ts`, `tests/app/session/event-router-eject.test.ts`.
- Commits found on the branch: `02c5469a`, `2249df5c`, `3641c9b8`, `f280ac28`, `db711033`.

---
*Phase: 31-player-escape-pod*
*Completed: 2026-12-18*
