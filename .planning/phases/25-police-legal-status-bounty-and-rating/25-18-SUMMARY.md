---
phase: 25-police-legal-status-bounty-and-rating
plan: 18
subsystem: sim/law, app/session, ui/docked, app/probe
tags: [law, contraband, legal-status, launch-question, fidelity, journey]
status: complete
requires:
  - 25-01 (markOffender, MAX_BOUNTY)
  - 25-03 (legal status word and the D-03 HUD line)
  - 25-13 (the station's hit mark and its offence handling)
  - 25-14 (the station's police launches and the launch block)
  - 25-16 (the docking computer's red-alert refusal, D-08)
provides:
  - manifestPenalty and restrictedGoods (Oolite's legalStatusOfManifest)
  - the export check at launch and the import check at docking, ORed into the status
  - the D-07 launch question (app layer, not saved, not hashed)
  - probe hud.contactKinds beside hud.contacts
affects:
  - every launch with restricted cargo (one more press)
  - every docking (an import check that adds nothing with the vendored data)
tech-stack:
  added: []
  patterns: [app-layer confirmation guard in front of a sim command, armed state keyed to the goods and the resulting number]
key-files:
  created:
    - src/sim/law/contraband.ts
    - src/app/launch-guard.ts
    - tests/sim/law/contraband.test.ts
    - tests/app/launch-guard.test.ts
    - tests/app/session/launch-guard-flow.test.ts
    - tests/e2e/law-journey.spec.ts
  modified:
    - src/app/session/sim-driver.ts
    - src/app/session/event-router.ts
    - src/app/session/station-controller.ts
    - src/app/session/save-controller.ts
    - src/app/session/context.ts
    - src/app/game-session.ts
    - src/app/probe.ts
    - src/app/session/probe-publisher.ts
    - src/main.ts
    - src/ui/station-model.ts
    - src/ui/docked.ts
    - index.html
    - tests/fixtures/probe-shape.json
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - .planning/todos/completed/2026-11-25-cargo-legality-penalties.md
decisions:
  - The launch question lives in the app layer (src/app/launch-guard.ts); the sim receives only a confirmed launch and keeps Oolite's rule (FIDELITY E-383, PROJECT.md Key Decisions row for D-07).
  - The question asks only when the penalty ORed into the status exceeds it, and a second press confirms only the goods and the number it named.
  - Leaving Home (another station screen, the chart, Save/Load), a docking, a launch and a Load forget the question; it has no time limit.
  - The probe publishes the scanner kind of each contact (hud.contactKinds), so a browser spec can count police ships.
metrics:
  duration: about 5 h
  completed: 2026-12-09
actuals:
  tokens: 129800
  tasks: 3
  commits: 7
plan_head_before: 46ad132586f709522641003b47021ba1467713d5
plan_head_after: 94d7accccb6eda8a1e8f4bb751df4f6ab460dff0
requirements-completed: [LAW-07]
---

# Phase 25 Plan 18: Contraband and the launch question Summary

Smuggling now costs a clean record, as in Oolite. At launch the main station checks the hold against the export rule, and at docking against the import rule. The penalty, legality times quantity, is ORed into the legal status. Before a launch that would raise the status, docked Home asks once (D-07). The phase's journey spec now shows the whole law loop in one flight: the smuggler's launch, three pulses into the station, Fugitive, police out of the slot, and Shift+C refused at red alert.

## What was built

- **`src/sim/law/contraband.ts`.** `manifestPenalty` is Oolite's `legalStatusOfManifest:export:` (`StationEntity.m:150-164`). It sums legality times quantity over the market; grams and kilograms count as units. `restrictedGoods` lists the goods that cost something, in catalogue order.
- **The two checks (`event-router.ts`, `checkManifest`).**
  - The `launched` case ORs the export penalty in before the hold becomes pods.
  - The `docked` case ORs the import penalty in after the pods merge back and before the fine. The LAW-02 order is now complete: unload, import check, fine, Home, docking autosave.
  - The vendored import legalities are all 0, so the docking check adds nothing today. `dock-fine.test.ts` proves it with other data.
  - The `trader-smuggler` role Oolite adds is the recorded D8 cut.
- **The question (`src/app/launch-guard.ts`, D-07).**
  - The sim driver's `drain()` filters a launch pressed on docked Home while the guard asks.
  - The first press shows "Restricted cargo: Slaves (10 t). Launching will make your legal status Offender (10). Press again to launch." in a `role="alert"` paragraph under the Launch button. The second press launches.
  - It asks only when `(status | penalty) > status`. The second press confirms only the goods and the number that were named.
  - Leaving Home (another station screen, the chart, Save/Load), a docking, a launch and a Load forget the question. New Game starts a fresh session context, so the question starts empty there too.
  - The question has no time limit and is neither saved nor hashed. A press during the pre-roll is never asked.
- **`LEGALITY_TITLES` doc.** The doc now says the penalty is applied. The four texts are unchanged; I checked them against the port.
- **Probe `hud.contactKinds`.** It sits beside `hud.contacts`, in the same order, and carries the HUD kind of each contact (`police`, `policeHostile`, ...). With it the journey can count police ships.
- **FIDELITY and PROJECT.md.**
  - E-382: faithful, the two checks, with an excerpt of `StationEntity.m:150-164`.
  - E-383: divergence, the question, with an excerpt of `PlayerEntity.m:6410-6416`. It quotes the new PROJECT.md Key Decisions row "Ask before a launch that raises the legal status through restricted cargo (D-07, Phase 25)".
  - E-190 is amended: the penalty its hover text names is applied since this plan.
  - The Wegolite line citations that this plan moved (event-router, station-controller, station-model, docked) were re-pointed.
- **The journey (`tests/e2e/law-journey.spec.ts`).**
  - Journey 1 uses the manual clock, traffic and AI, and a save with a docking computer. It covers:
    - the question, and the launch on the second press;
    - "Legal status: Offender" and F5 "Offender (10)";
    - a turn on the station's hull, 3 km out along the station's local X, and three pulses (2 x 61 + 1 ticks);
    - "Legal status: Fugitive";
    - F5 Fugitive with the export bits (10) and the hit mark (64) in its number, and the rating "Harmless   (0)";
    - more police contacts than before, within `2 x LAUNCH_DELAY_TICKS`;
    - Shift+C answered "Red Alert! Cannot engage docking computer.".
  - Journey 2 runs on the real clock with no hook. The first press writes no save, and the save taken before the launch still reads Clean.

## Checks (all real results)

| Check | Where | Commit | Result |
| --- | --- | --- | --- |
| Task 1 targeted (tests/sim/law, tests/app, tests/ui, tests/guards) | local Docker | 2924b096 | 116 files, 2,419 tests passed |
| `law-journey.spec.ts` (tracer gate) | remote | 2924b096 | 2 passed, exit 0, 30 s |
| Task 2 targeted (tests/app, tests/sim/law, tests/ui) | local Docker | 9a8d50cd (working tree) | 74 files, 1,864 tests passed |
| Property test, 1000 runs, against a mutation that confirms stale goods | local Docker | c70cc3b0 | the mutation fails (counterexample: a sale between the presses); the real code passes in about 1 s |
| Probe tests (probe-publisher, probe-shape-compare, e2e-budgets, tick-parity, death-twin, sim-driver, guards) | local Docker | 33664dc4 | 9 files, 275 tests passed |
| typecheck, lint | local Docker | every task | clean |
| `law-journey.spec.ts` and `probe-shape.spec.ts` | remote | 94d7accc | 2 passed, exit 0, elapsed 34 s (probe-shape 7 passed at 33664dc4) |
| **`verify-full`** | remote | **94d7accc** | `exit=0 elapsed=2355s snapshot=94d7accc`: unit suite `Test Files 487 passed, 1 skipped (488)`, `Tests 16346 passed, 173 skipped (16519)`; Chromium `197 passed (28.2m)`; seams `2 passed (45.4s)` |
| **`test:acceptance`** (20 seeds) | remote | **94d7accc** | `Tests 21 passed (21)`, `exit=0 elapsed=92s snapshot=94d7accc` |
| **`test:acceptance:collisions`** | remote | **94d7accc** | `Tests 21 passed (21)`, `exit=0 elapsed=96s snapshot=94d7accc` |
| FIDELITY contract (`OOLITE_SRC=/oolite`, 7437f22) | local Docker | 94d7accc | 24 passed (all of `tests/contract`: 73 passed at 9a8d50cd) |

Spec times against their budgets in the verify-full run:
- Journey 1: 15.6 s of 540 s (3 %).
- Journey 2: 21.8 s of 360 s (6 %).
- The in-flight probe shape: 21.5 s of 210 s.

No spec of this plan is above 60 %. The plan changes no render code, so the draw calls did not move, and `docs/PERFORMANCE.md` is unchanged.

## The frame of the phase

The eight folded todo items:

| Todo | Closed by |
| --- | --- |
| `2026-11-18-mutual-kill-credit-symmetry.md` | plan 25-01 (completed/) |
| `2026-12-06-group-leader-role-parameter.md` | plan 25-10 (completed/) |
| `2026-12-02-station-threat-assessment.md` | plan 25-12 (completed/) |
| `2026-12-02-ai-ship-status-launching-and-exiting.md` | plan 25-14 (completed/) |
| `2026-12-02-player-launch-and-dock-block-npc-launches.md` | plan 25-14 (completed/) |
| `2026-11-29-police-viper-flashers.md` | plan 25-17 (completed/) |
| `2026-11-25-cargo-legality-penalties.md` | plan 25-18 (completed/, this plan) |
| `2026-11-17-phase-16-review-info-items.md`, IN-04 only | plan 25-01; marked done there, the file stays pending for its other items |

Other checks:
- `2026-12-08-station-patrol-replacement.md` is pending, with its tripwire `tests/guards/station-patrol-tripwire.test.ts`.
- The AI oracle manifest has no open status: 260 port, 31 cut, 3 unreached.
- Every FIDELITY row from E-357 has its excerpt. The contract test checks that every Oolite citation has one, and it passed.

## TDD Gate Compliance

- **Task 1:** RED `8ae56cb1`, GREEN `2924b096`.
  - The flow tests failed on their planned assertions: the first press launched, and the status stayed 0.
  - `contraband.test.ts` and `launch-guard.test.ts` failed at import, because the modules did not exist yet (`tdd_mode` is false).
  - Two no-question cases passed at RED, as expected.
- **Task 2:** RED `3bdb6a2b`, GREEN `9a8d50cd`. 14 planned failures.
  - Two tests passed already at RED, because they hold before and after the change: the property test, and "an hour on Home". Neither was seen failing.
  - `c70cc3b0` raises the property to 1000 runs. At 60 runs it did not catch a mutation that confirms stale goods; at 1000 runs it does.
- **Task 3** is not TDD.

## Deviations from Plan

1. **[Rule 3] `hud.contactKinds` in the probe (Task 3).** The plan expected the probe's contacts to carry their kind. They are only ids (`ship`), so the journey could not count police ships. The probe now also publishes the HUD kind of each contact in a separate list. `hud.contacts` is unchanged, so no other spec moves.
   - Files outside the list: `src/app/probe.ts`, `src/app/session/probe-publisher.ts`, `src/main.ts` (its initial probe literal), and `tests/fixtures/probe-shape.json` (`contactKinds` added in all seven `hud` objects, mirroring `contacts`).
   - probe-shape passed on the remote and in verify-full.
2. **[Rule 3] Nine harnesses, not five.** The new required driver dep `onLaunchWarning` had to be added to more test harnesses than the plan named. Files outside the list:
   - `tests/app/session/legal-status-line.test.ts`
   - `tests/app/session/event-router-bounty.test.ts`
   - `tests/ui/station-status.test.ts` (`launchWarning: ""` in five model calls)
3. **The guard input has no `pressed` field.** `stepLaunchGuard` runs once per launch press, so the press is implied.
4. **The chart and the Save/Load screen also forget the question.** Both leave Home, as the plan's "leaving Home" asks. The plan named only the station screens.
5. **The E-382 range is `StationEntity.m:150-164`, not 150-165.** Line 165 at 7437f22 is blank after the closing brace, so the contract test refused it.
6. **Journey 1 places the ship instead of turning it with the keys.** The test hook puts the ship 3 km out on the station's local X, nose on the centre, so the beam meets the hull and not the slot. The F5 rating reads "Harmless   (0)", Oolite's format with the tally.
7. **Journey 1's save carries `EQ_DOCK_COMP`.** Without the device, Shift+C would answer "No docking computer fitted" before the law check. Journey 2 keeps the plain save.

## Notes for later plans

- **The human check (GPU browser on the remote) has not been done.** It needs: a fire on a trader in sight of a patrol, a kill of a pirate, and a fined docking.
- **The journey's police bound is `2 x LAUNCH_DELAY_TICKS` after the last pulse, a bound and not a measured time.** Firing on after the police are queued pushes the slot block further (`abortAllDockings`), so the spec releases the fire key after three pulses.
- **Any spec can now count contacts by kind through `hud.contactKinds`.**

## Known Stubs

None.

## Threat Flags

None. The warning text is written with `textContent` from catalogue names (T-25-49). The question has no time limit, and the property test covers random press, trade and screen sequences (T-25-50). Quantities from an edited save are bounded by the save schema, and `markOffender` clamps the status (T-25-48).

## Self-Check: PASSED

- The created files exist: `src/sim/law/contraband.ts`, `src/app/launch-guard.ts`, `tests/sim/law/contraband.test.ts`, `tests/app/launch-guard.test.ts`, `tests/app/session/launch-guard-flow.test.ts`, `tests/e2e/law-journey.spec.ts`, `.planning/todos/completed/2026-11-25-cargo-legality-penalties.md`.
- These commits are ancestors of HEAD: 8ae56cb1, 2924b096, 3bdb6a2b, 9a8d50cd, c70cc3b0, 33664dc4, 94d7accc.
- Acceptance checks:
  - `rg -c "Legal status: Fugitive" tests/e2e/law-journey.spec.ts` is 1.
  - `rg -c "does not apply the" src/ui/station-model.ts` is 0.
  - `save-controller.ts` contains `launchGuard`.
