// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A missile that something else ends (Phase 35, AI-06, CBT-22, plan 35-20):
 * shot down by a laser, or flown into the planet or the sun. It ends without a
 * blast (D-02), with one `missileDestroyed` (D-06), and breaks up as a small
 * ship does. Every case steps the whole simulation, or, where an NPC's shot is
 * handed in and its ears are read, the world step and the resolution of the
 * shots. Every missile here has flown for more than 30 ticks, so that the cases
 * stay true with the fuse of plan 35-13.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import type { AiEventName, AiModule } from "../../../src/sim/ai/types.js";
import { npcLaserRay, playerLaserRay } from "../../../src/sim/combat/aim.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import {
  add,
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor, stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import type { MissileLaunchRequest } from "../../../src/sim/world/missile-launch.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  launchAndStep,
  missilesOf,
  missileWorld,
  placeMissile,
  stepMissiles,
} from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import {
  FACING_PLUS_Z,
  hullRadius,
  layout,
  spawnShip,
} from "../npc/world-support.js";

const { config } = laveFixture();

/** Where an NPC launcher stands: 5 km beside the player, its nose along +Z. */
const LAUNCHER_AT = add(FAR, vec(5_000, 0, 0));
const NOSE = vec(0, 0, 1);

/** So far ahead of the launcher that the missile never reaches it in a test. */
const TARGET_DISTANCE = 12_000;

const MISSILE_KEYS = ["EQ_MISSILE", "EQ_HARDENED_MISSILE"] as const;
type MissileKey = (typeof MISSILE_KEYS)[number];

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
  missileKey: MissileKey = "EQ_MISSILE",
): MissileLaunchRequest {
  const viper = park(scene, "viper", LAUNCHER_AT);
  const python = park(
    scene,
    "python",
    add(LAUNCHER_AT, scale(NOSE, TARGET_DISTANCE)),
  );
  return { launcherId: viper.id, targetId: python.id, missileKey };
}

/** The player launches at a parked Python 12 km ahead of it. */
function playerLaunch(scene: MissileScene): MissileLaunchRequest {
  const python = park(scene, "python", add(FAR, vec(0, 0, -TARGET_DISTANCE)));
  return {
    launcherId: PLAYER_ID,
    targetId: python.id,
    missileKey: "EQ_MISSILE",
  };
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

/** Up to `ticks` whole steps with the fire key held, until a missile is gone. */
function fire(scene: MissileScene, ticks: number): SimEvent[] {
  const events: SimEvent[] = [];
  const before = missilesOf(scene.world).length;
  for (let i = 0; i < ticks; i += 1) {
    events.push(
      ...stepSim(
        scene.player,
        scene.world,
        layout,
        config,
        { ...ZERO_INTENT, fire: true },
        [],
        DT,
        scene.options,
        scene.combat,
      ),
    );
    if (missilesOf(scene.world).length < before) break;
  }
  return events;
}

const ofKind = <K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] =>
  events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );

/**
 * `missile` ended once and without a blast: one `missileDestroyed` with copies
 * of its last pose and nothing else in it, one removal, no other end.
 */
function expectOneQuietEnd(
  events: readonly SimEvent[],
  missile: Entity,
  scene: MissileScene,
): void {
  const ends = ofKind(events, "missileDestroyed");
  expect(ends).toEqual([
    {
      kind: "missileDestroyed",
      position: missile.position,
      forward: noseOf(missile),
    },
  ]);
  const [end] = ends;
  expect(Object.keys(end ?? {}).sort()).toEqual([
    "forward",
    "kind",
    "position",
  ]);
  expect(end?.position).not.toBe(missile.position);
  expect(ofKind(events, "missileDetonated")).toEqual([]);
  expect(ofKind(events, "shipDestroyed")).toEqual([]);
  expect(ofKind(events, "entityRemoved")).toEqual([
    { kind: "entityRemoved", id: missile.id },
  ]);
  expect(scene.world.store.get(missile.id)).toBeUndefined();
}

describe("a laser shoots a missile down (ShipEntity.m:11418-11562)", () => {
  it.each(MISSILE_KEYS)(
    "counts somebody else's %s as the player's kill and pays nothing",
    (missileKey) => {
      const scene = missileWorld();
      const { missile } = launchAndStep(
        scene,
        npcLaunch(scene, missileKey),
        60,
      );
      const bystander = park(
        scene,
        "adder",
        add(missile.position, vec(100, 0, 0)),
      );
      takeAim(scene, missile, 1_500);
      const standing = { ...scene.combat.standing };

      const events = fire(scene, 60);

      expectOneQuietEnd(events, missile, scene);
      expect(scene.combat.standing).toEqual({
        ...standing,
        kills: standing.kills + 1,
      });
      expect(ofKind(events, "killRewarded")).toEqual([
        {
          kind: "killRewarded",
          decicredits: 0,
          counted: true,
          kills: standing.kills + 1,
        },
      ]);
      expect(bystander.energy).toBe(200);
      expect(ofKind(events, "shipHit").map(({ target }) => target)).toEqual([
        missile.id,
      ]);
    },
  );

  it("counts the player's own missile for nobody (ShipEntity.m:11454-11465)", () => {
    const scene = missileWorld();
    const { missile } = launchAndStep(scene, playerLaunch(scene), 60);
    takeAim(scene, missile, 1_500);
    const standing = { ...scene.combat.standing };

    const events = fire(scene, 60);

    expectOneQuietEnd(events, missile, scene);
    expect(scene.combat.standing).toEqual(standing);
    expect(ofKind(events, "killRewarded")).toEqual([]);
  });

  it("hits the ship that stands between, not the missile behind it", () => {
    const scene = missileWorld();
    const { missile } = launchAndStep(scene, npcLaunch(scene), 60);
    const between = park(
      scene,
      "python",
      sub(missile.position, scale(noseOf(missile), 500)),
    );
    takeAim(scene, missile, 1_500);

    const events = fire(scene, 60);

    const targets = ofKind(events, "shipHit").map(({ target }) => target);
    expect(new Set(targets)).toEqual(new Set([between.id]));
    expect(ofKind(events, "missileDestroyed")).toEqual([]);
    expect(missile.energy).toBe(5);
  });

  describe("for an NPC", () => {
    type Heard = readonly [
      self: EntityId,
      name: AiEventName,
      a: EntityId | undefined,
    ];

    /**
     * An NPC 1,000 m behind the Viper's missile hits it, or a ship with as
     * little energy in its place, in the last tick; a police ship is near.
     */
    function shootDown(victimKind: "missile" | "ship"): {
      events: readonly SimEvent[];
      heard: readonly Heard[];
      scene: MissileScene;
      hunter: Entity;
      police: Entity;
      victim: Entity;
    } {
      const scene = missileWorld();
      const { world, player } = scene;
      const { missile } = launchAndStep(scene, npcLaunch(scene), 60);
      let victim = missile;
      if (victimKind === "ship") {
        victim = park(scene, "adder", add(FAR, vec(0, 5_000, 0)), 5);
      }
      const hunter = park(
        scene,
        "viper",
        sub(victim.position, scale(noseOf(victim), 1_000)),
      );
      hunter.orientation = { ...victim.orientation };
      hunter.nav.targetId = victim.id;
      const police = park(
        scene,
        "viper",
        add(victim.position, vec(0, 2_000, 0)),
      );
      police.scanClass = "CLASS_POLICE";
      const quiet = 1_000_000_000;
      hunter.ai = createPriorityAi("pirate", quiet);
      police.ai = createPriorityAi("pirate", quiet);
      // No drive, so that nothing turns the shooter away from its aim.
      hunter.nav.behaviour = "IDLE";

      const heard: Heard[] = [];
      const module: AiModule = {
        think: () => undefined,
        onEvent: ({ self }, { name, a }) => {
          heard.push([self, name, a]);
        },
      };
      const registry: AiRegistry = { priority: module };
      const facts = npcStepFactsFor(scene.options, scene.combat);
      player.tick += 1;
      stepWorld(world, player, layout, DT, registry, facts);
      heard.length = 0;
      const ray = npcLaserRay(hunter, {
        laser: "EQ_WEAPON_PULSE_LASER",
        offset: vec(0, 0, 0),
      });
      if (ray === null) throw new Error("the hunter has no laser");
      const events = resolveShots(
        world,
        true,
        player,
        scene.combat,
        [{ shooter: hunter.id, ray, laser: "EQ_WEAPON_PULSE_LASER" }],
        scene.options,
        DT,
        layout,
        registry,
        undefined,
        [],
        facts,
      );
      return { events, heard, scene, hunter, police, victim };
    }

    it("tells the shooter of the kill as it does for a ship", () => {
      const missile = shootDown("missile");
      const ship = shootDown("ship");

      expectOneQuietEnd(missile.events, missile.victim, missile.scene);
      expect(missile.heard).toEqual([
        [missile.hunter.id, "shipTargetLost", missile.victim.id],
        [missile.hunter.id, "shipTargetDestroyed", missile.victim.id],
        [missile.hunter.id, "shipKilledOther", missile.victim.id],
      ]);
      expect(ship.heard.filter(([self]) => self === ship.hunter.id)).toEqual([
        [ship.hunter.id, "shipTargetLost", ship.victim.id],
        [ship.hunter.id, "shipTargetDestroyed", ship.victim.id],
        [ship.hunter.id, "shipKilledOther", ship.victim.id],
      ]);
      expect(missile.hunter.nav.targetId).toBe(NO_ENTITY);
    });

    it("is no offence, as the same shot at a clean ship is (ShipEntity.m:12279-12305)", () => {
      const heardByPolice = (victimKind: "missile" | "ship"): AiEventName[] => {
        const { heard, police } = shootDown(victimKind);
        return heard
          .filter(([self]) => self === police.id)
          .map(([, name]) => name);
      };
      expect(heardByPolice("missile")).toEqual([]);
      expect(heardByPolice("ship")).toEqual(["offenceCommittedNearby"]);
    });
  });
});

describe("a missile meets a body (ShipEntity.m:11003-11010)", () => {
  /** The point `height` above the surface of `body` on its side of +X. */
  const above = (
    body: { readonly position: Vec3; readonly radius: number },
    height: number,
  ): Vec3 => add(body.position, vec(body.radius + height, 0, 0));

  it.each([
    ["50 m above the planet, nose down", layout.planet, 50],
    ["inside the sun", layout.sun, -1_000],
  ] as const)(
    "%s, it ends without a blast and without a kill",
    (_, body, height) => {
      const scene = missileWorld();
      const missile = placeMissile(
        scene,
        { position: above(body, height), nose: vec(-1, 0, 0), speed: 750 },
        npcLaunch(scene),
      );
      const bystander = park(scene, "adder", above(body, 200));
      const standing = { ...scene.combat.standing };

      const events = stepMissiles(scene, 20);

      expectOneQuietEnd(events, missile, scene);
      expect(length(sub(missile.position, body.position))).toBeLessThan(
        body.radius + missile.radius,
      );
      expect(ofKind(events, "shipHit")).toEqual([]);
      expect(bystander.energy).toBe(200);
      expect(scene.combat.standing).toEqual(standing);
      expect(ofKind(events, "killRewarded")).toEqual([]);
    },
  );
});

describe("the wreckage and the push of a missile (ShipEntity.m:8040-8126)", () => {
  /** The compiled mass of `specKey`, in kg. */
  function massOf(scene: MissileScene, specKey: string): number {
    const hull = scene.options.combat?.debris?.hulls.get(specKey);
    if (hull === undefined) throw new Error(`no debris hull ${specKey}`);
    return hull.mass;
  }

  /**
   * The speed one explosion gives a body `distance` away
   * (`dealMomentumWithinDesiredRange:`, `ShipEntity.m:7680-7698`).
   */
  function pushOf(
    source: { readonly mass: number; readonly radius: number },
    body: { readonly mass: number; readonly radius: number },
    distance: number,
  ): number {
    const moment = 0.125 * source.mass * 2.5 * source.radius;
    return moment / (distance ** 2 - body.radius ** 2) / body.mass;
  }

  /** `actual` is `expected` to one part in a million. */
  function expectVelocity(actual: Vec3, expected: Vec3): void {
    expect(length(expected)).toBeGreaterThan(0);
    expect(length(sub(actual, expected))).toBeLessThan(1e-6 * length(expected));
  }

  /** Where a missile is put down, off the line of its launcher. */
  const PLACE = add(LAUNCHER_AT, vec(500, 0, 1_000));

  /**
   * A missile put down at `at` with `speed` is shot down in the next step, with
   * a parked Adder in reach of its explosion.
   */
  function shotDown(
    worldSeed: number,
    speed: number,
    at: Vec3,
  ): {
    end: Extract<SimEvent, { kind: "missileDestroyed" }>;
    missile: Entity;
    adder: Entity;
    pieces: readonly Entity[];
    scene: MissileScene;
  } {
    const scene = missileWorld({ worldSeed });
    const missile = placeMissile(
      scene,
      { position: at, nose: NOSE, speed },
      npcLaunch(scene),
    );
    const adder = park(
      scene,
      "adder",
      add(PLACE, vec(hullRadius("adder") + 15, 0, 0)),
    );
    takeAim(scene, missile, 1_500);
    const events = fire(scene, 1);
    const [end] = ofKind(events, "missileDestroyed");
    if (end === undefined) throw new Error("the shot missed");
    const pieces = scene.world.store.live.filter(
      ({ kind }) => kind === "wreckage" || kind === "cargo",
    );
    return { end, missile, adder, pieces, scene };
  }

  it("throws its pieces and its push from the place its event names", () => {
    let pieces = 0;
    for (let worldSeed = 1; worldSeed <= 8; worldSeed += 1) {
      const flying = shotDown(worldSeed, 750, PLACE);
      expect(flying.end.position).toEqual(flying.missile.position);
      expect(length(sub(flying.end.position, PLACE))).toBeCloseTo(6.25, 6);

      // The same missile standing still where the flying one ended.
      const still = shotDown(worldSeed, 0, flying.end.position);
      expect(still.end).toEqual(flying.end);
      const placesOf = (list: readonly Entity[]) =>
        list.map(({ specKey, position }) => ({ specKey, position }));
      expect(placesOf(flying.pieces)).toEqual(placesOf(still.pieces));
      pieces += flying.pieces.length;

      const away = normalizeVec(
        sub(flying.adder.position, flying.end.position),
      );
      expect(
        length(sub(normalizeVec(flying.adder.velocity), away)),
      ).toBeLessThan(1e-9);
    }
    expect(pieces).toBeGreaterThan(0);
  });

  it("pushes a parked ship near it once, by the masses of the two", () => {
    const { end, missile, adder, scene } = shotDown(1, 750, PLACE);
    const offset = sub(adder.position, end.position);
    expectVelocity(
      adder.velocity,
      scale(
        normalizeVec(offset),
        pushOf(
          { mass: massOf(scene, "missile"), radius: missile.radius },
          { mass: massOf(scene, "adder"), radius: adder.radius },
          length(offset),
        ),
      ),
    );
  });

  it.each([
    ["EQ_MISSILE", "missile"],
    ["EQ_HARDENED_MISSILE", "ecm-proof-missile"],
  ] as const)(
    "is pushed by the explosion of a ship beside it, by its own mass: %s",
    (missileKey, specKey) => {
      const scene = missileWorld();
      const missile = placeMissile(
        scene,
        { position: PLACE, nose: NOSE, speed: 0 },
        npcLaunch(scene, missileKey),
      );
      const adder = park(
        scene,
        "adder",
        add(PLACE, vec(hullRadius("adder") + 15, 0, 0)),
        5,
      );
      takeAim(scene, adder, 1_500);

      const events = fire(scene, 1);

      expect(ofKind(events, "shipDestroyed").map(({ id }) => id)).toEqual([
        adder.id,
      ]);
      const offset = sub(missile.position, adder.position);
      expectVelocity(
        missile.velocity,
        scale(
          normalizeVec(offset),
          pushOf(
            { mass: massOf(scene, "adder"), radius: adder.radius },
            { mass: massOf(scene, specKey), radius: missile.radius },
            length(offset),
          ),
        ),
      );
    },
  );
});
