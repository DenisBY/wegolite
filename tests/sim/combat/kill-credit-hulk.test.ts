// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's kill of a hulk and of an escape capsule (plan 32-10, D-03),
 * through the combat step: Oolite's `collectBountyFor:`
 * (`PlayerEntity.m:6042-6094`) pays a hulk its full bounty and counts it,
 * because `killIsCargo` asks for `CLASS_CARGO` with contents and not a hulk;
 * a capsule is `CLASS_CARGO` with one slave aboard, so it pays a tenth and does
 * not count. A laser hit on either broadcasts no offence: only active ships do
 * (`broadcastHitByLaserFrom:`, `ShipEntity.m:12280-12290`).
 *
 * The hulk is staged with the hand-off's state (`abandonShip`: a hulk of
 * `CLASS_CARGO` with no AI), keeping its ship's bounty.
 */

import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId, ScanClass } from "../../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  FAR,
  playerInFlight,
  spawnPiece,
} from "../../helpers/scoop-scenario.js";

const { layout } = laveFixture();

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const CAPSULE: CapsuleModel = {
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

describe("the player's kill of a hulk", () => {
  it("should pay a hulk whose ship had bounty 30 the full 300 decicredits and count it", () => {
    const scene = sceneOf();
    const hulk = scene.hulk(30);

    scene.resolve([laser(PLAYER_ID, hulk)]);

    expect(scene.world.store.get(hulk)).toBeUndefined();
    expect(scene.rewards()).toEqual([
      { kind: "killRewarded", decicredits: 300, counted: true, kills: 1 },
    ]);
    expect(scene.standing.kills).toBe(1);
  });

  it("should count a hulk of a clean ship as a kill that pays nothing", () => {
    const scene = sceneOf();

    scene.resolve([laser(PLAYER_ID, scene.hulk(0))]);

    expect(scene.rewards()).toEqual([
      { kind: "killRewarded", decicredits: 0, counted: true, kills: 1 },
    ]);
  });
});

describe("the player's kill of an escape capsule", () => {
  it("should pay nothing for the stock capsule and not count it", () => {
    const scene = sceneOf();
    const capsule = scene.capsule(0);

    scene.resolve([laser(PLAYER_ID, capsule)]);

    expect(scene.world.store.get(capsule)).toBeUndefined();
    expect(scene.rewards()).toEqual([]);
    expect(scene.standing.kills).toBe(0);
  });

  it("should pay a tenth of a capsule's bounty and not count it", () => {
    const scene = sceneOf();

    scene.resolve([laser(PLAYER_ID, scene.capsule(30))]);

    expect(scene.rewards()).toEqual([
      { kind: "killRewarded", decicredits: 30, counted: false, kills: 0 },
    ]);
  });
});

describe("the other victims beside a hulk", () => {
  it("should still pay a live ship in full and a pod a tenth", () => {
    const scene = sceneOf();
    const pirate = scene.ship({ bounty: 30 });
    const pod = spawnPiece(scene.world, vec(0, 0, -500)).id;

    scene.resolve([laser(PLAYER_ID, pirate), laser(PLAYER_ID, pod)]);

    expect(scene.rewards()).toEqual([
      { kind: "killRewarded", decicredits: 300, counted: true, kills: 1 },
      { kind: "killRewarded", decicredits: 1, counted: false, kills: 1 },
    ]);
  });
});

describe("a laser hit on a hulk or a capsule", () => {
  it.each(["hulk", "capsule"] as const)(
    "should tell the police in range nothing for a hit on a clean %s",
    (victim) => {
      const scene = sceneOf();
      const police = scene.ship({ scanClass: "CLASS_POLICE" });
      const target = victim === "hulk" ? scene.hulk(0) : scene.capsule(0);

      scene.resolve([graze(PLAYER_ID, target)]);

      expect(scene.world.store.get(target)).toBeDefined();
      expect(scene.told.filter(([to]) => to === police)).toEqual([]);
      expect(scene.standing.legalStatus).toBe(0);
    },
  );

  it("should tell the police in range of the same hit on a clean live ship", () => {
    const scene = sceneOf();
    const police = scene.ship({ scanClass: "CLASS_POLICE" });
    const trader = scene.ship();

    scene.resolve([graze(PLAYER_ID, trader)]);

    expect(scene.told.filter(([to]) => to === police)).toEqual([
      [police, "offenceCommittedNearby", PLAYER_ID],
    ]);
  });
});

// Helpers

/** A lethal shot of `source` at `target`. */
function laser(source: EntityId, target: EntityId): HitRecord {
  return { kind: "laser", source, target, amount: 1000, sourcePosition: FAR };
}

/** A shot of `source` that leaves `target` alive. */
function graze(source: EntityId, target: EntityId): HitRecord {
  return { ...laser(source, target), amount: 1 };
}

interface ShipInit {
  readonly bounty?: number;
  readonly scanClass?: ScanClass;
}

/** A player in flight in an empty world, with a record of what happened there. */
function sceneOf() {
  const world = createWorld(7);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const told: [to: EntityId, name: string, about: number | undefined][] = [];
  const events: SimEvent[] = [];
  const ship = ({
    bounty = 0,
    scanClass = "CLASS_NEUTRAL",
  }: ShipInit = {}): EntityId => {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "viper",
        scanClass,
        position: add(FAR, vec(0, 0, -1000)),
        orientation: identity(),
        radius: 30,
        maxEnergy: 100,
        bounty,
        ai: createTestPilotAi(1_000_000),
      },
      player.tick,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    return result.entity.id;
  };
  return {
    world,
    standing: combat.standing,
    /** The AI events the ships were told, in order. */
    told,
    /** A ship with a pilot that only listens. */
    ship,
    /** A ship of `bounty` left as `abandonShip` leaves it: a hulk of cargo class with no AI. */
    hulk: (bounty: number): EntityId => {
      const id = ship({ bounty });
      const entity = world.store.get(id);
      if (entity === undefined) throw new Error("no ship");
      entity.hulk = true;
      entity.scanClass = "CLASS_CARGO";
      entity.ai = null;
      return id;
    },
    /** An inert escape capsule of the insured test crew with `bounty`. */
    capsule: (bounty: number): EntityId => {
      const id = spawnCapsule(world, CAPSULE, {
        position: add(FAR, vec(0, 0, -800)),
        orientation: identity(),
        velocity: vec(0, 0, 0),
        tick: player.tick,
        crew: TEST_CAPSULE_CREWS[0] ?? fail("no test crew"),
        ownerId: NO_ENTITY,
        temperature: 0,
        ai: null,
      });
      const entity = world.store.get(id);
      if (entity === undefined) throw new Error("the capsule was refused");
      entity.bounty = bounty;
      return id;
    },
    /** Resolve one tick with `records` as its damage. */
    resolve: (records: readonly HitRecord[]): readonly SimEvent[] => {
      const registry = {
        "test-pilot": {
          think: () => undefined,
          onEvent: (
            ctx: { readonly self: EntityId },
            event: { readonly name: string; readonly a?: number },
          ) => {
            told.push([ctx.self, event.name, event.a]);
          },
        },
      };
      events.push(
        ...resolveShots(
          world,
          true,
          player,
          combat,
          [],
          undefined,
          DT,
          layout,
          registry,
          undefined,
          records,
        ),
      );
      return events;
    },
    rewards: (): SimEvent[] =>
      events.filter(({ kind }) => kind === "killRewarded"),
  };
}

function fail(message: string): never {
  throw new Error(message);
}
