// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Burning near the sun until dead (DEATH-07, Phase 30, D-04, D-09, D-10, D-14):
 * above 256 degrees the cabin's heat drains both shields alike, then the bank,
 * and the ship dies once through the one ledger, with the place as the culprit
 * and nobody credited. Every case runs `stepSim`.
 *
 * The times are those of unmodified Oolite at Lave, 1.10 sun radii from the
 * sun's centre (30-RESEARCH.md, 1.5): about 2 s from the first damage to the
 * death, about 131 s from 60 degrees.
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { createWorld } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

/** 1e7 m from the witchpoint, far from the planet and the sun. */
const FAR = vec(1e7, 0, 0);

/** Every item breaks at the first chance, so a roll would show. */
const OPTIONS: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: fullHullTable(),
    collisions: true,
    internalDamage: {
      items: ["EQ_ECM", "EQ_FUEL_SCOOPS"].map((key) => ({
        key,
        damageProbability: 1,
      })),
      capacityPods: 20,
    },
  },
};

describe.each([
  { name: "with a world", makeWorld: () => createWorld(7) },
  { name: "without a world", makeWorld: () => undefined },
])("a ship held at 1.10 sun radii $name", ({ makeWorld }) => {
  it("should turn red, lose both shields alike, then the bank, and die once near the sun", () => {
    const player = flyingAt(nearSun(1.1));
    const combat = createPlayerCombatState();
    combat.hold = [
      { commodity: "food", amount: 1 },
      { commodity: "furs", amount: 1 },
    ];
    combat.standing.kills = 12;
    combat.standing.legalStatus = 7;

    const burn = burnUntilDead(player, combat, makeWorld());

    expect(deathsIn(burn.events)).toEqual([{ damage: "heat", culprit: "sun" }]);
    expect(player.mode).toBe("dead");
    expect(combat.energy).toBe(0);
    expect(burn.shieldsDiffered).toBe(false);
    expect(burn.red).toBeLessThan(burn.firstShieldLoss);
    expect(burn.firstShieldLoss).toBeLessThan(burn.firstBankLoss);
    expect(burn.firstBankLoss).toBeLessThan(burn.death);
    expect(burn.death - burn.firstShieldLoss).toBeCloseTo(1.98, 1);
    expect(burn.death).toBeGreaterThan(129);
    expect(burn.death).toBeLessThan(133);
  });

  it("should take no equipment, cargo, credit or standing, and show no hit", () => {
    const player = flyingAt(nearSun(1.1));
    const combat = createPlayerCombatState();
    combat.cabinTemp = 255;
    combat.hold = [
      { commodity: "food", amount: 1 },
      { commodity: "furs", amount: 1 },
    ];
    combat.standing.kills = 12;
    combat.standing.legalStatus = 7;

    const { events } = burnUntilDead(player, combat, makeWorld());

    // Nothing but the sun's mass lock and the death: no shipHit, no damaged item,
    // no lost pod, no reward and no change of the legal status.
    expect(events.map(({ kind }) => kind)).toEqual([
      "massLockChanged",
      "playerDestroyed",
    ]);
    expect(combat.hold).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "furs", amount: 1 },
    ]);
    expect(combat.standing).toEqual({ kills: 12, legalStatus: 7 });
  });

  it("should not heat a dead ship any further", () => {
    const player = flyingAt(nearSun(1.1));
    const combat = createPlayerCombatState();
    combat.cabinTemp = 255;
    const world = makeWorld();
    burnUntilDead(player, combat, world);
    const { cabinTemp } = combat;

    const events = step(player, combat, world);

    expect(events).toEqual([]);
    expect(combat.cabinTemp).toBe(cabinTemp);
  });
});

describe("a ship that burns and touches a body on the same step", () => {
  it.each([
    // Off the sun's centre, where the outside temperature is undefined.
    { body: "sun", offset: 1000 },
    { body: "planet", offset: 0 },
  ] as const)(
    "should die by the contact with the $body, as Oolite handles collisions first",
    ({ body, offset }) => {
      const player = flyingAt(add(layout[body].position, vec(offset, 0, 0)));
      const combat = createPlayerCombatState();
      combat.cabinTemp = 1e5;

      const events = step(player, combat, createWorld(7));

      // The heat of this step alone would have been lethal.
      expect(combat.cabinTemp * DT).toBeGreaterThan(128 + 128 + 256);
      expect(deathsIn(events)).toEqual([{ damage: "stellar", culprit: body }]);
    },
  );
});

describe("a ship that burns low over the planet", () => {
  it.each([
    { altitude: 9_000, cause: { damage: "heat", culprit: "planet" } },
    { altitude: 11_000, cause: { damage: "heat" } },
  ])("should die of $cause at $altitude m", ({ altitude, cause }) => {
    const { position, radius } = layout.planet;
    const player = flyingAt(add(position, vec(0, radius + altitude, 0)));
    const combat = createPlayerCombatState();
    combat.cabinTemp = 1e5;

    const events = step(player, combat, createWorld(7));

    expect(deathsIn(events)).toEqual([cause]);
  });
});

describe("a cabin of 300 degrees carried through a jump (D-14)", () => {
  it("should take nothing on the tick of the jump, then burn until it has cooled to 256", () => {
    const player = flyingAt(nearSun(1.1));
    const combat = createPlayerCombatState();
    combat.cabinTemp = 300;

    jump(player, combat);

    expect(combat.cabinTemp).toBe(300);
    expect([combat.fwdShield, combat.aftShield]).toEqual([128, 128]);
    let left = reserves(combat);
    while (combat.cabinTemp > 256) {
      step(player, combat);
      if (combat.cabinTemp > 256) {
        expect(reserves(combat)).toBeLessThan(left);
      }
      left = reserves(combat);
    }
    // About 1.2 s of burning, then the ship recovers.
    expect(player.mode).toBe("inFlight");
    expect(left).toBeLessThan(250);
    step(player, combat);
    expect(reserves(combat)).toBeGreaterThan(left);
  });

  it("should name no body when the ship dies of it far from the planet and the sun", () => {
    const player = flyingAt(nearSun(1.1));
    const combat = createPlayerCombatState();
    combat.cabinTemp = 300;
    combat.fwdShield = 0;
    combat.aftShield = 0;
    combat.energy = 20;
    jump(player, combat);
    expect(player.mode).toBe("inFlight");

    const { events } = burnUntilDead(player, combat, undefined);

    expect(deathsIn(events)).toEqual([{ damage: "heat" }]);
  });
});

// Helpers

/** The point `radii` sun radii from the sun's centre. */
function nearSun(radii: number): Vec3 {
  const { position, radius } = layout.sun;
  return add(position, vec(0, 0, -radii * radius));
}

/** A player in flight at `position`, at rest. */
function flyingAt(position: Vec3): FlightState {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = position;
  player.orientation = identity();
  player.speed = 0;
  return player;
}

/** Both shields and the bank, 512 for a new ship. */
function reserves({ fwdShield, aftShield, energy }: PlayerCombatState): number {
  return fwdShield + aftShield + energy;
}

function step(
  player: FlightState,
  combat: PlayerCombatState,
  world?: World,
  options: StepOptions = OPTIONS,
): SimEvent[] {
  return stepSim(
    player,
    world,
    layout,
    config,
    ZERO_INTENT,
    [],
    DT,
    options,
    combat,
  );
}

/** Complete a hyperspace jump and put the ship where the app would: far out. */
function jump(player: FlightState, combat: PlayerCombatState): void {
  player.hyperspaceCountdown = 1;
  player.hyperspaceTarget = { id: "g0-s9", dist: 9, fuelCost: 36 };
  const events = step(player, combat, createWorld(7), {
    ...OPTIONS,
    hyperspace: {
      fuel: 70,
      origin: { id: "g0-s7", x: 20, y: 173 },
      target: { id: "g0-s9", x: 28, y: 60 },
    },
  });
  expect(events.map(({ kind }) => kind)).toContain("hyperspaceJumped");
  player.position = FAR;
}

/** When each stage of the burn came, in seconds, and what the steps posted. */
interface Burn {
  readonly red: number;
  readonly firstShieldLoss: number;
  readonly firstBankLoss: number;
  readonly death: number;
  readonly shieldsDiffered: boolean;
  readonly events: readonly SimEvent[];
}

function burnUntilDead(
  player: FlightState,
  combat: PlayerCombatState,
  world: World | undefined,
): Burn {
  const events: SimEvent[] = [];
  let red = Infinity;
  let firstShieldLoss = Infinity;
  let firstBankLoss = Infinity;
  let shieldsDiffered = false;
  for (let tick = 1; tick <= 200 * 120; tick += 1) {
    const { fwdShield, energy } = combat;
    events.push(...step(player, combat, world));
    const seconds = tick * DT;
    // Oolite's alert level of the cabin (`PlayerEntity.m:2990`).
    if (combat.cabinTemp > 0.9 * 256) red = Math.min(red, seconds);
    if (combat.fwdShield < fwdShield) {
      firstShieldLoss = Math.min(firstShieldLoss, seconds);
    }
    if (combat.energy < energy) {
      firstBankLoss = Math.min(firstBankLoss, seconds);
    }
    shieldsDiffered ||= combat.fwdShield !== combat.aftShield;
    if (player.mode === "dead") {
      return {
        red,
        firstShieldLoss,
        firstBankLoss,
        death: seconds,
        shieldsDiffered,
        events,
      };
    }
  }
  throw new Error("the ship survived 200 s");
}

/** The cause of every `playerDestroyed` among `events`. */
function deathsIn(events: readonly SimEvent[]) {
  return events.flatMap((event) =>
    event.kind === "playerDestroyed" ? [event.cause] : [],
  );
}
