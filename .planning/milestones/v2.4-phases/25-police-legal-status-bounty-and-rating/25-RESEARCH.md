# Phase 25: Police, Legal Status, Bounty and Rating - Research

**Researched:** 2026-12-08
**Domain:** Oolite's law rules (offence marks, police, hunter, defence-ship and station AI, bounty, rating, fines, contraband) ported into a deterministic TypeScript simulation
**Confidence:** HIGH for Oolite's rules and the Wegolite seams (both read in source), MEDIUM for the suggested state shapes and the plan sizes

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

"D-NN" is a decision of this phase. "D1" to "D13" are the owner's milestone decisions of 2026-11-25 (ROADMAP.md,
REQUIREMENTS.md "Scope decisions").

### Inherited (binding, not re-decided)
- Fidelity rule: Oolite's behaviour, data and text are the default; every divergence needs a FIDELITY row.
- D1: the bounty is paid at the kill. Docking pays only fines.
- D2: the main station stays a static with one hashed `World.station` record. D-01 below amends its "no defence ships".
- D3 and Phase 23 D-04: launches go through the `launchFromStation` stand-in.
- D8: the player's role is static (`player-unknown`), so there is no forgiveness by friendly role.
- D9: light bounty hunters only.
- D11: symmetric kill credit, settled in the first plan. The player is paid only if alive.
- Save v6 already holds `legalStatus` and `kills` (Phase 24). New hashed world state is a widen-only, pristine-omit
  amendment inside snapshot v5 (Phase 23 D-08).
- The F5 component is shared by the docked and the in-flight screen (Phase 24 D-07b): one change shows in both.

### The main station's response
- **D-01: The station launches police in both of Oolite's cases** (owner, 2026-12-08; amends D2). (1) The main station
  is hit: `launchPolice` (`StationEntity.m:1311-1364`), up to 4 ships in a call while fewer than 8 (`max_police`
  default) are out. (2) An offence or a distress call near the station: the station AI's fight and distress entries
  call `launchDefenseShip` (`StationEntity.m:1367-1440`; `oolite-priorityai.js:3795-3818`, `:3909-3943`), one ship at a
  time while fewer than 3 (`max_defense_ships` default) are out. Both share the `defenders_launched` counter. At a main
  station both launch the same police hulls (`police` or `interceptor`, by tech level), and both fly
  `oolite-defenseShipAI.js`: fight near the station, then return and dock. The roadmap's "no station defence ships" no
  longer holds for the main station; the first plan that touches the station updates the D2 row, the Phase 25 scope note
  and AI-14's text. — **Reversibility:** reversible — dropping case (2) removes one launch call and its station entries.
- **D-02: The station's patrol replacement waits for Phase 26** (owner, 2026-12-08). Oolite's station launches a new
  patrol when its group has none, reconsidered every 60 s (`behaviourStationLaunchPatrol`, `:3851-3878`; `launchPatrol`,
  `StationEntity.m:1664-1712`). Phase 26 sets the traffic limits from measured data, so it goes there. Until then a
  killed patrol does not come back. Todo: `2026-12-08-station-patrol-replacement.md`. The cut needs a FIDELITY row.

### How the player learns the legal status
- **D-03: A HUD line on a status change, a recorded divergence** (owner, 2026-12-08). When the word changes (Clean,
  Offender, Fugitive), in either direction, the flight HUD shows it once: "Legal status: Offender". Oolite has only the
  police comms and F5. The police comms stay as in Oolite. A change made while docked or at launch (contraband) shows
  after the launch; a change on arrival (the halving) shows after the arrival. FIDELITY row: a newcomer must be able to
  tell why police attack.
- **D-04: F5 shows the word and the number, a recorded divergence** (owner, 2026-12-08). "Offender (7)", in the manner
  of Oolite's rating row with its kill count; "Clean" has no number. Oolite shows the word alone
  (`OODisplayStringFromLegalStatus`, thresholds 1 and 51). The Rating row stays Oolite's.

### The fine on docking
- **D-05: The fine is reported in a block on the docked Home screen** (owner, 2026-12-08). Oolite opens a separate
  docking report; Wegolite shows a noticeable block at the top of Home, with Oolite's text (`fined-@-credits`, one of
  three), until the player launches. No new screen. FIDELITY row for the presentation.
- **D-06: The fine itself is Oolite's, with one added sentence when the money is short** (owner, 2026-12-08). Only a
  player marked for fines pays, and only at the main station (`PlayerEntity.m:6363-6369`). `getFined`
  (`PlayerEntity.m:10450-10474`): 50 credits per point, or 100 where the government is below 2 or above 5; 24 hours
  pass. If the fine exceeds the credits, Oolite takes everything, lowers the status by
  `(int)(legalStatus * credits / fine)`, and still prints the full fine. Wegolite keeps that arithmetic and adds a
  sentence such as "You could pay only 100 ₢. Your legal status is still Offender." FIDELITY row for the added text.

### Contraband and the docking computer
- **D-07: A launch that would raise the legal status through contraband asks first, a recorded divergence** (owner,
  2026-12-08; the owner chose the guard over the recommended "no question"). The first launch press shows a warning with
  the restricted cargo and the status it would lead to, for example "Offender (10)"; the second press launches. It asks
  only when the number would rise, `(legalStatus | penalty) > legalStatus`, because `markAsOffender` ORs the penalty in
  (`PlayerEntity.m:6024-6032`). If the number would not change, the launch goes at once. Oolite never asks. The penalty
  is Oolite's (`legalStatusOfManifest`, `StationEntity.m:150-165`): slaves 1, firearms 1 and narcotics 2 per unit on
  export; every import legality in the vendored data is 0, so the docking check is ported but adds nothing today.
- **D-08: The docking computer refuses at red alert, as in Oolite** (owner, 2026-12-08). `handleAutopilotOn:` aborts fast
  docking at `ALERT_CONDITION_RED` before any other check of its own (`PlayerEntityControls.m:4653-4664`).
  `dockWithComputer` (`src/sim/dock/computer.ts`) has no such check today, and no FIDELITY row was found for the gap.
  Manual docking is unaffected. Oolite's text is "Red Alert! Cannot engage autopilot."; by the owner's naming rule of
  2026-11-27 the device is "docking computer", so the planner words it that way with a FIDELITY row.
- The fugitive refusal is Oolite's: status above 50 at the main station, "Station refuses to issue docking
  instructions." (`autopilot-denied`, `PlayerEntityControls.m:4707-4711`). An accepted fast docking with a status above 0
  also rolls the chance to be marked for fines (`:4725-4735`). Wegolite has no docking clearance request and no slow
  autopilot, and this phase adds neither: Shift+C is the only place that can refuse.

### Folded Todos
Must include:
- `2026-11-18-mutual-kill-credit-symmetry.md`: the first plan (D11; tripwire `kill-credit-consumers`).
- `2026-11-25-cargo-legality-penalties.md`: the last plan (LAW-07, D-07).
- `2026-12-02-station-threat-assessment.md` (`resolves_phase: 25`): the station and the buoys get their assessment with
  the station's hull facts.
- `2026-12-06-group-leader-role-parameter.md` (`resolves_phase: 25`): the police script sets `oolite_leaderRole`;
  tripwire `tests/guards/leader-role-tripwire.test.ts` fires on the first new tree.
- `2026-12-02-ai-ship-status-launching-and-exiting.md` (`resolves_phase: 25`): its tripwire fires on the first
  production caller of `launchFromStation`, which is D-01.
- `2026-12-02-player-launch-and-dock-block-npc-launches.md` (`resolves_phase: 25`): the same trigger.
- `2026-11-17-phase-16-review-info-items.md`, item IN-04 only: its trigger is the next edit of `src/sim/world/kill.ts`,
  which the kill-credit plan makes. The header's layering reason is stale (`kill.ts` imports `debris.ts`, which imports
  combat geometry); correct the comment. The other items stay pending, so the todo does not move to completed.

Worth including, approved by the owner on 2026-12-08:
- `2026-11-29-police-viper-flashers.md`: eight lights on each police Viper hull, switched by the police tree's
  `configurationLightsOn` and `configurationLightsOff`; closes FIDELITY E-225 and replaces its tripwire. Its tests must
  not read the `flashers` records of `tests/fixtures/oolite-reference/scene-colour.json`: they are misplaced, and
  `tests/guards/scene-colour-capture-tripwire.test.ts` fails on it (`2026-12-01-scene-colour-capture-placement.md`).

### Claude's Discretion

Everything not decided above follows Oolite: rewards, rating thresholds, "Right On, Commander!" every 256 kills, police
and hunter behaviour, comms texts. Technical questions go to research, then to the standing model consensus where
disputed; the owner gets only plain-language behaviour or fidelity questions. For research to settle:
- Whether the first hit on a calm station launches anything through `launchPolice`. It reads `primaryTarget`, while
  `takeEnergyDamage:` sets only the found target before the call (`StationEntity.m:1130-1143`, `ShipEntity.m:8549`).
  Read or measure it; do not assume "4 ships at the first hit".
- How the station's few decisions (validate the target, fight, distress, reduce the alert) run on the static's record
  without becoming an entity or a full AI, and whether `StationRecord` needs a widen-only field (target, distress,
  wake time).
- Where the player's "marked for fines" flag lives. `Entity.markedForFines` exists for NPCs; `PlayerCombatState` was
  not seen to have one. Oolite clears the flag at a jump (`PlayerEntity.m:6980`). Save v6 has no field for it, so say what
  a Load does.
- The offence broadcast before the energy test, so a one-volley kill of a clean ship still counts (pitfall C6), and
  which effects are immediate rather than queued.
- The `bounty & 7 != 7` precedence as Oolite evaluates it (criterion 1), with its FIDELITY row.
- HUD message priority in a fight (M9): the bounty line, the D-03 line and the police comms together.
- The state and reset of the D-07 confirmation (preferably app layer, neither hashed nor saved, as for the jettison
  guard of Phase 24 D-04), and the exact wording of the D-03, D-06 and D-07 texts.
- The draw-call re-measure with police and their flashers in the fight. If the budget fails, the tripwire of
  `2026-11-26-npc-variant-family-instancing.md` decides (plan 21-18 before any budget raise).

### Deferred Ideas (OUT OF SCOPE)

- The station's patrol replacement: Phase 26 (D-02).

### Reviewed Todos (not folded)
The 54 pending todos were sorted on 2026-12-08 and each was read in full.
Must include and worth including: see Folded Todos. Can wait, one line each:
- `2026-11-10-add-planet-and-sun-collision.md`: flight collisions, unrelated to the law.
- `2026-11-11-cargo-purchase-cost-basis-tracking.md`: economy display, its own task by the owner's choice.
- `2026-11-11-terminal-color-palette-setting.md`: a UI setting, unrelated.
- `2026-11-14-measure-oolite-reference-in-docker.md`: its remaining captures are Phase 26's; research may use the container.
- `2026-11-16-ci-e2e-timeout-margins.md`: Phase 26 applies it to the milestone's new specs.
- `2026-11-16-phase-14-review-followups.md`: needs the owner's detector trailer; Phase 26.
- `2026-11-17-phase-16-review-info-items.md`: IN-04 is folded (above); the rest waits for its own trigger.
- `2026-11-17-ui-flight-hud-differences-from-oolite.md`: its own HUD scope; this phase only adds messages.
- `2026-11-18-outfitting-bargain-tech-days.md`: F3 stock rule, unrelated.
- `2026-11-18-wire-the-hud-altitude-bar.md`: only a first-use hint is left.
- `2026-11-20-divergence-e126-compass-cycle.md`: needs its own owner decision.
- `2026-11-20-divergence-e138-player-drift-edges.md`: needs its own owner decision.
- `2026-11-20-torus-nearest-surface-live-buoys.md`: torus drive, unrelated.
- `2026-11-21-damaged-equipment-in-use.md`: Shift+C docks instantly, so there is no engaged state to switch off; this
  answers the roadmap's question on disengaging a damaged docking computer.
- `2026-11-21-hull-wear-renovation-and-fuel-price.md`: ship value, unrelated.
- `2026-11-21-planet-noise-polar-cap-one-off-ci-failure.md`: watch only.
- `2026-11-22-home-screen-damaged-equipment-and-repair.md`: also changes Home, but is a separate feature with its own actions.
- `2026-11-24-credits-glyph-legibility.md`: a global presentation decision.
- `2026-11-25-missiles-and-ecm.md`: next milestone; its tripwires also hold for the police.
- `2026-11-25-move-to-node-26-lts.md`: tooling.
- `2026-11-25-osv-scanner-with-container-releases.md`: waits for published images.
- `2026-11-26-npc-atlas-texture-memory.md`: needs a GPU memory measurement.
- `2026-11-26-npc-variant-family-instancing.md`: its trigger is a failed budget or new render keys. The police and light
  hunter hulls are already in the Phase 22 population, so the phase should add no hull key; the flashers add a batch, so
  re-measure, and run plan 21-18 if a hull key is added or the budget fails.
- `2026-11-27-hud-message-texts-and-localisation.md`: with localisation; its naming rule already applies to D-08.
- `2026-11-27-lint-type-assertions-and-source-text-tests.md`: tooling.
- `2026-11-28-game-over-station-name-traffic-off.md`: not visible to players.
- `2026-11-29-entity-shadows.md`: render, unrelated.
- `2026-11-30-sun-close-range-corona-geometry.md`: render, unrelated.
- `2026-11-30-title-screen-ship-visible.md`: title screen, unrelated.
- `2026-12-01-comm-log-window.md`: would help with police comms, but has its own window, key and save question.
- `2026-12-01-hdr-canvas-backbuffer.md`: needs GPU measurements.
- `2026-12-01-hyperspace-break-pattern-and-jump-rings.md`: render, unrelated.
- `2026-12-01-oolite-sky-star-sprites.md`: render, unrelated.
- `2026-12-01-planet-sunlit-relief-normal-map.md`: render, unrelated.
- `2026-12-01-scene-colour-capture-placement.md`: test records, unrelated.
- `2026-12-01-ship-exhaust-plumes.md`: render, its own work.
- `2026-12-02-burnt-out-wreck-visible-explosion.md`: Phase 26 (`resolves_phase: 26`).
- `2026-12-02-speed-up-the-unit-suite-long-pole.md`: tooling.
- `2026-12-04-asteroids-mining-and-rock-hermits.md`: next milestone's triage.
- `2026-12-04-system-threat-level-on-data-screen.md`: a separate small task, independent of the law.
- `2026-12-05-side-laser-aim-term.md`: no hull mounts a side weapon.
- `2026-12-05-station-queue-congestion-deaths.md`: waits for the docking queue (v2.5); D-01 adds ships that dock, so
  watch the station-mouth deaths in the soak.
- `2026-12-06-npc-player-alert-read-point.md`: needs its own reading of Oolite's update order; at most a tick's difference.
- `2026-12-07-safe-course-non-finite-on-denormal-destination.md`: a numeric edge, unrelated.
- `2026-12-07-target-lost-on-destroyed-or-vanished-lock.md`: needs a measurement in the reference container.
- `2026-12-08-market-row-without-stock-is-not-selectable.md`: market selection, unrelated to legality.
- `2026-12-08-security-audit-test-gaps.md`: items 3, 5, 7 and 8 are separate test work.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description (REQUIREMENTS.md:43-58) | Research Support |
|----|-------------|------------------|
| AI-05 | Police attack offenders and fugitives by legal status and government; the main station acts as an authority (alert level, marks offenders seen nearby and ships that hit it, launches police). *(Narrowed: station defence ships and the full `oolite-stationAI.js` deferred; D-01 of this phase brings the main station's defence launches back in.)* | Q1, Q2, Q4, Q6; police and station port tables |
| AI-04 | Pirates (all four in-scope variants) ... per Oolite's role AIs; light bounty hunters hunt offenders. Only the light hunters are left. | Q6, hunter port table |
| LAW-01 | Attacking or killing ships in sight of police or the main station raises the player's legal status by Oolite's bit-flag rules (including the `bounty & 7 != 7` precedence as Oolite evaluates it); F5 shows Clean, Offender or Fugitive. | Q3, Q4, Q5, "Every write of the legal status" |
| LAW-02 | Offenders are fined at the main station on docking; legal status halves on each hyperspace arrival. | Q3, "The fine" and "The halving" |
| LAW-03 | The main station refuses docking instructions and the docking computer to fugitives; manual docking is never refused. | "The docking computer" |
| LAW-04 | Killing a ship with a bounty pays 10 x bounty at the moment of the kill with Oolite's message; the credit goes to the ship whose damage zeroed the target's energy, independent of entity order, and the player is paid only if alive. | Q7 |
| LAW-08 | Kills that count toward Oolite's combat rating increment the kill tally; F5 shows the rating (Harmless to Elite), and the tally and legal status survive save and load. | Q7, "Status and rating display" |
| LAW-07 | Contraband penalties on docking and launch, as Oolite applies them. | "Contraband", Q8 (D-07 state) |
| QUAL-12 (standing gate) | The frozen 20-seed run stays 21 of 21 after every plan touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`. | Validation Architecture |
</phase_requirements>

## Summary

Most of the law lives in Oolite's AI scripts, not its engine. The engine does four things: it broadcasts "offence committed" from the damage path, marks whoever hits the main station or kills police, pays the kill, and fines, halves and checks cargo at the dock and the jump. Everything else (`| 7`, `| 15`, `| 8`, the 4/5 reduction) is a JavaScript handler. Wegolite already has the ported priority-AI engine, the saved standing (`legalStatus`, `kills`), the `StationRecord`, the launch stand-in and placed police and hunters, but nothing writes or reads them yet. Police and hunters spawn with `ai: null`, every production `WorldView` is built without the player's standing, and an AI event addressed to the main station is dropped.

The phase is therefore wiring plus a bounded port: about 25 library functions, five tree ids, and a small responder that runs on the station's record. No new library, no new save version and no new AI parameter key are needed. Snapshot v5 takes a few optional, pristine-omitted fields. The two places where a plan could go wrong quietly are the order of the offence broadcast (before the energy test, and effective even when the victim or the attacker dies in the same tick) and the station's exact alert rule (the alert does not rise while the station already has a hostile target).

Several statements in CONTEXT.md, ROADMAP.md and PITFALLS.md need correcting before planning. They are listed in "Corrections to upstream documents" below. The most important: a legal status also falls when the player helps police (x 4/5), so the roadmap's property "never falls except halving and the fine" is false as written; and the first hit on a calm station launches nothing.

**Primary recommendation:** Land kill credit first, then one small `src/sim/law/` module that owns every legal-status write, then traces, trees, station, launches and the switch-on; keep UI, flashers and contraband as later, separate plans, and replay the station responder against recorded traces exactly as the ship trees are.

### Corrections to upstream documents

| # | Document says | Source says | Effect on the plan |
|---|---------------|-------------|--------------------|
| K1 | PITFALLS C6: the found target becomes the primary target if there is none, so the first hit launches police | `launchPolice` reads `[self primaryTarget]`; `setFoundTarget:` does not set it. With no target the loop calls `noteLostTarget` and returns an empty array `[VERIFIED: oolite src/Core/Entities/StationEntity.m:1320-1333]` | First hit on a calm station: no launch through `launchPolice`. CONTEXT was right to doubt it |
| K2 | CONTEXT: the docking computer refuses a status above 50 | The test is `(legalStatus > 50 && ts == [UNIVERSE station]) \|\| [ts isHostileTo:self]` `[VERIFIED: oolite PlayerEntityControls.m:4707-4711]` | Port both halves; same text |
| K3 | CONTEXT: "Oolite clears the flag at a jump" | True, and it is the **only** clear. `getFined`, docking and payment do not clear `being_fined` (writes: `ShipEntity.m:253`, `:12436-12438`, `PlayerEntity.m:6980`; read: `:6367`) | A marked player who pays, offends again and docks again in the same system is fined again |
| K4 | ROADMAP "Property tests: legal status never falls except by Oolite's rules (halving at arrival, the paid fine)" | Police also lower it: `setBounty(bounty*4/5, "assisting police")` when a non-police ship with a bounty draws an attacker off them (`oolite-priorityai.js:5316-5322`) | The property has **three** allowed falls |
| K5 | CONTEXT: `PlayerStanding` is "hashed and saved, with no production writer yet" | Also no production **reader**: `world/step.ts:176` and `:877`, `combat/step.ts:361`, `combat/collide.ts:944` and `combat/jettison.ts:119` build the view with `undefined` (or no) `standing` `[VERIFIED: those lines]` | Without threading it in, no NPC can ever see the player's status. First task of the law core |
| K6 | CONTEXT: F5 rows are hard-wired to the first label | So is the game-over rating (`createDeathFlow` in `src/app/session/event-router.ts` uses `labels?.rating[0]`, line 1173) | Same change, third place |
| K7 | ROADMAP scope note: no defence ships, no LAW-07 | D-01 and the owner decision of 2026-11-28 override both | The first station plan updates the note, the D2 row and AI-14's text |
| K8 | CONTEXT: D-08 is a red-alert check | The HUD alert scan reads only store entities (`hostilesNearPlayer`, `src/sim/combat/alert.ts`), but Oolite counts any ship, and a station is one (`PlayerEntity.m:2943-2951`, `StationEntity.m:1111-1114`) | A main station that targets the player at yellow or red must turn the player's alert red |

Minor: CONTEXT's canonical refs said "seven folded todos"; there are eight files (corrected 2026-12-08).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Legal-status arithmetic (OR marks, halving, fine, contraband, 4/5) | Simulation core (`src/sim/law/`, new) | - | Pure, deterministic, unit-testable; one owner for every write |
| Offence broadcast and kill credit | Simulation core (`src/sim/combat/`, `src/sim/world/kill.ts`) | - | They depend on the order inside one tick |
| Police, hunter and defence trees | Simulation core (`src/sim/ai/priority/`) | Build-time harness (`tools/ai-harness/`) | Held to recorded traces |
| Station responder | Simulation core (`src/sim/world/`) | - | The station is a static with one hashed record (D2) |
| Launches | Simulation core (`departure.ts` and `population/spawn.ts`) | App supplies catalogue facts through step options | The sim imports no content JSON |
| Credits, ship clock on a fine, cargo hold | App session (`src/app/session/`) | Sim supplies the pure function | The app owns the profile |
| Launch confirmation (D-07) | App session (`sim-driver.ts` `drain()`) | - | Neither hashed nor saved |
| HUD lines, F5, Home block | UI/app (`src/ui/`, `event-router.ts`) | Content build compiles Oolite's texts | Wording never enters the sim |
| Police flashers | Render (`src/render/bodies/`) | Content build (`glb.ts`), sim (`lightsActive` flag) | Drawn from id-free contacts |
| Persistence | Save v6 (already holds `legalStatus`, `kills`) | Snapshot v5 (widen-only) | No version bump |

## Project Constraints (from CLAUDE.md)

From `AGENTS.md`, imported by `CLAUDE.local.md`. These bind like locked decisions.

- Oolite's behaviour, data and text are the default. Every divergence needs a `FIDELITY.md` row and reviewer agreement. The highest row today is E-356.
- Everything runs in Docker. A green host run is not evidence. On this machine run only targeted tests; full suites, `verify`, `verify-full` and browser runs go to the remote machine.
- `src/sim/` must not import Three.js or touch the DOM; it is pure, fixed-timestep and deterministic. Rendering, input and UI are downstream through commands and events.
- No database. Saves stay in IndexedDB.
- Content is compiled from Oolite configs at build time; generated data is never hand-edited (`docker compose run --rm assets`, then `assets:check`). Assets need provenance in `NOTICE`/`ASSETS.md`. The Viper light data is Oolite-derived (CC BY-NC-SA 3.0).
- No OXP support.
- The frozen 20-seed acceptance run (`npm run test:acceptance`) is rerun by hand on the remote after any change under `src/sim/npc/**`, `src/sim/world/**` or to `ships-npc.json`; the collisions-on variant (`npm run test:acceptance:collisions`) after any change under `src/sim/combat/**` or the collision and avoidance code. Results go in the plan's SUMMARY. Detector and threshold changes need the owner's trailer.
- Gate by change type: pure `src/sim/` work needs `test`, `lint`, `typecheck`; browser-facing code needs `verify`; render, input, persistence or network-guard changes need `verify-full`.
- `CHANGELOG.md` `## [Unreleased]` gets every user-visible change in the same commit. Significant decisions go to PROJECT.md Key Decisions.
- All documentation in English. The player-facing name of the device is "docking computer" (owner, 2026-11-27).
- Use the codebase-memory MCP when available, `rg` rather than `grep`, and the Oolite checkout at `/home/opencode/git/oolite`; never fetch Oolite over the network.
- A plan names the on-demand skill in each task's `<action>`: `vitest` and `javascript-testing-expert` for property tests, `playwright-best-practices` for browser specs, `threejs-performance` and `threejs-shaders` for the flashers.
- Deferred work gets a todo plus a tripwire on its first consumer. When the plan that closes a todo is done, the todo moves to `completed/`.

## Standard Stack

### Core

No new dependency. The phase uses what `package.json` pins `[VERIFIED: package.json:29-52]`:

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| typescript | 6.0.2 | Simulation, app, tools | Project stack |
| three | 0.187.0 | The flasher batch | Project stack |
| zod | 4.6.7 | Schemas for compiled content and saves | Existing boundary validation |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| vitest | 5.1.1 | Unit, replay, guard tests | Every plan |
| fast-check | 4.11.0 | Property tests | Legal status, rating, credit order, station record repair |
| @playwright/test | 1.65.1 | Browser specs | UI, flashers, draw calls |
| tsx | 4.23.15 | Runs the trace recorder and the content build | Harness and content plans |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| A hand-written station responder on the record | Make the station a full priority-AI entity | Rejected by D2; it would move ids, hashes and collision code |
| Stateless keyed draws for the station | A new hashed RNG stream | A stream adds hashed state that is live in every world; keyed draws leave the calm world byte-identical |

**Installation:** none.

## Package Legitimacy Audit

This phase installs no external package, so the legitimacy gate was not run.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Answers to the Ten Questions

### Q1. Does the first hit on a calm main station launch anything through `launchPolice`?

**No.** `[VERIFIED: oolite StationEntity.m:1117-1155, 1311-1364]` (read in source, not measured in a running Oolite)

Sequence for a hit by a ship that is not in the station's group:

1. `b = 64`; if the attacker's bounty is already at least 64, `b *= 1.5` (96). `markAsOffender:b` ORs it in. A clean player becomes 64 at once, which is **Fugitive**. Cascade weapons (96) do not exist in Wegolite.
2. `setPrimaryAggressor`, `setFoundTarget`, then `launchPolice`. With no primary target the loop's first pass finds no entity, calls `noteLostTarget` and returns an empty array. Nothing is launched, but the `shipTargetLost` event asks for an evaluation 0.6 to 1.6 s later.
3. If `amount < energy`, the ship damage path runs: the offence broadcast, then `shipBeingAttacked`, whose station handler raises the alert 1 to 2 to 3 and sets the target.
4. The **second** hit finds a target and launches up to 4; the **third** launches up to 4 more, to the cap of 8.
5. Without a second hit, the station's next evaluation (0.6 to 1.6 s after the hit: `reconsiderNow` waits 0.1 s plus a reaction time of (10 - accuracy) / 10 s, and a station's accuracy lies between -5 and 5; then every 5 s) launches **one** defence ship per evaluation while fewer than 3 are out and the target is aggressive.

Both kinds share `defenders_launched`. It rises when a ship is queued and falls only when a police or defence ship docks (`StationEntity.m:1068-1083`), never when one dies. So the cap is per world, not per fight.

Optional check in a running Oolite: `tools/oolite-reference/run-remote.sh` (1.93.1-255, 14 commits after the pin; its README says none of them touches `ShipEntity`). The source is unambiguous, so do not block a plan on it.

### Q2. How the station's decisions run on the record

**Use a small responder module in `src/sim/world/` that reads and writes `World.station` and is replayed against station traces.** It is neither an entity nor a priority AI.

Today's record is `[VERIFIED: src/sim/world/world.ts:317-343]`:

```ts
export interface StationRecord {
  alert: number;
  launched: number;
  marks: EntityId[];
  launchBlockedUntil?: number;
}
```

Field mapping and the additions it needs (all optional, omitted from hash and snapshot when absent, so a calm world hashes as before):

| Oolite state | Where | Status |
|--------------|-------|--------|
| `alertLevel` | `alert` (0 docked, 1 green, 2 yellow, 3 red; pristine 1) | exists |
| `defenders_launched` | `launched` | exists, but `launchFromStation` increments it at **release**; Oolite at **queueing**. Count `pending + launched` against the caps, or move the increment to queueing |
| `defenseTargets` | `marks` (format bound 32, ascending, unique) | exists. `marks` is this list and nothing else: a ship belongs to it whatever its bounty. Oolite's is an `OOWeakSet` of at most 24 (`MAX_TARGETS`) without an order, and the station's script only asks whether a ship is in it, so the ascending order is free (corrected 2026-12-08, plan review round 1, finding 7) |
| `primaryTarget` | `target?: EntityId` | new |
| distress aggressor, sender, time | `distress?: { aggressor; sender; tick }` | new |
| next evaluation | `wakeAt?: number` | new |
| launch queue | `pending?: { kind: "police" \| "defence"; target; ... }[]`, capped (8) | new |
| `lastAssist`, `playerFriendlyFireAlready` | none | Not needed: the player is in no friendly category (D8), and the station responses never write `lastAssist` for a hit on the station `[ASSUMED]`; check it with a trace |
| comms timers | none | Not needed: role `station` has no template in the comms table for any law message, so the station is **silent** (`oolite-priorityai.js:6674-6719`) |

The decisions, in tree order (`oolite-stationAI.js`), with the two cuts:

| Entry | Period | Port |
|-------|--------|------|
| precondition `StationValidateTarget`: drop a target beyond the scanner | every evaluation | yes |
| `InCombat` then `StationLaunchDefenseShips` | 5 s | yes |
| `HasReceivedDistressCall` then `StationRespondToDistressCall` | 20 s | yes |
| precondition `CheckScanner`; `ScannerContainsSalvage` then `LaunchSalvager` | 60 s | cut (AI-14) |
| not `ScannerContainsPatrol` then `LaunchPatrol` | 60 s | cut until Phase 26 (D-02) |
| `StationReduceAlertLevel`, `StationManageTraffic` | 60 s | no, never reached (see below) |

Both calm paths (salvager, patrol) lower the alert by one in Oolite too, so the two cuts do not change the decay. The traffic entry is never reached: the patrol entry's `conditionScannerContainsPatrol` is defined nowhere in Oolite, so the engine treats the entry as unconditional, and only a patrol ship in the station's group stops the launch (corrected 2026-12-08, plan review round 2).

**The alert, corrected 2026-12-08 (plan review round 1, finding 1).** Oolite has two values, and this section used to mix them:

- **The raw level L** (`alertLevel`, 1 green, 2 yellow, 3 red). The script's `station.alertCondition` is this raw level (`OOJSStation.m:250-251`, `:540`, `:557`), not the ship property. So `conditionInCombat` is true for the station exactly when L is 3 (`oolite-priorityai.js:1516`), with or without a target.
- **The computed condition C** (`ShipEntity.m:12868-12877`): 3 while the station has a hostile target, which means a target and L of 2 or 3 (`StationEntity.m:1110-1113`), otherwise 2 in space. It is read only inside `increaseAlertLevel()`, which acts while C is below 3, and `decreaseAlertLevel()`, which acts while C is above 1, so always in space (`OOJSStation.m:531-564`). The raise is therefore blocked exactly when a target is set and L is 2 or 3.

The sequences that follow, read entry by entry in `oolite-stationAI.js` and `oolite-priorityai.js` (L -> L' is the raw level):

| Case | Handler, at once | Evaluations after it |
|------|------------------|----------------------|
| First hit, green, no target | mark 64, `launchPolice` finds no target and launches nothing (Q1) but sends `shipTargetLost`, which asks for an evaluation (`StationEntity.m:1327-1331`, `ShipEntity.m:8774-8797`); then `shipBeingAttacked`: L 1 -> 2 -> 3, defence target, target = attacker, reconsider | after 0.6 to 1.6 s the fight entry (L = 3): one `launchDefenseShip` and a help request while the target is aggressive, again every 5 s |
| Offence, green, no target | mark 7, defence target, L 1 -> 2 -> 3, target = attacker, reconsider | as above |
| Offence at red | mark 7, defence target, the target stays, reconsider | as above |
| Offence or hit at yellow with a target | the one raise the handler tries is blocked, L stays 2; the offence handler still sets target = attacker, a hit goes through the target switch (no draw when the old target is not aggressive, the 0.2 draw when it is and does not aim at the station) | not in combat (L = 2): the distress entry or a calm entry, which lowers L to 1 |
| Offence or hit at green with an old target still set | the first raise works, the second is blocked: L = 2; the target as in the row above. A hit finds the old target in `launchPolice`, so police are launched at it | as above |
| Distress call from green | mark 8 when the aggressor is in range, the call is remembered, reconsider | the distress entry sets the target first, so L 1 -> 2 and the second raise is blocked; one `launchDefenseShip`, a help request, which also comes back to the station and makes the aggressor a defence target (`ShipEntityAI.m:315-348`), 20 s. At 20 s the call still counts (it lives 30 s): a second launch, L stays 2. At 40 s a calm entry: L 2 -> 1, the target stays set. One call gives at most two defence launches |
| Red, the target beyond the scanner | - | the precondition drops the target (also from the defence targets), which asks for a new evaluation in 0.6 to 1.6 s; the fight entry runs in the same evaluation (L = 3), has no aggressive target and lowers L 3 -> 2. The next evaluation is a calm entry: L 2 -> 1, then 60 s |
| Red, the target gone, docked or no longer aggressive in range | - | the fight entry lowers L 3 -> 2 and the next evaluation, 5 s later, is a calm entry: L 2 -> 1, then 60 s |

So from red to green it takes two evaluations a few seconds apart, not one level per 60 s. "An offence or a hit takes a green station to red" is true only without a target. K1 and K8 do not change: the first hit launches nothing through `launchPolice`, and K8's player alert reads target and raw level.

**Wiring.** `deliverAiEvent` (`src/sim/world/step.ts`) delivers only to store entities with an AI, and `postDistress` (`src/sim/world/requests.ts`) only to `kind === "ship"`. Add a branch for `MAIN_STATION_ID` in both. The wake runs first in the think phase (id 3 is the lowest id). Draws are stateless and keyed by world seed, `MAIN_STATION_ID`, tick and purpose.

**The station group.** Oolite puts the station patrol and every launched defender in the station's group, with the station as leader. Reserve group id 3 (`MAIN_STATION_ID`) for it: `cleanGroupId` (`sanitize.ts:237`) and `parseGroupId` (`snapshot.ts:1706`) accept only 0 or at least 101 today, and `view.groupLeader` answers only store members (`view-impl.ts:857-869`). The view then answers leader 3 and members `[3, ...]`. This closes FIDELITY E-209 and feeds `conditionGroupLeaderIsStation`, the friendly-fire test in `takeEnergyDamage` (a defender's stray hit on the station is ignored) and `requestHelpFromGroup`. Membership is written only through `group-members.ts` (`tests/guards/group-membership.test.ts`).

**Station damage.** `applyLedger` writes nothing for the station ("The station only absorbs") and reports the constant `staticHealth` as the remaining energy. Keep that. The handler's low-energy branch (`energy * 4 < maxEnergy`) is therefore unreachable; record it as a cut.

### Q3. The player's "marked for fines" flag

Put an optional `markedForFines` on `PlayerCombatState` (`src/sim/combat/state.ts`), beside `standing`, hashed only when true.

| Point | Effect | Oolite |
|-------|--------|--------|
| Police `behaviourFineCurrentTarget` on the player | set | `ShipEntity.m:12434-12438` |
| Accepted docking computer with status > 0 and the roll | set | `PlayerEntityControls.m:4723-4735` |
| Hyperspace arrival | **clear** | `PlayerEntity.m:6980` (the only clear) |
| Docking, paying, launching | unchanged | no write exists |
| New game, Load | false | `ShipEntity.m:253` (init) |

**Load.** Save v6 has no field for it, so a Load starts unmarked. In flight, police mark an offender again when they scan it. Docked, the fine has already been taken at docking, so only the "fined twice in one system" case is lost. Oolite's own save does not need to keep it either: it saves only while docked. Accept it, with a FIDELITY row for the in-flight save. `isPristineCombat`, `sanitizeCombat` and `serializeCombat` each need the flag.

### Q4. The offence broadcast

**Order in Oolite** `[VERIFIED: oolite ShipEntity.m:11436-11486, 12261-12304]`: damage is subtracted, then aggressor and found target are set, then `broadcastHitByLaserFrom:`, then, only `if (energy > 0)`, `respondToAttackFrom:`. The broadcast is synchronous and runs for a lethal hit too, so a one-volley kill of a clean ship counts.

Rules to port:

- Nothing when the victim has any bounty.
- Victim scan class one of `CLASS_NEUTRAL`, `CLASS_STATION`, `CLASS_BUOY`, `CLASS_POLICE`, `CLASS_MILITARY`, `CLASS_PLAYER`. So a hit on a cargo pod is no offence.
- Authorities are chosen by the **victim's** position: the main station when the victim is inside its aegis, and every `CLASS_POLICE` ship within `SCANNER_MAX_RANGE` of the victim. Each handler then ignores an **attacker** beyond its own scanner.
- Skipped for a hit by the victim's own owner. The player as a victim has no owner filter (`PlayerEntity.m:5599-5700`).
- Laser hits only. A scrape or ram never broadcasts.

**Where in Wegolite.** `resolveShots` applies the ledger, then `postCombatReactions`, then the kill loop, then `killPlayer`, then `drainAiEventsNow` `[VERIFIED: src/sim/combat/step.ts:1163-1215]`. An offence queued with `postAiEvent` would reach its handler after the kills, when:

- a dead victim's bounty, role and `hasHostileTarget` can no longer be read, so the "both clean, swap them" rule fails;
- an authority that died in the same tick gets no event, though in Oolite it had already marked the attacker.

**Recommendation: deliver offences immediately, inside `postHitReaction`, before the kill loop**, through the same contained delivery as the drain (so a fault is still caught and reported as `aiFaulted`). At that point every victim is still in the store and not marked dead.

| Effect | Immediate or queued |
|--------|---------------------|
| Station hit: `\| 64` or `\| 96`, aggressor, `launchPolice` | immediate, before that hit's broadcast |
| Offence broadcast to police and station, with `\| 7`, defence target, alert | immediate, for lethal hits too |
| `shipAttacked`, `shipAttackedOther` | queued, as today, only if the victim survives |
| `\| 15` "attacked police" | inside the police ship's `shipAttacked` handler, so queued and only if it survives |
| `\| 64` for killing police | at the kill, with the credit |
| `\| 8` from a distress call | in the distress handler, at its normal delivery |
| Anything a handler itself posts | queued |

Worked values for tests: one seen shot 7; then 7 \| 8 = 15; a police kill adds 64, so 15 \| 64 = 79. First station hit on a clean player 64; second, 64 \| 96 = 96; with a police witness, 71 \| 96 = 103.

### Q5. `attacker.bounty & 7 != 7`

JavaScript gives `!=` a higher precedence than `&`, so it is `attacker.bounty & (7 != 7)`, which is `attacker.bounty & false`, which is `0`: the condition is **always false** and the else branch always runs. `[VERIFIED: oolite-priorityai.js:5161; operator precedence is ECMAScript's]`

Consequence: police announce an offence with comms priority 4 (silent within 60 s of a message), never with priority 3. The **mark is not affected**: `setBounty(bounty | 7, "seen by police")` runs either way. The station's handler has no such line. Port the else branch only, with a comment and a FIDELITY row that states it is Oolite's evaluated behaviour, kept on purpose. A test should assert the priority for bounties 0, 7 and 8, since "fixing" the precedence changes exactly the cases where `bounty & 7` is not 7.

### Q6. The trees

#### Already ported, to port, cut

The four scripts reach 168 library functions. Everything not listed here already has `port` in `tests/oracles/ai/fixtures/manifest.json`. Line numbers are `oolite-priorityai.js`.

| Function | Line | Police | Hunter | Defence | Station | Work |
|----------|------|:--:|:--:|:--:|:--:|------|
| `conditionScannerContainsFugitive` | 2198 | x | x | | | port |
| `conditionScannerContainsSeriousOffender` | 2214 | x | | | | port |
| `conditionScannerContainsFineableOffender` | 2189 | x | | | | port; needs `markedForFines` on the view, player included |
| `conditionScannerContainsHuntableOffender` | 2205 | | x | | | port |
| `conditionScannerContainsSuspiciousShip` | 2404 | x | | | | port |
| `conditionScannerContainsEscapePods` | 2177 | x | | | | cut: no capsules (AI-10), always false |
| `conditionCoinFlip` | 2562 | x | | | | port; one draw, `< 0.5` |
| `conditionGroupLeaderIsStation` | 2569 | x | | | | port; needs the station group |
| `conditionHasReceivedDistressCall` | 2593 | x | x | | x | port; 30 s lifetime |
| `conditionMothershipIsAttackingHostileTarget` | 1730 | | | x | | port |
| `conditionHomeStationExists`, `...Nearby` | 1892, 1898 | | | x | | port, with the `homeStation` helper (901) |
| `behaviourCommenceAttackOnCurrentTarget` | 2892 | x | x | | | port |
| `behaviourFineCurrentTarget` | 3146 | x | | | | port |
| `behaviourRespondToDistressCall` | 3559 | x | x | | | port |
| `configurationSetDestinationToScannedTarget` | 4612 | x | | | | port |
| `configurationEscortGroupLeader` | 4769 | x | | | | port; needs a role write |
| `configurationLightsOff`, `LightsOn` | 4835, 4841 | x | | | | port |
| `configurationSetDestinationToHomeStation` | 4401 | | | x | | port |
| `configurationSetHomeStationForDocking` | 4727 | | | x | | port |
| `configurationAppointGroupLeader` | 4747 | x | x | | | extend: write `oolite_leaderRole` (folded todo) |
| `waypointsWitchpointPatrol` | 6637 | x | | | | port; mind the z mirror |
| `templateLeadHuntingMission` | 6203 | | x | | | port; every leaf exists |
| `allied` | 601 | x | x | x | x | already in `helpers.ts`; manifest entry only |
| `configurationStationValidateTarget` | 4867-4880 | | | | x | port in the responder |
| `configurationStationReduceAlertLevel`, `behaviourStationManageTraffic` | 4860-4865, 3900-3906 | | | | x | `unreached` for the main station (corrected 2026-12-08, plan review round 3) |
| `behaviourStationLaunchDefenseShips`, `...RespondToDistressCall` | 3795-3943 | | | | x | port in the responder |
| `behaviourStationLaunchSalvager`, `...LaunchPatrol`, their conditions | 3820-3878 | | | | x | cut with a row (AI-14; D-02) |
| station responses: `shipBeingAttacked`, `shipAttackedOther`, `shipKilledOther`, `shipTargetLost`, `helpRequestReceived`, `distressMessageReceived`, `offenceCommittedNearby` | 5775-6042 | | | | x | port in the responder |
| station responses: cascade, missile | | | | | x | cut: no such weapons |

Stay cut as today: nova and interstellar conditions, wormhole following, missile and cascade responses, escape-pod launches.

#### Response bodies to complete in `src/sim/ai/priority/responses.ts`

| Response | Missing body |
|----------|--------------|
| `standard_offenceCommittedNearby` (5123-5176) | everything after the early returns |
| `standard_shipBeingAttacked` (5363-5373) | with `markOffenders`: `\| 15` "attacked police" for a police ship. The `\| 63` branch for the main station is unreachable, because the station uses its own handler: cut with a row |
| `standard_shipAttackerDistracted` (5316-5322) | police lower a helper's bounty to 4/5, once per new `lastAssist` |
| `standard_distressMessageReceived` (5049-5055) | `\| 8` "attacked innocent" when self is police and the aggressor is in range |
| `shipAchievedDesiredRange` (5202-5241) | `patrolReportIn`: cut with a row. It writes only `last_patrol_report_time`, read only by the engine's patrol launch (`StationEntity.m:642-643`, `:849-852`), which Phase 26 takes. Note it in the Phase 26 todo: the engine launches patrols too, not only the station AI |

`CUT_FLAGS` in `responses.ts` lists `markOffenders`, `allowPlanetaryLanding`, `selfDestructAbandonedShip` and `patrolStation`, and `tests/sim/ai/priority/responses.property.test.ts` fails when a tree sets one. `markOffenders` leaves the list. `selfDestructAbandonedShip` (no escape pods) and `patrolStation` need a "set but cut, with a FIDELITY row" list.

#### Tree ids and constants

Add to `TREE_IDS`: `police`, `police-station-patrol`, `police-witchpoint-patrol`, `hunter`, `defense-ship`. They are chosen from the primary role at spawn, as `traderTreeFor` does, because the police script branches on the role only once, at start.

| Tree | Leader role | Waypoints | Flags |
|------|-------------|-----------|-------|
| `police` | `police` | spacelane patrol | listenForDistressCall, markOffenders, fightsNearHostileStations, selfDestructAbandonedShip |
| `police-station-patrol` | `police-station-patrol` | station patrol | + patrolStation |
| `police-witchpoint-patrol` | `police-witchpoint-patrol` | witchpoint patrol (new generator) | as `police` |
| `hunter` | none | spacelane patrol | listenForDistressCall |
| `defense-ship` | none | none | markOffenders, selfDestructAbandonedShip (it is `CLASS_POLICE` here) |

`PRIORITY_PARAM_KEYS` has 30 keys and the v5 limit is 32. **No new key is needed**: leader and escort roles become fields of `TreeConstants`; the distress trio, `lastAssist` and the defence targets have slots.

#### Spawn and escort facts the trees depend on

- `treeOfAiFile` (`src/sim/world/population/spawn.ts`) returns null for `oolite-policeAI.js` and `oolite-bountyHunterAI.js`, so police and hunters are inert. The switch-on is here.
- `priorityTreeOf` gives escorts a tree only for `oolite-escortAI.js`. Police wingmen run the police script.
- `acceptance()` (`src/sim/world/requests.ts`) leaves out the capacity rule of `acceptAsEscort`: a mother with `_maxEscortCount == 0` and primary role `police` or `hunter` gets `MAX_ESCORTS` (`ShipEntity.m:11951-11953`). Without it every wingman is refused.
- A high-tech patrol spawns with role `interceptor`. Oolite's first think appoints a leader and writes `police` as its role, which is what makes the rule above apply. Wegolite groups have a leader from the spawn, so write the leader's role there, or start the group leaderless.
- `maxEscorts = 16` for the station patrol and the interceptors (`oolite-populator.js:2052-2123`) is a recorded cut that must be restored.
- `offerEscort` leaves out the legal-status copy `1 | (ranrot & 15)` (`ShipEntityAI.m:641-675`), cut "until Phase 25". Port it.
- `viper` has no hyperspace motor; `viper-interceptor` has one; both fly `oolite-policeAI.js` `[VERIFIED: src/content/generated/ships-npc.json]`. The jump template in the defence and hunter trees must respect it.
- FIDELITY E-331 (the pilot term of the threat assessment) says police keep `ai: null` until Phase 25. Revisit the row at the switch-on.

#### Traces

The recorder is `tools/ai-harness/ai-record.ts`; scenarios are in `AI_SCENARIOS`; the host is `ai-host.ts`.

```bash
mkdir -p /tmp/oolite-7437f22
git -C /home/opencode/git/oolite archive 7437f22 src Resources | tar -x -C /tmp/oolite-7437f22
docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test \
  npx tsx tools/ai-harness/ai-record.ts --out tests/oracles/ai/fixtures --all
docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test \
  npx tsx tools/ai-harness/ai-reach.ts --out tests/oracles/ai/fixtures/manifest.json
```

Host extensions: `setBounty`, the `bounty` setter, `markTargetForFines`, `markedForFines`, `lightsActive`, `primaryRole` writes, `increaseAlertLevel`, `decreaseAlertLevel`, `launchDefenseShip`, and a station as the scripted actor (today `station.checkScanner` is a deliberate miss).

**Fixture churn.** The fixture header lists every script's hash with a fixed length (`tests/oracles/ai/schema.ts:52-91`, `:564`). Adding four role files changes the header of all 66 fixtures. Re-record with `--all` in one commit and prove that only headers changed.

| Role | Scenarios |
|------|-----------|
| police | offence seen (NPC, player); both clean and swapped; NPC friendly fire at a pirate; player friendly fire after an assist; fine; fugitive; serious offender; distress near and far; attacked (`\| 15`); assist (4/5); station patrol; witchpoint patrol; lost leader with a leader role; wingman accepted and refused; coin flip with a suspicious ship; lights on and off |
| hunter | fugitive; huntable offender with good and bad odds; distress; lead mission; follow; salvage |
| defence | repel; mothership attacking; home dock; home approach |
| station | attacked while calm, by a known attacker, by a friend; offence; distress in and out of range; target leaves the scanner; alert decay |

**Integer conversion trap.** `setBounty` and the `bounty` setter convert with `JS_ValueToInt32` (`OOJSShip.m:1340-1347`, `:2809-2832`). The old SpiderMonkey function rounds to nearest, half up; it does not truncate `[CITED: GNOME gjs commit, see Sources]`. So 7 x 4/5 = 5.6 becomes **6**, not 5. The harness helper `toInt32` in `populator-host.ts:273-276` uses `| 0`, which truncates; do not copy it for `setBounty`. Use `Math.floor(x + 0.5)` in the host and the port.

### Q7. Kill credit (D11)

**Paths that kill in `src/sim/`:**

| Path | Site | Credit today | Needed |
|------|------|--------------|--------|
| Laser, ram or scrape empties the energy | `applyLedger` lethal map, `creditedKiller` (`combat/ledger.ts:419-427`), then `killShip` (`world/kill.ts:179`) | `normaliseKiller` (`kill.ts:118-129`) asks the store again at the kill, so a source already marked dead in the same loop becomes `NO_ENTITY`. Kills run in ascending victim id, so the result depends on id order | Trust the ledger's credit. Use the live test only for AI notifications |
| Buoy | `destroyBuoy` (`kill.ts:239`) | passed through | Pays `score / 10`, no kill. A stock buoy has bounty 0, so nothing |
| Cargo pod, alloy plate | `killShip`, not a ship | no event, nobody reported | A filled pod and a plate have bounty 1: 10 / 10 = 1 decicredit, no kill, no message (`score > 9` is false) |
| Player | `killPlayer` (`combat/death.ts`) after the kill loop | - | `outcome.playerDeath` is known **before** the kills, so "paid only if alive" is testable at the payout |
| Wreck or debris at energy 0, sun heat | `world/step.ts` `stepDebris`, `killShip(..., NO_ENTITY, ...)` | nobody | unchanged |
| Docked, jumped or landed | `departure.ts` through `retireShip` | never a kill | unchanged; guard `departure-path.test.ts` |

**What the kill does for the player** `[VERIFIED: oolite PlayerEntity.m:6042-6094]`, in order: return if dead; `score = 10 * bounty` decicredits; police victim: `markAsOffender:64`; filled cargo, buoy or rock: `score /= 10` and no kill; add the credits; if `score > 9`, the message (6 s, 0.15 s delay); if it counts as a kill, `ship_kills++` and at each multiple of 256 "Right On, Commander!" (4 s, 0.2 s delay). `countsAsKill` is already compiled into `ships-npc.json`.

**For an NPC killer:** `| 64` if the victim is police (`ShipEntity.m:8338-8344`). Nothing else.

**A hit by the owner.** A lethal laser hit by the victim's owner settles nothing: no reward, tally or mark (`ShipEntity.m:11454-11465`, `:11560-11561`). The owner still hears `shipKilledOther`, because `getDestroyedBy:` gets the real shooter (`ShipEntity.m:7735-7765`; corrected 2026-12-08, finding 17).

**Consumers guarded by `tests/guards/kill-credit-consumers.test.ts`:** `KILL_EVENT_FILES` (`ai/types.ts`, `world/kill.ts`), `SHIP_KILLED_OTHER_FILES` (`ai/priority/responses.ts`), `KILL_PATH_FILES` (`world/kill.ts`, `combat/ledger.ts`, `combat/step.ts`, `events.ts`); the word `killer` is banned elsewhere in `src/`. The first plan changes the guard from "no consumer may exist" to "these consumers, each with a named test". Also affected: `tests/sim/combat/collision-stage.test.ts`, `tests/sim/world/mutual-kill-ai.test.ts`, FIDELITY E-302 and the header of `kill.ts` (IN-04).

**Payout event.** Add one kind, for example `{ kind: "killRewarded"; decicredits: number; counted: boolean; kills: number }`. The sim raises `standing.kills` and the mark; the app adds the credits. It is emitted only for the player. Extend `EVENT_KIND_SUBSCRIBER` in `event-router.ts`.

**Test matrix:** player kills NPC; NPC kills NPC; player and NPC kill each other (no pay, no tally, the NPC's mark and the message to a live ship follow the rule); two NPCs kill each other, in both id orders; ram; owner kill; pod; plate; buoy; police victim, for the player and for an NPC; the 256th kill.

### Q8. HUD messages, draw calls and the D-07 state

**HUD messages.** PITFALLS M9 describes a single line with a 4 s FIFO. That is out of date: the queue is Oolite's message area, ten rows, each message shown at once on its own row with its own time (`src/render/hud/messages.ts`). No priority or backlog mechanism is needed. Two rules matter:

- A message equal to the last shown one within 6 s is dropped. Two kills with the same bounty differ by the total, so they both show.
- A long fight can push a row off the top after ten newer rows.

Use Oolite's durations: bounty 6 s, "Right On, Commander!" 4 s, refusals 4.5 s. D-03 has no Oolite counterpart: use `MESSAGE_DURATION_SECONDS` or 6 s, ordinary colour. Oolite's 0.15 s and 0.2 s delays only order the line after the kill's own messages; post it at the end of the tick's events instead and record that in the bounty row.

**D-03.** Keep the last announced word in the app (`ctx.core`), neither hashed nor saved. In flight, the sim emits `legalStatusChanged` (reserved today, `src/sim/events.ts:235`) at most once per tick, comparing the word at the start and the end of the tick. At `launchComplete` and after an arrival the app compares the current word with the announced one. A new game and a Load set the announced word silently. Status bounds: 0 clean, 1 to 50 offender, 51 and above fugitive (`OOConstToString.m:373-420`).

**Draw calls.** The budget is 80 (`tests/e2e/helpers/budgets.ts`); the largest measured count is 42, the full anarchy after its kill (`docs/PERFORMANCE.md:188`). Re-measure in `tests/e2e/anarchy.spec.ts` and `tests/e2e/population-anarchy.spec.ts`, plus a new police fight with lights on. If all lit Vipers share one instanced mesh, the cost is **one** call. The p95 of at most 16.7 ms is measured on the remote GPU.

**D-07 state.** Copy `src/app/jettison-guard.ts`: a pure function whose armed state records what the prompt named, held in `ctx.core`, neither hashed nor saved.

- Where: `drain()` in `src/app/session/sim-driver.ts`. Both launch paths (the key and the Home button, `docked.onLaunch`) pass there before `launchSequence.startPreRoll()` and the pre-launch `autosave()`. Filter the launch command out while the guard asks.
- Bind the confirmation to the resulting status and the cargo it named. Any change of cargo or status asks again.
- Reset on launch, dock, Load and leaving the docked screen. Use no timeout: the docked screen has no clock pressure and the text stays visible.
- Show it as text on the docked screen, not only as a HUD row.

### Q9. Folded todos

| Todo | Trigger | Code | Plan group |
|------|---------|------|-----------|
| mutual-kill-credit-symmetry | first kill consumer; `kill-credit-consumers.test.ts` | `kill.ts`, `ledger.ts`, `combat/step.ts` | 1 |
| phase-16 review, IN-04 only | next edit of `kill.ts` | its header comment; the todo stays pending | 1 |
| group-leader-role-parameter | first new tree; `leader-role-tripwire.test.ts` (frozen list of 18 tree ids, and the literal `oolite_leaderRole`) | `configurations-pirate.ts:301-324`, `flags.ts` | 4 |
| station-threat-assessment | `resolves_phase: 25`; pin in `tests/sim/world/view.test.ts` | `threat.ts`, `view-impl.ts`; about 24.6 full plus accuracy / 5, about 27.1 quick for a Coriolis | 5 |
| ai-ship-status-launching-and-exiting | first production caller of `launchFromStation` | `view.ts` (status member), `helpers.ts` `statusOf`, `conditionAllEscortsInFlight`; drop the excluded eval `trader/jump-waits-for-escorts` tick 61 | 6 |
| player-launch-and-dock-block-npc-launches | the same | `departure.ts` `blockLaunches`, set `launchBlockedUntil = now + 720`; closes part of E-264 | 6 |
| police-viper-flashers | `npc-flashers-tripwire.test.ts` | `glb.ts`, `npc-ships.ts`, `flashers.ts`; closes E-225 | 10 |
| cargo-legality-penalties | last plan | `src/ui/station-model.ts:136-170`, E-190 | 11 |

For police, `fightsNearHostileStations` makes the script's own `threatAssessment` answer 1 for a station before the engine is asked (`src/sim/ai/priority/helpers.ts`), so the station's real value reaches traders, pirates, hunters and defence ships.

### Q10. Suggested plans

| # | Plan | Depends on | Requirements | Main risk |
|---|------|-----------|--------------|-----------|
| 1 | Kill credit and the reward core: symmetric credit, `collectBounty`, tally, payout event, guard rewrite, IN-04 | - | LAW-04, LAW-08 (part) | hash moves in mutual kills |
| 2 | Law core `src/sim/law/`: every status write, the live standing in all five views, the player's `markedForFines`, closed control writes, `legalStatusChanged`, halving at the jump | 1 | LAW-01, LAW-02 (part) | pristine worlds must hash as before |
| 3 | Harness: host extensions, station actor, new scenarios, manifest | - (parallel with 1 and 2) | AI-04, AI-05 (evidence) | header churn in 66 fixtures |
| 4 | Police and hunter ports: conditions, behaviours, configurations, responses, leader role, escort acceptance, witchpoint waypoints; trees registered but not spawned | 2, 3 | AI-04, AI-05, LAW-01 | parameter and flag guards |
| 5 | Station: group 3, record fields, responder, offence broadcast, station-hit mark, alert in `hostilesNearPlayer`, threat assessment; roadmap and D2 texts | 2, 3, 4 | AI-05, LAW-01 | order inside the tick |
| 6 | Launches: pending queue, both launch rules, defence tree, ship status, the player's block | 5 | AI-05 | spawn facts in the step options; slot congestion |
| 7 | Switch-on at the spawn; both acceptance runs, the soak, twin-hash re-pins with the cause measured, E-331 | 4, 5, 6 | AI-04, AI-05, QUAL-12 | behaviour of the whole population |
| 8 | Display: bounty line, "Right On", D-03, F5 (D-04), game-over rating | 1, 2 | LAW-01, LAW-04, LAW-08 | - |
| 9 | Dock: red-alert, hostile and fugitive refusals, the fine roll, the fine, the Home block (D-05, D-06) | 2, 5 | LAW-02, LAW-03 | order before the autosave |
| 10 | Flashers and the draw-call re-measure | 4, 7 | (folded todo) | GLB rebuild, provenance |
| 11 | Contraband and the launch confirmation (D-07) | 2, 8, 9 | LAW-07 | both launch paths |

Plans 8 and 3 can run beside the simulation plans. Plans 4 to 7 are sequential: they share `responses.ts`, `world/step.ts` and the hashes.

## Every Write of the Legal Status

One module, `src/sim/law/`, should own all of these. Values are OR-ed unless noted, held to `0..MAX_BOUNTY` (65535).

| Cause | Change | Who writes | Source |
|-------|--------|-----------|--------|
| Offence seen | `\| 7` | police or station handler | 5123-5176, 5997-6042 |
| Attacked innocent (distress) | `\| 8` | police or station handler | 5049-5055, 5973-5995 |
| Attacked police | `\| 15` | the police ship hit | 5363-5373 |
| Hit the main station | `\| 64`, or `\| 96` from bounty 64 up | engine | `StationEntity.m:1132-1143` |
| Killed police | `\| 64` | engine, at the kill | `PlayerEntity.m:6069-6072`, `ShipEntity.m:8338-8344` |
| Contraband | `\| sum(quantity * legality)` | engine, dock (import) and launch (export) | `PlayerEntity.m:6340-6342`, `:6410-6413` |
| Hyperspace arrival | integer half | engine | `PlayerEntity.m:6887` |
| Fine paid | 0, or minus the part paid | engine | `PlayerEntity.m:10450-10474` |
| Helped police | round(x 4 / 5) | police handler | 5316-5322 |
| Escort of a ship with a status | `1 \| (ranrot & 15)`, NPCs only | engine | `ShipEntityAI.m:641-675` |

Which ships a write can reach depends on the engine path, corrected 2026-12-08 (plan review round 1, finding 6). The table is in plan 25-03, "The write paths": the script's `setBounty(value, reason)` has no class filter, the property write `bounty |= 8` refuses a police ship, and `markAsOffender:` refuses police, Thargoids and stations. A CLASS_POLICE ship that did get a bounty sets it back to 0 at its own next update and drops a police target (`ShipEntity.m:2141-2150`).

## Dock, Jump and Display Rules

**The fine.** On docking, after the hold is unloaded and the import penalty applied, and only at the main station with the flag set. `fine = (500 + (gov < 2 || gov > 5 ? 500 : 0)) * legalStatus` decicredits. If it exceeds the credits: `payback = trunc(legalStatus * credits / fine)`, status minus payback, credits 0. Otherwise status 0 and credits minus the fine. Then 24 hours pass. The text prints the **full** fine. The insertion point is the `docked` case of `event-router.ts`, directly after `unloadHold()` and before render and `autosave()`, which is last. Test values: status 7 gives 350 ₢, or 700 ₢ in governments 0, 1, 6 and 7.

**The halving.** In the sim, on the `hyperspaceJumped` event in `stepPlayerCombat` (`src/sim/combat/step.ts`), together with clearing `markedForFines`. The arrival autosave then holds the new value, and "Arrived at ..." is posted before the D-03 line.

**The docking computer.** Order in Oolite (`PlayerEntityControls.m:4653-4755`): equipment, red alert, contact, refusal, roll. In Wegolite's `dockWithComputer` (`src/sim/dock/computer.ts`) that becomes `notInstalled`, `redAlert` (new), `outsideAegis`, `denied` (new). Detail: for a fugitive Oolite looks only for a station within scanner range, so a fugitive in the aegis but beyond 25.6 km reads "Could not contact station for docking instructions.". Map that to the existing `outsideAegis` text. `sim.ts` computes the player's alert before `stepFlight`, so red alert, status and station hostility can be passed as arguments; `dockWithComputer` keeps taking plain values.

On acceptance with status above 0: `trunc((ranrot & 1023) / (1 + government)) < legalStatus` marks for fines, and the docking that follows charges it at once. The draw needs a deterministic, keyed source. Manual docking refuses nothing.

`tests/guards/damaged-equipment-in-use.test.ts` fails on a non-comment `autopilot` token anywhere in `src/**/*.ts`. Name identifiers and compiled keys without that word.

**Contraband.** `legalStatusOfManifest` sums `legality * quantity` over the market's goods `[VERIFIED: oolite StationEntity.m:150-165]`. In `src/content/generated/commodities.json` the only non-zero values are `legalityExport`: slaves 1, narcotics 2, firearms 1; every `legalityImport` is 0. On launch it must run **before** `loadHold()` (the `launched` case of `event-router.ts`), from the whole manifest. The pre-launch save is taken before the penalty, so a Load of it returns to the clean state, as in Oolite.

**Status and rating display.** `buildStatusModel` (`src/ui/station-model.ts:656-691`) hard-codes `labels.legalStatus[0]` and kills 0. Labels `[VERIFIED: src/content/generated/labels.json:101-116]`: `Clean`, `Offender`, `Fugitive`; `Harmless`, `Mostly Harmless`, `Poor`, `Average`, `Above Average`, `Competent`, `Dangerous`, `☆ Deadly ☆`, `★★★ E L I T E ★★★`. Rating thresholds: 8, 16, 32, 64, 128, 512, 2560, 6400.

**Texts to compile.** `bounty-awarded`, `right-on-commander`, `fined-@-credits` (an array of three, one with a `[6]` token) and the two docking computer texts are in `third_party/oolite/Config/descriptions.plist` but not in the generated content. Add them through the comms converter, which already expands such tokens, and regenerate. The choice among the three fine texts is UI-side randomness, like `commsRandom`.

## Architecture Patterns

### System Architecture Diagram

```
 player laser / NPC laser                        docked: fine, import check     launch press
          |                                              ^          |                |
          v                                              |          v                v
  damage ledger (applyLedger) ---- lethal + source       |     app profile     D-07 guard (app)
          |                              |               |    (credits,clock)        |
          v                              |               |                           v
  hit reaction, per hit                  |               |                  export check, loadHold
   |-- victim = main station?            |               |                           |
   |      mark 64/96, launchPolice       |               |                           |
   |-- victim clean, class eligible?     |               |                           |
   |      offence broadcast (NOW)        |               |                           |
   |        |            |               |               |                           |
   |        v            v               |               |                           |
   |   police within   main station      |               |                           |
   |   scanner range   if in aegis       |               |                           |
   |        |            |               |               |                           |
   |        +--> src/sim/law <-----------+---------------+---------------------------+
   |              (all status writes)    ^
   |-- victim survives? queue shipAttacked
                         |               |
                         v               |
                kill loop: killShip -> credit -> player alive? -> reward event -> app credits, HUD
                         |
                         v
                 AI event drain (police |15, distress |8, helper 4/5)
                         |
                         v
       think phase: station responder (id 3) first, then ships by id
            | alert, target, distress                | police, hunter, defence trees
            v                                        v
       pending launches -> launchFromStation -> world store -> contacts -> render (flashers), scanner
```

### Recommended Project Structure

```
src/sim/law/                 # new: pure status arithmetic, fine, contraband, rating word
src/sim/world/station-responder.ts   # new: the station's events, wake and decisions
src/sim/world/station-launch.ts      # new: pending queue, caps, role by tech level
src/sim/ai/priority/         # new conditions-law, behaviours-law, trees
src/app/launch-guard.ts      # new: D-07, modelled on jettison-guard.ts
src/render/bodies/npc-flashers.ts    # new: one batch for all lit Vipers
tools/ai-harness/            # host and scenarios extended
```

### Pattern 1: One owner for a status write

**What:** every mark goes through one function that takes a reference to the target's standing, whether it is an NPC entity or the player.
**When to use:** in every handler, the kill path and the app's dock and launch steps.

```ts
// src/sim/law/ (proposed names; the bound is MAX_BOUNTY in src/sim/world/limits.ts)
export function markOffender(status: number, offence: number): number {
  return Math.min(MAX_BOUNTY, status | offence);
}
export function assistedPolice(status: number): number {
  return Math.floor((status * 4) / 5 + 0.5); // JS_ValueToInt32 rounds to nearest
}
export function halveOnArrival(status: number): number {
  return Math.trunc(status / 2);
}
```

### Pattern 2: A closed control write

**What:** ships change the world only through `ShipControl` (`src/sim/world/control.ts`, `control-impl.ts`). Add `markOffender(target, bits)`, `reduceOffence(target)`, `markTargetForFines()`, `setLights(on)` and `setPrimaryRole(role)`, each with a closed argument type. Do not expose a general `setBounty(number)` to the trees.
**Player writes:** pass a mutable reference through `NpcStepFacts`, as the `playerCaptures` accumulator does, so a later NPC in the same tick reads the new value.

### Pattern 3: Widen-only, pristine-omit state

**What:** a new field is optional; absent is its rest value; it is left out of the hash line and the snapshot when absent. `launchBlockedUntil` is the model.
**Touch points per field:** type, serialize, sanitize, snapshot parse, hash line, and the tests `station-launch-record`, `v5-hash` and `snapshot-codec`.

### Pattern 4: Spawn through the one builder

`tests/guards/priority-ai-unspawned.test.ts` allows `createPriorityAi(` only in `src/sim/world/population/spawn.ts` and its own module. Build a launched defender in `spawn.ts` and hand the record to `launchFromStation`, rather than adding a second caller.

### Anti-Patterns to Avoid

- **Queuing the offence with the other AI events:** it runs after the kills and loses the one-volley kill.
- **Deriving the player's status in the app:** the sim owns the standing; the app would see it a frame late.
- **Testing only `legalStatus > 50` for the refusal:** it misses the hostile station.
- **A second draw stream for the station:** it changes the hash of every calm world.
- **Copying the player's mark rules from the NPC path:** the player has no owner filter as a victim, and the player's kill pays.
- **Lowering traffic when the draw-call budget fails:** never the fix (D14).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Expected AI behaviour | Hand-written expectations | Recorded traces through `tools/ai-harness/` | The scripts are the specification |
| Role categories | Lists of pirate or police roles | `shipInRoleCategory` | Compiled from `role-categories.plist` |
| Fine threshold | A per-government table | `fineThreshold` (`50 - government * 6`, `oolite-priorityai.js:841`) | Already ported |
| Message wrapping and repeats | A priority queue | `MessageQueue.enqueue` | Already Oolite's message area |
| Description expansion (`[6]`) | A new expander | `expandComms` (`src/ui/comms-text.ts`) | Handles the token grammar |
| Flasher wave, colour and fade | New shader maths | `flasherBrightness`, `flasherColourIndex`, `flasherDistanceFade` in `flashers.ts` | Ported and tested |
| Launch placement and slot rules | A new spawn at the dock | `launchFromStation` | D3, D-04 |
| Two-press confirmation | A modal dialog | The `jettison-guard.ts` shape | Same owner pattern, pure and testable |

**Key insight:** almost every mechanism exists; the risk is in connecting them in Oolite's order.

## Flashers

- Eight lights on each of `viper`, `viper-interceptor` and `viper-pursuit` (`shipdata.plist:3831-3968`): four at hue 260 and four at hue 310, size 6, bright fraction 0.3, default frequency, `initially_on = no`.
- Build: the ship GLB writer must call `flasherLights` for these three hulls (today only stations and the buoy do) and file the list under the ship key in `extras.oolite.flashers`. `flasherLights` does not read `initially_on`, so the rest state comes from the sim.
- Sim: a per-ship `lightsActive`, hashed only when true, written by the two configurations. `LightsOn` is the precondition of the first tree entry, so it is set on every evaluation; `LightsOff` runs when the evaluation reaches the fineable-offender entry. A police ship in a fight therefore shows its lights, and a patrolling one does not. Defence ships run no light configuration and stay dark.
- Contact: add the flag to `NpcContact` (`src/sim/world/contacts.ts`); the render layer holds no ids.
- Render: `createFlasherBatch` is made for one parent body. For NPCs write **one** instanced mesh for all lit Vipers, with camera-relative offsets rewritten each frame (float64 subtraction before the float32 write, as `npc-ships.ts` does) and `frustumCulled = false`. Size 6 fades out at about 13.4 km by `flasherDistanceFade`.
- Replace `tests/guards/npc-flashers-tripwire.test.ts` and close E-225. Do not read the `flashers` records of `scene-colour.json`.

## Common Pitfalls

### Pitfall 1: The player's status is invisible to every NPC
**What goes wrong:** police never react to the player although all unit tests pass.
**Why it happens:** production views are created with `standing` undefined, so `playerStanding()` answers 0/0.
**How to avoid:** make the argument required, so the compiler finds all five call sites.
**Warning signs:** tests that build a view by hand with a standing, and none through `stepSim`.

### Pitfall 2: The station's alert climbs too fast
**What goes wrong:** a distress call turns the station red, or the station never leaves combat.
**Why it happens:** the gate of `increaseAlertLevel()` on the ship's computed condition is not ported, or that computed condition is also given to `conditionInCombat`, which reads the raw level (Q2, corrected 2026-12-08).
**How to avoid:** keep both values apart: the raw level for every reader, the computed one only inside the raise and the lowering; replay the distress, the offence and the decay traces.

### Pitfall 3: Launch counters drift
**What goes wrong:** more than 8 or 3 ships out, or a station that never launches again.
**Why it happens:** the count rises at release instead of queueing, or is lowered when a defender dies.
**How to avoid:** count pending plus launched; lower only when a police or defence ship docks.

### Pitfall 4: Credit depends on id order
**What goes wrong:** two ships that kill each other credit only one.
**Why it happens:** `normaliseKiller` re-checks the store after the first death.
**How to avoid:** take the credit from the ledger; test both id orders.

### Pitfall 5: A wingman is always refused
**What goes wrong:** police patrols fly apart.
**Why it happens:** `acceptance()` lacks the police and hunter capacity rule, or the leader's role was never written.
**How to avoid:** see "Spawn and escort facts"; assert the escorts of a spawned patrol after its first thinks.

### Pitfall 6: The fine or the penalty misses the save
**What goes wrong:** a reload after docking undoes the fine.
**Why it happens:** it was applied after `autosave()`.
**How to avoid:** apply it directly after `unloadHold()`; test through the saved record.

### Pitfall 7: Rounding of the 4/5 rule
**What goes wrong:** 5 instead of 6 for a status of 7.
**How to avoid:** round to nearest in the port and the host; see Q6.

### Pitfall 8: The z mirror in the witchpoint patrol
**What goes wrong:** the patrol flies to the wrong side of the witchpoint.
**Why it happens:** Wegolite's world is Oolite's with z negated.
**How to avoid:** replay the waypoint trace through the existing frame conversion.

### Pitfall 9: Guards fail in an unrelated plan
**What goes wrong:** a plan is blocked by a guard it did not expect.
**How to avoid:** name the guard in the plan that trips it: `kill-credit-consumers`, `leader-role-tripwire`, `ai-reachability` (its "none" producer labels for `offenceCommittedNearby` and `patrolReportIn`), `group-membership`, `priority-ai-unspawned`, `ship-hit-consumers`, `on-event-handlers`, `npc-flashers-tripwire`, `damaged-equipment-in-use`, and the "no caller of `launchFromStation`" cases in `launch.test.ts` and `conditions-combat.replay.test.ts`.

### Pitfall 10: More ships that dock
**What goes wrong:** deaths at the station mouth rise.
**Why it happens:** there is no approach queue (FIDELITY E-343, v2.5), and defenders return to dock.
**How to avoid:** read the class-4 count of the soak at the switch-on; do not tune it away.

## Code Examples

### The offence handler, as Oolite writes it

```js
// Source: Resources/Scripts/oolite-priorityai.js (station handler, 5997-6042, pin 7437f22)
attacker.setBounty(attacker.bounty | 7,"seen by police");
this.ship.addDefenseTarget(attacker);
if (this.ship.alertCondition < 3)
{
	if (this.ship.alertCondition == 1) this.ship.increaseAlertLevel();
	this.ship.increaseAlertLevel();
	this.ship.target = attacker;
}
this.reconsiderNow();
```

### The fine

```objc
// Source: src/Core/Entities/PlayerEntity.m:10450-10474
OOCreditsQuantity fine = 500 + ((local_gov < 2 || local_gov > 5) ? 500 : 0);
fine *= legalStatus;
if (fine > credits) {
    int payback = (int)(legalStatus * credits / fine);
    [self setBounty:(legalStatus - payback) withReason:kOOLegalStatusReasonPaidFine];
    credits = 0;
} else {
    [self setBounty:0 withReason:kOOLegalStatusReasonPaidFine];
    credits -= fine;
}
```

### The offender scans

```js
// Source: Resources/Scripts/oolite-priorityai.js:2189-2221
// fineable: 0 < bounty <= threshold, not markedForFines, CLASS_NEUTRAL or the player, not derelict
// serious:  bounty > threshold        (not cargo, rock or buoy)
// huntable: bounty > threshold / 2    (not cargo, rock or buoy)
// fugitive: bounty > 50               (not cargo, rock or buoy)
```

With `threshold = 50 - government * 6` (8 in a corporate state, 50 in an anarchy), a status of 7 (one seen shot) is always fineable and never serious to a ship that only scans it. A status of 15 is serious in governments 6 and 7 (thresholds 14 and 8). A police ship that **saw** the offence attacks whatever the number, because the handler also adds the attacker as a defence target.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| HUD: one line, 4 s FIFO (PITFALLS M9) | Ten rows, each message at once | quick task 261117-pij, plan 23-13 | No priority scheme needed |
| Draw-call budget 50 | 80 | ROADMAP D14, 2026-11-27 | 38 calls of room |
| No save field for standing | Save v6 holds it | Phase 24 | No save version change |
| Station AI out of scope (AI-14) | Main station launches defenders | D-01, 2026-12-08 | Update the D2 row and AI-14 |

**Deprecated/outdated:** PITFALLS C6's reading of `launchPolice`; PITFALLS M9.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `JS_ValueToInt32` in Oolite's SpiderMonkey rounds to nearest, half up. Secondary sources only; the engine's source is not in the checkout | Q6, law module | Status differs by 1 after helping police |
| A2 | The station needs no `lastAssist` or forgiveness state | Q2 | One more optional field |
| A3 | Station `marks` in ascending order changes no reachable decision. Settled in source 2026-12-08: the defence targets are a set without an order, and the station's script only asks `indexOf` | Q2 | none left; the trace with two offenders of plan 25-06 confirms it |
| A4 | Delivering offences immediately fits the fault containment of the existing drain | Q4 | A small refactor of `deliverAiEvent` first |
| A5 | One draw call for all lit Vipers | Q8, Flashers | At most three calls instead; still inside the budget |
| A6 | The player's credits have room for every reward without a new bound | Q7 | Clamp at the profile's schema limit |
| A7 | Q1 was read in source, not observed in a running Oolite | Q1 | Optional measurement in the reference container |

None of these needs an owner decision. A2 and A3 are settled by the station traces of plan 3.

## Open Questions

1. **Is `marks` the right home for `defenseTargets`?**
   - What we know: its comment says "the entity ids the station marks as offenders", sorted ascending.
   - Answer (2026-12-08, plan review round 1): yes. `marks` is the station's defence-target list, whatever the bounty of its members. Oolite's list is a weak set of at most 24 without an order, and the station's script never walks it to choose a target. The ascending order stays, the writes keep to 24, and plan 25-06 confirms it with a trace of two offenders.

2. **Where does the launch get its ship records?**
   - What we know: `launchFromStation` needs a built AI, box and speed; `NpcStepFacts` carries no catalogue, tech level or AI table. The app builds step options from `ctx.core.npcTraffic` in `sim-driver.ts` and `step-options.ts`.
   - Recommendation: add one read-only `launch` fact (police and interceptor records, tech level, AI table). Without it the pending queue stays and nothing launches, so old tests keep their worlds.

3. **Exact texts of D-03, D-06 and D-07.**
   - Recommendation: "Legal status: Offender"; Oolite's fine text plus "You could pay only 100 ₢. Your legal status is still Offender."; "Restricted cargo: Slaves (10 t). Launching will make your legal status Offender (10). Press again to launch."; "Red Alert! Cannot engage docking computer.". Each has its FIDELITY row. In D-06 the added sentence must use the word **after** the part payment, which can be "Offender" when it was "Fugitive" before.

4. **Can the fine leave the status at 0 when the money is short?**
   - What we know: `payback < legalStatus` whenever `credits < fine`, so at least 1 remains, and the added sentence never has to say "Clean".
   - Recommendation: a property test, not a code branch.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker, Compose | every test and build | yes | 29.9.3, 5.7.1 | - |
| Oolite checkout at the pin | traces, content, references | yes | HEAD `7437f22a5` | - |
| codebase-memory MCP | exploration | yes | `wegolite` and `oolite` indexed | `rg` and file reads |
| Remote test machine | full suites, acceptance runs, browser, GPU p95 | not probed in research | - | none for the p95; CI for `verify-full` |
| Playwright MCP | deep verify only | no (connection refused in this session) | - | `~/.claude/scripts/wegolite-remote-mcp.sh up` |
| Oolite reference container | optional Q1 measurement | not probed | 1.93.1-255 | source reading (done) |

**Missing dependencies with no fallback:** none known.

**Missing dependencies with fallback:** Playwright MCP, as above.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.1 with fast-check 4.11.0; Playwright 1.65.1 |
| Config file | `vitest.config.ts`, `vitest.acceptance.config.ts`, `vitest.acceptance-collisions.config.ts`, the Playwright config |
| Quick run command | `docker compose run --rm test npx vitest run <file>` |
| Full suite command | `docker compose run --rm test` (on the remote machine) |

### Phase Requirements → Test Map

File names marked "Wave 0" are proposals.

| Req ID | Behavior | Test Type | Automated Command (after `docker compose run --rm`) | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| LAW-04 | Credit matrix of Q7, both id orders, player dead or alive | unit, property | `test npx vitest run tests/sim/combat/kill-credit.test.ts` | no, Wave 0 |
| LAW-04 | No consumer of the credit outside the list | guard | `test npx vitest run tests/guards/kill-credit-consumers.test.ts` | yes, rewritten |
| LAW-08 | Rating word by tally at each threshold and one below; monotone | unit, property | `test npx vitest run tests/sim/law/rating.test.ts` | no, Wave 0 |
| LAW-08 | Tally and status survive save and load | integration | `test npx vitest run tests/persistence` | yes, extended |
| LAW-01 | Marks by cause; falls only by halving, fine and 4/5 | property | `test npx vitest run tests/sim/law/legal-status.property.test.ts` | no, Wave 0 |
| LAW-01 | One-volley kill of a clean ship before a witness marks 7; without a witness 0; out of scanner range 0 | scenario through `stepSim` | `test npx vitest run tests/sim/combat/offence-broadcast.test.ts` | no, Wave 0 |
| LAW-01 | Comms priority for bounties 0, 7 and 8 (the precedence) | replay | `test npx vitest run tests/sim/ai/priority/responses.replay.test.ts` | yes, extended |
| LAW-01 | F5 word and number, docked and in flight | unit, e2e | `test npx vitest run tests/ui/station-status.test.ts` | yes, extended |
| LAW-02 | Fine by government; short money; second docking in one system; not marked means not fined | unit | `test npx vitest run tests/sim/law/fine.test.ts` | no, Wave 0 |
| LAW-02 | Halving and clearing at arrival, in the arrival save | integration | `test npx vitest run tests/sim/law/arrival.test.ts` | no, Wave 0 |
| LAW-03 | Refusal order and texts; manual docking at status 255 succeeds | unit | `test npx vitest run tests/sim/dock-computer.test.ts` | yes, extended |
| AI-05 | Police, defence and station trees equal the traces | replay | `test npx vitest run tests/sim/ai/priority/trees.replay.test.ts` | yes, extended |
| AI-05 | Calm station: hit 1 launches none, hit 2 up to 4, hit 3 up to 8; defence cap 3; a death does not lower the count | scenario | `test npx vitest run tests/sim/world/station-responder.test.ts` | no, Wave 0 |
| AI-04 | Hunter tree equals the traces; hunts a huntable offender | replay, scenario | as AI-05 | extended |
| AI-13 | Every reached function is ported or cut | guard | `test npx vitest run tests/guards/ai-reachability.test.ts` | yes |
| LAW-07 | Penalty before `loadHold`; OR, not add; D-07 asks only when the number rises; both launch paths | unit, e2e | `test npx vitest run tests/app/launch-guard.test.ts` | no, Wave 0 |
| QUAL-12 | 21 of 21 on the frozen run | acceptance, by hand on the remote | `test npm run test:acceptance` | yes |
| QUAL-12 | Equal world hash at 30, 60 and 144 Hz with police and launches | scenario | `test npx vitest run tests/sim/world/launch.test.ts` | yes, extended |
| Flashers, D14 | Lit Vipers drawn; at most 80 calls | e2e on the remote | `e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/anarchy.spec.ts"` | yes, extended |

Manual only: the p95 of the police fight on the remote GPU, and how readable the HUD rows are in a fight (UAT; PITFALLS M9 asks for a fight scene).

### Sampling Rate

- **Per task commit:** the targeted file, then `lint` and `typecheck`.
- **Per wave merge:** the full Vitest suite on the remote; the acceptance run when the wave touched `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`, and its collisions-on variant when it touched `src/sim/combat/**`.
- **Phase gate:** `verify-full` on the remote before `/gsd-verify-work`.

### Wave 0 Gaps

- [ ] Harness host extensions and the new fixtures (police, hunter, defence, station): covers AI-04, AI-05, LAW-01
- [ ] `tests/sim/law/` (new directory) with the status, fine, rating and arrival files: covers LAW-01, LAW-02, LAW-08
- [ ] `tests/sim/combat/kill-credit.test.ts` and `offence-broadcast.test.ts`: covers LAW-04, LAW-01
- [ ] `tests/sim/world/station-responder.test.ts`: covers AI-05
- [ ] `tests/app/launch-guard.test.ts`: covers LAW-07
- [ ] Framework install: none needed

## Security Domain

`security_enforcement` is true at ASVS level 1. The game is a static client with no account and no server, so the surface is data the client loads.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | - |
| V3 Session Management | no | - |
| V4 Access Control | no | - |
| V5 Input Validation | yes | zod for saves and generated content; `sanitizeCombat`, `sanitize.ts` and `parseGroupId` for world state; `readFlasherList` with `MAX_FLASHERS` for GLB extras |
| V6 Cryptography | no | - |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| A crafted snapshot with an invalid target, distress or pending-launch record | Tampering, Denial of Service | Parse each new field; drop invalid ids; cap the pending list at 8 |
| Group id 3 used to make an arbitrary ship a station member | Tampering | Accept 3 only; the leader is always the station, never read from the record |
| Non-finite or huge status, kills or credits | Tampering | Clamp to `0..MAX_BOUNTY` and `0..MAX_KILL_TALLY`; integers only; test the fine at the bounds |
| Unbounded AI event chains from offences | Denial of Service | Keep the drain bounds; one offence per applied hit and authority |
| A ship or commodity name in a HUD or Home text | Tampering (markup injection) | `textContent` only, as elsewhere in `src/ui/`; names come from compiled content |
| A malformed flasher list in a Viper GLB | Tampering | The reader fails by name; the hull is still drawn |

## Sources

### Primary (HIGH confidence)

- Oolite at `7437f22a5`, read in `/home/opencode/git/oolite`: `oolite-priorityai.js`; `oolite-policeAI.js`, `oolite-bountyHunterAI.js`, `oolite-defenseShipAI.js`, `oolite-stationAI.js`; `StationEntity.m`, `ShipEntity.m`, `ShipEntityAI.m`, `PlayerEntity.m`, `PlayerEntityControls.m`, `OOConstToString.m`, `OOJSShip.m`, `OOJSStation.m`; `shipdata.plist`, `role-categories.plist`, `autoAImap.plist`, `descriptions.plist`, `oolite-populator.js`
- Wegolite source at `fc472fa0`: `src/sim/{ai/priority,combat,world,dock,flight}`, `src/sim/sim.ts`, `src/sim/events.ts`, `src/app/session/`, `src/app/jettison-guard.ts`, `src/ui/station-model.ts`, `src/render/hud/messages.ts`, `src/render/bodies/`, `tools/ai-harness/`, `tests/guards/`, `tests/oracles/ai/`
- `FIDELITY.md`, `docs/PERFORMANCE.md`, `.planning/` (ROADMAP, REQUIREMENTS, PITFALLS, ARCHITECTURE, the folded todos)

### Secondary (MEDIUM confidence)

- [GNOME gjs commit "Replace JS_ValueToInt32 and gjs_value_to_int64"](https://mail.gnome.org/archives/commits-list/2016-October/msg01097.html): the old function rounds, 0.5 towards positive infinity (from the search digest; the page itself was not opened)

### Tertiary (LOW confidence)

- None

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - no new dependency; versions read from `package.json`
- Oolite's rules: HIGH - read in source at the pin; A1 is the one exception
- Architecture: MEDIUM - the seams are verified, the new field shapes and module names are proposals
- Pitfalls: HIGH - each comes from a source line or an existing guard

**Not done:** no test, trace recording or measurement was run for this research. Line numbers in Wegolite move with each plan; search by symbol. The codebase-memory coverage check was not run, because the findings come from direct file reads.

**Research date:** 2026-12-08
**Valid until:** 2027-01-07 (Oolite is pinned; the Wegolite line numbers only until the first plan lands)
