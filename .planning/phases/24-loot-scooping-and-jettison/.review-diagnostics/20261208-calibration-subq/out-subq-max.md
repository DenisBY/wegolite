I've completed the read-through of the primary slice and checked it against Oolite at the pin. Here is my report.

## Method

Read the whole primary-slice diff `a7808c15..f0cfb197` and, at `f0cfb197`, the full new modules (`scoop.ts`, `jettison.ts`, `eject.ts`, `npc-hold.ts`, `npc-dump.ts`, `lost-target.ts`) plus the changed save/snapshot/sanitize/serialize/step/collide/view code. Checked each ported rule against Oolite pin `7437f22` (`ShipEntity.m`, `PlayerEntity.m`, `PlayerEntityControls.m`, `OOJSShip.m`, `DockEntity.m`, `CollisionRegion.m`, `shipdata.plist`, `oolite-priorityai.js`) and against the FIDELITY rows it cites. Skimmed the secondary slice (salvage/pay-off AI, collect behaviour, app hold flows, jettison guard, bindings) only where it reads the hold or the save. No scratch files were created.

## Findings

None. I could not verify a HIGH, MEDIUM or LOW defect in the reviewed slice: the new state is bounded and hashed/snapshotted consistently, the RNG forks are stateless and tick-keyed, and the cargo accounting (launch load, in-flight pods, docking merge, save/load) balances.

## Points

**P1 - E-356 (NPC dump timing).** Record is accurate. Oolite queues the later pods of `dumpCargo(n)` with `performSelector:afterDelay:0.75 * i` (`src/Core/Scripting/OOJSShip.m:2185-2187`), a run-loop timer, so it is real time and does not track the game clock. Wegolite stores due ticks, 90 apart (`src/sim/world/npc-dump.ts:45`, `:108-113`), drains them in `stepNpcDumps`, and hashes/snapshots the queue (`entity.ts` `dumpDue`/`lastDumpTick`, `serialize.ts`, `snapshot.ts`). The divergence is clearly better here: a wall-clock timer cannot be deterministic, cannot be saved, and would not pause with the game. The 256-call bound is a safety cap no ordinary state approaches.

**P2 - E-136 (NPC full hold, 200-pod cap).** Record matches both sides. Oolite's `canScoop:` refuses at `[cargo count] >= maxAvailableCargoSpace` (`ShipEntity.m:11189`, capacity `max_cargo - equipment_weight`, `:7198-7201`), a refused pod is rammed, and a pod in tow of a full hold is retried rather than released (`:3736-3740`, `:11258-11261`); Oolite's spawn cap of 200 (`:7337`) is not a scoop cap, so the Anaconda (`max_cargo 250`, `shipdata.plist`) can scoop to 250. Wegolite caps scoop capacity at `min(maxCargo, MAX_ENTITY_CARGO)` (`src/sim/combat/scoop.ts:108`, `:139`), refuses at 200 in the hold (`src/sim/world/npc-hold.ts:85`), and releases a towed pod on a full hold (`src/sim/world/step.ts:483`). The record's claim that only the Anaconda is affected is correct.

**P3 - `MAX_SAVE_CHARS` 73,728.** No legal game state can exceed it. The schema maxima encode to 50,274 characters (pinned by `tests/persistence/save-v6.test.ts:924`), below the 73,728 cap at `src/persistence/save.ts:125`, and real saves are far smaller (the equipment allow-list is six keys, the market 17 goods). If an oversized blob ever existed, the reader classifies it `unreadable`/`future-version` before parsing (`save.ts:568-577`) - never clearing or overwriting it - and the writer gate refuses it (`save.ts:837`), so `queueAutosave` returns `invalid-save` and the previous good save stays (`autosave.ts:208`). The player's only exposure is a skipped autosave (and, for `unreadable`, a session-long save lockout), not loss of an existing save.

**P4 - jettisoned pod near the port.** The pod is not lost wrongly: if it drifts into the docking lane/band and is 90 % in, the corridor code docks it and removes it with no kill, debris or credit (`src/sim/combat/collide.ts:757-790`, `src/sim/world/debris.ts:989`), which is Oolite's `pullInShipIfPermitted:` → `enterDock:` → `removeEntity:` (`DockEntity.m:695-715`, `:765-767`, `:776-783`; `ShipEntity.m:11706-11718`). If it touches the station hull outside the corridor it takes Oolite's collision damage and dies (E-218). The only recorded difference is the cube corridor box of E-221, and that row states it correctly: the cube is at most the model box enlarged, so a piece can leave the lane or reach the capture plane slightly early.

## Verdict

NON-BLOCKING - 0 findings (0 HIGH, 0 MEDIUM, 0 LOW).

FINDINGS: 0
