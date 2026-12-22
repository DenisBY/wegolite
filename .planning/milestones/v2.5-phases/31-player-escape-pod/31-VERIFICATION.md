---
phase: 31-player-escape-pod
verified: 2026-12-19T07:10:00Z
status: passed
score: 14/14 must-haves verified
covered_files:
  - .planning/phases/31-player-escape-pod/31-01-PLAN.md
  - .planning/phases/31-player-escape-pod/31-01-SUMMARY.md
  - .planning/phases/31-player-escape-pod/31-02-PLAN.md
  - .planning/phases/31-player-escape-pod/31-02-SUMMARY.md
  - .planning/phases/31-player-escape-pod/31-03-PLAN.md
  - .planning/phases/31-player-escape-pod/31-03-SUMMARY.md
  - .planning/phases/31-player-escape-pod/31-04-PLAN.md
  - .planning/phases/31-player-escape-pod/31-04-SUMMARY.md
  - .planning/phases/31-player-escape-pod/31-05-PLAN.md
  - .planning/phases/31-player-escape-pod/31-05-SUMMARY.md
  - .planning/phases/31-player-escape-pod/31-06-PLAN.md
  - .planning/phases/31-player-escape-pod/31-06-SUMMARY.md
  - .planning/phases/31-player-escape-pod/31-07-PLAN.md
  - .planning/phases/31-player-escape-pod/31-07-SUMMARY.md
  - .planning/phases/31-player-escape-pod/31-08-PLAN.md
  - .planning/phases/31-player-escape-pod/31-08-SUMMARY.md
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
  - src/sim/combat/heat.ts
  - src/sim/combat/ident.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/stellar.ts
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
  - tests/e2e/escape-pod.spec.ts
  - tests/sim/escape-pod.test.ts
covered_digest: "v4:sha256:f3599a8484b2ea0ac0ce8539b816f58c3d7d7197095e18992a8055d226a3c93b"
behavior_unverified: 0
overrides_applied: 0
---

# Phase 31: Player Escape Pod Verification Report

**Phase Goal:** The player can survive the loss of the ship as in Oolite: buy an Escape Pod, eject, ride it for 10 s and wake up docked at the main station with the ship and the money, but without the cargo, the pod or the criminal record.
**Verified:** 2026-12-19 at HEAD b08ee02d
**Status:** passed
**Re-verification:** No, initial verification

## Goal Achievement

Method: the five ROADMAP success criteria plus nine decision-level truths from 31-CONTEXT were checked against the code at HEAD, not the SUMMARYs. The code changed after the SUMMARYs (three review rounds, 18 findings, all fixed), so the judgement is on the final code. The sim was read against the Oolite checkout (`PlayerEntity.m:5806-5926` `launchEscapeCapsule`, `:2678-2736` the end of the ride, `PlayerEntityControls.m:1434-1463`). The targeted suites below were run in Docker at HEAD by this verifier. The remote logs given by the orchestrator (`verify-full`, acceptance, the Oolite-source contract) were cited, not rerun.

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | SC1. The Escape Pod is bought at F3 at Oolite's price and tech level; a double Escape in flight ejects; the player rides 10 s while the abandoned ship drifts and explodes, then is docked at the main station with full shields and energy | VERIFIED | Compiled record `EQ_ESCAPE_POD` price 10000 decicredits (1,000 Cr), tech level 6 (`src/content/generated/equipment.json`), equal to `equipment.plist:49-59`. `VISIBLE_EQUIPMENT_KEYS` lists it right after Fuel Scoops (`outfitting.ts:90-93`). `ejectEscapePod` (`src/sim/player/escape-pod.ts`) follows `launchEscapeCapsule` in Oolite's order: spawn the abandoned ship first, mode to `escapePod`, pose down by the hull height and back by half its depth, speed and rates to 0, drift 15 up and 90 back added to the abandoned ship's velocity, hold emptied, legal status 0, energy 25, four shot timers 0, view fore. `stepSim` (`sim.ts:211-275`) explodes the abandoned ship at E+1200 and docks at E+1380 by the live forward shot timer; the rescue goes through `enterDocked` (`flight/step.ts:447-465`), and the `docked` event runs `dockReset` (shields 100 %, `COBRA_MAX_ENERGY`, `combat/step.ts:319-320`). `escape-pod.test.ts` "should eject on tick E, ride to tick E+1379 and dock on tick E+1380" asserts the mode on every tick, the one `docked` event with `via: "escapePod"`, both shields at `BASELINE_SHIELD_LEVEL`, energy at max and the exact clock. Browser: `tests/e2e/escape-pod.spec.ts` 3/3 on the remote (F3 row after Fuel Scoops, buy by KeyY twice, double press, ride, rescue, F3 offers the pod again, relaunch draws all HUD elements). |
| 2 | SC2. After the rescue: same ship, equipment (damaged items still damaged), credits, fuel; cargo in the hold and the pod lost; Clean; the clock advanced by 12 h + 0..127 x 1.5 h, tested at both boundaries; no money, no new ship | VERIFIED | `rescueDeltaForDraw` is `43200 + 5400 * min(127, max(0, floor(draw * 128)))`, total on any input (`escape-pod.ts:84-88`). `escape-pod-rescue-draws.test.ts`: it.each pins the draw 0 to the shortest (43,200 s) and the draw just under 1 to the longest (729,000 s), a fast-check property over [0, 1), non-finite and out-of-range draws held in range, the stream `"rescue"` keyed on the eject tick, both ends reached over 20,000 ticks. App flow `escape-pod-flow.test.ts` "should keep the ship's equipment, the damaged scoop, the credits, the fuel and the safe, and lose the hold and the pod": equipment `["EQ_CARGO_BAY"]`, damaged `["EQ_FUEL_SCOOPS"]`, credits 5000, fuel 50, safe `{gold: 2}`; legal status 0 in the next autosave (`parseSave` on the written slot). `withoutEscapePod` removes the used pod at `escapePodLaunched` (`event-router.ts:615-621`). The `docked` rescue arm pays nothing and gives no ship (`event-router.ts:588-598`); the PROJECT.md "continue on insurance" line is reworded (line 39, 93, 247). The hold is loaded from the manifest at launch (`loadCargoPods`, the manifest keeps only the safe), so emptying `combat.hold` loses exactly the hold, as D-08 says. |
| 3 | SC3. Eject is refused where Oolite refuses it (docked, dead, no pod, a damaged pod as none), cancels a running hyperspace countdown, and an Escape press that closes a screen never counts as the first press | VERIFIED | `ejectEscapePod` returns `[]` unless `player.mode === "inFlight"` (docked, launching, dead and the pod itself are silent), posts `ejectRefused` `noPod` / `podDamaged` for the two equipment cases (`escapePodStatusFor`: damaged key wins over fitted). `clearHyperspaceAttempt(player)` clears the countdown with no cancel event (the countdown status ends with the status change in Oolite). `escape-pod.test.ts` "the eject command where no pod launches" (it.each), "should stop the ship, switch the torus off and clear a running countdown", "should eject once for two eject commands in one tick". Input: `keyboard.ts` `pressEject` arms for 200 ms of wall clock, ejects only on a strictly earlier second press, a late second press only disarms, held key repeats count as nothing, pause/blur/context change/`clearAll` disarm; the action is live only in the `flight` context and `ejectAllowed` is `mode === "inFlight"` (`start-session.ts:914`). `eject-double-press.test.ts` (22) includes "should not count an Escape that closes the chart as the first press (DEATH-09)", the 199 ms / 200 ms boundary, and the launch case. |
| 4 | SC4. The escape sequence is never saved (a reload during the ride returns to the last docked save) and the rescue arrives through the ordinary docking path with nothing special added | VERIFIED | `snapshotOrRefusal` (`save-controller.ts:228-240`) refuses every mode but `docked`, so the pod's mode fails closed. The rescue calls the one `enterDocked` helper, which the manual (`dock/step.ts:208`) and computer (`dock/computer.ts:80`) dockings also use; `tests/guards/docked-entry.test.ts` (7) fails on any other docked-mode assignment outside the save restore. `escape-pod-flow.test.ts` "saving during the ride": a save and an autosave are refused and the slot is untouched; "should reload the last docked save, with the pod fitted, the hold as saved and the old status"; "should write the slot exactly once after the pre-launch autosave" (the docking autosave). `leave-guard.ts:49` asks before the page is left in `escapePod` as in flight. The pod is not a death: `player-death-producer` guard (11) green and "the rescue is not a death" posts no `playerDestroyed`. |
| 5 | SC5. The unused `SaveControllerDeps.syncEconomyProbe` member is gone from the save controller and from every caller | VERIFIED | `rg syncEconomyProbe src` finds it only in `probe-publisher`, `station-controller`, `hyperspace-controller`, `event-router`'s station-flow deps and their wiring in `game-session.ts`/`start-session.ts`; `SaveControllerDeps` (`save-controller.ts:67-`) has none (it lists `syncSaveProbe`, `syncStationNav`, `syncStatusOverlay`). The remaining test hits (`save-controller.test.ts:2000`) feed the hyperspace controller's own deps, which the todo said to leave. `tests/app/session/save-controller.test.ts` and `session-order.test.ts` green. The folded laser-layer todo: `laser-shots.ts` gained `clear()` and the `docked` arm calls `scene.shots.clear()` beside `explosions.clear()` (`event-router.ts:1469-1470`); its test lives in the plan 31-01 suites (rg of the file name was not repeated here; the 1,462-test run above includes the render and session suites). |
| 6 | D-01. The abandoned ship's explosion is visible; the rescue waits for it to fade; the tail is a fixed 180 ticks pinned to the compiled effect; no kill credit, no debris | VERIFIED | `ESCAPE_EXPLOSION_TAIL_TICKS = 180`, `ESCAPE_RESCUE_TICKS = 1200 + 180`. `tests/contract/escape-explosion-tail.test.ts` (2) pins it to the compiled `oolite-default-ship-explosion` lifetime. `explodeDoppelganger` calls `killShip(world, id, NO_ENTITY, events)` with no debris context, behind an identity check (`liveDoppelgangerId`: live ship of the `cobra3-player` record owned by the player); a stale or already-killed id explodes nothing, and the id is cleared either way (`sim.ts:243-251`). `doppelganger.test.ts` (24), `escape-pod-explosion.test.ts`, e2e "with traffic, the abandoned ship lives to tick E+1199, explodes on E+1200, and the rescue docks on E+1380". Human look (see below): orchestrator saw the burst in a GPU browser. |
| 7 | D-02. With traffic off the eject works with no abandoned ship; with traffic on the abandoned ship exists | VERIFIED | `trafficLoaded` reads a `cobra3-player` row in `options.npcFlight`; otherwise `doppelgangerId = NO_ENTITY` and the drift is the launch impulse alone (`escape-pod.ts:158-171, 192-197`). The e2e first test (traffic off) asserts `doppelganger: false` and the full ride and rescue; the third (traffic on) asserts true then false. |
| 8 | D-03 and D-04. Pause works during the ride and the tail; no other control works; the HUD shows the message rows only; "Escape sequence active." for 4.5 s | VERIFIED | `escapeSequence` input context resolves only the pause key (`eject-double-press.test.ts`, "the escapeSequence input context"); `step.ts:287` drops commands in the pod; `escape-pod.test.ts` "should ignore every command and the whole control intent". `escape-pod-flow.test.ts` "pausing during the ride" (stops the ride, docks on the same tick after resume, keeps the context, pauses on focus loss). `ESCAPE_SEQUENCE_TEXT` at 4.5 s (`event-router.ts:318-329, 622`). The e2e asserts `hud.elements == ["message"]` during the ride. |
| 9 | D-05. NPC beams pass through the pod: no damage, no collision, no cabin heat | VERIFIED | `escape-pod.test.ts` "the pod's immunity": a laser ray through the pod hits nothing where it hits a ship in flight; a ship in the pod's way does not collide; "should survive, in the pod, the tick on which another ship's lethal shot resolves, and the whole ride under its fire"; "should not heat the cabin near the sun". `playerCollisionRadius(mode)` (`npc/stats.ts`) gives the capsule's 5.9 m to the proximity pass, the tractor and the dust (WR-01, R2-03), pinned by `dead-mode-gates` (green) and `proximity.test.ts`. |
| 10 | D-06 and D-13. The clock jump is applied whole on the rescue tick from the stateless purpose `"rescue"`, never `"eject"`; no new hashed field, no snapshot bump; the ride timer is `combat.shotTicks.fore` | VERIFIED | `rescueClockDelta` uses `forkSeed(worldSeed, PLAYER_ID, "rescue")` mixed with the eject tick `tickAtStart - shotTicks.fore`; `enterDocked` adds it to `clockSeconds` on the rescue tick. Cadence: `escape-pod-cadence.test.ts` (3) and `v6-cadence.test.ts`/`v6-hash.test.ts` green (hash equal at 30, 60 and 144 Hz; pristine pin unmoved). `v25-seams-tripwire` (12): the `"rescue"` purpose is allowed in its one consumer and nowhere else; `hull-wear-tripwire` and `damaged-equipment-in-use` guards green with no edit. |
| 11 | D-07 and D-08. One newcomer line after the rescue; the safe survives; only the hold is lost | VERIFIED | `rescueLine` (`event-router.ts:343-361`): "Rescued after N hours/days. Escape pod and hold cargo lost." or "... Escape pod lost." when the hold was empty at the eject (`escapePodLaunched.holdCargoLost`, R2-02). Shown on the station message and the message rows (`escape-pod-flow.test.ts` "should show the rescue line ..."; "a rescue with nothing in the hold" keeps the safe). REQUIREMENTS.md DEATH-02 reads "losing the cargo in the hold". The e2e asserts the station message starts "Rescued after ". |
| 12 | D-09. A double Escape without a working pod prints a line on the double press only | VERIFIED | `EJECT_REFUSED_TEXT`: "No escape pod fitted." / "Escape pod damaged." (`event-router.ts:313-318`); the input sends the command whatever the equipment and the sim refuses with a reason (`pressEject` doc, `eject-double-press.test.ts` "should send the command whatever the equipment"). Every other refusal returns `[]`, silent. EX-03: a repeated refusal prints again. e2e "the double press without a pod is refused, and the ship flies on". |
| 13 | D-12. The escape state is never saved; no second `mode = "docked"` setter | VERIFIED | See SC4: `snapshotOrRefusal`, `docked-entry` guard. The docking autosave (the rescue's one write, e2e `committed: base.committed + 1`) is recorded in the FIDELITY row for "Autosave on docking" (E-404 pointer fixed in IN-05). |
| 14 | Pitfalls 10, 14, 15, 16, 17, 24, 25 (ROADMAP) | VERIFIED | 10: no trade-in factor copied (`doppelganger.ts` header; `hull-wear-tripwire` green). 14: no `killPlayer`/`playerDestroyed` (`player-death-producer` guard, flow test). 15: one `enterDocked`. 16: docked, launching, dead, paused (the input disarms), countdown, two commands in one tick, a lethal hit on the eject tick (the pod block runs before the shot stage; "lethal shot" test), bad dt before any change (`requireStepDt` tests). 17: identity-checked, id cleared at every world boundary (`FlightState.doppelgangerId at the world boundaries`, `entity-id-scope` guard). 24: the pod is in the single-instance, damageable and visible sets and in the save allow-list (reload test). 25: stateless stream, applied as seconds, not ticks. |

**Score:** 14/14 truths verified (0 present, behavior-unverified). Every behavior-dependent truth (state transitions on the eject, the ride, the rescue; cancellation of the countdown; cleanup of the abandoned ship's id) has a passing behavioral test; none rests on symbol presence.

### Deferred Items

None. Capsules, hulks and crews belong to Phase 32 as scheduled and are not part of this goal.

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `src/sim/player/escape-pod.ts` | eject, constants, rescue draw | VERIFIED | 230 lines, substantive, called from `sim.ts:234`, constants used at `sim.ts:238-270`. |
| `src/sim/world/doppelganger.ts` | spawn, identity check, explosion | VERIFIED | Called by `escape-pod.ts` and `sim.ts`; spawn is nil-safe. |
| `src/sim/dock/enter.ts` | the one docked entry | VERIFIED | Used by `dock/step.ts`, `dock/computer.ts`, `flight/step.ts`; guarded. |
| `src/input/keyboard.ts` (`pressEject`) | double-press tracker | VERIFIED | Wired by `start-session.ts:914`; 22 tests. |
| `src/sim/player/outfitting.ts` (`escapePodStatusFor`, `withoutEscapePod`) | pod status, F3 sale | VERIFIED | Read by `sim-driver.ts:396` (the step option) and `event-router.ts:620`. |
| `src/app/session/event-router.ts` (`rescueLine`, refusal text, `escapePodLaunched`) | the lines and the profile change | VERIFIED | Subscribed (`escapePodLaunched: ["stationFlow"]`, `ejectRefused: ["hudMessages"]`). |
| `tests/e2e/escape-pod.spec.ts` | browser journey | VERIFIED | 3 tests; assertions on the probe, not pixels (D-08). |
| FIDELITY rows (E-430 to E-445 plus the Phase 31 table rows) | records of every divergence | VERIFIED | Present at `FIDELITY.md:422-437`, contract against the pinned Oolite 82/82 per the orchestrator. |
| `CHANGELOG.md` entries | user-visible changes | VERIFIED | Lines 52-64 and following. |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| keyboard double press | `ejectEscapePod` | `{kind: "ejectEscapePod"}` command, `stepSim` `commands.some` | WIRED | `sim.ts:211, 234`. |
| `stepFlight` rescue arm | `enterDocked` | `facts.escapeRescue` | WIRED | `flight/step.ts:447-465`; `terminalTransition = true`. |
| `docked` event | shields, energy, hold, autosave, line | `dockReset`, `unloadHold`, `rescueLine`, `autosave()` | WIRED | `combat/step.ts:319`, `event-router.ts:555-612`. |
| `escapePodLaunched` event | profile loses the pod | `commitProfile(withoutEscapePod(...))` | WIRED | `event-router.ts:620`. |
| `explodeDoppelganger` | `killShip`, explosion layer | `shipDestroyed` event, no killer | WIRED | `doppelganger.ts:158`; explosion layer cleared on `docked`. |
| profile | `options.escapePod` | `escapePodStatusFor` each step | WIRED | `sim-driver.ts:396`. |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| Rescue line | `clockDelta`, `holdCargoLost` | `rescueClockDelta` (seeded stream) and the eject's emptied hold | Yes, from the sim events | FLOWING |
| Station date after rescue | `clockSeconds` | `enterDocked` adds the drawn delta | Yes (e2e: `lastClock >= base + 43,200`) | FLOWING |
| Refusal line | `ejectRefused.reason` | `escapePodStatusFor(profile)` | Yes | FLOWING |

### Behavioral Spot-Checks

Run in Docker by this verifier at HEAD:

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| The eject, ride, rescue, draws, cadence, input, app flow, F3 sale, doppelganger, tail contract, five guards | `docker compose run --rm test npx vitest run` over 18 phase files | 18 files, 358 tests passed | PASS |
| All guards plus sim-driver, render-driver, step-options, leave-guard, probe-publisher, tractor, proximity, v6 hash and cadence, ledger, F3 UI, save-controller, session-order | `docker compose run --rm test npx vitest run tests/guards ...` | 61 files, 1,462 tests passed | PASS |
| Types and lint | `docker compose run --rm typecheck`, `docker compose run --rm lint` | exit 0 and exit 0 (Prettier clean) | PASS |

Remote evidence supplied by the orchestrator, not rerun: `verify-full` at fa647eb0 exit 0 (563 files, 18,683 unit tests, second project 348, Chromium 231, seams, production smoke); after the review fixes the full unit suite 564 files / 18,701 tests at 0ba835ff, `verify`, `test:acceptance` 21/21, collisions 21/21, traffic 21/21 (20 seeds, 0 violations), escape-pod e2e 3/3 up to f1bad34e; `npm run test:oolite-src` 8 files / 1,621 tests; FIDELITY contract with `OOLITE_SRC` 82/82. The remote full unit suite runs every prior phase's test files, so there is no cross-phase regression.

### Probe Execution

No probes are declared by the phase and no `scripts/*/tests/probe-*.sh` apply. Step 7c: SKIPPED.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| DEATH-02 | 31-03, 31-04, 31-05, 31-07, 31-08 | Buy the pod, eject, ride 10 s, abandoned ship drifts and explodes, rescued at the main station keeping ship, equipment, credits, fuel, losing the hold cargo and the pod, Clean, clock advanced | SATISFIED | Truths 1, 2, 6-11. |
| DEATH-09 | 31-02, 31-03, 31-05 | Refusals where Oolite refuses, cancels the countdown, a screen-closing Escape never counts, escape never saved, rescue through the ordinary docking path | SATISFIED | Truths 3, 4, 13. |
| FOUND-22 | 31-01 | `SaveControllerDeps.syncEconomyProbe` removed | SATISFIED | Truth 5. |

All three IDs appear in REQUIREMENTS.md (lines 30, 31, 44; traceability table lines 100-102 "Complete"). No other requirement is mapped to Phase 31, so none is orphaned.

### Anti-Patterns Found

`git diff 69a7af54..HEAD -U0 -- src` shows no added `TBD`, `FIXME`, `XXX`, `TODO`, `HACK` or `PLACEHOLDER`. No stub returns on the new paths: the empty-array returns in `ejectEscapePod` are the documented silent refusals and are asserted by tests. No hardcoded empty props on the rendered path. None found.

### Human Verification

The one human check named by plan 31-07, the abandoned ship's explosion seen in a real GPU view, was done by the orchestrator on 2026-12-19 at about 06:45Z (remote Playwright MCP, Chromium on an NVIDIA RTX 4060, ANGLE D3D12, hardware GPU; main at f1bad34e, b08ee02d adds docs only; URL `/?test=1&traffic=1&clock=manual`, pod granted in flight, Escape pressed twice). Reported result, recorded here as passed evidence (this verifier did not repeat it; the Playwright MCP is not reachable from this session):

- During the ride the HUD canvas showed and drew only the message rows (`hud.elements` = `["message"]`), camera forward from the pod.
- `sim.doppelganger` stayed true for exactly 1,200 ticks. In the first frame after it turned false (0 to 19 ticks after E+1200), the explosion burst was visible in front of the pod, just below the centre of the view. 60 ticks later it had faded, consistent with the 1.5 s tail.
- The rescue docked at Lave with the credits kept, the hold empty and the line "Rescued after 7 days. Escape pod lost.", correct for an empty hold at the eject (R2-02).
- After relaunch: mode `inFlight` with all 12 HUD elements drawn.

The two other items the fixers flagged, the R2-02 wording and the EX-01 cargo pod in tow being scooped during the ride, are decided or faithful behaviours (EX-01 follows `ShipEntity.m:3729-3803`) and covered by tests (`escape-pod-flow` "a rescue with nothing in the hold", `rescueLine` it.each, `tractor.test.ts`). No gap remains that needs a human, so none is listed as an open item.

### Gaps Summary

No gaps. The code at HEAD delivers the phase goal: an owned and working Escape Pod can be bought at F3 and ejected with a double Escape in flight; the 10 s ride (plus the 1.5 s explosion tail, a recorded divergence) ends with the abandoned ship exploded and the player docked through the one shared docking path with the ship, equipment, credits, fuel and safe, without the hold cargo, the pod or the legal record, the clock advanced by Oolite's 12 h + 0 to 127 x 1.5 h from a stateless stream; nothing is saved during the ride and no death flow runs. `syncEconomyProbe` is gone from `SaveControllerDeps`. Advisory notes, none blocking: per the orchestrator the 20-seed, collisions and traffic acceptance runs were made on 9d41aa80 and the collisions run again on 0ba835ff; the later `src` fixes (R2-02, R2-03 and the doc/pointer rounds) touch the pod's app line, the dust and the stellar radius reads, which no acceptance rule names, and the full unit suite plus `verify` were rerun on 0ba835ff.

---

_Verified: 2026-12-19T07:10:00Z_
_Verifier: Claude (gsd-verifier)_
