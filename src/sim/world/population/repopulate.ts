// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator: its clock (Phase 26, WORLD-19 criterion 1; FIDELITY E-391)
 * and the gates each fire rolls (criterion 2).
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
 * (T-26-13). Each fire posts one `repopulated` event.
 *
 * A fire walks the 30 gates of `systemWillRepopulate` in script order and
 * settles each before the next: its draw, its cap against the ships live at
 * that moment (so a gate sees the ships an earlier gate of the same fire
 * added), then its group. A group enters whole or not at all, and only under
 * the entity ceiling (`hasRoomFor`, D-01; FIDELITY E-394). The event lists
 * every gate whose draw passed, with one outcome each. A station gate's group
 * goes into the main station's launch queue (`queueTraffic`), whole or, at the
 * queue's bound, not at all (`queue-full`). A planet gate's group launches from
 * the main planet (`repositionForLaunch`).
 *
 * Every draw is a stateless fork of the world seed by roll and gate
 * (`repop-streams.ts`), so a group never moves with another gate's outcome and
 * never shares a stream with the initial population.
 */

import { wakeTickAfter } from "../../ai/time.js";
import type {
  RepopGateOutcome,
  RepopulatedGate,
  SimEvent,
} from "../../events.js";
import { statsFor } from "../../npc/stats.js";
import type { NpcFlightStats, RepopulationFacts } from "../../npc/stats.js";
import { createRngState, forkSeed, mix32, rngNext } from "../../rng.js";
import type { RngState } from "../../rng.js";
import type { SystemLayout } from "../layout.js";
import { MAX_UINT32, REPOPULATION_ENTITY_LIMIT } from "../limits.js";
import { queueTraffic } from "../station-launch.js";
import { isPristinePopulator } from "../world.js";
import type { World } from "../world.js";
import type { GroupPlan } from "./groups.js";
import { repositionForLaunch, wormholePosition } from "./repop-places.js";
import { planForGate } from "./repop-plans.js";
import { hasRoomFor } from "./repop-room.js";
import { gateDraw, repopStream } from "./repop-streams.js";
import { REPOPULATOR_GATES, rollGate } from "./repop-table.js";
import type { RepopBuilderId, RepopulatorGate } from "./repop-table.js";
import { spawnPlannedGroups } from "./spawn.js";
import type { RepopulatedEntry } from "./spawn.js";
import type { PopulationTag } from "./streams.js";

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

/** The live ships of a primary role (`countShipsWithPrimaryRole`), counted now. */
function liveShipsOfRole(world: World, role: string): number {
  let count = 0;
  for (const entity of world.store.live) {
    if (entity.kind === "ship" && !entity.dead && entity.role === role) {
      count += 1;
    }
  }
  return count;
}

/** One fire of the clock: where it happens and which roll it is. */
interface Fire {
  readonly world: World;
  readonly facts: RepopulationFacts;
  readonly layout: SystemLayout;
  readonly tick: number;
  readonly roll: number;
  readonly flight: readonly NpcFlightStats[] | undefined;
}

/**
 * The builders that add all their ships at the planet in one `_addGroup` call.
 * A pack's ships are added one by one, the leader and each assistant.
 */
const ONE_CALL_BUILDERS: readonly RepopBuilderId[] = [
  "_addIndependentPirate",
  "_addAegisRaiders",
];

/**
 * Where the group `builder` planned for a wormhole or a planet gate enters,
 * drawn from `location`. Each call that adds ships at the planet repositions
 * its own ships alone (`oolite-populator.js:2374-2378`, `:2405-2409`).
 */
function entryOf(
  { layout, flight }: Fire,
  gate: RepopulatorGate,
  builder: RepopBuilderId,
  { ships }: GroupPlan,
  location: RngState,
): RepopulatedEntry {
  if (gate.place !== "planet") {
    return { kind: "wormhole", centre: wormholePosition(location) };
  }
  const maxSpeeds = ships.map(
    ({ recordKey }) => statsFor(flight, recordKey).maxFlightSpeed,
  );
  const calls = ONE_CALL_BUILDERS.includes(builder)
    ? [maxSpeeds]
    : maxSpeeds.map((maxSpeed) => [maxSpeed]);
  return {
    kind: "planet",
    poses: calls.flatMap((call) => repositionForLaunch(layout, call, location)),
  };
}

/**
 * Settle one gate: undefined when its draw failed, else its outcome, with the
 * group it created already in the world.
 */
function settleGate(
  fire: Fire,
  gate: RepopulatorGate,
): RepopGateOutcome | undefined {
  const { world, facts, layout, tick, roll } = fire;
  const decided = rollGate(
    gate,
    facts.rates,
    (role) => liveShipsOfRole(world, role),
    (ordinal, slot) => gateDraw(world.worldSeed, roll, ordinal, slot),
  );
  if (decided.kind === "missed") return undefined;
  if (decided.kind === "capped") return "cap-skipped";
  if (decided.status.kind === "cut") return "cut";
  const plan = planForGate(facts, world.worldSeed, roll, gate.ordinal);
  if (plan === undefined || plan.ships.length === 0) return "empty";
  if (!hasRoomFor(world, plan.ships.length)) return "ceiling-skipped";
  if (gate.place === "station") {
    return queueTraffic(world, roll, gate.ordinal, plan)
      ? "created"
      : "queue-full";
  }
  const stream = (tag: PopulationTag) =>
    repopStream(world.worldSeed, roll, gate.ordinal, tag);
  const { spawnedGroups } = spawnPlannedGroups(
    world,
    layout,
    [plan],
    facts.records,
    {
      entityLimit: REPOPULATION_ENTITY_LIMIT,
      tick,
      ai: facts.autoAi,
      repopulated: {
        stream,
        entry: entryOf(fire, gate, decided.builder, plan, stream("location")),
      },
    },
  );
  // The world's own bounds (its group records and ids) can refuse a group the
  // ceiling admits; either way it enters whole or not at all.
  return spawnedGroups === 1 ? "created" : "ceiling-skipped";
}

/** Settle every gate in script order, each before the next. */
function settleGates(fire: Fire): readonly RepopulatedGate[] {
  const listed: RepopulatedGate[] = [];
  for (const gate of REPOPULATOR_GATES) {
    const outcome = settleGate(fire, gate);
    if (outcome !== undefined) listed.push({ gate: gate.ordinal, outcome });
  }
  return listed;
}

/**
 * Advance the repopulation clock of `world` to `tick`: arm it when pristine,
 * or fire it when the deadline has come, adding the groups its gates create
 * and posting one `repopulated` event into `events`. The caller passes the
 * facts only when repopulation is on, with the system's layout, and the flight
 * table, whose top speeds the ships that launch from the planet drift at.
 */
export function repopulate(
  world: World,
  facts: RepopulationFacts,
  layout: SystemLayout,
  tick: number,
  events: SimEvent[],
  flight?: readonly NpcFlightStats[],
): void {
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
  const gates = settleGates({ world, facts, layout, tick, roll, flight });
  events.push({ kind: "repopulated", roll, gates });
}
