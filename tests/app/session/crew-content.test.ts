// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The app's crew content (plan 32-08, review R1-50): `crewContentOf(comms,
 * galaxy)` builds the `CrewContent` a crew name and description read from the
 * compiled comms and the session's 256 systems, once per pair of inputs.
 */

import { describe, expect, it } from "vitest";

import { crewContentOf } from "../../../src/app/session/crew-content.js";
import { committedComms, galaxy0Systems } from "../../helpers/crew-content.js";

describe("crewContentOf", () => {
  it("gives each system's name, government and inhabitant in index order", () => {
    const galaxy = galaxy0Systems();

    const content = crewContentOf(committedComms(), galaxy);

    expect(content?.systems).toHaveLength(256);
    galaxy.forEach((system, index) => {
      expect(content?.systems[index]).toEqual({
        name: system.name,
        government: system.government,
        inhabitant: system.inhabitant,
      });
    });
    expect(content?.systems[7]?.name).toBe("Lave");
    expect(Object.isFrozen(content)).toBe(true);
  });

  it("returns the same content for the same two inputs", () => {
    const comms = committedComms();
    const galaxy = galaxy0Systems();

    const first = crewContentOf(comms, galaxy);
    const second = crewContentOf(comms, galaxy);

    expect(first).toBeDefined();
    expect(second).toBe(first);
  });

  it("builds a new content when either input is a new object", () => {
    const comms = committedComms();
    const galaxy = galaxy0Systems();
    const first = crewContentOf(comms, galaxy);

    const otherComms = crewContentOf(committedComms(), galaxy);
    const otherGalaxy = crewContentOf(comms, galaxy0Systems());

    expect(otherComms).not.toBe(first);
    expect(otherGalaxy).not.toBe(first);
    expect(otherGalaxy).not.toBe(otherComms);
    expect(otherGalaxy).toEqual(first);
  });

  it("reads a changed galaxy rather than the cached one", () => {
    const comms = committedComms();
    const galaxy = galaxy0Systems();
    crewContentOf(comms, galaxy);
    const renamed = galaxy.map((system, index) =>
      index === 7 ? { ...system, name: "Elsewhere" } : system,
    );

    expect(crewContentOf(comms, renamed)?.systems[7]?.name).toBe("Elsewhere");
  });

  it.each([
    { says: "no comms", comms: undefined, galaxy: galaxy0Systems() },
    { says: "no galaxy", comms: committedComms(), galaxy: undefined },
    {
      says: "a one-system chart",
      comms: committedComms(),
      galaxy: galaxy0Systems().slice(7, 8),
    },
    {
      says: "a galaxy of 255 systems",
      comms: committedComms(),
      galaxy: galaxy0Systems().slice(1),
    },
  ])("is undefined with $says", ({ comms, galaxy }) => {
    expect(crewContentOf(comms, galaxy)).toBeUndefined();
  });
});
