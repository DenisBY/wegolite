I'll start by understanding the scope. Let me read the context documents and the diff for my primary slice.
## Method

I read every changed file in the primary slice at `8f9bf49d` in full (`priority/{odometer,templates,trees,flags,conditions-pirate,conditions-supplies,configurations-pirate,waypoints,helpers,behaviours-pirate}.ts` plus the diffs in `priority.ts`, `engine.ts`, `state.ts`, `conditions-combat.ts`, `configurations.ts`, `test-spawn.ts`), then checked each against Oolite at pin `7437f22` (`Resources/Scripts/oolite-priorityai.js`, the four `oolite-pirate*.js` AIs, `ShipEntity.m`, `OOShipGroup.m`, `Euler…`/`OOJSVector.m`, `oolite-populator.js`, `autoAImap.plist`, `Resources/Config/shipdata.plist`) line by line: branch order, draws and their short-circuit positions, the group/escort-group model, demand arithmetic, waypoint frames, and the `__ltcache`/`__cache` truthiness quirks.
I then traced the interactions in the secondary slice that the new trees depend on: group order and `memberOrder` (spawn → `addGroupMember` → commit-time removal → snapshot/sanitize/serialize), `odometer` accumulation and round-trip, `weaponFacing`/`loadedFacing` spawn and save paths, `damageAssessment` (D-29), the player-fleeing machine, the `shipJumpedOut` event queue, `joinGroup`/`writeShared` validation, and the `AI_DEFAULT` switch-on path (`auto-ai-map.json`, `role-categories.json`, `treeOfAiFile`).
I checked determinism specifically: per-entity `rng.ai`/`rng.combat` are uint32-validated and restored, `memberOrder` is derived from the strictly ascending `store.live`, draws occur once per program point in Oolite's order, and no `Math.random`/`Date` reaches the AI.

## Findings

No defects confirmed.

The ports I checked match Oolite exactly, including the places where a plausible bug could hide:

- `demandOn` (`behaviours-pirate.ts`, Oolite `priorityai.js:3612-3666`): the shrinking `gc` bound is reproduced and cannot loop forever, because the `maxdemand` clamp (0 when no scooper) runs first, matching Oolite's order.
- `behaviourRobTarget`: the early return when the group leader has no started priority AI mirrors the Oolite `TypeError` that aborts the behaviour mid-way, so the observable state (no handlers applied, no attack) is identical.
- `pirateStartBranch` (`trees.ts:274-282`, Oolite `oolite-pirateInterceptorAI.js:112-168`): `fuel === 70` is correct — Wegolite stores fuel in tenths (`FULL_FUEL_TENTHS`), so this is Oolite's `fuel == 7`, not a unit error.
- `conditionPatrolIsOver` (`conditions-supplies.ts`, Oolite `:2698-2709`): the hardcoded 200000 is faithful; `oolite_patrolLength` is read but never written anywhere under `Resources/` at the pin.
- `checkScannerWithPredicate` (`helpers.ts`, Oolite `:689-728`): the offset draw is taken even for an empty scan, and `reconsiderIn(5)` is reached only after a predicate match, as upstream.
- `setWeapons`/`setSkill` (`population/kit.ts:326-422`, Oolite `oolite-populator.js:2217-2294`): one draw per eligible call, the fractional `auto_weapons` draw taken for integer levels, and the `weapon_facings` mask gate (`ShipEntity.m:3137-3166`) applied to both the fore and the aft write, including clears (`OOJSShip.m:1745-1778`).
- Group ordering (`group-members.ts`, `OOShipGroup.m:247-296`): append-on-join and swap-with-last-on-remove are reproduced, `memberOrder` is omitted when pristine and rebuilt from the strictly ascending live store, so save/load and removal order are stable.

## Questions

1. `stationAllegiance` (`view-impl.ts:923-952`) derives allegiance from scan class and bounty rather than shipdata `allegiance`. Core shipdata does author `chaotic` (the rock-hermit hull), which this derivation would report as `neutral`; `friendlyStation`'s "pirates won't dock at neutral stations" branch would then differ. It is unobservable today because `oolite-offlane-hermit` is cut from the population table (`population/table.ts:137`). Should the FIDELITY row name the general "no authored allegiance" simplification, so a later phase that spawns hermits has to revisit it?
2. `locationFromCode` (`view-impl.ts`) turns one AI draw into a mulberry32 seed for `locationByCode` instead of Oolite's per-system location draws. Treated here as a documented technique divergence; if the location distribution can differ observably (e.g. a lurk point on the wrong side of a lane), it may deserve its own FIDELITY row rather than a code comment.
3. `conditionGroupSuppliesLow` keeps Oolite's `> ships.length/2` test, which for a one-ship group compares against 0.5 and so effectively requires the member to be undamaged by more than half. Faithful, but worth confirming the reachability manifest does not assert a "no damage at all" reading of the same condition.

## Verdict

NON-BLOCKING — 0 HIGH, 0 MEDIUM, 0 LOW.

FINDINGS: 0
