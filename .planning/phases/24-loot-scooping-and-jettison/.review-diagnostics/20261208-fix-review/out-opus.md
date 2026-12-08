## Method

I read the whole diff d816cb4d..c99aa6b7, the code around each fix at c99aa6b7, and the cited Oolite code at 7437f22. I treated the triage and the fix report as claims to check.

I ran the ten test files that carry the new sim and app tests in Docker: 339 passed. I ran them again with F2, F3, F4 and F6 taken out, using single-file read-only mounts and no repository change. 10 tests failed, and they cover all four fixes. For F1, F5 and F7 I judged the tests by reading. I did not run the full suite, the browser specs or the acceptance run. The scratch files are deleted.

## Findings

**LOW — E-191 calls the F8 rule for a good without stock "faithful", but it differs from Oolite (already filed as a todo)**

- **Evidence, Wegolite:**
  - `isMarketRowSelectable` (`src/ui/station-model.ts:334`) returns `stock > 0 || held > 0`. Up, Down and a click therefore skip a good with no stock and none held.
  - `FIDELITY.md:234` (E-191) describes this rule and is marked "faithful".
  - The same row still gives "not traded here" as a reason. F1 removed that case.
- **Evidence, Oolite:**
  - The filter is off by default (`PlayerEntity.m:1904`) and then keeps every good (`:9570-9574`).
  - Every listed good gets a row with its own key and no stock test (`:9654-9698`).
  - `setSelectableRange` covers all those rows, and `setSelectedRow:` refuses only a row outside the range or one with the skip key (`GuiDisplayGen.m:453-466`).
- **Scenario:** the player opens F8 with no Alien Items in the hold. The row cannot be selected, so its comment line cannot be read. The same happens with any good that is sold out and not held. Selling is not affected, because a held good is selectable.
- **Scope:** the behaviour is older than this diff. F1 moved Alien Items onto this rule and left the record wrong. `2026-12-08-market-row-without-stock-is-not-selectable.md` describes both parts correctly.
- **Fix:** the todo's solution is right: make every row selectable and let `planBuy` answer `noStock`. Until then, change E-191 to a divergence that names the todo, and drop "not traded here". This does not need to hold up the phase.

I found no other defect. Results for each question in the brief:

- **F1:**
  - Both save allow-lists now come from the whole catalogue, and `main.ts` uses the same helper as the tests.
  - I found no remaining `tradeable` filter or 16-goods assumption in `src` or `tools`. The older 16-key row in PROJECT.md is amended by the new one.
  - Merging pods at docking cannot push a kg or g good over the hold's capacity: n pods plus the largest safe amount still count as at most n pods.
  - The "EXPORT SURPLUS" hint still needs stock, so it cannot advertise Alien Items that are not there.
- **F2:**
  - The predicate matches `ShipEntity.m:1858-1876` for the entity states that Wegolite has.
  - It is applied to the colliders, the laser candidates, new ident locks and the collision chains. The other Oolite uses named in the triage have no counterpart (E-336, E-32).
  - An existing lock stays, as in `PlayerEntity.m:3595-3628`.
  - In ordinary play every tow ends in a capture or in `releaseTow`, also when the hauler dies or leaves. I found no path that leaves a pod stuck in `TRACTORED`.
- **F3:**
  - The guard reads index 0 before the frame's steps. In the first step the jettison runs before Shift+R and before any capture, so the confirmed press throws out the commodity it named.
  - I found no other way outside the recorded 10 s window.
- **F4:** an NPC tow can only start with the same kind facts that the tow reads later. Those facts do not disappear during a normal session, so no ordinary tow is let go.
- **F5:** both records are accurate (see J2).
- **F6:**
  - Every reader of `available` asks how much the ship can still scoop, so the limit of 200 is right for them.
  - The readers that size a demand from the victim's hold use `capacity`, which is unchanged.
- **F7:**
  - `ejectPod` is the only producer, and it copies the commodity from the spawned pod.
  - The HUD is the only reader of the new field. It ignores NPC pods, so the empty name of an anonymous pod is never shown.
- **Tests and determinism:**
  - F5's test pins existing behaviour, as the fix report says.
  - F7's test dispatches an event for a pod that is not in the world, which the old lookup would have dropped silently.
  - No fix adds or reorders a random draw, changes an iteration order or adds a saved field. F2, F4 and F6 change simulation results only in the cases they are meant to change.

## Points

**J1: keep Wegolite's behaviour.**

- **What Oolite does:** the brief's reading is right. Neither `dumpCargo` nor `dumpItem:` asks whether the ship is still in the universe, and I found no code that cancels the delayed calls. The remaining pods do appear.
- **Why it looks like a side effect:** removal clears the ship's linked-list neighbours (`Entity.m:269-309`), so `checkScannerIgnoringUnpowered` (`ShipEntity.m:8486-8526`) finds nobody. No pirate hears `cargoDumpedNearby` for these pods, so they do not count toward the demand. The recoil also goes to a ship that is no longer there.
- **Why ours is clearly better:** cargo leaves a ship only while the ship exists. To follow Oolite, Wegolite would have to keep departed ships, their holds and their schedules in the hashed state and the snapshot, only to reproduce pods from empty space.
- **Cost:** a pirate or the player can find a few pods fewer after a trader escapes. That is acceptable, and E-356 records it.

**J2: the record is accurate.**

- `releaseCargoPodsDebris` empties the hold at `ShipEntity.m:7825`, before it decides which pods survive. Later calls then find nothing.
- `becomeExplosion` reaches it only if the ship is visible or within scanner range (`:7930`), and only if `add_debris` holds (`:7939`, `:7986-7989`). That means under 95 % of the entity limit and a frame time under 0.125 s. The three exceptions in the record are the exact negation.
- In those cases nothing else empties the hold, and `dumpCargoItem:` does not test for a dead ship. "The queued pods still appear" is therefore right. Near the limit it holds until `addEntity:` itself refuses, which is E-354's subject.
- The same line 7930 also tests `suppressExplosion`. That is a script hook, and I found no use of it in Oolite's core scripts, so it does not need to be in the record.
- The PROJECT.md row says the same in shorter form and is also correct.

## Verdict

NON-BLOCKING: 0 HIGH, 0 MEDIUM, 1 LOW (already filed as a todo).

FINDINGS: 1
