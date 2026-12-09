// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking computer's law checks (LAW-03, D-08), as Oolite's
 * `handleAutopilotOn:` makes them for a fast docking
 * (`PlayerEntityControls.m:4653-4711`): red alert first, then the search for a
 * station, then the refusal of a fugitive or of a hostile station. And the
 * roll of a fast docking that may mark an offender for fines
 * (`PlayerEntityControls.m:4725-4734`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  DOCK_FINE_DRAWS,
  dockComputerVerdict,
  dockFineDraw,
  marksForFinesOnDocking,
} from "../../../src/sim/law/dock-check.js";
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

describe("marksForFinesOnDocking", () => {
  it.each([
    { government: 0, legalStatus: 50, draw: 0, marks: true },
    { government: 0, legalStatus: 50, draw: 49, marks: true },
    { government: 0, legalStatus: 50, draw: 50, marks: false },
    { government: 7, legalStatus: 50, draw: 0, marks: true },
    { government: 7, legalStatus: 50, draw: 399, marks: true },
    { government: 7, legalStatus: 50, draw: 400, marks: false },
    { government: 7, legalStatus: 50, draw: 1023, marks: false },
    { government: 3, legalStatus: 7, draw: 27, marks: true },
    { government: 3, legalStatus: 7, draw: 28, marks: false },
  ])(
    "should give $marks for a draw of $draw, government $government and status $legalStatus",
    ({ government, legalStatus, draw, marks }) => {
      expect(marksForFinesOnDocking({ draw, government, legalStatus })).toBe(
        marks,
      );
    },
  );

  it("should never mark a clean player, whatever the draw", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: DOCK_FINE_DRAWS - 1 }),
        fc.integer({ min: 0, max: 7 }),
        (draw, government) => {
          expect(
            marksForFinesOnDocking({ draw, government, legalStatus: 0 }),
          ).toBe(false);
        },
      ),
      { seed: 2516, numRuns: 500 },
    );
  });

  it("should mark a higher status whenever it marks a lower one", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: DOCK_FINE_DRAWS - 1 }),
        fc.integer({ min: 0, max: 7 }),
        fc.integer({ min: 1, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        (draw, government, legalStatus, more) => {
          const facts = { draw, government };
          if (marksForFinesOnDocking({ ...facts, legalStatus })) {
            expect(
              marksForFinesOnDocking({
                ...facts,
                legalStatus: legalStatus + more,
              }),
            ).toBe(true);
          }
        },
      ),
      { seed: 2516, numRuns: 500 },
    );
  });
});

describe("dockFineDraw", () => {
  it("should give one of Oolite's 1,024 draws, the same for the same seed and tick", () => {
    fc.assert(
      fc.property(fc.nat(), fc.nat(), (seed, tick) => {
        const draw = dockFineDraw(seed, tick);
        expect(Number.isInteger(draw)).toBe(true);
        expect(draw).toBeGreaterThanOrEqual(0);
        expect(draw).toBeLessThan(DOCK_FINE_DRAWS);
        expect(dockFineDraw(seed, tick)).toBe(draw);
      }),
      { seed: 2516, numRuns: 500 },
    );
  });

  it("should mark a status of 50 in a corporate state on about 400 of 1,024 ticks", () => {
    const ticks = 10_000;
    let marked = 0;
    for (let tick = 0; tick < ticks; tick += 1) {
      const draw = dockFineDraw(2516, tick);
      if (marksForFinesOnDocking({ draw, government: 7, legalStatus: 50 })) {
        marked += 1;
      }
    }
    expect(Math.abs(marked / ticks - 400 / 1024)).toBeLessThan(0.03);
  });
});
