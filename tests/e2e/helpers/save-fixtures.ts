// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Save fixtures for the budget scenes (QUAL-01, T-07-15).
 *
 * Each fixture is the production `encodeSave` over the shared current-version
 * `saveInputs` builder (`tests/helpers/save-builders.ts`), passing only the
 * fields that differ from its defaults. A fixture is written through
 * `writeRaw`, so it passes the same strict boot reader a player's save does, and
 * a version bump changes the builder and not this file. The fixtures never use
 * the in-page test hook, so a session started from one can still save and no
 * taint path is exercised.
 *
 * The fixtures are new-game anchors: epoch 0 and the fresh-world counter. An
 * in-flight fixture may carry another epoch (plan 26-14): its Continue then
 * rebuilds that epoch's world.
 */

import { formatFlightStart } from "../../../src/app/session/flight-start.js";
import { STATION_RECORDS } from "../../../src/content/stations.js";
import type { System } from "../../../src/content/types.js";
import { encodeSave } from "../../../src/persistence/save.js";
import type {
  SaveFlightPose,
  SaveInputs,
} from "../../../src/persistence/save.js";
import { marketSeedForSystem } from "../../../src/sim/economy/market.js";
import type { Market } from "../../../src/sim/economy/market.js";

import { saveInputs } from "../../helpers/save-builders.js";
import { systemByName } from "./chart.js";

/**
 * The station key the session itself saves for a system: the ship key of the
 * station record of the system's own kind (`STATION_RECORDS[kind].shipKey`, the
 * `stationDef.key` of `deriveSystemLayout`). The boot reader rejects a Continue
 * whose key is not the system's own station, so a Zaonce or Biarge fixture
 * carries its own key, never the Coriolis one.
 */
function stationKeyOf(system: System): string {
  return STATION_RECORDS[system.station].shipKey;
}

/** The pose an in-flight fixture starts from. The blob orientation is `[w, x, y, z]`. */
export interface FixturePose {
  readonly position: [number, number, number];
  readonly orientation: [number, number, number, number];
  readonly speed: number;
}

/**
 * What a docked fixture may carry beyond the fresh starting profile (Phase 19,
 * SAVE-09): the installed equipment, the damaged equipment, in damage order,
 * the cargo, one commodity key and quantity per good (Phase 24), and the legal
 * status and the kill tally (Phase 25), and the credits and a market snapshot
 * (Phase 26.1: the core-loop journey rebuilds its Diso arrival as a docked
 * save). All go through the production `encodeSave`, so a fixture is never a
 * blob the writer could not have written. A `market` replaces the system's
 * derived seed, as the encoder writes one seed encoding only.
 */
export interface DockedSaveOptions {
  readonly equipment?: readonly string[];
  readonly damagedEquipment?: readonly string[];
  readonly cargo?: SaveInputs["cargo"];
  readonly legalStatus?: number;
  readonly kills?: number;
  readonly credits?: number;
  readonly market?: Market;
}

/** The standing `options` set (Phase 25); a fixture without it keeps its bytes. */
function standingOf(
  options: Pick<DockedSaveOptions, "legalStatus" | "kills">,
): Partial<SaveInputs> {
  return {
    ...(options.legalStatus === undefined
      ? {}
      : { legalStatus: options.legalStatus }),
    ...(options.kills === undefined ? {} : { kills: options.kills }),
  };
}

/**
 * A docked save at the named galaxy-0 system, with a fresh starting profile
 * unless `options` fits or damages equipment, loads cargo or sets the standing.
 */
export function dockedSaveAt(
  systemName: string,
  options: DockedSaveOptions = {},
): string {
  const system = systemByName(systemName);
  return encodeSave(
    saveInputs({
      ...(options.equipment === undefined
        ? {}
        : { equipment: options.equipment }),
      ...(options.damagedEquipment === undefined
        ? {}
        : { damagedEquipment: options.damagedEquipment }),
      ...(options.cargo === undefined ? {} : { cargo: options.cargo }),
      ...(options.credits === undefined ? {} : { credits: options.credits }),
      ...standingOf(options),
      marketSeed: marketSeedForSystem(system.id),
      ...(options.market === undefined ? {} : { market: options.market }),
      systemId: system.id,
      stationKey: stationKeyOf(system),
    }),
  );
}

/**
 * What an in-flight fixture may carry beyond the fresh starting profile (Phase
 * 20): the two equipment lists a docked fixture takes, so a save written in
 * flight can hold an installed and a damaged item, and the standing. All go
 * through the production `encodeSave`. It takes no `cargo`: `inFlightSaveAt`
 * writes none, and in flight the hold is pods beside the safe (save format 6),
 * so a cargo list would be dropped silently. Its `epoch` is the lifecycle
 * epoch of the world the Continue rebuilds, 0 by default (plan 26-14).
 */
export type InFlightSaveOptions = Omit<DockedSaveOptions, "cargo"> & {
  readonly epoch?: number;
};

/**
 * An in-flight save at the named galaxy-0 system. The flight has no rotation
 * rates and no torus, and an optional committed hyperspace target. `options`
 * fits or damages equipment or sets the standing the way `dockedSaveAt` does, or
 * sets the epoch; a caller that passes none gets the same bytes as before the
 * options existed.
 */
export function inFlightSaveAt(
  systemName: string,
  pose: FixturePose,
  targetName?: string,
  options: InFlightSaveOptions = {},
): string {
  const system = systemByName(systemName);
  const flight: SaveFlightPose = {
    position: pose.position,
    orientation: pose.orientation,
    speed: pose.speed,
    pitchRate: 0,
    rollRate: 0,
    torus: false,
  };
  return encodeSave(
    saveInputs({
      ...(options.equipment === undefined
        ? {}
        : { equipment: options.equipment }),
      ...(options.damagedEquipment === undefined
        ? {}
        : { damagedEquipment: options.damagedEquipment }),
      ...standingOf(options),
      ...(options.epoch === undefined ? {} : { epoch: options.epoch }),
      mode: "inFlight",
      ...(targetName === undefined
        ? {}
        : { targetSystem: systemByName(targetName).id }),
      marketSeed: marketSeedForSystem(system.id),
      flight,
      systemId: system.id,
      stationKey: stationKeyOf(system),
    }),
  );
}

/**
 * What a flight-start fixture may carry (Phase 26.1, D-14): the same as an
 * in-flight fixture, the equipment lists, the standing and the epoch, and never
 * cargo, so a seam start reproduces the in-flight fixture it replaces.
 */
export type FlightStartOptions = InFlightSaveOptions;

/** A docked save and the flight descriptor the seam applies to it. */
export interface FlightStartFixture {
  /** The docked blob, written through the production `encodeSave`. */
  readonly save: string;
  /** The descriptor's URL form (`formatFlightStart`). */
  readonly flight: string;
}

/**
 * A flight-start fixture at the named galaxy-0 system (Phase 26.1, D-14): the
 * docked save that carries everything `inFlightSaveAt` writes but the flight
 * (the system, the station key, the market seed, the optional committed
 * target, the equipment, the standing and the epoch), and the descriptor of
 * `pose`. The seam turns the docked Continue of `save` into the in-flight
 * Continue of the same pose.
 */
export function flightStartAt(
  systemName: string,
  pose: FixturePose,
  targetName?: string,
  options: FlightStartOptions = {},
): FlightStartFixture {
  const system = systemByName(systemName);
  const save = encodeSave(
    saveInputs({
      ...(options.equipment === undefined
        ? {}
        : { equipment: options.equipment }),
      ...(options.damagedEquipment === undefined
        ? {}
        : { damagedEquipment: options.damagedEquipment }),
      ...standingOf(options),
      ...(options.epoch === undefined ? {} : { epoch: options.epoch }),
      ...(targetName === undefined
        ? {}
        : { targetSystem: systemByName(targetName).id }),
      marketSeed: marketSeedForSystem(system.id),
      systemId: system.id,
      stationKey: stationKeyOf(system),
    }),
  );
  return { save, flight: formatFlightStart(pose) };
}

/**
 * `base`, a URL that already carries a query, with the descriptor `flight`
 * appended as the `flight` parameter.
 */
export function flightStartUrl(base: string, flight: string): string {
  return `${base}&flight=${encodeURIComponent(flight)}`;
}

/**
 * The Lave nav buoy's position (`deriveSystemLayout` of the Lave station, which
 * the Node twin asserts against the layout), the one place the ram pose below
 * is computed from.
 */
const LAVE_NAV_BUOY: readonly [number, number, number] = [
  -43460.921469474, 53367.986762848275, -430704.12471183104,
];

/**
 * The run-up of the death route, in metres: at 350 m/s this is about 14 s of
 * sim time, so a real-time session has Continued, read its baselines and held a
 * key long before the contact (no wall-clock race, plan 20-09).
 */
export const DEATH_RAM_RUN_UP_M = 5000;

/**
 * The seed of the death route (Phase 20, D-16): a Lave pose `DEATH_RAM_RUN_UP_M`
 * out on the nav buoy's +Z side, nose on (the identity orientation looks along
 * -Z), at the Cobra's top speed. Restored with full shields and bank, as every
 * save is, the ram kills the player at the tick
 * `tests/app/session/death-twin.test.ts` pins.
 */
export const DEATH_RAM_POSE: FixturePose = {
  position: [
    LAVE_NAV_BUOY[0],
    LAVE_NAV_BUOY[1],
    LAVE_NAV_BUOY[2] + DEATH_RAM_RUN_UP_M,
  ],
  orientation: [1, 0, 0, 0],
  speed: 350,
};

/**
 * The committed hyperspace target of the seed: Diso, in range of a fresh
 * profile's fuel (`tests/e2e/core-loop.spec.ts` jumps there), so a working H
 * would start the countdown whose arrival autosaves.
 */
export const DEATH_TARGET = "Diso";

/**
 * The seed's equipment: an installed cargo bay and a damaged docking computer
 * (both keys the v5 writer accepts, as 19-09's docked fixture uses), so the
 * restored save has a damaged item to keep damaged.
 */
export const DEATH_SEED_ITEMS: InFlightSaveOptions = {
  equipment: ["EQ_CARGO_BAY"],
  damagedEquipment: ["EQ_DOCK_COMP"],
};
