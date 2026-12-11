// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's pirates, launched from the main planet (Phase 26, plan
 * 26-10, WORLD-19 criterion 1).
 *
 * The rules are Oolite's: `_repositionForLaunch` puts each ship 250 m above
 * the surface, nose out, at its top speed (`oolite-populator.js:2416-2452`),
 * and a pirate launched there gets its bounty alone
 * (`_addIndependentPirate`, `:1696-1734`).
 */

import { describe, expect, it } from "vitest";

import {
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { CARGO_KINDS } from "../../../../src/sim/world/entity.js";
import { planForGate } from "../../../../src/sim/world/population/repop-plans.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  committedAiTrafficContent,
} from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import {
  factsForcing,
  fireOnce,
  forced,
  stepToFire,
} from "../../../helpers/repop-fire.js";
import type { Forced } from "../../../helpers/repop-fire.js";

const { layout } = laveFixture();
const { flight } = committedAiTrafficContent();

const SEED = 0x1234abcd;

const INDEPENDENTS: Forced = { outgoing: ["pirateIndependents"] };
const INDEPENDENT_GATE = 18;

describe("repopulate's independent pirates", () => {
  it("should launch from the planet, nose out and drifting out at top speed", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    const gates = fireOnce(world, factsForcing(INDEPENDENTS));

    // Assert
    expect(gates).toEqual([{ gate: INDEPENDENT_GATE, outcome: "created" }]);
    const pirates = shipsOf(world);
    expect(pirates.length).toBeGreaterThan(0);
    for (const pirate of pirates) {
      expect(pirate.role).toBe("pirate");
      expectLaunched(pirate);
    }
  });

  it("should get a bounty by the group's size, and nothing else the script gives a pirate in space", () => {
    // Arrange
    const world = createWorld(SEED);
    const facts = factsForcing(INDEPENDENTS);

    // Act
    fireOnce(world, facts);

    // Assert: 20 + government + size + floor(r * 8), and the hull's own kit.
    const pirates = shipsOf(world);
    expect(pirates.length).toBeGreaterThan(0);
    const least = 20 + facts.system.government + pirates.length;
    for (const pirate of pirates) {
      expect(pirate.bounty).toBeGreaterThanOrEqual(least);
      expect(pirate.bounty).toBeLessThanOrEqual(least + 7);
      expect(pirate.weaponTypes).toEqual({
        fore: null,
        aft: null,
        port: null,
        starboard: null,
      });
      expect(pirate.cargo).toBe(0);
      expect(CARGO_KINDS[pirate.cargoKind]).toBe("unset");
    }
  });

  it("should keep the skill it is born with", () => {
    // Arrange: a pirate in space of an anarchy gets a skill bias of 4.
    const facts = factsForcing(INDEPENDENTS);
    const anarchy = { ...facts, system: { ...facts.system, government: 0 } };

    // Act: enough pirates that a raised skill shows in its mean.
    const pirates = Array.from(
      { length: 100 },
      (_, roll) =>
        planForGate(anarchy, SEED, roll + 1, INDEPENDENT_GATE)?.ships ?? [],
    ).flat();

    // Assert: `randf() * 10 - 5`, uniform over -5 to 5.
    expect(pirates.length).toBeGreaterThan(100);
    const mean =
      pirates.reduce((sum, { accuracy }) => sum + accuracy, 0) / pirates.length;
    expect(Math.abs(mean)).toBeLessThan(0.75);
    expect(
      Math.max(...pirates.map(({ accuracy }) => accuracy)),
    ).toBeLessThanOrEqual(5);
  });

  it("should think on the tick it launches", () => {
    // Arrange
    const twin = aiWorldTwin({
      repop: true,
      repopRates: (rates) => forced(rates, INDEPENDENTS),
    });

    // Act
    const fire = stepToFire(twin);

    // Assert: a think that was due on the spawn tick and did not run is
    // still due.
    expect(fire.gates).toEqual([
      { gate: INDEPENDENT_GATE, outcome: "created" },
    ]);
    const pirates = fire.newShips.filter(({ role }) => role === "pirate");
    expect(pirates.length).toBeGreaterThan(0);
    for (const pirate of pirates) {
      expect(pirate.spawnTick).toBe(fire.tick);
      expect(pirate.ai?.nextThinkTick).toBeGreaterThan(fire.tick);
      // One tick of drift after the launch: under 4 m.
      expect(surfaceHeight(pirate.position)).toBeGreaterThan(250 - 1);
      expect(surfaceHeight(pirate.position)).toBeLessThan(250 + 4);
    }
  });
});

// Helpers

function shipsOf(world: World): readonly Entity[] {
  return world.store.live.filter(({ kind }) => kind === "ship");
}

/** The height of `position` over the main planet's surface, in metres. */
function surfaceHeight(position: Vec3): number {
  return length(sub(position, layout.planet.position)) - layout.planet.radius;
}

/** The top speed of the hull `specKey`, from the compiled records. */
function topSpeedOf(specKey: string): number {
  const stats = flight.find((row) => row.specKey === specKey);
  if (stats === undefined) throw new Error(`no flight record for ${specKey}`);
  return stats.maxFlightSpeed;
}

/** That `ship` is 250 m up, nose out, at rest but for its drift out. */
function expectLaunched(ship: Entity): void {
  expect(surfaceHeight(ship.position)).toBeCloseTo(250, 6);
  const out = normalizeVec(sub(ship.position, layout.planet.position));
  const nose = rotate(ship.orientation, vec(0, 0, -1));
  expect(length(sub(nose, out))).toBeLessThan(1e-3);
  const drift = scale(nose, topSpeedOf(ship.specKey));
  expect(length(sub(ship.velocity, drift))).toBeLessThan(1e-6);
  expect(ship.speed).toBe(0);
}
