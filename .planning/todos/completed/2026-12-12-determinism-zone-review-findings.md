---
created: 2026-12-12T10:00:00.000Z
title: Determinism core zone review findings (Fable whole-code review, after the v2.4 audit)
source: Fable review of the determinism core at 0ee92dce, 2026-12-12 (owner-approved whole-code reviews of critical zones)
area: sim
severity: minor
files:
  - src/app/game-loop.ts
  - src/sim/loop.ts
  - src/sim/world/population/spawn.ts
  - src/app/session/world-lifecycle.ts
  - src/app/session/traffic.ts
  - src/app/session/station-install.ts
  - .planning/PROJECT.md
---

## Problem

No determinism break: snapshot, JSON, restore after every tick matched the uninterrupted run hash for hash in four
scenarios (pirate fight, wanted player, repopulation at full rates, a world born at tick 500,000). Three LOW findings:

1. **F1 — the live loop drops ticks at 25 to 30 fps.** `src/app/game-loop.ts:71` zeroes the accumulator on every
   frame that ran exactly `MAX_STEPS_PER_FRAME` (5) steps, even with no backlog, so an ordinary 34 to 41 ms frame
   loses its remainder. Measured over 10 s: 29 fps 99.7 %, 27 fps 97.5 %, 25 fps 93.75 % game speed; the
   interpolation alpha also snaps to 0. The tick-indexed hash contract is unaffected. Same rule in
   `src/sim/loop.ts` `runToSteps`. Also: `game-loop.ts:53` lets a NaN delta through (one NaN freezes the loop),
   where `sim/loop.ts` `clampFrameDelta` throws.
2. **F2 — every world is built on tick base 0 while it runs on the session tick.** `stepWorld` runs on
   `player.tick` (cumulative for the page session, reset only at boot and F2 Load), but the populator is called
   without a tick (`spawn.ts:766`, `:874` `options.tick ?? 0`), so `startStation`'s randomised first evaluation
   (`wakeAt` in 1..121) is already past in any world born after session tick 121 and fires on the first step.
   Measured, same seed and inputs: born at tick 0, the station first acts at tick 85 (22 shots, 9 hits in 2400
   steps); born at tick 500,000, on step 1 (12 shots, 1 hit). Deterministic (the tick is hashed), but the Node twin
   and the acceptance runs only exercise birth at tick 0. PROJECT.md:443 says the world tick "restarts at 0 at each
   launch, arrival and in-flight Continue", which is not true. Related FIDELITY E-370.
3. **F3 — the destination station's hull lands on a network-timed tick** (`station-install.ts:152-185`,
   `:208-234`, read every tick at `sim-driver.ts:363`). Until it lands the station is no laser candidate and the
   player's contact uses the dock box; on a failed fetch it stays so for the whole visit, with no retry. Recorded
   decision O3 (also the Sonnet integration WARNING of the v2.4 audit).

## Solution

1. `if (steps === MAX_STEPS_PER_FRAME && accumulator >= DT) accumulator = 0;` in the live loop (re-check the
   pinned replay tests if `sim/loop.ts` changes too); reject or zero a non-finite delta.
2. Minimal: pass the current tick into the populate closure (`createSystemPopulate` reads `ctx.core.state?.tick`)
   so `spawnTick`, `createPriorityAi` and `startStation` use the real base, and correct PROJECT.md:443. Cleaner: a
   world-own birth-relative tick (hashed field, snapshot version bump). Moves twin hashes (standing re-pin approval
   applies with the cause measured).
3. Hold the arrival's first world step until `ensureStationHulls` settles, or load the three station hulls at
   boot, and retry on rejection.

## Closed by Phase 26.1

- F1 (the live loop drops ticks at 25 to 30 fps, a NaN delta freezes it): plan 26.1-05.
- F2 (every world is built on tick base 0): plan 26.1-04 (every world is born on the session tick it starts at; PROJECT.md G-25-2 row corrected).
- F3 (the destination station's hull lands on a network-timed tick, DET-F3): stays out of scope under the recorded decision O3 (CONTEXT.md); no plan of this phase changes it.
