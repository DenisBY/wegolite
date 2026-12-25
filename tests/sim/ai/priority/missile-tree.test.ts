// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's AI (Phase 35, AI-06, CBT-22, plan 35-09): the functions, the
 * handler set and the tree of `oolite-missileAI.js`. The expected values are
 * Oolite's rules at the lines cited (`oolite-missileAI.js`,
 * `oolite-priorityai.js`, pin 7437f22), never a run of the code under test.
 * Every missile here left its launcher through the real drain; its view, its
 * control and its step are the real ones.
 */

import { describe, expect, it } from "vitest";

import {
  createPriorityAi,
  PRIORITY_TABLES,
} from "../../../../src/sim/ai/priority.js";
import { MISSILE_BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours-missile.js";
import { MISSILE_CONDITIONS } from "../../../../src/sim/ai/priority/conditions-missile.js";
import { MISSILE_CONFIGURATIONS } from "../../../../src/sim/ai/priority/configurations-missile.js";
import {
  HANDLER_SETS,
  STANDARD_SET_IDS,
} from "../../../../src/sim/ai/priority/handlers.js";
import { MISSILE_RESPONSES } from "../../../../src/sim/ai/priority/responses-missile.js";
import {
  foundTarget,
  isStarted,
  launchAdjust,
  primaryAggressor,
  readSlot,
  setLaunchAdjust,
} from "../../../../src/sim/ai/priority/state.js";
import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import { missileBlastDamage } from "../../../../src/sim/combat/blast.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import {
  add,
  dot,
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { escortCoordinates } from "../../../../src/sim/npc/escort.js";
import { npcStepFactsFor } from "../../../../src/sim/sim.js";
import { DT } from "../../../../src/sim/time.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import { ecmProofAnswer } from "../../../../src/sim/world/ecm-proof.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { MissileKey } from "../../../../src/sim/world/limits.js";
import { missilePoseOf } from "../../../../src/sim/world/missile-ends.js";
import type { MissilePose } from "../../../../src/sim/world/missile-ends.js";
import { hashWorld } from "../../../../src/sim/world/serialize.js";
import type { EcmAnswer } from "../../../../src/sim/world/view.js";
import { stepView } from "../../../../src/sim/world/view-impl.js";
import type {
  MissileFacts,
  WarheadTable,
} from "../../../../src/sim/world/warheads.js";
import { killEntity, postAiEvent } from "../../../../src/sim/world/world.js";
import { fullHullTable } from "../../../helpers/hull-table.js";
import { missileFlights } from "../../../helpers/missile-fixtures.js";
import {
  launchAndStep,
  missileWarheads,
  missileWorld,
  stepMissiles,
} from "../../../helpers/missile-scenario.js";
import type { MissileScene } from "../../../helpers/missile-scenario.js";
import { FAR } from "../../../helpers/scoop-scenario.js";
import {
  FACING_PLUS_Z,
  flyTo,
  hullRadius,
  layout,
  spawnShip,
} from "../../npc/world-support.js";

/** The launcher of a duel stands here, clear of the player at `FAR`. */
const LAUNCHER_AT = add(FAR, vec(5_000, 0, 1_000));

/** The top speed of both missiles (`shipdata.plist`, `max_flight_speed`). */
const TOP_SPEED = 750;

interface Duel {
  readonly scene: MissileScene;
  readonly launcher: Entity;
  readonly target: Entity;
  readonly missile: Entity;
}

/** A Viper facing +Z has fired at a Python that stands at `offset` from it. */
function duel(
  offset: Vec3 = vec(0, 0, 3_000),
  warheads?: WarheadTable,
  worldSeed = 1,
  missileKey: MissileKey = "EQ_MISSILE",
): Duel {
  const scene = missileWorld({
    worldSeed,
    ...(warheads === undefined ? {} : { warheads }),
  });
  const launcher = spawnShip(scene.world, {
    specKey: "viper",
    position: LAUNCHER_AT,
    orientation: FACING_PLUS_Z,
    radius: hullRadius("viper"),
  });
  const target = spawnShip(scene.world, {
    specKey: "python",
    position: add(LAUNCHER_AT, offset),
    radius: hullRadius("python"),
  });
  const { missile } = launchAndStep(scene, {
    launcherId: launcher.id,
    targetId: target.id,
    missileKey,
  });
  return { scene, launcher, target, missile };
}

function aiOf(ship: Entity): AiComponent {
  if (ship.ai === null) throw new Error("the ship has no AI");
  return ship.ai;
}

/**
 * What `missile`'s AI sees and can do now. With `known` false the step has no
 * warhead table, so the view knows nothing of the missile's type.
 */
function contextOf(
  { player, world, combat, options }: MissileScene,
  missile: Entity,
  known = true,
): AiContext {
  const { warheads, ...bare } = options;
  const facts = npcStepFactsFor(
    known && warheads !== undefined ? { ...bare, warheads } : bare,
    combat,
    { player, layout, world },
  );
  const view = stepView(world, player, layout, undefined, facts);
  return {
    self: missile.id,
    view,
    ctl: createShipControl(world, missile.id, player.tick, view),
    ai: aiOf(missile),
    random: () => {
      throw new Error("no function of the missile draws");
    },
  };
}

/** The real warhead table with another range for the standard missile. */
function withRange(range: number): WarheadTable {
  return new Map(missileWarheads()).set("EQ_MISSILE", {
    ...standardFacts(),
    range,
  });
}

/** The facts of the compiled standard missile. */
function standardFacts(): MissileFacts {
  const facts = missileWarheads().get("EQ_MISSILE");
  if (facts === undefined) throw new Error("no standard missile");
  return facts;
}

describe("the conditions of the missile", () => {
  it("should be out of fuel beyond its range and not at it (oolite-priorityai.js:2687-2695)", () => {
    const { scene, missile } = duel();
    const { conditionMissileOutOfFuel } = MISSILE_CONDITIONS;

    expect(standardFacts().range).toBe(30_000);
    missile.odometer = 30_000;
    expect(conditionMissileOutOfFuel(contextOf(scene, missile))).toBe(false);
    missile.odometer = 30_000.01;
    expect(conditionMissileOutOfFuel(contextOf(scene, missile))).toBe(true);
  });

  it("should take the range from the facts of its type", () => {
    const { scene, missile } = duel(undefined, withRange(12_000));
    const { conditionMissileOutOfFuel } = MISSILE_CONDITIONS;

    missile.odometer = 12_000;
    expect(conditionMissileOutOfFuel(contextOf(scene, missile))).toBe(false);
    missile.odometer = 12_001;
    expect(conditionMissileOutOfFuel(contextOf(scene, missile))).toBe(true);
  });

  it("should fly 30 km without facts (oolite-priorityai.js:2689)", () => {
    const { scene, missile } = duel();
    const { conditionMissileOutOfFuel } = MISSILE_CONDITIONS;

    missile.odometer = 30_000;
    expect(conditionMissileOutOfFuel(contextOf(scene, missile, false))).toBe(
      false,
    );
    missile.odometer = 30_001;
    expect(conditionMissileOutOfFuel(contextOf(scene, missile, false))).toBe(
      true,
    );
  });

  it("should need the launch evasion exactly while the launch adjust is set (oolite-priorityai.js:2681-2684)", () => {
    const { scene, missile } = duel();
    const { conditionMissileNeedsLaunchEvasion } = MISSILE_CONDITIONS;
    const needed = (): boolean =>
      conditionMissileNeedsLaunchEvasion(contextOf(scene, missile));

    setLaunchAdjust(aiOf(missile), false);
    expect(needed()).toBe(false);
    setLaunchAdjust(aiOf(missile), true);
    expect(needed()).toBe(true);
    expect(needed()).toBe(true);
    setLaunchAdjust(aiOf(missile), false);
    expect(needed()).toBe(false);
  });

  it("should have a target while its target is in the world (oolite-priorityai.js:2627-2630)", () => {
    const { scene, missile, target } = duel();
    const { conditionHasTarget } = MISSILE_CONDITIONS;
    const has = (): boolean => conditionHasTarget(contextOf(scene, missile));

    expect(has()).toBe(true);
    missile.nav.targetId = NO_ENTITY;
    expect(has()).toBe(false);
    missile.nav.targetId = target.id;
    killEntity(scene.world, target.id);
    expect(has()).toBe(false);
  });
});

describe("configurationMissileAdjustLaunch (oolite-priorityai.js:4370-4380)", () => {
  it("should clear the launch adjust and leave the point one metre above the missile at full speed", () => {
    const { scene, missile } = duel();
    // A rolled missile, so its own up is not the world's.
    missile.orientation = { w: Math.SQRT1_2, x: 0, y: 0, z: Math.SQRT1_2 };
    setLaunchAdjust(aiOf(missile), true);

    MISSILE_CONFIGURATIONS.configurationMissileAdjustLaunch(
      contextOf(scene, missile),
    );

    expect(launchAdjust(aiOf(missile))).toBe(false);
    const above = add(
      missile.position,
      rotate(missile.orientation, vec(0, 1, 0)),
    );
    expect(length(sub(missile.nav.destination, above))).toBeLessThan(1e-6);
    expect(missile.nav.desiredRange).toBe(100_000);
    expect(missile.nav.desiredSpeed).toBe(TOP_SPEED);
  });
});

describe("the behaviours of the missile", () => {
  it("should fly at its target until the proximity of its type (oolite-priorityai.js:3733-3755)", () => {
    const warheads = new Map(missileWarheads()).set("EQ_MISSILE", {
      ...standardFacts(),
      proximity: 40,
    });
    const { scene, missile } = duel(undefined, warheads);

    MISSILE_BEHAVIOURS.behaviourMissileInterceptTarget(
      contextOf(scene, missile),
    );

    expect(missile.nav.behaviour).toBe("INTERCEPT_TARGET");
    expect(missile.nav.desiredRange).toBe(40);
    expect(readSlot(aiOf(missile).params, "hs")).toBe("missile");
  });

  it("should take a proximity of 25 m without facts (oolite-priorityai.js:3744)", () => {
    const { scene, missile } = duel();

    MISSILE_BEHAVIOURS.behaviourMissileInterceptTarget(
      contextOf(scene, missile, false),
    );

    expect(missile.nav.desiredRange).toBe(25);
  });

  it("should idle under its own handlers without a target", () => {
    const { scene, missile } = duel();
    missile.nav.targetId = NO_ENTITY;

    MISSILE_BEHAVIOURS.behaviourMissileInterceptTarget(
      contextOf(scene, missile),
    );

    expect(missile.nav.behaviour).toBe("IDLE");
    expect(readSlot(aiOf(missile).params, "hs")).toBe("missile");
  });

  it("should ask for one end without a blast to destroy itself (oolite-priorityai.js:3787-3789)", () => {
    const { scene, missile } = duel();

    MISSILE_BEHAVIOURS.behaviourMissileSelfDestruct(contextOf(scene, missile));

    expect(
      scene.world.missileEnds.map(({ id, blast }) => ({ id, blast })),
    ).toEqual([{ id: missile.id, blast: false }]);
  });
});

describe("the handler set of the missile", () => {
  it("should answer its own events and none of the standard ones (oolite-priorityai.js:4965-4971)", () => {
    expect(HANDLER_SETS.missile).toEqual({
      commsMessageReceived: "missile_commsMessageReceived",
      shipHitByECM: "missile_shipHitByECM",
      shipTargetLost: "missile_shipTargetLost",
      shipAchievedDesiredRange: "missile_shipAchievedDesiredRange",
    });
    expect(STANDARD_SET_IDS).not.toContain("missile");
  });

  it("should detonate within the desired range (oolite-priorityai.js:5733-5770)", () => {
    const { scene, missile } = duel();

    MISSILE_RESPONSES.missile_shipAchievedDesiredRange(
      contextOf(scene, missile),
    );

    expect(
      scene.world.missileEnds.map(({ id, blast }) => ({ id, blast })),
    ).toEqual([{ id: missile.id, blast: true }]);
  });

  it("should only look again when its target is lost (oolite-priorityai.js:5727-5730)", () => {
    const { scene, missile } = duel();
    // Its first step gives a missile, as any ship, its accuracy.
    stepMissiles(scene, 1);
    aiOf(missile).wakeTick = scene.player.tick + 300;
    const nav = structuredClone(missile.nav);

    MISSILE_RESPONSES.missile_shipTargetLost(contextOf(scene, missile));

    // `reconsiderNow`: 0.1 + (10 - accuracy) / 10 s (:459-468), and no
    // accuracy is below -5.
    expect(aiOf(missile).wakeTick).toBeGreaterThan(scene.player.tick);
    expect(aiOf(missile).wakeTick).toBeLessThanOrEqual(
      scene.player.tick + 1.6 * TICKS_PER_SECOND + 1,
    );
    expect(missile.nav).toEqual(nav);
    expect(scene.world.missileEnds).toEqual([]);
  });

  it("should have its responses in the table the AI runs with", () => {
    expect(PRIORITY_TABLES.responses).toMatchObject(MISSILE_RESPONSES);
  });
});

// ---------------------------------------------------------------------------
// The tree and its start

const noseOf = ({ orientation }: Pick<Entity, "orientation">): Vec3 =>
  rotate(orientation, vec(0, 0, -1));

/** The cosine between `missile`'s nose and the way to `target`, both as they are now. */
function cosineTo(missile: Entity, target: Entity): number {
  const way = normalizeVec(sub(target.position, missile.position));
  return dot(way, noseOf(missile));
}

/** The point at `distance` from `from` whose direction has `cosine` to +Z, to the +X side. */
function pointAt(from: Vec3, distance: number, cosine: number): Vec3 {
  const across = Math.sqrt(1 - cosine * cosine);
  return add(from, scale(vec(across, 0, cosine), distance));
}

/** Where a missile of a Viper that faces +Z at `LAUNCHER_AT` starts. */
const LAUNCH_POINT = duel().missile.position;

/** A small target at `position`, so that it touches nobody, drifting at `velocity`. */
function duelAt(position: Vec3, velocity = vec(0, 0, 0)): Duel {
  const scene = missileWorld();
  const launcher = spawnShip(scene.world, {
    specKey: "viper",
    position: LAUNCHER_AT,
    orientation: FACING_PLUS_Z,
    radius: hullRadius("viper"),
  });
  const target = spawnShip(scene.world, {
    specKey: "viper",
    position,
    radius: 1,
  });
  target.velocity = velocity;
  const { missile } = launchAndStep(scene, {
    launcherId: launcher.id,
    targetId: target.id,
    missileKey: "EQ_MISSILE",
  });
  return { scene, launcher, target, missile };
}

/** Let `missile` look at its priorities in the next step, whatever its wake. */
function lookNow(scene: MissileScene, missile: Entity): SimEvent[] {
  aiOf(missile).wakeTick = scene.player.tick + 1;
  return stepMissiles(scene, 1);
}

const kindsOf = (events: readonly SimEvent[]): readonly string[] =>
  events.map((event) => event.kind);

/** What the missile's own AI and its end own of it: no engine write is in here. */
function courseOf({ world }: MissileScene, missile: Entity): unknown {
  return {
    live: world.store.get(missile.id) === missile,
    target: missile.nav.targetId,
    behaviour: missile.nav.behaviour,
    handlerSet: readSlot(aiOf(missile).params, "hs"),
    wake: aiOf(missile).wakeTick,
    ends: world.missileEnds.length,
  };
}

describe("the launch adjust is the launch's (oolite-missileAI.js:42-45)", () => {
  it.each([
    ["ahead", 1, false],
    ["abeam", 0, false],
    ["at exactly -0.8", -0.8, false],
    ["just beyond", -0.801, true],
    ["dead astern", -1, true],
  ])(
    "should ask for the evasion of a target %s: cosine %d, %s",
    (_name, cosine, evades) => {
      const { missile, target } = duelAt(pointAt(LAUNCH_POINT, 100, cosine));

      // The scene, before the rule: the launch point does not depend on the
      // target, and at the edge the direction is exact.
      expect(missile.position).toEqual(LAUNCH_POINT);
      if (cosine === -0.8) expect(cosineTo(missile, target)).toBe(-0.8);
      else expect(cosineTo(missile, target)).toBeCloseTo(cosine, 6);
      expect(launchAdjust(aiOf(missile))).toBe(evades);
    },
  );

  it("should ask for no evasion of a target at the missile's own place", () => {
    const { missile, target } = duelAt(LAUNCH_POINT);

    expect(target.position).toEqual(missile.position);
    expect(launchAdjust(aiOf(missile))).toBe(false);
  });

  it("should judge a target at rest at the launch, not after the missile's first move", () => {
    const { scene, missile, target } = duelAt(
      pointAt(LAUNCH_POINT, 100, -0.79),
    );
    const atLaunch = cosineTo(missile, target);
    stepMissiles(scene, 1);
    const moved = cosineTo(missile, target);

    expect(atLaunch).toBeGreaterThan(-0.8);
    expect(moved).toBeLessThan(-0.8);
    expect(launchAdjust(aiOf(missile))).toBe(false);
  });

  it("should judge a drifting target at the launch, not after its next move", () => {
    // It drifts before the launch of the same step reads its place.
    const drift = vec(500, 0, 0);
    const { scene, missile, target } = duelAt(
      sub(pointAt(LAUNCH_POINT, 100, -0.802), scale(drift, DT)),
      drift,
    );
    const atLaunch = cosineTo(missile, target);
    stepMissiles(scene, 1);
    const moved = cosineTo(missile, target);

    expect(atLaunch).toBeLessThan(-0.8);
    expect(moved).toBeGreaterThan(-0.8);
    expect(launchAdjust(aiOf(missile))).toBe(true);
  });
});

describe("the start of the missile's tree (oolite-missileAI.js:31-50)", () => {
  it.each([false, true])(
    "should fly at full speed and set its priorities, and leave the launch adjust %s",
    (adjust) => {
      const { scene, missile } = duel();
      missile.nav.desiredSpeed = 150;
      setLaunchAdjust(aiOf(missile), adjust);
      expect(isStarted(aiOf(missile))).toBe(false);

      stepMissiles(scene, 1);

      expect(isStarted(aiOf(missile))).toBe(true);
      expect(readSlot(aiOf(missile).params, "tree")).toBe("missile");
      expect(missile.nav.desiredSpeed).toBe(TOP_SPEED);
      expect(launchAdjust(aiOf(missile))).toBe(adjust);
      // The engine's own delay before the first look: up to a second (:578).
      const { tick } = scene.player;
      expect(aiOf(missile).wakeTick).toBeGreaterThan(tick);
      expect(aiOf(missile).wakeTick).toBeLessThanOrEqual(
        tick + TICKS_PER_SECOND,
      );
    },
  );

  it("should count the metres the missile flies", () => {
    const { scene, missile } = duel();
    let flown = 0;
    for (let i = 0; i < 20; i += 1) {
      stepMissiles(scene, 1);
      flown += missile.speed * DT;
    }

    expect(flown).toBeGreaterThan(20);
    expect(missile.odometer).toBeCloseTo(flown, 3);
  });
});

describe("the missile's priorities (oolite-missileAI.js:50-83)", () => {
  /** A missile past its start, with a target ahead and nothing else to do. */
  function started(): Duel {
    const flight = duel();
    stepMissiles(flight.scene, 1);
    return flight;
  }

  it("should end first when its range is spent, evasion and target or not", () => {
    const { scene, missile } = started();
    setLaunchAdjust(aiOf(missile), true);
    missile.odometer = 30_001;

    const events = lookNow(scene, missile);

    expect(kindsOf(events)).toContain("missileDestroyed");
    expect(kindsOf(events)).not.toContain("missileDetonated");
    expect(scene.world.store.get(missile.id)).toBeUndefined();
  });

  it("should fly the evasion before it homes, and look again after 2 s", () => {
    const { scene, missile } = started();
    setLaunchAdjust(aiOf(missile), true);

    lookNow(scene, missile);

    expect(missile.nav.desiredRange).toBe(100_000);
    expect(missile.nav.behaviour).toBe("FLY_RANGE_FROM_DESTINATION");
    expect(launchAdjust(aiOf(missile))).toBe(false);
    // A wake that falls on a tick fires on the next one (`wakeTickAfter`).
    const wait = aiOf(missile).wakeTick - scene.player.tick;
    expect(wait).toBeGreaterThanOrEqual(2 * TICKS_PER_SECOND);
    expect(wait).toBeLessThanOrEqual(2 * TICKS_PER_SECOND + 1);
  });

  it("should home on its target, and look again after 5 s", () => {
    const { scene, missile } = started();

    lookNow(scene, missile);

    expect(missile.nav.behaviour).toBe("INTERCEPT_TARGET");
    expect(readSlot(aiOf(missile).params, "hs")).toBe("missile");
    const wait = aiOf(missile).wakeTick - scene.player.tick;
    expect(wait).toBeGreaterThanOrEqual(5 * TICKS_PER_SECOND);
    expect(wait).toBeLessThanOrEqual(5 * TICKS_PER_SECOND + 1);
  });

  it("should end without a blast when it has no target", () => {
    const { scene, missile, target } = started();
    killEntity(scene.world, target.id);

    const events = lookNow(scene, missile);

    expect(kindsOf(events)).toContain("missileDestroyed");
    expect(kindsOf(events)).not.toContain("missileDetonated");
  });
});

describe("what a missile hears of other ships", () => {
  /** An attack on the missile, a call for help and an offence beside it. */
  function hearOthers({ scene, launcher, target, missile }: Duel): void {
    const { world } = scene;
    const to = missile.id;
    postAiEvent(world, { to, name: "shipAttacked", a: launcher.id });
    postAiEvent(world, {
      to,
      name: "helpRequestReceived",
      a: target.id,
      b: launcher.id,
    });
    postAiEvent(world, {
      to,
      name: "offenceCommittedNearby",
      a: launcher.id,
      b: target.id,
    });
    stepMissiles(scene, 1);
  }

  it("should change nothing of its course before its first look", () => {
    const flight = duel();
    const { scene, missile, launcher } = flight;
    stepMissiles(scene, 1);
    aiOf(missile).wakeTick = scene.player.tick + 60;
    const course = courseOf(scene, missile);
    expect(course).toMatchObject({ live: true, handlerSet: null });

    hearOthers(flight);

    expect(courseOf(scene, missile)).toEqual(course);
    // The engine's own writes (`ENGINE_EFFECTS`) are made all the same: the
    // primary aggressor and the found target.
    expect(primaryAggressor(aiOf(missile))).toBe(launcher.id);
    expect(foundTarget(aiOf(missile))).toBe(launcher.id);
  });

  it("should change nothing of its course while it homes", () => {
    const flight = duel();
    const { scene, missile, target } = flight;
    stepMissiles(scene, 1);
    lookNow(scene, missile);
    const course = courseOf(scene, missile);
    expect(course).toMatchObject({
      live: true,
      target: target.id,
      behaviour: "INTERCEPT_TARGET",
      handlerSet: "missile",
      ends: 0,
    });

    hearOthers(flight);

    expect(courseOf(scene, missile)).toEqual(course);
  });
});

// ---------------------------------------------------------------------------
// An E.C.M. pulse

/** A source whose pulse in `tick` gives the hardened `missile` the answer `wanted`. */
function sourceWith(
  { world }: MissileScene,
  missile: Entity,
  tick: number,
  wanted: EcmAnswer,
): EntityId {
  for (let source = 1; source <= 1_000; source += 1) {
    if (ecmProofAnswer(world.worldSeed, missile.id, tick, source) === wanted)
      return source;
  }
  throw new Error(`no source gives ${wanted}`);
}

/** The next step of `scene`, with a pulse of `source` at `ship`. */
function pulse(
  scene: MissileScene,
  ship: Entity,
  source: EntityId,
): SimEvent[] {
  postAiEvent(scene.world, { to: ship.id, name: "shipHitByECM", a: source });
  return stepMissiles(scene, 1);
}

describe("the answer to an E.C.M. pulse (oolite-priorityai.js:5669-5715)", () => {
  const BLASTS: Readonly<Record<EcmAnswer, readonly boolean[]>> = {
    none: [],
    detonate: [true],
    destroy: [false],
  };

  describe.each(["none", "detonate", "destroy"] as const)(
    "of a hardened missile that answers %s",
    (answer) => {
      it.each([
        ["accuracy 5, a look in 4 s", 5, 4, 0.6],
        ["accuracy 0, a look in 4 s", 0, 4, 1.1],
        ["accuracy 5, no look pending", 5, 0, 0.6],
        ["accuracy 5, a look in 0.2 s", 5, 0.2, 0.2],
        ["accuracy 0, a look in 0.2 s", 0, 0.2, 0.2],
      ])(
        "should ask for its end and look again in time: %s",
        (_name, accuracy, pending, expected) => {
          const { scene, missile } = duel(
            undefined,
            undefined,
            1,
            "EQ_HARDENED_MISSILE",
          );
          stepMissiles(scene, 1);
          const { tick } = scene.player;
          missile.steer.accuracy = accuracy;
          aiOf(missile).wakeTick =
            pending === 0 ? 0 : tick + pending * TICKS_PER_SECOND;

          MISSILE_RESPONSES.missile_shipHitByECM(contextOf(scene, missile), [
            sourceWith(scene, missile, tick, answer),
          ]);

          expect(scene.world.missileEnds.map(({ blast }) => blast)).toEqual(
            BLASTS[answer],
          );
          // `reconsiderNow` (:459-468): 0.1 + (10 - accuracy) / 10 s, unless an
          // earlier look is pending. A wake that falls on a tick fires on the
          // next one (`wakeTickAfter`).
          const wait = aiOf(missile).wakeTick - tick;
          const ticks = Math.round(expected * TICKS_PER_SECOND);
          if (pending === expected) expect(wait).toBe(ticks);
          else expect([ticks, ticks + 1]).toContain(wait);
        },
      );
    },
  );

  it.each([
    ["a standard missile", true],
    ["a missile of an unknown type", false],
  ])(
    "should end %s without a blast, whoever sends the pulse",
    (_name, known) => {
      for (const source of [1, 2, 3, 50, 999]) {
        const { scene, missile } = duel();

        MISSILE_RESPONSES.missile_shipHitByECM(
          contextOf(scene, missile, known),
          [source],
        );

        expect(scene.world.missileEnds.map(({ blast }) => blast)).toEqual([
          false,
        ]);
      }
    },
  );

  it("should leave a homing hardened missile on its course, with an earlier look", () => {
    const { scene, missile } = duel(
      undefined,
      undefined,
      1,
      "EQ_HARDENED_MISSILE",
    );
    stepMissiles(scene, 1);
    lookNow(scene, missile);
    const course = courseOf(scene, missile);
    const { tick } = scene.player;

    pulse(scene, missile, sourceWith(scene, missile, tick + 1, "none"));

    const wake = aiOf(missile).wakeTick;
    expect(wake).toBeLessThanOrEqual(tick + 1 + 1.6 * TICKS_PER_SECOND + 1);
    expect(courseOf(scene, missile)).toEqual({ ...Object(course), wake });
  });

  /** A missile that has not looked at itself yet, or that flies its evasion. */
  const DEAF: Readonly<Record<string, (flight: Duel) => string | null>> = {
    "before its first look": ({ missile }) => {
      aiOf(missile).wakeTick += 30;
      return null;
    },
    "during its evasion": ({ scene, missile }) => {
      setLaunchAdjust(aiOf(missile), true);
      lookNow(scene, missile);
      return "approachDestination";
    },
  };

  it.each(
    Object.keys(DEAF).flatMap((when) =>
      (["EQ_MISSILE", "EQ_HARDENED_MISSILE"] as const).map(
        (missileKey) => [when, missileKey] as const,
      ),
    ),
  )("should change nothing %s: %s (D-03)", (when, missileKey) => {
    const flown = (pulsed: boolean): readonly string[] => {
      const flight = duel(undefined, undefined, 1, missileKey);
      const { scene, missile } = flight;
      stepMissiles(scene, 1);
      const handlerSet = DEAF[when]?.(flight);
      expect(readSlot(aiOf(missile).params, "hs")).toBe(handlerSet);
      const { tick } = scene.player;
      return Array.from({ length: 20 }, (_, i) => {
        // Each pulse would end the missile if it heard it.
        const source = sourceWith(scene, missile, tick + 1 + i, "destroy");
        if (pulsed) pulse(scene, missile, source);
        else stepMissiles(scene, 1);
        expect(scene.world.store.get(missile.id)).toBe(missile);
        return hashWorld(scene.player, scene.world, scene.combat);
      });
    };

    expect(flown(true)).toEqual(flown(false));
  });

  it("should be the missile's alone: no other ship hears a pulse", () => {
    for (const [id, set] of Object.entries(HANDLER_SETS)) {
      expect(Object.hasOwn(set, "shipHitByECM"), id).toBe(id === "missile");
    }
    const flown = (pulsed: boolean): string => {
      const scene = missileWorld();
      const pirate = spawnShip(scene.world, {
        specKey: "viper",
        position: LAUNCHER_AT,
        radius: hullRadius("viper"),
        steered: true,
      });
      pirate.ai = createPriorityAi("pirate", scene.player.tick);
      stepMissiles(scene, 200);
      // It runs its tree, with handlers of its own.
      expect(readSlot(aiOf(pirate).params, "hs")).not.toBeNull();
      if (pulsed) pulse(scene, pirate, 1);
      else stepMissiles(scene, 1);
      return hashWorld(scene.player, scene.world, scene.combat);
    };

    expect(flown(true)).toBe(flown(false));
  });
});

// ---------------------------------------------------------------------------
// From the launch to the end, in the whole world

/** The desired range of the evasion, which no other behaviour of a missile sets. */
const EVASION_RANGE = 100_000;

/** What a flight did: its ticks from the launch on, and how it ended. */
interface Flight {
  readonly ticks: number;
  /** The missile before its move of the last tick, where its end takes place. */
  readonly before: MissilePose;
  readonly events: readonly SimEvent[];
}

/** Step until `missile` is gone, `onTick` seeing the scene after every tick it is alive. */
function flyToEnd(
  scene: MissileScene,
  missile: Entity,
  seconds: number,
  onTick: () => void = () => undefined,
): Flight {
  for (let ticks = 1; ticks <= seconds * TICKS_PER_SECOND; ticks += 1) {
    const before = missilePoseOf(missile);
    const events = stepMissiles(scene, 1);
    if (scene.world.store.get(missile.id) === undefined) {
      return { ticks, before, events };
    }
    onTick();
  }
  throw new Error(`the missile still flies after ${String(seconds)} s`);
}

/** `flight` ended in a blast, within the proximity of `target`'s hull. */
function expectBlastAt(
  { before, events }: Flight,
  missile: Entity,
  target: Entity,
): void {
  const blasts = events.filter((event) => event.kind === "missileDetonated");
  expect(blasts).toEqual([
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
  expect(gap).toBeLessThan(standardFacts().proximity);
}

/** `flight` ended without a blast. */
function expectPlainEnd({ events }: Flight): void {
  expect(kindsOf(events)).toContain("missileDestroyed");
  expect(kindsOf(events)).not.toContain("missileDetonated");
  expect(kindsOf(events)).not.toContain("shipHit");
}

describe("a missile flies from its launch to its end", () => {
  it("should home on a parked Python 3 km ahead and hurt it by the blast of its pose", () => {
    const { scene, missile, target } = duel();
    target.maxEnergy = 1_000_000;
    target.energy = 1_000_000;

    const flight = flyToEnd(scene, missile, 30);

    expectBlastAt(flight, missile, target);
    const { position, speed, drift } = flight.before;
    const amount = missileBlastDamage(
      standardFacts(),
      add(drift, scale(noseOf(flight.before), speed)),
      sub(target.position, position),
      target.radius,
      vec(0, 0, 0),
    );
    expect(amount).toBeGreaterThan(0);
    expect(1_000_000 - target.energy).toBeCloseTo(amount, 6);
  });

  it.each([
    ["at exactly its proximity of 25 m", 25, "still flies"],
    ["inside it", 24.5, "detonates"],
  ])("should judge a gap %s: %d m, it %s", (_name, gap, outcome) => {
    const { scene, missile, target } = duel();
    stepMissiles(scene, 1);
    lookNow(scene, missile);
    // Whole numbers, so that the gap between the two hulls is exact.
    missile.radius = 10;
    target.radius = 86;
    missile.position = sub(target.position, vec(0, 0, 86 + 10 + gap));

    const events = stepMissiles(scene, 1);

    expect(
      kindsOf(events).includes("missileDetonated")
        ? "detonates"
        : "still flies",
    ).toBe(outcome);
    expect(scene.world.store.get(missile.id) === undefined).toBe(
      outcome === "detonates",
    );
  });

  it("should fly its evasion for 2 s, then turn to a target 2 km dead astern", () => {
    const { scene, missile, target } = duel(vec(0, 0, -2_000));
    expect(launchAdjust(aiOf(missile))).toBe(true);
    let evading = 0;

    const flight = flyToEnd(scene, missile, 60, () => {
      if (missile.nav.desiredRange === EVASION_RANGE) evading += 1;
    });

    expect(evading).toBeGreaterThanOrEqual(2 * TICKS_PER_SECOND);
    expect(evading).toBeLessThanOrEqual(2 * TICKS_PER_SECOND + 1);
    expectBlastAt(flight, missile, target);
  });

  it("should evade the same way when its launcher flies on with an escort of its own", () => {
    // A launcher that is steered hands its escorts their slots every tick, and
    // the missile is its child too.
    const scene = missileWorld();
    const { world } = scene;
    const launcher = spawnShip(world, {
      specKey: "viper",
      position: LAUNCHER_AT,
      orientation: FACING_PLUS_Z,
      radius: hullRadius("viper"),
      speed: 200,
      steered: true,
    });
    flyTo(launcher, add(LAUNCHER_AT, vec(0, 0, 100_000)), 200);
    const escort = spawnShip(world, {
      specKey: "viper",
      position: add(LAUNCHER_AT, vec(-600, 0, -300)),
      orientation: FACING_PLUS_Z,
      radius: hullRadius("viper"),
      speed: 200,
      steered: true,
      ownerId: launcher.id,
      escortSlot: 0,
    });
    escort.nav.behaviour = "FORMATION_FORM_UP";
    const target = spawnShip(world, {
      specKey: "python",
      position: add(LAUNCHER_AT, vec(0, 0, -2_000)),
      radius: hullRadius("python"),
    });
    const { missile } = launchAndStep(scene, {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    });
    let evading = 0;
    let above: Vec3 | undefined;

    const flight = flyToEnd(scene, missile, 60, () => {
      expect(escort.steer.escortSlot).toBe(0);
      const slot = escortCoordinates(launcher, launcher.radius, 0);
      expect(length(sub(escort.nav.destination, slot))).toBeLessThan(1e-6);
      if (missile.nav.desiredRange !== EVASION_RANGE) return;
      evading += 1;
      // The configuration runs after the move of its tick, so this is the pose
      // it saw.
      above ??= add(
        missile.position,
        rotate(missile.orientation, vec(0, 1, 0)),
      );
      expect(missile.nav.destination).toEqual(above);
    });

    expect(evading).toBeGreaterThanOrEqual(2 * TICKS_PER_SECOND);
    expect(evading).toBeLessThanOrEqual(2 * TICKS_PER_SECOND + 1);
    expectBlastAt(flight, missile, target);
  });

  it("should take the recorded time over 8 km from a Cobra Mk III", () => {
    const recorded = missileFlights().find(({ name }) => name === "ahead0");
    if (recorded === undefined) throw new Error("no recorded flight ahead0");
    const cobra = fullHullTable().get("cobra3-trader");
    if (cobra === undefined) throw new Error("no hull of a Cobra Mk III");
    const scene = missileWorld();
    const launcher = spawnShip(scene.world, {
      specKey: "cobra3-trader",
      position: LAUNCHER_AT,
      orientation: FACING_PLUS_Z,
      radius: cobra.collisionRadius,
    });
    const target = spawnShip(scene.world, {
      specKey: "python",
      position: add(LAUNCHER_AT, vec(0, 0, 8_000)),
      // The recorded target's.
      radius: 86.342445,
    });
    const { missile } = launchAndStep(scene, {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    });
    // The recorded missile starts here too: behind the middle of its launcher.
    expect(missile.position.z - LAUNCHER_AT.z).toBeCloseTo(-42.25, 1);

    const flight = flyToEnd(scene, missile, 20);

    expectBlastAt(flight, missile, target);
    expect(
      Math.abs(flight.ticks / TICKS_PER_SECOND - recorded.flightSeconds),
    ).toBeLessThan(0.05);
  });

  it("should look at its priorities within the first second after its start, and fly straight until then", () => {
    const looks = new Set<number>();
    for (let worldSeed = 1; worldSeed <= 50; worldSeed += 1) {
      const { scene, missile } = duel(vec(4_000, 0, 0), undefined, worldSeed);
      const nose = noseOf(missile);
      stepMissiles(scene, 1);
      expect(isStarted(aiOf(missile))).toBe(true);
      let ticks = 0;
      while (readSlot(aiOf(missile).params, "hs") === null) {
        expect(noseOf(missile)).toEqual(nose);
        stepMissiles(scene, 1);
        ticks += 1;
        expect(ticks).toBeLessThanOrEqual(TICKS_PER_SECOND + 1);
      }
      looks.add(ticks);
      // It does turn once it homes.
      stepMissiles(scene, 10);
      expect(noseOf(missile)).not.toEqual(nose);
    }
    expect(looks.size).toBeGreaterThanOrEqual(10);
  });

  it("should end without a blast at its first look when its target is gone by then", () => {
    const { scene, missile, target } = duel();
    stepMissiles(scene, 1);
    const firstLook = aiOf(missile).wakeTick;
    expect(firstLook).toBeGreaterThan(scene.player.tick + 1);
    killEntity(scene.world, target.id);

    const flight = flyToEnd(scene, missile, 2);

    expectPlainEnd(flight);
    expect(scene.player.tick).toBe(firstLook);
  });

  it("should end without a blast at the first look after its range is spent", () => {
    const { scene, missile } = duel(vec(0, 0, 20_000));
    stepMissiles(scene, TICKS_PER_SECOND + 2);
    expect(missile.nav.behaviour).toBe("INTERCEPT_TARGET");
    missile.odometer = 29_990;
    const nextLook = aiOf(missile).wakeTick;

    const flight = flyToEnd(scene, missile, 6);

    expect(missile.odometer).toBeGreaterThan(30_000);
    expectPlainEnd(flight);
    expect(scene.player.tick).toBe(nextLook);
    expect(flight.ticks).toBeLessThanOrEqual(5 * TICKS_PER_SECOND + 1);
  });
});
