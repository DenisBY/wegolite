---
phase: 31-player-escape-pod
reviewed: 2026-12-19T02:33:20Z
depth: standard
files_reviewed: 85
files_reviewed_list:
  - CHANGELOG.md
  - FIDELITY.md
  - src/app/game-session.ts
  - src/app/leave-guard.ts
  - src/app/probe.ts
  - src/app/session/event-router.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/app/session/save-controller.ts
  - src/app/session/sim-driver.ts
  - src/app/session/start-session.ts
  - src/app/session/step-options.ts
  - src/input/actions.ts
  - src/input/keyboard.ts
  - src/persistence/save.ts
  - src/render/bodies/laser-shots.ts
  - src/render/hud/draw.ts
  - src/render/hud/hud.ts
  - src/sim/combat/death.ts
  - src/sim/combat/ident.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/step.ts
  - src/sim/commands.ts
  - src/sim/dock/computer.ts
  - src/sim/dock/enter.ts
  - src/sim/dock/step.ts
  - src/sim/events.ts
  - src/sim/flight/state.ts
  - src/sim/flight/step.ts
  - src/sim/npc/proximity.ts
  - src/sim/npc/stats.ts
  - src/sim/player/escape-pod.ts
  - src/sim/player/outfitting.ts
  - src/sim/rng.ts
  - src/sim/sim.ts
  - src/sim/world/doppelganger.ts
  - src/sim/world/drift.ts
  - src/sim/world/step.ts
  - src/sim/world/view-impl.ts
  - tests/app/dispose.test.ts
  - tests/app/leave-guard.test.ts
  - tests/app/session/death-flow.test.ts
  - tests/app/session/dock-fine.test.ts
  - tests/app/session/escape-pod-explosion.test.ts
  - tests/app/session/escape-pod-flow.test.ts
  - tests/app/session/event-router-eject.test.ts
  - tests/app/session/event-router-wreck.test.ts
  - tests/app/session/launch-guard-flow.test.ts
  - tests/app/session/legal-status-line.test.ts
  - tests/app/session-order.test.ts
  - tests/app/session/probe-publisher.test.ts
  - tests/app/session/render-driver.test.ts
  - tests/app/session/save-controller.test.ts
  - tests/app/session/sim-driver.test.ts
  - tests/app/session/step-options.test.ts
  - tests/app/session/tick-parity.test.ts
  - tests/app/session/world-lifecycle.test.ts
  - tests/contract/doppelganger-record.test.ts
  - tests/contract/escape-explosion-tail.test.ts
  - tests/e2e/budget.spec.ts
  - tests/e2e/escape-pod.spec.ts
  - tests/fixtures/probe-shape.json
  - tests/guards/damaged-equipment-in-use.test.ts
  - tests/guards/dead-mode-gates.test.ts
  - tests/guards/departure-path.test.ts
  - tests/guards/docked-entry.test.ts
  - tests/guards/entity-id-scope.test.ts
  - tests/guards/escape-pod-life-support-tripwire.test.ts
  - tests/guards/v25-seams-tripwire.test.ts
  - tests/hud/messages-only.test.ts
  - tests/input/bindings.test.ts
  - tests/input/eject-double-press.test.ts
  - tests/input/station-actions.test.ts
  - tests/render/laser-shots.test.ts
  - tests/sim/combat/ledger.test.ts
  - tests/sim/dock-enter.test.ts
  - tests/sim/escape-pod-cadence.test.ts
  - tests/sim/escape-pod-rescue-draws.test.ts
  - tests/sim/escape-pod.test.ts
  - tests/sim/npc/proximity.test.ts
  - tests/sim/player/outfitting.test.ts
  - tests/sim/v6-player-cadence.test.ts
  - tests/sim/world/doppelganger.test.ts
  - tests/sim/world/drift.test.ts
  - tests/ui/station-outfitting.test.ts
findings:
  critical: 0
  warning: 1
  info: 7
  total: 8
  necessity: 0
status: issues_found
---

# Phase 31: Code Review Report

**Reviewed:** 2026-12-19T02:33:20Z
**Depth:** standard
**Files Reviewed:** 85
**Status:** issues_found

## Summary

I reviewed the phase diff `39f4b023..HEAD` for the 85 files in scope. The sim changes got the closest look: the eject (`ejectEscapePod`), the pod block in `stepSim`, the doppelganger's spawn, drift and explosion, the shared `enterDocked`, ident in the pod, the ledger and proximity gates, and the rescue clock draw. After that I reviewed the app wiring (router arms, render driver, keyboard double press, leave guard), then the tests and guards, and then FIDELITY and the CHANGELOG. I compared the code with the Oolite checkout (`PlayerEntity.m:2678-2736`, `:5785-5926`, `PlayerEntityControls.m:1434-1463`, `:658-663`, `PlayerEntity.m:6255-6300`, `:10450-10474`).

The core logic holds up. I traced the tick counting by hand:
- The eject zeroes the shot timers and `coolWeapons` advances them on tick E, so `fore` is k at the start of tick E+k.
- The 12,000-tick saturation is far above 1,380.
- `rescueClockDelta` is keyed on `tickAtStart - fore`, which is E.
- The world is not stepped on the rescue tick, because the mode is docked after `stepFlight`.
- `stepDocking` refuses a pod that drifts into the slot, because it is gated on `inFlight`.

These gates exclude the pod correctly: the collision colliders, the beam targets, the debris push and `stepPlayerHeat`. Stellar records exclude it too, through the `inFlight` check in the ledger. On the rescue tick the router's docked arm unloads an empty hold, runs the import check, pays no fine at status 0 (`dockingFine` returns undefined for status 0, as Oolite's `getFined` does), prints the line and autosaves. The determinism rules hold: `src/sim` has no wall clock, the only new draw is the keyed stateless purpose `"rescue"`, no new hashed field was added, and `enterDocked` is the only place that sets the docked mode. The tests drive real `stepSim` and router paths. Expected values come from the rules rather than from runs. Each guard has a vacuity floor or a synthetic failing input.

There is one warning. The proximity pass still gives the pod the 72.7 m hull radius in one place it reads, which contradicts FIDELITY E-443. The info items are a fidelity row that calls a small input divergence faithful, a stale FIDELITY cell on a row this phase edited, a probe field that goes stale after the rescue, two API and diagnostic nits, and CHANGELOG omissions.

Necessity was assessed per `necessity-review.md`. The defensive `doppelgangerId` clears at the jump and in `killPlayer` are documented as the world-boundary rule and are exercised by forged-id tests through the test seam, so they are not counted as necessity findings.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: The pod keeps the ship's 72.7 m hull radius in the proximity pass's alert lookup, which contradicts FIDELITY E-443

**File:** `src/sim/npc/proximity.ts:296-305` (used at `:171-183`)
**Issue:** The phase gives the player the escape capsule's radius during the ride: `stepView` switches to `ESCAPE_CAPSULE_RADIUS_M` (`src/sim/world/view-impl.ts:1389-1391`). FIDELITY E-443 claims that "during the ride the player has the escape capsule's size for the NPCs' range and avoidance reads", and the doc of `ESCAPE_CAPSULE_RADIUS_M` (`src/sim/npc/stats.ts:566-575`) says "every range read of the player sees the capsule". The proximity pass, however, builds its own `playerBody` with `radius: PLAYER_COLLISION_RADIUS_M`, whatever the mode, and returns it from the `lookup` closure. The chains drop the pod (`canCollide: !inPod`), so no new pair with the pod is tested. The lookup is still reached, though: `proximityAlertFor` calls `lookup(self.steer.proximityAlert)` while a ship is in `AVOID_COLLISION`, to compare the subtended angle of the ship's current alert with that of a new body.

Failure scenario: NPC A is avoiding the player's ship when the player ejects, so its `steer.proximityAlert` is `PLAYER_ID`. On a later ride tick another ship B enters A's zone. `saProx` is computed with 72.7² / d² instead of the capsule's 5.9² / d², about 150 times too large. A then keeps its stale alert on the tiny pod and does not switch to B, where Oolite would switch (after `setMesh:`, the capsule's collision radius is the player's). In the same tick the steering of A (`proximityAlertBody` through the view) uses the capsule radius. The pass therefore holds two sizes for the same body, and the divergence has no FIDELITY row.

**Fix:** Give the proximity body the same radius as the view, for example:
```ts
const playerBody: ProximityBody = {
  id: view.playerId,
  position: player.position,
  radius:
    player.mode === "escapePod"
      ? ESCAPE_CAPSULE_RADIUS_M
      : PLAYER_COLLISION_RADIUS_M,
};
```
A better option is to read the radius from `view.body(view.playerId)` so that one source owns it. Add a proximity test where a ship avoiding `PLAYER_ID` meets a second body during the ride. If the hull radius is kept on purpose instead, narrow the wording of E-443 and of the `stats.ts` doc.

## Info

### IN-01: E-437 calls the double press "faithful", but Wegolite also disarms it on pause, blur and context changes

**File:** `src/input/keyboard.ts:445-454, 462-466, 476-480`; `FIDELITY.md` row E-437
**Issue:** In Oolite `escapePodKey_pressed` is a flag that never times out: only the next press clears it (`PlayerEntityControls.m:1443-1462`). After a stray single press, Oolite treats the next press as a late second press that only disarms, so the player needs a third and a fourth press. Wegolite copies that quirk in plain flight. It also clears `ejectDeadline` in `clearAll()`, `setContext()` and `setPaused(true)`. Sequence: Esc, then pause and resume (or tab away), then a quick Esc Esc. Wegolite ejects; Oolite does not, because its first press after the pause disarms the stale flag. This is arguably better, but the row says `faithful` and names only "an Escape that closes a screen" and "never while paused".
**Fix:** In E-437, state that a pause, a focus loss, a hidden tab and every context change also disarm the press. Then either mark that part as a small divergence or accept it as the better behaviour under the fidelity rule.

### IN-02: The rescue cuts the explosion one tick before its end; D-01 says "when the explosion has faded"

**File:** `src/sim/player/escape-pod.ts:47-58`; `tests/app/session/escape-pod-explosion.test.ts:191-194`
**Issue:** The cloud is added at the end of tick E+1200. The docked event on tick E+1380 clears the layer when the cloud is 179/120 s old, against a duration of 1.5 s. The test asserts that the cloud is still drawn on the frame of E+1379. The remaining alpha is about 0.6 % (`alpha * (1 - t / duration)`), so the effect cannot be seen. The wording of D-01, E-430 and the code comments ("docks when it has faded") is still slightly inaccurate.
**Fix:** Say "docks on the last tick of the fade" in E-430 and the constant's doc, or make the tail 181 ticks if the cloud must reach zero first.

### IN-03: `requireStepDt` names `stepFlight` when it throws from `stepSim`'s pod block

**File:** `src/sim/flight/step.ts:212-218`; `src/sim/sim.ts:222`
**Issue:** The shared check now runs first in `stepSim`'s pod block, so a bad dt on the eject tick or on a ride tick reports "stepFlight requires a positive finite dt" from a frame that never reached `stepFlight`. That misleads anyone debugging from the message.
**Fix:** Give the check a caller label, for example `requireStepDt(dt, "stepSim")`, or use a neutral message ("a step requires a positive finite dt").

### IN-04: `updateIdentTarget` takes `dt` and `podStartPosition` as two independent optional parameters

**File:** `src/sim/combat/ident.ts:375-405`; `src/sim/combat/step.ts:1366-1383`
**Issue:** The pod's `identLost` rule needs both values, and `inRangeBeforeOwnVelocity` silently returns false when either is missing. The type allows a pod tick with only one of them. A future caller that steps the pod and passes `dt` without the start position would turn every report into a silent drop, with no type error. This is the optional-field bag that the project's TypeScript rules advise against.
**Fix:** Pass a single `pod?: { readonly dt: number; readonly startPosition: Vec3 }`, built by `stepSim` only while the pod block runs, or make both required for the pod branch.

### IN-05: FIDELITY E-404 was amended in this phase, but its Wegolite cell still points to `event-router.ts:523`

**File:** `FIDELITY.md` (row "Autosave on docking", E-404)
**Issue:** The phase rewrote the row's text to name the rescue but left the cell at `src/app/session/event-router.ts:523`, which is now a `) {` line inside the dock-denied text table. The docking autosave is at `:589`. The row cells for `src/sim/dock/step.ts` were refreshed in the same commit, so this one was missed. The contract test checks only that the line exists, so it does not catch this.
**Fix:** Point the cell to `src/app/session/event-router.ts:589`.

### IN-06: `probe.hud.elements` reports `["message"]` while docked after a rescue

**File:** `src/render/hud/hud.ts:124, 183-190, 204-206`; `src/app/session/probe-publisher.ts:693`
**Issue:** `elements` now remembers what the last draw drew. After the rescue, the HUD canvas is hidden while docked and no draw runs, so the probe goes on publishing `["message"]` until the next in-flight draw. Before this phase it always published `HUD_ELEMENTS`. A docked-state assertion on `hud.elements`, or a spec that reads it before the first post-launch frame, would see the ride's value.
**Fix:** Reset `elements` to `HUD_ELEMENTS`, or to `[]`, when the HUD is hidden. Otherwise, document on `Hud.elements` and on the probe field that the value is stale while no draw runs.

### IN-07: The CHANGELOG leaves out effects the player can see

**File:** `CHANGELOG.md:52-60`
**Issue:** The Added entries do not mention three effects:
- The eject clears the legal status. A Fugitive who ejects is Clean after the rescue, which is a gameplay effect worth stating.
- A double Escape without a working pod now prints "No escape pod fitted." or "Escape pod damaged.".
- The ride can be paused.

The wording "After the ten-second escape sequence the pod is picked up" also understates the ride, which is 11.5 s with the explosion tail.
**Fix:** Add one line for the legal status reset and one for the refusal lines, and say "after the escape sequence and the explosion of the abandoned ship".

---

_Reviewed: 2026-12-19T02:33:20Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
