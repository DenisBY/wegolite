// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The loaded weapon (Phase 23.1, CBT-19, plan 23.1-12).
 *
 * Oolite's `weaponRange` ivar is the range of the weapon the last fire attempt
 * loaded: `fireMainWeapon:` loads the forward weapon (`ShipEntity.m:10013-10014`),
 * `fireAftWeapon:` the aft one (10051-10052), before any refusal, and nothing
 * restores it. Every behaviour that reads the ivar therefore reads the aft
 * weapon's range after an aft attempt and the forward one again after the next
 * forward attempt. The weapon types are the ship's own: its populator override
 * over its kind's compiled row (R3-H1).
 *
 * Every expected behaviour and speed below is written from the cited Oolite
 * line with the two ranges of the kit: forward military laser 30000 m, aft
 * pulse laser 12500 m (`equipment.plist` `weapon_info`). The attempts go through
 * `npcFireAttempt`, the drain's loader, and are refused for energy so no draw
 * is taken.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  FACINGS,
  LASER_KEYS,
  NO_LASER,
} from "../../../src/sim/combat/mounts.js";
import type { Facing, MountKey } from "../../../src/sim/combat/mounts.js";
import { vec } from "../../../src/sim/math.js";
import {
  behaviourAttackBreakOffTarget,
  behaviourAttackSlowDogfight,
  behaviourAttackSniper,
} from "../../../src/sim/npc/behaviours/attack-evade.js";
import {
  behaviourAttackFlyFromTarget,
  behaviourAttackFlyToTarget,
  behaviourFlyToTargetSix,
} from "../../../src/sim/npc/behaviours/attack-close.js";
import { LASER_STATS } from "../../../src/sim/combat/constants.js";
import {
  coolWeapon,
  heatWeapon,
  npcFireAttempt,
  weaponTempAfterAttempt,
} from "../../../src/sim/npc/fire.js";
import type { NpcFlightStats } from "../../../src/sim/npc/stats.js";
import { npcWeaponType } from "../../../src/sim/npc/weapons.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  AftSequenceFileSchema,
  WeaponHeatFileSchema,
} from "../../oracles/npc/fire/schema.js";
import { harness, ship, statsWith, target } from "./attack-support.js";

/**
 * The two ways a ship holds the kit: its compiled row carries both weapons,
 * or a compiled forward-only pulse row is overridden by the populator
 * (`setWeapons`, fore military and aft pulse) (R3-H1).
 */
const KITS: readonly {
  readonly name: string;
  readonly stats: NpcFlightStats;
  readonly fit: (entity: Entity) => void;
}[] = [
  {
    name: "compiled fore and aft",
    stats: statsWith("EQ_WEAPON_MILITARY_LASER", {
      aftWeapon: "EQ_WEAPON_PULSE_LASER",
    }),
    fit: () => undefined,
  },
  {
    name: "populator overrides over a compiled forward-only row",
    stats: statsWith("EQ_WEAPON_BEAM_LASER"),
    fit: (entity) => {
      entity.weaponTypes.fore = "EQ_WEAPON_MILITARY_LASER";
      entity.weaponTypes.aft = "EQ_WEAPON_PULSE_LASER";
    },
  },
];

/** A fire attempt on `facing`, refused for energy before the gate's draw. */
function attempt(entity: Entity, facing: Facing): void {
  const result = npcFireAttempt(
    entity.weapon,
    facing,
    {
      energy: 0,
      tick: 1,
      laser: NO_LASER,
      accuracy: 2,
      range: 1000,
      onTarget: () => true,
    },
    () => {
      throw new Error("an energy refusal takes no draw");
    },
  );
  expect(result).toEqual({ kind: "refused", reason: "energy", drew: false });
}

interface Site {
  /** The behaviour and the Oolite line that reads the ivar. */
  readonly name: string;
  /** Set up the ship (accuracy, behaviour, state) and the target range. */
  readonly accuracy: number;
  readonly behaviour: Entity["nav"]["behaviour"];
  readonly range: number;
  readonly prepare?: (entity: Entity) => void;
  readonly run: (
    entity: Entity,
    ctx: ReturnType<typeof harness>["ctx"],
  ) => void;
  /** What the ship shows with the forward and with the aft weapon loaded. */
  readonly observe: (entity: Entity) => number | string;
  readonly withFore: number | string;
  readonly withAft: number | string;
}

const SITES: readonly Site[] = [
  {
    // 4630-4637: range < COMBAT_IN_RANGE_FACTOR * weaponRange hands back to
    // ATTACK_TARGET. 800 < 0.035 * 30000 = 1050; 800 > 0.035 * 12500 = 437.5.
    name: "fly-to-target's in-range hand-back (4630)",
    accuracy: 2,
    behaviour: "ATTACK_FLY_TO_TARGET",
    range: 800,
    run: behaviourAttackFlyToTarget,
    observe: (entity) => entity.nav.behaviour,
    withFore: "ATTACK_TARGET",
    withAft: "ATTACK_FLY_TO_TARGET",
  },
  {
    // 4775: range > COMBAT_OUT_RANGE_FACTOR * weaponRange + 15 * jink.x (jink 0)
    // returns to ATTACK_TARGET. 10000 > 0.5 * 12500 = 6250; not > 15000.
    name: "fly-from-target's exit (4775)",
    accuracy: 2,
    behaviour: "ATTACK_FLY_FROM_TARGET",
    range: 10000,
    run: behaviourAttackFlyFromTarget,
    observe: (entity) => entity.nav.behaviour,
    withFore: "ATTACK_FLY_FROM_TARGET",
    withAft: "ATTACK_TARGET",
  },
  {
    // 4486-4491 and 4503-4508, no injectors, a stationary target: inside
    // back_off_range = 0.5 * weaponRange the speed is fmax(0.9 * 0,
    // 0.4 * 160) = 64, between it and slow_down_range = 1.2 * weaponRange
    // fmax(0 * 1.2, 160) = 160. 10000 < 15000; 6250 <= 10000 < 15000.
    name: "six's speed bands (4486-4491)",
    accuracy: 2,
    behaviour: "ATTACK_FLY_TO_TARGET_SIX",
    range: 10000,
    prepare: (entity) => {
      // a destination 5 km off, so the vector-in (4523) and head-on (4509)
      // tests stay false
      entity.nav.destination = vec(0, 5000, 0);
    },
    run: behaviourFlyToTargetSix,
    observe: (entity) => entity.nav.desiredSpeed,
    withFore: 64,
    withAft: 160,
  },
  {
    // 4417-4423: outside weaponRange (or 0.8 x scanner range = 20480) the
    // sniper flies at max_flight_speed, inside it at a tenth of it.
    // 20000 < 30000 and < 20480: 16; 20000 > 12500: 160.
    name: "sniper's speed (4417)",
    accuracy: 2,
    behaviour: "ATTACK_SNIPER",
    range: 20000,
    run: behaviourAttackSniper,
    observe: (entity) => entity.nav.desiredSpeed,
    withFore: 16,
    withAft: 160,
  },
  {
    // 3928: range > COMBAT_OUT_RANGE_FACTOR * weaponRange returns to
    // ATTACK_TARGET. 10000 > 6250; not > 15000.
    name: "break-off's return (3928)",
    accuracy: 2,
    behaviour: "ATTACK_BREAK_OFF_TARGET",
    range: 10000,
    run: behaviourAttackBreakOffTarget,
    observe: (entity) => entity.nav.behaviour,
    withFore: "ATTACK_BREAK_OFF_TARGET",
    withAft: "ATTACK_TARGET",
  },
  {
    // 3962: aspect < -0.5 and range > COMBAT_IN_RANGE_FACTOR * weaponRange * 2
    // returns to ATTACK_TARGET. 1500 > 875; not > 2100 (target nose away,
    // aspect -1).
    name: "slow dogfight's return (3962)",
    accuracy: 7,
    behaviour: "ATTACK_SLOW_DOGFIGHT",
    range: 1500,
    run: behaviourAttackSlowDogfight,
    observe: (entity) => entity.nav.behaviour,
    withFore: "ATTACK_SLOW_DOGFIGHT",
    withAft: "ATTACK_TARGET",
  },
];

/** Run one update of `site` on a fresh ship holding `kit`, loaded as `history` leaves it. */
function runSite(
  site: Site,
  kit: (typeof KITS)[number],
  history: readonly Facing[],
): number | string {
  const entity = ship(site.accuracy);
  kit.fit(entity);
  for (const facing of history) attempt(entity, facing);
  entity.nav.behaviour = site.behaviour;
  site.prepare?.(entity);
  const { ctx } = harness(entity, [target(site.range)], kit.stats);
  site.run(entity, ctx);
  return site.observe(entity);
}

describe("the weaponRange ivar follows the loaded weapon in every behaviour that reads it (10013-10014, 10051-10052)", () => {
  for (const kit of KITS) {
    describe(kit.name, () => {
      for (const site of SITES) {
        it(`${site.name}: forward at spawn, aft after an aft attempt, forward again after a forward attempt`, () => {
          expect(runSite(site, kit, [])).toBe(site.withFore);
          expect(runSite(site, kit, ["aft"])).toBe(site.withAft);
          expect(runSite(site, kit, ["aft", "fore"])).toBe(site.withFore);
          // a refused aft attempt loads too, and a second one changes nothing
          expect(runSite(site, kit, ["fore", "aft", "aft"])).toBe(site.withAft);
        });
      }
    });
  }
});

describe("npcWeaponType: the ship's own weapon on a facing (R3-H1)", () => {
  /**
   * Every override kind with the weapon the requirement gives it: null takes
   * the compiled type, a mount key is the weapon, a value outside the mount
   * vocabulary (a corrupt save, T-23.1-43) holds none.
   */
  const OVERRIDES: readonly {
    readonly value: string | null;
    readonly weapon: (compiled: MountKey) => MountKey;
  }[] = [
    { value: null, weapon: (compiled) => compiled },
    { value: NO_LASER, weapon: () => NO_LASER },
    ...LASER_KEYS.map((key) => ({ value: key, weapon: () => key })),
    { value: "EQ_WEAPON_THARGOID_LASER", weapon: () => NO_LASER },
    { value: "", weapon: () => NO_LASER },
  ];
  const ROWS: readonly {
    readonly name: string;
    readonly stats: NpcFlightStats;
  }[] = [
    {
      name: "a row with an aft beam",
      stats: statsWith("EQ_WEAPON_PULSE_LASER", {
        aftWeapon: "EQ_WEAPON_BEAM_LASER",
      }),
    },
    { name: "an aft-less row", stats: statsWith("EQ_WEAPON_MILITARY_LASER") },
    { name: "an unarmed row", stats: statsWith(NO_LASER) },
  ];

  /** The compiled type the requirement names per facing. */
  function compiledOn(stats: NpcFlightStats, facing: Facing): MountKey {
    if (facing === "fore") return stats.forwardWeapon;
    if (facing === "aft") return stats.aftWeapon ?? NO_LASER;
    return NO_LASER; // the flight row carries no side weapon
  }

  it("enumerates every facing, every override and every row", () => {
    let cases = 0;
    for (const row of ROWS) {
      for (const facing of FACINGS) {
        for (const override of OVERRIDES) {
          const entity = ship(2);
          entity.weaponTypes[facing] = override.value;
          expect(
            npcWeaponType(entity, row.stats, facing),
            `${row.name} ${facing} ${String(override.value)}`,
          ).toBe(override.weapon(compiledOn(row.stats, facing)));
          cases += 1;
        }
      }
    }
    expect(cases).toBe(ROWS.length * FACINGS.length * OVERRIDES.length);
  });

  it("an override on one facing leaves the other facings on the compiled row", () => {
    const stats = statsWith("EQ_WEAPON_PULSE_LASER", {
      aftWeapon: "EQ_WEAPON_BEAM_LASER",
    });
    const entity = ship(2);
    entity.weaponTypes.aft = "EQ_WEAPON_MILITARY_LASER";
    expect(npcWeaponType(entity, stats, "fore")).toBe("EQ_WEAPON_PULSE_LASER");
    expect(npcWeaponType(entity, stats, "aft")).toBe(
      "EQ_WEAPON_MILITARY_LASER",
    );
    expect(npcWeaponType(entity, stats, "port")).toBe(NO_LASER);
  });
});

/* ---------------------------------------------------------------------------
 * weapon_temp after an attempt, against the fire oracle (Task 3)
 * ------------------------------------------------------------------------- */

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

function readFixtures(path: string): unknown {
  return JSON.parse(readFileSync(`${REPO_ROOT}${path}`, "utf8")) as unknown;
}

const heatFixtures = WeaponHeatFileSchema.parse(
  readFixtures("tests/oracles/npc/fire/fixtures/heat.json"),
);
const aftFixtures = AftSequenceFileSchema.parse(
  readFixtures("tests/oracles/npc/fire/fixtures/aft.json"),
);

/** The world tick the fixtures' tick 0 sits at, so 0 is never a shot tick. */
const NOW = 1000;

describe("weaponTempAfterAttempt is Oolite's weapon_temp right after the attempt (9914-9935)", () => {
  // heat.json: every attempt is forward; Oolite's weapon_temp after the attempt
  // is the forward temperature the gate read at the listed ticks.
  for (const fixture of heatFixtures) {
    it(`heat: ${fixture.id}`, () => {
      const entity = ship(0);
      const laser = fixture.weapon;
      entity.weapon.temperature = fixture.startTemperature;
      entity.weapon.lastShotTick =
        fixture.startTicksSinceShot === null
          ? 0
          : NOW + 1 - fixture.startTicksSinceShot;
      const helperAt = new Map<number, number>();
      const shotTicks: number[] = [];
      for (let t = 1; t <= fixture.horizon; t += 1) {
        if (t > 1) {
          entity.weapon.temperature = coolWeapon(entity.weapon.temperature, DT);
        }
        // the helper on the pre-attempt state
        helperAt.set(t, weaponTempAfterAttempt(entity, "fore"));
        const outcome = npcFireAttempt(
          entity.weapon,
          "fore",
          {
            energy: 1e9,
            tick: NOW + t,
            laser,
            accuracy: 0,
            range: 0,
            onTarget: () => true,
          },
          () => 0.5,
        );
        if (outcome.kind === "fired") {
          shotTicks.push(t);
          entity.weapon.temperature = heatWeapon(
            entity.weapon.temperature,
            LASER_STATS[laser].shotTemperature,
          );
          entity.weapon.lastShotTick = NOW + t;
        }
      }
      // the replay is the fixture's trajectory
      expect(shotTicks).toEqual(fixture.expected.shotTicks);
      for (const check of fixture.expected.temperatureChecks) {
        const actual = helperAt.get(check.tick) ?? Number.NaN;
        expect(
          Math.abs(actual - check.temperature),
          `tick ${String(check.tick)}: ${String(actual)} vs ${String(check.temperature)}`,
        ).toBeLessThanOrEqual(fixture.tolerance);
      }
    });
  }

  // aft.json: forward and aft attempts; each step states Oolite's weapon_temp.
  for (const fixture of aftFixtures) {
    it(`aft: ${fixture.id}`, () => {
      const entity = ship(fixture.accuracy);
      const { start } = fixture;
      entity.weapon.temperature = start.foreTemperature;
      entity.weapon.aftTemperature = start.aftTemperature;
      entity.weapon.lastShotTick =
        start.ticksSinceShot === null ? 0 : NOW - start.ticksSinceShot;
      let energy = start.energy;
      let now = 0;
      fixture.attempts.forEach((attempt, index) => {
        const label = `${fixture.id} attempt ${String(index)}`;
        const expected = fixture.expected[index];
        if (expected === undefined) throw new Error(`${label}: no step`);
        for (; now < attempt.tick; now += 1) {
          entity.weapon.temperature = coolWeapon(entity.weapon.temperature, DT);
          entity.weapon.aftTemperature = coolWeapon(
            entity.weapon.aftTemperature,
            DT,
          );
        }
        // the helper on the pre-attempt state is the stated weapon_temp
        const helper = weaponTempAfterAttempt(entity, attempt.facing);
        expect(
          Math.abs(helper - expected.weaponTemp),
          `${label}: ${String(helper)} vs ${String(expected.weaponTemp)}`,
        ).toBeLessThanOrEqual(fixture.tolerance);

        const laser = fixture.weapons[attempt.facing];
        let used = 0;
        const outcome = npcFireAttempt(
          entity.weapon,
          attempt.facing,
          {
            energy,
            tick: NOW + attempt.tick,
            laser,
            accuracy: fixture.accuracy,
            range: attempt.range,
            onTarget: () => attempt.onTarget,
          },
          () => {
            const value = attempt.draws[used];
            if (value === undefined) throw new Error(`${label}: drew twice`);
            used += 1;
            return value;
          },
        );
        expect(outcome.kind === "fired", label).toBe(expected.fired);
        if (outcome.kind === "fired") {
          if (laser === NO_LASER) throw new Error(`${label}: unarmed fired`);
          const stats = LASER_STATS[laser];
          energy -= stats.energy;
          const heated = heatWeapon(helper, stats.shotTemperature);
          if (attempt.facing === "aft") entity.weapon.aftTemperature = heated;
          else entity.weapon.temperature = heated;
          entity.weapon.lastShotTick = NOW + attempt.tick;
        }
      });
    });
  }
});
