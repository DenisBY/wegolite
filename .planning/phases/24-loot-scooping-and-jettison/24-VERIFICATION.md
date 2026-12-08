---
phase: 24-loot-scooping-and-jettison
verified: 2026-12-08T09:50:00Z
status: passed
score: 4/4 must-haves verified
covered_files:
  - ".planning/phases/24-loot-scooping-and-jettison/24-01-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-01-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-02-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-02-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-03-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-03-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-04-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-04-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-05-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-05-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-06-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-06-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-07-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-07-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-08-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-08-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-09-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-09-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-10-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-10-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-11-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-11-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-12-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-12-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-13-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-13-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-14-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-14-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-15-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-15-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-16-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-16-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-17-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-17-SUMMARY.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-18-PLAN.md"
  - ".planning/phases/24-loot-scooping-and-jettison/24-18-SUMMARY.md"
  - "src/app/jettison-guard.ts"
  - "src/app/session/event-router.ts"
  - "src/app/session/save-controller.ts"
  - "src/persistence/autosave.ts"
  - "src/persistence/save.ts"
  - "src/sim/ai/priority/behaviours-pirate.ts"
  - "src/sim/ai/priority/conditions-pirate.ts"
  - "src/sim/combat/collide.ts"
  - "src/sim/combat/jettison.ts"
  - "src/sim/combat/scoop.ts"
  - "src/sim/economy/cargo.ts"
  - "src/sim/npc/behaviours/collect.ts"
  - "src/sim/player/outfitting.ts"
  - "src/sim/world/eject.ts"
  - "src/sim/world/npc-hold.ts"
  - "src/sim/world/ship-field.ts"
  - "src/sim/world/step.ts"
  - "src/ui/flight-status.ts"
  - "src/ui/status-panel.ts"
covered_digest: "v4:sha256:757d9327e11eba8e7d02084d2c5eaf219397fff63712e0ce02b58c7821183145"
behavior_unverified: 0
overrides_applied: 0
---

# Phase 24: Loot, Scooping and Jettison Verification Report

**Phase Goal:** Cargo changes hands as in Oolite: the player buys Fuel Scoops and scoops the pods destroyed ships leave, each carrying a commodity, jettisons cargo to buy off a pirate, pirates collect loot, and scooped pods are held as Oolite holds them until docking and survive save and load in schema v6.
**Verified:** 2026-12-08 (HEAD 10bbb652)
**Status:** passed
**Re-verification:** No, initial verification

The verdict rests on the code at HEAD, read directly, on targeted Docker test runs by the verifier, and on the gate evidence the orchestrator measured on the remote machine (verify-full at c99aa6b7, the 20-seed acceptance run at 10bbb652, the soak at 9ab468b3). The seven review fixes F1 to F7 are in the code and were taken into account; where the summaries differ from the code, the code was used.

## Goal Achievement

### Observable Truths (the four ROADMAP success criteria)

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | The player can buy Fuel Scoops at F3, damage and repair them; with working scoops a pod met by Oolite's scoop geometry and tractor rule is drawn in and scooped with its commodity and amount; a damaged or missing scoop or a full hold refuses as Oolite does. | VERIFIED | `EQ_FUEL_SCOOPS` is in `VISIBLE_EQUIPMENT_KEYS`, `SINGLE_INSTANCE_KEYS` and `DAMAGEABLE_EQUIPMENT_KEYS` (`src/sim/player/outfitting.ts:87,106,124`); `providesCargoScoop` is true only when fitted and not in `damagedEquipment` (`:157`). `canScoop` (`src/sim/combat/scoop.ts`) matches `ShipEntity.m:11183-11209` line by line (working scoop, `held >= capacity`, hauler not cargo, pod is cargo with contents, not behind, player's underside rule); I diffed it against `git show 7437f22:src/Core/Entities/ShipEntity.m`. `tractorStep` follows `behaviour_tractored:` (`3729-3803`: TRACTOR_FORCE 2500, the 0.25 and 0.5 spring terms, the 5/d2 term, 250 m lost contact). Wiring: the collision stage calls `canScoop` then `scoopIn` for both player and NPC haulers (`collide.ts:935-966`); `stepWorld` runs the tow each tick and `scoopUp` captures; `stowCaptures` unshifts into the hold at index 0 (`sim.ts:229`); a pod in reach of a full hold is let go, a damaged scoop loses a pod out of reach (`step.ts:towPodToPlayer`). The scoop fitting reaches the sim through `scoopFittingFor` in `step-options.ts`. Tests run by me: `scoop.test.ts` (11), `tractor.test.ts` (19), `station-outfitting.test.ts`, `ship-field.test.ts`: all pass. |
| 2 | Scooped pods are held as Oolite holds them until docking, when they join the hold; an in-flight save keeps them; they survive save and load in schema v6, one bump adding legal status, the kill tally and the scooped-pod list, no migration (older save is corrupt). | VERIFIED | `SAVE_VERSION = 6`; `SaveV6Schema` is one strict object with `legalStatus`, `kills`, `pods` (`save.ts:86,333-375`). `parseSave` returns `corrupt` for any version that is not 6 and `future-version` above it (`:610`). The docked-save-empty-pods rule, the capacity bound and per-unit amounts are in the shared semantic validator, which is the same stage the writer runs. `loadHold` at launch (`event-router.ts:262`, `loadCargoPods` in `cargo.ts`) and `unloadHold` at docking (`:276`) implement D-01; `combatFromSave` restores standing and pods on Continue and on a warm Load (`start-session.ts:710`, `save-controller.ts:538`). The legacy alias tolerance (`LEGACY_BERTH_ALIAS`, `LEGACY_MISSILE_ALIAS`) has no match in `src` or `tests`; the todo is in `completed/`. Tests run by me: `save-v6.test.ts` (142), `cargo-pods.test.ts` (14, with the property that the merge never exceeds capacity), `hold-pods.test.ts` (all 17 goods through scoop, in-flight save and load, dock, docked save and load, F5, F8, sale; F1's fix): all pass. The browser journey `tests/e2e/loot-loop.spec.ts` (rotated pods return in order from the arrival save, with no test hook) is covered by the remote `verify-full`. |
| 3 | The player can jettison cargo as a pod, and a pirate whose cargo demand is met breaks off as in Oolite. | VERIFIED | `stepPlayerJettison` (`src/sim/combat/jettison.ts`) takes the pod at index 0, refuses above 4x max speed (`isHoldLocked`), spaces dumps by 0.5 s (`CARGO_DUMP_SPACING_TICKS`), throws it with `ejectPod` and sets the dump latch that feeds the fleeing CARGO branch. Shift+D and Shift+R are own rebindable actions in the controls list (`src/input/actions.ts:52,53,240,241,310,311`, flight context). The D-04 confirmation lives in the app layer (`src/app/jettison-guard.ts`, driven from `sim-driver.ts`), so the sim sees only a confirmed request, and F3 made the second press confirm only the commodity the prompt named. Each dump posts `cargoDumpedNearby`; `cargoDemandsMet` (`conditions-pirate.ts:212`) counts it. Tests run by me: `jettison.test.ts` (38), `jettison-broadcast.test.ts` (6), `jettison-guard.test.ts` (17), `pay-off.test.ts` (9: a trader that pays a pirate off drops the demanded pods 0.75 s apart, is attacked until the pirate has counted them all, then let go; the debris-limit case E-354), `fleeing.property.test.ts`: all pass. |
| 4 | NPC ships collect pods with Oolite's collect and tractored behaviours: a pirate that destroys or robs a ship goes after its pods, completing the Phase 23 pirate loop; a scooping scenario hashes equal at 30, 60 and 144 Hz. | VERIFIED | `COLLECT_TARGET` steering (`src/sim/npc/behaviours/collect.ts`, `enter.ts:93`), `behaviourCollectSalvage` runs `standard_shipScoopedOther` then `performCollect` (`behaviours-pirate.ts:50-55`, `handlers.ts:218`); the salvage predicates read the pod's commodity (`SALVAGE_POD_COMMODITY` has no remaining use in `src`). The NPC scoop path is `towPodToNpc` and `scoopUpByNpc` (`world/step.ts`) with the per-ship scoop roll `npcHasScoop(worldSeed, id, kind.hasScoop)` (the `=== 1` bug fixed). Dibs: `scoopIn` and `loseCapturedPod` call `noteLostTarget` on rivals and push `playerDibs`. Cadence: `scoop-cadence.test.ts` replays the player's scoop at 30, 60 and 144 Hz and `collect-cadence.test.ts` replays a pirate's kill and collection at the same three cadences, tick by tick on the world hash. Tests run by me: `collect.test.ts`, `npc-scoop.test.ts`, `salvage.test.ts`, `dibs.test.ts`, `has-scoop.test.ts`, `collect-cadence.test.ts`, `npc-hold.test.ts`, `npc-dump.test.ts`, `scoop-cadence.test.ts` (3): all pass. The frozen 20-seed acceptance run at 10bbb652 passed 21 of 21 (orchestrator evidence). |

**Score:** 4/4 truths verified (0 present, behavior-unverified).

### Required Artifacts (spot check, levels 1 to 4)

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `src/sim/combat/scoop.ts` | `canScoop`, `scoopIn`, `tractorStep`, `scoopUp`, `stowCaptures` | VERIFIED | 384 lines, no stubs, ports cite Oolite lines and match the pinned source. Called from `collide.ts`, `world/step.ts`, `sim.ts`. |
| `src/sim/combat/jettison.ts`, `src/sim/world/eject.ts` | player jettison and eject physics | VERIFIED | Wired through `sim.ts` and `sim-driver.ts`; data flows from the real hold (`combat.hold`), not a literal. |
| `src/sim/economy/cargo.ts` | `loadCargoPods`, `unloadCargoPods` | VERIFIED | Called by `event-router.ts` at launch and docking and by `station-model.ts` for the F5 manifest. |
| `src/persistence/save.ts`, `autosave.ts` | schema v6, single validator | VERIFIED | Strict schema, one version read, shared semantic validator. |
| `src/sim/world/npc-hold.ts` | NPC hold as stored state (D-08) | VERIFIED | The hold is stored per ship; `npc-hold.test.ts` passes; the Phase 23 NPC hold tripwire is retired, not loosened. |
| `src/sim/ai/priority/behaviours-pirate.ts`, `conditions-pirate.ts` | salvage and met-demand break-off | VERIFIED | Wired in `handlers.ts`; tests pass. |
| `src/ui/status-panel.ts`, `src/ui/flight-status.ts` | one F5 component, docked and in flight (D-07b) | VERIFIED | `station.ts` and `flight-status.ts` both import `createStatusPanel`; one `<template id="status-panel">`; `status-panel-single-source` guard passes (run by me within `tests/guards`, 55 files, 890 tests). |
| `src/sim/world/ship-field.ts` | pods, plates and wrecks block a jump (D-06) | VERIFIED | `ship-field.test.ts` passes. |

### Key Link Verification

| From | To | Via | Status |
| --- | --- | --- | --- |
| collision stage | `canScoop` and `scoopIn` | `takeInTow` in `collide.ts:947-966`, for player and NPC haulers | WIRED |
| `stepWorld` tow | capture into the hold | `towPod` then `scoopUp` (player, into `captures`) or `scoopUpByNpc` | WIRED |
| `captures` | player hold | `stowCaptures` in `sim.ts:229` | WIRED |
| launch / docking | pod list | `loadHold` / `unloadHold` in `event-router.ts` | WIRED |
| hold | save | `combatFromSave` on Continue and Load; writer through the shared validator | WIRED |
| Shift+D key | sim | `actions.ts` to `keyboard.ts:348` to `jettison-guard.ts` to `sim-driver.ts` to `stepPlayerJettison` | WIRED |
| dump | pirate | `ejectPod` broadcast `cargoDumpedNearby` to `cargoDemandsMet` | WIRED |
| pirate | pod | `behaviourCollectSalvage` to `performCollect` to `BEHAVIOUR_COLLECT_TARGET` to `towPodToNpc` | WIRED |

### Behavioral Spot-Checks (run by me, Docker, targeted)

| Behavior | Command | Result | Status |
| --- | --- | --- | --- |
| v6 save, scoop, tractor, jettison, guard, cargo pods, cadence, pay-off | `docker compose run --rm test npx vitest run` on nine files | 9 files, 259 tests passed | PASS |
| NPC collect, scoop, salvage, dibs, has-scoop, collect cadence, holds, ship field, F5 model, outfitting, all of `tests/guards`, `hold-pods`, fleeing property | `docker compose run --rm test npx vitest run` on the listed files and `tests/guards` | 55 files, 890 tests passed | PASS |

Orchestrator evidence (not rerun): `verify-full` at c99aa6b7 exit 0 (14,890 unit tests, 190 Chromium tests, 2 seam tests); 20-seed acceptance 21 of 21 at 10bbb652; soak at 9ab468b3 peak 167 live entities (rule 200), p99 step 2.2 ms (budget 8.3), so `MAX_ENTITIES` stays 256 and pods never expire (recorded in PROJECT.md Key Decisions, "Pods never expire (Phase 24)"). Nothing outside `.planning/` changed after c99aa6b7.

### Probe Execution

No probes are declared by this phase. Step 7c: not applicable.

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| CBT-11 | 24-02, 03, 04, 05, 06, 07, 09, 17, 18 | Fuel Scoops at F3 (damageable, repairable); scoop pods by Oolite's geometry and tractor rule; pods held until docking; pods carry commodity and amount | SATISFIED | Truths 1 and 2; Phase 21 pod draw plus Phase 24 scooping |
| LAW-06 | 24-06, 08, 10, 11, 12, 13, 18 | Jettison cargo; pirates whose demand is met break off | SATISFIED | Truth 3 |
| AI-12 | 24-06, 14, 15, 16, 18 | NPC ships collect pods (collect and tractored behaviours) | SATISFIED | Truth 4 (mining and land-on-planet steering deferred, as REQUIREMENTS.md narrows it) |
| SAVE-11 | 24-01, 04, 18 | Schema v6 in one bump, legal status, kill tally, pod list, no migration | SATISFIED | Truth 2 |

All four IDs are claimed by plans and map to Phase 24 in REQUIREMENTS.md (marked complete there). No orphaned requirement.

### Locked Decisions Honoured (24-CONTEXT.md)

D-01 (whole hold becomes pods at launch, merged at docking) and D-02 (ordered list saved, empty when docked) are in the code. D-03 and D-03a (own Shift actions, 0.5 s spacing, torus refusal) are verified. D-04 (confirmation, now keyed to the named commodity by F3) is in the app layer. D-06 and D-06a (pods, plates, wrecks block the jump) are tested. D-07, D-07a and D-07b (one F5 component, in flight and docked) are verified by the guard and the model tests. D-08 (the NPC hold as one stored state; tripwire retired) is verified. The four folded todos are in `.planning/todos/completed/`; no copy is left in `pending/`. The scope note holds: legal status and kill tally stay Clean and zero in the live state (`state.ts:166`), and scooped contraband carries no penalty.

### Review Fixes F1 to F7

All seven fixes are in the code and covered by tests (F1 `hold-pods.test.ts` over 17 goods, F2 collision/ident/proximity predicates, F3 `jettison-guard.test.ts`, F4 `npc-scoop.test.ts`, F5 records and `npc-dump.test.ts`, F6 `npc-hold.test.ts`, F7 HUD line for a pod gone at once). The ones I ran pass. One older difference found by the fix review is a pending todo, `2026-12-08-market-row-without-stock-is-not-selectable.md`; it is not part of this phase's goal.

### Anti-Patterns Found

None. A scan of the lines added under `src/` and `tools/` since the first Phase 24 commit found no `TBD`, `FIXME`, `XXX`, `TODO`, `HACK`, `PLACEHOLDER` or "not yet implemented". No hollow data paths were found: the pod commodity and amount come from `drawPodContents`, the hold from `combat.hold`.

### Human Verification Required

None. Every success criterion has automated behavioural evidence (unit, property, cadence and Chromium tests). Project decision D-08 forbids pixel evidence, so the DOM and probe assertions in the browser specs are the intended evidence.

### Gaps Summary

No gaps. The phase goal is achieved in the code: Fuel Scoops are sold and damageable, scooping follows Oolite's geometry and tractor rule for the player and for NPCs, the hold is an ordered pod list that merges at docking and persists in schema v6, the player can jettison and a pirate's met demand ends its attack, pirates collect pods, and the scooping scenarios hash equal at 30, 60 and 144 Hz.

Note for later phases (not a gap): the soak does not count pods dumped or scooped, which the PROJECT.md row records.

---

_Verified: 2026-12-08_
_Verifier: Claude (gsd-verifier)_
