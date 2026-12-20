// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Comms text expansion (plan 23-13, D-09): the subset of Oolite's string
 * expander (`OOStringExpander.m`) the compiled comms strings use, run in the UI
 * with a UI-side generator. Small hand-written tables keep each rule visible;
 * one case reads the committed `comms.json`.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { parseComms } from "../../src/content/comms.js";
import { parseLabels } from "../../src/content/labels.js";
import type { CommsStrings } from "../../src/content/schemas/comms.js";
import { expandComms } from "../../src/ui/comms-text.js";
import type { CommsExpansion } from "../../src/ui/comms-text.js";

/** The lowest draw that picks one of nom1's last two alternatives (34 of 36). */
const NOM1_SELF_REFERENCE_DRAW = 34 / 36;

describe("expandComms", () => {
  it("should substitute the params into the template", () => {
    // Arrange
    const expansion = expansionOf({
      entries: [
        { key: "demand", value: "Your cargo, [name]. [size] barrels." },
      ],
    });

    // Act
    const text = expandComms(
      "demand",
      { name: "Jameson", size: "3" },
      expansion,
    );

    // Assert
    expect(text).toBe("Your cargo, Jameson. 3 barrels.");
  });

  it("should follow a referenced entry and pick one of its alternatives with the generator", () => {
    // Arrange
    const expansion = expansionOf(
      {
        entries: [
          { key: "beg", value: ["No!", "Help!", "Mercy!"] },
          { key: "surrender", value: "[beg]" },
        ],
      },
      sequence([0.4]),
    );

    // Act
    const text = expandComms("surrender", {}, expansion);

    // Assert
    expect(text).toBe("Help!");
  });

  it("should expand a digit key from its system_description row", () => {
    // Arrange
    const expansion = expansionOf(
      {
        descriptionIndexes: [1],
        entries: [{ key: "call", value: "We are [1] by pirates!" }],
      },
      sequence([0.5]),
      [["fabled"], ["beset", "plagued"]],
    );

    // Act
    const text = expandComms("call", {}, expansion);

    // Assert
    expect(text).toBe("We are plagued by pirates!");
  });

  it("should write the system's name for %H and one percent sign for %%", () => {
    // Arrange
    const expansion = expansionOf({
      entries: [{ key: "police", value: "%H Police: 100%% sure." }],
      variables: ["%H"],
    });

    // Act
    const text = expandComms("police", {}, expansion);

    // Assert
    expect(text).toBe("Lave Police: 100% sure.");
  });

  it("should replace every %R with one capitalised name of digrams", () => {
    // Arrange: two digrams (0.3 x 4 -> 1, plus one), then pairs 1 and 2.
    const expansion = expansionOf(
      {
        entries: [{ key: "thanks", value: "%R bless you, %R!" }],
        variables: ["%R"],
        digrams: "ABOUSEIT",
      },
      sequence([0.3, 0.3, 0.6]),
    );

    // Act
    const text = expandComms("thanks", {}, expansion);

    // Assert
    expect(text).toBe("Ouse bless you, Ouse!");
  });

  // Review finding F5: `OldRandomDigrams` masks each draw with `& 0x3e`
  // (`OOStringExpander.m:1144`), an even offset 0 to 62, so only the first 32
  // pairs (64 characters) of a longer table are ever used.
  it("should take %R's digrams from the first 32 pairs of the table only", () => {
    // Arrange: 33 pairs; pair 31 is "ZZ", pair 32 "QQ". One digram, the
    // highest draw.
    const digrams = `${"AB".repeat(31)}ZZQQ`;
    const expansion = expansionOf(
      {
        entries: [{ key: "thanks", value: "%R!" }],
        variables: ["%R"],
        digrams,
      },
      sequence([0, 0.999]),
    );

    // Act
    const text = expandComms("thanks", {}, expansion);

    // Assert
    expect(text).toBe("Zz!");
  });

  it("should keep a token it cannot resolve as written", () => {
    // Arrange
    const expansion = expansionOf({
      entries: [{ key: "hail", value: "Hello, [oolite_entityName]." }],
    });

    // Act
    const text = expandComms("hail", {}, expansion);

    // Assert
    expect(text).toBe("Hello, [oolite_entityName].");
  });

  // Review finding F7: when `ExpandKey` gives nothing (no balancing bracket,
  // an empty or unknown key), `Expand` copies only the `[` and scans on from
  // the next character (`OOStringExpander.m:296-300`, `:381-385`), so later
  // keys and percent codes still expand.
  it("should copy an unbalanced [ and expand what follows it", () => {
    // Arrange
    const expansion = expansionOf({
      entries: [
        { key: "call", value: "Help! We are [7 by [pirates] and %H" },
        { key: "pirates", value: "raiders" },
      ],
    });

    // Act
    const text = expandComms("call", {}, expansion);

    // Assert
    expect(text).toBe("Help! We are [7 by raiders and Lave");
  });

  it("should keep the brackets of an unknown key and expand the codes inside it", () => {
    // Arrange
    const expansion = expansionOf({
      entries: [{ key: "hail", value: "[hello %H]" }],
    });

    // Act
    const text = expandComms("hail", {}, expansion);

    // Assert
    expect(text).toBe("[hello Lave]");
  });

  it("should return undefined for a key the strings do not hold", () => {
    // Arrange
    const expansion = expansionOf({ entries: [{ key: "hail", value: "Hi" }] });

    // Act
    const text = expandComms("missing", {}, expansion);

    // Assert
    expect(text).toBeUndefined();
  });

  // Review finding F6: Oolite's limit is `kRecursionLimit = 100`
  // (`OOStringExpander.m:56-63`): the template is expanded with 100, each
  // nested expansion with one less, and a call that receives 0 returns its
  // string unexpanded (`:250-253`).
  it("should follow a chain of references to Oolite's recursion limit of 100 and no further", () => {
    // Arrange: e0 -> [e1] -> ... -> [e{links}] -> "end".
    const chain = (links: number): CommsExpansion =>
      expansionOf({
        entries: Array.from({ length: links + 1 }, (_, i) => ({
          key: `e${String(i)}`,
          value: i === links ? "end" : `[e${String(i + 1)}]`,
        })),
      });

    // Act
    const deepest = expandComms("e0", {}, chain(100));
    const beyond = expandComms("e0", {}, chain(101));

    // Assert: e{i}'s value is expanded with 100 - i, so e100's value is
    // the first one handed 0 and is returned as written.
    expect(deepest).toBe("end");
    expect(beyond).toBe("[e101]");
  });

  it("should end on a reference cycle", () => {
    // Arrange
    const expansion = expansionOf({
      entries: [
        { key: "a", value: "[b]" },
        { key: "b", value: "[a]" },
      ],
    });

    // Act
    const text = expandComms("a", {}, expansion);

    // Assert
    expect(typeof text).toBe("string");
  });

  it("should expand every committed comms key to text without a bracket or a percent code", () => {
    const strings = parseComms(
      JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
    );
    const params = {
      oolite_entityName: "Jameson",
      oolite_demandSize: "3",
      "score|dcr": "50.0 ₢",
      "credits|dcr": "150.0 ₢",
      characterName: "Ben Hector",
      species: "Human Colonial",
      planet: "Lave",
    };
    const rows = parseLabels(
      JSON.parse(readFileSync("src/content/generated/labels.json", "utf8")),
    ).systemDescription;
    fc.assert(
      fc.property(
        fc.constantFrom(...strings.entries.map((entry) => entry.key)),
        fc.array(fc.double({ min: 0, max: 1, maxExcluded: true }), {
          minLength: 1,
        }),
        (key, draws) => {
          // A cycle whose every draw picks one of nom1's two self-references
          // (`%R-[nom1]`, `[nom1]-[nom11]`, the last two of its 36) recurses
          // to Oolite's limit and keeps `[nom1]` as written, as Oolite's own
          // expander does (plan 32-01); no other draw cycle can.
          fc.pre(draws.some((draw) => draw < NOM1_SELF_REFERENCE_DRAW));

          // Act
          const text = expandComms(key, params, {
            strings,
            systemDescription: rows,
            systemName: "Lave",
            random: cycle(draws),
          });

          // Assert
          expect(text).toBeDefined();
          expect(text).not.toMatch(/[[\]]|%[A-Za-z]/u);
        },
      ),
    );
  });
});

// Helpers

function expansionOf(
  strings: Partial<CommsStrings> & Pick<CommsStrings, "entries">,
  random: () => number = () => 0,
  systemDescription: readonly (readonly string[])[] = [],
): CommsExpansion {
  return {
    strings: { descriptionIndexes: [], variables: [], ...strings },
    systemDescription,
    systemName: "Lave",
    random,
  };
}

/** The draws in order, then the last one forever. */
function sequence(draws: readonly number[]): () => number {
  let at = 0;
  return () => {
    const value = draws[Math.min(at, draws.length - 1)] ?? 0;
    at += 1;
    return value;
  };
}

/** The draws in order, round and round. */
function cycle(draws: readonly number[]): () => number {
  let at = 0;
  return () => {
    const value = draws[at % draws.length] ?? 0;
    at += 1;
    return value;
  };
}
