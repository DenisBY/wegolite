// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Fires of the repopulator in Lave with chosen gates (Phase 26, WORLD-19): a
 * gate is forced through the rates the facts carry, where a rate of 1 always
 * fires (the draw is below 1) and a rate of 0 never does.
 */

import type { SimEvent } from "../../src/sim/events.js";
import type { RepopulationFacts } from "../../src/sim/npc/stats.js";
import { buildNeighbourhood } from "../../src/sim/world/neighbourhood.js";
import {
  repopulatorRates,
  systemFactsFrom,
} from "../../src/sim/world/population/plan.js";
import type {
  RepopulatorRates,
  SystemFacts,
} from "../../src/sim/world/population/plan.js";
import { repopulate } from "../../src/sim/world/population/repopulate.js";
import type { World } from "../../src/sim/world/world.js";
import { committedAiTrafficContent } from "./ai-world.js";
import { laveFixture } from "./lave.js";
import { galaxySystems } from "./population-fixtures.js";

const { system, layout } = laveFixture();

/** The gates to force, by direction and rate key. */
export interface Forced {
  readonly incoming?: readonly (keyof RepopulatorRates["incoming"])[];
  readonly outgoing?: readonly (keyof RepopulatorRates["outgoing"])[];
  readonly shuttle?: boolean;
}

/** `rates` with the named gates always firing and every other never. */
export function forced(
  rates: RepopulatorRates,
  force: Forced,
): RepopulatorRates {
  const incoming = { ...rates.incoming };
  for (const key of Object.keys(incoming) as (keyof typeof incoming)[]) {
    incoming[key] = force.incoming?.includes(key) === true ? 1 : 0;
  }
  const outgoing = { ...rates.outgoing };
  for (const key of Object.keys(outgoing) as (keyof typeof outgoing)[]) {
    outgoing[key] = force.outgoing?.includes(key) === true ? 1 : 0;
  }
  return { incoming, outgoing, shuttle: force.shuttle === true ? 1 : 0 };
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
export function factsForcing(force: Forced): RepopulationFacts {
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
export function fireOnce(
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
