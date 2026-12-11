// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-test of the repopulator oracle (Phase 26, plan 26-02): every committed
 * file under `repop-fixtures/` decodes through the strict codec and is pinned
 * to the script digest, and the codec refuses what the contract forbids.
 *
 * Runs without the Oracle tree: it reads only the committed files. The rerun
 * that proves the files are Oolite's own output is
 * `tools/ai-harness/populator-record.test.ts` (needs `OOLITE_SRC`).
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { decodeRepopFixture, encodeRepopFixture } from "./repop-codec.js";
import {
  REPOP_INCOMING_KEYS,
  REPOP_OUTGOING_KEYS,
  type RepopFixture,
  type RepopRates,
  type RepopSystemFixture,
} from "./repop-schema.js";
import { POPULATION_SCRIPT_SHA256 } from "./schema.js";

const DIR = new URL("./repop-fixtures/", import.meta.url);

describe("committed repopulator fixtures", () => {
  it("should hold at least one recorded fixture", () => {
    // Arrange, Act
    const names = fixtureNames();

    // Assert
    expect(names.length).toBeGreaterThan(0);
  });

  it("should decode every file and pin it to the script digest", () => {
    for (const name of fixtureNames()) {
      // Act
      const fixture = readFixture(name);

      // Assert
      expect(fixture.header.scriptSha256, name).toBe(POPULATION_SCRIPT_SHA256);
    }
  });

  it("should write both rate tables in the script's literal key order", () => {
    for (const name of fixtureNames()) {
      // Act
      const rates = readRawRates(name);

      // Assert
      expect(Object.keys(rates.incoming), name).toEqual([
        ...REPOP_INCOMING_KEYS,
      ]);
      expect(Object.keys(rates.outgoing), name).toEqual([
        ...REPOP_OUTGOING_KEYS,
      ]);
    }
  });
});

describe("decodeRepopFixture", () => {
  it("should round-trip a +Infinity rate through its tagged form", () => {
    // Arrange
    const fixture = sampleFixture({ outgoingSmugglers: Infinity });

    // Act
    const file: unknown = JSON.parse(
      JSON.stringify(encodeRepopFixture(fixture)),
    );
    const back = decodeRepopFixture(file);

    // Assert
    expect(JSON.stringify(file)).toContain('{"nonFinite":"+Infinity"}');
    expect(back.rates.outgoing.traderSmugglers).toBe(Infinity);
  });

  it("should round-trip a NaN rate through its tagged form", () => {
    // Arrange
    const fixture = sampleFixture({ outgoingSmugglers: Number.NaN });

    // Act
    const back = decodeRepopFixture(
      JSON.parse(JSON.stringify(encodeRepopFixture(fixture))),
    );

    // Assert
    expect(back.rates.outgoing.traderSmugglers).toBeNaN();
  });

  it("should refuse an unknown key", () => {
    // Arrange
    const file = encodedSample();
    file.extra = 1;

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should refuse a missing rate key", () => {
    // Arrange
    const file = encodedSample();
    const rates = file.rates as { incoming: Record<string, unknown> };
    delete rates.incoming.thargoidStrikes;

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should refuse a non-finite rate that is not in its tagged form", () => {
    // Arrange
    const file = encodedSample();
    const rates = file.rates as { outgoing: Record<string, unknown> };
    rates.outgoing.traderSmugglers = Infinity;

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should refuse a builder outside the script's list", () => {
    // Arrange
    const file = encodedSample();
    const rolls = file.rolls as { events: unknown[] }[];
    rolls[0]?.events.push([
      "b",
      "_addHermit",
      "wormhole",
      [1, 2, 3],
      [],
      false,
    ]);

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should accept a builder of the script's list", () => {
    // Arrange
    const file = encodedSample();
    const rolls = file.rolls as { events: unknown[] }[];
    rolls[0]?.events.push([
      "b",
      "_addFreighter",
      "wormhole",
      [1, 2, 3],
      [],
      false,
    ]);

    // Act
    const back = decodeRepopFixture(file);

    // Assert
    expect(back.kind === "system" && back.rolls[0]?.events.at(-1)).toEqual({
      kind: "build",
      builder: "_addFreighter",
      place: "wormhole",
      position: { x: 1, y: 2, z: 3 },
      numbers: [],
      cut: false,
    });
  });
});

// Helpers

function fixtureNames(): string[] {
  return existsSync(DIR)
    ? readdirSync(DIR)
        .filter((name) => name.endsWith(".json"))
        .sort()
    : [];
}

function readFixture(name: string): RepopFixture {
  return decodeRepopFixture(
    JSON.parse(readFileSync(new URL(name, DIR), "utf8")),
  );
}

function readRawRates(name: string): {
  incoming: object;
  outgoing: object;
} {
  const raw = JSON.parse(readFileSync(new URL(name, DIR), "utf8")) as {
    rates: { incoming: object; outgoing: object };
  };
  return raw.rates;
}

function rateTable<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0.001])) as Record<
    K,
    number
  >;
}

function sampleFixture(options: {
  outgoingSmugglers: number;
}): RepopSystemFixture {
  const rates: RepopRates = {
    incoming: rateTable(REPOP_INCOMING_KEYS),
    outgoing: {
      ...rateTable(REPOP_OUTGOING_KEYS),
      traderSmugglers: options.outgoingSmugglers,
    },
  };
  return {
    kind: "system",
    header: {
      oolitePin: "7437f22",
      scriptFile: "Resources/Scripts/oolite-populator.js",
      scriptSha256: POPULATION_SCRIPT_SHA256,
      system: "g7-s162",
      galaxy: 7,
      systemIndex: 162,
      seed: 1,
    },
    rates,
    counts: {},
    rolls: [
      {
        events: [
          {
            kind: "draw",
            line: 1038,
            occurrence: 0,
            value: 0.25,
            selector: null,
          },
        ],
      },
    ],
  };
}

function encodedSample(): Record<string, unknown> {
  return JSON.parse(
    JSON.stringify(encodeRepopFixture(sampleFixture({ outgoingSmugglers: 1 }))),
  ) as Record<string, unknown>;
}
