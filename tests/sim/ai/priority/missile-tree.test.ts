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

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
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
import { npcStepFactsFor } from "../../../../src/sim/sim.js";
import { DT } from "../../../../src/sim/time.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import { stepView } from "../../../../src/sim/world/view-impl.js";
import type { WarheadTable } from "../../../../src/sim/world/warheads.js";
import { killEntity, postAiEvent } from "../../../../src/sim/world/world.js";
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
function duel(offset: Vec3 = vec(0, 0, 3_000), warheads?: WarheadTable): Duel {
  const scene = missileWorld(warheads === undefined ? {} : { warheads });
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
    missileKey: "EQ_MISSILE",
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
  const table = new Map(missileWarheads());
  const facts = table.get("EQ_MISSILE");
  if (facts === undefined) throw new Error("no standard missile");
  return table.set("EQ_MISSILE", { ...facts, range });
}

/** The range and the proximity the compiled standard missile carries. */
function standardFacts(): {
  readonly range: number;
  readonly proximity: number;
} {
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
    const facts = missileWarheads().get("EQ_MISSILE");
    if (facts === undefined) throw new Error("no standard missile");
    const warheads = new Map(missileWarheads()).set("EQ_MISSILE", {
      ...facts,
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

/** The cosine between `missile`'s nose and the way to `target`, both as they are now. */
function cosineTo(missile: Entity, target: Entity): number {
  const nose = rotate(missile.orientation, vec(0, 0, -1));
  return dot(normalizeVec(sub(target.position, missile.position)), nose);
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
    const scene = duel();
    stepMissiles(scene.scene, 1);
    return scene;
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
