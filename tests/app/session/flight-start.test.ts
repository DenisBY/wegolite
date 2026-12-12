// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The `?test=1` flight-start seam (Phase 26.1, D-14): the descriptor's parse
 * and its refusals, the field writes on a docked state, the world resume, and
 * the hold a seam start loads as a launch would (Oolite's `loadCargoPods`,
 * `PlayerEntity.m:410-418`).
 *
 * Expected values come from the decision text and the removed in-flight branch
 * of `restoreFromSave` (`autosave.ts:280-309`), not from a run of the seam.
 */

import { describe, expect, it } from "vitest";

import {
  FLIGHT_START_INVALID,
  applyFlightStart,
  formatFlightStart,
  loadFlightStartHold,
  parseFlightStart,
} from "../../../src/app/session/flight-start.js";
import type { FlightStartDescriptor } from "../../../src/app/session/flight-start.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { emptyCargo } from "../../../src/sim/economy/cargo.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightMode, FlightState } from "../../../src/sim/flight/state.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import {
  DEATH_RAM_POSE,
  dockedSaveAt,
} from "../../e2e/helpers/save-fixtures.js";
import { systemByName } from "../../e2e/helpers/chart.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { continueSession } from "../../helpers/continue-session.js";
import { laveFixture } from "../../helpers/lave.js";

/** DEATH_RAM_POSE in the URL form: x, y, z, w, qx, qy, qz, speed. */
const DEATH_RAM_DESCRIPTOR = [
  ...DEATH_RAM_POSE.position,
  ...DEATH_RAM_POSE.orientation,
  DEATH_RAM_POSE.speed,
].join(",");

/** A valid descriptor whose parts the refusal table replaces one at a time. */
const VALID_PARTS = ["1000", "-2000", "3000", "1", "0", "0", "0", "200"];

describe("parseFlightStart", () => {
  it("should return the death ram's pose and speed exactly", () => {
    // Act
    const descriptor = parseFlightStart(DEATH_RAM_DESCRIPTOR);

    // Assert
    expect(descriptor).toEqual({
      position: DEATH_RAM_POSE.position,
      orientation: DEATH_RAM_POSE.orientation,
      speed: DEATH_RAM_POSE.speed,
    });
  });

  it("should round-trip a descriptor through formatFlightStart exactly", () => {
    // Arrange
    const descriptor: FlightStartDescriptor = {
      position: [-43460.921469474, 53367.986762848275, 0.1 + 0.2],
      orientation: [0.9, 0.1, 0.30000000000000004, -0.2],
      speed: 123.456789,
    };

    // Act
    const parsed = parseFlightStart(formatFlightStart(descriptor));

    // Assert
    expect(parsed).toEqual(descriptor);
  });

  it.each([
    ["seven parts", VALID_PARTS.slice(0, 7).join(",")],
    ["nine parts", [...VALID_PARTS, "0"].join(",")],
    ["an empty string", ""],
    ["an empty part", withPart(2, "")],
    ["a part with spaces", withPart(0, " 1000")],
    ["a word", withPart(7, "fast")],
    ["NaN", withPart(1, "NaN")],
    ["Infinity", withPart(7, "Infinity")],
    ["-Infinity", withPart(0, "-Infinity")],
    ["a position component beyond 1e9 m", withPart(2, "1000000001")],
    ["a negative position component beyond 1e9 m", withPart(0, "-1.5e9")],
    [
      "a zero quaternion",
      [...VALID_PARTS.slice(0, 3), "0", "0", "0", "0", "200"].join(","),
    ],
    [
      "a quaternion of near-zero length",
      [...VALID_PARTS.slice(0, 3), "1e-7", "0", "0", "0", "200"].join(","),
    ],
    ["a negative speed", withPart(7, "-1")],
    ["a speed above 1,000,000", withPart(7, "1000001")],
  ])("should throw the invalid-descriptor error for %s", (_name, raw) => {
    // Act and assert
    expect(() => parseFlightStart(raw)).toThrow(FLIGHT_START_INVALID);
  });

  it("should accept the bounds themselves", () => {
    // Arrange
    const raw = ["1e9", "-1e9", "0", "0", "0", "0", "1", "1000000"].join(",");

    // Act
    const descriptor = parseFlightStart(raw);

    // Assert
    expect(descriptor).toEqual({
      position: [1e9, -1e9, 0],
      orientation: [0, 0, 0, 1],
      speed: 1_000_000,
    });
  });
});

describe("applyFlightStart", () => {
  it("should write the in-flight fields of the removed restore branch on a docked state", () => {
    // Arrange
    const state = dockedState();
    const before = structuredClone(state);

    // Act
    applyFlightStart(state, undefined, 1234, {
      position: [10, -20, 30],
      orientation: [2, 0, 0, 0],
      speed: 250,
    });

    // Assert
    expect(state).toEqual({
      ...before,
      position: { x: 10, y: -20, z: 30 },
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      speed: 250,
      pitchRate: 0,
      rollRate: 0,
      torus: { engaged: false, factor: 1, massLocked: false, lastFactor: 1 },
      mode: "inFlight",
      dockArmed: true,
      stationAngle: 0,
      launchElapsed: 0,
      impulse: { x: 0, y: 0, z: 0 },
      compassMode: "auto",
    });
  });

  it("should resume the world at the restored epoch without a bump", () => {
    // Arrange
    const lifecycle = createWorldLifecycle({ traffic: false });
    lifecycle.resetForRestore(4);

    // Act
    applyFlightStart(dockedState(), lifecycle, 1234, {
      position: [0, 0, 100_000],
      orientation: [1, 0, 0, 0],
      speed: 0,
    });

    // Assert
    expect(lifecycle.epoch).toBe(4);
    expect(lifecycle.world).toBeDefined();
  });

  it.each(["launching", "inFlight", "dead"] satisfies FlightMode[])(
    "should refuse a %s state and leave it and the world untouched",
    (mode) => {
      // Arrange
      const state = dockedState();
      state.mode = mode;
      const before = structuredClone(state);
      const lifecycle = createWorldLifecycle({ traffic: false });

      // Act
      const start = (): void => {
        applyFlightStart(state, lifecycle, 1234, {
          position: [0, 0, 100_000],
          orientation: [1, 0, 0, 0],
          speed: 0,
        });
      };

      // Assert
      expect(start).toThrow(FLIGHT_START_INVALID);
      expect(state).toEqual(before);
      expect(lifecycle.world).toBeUndefined();
    },
  );
});

describe("loadFlightStartHold", () => {
  it("should turn 2 t of food into two 1 t pods and keep no food in the manifest", () => {
    // Arrange
    const profile = profileWithFood(2);
    const combat = createPlayerCombatState();

    // Act
    const loaded = loadFlightStartHold(profile, combat, commoditiesFixture());

    // Assert
    expect(combat.hold).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
    ]);
    expect(loaded.cargo.food ?? 0).toBe(0);
    expect(profile.cargo.food).toBe(2);
  });

  it("should append the pods after the pods already held", () => {
    // Arrange
    const combat = createPlayerCombatState();
    combat.hold = [{ commodity: "gold", amount: 3 }];

    // Act
    loadFlightStartHold(profileWithFood(1), combat, commoditiesFixture());

    // Assert
    expect(combat.hold).toEqual([
      { commodity: "gold", amount: 3 },
      { commodity: "food", amount: 1 },
    ]);
  });

  it("should return the profile unchanged and leave the hold untouched for an empty cargo", () => {
    // Arrange
    const profile = newProfile();
    const combat = createPlayerCombatState();

    // Act
    const loaded = loadFlightStartHold(profile, combat, commoditiesFixture());

    // Assert
    expect(loaded).toBe(profile);
    expect(combat.hold).toEqual([]);
  });

  it("should change nothing without a commodity list", () => {
    // Arrange
    const profile = profileWithFood(2);
    const combat = createPlayerCombatState();

    // Act
    const loaded = loadFlightStartHold(profile, combat, undefined);

    // Assert
    expect(loaded).toBe(profile);
    expect(combat.hold).toEqual([]);
  });

  it("should change nothing without a combat state", () => {
    // Arrange
    const profile = profileWithFood(2);

    // Act
    const loaded = loadFlightStartHold(
      profile,
      undefined,
      commoditiesFixture(),
    );

    // Assert
    expect(loaded).toBe(profile);
  });
});

describe("continueSession with a flight descriptor", () => {
  it("should start a docked save with 2 t of food in flight with those two pods in the hold", async () => {
    // Arrange
    const raw = dockedSaveAt("Lave", {
      cargo: [{ key: "food", quantity: 2 }],
    });

    // Act
    const { ctx } = await continueSession(
      systemByName("Lave"),
      raw,
      DEATH_RAM_DESCRIPTOR,
    );

    // Assert
    expect(ctx.core.state?.mode).toBe("inFlight");
    expect(ctx.core.combat?.hold).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
    ]);
    expect(ctx.core.profile.cargo.food ?? 0).toBe(0);
  });

  it("should stay docked with its cargo in the manifest without a descriptor", async () => {
    // Arrange
    const raw = dockedSaveAt("Lave", {
      cargo: [{ key: "food", quantity: 2 }],
    });

    // Act
    const { ctx } = await continueSession(systemByName("Lave"), raw);

    // Assert
    expect(ctx.core.state?.mode).toBe("docked");
    expect(ctx.core.combat?.hold).toEqual([]);
    expect(ctx.core.profile.cargo.food).toBe(2);
  });

  it("should refuse a malformed descriptor loudly", async () => {
    // Arrange
    const raw = dockedSaveAt("Lave");

    // Act and assert
    await expect(
      continueSession(systemByName("Lave"), raw, "1,2,3"),
    ).rejects.toThrow(FLIGHT_START_INVALID);
  });
});

// Helpers

/** VALID_PARTS with part `index` replaced by `value`, joined. */
function withPart(index: number, value: string): string {
  return VALID_PARTS.map((part, at) => (at === index ? value : part)).join(",");
}

/** A fresh docked state at the Lave station. */
function dockedState(): FlightState {
  return initFlightState(laveFixture().layout);
}

/** A fresh profile holding `tonnes` of food. */
function profileWithFood(tonnes: number): PlayerProfile {
  return { ...newProfile(), cargo: { ...emptyCargo(), food: tonnes } };
}
