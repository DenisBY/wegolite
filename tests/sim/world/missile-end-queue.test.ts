// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The end a missile asks for (Phase 35, AI-06, CBT-22, plan 35-07): the queue
 * between its think and the ledger of the same step, and what a detonation and
 * an end without a blast do. The order of the tick stands in the header of
 * `src/sim/world/missile-ends.ts`. The missiles ask through the real think and
 * the real control (`stepWithEnds`), without a tree.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { defenseTargets } from "../../../src/sim/ai/priority/state.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import type { AiModule } from "../../../src/sim/ai/types.js";
import { playerLaserRay } from "../../../src/sim/combat/aim.js";
import type { ShotRequest } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { add, length, sub, vec } from "../../../src/sim/math.js";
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
  takeMissileEnds,
} from "../../../src/sim/world/missile-ends.js";
import { requestMissileLaunch } from "../../../src/sim/world/missile-launch.js";
import {
  deliverAiEventNow,
  drainAiEventsNow,
  stepWorld,
} from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import { killEntity, postAiEvent } from "../../../src/sim/world/world.js";
import {
  missilesOf,
  missileWorld,
  placeMissile,
  stepMissiles,
  stepWithEnds,
  stepWithRegistry,
  stepWorldWithEnds,
} from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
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

function duel(worldSeed = 1): Duel {
  const scene = missileWorld({ worldSeed });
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
