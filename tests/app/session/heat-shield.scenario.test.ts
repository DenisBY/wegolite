// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Buy External Heat Shielding, fly to the sun, stay cooler (CBT-13, Phase 30,
 * D-09).
 *
 * The whole path of the session, without the browser: the item is bought at F3
 * through `applyFit`, the step options are built by `buildStepOptions` with the
 * insulation of `heatInsulationFor` exactly as `sim-driver.ts` does, and
 * `stepSim` flies the ship. The expected numbers come from outside the code:
 * the cabin readings are those of unmodified Oolite at Lave (30-RESEARCH.md,
 * 1.5), the thresholds follow from `PlayerEntity.m:2661-2672` (the sun heats
 * the cabin when it is hotter than 100 times the insulation: 1,250 over the
 * square of the distance in sun radii), and the dive height is the model of
 * 30-RESEARCH.md, 5.3.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { buildStepOptions } from "../../../src/app/session/step-options.js";
import type { StepOptionsInput } from "../../../src/app/session/step-options.js";
import { parseEquipment } from "../../../src/content/equipment.js";
import type { Equipment } from "../../../src/content/types.js";
import { outsideTemperature } from "../../../src/sim/combat/heat.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, length, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import {
  FUEL_CAPACITY,
  MAX_MISSILES,
  applyFit,
  applyRepair,
  heatInsulationFor,
} from "../../../src/sim/player/outfitting.js";
import type { FitContext } from "../../../src/sim/player/outfitting.js";
import { applyEquipmentDamaged } from "../../../src/sim/player/damage.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();
const { layout, config } = lave;

/** Lave's raw tech level: the shield is sold from raw 4. */
const LAVE_RAW = 4;

const catalogue = parseEquipment(
  JSON.parse(
    readFileSync(
      new URL("../../../src/content/generated/equipment.json", import.meta.url),
      "utf8",
    ),
  ) as unknown,
);

/** Lave with a sun too far away to warm anything. */
const COLD: SystemLayout = {
  ...layout,
  sun: { ...layout.sun, position: vec(0, 0, 1e12) },
};

describe("a ship that bought the shield at F3, held 30 s at 1.10 sun radii", () => {
  it("should read 85.21 degrees with the shield and 109.77 without it", () => {
    const bare = holdAt(nearSun(1.1), bareProfile(), 30);
    const shielded = holdAt(nearSun(1.1), shieldedProfile(), 30);

    expect(bare.toFixed(2)).toBe("109.77");
    expect(shielded.toFixed(2)).toBe("85.21");
  });
});

describe("where the sun starts to heat the cabin", () => {
  it("should heat the bare ship at 3.0 sun radii and leave the shielded cabin at 60", () => {
    const position = nearSun(3.0);

    expect(outsideTemperature(position, layout.sun)).toBeGreaterThan(100);
    expect(outsideTemperature(position, layout.sun)).toBeLessThan(200);
    expect(holdAt(position, bareProfile(), 30)).toBeGreaterThan(60);
    expect(holdAt(position, shieldedProfile(), 30)).toBe(60);
  });

  it("should cool a hot shielded cabin there while the bare cabin keeps heating", () => {
    const position = nearSun(3.0);

    expect(holdAt(position, bareProfile(), 30, 100)).toBeGreaterThan(100);
    expect(holdAt(position, shieldedProfile(), 30, 100)).toBeLessThan(100);
  });

  it("should start at 3.54 radii bare and at 2.50 radii with the shield", () => {
    // 1250 / r^2 = 100 times the insulation: r = sqrt(12.5) and sqrt(6.25).
    expect(holdAt(nearSun(3.5), bareProfile(), 30)).toBeGreaterThan(60);
    expect(holdAt(nearSun(3.6), bareProfile(), 30)).toBe(60);
    expect(holdAt(nearSun(2.4), shieldedProfile(), 30)).toBeGreaterThan(60);
    expect(holdAt(nearSun(2.6), shieldedProfile(), 30)).toBe(60);
  });
});

describe("a straight dive at the planet at 350 m/s from 5,000 m", () => {
  it("should burn up lower with the shield, at about 643 m instead of 1,765 m", () => {
    const bare = diveUntilDead(bareProfile());
    const shielded = diveUntilDead(shieldedProfile());

    expect(bare.cause).toEqual({ damage: "heat", culprit: "planet" });
    expect(shielded.cause).toEqual({ damage: "heat", culprit: "planet" });
    // The model gives 1,765 m; the code lands at 1,762.5 m, within 5 m of it.
    expect(Math.abs(bare.altitude - 1_765)).toBeLessThan(5);
    // The model of RESEARCH 5.3 gives 643 m; the code is within 5 m of it.
    expect(Math.abs(shielded.altitude - 643)).toBeLessThan(5);
    expect(shielded.altitude).toBeLessThan(bare.altitude);
  });
});

describe("a shield that breaks and is repaired", () => {
  it("should insulate nothing in the step after it is damaged, and again after its repair", () => {
    const shielded = shieldedProfile();
    const damaged = applyEquipmentDamaged(shielded, "EQ_HEAT_SHIELD");
    const repaired = applyRepair(damaged, heatShield(), makeContext());

    expect(damaged.equipment).not.toContain("EQ_HEAT_SHIELD");
    expect(repaired.credits).toBe(damaged.credits - 7_500);
    expect(holdAt(nearSun(1.1), shielded, 30).toFixed(2)).toBe("85.21");
    expect(holdAt(nearSun(1.1), damaged, 30).toFixed(2)).toBe("109.77");
    expect(holdAt(nearSun(1.1), repaired, 30).toFixed(2)).toBe("85.21");
  });

  it("should insulate nothing when a forged profile holds the shield as fitted and damaged at once (T-30-05)", () => {
    const forged: PlayerProfile = {
      ...shieldedProfile(),
      damagedEquipment: ["EQ_HEAT_SHIELD"],
    };

    expect(holdAt(nearSun(1.1), forged, 30).toFixed(2)).toBe("109.77");
  });

  it("should heat by the insulation each step starts with, with no carry-over", () => {
    const shielded = shieldedProfile();
    const damaged = applyEquipmentDamaged(shielded, "EQ_HEAT_SHIELD");
    const player = flyingAt(nearSun(1.1));
    const combat = createPlayerCombatState();

    // The session builds the options anew on every step from the live profile.
    const readings: number[] = [];
    for (const profile of [shielded, damaged, shielded, damaged]) {
      stepOnce(player, combat, optionsFor(profile), layout);
      readings.push(combat.cabinTemp);
    }

    // A shielded step adds less heat than a bare one from the same cabin.
    const bareStep = (from: number) => stepFrom(from, damaged);
    const shieldedStep = (from: number) => stepFrom(from, shielded);
    expect(readings[0]).toBe(shieldedStep(60));
    expect(readings[1]).toBe(bareStep(readings[0] ?? 0));
    expect(readings[2]).toBe(shieldedStep(readings[1] ?? 0));
    expect(readings[3]).toBe(bareStep(readings[2] ?? 0));
    expect(shieldedStep(60)).toBeLessThan(bareStep(60));
  });
});

// Helpers

function makeContext(): FitContext {
  const missile = catalogue.find((record) => record.key === "EQ_MISSILE");
  if (missile === undefined) throw new Error("no EQ_MISSILE");
  return {
    techLevelRaw: LAVE_RAW,
    fuelCapacity: FUEL_CAPACITY,
    missileCapacity: MAX_MISSILES,
    availablePods: 20,
    missilePrice: missile.price,
  };
}

function heatShield(): Equipment {
  const record = catalogue.find((item) => item.key === "EQ_HEAT_SHIELD");
  if (record === undefined) throw new Error("no EQ_HEAT_SHIELD");
  return record;
}

function bareProfile(): PlayerProfile {
  return { ...newProfile(), credits: 1_000_000 };
}

/** The profile after the F3 purchase, through the production path. */
function shieldedProfile(): PlayerProfile {
  const bought = applyFit(bareProfile(), heatShield(), makeContext());
  expect(bought.equipment).toEqual(["EQ_HEAT_SHIELD"]);
  return bought;
}

/** The step options as `sim-driver.ts` builds them from the live profile. */
function optionsFor(profile: PlayerProfile): StepOptions {
  const input: StepOptionsInput = {
    fuel: profile.fuel,
    system: lave.system,
    target: undefined,
    stationMass: layout.stationMass,
    equipment: new Set(profile.equipment),
    dock: undefined,
    laserMounts: profile.laserMounts,
    heatInsulation: heatInsulationFor(
      profile.equipment,
      profile.damagedEquipment,
    ),
  };
  return buildStepOptions(input);
}

/** The point `radii` sun radii from the sun's centre. */
function nearSun(radii: number): Vec3 {
  const { position, radius } = layout.sun;
  return add(position, vec(0, 0, -radii * radius));
}

function flyingAt(position: Vec3): FlightState {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = position;
  player.orientation = identity();
  player.speed = 0;
  return player;
}

function stepOnce(
  player: FlightState,
  combat: PlayerCombatState,
  options: StepOptions,
  system: SystemLayout,
): SimEvent[] {
  return stepSim(
    player,
    undefined,
    system,
    config,
    ZERO_INTENT,
    [],
    DT,
    options,
    combat,
  );
}

/** The cabin after `seconds` at rest at `position`, from `start` degrees. */
function holdAt(
  position: Vec3,
  profile: PlayerProfile,
  seconds: number,
  start = 60,
): number {
  const player = flyingAt(position);
  const combat = createPlayerCombatState();
  combat.cabinTemp = start;
  const options = optionsFor(profile);
  for (let tick = 0; tick < Math.round(seconds / DT); tick += 1) {
    stepOnce(player, combat, options, layout);
  }
  return combat.cabinTemp;
}

/** The cabin after one step from `cabin` degrees, at 1.10 sun radii. */
function stepFrom(cabin: number, profile: PlayerProfile): number {
  const combat = createPlayerCombatState();
  combat.cabinTemp = cabin;
  stepOnce(flyingAt(nearSun(1.1)), combat, optionsFor(profile), layout);
  return combat.cabinTemp;
}

/** Dive from 5,000 m at 350 m/s, with no sun, until the ship dies. */
function diveUntilDead(profile: PlayerProfile): {
  readonly altitude: number;
  readonly cause: unknown;
} {
  const { position, radius } = layout.planet;
  // The nose is -z, so a ship on the +z side flies at the centre.
  const player = flyingAt(add(position, vec(0, 0, radius + 5_000)));
  player.speed = 350;
  const combat = createPlayerCombatState();
  const options = optionsFor(profile);
  for (let tick = 0; tick < 200 * 120; tick += 1) {
    const events = stepOnce(player, combat, options, COLD);
    for (const event of events) {
      if (event.kind === "playerDestroyed") {
        return {
          altitude: length(sub(player.position, position)) - radius,
          cause: event.cause,
        };
      }
    }
  }
  throw new Error("the ship survived 200 s");
}
