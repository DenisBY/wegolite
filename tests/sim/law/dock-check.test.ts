// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking computer's law checks (LAW-03, D-08), as Oolite's
 * `handleAutopilotOn:` makes them for a fast docking
 * (`PlayerEntityControls.m:4653-4711`): red alert first, then the search for a
 * station, then the refusal of a fugitive or of a hostile station.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { dockComputerVerdict } from "../../../src/sim/law/dock-check.js";
import type { DockLawFacts } from "../../../src/sim/law/dock-check.js";

/** Oolite's `SCANNER_MAX_RANGE`: the station search ends here, inclusive. */
const SCANNER = 25_600;

const CALM: DockLawFacts = {
  redAlert: false,
  legalStatus: 0,
  stationHostile: false,
};

function verdict(
  law: Partial<DockLawFacts>,
  stationDistance: number,
  inStationAegis = true,
) {
  return dockComputerVerdict({
    law: { ...CALM, ...law },
    stationDistanceSquared: stationDistance * stationDistance,
    inStationAegis,
  });
}

describe("dockComputerVerdict", () => {
  it("should accept a clean player anywhere in the station aegis", () => {
    expect(verdict({}, 50_000)).toBe("accepted");
  });

  it("should accept a status of 50 inside the aegis and beyond the scanner", () => {
    expect(verdict({ legalStatus: 50 }, 40_000)).toBe("accepted");
  });

  it("should refuse a status of 51 at the scanner's edge", () => {
    expect(verdict({ legalStatus: 51 }, SCANNER)).toBe("denied");
  });

  it.each([51, 64])(
    "should find no station for a status of %i one metre beyond the scanner",
    (legalStatus) => {
      expect(verdict({ legalStatus }, SCANNER + 1)).toBe("outsideAegis");
    },
  );

  it("should refuse a clean player whom the station fights, beyond the scanner", () => {
    expect(verdict({ stationHostile: true }, 30_000)).toBe("denied");
  });

  it("should find no station outside the aegis, hostile or not", () => {
    expect(verdict({ stationHostile: true }, 60_000, false)).toBe(
      "outsideAegis",
    );
  });

  it.each([
    { name: "a clean player", law: {}, distance: 1000, aegis: true },
    {
      name: "a fugitive",
      law: { legalStatus: 64 },
      distance: 10_000,
      aegis: true,
    },
    {
      name: "a player outside the aegis",
      law: {},
      distance: 90_000,
      aegis: false,
    },
  ])("should answer red alert first for $name", ({ law, distance, aegis }) => {
    expect(verdict({ ...law, redAlert: true }, distance, aegis)).toBe(
      "redAlert",
    );
  });

  it("should never accept a status above 50, at red alert or a hostile station", () => {
    const law = fc.record({
      redAlert: fc.boolean(),
      legalStatus: fc.integer({ min: 0, max: 255 }),
      stationHostile: fc.boolean(),
    });
    fc.assert(
      fc.property(
        law,
        fc.double({ min: 0, max: 200_000, noNaN: true }),
        fc.boolean(),
        (facts, stationDistance, inStationAegis) => {
          const answer = dockComputerVerdict({
            law: facts,
            stationDistanceSquared: stationDistance * stationDistance,
            inStationAegis,
          });
          if (
            facts.legalStatus > 50 ||
            facts.redAlert ||
            facts.stationHostile
          ) {
            expect(answer).not.toBe("accepted");
          }
        },
      ),
      { seed: 2516, numRuns: 500 },
    );
  });
});
