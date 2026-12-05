// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The collisions-on acceptance variant (Phase 23.1 D-26) beside the frozen
 * run: the two runs pick up only their own file, the variant measures by the
 * frozen threshold values, the variant's stepper runs the collision stage, and
 * a destroyed flyer is a breach of the variant, never a thrown error.
 */

import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { hashWorld } from "../../src/sim/world/serialize.js";
import frozenConfig from "../../vitest.acceptance.config.js";
import variantConfig from "../../vitest.acceptance-collisions.config.js";
import {
  createCollisionsStepper,
  flyerDeathBreaches,
} from "./collisions-run.js";
import { createSeedStepper, setUpSeed } from "./detectors.js";
import type { SeedSetup } from "./detectors.js";
import * as frozen from "./thresholds.js";
import * as variant from "./thresholds-collisions.js";

const ACCEPTANCE_DIR = dirname(fileURLToPath(import.meta.url));

function filesEndingIn(suffix: string): string[] {
  return readdirSync(ACCEPTANCE_DIR)
    .filter((name) => name.endsWith(suffix))
    .sort();
}

function flyerId(setup: SeedSetup, index: number): number {
  const flyer = setup.flyers[index];
  if (flyer === undefined) throw new Error(`no flyer ${String(index)}`);
  return flyer.id;
}

describe("the variant and the frozen run stay apart", () => {
  it("the frozen config still includes only the *.acceptance.ts files", () => {
    expect(frozenConfig.test?.include).toEqual([
      "tests/acceptance/**/*.acceptance.ts",
    ]);
    expect(filesEndingIn(".acceptance.ts")).toEqual([
      "npc-flight.acceptance.ts",
    ]);
  });

  it("the variant config includes only the *.variant.ts files", () => {
    expect(variantConfig.test?.include).toEqual([
      "tests/acceptance/**/*.variant.ts",
    ]);
    expect(filesEndingIn(".variant.ts")).toEqual([
      "npc-flight-collisions.variant.ts",
    ]);
    expect("npc-flight-collisions.variant.ts".endsWith(".acceptance.ts")).toBe(
      false,
    );
  });
});

describe("the variant's thresholds", () => {
  it("re-export every frozen threshold value unchanged", () => {
    const frozenNames = Object.keys(frozen);
    expect(frozenNames.length).toBeGreaterThan(0);
    const variantValues: Record<string, unknown> = { ...variant };
    for (const name of frozenNames) {
      expect(variantValues[name], name).toBe(
        (frozen as Record<string, unknown>)[name],
      );
    }
    expect(Object.keys(variant).sort()).toEqual(
      [
        ...frozenNames,
        "ACCEPTED_COLLISION_CROSSINGS",
        "MAX_FLYER_DEATHS",
      ].sort(),
    );
  });

  it("allow no flyer death and accept no crossing", () => {
    expect(variant.MAX_FLYER_DEATHS).toBe(0);
    expect(variant.ACCEPTED_COLLISION_CROSSINGS).toEqual([]);
  });
});

describe("the variant's stepper", () => {
  it("samples every flyer while all of them live", () => {
    const setup = setUpSeed(1, { withAi: true });
    const next = createCollisionsStepper(setup)();
    expect(next.kind).toBe("sample");
    if (next.kind === "sample") {
      expect(next.sample.ships).toHaveLength(setup.flyers.length);
    }
  });

  it("reports a destroyed flyer as a breach at its tick, not as a throw", () => {
    const setup = setUpSeed(1, { withAi: true });
    const step = createCollisionsStepper(setup);
    expect(step().kind).toBe("sample");
    const victim = flyerId(setup, 3);
    setup.world.store.kill(victim);
    const next = step();
    expect(next).toEqual({
      kind: "deaths",
      deaths: [{ flyerId: victim, tick: 1 }],
    });
    if (next.kind !== "deaths") return;
    const breaches = flyerDeathBreaches(next.deaths);
    expect(breaches).toHaveLength(1);
    expect(breaches[0]).toContain(
      `flyer ${String(victim)} destroyed at tick 1`,
    );
  });

  it("has no breach line for a seed without deaths", () => {
    expect(flyerDeathBreaches([])).toEqual([]);
  });

  it("runs the collision stage the frozen stepper leaves off", () => {
    // Without contact the two steppers step the same world identically.
    const apartOff = setUpSeed(1, { withAi: true });
    const apartOn = setUpSeed(1, { withAi: true });
    createSeedStepper(apartOff)();
    createCollisionsStepper(apartOn)();
    expect(hashWorld(apartOn.player, apartOn.world)).toBe(
      hashWorld(apartOff.player, apartOff.world),
    );

    // Two hulls laid over each other: only the variant resolves the contact.
    const overlap = (setup: SeedSetup): void => {
      const a = setup.world.store.get(flyerId(setup, 0));
      const b = setup.world.store.get(flyerId(setup, 1));
      if (a === undefined || b === undefined) throw new Error("no flyers");
      b.position = { ...a.position };
    };
    const touchingOff = setUpSeed(1, { withAi: true });
    const touchingOn = setUpSeed(1, { withAi: true });
    overlap(touchingOff);
    overlap(touchingOn);
    createSeedStepper(touchingOff)();
    createCollisionsStepper(touchingOn)();
    expect(hashWorld(touchingOn.player, touchingOn.world)).not.toBe(
      hashWorld(touchingOff.player, touchingOff.world),
    );
  });
});
