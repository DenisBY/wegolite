// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Properties of the crew character (plan 32-02, T-32-06): the UI's name walks
 * exactly the draws the sim counts for the legal status and insurance, and
 * every crew member `makeCrew` draws is a valid record of Oolite's value set.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  basicSetUp,
  crewNameWalk,
  legalAndInsuranceFrom,
  makeCrew,
} from "../../../src/sim/world/crew-character.js";
import type { CrewSeed } from "../../../src/sim/world/crew.js";
import {
  MAX_BOUNTY,
  MAX_CREW_LEGAL_STATUS,
} from "../../../src/sim/world/limits.js";
import { crewName } from "../../../src/ui/crew-name.js";
import { committedCrewContent } from "../../helpers/crew-content.js";

const content = committedCrewContent();

const byte = fc.integer({ min: 0, max: 255 });
const seedArb: fc.Arbitrary<CrewSeed> = fc.tuple(
  byte,
  byte,
  byte,
  byte,
  byte,
  byte,
);
const systemName = fc.constantFrom(...content.systems.map((s) => s.name));

/** The eight castInRole roles Oolite branches on, and one it does not. */
const ROLES = [
  "pirate-light-freighter",
  "trader",
  "hunter",
  "police",
  "miner",
  "passenger",
  "slave",
  "thargoid",
  "escort",
] as const;

describe("crewName", () => {
  it("should always walk the draws the sim counts, whatever system it is shown in", () => {
    fc.assert(
      fc.property(seedArb, byte, systemName, (seed, origin, shownIn) => {
        // Arrange
        const crew = {
          seed,
          originSystem: origin,
          legalStatus: 0,
          insuranceCredits: 0,
        };

        // Act
        const ui = crewNameWalk(seed, origin, content, shownIn);
        const sim = crewNameWalk(seed, origin, content, "");

        // Assert: same end state, the UI shows that walk's name, and the
        // sim's legal status and insurance follow from the UI's end state.
        expect(ui.state).toEqual(sim.state);
        expect(crewName(crew, content, shownIn)).toBe(ui.name);
        expect(
          legalAndInsuranceFrom(
            { ...ui.state },
            content.systems[origin]?.government ?? -1,
          ),
        ).toEqual(basicSetUp(seed, origin, content));
      }),
    );
  });
});

describe("makeCrew", () => {
  it("should always give an insurance of Oolite's set and a legal status in range", () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 0xffff_ffff }),
        fc.nat({ max: 0xffff_ffff }),
        fc.nat({ max: 0xffff_ffff }),
        fc.constantFrom(...ROLES),
        fc.integer({ min: 0, max: MAX_BOUNTY }),
        fc.option(byte, { nil: undefined }),
        (worldSeed, shipId, tick, role, bounty, home) => {
          // Act
          const crew = makeCrew(
            {
              worldSeed,
              shipId,
              tick,
              role,
              bounty,
              origin:
                home === undefined
                  ? { kind: "drawn" }
                  : { kind: "home", system: home },
            },
            content,
          );

          // Assert
          expect([0, 25, 125, 250, 500]).toContain(crew.insuranceCredits);
          expect(crew.legalStatus).toBeGreaterThanOrEqual(0);
          expect(crew.legalStatus).toBeLessThanOrEqual(MAX_CREW_LEGAL_STATUS);
        },
      ),
    );
  });
});
