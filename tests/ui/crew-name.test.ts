// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A crew member's name in the UI (plan 32-02): the name comes from the same
 * walk the sim replays for the legal status and insurance, over the committed
 * tables.
 */

import { describe, expect, it } from "vitest";

import { crewNameWalk, makeCrew } from "../../src/sim/world/crew-character.js";
import { crewName } from "../../src/ui/crew-name.js";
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
