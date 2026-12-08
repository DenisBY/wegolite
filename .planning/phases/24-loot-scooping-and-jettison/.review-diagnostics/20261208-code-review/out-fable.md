## Method
- Read the full phase diff (a7808c15..f0cfb197) of the primary slice: `src/sim/combat/`, `src/sim/world/`, `src/persistence/`, `src/sim/sim.ts`, `src/sim/rng.ts`, `src/sim/economy/`, and the whole of `scoop.ts`, `jettison.ts`, `eject.ts`, `npc-hold.ts`, `npc-dump.ts` at f0cfb197.
- Read the secondary slice where it meets the primary one: the launch load and docking merge in `event-router.ts`, the save and load paths, `sim-driver.ts`, `jettison-guard.ts`, `collect.ts`, the priority-AI diffs and the input diffs.
- Checked against Oolite at 7437f22: `ShipEntity.m` (`canCollide`, `behaviour_tractored`, `collideWithShip`, `canScoop`, `getTractoredBy`, `scoopUpProcess`, `dumpCargoItem`, `dumpItem`, `releaseCargoPodsDebris`, `setCargoFlag`, `behaviour_intercept_target`), `PlayerEntity.m` (load and unload of pods, `dumpCargo`, `rotateCargo`, `takeInternalDamage`, `dialFuelScoopStatus`), `Universe.m`, `DockEntity.m`, `StationEntity.m`, `CollisionRegion.m`, `OOJSShip.m:2155-2190`, `oolite-priorityai.js` and `shipdata.plist`.
- Traced cargo conservation by hand through launch, scoop, jettison, internal damage, dock, jump, arrival autosave, Load and death, including the kg and g safe boundaries. No loss or duplication found.
- Ran no tests and created no scratch files; every finding below is from reading both sides.

## Findings

**MEDIUM — A pod in tow is still a laser target, an ident target and a proximity body; Oolite's `canCollide` excludes it from all three**
- Evidence, Wegolite:
  - `src/sim/combat/collide.ts:522` is the only place that skips a `TRACTORED` pod.
  - `src/sim/combat/step.ts:696-703` lists every live `ship` and `cargo` entity as a laser candidate, with no tow test.
  - `src/sim/combat/ident.ts:107-109` (`isTargetableEntity`) accepts a pod in tow for a new lock.
  - `src/sim/npc/proximity.ts:382` sets `canCollide: entity.kind !== "wreckage"`, so a pod in tow joins the collision chains that raise proximity alerts. That file is unchanged in the phase.
- Evidence, Oolite:
  - `ShipEntity.m:1858-1863`: `canCollide` is NO for `STATUS_BEING_SCOOPED`.
  - `Universe.m:5578`: `firstShipHitByLaserFromShip` lists only `[ent canCollide]`.
  - `Universe.m:5691`: `firstEntityTargetedByPlayer` requires `[e2 canCollide]`.
  - `Universe.m:6729`: `collisionTestFilter = canCollide ? 0 : 3`, which also keeps the pod out of the proximity alerts of `CollisionRegion.m:309-313`.
- FIDELITY.md has no row for this. E-136 covers only the collision side.
- Failure scenario: the player touches a pod with the scoop and it is pulled toward the scoop point (0, -5.5, -25), in front of and just below the nose. Any shot whose ray crosses it during the tow hits it: the player's own fore laser, or a pirate firing at the player from ahead. The pod has 1 energy and is destroyed, so the cargo is lost; in Oolite the beam passes through. The same holds for a pod an NPC tows. Separately, NPCs near a towed pod get a proximity alert Oolite never raises.
- Fix: add one shared predicate, for example `canCollide(entity)` = not dead, not wreckage, and `nav.behaviour !== "TRACTORED"`. Use it in `gatherColliders`, the laser candidate loop, `isTargetableEntity` (new locks only; an existing lock stays valid, as `scoop.ts` already documents) and the proximity body list. Add tests: a shot through a towed pod hits what is behind it, and ident does not acquire a towed pod. If the current behaviour is kept instead, it needs a FIDELITY row.

No other defect survived verification. In particular:
- The pod maths at launch and dock matches `PlayerEntity.m:199-221, 299-357`, and the merged manifest can never exceed capacity.
- A save is only ever written while docked or at a jump arrival, so no `launching` snapshot is taken.
- A refused spawn leaves the hold, the latch and the hash untouched.
- The new entity fields are hashed, sanitised and snapshotted consistently.
- `rotatePlayerCargo` equals Oolite's two-loop `rotateCargo`, including the order of same-commodity pods.
- The release at death keeps the draw order of the combat stream.

## Points

- **P1 (E-356): accurate, and the divergence is clearly better.**
  - `OOJSShip.m:2185-2187` queues `performSelector:@selector(dumpCargo) withObject:nil afterDelay:0.75 * i`, which is run-loop real time. The first pod leaves at once through `dumpCargoItem:` (`:2190`).
  - `src/sim/world/npc-dump.ts:108-113` stores `tick + 90 * (i + 1)`, the same absolute schedule on the game clock. Each queued call is used up whether or not a pod leaves, as in Oolite, where every delayed call still passes the 0.5 s test of `ShipEntity.m:10871`.
  - Why better: Oolite's delayed calls keep firing while the game is paused, but `[UNIVERSE getTime]` is frozen, so the calls fail the 0.5 s spacing and the trader pays fewer pods than demanded. The tick schedule cannot do that, is deterministic and survives a snapshot (`dumpDue` and `lastDumpTick` are hashed, sanitised and snapshotted).
  - The 256 bound and the "at most 24 queued per demand" reasoning in `limits.ts` hold.

- **P2 (E-136): the record matches the code and Oolite, including the largest holds.**
  - A full NPC that touches a pod: `canScoop` refuses at `scoop.ts:145`, so the pod is rammed. Oolite does the same (`ShipEntity.m:11189-11190`, then `:11035-11042` falls through to the collision).
  - A pod already in tow when the hold fills: Wegolite lets it go (`step.ts:495`). Oolite sets it `STATUS_IN_FLIGHT` but leaves the behaviour tractored and the owner set (`:11258-11261`, `:3736-3740`), so it follows and is scooped once room frees. The row says exactly this.
  - The 200 cap: `scoop.ts:117` uses `min(max_cargo, 200)`. Oolite's 200 limits only the cargo generated at spawn (`ShipEntity.m:7337-7343`); scooping is bounded by `maxAvailableCargoSpace`. The compiled kinds above 100 are anaconda and anaconda-pirate (250), boa-mk2 (175), boa (125) and python (100), so only the Anaconda is affected, as the row says.
  - Side note, not counted as a finding: `WorldView.cargoSpace` reports the uncapped capacity (`view-impl.ts:1017`), so for an Anaconda holding 200 to 249 pods the AI sees room where `canScoop` sees none. An `anaconda-pirate` spawns with at most about 93 pods, so reaching 200 needs over 100 scoops. Using the same `min` in `cargoSpace` would remove the inconsistency.

- **P3 (`MAX_SAVE_CHARS` = 73,728): no legal state can exceed it.**
  - The limit sits above the schema-maxima blob (50,274 characters by the file's own comment, which I did not re-measure). Every written save must pass that schema, so nothing the writer accepts comes near the cap.
  - A real save is far smaller: the equipment allow-list has 6 keys, there are 17 commodities, and the hold is at most 35 pods of about 40 characters each. That is a few KB.
  - If the limit were ever exceeded on write, `isEncodedSaveValid` (`save.ts:837`) refuses, the previous blob stays, and the player sees "Save failed — progress not saved" while the session stays playable.
  - On read, an oversized blob is `unreadable` (`save.ts:568-574`), or `future-version` when the sniffed version is newer. It is never cleared or overwritten, so saving is disabled for that session. This is reachable only with a hand-edited or foreign blob.

- **P4 (pod jettisoned outside the port): the code does what Oolite does, and E-218 and E-221 cover it.**
  - The pod leaves at 100 m/s along the rotated `aft_eject_position` direction, about 87 % aft and 49 % down, plus the ship's forward speed (`eject.ts`, `ShipEntity.m:10941-10954`). From a slow or stopped ship facing away from the port, it flies back at the station.
  - Inside the lane or band it is exempt from the hull test, and once 90 % past the mouth plane it docks: `collide.ts:782-788` calls `dockDebrisPiece`, which removes it with no kill and no debris and holds launches for 6 s. Oolite does the same for any ship object, pods included (`DockEntity.m:711-713, 765-767, 776-783`, `ShipEntity.m:11706-11718`).
  - Outside the lane it meets the station's octree and takes `m_station * v^2 / 5e7` damage against 1 energy (`ShipEntity.m:11088-11112`), so it dies. That is E-218.
  - Either way it leaves the scanner within a few seconds, with no message in either game.
  - The one modelled difference is the cube corridor box of E-221, which only moves the lane edge and the 90 % plane by up to the pod's radius.
  - I did not rerun the browser test, so which of the two paths it took is not established.

## Questions
1. Pods and plates never expire (commit c49cc38d), and a jettison at the 243-entity cap is refused silently (E-354). In a long stay in one busy system the player's Shift+D can stop working with no explanation. Is a HUD line for the `cap` refusal wanted? This is a design decision, not a defect.

## Verdict
NON-BLOCKING — 0 HIGH, 1 MEDIUM, 0 LOW.

FINDINGS: 1
