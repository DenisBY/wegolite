// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's crew character (plan 32-02): `gen_rnd_number`, the name walk whose
 * draws decide the legal status and insurance, `basicSetUp`'s legal and
 * insurance draws, and `makeCrew` from the keyed `crew` stream. The draw
 * sequences are worked by hand from `legacy_random.c:201-217`; small synthetic
 * tables keep each expansion rule of `OOStringExpander.m` visible.
 */

import { describe, expect, it } from "vitest";

import {
  createRngState,
  forkSeed,
  mix32,
  rngNext,
} from "../../../src/sim/rng.js";
import {
  basicSetUp,
  castInRole,
  CREW_TEXT_KEYS,
  crewContentFrom,
  crewSpecies,
  genRndNumber,
  legalAndInsuranceFrom,
  makeCrew,
  nameStateFor,
  walkCrewName,
} from "../../../src/sim/world/crew-character.js";
import type {
  CrewContent,
  CrewText,
  LegacyRandomState,
} from "../../../src/sim/world/crew-character.js";
import { isCrewRecord } from "../../../src/sim/world/crew.js";
import {
  committedComms,
  committedCrewContent,
} from "../../helpers/crew-content.js";

describe("genRndNumber", () => {
  it("should step Oolite's gen_rnd_number, the carry of a > 127 included", () => {
    // Arrange: a = 200 > 127, so the first step adds the carry bit.
    const state = { a: 200, b: 17, c: 100, d: 250 };

    // Act
    const draws = [
      genRndNumber(state),
      genRndNumber(state),
      genRndNumber(state),
    ];

    // Assert, by hand:
    // 1: x = 400 & 255 = 144, a = 144 + 100 + 1 = 245; carry 0; b = 17 + 250 = 267 & 255 = 11.
    // 2: x = 490 & 255 = 234, a = 234 + 144 + 1 = 379 -> 123; carry 1; b = 1 + 11 + 17 = 29.
    // 3: x = 246, a = 246 + 234 = 480 -> 224 (123 <= 127, no +1); carry 1; b = 1 + 29 + 11 = 41.
    expect(draws).toEqual([11, 29, 41]);
    expect(state).toEqual({ a: 224, b: 41, c: 246, d: 29 });
  });
});

describe("nameStateFor", () => {
  it("should seed the name state from bytes c, d, e and f", () => {
    expect(nameStateFor([1, 2, 3, 4, 5, 6])).toEqual({
      a: 3,
      b: 4,
      c: 5,
      d: 6,
    });
  });
});

describe("walkCrewName", () => {
  it("should draw once for a one-element list", () => {
    // Arrange
    const content = syntheticContent({ nom: ["Smith"] });
    const start = { a: 200, b: 17, c: 100, d: 250 };
    const state = { ...start };

    // Act
    const name = walkCrewName(content, state, true, "Lave");

    // Assert: the first name's %R, then one draw for the surname's choice.
    expect(name).toMatch(/^[A-Z][a-z’]+ Smith$/u);
    expect(drawsBetween(start, state)).toBe(percentRDraws(start) + 1);
  });

  it("should spend a draw on an empty alternative and add nothing", () => {
    // Arrange: nom2's shape, every alternative empty, so the choice is empty.
    const content = syntheticContent({ nom: ["Mc[nom2]"], nom2: ["", ""] });
    const start = { a: 125, b: 7, c: 9, d: 3 };
    const state = { ...start };

    // Act
    const name = walkCrewName(content, state, true, "Lave");

    // Assert
    expect(name).toMatch(/ Mc$/u);
    expect(drawsBetween(start, state)).toBe(percentRDraws(start) + 2);
  });

  it("should draw one %R name at the end of a context and put it in every place", () => {
    // Arrange: "%R-[k]" with k = "%R" reaches two %R in the surname context.
    const content = syntheticContent({ nom: ["%R-[k]"], k: "%R" });
    const start = { a: 200, b: 17, c: 100, d: 250 };
    const state = { ...start };

    // Act
    const surname = walkCrewName(content, state, true, "Lave").split(" ")[1];

    // Assert: both halves are the one name, drawn once after the choice.
    const [left, right] = (surname ?? "").split("-");
    expect(left).toBe(right);
    const afterFirst = advanced(start, percentRDraws(start) + 1);
    expect(drawsBetween(start, state)).toBe(
      percentRDraws(start) + 1 + percentRDraws(afterFirst),
    );
  });

  it("should put the system name for %H without a draw", () => {
    // Arrange
    const content = syntheticContent({ nom: ["%H[nom2]"], nom2: ["son"] });
    const start = { a: 200, b: 17, c: 100, d: 250 };
    const state = { ...start };

    // Act
    const name = walkCrewName(content, state, true, "Lave");

    // Assert
    expect(name).toMatch(/ Laveson$/u);
    expect(drawsBetween(start, state)).toBe(percentRDraws(start) + 2);
  });

  it("should give a non-human two %R names and never read the surname table", () => {
    // Arrange
    const content = syntheticContent({ nom: ["Smith"] });
    const start = { a: 125, b: 7, c: 9, d: 3 };
    const state = { ...start };

    // Act
    const name = walkCrewName(content, state, false, "Lave");

    // Assert
    expect(name).not.toContain("Smith");
    const second = advanced(start, percentRDraws(start));
    expect(drawsBetween(start, state)).toBe(
      percentRDraws(start) + percentRDraws(second),
    );
  });

  it("should stop a cyclic table at Oolite's recursion limit", () => {
    // Arrange: a table that names itself (T-32-05).
    const content = syntheticContent({ nom: "[nom]" });

    // Act
    const name = walkCrewName(
      content,
      { a: 1, b: 2, c: 3, d: 4 },
      true,
      "Lave",
    );

    // Assert: the innermost expansion keeps its text as written.
    expect(name).toMatch(/ \[nom\]$/u);
  });
});

describe("legalAndInsuranceFrom", () => {
  it("should draw before it tests the legal loop, also at index 3", () => {
    // Arrange: from this state the draws are 11, 19, 30, 49, 79, 128, ...
    // legalIndex = 11 & 19 & 3 = 3. The loop draws 30 and only then sees
    // index 3, so the criminal status reads the next draws:
    // 7 + 7 * (49 & 3) + (79 & 128 & 127) = 7 + 7 + 0 = 14 for government 0.
    // A loop that tested the index first would read 7 + 7 * (30 & 3) +
    // (49 & 79 & 127) = 7 + 14 + 1 = 22.
    const state = { a: 125, b: 7, c: 9, d: 3 };

    // Act
    const values = legalAndInsuranceFrom(state, 0);

    // Assert: a criminal draws no insurance.
    expect(values).toEqual({ legalStatus: 14, insuranceCredits: 0 });
  });

  it("should draw a clean character's insurance after the legal draws", () => {
    // Arrange: draws 11, 29, 41, 71, 113. legalIndex = 11 & 29 & 3 = 1; the
    // loop draws 41 and stops (criminal tendency 7 ^ 7 = 0); insurance index
    // 71 & 113 & 3 = 1, so 125 credits.
    const state = { a: 200, b: 17, c: 100, d: 250 };

    // Act
    const values = legalAndInsuranceFrom(state, 7);

    // Assert
    expect(values).toEqual({ legalStatus: 0, insuranceCredits: 125 });
  });
});

describe("makeCrew", () => {
  const content = committedCrewContent();
  const input = {
    worldSeed: 0x1234_5678,
    shipId: 42,
    tick: 900,
    role: "trader",
    bounty: 0,
    origin: { kind: "drawn" },
  } as const;

  it("should draw the origin and the seed from the ship's crew stream", () => {
    // Arrange
    const bytes = crewStreamBytes(input.worldSeed, input.shipId, input.tick, 8);

    // Act
    const crew = makeCrew(input, content);

    // Assert: origin, six seed bytes, then castInRole's trader draw.
    expect(crew.originSystem).toBe(bytes[0]);
    expect(crew.seed).toEqual(bytes.slice(1, 7));
    expect(crew.legalStatus).toBe(0);
    expect(crew.insuranceCredits).toBe([0, 125, 250, 500][(bytes[7] ?? 0) & 3]);
    expect(isCrewRecord(crew)).toBe(true);
  });

  it("should give the same record for the same inputs", () => {
    expect(makeCrew(input, content)).toEqual(makeCrew(input, content));
  });

  it("should give another record on another tick", () => {
    expect(makeCrew({ ...input, tick: 901 }, content)).not.toEqual(
      makeCrew(input, content),
    );
  });

  it("should OR the ship's bounty into the legal status", () => {
    expect(makeCrew({ ...input, bounty: 37 }, content).legalStatus).toBe(37);
  });

  it("should OR the bounty into a pirate's own legal status", () => {
    // Act
    const crew = makeCrew({ ...input, role: "pirate", bounty: 64 }, content);

    // Assert
    const [a, b] = crew.seed;
    expect(crew.legalStatus).toBe(((0x08 | (a & b)) & 0x7f) | 64);
  });

  it("should take a home origin without drawing it", () => {
    // Arrange
    const bytes = crewStreamBytes(input.worldSeed, input.shipId, input.tick, 7);

    // Act
    const crew = makeCrew(
      { ...input, origin: { kind: "home", system: 7 } },
      content,
    );

    // Assert: the seed starts at the first draw, the trader's draw follows.
    expect(crew.originSystem).toBe(7);
    expect(crew.seed).toEqual(bytes.slice(0, 6));
    expect(crew.insuranceCredits).toBe([0, 125, 250, 500][(bytes[6] ?? 0) & 3]);
  });
});

describe("castInRole", () => {
  /** basicSetUp's values for a character cast in a role that keeps them. */
  const BASE = { legalStatus: 40, insuranceCredits: 250 };
  /** a = 0xf0, b = 0xb0: a & b = 0xb0, whose top bit the 0x7f mask drops. */
  const SEED = [0xf0, 0xb0, 1, 2, 3, 4] as const;
  const drawing = (byte: number) => (): number => byte;

  it.each([
    ["pirate-light-freighter", 0, { legalStatus: 0x38, insuranceCredits: 250 }],
    ["trader", 2, { legalStatus: 0, insuranceCredits: 250 }],
    ["trader-courier", 5, { legalStatus: 0, insuranceCredits: 125 }],
    ["Trader", 4, { legalStatus: 0, insuranceCredits: 0 }],
    ["hunter", 7, { legalStatus: 0, insuranceCredits: 500 }],
    ["hunter-medium", 6, { legalStatus: 0, insuranceCredits: 250 }],
    ["police-interceptor", 3, { legalStatus: 0, insuranceCredits: 125 }],
    ["miner", 3, { legalStatus: 0, insuranceCredits: 25 }],
    ["miners", 3, BASE],
    ["passenger", 0, { legalStatus: 0, insuranceCredits: 25 }],
    ["passenger", 3, { legalStatus: 0, insuranceCredits: 500 }],
    ["slave", 3, { legalStatus: 0, insuranceCredits: 0 }],
    ["thargoid", 3, { legalStatus: 100, insuranceCredits: 0 }],
    ["escort", 3, BASE],
  ] as const)(
    "should cast a %s with a draw of %i as Oolite does",
    (role, byte, expected) => {
      expect(castInRole(role, SEED, BASE, drawing(byte))).toEqual(expected);
    },
  );

  it("should keep basicSetUp's insurance for a hunter whose draw is not 3", () => {
    // Arrange: draw & 3 = 1.
    const base = { legalStatus: 0, insuranceCredits: 125 };

    // Act
    const cast = castInRole("hunter", SEED, base, drawing(5));

    // Assert
    expect(cast).toEqual({ legalStatus: 0, insuranceCredits: 125 });
  });
});

describe("crewSpecies", () => {
  const content = committedCrewContent();

  it("should take the origin's inhabitant, singular and lowercased", () => {
    // Lave (7) is a Human Colonial world; f & 3 = 0.
    expect(crewSpecies([1, 2, 3, 4, 5, 0], 7, content)).toBe("human colonial");
  });

  it("should take system e's inhabitant when f & 3 is 3", () => {
    // f = 7: f & 3 = 3, so system e = 5, Tiraor, a Blue Fat Insect world.
    expect(crewSpecies([1, 2, 3, 4, 5, 7], 7, content)).toBe("blue fat insect");
  });
});

describe("basicSetUp", () => {
  it("should walk a non-human's two %R names, which can change the legal draws", () => {
    // Arrange: the same seeds with every inhabitant human, then none.
    const human = syntheticContent({ nom: ["Smith", "[nom2]"], nom2: ["son"] });
    const alien = { ...human, systems: syntheticSystems("Rodent") };
    const seeds = Array.from(
      { length: 64 },
      (_, i) => [i, 2 * i, 3 * i, (5 * i) & 255, (7 * i) & 255, 0] as const,
    );

    // Act
    const differing = seeds.filter(
      (seed) =>
        JSON.stringify(basicSetUp(seed, 0, human)) !==
        JSON.stringify(basicSetUp(seed, 0, alien)),
    );

    // Assert
    expect(differing.length).toBeGreaterThan(0);
  });
});

describe("crewContentFrom", () => {
  it("should carry the five texts verbatim as compiled", () => {
    // Arrange
    const comms = committedComms();
    const compiled = new Map(comms.entries.map((e) => [e.key, e.value]));

    // Act
    const content = committedCrewContent();

    // Assert
    for (const key of CREW_TEXT_KEYS) {
      expect(content.texts[key], key).toEqual(compiled.get(key));
    }
    expect(content.texts["character-generic-description"]).toBe(
      "a [species] from [planet]",
    );
  });

  it("should carry every surname table nom reaches", () => {
    expect([...committedCrewContent().names.keys()].sort()).toEqual([
      "enom2",
      "nom",
      "nom1",
      "nom11",
      "nom2",
      "nomvowelar",
      "nomvowelie",
      "nomvoweliy",
      "nomvowelur",
    ]);
  });

  it("should name a missing text", () => {
    // Arrange
    const comms = committedComms();
    const entries = comms.entries.filter(
      (e) => e.key !== "capture-reward-for-@@-@-credits-@-alt",
    );

    // Act and assert
    expect(() =>
      crewContentFrom(
        entries,
        comms.digrams,
        syntheticSystems("Human Colonial"),
      ),
    ).toThrow("capture-reward-for-@@-@-credits-@-alt");
  });
});

// Helpers

const DIGRAMS =
  "ABOUSEITILETSTONLONUTHNOALLEXEGEZACEBISOUSESARMAINDIREA’ERATENBERALAVETIEDORQUANTEISRION";

function syntheticSystems(
  inhabitant: string,
): { name: string; government: number; inhabitant: string }[] {
  return Array.from({ length: 256 }, (_, index) => ({
    name: `System ${String(index)}`,
    government: index % 8,
    inhabitant,
  }));
}

/** Crew content over hand-written name tables. */
function syntheticContent(names: Record<string, CrewText>): CrewContent {
  return {
    names: new Map(Object.entries(names)),
    digrams: DIGRAMS,
    systems: syntheticSystems("Human Colonial"),
    texts: {
      "character-generic-description": "a [species] from [planet]",
      "rescue-reward-for-@@-@-credits": "rescue",
      "capture-reward-for-@@-@-credits": "capture",
      "rescue-reward-for-@@-@-credits-@-alt": ["rescue alt"],
      "capture-reward-for-@@-@-credits-@-alt": ["capture alt"],
    },
  };
}

/** `state` advanced `count` draws (a copy). */
function advanced(state: LegacyRandomState, count: number): LegacyRandomState {
  const copy = { ...state };
  for (let i = 0; i < count; i += 1) genRndNumber(copy);
  return copy;
}

/** The draws a %R name takes from `state`: 1 for its length, then len + 1. */
function percentRDraws(state: LegacyRandomState): number {
  return 2 + (genRndNumber({ ...state }) & 3);
}

/** How many draws lead from `start` to `end` (at most 1000). */
function drawsBetween(
  start: LegacyRandomState,
  end: LegacyRandomState,
): number {
  const copy = { ...start };
  for (let count = 0; count <= 1000; count += 1) {
    if (
      copy.a === end.a &&
      copy.b === end.b &&
      copy.c === end.c &&
      copy.d === end.d
    ) {
      return count;
    }
    genRndNumber(copy);
  }
  return -1;
}

/** The first `count` bytes of a ship's `crew` stream on `tick`. */
function crewStreamBytes(
  worldSeed: number,
  shipId: number,
  tick: number,
  count: number,
): number[] {
  const stream = createRngState(
    mix32(forkSeed(worldSeed, shipId, "crew"), tick),
  );
  return Array.from({ length: count }, () => Math.floor(rngNext(stream) * 256));
}
