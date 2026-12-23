// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The flight-start seam reproduces the in-flight Continue exactly (Phase 26.1,
 * D-14). This is the proof the twins and specs lean on when they moved from an
 * in-flight save to a docked fixture plus a descriptor (26.1-06, 26.1-07).
 *
 * The old path, the Continue of an in-flight save, was compared with the seam
 * field by field and hash by hash while it existed (26.1-01). Before format 7
 * removed it (26.1-11), 26.1-09 froze what it produced: each compared field
 * (flight state, combat state, profile, market, market seed, lifecycle epoch
 * and the world's next entity id) and both hashes (flight and world), at the
 * start and after 240 zero-input ticks, are recorded below as `FROZEN_`
 * constants. The seam Continues `flightStartAt`'s docked save with its
 * descriptor through `continueSession` (the production content load, parser,
 * world anchor, sim driver and router) and must match that record, so it stays
 * compared with what the old path did, not with itself. The death ram's death
 * comes at tick offset 1682, after the window, so the window is a live session.
 *
 * Precondition (round-3 item 15): the seam writes zero rates and a disengaged
 * torus as constants, which equalled what the old restore copied because every
 * in-flight fixture held zero rates and no torus; the frozen records hold them.
 */

import { describe, expect, it } from "vitest";

import { SAVE_VERSION } from "../../../src/persistence/save.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Market } from "../../../src/sim/economy/market.js";
import { hashFlight } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  DEATH_RAM_POSE,
  DEATH_SEED_ITEMS,
  DEATH_TARGET,
  flightStartAt,
} from "../../e2e/helpers/save-fixtures.js";
import type {
  FixturePose,
  FlightStartOptions,
} from "../../e2e/helpers/save-fixtures.js";
import { systemByName } from "../../e2e/helpers/chart.js";
import { continueSession } from "../../helpers/continue-session.js";
import type { ContinuedSession } from "../../helpers/continue-session.js";

/** The ticks both sessions run after the start (the death ram dies at 1682). */
const PARITY_TICKS = 240;

/**
 * What the old in-flight Continue of a case produced, measured on 2026-12-12
 * at 96878e8f while the old path still ran: the fields and hashes this test
 * compares at the start, and the flight state and hashes after
 * `PARITY_TICKS` zero-input ticks.
 */
interface FrozenOldContinue {
  readonly start: {
    readonly state: FlightState;
    readonly combat: PlayerCombatState;
    readonly profile: PlayerProfile;
    readonly market: Market;
    readonly marketSeed: number;
    readonly epoch: number;
    /**
     * The started world's `store.nextId`: the old record's lifecycle anchor
     * counter, which was read right after populate, so at the start the two
     * are the same number (the anchor went with format 7, D-10 SAVE-R6).
     */
    readonly worldNextId: number | undefined;
    readonly flightHash: string;
    readonly worldHash: string;
  };
  readonly afterTicks: {
    readonly state: FlightState;
    readonly flightHash: string;
    readonly worldHash: string;
  };
}

// The frozen record of the old in-flight Continue (D-14). Measured, never
// derived: a change here needs the cause, as a twin re-pin does.
//
// Re-pinned in plan 30-08, Task 1 (the standing v2.5 approval, extended by
// "Phase 30 extends the standing re-pin approval"; Node only, no browser copy):
// the four `worldHash` values, death ram "30e2f8a7" to "b48004ad" and
// "3b0ae2aa" to "e770c38a", Onisqu "1a6bfe3c" to "67a13a9c" and "ed6561f3" to
// "e4d3e45b", and no other field. Cause, measured by switching the plan's two
// insulation writes off (`kit.ts`, `traders.ts` and `spawn.ts` of the
// population as before the task, which gives the four old values again):
// the couriers carry Oolite's insulation 6 (`oolite-populator.js:1467`, D-05).
// Diffing the whole input of `hashWorld` (flight, combat and world text) at
// each of the four against that run: the two courier mother ships `e104` and
// `e105` (`role:"trader-courier"`) gain `;ins:6.000000`; no other field or line
// moves.
//
// Re-pinned in plan 30-09, Task 1 (the standing v2.5 approval, extended by
// "Phase 30 extends the standing re-pin approval"; Node only, no browser copy):
// the two `worldHash` values after 240 ticks, death ram "e770c38a" to
// "3fc856d8" and Onisqu "e4d3e45b" to "88677759", and no other field (the start
// records do not move). Cause, measured by putting `conditions-route.ts` and
// `configurations.ts` back as before the task (which gives both old values
// again): a courier short of fuel flies to the sun
// (`oolite-priorityai.js:1998-2006`, `:4662-4671`, D-05). Diffing the whole input
// of `hashWorld` after 240 ticks against that run: only the courier mother ships
// differ (death ram `e104` and `e105`, adders with fuel 26 tenths; Onisqu `e105`,
// a Fer-de-Lance with 42; all `role:"trader-courier"`, `ins:6`), in `p`, `q`,
// `steer`, `nav` (the sun's centre at 1.125 sun radii instead of the station at
// 15 km) and one `__cache` slot (`friendlyStationExists`, which only the station
// branch sets); no other line moves.
//
// Re-pinned in plan 32-10, Task 2 (the standing v2.5 approval; Node only, no
// browser copy): the two `worldHash` values after 240 ticks, death ram
// "3fc856d8" to "80de6e2e" and Onisqu "88677759" to "39283c27", and no other
// field. Cause, measured by answering the police capsule scan's scoop check
// without the cache write (which gives both old values again): the scan asks
// `conditionCanScoopCargo` first (`oolite-priorityai.js:2179-2182`, FIDELITY
// E-368), which caches its false answer for a police hull without scoops as
// Oolite does (`:2484-2497`). Diffing the whole input of `hashWorld` after 240
// ticks against that run: only the station patrol differs (death ram `e116`,
// Onisqu `e179`), in one `__cache` slot (`conditionCanScoopCargo`, -1 to 0);
// no other line moves.

const FROZEN_DEATH_RAM: FrozenOldContinue = {
  start: {
    state: {
      tick: 0,
      mode: "inFlight",
      clockSeconds: 180057945600,
      flightTime: 0,
      position: {
        x: -43460.921469474,
        y: 53367.986762848275,
        z: -425704.12471183104,
      },
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      speed: 350,
      pitchRate: 0,
      rollRate: 0,
      torus: { engaged: false, factor: 1, massLocked: false, lastFactor: 1 },
      hyperspaceCountdown: 0,
      hyperspaceTarget: null,
      stationAngle: 0,
      launchElapsed: 0,
      launchCount: 0,
      dockArmed: true,
      dockCount: 0,
      scrapeTicks: 0,
      impulse: { x: 0, y: 0, z: 0 },
      drift: { x: 0, y: 0, z: 0 },
      bounceCount: 0,
      repairCount: 0,
      compassMode: "auto",
      compassTarget: "planet",
      doppelgangerId: 0,
    },
    combat: {
      view: "fore",
      fwdShield: 128,
      aftShield: 128,
      energy: 256,
      cabinTemp: 60,
      laserTemp: { fore: 0, aft: 0, port: 0, starboard: 0 },
      shotTicks: { fore: 12000, aft: 12000, port: 12000, starboard: 12000 },
      lastShotTicks: 12000,
      identEngaged: false,
      identTarget: 0,
      standing: { legalStatus: 0, kills: 0 },
      fleeing: 0,
      cargoDumpedSinceShot: false,
      cargoDumpTicks: 12000,
      hold: [],
      fuelAccumulator: 0,
      airResistanceFactor: 0,
    },
    profile: {
      credits: 1000,
      equipment: ["EQ_CARGO_BAY"],
      damagedEquipment: ["EQ_DOCK_COMP"],
      cargo: {},
      fuel: 70,
      missiles: [],
      passengerBerths: 0,
      laserMounts: {
        fore: "EQ_WEAPON_PULSE_LASER",
        aft: "EQ_WEAPON_NONE",
        port: "EQ_WEAPON_NONE",
        starboard: "EQ_WEAPON_NONE",
      },
    },
    market: {
      systemId: "g0-s7",
      seed: 3545325333,
      goods: [
        { key: "food", price: 38, stock: 16 },
        { key: "textiles", price: 63, stock: 15 },
        { key: "radioactives", price: 221, stock: 20 },
        { key: "slaves", price: 180, stock: 19 },
        { key: "liquor_wines", price: 258, stock: 28 },
        { key: "luxuries", price: 940, stock: 15 },
        { key: "narcotics", price: 241, stock: 37 },
        { key: "computers", price: 902, stock: 0 },
        { key: "machinery", price: 583, stock: 10 },
        { key: "alloys", price: 354, stock: 27 },
        { key: "firearms", price: 765, stock: 0 },
        { key: "furs", price: 662, stock: 47 },
        { key: "minerals", price: 114, stock: 58 },
        { key: "gold", price: 369, stock: 11 },
        { key: "platinum", price: 665, stock: 21 },
        { key: "gem_stones", price: 188, stock: 9 },
        { key: "alien_items", price: 522, stock: 0 },
      ],
    },
    marketSeed: 3545325333,
    epoch: 0,
    worldNextId: 117,
    flightHash: "922a651e",
    worldHash: "b48004ad",
  },
  afterTicks: {
    state: {
      tick: 240,
      mode: "inFlight",
      clockSeconds: 180057945601.9995,
      flightTime: 1.9999999999999953,
      position: {
        x: -43460.921469474,
        y: 53367.986762848275,
        z: -426404.1247118357,
      },
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      speed: 350,
      pitchRate: 0,
      rollRate: 0,
      torus: { engaged: false, factor: 1, massLocked: true, lastFactor: 1 },
      hyperspaceCountdown: 0,
      hyperspaceTarget: null,
      stationAngle: 0.2513274122871825,
      launchElapsed: 0,
      launchCount: 0,
      dockArmed: true,
      dockCount: 0,
      scrapeTicks: 0,
      impulse: { x: 0, y: 0, z: 0 },
      drift: { x: 0, y: 0, z: 0 },
      bounceCount: 0,
      repairCount: 0,
      compassMode: "auto",
      compassTarget: "station",
      doppelgangerId: 0,
    },
    flightHash: "471af4af",
    worldHash: "80de6e2e",
  },
};

const FROZEN_ONISQU: FrozenOldContinue = {
  start: {
    state: {
      tick: 0,
      mode: "inFlight",
      clockSeconds: 180057945600,
      flightTime: 0,
      position: { x: 2000000, y: -15000.5, z: 40000.25 },
      orientation: {
        w: 0.9233805168766387,
        x: 0.10259783520851541,
        y: 0.3077935056255462,
        z: 0.20519567041703082,
      },
      speed: 120,
      pitchRate: 0,
      rollRate: 0,
      torus: { engaged: false, factor: 1, massLocked: false, lastFactor: 1 },
      hyperspaceCountdown: 0,
      hyperspaceTarget: null,
      stationAngle: 0,
      launchElapsed: 0,
      launchCount: 0,
      dockArmed: true,
      dockCount: 0,
      scrapeTicks: 0,
      impulse: { x: 0, y: 0, z: 0 },
      drift: { x: 0, y: 0, z: 0 },
      bounceCount: 0,
      repairCount: 0,
      compassMode: "auto",
      compassTarget: "planet",
      doppelgangerId: 0,
    },
    combat: {
      view: "fore",
      fwdShield: 128,
      aftShield: 128,
      energy: 256,
      cabinTemp: 60,
      laserTemp: { fore: 0, aft: 0, port: 0, starboard: 0 },
      shotTicks: { fore: 12000, aft: 12000, port: 12000, starboard: 12000 },
      lastShotTicks: 12000,
      identEngaged: false,
      identTarget: 0,
      standing: { legalStatus: 20, kills: 7 },
      fleeing: 0,
      cargoDumpedSinceShot: false,
      cargoDumpTicks: 12000,
      hold: [],
      fuelAccumulator: 0,
      airResistanceFactor: 0,
    },
    profile: {
      credits: 1000,
      equipment: [],
      damagedEquipment: [],
      cargo: {},
      fuel: 70,
      missiles: [],
      passengerBerths: 0,
      laserMounts: {
        fore: "EQ_WEAPON_PULSE_LASER",
        aft: "EQ_WEAPON_NONE",
        port: "EQ_WEAPON_NONE",
        starboard: "EQ_WEAPON_NONE",
      },
    },
    market: {
      systemId: "g0-s219",
      seed: 339438284,
      goods: [
        { key: "food", price: 53, stock: 12 },
        { key: "textiles", price: 77, stock: 13 },
        { key: "radioactives", price: 237, stock: 15 },
        { key: "slaves", price: 159, stock: 14 },
        { key: "liquor_wines", price: 291, stock: 16 },
        { key: "luxuries", price: 890, stock: 31 },
        { key: "narcotics", price: 723, stock: 38 },
        { key: "computers", price: 782, stock: 14 },
        { key: "machinery", price: 544, stock: 24 },
        { key: "alloys", price: 385, stock: 39 },
        { key: "firearms", price: 669, stock: 3 },
        { key: "furs", price: 719, stock: 35 },
        { key: "minerals", price: 122, stock: 57 },
        { key: "gold", price: 395, stock: 8 },
        { key: "platinum", price: 717, stock: 21 },
        { key: "gem_stones", price: 197, stock: 13 },
        { key: "alien_items", price: 399, stock: 0 },
      ],
    },
    marketSeed: 339438284,
    epoch: 3,
    worldNextId: 180,
    flightHash: "2459d6a5",
    worldHash: "67a13a9c",
  },
  afterTicks: {
    state: {
      tick: 240,
      mode: "inFlight",
      clockSeconds: 180057945601.9995,
      flightTime: 1.9999999999999953,
      position: {
        x: 1999853.4736841917,
        y: -14985.342105262942,
        z: 39810.77631578874,
      },
      orientation: {
        w: 0.9233805168766387,
        x: 0.10259783520851541,
        y: 0.3077935056255462,
        z: 0.20519567041703082,
      },
      speed: 120,
      pitchRate: 0,
      rollRate: 0,
      torus: { engaged: false, factor: 1, massLocked: false, lastFactor: 1 },
      hyperspaceCountdown: 0,
      hyperspaceTarget: null,
      stationAngle: 0.2513274122871825,
      launchElapsed: 0,
      launchCount: 0,
      dockArmed: true,
      dockCount: 0,
      scrapeTicks: 0,
      impulse: { x: 0, y: 0, z: 0 },
      drift: { x: 0, y: 0, z: 0 },
      bounceCount: 0,
      repairCount: 0,
      compassMode: "auto",
      compassTarget: "planet",
      doppelgangerId: 0,
    },
    flightHash: "047f08c4",
    worldHash: "39283c27",
  },
};

interface ParityCase {
  readonly name: string;
  readonly system: string;
  readonly pose: FixturePose;
  readonly target: string | undefined;
  readonly options: FlightStartOptions;
  readonly frozen: FrozenOldContinue;
}

const CASES: readonly ParityCase[] = [
  {
    name: "the death ram at Lave, target Diso, with the seed's equipment",
    system: "Lave",
    pose: DEATH_RAM_POSE,
    target: DEATH_TARGET,
    options: DEATH_SEED_ITEMS,
    frozen: FROZEN_DEATH_RAM,
  },
  {
    name: "an unnormalized, moving pose at Onisqu at epoch 3",
    system: "Onisqu",
    pose: {
      position: [2_000_000, -15_000.5, 40_000.25],
      orientation: [0.9, 0.1, 0.3, 0.2],
      speed: 120,
    },
    target: undefined,
    options: { epoch: 3, legalStatus: 20, kills: 7 },
    frozen: FROZEN_ONISQU,
  },
];

describe("the flight-start seam against the in-flight Continue (D-14)", () => {
  describe.each(CASES)("$name", ({ system, pose, target, options, frozen }) => {
    it("should build a docked current-format fixture that keeps the case's target", () => {
      // Arrange
      const seam = flightStartAt(system, pose, target, options);

      // Act
      const blob = JSON.parse(seam.save) as Record<string, unknown>;

      // Assert
      expect(blob.version).toBe(SAVE_VERSION);
      expect(blob).not.toHaveProperty("mode");
      expect(blob).not.toHaveProperty("flight");
      expect(blob.targetSystem).toBe(
        target === undefined ? undefined : systemByName(target).id,
      );
    });

    it("should start field-for-field and hash-for-hash as the frozen record of the old in-flight Continue", async () => {
      // Arrange and act
      const session = await seamStart(system, pose, target, options);

      // Assert
      expect(session.ctx.core.state?.mode).toBe("inFlight");
      expect(lifecycleOf(session).world).toBeDefined();
      expect(startRecordOf(session)).toEqual(frozen.start);
    });

    it(`should match the frozen record after ${String(PARITY_TICKS)} zero-input ticks`, async () => {
      // Arrange
      const session = await seamStart(system, pose, target, options);

      // Act
      const ticks = session.driver.advanceTicks(PARITY_TICKS);

      // Assert
      expect(ticks).toBe(PARITY_TICKS);
      expect(session.ctx.runtime.gameOver).toBe(false);
      expect(afterRecordOf(session)).toEqual(frozen.afterTicks);
    });
  });
});

// Helpers

/** The seam start: the docked Continue of `flightStartAt`'s save with its descriptor. */
async function seamStart(
  system: string,
  pose: FixturePose,
  target: string | undefined,
  options: FlightStartOptions,
): Promise<ContinuedSession> {
  const seam = flightStartAt(system, pose, target, options);
  return continueSession(systemByName(system), seam.save, seam.flight);
}

/** The compared start fields and hashes of `session`, in the frozen record's shape. */
function startRecordOf(session: ContinuedSession): FrozenOldContinue["start"] {
  const { combat, profile, market, marketSeed } = session.ctx.core;
  if (
    combat === undefined ||
    market === undefined ||
    marketSeed === undefined
  ) {
    throw new Error("the session has no combat state, market or market seed");
  }
  const lifecycle = lifecycleOf(session);
  return {
    state: structuredClone(stateOf(session)),
    combat: structuredClone(combat),
    profile: structuredClone(profile),
    market: structuredClone(market),
    marketSeed,
    epoch: lifecycle.epoch,
    worldNextId: lifecycle.world?.store.nextId,
    flightHash: hashFlightOf(session),
    worldHash: hashWorldOf(session),
  };
}

/** The flight state and hashes of `session` after its ticks, in the frozen record's shape. */
function afterRecordOf(
  session: ContinuedSession,
): FrozenOldContinue["afterTicks"] {
  return {
    state: structuredClone(stateOf(session)),
    flightHash: hashFlightOf(session),
    worldHash: hashWorldOf(session),
  };
}

function stateOf({ ctx }: ContinuedSession): FlightState {
  const { state } = ctx.core;
  if (state === undefined) throw new Error("the session has no flight state");
  return state;
}

function lifecycleOf({ ctx }: ContinuedSession) {
  const lifecycle = ctx.core.worldLifecycle;
  if (lifecycle === undefined) throw new Error("the session has no lifecycle");
  return lifecycle;
}

function hashFlightOf({ ctx }: ContinuedSession): string {
  const { state } = ctx.core;
  if (state === undefined) throw new Error("the session has no flight state");
  return hashFlight(state);
}

function hashWorldOf(session: ContinuedSession): string {
  const { state, combat } = session.ctx.core;
  if (state === undefined) throw new Error("the session has no flight state");
  return hashWorld(state, lifecycleOf(session).world, combat);
}
