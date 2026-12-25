# Architecture Research: v2.6 Missiles and ECM

**Domain:** missiles, E.C.M., player fuel injectors, targeting equipment and exhaust plumes, added to an existing deterministic fixed-step simulation (Wegolite, a browser reimplementation of Oolite)
**Researched:** 2026-12-23. This file replaces the v2.5 file and covers only the v2.6 integration.
**Confidence:** HIGH for the integration points, MEDIUM for the design choices built on them, LOW where marked "measure".

Read at `main` / `609dc18a` and in the Oolite checkout at pin `7437f22`. The codebase-memory MCP tools were not available to this agent, so the code was explored with `rg` and file reads. No test, build or Oolite run was made.

**Tags.** `[R]` read in the source at the cited line. `[I]` inferred from what was read. `[A]` assumed. An untagged recommendation is design, not evidence. "Measure" means the answer depends on Oolite's run-time order or frame step and belongs in the headless reference (`tools/oolite-reference/`).

**Paths.** Wegolite paths are relative to `src/` unless they start with another top directory. Oolite: `SE` = `src/Core/Entities/ShipEntity.m`, `PE` = `src/Core/Entities/PlayerEntity.m`, `PEC` = `src/Core/Entities/PlayerEntityControls.m`, `pAI` = `Resources/Scripts/oolite-priorityai.js`, `mAI` = `Resources/AIs/oolite-missileAI.js`, `shipdata` = `Resources/Config/shipdata.plist`.

---

## 1. Decisions in one table

| # | Question | Recommendation | Confidence |
|---|----------|----------------|------------|
| 1 | What is a missile? | An entity of the existing kind `"missile"` (`sim/world/ids.ts:155`) with `CLASS_MISSILE` (`:137`), not a `"ship"`. The kind is declared but nothing spawns it. | HIGH |
| 2 | How does it think? | A new `missile` tree in the priority engine plus a port of `missileTrackPrimaryTarget`. No dedicated step. | HIGH |
| 3 | When does it launch? | All requests, player and NPC, drain at one point in `stepWorld`: beside `stepNpcDumps` (`sim/world/step.ts:306`), before the first AI drain (`:325`). It first moves on the next tick. | HIGH |
| 4 | How does the blast hurt? | The AI handler queues a detonation; `resolveShots` turns it into `HitRecord`s of a new kind `"missile"` for the one ledger. The missile dies through `killShip`. | HIGH |
| 5 | What is ECM? | A hashed list of blasts on `World`, stepped at a fixed tick. Not an entity. | HIGH |
| 6 | Who owns the pylons? | The profile owns the typed pylons; the combat state owns arming, active pylon and locks; events connect them, as `fuelScooped` does for fuel. | HIGH |
| 7 | Injectors? | Speed in `stepSpeed`, burn in `stepPlayerCombat` on the existing `fuelAccumulator`, one new event per whole unit. | HIGH |
| 8 | Snapshot? | One bump, 6 to 7, in the first phase, with the whole field set of section 7. | HIGH |
| 9 | Save format? | 7 to 8, because `missiles` changes from a count to typed entries. Old saves are refused, as today. | HIGH |
| 10 | Tripwire? | Amend (b), (e) and (f) early, retire all of it in the NPC phase together with `D29_MISSILE_TERM`. | HIGH |

---

## Standard Architecture

### System Overview

```
 input            ControlIntent (held: fire, ecm, inject)     Command (edge: arm, launch, next pylon, ...)
                              |                                            |
 app facts        StepOptions / CombatOptions: pylons, equipment, fuel, missile content (derived from the profile)
                              |
 ---------------- one tick of stepSim (sim/sim.ts) ------------------------------------------------------
   stepFlight         :277   injector speed branch in stepSpeed                                    [mod]
   stepPlayerCombat   :311   pylon state, locks, launch request, ECM drain, injector burn          [mod]
   stepWorld          :378
     steer loop       step.ts:257   NPC launch requests; missile steering posts achieved-range     [mod]
     drift, debris    :280-300      a missile's launch velocity is braked here                     [mod]
     stepNpcDumps     :306
     stepMissileLaunches            spawn at index >= n, post the two launch events                [NEW]
     stepEcm                        due NPC timers, then pulses; posts shipHitByECM                [NEW]
     drainAiEvents    :325          handlers queue missile ends (blast or plain)                   [mod]
     thinks, final drain :334-344
     departures, proximity :352-376
   resolveShots       :411   lasers -> missile blasts -> collisions -> ... -> applyLedger -> killShip [mod]
 --------------------------------------------------------------------------------------------------------
 events           missileLaunched, missileDetonated, ecmFired, fuelBurned, pylon messages
                              |
 app              event-router commits the profile (pylon, fuel) and prints messages, before the next step
 render           missile contacts -> instanced hulls, scanner blips, plume batch, blast cloud
```

### Component Responsibilities

| Component | Responsibility in v2.6 | Status |
|-----------|------------------------|--------|
| `sim/world/entity.ts` | NPC load, next launch tick, ECM fitting; fuse in `canCollide` | modified |
| `sim/combat/missile/launch.ts` | Spawn pose, launch events, refusal rules, shared by player and NPC | new |
| `sim/combat/missile/blast.ts` | `dealEnergyDamage` as pure record production | new |
| `sim/combat/ecm.ts` | Blast list, pulses, NPC notice | new |
| `sim/combat/pylons.ts` | Player arming, locking, selection, target memory | new |
| `sim/npc/track-missile.ts` | `missileTrackPrimaryTarget` | new |
| `sim/ai/priority/trees.ts`, `responses.ts`, `handlers.ts` | Missile tree, missile handlers, `fireECM` where it was cut | modified |
| `sim/combat/ledger.ts`, `step.ts` | New damage kind, reactions, record order | modified |
| `sim/world/kill.ts` | A missile branch: kill notices, explosion event, no blast | modified |
| `sim/player/profile.ts`, `outfitting.ts`, `persistence/save.ts` | Typed pylons, sale of hardened missiles, save v8 | modified |
| `app/session/event-router.ts` | Commits pylon removal and fuel burn; messages | modified |
| `render/bodies/plumes.ts` | One batched plume layer | new |

## Recommended Project Structure

```
src/sim/combat/
├── missile/
│   ├── launch.ts        # requests -> spawn, one path for player and NPC
│   ├── blast.ts         # detonation -> HitRecord[]
│   └── constants.ts     # fuse ticks, launch speeds (values from compiled content where they exist)
├── ecm.ts               # blast list, pulses, notices
└── pylons.ts            # player missile state machine, target memory
src/sim/npc/track-missile.ts
src/render/bodies/plumes.ts
```

**Rationale.** The blast and the launch each have two producers (player, NPC) and one consumer, so they must not live in the player or NPC folders. Missile steering stays beside `track.ts` because `BEHAVIOUR_ROUTES` already routes `INTERCEPT_TARGET` there. Missile hulls need no new render file: `render/bodies/npc-ships.ts` instances any spec key with a loaded model.

---

## 2. The missile as an entity

### 2.1 Kind and class

Keep `"missile"` apart from `"ship"`. Escort, hold, departure, repopulation, recharge and heat code all filter on `kind === "ship"`, and a missile must stay out of nearly all of it. In several places the code already expects the kind:

- hostile to its target by kind: `sim/combat/alert.ts:187`, `sim/world/view-impl.ts:802` `[R]`;
- never avoids collisions: `sim/npc/avoid.ts:76`; accuracy 0 to 10: `sim/npc/enter.ts:228` `[R]`;
- weighed in the docking corridor: `sim/world/departure.ts:984-999` `[R]`;
- **mass-locks the torus** already, because `CLASS_MISSILE` is not in `NON_LOCKING_SCAN_CLASSES` (`sim/world/ship-field.ts:76-84`), as in Oolite (`PE:3057`) `[R]`.

### 2.2 Data

From `shipdata:2680-2721` (standard) and `:2053-2084` (hardened) `[R]`: energy 5, recharge 0, speed 750, thrust 250, pitch 8, roll 10, unpiloted. Script values: blast power 180, radius 32.5 m, shaping 0.1, proximity 25 m, range 30,000 m. The hardened one adds `_ecmProofMissileResponse`.

`content/generated/ships.json` already holds both records with these values (`:6133-6138`, `:7611-7615`), but the models and textures are **not** in `third_party/oolite` `[R]`. Needed: `oolite_missile.dat`, `oolite_missile_hardhead.dat`, their two diffuse textures and `oolite-exhaust-blur.png`. All exist in the checkout. Each needs a `NOTICE`/`ASSETS.md` row and a checksum.

### 2.3 References and existing fields it reuses

| Need | Field | New? |
|---|---|---|
| Launcher | `ownerId` (`PLAYER_ID` allowed) | no |
| Target | `nav.targetId` | no |
| Range flown | `odometer`, written for trees that read it (`sim/npc/flight.ts:244-246`). It counts forward flight only, as Oolite's `distanceTravelled` does (`SE:2687-2697`) | no; the tree joins `readsOdometer` (`ai/priority/odometer.ts:59`) |
| Fuse, 0.25 s | `spawnTick`: 30 ticks | no |
| Launch velocity | `velocity` | no |
| Aft-launch correction | one AI param entry | vocabulary only |

The fuse belongs in `canCollide` (`sim/world/entity.ts:406-412`): Oolite's `canCollide` is false for a missile younger than 0.25 s (`SE:1858-1876`) `[R]`. The function takes only the entity today, so it needs the tick. Its callers are the laser candidates, the ident scan, the colliders and the collision chain, so an unfused missile also cannot be shot or locked, as in Oolite.

### 2.4 Life in the tick

| Step | Where | Note |
|---|---|---|
| Launch | after everything moved, before the first drain | Oolite adds the missile during the launcher's update and first updates it next frame `[I]`. An index at or above `n` (`step.ts:216`) gives the same |
| Steering | steer loop | `behaviours/intercept.ts` already posts `shipAchievedDesiredRange` before it moves, as `SE:3817-3827` `[R]` |
| Drift | `stepShipDrift` (`drift.ts:230`) | must accept the kind: the launch velocity is braked by 5 x thrust x dt |
| Proximity | first drain (`:325`) | the handler asks for a blast |
| Blast | `resolveShots` | section 3 |
| Death | `killShip` in the kills loop | ascending victim id, as today |

**Divergence D1.** Oolite detonates inside the missile's own update, before that frame's move. Wegolite's handler runs after the move, at most one tick of flight later (about 6 m at 750 m/s, against a 32.5 m blast radius). Take the blast position from the pose at the moment the range event was posted, or record the difference. Measure before choosing.

### 2.5 The AI

A `missile` tree with the six priorities of `mAI` `[R]`: out of fuel, self-destruct; spread (its flag is off by default, so it never runs); launch evasion; has target, intercept, reconsider 5; intercept coordinates (only after a cloak, which Wegolite does not have: cut); otherwise self-destruct.

- Handlers: `shipAchievedDesiredRange`, `shipHitByECM`, `shipTargetLost` (`pAI:5669-5775`). `shipHitByECM` is **missing** from the event vocabulary in `sim/ai/types.ts`; append it.
- `trackPrimaryTarget` must branch to `missileTrackPrimaryTarget` (`SE:9356-9466`). The cut is recorded at `sim/npc/track.ts:346-347` `[R]`.
- A dedicated missile step was considered and rejected: it would have to repeat the event drains, the reconsider clocks, fault containment and the snapshot codec.
- A launched missile needs a non-AI fallback. If its module faults, `invoke` sets `ai = null` (`step.ts:1070-1075`) and nothing would ever remove it. Kill a missile with no AI at the next tick.

### 2.6 Every site that needs a decision

The compiler will not find these, because they compare `kind` with a literal. The missile phase must walk the list and leave a test per "yes".

| Site | Missile? | Why |
|---|---|---|
| `combat/step.ts:882` laser candidates | yes | it can be shot down (energy 5) |
| `combat/collide.ts:522` colliders, `:724` corridor box | yes | ordinary `collideWithShip` `[R SE:11013]` |
| `combat/ledger.ts:389` stellar, `:544` target gate, `:548` hit heat | yes | the ledger's comment at `:387` already asks for it |
| `combat/ident.ts:109` `isTargetableEntity` | yes | the player may lock a missile |
| `world/drift.ts:230` | yes | launch velocity |
| `world/debris.ts:1163-1165` blast push | yes | a ship to Oolite |
| `world/kill.ts:204` | own branch | section 3.4 |
| `world/contacts.ts:71` | yes, new contact kind | cyan on the scanner (`SE` `missile_color`) `[R]` |
| `world/retire.ts:53`, `departure.ts` (ship loops), `escort-order.ts`, `requests.ts:206` | no | not a pilot |
| `departure.ts:1270` jump blockage | yes | Oolite tests every ship (`SE:12498-12531`); harmless, the mass is tiny |
| `combat/step.ts:600, 657` recharge, cooling | no | recharge 0, no weapon |
| `combat/ledger.ts` `creditedKiller`, `kill.ts` `creditOf` | no | the source is the launcher, a ship |

---

## 3. The blast, the ledger and the one kill path

### 3.1 Formula `[R SE:7599-7665, src/Core/Universe.m:5862-5868]`

- Reach: `min(32.5 * sqrt(180), 25,600)`, about 436 m, measured to the target's hull surface (the range test adds the collision radius).
- `d = (distance - radius) / 32.5`; `local = 180 + 0.1 * v`, with `v` the relative speed times the cosine between the missile's velocity and the direction to the victim, capped at +1000; damage is `local`, divided by `d^2` when `d > 1`.
- It hits every ship in reach except the missile itself: the launcher, other missiles, pods, buoys, the station and the player.

### 3.2 Entry into the ledger

`World.missileEnds` is a new transient queue: id, `blast` or `plain`, pose and velocity. It is empty at the tick boundary and never hashed, like `fireQueue`. **The first request per missile wins**, so a proximity detonation and an ECM hit in one tick give one end.

`resolveShots` builds the records after the laser records and before `resolveCollisions` (`combat/step.ts:1541-1552`), in ascending missile id and then Oolite's sorted order of victims. A missile with a queued end is no collider in that pass. Which of a laser hit and a detonation comes first in Oolite depends on update order: measure.

New `DamageKind` `"missile"` (`sim/events.ts:71`). A record carries `source` = launcher and `sourcePosition` = the missile, so the shield side is right.

| Behaviour | Same as laser? | Evidence |
|---|---|---|
| Player: `routeDamage`, internal damage only while energy remains | yes | `PE:5599-5697` `[R]` |
| NPC hit heat | yes | `takeEnergyDamage` heats for every energy hit, `SE:11431-11440` `[R]` |
| Offence broadcast, owner filter, abandonment roll | yes | `SE:11452-11482` `[R]` |
| `shipAttackedOther` when the player is hit | **no**: Oolite tells the missile, not the launcher | `PE:5630-5644` `[R]` |
| `laserFired`, near miss, missed-shot counter | no | laser only |

`HitReaction.kind` is the literal `"laser"` (`ledger.ts:215`) and `react()` drops every other kind, so this is a real change and not a new case label. `postCombatReactions` merges near misses by **ascending aggressor** (`combat/step.ts:1101-1115`). Blast reactions must be handled after that merge, or a launcher with a low id reorders the events.

### 3.3 Who gets the kill

The launcher, through the existing `creditedKiller`. A launcher that left the world credits nobody, matching Oolite's cleared owner `[I]`. The player's reward path needs nothing new. A missile shot down by the player **counts as a kill with no bounty**: `countsAsKill` defaults to yes (`SE:1529`) and `collectBountyFor` excludes only cargo, buoys and rocks (`PE:6042-6081`) `[R]`. Shooting one is no offence, because `CLASS_MISSILE` is not in the broadcast list (`SE:12289`, already so in `sim/world/offence.ts:68-75`) `[R]`.

### 3.4 Death

Every end goes through `killShip`, which today only marks a non-ship dead. Add a missile branch: `notifyKill`, one render event with the pose, the ordinary momentum blast. **Only a detonation deals energy damage.** A missile that is shot, rammed or hit by ECM just explodes, so there is no chain reaction.

**Research flag.** Oolite's `becomeExplosion` can throw wreckage for any hull with a non-zero `n_alloys` (`SE:8040-8068`), and no missile override was found. A missile may therefore leave wrecks `[I]`. Settle it in the reference before porting or cutting it, because it also affects the entity count.

---

## 4. Launch

### 4.1 One path `[R SE:10558-10676]`

Refused before `missile_launch_time`, with no load, no target, or a target beyond scanner range. The missile starts at the launch position with the ship's orientation, `velocity = forward * (flightSpeed + 250)` and `speed = 150`. Then `shipFiredMissile` goes to the launcher and `shipAttackedWithMissile(missile, launcher)` to the target.

- Drain order: the player first, then ascending launcher id.
- Both events are posted before the first drain, so the target reacts in the same tick.
- **A full store refuses the launch and keeps the missile.** `spawnEntity` returns a failure without consuming an id. The profile must lose the pylon only on the `missileLaunched` event.
- Requests made by handlers in `drainAiEventsNow` are discarded, as for `fireQueue` (`step.ts:1192`). No Oolite handler launches a missile; the sites are all in steering. Self-destruct and ECM requests can come from handlers, so `missileEnds` and the ECM timer must **not** be cut back there. An end queued after `resolveShots` has built its records must survive to the next tick, or that drain needs its own flush. Decide in the plan.

### 4.2 NPC decision `[R SE:10521-10531]`

`considerFiringMissile` draws one random number per update at each site. With `rhs = 3.2 / dt` (384 at 120 Hz) it fires when `missiles > (1 + rand % rhs) * 16 * (energy/max)^4`. A ship at full energy never fires. Because `rhs` scales with `1/dt`, the rate per second barely depends on the frame step `[I]`; measure to confirm.

Sites cut today: `npc/behaviours/attack-evade.ts:17,150,319`, `attack-close.ts:18,273,562`, `attack.ts:20`, `flee.ts:13`. Follow the `fire`/`fireAft` pattern: an optional `ctx.fireMissile` that exists only for an opted-in pilot (`step.ts:914-944`). **The draw comes from the ship's `combat` stream, so it shifts every later draw of that ship.** Take it only when the ship carries a missile; otherwise every golden moves for nothing.

---

## 5. ECM as a tick event

**Oolite** `[R src/Core/Entities/OOECMBlastEntity.m]`: four pulses 0.5 s apart from the point where the ECM was fired, at 1/4, 2/4, 3/4 and 4/4 of 25,600 m. Pulses stop if the firing ship dies. Every ship in reach, the firing ship and its own missiles included, gets `shipHitByECM` and then `noticeECM`.

**Design.** `World.ecmBlasts`: owner, position, start tick, pulses left. Hashed, omitted when empty, bounded. Integer ticks: pulses at +60, +120, +180, +240. Oolite counts down in floating point, so its pulse may fall one frame later: measure.

**Order in the tick.** `stepEcm` runs after `stepMissileLaunches` and before the first drain:

1. NPC and station timers that are due start a blast (ascending id, station first).
2. Existing blasts pulse, in list order; victims in ascending id.
3. The drain delivers. A standard missile explodes in the same tick; a hardened one draws from its own `ai` stream (10 % affected per pulse, half of those detonate, `mAI` `_ecmProofMissileResponse`).

A missile launched in the tick of a pulse is already in the store, so it can be hit. A missile whose proximity event was posted by steering is ahead of the ECM event in the queue, so it detonates.

**Deliver `shipHitByECM` only to missiles.** No other handler reads it `[R pAI, the only registration is :4967]`. Apply `noticeECM` directly: a ship with accuracy at or above `ISNT_AWFUL` whose first missile is a standard one waits at least 2 s before its next launch (`SE:10704-10713`). This keeps a pulse from spending the tick's shared AI event budget on ships that ignore it.

**Reaction timers.** `fireECM` in the AI waits `(12 - accuracy) / 4` seconds, one timer at a time (`pAI:416-433`) `[R]`. The timer runs apart from the thinks, so store a due tick. The pattern exists: `launchEndTick` is a priority AI entry that a per-tick pass checks (`departure.ts:760-773`). Do the same with an `ecmDueTick` entry. The station has no AI component, so its due tick goes on `StationRecord`.

**The player.** Needs `EQ_ECM`. A key press starts a blast when none is in operation. The drain is 20 energy per second for 2.5 s (`PE:2540-2551`, `src/Core/Entities/PlayerEntity.h:270-271`), about 50 units, and it stops with "ECM system deactivated (no energy left)." at zero energy. The 2.5 s drain outlives the 2 s of pulses; keep both numbers. The key is level-triggered (`PEC:1425-1433`), so holding it fires again when the last one ends.

---

## 6. Player state and ownership

### 6.1 What lives where

| State | Home | Why |
|---|---|---|
| Missile type per pylon | **profile** (`sim/player/profile.ts:67`) | bought, sold, saved |
| Status (safe, armed, locked), active pylon, target per pylon | **PlayerCombatState** | flight only, holds entity ids |
| Target memory: 16 ids and an index | **PlayerCombatState** | same |
| ECM ticks left, injectors on | **PlayerCombatState** | flight only |
| Equipment (`EQ_ECM`, injectors, targeting) | profile, passed as facts | existing rule |
| Anything new in `FlightState` | **nothing** | `serializeFlight` is in every pinned golden |

All new combat fields are optional segments after `hold:` in `serializeCombat` (`sim/combat/state.ts:604`), omitted when pristine, cleared by `dockReset`, `launchReset` and the jump. No entity id may survive a world boundary.

### 6.2 Pylons

`missiles: number` becomes four slots, each a missile key or empty. **Slots, not a compact list:** in Oolite a fired missile leaves a gap until the pylons are tidied at the dock (`PE:5028`, `:10386-10413`), and the HUD and the active index refer to positions `[R]`. Saves are docked only, so the save holds the tidied list.

The flow copies fuel:

1. `CombatOptions` carries the slots, built from the profile for each step (`app/session/step-options.ts:473`).
2. The sim launches and posts `missileLaunched` with the slot.
3. The router commits the profile right after that step (`sim-driver.ts:444`), so the next step already sees the empty slot.

Count consumers to change: `outfitting.ts:266-293, 438-449, 549-590, 640-681`, `ui/station-model.ts:1067-1163`, `app/probe.ts:300`, `sim/sim.ts:724`, `persistence/autosave.ts:129, 210`. Removal refunds one `missilePrice` for all today (`station-controller.ts:234-241`); two types need a price per type.

`EQ_ECM`, `EQ_FUEL_INJECTION` and the targeting items have damage probability 1 in `equipment.json`, so each joins `DAMAGEABLE_EQUIPMENT_KEYS` (`outfitting.ts:141`) in the phase that gives it an effect. `tests/guards/damageable-equipment.test.ts` and `damaged-equipment-in-use.test.ts` watch this.

### 6.3 Targeting

Oolite has one primary target shared by ident and missile mode. Keep `identTarget` as that target and add the missile status beside it; do not make a second lock.

- `updateIdentTarget` (`combat/ident.ts:383`) acquires only while ident is engaged. It must also acquire while a missile is armed (`PE:3693-3747`).
- `EQ_MULTI_TARGET`: selecting the next pylon keeps each pylon's own target; without it the old pylon loses its target (`PE:5051-5098`).
- `EQ_TARGET_MEMORY`: `addTarget` stores 16 slots, `+` and `-` step through them (`PE:10794-10908`).
- `EQ_SCANNER_SHOW_MISSILE_TARGET`: HUD only. It switches the frame around the target on (`drawTargetReticle:`, `equipment_required`, `Resources/Config/hud.plist:8`) `[R]` and seems to turn that frame red when the crosshair is on target `[I]`. **Conflict: Wegolite already draws a frame for every ident lock, free** (`app/session/render-driver.ts:1002`; PROJECT.md Key Decisions, "The ident frame", which names it a Wegolite addition). Sold as it is, the item would do almost nothing. Owner question: take the frame away from pilots without the item, as Oolite does, or keep it and sell only the red colour and the text. Recommended: Oolite's rule, decided before phase 40 and best in phase 36.
- "Target lost." belongs in the same change, since it edits the same function. Oolite drops a destroyed or vanished target silently and prints only for one carried out of range and for an invalid pylon target (evidence in the todo). Two pinned cases in `tests/sim/combat/ident.test.ts` (`:435`, `:723`) name the todo.
- **`EQ_INTEGRATED_TARGETING_SYSTEM`, out of scope:** it needs both of the last two items (`equipment.json` `requires_equipment`) and is read in one HUD place (`src/Core/HeadUpDisplay.m:2495`). Once those exist it is a HUD addition with no new sim state.

### 6.4 Injectors

`[R PEC:1110-1155, PE:2760-2800]` While the key is held, with injectors fitted, fuel above 0 and no torus: accelerate to 7 x maximum speed at 7 x the usual rate and burn 0.25 fuel units per second. The speed keys do nothing meanwhile.

| Part | Where | Watch |
|---|---|---|
| Speed | new branch in `stepSpeed` (`flight/speed.ts:36-59`) before the "above maxSpeed" branch | the facts arrive through `StepOptions`; the held key is an optional `ControlIntent` field like `fire` |
| Slowing down | the existing branch at `:43` | uses `torus.lastFactor`, which is 1 when no torus has run (`flight/state.ts:164`). Oolite brakes at factor 32 (`HYPERSPEED_FACTOR`), so the ramp would be 32 times too slow |
| Drift brake | `flight/step.ts:444` | the factor above `maxSpeed` becomes 7 while injecting |
| Burn | `stepPlayerCombat`, beside the skim (`combat/step.ts:383-394`) | shares `fuelAccumulator` with the skim; post one `fuelBurned` per unit |
| Accumulator bound | `combat/state.ts:155-175` | the doc asks CBT-21 to revisit the lower bound 0 |
| Fuel commit | router, mirror of `addScoopedFuel` (`outfitting.ts:255`) | also in the Node replay helpers that handle `fuelScooped` (`tests/helpers/tick-script.ts`) |
| Readers of "faster than maxSpeed" | `app/session/render-driver.ts:749` (`atHyperspeed`), `combat/jettison.ts:66`, `ai/priority/helpers.ts:833` | each currently means torus; check one by one |

---

## 7. World snapshot v7 and save v8

### 7.1 The complete field set, one bump

| Owner | Field | Pristine | Used by phase |
|---|---|---|---|
| Entity | `missiles`: ordered keys, at most 32 (`max_missiles` cap) | empty | NPC |
| Entity | `nextMissileTick` | 0 | NPC |
| Entity | `hasEcm` | false | NPC |
| World | `ecmBlasts[]` | empty | ECM |
| StationRecord | `ecmDueTick` | absent | NPC |
| Priority AI entries | `ecmDueTick`, `launchAdjust` | 0 | NPC, missile |
| Vocabulary | tree id `missile`, event `shipHitByECM`, spec keys `missile`, `ecm-proof-missile` | none | missile |

- `hasEcm` must be stored: pirates and others are **awarded** ECM by the populator (`oolite-populator.js:1832, 1974, 2007`), so a stateless roll like `npcHasScoop` cannot answer it `[R]`.
- Entity segments go after `facc`, the last one today. World and station segments go at the end of their lines. A world without these fields then hashes byte for byte as before, and no golden moves in the bump phase.
- `WORLD_SNAPSHOT_VERSION` is at `sim/world/snapshot.ts:178`. Its doc block (`:141-177`) records the rule: a field found missing later is an owner amendment inside version 7, never a second bump. World snapshots are not persisted, so nothing migrates.
- Follow the v2.5 precedent and add a seams guard that names the phase owing each unused field (`tests/guards/v25-seams-tripwire.test.ts`).

### 7.2 Save

`SAVE_VERSION` 7 to 8 (`persistence/save.ts:79`). `missiles` becomes an array of at most four keys from {`EQ_MISSILE`, `EQ_HARDENED_MISSILE`}. Both keys stay forbidden inside `equipment` (`RETIRED_COUNT_KEYS`; add the hardened one).

**Cost of the break:** there has been no migration since Phase 19, so a v7 save reads as `corrupt`, is backed up once and is cleared by New game (`:435-440`). The owner accepts this. Do it once, in the first phase: later phases add only ordinary equipment keys, which need no bump.

---

## 8. The NPC side

### 8.1 Loads

`missiles` and `maxMissiles` are compiled (`content/schemas/ship-npc.ts:280-284`). **Not compiled yet:** `has_ecm` (a probability; `yes` for the police Viper and all three station types), `missile_launch_position`, `missile_load_time`, `missile_role` `[R shipdata]`.

At spawn Oolite chooses each missile with one draw: above 0.8 any ship with the role `missile`, otherwise `EQ_MISSILE` (`SE:3433-3487`) `[R]`. So about one in ten is hardened `[I]`. `_setMissiles` (`oolite-populator.js:2301-2318`) then removes or hardens some, one draw per standard missile.

Give both their own appended tags in `population/streams.ts` (codes are append-only, `:33-41`). Other fields of the same ships then keep their values. Cut sites: `population/table.ts:214-220`, `traders.ts:128`, `pirates.ts:240, 300, 458, 566, 582`, `police.ts:121, 169, 196`. Repopulated and station-launched ships use the same draft (`spawn.ts:562, 1073`); check both.

### 8.2 The tripwire, condition by condition

`tests/guards/npc-missiles-tripwire.test.ts`:

| Condition | First tripped by | Action |
|---|---|---|
| (b) member in `entity.ts` | snapshot v7 phase | amend: a declared member is allowed while no spawn path fills it |
| (f) count declared while `D29_MISSILE_TERM` stands | snapshot v7 phase | same amendment |
| (e) missile or ECM action named in `sim/ai/**` or the control | missile phase | amend: allow the missile tree's own calls by name |
| (a) read of `missiles` in `sim/` | NPC phase; also the player's facts if they reuse the name | retire. Until then name the player's fact `pylons` |
| (c), (d) view answers `EQ_MISSILE`, `EQ_ECM` | NPC phase | retire; `view-impl.ts:1158-1160` reads the entity |

**Do not port the D-29 term early.** With the real test (capacity above 0 and none left, `OOJSShip.m:3779-3782`) and every load still 0, every armed ship would count as low on supplies and change its behaviour. The term, the loads and the retirement of FIDELITY E-194 and E-341 belong in one plan.

### 8.3 Responses already cut and waiting

| Handler | State | Site |
|---|---|---|
| `shipAttackedWithMissile`, standard | ported but for `fireECM` | `ai/priority/responses.ts:492-525` |
| `helpRequestReceived`, standard and escort | ECM branch cut | `:405`, `:1053`, `:1076` |
| `shipFiredMissile` | ported, no producer | `:533-543` |
| Station `shipAttackedWithMissile`, `shipFiredMissile` | fall to `default` | `world/station-responder.ts:306-357` |
| Station help request against a missile | cut | `:483-501` |
| Fleeing a missile | ported | `conditions-combat.ts:79, 130-134` |

FIDELITY E-373 covers the station cuts; it is only half retired, because the cascade part stays out.

---

## 9. Population, cap, scanner, compass, torus

- **Cap.** `MAX_ENTITIES` 256, population ceiling 152 (`world/limits.ts:418, 433`). The 104 places between hold debris, launches and now missiles. A missile lives at most about 40 s (30 km at 750 m/s) `[I]`. No reserve is needed; the refusal rule of section 4.1 covers a full store. Measure the peak in the anarchy scene, because missiles also make the debris gate (`debris.ts:296`) close sooner.
- **Scanner.** A new contact kind, cyan, checked before hostility (`SE` `scannerDisplayColorForShip`, `CLASS_MISSILE`) `[R]`. `npcContacts` must include the kind; `app/hud-model.ts:159` maps it.
- **Compass.** No change: a missile is never a compass target.
- **Mass lock.** Already right. An incoming missile will drop the player out of the torus, which players will notice.
- **Alert.** Already red for a missile aimed at the player (`alert.ts:186`).
- **Collisions.** Two missiles of one salvo can collide or kill each other by blast. Oolite says so itself (`mAI`, the comment on the spread flag) and leaves it.

---

## 10. Render, HUD and input

**Hulls.** Two more spec keys in `bodies/npc-ships.ts`: one instanced draw per primitive each. The loader works by key (`app/npc-models.ts`), but `trafficModelGlb` looks only in the ship and debris catalogues, so the missile models need an entry there. `prefetch` must include them, or the first missile is invisible.

**Draw calls.** Budget 80 (`tests/e2e/helpers/budgets.ts:25`); the largest measured scene is 42 and the analytic estimate is 55 (`docs/PERFORMANCE.md:174, 261`) `[R]`. Two hulls, one plume batch and one ECM or blast effect should stay near 60 `[I]`.

**Variant instancing todo.** Its trigger, "a later phase adds render keys", fires in this milestone. It was written when the budget was 50. Recommend: re-measure `tests/e2e/anarchy.spec.ts` on the test machine in the missile phase, leave the work deferred if the count stays inside 80, and reword the trigger to "exceeds the budget".

**Plumes.** One batched mesh for every plume in the scene. Exhaust positions are already in `ships-client.json`. `src/Core/Entities/OOExhaustPlumeEntity.m` samples a trail every 0.05 s, so the render layer needs a history per ship, but **contacts carry no entity id by rule** (`world/contacts.ts:8-14`). Either derive the trail from the current speed and turn rate, or add an opaque per-world key to the contact. This is the main open question of that phase. The contact also needs the ship's speed factor. The flicker uses random numbers: keep them in the render layer.

**HUD.** `render/hud/draw.ts:1296-1298` draws four fixed icons, three loaded. Replace with the real slots, the active one and the status colours (`src/Core/HeadUpDisplay.m:2348-2480`). LT bar colours (`2026-12-17-lt-bar-colours`) touch the same file.

**Keys.** No conflict in flight `[R input/actions.ts]`: `u` is already `untarget` on KeyU, `r` is `ident`, and KeyY is bound only in the dock and save screens.

| Key | Action | Type |
|---|---|---|
| t | arm and lock mode | command |
| Shift+T | target incoming missile | command; add to `SHIFT_REQUIRED_ACTIONS` as `rotateCargo` does. The brief does not list it, but Oolite has it (`PEC:1380-1390`) |
| y, m | next pylon, launch | command |
| u | existing `untarget`; now also safes the missiles | command |
| + and - | target memory | command |
| e, i | ECM, injectors | held, `ControlIntent` |

New ids go at the end of `ACTION_IDS` so stored custom bindings win. With `precision` on Control, Ctrl with `+`, `-` or `t` reaches the browser (zoom, new tab).

**Events and texts.** `missileLaunched`, `missileDetonated` and `ecmFired` are declared with no producer (`sim/events.ts:279-285`) `[R]`. `missileLaunched` carries the missile, shooter and target but **no pylon slot**: add an optional one for the player. Texts from `descriptions.plist:517-531`: "Incoming missile.", "Missile locked onto [target].", "[weaponName] armed.", "Missiles on safety.", "ECM system activated.", "Fuel injection engaged.", "Witchdrive fuel exhausted."

---

## Architectural Patterns

### Pattern 1: Request now, act at one drain point

**What:** steering, thinks and commands push onto a transient `World` queue; one step empties it in a fixed order.
**When:** launches, missile ends. Already used by `fireQueue`.
**Trade-off:** an action can land one step later than in Oolite, but the order never depends on who asked first.

```typescript
// after stepNpcDumps, before the first drainAiEvents
const requests = [...world.launchQueue].sort((a, b) => a.launcher - b.launcher);
world.launchQueue.length = 0;
for (const request of requests) launchMissile(world, request, tick, events);
```

The sort puts the player first because `PLAYER_ID` is 100 and dynamic ids start at 101 (`sim/world/ids.ts:61-63`).

### Pattern 2: The profile owns, the sim reports

**What:** facts go in through `StepOptions`, an event comes out, the router commits before the next step.
**When:** pylons and injector fuel.
**Trade-off:** the sim cannot spend two units in one tick without tracking it. At 0.25 units per second and one launch per press this does not matter.

### Pattern 3: Pristine-omit fields behind one bump

**What:** every new field is optional in the hash text and absent at its default.
**When:** all of section 7.
**Trade-off:** the field list must be right in the first phase. A miss needs an owner amendment.

## Data Flow

### A player missile

```
t -> armMissile -> pylons: ARMED -> updateIdentTarget finds a ship -> LOCKED
m -> launchMissile -> stepPlayerCombat checks LOCKED -> World.launchQueue
  -> stepMissileLaunches: spawn, missileLaunched{slot} -> router empties the slot
  -> target hears shipAttackedWithMissile in the same tick
  -> steering posts shipAchievedDesiredRange -> handler -> missileEnds{blast}
  -> resolveShots: records -> applyLedger -> killShip(missile), killShip(victims)
```

### An ECM answer

```
shipAttackedWithMissile -> handler -> ecmDueTick = tick + (12 - accuracy)/4 s
  -> stepEcm at the due tick: World.ecmBlasts += blast
  -> pulses at +60 .. +240: shipHitByECM to missiles, noticeECM to ships
  -> missile handler -> missileEnds{plain} -> killShip, no damage around it
```

## Scaling Considerations

| Scale | What matters |
|---|---|
| A duel | nothing |
| Full anarchy, 152 ships | blast is a linear walk per detonation, ECM a linear walk per pulse: both small beside the collision pass |
| Store near 256 | launches refused, debris gate closed; must be deterministic, not fast |

1. **First limit:** draw calls and the plume history, not the simulation `[A]`.
2. **Second:** AI events per tick, if every ECM pulse went to every ship. Section 5 avoids it.

## Anti-Patterns

### A missile as a `"ship"` with a special class
**Why wrong:** `src/sim` compares `kind` with `"ship"` on 53 lines, and most would pick it up: escorts, holds, departures, repopulation counts. **Instead:** the `"missile"` kind and the list in 2.6.

### Damage applied where the missile detonates
**Why wrong:** it bypasses the ledger's order, reactions and death handling. **Instead:** records only.

### A second lock for missiles
**Why wrong:** Oolite's one primary target drives ident, missiles, alert and the threat assessment; two would drift apart. **Instead:** `identTarget` plus a status.

### Reading pylons from the combat state
**Why wrong:** two owners of the load; a refused commit would duplicate or lose a missile. **Instead:** the facts of the step.

### Loads first, ECM later
**Why wrong:** the supplies term, the responses and the station handlers all assume both. The tripwire exists for this. **Instead:** one phase.

---

## Integration Points

### Internal boundaries

| Boundary | Communication | Note |
|---|---|---|
| Steering to launch | `ctx.fireMissile?.()` | optional; absent, nothing draws |
| AI handler to blast | new control call, then `missileEnds` | first request wins |
| World to combat step | `missileEnds`, `ecmBlasts` | transient; hashed |
| Sim to profile | `missileLaunched`, `fuelBurned` | one commit per event |
| World to render | contacts, no ids | plume history is open |

`snapshotWorld` must refuse non-empty `launchQueue` and `missileEnds`, as it does `fireQueue`.

### Frozen harness

The 20-seed run never passes `collisions`, `internalDamage` or `ejection`. Missile content must arrive as another optional fact, so an absent one leaves the run identical. Decide in the NPC phase whether the run then turns missiles on. Changing thresholds or detectors needs the owner's trailer.

### Where Wegolite diverges

| # | Divergence | Reason |
|---|---|---|
| D1 | Blast position up to one tick late | event drain after the move |
| D2 | Launch when all ships have moved, in id order | one drain point |
| D3 | ECM pulses on exact ticks | integer clock |
| D4 | A full store refuses a launch | cap 256 against Oolite's 2,048 |
| D5 | Spread and intercept-coordinate priorities cut | off by default; no cloaking |
| D6 | `shipHitByECM` not delivered to ships | no handler reads it |

---

## Suggested build order

Phase numbers continue from 33. Each phase is as small as its consumer allows.

| Phase | Content | Needs | Why here |
|---|---|---|---|
| **34. Snapshot v7, save v8, content** | Section 7 fields with no producer; typed pylons and hardened missile in profile, save and F3; vendored missile assets; `has_ecm`, launch position, load time; tripwire (b), (f) amended; seams guard | none | the only bump, both formats at once; goldens must not move |
| **35. Missile flight and blast** | Entity, tree, tracking, launch path, blast records, kill branch, the 2.6 list, hull drawing and scanner blip; launched only by tests. Draw calls re-measured | 34 | everything else needs a working missile |
| **36. Player missiles** | Pylon state, t, Shift+T, y, u, m, HUD icons, messages, "Target lost.", LT bar colours | 35 | first visible result; no NPC fires back |
| **37. ECM and the player's E.C.M.** | Blast list, pulses, both missile responses, energy drain, key e | 35 | the NPC phase needs it; testable against the player's own missiles |
| **38. NPC missiles and ECM** | Loads, launch decision, responses, station handlers, timers, D-29 term, tripwire retired | 35, 37 | must be one phase (8.2) |
| **39. Player injectors** | Section 6.4 | 34 | independent; may run beside 35 to 38 |
| **40. Targeting equipment** | Multi-targeting, scanner targeting, target memory | 36 | extends its state |
| **41. Exhaust plumes** | Plume layer for player, NPCs and missiles | 35, 39 | missile hulls and the injector look |
| **42. Milestone acceptance** | Reruns of the acceptance, traffic and ejection runs, browser stories, FIDELITY walk | all | |

**Order constraints.** 34 first, always. 37 before 38, never after. 36 and 37 can swap or run side by side, but both edit `combat/step.ts` and `combat/state.ts`. 39 is the best filler if the missile chain waits.

**Folded todos.**

| Todo | Phase | Reason |
|---|---|---|
| `v2.5-test-gaps` | 34 | the todo asks for the first phase that touches `sim/world/`; raise the `ai-cadence` timeout first |
| `companion-run-docked-floor` | before 38 | the floor must be fixed and committed alone before any run, and 38 is the first phase likely to force one |
| `target-lost`, `lt-bar-colours` | 36 | same files |
| `ship-exhaust-plumes` | 41 | |
| `npc-variant-family-instancing` | 35, measure only | trigger fires; see section 10 |

### Which phases need deeper research

| Phase | Depth | Questions |
|---|---|---|
| 35 | **deep** | order of detonation against lasers and movement; missile wreckage (3.4); tracking oracle; a launcher hit by its own blast |
| 38 | **deep** | launch rate against the reference; load and ECM draws per role; effect on the soak runs |
| 41 | **medium** | trail history without entity ids; blending in the HDR route; cost at 152 ships |
| 37 | light | pulse tick; order of pulse against launch |
| 39 | light | slow-down ramp; readers of "above maximum speed" |
| 34, 36, 40, 42 | none or light | known patterns |

---

## Not verified

- The red `target_sensitive_rgba` and the reticle's text were read in the plist and the declarations only, not in the drawing code.
- A launcher hit by its own missile: Oolite's reaction was not traced.
- Current draw calls are taken from `docs/PERFORMANCE.md`, not re-measured.

## Sources

- Wegolite at `609dc18a`: the files cited above; `docs/PERFORMANCE.md`; `FIDELITY.md` rows E-194, E-341, E-373; the todos in `.planning/todos/pending/`.
- Oolite at `7437f22`: `ShipEntity.m`, `PlayerEntity.m`, `PlayerEntityControls.m`, `OOECMBlastEntity.m`, `OOExhaustPlumeEntity.m`, `HeadUpDisplay.m`, `Universe.m`, `oolite-priorityai.js`, `oolite-missileAI.js`, `oolite-populator.js`, `shipdata.plist`, `keyconfig.plist`, `descriptions.plist`.

---
*Architecture research for: Wegolite v2.6 Missiles and ECM*
*Researched: 2026-12-23*
