// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * NPC ships scoop cargo pods (AI-12, plan 24-14): Oolite's `canScoop:`,
 * `behaviour_tractored:` and `scoopUpProcess:` for a ship that is not the player
 * (`ShipEntity.m:3729-3803, 11183-11378`). The kinds are the compiled ones; the
 * scoop positions and capacities below are read from `shipdata.plist`, not from
 * the code.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { aiSystemFactsFor } from "../../../src/app/session/step-options.js";
import type { AiEvent } from "../../../src/sim/ai/types.js";
import { resolveCollisions } from "../../../src/sim/combat/collide.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { scoopIn } from "../../../src/sim/combat/scoop.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  axisAngle,
  identity,
  length,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { flightTableFrom } from "../../../src/sim/npc/stats.js";
import type { FlightRecord } from "../../../src/sim/npc/stats.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { npcHoldCount } from "../../../src/sim/world/npc-hold.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  createWorld,
  killEntity,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { committedAiTrafficContent, galaxy0 } from "../../helpers/ai-world.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { FIXTURE_POD } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import {
  FAR,
  playerInFlight,
  scoopOptions,
  spawnPiece,
} from "../../helpers/scoop-scenario.js";
import type { PieceInit } from "../../helpers/scoop-scenario.js";

/** Ahead of the nose and above it: an NPC has no underside rule. */
const AHEAD_AND_ABOVE = vec(0, 3, -90);
const TOWARDS_THE_SHIP = vec(0, 0, 10);
/** Fast enough for a light hull's ram to do damage. */
const FAST_TOWARDS_THE_SHIP = vec(0, 0, 60);

describe("an NPC with a scoop", () => {
  it("should tow in a pod that drifts into it and put it at index 0 of its hold", () => {
    const scene = npcScene();
    const pirate = scene.ship("cobra3-pirate");
    pirate.holdScooped = [{ commodity: "textiles", amount: 1 }];
    const pod = scene.pod(AHEAD_AND_ABOVE, {
      commodity: "gold",
      amount: 7,
      velocity: TOWARDS_THE_SHIP,
    });

    const towedTicks = scene.stepUntilGone(pod);

    expect(towedTicks).toBeGreaterThan(1);
    expect(pirate.holdScooped).toEqual([
      { commodity: "gold", amount: 7 },
      { commodity: "textiles", amount: 1 },
    ]);
    expect(scene.hits).toEqual([]);
  });

  it("should hear once what it scooped, after the pod has left the world", () => {
    const scene = npcScene();
    const pirate = scene.ship("cobra3-pirate");
    const pod = scene.pod(AHEAD_AND_ABOVE, {
      commodity: "gold",
      amount: 7,
      velocity: TOWARDS_THE_SHIP,
    });

    scene.stepUntilGone(pod);
    scene.step();

    expect(scene.heard).toEqual([
      {
        event: {
          to: pirate.id,
          name: "shipScoopedOther",
          a: pod.id,
          commodity: "gold",
        },
        subjectInWorld: false,
      },
    ]);
  });

  it("should fill its hold with the last pod and then ram the next one", () => {
    // A Gecko holds 3 (`max_cargo`).
    const scene = npcScene();
    const gecko = scene.ship("gecko", { cargo: 2 });
    const last = scene.pod(AHEAD_AND_ABOVE, { velocity: TOWARDS_THE_SHIP });
    scene.stepUntilGone(last);
    expect(npcHoldCount(gecko)).toBe(3);

    const next = scene.pod(AHEAD_AND_ABOVE, {
      velocity: FAST_TOWARDS_THE_SHIP,
    });
    const towedTicks = scene.stepUntilHit(next);

    expect(towedTicks).toBe(0);
    expect(npcHoldCount(gecko)).toBe(3);
  });

  it("should send the event for a pod with no contents, but put nothing in the hold", () => {
    const scene = npcScene();
    const pirate = scene.ship("cobra3-pirate");
    const pod = scene.towed(pirate, vec(0, -5.5, -25), {
      commodity: "",
      amount: 0,
    });

    scene.step();

    expect(pod.dead).toBe(true);
    expect(npcHoldCount(pirate)).toBe(0);
    expect(scene.heard.map(({ event }) => event)).toEqual([
      { to: pirate.id, name: "shipScoopedOther", a: pod.id },
    ]);
  });

  it("should take the pod from a rival before the scooper hears of it", () => {
    const scene = npcScene();
    const pirate = scene.ship("cobra3-pirate");
    const rival = scene.ship("gecko", { offset: vec(2_000, 0, 0) });
    const pod = scene.towed(pirate, vec(0, -5.5, -25));
    rival.nav.targetId = pod.id;
    // Queued before the step, so the rival's handler runs before the scooper's.
    postAiEvent(scene.world, {
      to: rival.id,
      name: "shipCloseContact",
      a: pod.id,
    });

    scene.step();

    expect(
      scene.heard.map(({ event, subjectInWorld }) => [
        event.to,
        subjectInWorld,
      ]),
    ).toEqual([
      [rival.id, false],
      [pirate.id, false],
    ]);
  });

  it("should never hold more pods than its hull has room for", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.array(fc.integer({ min: 0, max: 60 }), { minLength: 1 }),
        (cargo, distances) => {
          const scene = npcScene();
          const gecko = scene.ship("gecko", { cargo });
          for (const distance of distances) {
            scene.towed(gecko, vec(0, -6.6 - distance, -8.4));
          }

          for (let tick = 0; tick < 240; tick += 1) scene.step();

          expect(npcHoldCount(gecko)).toBe(
            Math.min(3, cargo + distances.length),
          );
        },
      ),
      { numRuns: 15 },
    );
  });
});

describe("an NPC without a scoop", () => {
  it("should ram a pod that drifts into it", () => {
    // The shuttle has room for 30 pods and `has_scoop` 0.
    const scene = npcScene();
    const shuttle = scene.ship("shuttle");
    const pod = scene.pod(AHEAD_AND_ABOVE, { velocity: FAST_TOWARDS_THE_SHIP });

    const towedTicks = scene.stepUntilHit(pod);

    expect(towedTicks).toBe(0);
    expect(npcHoldCount(shuttle)).toBe(0);
    expect(scene.heard).toEqual([]);
  });
});

describe("a pod in tow by an NPC", () => {
  it("should be pulled straight to the kind's scoop position, turned with the ship", () => {
    // The Python's `scoop_position` is "0.0 -15.0 -21.5": aft of its centre, so
    // at +z here. A quarter turn about +y carries +z to +x.
    const scene = npcScene();
    const python = scene.ship("python-trader", {
      orientation: axisAngle(0, 1, 0, Math.PI / 2),
    });
    const pod = scene.towed(python, vec(21.5, -15 - 100, 0));

    scene.step();

    expect(pod.velocity.y).toBeGreaterThan(0);
    expect(pod.velocity.x).toBeCloseTo(0, 5);
    expect(pod.velocity.z).toBeCloseTo(0, 5);
  });

  it.each([
    { gap: -0.1, behaviour: "TRACTORED" },
    { gap: 0.1, behaviour: "IDLE" },
  ])(
    "should be $behaviour $gap m from the two radii and 250 m",
    ({ gap, behaviour }) => {
      const scene = npcScene();
      const gecko = scene.ship("gecko");
      const reach = gecko.radius + FIXTURE_POD.radius + 250;
      const pod = scene.towed(gecko, vec(0, -6.6 - reach - gap, -8.4));

      scene.step();

      expect(pod.nav.behaviour).toBe(behaviour);
    },
  );

  it("should still be pulled by a full ship, and let go only at its scoop", () => {
    // Oolite drops a pod on its way in for a full hold only for the player
    // (`ShipEntity.m:3768-3778`).
    const scene = npcScene();
    const gecko = scene.ship("gecko", { cargo: 3 });
    const far = scene.towed(gecko, vec(0, -60, -8.4));
    const near = scene.towed(gecko, vec(0, -6.6, -8.4));

    scene.step();

    expect(far.nav).toMatchObject({
      behaviour: "TRACTORED",
      targetId: gecko.id,
    });
    expect(near.dead).toBe(false);
    expect(near.nav).toMatchObject({
      behaviour: "IDLE",
      targetId: NO_ENTITY,
    });
  });

  it("should fly free when its hauler is destroyed", () => {
    const scene = npcScene();
    const pirate = scene.ship("cobra3-pirate");
    const pod = scene.towed(pirate, vec(0, -60, -25));
    killEntity(scene.world, pirate.id);

    scene.step();

    expect(pod.dead).toBe(false);
    expect(pod.nav).toMatchObject({ behaviour: "IDLE", targetId: NO_ENTITY });
    expect(length(pod.velocity)).toBe(0);
  });
});

describe("the scoop position in the flight table", () => {
  it("should be the compiled one with z negated", () => {
    const python = realNpcFlightTable().find(
      ({ specKey }) => specKey === "python-trader",
    );

    expect(python?.scoopPosition).toEqual(vec(0, -15, 21.5));
  });

  it.each([
    { name: "missing", scoopPosition: {} },
    { name: "not finite", scoopPosition: { scoopPosition: [0, NaN, 1] } },
  ] as const)("should be left out when it is $name", ({ scoopPosition }) => {
    const record: FlightRecord = {
      key: "hull",
      maxFlightSpeed: 300,
      maxFlightRoll: 2,
      maxFlightPitch: 1,
      thrust: 32,
      mass: 1000,
      forwardWeapon: "EQ_WEAPON_NONE",
      ...scoopPosition,
    };

    expect(flightTableFrom([record])[0]).not.toHaveProperty("scoopPosition");
  });
});

describe("the commodity of an AI event", () => {
  const post = (commodity: string): readonly AiEvent[] => {
    const world = createWorld(1);
    postAiEvent(world, { to: 101, name: "shipScoopedOther", commodity });
    return world.aiQueue;
  };

  it.each(["food", "a".repeat(64)])("should travel as %j", (commodity) => {
    expect(post(commodity)).toEqual([
      { to: 101, name: "shipScoopedOther", commodity },
    ]);
  });

  it.each(["", "a".repeat(65), "Food", "gem-stones", "__proto__"])(
    "should have the event dropped as %j",
    (commodity) => {
      expect(post(commodity)).toEqual([]);
    },
  );
});

// Helpers

const { layout, system } = laveFixture();

/** Clear of the player, which takes no part. */
const PLACE = vec(5_000, 0, 0);

/** The app's options with the kinds' scoops and holds. */
function npcScoopOptions(): StepOptions {
  const { ai } = committedAiTrafficContent();
  if (ai === undefined) throw new Error("the content has no AI facts");
  return {
    ...scoopOptions(undefined),
    aiSystem: aiSystemFactsFor(system, {
      galaxy: galaxy0(),
      commodities: commoditiesFixture(),
      roleCategories: ai.roleCategories,
      shipKinds: ai.shipKinds,
    }),
  };
}

interface Heard {
  readonly event: AiEvent;
  /** Whether the body `event.a` was in the world when the handler ran. */
  readonly subjectInWorld: boolean;
}

interface NpcScene {
  readonly world: World;
  /** The events the ships' AIs received, in order. */
  readonly heard: readonly Heard[];
  /** The collision damage of every tick so far. */
  readonly hits: readonly HitRecord[];
  readonly ship: (
    specKey: string,
    init?: {
      readonly cargo?: number;
      readonly offset?: Vec3;
      readonly orientation?: Quat;
    },
  ) => Entity;
  readonly pod: (offset: Vec3, init?: PieceInit) => Entity;
  /** A pod `offset` from `hauler` and in tow by it. */
  readonly towed: (hauler: Entity, offset: Vec3, init?: PieceInit) => Entity;
  readonly step: () => void;
  /** Step until `pod` has left the world; the ticks it was in tow. */
  readonly stepUntilGone: (pod: Entity) => number;
  /** Step until `pod` takes collision damage; the ticks it was in tow. */
  readonly stepUntilHit: (pod: Entity) => number;
}

/** Ships at rest far from everything, with the world step and the collisions. */
function npcScene(): NpcScene {
  const world = createWorld(24);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const options = npcScoopOptions();
  const heard: Heard[] = [];
  const hits: HitRecord[] = [];
  const registry: AiRegistry = {
    "test-pilot": {
      think: () => undefined,
      onEvent: (ctx, event) => {
        heard.push({
          event,
          subjectInWorld: ctx.view.body(event.a ?? NO_ENTITY) !== undefined,
        });
      },
    },
  };
  const step = (): void => {
    player.tick += 1;
    const facts = npcStepFactsFor(options, combat);
    stepWorld(world, player, layout, DT, registry, facts);
    hits.push(
      ...resolveCollisions(world, player, combat, options, layout).records,
    );
  };
  const stepUntil = (pod: Entity, done: () => boolean): number => {
    let towed = 0;
    for (let tick = 0; tick < 2_400; tick += 1) {
      step();
      if (done()) return towed;
      if (pod.nav.behaviour === "TRACTORED") towed += 1;
    }
    throw new Error("nothing happened to the pod");
  };
  const radiusOf = (specKey: string): number => {
    const hull = options.combat?.hulls?.get(specKey);
    if (hull === undefined) throw new Error(`no hull ${specKey}`);
    return hull.collisionRadius;
  };
  const pod = (offset: Vec3, init?: PieceInit): Entity =>
    spawnPiece(world, add(PLACE, offset), init);
  return {
    world,
    heard,
    hits,
    step,
    ship: (specKey, init = {}) => {
      const result = spawnEntity(
        world,
        {
          kind: "ship",
          specKey,
          scanClass: "CLASS_NEUTRAL",
          position: add(FAR, add(PLACE, init.offset ?? vec(0, 0, 0))),
          orientation: init.orientation ?? identity(),
          radius: radiusOf(specKey),
          maxEnergy: 256,
          cargo: init.cargo ?? 0,
          ai: {
            aiKey: "test-pilot",
            params: {},
            wakeTick: 0,
            nextThinkTick: 0,
          },
        },
        0,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      return result.entity;
    },
    pod,
    towed: (hauler, offset, init) => {
      const piece = pod(offset, init);
      scoopIn(piece, hauler.id);
      return piece;
    },
    stepUntilGone: (piece) => stepUntil(piece, () => piece.dead),
    stepUntilHit: (piece) =>
      stepUntil(piece, () => hits.some(({ target }) => target === piece.id)),
  };
}
