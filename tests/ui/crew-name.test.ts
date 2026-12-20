// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A crew member's name in the UI (plan 32-02): the name comes from the same
 * walk the sim replays for the legal status and insurance, over the committed
 * tables.
 */

import { describe, expect, it } from "vitest";

import { crewNameWalk, makeCrew } from "../../src/sim/world/crew-character.js";
import { crewDescription, crewName } from "../../src/ui/crew-name.js";
import { committedCrewContent } from "../helpers/crew-content.js";

const content = committedCrewContent();

/** A trader's crew member drawn from a fixed ship and tick. */
const crew = makeCrew(
  {
    worldSeed: 0x1234_5678,
    shipId: 42,
    tick: 900,
    role: "trader",
    bounty: 0,
    origin: { kind: "drawn" },
  },
  content,
);

describe("crewName", () => {
  it("should name the crew member with a first name and a surname", () => {
    // Act
    const name = crewName(crew, content, "Lave");

    // Assert
    expect(name).toMatch(/^\S+ \S/u);
  });

  it("should give the name the sim's walk gives, from the same draws", () => {
    // Arrange: the sim walks with no system name and discards the text.
    const sim = crewNameWalk(crew.seed, crew.originSystem, content, "");
    const ui = crewNameWalk(crew.seed, crew.originSystem, content, "Lave");

    // Act
    const name = crewName(crew, content, "Lave");

    // Assert
    expect(name).toBe(ui.name);
    expect(ui.state).toEqual(sim.state);
  });
});

describe("crewDescription", () => {
  it("should describe a crew member by species and origin system", () => {
    // Arrange: Lave (7), a Human Colonial world; f & 3 = 0.
    const lave = {
      seed: [1, 2, 3, 4, 5, 0],
      originSystem: 7,
      legalStatus: 0,
      insuranceCredits: 0,
    } as const;

    // Act / Assert
    expect(crewDescription(lave, content)).toBe("a human colonial from Lave");
  });

  it("should name the species of system e when f & 3 is 3, and still the origin", () => {
    // Arrange: f = 7 selects system e = 5, Tiraor's Blue Fat Insects.
    const insect = {
      seed: [1, 2, 3, 4, 5, 7],
      originSystem: 7,
      legalStatus: 0,
      insuranceCredits: 0,
    } as const;

    // Act / Assert
    expect(crewDescription(insect, content)).toBe(
      "a blue fat insect from Lave",
    );
  });
});
