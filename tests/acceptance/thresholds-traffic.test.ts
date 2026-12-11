// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-tests of the Phase 26 thresholds modules (plan 26-01): the traffic
 * acceptance thresholds hold their committed values, and every seed names a
 * real galaxy-0 system of the stated government.
 */

import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import { MAX_ENTITIES } from "../../src/sim/world/ids.js";
import { galaxy0 } from "../helpers/ai-world.js";
import {
  ANARCHY_SYSTEM_ID,
  IDLE_WINDOW_TICKS,
  MAX_IDLE_WINDOWS,
  MAX_LIVE_ENTITIES,
  POLICED_SYSTEM_ID,
  TRAFFIC_HORIZON_TICKS,
  TRAFFIC_RULES,
  TRAFFIC_RUN_FLOORS,
  TRAFFIC_SEEDS,
} from "./thresholds-traffic.js";

describe("TRAFFIC_SEEDS", () => {
  it("should hold Onisqu and Teanrebi at lifecycle epochs 1 to 10 each", () => {
    // Arrange
    const epochs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    // Act
    const seeds = TRAFFIC_SEEDS.map((seed) => `${seed.systemId}@${seed.epoch}`);

    // Assert
    expect(seeds).toEqual([
      ...epochs.map((epoch) => `g0-s219@${epoch}`),
      ...epochs.map((epoch) => `g0-s18@${epoch}`),
    ]);
  });

  it("should hold 20 distinct seeds", () => {
    // Act
    const keys = new Set(
      TRAFFIC_SEEDS.map((seed) => `${seed.systemId}@${seed.epoch}`),
    );

    // Assert
    expect(keys.size).toBe(20);
  });

  it.each(TRAFFIC_SEEDS.map((seed) => [seed.systemId] as const))(
    "should parse the system id %s as a galaxy-0 system",
    (systemId) => {
      // Act
      const parsed = parseSystemId(systemId);

      // Assert
      expect(parsed?.galaxy).toBe(0);
      expect(galaxy0().some((entry) => entry.id === systemId)).toBe(true);
    },
  );

  it("should run an anarchy whose tech level lets the Aegis raiders fire", () => {
    // Act
    const onisqu = systemRecord(ANARCHY_SYSTEM_ID);

    // Assert
    expect(onisqu).toMatchObject({
      name: "Onisqu",
      government: 0,
      techLevelRaw: 5,
    });
  });

  it("should run a corporate state for the police traffic", () => {
    // Act
    const teanrebi = systemRecord(POLICED_SYSTEM_ID);

    // Assert
    expect(teanrebi).toMatchObject({ name: "Teanrebi", government: 7 });
  });
});

describe("the traffic horizon and the idle window", () => {
  it("should fly 300 simulated seconds per seed", () => {
    // Assert
    expect(TRAFFIC_HORIZON_TICKS).toBe(36_000);
    expect(TRAFFIC_HORIZON_TICKS).toBe(300 * TICKS_PER_SECOND);
  });

  it("should allow three 60 s reconsider periods of idling", () => {
    // Assert
    expect(IDLE_WINDOW_TICKS).toBe(21_600);
    expect(IDLE_WINDOW_TICKS).toBe(3 * 60 * TICKS_PER_SECOND);
    expect(MAX_IDLE_WINDOWS).toBe(0);
  });

  it("should catch a ship idle from before 120 s to the end of the run", () => {
    // Act
    const latestDetectableStart = TRAFFIC_HORIZON_TICKS - IDLE_WINDOW_TICKS;

    // Assert
    expect(latestDetectableStart).toBe(14_400);
    expect(latestDetectableStart).toBe(120 * TICKS_PER_SECOND);
  });
});

describe("the per-seed rules and the run floors", () => {
  it("should bound the live entities by the world's MAX_ENTITIES", () => {
    // Assert
    expect(MAX_LIVE_ENTITIES).toBe(MAX_ENTITIES);
  });

  it("should state the rules R1 to R8 in order", () => {
    // Act
    const ids = TRAFFIC_RULES.map((rule) => rule.id);

    // Assert
    expect(ids).toEqual(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"]);
  });

  it("should fault every AI fault site under R1", () => {
    // Act
    const r1 = TRAFFIC_RULES.find((rule) => rule.id === "R1");

    // Assert
    expect(r1?.text).toMatch(/think.*event.*idleFallback/);
  });

  it("should require at least one of each floor event over the 20 seeds", () => {
    // Act
    const floors = TRAFFIC_RUN_FLOORS.map((floor) => [floor.id, floor.minimum]);

    // Assert
    expect(floors).toEqual([
      ["witchpointArrivals", 1],
      ["stationTrafficLaunches", 1],
      ["planetLaunches", 1],
      ["shipsDestroyed", 1],
      ["thinksPerLivedPriorityShip", 1],
    ]);
  });
});

// Helpers

/** A system id `g<galaxy>-s<system>` parsed, or undefined. */
function parseSystemId(
  systemId: string,
): { galaxy: number; system: number } | undefined {
  const match = /^g([0-7])-s(\d{1,3})$/.exec(systemId);
  if (match === null) return undefined;
  const galaxy = Number(match[1]);
  const system = Number(match[2]);
  return system <= 255 ? { galaxy, system } : undefined;
}

/** The committed galaxy-0 record of a system. */
function systemRecord(systemId: string): unknown {
  return galaxy0().find((entry) => entry.id === systemId);
}
