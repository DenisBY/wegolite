# Phase 31: Player Escape Pod - Research

**Researched:** 2026-12-18
**Domain:** Deterministic simulation (player flight mode, rescue docking, keyed RNG), world entity spawn (doppelganger), input (double press), F3 sale, app event routing, persistence boundaries
**Confidence:** HIGH for Oolite behaviour and Wegolite seams (all read at file:line this session); MEDIUM for the recommended design choices (they are recommendations, open for discuss-phase)

## Summary

Oolite's escape pod is a short, fully scripted sequence: a double press of the eject key on a flight view (not paused, not on any GUI screen) calls `launchEscapeCapsule`, which in one frame draws a rescue clock jump of `43200 + 5400 * (ranrot_rand() & 127)` seconds, spawns an AI-less copy of the player's ship ("doppelganger") that drifts on at the old forward speed with thrust 0, swaps the player's mesh for the escape capsule, pushes it up 15 m/s and back 90 m/s relative to the abandoned ship, removes the first escape-pod item, clears the legal status (bounty 0), deletes every cargo pod, sets energy to 25, and puts the player in `STATUS_ESCAPE_SEQUENCE`. In that status the player takes no damage and cannot collide, the cabin does not heat, no flight control is polled (not even pause), the HUD is not drawn, and the clock and the forward shot timer keep running. When `shot_time > ESCAPE_SEQUENCE_TIME` (10.0 s, strict) the doppelganger explodes and the player enters the main station's dock through the ordinary `enterDock:` / `docked` path; the ship, the remaining equipment (damaged items stay damaged), credits, fuel and the manifest's safe (gold, platinum, gem-stones up to the per-good safe) are kept.

Wegolite already holds every seam this needs: `FlightMode` has `"escapePod"` with no producer, `FlightState.doppelgangerId` exists and is hashed, the `docked` event already allows `via: "escapePod"`, `rescue` (code 19) is a reserved stateless RNG purpose, the capsule and `cobra3-player` records are compiled, and four tripwires (`escape-pod-mode-tripwire`, `v25-seams-tripwire` rules b, c and d, `dead-mode-gates`, `damaged-equipment-in-use`) fail on the first consumer and name what to review. No new hashed field is needed: Oolite's own timer is the forward-facing shot timer, which Wegolite already keeps as `PlayerCombatState.shotTicks` (saturating at 12,000 ticks), and the pod's velocity is Oolite's player `velocity`, which Wegolite keeps as `FlightState.drift`.

The main risks are (1) a second "docked" setter outside the dock code (the rescue must reuse one shared docked-entry helper), (2) mode gates that compare with `"inFlight"` and silently freeze or blank the world during the ride (`sim.ts` world-step gate, render-driver NPC models, combat ledger player records), (3) the doppelganger being braked by the ordinary ship drift pass (Oolite sets its thrust to 0), and (4) the double press counting an Escape that closed a screen.

**Primary recommendation:** Build a tracer sim slice first (eject command, `escapePod` stepping, the timer on `combat.shotTicks.fore`, read at the start of the tick and compared with `>=` (the explosion on tick E+1200, E the eject tick, the rescue after the D-01 tail on tick E+1380; erratum 2026-12-18, review finding #3, plan review rounds 3 and 4: this sentence is rewritten, its first form named a strict 1,201-tick timer), rescue through a shared docked-entry helper, clock draw from `"rescue"`), then the doppelganger, then input/F3/app, with FOUND-22 as an independent small plan in Wave 1 and a close plan for FIDELITY/PROJECT/acceptance.

<user_constraints>
## User Constraints (no CONTEXT.md yet)

No `31-CONTEXT.md` exists: by owner order the sequence is research, then discuss-phase, then a top-up research, then planning. The constraints below are carried from ROADMAP.md (Phase 31 section and v2.5 ordering rules) and REQUIREMENTS.md and are locked unless discuss-phase changes them. The section "Open questions for discuss-phase" lists what is still open, each with a recommendation.

### Locked by ROADMAP / REQUIREMENTS (carried, paraphrased with source)
- DEATH-02: the escape pod is sold at F3; a double press of Escape in flight ejects; a ride of about 10 s; the abandoned ship drifts on and explodes; the player is docked at the main station; ship, equipment (damaged stays damaged), credits and fuel are kept; cargo and the pod are lost; legal status cleared; the clock advances by Oolite's rule, tested at its boundaries; no insurance money and no new ship (S6).
- DEATH-09: eject is refused while docked, dead or without a (working) pod; it cancels a running hyperspace countdown; an Escape that closes a screen never counts as the first press; the escape state is never saved; the rescue arrives through the ordinary docking path.
- FOUND-22: remove `SaveControllerDeps.syncEconomyProbe` (todo `2026-12-13-unused-save-controller-economy-probe-dep.md`).
- v2.5 ordering rules (ROADMAP.md lines 150-197): the pod is not a death and never reaches the game-over flow; new draws use stateless purposes (`"rescue"`, never `"eject"`); `hull-wear-tripwire` stays green without edits and the doppelganger copies no trade-in factor; the pod step is named without the token `autopilot` (`damaged-equipment-in-use` rule (a)); the unreachable "Life Support Failure!" branch gets a tripwire, not a port; no snapshot version bump (Phase 27 FOUND-21 designed every hashed field); "Phase 31: the PROJECT.md Active line 'continue on insurance' is reworded to the faithful behaviour (S6)".
- Out of scope (REQUIREMENTS.md): the "Life Support Failure!" game over, scripted rescue-time overrides (`escape_pod_rescue_time`), trumble reset, the player's role-memory loss (`clearRolesFromPlayer`).
- Fidelity rule (AGENTS.md): Oolite's behaviour, data and text are the default; every divergence needs reviewer agreement and a `FIDELITY.md` row. Never diverge silently.

### Claude's Discretion
- None recorded yet (no discuss-phase). The design recommendations below are proposals for discuss-phase.

### Deferred Ideas (OUT OF SCOPE)
- NPC escape capsules, abandoned hulks, capsule scooping and crews (Phase 32).
- Capsule `explosion_type` port (todo `2026-12-13-capsule-explosion-type.md`, resolves at Phase 32; the player's pod never explodes).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| DEATH-02 | Buy the pod at F3, eject by double Escape, 10 s ride, abandoned ship drifts and explodes, rescued docked at the main station, keep ship/equipment/credits/fuel, lose cargo and pod, legal cleared, Oolite clock rule tested at its boundaries, no insurance money | Oolite sequence (Findings 1-4), clock draw design (Pattern 3), timer on `shotTicks` (Pattern 2), doppelganger (Pattern 4), F3 list position (Finding 9), cargo safe survives (Finding 3) |
| DEATH-09 | Refused docked/dead/no pod/damaged pod; cancels the countdown; Escape closing a screen never arms; escape state never saved; rescue through the ordinary docking path | Oolite poll gates (Finding 5), input contexts (Pattern 6), `clearHyperspaceAttempt`, `snapshotOrRefusal` refuses every mode but docked, shared docked-entry helper (Pattern 1) |
| FOUND-22 | Remove the unused `SaveControllerDeps.syncEconomyProbe` | Exact call sites (Finding 12) |
</phase_requirements>

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Everything runs in Docker; tests pass only in the container. Commands: `docker compose run --rm test`, `docker compose run --rm test npx vitest run <file>`, `docker compose run --rm typecheck`, `docker compose run --rm lint`, `docker compose run --rm verify`, `docker compose run --rm verify-full`, `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test <spec>"`.
- Gate by change type: `src/sim/` only needs `test`, `lint`, `typecheck`; `src/app/`, `src/input/`, `src/ui/`, `src/render/` need `verify`; `verify-full` for release and render/input/persistence changes (this phase changes input and persistence boundaries, so the phase gate is `verify-full` on the remote machine). Executors run the full suite on the remote via the wrapper; only targeted/lint/typecheck run locally.
- Acceptance reruns by hand on the remote, result in the plan SUMMARY: 20-seed (`npm run test:acceptance`) after any change under `src/sim/npc/**` or `src/sim/world/**`; collisions-on (`npm run test:acceptance:collisions`) after any change under `src/sim/combat/**`; traffic (`npm run test:acceptance:traffic`, about 35 min) after any change under `src/sim/npc/**` or `src/sim/world/**`. `npm run test:oolite-src` at phase close. Thresholds and detectors are frozen.
- `src/sim/` imports no Three.js and touches no DOM; fixed-timestep, deterministic. Rendering, input and UI are downstream through commands and events.
- No database; saves in IndexedDB; save format 7 is docked-only.
- Generated content is never hand-edited.
- Surgical changes; every changed line traces to the task.
- Documentation in English; CHANGELOG `## [Unreleased]` entry in the same commit as a user-visible change.
- Fidelity rule: FIDELITY.md row for every divergence.
- Agent skills: the planner names `vitest` / `javascript-testing-expert` for property tests and `playwright-best-practices` for browser specs in task actions; `render-skills-pointer` for any task touching render code.
- Scratch reproductions live under `/tmp` and are mounted into the container; never `until ! pgrep -f` waits.
- Twin-hash / golden re-pins: standing approval for v2.5 when the cause is measured and Node equals browser (memory: twin hash re-pin standing approval).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Eject decision, pod motion, 10 s timer, rescue docking, clock jump, legal clear, hold clear | Simulation (`src/sim/flight`, `src/sim/dock`, `src/sim/combat`) | — | Deterministic, hashed, replayed in Node; Oolite does it in the player entity update |
| Doppelganger spawn, drift, removal | Simulation (`src/sim/world`) | — | World entity with an id; must replay identically |
| "Has a working pod" fact | Simulation helper in `src/sim/player/outfitting.ts` | App (builds step options from the profile) | Guard rule (d) keeps `EQ_ESCAPE_POD` spelled only there; the profile is app-owned |
| Removing the pod item from the profile | App (`event-router.ts` on a sim event, `commitProfile`) | Sim helper (pure profile transform in `outfitting.ts`) | The profile lives in the app; same pattern as `addScoopedFuel` |
| Double-press detection | Input (`src/input/`) | — | Oolite uses wall-clock time (`NSDate`), not game time; an input concern with an injectable clock |
| F3 sale | Sim rules (`outfitting.ts` lists) | UI/station controller (existing F3 path) | Existing purchase door; one list entry |
| HUD hidden, message line, scene during ride | App/render (`render-driver.ts`, `event-router.ts`) | — | Downstream of state and events |
| Never saved | Persistence (`save-controller.ts` `snapshotOrRefusal`) | — | Already refuses every mode but docked |
| Leave-page prompt during ride | App (`leave-guard.ts`) | — | Fail-closed list of modes |

## Standard Stack

No new library. The phase uses the existing stack only. [VERIFIED: package.json scripts read this session]

### Core (existing)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TypeScript | repo-pinned | Sim, app, input | Project stack |
| Vitest | repo-pinned | Unit, property, guard tests (`npm run test`, `test:fast`) | Project stack |
| fast-check | repo-pinned | Property tests (already used, e.g. `tests/sim/flight-escape-pod-mode.test.ts`) | Project stack |
| Playwright | repo-pinned (Docker image) | Browser spec for eject → rescue (`?test=1&traffic=1`) | Project stack |

**Installation:** none.

## Package Legitimacy Audit

No external package is installed by this phase.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| (none) | — | — | — | — | — | — |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Findings: Oolite behaviour (pin 7437f22, `/home/opencode/git/oolite`)

### Finding 1: `launchEscapeCapsule`, in order
[VERIFIED: src/Core/Entities/PlayerEntity.m:5806-5926, read this session]
1. If a GUI screen is shown, switch to the main view; view direction FORWARD.
2. `if status == STATUS_DEAD return nil`.
3. Clock: `ship_clock_adjust += 43200 + 5400 * (ranrot_rand() & 127); // add up to 8 days until rescue!` (the scripted `escape_pod_rescue_time` override is out of scope). Range 43,200 s to 43,200 + 5,400 × 127 = 729,000 s.
4. `dockingClearanceStatus = DOCKING_CLEARANCE_STATUS_NOT_REQUIRED;` (no unauthorised-docking penalty at the rescue).
5. `flightSpeed = fmin(flightSpeed, maxFlightSpeed);` (torus speed clamped).
6. Doppelganger (`createDoppelganger`, `PlayerEntity.m:5785-5804`: `newShipWithName:[self shipDataKey] usePlayerProxy:YES`, same position and orientation, CLASS_NEUTRAL, BEHAVIOUR_IDLE, `nullAI`, temperature copied, `copyValuesFromPlayer`). Inside `if (doppelganger)`: `setVelocity: v_forward * flightSpeed`, speed 0, desiredSpeed 0, `setRoll:0.2 * (randf() - 0.5)`, `setOwner:self`, `setThrust:0 // drifts`, `addEntity`.
7. `setFoundTarget:doppelganger`, then `setStatus:STATUS_ESCAPE_SEQUENCE`.
8. Position moved down by the ship's bounding-box height and back by half its depth (old ship's box, before the mesh swap).
9. Mesh := escape-capsule mesh (`setMesh:` → `setDrawable:` sets `collision_radius = [drawable collisionRadius]`, `OOEntityWithDrawable.m:46-57`): the player's radius during the ride is the capsule's.
10. `flightSpeed`, pitch, roll, yaw and `thrust` set to 0.
11. `setVelocity: doppelganger.velocity + 15 * v_up - 90 * v_forward`.
12. Remove the first item providing `EQ_ESCAPE_POD`.
13. Target system := current system; dock target := main station.
14. Script event `shipLaunchedEscapePod`; `setBounty:0 withReason:kOOLegalStatusReasonEscapePod`.
15. Role memory loss, trumble reset (both out of scope).
16. `[cargo removeAllObjects];` (cargo pods only, see Finding 3).
17. `energy = 25;`
18. `[UNIVERSE addMessage:DESC(@"escape-sequence") forCount:4.5];` — text `"escape-sequence" = "Escape sequence active.";` [VERIFIED: Resources/Config/descriptions.plist:538].
19. `resetShotTime` and `forward_shot_time = aft_shot_time = port_shot_time = starboard_shot_time = 0.0;` — "otherwise we may end up with a broken escape pod sequence".

Oolite has no explicit torus disengage and no explicit hyperspace-countdown cancel here: the status change stops both (the countdown is only advanced in `STATUS_WITCHSPACE_COUNTDOWN`). Wegolite must clear its attempt state explicitly (`clearHyperspaceAttempt`) and reset the torus.

### Finding 2: The ride (`STATUS_ESCAPE_SEQUENCE`)
- Update: `STATUS_ESCAPE_SEQUENCE` runs `performAutopilotUpdates` = `processBehaviour` + `applyVelocity` + `doBookkeeping` [VERIFIED: PlayerEntity.m:2419-2425, 3222-3227]. With thrust 0, `applyThrust` does not brake the velocity (`if (thrust)`, ShipEntity.m:5808-5822), so the pod drifts unbraked.
- `updateClocks` runs every status: `shot_time += dt`, `ship_clock += dt`, and the `ship_clock_adjust` is applied gradually (7,200 × dt, or 115,200 × dt above one day) [VERIFIED: PlayerEntity.m:2391-2392, 3110-3134]. Wegolite applies clock jumps at once (precedent: `DOCK_COMPUTER_CLOCK_DELTA = 1200`, `src/sim/dock/computer.ts:38`).
- `doBookkeeping`: weapon cooling, facing shot times `+= dt`, `shot_time` copied from the current (forward) facing [VERIFIED: PlayerEntity.m:2470-2513]. Shield recharge runs; the sun block runs (skim: `fuel_accumulator += dt * flightSpeed * 0.010 / fuelChargeRate` — `flightSpeed` is 0, so no fuel, though "Fuel scoop active." can still print) [VERIFIED: PlayerEntity.m:2627-2654].
- Cabin heat skipped: the block is guarded against `STATUS_ESCAPE_SEQUENCE` and `STATUS_ENTERING_WITCHSPACE` [VERIFIED: PlayerEntity.m:2657-2676].
- No damage: `takeEnergyDamage` returns for `STATUS_DEAD` and `STATUS_ESCAPE_SEQUENCE` [VERIFIED: PlayerEntity.m:5607-5610]. No collision: `canCollide` is NO for START_GAME, DOCKING, DOCKED, DEAD, ESCAPE_SEQUENCE [VERIFIED: PlayerEntity.m:2241-2255]. Heat and scrape damage check only DEAD, but neither can reach the pod (no collisions, no cabin heat).
- Still a target: NPCs' `isValidTarget` refuses only docked or dead ships [VERIFIED: ShipEntity.m:8638-8656 via `src/sim/world/view-impl.ts` scannerBody comment], so NPCs may still lock and fire at the pod; the shots do no damage.
  - Erratum 2026-12-18 (plan review round 1, findings #1 and #2): the shots do not even reach the pod. Oolite's beam loop takes only entities whose `canCollide` is YES (`Universe.m:5576-5578`), and the pod's is NO (`PlayerEntity.m:2241-2255`), so a beam passes through it; the collision regions skip it too (`Universe.m:6726-6730`), so no NPC gets a proximity alert from it. Wegolite's D-05 is therefore faithful.
- HUD: `Universe.m:4718-4723` — `case STATUS_DEAD: case STATUS_ESCAPE_SEQUENCE: case STATUS_START_GAME: // no HUD rendering in these modes`; messages still draw (`drawMessage` after the HUD) [VERIFIED: src/Core/Universe.m:4718-4737].
- Controls: `pollFlightControls` runs only in `STATUS_IN_FLIGHT` and `STATUS_WITCHSPACE_COUNTDOWN` [VERIFIED: PlayerEntityControls.m:648-692]; the pause key lives inside it (`:1732`), so the ride cannot be paused in Oolite.
- End: `(status == STATUS_ESCAPE_SEQUENCE) && (shot_time > ESCAPE_SEQUENCE_TIME)` (strict), `#define ESCAPE_SEQUENCE_TIME 10.0` [VERIFIED: PlayerEntity.m:2678-2736; PlayerEntity.h:304]: bounty 0 again, thrust restored, `escapePodSequenceOver` event, then with a station dock target: `[doppelganger becomeExplosion]`, ship mesh restored, VIEW_FORWARD, `enterDock:`. Without a station: STATUS_DEAD + `"gameoverscreen-escape-pod" = "Life Support Failure!"` [VERIFIED: descriptions.plist:1990] — unreachable in Wegolite (every system has its main station), tripwire only.
- `enterDock:` (STATUS_DOCKING, clears ident, autopilot, hyperspeed, target, identity orientation, break pattern) then `docked` (energy and shields max, ship temperature 60, `unloadCargoPods`, import check, contracts, `getFined` if marked) [VERIFIED: PlayerEntity.m:6258-6295, 6297-6390]. `getFined` returns at legal status 0 [VERIFIED: PlayerEntity.m:10450-10453], so a police mark costs nothing after the bounty reset.
- Autosave: Oolite autosaves only at launch (`handleUndockControl`, PlayerEntityControls.m:4174-4186). Wegolite also autosaves on every docking (FIDELITY row "Autosave on docking (SAVE-R2, Phase 26.1)", FIDELITY.md:396), so the rescued state is written by the ordinary docked path.

### Finding 3: What is kept and lost
- Kept: ship, all equipment except the first pod item, damaged items stay damaged (`_DAMAGED` keys are different keys, `ShipEntity.m:2803-2818`), credits, fuel.
- Lost: cargo pods (`cargo` array). **The manifest is not cleared**: at launch `loadCargoPodsForType:fromManifest:` leaves the safe amount of kilogram/gram goods (gold, platinum, gem-stones) in `shipCommodityData` [VERIFIED: PlayerEntity.m:299-357, 410-418], and `unloadCargoPods` at docking merges the (now empty) pods back. So the safe survives the ejection in Oolite. Wegolite mirrors this exactly: `loadCargoPods` keeps "up to 499 kg / 499,999 g of a good in kilograms or grams" in the manifest [VERIFIED: src/sim/economy/cargo.ts:175-190] and the hold pods live in `PlayerCombatState.hold`. Clearing `combat.hold` only is the faithful port. REQUIREMENTS says "cargo is lost"; see Open Question Q6.
- Legal status 0; energy 25 during the ride, full at docking.

### Finding 4: Body during the ride
- Radius: the capsule's collision radius (Finding 1, step 9). Wegolite's compiled capsule record: radius `5.892836570739746`, mass `618.8812255859375` (Phase 27 plan 27-08 summary) [CITED: .planning/phases/27-snapshot-v6-and-content/27-08-SUMMARY.md]. Because the pod never collides, the radius matters only to NPC range/steering reads (`PLAYER_COLLISION_RADIUS_M = 72.69734954833984`, `src/sim/npc/stats.ts:564`, used by `view-impl.ts:1387`, `stellar.ts:89`, `world/step.ts:594,706`) and to the stellar contact record (which the ledger ignores outside `inFlight`). See Q9.

### Finding 5: When eject is polled
[VERIFIED: PlayerEntityControls.m:1099, 1110, 1434-1463; OOMouseInteractionMode.h:31-35]
- Inside `else if (!paused)` and inside `if (OOMouseInteractionModeIsFlightMode(...))`: eject works only on a flight view, never on an in-flight GUI screen (F5, F6, F7, F8) and never while paused. **Correction:** `.planning/research/FEATURES.md` says eject works with an in-flight GUI screen open; the code says otherwise.
- Only in `STATUS_IN_FLIGHT` / `STATUS_WITCHSPACE_COUNTDOWN` (not while launching).
- `if (checkKeyPress(n_key_launch_escapepod) && [self hasEscapePod])` — `hasEscapePod` = `hasEquipmentItemProviding:@"EQ_ESCAPE_POD"` (ShipEntity.m:3613-3616): a damaged pod is no pod.
- Double press: the first press sets `escapePodKey_pressed = YES`, `escapePodKeyResetTime = now + KEY_REPEAT_INTERVAL` (`#define KEY_REPEAT_INTERVAL 0.20`, PlayerEntity.h:311) and clears the key (a held key does not repeat into a second press). The second press clears the flag and launches only `if (timeNow < escapePodKeyResetTime)`. A late second press only disarms; a third press arms again. Time is `[NSDate timeIntervalSinceReferenceDate]` (wall clock, not game time). The user default `escape-pod-activation-immediate` skips the double press (not needed).

## Findings: Wegolite seams (HEAD 39f4b023)

### Finding 6: Flight state and modes
- `export type FlightMode = "docked" | "launching" | "inFlight" | "dead" | "escapePod";` — the doc comment: "It must never be stepped as flight and is never saved (`snapshotForSave` refuses every mode but `"docked"`)." [VERIFIED: src/sim/flight/state.ts:28-34]
- `FlightState` fields include `clockSeconds`, `flightTime`, `torus`, `hyperspaceCountdown`, `hyperspaceTarget`, `launchElapsed`, `impulse`, `drift` ("Oolite's player `velocity`: the Newtonian drift beside the scalar `speed`"), `doppelgangerId` [VERIFIED: src/sim/flight/state.ts:55-118]. `doppelgangerId` must be `NO_ENTITY` again at every world boundary (jump, docking, death); `serializeFlight` prints `escape=<id>` only when set.
- `stepFlight` (`src/sim/flight/step.ts`): command drain gated on the mode at the start of the step; motion only for launching/inFlight; the drift integrates at 4a (`state.position = add(state.position, scale(state.drift, dt)); state.drift = brakePlayerDrift(...)` at lines 397-400) — the pod must integrate `drift` **without** braking; clock/`flightTime` advance in step 5 for every mode but docked and terminal transitions; dead returns early.
- `stepSim` (`src/sim/sim.ts`): returns `[]` for dead (line 144); world step gate `(player.mode === "launching" || player.mode === "inFlight") && !jumped` (lines 234-238) — must include `escapePod` or the world freezes during the ride; jettison/rotate only `inFlight` (keep).
- Docking today: `dockWithComputer` (`src/sim/dock/computer.ts`) and manual capture (`src/sim/dock/step.ts:205-228`) each set `mode = "docked"`, zero motion, place the dock-mouth pose, reset the torus, `clockSeconds += delta`, `dockCount += 1`, `clearHyperspaceAttempt`, and return `{ kind: "docked", via, clockDelta }`. Event: `{ kind: "docked"; via: "manual" | "computer" | "escapePod"; clockDelta: number; }` [VERIFIED: src/sim/events.ts:124-136].
- `killPlayer` (`src/sim/combat/death.ts:94-95`): `if (player.mode !== "inFlight") return; player.mode = "dead";` — must not be used for the pod.

### Finding 7: Combat state, ledger, gates
- Timer: `shotTicks: PerFacing` — "Ticks since the last shot per facing, saturating at the start value: the recharge gate's timers, Oolite's per-facing `shot_time`" [VERIFIED: src/sim/combat/state.ts:94-100]; saturation `SHOT_TIMER_SATURATION_TICKS = INITIAL_SHOT_TIME * TICKS_PER_SECOND` with `INITIAL_SHOT_TIME = 100` [VERIFIED: src/sim/combat/constants.ts:133,140], i.e. 12,000 ticks; advanced by `coolWeapons` (`src/sim/combat/weapons.ts:93-95`), which runs only `if (player.mode === "launching" || player.mode === "inFlight")` (`src/sim/combat/step.ts:359`).
- Shot target: the player is a shot target only in launching/inFlight (`src/sim/combat/step.ts:818-827`); collider only inFlight (`src/sim/combat/collide.ts:459-462`).
- Ledger: `isLethal` requires inFlight (`ledger.ts:238-249`); stellar on the player kills only inFlight (`:364-389`); other player records are skipped only for `dead` or a recorded death (`:391-452`, line 396 `if (player.mode === "dead" || outcome?.playerDeath !== undefined)`) — a laser, scrape or heat record reaching a pod would still apply damage. Add `escapePod` to the skip (Oolite `takeEnergyDamage` returns, PlayerEntity.m:5607-5610).
- Stellar contact always tests the player sphere with `PLAYER_COLLISION_RADIUS_M` (`src/sim/combat/stellar.ts:87-91`); harmless outside inFlight because the ledger ignores it.

### Finding 8: RNG
- `forkSeed(worldSeed, entityId, purpose)` = `mix32(mix32(worldSeed, entityId), RNG_PURPOSE_CODES[purpose])` [VERIFIED: src/sim/rng.ts:230-241]. Purpose codes: `eject: 12,` and `rescue: 19,` [VERIFIED: src/sim/rng.ts:179,186]; the doc says `"rescue" (code 19): the player's ejection draws, the rescue clock advance and the doppelganger's roll (Phase 31; research pitfall 25: the rescue clock draws from this purpose, never from "eject")` [VERIFIED: src/sim/rng.ts:119-120].
- Pattern to copy: `dockFineDraw(worldSeed, tick)` = `createRngState(mix32(forkSeed(worldSeed, PLAYER_ID, "dockfine"), tick >>> 0))` then `Math.floor(rngNext(state) * DOCK_FINE_DRAWS)` [VERIFIED: src/sim/law/dock-check.ts:85-98]. `stepSim` gets `world.worldSeed` for it (`src/sim/sim.ts:195-200`).

### Finding 9: Equipment and F3
- `EQ_ESCAPE_POD` compiled: `"name": "Escape Pod"`, `"price": 10000`, `"priceUnit": "decicredits"`, `"techLevel": 6`, description "A simple emergency capsule with a life-support system, purchase includes comprehensive insurance for your ship and systems." [VERIFIED: src/content/generated/equipment.json:100-108]. Oolite row `( 6, 10000, "Escape Pod", "EQ_ESCAPE_POD", ...)` sits right after Fuel Scoops [VERIFIED: Resources/Config/equipment.plist:43-59].
- `VISIBLE_EQUIPMENT_KEYS` = `"EQ_FUEL", "EQ_CARGO_BAY", "EQ_FUEL_SCOOPS", "EQ_DOCK_COMP", "EQ_GAL_DRIVE", "EQ_ADVANCED_COMPASS", "EQ_ADVANCED_NAVIGATIONAL_ARRAY", "EQ_MISSILE", "EQ_PASSENGER_BERTH", "EQ_PASSENGER_BERTH_REMOVAL", "EQ_MISSILE_REMOVAL", "EQ_HEAT_SHIELD"` (no pod); `SINGLE_INSTANCE_KEYS` includes `"EQ_ESCAPE_POD"` [VERIFIED: src/sim/player/outfitting.ts:79-110]. `REPAIRABLE_EQUIPMENT_KEYS = DAMAGEABLE_EQUIPMENT_KEYS` (`outfitting.ts:823`), so a damaged pod is already repairable at F3.
- Pattern for the "working item" fact: `heatInsulationFor(equipment, damaged)` — `equipment.includes("EQ_HEAT_SHIELD") && !damaged.includes("EQ_HEAT_SHIELD")`, "The key stays spelled in this file only (guard rule (d) of `v25-seams-tripwire`)" [VERIFIED: src/sim/player/outfitting.ts:186-200]. The sim driver passes it each step from the live profile (`src/app/session/sim-driver.ts:385-390`).

### Finding 10: Input
- `eject: Object.freeze(["Escape"])`, label `eject: "Eject (double press)"`, context `eject: contexts("flight")` [VERIFIED: src/input/actions.ts:237,309,440]. `keyboard.ts:73` comment: "`fire` and `jettison` are held frame fields and `eject` has no command". In screen contexts Escape is Back; paused resolves only pause; `setContext` clears the queues; the in-flight chart's Back is queued and the context changes on the drain.
- The flight controller returns `ZERO_INTENT` unless `view.mode === "inFlight"` (`src/sim/flight/controller.ts:92`), so the pod cannot be steered.

### Finding 11: App
- Router `docked` case: unload hold, import manifest check, `payFine`, guards reset, close chart/status, `ctx.core.lastDockClockDelta = event.clockDelta` (`event-router.ts:492`), home station screen, `setContext("dockHome")`, `if (event.via === "computer")` message, clear input, then `autosave()`. `payFine` calls `dockingFine(legalStatus, credits, government)` and returns when it is `undefined` (`event-router.ts:411-424`).
- `save-controller.ts` `snapshotOrRefusal` refuses game over / dead ("not-ready") and every mode but docked ("in-flight") → an escape state is never saved.
- `leave-guard.ts`: `leaveNeedsConfirm` true only for launching/inFlight (fail closed) → the pod needs adding.
- `render-driver.ts`: `const hudHidden = (currentState.mode === "docked" && !preRolling) || dead;` (line 887); NPC models open only `if (currentState.mode === "inFlight")` (line 816); other inFlight-only branches at 538, 835, 875 must be reviewed for the ride.
- `world-lifecycle.ts`: a `docked` event ends the world (no world while docked) → the doppelganger and its explosion vanish with the world on the rescue tick.
- `sim-driver.ts`: `askHeatWarning` only inFlight (keep: Oolite skips cabin heat).

### Finding 12: FOUND-22 call sites
`readonly syncEconomyProbe: () => void;` at `src/app/session/save-controller.ts:87` [VERIFIED]; the save controller body never calls it (rg finds only the declaration in that file). Producer: `src/app/game-session.ts:435` (`createSaveController` deps). Test doubles (corrected by the top-up): the `createSaveController(ctx, {...})` objects at `tests/app/session/save-controller.test.ts:345` and `:2031`, `death-flow.test.ts:246`, `dock-fine.test.ts:634` and `:859`, `launch-guard-flow.test.ts:443`, `legal-status-line.test.ts:472`, `world-lifecycle.test.ts:1755`. Not `save-controller.test.ts:2001` (a `createHyperspaceController` deps object) and not `tests/app/session-order.test.ts:401,480` (a `StationFlowDeps` double and the router's expected call order). **Do not touch** the same-named members of `StationControllerDeps` (`station-controller.ts:105`), `StationFlowDeps` (`event-router.ts:261`, used at `:456`), `HyperspaceControllerDeps` (`hyperspace-controller.ts:96`), `start-session.ts:166`, or the probe publisher itself.

### Finding 13: Tripwires that fire (the phase must review and update each in the same commit as the first consumer)
| Guard | What fires | Required action |
|-------|-----------|-----------------|
| `tests/guards/escape-pod-mode-tripwire.test.ts` | quoted `escapePod` literal outside `state.ts` / `events.ts` | Review its list (stepSim gates, dead-mode gates, `leaveNeedsConfirm`, `screenForMode`, `snapshotForSave`, save-controller skips, `doppelgangerId` clearing with an `entity-id-scope` entry); then retire it or turn it into a pin of the reviewed files |
| `tests/guards/dead-mode-gates.test.ts` | its MODE regex is `docked|launching|inFlight|dead` — it does **not** see `escapePod` | Add `escapePod` to `MODE`, re-pin each file's counts with a review comment (negative comparisons like `mode !== "docked"` in `proximity.ts:375`, `departure.ts:1013,1313`, `start-session.ts`, `station-controller.ts`, `hints.ts` now include the pod) |
| `tests/guards/v25-seams-tripwire.test.ts` (b) | `via: "escapePod"` outside `events.ts` | Review `event-router.ts` docked arm and `sim.ts` `rollDockingFine` (computer only), then update |
| same (c) | `forkSeed` with `"rescue"` outside `rng.ts` | Update to allow the one rescue-draw helper |
| same (d) | `EQ_ESCAPE_POD` outside `outfitting.ts`, `world/ids.ts`, `world/view-impl.ts` | Keep it in `outfitting.ts` behind `providesEscapePod(equipment, damaged)` and a pure `withoutEscapePod(profile)`; extend `damaged-equipment-in-use.test.ts` per the guard's instructions (a damaged pod provides nothing, tested at the sim boundary) |
| `tests/guards/damaged-equipment-in-use.test.ts` (a) | any non-comment `autopilot` token | Name the step `stepEscapePod` / `escapeSequence`, never "autopilot" (Oolite calls the ride `performAutopilotUpdates`) |
| `tests/guards/hull-wear-tripwire.test.ts` | `tradeInFactor` etc. outside `internal-damage.ts` | Doppelganger copies no trade-in factor (Oolite `ProxyPlayerEntity.copyValuesFromPlayer` does); stays green with no edits |
| `tests/guards/capsule-explosion-tripwire.test.ts` | non-comment `escape-capsule` literal in src | The player's pod never explodes; any capsule radius constant must be a pinned numeric constant, not a lookup by that key (or the guard is updated with a recorded reason) |
| `tests/guards/entity-id-scope.test.ts` | new id-holding field / scope | `doppelgangerId` clearing at jump, docking (rescue included) and death |

## Architecture Patterns

### System Architecture Diagram

```
 Keyboard (Escape, flight context only, not paused, no screen)
        |  non-repeat keydown edges
        v
 [input] double-press tracker (injectable clock, 0.20 s window, arm/disarm/arm)
        |  2nd press in window -> Command { kind: "ejectEscapePod" }
        v
 [app sim-driver] drain -> stepOptions.escapePod = providesEscapePod(profile)
        v
 [sim stepFlight] drain at modeAtStart === "inFlight"
        |-- refused: no working pod / combat undefined / not inFlight -> nothing (no event)
        v
 [sim eject] (Oolite order) clamp speed -> doppelganger spawn (if record present)
        -> rescue draws (clock jump, roll) -> mode = "escapePod"
        -> pose offset, drift = doppel velocity + 15 up - 90 fwd, speed/rates 0
        -> clearHyperspaceAttempt, torus reset (the ident lock is kept: Oolite clears it in `enterDock:`, `PlayerEntity.m:6271`; erratum 2026-12-18, review R2-7)
        -> combat: hold = [], legal 0, energy 25, shotTicks all 0, view forward
        -> event escapePodLaunched {clockDelta}
        |                                   \
        v                                    v
 [sim per tick, mode escapePod]         [app router] drop first pod item from profile
   world step runs (NPCs, doppelganger   (commitProfile), message "Escape sequence
   drifts unbraked: id === doppelgangerId) active." 4.5 s, HUD hidden, close overlays
   pod position += drift*dt (no brake)
   clock += dt; coolWeapons advances shotTicks
   ledger skips player records; no collider; no cabin heat
        |
        |  (erratum 2026-12-18, review finding #3: Oolite's eject frame already adds one frame
        |  to the timer, so the plans compare the START-of-tick value with >=: explosion on
        |  tick E+1200, rescue on tick E+1380, E the eject tick; see CONTEXT D-01)
        v  shotTicks.fore >= 1200 (tick E+1200, the 1,201st ride tick): the doppelganger
        |  explodes (killShip, no credit, no debris; D-01) (corrected by the top-up: the facing
        |  key is "fore", and the rescue waits for the explosion tail)
        v  shotTicks.fore >= 1380 (tick E+1380, the 1,381st ride tick; the tail is the default
        |  ship explosion's 1.5 s, see the top-up section) (corrected by the top-up)
 [sim rescue] -> shared enterDocked(state, "escapePod",
   clockDelta = rescue jump) -> mode docked, doppelgangerId = NO_ENTITY
        v
 event docked {via: "escapePod", clockDelta}
        v
 [app router docked arm] unload hold (empty), import check, payFine (0 at status 0),
   home screen, dockHome context, autosave (FIDELITY row 396) -> world lifecycle ends world
```

### Recommended file layout (new and touched)
```
src/sim/
├── player/escape-pod.ts        # NEW: ejectEscapePod(), stepEscapePod(), rescueDraws(); no "autopilot" token
├── dock/enter.ts (or in step.ts) # NEW shared enterDocked(state, via, clockDelta) used by manual, computer, rescue
├── player/outfitting.ts        # providesEscapePod(), withoutEscapePod(); VISIBLE list entry after EQ_FUEL_SCOOPS
├── commands.ts                 # { kind: "ejectEscapePod" }
├── events.ts                   # escapePodLaunched event
├── flight/step.ts              # drain case; escapePod motion branch
├── sim.ts                      # world-step gate incl. escapePod
├── combat/step.ts, ledger.ts   # coolWeapons in escapePod; ledger skip
├── world/drift.ts              # thrust 0 for the doppelganger id
src/input/                      # double-press tracker + command
src/app/session/                # router arms, leave guard, render gates, F3 path
```

### Pattern 1: One docked-entry helper (pitfall 15)
**What:** Extract the block duplicated in `dockWithComputer` and the manual capture (`dock/step.ts:205-228`) into one function that sets `mode = "docked"`, zeroes motion, places the dock-mouth pose, resets the torus, applies `clockSeconds += clockDelta`, increments `dockCount`, calls `clearHyperspaceAttempt`, sets `doppelgangerId = NO_ENTITY`, and returns the `docked` event. Manual, computer and rescue all call it. The rescue passes `via: "escapePod"` and its drawn clock delta.
**When:** The tracer plan, before any rescue code. A pure refactor commit first keeps goldens unchanged (verify by the existing dock tests and replay hashes).

### Pattern 2: Timer on the existing forward shot timer (no new field)
**What:** At eject set all four `shotTicks` to 0 (Oolite resets all four facings and `shot_time`) and `combat.view = "fore"`; let `coolWeapons` run in `escapePod`; the end condition is the start-of-tick `combat.shotTicks.fore >= ESCAPE_SEQUENCE_TICKS` with `ESCAPE_SEQUENCE_TICKS = 10 * TICKS_PER_SECOND` (1,200): tick E+1200, E the eject tick, the 1,201st ride tick with E as ride tick 1 (10.0083 s), independent of frame rate. (Erratum 2026-12-18, review finding #3, plan review round 3: this line first compared the timer with a strict `>`; Oolite's own test is strict, `shot_time > 10.0`, but its eject frame already adds one frame to the timer, so Wegolite's start-of-tick value is compared with `>=`; see CONTEXT D-01.) (corrected by the top-up: the facing key is `"fore"`, not `"forward"` (`FACINGS`, `src/sim/combat/mounts.ts:15-20`); under D-01 the 1,201st tick explodes the doppelganger and the rescue waits for `shotTicks.fore >= 1200 + 180`, tick E+1380, see the top-up section.)
**Why:** It is literally Oolite's timer, avoids a new hashed field (FOUND-21: no later phase adds fields), and the combat hash already covers `shotTicks`. Requires `combat !== undefined` for eject (refuse otherwise; every live session has combat after boot).
**Check `lastShotTicks`:** ~~Oolite's `resetShotTime` sets `last_shot_time`~~ (corrected by the top-up) `resetShotTime` sets only `shot_time = 0.0` (`ShipEntity.m:10080-10083`); `last_shot_time` is untouched. Leave `lastShotTicks` as it is at the eject.

### Pattern 3: Rescue draws, stateless
```typescript
// Source: pattern of src/sim/law/dock-check.ts:85-98 (dockFineDraw)
export function rescueDraws(worldSeed: number, tick: number): { clockDelta: number; roll: number } {
  const state = createRngState(mix32(forkSeed(worldSeed, PLAYER_ID, "rescue"), tick >>> 0));
  const clockDelta = 43200 + 5400 * Math.floor(rngNext(state) * 128); // ranrot_rand() & 127
  const roll = 0.2 * (rngNext(state) - 0.5);                           // randf() - 0.5
  return { clockDelta, roll };
}
```
Draw order follows Oolite (clock before doppelganger). Test the boundaries: draw 0 → 43,200 s; draw 127 → 729,000 s; every result a multiple of 5,400 above 43,200. Apply `clockSeconds += clockDelta` once at the rescue (Wegolite's instant-jump precedent) or at the eject (see Q8); `flightTime` is not advanced by the jump.

### Pattern 4: Doppelganger
**What:** If the `cobra3-player` record is loaded (traffic on), spawn it with `spawnEntity` at the player's pose: `ai` null (Oolite `nullAI`, BEHAVIOUR_IDLE, which levels roll and pitch to 0 through `applySticks`, ShipEntity.m:3708-3722), velocity `forward * min(speed, maxFlightSpeed)`, speed 0, desired speed 0, roll rate from `rescueDraws().roll`, `ownerId = PLAYER_ID`, neutral scan class, temperature copied from the cabin. Store its id in `player.doppelgangerId`. A spawn refusal or a missing record leaves `NO_ENTITY` and the eject still happens (Oolite's `if (doppelganger)`).
**Thrust 0:** `stepShipDrift` brakes every ship by its record thrust unless `hasCutThrustToLand` (`src/sim/world/drift.ts:204-229`). Add an exemption for `entity.id === player.doppelgangerId` (the world step already receives the player) — no new entity field. Do not reuse `hulk` (Phase 32 semantics: halved thrust, crew).
**No trade-in copy:** copy no `tradeInFactor` (hull-wear tripwire).
**Removal:** the world ends with the `docked` event; Oolite's `becomeExplosion` happens behind the docking tunnel and is not visible. ~~Recommended: no kill call, no `shipDestroyed`, record a FIDELITY row (Q1).~~ (corrected by the top-up: D-01 makes the explosion visible; it goes through `killShip(world, id, NO_ENTITY, events)` with no debris context on the 1,201st ride tick, see the top-up section.)
**Roll (corrected by the top-up):** Wegolite never steers an `ai: null` ship (`src/sim/world/step.ts:235`), so a roll rate stored on the doppelganger would never turn it; Oolite's idle behaviour levels the ±0.1 rad/s roll within about 0.05 s (`ShipEntity.m:3708-3722`, `7018-7048`; the comment at `PlayerEntity.m:5862-5864` says so). Apply no roll; see A5 in the top-up section.

### Pattern 5: Escape pod mode in the step
- `stepFlight`: drain `ejectEscapePod` only when `modeAtStart === "inFlight"` (not launching; Oolite polls only in flight and countdown). The escapePod branch: `position += drift * dt` (no brake), speed and rates 0, no torus, no countdown, no dock capture, no commands. (corrected by the top-up: `setPaused` is already a no-op in the sim, `src/sim/flight/step.ts:280-282` "Pause is app-owned; the sim only sees the absence of steps", so pause needs no sim change; D-03 is an input-context change, see the top-up section, item 5.)
- `stepSim`: world step gate adds `escapePod`; jettison/rotate stay inFlight; legal change event already emitted at the end of the step when the status changed.
- Combat step: `coolWeapons` (and energy/shield recharge, Oolite's bookkeeping) run in escapePod; skim and cabin heat do not; the player is neither shot target nor collider (Q10).
- Ledger: skip every player record in escapePod.
- View: `scannerBody` keeps the player (Oolite: still a valid target).

### Pattern 6: Double press in the input layer
- One tracker in `src/input/` with an injected `now()` (default `performance.now()`), window 200 ms, states `idle → armed(until)`; a press while armed within the window emits `ejectEscapePod` and returns to idle; a late press returns to idle without ejecting (Oolite disarms); ignore `KeyboardEvent.repeat`.
- Count only presses resolved in the `"flight"` context. An Escape that the chart/status overlay or any screen consumes as Back is resolved in that context and never arms. Clear the tracker on `setContext` (the existing `setContext` already clears queues) and while paused.
- The sim refuses a command without a working pod, so the tracker need not know the equipment; but to match Oolite (`&& [self hasEscapePod]` before arming), a press without a pod should not arm — pass a `canEject()` predicate or accept the harmless difference (Q11).

### Anti-Patterns to Avoid
- **Calling `killPlayer` or touching the game-over flow** — the pod is not a death (ROADMAP rule).
- **A second `mode = "docked"` setter in the escape code** — use the shared helper.
- **Drawing from `"eject"`** — reserved for NPCs (pitfall 25); use `"rescue"`.
- **Adding a FlightState field for the timer** — no new hashed field after Phase 27.
- **Spelling `EQ_ESCAPE_POD` outside `outfitting.ts`** — guard (d).
- **Negative mode comparisons for the new branches** (`mode !== "docked"`) — they include later modes silently; write positive comparisons.
- **Using `Date.now()` in the sim** for the double press — wall-clock time belongs in input only.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Random draws | a new stream or `Math.random` | `forkSeed(worldSeed, PLAYER_ID, "rescue")` + `createRngState`/`rngNext` (dockFineDraw pattern) | Determinism, Node/browser parity, pitfall 25 |
| Docked transition | a new docked setter | shared `enterDocked` extracted from manual/computer | Pitfall 15; dockCount, torus, attempt clearing, id clearing in one place |
| Entity spawn | direct store writes | `spawnEntity` (refusal codes, never throws) | id counter, domain checks |
| Working-item check | `equipment.includes("EQ_ESCAPE_POD")` at call sites | `providesEscapePod(equipment, damaged)` in `outfitting.ts` | Guard (d), damaged items provide nothing |
| Profile edit | ad hoc array splice in the router | pure `withoutEscapePod(profile)` + `commitProfile` | Validation and persistence door |
| Hold clearing | new manifest logic | clear `combat.hold`; the existing docked `unloadHold` merges nothing | Keeps the safe exactly as Oolite |
| Save refusal | new escape check | existing `snapshotOrRefusal` (refuses every mode but docked) | Already fail-closed |

## Runtime State Inventory

Not a rename/refactor phase; the one removal (FOUND-22) is a type member with no runtime state. Stored data: none (save format 7 unchanged, escape mode never saved — verified by `snapshotOrRefusal`). Live service config: none (static client). OS-registered state: none. Secrets/env vars: none. Build artifacts: none.

## Common Pitfalls

### Pitfall 10: The world freezes or blanks during the ride
**What goes wrong:** gates written as `launching || inFlight` (sim world step, `render-driver.ts:816` NPC models, `:538`, `:835`, `:875`) stop NPCs and the doppelganger or hide them while the pod rides.
**How to avoid:** review every positive inFlight gate listed by the re-pinned `dead-mode-gates`; a sim test that NPC positions change during the ride; a browser spec that the doppelganger is drawn.

### Pitfall 14: Escape that closes a screen arms the eject
**How to avoid:** count only flight-context presses; tests: chart open → Escape (Back) → Escape within 200 ms → no eject; status overlay the same; paused → no eject.

### Pitfall 15: Second docked setter
**How to avoid:** shared helper; guard test that only the dock module assigns `mode = "docked"` (a source scan like `player-death-producer`).

### Pitfall 16: Damage reaches the pod
**How to avoid:** ledger skip for escapePod; no collider; no shot target; test: an NPC laser record against the player in escapePod leaves energy/shields unchanged and no `shipHit`.

### Pitfall 17: The rescue timer depends on frame rate
**How to avoid:** integer ticks on `combat.shotTicks.fore`, read at the start of the tick and compared with `>=` (E the eject tick: the explosion on tick E+1200, the rescue after the D-01 tail on tick E+1380); test the rescue on tick E+1380 under the 30/60/144 Hz replay cadences (existing `recordFlightHashes` helper and cadence tests). (Erratum 2026-12-18, review finding #3, plan review rounds 3 and 4: this sentence is rewritten for the start-of-tick `>=` rule; its first form placed the rescue at the end of the 10 s timer, on a strict comparison and without the D-01 tail; see CONTEXT D-01.)

### Pitfall 24: The doppelganger outlives its world or leaks its id
**How to avoid:** `doppelgangerId = NO_ENTITY` in the shared docked helper, in `killPlayer`, and at a jump (a jump cannot happen in the pod, but the clearing rule is per boundary); `entity-id-scope` entry; the id is never read by the app.

### Pitfall 25: Wrong RNG purpose
**How to avoid:** `"rescue"` only; guard (c) updated to allow exactly one call site.

### Further pitfalls found in this research
- **Doppelganger braked:** the ship drift pass brakes by record thrust; Oolite's thrust is 0 (Pattern 4).
- **Torus speed carried into the doppelganger:** clamp with `maxFlightSpeed` first (Oolite step 5).
- **Countdown survives:** call `clearHyperspaceAttempt` without a `hyperspaceCancelled` event (as `killPlayer` does), so no "cancelled" message prints.
- **Fine at the rescue dock:** `payFine` must cost nothing at legal status 0 (Oolite `getFined` returns at 0); test it with a police mark set before ejecting.
- **Router `docked` arm assumes manual/computer:** the computer-only message must not print; `lastDockClockDelta` takes the rescue delta (up to 729,000 s) — check the docked screen's clock text formats days.
- **Combat undefined:** a session not yet booted has no combat; refuse the eject rather than run a pod without a timer.
- **FEATURES.md error:** do not allow eject on F5/F6/F7/F8 (Finding 5).

## Code Examples

### Eject order in the sim (sketch, names are proposals)
```typescript
// Source: Oolite PlayerEntity.m:5806-5926 order; Wegolite seams cited above
export function ejectEscapePod(player: FlightState, combat: PlayerCombatState, world: World | undefined,
                               ctx: EjectContext): SimEvent[] {
  if (player.mode !== "inFlight" || !ctx.hasWorkingPod) return [];
  const forwardSpeed = Math.min(player.speed, ctx.maxFlightSpeed);          // fmin(flightSpeed, maxFlightSpeed)
  const draws = rescueDraws(ctx.worldSeed, player.tick);                     // clock before roll
  const doppelVelocity = scale(forwardOf(player.orientation), forwardSpeed);
  player.doppelgangerId = spawnDoppelganger(world, player, doppelVelocity, draws.roll, ctx) ?? NO_ENTITY;
  player.mode = "escapePod";
  player.position = podOffset(player, ctx.playerBox);                       // down by height, back by depth/2
  player.drift = add(doppelVelocity, add(scale(upOf(player.orientation), 15), scale(forwardOf(player.orientation), -90)));
  player.speed = 0; player.pitchRate = 0; player.rollRate = 0;
  clearHyperspaceAttempt(player); /* torus reset */
  combat.hold = []; combat.standing.legalStatus = 0; combat.energy = 25;
  resetAllShotTicks(combat); combat.view = "fore"; // (corrected by the top-up: "fore"; the ident lock is kept: Oolite clears it in enterDock:, PlayerEntity.m:6271; erratum 2026-12-18, review R2-7, round 3)
  return [{ kind: "escapePodLaunched", clockDelta: draws.clockDelta }];
}
```
The pose offset needs the player hull's bounding box. (corrected by the top-up) It already reaches the sim with traffic on and off: `DockGeometry.ship`, "The Cobra bbox as plain vectors" (`src/sim/dock/geometry.ts:79-80`), compiled into `src/content/generated/dock-port.json:23-34` and passed as `options.dock` (`src/app/session/step-options.ts:115-116`); the player's jettison already reads it (`src/sim/combat/jettison.ts:110`). No new constant is needed; see the top-up section, A3.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Escape key does nothing in flight (`keyboard.ts:73` comment) | Double press ejects | Phase 31 | Update the comment and the controls help label stays "Eject (double press)" |
| PROJECT.md Active "continue on insurance" | Faithful wording: rescued at the station, no payout (S6) | Phase 31 | PROJECT.md line 93 reworded |
| Milestone research said eject works on in-flight screens | Flight views only, not paused | This research | FEATURES.md note corrected in the close plan (or left as research history with a pointer) |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Every flying session has a world (`world !== undefined`) when the eject happens, also with traffic off | Pattern 3 | Without a world there is no `worldSeed`; the eject would need another seed source or refuse. **Top-up: confirmed** (one unreachable exception, refuse silently) |
| A2 | `resetShotTime` in Oolite also resets `last_shot_time` | Pattern 2 | `lastShotTicks` handling; affects fleeing state only after the rescue (combat reset at docking likely hides it). **Top-up: false (corrected by the top-up)**: it resets `shot_time` only |
| A3 | No compiled constant for the player hull's bounding box exists yet | Code Examples | If one exists, reuse it. **Top-up: false (corrected by the top-up)**: `DockGeometry.ship` exists |
| A4 | The docked screen formats a clock delta of several days correctly | Pitfalls | Cosmetic; check `lastDockClockDelta` consumers. **Top-up: confirmed**; the station screen shows no clock at all |
| A5 | The Wegolite NPC idle step levels a roll rate like Oolite's `applySticks` for an `ai: null` ship | Pattern 4 | Doppelganger may spin forever; check the idle behaviour for AI-less ships in the top-up research. **Top-up: false (corrected by the top-up)**: an `ai: null` ship is not steered at all, so it never turns; apply no roll |
| A6 | `tests/app/session-order.test.ts:401` builds `SaveControllerDeps` | Finding 12 | FOUND-22 test-double list one file off. **Top-up: false (corrected by the top-up)**: it is a `StationFlowDeps` double; the real list is in Finding 12 |

## Open Questions for discuss-phase (RESOLVED)

Resolved by `31-CONTEXT.md` (2026-12-18), whose decisions rule where they differ from a recommendation below: Q1 by D-01 (the explosion is visible), Q2 by D-03, Q4 by D-04, Q5 by D-07, Q6 by D-08, Q8 by D-06, Q10 by D-05, Q11 by D-09 (a refused double press prints a line), Q13 by D-02; Q3, Q7, Q9, Q12 and Q14 under Claude's Discretion.

Each is phrased in plain behaviour terms with a recommendation. Every "diverge" answer needs a FIDELITY.md row.

1. **Q1 — The abandoned ship's explosion at the rescue.** Oolite blows it up at the moment of rescue, but the player is already in the docking tunnel and cannot see it. *Recommendation:* let it vanish with the system when the player docks (no explosion, no debris, no kill message); FIDELITY row "not visible in Oolite either".
2. **Q2 — Pause during the 10 s ride.** Oolite cannot be paused in the pod. *Recommendation:* allow pause (a browser tab needs it; the ride just waits), FIDELITY row.
3. **Q3 — Where the pod appears in the F3 list.** *Recommendation:* right after Fuel Scoops, Oolite's order; price 1,000 Cr, tech level 6 (from the compiled data, no change).
4. **Q4 — HUD during the ride.** Oolite hides the HUD and still shows messages. *Recommendation:* same (already in FIDELITY row 162's wording).
5. **Q5 — A message after the rescue.** Oolite shows only "Escape sequence active." at the eject and then the station screen, with no rescue text. *Recommendation:* faithful (no extra text) unless the owner wants a newcomer line such as "You were picked up and brought to the station." (FIDELITY row then).
6. **Q6 — Gold, platinum and gem-stones in the safe.** In Oolite they survive the ejection (only cargo pods are lost). *Recommendation:* faithful (keep the safe); write the requirement's "cargo is lost" as "cargo in the hold is lost".
7. **Q7 — Closing the tab during the ride.** *Recommendation:* show the existing leave prompt during the ride as in flight; a reload returns to the last docked save (the pre-launch one), as in Oolite.
8. **Q8 — When the clock jumps.** Oolite adds the rescue time gradually during the ride and after; Wegolite jumps the clock at once (docking-computer precedent). *Recommendation:* add the whole jump on the rescue tick, so the docked screen shows the new date at once; FIDELITY row (or extend the existing instant-jump row).
9. **Q9 — The pod's size for other ships.** In Oolite the player's radius becomes the capsule's (about 5.9 m instead of about 72.7 m), which changes how NPCs judge range and avoidance. *Recommendation:* use the capsule radius for the player body during the ride (a pinned constant).
10. **Q10 — Shots at the pod.** In Oolite an NPC beam that hits the pod stops there (no damage). *Erratum 2026-12-18 (plan review round 1, finding #1): it does not; the beam loop skips an entity that cannot collide (`Universe.m:5576-5578`), and the pod cannot (`PlayerEntity.m:2241-2255`), so the beam passes through it in Oolite too.* *Recommendation:* keep the pod out of the shot targets (a beam passes through it) and record the small difference; porting the capsule as a laser target needs the capsule hull in the lazy table.
11. **Q11 — Pressing Escape without a pod.** Oolite ignores the key entirely. *Recommendation:* faithful: no message, nothing happens (no "no escape pod" refusal line).
12. **Q12 — "Fuel scoop active." near the sun while riding.** Oolite can print it although no fuel is gained. *Recommendation:* do not print it (no skim in the pod); FIDELITY row.
13. **Q13 — Traffic off (browser test bundle).** Without the NPC catalogue there is no doppelganger. *Recommendation:* the eject still works with no abandoned ship (Oolite's own nil-safe branch); browser specs that check the doppelganger use `?test=1&traffic=1`. Also decide whether owning a pod with traffic off prefetches the capsule/Cobra models (Phase 27 D-05 trigger).
14. **Q14 — Eject during the launch tunnel.** Oolite does not poll eject while launching. *Recommendation:* refuse while launching.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker | all tests/builds | ✓ | 29.9.3 | — |
| Docker Compose | all services | ✓ | 5.7.1 | — |
| Oolite checkout | behaviour reference, `test:oolite-src` | ✓ | pin 7437f22 at `/home/opencode/git/oolite` | — |
| Remote test machine | full suite, verify-full, acceptance runs | not probed (per memory: opencode@192.168.178.51 via wrapper) | — | none; executors use the wrapper |
| Playwright MCP (remote browser) | optional manual browser check | ✗ (connection refused this session) | — | Playwright specs in Docker |

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (+ fast-check), Playwright for browser |
| Config file | `vitest.config.ts`; acceptance configs `vitest.acceptance*.config.ts` |
| Quick run command | `docker compose run --rm test npx vitest run <file>` |
| Full suite command | `docker compose run --rm test` (remote via wrapper) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| DEATH-02 | eject applies Oolite's order (mode, drift, speed 0, hold empty, legal 0, energy 25, shot timers 0, doppelganger) | unit (sim) | `npx vitest run tests/sim/escape-pod.test.ts` | ❌ Wave 0 |
| DEATH-02 | doppelganger explodes on the 1,201st ride tick, not the 1,200th; rescue on the 1,381st, not the 1,380th (corrected by the top-up: D-01 tail), at 30/60/144 Hz replays | unit + cadence | same file + `tests/sim/flight-cadence.test.ts` pattern | ❌ |
| DEATH-02 | clock jump boundaries 43,200 and 729,000; multiples of 5,400; drawn from "rescue" | unit + property | `tests/sim/escape-pod-rescue-draws.test.ts` | ❌ |
| DEATH-02 | rescue docks via the shared helper; ship, damaged items, credits, fuel, manifest safe kept; pod item removed | unit (sim) + app router | `tests/app/session/escape-pod-flow.test.ts` | ❌ |
| DEATH-02 | doppelganger drifts unbraked, no AI, no trade-in copy, nil-safe without the record | unit (world) | `tests/sim/world/doppelganger.test.ts` | ❌ |
| DEATH-02 | F3 sells the pod after Fuel Scoops; single instance | unit (outfitting) | `tests/sim/player/outfitting*.test.ts` (extend) | ✅ extend |
| DEATH-09 | refused docked, dead, launching, no pod, damaged pod, combat undefined | unit (sim) | escape-pod.test.ts | ❌ |
| DEATH-09 | countdown cleared without a cancel event; torus off | unit (sim) | escape-pod.test.ts | ❌ |
| DEATH-09 | Escape that closes chart/status/any screen never arms; paused never arms; 200 ms window; late press disarms; key repeat ignored | unit (input, injected clock) | `tests/input/eject-double-press.test.ts` | ❌ |
| DEATH-09 | escape state never saved; autosave only at the rescue dock | unit (save controller) | `tests/app/session/save-controller.test.ts` (extend) | ✅ extend |
| DEATH-09 | no damage, no collision, no cabin heat in the pod | unit (combat/ledger) | `tests/sim/combat/ledger*.test.ts` (extend) | ✅ extend |
| DEATH-02/09 | browser: buy pod, launch, double Escape, ride, docked home screen, pod gone, legal clean | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/escape-pod.spec.ts"` (`?test=1&traffic=1&clock=manual`) | ❌ |
| FOUND-22 | `SaveControllerDeps` has no `syncEconomyProbe`; compile catches strays | typecheck | `docker compose run --rm typecheck` | ✅ |
| all | tripwires updated and still failing on synthetic inputs | guard | `npx vitest run tests/guards/` | ✅ update |
| — | Life Support branch tripwire | guard | `tests/guards/escape-pod-life-support-tripwire.test.ts` | ❌ |

### Sampling Rate
- Per task commit: targeted vitest files + `typecheck` + `lint` (local).
- Per wave merge: full `test` on the remote; `verify` for app/input waves.
- Phase gate: `verify-full` on the remote, acceptance reruns (20-seed, collisions, traffic), `npm run test:oolite-src`.

### Wave 0 Gaps
- [ ] `tests/sim/escape-pod.test.ts`, `tests/sim/escape-pod-rescue-draws.test.ts`, `tests/sim/world/doppelganger.test.ts`
- [ ] `tests/input/eject-double-press.test.ts`
- [ ] `tests/app/session/escape-pod-flow.test.ts`
- [ ] `tests/e2e/escape-pod.spec.ts`
- [ ] `tests/guards/escape-pod-life-support-tripwire.test.ts`; a "only the dock module sets docked" scan
- No framework install needed.

## Security Domain

ASVS level 1, `security_enforcement: true`.

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | static client, no accounts |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | yes | new `Command` kind validated by the existing command typing; `?test=1` hooks keep refusing outside test mode; profile edits only through `commitProfile` (validated) |
| V6 Cryptography | no | — |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Save tampering to resume in escape mode | Tampering | save format 7 docked-only; `snapshotOrRefusal` refuses; sanitizer rejects non-docked modes on load (verify existing test) |
| A forged command via a test hook ejecting without a pod | Tampering | the sim checks `providesEscapePod` itself; hooks taint the session (no saves) |
| Repeat eject for repeated legal-status clearing | Elevation (game economy) | the pod item is consumed; single instance; refused without a pod |

## Recommended Plan Breakdown (tracer first)

| Plan | Wave | Content | Gate | Acceptance reruns |
|------|------|---------|------|-------------------|
| 31-01 FOUND-22 | 1 | remove `SaveControllerDeps.syncEconomyProbe` + `game-session.ts:435` + test doubles; move the todo to completed | typecheck, lint, targeted tests, verify | none |
| 31-02 Tracer sim slice | 1 | shared `enterDocked` refactor (golden-neutral first commit); `ejectEscapePod` command and event; `escapePodStatusFor` (tri-state `"working" | "damaged" | "none"`) and `withoutEscapePod` in `outfitting.ts`; the `ejectRefused` event with reasons `noPod` / `podDamaged` (D-09; every other refusal silent); escapePod stepping (drift unbraked, clock, `coolWeapons`), rescue at the start-of-tick `shotTicks.fore >= 1200 + 180` (tick E+1380; erratum 2026-12-18, review finding #3: first written with a strict `>`) with the pinned tail constant (D-01, also with no doppelganger), rescue via helper, rescue draws, hold/legal/energy/shot reset (not `lastShotTicks`), countdown/torus clear; ledger skip; world-step gate; tripwire reviews (escape-pod-mode, dead-mode-gates with `escapePod` in MODE, v25 b/c/d, damaged-equipment-in-use) (corrected by the top-up) | test, lint, typecheck | collisions (ledger in `src/sim/combat`), 20-seed and traffic (world-step gate in `sim.ts` affects world stepping only in the pod; rerun to be safe) |
| 31-03 Doppelganger | 2 | spawn from `cobra3-player` (nil-safe), velocity/owner, no roll (A5), thrust-0 drift by id (pass the id into `stepShipDrift`), the visible explosion on the 1,201st ride tick through `killShip(world, id, NO_ENTITY, events)` with no debris context, then `doppelgangerId = NO_ENTITY`; nothing when it is already gone (Oolite's nil `foundTarget`); `departure-path` allow-list gains the caller in its own commit; id cleared at boundaries (entity-id-scope), hull-wear green, pod body radius for NPC reads (if Q9 yes) (corrected by the top-up) | test, lint, typecheck | 20-seed, collisions, traffic |
| 31-04 Input, F3, refusal lines | 2 | double-press tracker (armed state reset by `clearAll`, `setContext`, `setPaused`, so blur, a hidden tab, `fullscreenchange` and `pointerlockchange` disarm it; counts every flight-context Escape whatever the equipment, D-09); the `"escapePod"` input context that lists only `pause` (D-03); F3 list entry; router `ejectRefused` arm on `hudMessages` with the two lines for `MESSAGE_DURATION_SECONDS` (corrected by the top-up) | verify | none |
| 31-05 Ride presentation and rescue line | 3 | router `escapePodLaunched` arm (drop pod, "Escape sequence active." 4.5 s, close overlays, `setContext("escapePod")`); render camera branch for `escapePod` (`render-driver.ts:538`) so the doppelganger and its explosion are seen; HUD hidden; docked arm for `via: "escapePod"`: the rescue line through `messages.enqueue` and `ctx.station.stationMessage` as the computer line does (D-07), the laser layer `clear()` beside `explosions.clear()` (folded todo); leave guard; CHANGELOG; e2e spec (`?test=1&traffic=1`) (split from the old 31-04 by the top-up) | verify | none |
| 31-06 Close | 4 | FIDELITY rows (D-01 visible explosion with no debris and no blast, D-03, D-05, D-06, D-07, D-09, autosave row 396 amended to name the rescue docking), PROJECT.md line 93 rewording, Life Support tripwire, FEATURES.md correction note, verify-full remote, `test:oolite-src` | verify-full | final reruns recorded |

## Sources

### Primary (HIGH confidence)
- Oolite checkout `/home/opencode/git/oolite` (7437f22): `src/Core/Entities/PlayerEntity.m` (5785-5926, 2241-2255, 2391-2425, 2470-2513, 2627-2736, 3110-3134, 3222-3227, 5607-5610, 6258-6390, 10450-10462), `PlayerEntity.h:304,311`, `PlayerEntityControls.m` (648-692, 1099, 1110, 1434-1463, 4174-4186), `ShipEntity.m` (2485-2503, 2803-2818, 3613-3616, 3708-3722, 5808-5822, 7891-8230), `OOEntityWithDrawable.m:46-57`, `Universe.m:4718-4737`, `Resources/Config/equipment.plist:43-59`, `descriptions.plist:538,1990`.
- Wegolite HEAD 39f4b023: files cited inline (`src/sim/flight/state.ts`, `step.ts`, `sim.ts`, `dock/computer.ts`, `dock/step.ts`, `events.ts`, `combat/{state,constants,weapons,step,ledger,collide,stellar,death}.ts`, `rng.ts`, `law/dock-check.ts`, `player/outfitting.ts`, `world/{drift,world,entity,view-impl}.ts`, `npc/stats.ts`, `economy/cargo.ts`, `input/{actions,keyboard}.ts`, `app/session/{event-router,save-controller,sim-driver,step-options,render-driver}.ts`, `app/leave-guard.ts`, `content/generated/equipment.json`), guards in `tests/guards/`.
- Planning: `.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md` (150-197, 379-397), `.planning/research/{PITFALLS,ARCHITECTURE,FEATURES,SUMMARY}.md`, `FIDELITY.md` (162, 239-240, 395-397), `.planning/PROJECT.md` (39, 93, 247), Phase 27 CONTEXT/summaries.

### Secondary / Tertiary
- None (no web sources needed; no library questions).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages.
- Oolite behaviour: HIGH — read at file:line.
- Wegolite seams: HIGH — read at file:line.
- Design recommendations: MEDIUM — open for discuss-phase (Q1-Q14) and a top-up research (A1-A6).

**Research date:** 2026-12-18
**Valid until:** 2027-01-17 (stable codebase; re-check if Phase 31 planning starts after other sim changes)

## Top-up research (after discuss-phase, 2026-12-18)

Scope: the questions CONTEXT.md D-14 opened and assumptions A1-A6. The locked decisions D-01..D-16 are not reopened. Wegolite read at HEAD 45340096 (code unchanged since 8a11e329, the index generation of 2026-12-18T09:14Z); Oolite at pin 7437f22. Every Wegolite path below was checked with `check_index_coverage` (no recorded issue) and read directly; the Oolite files are partially parsed by the index, so every Oolite claim was read in the source.

### T1. D-01: the doppelganger's explosion

**a. What it draws, and the tail.**
- Render path: `killShip` pushes `{ kind: "shipDestroyed", id, position, radius, specKey, killer, velocity: shipVelocity(entity) }` (`src/sim/world/kill.ts:218-232`) [VERIFIED]. The router routes it to `dockFeedback` only (`EVENT_KIND_SUBSCRIBER` `shipDestroyed: ["dockFeedback"]`, `src/app/session/event-router.ts:212`), whose arm reads `ctx.core.npcTraffic?.explosion` and calls `scene.explosions.add(event.position, event.radius, setting, ctx.core.state?.flightTime ?? 0, { velocity: event.velocity })` (`event-router.ts:1031-1046`) [VERIFIED]. `rg '"shipDestroyed"' src` finds no other consumer. Each frame `currentScene.explosions.update(cameraWorld, currentScene.camera.quaternion, effectTime)` with `const effectTime = currentState.flightTime + ctx.runtime.gameOverSeconds;` (`src/app/session/render-driver.ts:570, 789-793`) [VERIFIED]. The `docked` arm of the world-lifecycle flow calls `ctx.core.scene?.explosions.clear();` (`event-router.ts:1338-1341`) [VERIFIED].
- Which effect: the setting is the one record with `DEFAULT_SHIP_EXPLOSION_KEY = "oolite-default-ship-explosion"` (`src/app/session/traffic.ts:239, 392-394`) [VERIFIED], compiled as `"count": 25, "duration": 1.5, "growthRate": 1.5, "key": "oolite-default-ship-explosion", "size": 2.5` (`src/content/generated/explosions.json:2-13`) [VERIFIED], plus the white flash (`export const FLASH_DURATION = 0.4;`, `src/render/bodies/explosions.ts:149`) [VERIFIED]. That matches Oolite for this hull: `cobra3-player` is `like_ship = "oolite_template_cobra3-player"`, itself `like_ship = "oolite_template_cobra3"`, and none of the three sets `explosion_type` (`Resources/Config/shipdata.plist:1226-1440, 4379-4382`; the `explosion_type` rows of that file are on other ships) [VERIFIED], so `becomeExplosion` adds the `oolite-default-ship-explosion` cloud and a flash (`ShipEntity.m:7957-7964`) [VERIFIED]. Not the player's eight-burst `becomeLargeExplosion:` (that is the death path, `PLAYER_EXPLOSION_SETTINGS`, `event-router.ts:1397`).
- Lifetime: a cloud slot draws while `t >= 0 && t < (duration[slot] ?? 0)` with `duration[slot] = ... : settings.duration` for an add without a burst kind (`explosions.ts:538-541, 635-640`) [VERIFIED], and its alpha falls as `alpha * (1 - t / duration)` (header, `explosions.ts:47`). So the visible effect ends at 1.5 s (the flash at 0.4 s). `export const TICKS_PER_SECOND = 120;` (`src/sim/ai/time.ts:21`) and `export const DT = 1 / 120;` (`src/sim/step.ts:8`) [VERIFIED]: **the tail is 1.5 x 120 = 180 ticks.**
- `effectTime` is the flight time, which `stepFlight` advances on every tick that does not start docked and is not a command-phase terminal transition (`if (modeAtStart !== "docked" && !terminalTransition) { ... state.flightTime += dt; state.clockSeconds += dt;`, `src/sim/flight/step.ts:512-521`) [VERIFIED]. The explosion's clock and the ride timer therefore advance together and stop together under pause (T5).
- **Recommendation.** A sim constant `ESCAPE_EXPLOSION_TAIL_TICKS = 180` (name a proposal), a literal because `src/sim` does not import the catalogue, pinned by a contract test to `Math.round(record.duration * TICKS_PER_SECOND)` of the compiled `oolite-default-ship-explosion` record (the precedent: `PLAYER_AFT_EJECT_POSITION`, "A literal because `src/sim` may not import the catalogue; `tests/contract/player-eject-position.test.ts` pins it", `src/sim/world/eject.ts:65-74`) [VERIFIED]. The explosion fires on the tick where the start-of-tick `combat.shotTicks.fore >= 1200` first holds (tick E+1200, E the eject tick), the rescue on the tick where `combat.shotTicks.fore >= 1200 + 180` (1,380) first holds (tick E+1380): the 1,201st and the 1,381st ride ticks, with E as ride tick 1. (Erratum 2026-12-18, review finding #3, plan review round 3: this sentence first compared both values with a strict `>`; the `[VERIFIED]` tags of this paragraph cover the literal's precedent and the timer's saturation, not that comparison, which CONTEXT D-01 settles.) 1,380 is far below `SHOT_TIMER_SATURATION_TICKS = INITIAL_SHOT_TIME * TICKS_PER_SECOND` with `INITIAL_SHOT_TIME = 100` (12,000; `src/sim/combat/constants.ts:132, 140`), and `coolWeapons` adds exactly 1 per call, saturating there (`src/sim/combat/weapons.ts:88-97`) [VERIFIED], so each condition holds first on exactly one tick. On the rescue tick the cloud is at `t` = 180 ticks of float flight time, which may compute as 1.4999999 s: alpha then is about 1e-8 of its peak, and the same tick's `docked` event clears the layer, so nothing shows.
- Facing key: the per-facing record is keyed `"fore" | "aft" | "port" | "starboard"` (`export const FACINGS = Object.freeze(["fore", "aft", "port", "starboard"] as const);`, `src/sim/combat/mounts.ts:15-20`) and `view: Facing` with the default `view: "fore"` (`src/sim/combat/state.ts:79, 204`) [VERIFIED]. The earlier sections' `shotTicks.forward` and `view = "forward"` were wrong and are corrected in place.
- What the player sees (arithmetic on cited values, [ASSUMED] as a picture, not measured): relative to the doppelganger the pod starts `boundingBox` height (34.96 m) below and half the depth (40.69 m) behind (box `min [-65, -13.9688, -43.4655]`, `max [65, 20.9961, 37.9071]`, `src/content/generated/dock-port.json:23-34`), then drifts 15 m/s up and 90 m/s back. At 10 s the ship is about 941 m ahead and 115 m below, about 7 degrees under the forward view's centre, inside the view.
- Camera: the render driver builds a camera only for the launch view, `inFlight` and `dead` (`render-driver.ts:518-566`); the `escapePod` mode needs its own fore-view branch at `:538`, or the explosion and the drifting ship are not drawn from the pod. Already listed in Finding 11; it gates D-01's visibility.

**b. What the explosion does, Oolite and Wegolite.**
- Oolite `becomeExplosion` on the doppelganger (`ShipEntity.m:7891-8143`) [VERIFIED]: marks it dead; with the usual debris allowance it adds the default cloud and flash (above); `releaseCargoPodsDebris` throws out the ship's `cargo` (`:7814-7825`), and `copyValuesFromPlayer` copies no cargo (`ProxyPlayerEntity.m:44-61`: fuel leak, mass lock, hyperspeed, dials, compass, ident, alert, trumbles, trade-in factor only) [VERIFIED], so no pods [ASSUMED: `newShipWithName:` puts no cargo into a `cobra3-player` hull; `likely_cargo` and `cargo_carried` are read at `ShipEntity.m:566-600` and the template sets neither in the lines read]; burning wreckage and alloy plates when `canFragment` (`fragment_chance` default 0.9, `:372`): `n_alloys = sqrtf(sqrtf(mass / 6000.0f))`, about 2.45 for a 214,737.69 kg Cobra (`PLAYER_MASS_KG = 214_737.6875`, `src/sim/combat/constants.ts:171`), so `floorf(randf() * (n_alloys + 2))` = 0 to 4 wrecks and then `floorf(randf() * n_alloys)` = 0 to 2 plates (`:8042-8111`); no ring (needs `mass > 500000.0f`, `:7931`); a momentum push `dealMomentumWithinDesiredRange:0.125f * mass` within 2.5 collision radii (`:8121-8126`). It sends **no** `shipDied` and credits nobody: those come from `noteKilledBy:` (`:7743-7766`), which `getDestroyedBy:` calls (`:7768-7773`) and `becomeExplosion` does not; it plays no sound (none in `:7891-8143`). Oolite's own comment at the end of the ride: "no shipDied events for player pods, either" (`PlayerEntity.m:2732`). None of it is seen: `[doppelganger becomeExplosion]` is followed in the same update by `enterDock:` (`PlayerEntity.m:2715-2727`) [VERIFIED].
- Wegolite, path (i), a combat kill: the ledger's kill loop settles the credit (`settleKill`, skipped when `byOwner`) and calls `killShip(world, hit.victim, hit.killer, events, debris)` (`src/sim/combat/step.ts:1481-1493`) [VERIFIED]; with that `debris` context `killShip` releases the victim's debris from its own stream, its pods from `currentHold` (`kill.ts:234-237`). This is the path an NPC laser on the doppelganger would take before 10 s (T1c).
- Wegolite, path (ii), **recommended for the 1,201st tick**: `killShip(world, doppelgangerId, NO_ENTITY, events)` with **no** debris context. It marks the ship dead (`world.store.kill`), pushes `shipDestroyed` with `killer: NO_ENTITY` (`creditOf` returns `NO_ENTITY` for it, `kill.ts:125-134`), `notifyKill` returns at once because `world.store.get(0)` is not a ship (`kill.ts:143-145`), and nothing is released (`if (debris !== undefined)`, `kill.ts:234`) [VERIFIED]. No `settleKill` runs, so no `killRewarded`, kill tally, bounty or legal change; no `shipHit`; no AI event; no draw from any stream (the function calls only `creditOf`, `notifyKill`, `postAiEvent` and `shipVelocity`); no blast, so the pod is not pushed. The `shipDestroyed` arm draws and writes nothing else (T1a). `ownerId = PLAYER_ID` is read only by the offence owner filter (`src/sim/combat/step.ts:1091-1093`) and the ledger's `byOwner` flag (`src/sim/combat/ledger.ts:552-561`), neither reached by path (ii).
- Where to call it: in `stepSim` before the world step of the same tick, so the commit at the end of `stepWorld` removes the entity and emits its `entityRemoved` that tick (the wreck path relies on the same commit, `src/sim/world/step.ts:477-480`); then `doppelgangerId = NO_ENTITY`. Third parties that held it learn of the loss through their own steering, as for any death (`kill.ts:55-63`).
- Guard: `tests/guards/departure-path.test.ts` allows `killShip(` only in `src/sim/world/kill.ts`, `src/sim/world/step.ts` and `src/sim/combat/step.ts` (`KILL_SHIP_FILES`, `:40-44`) [VERIFIED]; the new caller joins the list in its own commit with its reason ("the abandoned ship's explosion, Phase 31 D-01: no credit, no debris"), as the guard's rule text requires.
- FIDELITY row for D-01 should also name what is left out: Oolite's 0-4 wrecks, 0-2 alloy plates and the momentum push (all hidden in Oolite by the docking that follows in the same update). Dropping them matches the owner's "no loot" and keeps the 1.5 s tail free of new entities.

**c. The doppelganger already gone before 10 s.**
- Oolite: `foundTarget` returns `nil` when the weak reference is gone or `isValidTarget:` refuses the entity (status dead, docked, entering witchspace or in a hold) (`ShipEntity.m:8539-8547, 8638-8656`) [VERIFIED]; the player's `setFoundTarget:` ignores every call during the escape sequence (`PlayerEntity.m:10781-10791`), so the reference stays the doppelganger. `[nil becomeExplosion]` does nothing, and `becomeExplosion` on an already dead ship only removes it (`ShipEntity.m:7920-7923`). So an earlier death showed its own ordinary explosion (credit and debris by the normal path), nothing explodes at 10 s, and the player docks at once.
- Wegolite recommendation: on the 1,201st tick explode only when `world.store.get(player.doppelgangerId)` is a live (`dead === false`) ship; otherwise do nothing; set `doppelgangerId = NO_ENTITY` either way. The rescue stays on the fixed 1,381st tick whatever happened (Claude's Discretion: the same tail with no doppelganger, traffic off included), so the rescue tick never depends on the world. Only divergence from Oolite in that case: 1.5 s of waiting with nothing exploding, covered by the D-01 row.

**d. Ids, hashes, fixtures, acceptance.**
- The eject's spawn takes one id from the world's counter (the eject itself). Path (ii) takes none, spawns nothing and draws nothing; the world hash changes only through the store (the ship dead, then removed) and `doppelgangerId`, and events are not hashed (`RESERVED_EVENT_KINDS` comment, `src/sim/events.ts:416-440`).
- No existing replay fixture or golden can contain an eject: no `ejectEscapePod` command or producer exists (`rg ejectEscapePod src tests` finds nothing) [VERIFIED]. New fixtures pin the new behaviour; nothing old shifts beyond the golden-neutral `enterDocked` refactor.
- Acceptance: per D-15, the 20-seed and traffic runs after the plan that puts the explosion and the thrust-0 exemption under `src/sim/world/**`, collisions after any `src/sim/combat/**` change. The runs never eject, so identical results are expected [ASSUMED until rerun].
- The thrust-0 exemption needs a parameter: `stepShipDrift(world, dt, npc)` has no player argument today and brakes every ship by `statsFor(npc?.flight, entity.specKey).thrust` unless `hasCutThrustToLand` (`src/sim/world/drift.ts:204-229`) [VERIFIED]; `stepWorld` has the player and passes it on to other passes (`src/sim/world/step.ts:251-258`), so pass the doppelganger id down.

### T2. D-09: the refusal

- Existing pattern (copy it): `export type DockDeniedReason = "notInstalled" | "outsideAegis" | "redAlert" | "denied";` (`src/sim/events.ts:34-35`), the event `{ kind: "dockDenied"; reason: DockDeniedReason }` (`:136`), the app's `const DOCK_DENIED_TEXT: Readonly<Record<DockDeniedReason, string>> = { notInstalled: "No docking computer fitted", ... }` (`event-router.ts:290-295`) and its arm `messages.enqueue(DOCK_DENIED_TEXT[event.reason], 4.5);` on `hudMessages` (`event-router.ts:212, 750-753`) [VERIFIED]. Other refusals follow the same `{ kind: "<x>Refused"; reason: ... }` shape: `torusRefused`, `laserRefused`, `jettisonRefused` (`events.ts:124, 208, 361`).
- Recommended shape: `export type EjectRefusedReason = "noPod" | "podDamaged";` and `{ kind: "ejectRefused"; reason: EjectRefusedReason }` (names are proposals; do **not** reuse "pod" alone: `podEjected` already means a cargo pod thrown out, `events.ts:350-354`). Not a reserved kind. Add it to `ROUTED_EVENT_KINDS` and `EVENT_KIND_SUBSCRIBER` with `["hudMessages"]` (typecheck enforces both, `event-router.ts:126-181, 183-225`), and an `EJECT_REFUSED_TEXT: Readonly<Record<EjectRefusedReason, string>>` beside `DOCK_DENIED_TEXT`.
- Emission: in the `stepFlight` drain, `case "ejectEscapePod"`: `if (modeAtStart !== "inFlight") break;` (docked, launching, dead and the pod itself are silent; Wegolite flies the hyperspace countdown inside `inFlight`), then silent when `combat` or the world is missing (A1), then the equipment status: `"none"` pushes `ejectRefused`/`noPod`, `"damaged"` pushes `podDamaged`, `"working"` ejects. The status reaches the sim as a tri-state step option from one `outfitting.ts` helper (the `heatInsulationFor` pattern), because `options.equipment` is a plain key set (`src/app/session/step-options.ts:114`) and guard (d) keeps the `EQ_ESCAPE_POD` spelling in `outfitting.ts`.
- Silent by construction elsewhere: paused (the keyboard resolves only `pause` while paused, `if (paused) { if (!actions.includes("pause")) return false; ...}`, `src/input/keyboard.ts:219-227`; the frame loop drains commands, `frame-loop.ts:236-243`), and every screen (Escape is Back in those contexts; `eject` is `contexts("flight")`, `src/input/actions.ts:440`) [VERIFIED].
- Where and how long: the HUD message rows, through `hudMessages`. Duration `MESSAGE_DURATION_SECONDS` (4 s): "Wegolite's duration, in simulated seconds, for a message Oolite does not have ... A message with an Oolite counterpart is posted with Oolite's own duration." (`src/render/hud/messages.ts:189-193`) [VERIFIED]; Oolite has no such line. Repeats inside `MESSAGE_REPEAT_SECONDS = 6` (`messages.ts:186`) are held back by the queue as for other refusals (the router comment at `event-router.ts:896-899`) [ASSUMED: the queue's repeat rule applies to `enqueue`; check its test before relying on it]. Wording: the existing "No docking computer fitted" has no full stop and CONTEXT proposes "No escape pod fitted." with one; the reviewers settle it.
- Input consequence (D-09): the tracker counts every flight-context Escape whatever the equipment; the sim decides. Oolite arms only `&& [self hasEscapePod]` (Finding 5); this belongs in the D-09 FIDELITY row.

### T3. D-10: Escape that leaves fullscreen or pointer lock

- Wegolite requests neither: `rg "requestFullscreen|requestPointerLock|keyboard\.lock" src index.html` finds nothing; the only references are listeners. `createKeyboardInputSource` adds `pointerlockchange` and `fullscreenchange` listeners that call `state.clearAll()`, as `blur` and a hidden tab do (`src/input/keyboard.ts:593-603, 621-624`), and `main.ts` clears the session's input on both (`src/main.ts:557-570`) [VERIFIED]. So the only fullscreen a player can be in is the browser's own (F11 or the macOS window button).
- Platform: for page-requested fullscreen MDN calls Escape one of the keys "that would otherwise be exclusively handled by the browser" unless the page asks for keyboard lock [CITED: MDN `Element.requestFullscreen()`, "Keyboard locking", via Context7 `/mdn/content`]; Chrome's documentation and browser bug reports say the exiting Escape fires neither `keydown` nor `keyup` [CITED: developer.chrome.com/blog/better-full-screen-mode; bugzilla.mozilla.org/show_bug.cgi?id=1916279; LOW-MEDIUM, not a spec]. For pointer lock MDN says Escape releases it and `pointerlockchange` fires [CITED: MDN Pointer Lock API]; whether the page also gets the `keydown` is not stated [ASSUMED: not reliably]. For browser-UI fullscreen (F11) whether Escape leaves it at all is browser-dependent [ASSUMED].
- Recommendation: no browser-specific code and no Keyboard Lock. Keep the armed state inside the keyboard input state and reset it in `clearAll()`, `setContext()` and `setPaused(true)` (`keyboard.ts:382-390, 397-421`). Then an Escape the browser swallows never arms; one delivered before a `fullscreenchange`/`pointerlockchange` is disarmed by it; one delivered after it can arm, but ejecting still needs a second, deliberate press within 0.20 s, which is D-10's rule anyway. Unit test: an armed tracker is disarmed by `clearAll()`.

### T4. D-07: the rescue line, and the clock text (A4)

- The station home screen shows `message: ctx.station.stationMessage` (`src/app/session/station-controller.ts:823`, drawn by `home.setMessage(view.message)`, `src/ui/station.ts:389`) [VERIFIED]. The `docked` arm already writes the computer line to both places: `if (event.via === "computer") { messages.enqueue("Docking computers engaged", 4.5); ctx.station.stationMessage = "Docking computers engaged"; renderStation(); }` (`event-router.ts:504-510`) [VERIFIED]. Recommendation: an `else if (event.via === "escapePod")` branch next to it, before `autosave()`, writing the rescue line to the message rows for `MESSAGE_DURATION_SECONDS` and to `stationMessage`.
- The line stays on the home screen until the next launch: `stationMessage` is cleared only at `launched` (`event-router.ts:435`), at the next docking (`:497`), by a Load (`save-controller.ts:706`) and by a hyperspace arrival (`hyperspace-controller.ts:338`); the only other writer is the first-use hint while docked (`render-driver.ts:1045-1047`), whose docked hint is `launch`, marked seen as soon as the mode is not docked (`if (context.mode !== "docked") markSeen("launch");`, `src/app/hints.ts:246`), so it cannot replace the rescue line after a ride [VERIFIED]. The message rows count on `currentState.flightTime + ctx.runtime.dockedMessageSeconds` (`render-driver.ts:827-829`), which advances by wall time while docked and not paused (`frame-loop.ts:155-167`).
- The value: `event.clockDelta` of the `docked` event, 43,200 to 729,000 s in steps of 5,400 (12 h to 8 d 10 h 30 min). `lastDockClockDelta` is read only by the test probe (`probe-publisher.ts:591`). The plan fixes the wording rule (days and whole hours, for example).
- A4: confirmed. `formatClock` floors and pads days to 7 digits: `return \`${pad(days, 7)}:${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}\`;` (`src/render/hud/format.ts:22-32`) [VERIFIED], so any jump formats. Note: the station screen shows no clock (no `formatClock` caller in `src/ui/` or `station-controller.ts`); the new date appears on F2 (`Autosave · ${systemName} · ${formatClock(slot.clockSeconds)}`, `save-controller.ts:836`, after the rescue autosave) and on the flight HUD after the next launch (`hud-model.ts:517`).

### T5. D-03: pause during the ride

- Pause is app-owned today: the sim's `case "setPaused": // Pause is app-owned; the sim only sees the absence of steps.` (`src/sim/flight/step.ts:280-282`); `pause()` checks no flight mode, only no state and game over (`src/app/session/settings-controller.ts:63-89`); a hidden tab or a lost focus calls `focusLost()`, which pauses when `pauseOnFocusLoss` is on (`settings-controller.ts:97-105`; wired at `src/main.ts:545-555`); while paused the frame loop runs no step and drains the commands (`frame-loop.ts:229-243`) [VERIFIED]. So the ride, the shot timer, the flight time and the explosion's effect clock all stop and resume together with no sim change.
- What must change is the input context. In `"flight"` the pod would take F5 and F6 (both open overlays in flight, `ACTION_CONTEXTS` `chart` and the status key, `actions.ts:419-426`), the view keys and the held `fire`/`jettison` fields. Recommendation: a new `InputContext` member `"escapePod"` (the type is `src/input/actions.ts:74-85`) listed by `pause` only (`pause: contexts("flight", "dockHome", "dockScreen", "chart", "saveScreen", "flightStatus")`, `:411-418`, gains it). Precedent: `"gameOver"`, a context almost no action lists (`actions.ts:82-85`). The `escapePodLaunched` arm calls `setContext("escapePod")`, which drops held keys and every queue (`keyboard.ts:397-408`); the rescue's `docked` arm already sets `"dockHome"`. KeyP then pauses, every other key is inert (Escape included), the reserved F-keys are still swallowed by the capture guard. Defence in depth: the sim's `escapePod` branch ignores commands anyway, and the frame loop steps behind an overlay only `inFlight` (`frame-loop.ts:194-200`).
- Tests that enumerate contexts exist (`tests/input/station-actions.test.ts`, `tests/input/bindings.test.ts` mention `"gameOver"`); the planner checks them when adding the member.

### T6. Assumptions A1-A6

- **A1 (confirmed).** The world is created by the router's reaction to `launched` for traffic on and off alike: `createWorldLifecycle({ traffic })` builds every world through `createWorld(worldSeedFor(marketSeed, worldEpoch))` and only passes `traffic` to the populator (`src/app/session/world-lifecycle.ts:154-212`) [VERIFIED]. The one way to fly without a world is a refused `begin` at an epoch beyond `MAX_LIVE_EPOCH` (`:91, 186-195`), unreachable in play. Refuse the eject silently without a world, as without `combat`. `stepSim` already reads `world.worldSeed` only under `world !== undefined` (`src/sim/sim.ts:194-200`).
- **A2 (false, corrected in Pattern 2).** `- (void)resetShotTime { shot_time = 0.0; }` (`ShipEntity.m:10080-10083`) [VERIFIED]. Leave `lastShotTicks` alone; the hash prints `last:` whenever it differs from the smallest `shotTicks` (`if (state.lastShotTicks !== minShotTicks(state.shotTicks))`, `src/sim/combat/state.ts:623-625`), so the eject state hashes without any new rule.
- **A3 (false, corrected in Code Examples).** `DockGeometry.ship`, documented "The Cobra bbox as plain vectors" (`src/sim/dock/geometry.ts:79-80`), from `dock-port.json:23-34` (`"max": [65, 20.9961, 37.9071]`, `"min": [-65, -13.9688, -43.4655]`), reaches the step as `readonly dock: DockGeometry | undefined;` (`step-options.ts:115-116`) and is set at boot independent of traffic (`start-session.ts:650-695`) [VERIFIED]. Height `max.y - min.y` and depth `max.z - min.z` are sign-independent, so Oolite's `sheight` and `sdepth / 2.0` (`PlayerEntity.m:5849-5853`) follow directly. Refuse the eject if `options.dock` is absent (never in a live session).
- **A4 (confirmed).** See T4.
- **A5 (false, corrected in Pattern 4).** The world step skips steering for every AI-less ship: `if (entity.ai === null) continue;` (`src/sim/world/step.ts:235`) [VERIFIED]; the roll lives in the steer component (`flightRoll`, `src/sim/npc/state.ts:72-73`) and is applied only by steering. So the doppelganger never turns, whatever roll it is given. In Oolite the ±0.1 rad/s roll (`setRoll:0.2 * (randf() - 0.5)`, `PlayerEntity.m:5840`) is levelled by `behaviour_idle` → `applySticks` at 2 rad/s² or faster (`ShipEntity.m:3708-3722, 7018-7048`), so it lasts at most about 0.05 s and turns the ship by at most about 0.0025 rad; Oolite's own comment: "BEHAVIOUR_IDLE levels off flight anyway" (`PlayerEntity.m:5862-5864`) [VERIFIED]. Recommendation: apply no roll (drawing it is optional and inert); mention it in the doppelganger's FIDELITY row.
- **A6 (false, corrected in Finding 12).** `tests/app/session-order.test.ts:401` is inside a `StationFlowDeps` double and `:480` is the router's expected call list (`LAUNCHED`), both untouched by FOUND-22. The `SaveControllerDeps` doubles are the eight objects listed in Finding 12 (`save-controller.test.ts:2001` is a `createHyperspaceController` deps object and stays).

### T7. Plan breakdown

Updated in place in "Recommended Plan Breakdown": the refusal event goes into the tracer (31-02); the visible explosion, the `departure-path` allow-list and the thrust-0 parameter into 31-03; the old 31-04 splits into the input, F3 and refusal-line plan (31-04, `verify`) and the ride presentation and rescue-line plan (31-05, `verify`, after 31-04 because it uses the `"escapePod"` context); the close becomes 31-06.

### Points for the orchestrator (CONTEXT.md is not changed)

- CONTEXT D-13 (and the earlier research) name the timer `combat.shotTicks.forward`; the field is `combat.shotTicks.fore` (`mounts.ts:15-20`). A naming slip, not a behaviour change.
- CONTEXT D-06 says the rescue jump lets "the station screen show the new date at once"; the station screen shows no date. The new date is visible on F2 and on the next flight's HUD. The decision (apply the jump whole on the rescue tick) is unaffected.
- D-01 "no loot": the recommendation also drops Oolite's wrecks (scenery, not loot) and the explosion's momentum push. This follows from "no loot" and the deterministic tail, but it is a second omission the D-01 FIDELITY row must state.

### Top-up sources
- Oolite checkout (7437f22): `ShipEntity.m` 372, 566-600, 3708-3722, 7018-7063, 7743-7773, 7814-7825, 7891-8152, 8539-8553, 8638-8656, 10080-10083; `PlayerEntity.m` 2678-2733, 5785-5870, 10781-10791; `ProxyPlayerEntity.m` 44-61; `Resources/Config/shipdata.plist` 1226-1440, 4379-4382; `Resources/Config/explosions.plist` (the `oolite-default-ship-explosion` entry).
- Wegolite (files and lines cited inline above), indexed generation 2026-12-18T09:14:21Z.
- Context7 `/mdn/content`: `Element.requestFullscreen()` (keyboard locking), Fullscreen API guide, Pointer Lock API [CITED, HIGH for what MDN states].
- Web: [Better full screen mode with the Keyboard Lock API](https://developer.chrome.com/blog/better-full-screen-mode?hl=en) (MEDIUM); [Mozilla bug 1916279](https://bugzilla.mozilla.org/show_bug.cgi?id=1916279) (LOW, a bug thread).
