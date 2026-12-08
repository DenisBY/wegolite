I'll start by reading the review inputs: the diff, the triage findings, and the fixer's report.
## Method

Reviewed `git diff d816cb4d 88ddd41c` (the six fix commits) and treated the triage and `24-REVIEW-FIX.md` as claims, not facts. Read the post-fix source and tests at `88ddd41c`, the Oolite reference at `7437f22`, and traced the save/load, docking-merge, sale, F5/F8, combat-candidate and `cargoSpace` paths. Read-only; no files changed and no tests run.

## Checks (F1–F6, tests, determinism)

- **F1:** No remaining refusal of a held good: `commodityAllowLists` (`src/persistence/save.ts:511`) feeds both boot allow-lists (`src/main.ts:212`), cargo/pods validate against it (`save.ts:723,748`), the docking merge is key-generic (`src/sim/economy/cargo.ts:209`), `planSell` has no tradeability gate, and F5/F8/home no longer filter (`src/ui/station-model.ts:334,732,1513`). No code still assumes 16 goods. The zero-stock row shows `—`, which is Oolite's `commodity-quantity-none` (`descriptions.plist:1639`), and is dimmed/not selectable until held, like every other zero-stock row.
- **F2:** `canCollide` (`src/sim/world/entity.ts:315`) matches the reachable Oolite statuses: dead, wreck, and `STATUS_BEING_SCOOPED`/`TRACTORED` (`ShipEntity.m:1858-1876`; the missile-fuse and cockpit-display clauses have no Wegolite entity). It is applied at the laser candidate list (`src/sim/combat/step.ts:694`), ident acquisition (`src/sim/combat/ident.ts:196`), collider gathering (`src/sim/combat/collide.ts:519`) and the proximity chains (`src/sim/npc/proximity.ts:383`). The lock upkeep deliberately keeps `isTargetableEntity`, so a pre-existing lock on a pod taken in tow survives, as `isValidTarget:` does (`PlayerEntity.m:3595-3628`). The course checks and torus factor remain static-only as recorded (E-336, E-32). `releaseTow` clears `TRACTORED` and `targetId`; no route leaves a pod permanently TRACTORED in ordinary play (missing facts only arise outside the app's normal step options, and F4 now releases that NPC case).
- **F3:** The guard stores `{at, commodity}` and confirms only on a matching commodity (`src/app/jettison-guard.ts:115-125`). I found no path that confirms a different commodity outside the recorded 10 s window; the sim jettisons `hold[0]` before that frame's scoop stow (`src/sim/sim.ts` order), so the confirmed pod is the one thrown. Rotation in the same frame is processed after the jettison, so it cannot swap the target.
- **F4:** `npcScoopFacts` is undefined only when the kind is absent (no `shipKinds`, or an unknown `specKey`); ordinary play passes the full `shipKinds` table, so a live NPC tow is not released early. The new `releaseTow` at `src/sim/world/step.ts:495` is the intended no-facts path.
- **F6:** `available` is read only by scoop-related AI (`demandOn`, `conditionGroupHasEnoughLoot`, `conditionCanScoopCargo`, salvage), and `capacity` is unchanged for the victim-demand readers. `min(capacity, MAX_ENTITY_CARGO)` (`src/sim/world/view-impl.ts:1021`) agrees with `npcScoopFacts`, so an Anaconda at 200 pods reports no room and its AI acts on that.
- **Tests:** F2 (ident/laser/proximity/chain), F3, F4 and F6 tests fail without their fixes and assert behaviour. F5's test pins existing behaviour, as expected for a records-only fix. F1's test drives the new helper through scoop → in-flight save/load → dock → docked save/load → F5/F8 → sale; it would fail if the helper omitted a good, though it does not separately exercise the `main.ts` wiring. **Determinism:** no new random draws or iteration-order changes; the fixes alter predicates/values, and F1 widens the legal values of the existing v6 cargo field. No saved-state format change.

## Findings

### LOW — E-356 omits the destruction-near-the-entity-limit case

**Evidence:** `FIDELITY.md:134` (E-356) and `.planning/PROJECT.md:425` say the queued calls are dropped "when a ship docks, lands or jumps out" and contrast that with Oolite keeping the removed ship. In Oolite a normal break-up empties the hold in `releaseCargoPodsDebris` (`src/Core/Entities/ShipEntity.m:7814`, `[cargo removeAllObjects]` at `:7825`), so a later queued `dumpCargo` finds nothing. But `becomeExplosion` calls it only under `if (add_debris)` (`ShipEntity.m:7986-7989`); near the entity limit the hold survives, and the delayed call retained by `performSelector:afterDelay:` (`OOJSShip.m:2186-2188`) can still eject pods. Wegolite drops the queue for every dead ship (`src/sim/world/npc-dump.ts:135`), so the same drop covers that Oolite case, but the record does not say it.

**Failure scenario:** A maintainer or reviewer reads E-356, concludes that a destroyed ship's queue is always harmless in Oolite, and cannot explain or reproduce the one case where a destroyed ship's pods still appear.

**Fix:** Add a clause to E-356 and its PROJECT.md row: "On destruction Oolite empties the hold at break-up, so a later call finds nothing — except when the universe is near its entity limit and `releaseCargoPodsDebris` is skipped."

## Points

**J1 — Keep, but record the cost.** Dropping the queue avoids pods from a ship that no longer exists; the "out of empty space" pods are a timer artifact, which fits the "upstream bug" branch of the divergence rule. It is not free, though: the payer's last pods are lost, so the record should state that explicitly. If strict payoff fidelity is preferred instead, Oolite's retained queue can be modelled as a small world-owned orphan list; that is the alternative, and the owner should own the choice.

**J2 — Yes, if the drop is kept.** E-356 should add the destruction-near-the-entity-limit clause; otherwise the Oolite side of the record is incomplete. This is the LOW finding above.

**J3 — Keep the hint.** Alien Items are now ordinary cargo the player can hold and sell, so "HIGH DEMAND" with `0 t` is a real sell signal; Oolite's F8 row shows a price and `—` for no stock (`PlayerEntity.m:9660-9667`, `descriptions.plist:1639`). The `0 t` stock line is accurate; dropping the hint would hide a genuine selling opportunity.

## Verdict

NON-BLOCKING — 1 LOW finding; no HIGH or MEDIUM.

FINDINGS: 1
