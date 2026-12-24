// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The end a missile asks for (Phase 35, AI-06, CBT-22, plan 35-07): the queue
 * between its think and the ledger of the same step, and what a detonation and
 * an end without a blast do. The order of the tick stands in the header of
 * `src/sim/world/missile-ends.ts`. The missiles ask through the real think and
 * the real control (`stepWithEnds`), without a tree.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { defenseTargets } from "../../../src/sim/ai/priority/state.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import type { AiModule } from "../../../src/sim/ai/types.js";
import { playerLaserRay } from "../../../src/sim/combat/aim.js";
import { missileBlastDamage } from "../../../src/sim/combat/blast.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { ShotRequest } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  add,
  identity,
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import {
  hasOpenEnd,
  missilePoseOf,
  requestMissileEnd,
  restoreMissilePose,
  takeMissileEnds,
} from "../../../src/sim/world/missile-ends.js";
import { requestMissileLaunch } from "../../../src/sim/world/missile-launch.js";
import {
  deliverAiEventNow,
  drainAiEventsNow,
  stepWorld,
} from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import type { MissileFacts } from "../../../src/sim/world/warheads.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import {
  killEntity,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import {
  missilesOf,
  missileWarheads,
  missileWorld,
  placeMissile,
  stepMissiles,
  stepWithEnds,
  stepWithRegistry,
  stepWorldWithEnds,
} from "../../helpers/missile-scenario.js";
import type {
  EndOrders,
  MissileScene,
  MissileWorldOptions,
} from "../../helpers/missile-scenario.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import {
  FACING_PLUS_Z,
  hullRadius,
  layout,
  spawnShip,
} from "../npc/world-support.js";

/** The launcher and the target of every missile stand here, out of all reach. */
const LAUNCHER_AT = add(FAR, vec(0, -30_000, 0));
const TARGET_AT = add(LAUNCHER_AT, vec(0, 0, 12_000));

/** Where the missiles of a case are set down: 5 km beside the player. */
const HERE = add(FAR, vec(5_000, 0, 0));
const NOSE = vec(0, 0, 1);

/** A parked ship, with the energy a hit would take from. */
function park(
  { world }: MissileScene,
  specKey: string,
  position: Vec3,
  energy = 500,
): Entity {
  const ship = spawnShip(world, {
    specKey,
    position,
    orientation: FACING_PLUS_Z,
    radius: hullRadius(specKey),
  });
  ship.maxEnergy = energy;
  ship.energy = energy;
  return ship;
}

/** A launcher and a target for the missiles of a scene, far from everything. */
interface Duel {
  readonly scene: MissileScene;
  readonly launcher: Entity;
  readonly target: Entity;
}

function duel(options: MissileWorldOptions = {}): Duel {
  const scene = missileWorld(options);
  const launcher = park(scene, "viper", LAUNCHER_AT);
  const target = park(scene, "python", TARGET_AT);
  return { scene, launcher, target };
}

/** A missile of the duel, set down at `position` and flying at `speed`. */
function missileAt(
  { scene, launcher, target }: Duel,
  position: Vec3,
  speed = 750,
): Entity {
  return placeMissile(
    scene,
    { position, nose: NOSE, speed },
    {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    },
  );
}

describe("the queue of ends", () => {
  it.each([
    ["detonate", true],
    ["selfDestruct", false],
  ] as const)(
    "%s keeps the pose from before the move of the step",
    (verb, blast) => {
      const play = duel();
      const missile = missileAt(play, HERE);
      missile.velocity = vec(3, 0, 0);
      const before = missilePoseOf(missile);

      stepWorldWithEnds(play.scene, new Map([[missile.id, verb]]));

      expect(hasOpenEnd(play.scene.world, missile.id)).toBe(true);
      const ends = takeMissileEnds(play.scene.world);
      expect(ends).toEqual([{ id: missile.id, blast, pose: before }]);
      const [end] = ends;
      expect(
        length(sub(missile.position, end?.pose.position ?? missile.position)),
      ).toBeGreaterThanOrEqual(6);
      expect(hasOpenEnd(play.scene.world, missile.id)).toBe(false);
      expect(play.scene.world.missileEnds).toEqual([]);
    },
  );

  it("keeps the first of two ends that one missile asks for", () => {
    const play = duel();
    const missile = missileAt(play, HERE);
    const { world } = play.scene;
    const pose = missilePoseOf(missile);

    requestMissileEnd(world, missile, false, pose);
    missile.position = vec(0, 0, 0);
    requestMissileEnd(world, missile, true, missilePoseOf(missile));

    expect(takeMissileEnds(world)).toEqual([
      { id: missile.id, blast: false, pose },
    ]);
  });

  it("takes the present pose of a missile that acts in the step of its launch", () => {
    const { scene, launcher, target } = duel();
    const { world, player } = scene;
    launcher.ai = createPriorityAi("pirate", 1_000_000_000);
    requestMissileLaunch(world, {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    });
    // The launcher hears of its launch in the same step and passes it on.
    const priority: AiModule = {
      think: () => undefined,
      onEvent: ({ self, ctl }, { name, a }) => {
        if (self !== launcher.id) ctl.detonate(self);
        else if (name === "shipFiredMissile" && a !== undefined) {
          postAiEvent(world, { to: a, name: "shipTargetLost" });
        }
      },
    };

    player.tick += 1;
    stepWorld(
      world,
      player,
      layout,
      DT,
      { priority },
      npcStepFactsFor(scene.options, scene.combat),
    );

    const [missile] = missilesOf(world);
    if (missile === undefined) throw new Error("no missile was launched");
    expect(takeMissileEnds(world)).toEqual([
      { id: missile.id, blast: true, pose: missilePoseOf(missile) },
    ]);
  });

  it("ends a missile whose module faulted, without a blast, in the next step", () => {
    const play = duel();
    const { scene } = play;
    const missile = missileAt(play, HERE);
    const faulty: AiRegistry = {
      ...AI_REGISTRY,
      priority: {
        ...AI_REGISTRY.priority,
        think: () => {
          throw new Error("the module of this test faults");
        },
      },
    };
    if (missile.ai === null) throw new Error("the missile has no AI");
    missile.ai.wakeTick = scene.player.tick + 1;
    const events = stepWithRegistry(scene, faulty);
    expect(events).toContainEqual(
      expect.objectContaining({ kind: "aiFaulted", id: missile.id }),
    );
    expect(missile.ai).toBeNull();
    const before = missilePoseOf(missile);

    stepWorldWithEnds(scene, new Map());

    expect(takeMissileEnds(scene.world)).toEqual([
      { id: missile.id, blast: false, pose: before },
    ]);
  });

  it("gives the ends by ascending id, without a missile that is gone or dead", () => {
    const play = duel();
    const { world } = play.scene;
    const missiles = [0, 1, 2, 3].map((i) =>
      missileAt(play, add(HERE, vec(i * 1_000, 0, 0))),
    );
    for (const missile of [...missiles].reverse()) {
      requestMissileEnd(world, missile, true, missilePoseOf(missile));
    }
    const [first, removed, dead, last] = missiles;
    if (removed === undefined || dead === undefined)
      throw new Error("no scene");
    killEntity(world, removed.id);
    world.store.commit();
    killEntity(world, dead.id);

    expect(takeMissileEnds(world).map(({ id }) => id)).toEqual([
      first?.id,
      last?.id,
    ]);
    expect(world.missileEnds).toEqual([]);
  });

  describe("drops a request made after the ledger", () => {
    /** Every missile that hears anything asks to detonate. */
    function listening(): { registry: AiRegistry; heard: EntityId[] } {
      const heard: EntityId[] = [];
      const priority: AiModule = {
        think: () => undefined,
        onEvent: ({ self, ctl }) => {
          heard.push(self);
          ctl.detonate(self);
        },
      };
      return { registry: { priority }, heard };
    }

    it("in the last drain of the tick (drainAiEventsNow)", () => {
      const play = duel();
      const { world, player } = play.scene;
      const missile = missileAt(play, HERE);
      const { registry, heard } = listening();
      postAiEvent(world, { to: missile.id, name: "shipTargetLost" });

      drainAiEventsNow(world, player, layout, player.tick, [], registry);

      expect(heard).toEqual([missile.id]);
      expect(world.missileEnds).toEqual([]);
    });

    it("in an event delivered inside a hit (deliverAiEventNow)", () => {
      const play = duel();
      const { world, player } = play.scene;
      const missile = missileAt(play, HERE);
      const { registry, heard } = listening();

      deliverAiEventNow(
        {
          world,
          player,
          layout,
          tick: player.tick,
          events: [],
          registry,
          npc: undefined,
          view: () => stepView(world, player, layout, undefined, undefined),
          station: () => {
            throw new Error("the station hears nothing here");
          },
        },
        { to: missile.id, name: "shipTargetLost" },
      );

      expect(heard).toEqual([missile.id]);
      expect(world.missileEnds).toEqual([]);
    });
  });
});

describe("stepWithEnds", () => {
  /** The player's shot at a clean trader under the eyes of the police. */
  function crime(): {
    readonly scene: MissileScene;
    readonly missile: Entity;
    readonly police: Entity;
    readonly shots: readonly ShotRequest[];
  } {
    const play = duel();
    const { scene } = play;
    const missile = missileAt(play, add(FAR, vec(0, 30_000, 0)));
    park(scene, "python", add(FAR, vec(0, 0, -1_500)));
    const police = park(scene, "viper", add(FAR, vec(0, 5_000, 0)));
    police.scanClass = "CLASS_POLICE";
    police.role = "police";
    police.ai = createPriorityAi("police", scene.player.tick);
    stepMissiles(scene, 300);
    const { player } = scene;
    const laser = "EQ_WEAPON_PULSE_LASER";
    const ray = playerLaserRay(
      player.position,
      player.orientation,
      "fore",
      laser,
    );
    const shots = [{ shooter: PLAYER_ID, ray, laser }] as const;
    return { scene, missile, police, shots };
  }

  it("leaves the police, the trader and the player of the scene alone", () => {
    const real = crime();
    const ending = crime();

    const realEvents = stepWithRegistry(real.scene, AI_REGISTRY, real.shots);
    const events = stepWithEnds(
      ending.scene,
      new Map([[ending.missile.id, "selfDestruct"]]),
      ending.shots,
    );

    /** What the end of the missile itself adds. */
    const ownEnd = (event: SimEvent): boolean =>
      event.kind === "missileDestroyed" ||
      (event.kind === "entityRemoved" && event.id === ending.missile.id);
    expect(events.filter((event) => !ownEnd(event))).toEqual(realEvents);
    expect(realEvents).toContainEqual(
      expect.objectContaining({ kind: "commsMessage", from: real.police.id }),
    );
    for (const { scene, police } of [real, ending]) {
      expect(scene.combat.standing.legalStatus).toBe(7);
      if (police.ai === null) throw new Error("the police have no AI");
      expect(defenseTargets(police.ai, () => true)).toEqual([PLAYER_ID]);
    }
    expect(ending.police.ai).toEqual(real.police.ai);
  });
});

const ofKind = <K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] =>
  events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );

const noseOf = ({ orientation }: Pick<Entity, "orientation">): Vec3 =>
  rotate(orientation, vec(0, 0, -1));

/** The standard missile's warhead, from the compiled catalogue. */
const WARHEAD = ((): MissileFacts => {
  const facts = missileWarheads().get("EQ_MISSILE");
  if (facts === undefined) throw new Error("no standard missile");
  return facts;
})();

/** The missiles of a case, each at its own place, all set down together. */
function salvo(
  play: Duel,
  places: readonly Vec3[],
  speed = 750,
): readonly Entity[] {
  const poses = places.map((place) => {
    const missile = missileAt(play, place, speed);
    return { id: missile.id, blast: false, pose: missilePoseOf(missile) };
  });
  // The first ones have flown on while the others were launched.
  for (const end of poses) restoreMissilePose(play.scene.world, end);
  return missilesOf(play.scene.world);
}

/** The player's pulse laser, fired along the nose of `body` from behind it. */
function shotAt(body: Entity): ShotRequest {
  const laser = "EQ_WEAPON_PULSE_LASER";
  const { orientation } = body;
  const mount = playerLaserRay(vec(0, 0, 0), orientation, "fore", laser).origin;
  const from = sub(sub(body.position, scale(noseOf(body), 1_500)), mount);
  const ray = playerLaserRay(from, orientation, "fore", laser);
  return { shooter: PLAYER_ID, ray, laser };
}

/** Every missile of `missiles` asks for the end `verb`. */
const all = (
  missiles: readonly Entity[],
  verb: "detonate" | "selfDestruct" = "detonate",
): EndOrders => new Map(missiles.map(({ id }) => [id, verb]));

/** The events that show a missile's end, in their order. */
const missileEvents = (events: readonly SimEvent[]): SimEvent[] =>
  events.filter(
    ({ kind }) => kind === "missileDetonated" || kind === "missileDestroyed",
  );

/** The missiles whose blasts hit something, in the order of the blasts. */
function blastSources(events: readonly SimEvent[]): EntityId[] {
  const sources = ofKind(events, "shipHit")
    .map(({ source }) => source)
    .filter((id) => id !== PLAYER_ID);
  // A source that came back would stand twice.
  return sources.filter((id, i) => id !== sources[i - 1]);
}

/** What a missile left behind, without its ids. */
const piecesIn = ({ world }: MissileScene) =>
  world.store.live
    .filter(({ kind }) => kind === "wreckage" || kind === "cargo")
    .map(({ specKey, position, velocity }) => ({
      specKey,
      position,
      velocity,
    }));

/**
 * The speed that the explosion of a standard missile gives `body`
 * (`dealMomentumWithinDesiredRange:`, `ShipEntity.m:7680-7698`), away from
 * `from`.
 */
function pushOn({ options }: MissileScene, body: Entity, from: Vec3): Vec3 {
  const mass = options.combat?.debris?.hulls.get(body.specKey)?.mass;
  if (mass === undefined) throw new Error(`no mass for ${body.specKey}`);
  const offset = sub(body.position, from);
  const moment = 0.125 * WARHEAD.mass * 2.5 * WARHEAD.radius;
  return scale(
    normalizeVec(offset),
    moment / (length(offset) ** 2 - body.radius ** 2) / mass,
  );
}

/** `actual` is `expected` to one part in a million. */
function expectVelocity(actual: Vec3, expected: Vec3): void {
  expect(length(expected)).toBeGreaterThan(0);
  expect(length(sub(actual, expected))).toBeLessThan(1e-6 * length(expected));
}

describe("a detonation", () => {
  it("60 m from a parked Python hurts it from the pose before the move", () => {
    const play = duel();
    const { scene } = play;
    const missile = missileAt(play, HERE);
    const { position, orientation } = missilePoseOf(missile);
    const offset = vec(0, 0, hullRadius("python") + 60);
    const python = park(scene, "python", add(HERE, offset));

    const events = stepWithEnds(scene, all([missile]));

    const amount = missileBlastDamage(
      WARHEAD,
      scale(noseOf({ orientation }), 750),
      offset,
      python.radius,
      vec(0, 0, 0),
    );
    expect(ofKind(events, "shipHit")).toEqual([
      expect.objectContaining({
        source: missile.id,
        target: python.id,
        amount: expect.closeTo(amount, 6) as number,
      }),
    ]);
    expect(python.energy).toBeCloseTo(500 - amount, 6);
    expect(missileEvents(events)).toEqual([
      {
        kind: "missileDetonated",
        missile: missile.id,
        position,
        forward: noseOf({ orientation }),
      },
    ]);
    expect(length(noseOf({ orientation }))).toBeCloseTo(1, 12);
    expect(ofKind(events, "shipDestroyed")).toEqual([]);
    expect(ofKind(events, "entityRemoved")).toEqual([
      { kind: "entityRemoved", id: missile.id },
    ]);
  });

  it("throws its wreckage from the pose before the move", () => {
    let pieces = 0;
    for (let worldSeed = 1; worldSeed <= 8; worldSeed += 1) {
      const wreckageAt = (speed: number) => {
        const play = duel({ worldSeed });
        stepWithEnds(play.scene, all([missileAt(play, HERE, speed)]));
        return piecesIn(play.scene).map(({ specKey, position }) => ({
          specKey,
          position,
        }));
      };
      const flying = wreckageAt(750);
      // The same missile standing still there.
      expect(flying).toEqual(wreckageAt(0));
      pieces += flying.length;
    }
    expect(pieces).toBeGreaterThan(0);
  });

  it("is no blast without a row in the warhead table", () => {
    const play = duel({ warheads: null });
    // Without the table no missile is launched, so this one is spawned.
    const spawned = spawnEntity(
      play.scene.world,
      {
        kind: "missile",
        specKey: "missile",
        scanClass: "CLASS_MISSILE",
        position: HERE,
        orientation: identity(),
        radius: WARHEAD.radius,
        maxEnergy: WARHEAD.maxEnergy,
        ai: createPriorityAi("pirate", 0),
      },
      play.scene.player.tick,
    );
    if (!spawned.ok) throw new Error(`spawn refused: ${spawned.reason}`);
    park(play.scene, "python", add(HERE, vec(150, 0, 0)));

    const events = stepWithEnds(play.scene, all([spawned.entity]));

    expect(ofKind(events, "shipHit")).toEqual([]);
    expect(missileEvents(events).map(({ kind }) => kind)).toEqual([
      "missileDestroyed",
    ]);
  });
});

it("an end without a blast hurts nobody and posts the place and the nose alone", () => {
  const play = duel();
  const missile = missileAt(play, HERE);
  const { position, orientation } = missilePoseOf(missile);
  const python = park(
    play.scene,
    "python",
    add(HERE, vec(0, 0, hullRadius("python") + 60)),
  );

  const events = stepWithEnds(play.scene, all([missile], "selfDestruct"));

  expect(ofKind(events, "shipHit")).toEqual([]);
  expect(python.energy).toBe(500);
  expect(missileEvents(events)).toStrictEqual([
    {
      kind: "missileDestroyed",
      position,
      forward: noseOf({ orientation }),
    },
  ]);
  expect(ofKind(events, "entityRemoved")).toEqual([
    { kind: "entityRemoved", id: missile.id },
  ]);
});

it.each(["detonate", "selfDestruct"] as const)(
  "%s pushes a ship near it once, from the pose before the move",
  (verb) => {
    // The push reaches 2.5 radii of the missile, 26 m, to a ship's hull.
    const play = duel();
    const missile = missileAt(play, HERE);
    const near = vec(hullRadius("adder") + 15, 0, 0);
    const adder = park(play.scene, "adder", add(HERE, near), 10_000);

    stepWithEnds(play.scene, all([missile], verb));

    expectVelocity(adder.velocity, pushOn(play.scene, adder, HERE));
  },
);

it("both ends leave the wreckage of a missile that is shot down", () => {
  let pieces = 0;
  for (let worldSeed = 1; worldSeed <= 8; worldSeed += 1) {
    const [detonated, ended, shot] = (
      ["detonate", "selfDestruct", "laser"] as const
    ).map((way) => {
      const play = duel({ worldSeed });
      const missile = missileAt(play, HERE, 0);
      if (way === "laser") {
        stepWithEnds(play.scene, new Map(), [shotAt(missile)]);
      } else stepWithEnds(play.scene, all([missile], way));
      return piecesIn(play.scene).map(({ specKey }) => specKey);
    });
    expect(detonated).toEqual(shot);
    expect(ended).toEqual(shot);
    pieces += shot?.length ?? 0;
  }
  expect(pieces).toBeGreaterThan(0);
});

it("a missile that the player shoots down in the step it asks to detonate deals no blast", () => {
  const play = duel();
  const missile = missileAt(play, HERE);
  const python = park(play.scene, "python", add(HERE, vec(150, 0, 0)));

  const events = stepWithEnds(play.scene, all([missile]), [shotAt(missile)]);

  expect(ofKind(events, "shipHit").map(({ target }) => target)).toEqual([
    missile.id,
  ]);
  expect(python.energy).toBe(500);
  expect(missileEvents(events).map(({ kind }) => kind)).toEqual([
    "missileDestroyed",
  ]);
});

describe("two missiles that detonate in one step", () => {
  /** A Python beside each, out of the other's reach. */
  function pair(apart: number) {
    const play = duel();
    const missiles = salvo(play, [HERE, add(HERE, vec(apart, 0, 0))]);
    const [first, second] = missiles;
    if (first === undefined || second === undefined) throw new Error("no pair");
    const beside = vec(hullRadius("python") + 60, 0, 0);
    park(play.scene, "python", sub(HERE, beside));
    park(play.scene, "python", add(second.position, beside));
    return { scene: play.scene, missiles, first, second };
  }

  it("260 m apart both deal their blast, the lower id first", () => {
    const { scene, missiles, first, second } = pair(260);
    const events = stepWithEnds(scene, all([...missiles].reverse()));
    expect(blastSources(events)).toEqual([first.id, second.id]);
    expect(
      ofKind(events, "missileDetonated").map(({ missile }) => missile),
    ).toEqual([first.id, second.id]);
    expect(ofKind(events, "missileDestroyed")).toEqual([]);
  });

  it("100 m apart only the lower id detonates, and hits the other at its kept pose (the salvo rule)", () => {
    const { scene, missiles, first, second } = pair(100);
    const kept = missilePoseOf(second);
    const course = scale(noseOf(first), 750);
    const amount = missileBlastDamage(
      WARHEAD,
      course,
      sub(kept.position, first.position),
      second.radius,
      scale(noseOf(second), 750),
    );

    const events = stepWithEnds(scene, all(missiles));

    expect(blastSources(events)).toEqual([first.id]);
    expect(
      ofKind(events, "shipHit").filter(({ target }) => target === second.id),
    ).toEqual([
      expect.objectContaining({
        amount: expect.closeTo(amount, 6) as number,
      }),
    ]);
    expect(missileEvents(events)).toEqual([
      expect.objectContaining({ kind: "missileDetonated", missile: first.id }),
      expect.objectContaining({
        kind: "missileDestroyed",
        position: kept.position,
      }),
    ]);
  });
});

it("a target that dies by the blast and explodes first does not move the missile's wreckage", () => {
  const run = (worldSeed: number, energy: number) => {
    const play = duel({ worldSeed });
    // Parked before the launch, so its id is the lower one.
    const adder = park(
      play.scene,
      "adder",
      add(HERE, vec(hullRadius("adder") + 15, 0, 0)),
      energy,
    );
    const missile = missileAt(play, HERE);
    expect(adder.id).toBeLessThan(missile.id);
    const events = stepWithEnds(play.scene, all([missile]));
    const dead = ofKind(events, "shipDestroyed").map(({ id }) => id);
    expect(dead).toEqual(energy === 5 ? [adder.id] : []);
    return piecesIn(play.scene);
  };
  let pieces = 0;
  for (let worldSeed = 1; worldSeed <= 8; worldSeed += 1) {
    const alone = run(worldSeed, 10_000);
    // The missile breaks up last, behind the pieces of the Adder.
    const both = run(worldSeed, 5);
    expect(both.slice(both.length - alone.length)).toEqual(alone);
    pieces += alone.length;
  }
  expect(pieces).toBeGreaterThan(0);
});

/** The second half of a step alone: the resolution of `shots`. */
function resolveAlone(scene: MissileScene): SimEvent[] {
  return resolveShots(
    scene.world,
    true,
    scene.player,
    scene.combat,
    [],
    scene.options,
    DT,
    layout,
    AI_REGISTRY,
    undefined,
    [],
    npcStepFactsFor(scene.options, scene.combat),
  );
}

it("an end whose missile has left the store before the ledger does nothing", () => {
  const play = duel();
  const { scene } = play;
  const missile = missileAt(play, HERE);
  park(scene, "python", add(HERE, vec(150, 0, 0)));
  stepWorldWithEnds(scene, all([missile]));
  expect(hasOpenEnd(scene.world, missile.id)).toBe(true);
  killEntity(scene.world, missile.id);
  scene.world.store.commit();

  expect(resolveAlone(scene)).toEqual([]);
  expect(scene.world.missileEnds).toEqual([]);
});

it("a dead player leaves no launch and no end behind", () => {
  const play = duel();
  const { scene, launcher, target } = play;
  const missile = missileAt(play, HERE);
  requestMissileLaunch(scene.world, {
    launcherId: launcher.id,
    targetId: target.id,
    missileKey: "EQ_MISSILE",
  });
  requestMissileEnd(scene.world, missile, true, missilePoseOf(missile));
  scene.player.mode = "dead";

  expect(resolveAlone(scene)).toEqual([]);
  expect(scene.world.missileLaunches).toEqual([]);
  expect(scene.world.missileEnds).toEqual([]);
});

describe("every end posts one event for the renderer", () => {
  /** Step until the missile `id` is gone; at most 20 steps. */
  function untilGone(
    scene: MissileScene,
    id: EntityId,
    step: () => SimEvent[],
  ): SimEvent[] {
    const events: SimEvent[] = [];
    for (let i = 0; i < 20 && scene.world.store.get(id); i += 1) {
      events.push(...step());
    }
    return events;
  }

  const WAYS: readonly (readonly [
    string,
    "missileDetonated" | "missileDestroyed",
    (play: Duel) => { missile: Entity; events: SimEvent[] },
  ])[] = [
    [
      "a detonation",
      "missileDetonated",
      (play) => {
        const missile = missileAt(play, HERE);
        return { missile, events: stepWithEnds(play.scene, all([missile])) };
      },
    ],
    [
      "a self-destruct",
      "missileDestroyed",
      (play) => {
        const missile = missileAt(play, HERE);
        const ends = all([missile], "selfDestruct");
        return { missile, events: stepWithEnds(play.scene, ends) };
      },
    ],
    [
      "the player's laser",
      "missileDestroyed",
      (play) => {
        const missile = missileAt(play, HERE);
        const shots = [shotAt(missile)];
        return {
          missile,
          events: stepWithEnds(play.scene, new Map(), shots),
        };
      },
    ],
    [
      "the contact with the planet",
      "missileDestroyed",
      (play) => {
        const { position, radius } = layout.planet;
        const missile = missileAt(play, sub(position, vec(0, 0, radius + 50)));
        const step = () => stepWithEnds(play.scene, new Map());
        return { missile, events: untilGone(play.scene, missile.id, step) };
      },
    ],
  ];

  it.each(WAYS)("%s", (_, kind, end) => {
    const { missile, events } = end(duel());
    expect(missileEvents(events).map((event) => event.kind)).toEqual([kind]);
    expect(ofKind(events, "shipDestroyed")).toEqual([]);
    expect(ofKind(events, "entityRemoved")).toEqual([
      { kind: "entityRemoved", id: missile.id },
    ]);
  });

  it("the blast of another missile", () => {
    const play = duel();
    const [first, second] = salvo(play, [HERE, add(HERE, vec(100, 0, 0))]);
    if (first === undefined || second === undefined) throw new Error("no pair");
    const events = stepWithEnds(play.scene, all([first]));
    expect(missileEvents(events).map(({ kind }) => kind)).toEqual([
      "missileDetonated",
      "missileDestroyed",
    ]);
    expect(ofKind(events, "entityRemoved").map(({ id }) => id)).toEqual([
      first.id,
      second.id,
    ]);
  });
});

it("random ends and shots: every missile that asked is gone with one event, and a shot one deals no blast", () => {
  const plan = fc.record({
    worldSeed: fc.integer({ min: 1, max: 2_147_483_647 }),
    missiles: fc.array(
      fc.record({
        /** From the one before: in reach of its blast (100 m) or not. */
        gap: fc.constantFrom(100, 260, 400),
        verb: fc.constantFrom("detonate" as const, "selfDestruct" as const),
        /** From the hull of its own target: the reach is 436 m. */
        targetAt: fc.integer({ min: 20, max: 900 }),
        targetEnergy: fc.constantFrom(5, 10_000),
      }),
      { minLength: 1, maxLength: 4 },
    ),
    shots: fc.array(fc.nat({ max: 3 }), { maxLength: 4 }),
  });
  let mixed = 0;
  fc.assert(
    fc.property(plan, ({ worldSeed, missiles: plans, shots }) => {
      const play = duel({ worldSeed });
      const { scene } = play;
      let x = 0;
      const places = plans.map(({ gap }) => add(HERE, vec((x += gap), 0, 0)));
      const missiles = salvo(play, places);
      for (const [i, { targetAt, targetEnergy }] of plans.entries()) {
        const above = vec(0, hullRadius("adder") + targetAt, 0);
        park(scene, "adder", add(places[i] ?? HERE, above), targetEnergy);
      }
      const ends: EndOrders = new Map(
        missiles.map(({ id }, i) => [id, plans[i]?.verb ?? "detonate"]),
      );
      const aimedAt = shots.flatMap((i) => missiles[i] ?? []);
      const shotDown = new Set(aimedAt.map(({ id }) => id));

      const events = stepWithEnds(scene, ends, aimedAt.map(shotAt));

      expect(missilesOf(scene.world)).toEqual([]);
      const removed = ofKind(events, "entityRemoved").map(({ id }) => id);
      expect(removed.filter((id) => ends.has(id))).toEqual([...ends.keys()]);
      expect(missileEvents(events)).toHaveLength(missiles.length);
      const detonated = new Set(
        ofKind(events, "missileDetonated").map(({ missile }) => missile),
      );
      for (const id of detonated) {
        expect(ends.get(id)).toBe("detonate");
        expect(shotDown.has(id)).toBe(false);
      }
      const sources = blastSources(events);
      expect(sources).toEqual([...sources].sort((a, b) => a - b));
      for (const id of sources) expect(detonated.has(id)).toBe(true);
      expect(events.filter(({ kind }) => kind === "aiFaulted")).toEqual([]);
      if (missiles.length - shotDown.size >= 2 && shotDown.size > 0) mixed += 1;
    }),
    { seed: 20263507, numRuns: 200 },
  );
  // Not vacuous: two ends and a missile shot down in one step were drawn.
  expect(mixed).toBeGreaterThan(0);
}, 120_000);
