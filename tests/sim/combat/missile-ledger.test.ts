// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The ledger under missiles (CBT-22, plan 35-05): a blast asks it two questions,
 * where the hit came from (the missile) and who answers for it (the launcher),
 * and a missile is a victim itself, of a hit or of its own end.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { InternalDamageFacts } from "../../../src/sim/combat/internal-damage.js";
import {
  applyLedger,
  missilesSpentBy,
} from "../../../src/sim/combat/ledger.js";
import type {
  BlastHitRecord,
  HitReaction,
  HitRecord,
  LedgerEntry,
  LethalHit,
  MissileEndEntry,
} from "../../../src/sim/combat/ledger.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { PlayerDeathCause, SimEvent } from "../../../src/sim/events.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import {
  NO_ENTITY,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId, EntityKind } from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { laveFixture } from "../../helpers/lave.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

const { layout } = laveFixture();

/** Oolite's energy of a missile (`max_energy` of `oolite_template_missile`). */
const MISSILE_ENERGY = 5;
const AHEAD = vec(0, 0, -100);
const BEHIND = vec(0, 0, 100);

describe("applyLedger with a blast on the player", () => {
  it.each([
    { side: "forward", from: AHEAD, fwdShield: 68, aftShield: 128 },
    { side: "aft", from: BEHIND, fwdShield: 128, aftShield: 68 },
  ])(
    "should drain the $side shield for a blast from that side",
    ({ from, fwdShield, aftShield }) => {
      const scene = sceneOf();
      const missile = scene.missile();

      const { events } = scene.apply([
        blast(missile, PLAYER_ID, 60, { from: add(FAR, from) }),
      ]);

      expect(scene.combat).toMatchObject({ fwdShield, aftShield });
      expect(events).toEqual([
        {
          kind: "shipHit",
          target: PLAYER_ID,
          source: missile,
          amount: 60,
          shield: true,
        },
      ]);
    },
  );

  it("should take the side at the blast, also when the player has moved past the missile since", () => {
    const scene = sceneOf();
    const missile = scene.missile();
    const entry = blast(missile, PLAYER_ID, 60, { from: add(FAR, AHEAD) });

    scene.player.position = add(FAR, vec(0, 0, -500));
    scene.apply([entry]);

    expect(scene.combat).toMatchObject({ fwdShield: 68, aftShield: 128 });
  });

  it("should heat the cabin as a laser hit of the same damage does", () => {
    const byBlast = sceneOf();
    const byLaser = sceneOf();
    const cold = byBlast.combat.cabinTemp;

    byBlast.apply([blast(byBlast.missile(), PLAYER_ID, 200)]);
    byLaser.apply([hit("laser", byLaser.missile(), PLAYER_ID, 200)]);

    expect(byBlast.combat.cabinTemp).toBeGreaterThan(cold);
    expect(byBlast.combat).toEqual(byLaser.combat);
  });

  it.each([
    { name: "while energy is left", energy: 256, breaks: true },
    { name: "not when the bank is empty", energy: 1, breaks: false },
  ])("should roll internal damage $name", ({ energy, breaks }) => {
    const scene = sceneOf();
    scene.combat.fwdShield = 0;
    scene.combat.energy = energy;

    const { events, outcome } = scene.apply(
      [blast(scene.missile(), PLAYER_ID, 250)],
      FRAGILE_ITEMS,
    );

    expect(events.some(({ kind }) => kind === "equipmentDamaged")).toBe(breaks);
    expect(outcome.playerDeath?.damage).toBe(breaks ? undefined : "blast");
  });
});

describe("applyLedger with a blast on another body", () => {
  it("should warm an NPC as a laser hit of the same damage does", () => {
    const byBlast = sceneOf();
    const byLaser = sceneOf();
    const [a, b] = [byBlast.ship(), byLaser.ship()];

    byBlast.apply([blast(byBlast.missile(), a, 40)]);
    byLaser.apply([hit("laser", byLaser.missile(), b, 40)]);

    expect(byBlast.entity(a).energy).toBe(60);
    expect(byBlast.entity(a).temperature).toBe(byLaser.entity(b).temperature);
    // 60 degrees and half the damage of a light hull.
    expect(byBlast.entity(a).temperature).toBe(80);
  });

  it("should make the launcher the aggressor of a reaction of the kind blast", () => {
    const scene = sceneOf();
    const [launcher, victim, rammed] = [
      scene.ship(),
      scene.ship(),
      scene.ship(),
    ];
    const missile = scene.missile(launcher);

    const { reactions } = scene.apply([
      blast(missile, victim, 40, { responsible: launcher }),
      hit("scrape", launcher, rammed, 40),
    ]);

    expect(reactions).toEqual([
      {
        victim,
        aggressor: launcher,
        kind: "blast",
        lethal: false,
        energyRemaining: 60,
        amount: 40,
      },
    ]);
  });

  it("should credit a lethal blast to the launcher, never to the missile", () => {
    const scene = sceneOf();
    const [launcher, gone] = [scene.ship(), scene.ship()];
    const missile = scene.missile();
    const victims = [scene.ship(), scene.ship(), scene.ship(), scene.ship()];
    const [byPlayer, byNpc, byMissile, byGone] = victims;
    scene.world.store.kill(gone);

    const { lethal } = scene.apply([
      blast(missile, byPlayer!, 200, { responsible: PLAYER_ID }),
      blast(missile, byNpc!, 200, { responsible: launcher }),
      blast(missile, byMissile!, 200, { responsible: missile }),
      blast(missile, byGone!, 200, { responsible: gone }),
      blast(missile, launcher, 200, { responsible: launcher }),
    ]);

    expect(
      new Map(lethal.map(({ victim, killer }) => [victim, killer])),
    ).toEqual(
      new Map([
        [byPlayer, PLAYER_ID],
        [byNpc, launcher],
        [byMissile, NO_ENTITY],
        [byGone, NO_ENTITY],
        [launcher, NO_ENTITY],
      ]),
    );
  });

  it("should mark a kill by the victim's own owner", () => {
    const scene = sceneOf();
    const missile = scene.missile(PLAYER_ID);
    const own = scene.missile(PLAYER_ID);
    const other = scene.missile(scene.ship());

    const { lethal } = scene.apply([
      blast(missile, own, 10, { responsible: PLAYER_ID }),
      blast(missile, other, 10, { responsible: PLAYER_ID }),
    ]);

    expect(lethal).toEqual([
      { victim: own, killer: PLAYER_ID, byOwner: true },
      { victim: other, killer: PLAYER_ID },
    ]);
  });
});

describe("applyLedger with a missile as the victim", () => {
  it("should credit its death as a ship's", () => {
    const scene = sceneOf();
    const shooter = scene.ship();
    const [byBlast, byLaser, byBody, byHeat] = [
      scene.missile(),
      scene.missile(),
      scene.missile(),
      scene.missile(),
    ];

    const { lethal } = scene.apply([
      blast(scene.missile(), byBlast, 5, { responsible: shooter }),
      hit("laser", shooter, byLaser, 5),
      hit("stellar", SUN_ID, byBody, 0),
      hit("heat", SUN_ID, byHeat, 2),
      hit("heat", SUN_ID, byHeat, 3),
    ]);

    expect(lethal).toEqual([
      { victim: byBlast, killer: shooter },
      { victim: byLaser, killer: shooter },
      { victim: byBody, killer: NO_ENTITY },
      { victim: byHeat, killer: NO_ENTITY },
    ]);
  });

  it.each([
    { name: "a light hull", mass: 1_000, warmer: 2 },
    { name: "a heavy hull", mass: 800_000, warmer: 1 },
  ])(
    "should warm it by the factor of its mass when it survives: $name",
    ({ mass, warmer }) => {
      const scene = sceneOf();
      const missile = scene.missile();
      const cold = scene.entity(missile).temperature;

      scene.apply([hit("laser", PLAYER_ID, missile, 4)], undefined, () => mass);

      expect(scene.entity(missile).temperature).toBe(cold + warmer);
    },
  );
});

describe("applyLedger with a wreck as the victim", () => {
  it("should shorten the burn of a wreck and warm nothing", () => {
    const scene = sceneOf();
    const wreck = scene.place("wreckage", { energy: 100 });
    const { temperature } = scene.entity(wreck);

    const { lethal } = scene.apply([blast(scene.missile(), wreck, 60)]);

    expect(lethal).toEqual([]);
    expect(scene.entity(wreck).energy).toBe(40);
    expect(scene.entity(wreck).temperature).toBe(temperature);
  });

  it.each(["laser", "scrape"] as const)(
    "should still take no %s on a wreck",
    (kind) => {
      const scene = sceneOf();
      const wreck = scene.place("wreckage", { energy: 100 });

      const { lethal, events } = scene.apply([
        hit(kind, PLAYER_ID, wreck, 500),
      ]);

      expect({ lethal, events }).toEqual({ lethal: [], events: [] });
      expect(scene.entity(wreck).energy).toBe(100);
    },
  );

  it("should end a wreck with one cloud and nothing for the player", () => {
    const scene = sceneOf();
    const wreck = scene.place("wreckage", { energy: 50 });
    const missile = scene.missile(PLAYER_ID);

    const events = resolveShots(
      scene.world,
      true,
      scene.player,
      scene.combat,
      [],
      undefined,
      DT,
      layout,
      undefined,
      undefined,
      [blast(missile, wreck, 60, { responsible: PLAYER_ID })],
    );

    expect(events.map(({ kind }) => kind)).toEqual([
      "shipHit",
      "wreckExploded",
      "entityRemoved",
    ]);
    expect(scene.world.store.get(wreck)).toBeUndefined();
    expect(scene.combat.standing).toEqual({ legalStatus: 0, kills: 0 });
  });
});

describe("applyLedger with more than one missile", () => {
  it("should let a missile that an earlier blast destroyed hurt nobody", () => {
    const scene = sceneOf();
    const [first, second] = [scene.missile(), scene.missile()];
    const [near, far] = [scene.ship(), scene.ship()];

    const { lethal, events, reactions } = scene.apply([
      blast(first, near, 40),
      blast(first, second, 40),
      end(first),
      blast(second, near, 40),
      blast(second, far, 40),
      blast(second, PLAYER_ID, 40),
      end(second),
    ]);

    expect(
      events.map((event) =>
        event.kind === "shipHit" ? [event.source, event.target] : [],
      ),
    ).toEqual([
      [first, near],
      [first, second],
    ]);
    expect(reactions.map(({ victim }) => victim)).toEqual([near, second]);
    expect(scene.entity(near).energy).toBe(60);
    expect(scene.entity(far).energy).toBe(100);
    expect(scene.combat.fwdShield).toBe(128);
    expect(lethal).toEqual([
      { victim: first, killer: NO_ENTITY, detonated: true },
      { victim: second, killer: NO_ENTITY },
    ]);
  });

  it("should let a missile that was shot down in the same step hurt nobody", () => {
    const scene = sceneOf();
    const missile = scene.missile();
    const ship = scene.ship();

    const { lethal } = scene.apply([
      hit("laser", PLAYER_ID, missile, 5),
      blast(missile, ship, 40),
      end(missile),
    ]);

    expect(scene.entity(ship).energy).toBe(100);
    expect(lethal).toEqual([{ victim: missile, killer: PLAYER_ID }]);
  });
});

describe("applyLedger with a missile's own end", () => {
  it.each([
    { name: "a detonation", detonated: true, mark: { detonated: true } },
    { name: "an end without a blast", detonated: false, mark: {} },
  ])(
    "should end the missile without a hit, a reaction or a credit: $name",
    ({ detonated, mark }) => {
      const scene = sceneOf();
      const missile = scene.missile(PLAYER_ID);

      const { lethal, events, reactions } = scene.apply([
        end(missile, detonated),
      ]);

      expect(lethal).toEqual([{ victim: missile, killer: NO_ENTITY, ...mark }]);
      expect(events).toEqual([]);
      expect(reactions).toEqual([]);
      expect(scene.entity(missile).energy).toBe(0);
    },
  );

  it("should pass over an end of anything but a live missile in a stepped world", () => {
    const scene = sceneOf();
    const ship = scene.ship();
    const missile = scene.missile();
    const dead = scene.missile();
    scene.world.store.kill(dead);

    const stepped = scene.apply([end(ship), end(dead), end(PLAYER_ID)]);
    const unstepped = applyLedger(
      scene.world,
      false,
      scene.player,
      scene.combat,
      [end(missile)],
      [],
    );

    expect(stepped.lethal).toEqual([]);
    expect(unstepped).toEqual([]);
    expect(scene.entity(ship).energy).toBe(100);
    expect(scene.entity(missile).energy).toBe(MISSILE_ENERGY);
  });

  it("should always leave a list without a blast as it was, but for that missile", () => {
    const drafts: fc.Arbitrary<Draft[]> = fc.array(
      fc.record({
        kind: fc.constantFrom("laser", "scrape", "stellar", "heat"),
        target: fc.nat({ max: 6 }),
        source: fc.nat({ max: 6 }),
        amount: AMOUNT,
      }),
    );
    fc.assert(
      fc.property(drafts, (list) => {
        const plain = caseOf(list);
        const ended = caseOf(list);

        const before = plain.scene.apply(plain.records);
        const after = ended.scene.apply([
          ...ended.records,
          end(ended.bystander),
        ]);

        const { bystander } = ended;
        expect(ended.scene.entity(bystander).energy).toBe(0);
        ended.scene.entity(bystander).energy = MISSILE_ENERGY;
        expect(after).toEqual({
          ...before,
          lethal: [
            ...before.lethal,
            { victim: bystander, killer: NO_ENTITY, detonated: true },
          ],
        });
        expect(ended.scene.hash()).toBe(plain.scene.hash());
      }),
      { numRuns: 500 },
    );
  });
});

describe("missilesSpentBy", () => {
  it("should name the missiles that the hits before a collision destroy", () => {
    const scene = sceneOf();
    const [shot, warmed, burst, caught] = [
      scene.missile(),
      scene.missile(),
      scene.missile(),
      scene.missile(),
    ];

    const spent = missilesSpentBy(scene.world, [
      hit("laser", PLAYER_ID, shot, 5),
      hit("heat", SUN_ID, warmed, 4),
      blast(burst, caught, 5),
      end(burst),
    ]);

    expect(spent).toEqual(new Set([shot, burst, caught]));
  });

  it("should name nobody for a list without a missile", () => {
    const scene = sceneOf();
    const ship = scene.ship();

    expect(
      missilesSpentBy(scene.world, [
        hit("laser", PLAYER_ID, ship, 500),
        hit("laser", ship, PLAYER_ID, 500),
      ]).size,
    ).toBe(0);
  });

  it("should always name the missiles that the ledger destroys for the same list", () => {
    const drafts = fc.array(
      fc.record({
        kind: fc.constantFrom("heat", "laser", "blast", "end"),
        target: fc.nat({ max: 9 }),
        source: fc.nat({ max: 5 }),
        amount: AMOUNT,
      }),
      { size: "medium" },
    );
    let salvos = 0;
    fc.assert(
      fc.property(drafts, (list) => {
        const scene = sceneOf();
        const missiles = Array.from({ length: 6 }, () => scene.missile());
        const ships = Array.from({ length: 3 }, () => scene.ship());
        const targets = [...missiles, ...ships, PLAYER_ID];
        const entries = list.map(({ kind, target, source, amount }) => {
          const [to, from] = [targets[target]!, missiles[source]!];
          if (kind === "end") return end(to);
          return kind === "blast"
            ? blast(from, to, amount)
            : hit(kind, from, to, amount);
        });
        const before = scene.hash();

        const spent = missilesSpentBy(scene.world, entries);

        expect(scene.hash()).toBe(before);
        const { lethal } = scene.apply(entries);
        const destroyed = lethal
          .map(({ victim }) => victim)
          .filter((id) => missiles.includes(id));
        expect([...spent].sort((a, b) => a - b)).toEqual(destroyed);
        if (destroyed.length > 1) salvos += 1;
      }),
      { numRuns: 500 },
    );
    // The lists do destroy missiles, so the comparison is not of empty sets.
    expect(salvos).toBeGreaterThan(50);
  });
});

// Helpers

/** A damage that a missile may survive, or one the ledger must pass over. */
const AMOUNT = fc.oneof(
  { weight: 9, arbitrary: fc.integer({ min: 1, max: 6 }) },
  {
    weight: 1,
    arbitrary: fc.constantFrom(0, -3, Number.NaN, Number.POSITIVE_INFINITY),
  },
);

/** Forty items that break at every roll that picks one. */
const FRAGILE_ITEMS: InternalDamageFacts = {
  items: Array.from({ length: 40 }, (_, index) => ({
    key: `item_${String(index)}`,
    damageProbability: 1,
  })),
  capacityPods: 0,
};

type Scene = ReturnType<typeof sceneOf>;

/** A hit between two bodies of a scene, by their places in its list. */
interface Draft {
  readonly kind: Exclude<HitRecord["kind"], "blast">;
  readonly target: number;
  readonly source: number;
  readonly amount: number;
}

/** A scene of seven bodies, the hits of `drafts` and a missile no hit names. */
function caseOf(drafts: readonly Draft[]): {
  readonly scene: Scene;
  readonly bystander: EntityId;
  readonly records: readonly HitRecord[];
} {
  const scene = sceneOf();
  const bodies = [
    PLAYER_ID,
    STATION_NAV_BUOY_ID,
    scene.ship(),
    scene.ship(),
    scene.place("cargo", { energy: 1 }),
    scene.missile(),
    scene.missile(),
  ];
  const records = drafts.map(({ kind, target, source, amount }) =>
    hit(kind, bodies[source]!, bodies[target]!, amount),
  );
  return { scene, bystander: scene.missile(), records };
}

interface Applied {
  readonly lethal: readonly LethalHit[];
  readonly events: readonly SimEvent[];
  readonly reactions: readonly HitReaction[];
  readonly outcome: { playerDeath?: PlayerDeathCause };
}

/** One hit of any kind but a blast, from 100 m ahead of the player. */
function hit(
  kind: Exclude<HitRecord["kind"], "blast">,
  source: EntityId,
  target: EntityId,
  amount: number,
): HitRecord {
  return { kind, source, target, amount, sourcePosition: add(FAR, AHEAD) };
}

/** One victim of the blast of `missile`, whose launcher is gone by default. */
function blast(
  missile: EntityId,
  target: EntityId,
  amount: number,
  {
    responsible = missile,
    from = add(FAR, AHEAD),
  }: { readonly responsible?: EntityId; readonly from?: Vec3 } = {},
): BlastHitRecord {
  return {
    kind: "blast",
    source: missile,
    target,
    amount,
    responsible,
    sourcePosition: from,
    targetPosition: FAR,
  };
}

function end(target: EntityId, detonated = true): MissileEndEntry {
  return { kind: "missileEnd", target, detonated };
}

/** A player in flight in a world that holds what the test puts there. */
function sceneOf() {
  const world = createWorld(7);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const place = (
    kind: EntityKind,
    { energy, ownerId = NO_ENTITY }: PlaceInit,
  ): EntityId => {
    const result = spawnEntity(
      world,
      {
        kind,
        specKey: kind === "missile" ? "missile" : "adder",
        scanClass: SCAN_CLASS[kind],
        position: add(FAR, vec(0, 0, -1000)),
        orientation: identity(),
        radius: 9,
        maxEnergy: energy,
        ownerId,
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    return result.entity.id;
  };
  return {
    world,
    player,
    combat,
    place,
    ship: (): EntityId => place("ship", { energy: 100 }),
    missile: (ownerId?: EntityId): EntityId =>
      place("missile", {
        energy: MISSILE_ENERGY,
        ...(ownerId === undefined ? {} : { ownerId }),
      }),
    entity: (id: EntityId): Entity => {
      const entity = world.store.get(id);
      if (entity === undefined) throw new Error(`no entity ${String(id)}`);
      return entity;
    },
    hash: (): string => hashWorld(player, world, combat),
    /** Applies one tick's entries. */
    apply: (
      entries: readonly LedgerEntry[],
      internalDamage?: InternalDamageFacts,
      massOf?: (id: EntityId) => number,
    ): Applied => {
      const events: SimEvent[] = [];
      const reactions: HitReaction[] = [];
      const outcome: { playerDeath?: PlayerDeathCause } = {};
      const lethal = applyLedger(
        world,
        true,
        player,
        combat,
        entries,
        events,
        internalDamage,
        outcome,
        reactions,
        layout,
        undefined,
        massOf,
      );
      return { lethal, events, reactions, outcome };
    },
  };
}

interface PlaceInit {
  readonly energy: number;
  readonly ownerId?: EntityId;
}

const SCAN_CLASS = {
  ship: "CLASS_NEUTRAL",
  station: "CLASS_STATION",
  cargo: "CLASS_CARGO",
  missile: "CLASS_MISSILE",
  wreckage: "CLASS_NO_DRAW",
} as const satisfies Record<EntityKind, string>;
