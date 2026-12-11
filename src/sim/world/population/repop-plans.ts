// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The group a repopulator gate plans (Phase 26, WORLD-19): the builder
 * `systemWillRepopulate` calls for the gate (`oolite-populator.js:1027-1307`),
 * fed from the gate's own streams.
 *
 * A plan is a pure function of the system's facts, the world seed, the roll
 * and the gate, so a group can be rebuilt later from those four alone (the
 * station's launch queue, plan 26-09). This module is a leaf: it imports
 * neither `repopulate.ts` nor the station launch.
 */

import type { RepopulationFacts } from "../../npc/stats.js";
import type { GroupPlan, PlannedPopShip } from "./groups.js";
import { systemIndexOf } from "./kit.js";
import { gateDraw, repopDraws } from "./repop-streams.js";
import { builderOfGate, REPOPULATOR_GATES } from "./repop-table.js";
import type { RepopBuilderId } from "./repop-table.js";
import type { PopulationDraws } from "./streams.js";
import { POPULATOR_ENTRIES } from "./table.js";
import type { PopulatorBuilderId } from "./table.js";
import { buildFreighter } from "./traders.js";

/** A builder's ships, and the initial populator's builder they spread as. */
interface BuilderShips {
  readonly spreadAs: PopulatorBuilderId;
  readonly ships: readonly PlannedPopShip[];
}

/** The ships of one run of a builder; undefined for one with no port yet. */
function shipsOf(
  builder: RepopBuilderId,
  { system, records }: RepopulationFacts,
  draws: PopulationDraws,
): BuilderShips | undefined {
  switch (builder) {
    case "_addFreighter":
      return {
        spreadAs: "freighter",
        ships: buildFreighter(system, records, draws, { arriving: true }),
      };
    default:
      return undefined;
  }
}

/** The initial populator's entry ordinal of `builder`: the spawn's spread key. */
function ordinalOf(builder: PopulatorBuilderId): number {
  const entry = POPULATOR_ENTRIES.find((other) => other.builder === builder);
  if (entry === undefined) {
    throw new RangeError(`no populator entry is built by ${builder}`);
  }
  return entry.ordinal;
}

/**
 * The group gate `gate` plans in roll `roll` of the world seeded `worldSeed`,
 * or undefined for a gate whose group has no port yet. The plan has no ships
 * when no record carries the builder's role.
 *
 * `location` is the witchpoint for every gate here; the caller gives the spawn
 * the exact point.
 */
export function planForGate(
  facts: RepopulationFacts,
  worldSeed: number,
  roll: number,
  gate: number,
): GroupPlan | undefined {
  const row = REPOPULATOR_GATES[gate];
  if (row?.place !== "wormhole") return undefined;
  const builder = builderOfGate(row, (ordinal, slot) =>
    gateDraw(worldSeed, roll, ordinal, slot),
  );
  const built = shipsOf(builder, facts, repopDraws(worldSeed, roll, gate));
  if (built === undefined) return undefined;
  return {
    ordinal: ordinalOf(built.spreadAs),
    groupIndex: 0,
    location: "WITCHPOINT",
    remotePack: false,
    system: systemIndexOf(facts.system.systemIndex, 0),
    ships: built.ships,
  };
}
