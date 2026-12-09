// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An offence in front of the police (LAW-01, plan 25-11): a laser hit on a clean
 * ship is told to the police in range inside the hit, as Oolite's
 * `broadcastHitByLaserFrom:` does (`ShipEntity.m:12261-12304`, called at
 * `:11478`, before the energy test), and a police ship that sees the attacker
 * marks it with 7 (`oolite-priorityai.js:5123-5176`).
 *
 * The world is the Node twin of a Lave session (`tests/helpers/ai-world.ts`)
 * without its populated ships. The police ships fly the real police tree.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { defenseTargets } from "../../../src/sim/ai/priority/state.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import { isScanClass } from "../../../src/sim/world/populate.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";

/**
 * Two simulated seconds: a police ship spawned now has thought once, chosen its
 * handlers and can hear an offence.
 */
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;

/** Empty space on the lane from the witchpoint, far from every body and buoy. */
const HERE = vec(0, 0, -150_000);

describe("the player's shot at a clean ship in stepSim", () => {
  it("should make the player an offender in the tick of the hit, and a target of the police ship that saw it", () => {
    // Arrange
    const twin = emptyTwin();
    const trader = addTrader(twin);
    const police = addPolice(twin, vec(0, 20_000, 0));
    settle(twin);

    // Act
    const events = twin.step({ ...ZERO_INTENT, fire: true });

    // Assert
    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipHit", target: trader.id }),
    );
    expect(twin.combat.standing.legalStatus).toBe(7);
    expect(
      events.filter(({ kind }) => kind === "legalStatusChanged"),
    ).toStrictEqual([
      { kind: "legalStatusChanged", from: "clean", to: "offender" },
    ]);
    expect(defenceTargetsOf(police)).toStrictEqual([PLAYER_ID]);
  });

  it("should count a volley that kills the ship", () => {
    const twin = emptyTwin();
    const trader = addTrader(twin, { energy: 1 });
    addPolice(twin, vec(0, 20_000, 0));
    settle(twin);

    const events = twin.step({ ...ZERO_INTENT, fire: true });

    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipDestroyed", id: trader.id }),
    );
    expect(twin.combat.standing.legalStatus).toBe(7);
  });

  it.each([
    { name: "with the police out of range", police: 40_000, bounty: 0 },
    { name: "on a ship with a bounty of 1", police: 20_000, bounty: 1 },
  ])("should be no offence $name", ({ police, bounty }) => {
    const twin = emptyTwin();
    const trader = addTrader(twin, { bounty });
    addPolice(twin, vec(0, police, 0));
    settle(twin);

    const events = twin.step({ ...ZERO_INTENT, fire: true });

    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipHit", target: trader.id }),
    );
    expect(twin.combat.standing.legalStatus).toBe(0);
  });
});

// Helpers

/** The Lave twin without its populated ships, the player at rest at `HERE`, facing -Z. */
function emptyTwin(): AiWorldTwin {
  const twin = aiWorldTwin({
    arrange: (world) => {
      for (const entity of [...world.store.live]) killEntity(world, entity.id);
    },
  });
  twin.state.position = HERE;
  twin.state.orientation = identity();
  twin.state.speed = 0;
  twin.state.dockArmed = true; // clear of the dock it launched from
  return twin;
}

interface ShipFacts {
  /** From `HERE`. */
  readonly offset: Vec3;
  readonly role: string;
  readonly bounty?: number;
  readonly energy?: number;
  /** A police ship flies the police tree; any other ship is inert. */
  readonly police?: boolean;
}

/** Spawn a ship of the committed record `key`, as the populator does. */
function addShip(twin: AiWorldTwin, key: string, facts: ShipFacts): Entity {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new Error(`no record ${key} with a known scan class`);
  }
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: add(HERE, facts.offset),
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai:
        facts.police === true
          ? createPriorityAi("police", twin.state.tick)
          : null,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: 0,
      role: facts.role,
      bounty: facts.bounty ?? 0,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  if (facts.energy !== undefined) result.entity.energy = facts.energy;
  return result.entity;
}

/** An inert trader in front of the player's laser. */
function addTrader(
  twin: AiWorldTwin,
  facts: Pick<ShipFacts, "bounty" | "energy"> = {},
): Entity {
  return addShip(twin, "cobra3-trader", {
    offset: vec(0, 0, -1_500),
    role: "trader",
    ...facts,
  });
}

/** Step the twin idle until its new ships have thought (`SETTLE_TICKS`). */
function settle(twin: AiWorldTwin): void {
  for (let i = 0; i < SETTLE_TICKS; i += 1) twin.step();
}

/** A lone Viper with the police tree; its handlers work after its first think. */
function addPolice(twin: AiWorldTwin, offset: Vec3): Entity {
  return addShip(twin, "viper", { offset, role: "police", police: true });
}

/** The defence targets of `ship`, whether or not they still live. */
function defenceTargetsOf(ship: Entity): readonly EntityId[] {
  return ship.ai === null ? [] : defenseTargets(ship.ai, () => true);
}
