---
phase: 26-repopulation-and-milestone-acceptance
reviewed: 2026-12-12T00:00:00Z
depth: standard
files_reviewed: 104
files_reviewed_list:
  - package.json
  - src/app/session/context.ts
  - src/app/session/save-controller.ts
  - src/app/session/sim-driver.ts
  - src/app/session/step-options.ts
  - src/app/session/test-flags.ts
  - src/sim/events.ts
  - src/sim/flight/step.ts
  - src/sim/npc/stats.ts
  - src/sim/rng.ts
  - src/sim/sim.ts
  - src/sim/world/limits.ts
  - src/sim/world/population/groups.ts
  - src/sim/world/population/kit.ts
  - src/sim/world/population/pirates.ts
  - src/sim/world/population/plan.ts
  - src/sim/world/population/police.ts
  - src/sim/world/population/repop-places.ts
  - src/sim/world/population/repop-plans.ts
  - src/sim/world/population/repop-room.ts
  - src/sim/world/population/repop-streams.ts
  - src/sim/world/population/repop-table.ts
  - src/sim/world/population/repopulate.ts
  - src/sim/world/population/spawn.ts
  - src/sim/world/population/streams.ts
  - src/sim/world/population/table.ts
  - src/sim/world/population/traders.ts
  - src/sim/world/sanitize.ts
  - src/sim/world/serialize.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/station-launch.ts
  - src/sim/world/station-responder.ts
  - src/sim/world/step.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/world.ts
  - tests/acceptance/thresholds-traffic.test.ts
  - tests/acceptance/thresholds-traffic.ts
  - tests/acceptance/traffic-run.test.ts
  - tests/acceptance/traffic-run.ts
  - tests/acceptance/traffic.traffic.ts
  - tests/app/session/hyperspace-controller.test.ts
  - tests/app/session/milestone-journey.twin.test.ts
  - tests/app/session/milestone.scenario.test.ts
  - tests/app/session/repop-session.test.ts
  - tests/app/session/save-controller.test.ts
  - tests/app/session/sim-driver.test.ts
  - tests/app/session/step-options.test.ts
  - tests/app/session/test-flags.test.ts
  - tests/e2e/helpers/milestone-journey.ts
  - tests/e2e/helpers/save-fixtures.ts
  - tests/e2e/law-docking.spec.ts
  - tests/e2e/milestone-journey.spec.ts
  - tests/e2e/repopulation.spec.ts
  - tests/guards/ai-reachability.test.ts
  - tests/guards/departure-path.test.ts
  - tests/guards/frozen-harness.test.ts
  - tests/guards/oolite-src-manifest.test.ts
  - tests/helpers/ai-world.ts
  - tests/helpers/continue-session.ts
  - tests/helpers/player-pilot.ts
  - tests/helpers/repop-fire.ts
  - tests/helpers/repop-fixtures.ts
  - tests/measure/oolite-comparison-thresholds.ts
  - tests/measure/oolite-comparison.measure.ts
  - tests/measure/oolite-repop-samples.test.ts
  - tests/measure/oolite-repop-samples.ts
  - tests/measure/repop-soak-rules.ts
  - tests/measure/repop-soak.measure.ts
  - tests/oolite-src-manifest.json
  - tests/oracles/ai/ai.self.test.ts
  - tests/oracles/population/repop-codec.ts
  - tests/oracles/population/repop-schema.ts
  - tests/oracles/population/repop.self.test.ts
  - tests/sim/ai/scenarios/patrol-replacement.scenario.test.ts
  - tests/sim/rng.test.ts
  - tests/sim/world/launch.test.ts
  - tests/sim/world/population/plan.oracle.test.ts
  - tests/sim/world/population/repop-cadence.test.ts
  - tests/sim/world/population/repop-clock.test.ts
  - tests/sim/world/population/repop-gates.oracle.test.ts
  - tests/sim/world/population/repop-places.test.ts
  - tests/sim/world/population/repop-planet.test.ts
  - tests/sim/world/population/repop-rates.oracle.test.ts
  - tests/sim/world/population/repop-station.test.ts
  - tests/sim/world/population/repop-streams.test.ts
  - tests/sim/world/population/repopulate.test.ts
  - tests/sim/world/population/spawn-ai.test.ts
  - tests/sim/world/population/traders.oracle.test.ts
  - tests/sim/world/sanitize.test.ts
  - tests/sim/world/snapshot-codec.test.ts
  - tests/sim/world/station-launch.test.ts
  - tests/sim/world/station-law-record.test.ts
  - tests/sim/world/station-responder.test.ts
  - tests/sim/world/v5-hash.test.ts
  - tests/sim/world/view-facts.property.test.ts
  - tools/ai-harness/ai-reach.ts
  - tools/ai-harness/populator-host.ts
  - tools/ai-harness/populator-record.test.ts
  - tools/ai-harness/populator-record.ts
  - tools/oolite-reference/steps/repop-anarchy.steps
  - tools/oolite-reference/steps/repop-arrival.steps
  - tools/oolite-reference/steps/repop-quiet.steps
  - tools/oolite-src-run.ts
  - vitest.acceptance-traffic.config.ts
findings:
  critical: 0
  warning: 1
  info: 3
  total: 4
  necessity: 0
status: issues_found
---

# Phase 26: Code Review Report

**Reviewed:** 2026-12-12
**Depth:** standard
**Files Reviewed:** 104
**Status:** issues_found

## Summary

I reviewed the Phase 26 diff (`62af8637..HEAD`) of every `src/` file in scope in full. I checked the large test, measure and tool files where they bear on correctness or on the reliability of the frozen harness.

I compared the port against the pinned Oolite checkout and found no divergence without a FIDELITY row:

- **`repopulatorRates` against `oolite-populator.js:225-624`.** This covers the incoming couriers without the bottleneck factor, the outgoing pack rates before the remote loop, the `*Return` rates, `hlight` before and after the police fold, the medium and heavy hunters with and without nearby systems, and the D-03 and assassin divergences (E-386, E-387).
- **The 30 gates against `systemWillRepopulate` (`:1027-1305`).** This covers order, caps, sub-branch thresholds and places.
- **The wrappers and builders.** I checked `_addPiratePack` and its four route wrappers, `_setReturnFuel`, `_nearbySafeSystem`/`_nearbyDangerousSystem`, `_addAegisRaiders`, `_addIndependentPirate` at the planet (the skipped writes), `_wormholePos`, and `_repositionForLaunch` (per-call base vector, one-call builders).
- **Station launches.** I checked `launchIndependentShip` (sunskim hull, trader writes, escort set-up with no addShipsRole) and `launchPatrol`/`behaviourStationLaunchPatrol`.
- **Engine paths.** I checked the `addShipAt:` witchspace-exit branch (`<=` scanner range, escort identity pose) and the repopulation timer (`Universe.m:6410-6433`).

The deliberate departures I came across all have their FIDELITY rows:

- the ceiling (E-394);
- the traffic queue bound (E-398);
- the planet-launch escorts (E-401);
- repopulation only in flight;
- the station start at world creation, including the tick-0 populate note in the station script row.

The snapshot and sanitize path for the widened `pending` queue is consistent: parse bounds, per-entry repair, stale `group` stripping, and an unambiguous hash token. The stateless stream keying cannot collide with the arming draw or the initial population. The release of queued traffic (founding, re-founding, owner and drop rules) matches its documented contract and is covered by `repop-station.test.ts`.

One finding affects the reliability of the frozen traffic acceptance run. The other three are minor quality items.

I read `necessity-review.md`. No necessity finding met its evidence rule. The `StepOptionsInput.repop` flag is redundant at the one production call site, but it is a test seam that test callers use, so I did not report it.

## Warnings

### WR-01: The frozen traffic harness's world set-up lives in an unpinned helper

**File:** `tests/acceptance/traffic-run.ts:64-65` (pins: `tests/guards/frozen-harness.test.ts:117-163`)

**Issue:** `traffic-run.ts` is pinned (`TRAFFIC_HARNESS_FILES`) so that the run cannot change after its first execution without the owner's trailer. Its world comes entirely from `aiWorldTwin`, `placePlayerNear` and `treeOf` in `tests/helpers/ai-world.ts`, which is not pinned in `FROZEN_PINS`, `TRAFFIC_HARNESS_FILES` or `PHASE_26_PINS`.

That helper decides the following:

- which step options the twin passes (`repop: true` and the repopulation facts, added by `27639e5a`);
- the AI tables;
- collisions;
- fire;
- the epoch-to-seed mapping.

It is also imported by many other tests, so it will keep changing. Any such edit silently changes what the frozen run measures, for example the facts handed to the repopulator or whether collisions are on. The guard stays green.

This is the same class of hole the guard exists to close: a frozen runner whose behaviour can be loosened without touching a pinned file. (The runner itself is frozen; this report does not ask for it to be edited.)

**Fix:** Either of these works:

- Freeze what the run depends on. Give the traffic harness its own small twin builder in a new pinned file, for example `tests/acceptance/traffic-twin.ts`, that calls the simulation directly. Add it to `TRAFFIC_HARNESS_FILES` in the guard (allowed without touching a pinned file, since the list lives in the guard). Moving the runner onto it needs the owner's trailer.
- Pin the helper's relevant exports by text in the guard, the way `spawnTestFlyers` is pinned:

```ts
{
  target: { kind: "function", path: "tests/helpers/ai-world.ts", name: "aiWorldTwin" },
  sha256: "<hash>",
},
{
  target: { kind: "function", path: "tests/helpers/ai-world.ts", name: "placePlayerNear" },
  sha256: "<hash>",
},
```

## Info

### IN-01: `ceiling-skipped` also reports spawn refusals that have nothing to do with the ceiling

**File:** `src/sim/world/population/repopulate.ts:216-218`

**Issue:** After `hasRoomFor` has admitted a planet or wormhole group, any failure of `spawnPlannedGroups` is reported as `ceiling-skipped`. That includes a full `MAX_WORLD_GROUPS`, a record whose scan class is unknown, a trial-spawn refusal and id exhaustion. `events.ts:73-74` documents this ("or the world's own bounds"), and `repopulate.test.ts:490-503` pins it.

Two consumers read this outcome as "refused by the ceiling":

- the soak evidence behind the owner's limit decision (`limits.ts:419-424`, "refused 8 of 35");
- the comparison measure's gate tallies.

Today the other causes are practically unreachable, so the numbers are right in practice. The outcome still cannot tell a ceiling refusal from a defect.

**Fix:** Add a distinct outcome, for example `"spawn-refused"`, for `spawnedGroups !== 1` after `hasRoomFor` passed. Keep `ceiling-skipped` for the `hasRoomFor` refusal alone.

### IN-02: A tainted overwrite confirm gives no notice

**File:** `src/app/session/save-controller.ts:354-360`

**Issue:** The new re-check of `testTainted` on the confirm path sets `saveSkipReason` and syncs the probe. Unlike the same refusal in `manualSave` (`:327-331`), it shows no "Save skipped — test changes are not saved" notice and calls no `updateProbe()`. The dialog itself was already closed by `resolveConfirm` (`src/ui/save-load.ts:259-263`), so the player confirms an overwrite and sees nothing happen. The path is reachable only through a test hook.

**Fix:** Mirror the `manualSave` branch:

```ts
if (ctx.runtime.testTainted) {
  ctx.save.saveSkipReason = "tainted";
  setSaveNotice("Save skipped — test changes are not saved");
  return;
}
```

### IN-03: The "one-character change" guard cases cannot fail

**File:** `tests/guards/frozen-harness.test.ts:200-213`

**Issue:** `should see a one-character change of %s` hashes a mutated copy of the text and asserts that the hash differs from the pin. That holds for any input short of a SHA-256 collision, and it never runs the guard's own comparison (`:188-198`).

Apply the "break the behaviour" edit: delete or weaken the real `toBe(pin.sha256)` assertion, and these cases still pass. They add test count but no protection.

**Fix:** Delete these cases. Alternatively, factor the comparison into a function, `isPinned(pin, read)`, and assert that it returns false for the mutated text and true for the real text, so the case exercises the code that guards.

---

_Reviewed: 2026-12-12_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
