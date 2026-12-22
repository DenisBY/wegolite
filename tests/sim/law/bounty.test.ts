// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The arithmetic of a kill's reward (LAW-04, LAW-08): Oolite's
 * `collectBountyFor:` (`PlayerEntity.m:6062-6094`), and the two facts of the
 * content it rests on.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { DEBRIS_BOUNTY, killReward } from "../../../src/sim/law/bounty.js";
import { SCAN_CLASSES } from "../../../src/sim/world/ids.js";
import { MAX_BOUNTY } from "../../../src/sim/world/limits.js";
import { parseOpenStep } from "../../../tools/oolite-ingest/openstep/parser.js";
import { dictToMap } from "../../../tools/oolite-ingest/openstep/plist-value.js";

describe("killReward", () => {
  it.each([
    { scanClass: "CLASS_NEUTRAL", bounty: 50, decicredits: 500, counted: true },
    { scanClass: "CLASS_NEUTRAL", bounty: 0, decicredits: 0, counted: true },
    { scanClass: "CLASS_POLICE", bounty: 0, decicredits: 0, counted: true },
    { scanClass: "CLASS_CARGO", bounty: 1, decicredits: 1, counted: false },
    { scanClass: "CLASS_ROCK", bounty: 25, decicredits: 25, counted: false },
    { scanClass: "CLASS_BUOY", bounty: 0, decicredits: 0, counted: false },
  ] as const)(
    "should pay $decicredits decicredits for a $scanClass worth $bounty credits",
    ({ scanClass, bounty, decicredits, counted }) => {
      expect(killReward({ scanClass, bounty })).toEqual({
        decicredits,
        counted,
      });
    },
  );

  it.each([
    { victim: "a hulk", hulk: true, decicredits: 300, counted: true },
    {
      victim: "a capsule or a pod",
      hulk: false,
      decicredits: 30,
      counted: false,
    },
  ] as const)(
    "should pay $decicredits decicredits for $victim of CLASS_CARGO worth 30 credits (D-03)",
    ({ hulk, decicredits, counted }) => {
      const victim = hulk
        ? { scanClass: "CLASS_CARGO" as const, bounty: 30, hulk }
        : { scanClass: "CLASS_CARGO" as const, bounty: 30 };

      expect(killReward(victim)).toEqual({ decicredits, counted });
    },
  );

  it("should always pay a whole amount of 0 or more, and 0 only for no bounty", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SCAN_CLASSES),
        fc.nat(MAX_BOUNTY),
        (scanClass, bounty) => {
          const { decicredits } = killReward({ scanClass, bounty });

          expect(Number.isSafeInteger(decicredits)).toBe(true);
          expect(decicredits).toBeGreaterThanOrEqual(0);
          expect(decicredits === 0).toBe(bounty === 0);
        },
      ),
    );
  });
});

describe("the content the reward rests on", () => {
  it("should have countsAsKill true for every compiled NPC ship, because killReward does not read it", () => {
    const ships = z
      .array(z.object({ key: z.string(), countsAsKill: z.boolean() }))
      .parse(
        JSON.parse(
          readFileSync("src/content/generated/ships-npc.json", "utf8"),
        ),
      );

    expect(ships.length).toBeGreaterThan(0);
    expect(ships.filter(({ countsAsKill }) => !countsAsKill)).toEqual([]);
  });

  it.each(["oolite_template_barrel", "oolite_template_alloy"])(
    "should have DEBRIS_BOUNTY as the bounty of %s",
    (key) => {
      const path = "third_party/oolite/Config/shipdata.plist";
      const ships = parseOpenStep(readFileSync(path, "utf8"), path);
      if (ships.kind !== "dict") throw new Error("not a dictionary");
      const ship = dictToMap(ships).get(key);
      if (ship?.kind !== "dict") throw new Error(`no ${key}`);

      expect(dictToMap(ship).get("bounty")).toMatchObject({
        value: DEBRIS_BOUNTY,
      });
    },
  );
});
