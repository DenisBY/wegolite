# Phase 31: Player Escape Pod - Research

**Researched:** 2026-12-18
**Domain:** Deterministic simulation (player flight mode, rescue docking, keyed RNG), world entity spawn (doppelganger), input (double press), F3 sale, app event routing, persistence boundaries
**Confidence:** HIGH for Oolite behaviour and Wegolite seams (all read at file:line this session); MEDIUM for the recommended design choices (they are recommendations, open for discuss-phase)

## Summary

Oolite's escape pod is a short, fully scripted sequence: a double press of the eject key on a flight view (not paused, not on any GUI screen) calls `launchEscapeCapsule`, which in one frame draws a rescue clock jump of `43200 + 5400 * (ranrot_rand() & 127)` seconds, spawns an AI-less copy of the player's ship ("doppelganger") that drifts on at the old forward speed with thrust 0, swaps the player's mesh for the escape capsule, pushes it up 15 m/s and back 90 m/s relative to the abandoned ship, removes the first escape-pod item, clears the legal status (bounty 0), deletes every cargo pod, sets energy to 25, and puts the player in `STATUS_ESCAPE_SEQUENCE`. In that status the player takes no damage and cannot collide, the cabin does not heat, no flight control is polled (not even pause), the HUD is not drawn, and the clock and the forward shot timer keep running. When `shot_time > ESCAPE_SEQUENCE_TIME` (10.0 s, strict) the doppelganger explodes and the player enters the main station's dock through the ordinary `enterDock:` / `docked` path; the ship, the remaining equipment (damaged items stay damaged), credits, fuel and the manifest's safe (gold, platinum, gem-stones up to the per-good safe) are kept.

Wegolite already holds every seam this needs: `FlightMode` has `"escapePod"` with no producer, `FlightState.doppelgangerId` exists and is hashed, the `docked` event already allows `via: "escapePod"`, `rescue` (code 19) is a reserved stateless RNG purpose, the capsule and `cobra3-player` records are compiled, and four tripwires (`escape-pod-mode-tripwire`, `v25-seams-tripwire` rules b, c and d, `dead-mode-gates`, `damaged-equipment-in-use`) fail on the first consumer and name what to review. No new hashed field is needed: Oolite's own timer is the forward-facing shot timer, which Wegolite already keeps as `PlayerCombatState.shotTicks` (saturating at 12,000 ticks), and the pod's velocity is Oolite's player `velocity`, which Wegolite keeps as `FlightState.drift`.

The main risks are (1) a second "docked" setter outside the dock code (the rescue must reuse one shared docked-entry helper), (2) mode gates that compare with `"inFlight"` and silently freeze or blank the world during the ride (`sim.ts` world-step gate, render-driver NPC models, combat ledger player records), (3) the doppelganger being braked by the ordinary ship drift pass (Oolite sets its thrust to 0), and (4) the double press counting an Escape that closed a screen.

**Primary recommendation:** Build a tracer sim slice first (eject command, `escapePod` stepping, 1,201-tick timer on `shotTicks.forward`, rescue through a shared docked-entry helper, clock draw from `"rescue"`), then the doppelganger, then input/F3/app, with FOUND-22 as an independent small plan in Wave 1 and a close plan for FIDELITY/PROJECT/acceptance.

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
`readonly syncEconomyProbe: () => void;` at `src/app/session/save-controller.ts:87` [VERIFIED]; the save controller body never calls it (rg finds only the declaration in that file). Producer: `src/app/game-session.ts:435` (`createSaveController` deps). Test doubles: `tests/app/session/save-controller.test.ts:345, 2001, 2031` and possibly `tests/app/session-order.test.ts:401,480` (check which deps object it builds). **Do not touch** the same-named members of `StationControllerDeps` (`station-controller.ts:105`), `StationFlowDeps` (`event-router.ts:261`, used at `:456`), `HyperspaceControllerDeps` (`hyperspace-controller.ts:96`), `start-session.ts:166`, or the probe publisher itself.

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
        -> clearHyperspaceAttempt, torus reset, ident cleared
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
        v  shotTicks.forward > 1200 (strict, i.e. the 1,201st ride tick)
 [sim rescue] (doppelganger removed with the world) -> shared enterDocked(state, "escapePod",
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
**What:** At eject set all four `shotTicks` to 0 (Oolite resets all four facings and `shot_time`) and `combat.view = "forward"`; let `coolWeapons` run in `escapePod`; rescue when `combat.shotTicks.forward > ESCAPE_SEQUENCE_TICKS` with `ESCAPE_SEQUENCE_TICKS = 10 * TICKS_PER_SECOND` (1,200). Integer ticks make the strict `>` exact: the rescue happens on the 1,201st stepped ride tick (10.0083 s), independent of frame rate.
**Why:** It is literally Oolite's timer, avoids a new hashed field (FOUND-21: no later phase adds fields), and the combat hash already covers `shotTicks`. Requires `combat !== undefined` for eject (refuse otherwise; every live session has combat after boot).
**Check `lastShotTicks`:** Oolite's `resetShotTime` sets `last_shot_time` (the fleeing machine's absolute clock); set `lastShotTicks = 0` too only if the read of `resetShotTime` confirms it (top-up research item).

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
**Removal:** the world ends with the `docked` event; Oolite's `becomeExplosion` happens behind the docking tunnel and is not visible. Recommended: no kill call, no `shipDestroyed`, record a FIDELITY row (Q1).

### Pattern 5: Escape pod mode in the step
- `stepFlight`: drain `ejectEscapePod` only when `modeAtStart === "inFlight"` (not launching; Oolite polls only in flight and countdown). The escapePod branch: `position += drift * dt` (no brake), speed and rates 0, no torus, no countdown, no dock capture, no commands (drop every command, including `setPaused` — see Q2).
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
**How to avoid:** integer ticks on `shotTicks.forward`; test rescue at tick 1,201 under the 30/60/144 Hz replay cadences (existing `recordFlightHashes` helper and cadence tests).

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
  resetAllShotTicks(combat); combat.view = "forward"; combat.identEngaged = false;
  return [{ kind: "escapePodLaunched", clockDelta: draws.clockDelta }];
}
```
The pose offset needs the player hull's bounding box as a compiled constant pinned by a test (like `PLAYER_COLLISION_RADIUS_M`), because the hull table is lazy and absent with traffic off [ASSUMED: a pinned box constant does not exist yet; the planner checks `src/sim/npc/stats.ts` and the hull table row].

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Escape key does nothing in flight (`keyboard.ts:73` comment) | Double press ejects | Phase 31 | Update the comment and the controls help label stays "Eject (double press)" |
| PROJECT.md Active "continue on insurance" | Faithful wording: rescued at the station, no payout (S6) | Phase 31 | PROJECT.md line 93 reworded |
| Milestone research said eject works on in-flight screens | Flight views only, not paused | This research | FEATURES.md note corrected in the close plan (or left as research history with a pointer) |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Every flying session has a world (`world !== undefined`) when the eject happens, also with traffic off | Pattern 3 | Without a world there is no `worldSeed`; the eject would need another seed source or refuse |
| A2 | `resetShotTime` in Oolite also resets `last_shot_time` | Pattern 2 | `lastShotTicks` handling; affects fleeing state only after the rescue (combat reset at docking likely hides it) |
| A3 | No compiled constant for the player hull's bounding box exists yet | Code Examples | If one exists, reuse it |
| A4 | The docked screen formats a clock delta of several days correctly | Pitfalls | Cosmetic; check `lastDockClockDelta` consumers |
| A5 | The Wegolite NPC idle step levels a roll rate like Oolite's `applySticks` for an `ai: null` ship | Pattern 4 | Doppelganger may spin forever; check the idle behaviour for AI-less ships in the top-up research |
| A6 | `tests/app/session-order.test.ts:401` builds `SaveControllerDeps` | Finding 12 | FOUND-22 test-double list one file off |

## Open Questions for discuss-phase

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
10. **Q10 — Shots at the pod.** In Oolite an NPC beam that hits the pod stops there (no damage). *Recommendation:* keep the pod out of the shot targets (a beam passes through it) and record the small difference; porting the capsule as a laser target needs the capsule hull in the lazy table.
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
| DEATH-02 | rescue on the 1,201st ride tick, not the 1,200th, at 30/60/144 Hz replays | unit + cadence | same file + `tests/sim/flight-cadence.test.ts` pattern | ❌ |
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
| 31-02 Tracer sim slice | 1 | shared `enterDocked` refactor (golden-neutral first commit); `ejectEscapePod` command and event; `providesEscapePod`/`withoutEscapePod`; escapePod stepping (drift unbraked, clock, `coolWeapons`), timer > 1,200 ticks, rescue via helper, rescue draws, hold/legal/energy/shot reset, countdown/torus clear; ledger skip; world-step gate; tripwire reviews (escape-pod-mode, dead-mode-gates with `escapePod` in MODE, v25 b/c/d, damaged-equipment-in-use) | test, lint, typecheck | collisions (ledger in `src/sim/combat`), 20-seed and traffic (world-step gate in `sim.ts` affects world stepping only in the pod; rerun to be safe) |
| 31-03 Doppelganger | 2 | spawn from `cobra3-player` (nil-safe), velocity/roll/owner, thrust-0 drift by id, id cleared at boundaries (entity-id-scope), hull-wear green, pod body radius for NPC reads (if Q9 yes) | test, lint, typecheck | 20-seed, collisions, traffic |
| 31-04 Input, F3, app | 2 | double-press tracker; F3 list entry; router `escapePodLaunched` arm (drop pod, message 4.5 s, close overlays), docked arm for `via: "escapePod"`; HUD hidden; render gates for the ride; leave guard; CHANGELOG; e2e spec | verify | none |
| 31-05 Close | 3 | FIDELITY rows (Q-answers, autosave row 396 amended to name the rescue docking), PROJECT.md line 93 rewording, Life Support tripwire, FEATURES.md correction note, verify-full remote, `test:oolite-src` | verify-full | final reruns recorded |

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
