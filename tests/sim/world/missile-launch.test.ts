// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The launch of a missile through the drain of the world step (Phase 35,
 * AI-06, plans 35-02 and 35-17). Every case steps the whole simulation or, for
 * a player who is not in flight and for a test AI, the whole world step; the
 * drain is never called by itself.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { FlightMode } from "../../../src/sim/flight/state.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { flightTableFrom } from "../../../src/sim/npc/stats.js";
import type { FlightRecord, NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { clearOfBox } from "../../../src/sim/world/eject.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  primaryAggressor,
  readSlot,
} from "../../../src/sim/ai/priority/state.js";
import { MISSILE_TREE_ID } from "../../../src/sim/ai/priority/trees.js";
import type {
  AiComponent,
  AiEventName,
  AiModule,
} from "../../../src/sim/ai/types.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import {
  add,
  identity,
  length,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { isCraftKind } from "../../../src/sim/world/entity.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  ENTITY_KINDS,
  MAIN_STATION_ID,
  MAX_ENTITIES,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId, EntityKind } from "../../../src/sim/world/ids.js";
import {
  MISSILE_SPAWN_SPEED,
  MISSILE_THROW_SPEED,
  missileLaunchPose,
  requestMissileLaunch,
} from "../../../src/sim/world/missile-launch.js";
import type {
  MissileLauncher,
  MissileLaunchRequest,
} from "../../../src/sim/world/missile-launch.js";
import { hasRoomFor } from "../../../src/sim/world/population/repop-room.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  SnapshotError,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { warheadFor } from "../../../src/sim/world/warheads.js";
import {
  killEntity,
  liveEntityCount,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import {
  launchAndStep,
  missilesOf,
  missileWarheads,
  missileWorld,
  stepMissiles,
} from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR, spawnPiece } from "../../helpers/scoop-scenario.js";
import {
  aiNever,
  FACING_PLUS_Z,
  hullRadius,
  layout,
  spawnShip,
} from "../npc/world-support.js";

/** Where the launcher stands: 5 km beside the player. */
const LAUNCHER_AT = add(FAR, vec(5_000, 0, 0));

/** The launcher faces +Z, so a pose or a drift in the wrong frame shows. */
const NOSE = vec(0, 0, 1);

/** A parked Viper and a parked Python 3 km ahead of it. */
function duel(speed = 0): {
  scene: MissileScene;
  viper: Entity;
  python: Entity;
} {
  const scene = missileWorld();
  const viper = spawnShip(scene.world, {
    specKey: "viper",
    position: LAUNCHER_AT,
    orientation: FACING_PLUS_Z,
    radius: hullRadius("viper"),
    speed,
  });
  const python = spawnShip(scene.world, {
    specKey: "python",
    position: add(LAUNCHER_AT, scale(NOSE, 3_000)),
    radius: hullRadius("python"),
  });
  return { scene, viper, python };
}

const launchOf = (
  viper: Entity,
  python: Entity,
  missileKey: MissileLaunchRequest["missileKey"] = "EQ_MISSILE",
): MissileLaunchRequest => ({
  launcherId: viper.id,
  targetId: python.id,
  missileKey,
});

/** `actual` is `expected` within a millimetre per axis. */
function expectNear(actual: Entity["position"], expected: Entity["position"]) {
  expect(length(sub(actual, expected))).toBeLessThan(1e-3);
}

describe("a requested missile leaves through the drain of the step", () => {
  it("spawns one missile with the facts of its type, its owner and its target", () => {
    const { scene, viper, python } = duel();

    const { missile, events } = launchAndStep(scene, launchOf(viper, python));

    expect(missile).toMatchObject({
      kind: "missile",
      scanClass: "CLASS_MISSILE",
      specKey: "missile",
      role: "missile",
      energy: 5,
      maxEnergy: 5,
      energyRechargeRate: 0,
      ownerId: viper.id,
      groupId: 0,
      bounty: 0,
      odometer: 0,
      spawnTick: scene.player.tick,
    });
    expect(missile.radius).toBeCloseTo(10.5043, 4);
    expect(missile.nav.targetId).toBe(python.id);
    expect(missile.nav.destination).toEqual(python.position);
    expect(missile.nav.destination).not.toBe(python.position);
    expect(missile.nav.desiredSpeed).toBe(750);
    expect(events.filter((event) => event.kind === "missileLaunched")).toEqual([
      {
        kind: "missileLaunched",
        missile: missile.id,
        shooter: viper.id,
        target: python.id,
      },
    ]);
  });

  it("spawns the hardened missile with its own spec key, the same role and its own radius", () => {
    const { scene, viper, python } = duel();

    const { missile } = launchAndStep(
      scene,
      launchOf(viper, python, "EQ_HARDENED_MISSILE"),
    );

    expect(missile.specKey).toBe("ecm-proof-missile");
    expect(missile.role).toBe("missile");
    expect(missile.radius).toBeCloseTo(10.0483, 4);
    expect(missile.energyRechargeRate).toBe(0);
    expect(missile.nav.desiredSpeed).toBe(750);
  });

  it("finds the requested type's row by the missile's spec key", () => {
    const table = missileWarheads();
    for (const key of ["EQ_MISSILE", "EQ_HARDENED_MISSILE"] as const) {
      const { scene, viper, python } = duel();
      const { missile } = launchAndStep(scene, launchOf(viper, python, key));
      const facts = warheadFor(table, missile.specKey);
      expect(facts?.missileType).toBe(key);
      expect(facts).toBe(table.get(key));
    }
    expect(warheadFor(table, "viper")).toBeUndefined();
    expect(warheadFor(undefined, "missile")).toBeUndefined();
  });

  it("leaves at 150 m/s with a drift of the launcher's speed and 250 m/s more along its nose", () => {
    expect([MISSILE_SPAWN_SPEED, MISSILE_THROW_SPEED]).toEqual([150, 250]);
    for (const speed of [0, 200]) {
      const { scene, viper, python } = duel(speed);
      const { missile } = launchAndStep(scene, launchOf(viper, python));
      expect(missile.speed).toBe(150);
      expectNear(missile.velocity, scale(NOSE, speed + 250));
      expect(missile.orientation).toEqual(viper.orientation);
    }
  });

  it("launches a missile of the player with the player as its owner", () => {
    const scene = missileWorld({ playerSpeed: 100 });
    const python = spawnShip(scene.world, {
      specKey: "python",
      position: add(FAR, vec(0, 0, -3_000)),
      radius: hullRadius("python"),
    });

    const { missile, events } = launchAndStep(scene, {
      launcherId: PLAYER_ID,
      targetId: python.id,
      missileKey: "EQ_MISSILE",
    });

    expect(missile.ownerId).toBe(PLAYER_ID);
    expect(missile.orientation).toEqual(scene.player.orientation);
    expectNear(missile.velocity, vec(0, 0, -(scene.player.speed + 250)));
    expect(events).toContainEqual({
      kind: "missileLaunched",
      missile: missile.id,
      shooter: PLAYER_ID,
      target: python.id,
    });
  });

  it("neither asks nor changes the launcher's own missile load", () => {
    const { scene, viper, python } = duel();
    viper.missiles = ["EQ_HARDENED_MISSILE"];
    const { missile } = launchAndStep(scene, launchOf(viper, python));
    expect(missile.specKey).toBe("missile");
    expect(viper.missiles).toEqual(["EQ_HARDENED_MISSILE"]);
  });

  it("takes the player as a target", () => {
    const { scene, viper } = duel();
    const { missile } = launchAndStep(scene, {
      launcherId: viper.id,
      targetId: PLAYER_ID,
      missileKey: "EQ_MISSILE",
    });
    expect(missile.nav.targetId).toBe(PLAYER_ID);
    expect(missile.nav.destination).toEqual(scene.player.position);
  });

  it("gives the missile its tree, a first think on the next tick and no fire permission", () => {
    const { scene, viper, python } = duel();
    const { missile } = launchAndStep(scene, launchOf(viper, python));
    const ai = missile.ai;
    if (ai === null) throw new Error("the missile has no AI");
    expect(ai.aiKey).toBe("priority");
    expect(readSlot(ai.params, "tree")).toBe(MISSILE_TREE_ID);
    expect(ai.nextThinkTick).toBe(scene.player.tick + 1);
    expect(Object.keys(ai.params)).not.toContain("fire");
  });
});

describe("a launched missile flies", () => {
  it("stands still in the step of its launch and moves by speed and drift in the next", () => {
    const { scene, viper, python } = duel();
    const { missile } = launchAndStep(scene, launchOf(viper, python));
    const start = { ...missile.position };
    // The Viper's launch position (0, -8.5, -11) in Oolite's axes, two radii of
    // the missile further along its own direction.
    expectNear(sub(start, viper.position), vec(0, -21.3457, -27.6238));

    stepMissiles(scene, 1);

    const moved = sub(missile.position, start);
    // Drift braked once, then the ramped speed: both along the nose.
    expectNear(
      moved,
      scale(NOSE, (length(missile.velocity) + missile.speed) * DT),
    );
    expect(length(missile.velocity)).toBeLessThan(250);
    expect(length(missile.velocity)).toBeGreaterThan(200);
    expect(missile.speed).toBeGreaterThan(150);
  });

  it("is past 700 m/s without any drift after 60 ticks, more than 200 m down the nose", () => {
    const { scene, viper, python } = duel();
    const { missile } = launchAndStep(scene, launchOf(viper, python));
    const start = { ...missile.position };

    stepMissiles(scene, 60);

    expect(missilesOf(scene.world)).toEqual([missile]);
    expect(missile.speed).toBeGreaterThan(700);
    expect(missile.velocity).toEqual({ x: 0, y: 0, z: 0 });
    const flown = sub(missile.position, start);
    expect(flown.z).toBeGreaterThan(200);
    expect(Math.hypot(flown.x, flown.y)).toBeLessThan(1e-3);
  });
});

describe("the launch pose (ShipEntity.m:10534-10556, 10626-10630)", () => {
  const MISSILE_RADIUS = 10.50429916381836;

  /** What a launch reads of a ship of `specKey` standing at the origin. */
  const shipAt = (specKey: string, radius: number): MissileLauncher => ({
    specKey,
    position: vec(0, 0, 0),
    orientation: identity(),
    radius,
  });
  /** The real facts, with the launch position of `specKey` replaced. */
  const factsWith = (
    specKey: string,
    missileLaunchPosition: readonly [number, number, number] | undefined,
  ): NpcStepFacts => {
    const record: FlightRecord = {
      key: specKey,
      maxFlightSpeed: 320,
      maxFlightRoll: 2,
      maxFlightPitch: 1,
      thrust: 32,
      mass: 1,
      forwardWeapon: "EQ_WEAPON_NONE",
      ...(missileLaunchPosition === undefined ? {} : { missileLaunchPosition }),
    };
    const { debris } = FACTS;
    if (debris === undefined) throw new Error("the scene has no debris");
    return { flight: flightTableFrom([record]), debris };
  };
  const FACTS = npcStepFactsFor(missileWorld().options, undefined);

  it("starts the player's missile clear of the Cobra's box", () => {
    const scene = missileWorld();
    const python = spawnShip(scene.world, {
      specKey: "python",
      position: add(FAR, vec(0, 0, -3_000)),
      radius: hullRadius("python"),
    });
    const { missile } = launchAndStep(scene, {
      launcherId: PLAYER_ID,
      targetId: python.id,
      missileKey: "EQ_MISSILE",
    });

    // Oolite's (0, -15.5, -24.5) becomes (0, -26.73, -42.25); z is negated.
    const start = sub(missile.position, scene.player.position);
    expect(start.x).toBeCloseTo(0, 6);
    expect(Math.abs(start.y - -26.73)).toBeLessThan(0.01);
    expect(Math.abs(start.z - 42.25)).toBeLessThan(0.01);
  });

  it("turns the start by the launcher's orientation and keeps the orientation", () => {
    const level = shipAt("viper", 35);
    const turned = {
      ...level,
      position: vec(100, 200, 300),
      orientation: FACING_PLUS_Z,
    };
    const a = missileLaunchPose(level, MISSILE_RADIUS, FACTS);
    const b = missileLaunchPose(turned, MISSILE_RADIUS, FACTS);
    expectNear(
      sub(b.position, turned.position),
      vec(-a.position.x, a.position.y, -a.position.z),
    );
    expect(b.orientation).toEqual(FACING_PLUS_Z);
  });

  it.each([
    ["authors none", undefined],
    ["is the zero vector", [0, 0, 0]],
    ["lies on the axis behind the middle", [0, 0, -5]],
  ] as const)(
    "takes 4 m below and 1 m ahead of the box when the position %s",
    (_, position) => {
      // The Viper's box: y from -8.79, z to 35.03 in Oolite's axes. A missile
      // of half a metre needs no push.
      const { position: start } = missileLaunchPose(
        shipAt("viper", 35),
        0.5,
        factsWith("viper", position),
      );
      expectNear(start, vec(0, -12.7906, -36.0344));
    },
  );

  it("keeps a position on the axis ahead of the middle, and pushes it out of the box", () => {
    const { position } = missileLaunchPose(
      shipAt("viper", 35),
      10,
      factsWith("viper", [0, 0, 7]),
    );
    // 7, 17, 27, 37, 47: the first past 35.03 + 10.
    expectNear(position, vec(0, 0, -47));
  });

  it("takes the collision sphere for a hull without a box", () => {
    const { position } = missileLaunchPose(shipAt("unknown", 20), 0.5, {});
    expectNear(position, vec(0, -24, -21));
  });

  it("starts outside the grown box for every hull of the catalogue", () => {
    const records = FACTS.flight?.filter(({ specKey }) =>
      FACTS.debris?.hulls.has(specKey),
    );
    expect(records?.length).toBeGreaterThanOrEqual(30);
    for (const { specKey } of records ?? []) {
      const hull = FACTS.debris?.hulls.get(specKey);
      if (hull === undefined) throw new Error(`no hull for ${specKey}`);
      const { position } = missileLaunchPose(
        shipAt(specKey, 50),
        MISSILE_RADIUS,
        FACTS,
      );
      // Oolite's axes, as the box is.
      const start = { x: position.x, y: position.y, z: -position.z };
      const { min, max } = hull.boundingBox;
      const clear = (["x", "y", "z"] as const).some(
        (axis) =>
          start[axis] <= min[axis] - MISSILE_RADIUS + 1e-9 ||
          start[axis] >= max[axis] + MISSILE_RADIUS - 1e-9,
      );
      expect(clear, specKey).toBe(true);
      expect(Object.values(position).every(Number.isFinite), specKey).toBe(
        true,
      );
    }
  });

  it("uses a start as it is when no finite number of steps could clear the box", () => {
    const box = { min: vec(-10, -10, -10), max: vec(10, 10, 10) };
    const inside = vec(0, -1, 2);
    expect(clearOfBox({ position: vec(0, 0, 0), box, radius: 5 })).toEqual(
      vec(0, 0, 0),
    );
    for (const radius of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(clearOfBox({ position: inside, box, radius })).toEqual(inside);
    }
  });
});

describe("the launch queue", () => {
  /** The world's spawn state after one step with `requests` queued. */
  function stepWith(
    scene: MissileScene,
    requests: readonly MissileLaunchRequest[],
  ): { missiles: number; launched: number; queued: number } {
    for (const request of requests) requestMissileLaunch(scene.world, request);
    const events = stepMissiles(scene, 1);
    return {
      missiles: missilesOf(scene.world).length,
      launched: events.filter((event) => event.kind === "missileLaunched")
        .length,
      queued: scene.world.missileLaunches.length,
    };
  }
  const NOTHING = { missiles: 0, launched: 0, queued: 0 };

  it("is empty when the step returns, and a snapshot refuses it while it is open", () => {
    const { scene, viper, python } = duel();
    requestMissileLaunch(scene.world, launchOf(viper, python));

    let refusal: unknown;
    try {
      snapshotWorld(scene.world);
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(SnapshotError);
    expect(refusal).toMatchObject({ reason: "queue-not-empty" });

    expect(stepWith(scene, [])).toEqual({
      missiles: 1,
      launched: 1,
      queued: 0,
    });
    expect(() => snapshotWorld(scene.world)).not.toThrow();
  });

  it("copies the request, so a later change of the caller's record does nothing", () => {
    const { scene, viper, python } = duel();
    const request = { ...launchOf(viper, python) };
    requestMissileLaunch(scene.world, request);
    request.targetId = 9_999;
    stepMissiles(scene, 1);
    expect(missilesOf(scene.world)[0]?.nav.targetId).toBe(python.id);
  });

  it("serves two requests of one step with two missiles", () => {
    const { scene, viper, python } = duel();
    expect(
      stepWith(scene, [
        launchOf(viper, python),
        launchOf(viper, python, "EQ_HARDENED_MISSILE"),
      ]),
    ).toEqual({ missiles: 2, launched: 2, queued: 0 });
  });

  it("spawns nothing for a launcher or a target that is not live", () => {
    const { scene, viper, python } = duel();
    expect(
      stepWith(scene, [
        { ...launchOf(viper, python), launcherId: 9_999 },
        { ...launchOf(viper, python), targetId: 9_999 },
        { ...launchOf(viper, python), targetId: 0 },
      ]),
    ).toEqual(NOTHING);
  });

  it("spawns nothing for a type without a warhead row, or without a table", () => {
    for (const warheads of [new Map(), null]) {
      const scene = missileWorld({ warheads });
      const python = spawnShip(scene.world, {
        specKey: "python",
        position: LAUNCHER_AT,
        radius: hullRadius("python"),
      });
      expect(
        stepWith(scene, [
          {
            launcherId: PLAYER_ID,
            targetId: python.id,
            missileKey: "EQ_MISSILE",
          },
        ]),
      ).toEqual(NOTHING);
    }
  });

  it("spawns nothing into a full store", () => {
    const { scene, viper, python } = duel();
    fillTo(scene.world, MAX_ENTITIES);
    expect(stepWith(scene, [launchOf(viper, python)])).toEqual(NOTHING);
    expect(liveEntityCount(scene.world)).toBe(MAX_ENTITIES);
  });

  it("ignores a malformed request and holds at most one request per store slot", () => {
    const { scene, viper, python } = duel();
    const good = launchOf(viper, python);
    for (const bad of [
      { ...good, launcherId: Number.NaN },
      { ...good, targetId: 102.5 },
      { ...good, missileKey: "EQ_QC_MINE" as never },
    ]) {
      requestMissileLaunch(scene.world, bad);
    }
    expect(scene.world.missileLaunches).toEqual([]);
    for (let i = 0; i < MAX_ENTITIES + 5; i += 1) {
      requestMissileLaunch(scene.world, good);
    }
    expect(scene.world.missileLaunches).toHaveLength(MAX_ENTITIES);
  });

  it("leaves a world without a request the same with and without the warhead table", () => {
    const hashAfter = (warheads?: null): string => {
      const scene = missileWorld(warheads === null ? { warheads } : {});
      spawnShip(scene.world, {
        specKey: "viper",
        position: LAUNCHER_AT,
        orientation: identity(),
        radius: hullRadius("viper"),
        speed: 100,
        steered: true,
      });
      stepMissiles(scene, 120);
      return hashWorld(scene.player, scene.world, scene.combat);
    };
    expect(hashAfter()).toBe(hashAfter(null));
  });
});

/** One world step with the scene's facts, whatever the player's mode. */
function stepWorldOnce(scene: MissileScene, registry?: AiRegistry): SimEvent[] {
  scene.player.tick += 1;
  return stepWorld(
    scene.world,
    scene.player,
    layout,
    DT,
    registry,
    npcStepFactsFor(scene.options, scene.combat),
  );
}

describe("what refuses a launch (ShipEntity.m:10563-10604)", () => {
  const RANGE = 25_600;

  /**
   * A duel with one thing wrong: `arrange` spoils the scene and answers the
   * request, which is served without that.
   */
  type Arrange = (
    scene: MissileScene,
    ids: { readonly viper: Entity; readonly python: Entity },
  ) => Partial<MissileLaunchRequest> | undefined;

  const playerIn =
    (mode: FlightMode): Arrange =>
    ({ player }) => {
      player.mode = mode;
      return { launcherId: PLAYER_ID };
    };
  const playerTargetIn =
    (mode: FlightMode): Arrange =>
    ({ player }) => {
      player.mode = mode;
      return { targetId: PLAYER_ID };
    };

  const REFUSED: readonly (readonly [string, Arrange])[] = [
    ["the launcher's id is unknown", () => ({ launcherId: 9_999 })],
    [
      "the launcher is dead",
      ({ world }, { viper }) => {
        killEntity(world, viper.id);
        return undefined;
      },
    ],
    ["the launcher is a docked player", playerIn("docked")],
    ["the launcher is a dead player", playerIn("dead")],
    ["the launcher is a player in its escape pod", playerIn("escapePod")],
    ["there is no target", () => ({ targetId: NO_ENTITY })],
    [
      "the target is the launcher itself",
      (_, { viper }) => ({ targetId: viper.id }),
    ],
    ["the target's id is unknown", () => ({ targetId: 9_999 })],
    [
      "the target is dead",
      ({ world }, { python }) => {
        killEntity(world, python.id);
        return undefined;
      },
    ],
    [
      "the target is a wreck",
      ({ world }) => {
        const wreck = spawnEntity(
          world,
          {
            kind: "wreckage",
            specKey: "wreck",
            scanClass: "CLASS_NO_DRAW",
            position: add(LAUNCHER_AT, scale(NOSE, 1_000)),
            orientation: identity(),
            radius: 5,
          },
          0,
        );
        if (!wreck.ok) throw new Error(`spawn refused: ${wreck.reason}`);
        return { targetId: wreck.entity.id };
      },
    ],
    [
      "the target is the planet",
      (_, { viper }) => {
        viper.position = add(layout.planet.position, vec(0, 0, 20_000));
        return { targetId: PLANET_ID };
      },
    ],
    [
      "the target is the sun",
      (_, { viper }) => {
        viper.position = add(layout.sun.position, vec(0, 0, 20_000));
        return { targetId: SUN_ID };
      },
    ],
    ["the target is a docked player", playerTargetIn("docked")],
    ["the target is a dead player", playerTargetIn("dead")],
    [
      "the store holds 256 live entities",
      ({ world }) => {
        fillTo(world, MAX_ENTITIES);
        return undefined;
      },
    ],
    [
      "the launcher's position is not finite",
      (_, { viper }) => {
        viper.position = vec(viper.position.x, Number.NaN, 0);
        return undefined;
      },
    ],
    [
      "the launcher's orientation is not finite",
      (_, { viper }) => {
        viper.orientation = { ...FACING_PLUS_Z, w: Number.POSITIVE_INFINITY };
        return undefined;
      },
    ],
    [
      "the target is 25,600.01 m away",
      (_, { python }) => {
        python.position = add(LAUNCHER_AT, scale(NOSE, 25_600.01));
        return undefined;
      },
    ],
  ];

  /** What a step leaves of a duel that `arrange` spoiled, with or without its request. */
  function outcome(arrange: Arrange, asks: boolean): unknown {
    const { scene, viper, python } = duel();
    const change = arrange(scene, { viper, python });
    if (asks) {
      requestMissileLaunch(scene.world, {
        ...launchOf(viper, python),
        ...change,
      });
      expect(scene.world.missileLaunches).toHaveLength(1);
    }
    const events = stepWorldOnce(scene);
    return {
      events,
      hash: hashWorld(scene.player, scene.world, scene.combat),
      live: scene.world.store.live.map((entity) => entity.id),
      queued: scene.world.missileLaunches.length,
    };
  }

  // A tick changes the hash by itself (the odometers, the player's tick), so
  // "before" is the same step of the same world without the request.
  it.each(REFUSED)(
    "changes neither the hash, the store nor the events when %s",
    (_, arrange) => {
      const before = outcome(arrange, false);
      const after = outcome(arrange, true);
      expect(after).toEqual(before);
    },
  );

  it("serves the same duel when nothing is wrong with it", () => {
    const nothing: Arrange = () => undefined;
    expect(outcome(nothing, true)).not.toEqual(outcome(nothing, false));
  });

  it("changes nothing when the type has no warhead row", () => {
    const hashAfter = (asks: boolean): string => {
      const scene = missileWorld({ warheads: new Map() });
      const python = spawnShip(scene.world, {
        specKey: "python",
        position: LAUNCHER_AT,
        radius: hullRadius("python"),
      });
      if (asks) {
        requestMissileLaunch(scene.world, {
          launcherId: PLAYER_ID,
          targetId: python.id,
          missileKey: "EQ_MISSILE",
        });
      }
      expect(stepWorldOnce(scene)).toEqual([]);
      return hashWorld(scene.player, scene.world, scene.combat);
    };
    expect(hashAfter(true)).toBe(hashAfter(false));
  });

  it("accepts a target exactly 25,600 m away", () => {
    const { scene, viper, python } = duel();
    python.position = add(LAUNCHER_AT, scale(NOSE, RANGE));
    const { missile } = launchAndStep(scene, launchOf(viper, python));
    expect(missile.nav.targetId).toBe(python.id);
  });

  it("measures the range to the player as to any ship", () => {
    const { scene, viper } = duel();
    const at = (distance: number): number => {
      viper.position = add(FAR, vec(distance, 0, 0));
      requestMissileLaunch(scene.world, {
        launcherId: viper.id,
        targetId: PLAYER_ID,
        missileKey: "EQ_MISSILE",
      });
      stepMissiles(scene, 1);
      return missilesOf(scene.world).length;
    };
    expect(at(25_600.01)).toBe(0);
    expect(at(RANGE)).toBe(1);
  });

  it("accepts a player that rides its escape pod as a target", () => {
    const { scene, viper } = duel();
    scene.player.mode = "escapePod";
    requestMissileLaunch(scene.world, {
      launcherId: viper.id,
      targetId: PLAYER_ID,
      missileKey: "EQ_MISSILE",
    });
    stepWorldOnce(scene);
    expect(missilesOf(scene.world)).toHaveLength(1);
  });

  it.each([
    ["the main station", MAIN_STATION_ID, layout.station.position],
    ["a buoy", WITCHPOINT_BUOY_ID, layout.witchpoint.position],
  ] as const)(
    "launches at %s, which is no entity of the store",
    (_, targetId, at) => {
      const { scene, viper } = duel();
      viper.position = add(at, vec(0, 0, 10_000));
      const { missile, events } = launchAndStep(scene, {
        launcherId: viper.id,
        targetId,
        missileKey: "EQ_MISSILE",
      });
      expect(missile.nav.targetId).toBe(targetId);
      expect(missile.nav.destination).toEqual(at);
      expect(events).toContainEqual({
        kind: "missileLaunched",
        missile: missile.id,
        shooter: viper.id,
        target: targetId,
      });
    },
  );
});

/** Fill `world` with pods at rest, far apart, to `count` live entities. */
function fillTo(world: MissileScene["world"], count: number): void {
  for (let i = liveEntityCount(world); i < count; i += 1) {
    spawnPiece(world, vec(-10_000 - 100 * i, 0, 0));
  }
}

describe("the order of the launches", () => {
  /** Vipers with the ids 101 to 107 in a row, and a Python ahead of them. */
  function row(): { scene: MissileScene; python: Entity } {
    const scene = missileWorld();
    for (let i = 0; i < 7; i += 1) {
      spawnShip(scene.world, {
        specKey: "viper",
        position: add(LAUNCHER_AT, vec(500 * i, 0, 0)),
        orientation: FACING_PLUS_Z,
        radius: hullRadius("viper"),
      });
    }
    const python = spawnShip(scene.world, {
      specKey: "python",
      position: add(LAUNCHER_AT, scale(NOSE, 5_000)),
      radius: hullRadius("python"),
    });
    return { scene, python };
  }

  it("gives the launchers 107 and 103 their missiles in the order 103, 107", () => {
    const { scene, python } = row();
    for (const launcherId of [107, 103]) {
      requestMissileLaunch(scene.world, {
        launcherId,
        targetId: python.id,
        missileKey: "EQ_MISSILE",
      });
    }
    stepMissiles(scene, 1);
    expect(missilesOf(scene.world).map(({ ownerId }) => ownerId)).toEqual([
      103, 107,
    ]);
  });

  it("keeps the order in which one launcher asked", () => {
    const { scene, python } = row();
    const asked = [
      [107, "EQ_HARDENED_MISSILE"],
      [103, "EQ_HARDENED_MISSILE"],
      [107, "EQ_MISSILE"],
      [103, "EQ_MISSILE"],
    ] as const;
    for (const [launcherId, missileKey] of asked) {
      requestMissileLaunch(scene.world, {
        launcherId,
        targetId: python.id,
        missileKey,
      });
    }
    stepMissiles(scene, 1);
    expect(
      missilesOf(scene.world).map(({ ownerId, specKey }) => [ownerId, specKey]),
    ).toEqual([
      [103, "ecm-proof-missile"],
      [103, "missile"],
      [107, "ecm-proof-missile"],
      [107, "missile"],
    ]);
  });
});

describe("a live missile takes a place in the world (D-06 of Phase 34)", () => {
  it("counts toward the repopulation's limit of 152", () => {
    const { scene, viper, python } = duel();
    fillTo(scene.world, 151);
    expect(hasRoomFor(scene.world, 1)).toBe(true);
    launchAndStep(scene, launchOf(viper, python));
    expect(liveEntityCount(scene.world)).toBe(152);
    expect(hasRoomFor(scene.world, 1)).toBe(false);
  });
});

describe("any list of requests", () => {
  it("never throws, leaves no request and never overfills the store", () => {
    const id = fc.oneof(
      fc.constantFrom<EntityId>(
        ...[NO_ENTITY, PLANET_ID, SUN_ID, MAIN_STATION_ID, PLAYER_ID],
        ...[101, 102, 103, 104, 9_999],
      ),
      fc.double(),
      fc.integer(),
    );
    const request = fc.record({
      launcherId: id,
      targetId: id,
      missileKey: fc.oneof(
        fc.constantFrom("EQ_MISSILE", "EQ_HARDENED_MISSILE"),
        fc.string(),
      ),
    });
    fc.assert(
      fc.property(
        fc.array(request, { maxLength: 40 }),
        fc.constantFrom(0, MAX_ENTITIES - 3),
        (requests, filled) => {
          const { scene, viper, python } = duel();
          spawnPiece(scene.world, vec(0, 0, 2_000));
          fillTo(scene.world, filled);
          for (const asked of requests) {
            requestMissileLaunch(scene.world, asked as MissileLaunchRequest);
          }

          const launched = stepMissiles(scene, 1).filter(
            (event) => event.kind === "missileLaunched",
          );

          expect(scene.world.missileLaunches).toEqual([]);
          expect(liveEntityCount(scene.world)).toBeLessThanOrEqual(
            MAX_ENTITIES,
          );
          expect(missilesOf(scene.world)).toHaveLength(launched.length);
          const bodies = [PLAYER_ID, viper.id, python.id, 103, 104];
          for (const { shooter, target } of launched) {
            expect(bodies).toContain(shooter);
            expect(bodies).toContain(target);
            expect(target).not.toBe(shooter);
          }
          const shooters = launched.map(({ shooter }) => shooter);
          expect(shooters).toEqual([...shooters].sort((a, b) => a - b));
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("both ships hear of the launch (ShipEntity.m:10677-10680)", () => {
  type Heard = readonly [
    self: EntityId,
    name: AiEventName,
    a: EntityId | undefined,
    b: EntityId | undefined,
  ];

  /** Every AI key answers with a module that only writes down what it hears. */
  function recorder(heard: Heard[]): AiRegistry {
    const module: AiModule = {
      think: () => undefined,
      onEvent: ({ self }, { name, a, b }) => {
        heard.push([self, name, a, b]);
      },
    };
    return { "test-pilot": module, priority: module };
  }

  /** A priority AI whose first think never comes. */
  const quietAi = (): AiComponent => createPriorityAi("pirate", 1_000_000_000);

  it("tells the launcher first and then the target, and names the launcher as the aggressor", () => {
    const { scene, viper, python } = duel();
    viper.ai = quietAi();
    python.ai = quietAi();
    const heard: Heard[] = [];

    requestMissileLaunch(scene.world, launchOf(viper, python));
    stepWorldOnce(scene, recorder(heard));

    const missile = missilesOf(scene.world)[0]?.id;
    expect(heard).toEqual([
      [viper.id, "shipFiredMissile", missile, python.id],
      [python.id, "shipAttackedWithMissile", missile, viper.id],
    ]);
    expect(primaryAggressor(python.ai)).toBe(viper.id);
    expect(primaryAggressor(viper.ai)).toBe(NO_ENTITY);
  });

  it("tells only the target of a launch by the player, its aggressor", () => {
    const { scene, python } = duel();
    python.ai = quietAi();
    const heard: Heard[] = [];

    requestMissileLaunch(scene.world, {
      launcherId: PLAYER_ID,
      targetId: python.id,
      missileKey: "EQ_MISSILE",
    });
    stepWorldOnce(scene, recorder(heard));

    const missile = missilesOf(scene.world)[0]?.id;
    expect(heard).toEqual([
      [python.id, "shipAttackedWithMissile", missile, PLAYER_ID],
    ]);
    expect(primaryAggressor(python.ai)).toBe(PLAYER_ID);
  });

  it("tells only the launcher of a launch at the player", () => {
    const { scene, viper } = duel();
    viper.ai = quietAi();
    const heard: Heard[] = [];

    requestMissileLaunch(scene.world, {
      launcherId: viper.id,
      targetId: PLAYER_ID,
      missileKey: "EQ_MISSILE",
    });
    stepWorldOnce(scene, recorder(heard));

    const missile = missilesOf(scene.world)[0]?.id;
    expect(heard).toEqual([[viper.id, "shipFiredMissile", missile, PLAYER_ID]]);
  });

  it("changes nothing in the main station's record when the station is the target", () => {
    const { scene, viper } = duel();
    viper.position = add(layout.station.position, vec(0, 0, 10_000));
    const before = structuredClone(scene.world.station);

    launchAndStep(scene, {
      launcherId: viper.id,
      targetId: MAIN_STATION_ID,
      missileKey: "EQ_MISSILE",
    });

    expect(scene.world.station).toEqual(before);
  });

  it("makes a real pilot take the missile as its target in the step of the launch", () => {
    const { scene, viper, python } = duel();
    python.ai = createPriorityAi("pirate", 0);
    // Its first behaviour, about a second after its start, chooses the events
    // it hears.
    stepMissiles(scene, 100);

    const { missile, events } = launchAndStep(scene, launchOf(viper, python));

    expect(python.nav.targetId).toBe(missile.id);
    expect(events.filter(({ kind }) => kind === "aiFaulted")).toEqual([]);
  });

  it("gives the missile its target's position as its destination, not its own", () => {
    // Todo 2026-12-22-new-ship-destination-default: `spawnEntity` starts a
    // ship with its own position, and the launch must overwrite it.
    const { scene, viper, python } = duel();
    const { missile } = launchAndStep(scene, launchOf(viper, python));
    expect(missile.nav.destination).toEqual(python.position);
    expect(missile.nav.destination).not.toEqual(missile.position);
  });
});

describe("a launch asked for by an event handler", () => {
  /**
   * A pilot that answers every event with one more launch at `target`;
   * `answered` lists the events that led to an open request.
   */
  function answering(
    world: World,
    target: EntityId,
  ): { registry: AiRegistry; answered: AiEventName[] } {
    const answered: AiEventName[] = [];
    const onEvent: AiModule["onEvent"] = ({ self }, { name }) => {
      requestMissileLaunch(world, {
        launcherId: self,
        targetId: target,
        missileKey: "EQ_MISSILE",
      });
      if (world.missileLaunches.length > 0) answered.push(name);
    };
    return {
      registry: { "test-pilot": { think: () => undefined, onEvent } },
      answered,
    };
  }

  /** The tail of a tick: `records` as its damage, then the last deliveries. */
  function resolve(
    scene: MissileScene,
    registry: AiRegistry,
    records: readonly HitRecord[],
  ): void {
    resolveShots(
      scene.world,
      true,
      scene.player,
      scene.combat,
      [],
      undefined,
      DT,
      layout,
      registry,
      undefined,
      records,
      npcStepFactsFor(scene.options, scene.combat),
    );
  }

  /** The missiles live now and after one more step. */
  function missilesNowAndNext(
    scene: MissileScene,
    registry: AiRegistry,
  ): readonly [number, number] {
    const now = missilesOf(scene.world).length;
    stepWorldOnce(scene, registry);
    return [now, missilesOf(scene.world).length];
  }

  it("is served in the same step when the drain of the thinks delivers the event", () => {
    const { scene, viper, python } = duel();
    viper.ai = aiNever();
    const { registry, answered } = answering(scene.world, python.id);
    postAiEvent(scene.world, { to: viper.id, name: "shipAttackedOther" });
    stepWorldOnce(scene, registry);
    // Its launch is answered with a second request, which the next case drops.
    expect(answered).toEqual(["shipAttackedOther", "shipFiredMissile"]);
    expect(missilesOf(scene.world)).toHaveLength(1);
  });

  it("is dropped in the drain that follows the launches", () => {
    const { scene, viper, python } = duel();
    viper.ai = aiNever();
    const { registry, answered } = answering(scene.world, python.id);
    requestMissileLaunch(scene.world, launchOf(viper, python));
    stepWorldOnce(scene, registry);
    expect(answered).toEqual(["shipFiredMissile"]);
    expect(scene.world.missileLaunches).toEqual([]);
    expect(missilesNowAndNext(scene, registry)).toEqual([1, 1]);
  });

  it("is dropped in the last drain of the tick (drainAiEventsNow)", () => {
    const { scene, viper, python } = duel();
    viper.ai = aiNever();
    const { registry, answered } = answering(scene.world, python.id);
    stepWorldOnce(scene, registry);
    postAiEvent(scene.world, { to: viper.id, name: "shipAttackedOther" });
    resolve(scene, registry, []);
    expect(answered).toEqual(["shipAttackedOther"]);
    expect(scene.world.missileLaunches).toEqual([]);
    expect(missilesNowAndNext(scene, registry)).toEqual([0, 0]);
  });

  it("is dropped when the event is delivered inside a hit (deliverAiEventNow)", () => {
    // The Viper hits the clean Python, and the officer beside them hears of
    // the offence at once. Neither ship has an AI, so nothing is queued and
    // the last drain has nothing to do.
    const { scene, viper, python } = duel();
    const officer = spawnShip(scene.world, {
      specKey: "viper",
      position: add(LAUNCHER_AT, vec(2_000, 0, 0)),
      radius: hullRadius("viper"),
      steered: true,
    });
    officer.scanClass = "CLASS_POLICE";
    const { registry, answered } = answering(scene.world, viper.id);
    stepWorldOnce(scene, registry);
    resolve(scene, registry, [
      {
        kind: "laser",
        source: viper.id,
        target: python.id,
        amount: 1,
        sourcePosition: viper.position,
      },
    ]);
    expect(answered).toEqual(["offenceCommittedNearby"]);
    expect(scene.world.missileLaunches).toEqual([]);
    expect(missilesNowAndNext(scene, registry)).toEqual([0, 0]);
  });
});

describe("isCraftKind", () => {
  it("answers for every entity kind: a ship and a missile are craft", () => {
    const expected: Readonly<Record<EntityKind, boolean>> = {
      ship: true,
      station: false,
      cargo: false,
      missile: true,
      wreckage: false,
    };
    const answers = Object.fromEntries(
      ENTITY_KINDS.map((kind) => [kind, isCraftKind(kind)]),
    );
    expect(answers).toEqual(expected);
  });
});
