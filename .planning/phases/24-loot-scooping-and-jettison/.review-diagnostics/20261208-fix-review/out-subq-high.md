I'll start by reading the commit range and the triage/fix report, then work through each finding.
F1 looks sound. Now F2, the collision predicate.
Now F3, the jettison confirmation.
Now F4 and F6.
Now F7, the ejected line.
Now let me check F1's test and the remaining pieces (save round-trip, market row), then determinism.
## Method

I read the seven fix commits (`git log --reverse d816cb4d..8ee8bfd1`), the triage and `24-REVIEW-FIX.md` as claims, and checked each against the Wegolite tree at `8ee8bfd1` and the Oolite pin `7437f22` with `git show` and `git grep`. I traced every reader/producer of the touched types (`podEjected`, `SaveAllowLists`, `cargoSpace`, `canCollide`, `TRACTORED`, the jettison guard). No tracked file was modified; scratch files under `/tmp/gsd-review-24-fix/subq` were deleted.

## Findings

**LOW — F8 refuses to select a zero-stock good, which Oolite does not.** `isMarketRowSelectable` is `stock > 0 || held > 0` (`src/ui/station-model.ts:334`), and both the key list and the click sinks use it (`src/app/session/station-controller.ts:152`, `:190`, `:1140`, `:1162`). In Oolite the default market filter is OFF, which keeps every good (`src/Core/Entities/PlayerEntity.m:9571-9573`), every drawn good gets a row with no stock test (`:9654-9697`), and the selectable range spans every drawn row (`:9877`), so a zero-stock row is selectable and a buy is simply refused for no stock. Concrete case: at any station Alien Items has zero stock, so its F8 row is dimmed and Up/Down/click skip it; the same happens to any good once the player sells the last unit, so its comment line can no longer be read. The rule predates this diff (E-191 records it as faithful), but F1's own test (`tests/ui/station-market.test.ts`, "reachable only when held") cements it for Alien Items, and the brief asks exactly this question. Fix: make every drawn row selectable and let `planBuy` refuse with `noStock`, or record the divergence and correct E-191's "faithful" claim.

No HIGH or MEDIUM findings. F2's predicate matches `ShipEntity.m:1858-1876` for every status Wegolite models (the unfused-missile clause has no counterpart: no missile entity is ever spawned). A pod cannot stay `TRACTORED` after an ordinary tow ends: `releaseTow` covers range, a full hold, a gone/dead hauler and, with F4, unknown scoop facts; the only remaining early return is an unknown debris mass, which needs content that does not match the pod's spec key. F3's guard re-arms whenever the next commodity changes. F6's `available` cap agrees with `npcScoopFacts`, and no reader assumes `used + available === capacity` (`capacity` is read only for demand sizing and filters). F7's only producer is `ejectPod`, and its readers use the carried commodity.

## Points

**J1. Keep.** Oolite's behaviour is an artifact of `performSelector:afterDelay:` retaining the removed ship (`src/Core/Scripting/OOJSShip.m:2186-2188`); the pods are created after departure by a timer that no longer has a place in the world. Wegolite's queue lives on the entity (`src/sim/world/npc-dump.ts`), so departure drops it, deterministically and without a detached ghost record. The cost is real: a pirate can receive fewer pods than the demand the trader's AI already marked paid. I still keep it, because cargo materialising from a ship that has left is a correctness defect, not a feature; if the owner prefers Oolite's loot, the cheap faithful alternative is to dump the remaining queued pods at the departure point before retiring the ship, not to retain it.

**J2. Accurate.** `releaseCargoPodsDebris` empties the hold (`src/Core/Entities/ShipEntity.m:7825`), and it is called only when `add_debris` holds (`:7986-7989`), i.e. when `n_entities < 0.95 * UNIVERSE_MAX_ENTITIES` and `timeDelta < 0.125` (`:7939`). So normally a destroyed ship leaves nothing for a queued `dumpCargo`, while near the entity limit or below 8 FPS its hold survives and the queued calls still throw pods. The final E-356 row and its PROJECT.md row state exactly that.

## Verdict

NON-BLOCKING (0 HIGH, 0 MEDIUM, 1 LOW).

FINDINGS: 1
