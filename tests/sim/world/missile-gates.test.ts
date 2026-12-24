// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The gates a missile passes as a body (Phase 35, AI-06, CBT-22, plan 35-13):
 * the fuse of 0.25 s in every place that asks whether a body can collide
 * (`ShipEntity.m:1858-1876`), and the places that treat a missile as a ship
 * once it is live. Every case but the rule's own steps the whole world and
 * reads what it left; the masses, the radii and the hulls are the compiled ones.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { playerLaserRay } from "../../../src/sim/combat/aim.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import {
  add,
  identity,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import {
  MISSILE_FUSE_TICKS,
  canCollide,
} from "../../../src/sim/world/entity.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { BEHAVIOUR_IDS, ENTITY_KINDS } from "../../../src/sim/world/ids.js";
import type { EntityKind } from "../../../src/sim/world/ids.js";
import type { MissileLaunchRequest } from "../../../src/sim/world/missile-launch.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  launchAndStep,
  missileWorld,
  stepMissiles,
} from "../../helpers/missile-scenario.js";
import type {
  MissilePlacement,
  MissileScene,
} from "../../helpers/missile-scenario.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import {
  FACING_PLUS_Z,
  aiNever,
  hullRadius,
  layout,
  spawnShip,
} from "../npc/world-support.js";

const { config } = laveFixture();

/** Where a launcher stands: 5 km beside the player, its nose along +Z. */
const LAUNCHER_AT = add(FAR, vec(5_000, 0, 0));

/** The last step a missile's fuse sleeps through, and the first one it is live in. */
const EDGE = [
  [MISSILE_FUSE_TICKS - 1, false],
  [MISSILE_FUSE_TICKS, true],
] as const;

describe("canCollide of a missile (ShipEntity.m:1870-1873)", () => {
  it("should be a quarter of a second of fixed steps", () => {
    expect(MISSILE_FUSE_TICKS).toBe(30);
    expect(MISSILE_FUSE_TICKS * DT).toBeCloseTo(0.25, 12);
  });

  it("should be NO for the 29 steps after the launch and YES from the 30th", () => {
    const scene = missileWorld();
    const { missile } = launchAndStep(scene, npcLaunch(scene));
    const launchedAt = scene.player.tick;

    const live = Array.from({ length: 241 }, (_, age) => age).filter((age) =>
      canCollide(missile, launchedAt + age),
    );

    expect(live).toEqual(Array.from({ length: 211 }, (_, i) => i + 30));
  });

  it("should leave a ship, a pod and a wreck as they were, whatever their age", () => {
    const world = createWorld(1);
    const ship = spawnBody(world, "ship", 0);
    const pod = spawnBody(world, "cargo", 0);
    const wreck = spawnBody(world, "wreckage", 0);

    for (let age = 0; age <= 60; age += 1) {
      expect(canCollide(ship, age)).toBe(true);
      expect(canCollide(pod, age)).toBe(true);
      expect(canCollide(wreck, age)).toBe(false);
    }
  });

  it("should answer as before the fuse for every body that is no missile", () => {
    const body = fc.record({
      kind: fc.constantFrom(
        ...ENTITY_KINDS.filter((kind) => kind !== "missile"),
      ),
      behaviour: fc.constantFrom(...BEHAVIOUR_IDS),
      dead: fc.boolean(),
      spawnTick: fc.nat(),
    });
    fc.assert(
      fc.property(fc.array(body), fc.nat(), (bodies, tick) => {
        const world = createWorld(1);
        for (const { kind, behaviour, dead, spawnTick } of bodies) {
          const entity = spawnBody(world, kind, spawnTick);
          entity.nav.behaviour = behaviour;
          entity.dead = dead;
        }

        // The rule before the fuse, spelled out.
        expect(
          world.store.live.map((entity) => canCollide(entity, tick)),
        ).toEqual(
          bodies.map(
            ({ kind, behaviour, dead }) =>
              !dead && kind !== "wreckage" && behaviour !== "TRACTORED",
          ),
        );
      }),
      { seed: 20263513, numRuns: 200 },
    );
  });
});

describe("the fuse in the proximity pass (ShipEntity.m:6098-6146)", () => {
  /**
   * A steered Python after the step in which a missile 60 m from it is `age`
   * ticks old, with `mass` in the missile's flight row when it is given.
   */
  function pythonNear(
    age: number,
    mass?: number,
  ): { python: Entity; missile: Entity } {
    const base = missileWorld();
    const scene: MissileScene = {
      ...base,
      options: {
        ...base.options,
        npcFlight: (base.options.npcFlight ?? []).map((row) =>
          row.specKey === "missile" && mass !== undefined
            ? { ...row, mass }
            : row,
        ),
      },
    };
    const request = npcLaunch(scene);
    const python = scene.world.store.get(request.targetId);
    if (python === undefined) throw new Error("no target");
    python.ai = aiNever();
    const missile = launchedBefore(scene, request, age, {
      position: add(python.position, vec(60, 0, 0)),
      nose: vec(0, 0, 1),
      speed: 0,
    });
    stepMissiles(scene, 1);
    return { python, missile };
  }

  it.each(EDGE)(
    "should raise an alert %i ticks after the launch: %s",
    (age, live) => {
      const { python, missile } = pythonNear(age, 3_000);

      expect(python.steer.proximityAlert).toBe(live ? missile.id : 0);
    },
  );

  it("should raise none for the missile's own mass, below 2,000 kg", () => {
    const { python } = pythonNear(MISSILE_FUSE_TICKS);

    expect(python.steer.proximityAlert).toBe(0);
  });

  it("should never alarm the missile, which has no pilot (ShipEntity.m:6116)", () => {
    const { missile } = pythonNear(MISSILE_FUSE_TICKS);

    expect(missile.steer.proximityAlert).toBe(0);
  });
});

describe("the fuse in the shots and the contacts of a full step", () => {
  it.each(EDGE)(
    "should stop the player's laser %i ticks after the launch: %s",
    (age, live) => {
      const scene = missileWorld();
      const request = npcLaunch(scene);
      const missile = launchedBefore(scene, request, age, {
        position: add(FAR, vec(0, 0, -5_000)),
        nose: vec(0, 0, -1),
        speed: 0,
      });
      const behind = park(
        scene,
        "python",
        add(missile.position, vec(0, 0, -500)),
      );
      takeAim(scene, missile, 1_000);

      const events = fireOnce(scene);

      expect(ofKind(events, "laserFired")).toHaveLength(1);
      expect(ofKind(events, "shipHit").map(({ target }) => target)).toEqual([
        live ? missile.id : behind.id,
      ]);
    },
  );

  it.each(EDGE)(
    "should end a missile in the planet's surface %i ticks after the launch: %s",
    (age, live) => {
      const scene = missileWorld();
      const missile = launchedBefore(scene, npcLaunch(scene), age, {
        position: add(layout.planet.position, vec(layout.planet.radius, 0, 0)),
        nose: vec(1, 0, 0),
        speed: 0,
      });

      const events = stepMissiles(scene, 1);

      expect(ofKind(events, "missileDestroyed")).toHaveLength(live ? 1 : 0);
      expect(scene.world.store.get(missile.id)).toBe(
        live ? undefined : missile,
      );
    },
  );
});

// Helpers

/** A body of `kind` at rest, without a role in the scene. */
function spawnBody(world: World, kind: EntityKind, spawnTick: number): Entity {
  const spawned = spawnEntity(
    world,
    {
      kind,
      specKey: "viper",
      scanClass: "CLASS_NEUTRAL",
      position: LAUNCHER_AT,
      orientation: identity(),
      radius: 10,
    },
    spawnTick,
  );
  if (!spawned.ok) throw new Error(spawned.reason);
  return spawned.entity;
}

/** A parked ship, with the energy a hit would take from. */
function park(
  scene: MissileScene,
  specKey: string,
  position: Vec3,
  energy = 200,
): Entity {
  const ship = spawnShip(scene.world, {
    specKey,
    position,
    orientation: FACING_PLUS_Z,
    radius: hullRadius(specKey),
  });
  ship.maxEnergy = energy;
  ship.energy = energy;
  return ship;
}

/** A parked Viper that launches at a parked Python 12 km ahead of it. */
function npcLaunch(
  scene: MissileScene,
  missileKey: MissileLaunchRequest["missileKey"] = "EQ_MISSILE",
): MissileLaunchRequest {
  const viper = park(scene, "viper", LAUNCHER_AT);
  const python = park(scene, "python", add(LAUNCHER_AT, vec(0, 0, 12_000)));
  return { launcherId: viper.id, targetId: python.id, missileKey };
}

/**
 * Launch a missile and stop the world just before the step in which it is `age`
 * ticks old, set down at `pose` without the launch's drift, its AI asleep.
 */
function launchedBefore(
  scene: MissileScene,
  request: MissileLaunchRequest,
  age: number,
  pose: MissilePlacement,
): Entity {
  const { missile } = launchAndStep(scene, request, age);
  missile.position = { ...pose.position };
  missile.orientation = quatFromUnitVectors(vec(0, 0, -1), pose.nose);
  missile.speed = pose.speed;
  missile.velocity = vec(0, 0, 0);
  missile.nav.desiredSpeed = pose.speed;
  missile.nav.behaviour = "IDLE";
  if (missile.ai !== null) missile.ai.wakeTick = 0;
  return missile;
}

const noseOf = ({ orientation }: Pick<Entity, "orientation">): Vec3 =>
  rotate(orientation, vec(0, 0, -1));

/** Put the player `distance` behind `body`, its fore laser along the body's nose. */
function takeAim(scene: MissileScene, body: Entity, distance: number): void {
  const { player } = scene;
  player.orientation = { ...body.orientation };
  const mount = playerLaserRay(
    vec(0, 0, 0),
    player.orientation,
    "fore",
    "EQ_WEAPON_PULSE_LASER",
  ).origin;
  player.position = sub(
    sub(body.position, scale(noseOf(body), distance)),
    mount,
  );
}

/** One step of the whole simulation with the fire key held. */
function fireOnce(scene: MissileScene): SimEvent[] {
  return stepSim(
    scene.player,
    scene.world,
    layout,
    config,
    { ...ZERO_INTENT, fire: true },
    [],
    DT,
    scene.options,
    scene.combat,
  );
}

const ofKind = <K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] =>
  events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );
