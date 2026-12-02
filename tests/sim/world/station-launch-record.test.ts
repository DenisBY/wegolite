// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The station's launch block (plan 23-18, D-08 amendment with round-2 R2-M3):
 * `StationRecord.launchBlockedUntil`, an unsigned tick equal to Oolite's
 * dock `last_launch_time + STATION_DELAY_BETWEEN_LAUNCHES` (`DockEntity.m:846`,
 * `:910`, `:959`). Absent is its default: omitted from the `station:` hash line
 * and the snapshot exactly when absent, so every existing world hashes and
 * snapshots as before, and a block set before any launch (`launched` still 0)
 * round-trips.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { initFlightState } from "../../../src/sim/flight/state.js";
import {
  hashWorld,
  serializeStation,
} from "../../../src/sim/world/serialize.js";
import { sanitizeStation } from "../../../src/sim/world/sanitize.js";
import {
  SnapshotError,
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import {
  createStationRecord,
  createWorld,
  isPristineStation,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

describe("StationRecord.launchBlockedUntil", () => {
  it("should be absent on a new station, which stays pristine", () => {
    // Arrange
    const station = createStationRecord();

    // Act
    const pristine = isPristineStation(station);

    // Assert
    expect(Object.hasOwn(station, "launchBlockedUntil")).toBe(false);
    expect(pristine).toBe(true);
  });

  it("should make the station not pristine once a block is set, even before any launch", () => {
    // Arrange
    const station = { ...createStationRecord(), launchBlockedUntil: 240 };

    // Act
    const pristine = isPristineStation(station);

    // Assert
    expect(pristine).toBe(false);
  });
});

describe("serializeStation", () => {
  it("should print a record without a block exactly as before the amendment", () => {
    // Arrange
    const station = { alert: 3, launched: 2, marks: [101, 102] };

    // Act
    const line = serializeStation(station);

    // Assert
    expect(line).toBe("station:3,2,101/102");
  });

  it("should append the block after the marks when it is present", () => {
    // Arrange
    const station = {
      ...createStationRecord(),
      launchBlockedUntil: 720,
    };

    // Act
    const line = serializeStation(station);

    // Assert
    expect(line).toBe("station:1,0,,720");
  });
});

describe("the launch block through the snapshot", () => {
  it("should round-trip a block set before any launch, with the same hash", () => {
    // Arrange
    const world = createWorld(23_18);
    world.station.launchBlockedUntil = 240;
    const before = hashOf(world);

    // Act
    const restored = roundTrip(world);

    // Assert
    expect(restored.station.launchBlockedUntil).toBe(240);
    expect(restored.station.launched).toBe(0);
    expect(hashOf(restored)).toBe(before);
  });

  it("should write no block key for a station without one", () => {
    // Arrange
    const world = createWorld(23_18);
    world.station.launched = 2;

    // Act
    const snapshot = JSON.parse(JSON.stringify(snapshotWorld(world))) as {
      station?: Record<string, unknown>;
    };

    // Assert
    expect(snapshot.station).toEqual({ alert: 1, launched: 2, marks: [] });
  });

  it("should parse a station record written before the amendment as one with no block", () => {
    // Arrange
    const world = createWorld(23_18);
    const text = JSON.stringify(snapshotWorld(world));
    const old = JSON.parse(text) as Record<string, unknown>;
    old["station"] = { alert: 2, launched: 4, marks: [] };

    // Act
    const restored = restoreWorld(parseWorldSnapshot(old));

    // Assert
    expect(restored.station).toEqual({ alert: 2, launched: 4, marks: [] });
    expect(Object.hasOwn(restored.station, "launchBlockedUntil")).toBe(false);
  });

  it("should refuse a block outside the uint32 tick domain with the snapshot's own error", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ max: -1 }),
          fc.nat().map((n) => 2 ** 32 + n),
          fc.double({ noInteger: true }),
          fc.string(),
          fc.constant(null),
        ),
        (value) => {
          // Arrange
          const world = createWorld(23_18);
          const snapshot = JSON.parse(
            JSON.stringify(snapshotWorld(world)),
          ) as Record<string, unknown>;
          snapshot["station"] = {
            alert: 1,
            launched: 0,
            marks: [],
            launchBlockedUntil: value,
          };

          // Act
          const parse = (): unknown => parseWorldSnapshot(snapshot);

          // Assert
          expect(parse).toThrow(SnapshotError);
        },
      ),
    );
  });

  it("should accept and keep any uint32 block", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), (tick) => {
        // Arrange
        const world = createWorld(23_18);
        world.station.launchBlockedUntil = tick;

        // Act
        const restored = roundTrip(world);

        // Assert
        expect(restored.station.launchBlockedUntil).toBe(tick);
      }),
    );
  });
});

describe("sanitizeStation and the launch block", () => {
  it("should keep a valid block and count no repair", () => {
    // Arrange
    const world = createWorld(23_18);
    world.station.launchBlockedUntil = 4_294_967_295;

    // Act
    const repairs = sanitizeStation(world);

    // Assert
    expect(repairs).toBe(0);
    expect(world.station.launchBlockedUntil).toBe(4_294_967_295);
  });

  it("should drop a block outside the uint32 tick domain back to absent and count one repair", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ max: -1 }),
          fc.nat().map((n) => 2 ** 32 + n),
          fc.double({ noInteger: true }),
          fc.constant(Number.NaN),
        ),
        (value) => {
          // Arrange
          const world = createWorld(23_18);
          world.station.launchBlockedUntil = value;

          // Act
          const repairs = sanitizeStation(world);

          // Assert
          expect(repairs).toBe(1);
          expect(Object.hasOwn(world.station, "launchBlockedUntil")).toBe(
            false,
          );
          expect(isPristineStation(world.station)).toBe(true);
        },
      ),
    );
  });
});

// Helpers

function hashOf(world: World): string {
  return hashWorld(initFlightState(layout), world);
}

function roundTrip(world: World): World {
  const text = JSON.stringify(snapshotWorld(world));
  return restoreWorld(parseWorldSnapshot(JSON.parse(text) as unknown));
}
