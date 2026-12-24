// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shaped blast of a missile (CBT-22, plan 35-05), judged by the 30 ships
 * that 18 detonations damaged in Oolite
 * (`tests/fixtures/oolite-reference/missile-blast.json`), and the choice and
 * order of its victims. `tests/sim/world/blast.oracle.test.ts` is about the
 * momentum push of an explosion, not about this.
 */

import { describe, expect, it } from "vitest";

import {
  MISSILE_CLOSING_CAP,
  missileBlastDamage,
  missileBlastRecords,
} from "../../../src/sim/combat/blast.js";
import type { BlastOrigin } from "../../../src/sim/combat/blast.js";
import type { FlightMode, FlightState } from "../../../src/sim/flight/state.js";
import { add, identity, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { EntityKind } from "../../../src/sim/world/ids.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { warheadFor } from "../../../src/sim/world/warheads.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  MISSILE_BLAST_DECIMALS,
  missileBlasts,
} from "../../helpers/missile-fixtures.js";
import { missileWarheads } from "../../helpers/missile-scenario.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

const { layout } = laveFixture();

/** The standard warhead: power 180, radius 32.5 m, shaping 0.1. */
const FACTS = (() => {
  const facts = warheadFor(missileWarheads(), "missile");
  if (facts === undefined) throw new Error("no facts for the missile");
  return facts;
})();

/** Oolite's reach of that warhead, from the blast to a hull (SE:7602). */
const REACH = 32.5 * Math.sqrt(180);
/** The course of the test missile: ahead is -Z. */
const COURSE = vec(0, 0, -750);
const AT_REST = vec(0, 0, 0);
/** The catalogue holds the shaping as the float32 of 0.1, which 1,000 m/s shows. */
const AMOUNT_DECIMALS = 5;

describe("missileBlastDamage", () => {
  it("should give every recorded amount of Oolite", () => {
    const rows = missileBlasts();

    const compared = rows.map((row) => ({
      row: `${row.detonation} ${row.victim}`,
      measured: row.amount,
      computed: missileBlastDamage(
        FACTS,
        row.missileVelocity,
        sub(row.victimPosition, row.missilePosition),
        row.victimRadius,
        row.victimVelocity,
      ),
    }));

    expect(compared).toHaveLength(30);
    expect(new Set(rows.map((row) => row.detonation)).size).toBe(18);
    for (const { row, measured, computed } of compared) {
      expect(computed, row).toBeCloseTo(measured, MISSILE_BLAST_DECIMALS);
    }
  });

  it.each([
    { name: "at exactly one blast radius", hull: 32.5, divisor: 1 },
    { name: "just beyond it", hull: 32.6, divisor: (32.6 / 32.5) ** 2 },
    { name: "at two", hull: 65, divisor: 4 },
    { name: "inside the victim's sphere", hull: -10, divisor: 1 },
  ])(
    "should divide by the square of the distance only beyond the blast radius: $name",
    ({ hull, divisor }) => {
      const radius = 30;

      const damage = missileBlastDamage(
        FACTS,
        COURSE,
        vec(0, 0, -(radius + hull)),
        radius,
        AT_REST,
      );

      // 180, and a tenth of the closing speed of 750 m/s.
      expect(damage).toBeCloseTo(255 / divisor, AMOUNT_DECIMALS);
    },
  );

  it.each([
    { name: "beyond the cap", victim: vec(0, 0, 600), expected: 280 },
    { name: "at the cap", victim: vec(0, 0, 250), expected: 280 },
    { name: "below it", victim: vec(0, 0, 200), expected: 275 },
  ])(
    "should cap the closing speed at 1,000 m/s: $name",
    ({ victim, expected }) => {
      const damage = missileBlastDamage(
        FACTS,
        COURSE,
        vec(0, 0, -40),
        30,
        victim,
      );

      expect(MISSILE_CLOSING_CAP).toBe(1000);
      expect(damage).toBeCloseTo(expected, AMOUNT_DECIMALS);
    },
  );

  it("should hurt a victim behind the missile less than the blast's power", () => {
    const behind = vec(0, 0, 40);

    const slow = missileBlastDamage(FACTS, COURSE, behind, 30, AT_REST);
    const fast = missileBlastDamage(
      FACTS,
      COURSE,
      behind,
      30,
      vec(0, 0, 2_000),
    );

    // The closing speed has no floor: -750 m/s, then -2,750 m/s and no damage.
    expect(slow).toBeCloseTo(105, AMOUNT_DECIMALS);
    expect(fast).toBe(0);
  });

  it.each([
    { name: "a missile at rest", course: AT_REST, toVictim: vec(0, 0, -40) },
    { name: "a victim at its centre", course: COURSE, toVictim: AT_REST },
  ])("should add no closing speed for $name", ({ course, toVictim }) => {
    expect(missileBlastDamage(FACTS, course, toVictim, 30, AT_REST)).toBe(180);
  });
});

describe("missileBlastRecords", () => {
  it("should reach a hull nearer than the reach and not one at exactly that distance", () => {
    const { world, player } = sceneOf();
    const end = detonation(world, vec(0, 0, 0));
    const radius = 30;
    place(world, { at: vec(REACH + radius, 0, 0), radius });
    const near = place(world, { at: vec(0, REACH + radius - 0.01, 0), radius });

    const records = missileBlastRecords(world, player, layout, end, FACTS);

    // The witchpoint buoy stands at the origin.
    expect(targetsOf(records)).toEqual([WITCHPOINT_BUOY_ID, near]);
  });

  it("should reach no hull beyond the scanner range, however strong the warhead", () => {
    const { world, player } = sceneOf();
    const end = detonation(world, FAR);
    const far = place(world, { at: add(FAR, vec(25_700, 0, 0)), radius: 90 });
    const near = place(world, { at: add(FAR, vec(25_600, 0, 0)), radius: 90 });
    const strong = { ...FACTS, blastPower: 1e9 };

    const targets = targetsOf(
      missileBlastRecords(world, player, layout, end, strong),
    );

    expect(targets).toContain(near);
    expect(targets).not.toContain(far);
  });

  it("should list the victims by distance from the player, then by id", () => {
    const { world, player } = sceneOf();
    const end = detonation(world, add(FAR, vec(0, 0, -100)));
    const outer = place(world, { at: add(FAR, vec(0, 0, -300)) });
    const left = place(world, { at: add(FAR, vec(-200, 0, 0)) });
    const right = place(world, { at: add(FAR, vec(200, 0, 0)) });
    const inner = place(world, { at: add(FAR, vec(0, 100, 0)) });

    const records = missileBlastRecords(world, player, layout, end, FACTS);

    expect(targetsOf(records)).toEqual([PLAYER_ID, inner, left, right, outer]);
  });

  it.each<EntityKind>(["ship", "cargo", "wreckage", "missile"])(
    "should hit a %s with the amount of the formula for its radius",
    (kind) => {
      const { world, player } = sceneOf();
      const at = add(FAR, vec(0, 0, -2_000));
      const end = detonation(world, at);
      const victim = place(world, {
        kind,
        at: add(at, vec(60, 0, -80)),
        radius: 12,
        velocity: vec(5, 0, 0),
      });

      const records = missileBlastRecords(world, player, layout, end, FACTS);

      expect(records).toEqual([
        {
          kind: "blast",
          target: victim,
          source: end.id,
          responsible: end.id,
          amount: missileBlastDamage(
            FACTS,
            COURSE,
            vec(60, 0, -80),
            12,
            vec(5, 0, 0),
          ),
          sourcePosition: at,
          targetPosition: add(at, vec(60, 0, -80)),
        },
      ]);
    },
  );

  it("should hit the main station at rest with its own radius", () => {
    const { world, player } = sceneOf();
    const { position, radius } = layout.station;
    const toStation = vec(0, 0, -(radius + 20));
    const end = detonation(world, sub(position, toStation));

    const records = missileBlastRecords(world, player, layout, end, FACTS);

    expect(records).toMatchObject([
      { target: MAIN_STATION_ID, targetPosition: position },
    ]);
    expect(records[0]?.amount).toBeCloseTo(255, AMOUNT_DECIMALS);
  });

  it("should hit a pushed buoy where it is, with its own velocity", () => {
    const { world, player } = sceneOf();
    const offset = vec(300, 0, 0);
    const velocity = vec(0, 0, 200);
    world.buoys.navBuoy.offset = offset;
    world.buoys.navBuoy.velocity = velocity;
    const { position, radius } = layout.navBuoy;
    const buoy = add(position, offset);
    const end = detonation(world, add(buoy, vec(0, 0, 100)));

    const records = missileBlastRecords(world, player, layout, end, FACTS);

    expect(records).toMatchObject([
      {
        target: STATION_NAV_BUOY_ID,
        targetPosition: buoy,
        amount: missileBlastDamage(
          FACTS,
          COURSE,
          sub(buoy, end.position),
          radius,
          velocity,
        ),
      },
    ]);
  });

  it("should pass over a dead entity and a destroyed buoy", () => {
    const { world, player } = sceneOf();
    const { position } = layout.navBuoy;
    const end = detonation(world, add(position, vec(0, 0, 100)));
    world.store.kill(place(world, { at: add(position, vec(100, 0, 0)) }));
    world.staticHealth.navBuoy = 0;

    expect(missileBlastRecords(world, player, layout, end, FACTS)).toEqual([]);
  });

  it.each(["planet", "sun"] as const)("should not hit the %s", (body) => {
    const { world, player } = sceneOf();
    const { position, radius } = layout[body];
    const end = detonation(world, add(position, vec(0, radius + 10, 0)));

    expect(missileBlastRecords(world, player, layout, end, FACTS)).toEqual([]);
  });

  it.each<{ mode: FlightMode; hit: boolean }>([
    { mode: "inFlight", hit: true },
    { mode: "docked", hit: false },
    { mode: "launching", hit: false },
    { mode: "dead", hit: false },
    { mode: "escapePod", hit: false },
  ])("should hit the player when $mode: $hit", ({ mode, hit }) => {
    const { world, player } = sceneOf();
    const end = detonation(world, add(FAR, vec(0, 0, 150)));
    player.mode = mode;

    const records = missileBlastRecords(world, player, layout, end, FACTS);

    expect(targetsOf(records)).toEqual(hit ? [PLAYER_ID] : []);
  });

  it("should take the player's whole velocity, its drift included", () => {
    const { world, player } = sceneOf();
    const end = detonation(world, add(FAR, vec(0, 0, 100)));
    player.drift = vec(0, 0, 100);
    player.speed = 50;

    const [record] = missileBlastRecords(world, player, layout, end, FACTS);

    // The nose is -Z, so it closes at 750 + 100 - 50 m/s.
    expect(record?.amount).toBeCloseTo(260, AMOUNT_DECIMALS);
  });

  it("should make the launcher answer while it lives, and then the missile", () => {
    const { world, player } = sceneOf();
    const at = add(FAR, vec(0, 0, -5_000));
    const launcher = place(world, { at: add(at, vec(9_000, 0, 0)) });
    place(world, { at: add(at, vec(0, 0, -100)) });
    const end = detonation(world, at, launcher);

    const alive = missileBlastRecords(world, player, layout, end, FACTS);
    world.store.kill(launcher);
    const gone = missileBlastRecords(world, player, layout, end, FACTS);

    expect(alive).toMatchObject([{ source: end.id, responsible: launcher }]);
    expect(gone).toMatchObject([{ source: end.id, responsible: end.id }]);
  });

  it("should give no record for a missile that is gone", () => {
    const { world, player } = sceneOf();
    const end = detonation(world, add(FAR, vec(0, 0, 100)));
    world.store.kill(end.id);

    expect(missileBlastRecords(world, player, layout, end, FACTS)).toEqual([]);
  });

  it("should make the player answer for the player's missile", () => {
    const { world, player } = sceneOf();
    const at = add(FAR, vec(0, 0, -5_000));
    place(world, { at: add(at, vec(0, 0, -100)) });
    const end = detonation(world, at, PLAYER_ID);

    expect(
      missileBlastRecords(world, player, layout, end, FACTS),
    ).toMatchObject([{ source: end.id, responsible: PLAYER_ID }]);
  });

  it.each([
    { name: "position", position: vec(Number.NaN, 0, 0), velocity: COURSE },
    {
      name: "distance",
      position: vec(0, Number.POSITIVE_INFINITY, 0),
      velocity: COURSE,
    },
    { name: "velocity", position: FAR, velocity: vec(0, 0, Number.NaN) },
    {
      name: "speed",
      position: FAR,
      velocity: vec(Number.NEGATIVE_INFINITY, 0, 0),
    },
  ])(
    "should give no record for a blast without a finite $name",
    ({ position, velocity }) => {
      const { world, player } = sceneOf();
      const { id } = detonation(world, FAR);
      place(world, { at: add(FAR, vec(0, 0, -100)) });

      const end = { id, position, velocity };

      expect(missileBlastRecords(world, player, layout, end, FACTS)).toEqual(
        [],
      );
    },
  );

  it("should change nothing and hand out copies of the poses", () => {
    const { world, player } = sceneOf();
    const end = detonation(world, add(FAR, vec(0, 0, 100)));
    const victim = place(world, { at: add(FAR, vec(0, 0, -100)) });
    const before = hashWorld(player, world);

    const records = missileBlastRecords(world, player, layout, end, FACTS);

    expect(targetsOf(records)).toEqual([PLAYER_ID, victim]);
    expect(hashWorld(player, world)).toBe(before);
    for (const record of records) {
      expect(record.sourcePosition).not.toBe(end.position);
      expect(record.targetPosition).not.toBe(player.position);
      expect(record.targetPosition).not.toBe(world.store.get(victim)?.position);
    }
  });
});

// Helpers

function sceneOf(): { readonly world: World; readonly player: FlightState } {
  return { world: createWorld(1), player: playerInFlight(0) };
}

function targetsOf(records: readonly { readonly target: number }[]): number[] {
  return records.map((record) => record.target);
}

/** Puts one body into the world; a ship of 30 m at rest unless told otherwise. */
function place(
  world: World,
  {
    kind = "ship",
    at,
    radius = 30,
    velocity = AT_REST,
    ownerId = NO_ENTITY,
  }: {
    readonly kind?: EntityKind;
    readonly at: Vec3;
    readonly radius?: number;
    readonly velocity?: Vec3;
    readonly ownerId?: number;
  },
): number {
  const result = spawnEntity(
    world,
    {
      kind,
      specKey: kind === "missile" ? "missile" : "adder",
      scanClass: kind === "missile" ? "CLASS_MISSILE" : "CLASS_NEUTRAL",
      position: at,
      orientation: identity(),
      radius,
      maxEnergy: 100,
      ownerId,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  result.entity.velocity = { ...velocity };
  return result.entity.id;
}

/** A missile at `position` on `COURSE`, about to detonate there. */
function detonation(
  world: World,
  position: Vec3,
  ownerId = NO_ENTITY,
): BlastOrigin {
  const id = place(world, {
    kind: "missile",
    at: position,
    radius: 9,
    ownerId,
  });
  return { id, position, velocity: COURSE };
}
