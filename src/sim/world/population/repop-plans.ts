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
import {
  buildAegisRaiders,
  buildIndependentPirate,
  buildPiratePack,
} from "./pirates.js";
import type { PackRoute, PackSize } from "./pirates.js";
import {
  buildInterceptors,
  buildLightHunter,
  buildPolicePatrol,
} from "./police.js";
import { gateDraw, repopDraws } from "./repop-streams.js";
import { builderOfGate, REPOPULATOR_GATES } from "./repop-table.js";
import type { RepopBuilderId } from "./repop-table.js";
import type { PopulationDraws } from "./streams.js";
import { POPULATOR_ENTRIES } from "./table.js";
import type { PopulatorBuilderId } from "./table.js";
import {
  buildCourierLong,
  buildCourierShort,
  buildFreighter,
  buildSmuggler,
} from "./traders.js";
import type { FreighterOptions } from "./traders.js";

/** A builder's ships, and the initial populator's builder they spread as. */
interface BuilderShips {
  readonly spreadAs: PopulatorBuilderId;
  /** Whether the script's wrapper wraps the centre's z (`GroupPlan.remotePack`). */
  readonly remotePack: boolean;
  readonly ships: readonly PlannedPopShip[];
}

/** The ships of one run of a builder; undefined for a cut gate's. */
function shipsOf(
  builder: RepopBuilderId,
  { system, records }: RepopulationFacts,
  draws: PopulationDraws,
  options: FreighterOptions,
): BuilderShips | undefined {
  const pack = (
    spreadAs: PopulatorBuilderId,
    size: PackSize,
    route: PackRoute,
  ): BuilderShips => ({
    spreadAs,
    remotePack: route === "remote",
    // The packs that set out from here launch from the planet.
    ships: buildPiratePack(system, records, draws, size, route, {
      fromPlanet: route === "local" || route === "outbound",
    }),
  });
  switch (builder) {
    case "_addFreighter":
      return {
        spreadAs: "freighter",
        remotePack: false,
        ships: buildFreighter(system, records, draws, options),
      };
    case "_addCourierShort":
      return {
        spreadAs: "courierShort",
        remotePack: false,
        ships: buildCourierShort(system, records, draws, options),
      };
    case "_addCourierLong":
      return {
        spreadAs: "courierLong",
        remotePack: false,
        ships: buildCourierLong(system, records, draws, options),
      };
    case "_addSmuggler":
      return {
        spreadAs: "smuggler",
        remotePack: false,
        ships: buildSmuggler(system, records, draws, options),
      };
    case "_addLightPirateRemote":
      return pack("lightPirateRemote", "light", "remote");
    case "_addLightPirateReturn":
      return pack("lightPirateRemote", "light", "returning");
    case "_addMediumPirateRemote":
      return pack("mediumPirateRemote", "medium", "remote");
    case "_addMediumPirateReturn":
      return pack("mediumPirateRemote", "medium", "returning");
    case "_addHeavyPirateRemote":
      return pack("heavyPirateRemote", "heavy", "remote");
    case "_addHeavyPirateReturn":
      return pack("heavyPirateRemote", "heavy", "returning");
    case "_addIndependentPirate":
      return {
        spreadAs: "independentPirate",
        remotePack: false,
        ships: buildIndependentPirate(system, records, draws, {
          fromPlanet: true,
        }),
      };
    case "_addLightPirateLocal":
      return pack("lightPirateLocal", "light", "local");
    case "_addLightPirateOutbound":
      return pack("lightPirateLocal", "light", "outbound");
    case "_addMediumPirateLocal":
      return pack("mediumPirateLocal", "medium", "local");
    case "_addMediumPirateOutbound":
      return pack("mediumPirateLocal", "medium", "outbound");
    case "_addHeavyPirateLocal":
      return pack("heavyPirateLocal", "heavy", "local");
    case "_addHeavyPirateOutbound":
      return pack("heavyPirateLocal", "heavy", "outbound");
    case "_addAegisRaiders":
      return {
        // No initial entry of the raiders' own; a launch pose has no spread.
        spreadAs: "independentPirate",
        remotePack: false,
        ships: buildAegisRaiders(system, records, draws),
      };
    case "_addLightHunter":
      return {
        spreadAs: "lightHunter",
        remotePack: false,
        ships: buildLightHunter(system, records, draws),
      };
    case "_addPolicePatrol":
      return {
        spreadAs: "policePatrol",
        remotePack: false,
        ships: buildPolicePatrol(system, records, draws, options),
      };
    case "_addInterceptors":
      return {
        spreadAs: "interceptors",
        remotePack: false,
        ships: buildInterceptors(system, records, draws),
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
 * or undefined for a cut gate. The plan has no ships when no record carries the
 * builder's role.
 *
 * `location` is the station of a station gate, whose ships the caller
 * launches, and else the witchpoint: the caller gives the spawn the exact
 * point of a wormhole, or the launch poses of a planet gate's ships.
 */
export function planForGate(
  facts: RepopulationFacts,
  worldSeed: number,
  roll: number,
  gate: number,
): GroupPlan | undefined {
  const row = REPOPULATOR_GATES[gate];
  if (row === undefined) return undefined;
  const launched = row.place === "station";
  const builder = builderOfGate(row, (ordinal, slot) =>
    gateDraw(worldSeed, roll, ordinal, slot),
  );
  const built = shipsOf(builder, facts, repopDraws(worldSeed, roll, gate), {
    arriving: row.place === "wormhole",
  });
  if (built === undefined) return undefined;
  return {
    ordinal: ordinalOf(built.spreadAs),
    groupIndex: 0,
    location: launched ? "STATION_AEGIS" : "WITCHPOINT",
    remotePack: built.remotePack,
    system: systemIndexOf(facts.system.systemIndex, 0),
    ships: built.ships,
  };
}
