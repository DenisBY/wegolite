// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Who a kill is credited to and what that is worth (D1, D11, LAW-04, LAW-08,
 * plan 25-01): one test per case of the credit matrix. Every case hands
 * `resolveShots` the tick's damage records, as the beams and the collision stage
 * queue them, so the credit is always the ledger's.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { killVictimOf } from "../../../src/sim/combat/kill-credit.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import { PLAYER_ID, STATION_NAV_BUOY_ID } from "../../../src/sim/world/ids.js";
import type { EntityId, ScanClass } from "../../../src/sim/world/ids.js";
import { MAX_KILL_TALLY } from "../../../src/sim/world/limits.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  FAR,
  playerInFlight,
  spawnPiece,
} from "../../helpers/scoop-scenario.js";

const { layout } = laveFixture();

describe("the player's kill", () => {
  it("should pay ten decicredits per credit of bounty and count", () => {
    const scene = sceneOf();
    const pirate = scene.ship({ bounty: 50 });

    scene.resolve([laser(PLAYER_ID, pirate)]);

    expect(scene.credits()).toEqual([[pirate, PLAYER_ID]]);
    expect(scene.rewards()).toEqual([
      { kind: "killRewarded", decicredits: 500, counted: true, kills: 1 },
    ]);
    expect(scene.standing.kills).toBe(1);
  });

  it("should pay for a ram as for a shot", () => {
    const scene = sceneOf();
    const pirate = scene.ship({ bounty: 50 });

    scene.resolve([ram(PLAYER_ID, pirate)]);

    expect(scene.credits()).toEqual([[pirate, PLAYER_ID]]);
    expect(scene.rewards()).toMatchObject([{ decicredits: 500, kills: 1 }]);
  });

  it("should be worth nothing when the pirate kills the player in the same tick", () => {
    const scene = sceneOf();
    const pirate = scene.ship({ bounty: 50, scanClass: "CLASS_POLICE" });

    const events = scene.resolve([
      laser(PLAYER_ID, pirate),
      laser(pirate, PLAYER_ID),
    ]);

    expect(events.map(({ kind }) => kind)).toContain("playerDestroyed");
    expect(scene.credits()).toEqual([[pirate, PLAYER_ID]]);
    expect(scene.rewards()).toEqual([]);
    expect(scene.standing).toMatchObject({ kills: 0, legalStatus: 0 });
  });

  it("should go to the ship whose hit emptied the victim, not to a later one", () => {
    const scene = sceneOf();
    const trader = scene.ship();
    const pirate = scene.ship({ bounty: 50 });

    scene.resolve([laser(trader, pirate), laser(PLAYER_ID, pirate)]);

    expect(scene.credits()).toEqual([[pirate, trader]]);
    expect(scene.rewards()).toEqual([]);
  });

  it.each([254, 255, 256, 511])(
    "should report the tally after the kill that follows %i others",
    (before) => {
      const scene = sceneOf();
      scene.standing.kills = before;

      scene.resolve([laser(PLAYER_ID, scene.ship())]);

      expect(scene.rewards()).toEqual([
        {
          kind: "killRewarded",
          decicredits: 0,
          counted: true,
          kills: before + 1,
        },
      ]);
    },
  );
});

describe("an NPC's kill", () => {
  it("should pay the player nothing and leave its tally alone", () => {
    const scene = sceneOf();
    const trader = scene.ship();
    const pirate = scene.ship({ bounty: 50 });

    scene.resolve([laser(trader, pirate)]);

    expect(scene.credits()).toEqual([[pirate, trader]]);
    expect(scene.rewards()).toEqual([]);
    expect(scene.standing.kills).toBe(0);
  });

  it("should be credited to the other hull after a ram", () => {
    const scene = sceneOf();
    const trader = scene.ship();
    const pirate = scene.ship({ bounty: 50 });

    scene.resolve([ram(trader, pirate)]);

    expect(scene.credits()).toEqual([[pirate, trader]]);
  });

  it.each(["the lower id first", "the higher id first"])(
    "should credit each of two ships that kill each other, with the hit of %s",
    (first) => {
      const scene = sceneOf();
      const low = scene.ship();
      const high = scene.ship();
      const hits = [laser(low, high), laser(high, low)];

      scene.resolve(first === "the lower id first" ? hits : hits.reverse());

      expect(scene.credits()).toEqual([
        [low, high],
        [high, low],
      ]);
    },
  );
});

describe("the kill of something that is no ship", () => {
  it.each(["pod", "plate"] as const)(
    "should pay the player 1 decicredit for a %s and not count",
    (model) => {
      const scene = sceneOf();
      const piece = spawnPiece(scene.world, vec(0, 0, -500), { model }).id;

      scene.resolve([laser(PLAYER_ID, piece)]);

      expect(scene.world.store.get(piece)).toBeUndefined();
      expect(scene.rewards()).toEqual([
        { kind: "killRewarded", decicredits: 1, counted: false, kills: 0 },
      ]);
    },
  );

  it("should pay the player nothing for a buoy and not count", () => {
    const scene = sceneOf();

    scene.resolve([laser(PLAYER_ID, STATION_NAV_BUOY_ID)]);

    expect(scene.credits()).toEqual([[STATION_NAV_BUOY_ID, PLAYER_ID]]);
    expect(scene.rewards()).toEqual([]);
    expect(scene.standing.kills).toBe(0);
  });
});

describe("the kill of a police ship", () => {
  it("should OR 64 into the player's legal status", () => {
    const scene = sceneOf();
    scene.standing.legalStatus = 7;

    scene.resolve([
      laser(PLAYER_ID, scene.ship({ scanClass: "CLASS_POLICE" })),
    ]);

    expect(scene.standing).toMatchObject({ legalStatus: 71, kills: 1 });
  });

  it.each([
    { killer: "pirate", scanClass: "CLASS_NEUTRAL", before: 50, after: 114 },
    { killer: "police ship", scanClass: "CLASS_POLICE", before: 0, after: 0 },
  ] as const)(
    "should turn the bounty $before of a $killer into $after",
    ({ scanClass, before, after }) => {
      const scene = sceneOf();
      const killer = scene.ship({ scanClass, bounty: before });

      scene.resolve([laser(killer, scene.ship({ scanClass: "CLASS_POLICE" }))]);

      expect(scene.world.store.get(killer)?.bounty).toBe(after);
    },
  );

  it.each(["the pirate", "the police ship"])(
    "should not change what the killer itself pays in the same tick, with %s as the lower id",
    (lower) => {
      const scene = sceneOf();
      const policeFirst = lower === "the police ship";
      const police = (): EntityId => scene.ship({ scanClass: "CLASS_POLICE" });
      const early = policeFirst ? police() : undefined;
      const pirate = scene.ship({ bounty: 50 });
      const viper = early ?? police();

      scene.resolve([laser(pirate, viper), laser(PLAYER_ID, pirate)]);

      expect(scene.rewards()).toMatchObject([{ decicredits: 500 }]);
    },
  );
});

describe("a ship killed by its owner", () => {
  it("should leave an owner that shot it unmarked, though the owner is credited and told", () => {
    const scene = sceneOf();
    const owner = scene.ship();
    const escort = scene.ship({ scanClass: "CLASS_POLICE", ownerId: owner });

    scene.resolve([laser(owner, escort)]);

    expect(scene.world.store.get(owner)?.bounty).toBe(0);
    expect(scene.credits()).toEqual([[escort, owner]]);
    expect(scene.told).toEqual([[owner, "shipKilledOther", escort]]);
  });

  it("should mark an owner that rammed it", () => {
    const scene = sceneOf();
    const owner = scene.ship();
    const escort = scene.ship({ scanClass: "CLASS_POLICE", ownerId: owner });

    scene.resolve([ram(owner, escort)]);

    expect(scene.world.store.get(owner)?.bounty).toBe(64);
    expect(scene.credits()).toEqual([[escort, owner]]);
  });

  it("should mark another ship that shot it", () => {
    const scene = sceneOf();
    const owner = scene.ship();
    const stranger = scene.ship();
    const escort = scene.ship({ scanClass: "CLASS_POLICE", ownerId: owner });

    scene.resolve([laser(stranger, escort)]);

    expect(scene.world.store.get(stranger)?.bounty).toBe(64);
    expect(scene.world.store.get(owner)?.bounty).toBe(0);
  });

  it("should mark nobody by the owner's later hit on a ship a stranger killed", () => {
    const scene = sceneOf();
    const stranger = scene.ship();
    const owner = scene.ship();
    const escort = scene.ship({ scanClass: "CLASS_POLICE", ownerId: owner });

    scene.resolve([laser(stranger, escort), laser(owner, escort)]);

    expect(scene.world.store.get(stranger)?.bounty).toBe(64);
    expect(scene.world.store.get(owner)?.bounty).toBe(0);
  });
});

describe("the tally", () => {
  it("should grow by the ships among the victims and stop at its maximum", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.nat(),
          fc.nat(20).map((gap) => MAX_KILL_TALLY - gap),
        ),
        fc.array(fc.constantFrom("ship", "pod")),
        (before, victims) => {
          // Arrange
          const scene = sceneOf();
          scene.standing.kills = before;
          const ids = victims.map((victim) =>
            victim === "ship"
              ? scene.ship()
              : spawnPiece(scene.world, vec(0, 0, -500)).id,
          );

          // Act
          scene.resolve(ids.map((id) => laser(PLAYER_ID, id)));

          // Assert
          const ships = victims.filter((victim) => victim === "ship").length;
          expect(scene.standing.kills).toBe(
            Math.min(before + ships, MAX_KILL_TALLY),
          );
        },
      ),
    );
  });
});

describe("killVictimOf", () => {
  it("should know no victim in a wreck, and one in a ship and a missile", () => {
    const { world } = sceneOf();
    const spawn = (kind: "wreckage" | "ship" | "missile"): EntityId => {
      const result = spawnEntity(
        world,
        {
          kind,
          specKey: "adder",
          scanClass: kind === "missile" ? "CLASS_MISSILE" : "CLASS_NO_DRAW",
          position: FAR,
          orientation: identity(),
          radius: 30,
          maxEnergy: 100,
        },
        0,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      return result.entity.id;
    };

    expect(killVictimOf(world, spawn("wreckage"))).toBeUndefined();
    expect(killVictimOf(world, spawn("ship"))).toBeDefined();
    expect(killVictimOf(world, spawn("missile"))).toEqual({
      scanClass: "CLASS_MISSILE",
      bounty: 0,
    });
  });
});

// Helpers

/** A lethal shot of `source` at `target`. */
function laser(source: EntityId, target: EntityId): HitRecord {
  return { kind: "laser", source, target, amount: 1000, sourcePosition: FAR };
}

/** The damage a lethal ram of `source` does to `target`. */
function ram(source: EntityId, target: EntityId): HitRecord {
  return { ...laser(source, target), kind: "scrape" };
}

interface ShipInit {
  readonly bounty?: number;
  readonly scanClass?: ScanClass;
  readonly ownerId?: EntityId;
}

/** A player in flight in an empty world, with a record of what happened there. */
function sceneOf() {
  const world = createWorld(7);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const told: [to: EntityId, name: string, about: number | undefined][] = [];
  const events: SimEvent[] = [];
  return {
    world,
    standing: combat.standing,
    /** The AI events the ships were told, in order. */
    told,
    /** A ship with a pilot that only listens. */
    ship: ({
      bounty = 0,
      scanClass = "CLASS_NEUTRAL",
      ownerId,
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
          ...(ownerId === undefined ? {} : { ownerId }),
        },
        player.tick,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      return result.entity.id;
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
    /** Each destroyed ship or buoy with the killer it is credited to. */
    credits: (): [EntityId, EntityId][] =>
      events.flatMap((event): [EntityId, EntityId][] =>
        event.kind === "shipDestroyed" ? [[event.id, event.killer]] : [],
      ),
    rewards: (): SimEvent[] =>
      events.filter(({ kind }) => kind === "killRewarded"),
  };
}
