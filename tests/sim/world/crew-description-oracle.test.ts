// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oracle: the shared expander against Oolite's own generated text (plan 32-02,
 * review R1-5, R1-9).
 *
 * Every galaxy-0 system's description in `planetinfo.plist` is the text
 * Oolite's generator gives from the system's `random_seed`
 * (`OOGenerateSystemDescription`, `OOStringExpander.m:220-224`): the name
 * state of the seed, the key `system-description-string`, its digit keys
 * (`ExpandDigitKey`), `%H`, `%I` and `%R` names. The crew name walk and this
 * text use the same `gen_rnd_number`, the same expansion loop, array choice
 * and deferred `%R` pass (`src/sim/world/crew-character.ts`), so reproducing
 * the 256 descriptions checks the shared code with data Oolite generated.
 *
 * The test adds only what descriptions need beyond crew names: the digit key
 * (a row of `system_description`, the five-entry thresholds or
 * `(rnd * count) / 256`, `OOStringExpander.m:508-552`) and `%I` (the name and
 * `planetname-derivative-suffix` "ian", `descriptions.plist:2015-2016`, drawing
 * nothing). The `\x7F` rule of row 1 (`descriptions.plist:207`) is the shared
 * loop's (`OOStringExpander.m:300-307`).
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseOpenStep } from "../../../tools/oolite-ingest/openstep/parser.js";
import { dictToMap } from "../../../tools/oolite-ingest/openstep/plist-value.js";
import type { PlistValue } from "../../../tools/oolite-ingest/openstep/plist-value.js";
import {
  APOSTROPHE_STARTS_WORD,
  expandInContext,
  genRndNumber,
  nameStateFor,
  tableKeyResolver,
} from "../../../src/sim/world/crew-character.js";
import type {
  CrewText,
  ExpansionContext,
  LegacyRandomState,
} from "../../../src/sim/world/crew-character.js";
import type { CrewSeed } from "../../../src/sim/world/crew.js";
import { galaxy0Systems } from "../../helpers/crew-content.js";

const DESCRIPTIONS_PLIST = "third_party/oolite/Config/descriptions.plist";

/**
 * The galaxy-0 systems whose `planetinfo.plist` description is not the
 * generator's text, each with the reason read from the data.
 */
const EXPECTED_MISMATCHES: readonly {
  readonly systemIndex: number;
  readonly name: string;
  readonly reason: string;
}[] = [
  {
    systemIndex: 220,
    name: "Aleusqu",
    // The generator gives "... ravaged by vicious vicious shrews.", the text
    // Oolite 1.76 generated and planetinfo.plist first froze (Oolite commit
    // c30778b3b); Oolite's commit de017b941 "Remove instances of 'vicious
    // vicious' from planetinfo.plist" edited the duplicate out by hand.
    reason: "hand edit: a doubled 'vicious' removed from planetinfo.plist",
  },
];

describe("the shared expander against Oolite's galaxy-0 descriptions", () => {
  const tables = descriptionTables();
  const systems = galaxy0Systems();
  const generated = systems.map((system) => ({
    systemIndex: system.systemIndex,
    name: system.name,
    compiled: system.description,
    text: describeSystem(tables, system.name, system.random_seed),
  }));

  it("should reproduce at least 240 of the 256 descriptions", () => {
    // Act
    const matching = generated.filter((g) => g.text === g.compiled).length;

    // Assert
    expect(systems).toHaveLength(256);
    expect(matching).toBeGreaterThanOrEqual(240);
  });

  it("should differ exactly on the pinned systems", () => {
    // Act
    const mismatches = generated
      .filter((g) => g.text !== g.compiled)
      .map((g) => ({
        systemIndex: g.systemIndex,
        name: g.name,
        generated: g.text,
        compiled: g.compiled,
      }));

    // Assert
    expect(
      mismatches.map(({ systemIndex, name }) => ({ systemIndex, name })),
      JSON.stringify(mismatches, null, 1),
    ).toEqual(
      EXPECTED_MISMATCHES.map(({ systemIndex, name }) => ({
        systemIndex,
        name,
      })),
    );
  });
});

describe("the \\x7F rule of the shared expansion loop", () => {
  it("should delete itself and the next character of the text", () => {
    // Arrange: a row whose choice lands on "\x7F" for any draw.
    const tables: DescriptionTables = {
      entries: new Map<string, CrewText>([["k", "very [1] cold"]]),
      rows: [[], ["\u007F"]],
      digrams: "AB".repeat(32),
    };

    // Act
    const text = expandInContext(
      contextFor(tables, "Lave", { a: 1, b: 2, c: 3, d: 4 }),
      "k",
      true,
    );

    // Assert: the space after the key goes with it.
    expect(text).toBe("very cold");
  });
});

// Helpers

interface DescriptionTables {
  readonly entries: ReadonlyMap<string, CrewText>;
  readonly rows: readonly (readonly string[])[];
  readonly digrams: string;
}

/** A plist value as a string or a list of strings, or undefined. */
function crewTextOf(value: PlistValue): CrewText | undefined {
  if (value.kind === "string") return value.value;
  if (value.kind !== "array") return undefined;
  const strings = value.values.flatMap((item) =>
    item.kind === "string" ? [item.value] : [],
  );
  return strings.length === value.values.length ? strings : undefined;
}

/** The vendored descriptions.plist's texts, `system_description` and digrams. */
function descriptionTables(): DescriptionTables {
  const root = parseOpenStep(
    readFileSync(DESCRIPTIONS_PLIST, "utf8"),
    DESCRIPTIONS_PLIST,
  );
  if (root.kind !== "dict") throw new Error("descriptions.plist is not a dict");
  const map = dictToMap(root);
  const entries = new Map<string, CrewText>();
  for (const [key, value] of map) {
    const text = crewTextOf(value);
    if (text !== undefined) entries.set(key, text);
  }
  const rowsValue = map.get("system_description");
  if (rowsValue?.kind !== "array") throw new Error("no system_description");
  const rows = rowsValue.values.map((row) => {
    const text = crewTextOf(row);
    if (typeof text === "string" || text === undefined) {
      throw new Error("a system_description row is not a list of strings");
    }
    return text;
  });
  const digrams = entries.get("digrams");
  if (typeof digrams !== "string") throw new Error("no digrams");
  return { entries, rows, digrams };
}

/** Oolite's `ExpandDigitKey` choice of one row (`OOStringExpander.m:530-548`). */
function digitChoice(
  row: readonly string[],
  state: LegacyRandomState,
): string | undefined {
  const rnd = genRndNumber(state);
  let selection: number;
  if (row.length === 5) {
    if (rnd >= 0xcc) selection = 4;
    else if (rnd >= 0x99) selection = 3;
    else if (rnd >= 0x66) selection = 2;
    else if (rnd >= 0x33) selection = 1;
    else selection = 0;
  } else {
    selection = Math.floor((rnd * row.length) / 256);
  }
  return row[selection];
}

const DIGITS_ONLY = /^[0-9]+$/u;

/** The expansion context of one system's description. */
function contextFor(
  tables: DescriptionTables,
  name: string,
  state: LegacyRandomState,
): ExpansionContext {
  const named = tableKeyResolver(tables.entries);
  return {
    state,
    digrams: tables.digrams,
    apostropheStartsWord: APOSTROPHE_STARTS_WORD,
    resolveKey: (key, s) => {
      if (!DIGITS_ONLY.test(key)) return named(key, s);
      const row = tables.rows[Number(key)];
      return row === undefined ? undefined : digitChoice(row, s);
    },
    percent: (code) => {
      if (code === "H") return name;
      if (code === "I") return `${name}ian`;
      return undefined;
    },
  };
}

/** A `random_seed` string's six bytes. */
function seedOf(randomSeed: string): CrewSeed {
  const [a, b, c, d, e, f] = randomSeed.trim().split(/\s+/u).map(Number);
  if (f === undefined || [a, b, c, d, e, f].some((n) => !Number.isInteger(n))) {
    throw new Error(`bad random_seed ${randomSeed}`);
  }
  return [a ?? 0, b ?? 0, c ?? 0, d ?? 0, e ?? 0, f];
}

/** `OOGenerateSystemDescription` with the shared expander. */
function describeSystem(
  tables: DescriptionTables,
  name: string,
  randomSeed: string,
): string {
  const context = contextFor(tables, name, nameStateFor(seedOf(randomSeed)));
  return expandInContext(context, "system-description-string", true);
}
