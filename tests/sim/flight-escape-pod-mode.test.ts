// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape-pod flight mode and the doppelganger id (FOUND-21, plan 27-04).
 *
 * `FlightMode` gains `"escapePod"` (Oolite's `STATUS_ESCAPE_SEQUENCE`) in the
 * type, the sanitiser and the hash only: no producer exists until Phase 31.
 * `FlightState.doppelgangerId` holds the abandoned ship's entity id (Oolite's
 * `setFoundTarget:doppelganger`, `PlayerEntity.m:5806-5925`), `NO_ENTITY` when
 * there is none. A fresh state prints the text it printed before; a set id
 * prints the last line `escape=<id>`, after the `drift=` position.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { sanitizeFlightState } from "../../src/sim/flight/sanitize.js";
import {
  initFlightState,
  serializeFlight,
} from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import { vec } from "../../src/sim/math.js";
import { NO_ENTITY } from "../../src/sim/world/ids.js";
import { MAX_UINT32 } from "../../src/sim/world/limits.js";
import { laveFixture } from "../helpers/lave.js";
import { recordFlightHashes } from "../helpers/recorded-flights.js";

const { layout, config } = laveFixture();

interface Golden {
  readonly flights: Record<string, { tick: number; hash: string }[]>;
}

describe("FlightState.doppelgangerId", () => {
  it("should start at NO_ENTITY in a fresh state", () => {
    expect(initFlightState(layout).doppelgangerId).toBe(NO_ENTITY);
  });

  it("should leave the text of a fresh state without an escape= line", () => {
    // Arrange
    const state = initFlightState(layout);

    // Act
    const text = serializeFlight(state);

    // Assert
    expect(text).not.toContain("escape=");
    expect(text.split("\n").at(-1)).toMatch(/^repairCount=/);
  });

  it("should leave every pinned flight hash unchanged", () => {
    // Arrange
    const golden = JSON.parse(
      readFileSync(
        new URL("../golden/world/flight-hash-pins.json", import.meta.url),
        "utf8",
      ),
    ) as Golden;

    // Act
    const hashes = recordFlightHashes();

    // Assert
    expect(hashes).toEqual(golden.flights);
  });
});

describe("serializeFlight with a doppelganger", () => {
  it("should print escape=42 as the last line when drift is at rest", () => {
    // Arrange
    const state = initFlightState(layout);
    const pristine = serializeFlight(state);
    state.doppelgangerId = 42;

    // Act
    const text = serializeFlight(state);

    // Assert
    expect(text).toBe(`${pristine}\nescape=42`);
  });

  it("should print escape= after the drift= line when drift is set", () => {
    // Arrange
    const state = initFlightState(layout);
    state.drift = vec(1, 2, 3);
    const drifting = serializeFlight(state);
    state.doppelgangerId = 42;

    // Act
    const lines = serializeFlight(state).split("\n");

    // Assert
    expect(lines.at(-2)).toMatch(/^drift=/);
    expect(lines.at(-1)).toBe("escape=42");
    expect(lines.slice(0, -1).join("\n")).toBe(drifting);
  });

  it("should print an escape= line iff the id is not NO_ENTITY, and nothing else changes", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_UINT32 }), (id) => {
        // Arrange
        const state = initFlightState(layout);
        const pristine = serializeFlight(state);
        state.doppelgangerId = id;

        // Act
        const lines = serializeFlight(state).split("\n");

        // Assert
        const escapes = lines.filter((line) => line.startsWith("escape="));
        expect(escapes).toEqual(
          id === NO_ENTITY ? [] : [`escape=${String(id)}`],
        );
        expect(
          lines.filter((line) => !line.startsWith("escape=")).join("\n"),
        ).toBe(pristine);
      }),
    );
  });
});

describe("FlightMode escapePod", () => {
  it("should hash a state in mode escapePod with the line mode=escapePod", () => {
    // Arrange
    const state = initFlightState(layout);
    state.mode = "escapePod";

    // Act
    const text = serializeFlight(state);

    // Assert
    expect(text.split("\n")[0]).toBe("mode=escapePod");
  });
});

describe("sanitizeFlightState", () => {
  it.each([
    ["a fraction", 1.5],
    ["a negative id", -1],
    ["an id above uint32", MAX_UINT32 + 1],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
  ])("should repair %s doppelganger id to NO_ENTITY", (_name, bad) => {
    // Arrange
    const state = initFlightState(layout);
    state.doppelgangerId = bad;

    // Act
    const repaired = sanitizeFlightState(state, layout, config);

    // Assert
    expect(repaired).toBe(true);
    expect(state.doppelgangerId).toBe(NO_ENTITY);
    expect(state.repairCount).toBe(1);
  });

  it.each([1, 42, MAX_UINT32])(
    "should leave the valid doppelganger id %d alone",
    (id) => {
      // Arrange
      const state = initFlightState(layout);
      state.doppelgangerId = id;

      // Act
      const repaired = sanitizeFlightState(state, layout, config);

      // Assert
      expect(repaired).toBe(false);
      expect(state.doppelgangerId).toBe(id);
    },
  );

  it("should keep mode escapePod and report no repair for an otherwise valid state", () => {
    // Arrange
    const state: FlightState = initFlightState(layout);
    state.mode = "escapePod";
    state.doppelgangerId = 42;

    // Act
    const repaired = sanitizeFlightState(state, layout, config);

    // Assert
    expect(repaired).toBe(false);
    expect(state.mode).toBe("escapePod");
    expect(state.doppelgangerId).toBe(42);
  });
});
