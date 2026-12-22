---
phase: 29-planet-and-sun-contact
reviewed: 2026-12-16T14:52:21Z
depth: standard
diff_base: edca0bd7
reviewed_head: b800b844
files_reviewed: 39
files_reviewed_list:
  - CHANGELOG.md
  - FIDELITY.md
  - src/app/probe.ts
  - src/app/session/event-router.ts
  - src/app/session/render-driver.ts
  - src/app/session/traffic.ts
  - src/content/explosions.ts
  - src/content/schemas/explosion.ts
  - src/render/bodies/explosions.ts
  - src/sim/combat/death.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/stellar.ts
  - src/sim/combat/step.ts
  - src/sim/events.ts
  - src/sim/flight/torus.ts
  - src/sim/npc/behaviours/land.ts
  - src/sim/sim.ts
  - src/sim/world/debris.ts
  - src/sim/world/kill.ts
  - src/sim/world/population/pirates.ts
  - src/sim/world/step.ts
  - src/ui/game-over.ts
  - tests/app/session-order.test.ts
  - tests/app/session/death-flow.test.ts
  - tests/app/session/event-router-wreck.test.ts
  - tests/app/session/render-driver.test.ts
  - tests/app/session/traffic.test.ts
  - tests/guards/v25-seams-tripwire.test.ts
  - tests/sim/ai/scenarios/departures.scenario.test.ts
  - tests/sim/combat/kill.property.test.ts
  - tests/sim/combat/ledger.test.ts
  - tests/sim/combat/stellar.property.test.ts
  - tests/sim/combat/stellar.test.ts
  - tests/sim/torus.test.ts
  - tests/sim/world/buoy-clearance.test.ts
  - tests/sim/world/heat-death-blast.test.ts
  - tests/sim/world/kill.test.ts
  - tests/sim/world/stellar-cadence.test.ts
  - tests/ui/game-over.test.ts
findings:
  critical: 0
  warning: 1
  info: 6
  total: 7
  necessity: 0
status: issues_found
---

# Phase 29: Code Review Report

**Reviewed:** 2026-12-16T14:52:21Z
**Depth:** standard
**Files Reviewed:** 39
**Status:** issues_found

## Summary

The contact pass, its ledger branch and the death path hold up: no missed, doubled or wrongly credited death was found. The one
defect is in the render layer. The new wreck clouds live three times as long as a ship's explosion, and the explosion pool, which
was not changed for them, can now cut a visible cloud off while free slots exist.

What was traced, with the result:

| Question | Result |
|----------|--------|
| A death missed or doubled | One record per target in the pass; the ledger skips a doomed target and a player already killed; `killShip` and `killPlayer` do nothing on a second call |
| Credit | `PLANET_ID` and `SUN_ID` name no ship in the store, so `creditedKiller`, `creditOf` and `settleKill` all reach nobody. An earlier lethal laser or ram record of the same tick keeps its credit |
| The wrong system | `stepOnce` dispatches the events of each tick before the next tick runs, so the arrival pose is in place before the pass runs again. The one exception, a failed arrival, is the filed todo `2026-12-16-steps-after-failed-arrival` |
| Tick order | The poses are read after `stepWorld` (which retires landed ships and sanitises) and before the collision response, as D-18 asks |
| No world, collisions off, traffic off | The player's record passes all three gates. The station name falls back to `stationDef`, which the arrival replaces (`hyperspace-controller.ts:155`) |
| Docked, launching, dead | The ledger kills only `inFlight`; a dead player returns before the pass |
| Start poses | Arrivals, launches, lane placements and planet launches start outside both bodies. Of the browser specs that move the ship, only `star-glare` and `sun-glare` were checked: both stay outside contact. The poses of the other ten were not checked |
| NaN and aliasing | A non-finite pose or radius gives no contact. The event and record vectors are copies |
| Allocation per frame | `createShipField` in `renderFrame` adds a few small objects of constant number per frame, beside the contact arrays that function already builds. No growth with the number of ships |
| Oolite | `CollisionRegion.m`, `OOPlanetEntity.m`, `ShipEntity.m`, `PlayerEntity.m` and `Universe.m` agree with the claims checked. No unrecorded difference in the contact rule was found |

Checks run: eight file filters in Docker, of which seven matched a file (`stellar`, `stellar.property`, `stellar-cadence`,
`event-router-wreck`, `death-flow`, `torus`, `v25-seams-tripwire`): 142 tests passed. One scratch reproduction for WR-01, deleted
afterwards. Lint, typecheck, the browser specs and the full suite were not run in this review.

The codebase-memory index dates from 2026-12-14, before this phase, so all conclusions rest on the files themselves.

Not counted as findings, as instructed: the pirate that follows a landed leader into the planet, and FIDELITY rows whose line
numbers were already off.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: A live explosion cloud is cut off while the pool still has free slots

**Classification:** WARNING
**File:** `src/render/bodies/explosions.ts:559-560` (caused by the new producer at `src/app/session/event-router.ts:1043-1058`)
**Issue:** `add` always takes the next slot of a ring (`const slot = head; head = (head + 1) % EXPLOSION_POOL`) and never looks
whether that slot is still drawing or another one is free. Until this phase every explosion lasted 1 to 1.5 s, so an overwrite
needed 16 adds in about 1.5 s. A wreck's cloud lasts 4.5 s, and one destroyed ship now makes up to five adds (a Cobra throws out 0
to 4 wrecks, which burn out within about 0.7 s). Sixteen adds within 4.5 s are now enough, and the expired ship explosions between
them still use up the ring.

Reproduced in the container with the real layer: five ships die 0.75 s apart, each with one wreck, and the player dies at 3.5 s.
Before the player's eight bursts 7 explosions are live. After them 14 are live, not 15, although the pool holds 16: the first
wreck's cloud disappears in the middle of its life. The player would see a cloud vanish at the moment of death or in a large fight.
The router adds every wreck of the system whatever its distance, so a fight out of sight uses the same slots.

The header (`explosions.ts:22`) says that a seventeenth **simultaneous** explosion overwrites the oldest. That is no longer what
happens. The pool test (`tests/render/explosion-layer.test.ts:730`) adds 17 explosions at one instant with one duration, so it
passes either way.
**Fix:** Prefer a free slot, and evict only when none is free:

```ts
/** A free slot, or the slot with the earliest start when all 16 are live. */
function takeSlot(flightTime: number): number {
  let oldest = 0;
  for (let slot = 0; slot < EXPLOSION_POOL; slot += 1) {
    const age = flightTime - (startTime[slot] ?? Number.NaN);
    // A NaN start, an expired slot and a start in the future are all free.
    if (!(age >= 0 && age < (duration[slot] ?? 0))) return slot;
    if ((startTime[slot] ?? 0) < (startTime[oldest] ?? 0)) oldest = slot;
  }
  return oldest;
}
```

This is a sketch and was not run. `head` is then unused. If a flash can outlive its cloud, the free test must use the longer of the
two. Add a test with mixed durations: the five-ship case above must keep all 15 explosions. Real overflow (more than 16 live) stays
possible; a larger `EXPLOSION_POOL` is a separate decision, because it sets the instance buffers and the overdraw.

## Info

### IN-01: The soak cannot tell a planet death from an unexplained one, so its zero rule now fails on planet deaths

**Classification:** INFO
**File:** `tests/measure/soak.measure.ts:1217-1218`, `:1437` (not in the diff; its premise changed with `src/sim/combat/stellar.ts`)
**Issue:** A contact death posts no `shipHit` and credits nobody, so `classify` finds no lethal source and files it in class 5,
"unattributed", which must be 0. D-02 accepts that a ship can die at the planet. According to 29-03-SUMMARY.md the soak exited 1:
all three of its runs failed this assertion with 2, which comes before the `d28OutsideShape` check, and the victims had to be
matched to the planet by a scratch script. While this stays so, a real unattributed kill looks the same as a planet death, whatever comes out of the separate
investigation of the pirates.
**Fix:** Give the soak a class of its own for a ship within reach of the planet or the sun at its death, with no killer and no
lethal hit, and report it per kill. This changes a detector, so it goes through the test-decision consensus first.

### IN-02: A wreck test claims a per-model check that it cannot make

**Classification:** INFO
**File:** `tests/app/session/event-router-wreck.test.ts:279-293`
**Issue:** "uses the wreckage setting for every one of the five models, never a model's own" loops over the five wreck models, but
`wreckExploded` (`src/sim/events.ts:400-403`) carries no model key. The five events differ only in `radius`, so the router cannot
know the model, and the test repeats the single-wreck case five times.
**Fix:** Drop the loop, or state what it does show (the setting does not depend on the radius). The choice of one setting for all
models is fixed by the event's shape.

## Cross-AI findings (added by the orchestrator)

The same tree was read by Codex (gpt-6.2-sol), DeepSeek v4.1 Flash and SubQ Savant 1.4. DeepSeek reported WR-01 independently with
its own reproduction; SubQ reported nothing. Codex reported the four findings below, each checked against the source here.

### IN-03: A wreck's cloud survives docking

**File:** `src/app/session/event-router.ts:1325`, `src/render/bodies/explosions.ts:691`
**Issue:** docking ends the world but keeps the scene, and `flightTime` does not advance while docked (`src/sim/flight/step.ts:518`).
A cloud that was live at the moment of docking is therefore still live at the next launch, however long the stay. The same held for
a ship's explosion, for at most 1.5 s of play; the wreck's 4.5 s make it more likely.
**Fix:** empty the explosion layer when the player docks.

### IN-04: A comms line sent on the sender's last tick is dropped

**File:** `src/app/session/event-router.ts:607-620`, `src/sim/combat/step.ts:1375`
**Issue:** `commsSenderName` looks the sender up in the live store, but `commitWorld` has removed a ship that died on that tick
before the app dispatches the events. Its comment says the opposite. The fault is older than this phase (a laser kill does it too).
**Fix:** put the sender's and the referenced ships' keys on the event when it is queued.

### IN-05: The landing exemption does not ask for a ship

**File:** `src/sim/combat/stellar.ts:94`
**Issue:** a snapshot edited by hand can hold a pod or a plate with the behaviour `LAND_ON_PLANET`; the planet would spare it. The
game never gives a pod or a plate that behaviour.

### IN-06: The dust factor builds a ship field per frame

**File:** `src/app/session/render-driver.ts:706`
**Issue:** a few small objects per frame, of constant number. Two other reviewers looked at the same line and found it sound beside
the contact arrays that the function already builds.

---

_Reviewed: 2026-12-16T14:52:21Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
