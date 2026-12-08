## Method

I read the whole Phase 24 primary slice at `f0cfb197` (`src/sim/ai/priority/*`, `src/sim/npc/*`, `src/sim/world/npc-hold.ts`, `src/sim/world/npc-dump.ts`) plus the code it calls (`scoop.ts`, `collide.ts`, `step.ts`, `eject.ts`, `view-impl.ts`, `debris.ts`, `kill.ts`) and the v6 save bounds. I checked each port against Oolite at `7437f22`: `ShipEntity.m` (scoop, tractor, `dumpCargoItem:`, `scoopUpProcess:`, `enterDock:`), `OOJSShip.m` (`dumpCargo`), `DockEntity.m` (corridor, `pullInShipIfPermitted:`), `Universe.m`, and `oolite-priorityai.js` (`behaviourCollectSalvage`, `conditionScannerContainsSalvage*`, `behaviourPayOffPirates`, `standard_shipScoopedOther`). I also read `FIDELITY.md` E-136/E-221/E-342/E-354/E-356 and `24-REVIEWS.md` for dispositions.

## Findings

**MEDIUM — the delayed NPC dumps are silently lost when the dumper leaves the world, and E-356 does not record it**

- Evidence: `src/sim/world/npc-dump.ts:123-143` (`stepNpcDumps` walks `world.store.live` only) and `npc-dump.ts:112-114` (the due list lives on the entity). Oolite schedules with `performSelector:withObject:afterDelay:` (`src/Core/Scripting/OOJSShip.m:2185-2187`), which retains the receiver until the timer fires; the timer runs even after `enterDock:` (`ShipEntity.m:11706-11718`) or a witchspace exit has removed the ship from the universe. FIDELITY E-356 (`FIDELITY.md:134`) records only the game-clock/real-time difference, not this.
- Failure scenario: a trader pays off a pirate with `dumpCargo(5)` (`behaviourPayOffPirates`, `src/sim/ai/priority/behaviours.ts:716-728`), then docks or jumps within 0.75 s. Wegolite dumps one pod and drops the four queued calls with the entity; Oolite's remaining timers fire on the retained ship and release those four pods at its last position. The pirate/player loses four pods of loot.
- Fix: either keep the pending calls in a world-level list keyed by `(owner, due, pods-at-schedule-time)` and eject them after the owner leaves (Oolite's behaviour), or add the departure case to E-356 and pin it with a test; as written the row says the schedule survives a snapshot but not that it dies with its owner.

**MEDIUM — the AI's `cargoSpace` and the scoop's `capacityPods` disagree for an Anaconda, so a pirate Anaconda at 200 pods hunts and rams pods it cannot scoop**

- Evidence: `src/sim/world/view-impl.ts:1013-1019` returns `capacity = kind.maxCargo` (Anaconda 250) and `available = capacity - npcHoldCount`; `conditionCanScoopCargo` (`src/sim/ai/priority/conditions-pirate.ts:448-460`) and the group scan (`conditions-pirate.ts:497-548`) therefore see room. The tractor uses `capacityPods: Math.min(kind.maxCargo, MAX_ENTITY_CARGO)` (`src/sim/combat/scoop.ts:113-119`), so `towPodToNpc` refuses at 200 (`src/sim/world/step.ts:494-497`). Oolite's `canScoop:` uses `maxAvailableCargoSpace` (`ShipEntity.m:11183-11209`, `:7198-7201`), so it would scoop up to 250. E-136 (`FIDELITY.md:178`) records the 200 cap and "a refused pod is rammed", but not that the AI still sees the pod as salvage, so the row's "only the Anaconda is full before Oolite's is" understates the result.
- Failure scenario: an Anaconda-pirate with 200 pods (`anaconda-pirate`, maxCargo 250) sees `available = 50`, enters `behaviourCollectSalvage`, flies to a loose pod, and on contact `canScoop` returns false; the pod is then answered by the collision response and is rammed/destroyed instead of collected. Oolite would collect it. The pod is destroyed rather than left for another pirate.
- Fix: cap the AI-visible capacity at the effective scoop cap (`available: Math.max(0, Math.min(capacity, MAX_ENTITY_CARGO) - used)`), or raise `MAX_ENTITY_CARGO` to 250 if the snapshot/save bound allows; add a case with an Anaconda at 200 pods, and either way add the consequence to E-136.

## Points

**P1 (E-356).** The record is accurate: Oolite's `afterDelay:` timers are real time (`OOJSShip.m:2185-2187`), while Wegolite stores `tick + 90*(i+1)` (`npc-dump.ts:108-114`, `stepNpcDumps` at `:123-143`). The game-clock schedule is clearly better for a deterministic, snapshot-surviving sim, and the record's stated reason is the right one. The record is incomplete only for the dumper leaving the world (finding 1).

**P2 (E-136, full hold and the 200 cap).** The cap code is `min(maxCargo, MAX_ENTITY_CARGO)` (`scoop.ts:117`), so only `anaconda`/`anaconda-pirate` (250; next is Boa Mk II at 175) are cut at 200, exactly as the row says. An NPC that touches a pod with a genuinely full hold fails `canScoop` and rams it (`step.ts:494-497`, `collide.ts` scoop branch), as Oolite's `ShipEntity.m:11035-11042` does; the "let go vs Oolite keeps it following" divergence is the row's own text. The one gap is the Anaconda's *AI* still reading 250 (finding 2): the record covers the ram and the cap separately, but not the mis-targeting that joins them.

**P3 (`MAX_SAVE_CHARS` 73,728).** No legal state reaches it. The v6 schema maxima measure 50,274 characters (`save.ts:88-124`, `tests/persistence/autosave.test.ts:498-521`); the largest legal hold is 35 pods (`MAX_HELD_PODS = 20 + 15`, `src/sim/combat/state.ts:47-52`), the commodity-key alphabet needs no escaping, and the market/equipment/cargo bounds are far below the limit even at their schema maxima. An oversized raw blob is classified `unreadable`, is never backed up or cleared (`save.ts:17-31`, `:837`), so the player keeps it but cannot load it and must start a new game; that is the documented resource-bound behaviour, not a defect.

**P4 (the pod jettisoned near the port).** In Wegolite such a pod is either **docked** as it enters the corridor (the lane/band exemption then `dockDebrisPiece` at 90 %, `src/sim/world/debris.ts:989-1004`, called from `src/sim/combat/collide.ts:780-790`) or **destroyed** by the station's collision response if it misses the corridor. Both are Oolite's: `DockEntity.m:604-774` (`shipIsInDockingCorridor:`, `pullInShipIfPermitted:`) then `ShipEntity.m:11706-11718` (`enterDock:`), and the ordinary station collision for the other path. E-221's cube (radius as half-extent) is the recorded approximation and makes the 90 % plane arrive slightly earlier; the browser test's move to 20 km is a test fix, not a code defect. No finding.

## Questions

1. For the Anaconda, should the effective 200-pod cap be raised (making `MAX_ENTITY_CARGO` 250) rather than teaching the AI view the cap? Raising it changes the snapshot/save bound; teaching the view changes an Oolite-faithful `cargoSpaceCapacity`.
2. For finding 1, is the Oolite ghost-pod behaviour (a departed trader's remaining pods appearing at its last position) wanted, or is dropping the queue the intended "clearly better" outcome and the row should simply say so?

## Verdict

NON-BLOCKING (2 findings: 2 MEDIUM, 0 HIGH).

FINDINGS: 2
