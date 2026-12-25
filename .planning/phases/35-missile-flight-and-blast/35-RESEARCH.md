# Phase 35: Missile Flight and Blast - Research

**Researched:** 2026-12-24
**Domain:** deterministic missile simulation (homing, fuse, shaped blast, damage identities), its rendering, and fidelity to Oolite `7437f22`
**Confidence:** HIGH for flight, blast formula, salvo, credit and E.C.M. response (measured in headless Oolite); MEDIUM for the render cost and the plan count (estimated)

Evidence labels used below, in addition to the standard tags:

- **[MEASURED: run]** ran in headless Oolite at the pin, with the prediction written first. Runs `m1` and `m2`, see "Where the evidence lives".
- **[SOURCE: file:line]** read in the Oolite checkout this session. SE = `src/Core/Entities/ShipEntity.m`, PE = `src/Core/Entities/PlayerEntity.m`, STN = `StationEntity.m`, pAI = `Resources/Scripts/oolite-priorityai.js`, mAI = `Resources/AIs/oolite-missileAI.js`, SD = `Resources/Config/shipdata.plist`.
- **[VERIFIED: path:lines]** read in this repository this session, at `809b1d1c`.
- **[ASSUMED]** neither.

<user_constraints>
## User Constraints (no CONTEXT.md yet)

> Superseded: `35-CONTEXT.md` now exists and governs; see "Top-up after the owner's decisions (2026-12-24)".

There is no `35-CONTEXT.md`: the owner's order is research, then discussion, then top-up research, then plan. The decisions below are already in force and are copied from ROADMAP, REQUIREMENTS and `34-CONTEXT.md`.

### Locked Decisions
- **Fidelity rule (AGENTS.md):** Oolite's behaviour, data and text are the default. A divergence needs a clearly better result, reviewer agreement and a `FIDELITY.md` row.
- **34 D-01:** standing re-pin approval for all of v2.6 (twin hashes, combat and debris goldens, `POPULATED_AI_HASH`, `REPOP_HASH`, `PLAIN_HASH`, the four `worldHash` values of `flight-start-parity`), only with a measured, intended cause and Node = browser. Still the owner's: frozen thresholds and detectors, the inert-world epoch 1-20 pin, any unexplained move.
- **34 D-03 / D-04:** three pre-approved edits to frozen acceptance files (a missile-blast destruction class; a floor on missiles launched in the traffic run; companion rules). Numbers are committed before the first run with missiles. The edits land before the NPC switch-on of Phase 38.
- **34 D-06:** a live missile counts toward `REPOPULATION_ENTITY_LIMIT` (152).
- **34 D-09:** no entity id, lock or missile in flight is ever saved to a player save. A missing hashed field is an amendment the owner approves, never a quiet second bump.
- **34 D-10 / D-11:** the rack is a compact ordered typed list; a missile is kind `"missile"` with `CLASS_MISSILE` and its own catalogue `ships-missiles.json`; it does not join `NPC_SHIP_KEYS`.
- **34 D-14:** missile models never enter the first-load path; the background prefetch while docked is built with its first consumer, which is this phase.
- **ROADMAP scope note:** kind `"missile"`, never `"ship"`; a `missile` tree in the priority engine plus `missileTrackPrimaryTarget`; launches drain at one point in `stepWorld`; a full entity store refuses the launch and keeps the missile; a missile whose AI faults is removed on the next tick; test launches behind `?test=1`, shown unreachable by the production-bundle smoke.
- **ROADMAP moves:** the missile's own response to an E.C.M. pulse is in this phase, driven by a posted event. The pulses are Phase 37.

### Claude's Discretion
- Module layout, the shape of the blast record, the order of plans, test design. Test, golden and re-pin questions go to model consensus, not to the owner.

### Deferred Ideas (OUT OF SCOPE)
- Player keys, rack HUD, "Incoming missile." (36); E.C.M. pulses and the sale of hardened missiles (37); NPC loads, NPC launches and NPC E.C.M. (38); exhaust plumes (41); Quirium Cascade Mine, Integrated Targeting System (Future).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AI-06 | A launched missile homes by Oolite's missile AI and tracking and ends as in Oolite | Tracker reproduced to 0.0002 m per frame ("The tracking oracle"); every end listed ("Life of a missile"). **Its wording "destroys itself without a blast when the target is gone" is wrong for the usual case, see Correction 1.** |
| CBT-22 | A detonating missile deals Oolite's shaped blast to every ship in reach through the one ledger and kill path; shot down or killed by E.C.M. deals none, except the hardened one | Blast formula confirmed on 30 victims in 18 detonations to 3 decimals or better; salvo order, own blast, orphan credit and E.C.M. shares measured |
</phase_requirements>

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Tests and builds run in Docker only (`docker compose run --rm test npx vitest run <file>`, `typecheck`, `lint`). Full suites, `verify` and browser suites run on the remote test machine.
- `src/sim/` imports no Three.js and no DOM; fixed timestep, deterministic.
- Generated content is never edited by hand. Every asset has provenance (the missile assets got theirs in Phase 34).
- No new dependency is needed. Any tool goes into a Dockerfile, never onto the host.
- Surgical changes; English in every file; public repository, so `test-machine` and `dev-host` instead of addresses.
- User-visible changes go to `CHANGELOG.md` under Unreleased. This phase changes nothing in ordinary play, so an entry is probably not due.
- Tasks that write property tests, browser specs or rendering code name their skill in `<action>` (`vitest`, `javascript-testing-expert`, `playwright-best-practices`, `threejs-performance`).
- codebase-memory MCP first for structure, `rg` for literals; include that and the "Reviewer and subagent brief" in subagent prompts.
- By-hand acceptance reruns go into the plan SUMMARY.

## Summary

Five of the six open questions of the milestone research are now measured, most of them exactly. The homing law is fully determined: a replay of `missileTrackPrimaryTarget` with the ordinary stick, attitude and thrust steps reproduces every recorded homing frame to 0.0002 m and 0.000001 rad. The blast formula matches all 30 victims compared, provided it uses the missile's position at the **start** of the frame. A salvo of four at one target gave exactly one detonation in 6 of 6 trials.

Three findings change the plan or the written requirements. First, a missile that loses its target while homing **does** blast in Oolite (4 of 4), against ROADMAP criterion 1 and AI-06. Second, contact duds are real at close range: the missile's AI wakes 0 to 1 s after launch, so a target closer than about 600 m can be rammed before the fuse works (5 of 24 NPC shots with the missile starting 266 m and 416 m from the target's hull, 9 of 19 player shots at about 367 m). Third, the player's own blast touching the player's own ship makes the player an offender when a police ship or the main station is near, even if the only other victim is an outlaw.

The code is well prepared. The two new pieces are the tracker with its AI tree and a blast record with two identities. The rest is opening about 20 `kind` gates, each with a full-world test, then the render side, which should cost about 2 to 6 draw calls against a margin of 38.

**Primary recommendation:** port the tracker and the missile tree first against the recorded flights, then build the blast as one new `"blast"` damage kind inside `applyLedger` (missile = `source`, launcher = new `responsible` field), computed from the missile's pose before its move. Plan 12 plans in 6 waves and do not split the phase.

### Corrections to earlier documents

| # | Document says | Measured or read | Action |
|---|---|---|---|
| 1 | ROADMAP Phase 35 criterion 1 and AI-06: no blast when the target is gone | A target removed or destroyed while the missile homes gives a full blast, 4 of 4. `rangeToPrimaryTarget` returns 0 for no target, 0 < 25, so `shipAchievedDesiredRange` is posted before the target loss is noticed [MEASURED: m2 gone0-3] [SOURCE: SE:3817-3825, 9718-9733] | Amend the wording (owner question 1). No blast only when the target is beyond 32,000 m, or is lost before homing starts |
| 2 | Milestone research and my own first reading: contact duds are practically nil | 5 of 36 NPC shots (4 of 12, 1 of 12 and 0 of 12 with the launcher's centre 320, 470 and 620 m from the target's; hull gap from the missile's start 266, 416 and 566 m) and 9 of 19 player shots (centre 422 m, missile's gap about 367 m) were duds [MEASURED: m2] | Port the 0 to 1 s first wake; it is Oolite's behaviour |
| 3 | `34-PHASE35-TABLES.md`, gap: value of `missile_color` | `{0.0, 1.0, 1.0, 1.0}`, cyan [SOURCE: SE:5584] | New HUD constant |
| 4 | Tables, gap: does a missile throw wreckage | Yes: 62 pieces from 102 ends near the player, about 0.61 per end, whatever the end. Never alloys [MEASURED: m1, m2] | The missile's branch of `killShip` calls the ordinary debris path |
| 5 | Tables, gap: laser against detonation in one frame | Order is by distance to the player, so there is no fixed order [SOURCE: `Universe.m:6421-6620`] | Fix our own order, one FIDELITY row |
| 6 | Tables: the owner filter "applies as for a laser" | Not enough. In Oolite an independent ship is its own owner, so an NPC launcher in its own blast has no hunter. Our `owner` is `NO_ENTITY` there, so the test misses it. The player has **no** filter at all | Self-hit rule for NPC victims, none for the player |
| 7 | Tables: the explosion type "was not traced" | Three old-style bursts (`oolite-builtin-slowcloud`, `-fastspark`, `-flash`) at every end, plus one `oolite-default-ship-explosion` cloud of size 97.5 (3 x blast radius) at a detonation [SOURCE: SE:7651-7658, 7962-7982] | None of the three builtins is compiled in `explosions.json`; see "Render side" |

The site table itself still holds: the two searches give 99 and 21 lines at HEAD, as recorded. Lines moved only in `sanitize.ts` (121 to 122, 1158 to 1164) and `snapshot.ts` (2473 to 2475). The third search (15 lines) was not rerun.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Homing, AI tree, fuse, ends | Simulation (`src/sim/npc`, `src/sim/ai/priority`) | none | Deterministic state; hashed |
| Launch request and spawn | Simulation (`src/sim/world`) | none | One drain point; store limit decides |
| Blast, credit, offence, anger | Simulation (`src/sim/combat`, `src/sim/world/offence.ts`) | none | One ledger, one kill path |
| Missile facts | Content (`src/content/ships-missiles.ts`) | App session passes them in `NpcStepFacts` | Simulation must not load assets |
| Hull, blip, explosion | Render and HUD (`src/render`, `src/app/hud-model.ts`) | App router | Read events and views, write nothing back |
| Prefetch while docked | App session | CDN / static models | D-14 |
| Test launch | App probe, behind a build-time define | none | Must fold out of the production bundle |

## Standard Stack

No new library. The phase uses what is installed: TypeScript, Three.js, Vite, Vitest with fast-check, Playwright.

**Installation:** none.

## Package Legitimacy Audit

No external package is installed in this phase.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Life of a missile in Oolite

| Step | What happens | Evidence |
|---|---|---|
| Refusals | before `missile_launch_time`, empty load, no target or `CLASS_NO_DRAW`, cloaked target, target beyond scanner range, jamming | [SOURCE: SE:10563-10691] |
| Launch | orientation of the launcher; speed 150; drift = forward x (launcher speed + 250); owner = launcher; `distanceTravelled` 0; no group. Then `shipFiredMissile` to the launcher, `setPrimaryAggressor` and `shipAttackedWithMissile(missile, launcher)` to the target | [SOURCE: same]; velocity 400 at rest and 600 at launcher speed 200 [MEASURED: m1] |
| Start point | `missile_launch_position`, or by default 4 m below and 1 m ahead of the bounding box. While the point lies inside the box grown by the missile's radius, it is pushed out along its own direction by one missile radius at a time. For the Cobra Mk III `(0, -15.5, -24.5)` becomes `(0, -26.73, -42.25)`: the missile starts 42 m **behind** the launcher's centre and flies under it, inside its 0.25 s fuse for part of the way | [SOURCE: SE:10534-10556, 10627-10630] [MEASURED: m2, every `LAUNCH` line] |
| Accuracy | `rand * 10 - 5` clamped to 0..10: half the missiles get 0, the rest 0 to 5 | [SOURCE: SE:662-676] |
| First 0.2 s | the drift is braked at 1250 m/s2; speed climbs from 150 to 750 in 0.48 s; drift does not count as distance travelled | [MEASURED: m1] |
| First 0.25 s | `canCollide` is NO: cannot hit, be shot, or be locked | [SOURCE: SE:1858-1876] |
| 0 to 1 s | flies straight: the priority AI first wakes after `Math.random()` s. No homing and **no range check** until then | [SOURCE: pAI:567-580]; first steering between 0.01 and 1.07 s over 39 flights [MEASURED: m1] |
| Target behind (cos < -0.8) at launch | 2 s of launch evasion toward the point 1 unit "up", then homing | [SOURCE: mAI:41-67]; 1.99 s [MEASURED: m1 behind0] |
| Homing | `missileTrackPrimaryTarget`: roll and pitch only, no yaw; speed = 750 x max(cos to target, 0) | [SOURCE: SE:9356-9466] |

Ends:

| End | Blast? | Evidence |
|---|---|---|
| Hull gap below 25 m while homing | **Yes** | gaps 21.96 to 25.00 m at the blast; negative gaps, -6 to -80 m, when the AI wakes inside the target's bounding sphere [MEASURED: m1, m2] |
| Target removed or destroyed while homing | **Yes** | 4 of 4 [MEASURED: m2] |
| Target docked, in a hold or entering witchspace while homing | **Yes** | same code path [SOURCE: SE:8638-8656, 8718-8733]; not run |
| Target beyond 32,000 m (1.25 x scanner range) | No | [SOURCE: SE:8696-8716, 9043-9047]; not run |
| No target at a think (lost before homing) | No | [SOURCE: mAI:69-83, pAI:3787] |
| 30,000 m spent | No, at the next think, at most 5 s later | ended at 30,029.8 m [MEASURED: m1 fuel] |
| Contact with a hull before the trigger | No; about 5.9 scrape damage; the missile's killer is the body it hit | [MEASURED: m1 block, own2; m2] |
| Planet or sun | No | [SOURCE: SE:11004-11156]; not run |
| Shot down, or killed by another blast | No | [MEASURED: m1 salvo] |
| E.C.M. pulse, standard | No; dies at the first pulse that reaches it, 40 of 40 | [MEASURED: m2] |
| E.C.M. pulse, hardened | 90 % unaffected, 5 % blast, 5 % no blast, per pulse. Measured 89 ends in 831 missile-pulses (10.7 %), 50 of them blasts (56 %) | [SOURCE: mAI:86-104] [MEASURED: m2] |

### The tracking oracle

Ported as arithmetic and replayed at the recorded frame steps (`tool/replay2.py`):

| Test | Result |
|---|---|
| One step from each recorded state | 38 flights: at most 0.00016 m and 0.000001 rad on every homing frame, when the update order of missile and target is taken as Oolite had it. The only frames that do not fit are the 2 s of launch evasion in `behind0`, which is ordinary steering, not this tracker |
| Free run at the recorded steps, target ahead or abeam | at most 0.0024 m over a whole flight |
| Free run, `stern5` | 0.21 m: on 8 frames the target was updated before the missile, on all others after it |
| Free run, `behind0`, after the evasion | 39.6 m: from a target dead astern the turn amplifies the last printed digit. One-step error stays at 0.0001 m |
| Free run at a fixed 120 Hz against Oolite's own 150 to 250 Hz | path at most 11 m apart, 5 m at the end (`cross0`, `side0`); the 60 Hz path differs by up to 25 m |

**Tolerance to fix before the port:** one step 0.001 m and 0.00001 rad on every recorded homing frame; free run 0.01 m on flights with a constant update order. Do not write a free-run tolerance for the stern case.

Facts the port needs:

- The rotation applies pitch before roll, as `applyAttitude` already does [VERIFIED: src/sim/npc/flight.ts:103-112]. The other order gave errors of roll x pitch x dt2.
- The lead term uses the target's total **velocity vector** (`[target velocity]`), only when accuracy > 0 and both noses point the same way [SOURCE: SE:9380-9395]. `BodyView` has `speed` and `totalSpeed` but no vector [VERIFIED: src/sim/world/view.ts:35-76]. Add an optional view field or compute it with `shipVelocity` / `playerVelocity` from `src/sim/world/drift.ts`.
- Missile speed in the lead term is `magnitude(velocity)`, drift included [SOURCE: Entity.m `speed`].
- The target's position is the true one, not `calculateTargetPosition` (the reaction-time point).
- `pitching_over` never survives a call: it is reset to `stick_pitch != 0.0` right after the stick is zeroed.

### The blast

`dealEnergyDamage(180, 32.5, 0.1)` [SOURCE: SE:7599-7658]:

```text
reach    = 32.5 * sqrt(180) = 436 m from the missile to the victim's hull
d        = (centre distance - victim's collision radius) / 32.5      (missile radius NOT subtracted)
closing  = min(1000, cos(missile velocity, direction to victim) * |missile velocity - victim velocity|)
damage   = 180 + 0.1 * closing, divided by d*d when d > 1; nothing when <= 0
```

- 30 victims in 18 detonations match to 3 decimals or better [MEASURED: m1]. In 29 the victim's pose before its own move fits. In one (`stern5`, target at 200 m/s) the pose after its move fits: 172.53 measured, against 183.58 with the pose before. So the update order of one 4 ms frame moved the damage by 6 %.
- **The blast position matters for the target itself.** The trigger gap of 25 m excludes both radii, while the formula subtracts only the victim's. At the trigger d is about 35.5 / 32.5 = 1.09, so the target normally takes 190 to 248, not the full 255. One tick of travel (6.25 m) would raise this by up to about 19 %. This replaces the earlier belief that the position is irrelevant.
- A target at rest dead ahead takes 247; a Cobra (256) survives one clean hit at full energy.
- The launcher in its own blast lost 5.4 energy at about 143 m, and received no `shipBeingAttacked` [MEASURED: m1 own0-1].
- Other missiles have 5 energy, so any missile within about 195 m of a detonation dies.

### Identities

| Consumer | Identity | Evidence |
|---|---|---|
| Struck shield, `shipBeingAttacked` on the player | missile | [SOURCE: PE:5599-5640] [MEASURED: m2 `player by=MP`] |
| Kill, bounty, anger, offence, NPC `shipBeingAttacked` | launcher | [MEASURED: m1, m2] |
| Launcher already gone | the missile itself is responsible; no bounty is paid | [MEASURED: m1 orphan0-1 `by=M0`] |
| Offence | launcher marked: NPC launcher bounty 0 to 7, police then target it (1 of 1 blast); a dud marks nobody (0 of 2) | [MEASURED: m2 npcpol] |

The player's own blast:

| Scene (player about 420 m from the target) | Blasts | Player's bounty after |
|---|---|---|
| Clean target and bystander, no witness | 3 | 0 |
| Clean target and bystander, police at 4.2 km | 1 | 7 |
| Outlaw target only, police | 1 | **7** |
| Outlaw target and clean bystander, police | 3 | 7 |
| Clean target inside the station's aegis, no police | 2 | 7 |

The third row is the surprise. The player is a clean ship hit by an attacker, and `broadcastHitByLaserFrom:` runs for the player without an owner filter [SOURCE: PE:5641-5644]. In every witnessed case the mark came from the player's own hit first. Launching alone marks nobody (all duds: 0). Forgiveness (`ignorePlayerFriendlyFire`) was not seen; it exists in our AI and is "always false" for the main station.

### Blast position and order: recommendation

1. **Position:** the missile's pose and velocity **before** its move of this tick, as in Oolite. The event is posted at the check, but it is drained after every ship has moved, so the pose must be kept. Keep a per-tick, unhashed record of each missile's start pose, written by the steer loop and dropped at the end of the tick.
2. **Victims:** their poses when the ledger runs. A victim updated later than the missile has moved up to 3 m further than in Oolite, which can change its damage by several per cent (6 % measured over 0.8 m). Oolite has the same uncertainty, because its order depends on the player's position. One FIDELITY row covers this and the next point.
3. **Order in our tick:** laser records, then blasts in ascending missile id, then collisions. A missile shot down in the same tick does not detonate.
4. **Salvo:** apply blasts one after another inside `applyLedger`. Before the first record of a missile's blast, skip the whole blast if that missile is already in the `lethal` map. This gives "destroyed by an earlier blast does not detonate" without a second mechanism.

## Architecture Patterns

### System Architecture Diagram

```text
 test hook (define-gated)          [Phase 36 player]   [Phase 38 NPC]
        \                               |               /
         v                              v              v
      launch request queue  (transient, must be empty in a snapshot)
                         |
                         v
   stepWorld: ONE launch drain --- store full / refused --> missile stays in the load
                         |
                         +--> spawnMissile (kind "missile", owner, target, accuracy, drift)
                         +--> shipFiredMissile -> launcher, shipAttackedWithMissile -> target
                         v
   next tick: steer loop
      keep start pose --> range check --< 25 m or no target--> shipAchievedDesiredRange
                         |                                            |
                         v                                            v
                 missileTrackPrimaryTarget                    AI drain: missile tree
                 sticks, attitude, thrust, drift              detonate | explode | E.C.M. answer
                                                                      |
                                                         detonation request (transient)
                                                                      v
   resolveShots: laser records -> blast records (by missile id) -> collisions -> applyLedger
                                                                      |
                 +-------------------+------------------+-------------+-----------+
                 v                   v                  v                         v
          player shields      reactions, offence   lethal -> killShip       missileDetonated
          (missile side)      (launcher)           credit (launcher)        event -> render
```

### Where each piece goes

| Piece | Place | Note |
|---|---|---|
| Missile facts | `NpcStepFacts`, `statsFor`, `massFor` | flight stats, mass, warhead, debris hull; without a row default stats apply |
| Tracker | new `src/sim/npc/missile-track.ts`, called from `trackPrimaryTarget` right after `canStillTrackPrimaryTarget` | same place as Oolite (SE:9049-9055) |
| Tree | `src/sim/ai/priority/` with `MISSILE_TREE_ID` | six priorities; add to `TREE_IDS` and `ODOMETER_TREES` |
| AI factory | `createMissileAi(dueTick)` beside `createShuttleAi` | `createPriorityAi` writes `fire: true`; harmless without a weapon, but leave it out |
| Launch | new `src/sim/world/missile-launch.ts` | reads `missileLaunchPosition` and pushes it out of the grown bounding box (see "Start point"); sets its own `nav.destination` |
| Fuse | `canCollide(entity, tick)` | 30 ticks from `spawnTick`; six callers |
| Blast | new `src/sim/combat/blast.ts` | pure: poses in, records out, victims ordered by distance to the player then id, as `collide.ts` does |
| Ledger | `DamageKind` gains `"blast"`; `HitRecord` gains `responsible` | the four `kind === "laser"` tests (hit heat, `react`, `HitReaction.kind`, `byOwner`) admit it |
| Reactions | `postCombatReactions` | blast reactions stay **outside** the near-miss merge, which assumes ascending aggressor ids |
| Kill | `killShip`, the branch for non-ships | posts its event, throws wreckage through `releaseDebris`, gives the momentum push |
| Snapshot | `queue-not-empty` refusal | the launch and detonation queues must be refused when not empty and be empty after a restore |

### `kind` gates to open

From the tables, rechecked: `combat/step.ts:890`, `collide.ts:521/525/724`, `ident.ts:110`, `ledger.ts:390/475/544/548`, `heat.ts:594`, `drift.ts:230`, `debris.ts:1163`, `contacts.ts:71`, `departure.ts:708/1272`, `retire.ts:53`. Own branch: `entity.ts:438`, `kill.ts:204`, `app/hud-model.ts:193`. `ledger.ts:390` even carries the note "a later kind that can touch a body (a missile) must be added here too" [VERIFIED: src/sim/combat/ledger.ts:387-390]. `avoid.ts:76` already returns for `CLASS_MISSILE`.

### Special cases

- **AI faulted:** a missile without a working AI would coast forever. Remove it on the next tick as an end without a blast.
- **Store full:** `spawnEntity` answers `storeFull`; the drain then posts no events and the load keeps its missile.
- **Launcher gone:** `creditedKiller` and `isAttacker` already answer "nobody" for a missing id [VERIFIED: src/sim/world/offence.ts:161-165]. Oolite makes the missile responsible. Corrected in review round 1 (R1-6): the missile is still alive while the reactions run, so `isAttacker` accepts it, police and the station do hear the offence, and a clean victim can be marked by the role swap; no launcher is credited or marked. The table in 35-10-PLAN.md is the reference.
- **World boundaries:** jump, docking, ejection, death and new game discard the world, so a missile in flight ends with it (pitfall 12). Assert it once per boundary.
- **Restored ids:** `targetId` and `ownerId` are not checked against `nextId`. Recommend adding the check for kind `"missile"` only, as `ecmBlastOwner` has it.
- **`nav.destination`** defaults to the spawn point in our code. The missile reads a destination only during launch evasion, and the tree sets it first. A test asserts it (todo `new-ship-destination-default`).

### Test-only launch

The `?test=1` hook object itself is present in the production bundle. Copy the existing seam instead of adding a plain hook member: a build-time define that is `"false"` in `vite.config.ts` and `"true"` in the browser-test and Vitest configs (precedent `__WEGOLITE_FLIGHT_START__`, `vite.e2e.config.ts:28`), a guard like `tests/guards/flight-start-seam.test.ts`, and two checks in `tests/e2e-prod/production-smoke.spec.ts`: no built file contains the marker string, and with `/?test=1` the member is absent.

### Render side

- **Hull:** one mesh and one material each, 190 and 358 triangles [VERIFIED: public/models GLB headers]. `trafficModelGlb` in `app/npc-models.ts` looks only in the ship and debris lists and must also find missiles. Each key adds one instanced set, so about 2 calls.
- **Prefetch while docked:** the first importer of `ships-missiles.ts` must also update the importer list in `tests/content/ships-missiles.test.ts` and the chunk pattern in `tests/e2e/budget.spec.ts`.
- **Blip:** new contact kind and a cyan constant `#00ffff`; `scannerContactColor` has no default, so the type checker finds the site.
- **Explosion:** the pool holds 16. Oolite draws, at a detonation, one default cloud of size 97.5 plus three old bursts we do not compile. Recommend the existing default ship cloud with flash for every missile end, sized 97.5 for a detonation and by hull radius otherwise, with a FIDELITY row (owner question 3). The precedent is the escape capsule, which draws an owner-chosen effect for the same three builtins.
  - Superseded by D-06, D-06a and D-07; see "Top-up after the owner's decisions (2026-12-24)".
- **Measuring:** read `renderer.info.render.calls` after `render()`. It does not show overdraw, so several large transparent clouds at once also need a look at frame time.
- **Draw calls:** measured maximum 42 of 80. Expected 44 to 48 with both missiles and their explosions [ASSUMED until measured on the remote].

### Anti-Patterns to Avoid
- **Making the missile a `"ship"`:** it would enter population counts, rosters, police logic and the frozen runs.
- **One identity in the blast record:** either the shield side or the bounty becomes wrong.
- **Computing all blasts, then all deaths:** a salvo would deal its damage four times.
- **Suppressing the first-second blindness as a bug:** it is Oolite's behaviour and decides close-range duds.
- **Comparing a stern-launch free run with a tolerance:** it is chaotic and will fail for no reason.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Sticks, attitude, thrust, odometer | a missile integrator | `applySticks`, `applyAttitude`, `applyThrust`, `moveForward` | proven against Oolite; the replay used the same steps |
| Drift after launch | a launch curve | `stepShipDrift` (5 x thrust = 1250 m/s2) | exactly Oolite's brake |
| Timers and think order | tick counters | the priority engine | first wake and 5 s reconsider come for free |
| Wreckage | a missile debris routine | `releaseDebris` with a hull row | same draws, same limits |
| Credit and offence | a second path | `creditedKiller`, `settleKill`, `offence.ts` | success criterion 3 |
| Victim order | a new sort | the distance order of `collide.ts` | matches `entitiesWithinRange` |

**Key insight:** almost every rule already exists. The risk is in the gates and identities, not in the mathematics.

## Common Pitfalls

### Pitfall 1: the blast uses the pose after the move
**What goes wrong:** the target takes up to 19 % too much damage.
**Why it happens:** the AI event is drained after the steer loop.
**How to avoid:** keep the start pose; test that a target at rest dead ahead takes 247.0 at the recorded geometry.
**Warning signs:** direct hits always deal 255.

### Pitfall 2: a silent target loss
**What goes wrong:** someone "fixes" the range 0 of a missing target, and the measured blast disappears.
**How to avoid:** a full-world test that removes the target and expects the bystander at 150 m to lose about 22 energy.

### Pitfall 3: the self-hit of the launcher
**What goes wrong:** an NPC launcher attacks itself, calls for help or becomes an offender.
**Why it happens:** the owner filter compares owners, and our independent ships have none.
**How to avoid:** `victim === responsible` means no reaction, offence or `byOwner` credit for an NPC. The player's case follows the owner's answer.

### Pitfall 4: hidden per-tick state
**What goes wrong:** a snapshot taken between the request and the ledger loses a detonation.
**How to avoid:** queues are empty at every commit; `snapshotWorld` refuses otherwise; test a restore on every tick of a short flight.

### Pitfall 5: guards amended too widely
**What goes wrong:** a tripwire case is deleted instead of narrowed.
**How to avoid:** narrow by name, in the commit that adds the producer (list below).

### Pitfall 6: the frozen runs move
**What goes wrong:** a changed draw order or a new default touches ordinary play.
**How to avoid:** no missile in the world means no new draw, no new hashed text. Run the 20-seed run once after the ledger plan, not only at the end.

## Code Examples

The tracker, as replayed against Oolite. Oolite's frame is left-handed; ours has z negated, which the existing local-axis constants already handle.

```typescript
// Source: ShipEntity.m:9356-9466, confirmed by run m1
if (missileSpeed > 0.01 && accuracy > 0 && dot(targetForward, forward) > 0) {
  const lead = (length(rel) / missileSpeed) * (accuracy / 10);
  rel = add(rel, scale(targetVelocity, lead));
}
rel = isZero(rel) ? ZERO_GUARD : normalize(rel);
const dRight = dot(rel, right), dUp = dot(rel, up), dForward = dot(rel, forward);

let stickRoll = 0;
let stickPitch = 0;
let over = false;
if (dForward < -0.01 * (85 + accuracy)) {
  over = true;
  stickPitch = dUp >= 0 ? -maxPitch : maxPitch;
}
if (over) over = dForward < 0.5;
else {
  stickPitch = -maxPitch * dUp;
  stickRoll = -maxRoll * dRight;
}
// flightRoll and flightPitch each move toward 0 by 0.5 * dt, then applySticks
return Math.max(dForward, 0);
```

## Guards, tripwires and frozen runs

| Touched | Change |
|---|---|
| `v26-seams-tripwire` rules (a), (b), (c), (d), (h, `ecmproof` half), (k), (l, partly) | narrowed with their producers |
| `npc-missiles-tripwire` case (e) | allows the missile tree's own calls by name; (b), (f), (g) stay |
| `priority-ai-unspawned`, `ai-reachability`, `odometer-readers`, `ship-hit-consumers`, `kill-credit-consumers`, `test-spawn-import`, `departure-path`, `entity-id-scope` | likely one new allowed entry each |
| `ships-missiles.test.ts`, `budget.spec.ts`, `container-contract.test.ts` | importer list, chunk names, new define |

| Must not move | |
|---|---|
| All goldens, twin hashes, flight pins | no missile exists in them, so a move is a defect. D-01 is not needed |
| 20-seed, collisions, traffic runs | unmoved |
| Companion ejection run | misses `placedDocked` only; hashes `869269d6` (Dizaoner), `68b4c193` (Lave) |
| `frozen-harness` pins | the D-03 edits can wait for Phase 38, before its first run |

## Todo triage

**Must include**

| Todo | Reason |
|---|---|
| `2026-11-26-npc-variant-family-instancing` | Trigger fires (new render keys): re-measure, reword the trigger and its old budget of 50 |
| `2026-12-22-new-ship-destination-default` | Check only: assert that the missile sets its own destination |
| `2026-11-25-missiles-and-ecm` | This phase is part of it; closes in Phase 38 |
| `2026-11-16-phase-14-review-followups` | Standing: by-hand reruns recorded in the SUMMARY |
| `2026-11-16-ci-e2e-timeout-margins` | Standing: the new browser spec follows the 60 % rule |

**Worth including:** none. Nothing else is both cheap and in changed code.

**Can wait**

| Todo | Reason |
|---|---|
| `2026-12-07-target-lost-on-destroyed-or-vanished-lock` | Phase 36 |
| `2026-12-17-lt-bar-colours` | Phase 36 |
| `2026-12-22-companion-run-docked-floor` | Phase 38, before the switch-on |
| `2026-12-01-ship-exhaust-plumes` | Phase 41 |
| `2026-12-16-comms-from-a-ship-that-dies-this-tick` | Only with a change to the comms arm |
| `2026-12-16-repop-soak-contact-class` | When that soak is next run (Phase 38) |
| `2026-12-19-explosion-designs-for-later` | Only if the owner asks; see question 3 |
| `2026-12-19-player-explosion-burst-model` | Owner-approved look today |
| `2026-12-23-quirium-cascade-mine` | After v2.6 |
| `2026-12-23-integrated-targeting-system` | Deferred (S6) |
| `2026-12-23-energy-unit-and-shield-boosters` | Deferred (S1) |
| `2026-11-17-ui-flight-hud-differences-from-oolite` | Own HUD task |
| `2026-12-19-population-shuttles-shuttle-tree` | Shuttles out of scope |
| `2026-12-21-cargo-pod-owner-during-and-after-a-tow` | With the next scooping change |
| `2026-12-05-side-laser-aim-term` | No side weapon |
| `2026-12-06-npc-player-alert-read-point` | Phase 36 touches the alert, not this phase |
| `2026-12-04-asteroids-mining-and-rock-hermits` | Other feature |
| `2026-11-26-npc-atlas-texture-memory` | Two small textures; no trigger |
| `2026-12-13-heat-and-damage-sparks` | Other effect |
| `2026-12-19-oolite-bloom` | Other effect |
| `2026-12-01-hyperspace-break-pattern-and-jump-rings` | Other effect |
| `2026-12-12-repopulation-robustness-followups` | Repopulation code unchanged |
| `2026-12-13-phase-26.1-review-followups` | Unrelated files |
| `2026-12-13-world-13-faithful-station-queue` | Deferred again |
| `2026-12-05-station-queue-congestion-deaths` | With WORLD-13 |
| `2026-12-21-stand-in-dock-approach-from-behind` | With shuttles |
| `2026-12-22-capsule-landing-time-differs-from-oolite` | Capsules unchanged |
| `2026-12-09-station-salvager-with-scavengers` | Other feature |
| `2026-12-10-flown-docking-computer` | Other feature |
| `2026-12-11-repop-comparison-courier-destinations` | Traffic behaviour |
| `2026-12-11-repop-comparison-smuggler-behaviour` | Traffic behaviour |
| `2026-12-11-repop-comparison-station-freighter-draws` | Traffic behaviour |
| `2026-12-11-repop-comparison-teanrebi-pirates` | Traffic behaviour; look again after Phase 38 |
| `2026-12-16-paused-frame-draws-the-previous-tick` | Frame loop unchanged |
| `2026-12-16-steps-after-failed-arrival` | Hyperspace unchanged |
| `2026-12-02-speed-up-the-unit-suite-long-pole` | Tooling |
| `2026-11-27-lint-type-assertions-and-source-text-tests` | Tooling |
| `2026-12-24-minimatch-11-0-10` | Dependency update |
| `2026-12-13-move-to-typescript-7` | Tooling |
| `2026-11-25-move-to-node-26-lts` | Tooling |
| `2026-11-25-osv-scanner-with-container-releases` | Tooling |
| `2026-11-21-planet-noise-polar-cap-one-off-ci-failure` | Watch only |
| `2026-12-01-scene-colour-capture-placement` | Test data, unrelated |
| `2026-11-17-phase-16-review-info-items` | No action due |
| `2026-11-20-divergence-e126-compass-cycle` | Compass |
| `2026-11-20-divergence-e138-player-drift-edges` | Player drift unchanged |
| `2026-11-21-damaged-equipment-in-use` | Equipment, Phase 37 may trip it |
| `2026-11-21-hull-wear-renovation-and-fuel-price` | Economy |
| `2026-11-22-home-screen-damaged-equipment-and-repair` | UI |
| `2026-11-18-outfitting-bargain-tech-days` | Economy |
| `2026-11-11-cargo-purchase-cost-basis-tracking` | UI |
| `2026-11-11-terminal-color-palette-setting` | UI |
| `2026-11-24-credits-glyph-legibility` | UI |
| `2026-11-27-hud-message-texts-and-localisation` | UI |
| `2026-12-01-comm-log-window` | UI |
| `2026-12-04-system-threat-level-on-data-screen` | UI |
| `2026-12-08-market-row-without-stock-is-not-selectable` | UI |
| `2026-11-29-entity-shadows` | Render, unrelated |
| `2026-11-30-title-screen-ship-visible` | Render, unrelated |
| `2026-12-01-hdr-canvas-backbuffer` | Render, unrelated |
| `2026-12-01-oolite-sky-star-sprites` | Render, unrelated |
| `2026-12-01-planet-sunlit-relief-normal-map` | Render, unrelated |
| `2026-12-09-light-mask-oolite-particle-blur` | Render, unrelated |
| `2026-12-13-atmosphere-sky-tint-and-fog` | Render, unrelated |
| `2026-12-18-low-altitude-speed-cue` | Render, unrelated |

## Plan estimate

| Wave | Plan | Content |
|---|---|---|
| 1 | 01 | Commit the recorded flights and blasts as number fixtures with tolerances; correct ROADMAP and AI-06 after the owner's answer; run the remaining probes |
| 1 | 02 | Missile facts into `NpcStepFacts`, `createMissileAi`, `spawnMissile`, the launch queue and its one drain, refusals |
| 2 | 03 | Tracker with the recorded-flight oracle |
| 2 | 04 | Missile tree: six priorities, evasion, E.C.M. answer, AI fault; launch events |
| 3 | 05 | Blast records, two identities, ledger, salvo order; first launch-to-blast slice. **Early 20-seed run** |
| 4 | 06 | Consumers: shield side, cause of death, credit, offence, anger, station, orphan, self-hit |
| 4 | 07 | Kind gates, fuse, kill branch with wreckage, contact, planet and sun |
| 5 | 08 | Determinism: 30/60/144 Hz, snapshot on every tick of a flight, full store, restored ids, world boundaries |
| 5 | 09 | Hull, prefetch while docked, blip |
| 5 | 10 | Test launch behind the define, guard, production smoke |
| 6 | 11 | Explosion events, browser spec, anarchy with missiles measured on the remote, todo reworded |
| 6 | 12 | Gate: acceptance reruns, `verify-full`, `test:oolite-src`, FIDELITY rows from E-463 on |

Plans 06 and 07 share `ledger.ts` and `step.ts`, so run them one after the other. The only clean split is after plan 08 (simulation, then what is seen); it is not recommended, because plan 10 is what lets the browser show plans 05 to 07.

## Remaining probes for plan 01

| Probe | Setup | Logged | Decides |
|---|---|---|---|
| Launch rate and volley | NPC with 2 to 4 missiles, hurt to 75, 50, 25 % | launch times, shots per volley | Phase 38 launch rule, thresholds |
| Lock loss | player locks a ship; it is destroyed, removed, docks, jumps, leaves 25.6 km | console messages, target | QUAL-17 in Phase 36 |
| Target docks or jumps while homed on | station launch corridor, bystander at 150 m | blast or not | confirms the source reading of correction 1 |
| Target beyond 32,000 m | fast target, bystander | blast or not | same |
| Planet and sun contact | missile fired at a ship behind the planet's limb | end type | criterion 1, last end |
| Friendly fire | player with a hunter role, police near, clean bystander | bounty | whether forgiveness ever applies |

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Probe runs at about 6 frames per second | 640x480 with `-detailLevel 0`: about 155 fps in flight | this research | frame-exact oracles are possible for every later flight question |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Two missile keys and their explosions add 2 to 6 draw calls | Render side | Low: the margin is 38; measured in plan 11 |
| A2 | Docking or jumping of the target gives the same blast as its removal | Ends | Low: same code path; probe listed |
| A3 | The guards named as "likely" need one entry each | Guards | Low: the guards fail loudly |
| A4 | 12 plans | Plan estimate | Medium: plan 06 may need two |

## Open Questions (RESOLVED)

### For the owner

1. **A missile whose target disappears: should it explode with full force?**
   - Facts: in Oolite it does, 4 of 4, and ships next to it are hurt. Our written requirement says the opposite; it was a misreading.
   - Recommendation: follow Oolite and correct the two sentences.
   - Answered: D-01; see "Top-up after the owner's decisions (2026-12-24)".
2. **Your own blast touches your own ship: does that make you a criminal?**
   - Facts: in Oolite yes, if police or the station are near, even when you fired at an outlaw and hit nobody else. It takes a target closer than about 450 m. It looks like an oversight: for computer pilots the same case is excluded.
   - Recommendation: diverge. Hitting only yourself is no offence; hitting any other clean ship stays one. One FIDELITY row.
   - Answered: D-04; see "Top-up after the owner's decisions (2026-12-24)".
3. **How should a missile's explosion look?**
   - Facts: Oolite mixes one modern cloud with three old-style effects that we do not have. For the escape capsule you chose your own effect.
   - Recommendation: reuse the ship explosion, larger for a detonation and small for a missile that just breaks up.
   - Answered: D-06, recommendation not taken; see "Top-up after the owner's decisions (2026-12-24)".

For information, no answer needed: a missile fired at something closer than about 600 m sometimes hits without exploding, because its guidance wakes up to a second after launch. This is Oolite's behaviour and we keep it.

### For the reviewers

1. **Cause of death:** `playerDeathCause` names the culprit by the spec key of `source`, which would be `missile` ("Missile", "ECM Hardened Missile"). The router must look in the missile catalogue too. What Oolite's own screen prints was not checked. **Resolved by D-09:** no missile type is shown, so there is no catalogue lookup.
2. **Wreckage rate:** 0.61 pieces per end was measured against 0.74 from the source, about 1.7 standard errors. Read as consistent, not proven. **Resolved:** the source rule is ported; plan 07 checks the rate within a band of 0.5 to 0.9.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Remote test machine with headless Oolite | probes, `verify-full`, draw calls | yes | image `wegolite-oolite-reference:1.93.1-255` | none |
| Docker on the dev host | targeted tests, lint, typecheck | assumed; not used in this research | not checked | remote |
| Oolite checkout | source reading, `test:oolite-src` | yes | `7437f22` | none |
| Playwright MCP (live browser) | optional visual check | no, connection refused | not known | Playwright specs on the remote |

**Missing dependencies with no fallback:** none.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (unit, property, full-world), Playwright (browser, production smoke) |
| Config file | existing Vitest and Playwright configs |
| Quick run command | `docker compose run --rm test npx vitest run <file>` |
| Full suite command | `docker compose run --rm test` on the remote; `verify-full` at the gate |

### Phase Requirements → Test Map

Every file below is new unless marked.

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AI-06 | homing equals the recorded flights | oracle | `npx vitest run tests/sim/npc/missile-track.oracle.test.ts` | Wave 0 |
| AI-06 | each end, blast or none | full world | `npx vitest run tests/sim/world/missile-ends.test.ts` | Wave 0 |
| AI-06 | first wake 0 to 1 s, evasion, reconsider | unit | `npx vitest run tests/sim/ai/priority/missile-tree.test.ts` | Wave 0 |
| AI-06 | launch drain, refusals, full store | unit | `npx vitest run tests/sim/world/missile-launch.test.ts` | Wave 0 |
| CBT-22 | formula against 30 measured victims | oracle | `npx vitest run tests/sim/combat/blast.oracle.test.ts` | Wave 0 |
| CBT-22 | salvo, self-hit, orphan, each identity | full world | `npx vitest run tests/sim/combat/blast-consumers.test.ts` | Wave 0 |
| CBT-22 | each `kind` gate | full world | `npx vitest run tests/sim/world/missile-gates.test.ts` | Wave 0 |
| CBT-22 | E.C.M. answer, both types | unit | `npx vitest run tests/sim/ai/priority/missile-tree.test.ts` | Wave 0 |
| both | 30/60/144 Hz, restore in flight | property | `npx vitest run tests/sim/world/missile-cadence.test.ts` | Wave 0 |
| both | hull, blip, explosion, calls at most 80 | browser | `npx playwright test tests/e2e/missile.spec.ts`; `anarchy.spec.ts` (exists) | Wave 0 |
| both | test launch absent in production | smoke | `npm run test:e2e:prod` (exists) | extend |

### Sampling Rate
- **Per task commit:** the touched test files, `lint`, `typecheck`
- **Per wave merge:** the full Vitest suite on the remote
- **Phase gate:** `verify-full` on the remote, the acceptance reruns, `npm run test:oolite-src`

### Wave 0 Gaps
- [ ] Number fixtures from the recordings: about 6 flights thinned to every tenth frame **plus** 200 consecutive one-step pairs, and the 30 blast rows. Precedent for committed numbers: `tests/fixtures/oolite-reference/*.json`. The logs themselves stay outside the repository.
- [ ] A helper that spawns a missile in a full world for the player or an NPC.

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | static client, no accounts |
| V3 Session Management | no | none |
| V4 Access Control | yes, narrow | the test launch folds out of the production bundle, shown by guard and smoke |
| V5 Input Validation | yes | snapshot parser and sanitizer: kind, warhead key, ids against `nextId`, finite numbers |
| V6 Cryptography | no | none |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Forged snapshot names a future id as target or owner | Tampering | `nextId` check for missiles |
| Unknown missile key from a snapshot or hook | Tampering | own-key lookup; refuse the spawn |
| Launch flood through the hook | Denial of service | store limit; one drain; define-gated |
| Non-finite pose or zero distance in the blast | Denial of service | skip non-finite records; a zero direction gives closing speed 0 |

## Top-up after the owner's decisions (2026-12-24)

Added after `35-CONTEXT.md`; where this section and older text differ, CONTEXT and this section win. Code was read at `1829fca3`. "CPU twin" means numbers computed in the test container with `src/render/oolite-output.ts`; the solver first reproduced two shipped collapse gains exactly (white 3.49; afterglow 0.424, 0.472, 0.643). Nothing here was seen on a GPU.

### What the decisions supersede in this file

| Place | Now |
|---|---|
| "User Constraints (no CONTEXT.md yet)" | `35-CONTEXT.md` exists and governs |
| Correction 1, "Amend the wording"; plan 01, "correct ROADMAP and AI-06" | D-01, D-02: Oolite is followed, the wording is already corrected. Only the dock and jump probe is left |
| Correction 6 and its pitfall, "The player's case follows the owner's answer"; owner question 2 | D-04: the player hit by the player's own blast is no offence. D-05 for NPC launchers |
| "Render side", bullet "Explosion"; owner question 3 | D-06, D-06a, D-07: "Fireball" in two looks, staying in place. The default ship cloud is not used |
| A1 and "Expected 44 to 48" | One mesh for all bursts; see "Mesh" below. Still to be measured |
| Reviewer question 1 (culprit by spec key, router looks in the missile catalogue) | D-09: no missile type is shown, so no catalogue lookup |
| Todo `2026-12-19-explosion-designs-for-later`, "only if the owner asks" | Fireball is chosen; the todo already records it. "Decompression" stays pending |

### Fireball: mesh, capacity, draw order

**The collapse's mesh cannot take the missile as it is.**

- It holds 144 sprites: `COLLAPSE_MAX_SPRITES = 18`, `COLLAPSE_POOL = 8`, `CAPACITY = COLLAPSE_POOL * COLLAPSE_MAX_SPRITES` [VERIFIED: src/render/bodies/collapse.ts:79, 85, 162]. A detonation is 39 at peak and 40 by construction, a break-up 16.
- A salvo of four detonations needs 4 x 39 = 156 (160 by construction). A salvo at one target usually needs less, one detonation and up to three break-ups, 39 + 3 x 16 = 87, because the first blast destroys the others.
- When full, `sprite()` drops the sprite silently (`count === CAPACITY`, collapse.ts:428), and a full pool replaces the earliest burst (collapse.ts:648-657).
- Its quads are square with a roll; there is no streak axis, no fire shape and no cloud sampler.

**Recommendation: a second mesh of the same kind**, in its own module (for example `src/render/bodies/missile-burst.ts`), created, updated, cleared and disposed by `createExplosionLayer` exactly as the collapse is (explosions.ts:542-546, 790-796, 921, 938).

| | Second mesh (recommended) | Shared mesh |
|---|---|---|
| "The capsule's explosion is not touched" | provable: no diff in `collapse.ts` | shader, capacity and API of the collapse change |
| Draw calls | 1 for all missile bursts; +1 more only while a capsule also collapses | 1 for both |
| Cost | about 100 to 150 duplicated lines | extraction, and the collapse's tests and look re-checked |

- D-08 says "drawn by the sprite mesh the capsule's collapse already uses". A second mesh reads that as "the same kind of mesh": the stated aim, about one call for all missiles together, holds. **The plan must name this reading so the reviewers can object.**
- The largest measured scene is 44 of 80 calls, not 42 [VERIFIED: docs/PERFORMANCE.md:77].
- **Pool:** 8 bursts x 40 = 320 sprites, 64 bytes each, 20,480 bytes uploaded per live frame (the collapse: 9,216). A ninth burst replaces the earliest. Recheck in Phase 38, when NPCs launch.
- **Blending:** additive without depth write is independent of order, so neither draw order nor sharing changes the picture.
- **Depth test, a choice for the reviewers:** the collapse and the mockup use `depthTest: false` (collapse.ts:364-374), so they shine through hulls, the station and planets. The ship clouds keep the test on (explosions.ts:517-525, 578-587). Recommend `depthTest: true, depthWrite: false` for the missile, because it often ends behind a hull. Side effect: puffs are cut where they enter a hull, as ship clouds are today. The collapse's show-through is only an observation; do not change it.

### Fireball: shapes, textures, guards

- **Shapes:** blur, flash and glint exist in the collapse. New: fire (`hash`, `valueNoise`, `heatRamp`, cloud sample) and streak (axis projected on the camera's right and up). The collapse always writes 0 to the fourth component of `iShape` (collapse.ts:449); fire's seed fits there. The mockup's lift, disc, outline, block, ring, rays, cloud and plasma are not needed.
- **Textures:** blur, flash and `oolite-particle-cloud2.png`. All three are vendored, shipped and recorded [VERIFIED: ASSETS.md:107-109, 328-330; NOTICE:73-77; tools/oolite-ingest/convert/textures.ts:443-449]. No new asset work.
- **Loading:** share the layer's URL cache `loadUrl` (explosions.ts:554-563). The collapse loads at its first `add` (collapse.ts:664-669). For the missile that is late: the flash lasts 0.16 s and the core 0.22 s, so the session's first detonation can lose both while the files load. **Recommend loading when the first missile is launched or first drawn**, which is still first use.
- **First draw:** `src/` never precompiles materials, so the new shader compiles on the first burst. Read that frame separately in the measurement.
- **Guards that notice:**
  - `tests/render/explosion-layer.test.ts` pins two meshes before any `add`, three after it (:1051-1070) and "exactly five" with everything live (:1431). Each rises by one if the mesh is created with the layer.
  - `tests/app/dispose.test.ts` and `tests/app/session-order.test.ts` hold doubles of the layer that need the new method.
  - `tests/e2e/budget.spec.ts:541-562` and `traffic.spec.ts` forbid particle textures on a cold start; loading at launch passes.
  - `tests/guards/capsule-explosion-tripwire.test.ts`: `explosionType` is read only by the schemas and the router. The missile must not read it.
  - The first-load ceiling has room (8,933,196 of 9,437,184 bytes); only a few KB of code are added.

### Fireball: colours

**How the collapse did it:** each segment has one gain per channel, solved on the CPU twin so that the segment's peak shows the mockup's display value, with a full channel at 0.95 (collapse.ts:43-58, 141-155). `tests/render/collapse-tone.test.ts` checks each peak within 10 % per channel or 2/255.

**The same procedure works for segments of one colour** (computed, CPU twin):

| Segment | Mockup | Gain |
|---|---|---|
| Detonation flash | 1, 1, 0.94 | 3.496, 3.594, 3.098 |
| Detonation core | 1, 1, 0.90 | 3.441, 3.821, 1.802 |
| Detonation light (heat 0.42, level 0.42) | 0.420, 0.189, 0.041 | 0.634, 0.444, 0.047 |
| Detonation flake, young | 1, 0.80, 0.50 | 2.472, 1.312, 0.305 |
| Detonation flake, cool | 1, 0.92, 0.85 | 3.385, 2.721, 1.288 |
| Break-up puff light (heat 0.5, level 0.8) | 0.800, 0.456, 0.136 | 1.163, 0.615, 0.094 |
| Break-up flake | 0.800, 0.720, 0.624 | 1.244, 0.992, 0.693 |

**It does not work for fire and streaks.** They cool through a range of heats, and one gain fitted at the start is wrong at the end by up to 0.33 (shards), 0.52 (sparks) and 0.21 (scraps) of full scale. Use a second heat table that holds the tone-map input, for the TypeScript and the GLSL `heatRamp` alike:

| Heat | Mockup | Table value | Shown |
|---|---|---|---|
| 0.0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 |
| 0.2 | 0.62, 0.14, 0.03 | 0.5297, 0.0605, 0 | 0.620, 0.140, 0.048 |
| 0.4 | 1, 0.42, 0.08 | 1.6738, 0.1981, 0 | 0.950, 0.420, 0.136 |
| 0.6 | 1, 0.72, 0.26 | 2.1494, 0.7249, 0 | 0.950, 0.720, 0.266 |
| 0.8 | 1, 0.93, 0.62 | 2.9735, 3.0334, 0.0304 | 0.950, 0.930, 0.620 |
| 1.0 | 1, 1, 1 | 3.4899, 3.4899, 3.4902 | 0.950, 0.950, 0.950 |

- **The test needs its own tolerance.** Blue at heat 0.2 and 0.4 cannot reach the mockup: the tone map mixes red into blue, and the input is already 0. The 10 % rule fails there; allow 0.06 absolute on that channel. Between the stops the worst error is 0.12, at heat 0.86.
- **Fades run brighter than in the mockup.** A level multiplies the tone-map input, not the shown value: at heat 0.6 a level of 0.25 shows red 0.64 instead of 0.25. Raising the level to the power 2.2 shows 0.21, and 0.83 for a level of 0.72 (0.72 in the mockup). Recommend that power on the levels of fire and streaks, so the tails do not hang on. The collapse's tests check peaks only, so they are no precedent for tails.
- **Overlap differs.** Two equal puffs show 0.88, 0.71, 0.34 where the mockup clips to 1, 1, 0.37: the fire's centre is redder and less burnt out than on the page.
- The owner approved the page, not the game. **The owner compares both looks with the mockup at UAT**; fades and overlap are what to look at.

### Fireball: small sprites, allocation, seed

- **Pixel floor:** the mockup's `MIN_SPRITE_PIXELS = 2.4` is not available, because `ExplosionLayer.update` gets no projection; the collapse dropped it for the same reason (collapse.ts:24-28). Do not port it. At 1920x1080 the thinnest sprite, a spark 3.4 m wide, falls below 2.4 px beyond about 2,500 m and below 1 px beyond about 6,000 m; the 110 m fire is still about 65 px at 3,000 m (computed from `viewTangents`). Check both looks at 500, 1,500 and 3,000 m. If sparks flicker, the fallback is the uniform `uMinHalfExtentPx` as in `laser-shots.ts`.
- **Allocation:** the mockup creates about 40 objects per burst and stages through `SpriteList.data`. Port it as the collapse does: typed arrays per slot allocated once, indexed loops, values written straight into the instance arrays. Test: the same arrays over 600 updates.
- **Seed:** as in the collapse, FNV-1a over the three `Math.fround` coordinates of the position (collapse.ts:301-314), then mulberry32 in the mockup's draw order. Never an entity id and never a simulation stream. Seed 3501 is one approved instance; every burst will differ, which is intended.
- **Direction:** pass the missile's unit nose vector, not its velocity. The velocity can be near zero in a hard turn, and `basisAlong` of a zero vector is degenerate. Validate it like the position.
- **Length:** a break-up flake lives up to 1.8 s in the mockup's code, although its table says 1.6 s. Free the slot after 1.8 s (detonation 2.3 s).

### Fireball: the event

**Today nothing suffices.** `missileDetonated` is `{ kind: "missileDetonated"; missile: EntityId; position: Vec3 }` [VERIFIED: src/sim/events.ts:284]: no direction, no producer, no route. A missile that ends without a blast posts nothing, because `killShip` posts only for ships and wreckage (src/sim/world/kill.ts:200-222).

Recommendation, exactly one render event per end:

| Event | Posted by | Look |
|---|---|---|
| `missileDetonated`, extended with `forward: Vec3` | the detonation, at the blast's pose | detonation |
| new `missileDestroyed { position, forward }`, render only, values copied (precedent `wreckExploded`, events.ts:436-443) | the missile branch of `killShip`, only when it did not detonate | break-up |

- The kind selects the look, so no flag is needed. A spent range must also end through `killShip`. A missile dropped by a jump, a dock or a restore posts nothing.
- **Opt-out of the drift (D-06a):** ships drift because the router passes `velocity` (event-router.ts:1343-1357) and the layer adds it (explosions.ts:830-832, 865-867). Neither missile event has a velocity, and the layer's new method takes none, for example `addMissileBurst(position, forward, look, flightTime)`.
- Do not use `shipDestroyed`: the frozen runs count it.
- The router arm must not depend on `npcTraffic.explosion`, which the ship arm needs.
- Events are not hashed (events.ts:265). Tests that pin the kinds: `tests/app/session-order.test.ts:245` (37 routed kinds) and `:1383-1437` (reserved kinds stay silent: exempt `missileDetonated`), `tests/sim/world/step.test.ts:1180-1196` (its shape).
- When the player dies, the router still handles the rest of the step's events and the effect clock runs on, so the killing burst plays out.

### Fireball: tests and the measurement

- **Unit precedents:** `tests/render/collapse.test.ts` (timeline, sprite cap, replacement, seed, no new arrays, material flags, lazy textures) and `collapse-tone.test.ts`. Add for the missile: a position that does not move over the burst's life, and two looks that differ.
- **Browser precedent:** `tests/e2e/capsule-collapse.spec.ts` counts draw calls and texture requests; pixel evidence is ruled out by the project. "Tell them apart at a glance" (D-07) is therefore an owner check at UAT.
- **The collapse's frame time was never measured**, so it gives no precedent. Use the protocol of `docs/PERFORMANCE.md` (Phases 21, 25, 26 and 28): test-machine GPU, headed Chromium, 1920x1080, unpaced, 30 s windows.

**To be measured on the remote, plan 11.** Write the criterion first: unpaced p95 at most 16.7 ms.

1. Same pose with and without bursts; four detonations at once about 150 m away. The mockup estimates 4 x 3.2 = 12.8 screens of overdraw, about one Oolite detonation (12.2).
2. Repeat the salvo through the window: a burst lasts 2.3 s, so a single one disappears in a 30 s p95.
3. Report the first burst's longest frame separately (shader compile, texture upload).
4. Read the draw calls in the full anarchy with missiles in flight.

The test launch of plan 10 must be able to give four detonations at once, which means four targets: at one target the first blast destroys the others.

### Cause of death (D-09)

**Shape.** Add one optional field to `PlayerDeathCause`, today `damage: DamageKind` and `culprit?: string` [VERIFIED: src/sim/events.ts:80-83]:

```ts
readonly missile?: "own" | "other";
```

- For `"blast"`, decide from the record alone: `"own"` when `record.responsible` is the player, otherwise `"other"`. Do not look the missile up: `store.get` hides dead entities, and the missile dies by its own detonation.
- For `"scrape"`, look up `record.source`; when it is a live entity of kind `"missile"`, compare its `ownerId` (entity.ts:134) with the player. This serves the discretion item: **yes, use the same two lines.**
- Leave `culprit` out in both cases. The router's culprit lookup then needs no change, and no id leaves the simulation.
- A launcher that is already gone gives `"other"`.

**Nothing hashed or saved changes.** The cause lives in the step's result, the event and the app's runtime. No use of it was found under `src/sim/world/`, in the snapshot or in persistence.

| Site | Change |
|---|---|
| `src/sim/events.ts:71` | `DamageKind`, today `"laser" \| "scrape" \| "stellar" \| "heat"`, gains `"blast"` |
| `src/sim/events.ts:80-83` | the new field |
| `src/sim/combat/death.ts:60-79` `playerDeathCause` | sets the field |
| `src/sim/combat/ledger.ts:399-442` | a blast reaches the player branch; the first lethal record names the cause (:401-411) |
| `src/sim/combat/step.ts:1678-1680` `killPlayer` | none |
| `src/app/session/event-router.ts:1693-1704, 1773-1838` | none, the cause is passed on whole |
| `src/app/session/probe-publisher.ts:547-558`, `src/app/probe.ts:601-604` | copy the field; it is copied by name and would be lost silently |
| `src/ui/game-over.ts:82-96, 120-144` | two constants; `causeLine` tests `missile` first, then its `switch` needs a `"blast"` case to compile |

**Tests.**

- **Must change:** `tests/guards/v25-seams-tripwire.test.ts:190-192` pins `DamageKind` to the four kinds; this file's guard list misses it.
- **Unmoved:** existing `toEqual` checks on causes, because the field is absent for every other death. `tests/guards/player-death-producer.test.ts` holds as long as `killPlayer` stays the only producer.
- **Extend:** `tests/sim/combat/death.test.ts`, `ledger.test.ts`, `tests/ui/game-over.test.ts:385-440`, `tests/app/session/probe-publisher.test.ts:1865-1901`.
- **New cases:** own and other blast, own and other scrape, launcher gone, and a missile already dead when the ledger runs.

### FIDELITY rows

- **E-446** (the capsule's collapse, FIDELITY.md:217): its scope sentence says the missile keeps what it drew before. That becomes wrong; amend it.
- **E-175** (game-over view, FIDELITY.md:219): add the two missile lines (D-09).
- **New, from E-463:** the missile's explosion with the no-drift rule (D-06, D-06a, D-08), and the player's own blast (D-04).

### For the plan reviewers

1. A second mesh against D-08's wording.
2. Depth test on for the missile, unlike the collapse and the mockup.
3. The power 2.2 on the fades, and the 0.06 tolerance on blue.
4. Loading the textures at launch instead of at the first burst.

## Sources

### Where the evidence lives

Outside the repository (Oolite output, licence): `/home/opencode/oolite-probes/phase-35/` on the dev host, a verified copy of the working folder in `/tmp`.

| Path below that folder | Content |
|---|---|
| `PREDICTIONS.md` | P1 to P15, each written before its run |
| `probes/m`, `probes/m2` | probe OXPs of runs m1 and m2 |
| `tool/run.sh` | runner (small window, unchanged image) |
| `tool/replay2.py`, `after.py`, `fixed.py`, `damage.py` | tracker replay, order check, fixed-rate check, blast check |
| `out/m1`, `out/m2` | logs; `out/m1.ev`, `out/m2.ev` are the events without frames |

Predictions that failed: P4 (the victim's script is told the launcher, not the missile), P13 (its batch stood 28 km from the player, where Oolite makes no debris; the rate above comes from the other scenes), P14 (an outlaw as only victim still gave 7).

### Primary (HIGH confidence)
- Runs m1 and m2 in headless Oolite, no fault or timeout in the final runs
- Oolite checkout `7437f22`: ShipEntity.m, PlayerEntity.m, Entity.m, `oolite-missileAI.js`, `oolite-priorityai.js`, `shipdata.plist`
- This repository at `809b1d1c`

### Secondary (MEDIUM confidence)
- `34-PHASE35-TABLES.md`, `docs/PERFORMANCE.md`, `.planning/research/*`

### Tertiary (LOW confidence)
- none

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - nothing new
- Architecture: HIGH - sites checked in the tree; no Wegolite code was run
- Pitfalls: HIGH for 1 to 3 (measured), MEDIUM for the others

**Research date:** 2026-12-24
**Valid until:** the pin or the phase's code moves; otherwise 30 days
