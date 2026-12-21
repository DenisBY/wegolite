// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking report's rescue lines (D-11, plan 32-12): Oolite's texts
 * (`descriptions.plist:2127-2136`) filled with the crew's name, its short
 * description and the amounts as numbers only (`OOStringFromDeciCredits(x,
 * YES, NO)`), the templates' own ₢ signs kept. The expected lines are the
 * plist's texts written out here; `\u00A0` marks the no-break space the plist
 * has before ₢ in the first rescue text and in the bribe of the first rescue
 * alternative, every other space is an ordinary one.
 */

import { describe, expect, it } from "vitest";

import { TEST_CAPSULE_CREWS } from "../../src/sim/ai/test-spawn.js";
import type { SettlementRecord } from "../../src/sim/law/rescue.js";
import type { CrewRecord } from "../../src/sim/world/crew.js";
import { crewDescription, crewName } from "../../src/ui/crew-name.js";
import { rescueLines } from "../../src/ui/rescue-report.js";
import { committedCrewContent } from "../helpers/crew-content.js";

const CONTENT = committedCrewContent();
const CREW = TEST_CAPSULE_CREWS[0] ?? fail();
const NAME = crewName(CREW, CONTENT, "Lave");
const DESCRIPTION = crewDescription(CREW, CONTENT);

describe("rescueLines", () => {
  it("should name the crew and its insurance in Oolite's rescue text, with one currency sign", () => {
    // Act
    const lines = rescueLines(
      [{ kind: "insurance", paid: 1250, crew: CREW }],
      CONTENT,
      "Lave",
    );

    // Assert
    expect(lines).toEqual([
      `For rescuing ${NAME}, ${DESCRIPTION}, their insurance pays 125.0\u00A0₢.`,
    ]);
  });

  it("should describe the crew by its species and its origin system", () => {
    expect(DESCRIPTION).toMatch(/^an? .+ from Lave$/u);
    expect(NAME.trim()).not.toBe("");
  });

  it("should give a bounty Oolite's capture text", () => {
    expect(
      rescueLines([{ kind: "bounty", paid: 400, crew: CREW }], CONTENT, "Lave"),
    ).toEqual([
      `For capturing ${NAME}, ${DESCRIPTION}, you’re paid a bounty of 40.0 ₢.`,
    ]);
  });

  it.each([
    {
      variant: 0,
      line: `For rescuing ${NAME}, ${DESCRIPTION}, their insurance pays 498.8 ₢. This includes a 1.2\u00A0₢ bribe for clearing the offender status.`,
    },
    {
      variant: 1,
      line: `Police officers are waiting for ${NAME}, ${DESCRIPTION}, but after a hasty discussion and an exchange of credits they depart. Insurance pays you 498.8 ₢. (1.2 ₢ went into the bribe.)`,
    },
    {
      variant: 4_294_967_295,
      line: `Police officers are waiting for ${NAME}, ${DESCRIPTION}, but after a hasty discussion and an exchange of credits they depart. Insurance pays you 498.8 ₢. (1.2 ₢ went into the bribe.)`,
    },
  ])(
    "should fill rescue alternative $variant with the payment and the bribe",
    ({ variant, line }) => {
      const record: SettlementRecord = {
        kind: "insurance",
        paid: 4988,
        other: 12,
        variant,
        crew: CREW,
      };

      expect(rescueLines([record], CONTENT, "Lave")).toEqual([line]);
    },
  );

  it.each([
    {
      variant: 0,
      line: `For capturing ${NAME}, ${DESCRIPTION}, you’re paid a bounty of 1.2 ₢. The insurance fee of 500.0 goes to governmental taxes.`,
    },
    {
      variant: 3,
      line: `Police officers escort the loudly protesting ${NAME}, ${DESCRIPTION}, away. You receive a bounty chit worth 1.2 ₢ instead of an insurance payment of 500.0 ₢.`,
    },
  ])(
    "should fill capture alternative $variant with the bounty and the forgone insurance",
    ({ variant, line }) => {
      const record: SettlementRecord = {
        kind: "bounty",
        paid: 12,
        other: 5000,
        variant,
        crew: CREW,
      };

      expect(rescueLines([record], CONTENT, "Lave")).toEqual([line]);
    },
  );

  it("should give a slave no line", () => {
    expect(
      rescueLines([{ kind: "slave", paid: 0, crew: CREW }], CONTENT, "Lave"),
    ).toEqual([]);
  });

  it("should give one line per paid record, in order", () => {
    const lines = rescueLines(
      [
        { kind: "bounty", paid: 400, crew: CREW },
        { kind: "slave", paid: 0, crew: CREW },
        { kind: "insurance", paid: 1250, crew: CREW },
      ],
      CONTENT,
      "Lave",
    );

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^For capturing /u);
    expect(lines[1]).toMatch(/^For rescuing /u);
  });

  it("should group the digits of 10 000 credits", () => {
    expect(
      rescueLines(
        [{ kind: "insurance", paid: 100_000, crew: CREW }],
        CONTENT,
        "Lave",
      ),
    ).toEqual([
      `For rescuing ${NAME}, ${DESCRIPTION}, their insurance pays 10\u00A0000.0\u00A0₢.`,
    ]);
  });

  it("should keep an apostrophe in a name as it is", () => {
    const crew = crewWithApostrophe();
    const name = crewName(crew, CONTENT, "Lave");

    const [line] = rescueLines(
      [{ kind: "insurance", paid: 1250, crew }],
      CONTENT,
      "Lave",
    );

    expect(name).toContain("\u2019");
    expect(line).toContain(`For rescuing ${name}, `);
  });

  it("should never leave a placeholder or a trailing newline", () => {
    const records: SettlementRecord[] = [0, 1].flatMap((variant) => [
      { kind: "insurance", paid: 4988, other: 12, variant, crew: CREW },
      { kind: "bounty", paid: 12, other: 5000, variant, crew: CREW },
    ]);
    records.push(
      { kind: "insurance", paid: 1250, crew: CREW },
      { kind: "bounty", paid: 400, crew: CREW },
    );

    for (const line of rescueLines(records, CONTENT, "Lave")) {
      expect(line).not.toContain("%@");
      expect(line).not.toMatch(/\n/u);
    }
  });
});

// Helpers

function fail(): never {
  throw new Error("no test crew");
}

function crewWithApostrophe(): CrewRecord {
  for (let i = 0; i < 4096; i += 1) {
    const crew: CrewRecord = {
      seed: [
        i & 0xff,
        (i * 37) & 0xff,
        (i * 91 + 13) & 0xff,
        (i * 53 + 7) & 0xff,
        i >> 8,
        (i * 17 + 3) & 0xff,
      ],
      originSystem: 7,
      legalStatus: 0,
      insuranceCredits: 125,
    };
    if (crewName(crew, CONTENT, "Lave").includes("\u2019")) return crew;
  }
  throw new Error("no seed in the run gives a name with an apostrophe");
}
