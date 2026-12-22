// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player scoops an escape capsule (LAW-05, AI-17, plan 32-08) through the
 * real `stepSim`: Oolite's `canScoop:` takes a capsule as it takes a cargo pod
 * (`ShipEntity.m:11183-11209`), `getTractoredBy:` turns its AI off
 * (`11211-11233`), `behaviour_tractored:` pulls it with the pod's rule and
 * leaves its thrust at 0 (`3729-3803`), so `applyThrust:` neither brakes nor
 * ramps it and still moves it forward (`5808-5843`), and `scoopUp:` puts one
 * tonne of slaves with the capsule's crew into the hold (`11244-11378`).
 */

import { describe, expect, it } from "vitest";

import { createShuttleAi } from "../../../src/sim/ai/priority.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import {
  PLAYER_SCOOP_POSITION,
  playerTractorHauler,
  scoopIn,
  tractorStep,
} from "../../../src/sim/combat/scoop.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  identity,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import { createWorld } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import {
  FAR,
  playerInFlight,
  scooped,
  scoopOptions,
  spawnPiece,
  stepScene,
  workingScoop,
} from "../../helpers/scoop-scenario.js";

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const MODEL: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

/** The insured test crew (legal status 0, insurance 125). */
const INSURED: CrewRecord = TEST_CAPSULE_CREWS[0] ?? fail("no test crew");

/** Ahead of the nose and a little low: the hull of a slow ship reaches it. */
const AHEAD_AND_BELOW = vec(0, -10, -60);

/** The id of a hulk that launched a capsule; no entity of the scene has it. */
const LAUNCHING_HULK_ID = 4_321;

/** On top of the hull, where the scoop refuses a body (above the ship). */
const ON_THE_HULL = vec(25, 4, -10);

describe("the player's scoop and an escape capsule", () => {
  it("takes a capsule in tow at the contact, with its AI off and the player as its hauler", () => {
    const { world, step } = scene({ collisions: true, speed: 10 });
    const capsule = capsuleAt(world, AHEAD_AND_BELOW, {
      ai: createShuttleAi(1_000_000),
    });

    let ticks = 0;
    while (capsule.nav.behaviour !== "TRACTORED" && ticks < 600) {
      step();
      ticks += 1;
    }

    expect(capsule.nav).toMatchObject({
      behaviour: "TRACTORED",
      targetId: PLAYER_ID,
    });
    expect(capsule.ai).toBeNull();
    expect(capsule.dead).toBe(false);
  });

  it("makes the player the owner of a capsule it tows, in place of the hulk that launched it", () => {
    // `getTractoredBy:` sets the hauler as the owner (`ShipEntity.m:11220`).
    const { world, step } = scene({ collisions: true, speed: 10 });
    const capsule = capsuleAt(world, AHEAD_AND_BELOW, {
      ai: createShuttleAi(1_000_000),
    });
    capsule.ownerId = LAUNCHING_HULK_ID;

    let ticks = 0;
    while (capsule.nav.behaviour !== "TRACTORED" && ticks < 600) {
      step();
      ticks += 1;
    }

    expect(capsule.nav.behaviour).toBe("TRACTORED");
    expect(capsule.ownerId).toBe(PLAYER_ID);
  });

  it("scoops it into the hold as a tonne of slaves that carries a copy of its crew, and says so with the crew", () => {
    const { world, combat, step } = scene({ collisions: true, speed: 10 });
    combat.hold = [{ commodity: "textiles", amount: 1 }];
    const capsule = capsuleAt(world, AHEAD_AND_BELOW);
    const aboard = capsule.crew;

    const seen: ReturnType<typeof scooped> = [];
    for (let tick = 0; tick < 600 && seen.length === 0; tick += 1) {
      seen.push(...scooped(step()));
    }

    expect(seen).toEqual([
      {
        kind: "cargoScooped",
        scooper: PLAYER_ID,
        commodity: "slaves",
        amount: 1,
        holdFull: false,
        crew: INSURED,
      },
    ]);
    expect(combat.hold).toEqual([
      { commodity: "slaves", amount: 1, crew: INSURED },
      { commodity: "textiles", amount: 1 },
    ]);
    const stowed = combat.hold[0]?.crew;
    expect(stowed).not.toBe(aboard);
    expect(stowed).not.toBe(seen[0]?.crew);
    expect(stowed?.seed).not.toBe(aboard?.seed);
    expect(world.store.get(capsule.id)).toBeUndefined();
  });

  it("announces a scooped cargo pod as before, with no crew", () => {
    const { world, combat, step } = scene({ collisions: true, speed: 10 });
    spawnPiece(world, AHEAD_AND_BELOW, { commodity: "gold", amount: 7 });

    const seen: ReturnType<typeof scooped> = [];
    for (let tick = 0; tick < 600 && seen.length === 0; tick += 1) {
      seen.push(...scooped(step()));
    }

    expect(seen).toEqual([
      {
        kind: "cargoScooped",
        scooper: PLAYER_ID,
        commodity: "gold",
        amount: 7,
        holdFull: false,
      },
    ]);
    expect(seen[0] !== undefined && "crew" in seen[0]).toBe(false);
    expect(combat.hold).toEqual([{ commodity: "gold", amount: 7 }]);
    expect("crew" in (combat.hold[0] ?? {})).toBe(false);
  });
});

describe("a capsule in tow", () => {
  /** Out of the scoop's reach (more than twice its radius), well inside the range. */
  const OFFSET = add(PLAYER_SCOOP_POSITION, vec(0, -40, 0));

  it.each([
    { speed: 0, says: "at rest" },
    { speed: 30, says: "flying forward at 30 m/s" },
  ])(
    "moves once per tick, $says: the pulled velocity, unbraked, and its own forward speed, kept",
    ({ speed }) => {
      const { world, player, step } = scene();
      const capsule = inTow(world, OFFSET, { velocity: vec(3, -2, 1) });
      capsule.speed = speed;
      const before = capsule.position;
      const twin: Entity = { ...capsule, velocity: capsule.velocity };
      tractorStep(twin, playerTractorHauler(player), MODEL.mass, DT);
      const pulled = twin.velocity;
      const nose = rotate(capsule.orientation, vec(0, 0, -1));

      step();

      expect(capsule.nav.behaviour).toBe("TRACTORED");
      expect(capsule.velocity).toEqual(pulled);
      expect(capsule.speed).toBe(speed);
      const moved = sub(capsule.position, before);
      const expected = add(scale(pulled, DT), scale(nose, speed * DT));
      expect(moved.x).toBeCloseTo(expected.x, 6);
      expect(moved.y).toBeCloseTo(expected.y, 6);
      expect(moved.z).toBeCloseTo(expected.z, 6);
    },
  );

  it("passes through the hull unharmed, where a free capsule is rammed", () => {
    const towed = scene({ collisions: true, speed: 60 });
    const inside = inTow(towed.world, ON_THE_HULL);
    const free = scene({ collisions: true, speed: 60 });
    const loose = capsuleAt(free.world, ON_THE_HULL);

    const towedEvents = towed.step();
    const freeEvents = free.step();

    expect(towedEvents.filter(({ kind }) => kind === "shipHit")).toEqual([]);
    expect(inside.energy).toBe(inside.maxEnergy);
    expect(freeEvents.some(({ kind }) => kind === "shipHit")).toBe(true);
    expect(loose.nav.behaviour).not.toBe("TRACTORED");
  });
});

// Helpers

function fail(message: string): never {
  throw new Error(message);
}

interface SceneInit {
  /** Off by default: the tow is the world step's, with no contact in the way. */
  readonly collisions?: boolean;
  readonly speed?: number;
}

/** The scoop scene's options with the capsule's facts in the debris content. */
function capsuleOptions(collisions: boolean): StepOptions {
  const options = scoopOptions(workingScoop(), collisions);
  const combat = options.combat ?? fail("the scoop options have no combat");
  return {
    ...options,
    combat: { ...combat, debris: { ...debrisFixture(), capsule: MODEL } },
  };
}

/** A player in flight with an empty hold, and the tick of its world. */
function scene({ collisions = false, speed = 0 }: SceneInit = {}) {
  const player = playerInFlight(speed);
  const world = createWorld(7);
  const combat = createPlayerCombatState();
  const options = capsuleOptions(collisions);
  return {
    world,
    player,
    combat,
    step: () => stepScene(player, world, combat, options),
  };
}

interface CapsuleInit {
  readonly velocity?: Vec3;
  readonly ai?: Entity["ai"];
}

/** A capsule of the insured test crew at `offset` from `FAR`, nose -Z. */
function capsuleAt(world: World, offset: Vec3, init: CapsuleInit = {}): Entity {
  const id = spawnCapsule(world, MODEL, {
    position: add(FAR, offset),
    orientation: identity(),
    velocity: init.velocity ?? vec(0, 0, 0),
    tick: 0,
    crew: INSURED,
    ownerId: NO_ENTITY,
    temperature: 0,
    ai: init.ai ?? null,
  });
  return world.store.get(id) ?? fail("the capsule was refused");
}

/** A capsule at `offset` that the player has already taken in tow. */
function inTow(world: World, offset: Vec3, init?: CapsuleInit): Entity {
  const capsule = capsuleAt(world, offset, init);
  scoopIn(world, capsule, PLAYER_ID, () => undefined);
  return capsule;
}
