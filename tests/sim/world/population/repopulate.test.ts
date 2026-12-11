// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's gates on a fire of its clock (Phase 26, plan 26-08,
 * WORLD-19 criteria 1 and 2, D-01).
 *
 * The gates are forced through the rates the facts carry: a rate of 1 always
 * fires (the draw is below 1) and a rate of 0 never does. The expected
 * values come from Oolite's script and engine, never from a run:
 * `_wormholePos` puts an arrival 2 to 5 km from the witchpoint, the origin
 * (`oolite-populator.js:2348-2356`), and a ship added there comes out of
 * witchspace heading for the planet at 50 m/s (`ShipEntity.m:11800-11825`).
 */

import { describe, expect, it } from "vitest";

import type { SimEvent } from "../../../../src/sim/events.js";
import { length, rotate, vec } from "../../../../src/sim/math.js";
import type { RepopulationFacts } from "../../../../src/sim/npc/stats.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { buildNeighbourhood } from "../../../../src/sim/world/neighbourhood.js";
import {
  repopulatorRates,
  systemFactsFrom,
} from "../../../../src/sim/world/population/plan.js";
import type {
  RepopulatorRates,
  SystemFacts,
} from "../../../../src/sim/world/population/plan.js";
import { repopulate } from "../../../../src/sim/world/population/repopulate.js";
import { populationDraws } from "../../../../src/sim/world/population/streams.js";
import { POPULATOR_ENTRIES } from "../../../../src/sim/world/population/table.js";
import { buildFreighter } from "../../../../src/sim/world/population/traders.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  committedAiTrafficContent,
} from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import { galaxySystems } from "../../../helpers/population-fixtures.js";

const { system, layout } = laveFixture();

const SEED = 0x1234abcd;

/** The most ticks a clock waits for its first fire: 20 s at 120 Hz, and one. */
const FIRST_FIRE_TICKS = 2402;

describe("repopulate", () => {
  it("should bring a trader group in 2 to 5 km from the witchpoint on the first fire, thinking on that tick", () => {
    // Arrange
    const twin = aiWorldTwin({
      repop: true,
      repopRates: (rates) => forced(rates, { incoming: ["traderFreighters"] }),
    });

    // Act
    const fire = stepToFire(twin);

    // Assert
    expect(fire.gates).toEqual([{ gate: 0, outcome: "created" }]);
    const trader = fire.newShips.find((ship) => ship.role === "trader");
    if (trader === undefined) throw new Error("no trader arrived");
    // One tick of flight at most after the spawn: under a metre.
    expect(length(trader.position)).toBeGreaterThan(2000 - 1);
    expect(length(trader.position)).toBeLessThan(5000 + 1);
    expect(trader.spawnTick).toBe(fire.tick);
    // A think that was due on the spawn tick and did not run is still due.
    expect(trader.ai?.nextThinkTick).toBeGreaterThan(fire.tick);
  });

  it("should bring the same group in again for the same world seed and roll", () => {
    // Arrange
    const first = createWorld(SEED);
    const second = createWorld(SEED);
    const facts = factsForcing({ incoming: ["traderFreighters"] });

    // Act
    fireOnce(first, facts);
    fireOnce(second, facts);

    // Assert
    expect(first.store.live.length).toBeGreaterThan(0);
    expect(second.store.live).toEqual(first.store.live);
  });

  it("should draw the group from streams the initial population of that seed never uses", () => {
    // Arrange
    const world = createWorld(SEED);
    const facts = factsForcing({ incoming: ["traderFreighters"] });

    // Act
    fireOnce(world, facts);

    // Assert: the founder's accuracy is a continuous draw, so it tells the
    // streams apart.
    const initial = new Set(
      POPULATOR_ENTRIES.flatMap(({ ordinal }) =>
        [0, 1, 2, 3].map(
          (groupIndex) =>
            buildFreighter(
              facts.system,
              facts.records,
              populationDraws(SEED, ordinal, groupIndex),
              { arriving: true },
            )[0]?.accuracy,
        ),
      ),
    );
    const [founder] = world.store.live;
    expect(initial.size).toBeGreaterThan(POPULATOR_ENTRIES.length);
    expect(initial.has(founder?.steer.accuracy)).toBe(false);
  });

  it("should bring the leader out of witchspace heading for the planet at 50 m/s", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    fireOnce(world, factsForcing({ incoming: ["traderFreighters"] }));

    // Assert: each tilt of `getWitchspaceExitRotation` is at most 128 / 1024
    // (Universe.m:8776-8791), so the nose stays within about 20 degrees of
    // the planet's direction, Wegolite's -z.
    const [leader] = world.store.live;
    if (leader === undefined) throw new Error("no ship arrived");
    const nose = rotate(leader.orientation, vec(0, 0, -1));
    expect(-nose.z).toBeGreaterThan(Math.cos((21 * Math.PI) / 180));
    expect(leader.speed).toBe(50);
  });
});

// Helpers

/** The gates to force, by direction and rate key. */
interface Forced {
  readonly incoming?: readonly (keyof RepopulatorRates["incoming"])[];
  readonly outgoing?: readonly (keyof RepopulatorRates["outgoing"])[];
}

/** `rates` with the named gates always firing and every other never. */
function forced(rates: RepopulatorRates, force: Forced): RepopulatorRates {
  const incoming = { ...rates.incoming };
  for (const key of Object.keys(incoming) as (keyof typeof incoming)[]) {
    incoming[key] = force.incoming?.includes(key) === true ? 1 : 0;
  }
  const outgoing = { ...rates.outgoing };
  for (const key of Object.keys(outgoing) as (keyof typeof outgoing)[]) {
    outgoing[key] = force.outgoing?.includes(key) === true ? 1 : 0;
  }
  return { incoming, outgoing, shuttle: 0 };
}

/** Lave's facts as the session builds them. */
function laveFacts(): SystemFacts {
  return systemFactsFrom(
    system,
    buildNeighbourhood(galaxySystems(0), system.systemIndex),
    layout,
  );
}

/** Lave's repopulation facts with the named gates forced. */
function factsForcing(force: Forced): RepopulationFacts {
  const content = committedAiTrafficContent();
  if (content.ai === undefined) throw new Error("no AI tables");
  const facts = laveFacts();
  return {
    rates: forced(repopulatorRates(facts), force),
    system: facts,
    records: content.populationRecords,
    autoAi: content.ai.autoAiMap,
  };
}

/** Fire `world`'s clock once, at tick 10; the gates its event lists. */
function fireOnce(
  world: World,
  facts: RepopulationFacts,
): Extract<SimEvent, { kind: "repopulated" }>["gates"] {
  world.populator.nextTick = 10;
  const events: SimEvent[] = [];
  repopulate(world, facts, layout, 10, events);
  const [event] = events;
  if (event?.kind !== "repopulated") throw new Error("the clock did not fire");
  return event.gates;
}

/** Step the twin at rest to its first fire: the tick, its gates, the new ships. */
function stepToFire(twin: ReturnType<typeof aiWorldTwin>): {
  readonly tick: number;
  readonly gates: readonly unknown[];
  readonly newShips: readonly Entity[];
} {
  for (let i = 0; i < FIRST_FIRE_TICKS; i += 1) {
    const before = new Set(twin.world.store.live.map(({ id }) => id));
    for (const event of twin.step()) {
      if (event.kind !== "repopulated") continue;
      return {
        tick: twin.state.tick,
        gates: event.gates,
        newShips: twin.world.store.live.filter(
          (entity) => entity.kind === "ship" && !before.has(entity.id),
        ),
      };
    }
  }
  throw new Error("the clock did not fire");
}
