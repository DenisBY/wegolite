# Phase 34: the tables for Phase 35

**Written by:** plan 34-06, Task 3.
**Wegolite source:** commit `d208efdd`, the last code commit of plan 34-06. Every `path:line` below is a line of that commit.
**Oolite source:** the local checkout at pin `7437f22`. Every Oolite line below was opened in that checkout for this document. Nothing was run in Oolite: these are facts read in the source, not measurements.

Phase 35 builds the missile's flight and blast from this file. It can decide each site without searching again. A later commit moves line numbers; rerun the search commands of sections 1 and 2 and compare before relying on a number.

**Oolite paths.** `SE` = `src/Core/Entities/ShipEntity.m`, `PE` = `src/Core/Entities/PlayerEntity.m`, `SAI` = `src/Core/Entities/ShipEntityAI.m`, `STN` = `src/Core/Entities/StationEntity.m`, `DOCK` = `src/Core/Entities/DockEntity.m`, `UNI` = `src/Core/Universe.m`, `pAI` = `Resources/Scripts/oolite-priorityai.js`, `mAI` = `Resources/AIs/oolite-missileAI.js`, `SD` = `Resources/Config/shipdata.plist`.

**What a missile is in Oolite.** A `ShipEntity` (`isShip = YES`, `SE:202`), built by `newShipWithRole:` in `fireMissileWithIdentifier:andTarget:` (`SE:10563-10690`). The standard record (`SD:2680-2721`): `energy_recharge_rate = 0` (`SD:2684`), `forward_weapon_type = "WEAPON_NONE"` (`SD:2687`), `max_energy = 5` (`SD:2701`), roles `missile EQ_MISSILE` (`SD:2708`), `scan_class = "CLASS_MISSILE"` (`SD:2709`), `thrust = 250` (`SD:2718`), `unpiloted = yes` (`SD:2719`), `cargo_type = "CARGO_NOT_CARGO"` (`SD:2683`). The hardened record (`SD:2054-2084`) is `like_ship` the standard one with roles `missile EQ_HARDENED_MISSILE` (`SD:2083`). Its owner is the launcher (`SE:10656-10659`), it joins no group ("We don't want real missiles in a group", `SE:10642`), and its AI is the six priorities of `mAI:49-83` with the five handlers of `pAI:4965-4970`.

**Gaps.** A fact that was looked for and not settled is written as a gap in its row and listed again at the end of its section. A gap is never a guess.

## 1. Sites that decide on the kind of a body

The kinds are `ENTITY_KINDS` and `BODY_KINDS` in `src/sim/world/ids.ts`. The searches ran at `d208efdd` over `src` with `-g '*.ts'`:

```bash
K='(planet|sun|station|buoy|player|ship|cargo|missile|wreckage)'
rg -n "kind (===|!==) \"$K\"" src -g '*.ts'                                                       # 99 lines
rg -n "case \"$K\"" src -g '*.ts'                                                                 # 21 lines
rg -n "\b(ENTITY_KINDS|BODY_KINDS)\b|\bkinds: (\[|TEST_)|kinds\.includes|readonly BodyKind\[" src -g '*.ts'   # 15 lines
```

Together 135 lines in 51 files, the same counts as at `9a6bd43e`, where the plan was written. Each line is in exactly one row below.

Another 32 lines have the form `kind: "(K)"` (`rg -n "kind: \"$K\"" src -g '*.ts'`). They build or type a value and decide nothing, so they have no row; rule (d) of `tests/guards/v26-seams-tripwire.test.ts` fails on the first of them that builds a missile under `src/sim/`.

**Verdicts.**

- **yes**: a missile must take part. Phase 35 changes the site and leaves a test that steps a full world.
- **yes (already)**: the site already lets a missile through. Phase 35 changes nothing and leaves a test that shows it.
- **own branch**: neither the ship's path nor the others' fits. Phase 35 writes a branch for the missile.
- **no**: a missile must stay out. The site stays as it is.
- **not a body kind**: the line compares the kind of something else (a compass mode, a contact, a blocker, a target, a record). A missile never reaches the comparison as a body.

### 1.1 A missile must take part

| Sites | Function | What the site does today | Missile | Reason, with the Oolite line |
|---|---|---|---|---|
| `src/sim/combat/step.ts:890` | `resolveShotHits` | The laser's candidates are the live bodies that can collide, of kind ship or cargo. | **yes** | A missile can be shot down. Oolite's laser takes any ship that can collide (`UNI:5578`), and a missile has 5 energy (`SD:2701`). An unfused missile is kept out by `canCollide` (`SE:1870-1873`), not by this gate. |
| `src/sim/combat/collide.ts:521` | `gatherColliders` | The colliders are ships and cargo. | **yes** | "missiles are SUPPOSED to collide" (`SE:5906-5907`). Once fused (`SE:1870-1873`) a missile collides as any ship (`SE:11003-11005`, `collideWithShip:` at `SE:11020`). |
| `src/sim/combat/collide.ts:525` | `gatherColliders` | A ship takes its hull mass by spec key, anything else its debris mass. | **yes** | The missile must take the ship's side of this test: its mass comes from its hull record (`ships-missile-hulls`, plan 34-11), never from the debris model. Same Oolite lines as the row above. |
| `src/sim/combat/collide.ts:724` | `resolveCollisions`, the corridor box | Only a ship has a hull box to test against the docking corridor. | **yes** | The corridor test takes any ship (`DOCK:604-607`). See `departure.ts:708` below for what follows. |
| `src/sim/combat/ident.ts:110` | `isTargetableEntity` | The ident and the target scan take a live ship or cargo. | **yes** | The player targets any ship that can collide and is drawn (`UNI:5661`, `UNI:5691`). Phase 36 locks through it; Phase 35 opens the gate. |
| `src/sim/combat/ledger.ts:390` | `applyLedger`, stellar contact | Contact with the planet or the sun kills a ship or cargo. | **yes** | Any ship that touches a stellar body is destroyed (`SE:11006-11007`). The comment at `:388-389` already asks for the missile. |
| `src/sim/combat/ledger.ts:544` | `applyLedger`, the target gate | Damage is applied to a ship or cargo; a wreck is never a target. | **yes** | `takeEnergyDamage` takes energy from any ship (`SE:11418-11431`). A missile is shot down by a laser and is reached by another missile's blast, which hits every ship in range but itself (`SE:7606-7643`). |
| `src/sim/combat/ledger.ts:548` | `applyLedger`, hit heat | Two tests on one line: the record's damage kind is `"laser"` (not a body kind, see table 2) and the target is a ship. | **yes** | Oolite warms any ship on any energy hit (`SE:11431-11440`). With 5 energy only a far blast leaves a missile alive to be warmed; port the rule and do not write a special case. |
| `src/sim/combat/heat.ts:594`, `src/sim/combat/ledger.ts:475` | `stepShipHeat`, `applyLedger` (heat record) | The sun heats ships only, and only a ship takes the heat damage. | **yes** | Oolite heats every ship that is no subentity (`SE:2231-2272`). The effect is reachable only close to the sun. A cut is allowed only with a FIDELITY.md row; both sites take the same verdict. |
| `src/sim/world/drift.ts:230` | `stepShipDrift` | Only a ship's velocity is braked and applied. | **yes** | The launch velocity is the launcher's forward speed plus 250 m/s (`SE:10578`, `SE:10632`) and is braked by the missile's own thrust every frame (`SE:5817-5823`, thrust 250 at `SD:2718`). Without this gate a missile hangs where it was spawned. |
| `src/sim/world/debris.ts:1163` | `blastFrom` | The momentum of an explosion pushes a ship by its hull mass. | **yes** | Oolite pushes every ship in space within range (`SE:7686-7687`, called at `SE:8123-8126`). The missile takes the hull-mass side of the test. |
| `src/sim/world/contacts.ts:71` | `npcContacts` | Only a ship becomes a scanner contact. | **yes** | A missile is on the scanner in a colour of its own (`case CLASS_MISSILE: return missile_color`, `SE:5663-5664`), so it needs a contact kind of its own. Gap: the value of `missile_color` was not looked up. |
| `src/sim/world/departure.ts:708`, `src/sim/world/retire.ts:53` | `captureDockingShips`, `retireShip` | A ship that is 90 % inside the lane is taken in: retired as docked, with no explosion. `retireShip` refuses every kind but a ship. | **yes** | Oolite pulls in any ship (`DOCK:604-607`, `DOCK:711-714`, `DOCK:776-783`), and `enterDock:` removes it without an explosion (`SE:11706-11718`). So a missile that flies into the slot ends without a blast. `:708` calls `retireShip`, so both sites take the same verdict. A cut is allowed only with a FIDELITY.md row; then both are **no**. |
| `src/sim/world/departure.ts:1272` | `witchspaceBlocker` | A ship is weighed as a jump blocker by its compiled mass. | **yes** | Oolite weighs every ship but the jumper (`SE:12519-12521`, the test at `SE:12528`). It is harmless in practice: the missile is small. Gap: the missile's mass was not computed. |

### 1.2 The missile needs a branch of its own

| Sites | Function | What the site does today | Missile | Reason, with the Oolite line |
|---|---|---|---|---|
| `src/sim/world/entity.ts:438` | `canCollide` | A dead body, a wreck and a pod in tow cannot collide. | **own branch** | The fuse: a missile younger than 0.25 s cannot collide (`SE:1870-1873`), which is 30 ticks from `spawnTick`. The function takes only the entity today, so it needs the tick. Its callers are the laser candidates (`step.ts:889`), the ident scan (`ident.ts:260`), the colliders (`collide.ts:520`), the stellar contact (`stellar.ts:94`), the proximity facts (`proximity.ts:394`) and the docking capture (`departure.ts:717`), so an unfused missile also cannot be shot, locked, docked or burnt by the sun. |
| `src/sim/world/kill.ts:204` | `killShip` | Any kind but a ship is only marked dead; cargo and a wreck also blast their debris. | **own branch** | The missile's AI ends it with `ship.explode()` (`pAI:3787-3789`, `mAI:104`, the last line of `pAI:5733-5770`), which is `takeEnergyDamage` with nobody responsible (`src/Core/Scripting/OOJSShip.m:3123-3125`). A missile that is shot or rammed dies in the same `takeEnergyDamage`, with its attacker (`SE:11557-11562`). Either way it is `getDestroyedBy:` then `becomeExplosion` (`SE:7768-7773`) with the ordinary momentum push (`SE:8123-8126`). Only the detonation deals energy damage, and it does so before the explosion (`dealEnergyDamage` in `pAI:5733-5770`). Gaps: whether a missile throws wreckage (`n_alloys` from the mass at `SE:7916`, used at `SE:8044`) was not settled; its `explosion_type` is authored (`SD:2686`) and its effect was not traced. |
| `src/app/hud-model.ts:193` | `buildContacts` | A cargo contact becomes the cargo blip; every other contact becomes a ship blip coloured by `shipContactKind`. | **own branch** | The comparison is on the kind of a scanner contact. A missile contact (see `contacts.ts:71`) needs a blip kind of its own for `missile_color` (`SE:5663-5664`). |

### 1.3 The site already lets a missile through

| Sites | Function | What the site does today | Missile | Reason, with the Oolite line |
|---|---|---|---|---|
| `src/sim/combat/alert.ts:193`, `src/sim/world/view-impl.ts:802` | `hasHostileTarget`, `entityHasHostileTarget` | A body of kind missile, or of the missile's scan class, is always hostile to its target. `alert.ts` is asked about a target already known to be the player; `view-impl.ts` first asks whether the target is a ship. | **yes (already)** | "missiles are always fired against a hostile target" (`SE:6436-6438`). |
| `src/sim/world/departure.ts:998`, `src/sim/world/departure.ts:999` | `occupantMassOf` | A ship and a missile in the docking corridor are weighed by their compiled mass. | **yes (already)** | Oolite counts every ship above 1000 mass against a launch (`DOCK:931`). `:999` names the missile. |
| `src/sim/ai/pilots/test-pilot.ts:44`, `src/sim/ai/pilots/test-pilot.ts:97` | `TEST_PILOT_SCAN_KINDS`, `seek` | The test pilot scans for every kind but cargo and wrecks; the list names the missile (`:51`). | **yes (already)** | Oolite's scan skips only non-ships, rocks and cargo (`SE:8486-8493`). |
| `src/sim/ai/priority/behaviours.ts:119`, `src/sim/ai/priority/comms.ts:213`, `src/sim/ai/priority/configurations.ts:247`, `src/sim/ai/priority/helpers.ts:599`, `src/sim/ai/priority/responses.ts:125` | `isShipEntity`, `isShipBody`, `isShip` | Oolite's `isShip`: any body but the planet and the sun. | **yes (already)** | A missile is a ship to the script (`isShip = YES`, `SE:202`). Phase 35 checks that every caller of the five predicates wants a missile to answer true. |
| `src/sim/world/ids.ts:151`, `src/sim/world/ids.ts:158`, `src/sim/world/ids.ts:161`, `src/sim/world/ids.ts:172` | `ENTITY_KINDS`, `EntityKind`, `BODY_KINDS`, `BodyKind` | The two lists and their types. Both name the missile. | **yes (already)** | No Oolite line applies: this is Wegolite's own vocabulary. |
| `src/sim/world/sanitize.ts:121`, `src/sim/world/sanitize.ts:1158`, `src/sim/world/snapshot.ts:48`, `src/sim/world/snapshot.ts:2473`, `src/sim/world/world.ts:40`, `src/sim/world/world.ts:1033` | imports, `sanitizeEntity`, `parseEntity`, `domainRefusal` | Membership in `ENTITY_KINDS`: the sanitizer, the snapshot parser and the spawn gate accept the kind. | **yes (already)** | No Oolite line applies: closed-vocabulary tests of Wegolite's own list. Plan 34-03 adds the missile's fields to the same three places. |
| `src/sim/world/view-impl.ts:970`, `src/sim/world/view.ts:131`, `src/sim/ai/priority/engine.ts:379` | `scan`, `ScanFilter`, `nearestStation` | A scan may be narrowed to a list of kinds; the caller chooses the list. `engine.ts:379` asks for stations. | **yes (already)** | The filter itself passes a missile whenever the caller names it. Oolite's scan takes every ship (`SE:8448-8483`). |
| `src/sim/world/ship-field.ts:269` | `blockageMassOf` | Cargo and a wreck weigh their debris mass; every other kind its compiled mass by spec key. | **yes (already)** | The missile takes the last branch once its mass is in the list. It mass-locks the torus as in Oolite (`case CLASS_MISSILE`, `PE:3054-3060`). |

### 1.4 A missile must stay out

| Sites | Function | What the site does today | Missile | Reason, with the Oolite line |
|---|---|---|---|---|
| `src/sim/combat/step.ts:480` | `drainFireQueue` | Only a ship fires a queued laser shot. | **no** | A missile has no weapon (`SD:2687`). |
| `src/sim/combat/step.ts:612` | `rechargeShips` | A ship's energy recharges. | **no** | The missile's rate is 0 (`SD:2684`), so the pass would write nothing. |
| `src/sim/combat/step.ts:669` | `coolShips` | A ship's four weapon temperatures cool. | **no** | A missile has no weapon to heat (`SD:2687`). |
| `src/sim/combat/step.ts:1182` | `hasAi` | A hit's events go only to a ship with an AI. | **no** | The missile's handler set has no handler for `shipBeingAttacked`, `shipAttackedOther` or the unsuccessful attack (`pAI:4965-4970`), so posting them would only spend the tick's event budget. See table 2 for who is told about a blast. |
| `src/sim/combat/collide.ts:950`, `src/sim/combat/collide.ts:953`, `src/sim/combat/scoop.ts:163`, `src/sim/world/step.ts:690` | `takeInTow`, `canScoop`, `towPod` | A pod or a capsule is scooped by a ship with a scoop. | **no** | A missile is no cargo (`CARGO_NOT_CARGO`, `SD:2683`, refused at `SE:11195-11196`) and scoops nothing. |
| `src/sim/combat/kill-credit.ts:47` | `killVictimOf` | Cargo is worth the debris bounty, every other victim its own bounty. | **no** | The ship's side already serves: a shot missile counts as a kill (`SE:1527-1530`) and carries no bounty; `collectBountyFor:` lowers the award only for cargo, buoys and rocks (`PE:6071-6079`). |
| `src/sim/combat/ledger.ts:586`, `src/sim/world/kill.ts:136`, `src/sim/world/kill.ts:148` | `creditedKiller`, `creditOf`, `notifyKill` | Only the player or a ship is credited with a kill and told of it. | **no** | The responsible party of a blast is the missile's owner, not the missile (`becauseOf:[self owner]`, `SE:7639-7640`), so the record must carry the launcher and these gates stay. With the owner gone Oolite makes the missile itself responsible (`SE:7641-7642`); the ROADMAP's Phase 35 criterion 3 gives the kill to the launcher also then, so Phase 35 decides this case and tests it. |
| `src/sim/ai/priority/behaviours.ts:323`, `src/sim/ai/priority/behaviours.ts:325`, `src/sim/ai/priority/conditions-pirate.ts:416`, `src/sim/ai/priority/configurations.ts:562`, `src/sim/ai/priority/configurations.ts:582`, `src/sim/npc/target.ts:64` | `behaviourApproachDestination`, `conditionHasSelectedPlanet`, `configurationSelectShuttleDestination`, `targetBody` | The line asks whether a body is the planet or the sun. | **no** | A missile is neither (`pAI:2743-2746`, `pAI:1870`, `pAI:4282`, `pAI:4306`; a target must be a ship, `SE:6432-6434`). |
| `src/sim/ai/priority/engine.ts:380`, `src/sim/ai/priority/helpers.ts:114`, `src/sim/ai/priority/responses.ts:871`, `src/sim/npc/proximity.ts:149`, `src/sim/world/view-impl.ts:555`, `src/sim/world/view-impl.ts:712`, `src/sim/world/view-impl.ts:714`, `src/sim/world/departure.ts:1004` | `nearestStation`, `isStation`, `standardShipWitchspaceBlocked`, `proximityAlertFor`, `createWorldView`, `occupantMassOf` | The line asks whether a body is a station or a buoy. | **no** | A missile is neither. At `proximity.ts:149` the missile is kept out one line later, by `isCrewed`: a ship without a pilot is not alarmed (`SE:6108-6109`, `SE:6116`), and it never avoids a collision (`SE:5906-5907`). |
| `src/sim/ai/priority/helpers.ts:397`, `src/sim/ai/priority/helpers.ts:398`, `src/sim/ai/priority/helpers.ts:399` | `primaryRoleIn` | The player, a station and a buoy have a role by their kind; every other body by its `role`. | **no** | The missile takes the last branch with a role of its own (`SD:2708`, `SD:2083`), so Phase 35 gives the entity that role and changes nothing here. |
| `src/sim/ai/priority/helpers.ts:804` | `isDerelict` | A hulk or a wreck is derelict. | **no** | A missile is no hulk (`isHulk`, `SE:7702-7705`). |
| `src/sim/world/departure.ts:497`, `src/sim/world/departure.ts:687`, `src/sim/world/departure.ts:767`, `src/sim/world/departure.ts:1122`, `src/sim/world/departure.ts:1334`, `src/sim/world/departure.ts:1478`, `src/sim/world/departure.ts:1557`, `src/sim/world/departure.ts:1596` | `dockingInstructionsFor`, `stepLandings`, `endLaunches`, `launchFromStation`, `exitSystemFor`, `suggestWormhole`, `enterWormholeFor`, `stepWormholes` | Only a ship asks for docking instructions, lands, is launched by the station, or jumps. | **no** | A missile is unpiloted (`SD:2719`) and its AI only flies at its target or ends (`mAI:49-83`). It does none of these. |
| `src/sim/world/abandon.ts:300`, `src/sim/world/escort-order.ts:62`, `src/sim/world/control-impl.ts:550`, `src/sim/world/requests.ts:433` | `crewRuleOf`, `escortsOf`, `joinGroup`, `offerEscort` | Escorts and groups: only a ship is a mother, an escort or a member. | **no** | A real missile joins no group (`SE:10642`). Its owner is its launcher (`SE:10656-10659`), exactly as an escort's is its mother, so the kind test at `escort-order.ts:62` is what keeps a missile from being counted as an escort of its launcher. Keep it. |
| `src/sim/world/offence.ts:171`, `src/sim/world/station-responder.ts:258`, `src/sim/world/control-impl.ts:300` | `isOfficer`, `worldStationContext` (mark), `liveShip` (the target of `markOffender`, `reduceOffence`, `markTargetForFines`) | Only a ship is an officer, is marked as an offender or is fined. | **no** | The offence of a blast is the launcher's (`broadcastHitByLaserFrom:hunter` with the owner as `hunter`, `SE:11468-11478`). Shooting a missile is no offence: `CLASS_MISSILE` is not in the list of `SE:12289`. |
| `src/sim/world/capsule.ts:48`, `src/sim/world/pod-fit.ts:50`, `src/sim/world/doppelganger.ts:139`, `src/sim/world/population/repopulate.ts:120` | `isEscapeCapsule`, `npcHasEscapePod`, `liveDoppelgangerId`, `liveShipsOfRole` | Crew, pods, the player's abandoned ship and the census of ships by role. | **no** | A missile has no pilot (`SD:2719`) and no pod, and it is no traffic: a missile counted as a ship would change the repopulation. |
| `src/sim/world/control-impl.ts:471`, `src/sim/world/control-impl.ts:518`, `src/sim/world/requests.ts:206` | `writeShared`, `noteDistraction`, `postDistress` | Messages between AIs go only to a ship (or the station). | **no** | The missile's handler set answers none of them (`pAI:4965-4970`). Oolite's distress call goes to every scanned ship (`SAI:683-730`); a missile would ignore it. |
| `src/sim/world/step.ts:586` | `stepSelfDestructs` | A ship with a due self-destruct tick is killed. | **no** | A missile's own end is `ship.explode()` from its AI (`pAI:3787-3789`), not a timer on the entity. |
| `src/sim/combat/collide.ts:720`, `src/sim/combat/collide.ts:782`, `src/sim/world/contacts.ts:150`, `src/sim/world/debris.ts:1010`, `src/sim/world/debris.ts:1165`, `src/sim/world/departure.ts:1001`, `src/sim/world/departure.ts:1002`, `src/sim/world/departure.ts:1276`, `src/sim/world/kill.ts:207`, `src/sim/world/kill.ts:211`, `src/sim/world/step.ts:546`, `src/sim/world/step.ts:547`, `src/sim/world/step.ts:552`, `src/sim/world/view-impl.ts:157` | the cargo and wreck sides of `resolveCollisions`, `debrisContacts`, `dockDebrisPiece`, `blastFrom`, `occupantMassOf`, `witchspaceBlocker`, `killShip`, `stepDebris`, `commodityFact` | The line asks whether a body is cargo or a wreck, to give it the debris path. | **no** | A missile is neither: it is not cargo (`SD:2683`) and not wreckage (a wreck cannot collide, `SE:1865-1868`; a missile must). Its ship-side partner line, where there is one, has its own row above. |
| `src/sim/world/debris.ts:81` | a comment | The line is prose in a file header that quotes `kind === "ship"`. | **no** | It decides nothing. No Oolite line applies. |

### 1.5 Not a body kind

| Sites | Function | What the line compares | Missile | Reason, with the Oolite line |
|---|---|---|---|---|
| `src/app/hud-model.ts:113`, `src/app/hud-model.ts:115`, `src/render/hud/draw.ts:733`, `src/render/hud/draw.ts:743`, `src/sim/world/aegis.ts:82`, `src/sim/world/aegis.ts:84`, `src/sim/world/aegis.ts:105`, `src/sim/world/aegis.ts:107` | `bodyFor`, `drawCompass`, `nextCompassMode`, `resolveCompassTarget` | The compass mode or the compass target. | **not a body kind** | Oolite's compass modes (`COMPASS_MODE_PLANET`, `COMPASS_MODE_STATION`, `PE:4635-4640`). No missile is a compass target. |
| `src/render/hud/draw.ts:481`, `src/render/hud/draw.ts:483`, `src/render/hud/draw.ts:486`, `src/render/hud/draw.ts:496` | `scannerContactColor` | The kind of a HUD contact. | **not a body kind** | The switch has no default, so the contact kind that `hud-model.ts:193` adds for a missile fails the typecheck here until it has a case with `missile_color` (`SE:5663-5664`). |
| `src/app/session/hyperspace-controller.ts:220`, `src/app/session/hyperspace-controller.ts:226` | `createHyperspaceController` | The kind of the body that blocks the player's jump: ship, buoy, beacon or station. | **not a body kind** | Oolite prints the blocker's name (`PE:6549-6554`). A missile that blocks arrives here as `"ship"`, when `departure.ts:1272` and the player's own search weigh it. |
| `src/sim/ai/pilots/flight-script.ts:145`, `src/sim/ai/pilots/flight-script.ts:204` | `scriptGoalMetric`, `start` | The name of the test pilot's flight script. | **not a body kind** | No Oolite line applies: the flight script is Wegolite's own test pilot. |
| `src/sim/ai/priority/configurations.ts:285`, `src/sim/ai/priority/configurations.ts:292`, `src/sim/ai/priority/configurations.ts:341` | `keepAggressiveTarget`, `configurationAcquireCombatTarget` | The kind of the AI's held target: a ship, a wormhole or none. | **not a body kind** | A missile that an NPC targets is a `"ship"` target here, as in Oolite, where a target is any ship (`SE:6432-6434`). |
| `src/sim/world/eject.ts:202`, `src/sim/world/threat.ts:158`, `src/sim/world/population/spawn.ts:626` | `recoil`, `shipThreatAssessment`, `buildGroupSpawn` | The kind of the dumper of a pod, of a hull's pilot, and of a repopulation entry. | **not a body kind** | A missile dumps no cargo, has no pilot (`SD:2719`) and is no repopulation entry. |
| `src/sim/world/contacts.ts:190` | `cargoContacts` | The kind of a debris contact: `"cargo"` or `"hidden"`. | **not a body kind** | The contact was built by `debrisContacts` (`contacts.ts:150`), which takes cargo and wrecks only, so no missile reaches the line. No Oolite line applies. |

### An id check that Phase 35 decides on

- **`nav.targetId` and `ownerId` of a restored entity.** The snapshot parser bounds both to a uint32 and checks neither against the snapshot's own `nextId`, so a forged snapshot can name an id that no entity has had yet, and that a later spawn then takes. This holds for every entity kind since before Phase 34, and no player save holds a world. A missile steers by its target and answers to its owner, so Phase 35 decides whether a missile needs the check. The E.C.M. blasts have it for their owner (`ecmBlastOwner` in `src/sim/world/snapshot.ts`). Noted by the code review of Phase 34 (`34-REVIEW.md`, "Not fixed", Codex 2).

### Gaps of section 1

- The value of `missile_color` (the scanner colour of `SE:5663-5664`) was not looked up.
- The missile's mass was not computed, so "tiny" at `departure.ts:1272` and whether it reaches the 1000 of `DOCK:931` rest on the size of the model, not on a number.
- Whether a destroyed missile throws wreckage in Oolite (`SE:7916`, `SE:8044`) was not settled. It decides the missile's branch of `kill.ts:204` and the entity count. The research flags it for the headless reference (`.planning/research/ARCHITECTURE.md` section 3.4).
- What the missile's authored `explosion_type` (`SD:2686`) draws was not traced.
- The order of a laser hit and a detonation in one Oolite frame depends on the update order and was not measured (`.planning/research/ARCHITECTURE.md` section 3.2).

## 2. Consumers of a hit

The search ran at `d208efdd`:

```bash
rg -l '\b(HitRecord|HitReaction|DamageKind|shipHit|shipDestroyed|shipAttacked|shipAttackedOther|shipBeingAttackedUnsuccessfully)\b' src -g '*.ts'   # 28 files
```

28 files, the same count as at `9a6bd43e`. Each file is in exactly one row.

**The two identities of a blast.** Oolite calls `takeEnergyDamage:damage from:self becauseOf:[self owner]` for every ship in range (`SE:7606-7643`): `from` is the missile, `becauseOf` its launcher. Wegolite's `HitRecord` has one `source`. Every row below says which of the two a consumer needs.

**What a blast does to its victims in Oolite.** Read in `SE:11418-11574` (any ship), `PE:5599-5697` (the player) and `STN:1116-1155` (a station):

| Behaviour | For a blast | Oolite line |
|---|---|---|
| Energy damage | Yes: `energy -= amount` for any ship. The player's shields take it first, the side chosen by the position of `from`, the missile. | `SE:11431`; `PE:5627-5628`, `PE:5634-5637`, `PE:5646-5662` |
| Heat of the hit ship | Yes, for every energy hit, the player included. | `SE:11431-11440`; `PE:5668-5677` |
| Owner filter | Yes: a victim owned by the responsible ship has no hunter, so no offence, no reaction and no credit. | `SE:11454-11465` |
| Offence broadcast | Yes, against the launcher. | `SE:11477-11478`; `PE:5641-5644` |
| Aggressor and found target of the victim | The launcher. | `SE:11474-11475` |
| `shipBeingAttacked` (Wegolite's `shipAttacked`) | An NPC victim is told the launcher, and only while it has energy left. The player's script is told the missile. | `SE:11481-11483`, `SE:2692`; `PE:5630` |
| `shipAttackedOther` | For an NPC victim it goes to the launcher. For the player as victim it goes to the missile, not to its launcher, and the missile's handler set has no handler for it, so nobody acts on it. | `SE:2693-2694`; `PE:5631-5632`; `pAI:4965-4970` |
| Abandonment roll | Yes, the same test after any energy hit that leaves the ship alive. | `SE:11564-11572` |
| Kill credit | The launcher: `noteTargetDestroyed:` on the hunter and `getDestroyedBy:other`. With the owner gone the missile itself is `becauseOf`. | `SE:11557-11562`, `SE:8806-8808`; `PE:5683-5689`; `SE:7641-7642` |
| The station | The friend test, the offender mark and the police launch read `other`, the launcher. The main station never dies of it. | `STN:1116-1155`; `SE:11559` |
| Near miss and missed-shot counter | No: both belong to a laser shot. | `SE:10234`, `SE:10450` |
| A dead or ejected player | Skipped. | `PE:5607-5610` |
| The fireball | One explosion cloud at the missile, sized by the blast radius. | `SE:7651-7658` |

**The files.**

| File | What it reads today | What it must do for a blast | Phase |
|---|---|---|---|
| `src/sim/events.ts` | Declares `DamageKind` (`"laser"`, `"scrape"`, `"stellar"`, `"heat"`), `shipHit`, `shipDestroyed` and the death cause that carries a `DamageKind`. | A damage kind for the blast, added to the union and to its doc. Every `switch` and comparison on a `DamageKind` then needs a look: `ledger.ts`, `death.ts`, `probe.ts`. | 35 |
| `src/sim/combat/ledger.ts` | Declares `HitRecord` (one `source`, one `sourcePosition`), `HitReaction` (`kind` is the literal `"laser"`) and `LethalHit`; `applyLedger` applies the records; `creditedKiller` credits the player or a ship. | Energy damage: apply the blast as a laser record is applied, the player's shield side from the missile's position (`sourcePosition`). Hit heat: the test `record.kind === "laser"` at `:548` must admit the blast. `HitReaction.kind` must admit the blast, or no consumer of a reaction ever sees one. The record must carry both identities: the missile for the shield side and the cause of death, the launcher for credit, offence and anger. `byOwner` applies as for a laser. | 35 |
| `src/sim/combat/step.ts` | `resolveShots` builds the laser records and calls the ledger; `postCombatReactions` and `postHitReaction` turn reactions into the offence broadcast, the abandonment roll, `shipAttacked` and `shipAttackedOther`; near misses post `shipBeingAttackedUnsuccessfully` and move the missed-shot counter. | Build the blast's records. Offence broadcast: yes, against the launcher. Abandonment roll: yes. `shipAttacked` to an NPC victim names the launcher. `shipAttackedOther`: to the launcher for an NPC victim; for the player as victim Oolite tells the missile, which ignores it, so the launcher gets none. Near miss and missed-shot counter: no. `postCombatReactions` posts the near misses before each hit by ascending aggressor (`postMissesBefore`), which assumes hits in ascending aggressor order; a blast's reactions are not in that order, so they must be handled outside that merge. | 35 |
| `src/sim/world/abandon.ts` | `shouldAbandon` reads a `HitReaction`: the energy left and the damage asked. | The roll applies to a blast unchanged, once `HitReaction` admits the kind. The hit's ordinal per victim and tick keeps the draws apart when a laser and a blast hit one ship in one tick. | 35 |
| `src/sim/world/kill.ts` | `killShip` posts `shipDestroyed`, settles the credit (`creditOf`) and tells the killer (`notifyKill`). | A victim of a blast dies by the ordinary path with the launcher as killer. The missile's own death is the branch of `kill.ts:204` in table 1. | 35 |
| `src/sim/combat/death.ts` | `playerDeathCause` reads the lethal record's kind and names the culprit by the spec key of `record.source`. | The cause is the blast's damage kind. The ROADMAP's Phase 35 criterion 3 takes the cause of death from the missile. Oolite passes the launcher to `getDestroyedBy:` (`PE:5689`). Gap: what Oolite's death screen prints for a missile kill was not checked. | 35 |
| `src/sim/world/station-responder.ts` | The station's `shipAttacked` handler; its comment lists `shipAttackedOther` among the handlers that only send comms. | A blast that reaches the station goes through `postStationHitReaction` of `step.ts` with the launcher as aggressor: friend test, offender mark, police launch. The station takes no damage that would kill it. Nothing changes in this file if the reaction names the launcher. | 35 (through `step.ts`) |
| `src/sim/ai/types.ts`, `src/sim/ai/priority/handlers.ts`, `src/sim/ai/priority/responses.ts` | The event names `shipAttacked`, `shipAttackedOther`, `shipBeingAttackedUnsuccessfully`, their handlers and their engine effect (aggressor and found target from `a`). | A blast changes nothing here: it uses the existing names, with the launcher as `a`. The launch has events of its own in Oolite (`shipFiredMissile`, `shipAttackedWithMissile`, `SE:10677-10681`); they are no hit and are not in this table. | none |
| `src/sim/combat/collide.ts`, `src/sim/combat/dock-scrape.ts`, `src/sim/combat/heat.ts`, `src/sim/combat/stellar.ts` | Each builds `HitRecord`s of its own kind: scrape, the dock's band scrape, heat, stellar contact. | A blast changes nothing in how these records are built. A missile as a collider, as a heated body and as a body that touches the sun is table 1. | none |
| `src/sim/sim.ts` | Carries the tick's heat records (`HitRecord[]`) into `resolveShots`. | A blast changes nothing here. | none |
| `src/sim/world/ids.ts` | A comment: the static ids keep `HitRecord` a record of entity ids. | A blast changes nothing here. | none |
| `src/sim/world/departure.ts`, `src/sim/world/doppelganger.ts`, `src/sim/world/drift.ts`, `src/sim/world/retire.ts`, `src/sim/world/statics.ts`, `src/sim/world/step.ts`, `src/sim/world/world.ts` | Comments only: each says which removal posts no `shipDestroyed`, or what the event carries. | A blast changes nothing here. A victim of a blast posts the ordinary `shipDestroyed`. | none |
| `src/app/probe.ts` | The test probe's death cause is typed by `DamageKind`. | It gets the new kind through the type. Nothing else changes. | 35 (type only) |
| `src/app/session/event-router.ts`, `src/app/session/render-driver.ts`, `src/render/bodies/explosions.ts`, `src/render/system-scene.ts` | They route `shipDestroyed` and draw one explosion per event. | A victim of a blast arrives as an ordinary `shipDestroyed`. The detonation's own fireball (`SE:7651-7658`) and the missile's own explosion need an event that these four draw; Phase 35 decides whether it is `shipDestroyed` or an event of its own. | 35 |

### Two facts that no field of this phase holds

- **A station's `has_ecm`.** In Oolite the three main station records author `has_ecm = yes` (`SD:1698` Coriolis, `SD:1887` Dodecahedron, `SD:2344` Icosahedron), and the engine fits the E.C.M. from it (`oo_fuzzyBooleanForKey:@"has_ecm"`, `SE:336-337`). Wegolite does not compile it for the station: the station has an E.C.M. due tick since plan 34-04 and no fitting. Phase 38 owes it, because Phase 38 lets the station fire.
- **The player's `last_ecm_time`.** `noticeECM` on the player stores the time of the pulse (`PE:5388-5391`), and the scanner is blurred for a while after it (`SCANNER_ECM_FUZZINESS`, `src/Core/Entities/PlayerEntity.h:329`). No field of snapshot 7 holds it. Phase 37 owes it, with the pulse.

### Gaps of section 2

- What Oolite's death screen prints when a missile kills the player was not checked (`PE:5689` passes the launcher).
- Where the blast's records stand in the tick relative to the laser's and the collisions' was not measured in Oolite (see the last gap of section 1).

## 3. What the recorded population can prove for Phase 38

**Sources:** `tests/oracles/population/schema.ts`, the fixture `tests/oracles/population/fixtures/g0-s7-seed1.json` (Lave, seed 1), `tools/ai-harness/populator-host.ts` and `tools/ai-harness/populator-record.ts`, all at `d208efdd`. The fixtures were recorded at Oolite pin `7437f22` (`POPULATION_OOLITE_PIN`).

**What the script does.** `_setMissiles(ship, bias)` (`Resources/Scripts/oolite-populator.js:2301-2319`) runs only for a ship with `autoWeapons`. It walks the ship's missiles from the last to the first. For each one that is a plain `EQ_MISSILE` it draws one `Math.random()` and, when `0.5^|bias|` is below the draw, removes one `EQ_MISSILE`; with a positive bias it then awards one `EQ_HARDENED_MISSILE`. A missile that is not plain costs no draw.

**What is recorded.**

| Fact | Where | In `g0-s7-seed1.json` | In all 66 system fixtures |
|---|---|---|---|
| The draws of `_setMissiles`, in the order taken, per group | `groups[].draws.missiles` (`DrawsSchema`, `schema.ts:176`, `:260`); the tag is in `POPULATION_DRAW_TAGS` (`schema.ts:74`) and among the uncompared ones (`POPULATION_UNCOMPARED_DRAW_TAGS`, `schema.ts:107`); the recorder tags the helper at `populator-record.ts:219` | 14 draws in 4 of 16 groups | 813 draws in 321 of 1477 groups |
| Each removal of a plain missile, per ship, in order | `ships[].writes`: member `removeEquipment`, value `EQ_MISSILE`, `cut: true` (`ShipWriteSchema`, `schema.ts:189`, `:233`) | 5 on 3 ships | 406 |
| Each award of a hardened missile, per ship, in order | `ships[].writes`: member `awardEquipment`, value `EQ_HARDENED_MISSILE`, `cut: true` | 1 | 27 |
| Each award of an E.C.M. by the populator, per ship | `ships[].writes`: member `awardEquipment`, value `EQ_ECM`, `cut: true`; the key is also in `ships[].equipment` (`schema.ts:226`) | 2, on two pirate freighters | 103 |

The fixture holds 44 ships. The three other files of the folder (`edge-draws.json`, `neighbourhood-all.json`, `ship-facts.json`) are not system fixtures and hold none of this.

**What is not recorded.**

- **The load a ship starts with.** A ship record has no missile field. The host gives every ship `min(missiles, maxMissiles)` plain `EQ_MISSILE`s from its record in `src/content/generated/ships-npc.json` (`populator-host.ts:435-438`), so the start load can be derived from the catalogue, and the final load from the start load and the writes.
- **The type choice of the engine.** In Oolite each starting missile is chosen by `selectMissile` (`SE:3433-3487`): with auto weapons and no valid `missile_role`, one draw in five (`chance > 0.8`, `SE:3465-3466`) takes a random ship of the role `missile`, which both the standard and the hardened record carry (`SD:2708`, `SD:2083`). The host models none of it: every starting missile is plain.
- **The `has_ecm` roll** of the ship record (`SE:336-337`). The host does not model it; only the populator's own awards are recorded.

**What follows for the recorded draws.** `_setMissiles` draws once per plain missile. In Oolite a start load can hold a hardened missile before the script runs, and that missile costs no draw. The recorded number of `missiles` draws is therefore the number for an all-plain start load. This is read from the two sources; it was not measured in Oolite.

**Does Phase 38 need a new recording?**

- **No, for the populator's rule.** Fed the same all-plain start load, a port of `_setMissiles` can be compared with the present fixtures: the draws of the `missiles` tag per group, and per ship the removals and the hardened awards in order. The same holds for the populator's E.C.M. awards (`oolite-populator.js:1832`, `:1974`, `:2007`).
- **Yes, for the type choice and for the `has_ecm` roll.** No fixture can show that a port of `selectMissile` (the purpose `missilefit`) or of the fitting roll (the purpose `ecmfit`) matches Oolite, and once the port gives a ship a non-plain start load, its `missiles` draws no longer line up with the recorded ones for that ship. Comparing either needs a host that models `selectMissile` and the fuzzy boolean, and a new recording with a ship field for the typed load. The alternative is a statistical comparison against the headless reference (`tools/oolite-reference/`), which needs no fixture change.
