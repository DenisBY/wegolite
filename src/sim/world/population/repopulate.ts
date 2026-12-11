// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's clock (Phase 26, WORLD-19 criterion 1; FIDELITY E-391).
 *
 * Oolite arms `next_repopulation = randf() * SYSTEM_REPOPULATION_INTERVAL`
 * (20 s, `Universe.h:167`) at every system set-up (`Universe.m:1293`,
 * `:1679`). Each `update:` subtracts the frame's time and, when the timer drops
 * strictly below zero, calls the world script's `systemWillRepopulate` and
 * resets the timer to 20 s (`Universe.m:6410-6433`): the overshoot is dropped,
 * not carried. It does so before the update's entity loop takes its count, so
 * the ships the script adds are updated in the same frame.
 *
 * In ticks, on the world's `PopulatorClock` (uint32 `nextTick` and `rolls`,
 * pristine `{0, 0}`, already hashed and snapshotted):
 *
 * - arm: a pristine clock is armed on the first step that carries the facts,
 *   `nextTick = wakeTickAfter(tick, 20 * u)`, where `u` is the first value of
 *   the world's repopulation stream at roll 0 under the arming tag 0
 *   (`forkSeed(worldSeed, 0, "repop")`); a float64 draw where Oolite's
 *   `randf()` is a float32 (recorded in E-391). A Continue or an arrival is a
 *   new world, so its clock is pristine and arms from its own seed. A world
 *   that never gets the facts never arms and keeps `{0, 0}`;
 * - fire: on the first tick at or past `nextTick`, which `wakeTickAfter` makes
 *   the first tick strictly past the deadline, as Oolite's strict `< 0`;
 *   `rolls` goes up by one (the first fire is roll 1, so roll 0 belongs to the
 *   arming draw alone) and `nextTick` is the fire tick plus
 *   {@link REPOPULATION_PERIOD_TICKS} (2401): the reset, not an accumulation.
 *   The period is the reset measured from a tick boundary, the first tick
 *   strictly past 20 s, and Oolite's own cadence at 120 Hz: its timer, reset
 *   to 20 and counted down by 1/120 s a frame in float64, first drops below
 *   zero on the 2401st frame, every time. `wakeTickAfter(tick, 20)` is not
 *   used for it: `tick / 120 + 20` rounds below the next tick for some ticks
 *   and would give 2400.
 *
 * A fire always moves `nextTick` past the tick it fires on, so a forged clock
 * from a snapshot fires at most once before it falls into the 20 s cadence
 * (T-26-13). Each fire posts one `repopulated` event; its gate list stays empty
 * until the gates are rolled (plan 26-08). No ship is created here yet.
 */

import { wakeTickAfter } from "../../ai/time.js";
import type { SimEvent } from "../../events.js";
import type { RepopulationFacts } from "../../npc/stats.js";
import { createRngState, forkSeed, mix32, rngNext } from "../../rng.js";
import { MAX_UINT32 } from "../limits.js";
import { isPristinePopulator } from "../world.js";
import type { World } from "../world.js";

/** Oolite's `SYSTEM_REPOPULATION_INTERVAL` (`Universe.h:167`), in seconds. */
export const REPOPULATION_INTERVAL_S = 20;

/**
 * Ticks from a fire to the next deadline: the first tick strictly past 20 s
 * after a tick boundary, 2401 at 120 Hz.
 */
export const REPOPULATION_PERIOD_TICKS = wakeTickAfter(
  0,
  REPOPULATION_INTERVAL_S,
);

/**
 * The roll the arming draw is taken from: the fires count from 1, so no gate
 * of any fire draws from it.
 */
const ARMING_ROLL = 0;

/**
 * The arming draw's tag under the roll's seed. The gate streams of a roll use
 * `gate + 1` (`repop-streams.ts`), so 0 is no gate's.
 */
const ARMING_TAG = 0;

/** The arming draw `u` in [0, 1) of a world: `randf()` at `Universe.m:1293`. */
function armingDraw(worldSeed: number): number {
  return rngNext(
    createRngState(
      mix32(forkSeed(worldSeed, ARMING_ROLL, "repop"), ARMING_TAG),
    ),
  );
}

/**
 * Advance the repopulation clock of `world` to `tick`: arm it when pristine,
 * or fire it when the deadline has come, posting one `repopulated` event into
 * `events`. The caller passes the facts only when repopulation is on.
 */
export function repopulate(
  world: World,
  facts: RepopulationFacts,
  tick: number,
  events: SimEvent[],
): void {
  // The facts feed the gates (plan 26-08); the clock reads none of them.
  void facts;
  if (isPristinePopulator(world.populator)) {
    world.populator.nextTick = wakeTickAfter(
      tick,
      REPOPULATION_INTERVAL_S * armingDraw(world.worldSeed),
    );
    return;
  }
  if (tick < world.populator.nextTick) return;
  const roll = Math.min(world.populator.rolls + 1, MAX_UINT32);
  world.populator.rolls = roll;
  world.populator.nextTick = Math.min(
    tick + REPOPULATION_PERIOD_TICKS,
    MAX_UINT32,
  );
  events.push({ kind: "repopulated", roll, gates: [] });
}
