// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The gates a missile passes as a body (Phase 35, AI-06, CBT-22, plan 35-13):
 * the fuse of 0.25 s in every place that asks whether a body can collide
 * (`ShipEntity.m:1858-1876`), and the places that treat a missile as a ship
 * once it is live. Every case but the rule's own steps the whole world and
 * reads what it left; the masses, the radii and the hulls are the compiled ones.
 *
 * And the ends of a missile that something else decides, for a missile of the
 * player and of an NPC (plan 35-21): it is shot down by a laser, it touches a
 * hull before its first look, or it meets the planet or the sun. None of them
 * is a blast (D-02 of
 * `.planning/phases/35-missile-flight-and-blast/35-CONTEXT.md`). The ends that
 * the missile's own AI decides are in `./missile-ends.test.ts`; the two files
 * together cover every end.
 *
 * Each of the seven gates that the phase opens for a missile has one case whose
 * title begins with "gate: " and its name.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { writeConstructorState } from "../../../src/sim/ai/priority/state.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import { npcLaserRay, playerLaserRay } from "../../../src/sim/combat/aim.js";
import { stellarContacts } from "../../../src/sim/combat/stellar.js";
import type { ShotRequest } from "../../../src/sim/combat/step.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import {
  add,
  dot,
  identity,
  length,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { escortCoordinates } from "../../../src/sim/npc/escort.js";
import { playerCollisionRadius, statsFor } from "../../../src/sim/npc/stats.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import {
  MISSILE_FUSE_TICKS,
  canCollide,
} from "../../../src/sim/world/entity.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { groupMemberIdsOf } from "../../../src/sim/world/escort-order.js";
import { addGroupMember } from "../../../src/sim/world/group-members.js";
import {
  BEHAVIOUR_IDS,
  ENTITY_KINDS,
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId, EntityKind } from "../../../src/sim/world/ids.js";
import { npcContacts } from "../../../src/sim/world/contacts.js";
import { missilePoseOf } from "../../../src/sim/world/missile-ends.js";
import type { MissilePose } from "../../../src/sim/world/missile-ends.js";
import { MISSILE_THROW_SPEED } from "../../../src/sim/world/missile-launch.js";
import type { MissileLaunchRequest } from "../../../src/sim/world/missile-launch.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  launchAndStep,
  missileWorld,
  missilesOf,
  placeMissile,
  stepMissiles,
  stepWithEnds,
  stepWithRegistry,
} from "../../helpers/missile-scenario.js";
import type {
  MissilePlacement,
  MissileScene,
} from "../../helpers/missile-scenario.js";
import { factsForcing, fireOnce } from "../../helpers/repop-fire.js";
import type { Forced } from "../../helpers/repop-fire.js";
import { FAR, spawnPiece } from "../../helpers/scoop-scenario.js";
import {
  FACING_PLUS_Z,
  aiNever,
  flyTo,
  hullRadius,
  layout,
  spawnShip,
} from "../npc/world-support.js";

const { config } = laveFixture();

/** Where a launcher stands: 5 km beside the player, its nose along +Z. */
const LAUNCHER_AT = add(FAR, vec(5_000, 0, 0));

/** Where a second ship stands, 5 km above the player. */
const RAMMED_AT = add(FAR, vec(0, 5_000, 0));

/** In the player's sights, 2 km ahead of it. */
const IN_SIGHT: MissilePlacement = {
  position: add(FAR, vec(0, 0, -2_000)),
  nose: vec(0, 0, -1),
  speed: 0,
};

const FRAME = portFrame(layout, 0);

/** On the axis of the station's slot, 40 m past its mouth, nose inwards. */
const IN_SLOT: MissilePlacement = {
  position: add(FRAME.origin, scale(FRAME.k, -40)),
  nose: scale(FRAME.k, -1),
  speed: 0,
};

/** The gates whose cap counts the leaders of the light pirate packs. */
const LIGHT_PACKS: Forced = {
  incoming: ["pirateLightPacks", "pirateLightPacksReturn"],
};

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

      const events = pressFire(scene);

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

describe("the edge of the fuse in the gates of a ship", () => {
  it.each(EDGE)(
    "should touch a parked hull %i ticks after the launch: %s",
    (age, live) => {
      const scene = missileWorld();
      const request = npcLaunch(scene);
      const adder = park(scene, "adder", RAMMED_AT);
      const missile = launchedBefore(scene, request, age, inside(adder));

      const events = stepMissiles(scene, 1);

      expect(new Set(scrapesBetween(events, adder, missile))).toEqual(
        new Set(live ? [adder.id, missile.id] : []),
      );
      expect(length(adder.velocity) > 0).toBe(live);
    },
  );

  it.each(EDGE)(
    "should be locked by the ident system %i ticks after the launch: %s",
    (age, live) => {
      const scene = missileWorld();
      const missile = launchedBefore(scene, npcLaunch(scene), age, IN_SIGHT);

      const events = pressIdent(scene);

      expect(ofKind(events, "identLocked")).toEqual(
        live ? [{ kind: "identLocked", specKey: "missile" }] : [],
      );
      expect(scene.combat.identTarget).toBe(live ? missile.id : NO_ENTITY);
    },
  );

  it.each(EDGE)(
    "should be taken in by the station %i ticks after the launch: %s",
    (age, live) => {
      const scene = stationScene();
      const missile = launchedBefore(scene, npcLaunch(scene), age, IN_SLOT);

      const events = stepMissiles(scene, 1);

      expect(scene.world.store.get(missile.id)).toBe(
        live ? undefined : missile,
      );
      expect(events).toEqual(
        live ? [{ kind: "entityRemoved", id: missile.id }] : [],
      );
    },
  );
});

describe("the hull of a missile (ShipEntity.m:11020-11152)", () => {
  it("should not hit the ship that launches it through its own hull", () => {
    const scene = missileWorld();
    const launcher = park(scene, "python", LAUNCHER_AT);
    const target = park(scene, "python", add(LAUNCHER_AT, vec(0, 0, 12_000)));
    const { missile } = launchAndStep(scene, {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    });
    // Set down behind the launcher, it flies the whole length of the hull.
    missile.position = sub(launcher.position, vec(0, 0, launcher.radius));
    const at = { ...launcher.position };

    const events = stepMissiles(scene, 60);

    expect(missile.position.z - at.z).toBeGreaterThan(launcher.radius);
    expect(ofKind(events, "shipHit")).toEqual([]);
    expect(launcher.position).toEqual(at);
    expect(scene.world.store.get(missile.id)).toBe(missile);
  });

  it("gate: collision, should ram a parked ship before its trigger, by the masses and without a blast", () => {
    const { scene, request, missile, events } =
      ramBeforeTheFirstLook(viperAtPython);
    const target = scene.world.store.get(request.targetId);
    if (target === undefined) throw new Error("the target is gone");
    const { npcFlight = [] } = scene.options;
    const massOf = ({ specKey }: Entity): number =>
      npcFlight.find((row) => row.specKey === specKey)?.mass ?? Number.NaN;

    const hits = ofKind(events, "shipHit");

    expect(hits).toEqual([
      expect.objectContaining({ target: missile.id, source: target.id }),
      expect.objectContaining({ target: target.id, source: missile.id }),
    ]);
    const [onMissile, onTarget] = hits.map(({ amount }) => amount);
    // Each side takes the other's mass times the same closing speed squared.
    expect((onMissile ?? 0) / (onTarget ?? 0)).toBeCloseTo(
      massOf(target) / massOf(missile),
      3,
    );
    expect(onTarget).toBeLessThan(10);
    expect(target.energy).toBeCloseTo(200 - (onTarget ?? 0), 9);
    expect(ofKind(events, "missileDetonated")).toEqual([]);
    expect(ofKind(events, "missileDestroyed")).toHaveLength(1);
  });

  it("should not ram the ship it detonates against in the same step", () => {
    const { scene, adder, missile } = overlapping();

    const events = stepWithEnds(scene, new Map([[missile.id, "detonate"]]));

    expect(ofKind(events, "missileDetonated")).toHaveLength(1);
    // The blast strikes the ship; a ram would strike both, once more.
    expect(scrapesBetween(events, adder, missile)).toEqual([adder.id]);
  });

  /** What destroys the overlapping missile in the step of the overlap. */
  type Cause = "laser" | "blast" | "heat";

  /** One step in which `cause` meets the overlapping missile. */
  function struck(
    cause: Cause,
    options: { readonly energy?: number; readonly collisions?: boolean } = {},
  ): { adder: Entity; missile: Entity; events: readonly SimEvent[] } {
    const { energy = 5, collisions = true } = options;
    const { scene, adder, missile, lower } = overlapping(collisions);
    missile.maxEnergy = energy;
    missile.energy = energy;
    if (cause === "heat") {
      missile.energy = 1;
      missile.temperature = 300;
    }
    const events =
      cause === "blast"
        ? stepWithEnds(scene, new Map([[lower.id, "detonate"]]))
        : stepWithRegistry(
            scene,
            AI_REGISTRY,
            cause === "laser" ? [shotAt(missile)] : [],
          );
    return { adder, missile, events };
  }

  it.each(["laser", "blast", "heat"] as const)(
    "should leave the ship alone that it overlaps when a %s destroys it first",
    (cause) => {
      const { adder, missile, events } = struck(cause);
      const apart = struck(cause, { collisions: false });

      expect(
        ofKind(events, "missileDestroyed").map(({ position }) => position),
      ).toContainEqual(missile.position);
      expect(scrapesBetween(events, adder, missile)).toEqual([]);
      expect(events).toEqual(apart.events);
      expect(adder.position).toEqual(RAMMED_AT);
      expect(adder.velocity).toEqual(apart.adder.velocity);
      expect(adder.energy).toBe(apart.adder.energy);
    },
  );

  it("should ram the ship when the laser leaves it alive", () => {
    const { adder, missile, events } = struck("laser", { energy: 1_000 });

    expect(new Set(scrapesBetween(events, adder, missile))).toEqual(
      new Set([adder.id, missile.id]),
    );
    expect(adder.position).not.toEqual(RAMMED_AT);
  });

  it("should strike the player's shield by the pose from before another ship's ram", () => {
    const scene = missileWorld();
    const { player, combat } = scene;
    // A little behind the player's middle, and beside it: the ram moves the
    // player backwards past it.
    const missile = placeMissile(
      scene,
      { position: add(FAR, vec(150, 0, 0.5)), nose: vec(0, 0, 1), speed: 0 },
      npcLaunch(scene),
    );
    const rammer = park(scene, "adder", add(FAR, vec(0, 0, 45)));
    rammer.velocity = vec(0, 0, -60);
    const { fwdShield, aftShield } = combat;

    const events = stepWithEnds(scene, new Map([[missile.id, "detonate"]]));

    expect(player.position.z).toBeGreaterThan(FAR.z + 0.5);
    const hits = ofKind(events, "shipHit").filter(
      ({ target }) => target === PLAYER_ID,
    );
    expect(hits.map(({ source }) => source)).toEqual([missile.id, rammer.id]);
    expect(combat.fwdShield).toBe(fwdShield);
    expect(combat.aftShield).toBeLessThan(aftShield - (hits[0]?.amount ?? 0));
  });
});

describe("the ends of a missile decided from outside, without a blast (D-02)", () => {
  /** The middle of an end is 100 m from the hull of the ship beside it. */
  const BESIDE = 100;

  /** The reach of a blast beyond a hull: 32.5 m times the root of 180. */
  const REACH = 436;

  /** The step of the scene in which a missile is shot at. */
  const SHOT_STEP = 10;

  interface OutsideEnd {
    readonly launcher: "the player" | "an NPC";
    readonly end: string;
    /** Whose kill it is (`ShipEntity.m:7743-7765`). */
    readonly credited: "the shooter" | "the body it hit" | "nobody";
    readonly stage: Stage;
    /** In a world in which the missile ends before its first look. */
    readonly early?: true;
    /** Where the missile is put down, or how long it flies from its launch. */
    readonly from: MissilePlacement | number;
    /** The unit vector from the end to the ship beside it. */
    readonly side: Vec3;
    /** Bring the shooter behind a missile of this pose, for a shot in this step. */
    readonly shoot?: (scene: MissileScene, pose: MissilePose) => ShotRequest;
  }

  const LASER = "EQ_WEAPON_PULSE_LASER";

  /** The player shoots, 500 m behind the missile. */
  const playerShoots: OutsideEnd["shoot"] = (scene, pose) => {
    takeAim(scene, pose, 500);
    const { position, orientation } = scene.player;
    const ray = playerLaserRay(position, orientation, "fore", LASER);
    return { shooter: PLAYER_ID, ray, laser: LASER };
  };

  /** A second NPC shoots, 500 m behind the missile. */
  const hunterShoots: OutsideEnd["shoot"] = (scene, pose) => {
    const at = sub(pose.position, scale(noseOf(pose), 500));
    const hunter = park(scene, "viper", at);
    hunter.orientation = { ...pose.orientation };
    hunter.ai = neverThinks();
    const ray = npcLaserRay(hunter, { laser: LASER, offset: vec(0, 0, 0) });
    if (ray === null) throw new Error("the hunter has no laser");
    return { shooter: hunter.id, ray, laser: LASER };
  };

  /** Nose down at 750 m/s, 100 m above `body` on its side of +X. */
  const downOn = (body: {
    readonly position: Vec3;
    readonly radius: number;
  }): MissilePlacement => ({
    position: add(body.position, vec(body.radius + 100, 0, 0)),
    nose: vec(-1, 0, 0),
    speed: 750,
  });

  const npcAtPython: Stage = (worldSeed) => {
    const scene = missileWorld({ worldSeed });
    return { scene, request: npcLaunch(scene) };
  };

  const OUTWARD = normalizeVec(vec(1, 0, 1));
  const ABEAM = vec(1, 0, 0);

  const ENDS: readonly OutsideEnd[] = [
    {
      launcher: "the player",
      end: "by the laser of a second NPC",
      credited: "the shooter",
      stage: playerAtPython(12_000),
      from: 240,
      side: ABEAM,
      shoot: hunterShoots,
    },
    {
      launcher: "an NPC",
      end: "by the player's laser",
      credited: "the shooter",
      stage: npcAtPython,
      from: 240,
      side: ABEAM,
      shoot: playerShoots,
    },
    {
      launcher: "the player",
      end: "by a parked hull before its first look",
      credited: "the body it hit",
      stage: playerAtPython(NEAR),
      early: true,
      from: 2,
      side: ABEAM,
    },
    {
      launcher: "an NPC",
      end: "by the player's hull before a first look",
      credited: "the body it hit",
      stage: viperAtPlayer,
      early: true,
      from: 2,
      side: ABEAM,
    },
    ...(["the player", "an NPC"] as const).flatMap((launcher) =>
      (["planet", "sun"] as const).map((body) => ({
        launcher,
        end: `by the ${body}`,
        credited: "nobody" as const,
        stage: launcher === "the player" ? playerAtPython(12_000) : npcAtPython,
        from: downOn(layout[body]),
        side: OUTWARD,
      })),
    ),
  ];

  /** A scene of an end that is stepped tick by tick, every ship an ear. */
  interface Watched extends Staged {
    readonly missile?: Entity;
    /** Who heard of a kill, and of whose. */
    readonly heard: readonly (readonly [EntityId, EntityId | undefined])[];
    readonly step: (shots?: readonly ShotRequest[]) => SimEvent[];
  }

  /**
   * The scene of `row` in flight, or, in a world without the missile, after as
   * many ticks. From here on no ship acts, but each hears of its kills.
   */
  function begin(
    { stage, from }: OutsideEnd,
    worldSeed: number,
    launched = true,
  ): Watched {
    const { scene, request } = stage(worldSeed);
    let missile: Entity | undefined;
    if (!launched) stepMissiles(scene, typeof from === "number" ? from : 31);
    else if (typeof from === "number")
      missile = launchAndStep(scene, request, from).missile;
    else missile = placeMissile(scene, from, request);

    for (const body of scene.world.store.live) {
      if (body.kind === "ship") body.ai = neverThinks();
    }
    const heard: [EntityId, EntityId | undefined][] = [];
    const { priority } = AI_REGISTRY;
    const registry: AiRegistry = {
      ...AI_REGISTRY,
      priority: {
        ...priority,
        onEvent: (ctx, event) => {
          if (ctx.self === missile?.id) priority.onEvent?.(ctx, event);
          else if (event.name === "shipKilledOther")
            heard.push([ctx.self, event.a]);
        },
      },
    };
    return {
      scene,
      request,
      ...(missile === undefined ? {} : { missile }),
      heard,
      step: (shots) => stepWithRegistry(scene, registry, shots),
    };
  }

  /** The step in which the missile of `row` ends, counted from 1, and where. */
  function endOf(
    row: OutsideEnd,
    worldSeed: number,
  ): { step: number; at: Vec3 } {
    const { missile, scene, step } = begin(row, worldSeed);
    if (missile === undefined) throw new Error("no missile");
    for (let i = 1; i <= 240; i += 1) {
      const shot =
        i === SHOT_STEP ? row.shoot?.(scene, missilePoseOf(missile)) : null;
      step(shot ? [shot] : []);
      if (missile.dead) return { step: i, at: { ...missile.position } };
    }
    throw new Error("the missile still flies");
  }

  it("should be 4 for each launcher", () => {
    expect(ENDS).toHaveLength(8);
    expect(new Set(ENDS.map(({ launcher, end }) => launcher + end)).size).toBe(
      8,
    );
  });

  it.each(ENDS)(
    "should end a missile of $launcher $end, a kill of $credited",
    (row) => {
      const worldSeed = row.early
        ? ramBeforeTheFirstLook(row.stage).worldSeed
        : 1;
      const last = endOf(row, worldSeed);
      const radius = hullRadius("viper");
      const besideIt = add(last.at, scale(row.side, BESIDE + radius));

      const live = begin(row, worldSeed);
      const twin = begin(row, worldSeed, false);
      const { scene, missile } = live;
      if (missile === undefined) throw new Error("no missile");
      expect(twin.scene.player.tick).toBe(scene.player.tick);
      const [bystander, alone] = [live, twin].map((watched) =>
        park(watched.scene, "viper", besideIt),
      );
      if (bystander === undefined || alone === undefined) {
        throw new Error("no ship beside the end");
      }
      const standing = { ...scene.combat.standing };

      const events: SimEvent[] = [];
      let shooter: EntityId | undefined;
      for (let i = 1; i <= last.step; i += 1) {
        expect(missile.dead).toBe(false);
        const shots = [live, twin].map((watched) => {
          if (i !== SHOT_STEP || row.shoot === undefined) return [];
          return [row.shoot(watched.scene, missilePoseOf(missile))];
        });
        shooter ??= shots[0]?.[0]?.shooter;
        events.push(...live.step(shots[0]));
        twin.step(shots[1]);
        expect(bystander.energy).toBe(alone.energy);
      }

      // One end, without a blast, beside a ship that a blast would have reached.
      expect(ofKind(events, "missileDestroyed")).toEqual([
        {
          kind: "missileDestroyed",
          position: missile.position,
          forward: noseOf(missile),
        },
      ]);
      expect(ofKind(events, "missileDetonated")).toEqual([]);
      expect(scene.world.store.get(bystander.id)).toBe(bystander);
      expect(length(sub(bystander.position, missile.position))).toBeLessThan(
        REACH,
      );

      // The kill is whose hit it was, and nobody else's.
      const credited = {
        "the shooter": shooter,
        "the body it hit": live.request.targetId,
        nobody: undefined,
      }[row.credited];
      const ofPlayer = credited === PLAYER_ID;
      const kills = standing.kills + (ofPlayer ? 1 : 0);
      expect(
        ofKind(events, "shipHit")
          .filter(({ target }) => target === missile.id)
          .map(({ source }) => source),
      ).toEqual(row.credited === "nobody" ? [] : [credited]);
      expect(live.heard).toEqual(
        row.credited === "nobody" || ofPlayer ? [] : [[credited, missile.id]],
      );
      expect(scene.combat.standing).toEqual({ ...standing, kills });
      expect(ofKind(events, "killRewarded")).toEqual(
        ofPlayer
          ? [{ kind: "killRewarded", decicredits: 0, counted: true, kills }]
          : [],
      );

      // The world runs on without it.
      const after: SimEvent[] = [];
      for (let i = 0; i <= 120; i += 1) {
        expect(scene.world.store.get(missile.id)).toBeUndefined();
        expect(scene.world.missileEnds).toEqual([]);
        expect(scene.world.missileLaunches).toEqual([]);
        expect(bystander.energy).toBe(alone.energy);
        after.push(...live.step());
        twin.step();
      }
      expect(
        after.filter(({ kind }) => /^missile|^aiFaulted$/.test(kind)),
      ).toEqual([]);

      // A blast at the same place would have hurt that ship.
      const blast = begin(row, worldSeed);
      const struck = park(blast.scene, "viper", besideIt);
      if (blast.missile === undefined) throw new Error("no missile");
      for (let i = 1; i < last.step; i += 1) blast.step();
      const detonation = stepWithEnds(
        blast.scene,
        new Map([[blast.missile.id, "detonate"]]),
      );
      expect(ofKind(detonation, "missileDetonated")).toHaveLength(1);
      expect(struck.energy).toBeLessThan(bystander.energy - 10);
    },
  );

  it("should be nobody's kill when the missile rams the main station", () => {
    const scene = stationScene();
    const { station } = layout;
    const missile = placeMissile(
      scene,
      {
        // Behind the station, on the far side of its slot.
        position: sub(station.position, scale(FRAME.k, station.radius + 100)),
        nose: FRAME.k,
        speed: 750,
      },
      npcLaunch(scene),
    );
    const standing = { ...scene.combat.standing };
    const health = { ...scene.world.staticHealth };

    const { events } = flyToEnd(scene, missile, 2);

    expect(ofKind(events, "missileDestroyed")).toHaveLength(1);
    expect(ofKind(events, "missileDetonated")).toEqual([]);
    expect(ofKind(events, "shipHit")).toEqual([
      expect.objectContaining({ target: missile.id, source: MAIN_STATION_ID }),
    ]);
    expect(ofKind(events, "killRewarded")).toEqual([]);
    expect(scene.combat.standing).toEqual(standing);
    expect(scene.world.staticHealth).toEqual(health);
  });

  it("should be a ram or a blast, never both, for a missile launched 300 m from its target (D-03)", () => {
    const outcomes = Array.from({ length: 20 }, (_, i) => {
      const { scene, request } = viperAtPython(i + 1);
      const { missile } = launchAndStep(scene, request);

      const { events } = flyToEnd(scene, missile, 5);

      // Only a ram hits the missile itself; a blast hits the target alone.
      const ram = ofKind(events, "shipHit").some(
        ({ target, source }) =>
          target === missile.id && source === request.targetId,
      );
      const blast = ofKind(events, "missileDetonated").length > 0;
      expect({ worldSeed: i + 1, ram, blast }).toEqual({
        worldSeed: i + 1,
        ram,
        blast: !ram,
      });
      return ram;
    });

    // It can see both.
    expect(new Set(outcomes)).toEqual(new Set([true, false]));
  });

  it("should kill a player without shields by the ram alone (D-09)", () => {
    const { missile, events } = ramBeforeTheFirstLook((worldSeed) => {
      const staged = viperAtPlayer(worldSeed);
      const { combat } = staged.scene;
      combat.fwdShield = 0;
      combat.aftShield = 0;
      combat.energy = 1;
      return staged;
    });

    expect(ofKind(events, "playerDestroyed").map(({ cause }) => cause)).toEqual(
      [{ damage: "scrape", missile: "other" }],
    );
    expect(
      ofKind(events, "shipHit").filter(({ target }) => target === PLAYER_ID),
    ).toEqual([expect.objectContaining({ source: missile.id })]);
    expect(ofKind(events, "missileDetonated")).toEqual([]);
  });
});

describe("the gates of a missile in a full world", () => {
  it("gate: laser, should be hit by the player's shot when it flies in the line of fire", () => {
    const scene = missileWorld();
    const { missile } = launchAndStep(scene, npcLaunch(scene), 240);
    takeAim(scene, missile, 500);

    const events = pressFire(scene);

    expect(ofKind(events, "missileDestroyed")).toHaveLength(1);
    expect(scene.world.store.get(missile.id)).toBeUndefined();
  });

  it("gate: drift, should lose its launcher's speed and the throw by five times its own thrust", () => {
    const scene = missileWorld();
    const launcher = spawnShip(scene.world, {
      specKey: "viper",
      position: LAUNCHER_AT,
      orientation: FACING_PLUS_Z,
      radius: hullRadius("viper"),
      speed: 200,
      steered: true,
    });
    flyTo(launcher, add(LAUNCHER_AT, vec(0, 0, 100_000)), 200);
    const target = park(scene, "python", add(LAUNCHER_AT, vec(0, 0, 12_000)));
    const { missile } = launchAndStep(scene, {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    });
    const { thrust } = statsFor(scene.options.npcFlight ?? [], "missile");
    // The brake of a drifting ship, in 32-bit floats (`ShipEntity.m:5816-5823`).
    const brake = 5 * thrust * DT;
    const start = 200 + MISSILE_THROW_SPEED;

    const drifts = [length(missile.velocity)];
    for (let i = 0; i < 60; i += 1) {
      stepMissiles(scene, 1);
      drifts.push(length(missile.velocity));
    }

    const [first = Number.NaN] = drifts;
    expect(first).toBeGreaterThanOrEqual(start - brake - 1e-9);
    expect(first).toBeLessThanOrEqual(start);
    for (const [i, drift] of drifts.entries()) {
      expect(drift).toBeCloseTo(Math.max(0, first - i * brake), 3);
    }
    expect(drifts.at(-1)).toBe(0);
  });

  it("gate: ledger, should end by the blast of another missile 100 m away, without one of its own", () => {
    const scene = missileWorld();
    const request = npcLaunch(scene);
    const at = add(FAR, vec(0, 5_000, 0));
    const still = { position: at, nose: vec(0, 0, 1), speed: 0 };
    const missile = placeMissile(scene, still, request);
    const other = placeMissile(
      scene,
      { ...still, position: add(at, vec(0, 100, 0)) },
      request,
    );

    const events = stepWithEnds(scene, new Map([[other.id, "detonate"]]));

    expect(
      ofKind(events, "missileDetonated").map((event) => event.missile),
    ).toEqual([other.id]);
    expect(
      ofKind(events, "missileDestroyed").map(({ position }) => position),
    ).toEqual([missile.position]);
    expect(missilesOf(scene.world)).toEqual([]);
    expect(ofKind(stepMissiles(scene, 120), "missileDetonated")).toEqual([]);
  });

  it("gate: kill, should leave its event and its wreckage at the place of its end", () => {
    // Half of the hull's box, and the 3 m that a piece is thrown off it.
    const HALF = vec(1.6 + 3, 1.5 + 3, 10.5 + 3);
    let pieces = 0;
    for (let worldSeed = 1; worldSeed <= 12; worldSeed += 1) {
      const scene = missileWorld({ worldSeed });
      const request = npcLaunch(scene);
      const { missile } = launchAndStep(scene, request);
      const target = scene.world.store.get(request.targetId);
      if (target === undefined) throw new Error("no target");
      target.position = add(LAUNCHER_AT, vec(0, 0, 3_000));
      // It outlives the blast, so all the wreckage is the missile's.
      target.maxEnergy = 1_000;
      target.energy = 1_000;

      const flight = flyToEnd(scene, missile, 20);

      expectBlastAt(flight, missile, target);
      expect(target.dead).toBe(false);
      const { position, orientation } = flight.before;
      for (const piece of scene.world.store.live) {
        if (piece.kind !== "wreckage") continue;
        pieces += 1;
        const offset = sub(piece.position, position);
        for (const [axis, half] of [
          [vec(1, 0, 0), HALF.x],
          [vec(0, 1, 0), HALF.y],
          [vec(0, 0, 1), HALF.z],
        ] as const) {
          const along = dot(offset, rotate(orientation, axis));
          expect(Math.abs(along)).toBeLessThanOrEqual(half);
        }
      }
    }
    expect(pieces).toBeGreaterThan(0);
  });

  it("gate: contacts, should be one contact of its own kind from its launch to its end, and none after", () => {
    const scene = missileWorld();
    const seen = (): number =>
      npcContacts(scene.world).filter(({ kind }) => kind === "missile").length;
    const request = npcLaunch(scene);
    stepMissiles(scene, 1);
    expect(seen()).toBe(0);
    const { missile } = launchAndStep(scene, request);
    expect(seen()).toBe(1);

    const { events } = flyToEnd(scene, missile, 60, () => {
      expect(seen()).toBe(1);
    });

    expect(ofKind(events, "missileDetonated")).toHaveLength(1);
    expect(seen()).toBe(0);
  });
});

describe("a missile that reaches its target with every gate open", () => {
  it("should fly its evasion from its own point while its launcher turns and leads an escort", () => {
    const scene = missileWorld();
    const { world } = scene;
    const viper = {
      specKey: "viper",
      orientation: FACING_PLUS_Z,
      radius: hullRadius("viper"),
      speed: 200,
      steered: true,
    };
    const launcher = spawnShip(world, { ...viper, position: LAUNCHER_AT });
    const course = add(LAUNCHER_AT, vec(60_000, 60_000, 60_000));
    flyTo(launcher, course, 200);
    const escort = spawnShip(world, {
      ...viper,
      position: add(LAUNCHER_AT, vec(-600, 0, -300)),
      ownerId: launcher.id,
      escortSlot: 0,
    });
    escort.nav.behaviour = "FORMATION_FORM_UP";
    const target = park(scene, "python", add(LAUNCHER_AT, vec(0, 0, -2_000)));
    const { missile } = launchAndStep(scene, {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    });
    let evading = 0;
    let above: Vec3 | undefined;

    const flight = flyToEnd(scene, missile, 60, () => {
      // The launcher hands its escort a slot in every tick, and to its missile none.
      const slot = escortCoordinates(launcher, launcher.radius, 0);
      expect(length(sub(escort.nav.destination, slot))).toBeLessThan(1e-6);
      if (missile.nav.desiredRange !== EVASION_RANGE) return;
      evading += 1;
      // The point is chosen after the move of its tick, in the pose seen here.
      above ??= add(
        missile.position,
        rotate(missile.orientation, vec(0, 1, 0)),
      );
      expect(missile.nav.destination).toEqual(above);
    });

    expect(evading * DT).toBeGreaterThanOrEqual(2);
    expect(evading * DT).toBeLessThanOrEqual(2 + DT);
    // The launcher did turn, from 55 degrees off its course.
    const onCourse = normalizeVec(sub(course, launcher.position));
    expect(dot(noseOf(launcher), onCourse)).toBeGreaterThan(0.9);
    expectBlastAt(flight, missile, target);
  });

  it("should still home, turn and detonate after the blast of another missile has hurt it", () => {
    const scene = missileWorld();
    const request = npcLaunch(scene);
    const at = add(FAR, vec(0, 5_000, 0));
    const still = { position: at, nose: vec(0, 0, 1), speed: 0 };
    const missile = placeMissile(scene, still, request);
    const other = placeMissile(
      scene,
      { ...still, position: add(at, vec(0, 1_000, 0)) },
      request,
    );
    // Its target stands 3 km away, 40 degrees off its nose.
    const angle = (40 * Math.PI) / 180;
    const target = scene.world.store.get(request.targetId);
    if (target === undefined) throw new Error("no target");
    const way = vec(Math.sin(angle), 0, Math.cos(angle));
    target.position = add(at, scale(way, 3_000));
    const offNose = (): number =>
      dot(
        noseOf(missile),
        normalizeVec(sub(target.position, missile.position)),
      );
    expect(offNose()).toBeCloseTo(Math.cos(angle), 6);
    if (missile.ai === null) throw new Error("the missile has no AI");
    missile.ai.wakeTick = scene.player.tick + 1;
    stepMissiles(scene, 10);
    expect(missile.nav.behaviour).toBe("INTERCEPT_TARGET");
    const before = offNose();
    expect(before).toBeLessThan(0.95);
    other.position = add(missile.position, vec(0, 300, 0));

    stepWithEnds(scene, new Map([[other.id, "detonate"]]));

    expect(scene.world.store.get(other.id)).toBeUndefined();
    expect(missile.energy).toBeGreaterThan(2);
    expect(missile.energy).toBeLessThan(4);
    let best = offNose();
    const flight = flyToEnd(scene, missile, 20, () => {
      best = Math.max(best, offNose());
    });
    // Less than half of the 40 degrees is left at some point of the way.
    expect(best).toBeGreaterThan(Math.cos(angle / 2));
    expectBlastAt(flight, missile, target);
  });
});

describe("the ident system and a missile (PlayerEntity.m:3699-3750)", () => {
  it("gate: ident, should keep the lock until the missile ends and then report the loss", () => {
    const scene = missileWorld();
    const missile = launchedBefore(
      scene,
      npcLaunch(scene),
      MISSILE_FUSE_TICKS,
      IN_SIGHT,
    );
    pressIdent(scene);

    const flight = stepMissiles(scene, 60);
    const lockedInFlight = scene.combat.identTarget;
    const end = stepWithEnds(scene, new Map([[missile.id, "selfDestruct"]]));

    expect(ofKind(flight, "identLost")).toEqual([]);
    expect(lockedInFlight).toBe(missile.id);
    expect(ofKind(end, "identLost")).toHaveLength(1);
    expect(scene.combat.identTarget).toBe(NO_ENTITY);
  });
});

describe("the heat of a missile (ShipEntity.m:2230-2272)", () => {
  /** A missile `height` above the sun, in a world where its kind has scoops. */
  function atTheSun(height: number): { scene: MissileScene; missile: Entity } {
    const scene = sceneWithScoops();
    const { sun } = layout;
    const missile = placeMissile(
      scene,
      {
        position: add(sun.position, vec(0, sun.radius + height, 0)),
        nose: vec(1, 0, 0),
        speed: 750,
      },
      npcLaunch(scene),
    );
    return { scene, missile };
  }

  it("should warm it near the sun and skim no fuel", () => {
    // Well within the 1.1547 radii at which a ship with scoops skims.
    const { scene, missile } = atTheSun(0.05 * layout.sun.radius);
    missile.fuel = 0;
    const { temperature, fuelAccumulator } = missile;

    stepMissiles(scene, 240);

    expect(missile.temperature).toBeGreaterThan(temperature + 0.5);
    expect(missile.fuel).toBe(0);
    expect(missile.fuelAccumulator).toBe(fuelAccumulator);
  });

  it("should end it overheated, without a blast and for nobody's credit", () => {
    const { scene, missile } = atTheSun(100_100);
    for (const { position, radius } of [layout.sun, layout.planet]) {
      expect(length(sub(missile.position, position)) - radius).toBeGreaterThan(
        100_000,
      );
    }
    missile.temperature = 300;
    const standing = { ...scene.combat.standing };

    const events: SimEvent[] = [];
    for (let i = 0; i < 10 && !missile.dead; i += 1) {
      events.push(...stepMissiles(scene, 1));
      expect(stellarContacts(scene.world, true, scene.player, layout)).toEqual(
        [],
      );
    }

    expect(ofKind(events, "missileDestroyed")).toHaveLength(1);
    expect(ofKind(events, "missileDetonated")).toEqual([]);
    expect(ofKind(events, "shipHit")).toEqual([]);
    expect(ofKind(events, "killRewarded")).toEqual([]);
    expect(scene.combat.standing).toEqual(standing);
  });
});

describe("a missile in the station's slot (DockEntity.m:604-783)", () => {
  it("should be taken in without an explosion and without a count", () => {
    const scene = stationScene();
    const { world } = scene;
    world.station.launched = 3;
    const missile = placeMissile(scene, IN_SLOT, npcLaunch(scene));

    const events = stepMissiles(scene, 1);

    expect(events).toEqual([{ kind: "entityRemoved", id: missile.id }]);
    expect(world.station.launched).toBe(3);
  });

  it("should take the scrape of the slot's band, not a ram of the station", () => {
    const scene = stationScene();
    const port = laveDockGeometry().port;
    const beside = scale(FRAME.i, 0.6 * port.width);
    const missile = placeMissile(
      scene,
      {
        position: add(add(FRAME.origin, beside), scale(FRAME.k, -5)),
        nose: scale(FRAME.k, -1),
        speed: 60,
      },
      npcLaunch(scene),
    );

    const events = stepMissiles(scene, 1);

    expect(ofKind(events, "shipHit")).toEqual([
      expect.objectContaining({
        target: missile.id,
        source: MAIN_STATION_ID,
        amount: 5 * DT * 60,
      }),
    ]);
    expect(missile.velocity).toEqual(vec(0, 0, 0));
  });

  it.each([
    ["detonate", "missileDetonated", "missileDestroyed"],
    ["selfDestruct", "missileDestroyed", "missileDetonated"],
  ] as const)(
    "should end and not be taken in when it asks to %s in that step",
    (verb, its, other) => {
      const scene = stationScene();
      const missile = placeMissile(scene, IN_SLOT, npcLaunch(scene));
      const blockedUntil = scene.world.station.launchBlockedUntil;

      const events = stepWithEnds(scene, new Map([[missile.id, verb]]));

      expect(ofKind(events, its)).toHaveLength(1);
      expect(ofKind(events, other)).toEqual([]);
      // A docking ship blocks the slot (`StationEntity.m:1022-1038`).
      expect(scene.world.station.launchBlockedUntil).toBe(blockedUntil);
      expect(scene.world.store.get(missile.id)).toBeUndefined();
    },
  );

  it("should give no end once the station has taken it in", () => {
    const scene = stationScene();
    const missile = placeMissile(scene, IN_SLOT, npcLaunch(scene));
    stepMissiles(scene, 1);
    const twin = stationScene();
    placeMissile(twin, IN_SLOT, npcLaunch(twin));
    stepMissiles(twin, 1);

    const events = stepWithEnds(scene, new Map([[missile.id, "detonate"]]));

    expect(events).toEqual(stepWithEnds(twin, new Map()));
    expect(events).toEqual([]);
    expect(scene.world.missileEnds).toEqual([]);
  });
});

describe("a missile near a ship that jumps (ShipEntity.m:12498-12536)", () => {
  it.each([
    // 0.1 x 525.31 kg is 7.25 m squared, 0.1 x 1,015.25 kg is 10.08 m squared.
    ["EQ_MISSILE", 7, false],
    ["EQ_MISSILE", 7.5, true],
    ["EQ_HARDENED_MISSILE", 10, false],
    ["EQ_HARDENED_MISSILE", 10.2, true],
  ] as const)(
    "should meet the jump with a %s %d m away: it goes %s",
    (missileKey, distance, jumps) => {
      const base = missileWorld();
      const scene: MissileScene = {
        ...base,
        options: { ...base.options, aiSystem: rowSystemFacts() },
      };
      const request = npcLaunch(scene, missileKey);
      const trader = park(scene, "adder", RAMMED_AT);
      placeMissile(
        scene,
        {
          position: add(RAMMED_AT, vec(0, distance, 0)),
          nose: vec(0, 0, 1),
          speed: 0,
        },
        request,
      );
      // The missile's own flight took the tick on; the trader thinks only now.
      trader.position = { ...RAMMED_AT };
      trader.fuel = 70;

      const answers = stepAsking(scene, trader, ({ ctl, self }) =>
        ctl.exitSystem(self, 3),
      );

      expect(answers).toEqual([jumps]);
    },
  );
});

describe("what a missile is not", () => {
  it("should not recharge its energy (ShipEntity.m:2414-2422 is the ship's)", () => {
    const scene = missileWorld();
    const { missile, launcher } = quietMissile(scene);
    for (const body of [missile, launcher]) {
      body.energy = 1;
      body.energyRechargeRate = 2;
    }

    stepMissiles(scene, 60);

    expect(launcher.energy).toBeCloseTo(2, 9);
    expect(missile.energy).toBe(1);
  });

  it("should ram a pod and not scoop it", () => {
    const scene = sceneWithScoops();
    const { missile } = quietMissile(scene);
    const pod = spawnPiece(
      scene.world,
      add(sub(missile.position, FAR), vec(0, 0, 9)),
    );

    stepMissiles(scene, 1);

    expect(pod.nav.behaviour).not.toBe("TRACTORED");
    expect(length(pod.velocity)).toBeGreaterThan(0);
  });

  it("should join no group of its launcher and lead no ship into one", () => {
    const scene = missileWorld();
    const { world } = scene;
    const request = npcLaunch(scene);
    const group = request.launcherId;
    world.groups = [{ id: group, leader: group }];
    addGroupMember(world, group, group);
    const { missile } = launchAndStep(scene, request, 31);
    const stranger = park(scene, "adder", RAMMED_AT);
    stranger.nav.targetId = missile.id;

    expect(missile.groupId).toBe(NO_ENTITY);
    expect(groupMemberIdsOf(world, group)).toEqual([group]);
    missile.groupId = group;
    stepAsking(scene, stranger, ({ ctl, self }) => {
      ctl.joinGroup(self, group);
    });

    expect(stranger.groupId).toBe(NO_ENTITY);
  });

  it("should not be counted among the ships of a role", () => {
    const { world } = missileWorld();
    // The light packs' cap is full with 6 live leaders.
    const kinds = ["ship", "missile"] as const;
    const [ships, missiles] = kinds.map((kind) => {
      const census = createWorld(world.worldSeed);
      for (let i = 0; i < 6; i += 1) {
        spawnBody(census, kind, 0).role = "pirate-light-freighter";
      }
      return fireOnce(census, factsForcing(LIGHT_PACKS)).map(
        ({ outcome }) => outcome,
      );
    });

    expect(ships).toEqual(["cap-skipped", "cap-skipped"]);
    expect(missiles).toEqual(["created", "created"]);
  });

  it("should take no offence mark", () => {
    const scene = missileWorld();
    const { missile, launcher } = quietMissile(scene);
    const judge = park(scene, "viper", RAMMED_AT);

    stepAsking(scene, judge, ({ ctl, self }) => {
      ctl.markOffender(self, missile.id, "attackedPolice");
      ctl.markOffender(self, launcher.id, "attackedPolice");
    });

    expect(launcher.bounty).toBeGreaterThan(0);
    expect(missile.bounty).toBe(0);
  });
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
function takeAim(
  scene: MissileScene,
  body: Pick<Entity, "position" | "orientation">,
  distance: number,
): void {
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
function pressFire(scene: MissileScene): SimEvent[] {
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

/** Who is hit by a ram between `a` and `b`, in the order of the hits. */
const scrapesBetween = (
  events: readonly SimEvent[],
  a: Entity,
  b: Entity,
): readonly EntityId[] =>
  ofKind(events, "shipHit")
    .filter(
      ({ target, source }) =>
        (target === a.id && source === b.id) ||
        (target === b.id && source === a.id),
    )
    .map(({ target }) => target);

/** An AI of a ship that hears its events and never thinks. */
const neverThinks = (): Entity["ai"] => createPriorityAi("pirate", 1e9);

/** The desired range of the launch evasion, which no other behaviour of a missile sets. */
const EVASION_RANGE = 100_000;

/** The last step of a flight, and the missile's pose before it. */
interface LastStep {
  readonly before: MissilePose;
  readonly events: readonly SimEvent[];
}

/** Step until `missile` is gone; `onTick` sees the scene after every tick before that. */
function flyToEnd(
  scene: MissileScene,
  missile: Entity,
  seconds: number,
  onTick: () => void = () => undefined,
): LastStep {
  for (let t = 0; t < seconds; t += DT) {
    const before = missilePoseOf(missile);
    const events = stepMissiles(scene, 1);
    if (scene.world.store.get(missile.id) === undefined) {
      return { before, events };
    }
    onTick();
  }
  throw new Error(`the missile still flies after ${String(seconds)} s`);
}

/** The flight ended in one blast, less than 25 m from the hull of `target`. */
function expectBlastAt(
  { before, events }: LastStep,
  missile: Entity,
  target: Entity,
): void {
  expect(ofKind(events, "missileDetonated")).toEqual([
    {
      kind: "missileDetonated",
      missile: missile.id,
      position: before.position,
      forward: noseOf(before),
    },
  ]);
  const gap =
    length(sub(target.position, before.position)) -
    target.radius -
    missile.radius;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(25);
}

/** Within the hull of `ship`, on its way through the middle. */
function inside(ship: Entity): MissilePlacement {
  return {
    position: sub(ship.position, vec(0, 0, 20)),
    nose: vec(0, 0, 1),
    speed: 300,
  };
}

/**
 * A missile inside a parked Adder, and another one with a lower id 100 m from
 * it, just before a step in which both are live.
 */
function overlapping(collisions = true): {
  readonly scene: MissileScene;
  readonly adder: Entity;
  readonly missile: Entity;
  readonly lower: Entity;
} {
  const base = missileWorld();
  if (base.options.combat === undefined) throw new Error("no combat");
  const scene: MissileScene = {
    ...base,
    options: {
      ...base.options,
      combat: { ...base.options.combat, collisions },
    },
  };
  const request = npcLaunch(scene);
  const adder = park(scene, "adder", RAMMED_AT);
  const pose = inside(adder);
  const lower = placeMissile(
    scene,
    { ...pose, position: add(pose.position, vec(0, 100, 0)), speed: 0 },
    request,
  );
  const missile = placeMissile(scene, pose, request);
  return { scene, adder, missile, lower };
}

/** A scene just before a launch, and the launch. */
interface Staged {
  readonly scene: MissileScene;
  readonly request: MissileLaunchRequest;
}

/** The same scene again at every call, for one world seed. */
type Stage = (worldSeed: number) => Staged;

/** So near to the target's hull that a missile may meet it before its first look. */
const NEAR = 300;

/** A parked Viper with a parked Python ahead of it. */
const viperAtPython: Stage = (worldSeed) => {
  const scene = missileWorld({ worldSeed });
  const viper = park(scene, "viper", LAUNCHER_AT);
  const ahead = NEAR + hullRadius("python");
  const python = park(scene, "python", add(LAUNCHER_AT, vec(0, 0, ahead)));
  return {
    scene,
    request: {
      launcherId: viper.id,
      targetId: python.id,
      missileKey: "EQ_MISSILE",
    },
  };
};

/** How far under a Viper's middle its missiles fly off (`missileLaunchPose`). */
const VIPER_LANE = vec(0, -21.4, 0);

/** A parked Viper with the player ahead, in the lane of its missiles. */
const viperAtPlayer: Stage = (worldSeed) => {
  const scene = missileWorld({ worldSeed });
  const viper = park(scene, "viper", LAUNCHER_AT);
  const ahead = NEAR + playerCollisionRadius("inFlight");
  scene.player.position = add(add(LAUNCHER_AT, VIPER_LANE), vec(0, 0, ahead));
  return {
    scene,
    request: {
      launcherId: viper.id,
      targetId: PLAYER_ID,
      missileKey: "EQ_MISSILE",
    },
  };
};

/** The same of the player's Cobra. */
const COBRA_LANE = vec(0, -26.73, 0);

/** The player with a parked Python `gap` ahead, in the lane of its missiles. */
const playerAtPython =
  (gap: number): Stage =>
  (worldSeed) => {
    const scene = missileWorld({ worldSeed });
    const ahead = gap + hullRadius("python");
    const at = add(add(FAR, COBRA_LANE), vec(0, 0, -ahead));
    const python = park(scene, "python", at);
    return {
      scene,
      request: {
        launcherId: PLAYER_ID,
        targetId: python.id,
        missileKey: "EQ_MISSILE",
      },
    };
  };

/**
 * The flight of `stage`'s missile in the first of 50 worlds in which it meets
 * the hull ahead before its first look, up to 1 s after its launch. Until that
 * look it flies straight on and has no trigger.
 */
function ramBeforeTheFirstLook(stage: Stage): Staged & {
  readonly worldSeed: number;
  readonly missile: Entity;
  readonly events: readonly SimEvent[];
} {
  for (let worldSeed = 1; worldSeed <= 50; worldSeed += 1) {
    const { scene, request } = stage(worldSeed);
    const { missile } = launchAndStep(scene, request, 2);
    const firstLook = missile.ai?.wakeTick ?? 0;
    const events: SimEvent[] = [];
    // Counted here: the world's tick stands still once the player is dead.
    const left = firstLook - scene.player.tick - 1;
    for (let i = 0; i < left && !missile.dead; i += 1) {
      events.push(...stepMissiles(scene, 1));
    }
    if (missile.dead) return { scene, request, worldSeed, missile, events };
  }
  throw new Error("in none of 50 worlds the ram comes before the first look");
}

/** The missile scene with the dock's geometry, so that the station takes in. */
function stationScene(): MissileScene {
  const scene = missileWorld();
  return {
    ...scene,
    options: { ...scene.options, dock: laveDockGeometry() },
  };
}

/** The missile scene in which a missile's kind has scoops, as no kind has. */
function sceneWithScoops(): MissileScene {
  const scene = missileWorld();
  const facts = rowSystemFacts();
  const [kind] = facts.shipKinds ?? [];
  if (kind === undefined) throw new Error("no ship kind");
  return {
    ...scene,
    options: {
      ...scene.options,
      aiSystem: {
        ...facts,
        shipKinds: [{ ...kind, specKey: "missile", hasScoop: 1 }],
      },
    },
  };
}

/** A live missile at rest, alone 5 km below the player, and its launcher. */
function quietMissile(scene: MissileScene): {
  readonly missile: Entity;
  readonly launcher: Entity;
} {
  const request = npcLaunch(scene);
  const launcher = scene.world.store.get(request.launcherId);
  if (launcher === undefined) throw new Error("no launcher");
  const missile = placeMissile(
    scene,
    {
      position: add(FAR, vec(0, -5_000, 0)),
      nose: vec(0, 0, 1),
      speed: 0,
    },
    request,
  );
  return { missile, launcher };
}

/** A pilot whose only thought is `ask`, in the next step; what it answered. */
function stepAsking<Answer>(
  scene: MissileScene,
  ship: Entity,
  ask: (ctx: AiContext) => Answer,
): readonly Answer[] {
  const { priority } = AI_REGISTRY;
  ship.ai = createPriorityAi("trader", 0);
  writeConstructorState(ship.ai, 7_200);
  const answers: Answer[] = [];
  stepWithRegistry(scene, {
    ...AI_REGISTRY,
    priority: {
      ...priority,
      think: (ctx) => {
        if (ctx.self === ship.id) answers.push(ask(ctx));
        else priority.think(ctx);
      },
    },
  });
  return answers;
}

/** A pulse laser's shot of the player at `body`, from 1.5 km behind it. */
function shotAt(body: Entity): ShotRequest {
  const laser = "EQ_WEAPON_PULSE_LASER";
  const { orientation } = body;
  const mount = playerLaserRay(vec(0, 0, 0), orientation, "fore", laser).origin;
  const from = sub(sub(body.position, scale(noseOf(body), 1_500)), mount);
  const ray = playerLaserRay(from, orientation, "fore", laser);
  return { shooter: PLAYER_ID, ray, laser };
}

/** One step of the whole simulation in which the player presses the ident key. */
function pressIdent(scene: MissileScene): SimEvent[] {
  return stepSim(
    scene.player,
    scene.world,
    layout,
    config,
    ZERO_INTENT,
    [{ kind: "ident" }],
    DT,
    scene.options,
    scene.combat,
  );
}
