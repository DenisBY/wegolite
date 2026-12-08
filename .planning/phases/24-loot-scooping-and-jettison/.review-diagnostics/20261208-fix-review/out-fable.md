## Method

Read the whole fix diff `d816cb4d..c99aa6b7` (source, tests, FIDELITY and PROJECT rows) with `git show`/`git grep` at `c99aa6b7`, and each Oolite site at `7437f22` (`ShipEntity.m:1858-1876`, `2395-2405`, `3729-3803`, `7814-7825`, `7900-7989`, `10856-10990`, `11211-11238`; `PlayerEntity.m:2900-2925`, `3595-3628`, `9654-9698`; `Universe.m:5283`; `OOJSShip.m:2160-2190`; `trade-goods.plist:298-314`).
For each fix I traced every producer and reader of the changed symbol (`canCollide`, `TRACTORED`, `cargoSpace`, `npcScoopFacts`, `podEjected`, the commodity allow-lists, the jettison guard). No test was run and no scratch file was written; all conclusions are by reading.
Checks 1 to 8 found one defect, a LOW under check 2. F1: no `tradeable`, `alien_items` or 16-goods assumption is left in `src/` or `tools/`, and the stock-less row follows the same rule as every other good (the selectability difference from Oolite is older and filed as a todo in `c99aa6b7`). F3: no path outside the confirmed window. F4: cannot fire in ordinary play, because the tow starts and continues on the same `shipKinds` table. F6: every `available` reader is now consistent with the scoop, and `capacity` readers divide it only. F7: one producer (`ejectPod`), two readers, both correct. Determinism: no fix adds a draw, changes iteration order or touches saved state.

## Findings

**LOW — A tow can still stay `TRACTORED` for good on three paths outside ordinary play, and F2 made that state fully untouchable**

- Evidence, all at `c99aa6b7`:
  - `src/sim/world/step.ts:430-431`: `towPod` returns without `releaseTow` when `debrisMassOf` is undefined (a cargo entity whose `specKey` is neither the pod nor the plate model, or a non-finite mass).
  - `src/sim/world/step.ts:432-437`: a pod in tow by `PLAYER_ID` is left as it is when the step has no `playerScoop` facts or no captures accumulator. The header at `:127-132` documents this as deliberate ("so nothing is lost").
  - `src/sim/world/step.ts:385`: `towPod` runs only for `kind === "cargo"`, while `canCollide` (`src/sim/world/entity.ts:315-321`) tests `nav.behaviour === "TRACTORED"` for every kind. `parseWorldSnapshot` accepts any `BEHAVIOUR_IDS` value for any entity (`src/sim/world/snapshot.ts:1103-1107`), so an inert ship restored with `TRACTORED` is never released.
- Oolite releases on any mismatch every update (`ShipEntity.m:2395-2405`, "should correct 'uncollidable objects' bug"). F4 ported only one branch of that guard.
- Failure scenario: before F2 such an entity only missed collisions. Now it also stops no laser, cannot be newly ident-locked and links no collision chain, so nothing in play can remove it.
- Reachability: none in production. The app always passes `scoop` (`src/app/session/sim-driver.ts:316`), production never restores a world snapshot, and `scoopIn` is the only writer of `TRACTORED`. This is the same class as F4, which was accepted as LOW.
- Fix: in `towPod`, call `releaseTow(pod)` on the undefined-mass return. Either make `canCollide` test `kind === "cargo"` alongside `TRACTORED`, or have `sanitizeEntity` reset `TRACTORED` on a non-cargo entity. Leave the player branch as documented, or release there too when the step has `playerScoop` undefined but a combat state.

Checked for check 2 and found sound:
- The predicate matches `ShipEntity.m:1858-1876` for what exists in Wegolite. `STATUS_COCKPIT_DISPLAY` has no counterpart. The missile fuse clause (`isMissile && shotTime < 0.25`) is not ported, and nothing spawns kind `missile` yet; it has to be added when the pending missiles todo lands.
- It is applied at the collider gathering, the laser candidates, new ident locks and the chain filter. The other Oolite users have no counterpart, as the fix report says: the course checks are E-336 and the torus factor is E-32.
- An existing lock on a pod the player tows stays, as `PlayerEntity.m:3595-3628` does not ask `canCollide`.

## Points

- **J1: keep Wegolite's behaviour.** I confirmed the Oolite side: `OOJSShip.m:2186-2188` retains the ship through `performSelector:afterDelay:`, there is no `cancelPreviousPerformRequests` anywhere in `src/`, and neither `dumpCargoItem:` (`ShipEntity.m:10866-10904`) nor `dumpItem:` (`:10906-10984`) asks whether the ship is still in the universe. So the pods are added at the removed ship's last position: inside the docking corridor for a docked ship, at the wormhole for a jumped one.
  - That is an accident of the timer, not a designed rule.
  - Following it would mean keeping a removed entity's pose, hold and queue alive in the store and the snapshot only to reproduce the artefact.
  - The player-visible cost of dropping is at most a few pods fewer, in a rare window of at most 18 s.
  - The divergence is clearly better and recorded (E-356, PROJECT.md row), and the test pins it for docked, jumped and landed. The rule's conditions are met.
- **J2: the record is accurate.** `releaseCargoPodsDebris` empties the hold at `:7825` and is called only at `:7989`. That call sits inside the block at `:7930` (`!suppressExplosion && (isVisible || within scanner range of the player)`) and behind `add_debris` at `:7939` (entities below 95 % of the limit and frame time under 0.125 s). Outside those conditions the hold is left and a queued `dumpCargo` (`:10856-10858`) still finds cargo, as the row says. Two nuances, neither worth a change:
  - the block also requires `!suppressExplosion`, which the row does not name (scripted removals only);
  - "under 8 frames a second" is strictly "8 or fewer".

## Verdict

NON-BLOCKING: 0 HIGH, 0 MEDIUM, 1 LOW.

FINDINGS: 1
