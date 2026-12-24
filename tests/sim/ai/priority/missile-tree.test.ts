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
  launchAdjust,
  readSlot,
  setLaunchAdjust,
} from "../../../../src/sim/ai/priority/state.js";
import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import { add, length, rotate, sub, vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../../src/sim/sim.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import { stepView } from "../../../../src/sim/world/view-impl.js";
import type { WarheadTable } from "../../../../src/sim/world/warheads.js";
import { killEntity } from "../../../../src/sim/world/world.js";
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
const LAUNCHER_AT = add(FAR, vec(5_000, 0, 0));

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
