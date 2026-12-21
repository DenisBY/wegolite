// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The hulk and the escape capsule in the AI's view (plan 32-10, AI-10).
 *
 * - `BodyView.hulk` marks an abandoned hulk, and `isDerelict` reads it as it
 *   reads a wreck: Oolite's `isDerelict` is `isHulk` (`OOJSShip.m:994`).
 * - `EQ_ESCAPE_POD` answers whether a ship still carries its pod: the fitting
 *   roll passed, none launched, not a hulk (`hasEscapePod`,
 *   `ShipEntity.m:3613-3616`; `npcHasEscapePod`).
 * - The police capsule scan is Oolite's predicate
 *   (`oolite-priorityai.js:2177-2186`): false without a scoop, else a capsule
 *   on the scanner, in space (a capsule in tow counts: `isInSpace` includes
 *   `STATUS_BEING_SCOOPED`, `Entity.m:1033-1048`), of `CLASS_CARGO` and slower
 *   than the scanning ship's top speed.
 *
 * Every case runs on a real world through the real view, with the hulk staged
 * as `abandonShip` leaves it (a hulk of `CLASS_CARGO`, no AI, one pod
 * launched).
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { conditionScannerContainsEscapePods } from "../../../src/sim/ai/priority/conditions-law.js";
import { isDerelict } from "../../../src/sim/ai/priority/helpers.js";
import {
  writeConstructorState,
  writeSlot,
} from "../../../src/sim/ai/priority/state.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import { scoopIn } from "../../../src/sim/combat/scoop.js";
import { DEFAULT_MAX_FLIGHT_SPEED } from "../../../src/sim/npc/constants.js";
import type { AiShipKind } from "../../../src/sim/npc/stats.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** Far from every body of Lave. */
const HERE = vec(0, 0, -150_000);

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const CAPSULE: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

/** A kind's facts with nothing fitted. */
const BARE: Omit<AiShipKind, "specKey"> = {
  maxCargo: 0,
  hasScoop: 0,
  hyperspaceMotor: true,
  weaponFacings: 1,
  turretCount: 0,
  missileCapacity: 0,
  weapons: {
    fore: "EQ_WEAPON_PULSE_LASER",
    aft: "EQ_WEAPON_NONE",
    port: "EQ_WEAPON_NONE",
    starboard: "EQ_WEAPON_NONE",
  },
};

/**
 * The kinds of these scenes: the stock police hull (no scoops, no hold), a
 * test police hull that can scoop, a hull that always carries a pod and one
 * that never does.
 */
const KINDS: readonly AiShipKind[] = [
  { ...BARE, specKey: "viper" },
  { ...BARE, specKey: "scooping-viper", maxCargo: 10, hasScoop: 1 },
  { ...BARE, specKey: "podded", hasEscapePod: 1 },
  { ...BARE, specKey: "podless", hasEscapePod: 0 },
];

describe("BodyView.hulk", () => {
  it("should be true on the body and the ship view of a hulk", () => {
    const world = createWorld(1);
    const hulk = abandoned(world, ship(world, "podded"));
    const view = viewOf(world);

    expect(view.body(hulk.id)?.hulk).toBe(true);
    expect(view.ship(hulk.id)?.hulk).toBe(true);
  });

  it.each(["a live ship", "a capsule", "a cargo pod"] as const)(
    "should be absent on %s",
    (name) => {
      const world = createWorld(1);
      const id = bodyNamed(world, name);
      const view = viewOf(world);

      expect(view.body(id)).toBeDefined();
      expect(view.body(id)).not.toHaveProperty("hulk");
      expect(view.ship(id)).not.toHaveProperty("hulk");
    },
  );
});

describe("isDerelict (OOJSShip.m:994)", () => {
  it.each([
    { name: "a hulk", derelict: true },
    { name: "a wreck", derelict: true },
    { name: "a live ship", derelict: false },
    { name: "a capsule", derelict: false },
  ] as const)("should be $derelict for $name", ({ name, derelict }) => {
    const world = createWorld(1);
    const id =
      name === "a hulk"
        ? abandoned(world, ship(world, "podded")).id
        : bodyNamed(world, name);

    expect(isDerelict({ view: viewOf(world) }, id)).toBe(derelict);
  });
});

describe("EQ_ESCAPE_POD (ShipEntity.m:3613-3616)", () => {
  it("should be true for a ship whose kind always carries a pod and which launched none", () => {
    const world = createWorld(1);
    const podded = ship(world, "podded");

    expect(viewOf(world).equipment(podded.id, "EQ_ESCAPE_POD")).toBe(true);
  });

  it("should be false once the ship has abandoned", () => {
    const world = createWorld(1);
    const hulk = abandoned(world, ship(world, "podded"));

    expect(viewOf(world).equipment(hulk.id, "EQ_ESCAPE_POD")).toBe(false);
  });

  it("should be false for a kind whose chance is 0, and for a capsule", () => {
    const world = createWorld(1);
    const podless = ship(world, "podless");
    const capsule = capsuleAt(world, HERE);

    const view = viewOf(world);
    expect(view.equipment(podless.id, "EQ_ESCAPE_POD")).toBe(false);
    expect(view.equipment(capsule.id, "EQ_ESCAPE_POD")).toBe(false);
  });
});

describe("conditionScannerContainsEscapePods (oolite-priorityai.js:2177-2186)", () => {
  /** Slower than the default top speed of 160 m/s. */
  const SLOW = 30;

  it("should be false for the stock police hull, which cannot scoop, with a slow capsule in the scan", () => {
    const world = createWorld(1);
    const police = policeShip(world, "viper");
    const capsule = capsuleAt(world, add(HERE, vec(0, 0, -2_000)), SLOW);

    expect(scan(world, police, [capsule.id])).toBe(false);
  });

  it("should find a slow capsule in range for a police ship that can scoop", () => {
    const world = createWorld(1);
    const police = policeShip(world, "scooping-viper");
    const capsule = capsuleAt(world, add(HERE, vec(0, 0, -2_000)), SLOW);

    expect(scan(world, police, [capsule.id])).toBe(true);
  });

  it("should find a slow capsule that another ship has in tow", () => {
    const world = createWorld(1);
    const police = policeShip(world, "scooping-viper");
    const hauler = ship(world, "viper");
    const capsule = capsuleAt(world, add(HERE, vec(0, 0, -2_000)), SLOW);
    scoopIn(world, capsule, hauler.id, () => undefined);

    expect(capsule.nav.behaviour).toBe("TRACTORED");
    expect(scan(world, police, [capsule.id])).toBe(true);
  });

  it.each([
    { name: "at the top speed", speed: DEFAULT_MAX_FLIGHT_SPEED },
    { name: "above the top speed", speed: DEFAULT_MAX_FLIGHT_SPEED + 1 },
  ])("should miss a capsule $name", ({ speed }) => {
    const world = createWorld(1);
    const police = policeShip(world, "scooping-viper");
    const capsule = capsuleAt(world, add(HERE, vec(0, 0, -2_000)), speed);

    expect(scan(world, police, [capsule.id])).toBe(false);
  });

  it.each(["a hulk", "a cargo pod"] as const)(
    "should miss %s, which is no capsule",
    (name) => {
      const world = createWorld(1);
      const police = policeShip(world, "scooping-viper");
      const other =
        name === "a hulk"
          ? abandoned(world, ship(world, "podded")).id
          : bodyNamed(world, name);

      expect(scan(world, police, [other])).toBe(false);
    },
  );
});

// Helpers

/** The real view over `world`, with the scenes' kinds. */
function viewOf(world: World): WorldView {
  return createWorldView(world, initFlightState(layout), layout, 0, undefined, {
    system: { ...rowSystemFacts(), shipKinds: KINDS },
  });
}

function spawnOk(world: World, init: SpawnInit): Entity {
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A neutral ship of `specKey` at rest. */
function ship(world: World, specKey: string): Entity {
  return spawnOk(world, {
    kind: "ship",
    specKey,
    scanClass: "CLASS_NEUTRAL",
    position: add(HERE, vec(500, 0, 0)),
    orientation: identity(),
    radius: 30,
  });
}

/** `entity` as `abandonShip` leaves it: a hulk of the cargo class, no AI, one pod launched. */
function abandoned(world: World, entity: Entity): Entity {
  const hulk = world.store.get(entity.id);
  if (hulk === undefined) throw new Error("no ship");
  hulk.hulk = true;
  hulk.scanClass = "CLASS_CARGO";
  hulk.ai = null;
  hulk.escapePodsLaunched = 1;
  return hulk;
}

/** An inert capsule at `position` drifting along -Z at `speed`. */
function capsuleAt(world: World, position: Vec3, speed = 0): Entity {
  const id = spawnCapsule(world, CAPSULE, {
    position,
    orientation: identity(),
    velocity: vec(0, 0, -speed),
    tick: 0,
    crew: TEST_CAPSULE_CREWS[0] ?? fail("no test crew"),
    ownerId: NO_ENTITY,
    temperature: 0,
    ai: null,
  });
  return world.store.get(id) ?? fail("the capsule was refused");
}

/** The id of one of the scenes' other bodies. */
function bodyNamed(
  world: World,
  name: "a live ship" | "a capsule" | "a cargo pod" | "a wreck",
): EntityId {
  const at = add(HERE, vec(0, 0, -2_000));
  switch (name) {
    case "a live ship":
      return ship(world, "podded").id;
    case "a capsule":
      return capsuleAt(world, at).id;
    case "a cargo pod":
      return spawnOk(world, {
        kind: "cargo",
        specKey: "barrel",
        scanClass: "CLASS_CARGO",
        position: at,
        orientation: identity(),
        radius: 4,
        podCommodity: "food",
        podAmount: 1,
      }).id;
    case "a wreck":
      return spawnOk(world, {
        kind: "wreckage",
        specKey: "wreck",
        scanClass: "CLASS_NO_DRAW",
        position: at,
        orientation: identity(),
        radius: 10,
      }).id;
    default: {
      const _exhaustive: never = name;
      return _exhaustive;
    }
  }
}

/** A police ship of `specKey` with a started police AI and no target. */
function policeShip(world: World, specKey: string): Entity {
  const ai = createPriorityAi("police", 0);
  writeConstructorState(ai, 7_200);
  return spawnOk(world, {
    kind: "ship",
    specKey,
    scanClass: "CLASS_POLICE",
    role: "police",
    position: HERE,
    orientation: identity(),
    radius: 35,
    ai,
  });
}

/** The capsule scan of `police` over a scanner holding `seen`. */
function scan(
  world: World,
  police: Entity,
  seen: readonly EntityId[],
): boolean {
  const ai = police.ai ?? fail("the police ship has no AI");
  writeSlot(ai.params, "scan", [...seen]);
  const ctx: AiContext = {
    self: police.id,
    view: viewOf(world),
    ctl: createShipControl(world, police.id, 0),
    ai,
    random: () => 0.5,
  };
  return conditionScannerContainsEscapePods(ctx);
}

function fail(message: string): never {
  throw new Error(message);
}
