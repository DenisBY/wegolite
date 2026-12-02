// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-test of the injector behaviour-site fixture (Phase 23, plan 23-09,
 * CBT-20, D-19: the fixture is committed before any behaviour edit).
 *
 * The committed `fixtures/sites.json` parses with the strict contract
 * (`./schema.ts`), it is the derivation (`./derive.ts`) byte for byte, every
 * site has cases with and without injectors, and hand anchors computed from
 * the cited `ShipEntity.m` lines sit beside the derivation so a slip in the
 * transliteration cannot hide behind the fixture it produced.
 *
 * Regenerating: `docker compose run --rm -e WEGOLITE_WRITE_INJECTOR_FIXTURES=1
 * test npx vitest run tests/oracles/npc/injector` writes the derivation to the
 * file first; review the diff before committing it.
 *
 * Nothing here reads Wegolite code.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { deriveSitesFixture, serializeSitesFixture } from "./derive.js";
import { SitesFixture, type SiteCase } from "./schema.js";

const FIXTURE_FILE = fileURLToPath(
  new URL("./fixtures/sites.json", import.meta.url),
);

if (process.env["WEGOLITE_WRITE_INJECTOR_FIXTURES"] === "1") {
  writeFileSync(FIXTURE_FILE, serializeSitesFixture(deriveSitesFixture()));
}

const bytes = readFileSync(FIXTURE_FILE, "utf8");
const fixture = SitesFixture.parse(JSON.parse(bytes));

/** The grid ship's `maxFlightSpeed` and Oolite's default injector factor. */
const MAX = 350;
const FACTOR = 7;

describe("sites.json", () => {
  it("should be the derivation byte for byte", () => {
    expect(bytes).toBe(serializeSitesFixture(deriveSitesFixture()));
  });

  it("should give every case a unique id", () => {
    const ids = fixture.cases.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("should give every site a case with injectors and one without", () => {
    const sites = new Set(fixture.cases.map((entry) => entry.input.site));
    for (const site of sites) {
      const ofSite = fixture.cases.filter((entry) => entry.input.site === site);
      expect(
        ofSite.some((entry) => canBurn(entry)),
        site,
      ).toBe(true);
      expect(
        ofSite.some((entry) => !entry.input.hasFuelInjection),
        site,
      ).toBe(true);
    }
  });

  it("should never ask for more than maxFlightSpeed x 7", () => {
    for (const entry of fixture.cases) {
      expect(entry.expected.desiredSpeed, entry.id).toBeLessThanOrEqual(
        entry.input.maxFlightSpeed * FACTOR,
      );
    }
  });

  it("should give the injector speed only to a ship that can burn", () => {
    for (const entry of fixture.cases) {
      if (entry.injectorSpeed) expect(canBurn(entry), entry.id).toBe(true);
    }
  });
});

describe("hand anchors: behaviour_flee_target: (ShipEntity.m:4840-4858)", () => {
  it("should flee at maxFlightSpeed x 7 with injectors and fuel (4849-4850, 4857)", () => {
    expect(byId("site-flee-fuel70-running").expected.desiredSpeed).toBe(
      MAX * FACTOR,
    );
    expect(byId("site-flee-fuel1-running").expected.desiredSpeed).toBe(
      MAX * FACTOR,
    );
  });

  it("should flee at maxFlightSpeed without injectors or without fuel (4844, MIN_FUEL 0)", () => {
    expect(byId("site-flee-plain-running").expected.desiredSpeed).toBe(MAX);
    expect(byId("site-flee-dry-running").expected.desiredSpeed).toBe(MAX);
  });

  it("should leave the desired speed alone once safe (4854-4855)", () => {
    expect(byId("site-flee-fuel70-safe").expected.desiredSpeed).toBe(100);
  });
});

describe("hand anchors: behaviour_attack_fly_from_target: (ShipEntity.m:4733-4773)", () => {
  it("should burst to maxFlightSpeed x 7 against a target faster than half of it (4752, 4765-4769)", () => {
    // 2450 > 350 but not above 2 x 2000
    expect(
      byId("site-flyFrom-fuel70-burst-fasttarget").expected.desiredSpeed,
    ).toBe(MAX * FACTOR);
  });

  it("should not overuse the injectors against a slow target (4767-4768)", () => {
    // 2450 > 2 x 300
    expect(
      byId("site-flyFrom-fuel70-burst-slowtarget").expected.desiredSpeed,
    ).toBe(MAX);
  });

  it("should burst to maxFlightSpeed only without injectors (4752)", () => {
    expect(
      byId("site-flyFrom-plain-burst-fasttarget").expected.desiredSpeed,
    ).toBe(MAX);
  });

  it("should hold the doubled flight speed against twice the target's (4759, 4765-4769)", () => {
    // 2 x 300 = 600: above 2 x 200, not above 2 x 400
    expect(
      byId("site-flyFrom-plain-double-slowtarget").expected.desiredSpeed,
    ).toBe(MAX);
    expect(
      byId("site-flyFrom-plain-double-fasttarget").expected.desiredSpeed,
    ).toBe(600);
  });

  it("should raise a desired speed below half of maxFlightSpeed to it (4770-4771)", () => {
    expect(byId("site-flyFrom-fuel70-calm-low").expected.desiredSpeed).toBe(
      MAX,
    );
  });
});

describe("hand anchors: the attack sites", () => {
  it("should break off at the injector speed unless it is over 3x the target's (3898-3907)", () => {
    // 2450 > 3 x 300; 2450 <= 3 x 1000
    expect(byId("site-breakOff-fuel70-slowtarget").expected.desiredSpeed).toBe(
      MAX,
    );
    expect(byId("site-breakOff-fuel70-fasttarget").expected.desiredSpeed).toBe(
      MAX * FACTOR,
    );
  });

  it("should slow a tired dogfighter to half speed only when it cannot burn (3916-3919)", () => {
    expect(
      byId("site-breakOff-plain-dogfighter-tired").expected.desiredSpeed,
    ).toBe(MAX / 2);
    expect(
      byId("site-breakOff-fuel70-dogfighter-tired").expected.desiredSpeed,
    ).toBe(MAX * FACTOR);
  });

  it("should evade at the injector speed only from a target faster than it (4002-4008)", () => {
    expect(byId("site-evasive-fuel70-fasttarget").expected.desiredSpeed).toBe(
      MAX * FACTOR,
    );
    expect(byId("site-evasive-fuel70-slowtarget").expected.desiredSpeed).toBe(
      MAX,
    );
  });

  it("should close a sniper on a target that outranges it at the injector speed (4418-4423)", () => {
    expect(byId("site-sniper-fuel70-far-outranged").expected.desiredSpeed).toBe(
      MAX * FACTOR,
    );
    expect(byId("site-sniper-fuel70-far-even").expected.desiredSpeed).toBe(MAX);
    expect(byId("site-sniper-fuel70-slow").expected.desiredSpeed).toBe(
      MAX / 10,
    );
  });

  it("should approach the six at the injector speed from beyond the weapon range (4486-4490, 4517)", () => {
    // closeQuickly: slow_down_range is 0.5 x 12500, so 14 km is "far"
    expect(
      byId("site-flyToTargetSix-fuel70-closequickly").expected.desiredSpeed,
    ).toBe(MAX * FACTOR);
    expect(
      byId("site-flyToTargetSix-plain-closequickly").expected.desiredSpeed,
    ).toBe(MAX);
  });

  it("should back off inside the 21x range while already burning (4485, 4491, 4515)", () => {
    // back_off_range = 12500 x 0.5 x 21; fmax(0.9 x 200, 0.8 x 350)
    expect(
      byId("site-flyToTargetSix-fuel70-burning").expected.desiredSpeed,
    ).toBe(280);
  });

  it("should approach with fmax(maxFlightSpeed, fmin(3 x target, available)) (4682)", () => {
    expect(
      byId("site-flyToTarget-fuel70-approach-fasttarget").expected.desiredSpeed,
    ).toBe(1200);
    expect(
      byId("site-flyToTarget-fuel70-approach-veryfast").expected.desiredSpeed,
    ).toBe(MAX * FACTOR);
    expect(
      byId("site-flyToTarget-plain-approach-veryfast").expected.desiredSpeed,
    ).toBe(MAX);
  });

  it("should close quickly on a target that outranges it (4647-4650, 4680)", () => {
    expect(
      byId("site-flyToTarget-fuel70-outranged").expected.desiredSpeed,
    ).toBe(MAX * FACTOR);
  });

  it("should never give intercept more than maxFlightSpeed (3821-3826)", () => {
    expect(byId("site-intercept-fuel70-chase").expected).toEqual({
      kind: "atMost",
      desiredSpeed: MAX,
    });
  });
});

// Helpers

function byId(id: string): SiteCase {
  const found = fixture.cases.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`no fixture ${id}`);
  return found;
}

/** `[self hasFuelInjection] && (fuel > MIN_FUEL)`, MIN_FUEL 0 (`ShipEntity.h:104`). */
function canBurn(entry: SiteCase): boolean {
  return entry.input.hasFuelInjection && entry.input.fuel > 0;
}
