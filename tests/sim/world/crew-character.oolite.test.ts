// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oracle: Oolite's own crew characters against the port (plan 32-02, review
 * R1-6, R1-8, R2-16, A5).
 *
 * `tests/fixtures/oolite-reference/crew-characters.json` holds 394 characters
 * Oolite 1.93.1-255 built in the reference container
 * (`tools/oolite-reference/README.md`, "Crew character measurement (Phase
 * 32)"): `ship.setCrew({ origin, random_seed })` with no role runs
 * `basicSetUp` alone (`OOCharacter.m:149-216`), and `ship.crew[0]` gives the
 * name, description, species, legal status and insurance. Every record is
 * replayed through the port with the fixture's current system as `%H`.
 *
 * Three things C or GNUstep leave open are settled here, each by witness
 * records that tell its two candidates apart: the order of the two name parts
 * (`NAME_ORDER`), the `+` operand order of a criminal's legal status
 * (`CRIMINAL_OPERAND_ORDER`) and whether `capitalizedString` starts a word
 * after the apostrophe of the `A’` digram (`APOSTROPHE_STARTS_WORD`). The
 * witness counts are computed with the port's two candidate variants and
 * pinned, so a regenerated fixture shows what it still proves.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  basicSetUp,
  CREW_RULES,
  crewNameWalk,
  crewSpecies,
  isHumanSpecies,
} from "../../../src/sim/world/crew-character.js";
import type {
  CharacterRules,
  CharacterValues,
} from "../../../src/sim/world/crew-character.js";
import { crewDescription, crewName } from "../../../src/ui/crew-name.js";
import { committedCrewContent } from "../../helpers/crew-content.js";

const byte = z.number().int().min(0).max(255);

const FixtureSchema = z.strictObject({
  source: z.strictObject({
    oolite: z.literal("1.93.1-255"),
    appimageSha256: z.string().regex(/^[0-9a-f]{64}$/u),
    wrapperGitSha: z.string().min(7),
    wrapperToolTree: z.string(),
    measured: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
    probe: z.string(),
    route: z.string(),
    currentSystem: z.string(),
    note: z.string(),
  }),
  records: z.array(
    z.strictObject({
      kind: z.string(),
      origin: byte,
      seed: z.tuple([byte, byte, byte, byte, byte, byte]),
      name: z.string(),
      description: z.string(),
      species: z.string(),
      legalStatus: z.number().int().min(0),
      insuranceCredits: z.number().int().min(0),
      homeSystem: byte,
    }),
  ),
});

const fixture = FixtureSchema.parse(
  JSON.parse(
    readFileSync(
      "tests/fixtures/oolite-reference/crew-characters.json",
      "utf8",
    ),
  ),
);
const content = committedCrewContent();
const shownIn = fixture.source.currentSystem;
type MeasuredCharacter = (typeof fixture.records)[number];

const isHuman = (r: MeasuredCharacter): boolean =>
  isHumanSpecies(crewSpecies(r.seed, r.origin, content));
const humans = fixture.records.filter(isHuman);

describe("the crew oracle's fixture", () => {
  it("should hold enough characters that the result is not vacuous", () => {
    // Assert: at least 300 human (20 per government) and 40 non-human.
    expect(humans.length).toBeGreaterThanOrEqual(300);
    expect(fixture.records.length - humans.length).toBeGreaterThanOrEqual(40);
    for (let government = 0; government < 8; government += 1) {
      const count = humans.filter(
        (r) => content.systems[r.origin]?.government === government,
      ).length;
      expect(count, `government ${String(government)}`).toBeGreaterThanOrEqual(
        20,
      );
    }
  });
});

describe("basicSetUp and walkCrewName against Oolite", () => {
  it.each(fixture.records.map((r, i) => [i, r] as const))(
    "should reproduce measured character %i",
    (_index, r) => {
      // Arrange
      const crew = {
        seed: r.seed,
        originSystem: r.origin,
        legalStatus: r.legalStatus,
        insuranceCredits: r.insuranceCredits,
      };

      // Act
      const values = basicSetUp(r.seed, r.origin, content);

      // Assert
      expect(crewName(crew, content, shownIn)).toBe(r.name);
      expect(crewDescription(crew, content)).toBe(r.description);
      expect(crewSpecies(r.seed, r.origin, content)).toBe(r.species);
      expect(values).toEqual({
        legalStatus: r.legalStatus,
        insuranceCredits: r.insuranceCredits,
      });
      expect(r.homeSystem).toBe(r.origin);
    },
  );
});

describe("the orders the measurement settles", () => {
  it("should reproduce every human record with the port's name order only", () => {
    // Act
    const port = matching(humans, CREW_RULES);
    const other = matching(
      humans,
      withRules({
        nameOrder:
          CREW_RULES.nameOrder === "first-name-first"
            ? "surname-first"
            : "first-name-first",
      }),
    );

    // Assert: first name first reproduces all 344, surname first none.
    expect(CREW_RULES.nameOrder).toBe("first-name-first");
    expect([port, other]).toEqual([humans.length, 0]);
    expect(humans).toHaveLength(344);
  });

  it("should hold witnesses for each of the three settled orders", () => {
    // Act: human records whose two candidates give different results.
    const nameOrder = humans.filter(
      (r) =>
        !sameValues(
          basicSetUp(
            r.seed,
            r.origin,
            content,
            withRules({ nameOrder: "first-name-first" }),
          ),
          basicSetUp(
            r.seed,
            r.origin,
            content,
            withRules({ nameOrder: "surname-first" }),
          ),
        ),
    ).length;
    const plusOrder = humans.filter(
      (r) =>
        r.legalStatus > 0 &&
        basicSetUp(
          r.seed,
          r.origin,
          content,
          withRules({ criminalOperands: "left-to-right" }),
        ).legalStatus !==
          basicSetUp(
            r.seed,
            r.origin,
            content,
            withRules({ criminalOperands: "right-to-left" }),
          ).legalStatus,
    ).length;
    const capitalisation = humans.filter(
      (r) =>
        crewNameWalk(
          r.seed,
          r.origin,
          content,
          shownIn,
          withRules({ apostropheStartsWord: false }),
        ).name !==
        crewNameWalk(
          r.seed,
          r.origin,
          content,
          shownIn,
          withRules({ apostropheStartsWord: true }),
        ).name,
    ).length;

    // Assert: each class has at least 5 witnesses, so each order is measured.
    expect({ nameOrder, plusOrder, capitalisation }).toEqual({
      nameOrder: 157,
      plusOrder: 55,
      capitalisation: 39,
    });
    expect(CREW_RULES.criminalOperands).toBe("left-to-right");
    expect(CREW_RULES.apostropheStartsWord).toBe(false);
  });
});

// Helpers

function withRules(rules: Partial<CharacterRules>): CharacterRules {
  return { ...CREW_RULES, ...rules };
}

function sameValues(a: CharacterValues, b: CharacterValues): boolean {
  return (
    a.legalStatus === b.legalStatus && a.insuranceCredits === b.insuranceCredits
  );
}

/** How many records `rules` reproduce in name, legal status and insurance. */
function matching(
  records: readonly MeasuredCharacter[],
  rules: CharacterRules,
): number {
  return records.filter(
    (r) =>
      crewNameWalk(r.seed, r.origin, content, shownIn, rules).name === r.name &&
      sameValues(basicSetUp(r.seed, r.origin, content, rules), r),
  ).length;
}
