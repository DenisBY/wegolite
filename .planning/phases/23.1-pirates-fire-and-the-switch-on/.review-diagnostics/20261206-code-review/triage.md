# Phase 23.1 code review triage (orchestrator, 2026-12-06)

Sources:
- `23.1-REVIEW.md` (gsd-code-reviewer, opus, all 61 src files);
- `out-fable.md` (critical slice);
- `out-deepseek.md` (AI slice; 0 findings);
- `out-nemotron.md` (combat slice);
- `out-step5.md` (world slice).

All at 8f9bf49d.

## Accepted (to fix)

- **F1, the player fleeing machine reads inputs at Oolite's update start.** Three reviewers found this independently.
  - Sources: WR-01 (opus), step-5 LOW, fable LOW-2.
  - `updateFleeingStatus` (`PlayerEntity.m:3081-3097`) runs in `updateAlertCondition` before `performInFlightUpdates:`. It reads the energy, shields, `flightSpeed`, alert condition and `last_shot_time` that the previous frame left.
  - Wegolite reads the shot time before the step but the rest after (`sim.ts:141-176`). Its shot timers also stop while docked (`combat/step.ts:265-269`), where Oolite compares absolute times.
  - Fix: capture all inputs before this tick's flight and combat step, and make "time since last shot" keep counting while docked.
  - Record any residual placement difference in FIDELITY E-329: the machine is skipped on the jump tick and outside launching/inFlight, though the docked answer is NONE anyway.
- **F2, `pln` = NO_ENTITY.** WR-02 (opus).
  - `conditionHasSelectedPlanet` (`conditions-pirate.ts:402-413`) treats 0 as selected, and `configurationSetDestinationToSelectedPlanet` ignores it.
  - Fix: treat NO_ENTITY as no selected planet. Forget it and answer false, unless a writer legitimately stores 0; check every `pln` writer first.
- **F3, the `memberOrder` check in `snapshotWorld`.** Fable LOW-1.
  - `snapshot.ts:744-749` runs before `sanitizeGroups` at `:760`.
  - Fix: guard the check with `Array.isArray`, or move it after the sanitize, so a corrupt record raises a `SnapshotError` (or is repaired) rather than a raw `TypeError`.
- **F4, small items from 23.1-REVIEW.md.**
  - IN-01, IN-02 and IN-03: stale docs.
  - IN-04: the duplicate `mountRange`.
  - IN-05: the stray import.
  - IN-06: the new `as` casts. Remove them where a type guard or a narrower type does it cleanly; keep any that are justified, with a reason.
  - IN-07: correct the module header claim, or recompute the list per call. Choose the smaller faithful change.

## Not accepted

- **IN-08 (`bodies` parameter):** necessity judgement only. It is test-facing, with no defect.
- **step-5 Q1 (`parseMemberOrder` rejecting non-member ids):** harmless, because sanitize and `orderOverMembers` drop them. Left as is.
- **step-5 Q2 (the player weapon range per tick versus a latch on view switch):** "clearly better" direction, not observable in ordinary play. Left as is.
- **deepseek Q1 and Q2 (hermit allegiance, `locationFromCode`):** not observable today, because hermits are cut from the population table.
  - Q1 needs a revisit when hermits spawn.
  - Q2 is a documented technique.
  - Both are noted for the phase that adds hermits.
- **nemotron, all findings.** Its three HIGH findings cite symbols and files that do not exist at 8f9bf49d (`weaponTemperatures`, `npcShouldFireAtTarget`, `coolWeaponTemperatures`, `src/sim/npc/running-defense.ts`, `src/sim/ai/configurations-pirate.ts`, `oolite-pirate.js`).
  - Its `targetOutrangesSelf` "ammo" claim is wrong: Oolite's `weaponRange` ivar is the loaded weapon's range, which `loadedWeaponRange` ports.
  - All rejected as false positives.
