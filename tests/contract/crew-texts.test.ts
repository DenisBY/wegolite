// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The crew and rescue texts (LAW-05, Phase 32 D-11 and D-12, plan 32-01): the
 * compiled `comms.json` carries Oolite's surname tables (`nom` and every key it
 * reaches), a crew character's description, the rescue and capture rewards and
 * the three scoop texts, verbatim from the vendored `descriptions.plist`
 * (lines 542-544, 935-1068, 2122, 2127-2135).
 *
 * The crew walker of plan 32-02 draws one alternative of a list with
 * `OO_EXPANDER_RANDOM % count`, so a list must keep the plist's length and
 * order, the empty alternative of `nom2` included, or the walker would count
 * other draws than Oolite. `[species]`, `[planet]`, `[characterName]` and `%H`
 * are runtime values, listed as variables and never followed.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  CommsStringsSchema,
  type CommsStrings,
} from "../../src/content/schemas/comms.js";
import { parseOpenStep } from "../../tools/oolite-ingest/openstep/parser.js";
import { dictToMap } from "../../tools/oolite-ingest/openstep/plist-value.js";

const SOURCE = "third_party/oolite/Config/descriptions.plist";

const comms: CommsStrings = CommsStringsSchema.parse(
  JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
);

const plist = parseOpenStep(readFileSync(SOURCE, "utf8"), SOURCE);

function valueOf(key: string): string | readonly string[] | undefined {
  return comms.entries.find((entry) => entry.key === key)?.value;
}

/** The surname tables `nom` reaches through `[name]` references. */
const NOM_TABLES = [
  "nom1",
  "nom11",
  "nom2",
  "enom2",
  "nomvowelie",
  "nomvowelar",
  "nomvowelur",
  "nomvoweliy",
] as const;

describe("the compiled crew surname tables", () => {
  it("should hold nom as Oolite's two alternatives, a digram name or a built surname", () => {
    expect(valueOf("nom")).toEqual(["%R", "[nom1]"]);
  });

  it("should hold every table nom reaches", () => {
    for (const key of NOM_TABLES) {
      expect(Array.isArray(valueOf(key)), key).toBe(true);
    }
  });

  it("should keep each reached table's length and order from the plist", () => {
    if (plist.kind !== "dict") throw new Error("not a dictionary");
    const dictionary = dictToMap(plist);
    for (const key of ["nom", ...NOM_TABLES]) {
      const authored = dictionary.get(key);
      if (authored?.kind !== "array") throw new Error(`${key} is not a list`);
      expect(valueOf(key), key).toEqual(
        authored.values.map((item) =>
          item.kind === "string" ? item.value : undefined,
        ),
      );
    }
  });

  it("should keep nom1's 36 alternatives and nom2's empty first alternative", () => {
    const nom1 = valueOf("nom1");
    const nom2 = valueOf("nom2");
    expect(Array.isArray(nom1) ? nom1.length : undefined).toBe(36);
    expect(Array.isArray(nom2) ? nom2[0] : undefined).toBe("");
    expect(Array.isArray(nom2) ? nom2.length : undefined).toBe(14);
  });
});

describe("the compiled crew description and rescue texts", () => {
  it("should hold a crew character's generic description", () => {
    expect(valueOf("character-generic-description")).toBe(
      "a [species] from [planet]",
    );
  });

  it("should hold the rescue and capture rewards verbatim, ending in a newline", () => {
    expect(valueOf("rescue-reward-for-@@-@-credits")).toBe(
      "For rescuing %@, %@, their insurance pays %@\u00a0\u20a2.\n",
    );
    expect(valueOf("capture-reward-for-@@-@-credits")).toBe(
      "For capturing %@, %@, you\u2019re paid a bounty of %@ \u20a2.\n",
    );
  });

  it("should hold both -alt reward texts as two-element lists", () => {
    expect(valueOf("rescue-reward-for-@@-@-credits-@-alt")).toEqual([
      "For rescuing %@, %@, their insurance pays %@ \u20a2. This includes a %@\u00a0\u20a2 bribe for clearing the offender status.\n",
      "Police officers are waiting for %@, %@, but after a hasty discussion and an exchange of credits they depart. Insurance pays you %@ \u20a2. (%@ \u20a2 went into the bribe.)\n",
    ]);
    expect(valueOf("capture-reward-for-@@-@-credits-@-alt")).toEqual([
      "For capturing %@, %@, you\u2019re paid a bounty of %@ \u20a2. The insurance fee of %@ goes to governmental taxes.\n",
      "Police officers escort the loudly protesting %@, %@, away. You receive a bounty chit worth %@ \u20a2 instead of an insurance payment of %@ \u20a2.\n",
    ]);
  });

  it("should hold the three scoop texts", () => {
    expect(valueOf("scoop-captured-character")).toBe(
      "You captured [characterName].",
    );
    expect(valueOf("scoop-rescued-character")).toBe(
      "You rescued [characterName].",
    );
    expect(valueOf("scoop-got-slave")).toBe("You captured a slave.");
  });

  it("should list species, planet, characterName and %H as runtime variables, never as entries", () => {
    for (const variable of ["[species]", "[planet]", "[characterName]", "%H"]) {
      expect(comms.variables, variable).toContain(variable);
    }
    const keys = comms.entries.map((entry) => entry.key);
    for (const name of ["species", "planet", "characterName"]) {
      expect(keys, name).not.toContain(name);
    }
  });
});
