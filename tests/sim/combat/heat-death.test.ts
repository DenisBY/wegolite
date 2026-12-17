// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Burning near the sun and in the planet's air until dead (DEATH-07, DEATH-08,
 * Phase 30, D-04, D-09, D-10, D-14): above 256 degrees the cabin's heat drains both shields alike, then the bank,
 * and the ship dies once through the one ledger, with the place as the culprit
 * and nobody credited. Every case runs `stepSim`.
 *
 * The times are those of unmodified Oolite at Lave, 1.10 sun radii from the
 * sun's centre (30-RESEARCH.md, 1.5): about 2 s from the first damage to the
 * death, about 131 s from 60 degrees. The heights of the fast dive and of the
 * level flight are those of the model in 30-RESEARCH.md, 5.3, which leaves the
 * sun out; at Lave's planet the sun adds about 11 degrees.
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
import { outsideTemperature } from "../../../src/sim/combat/heat.js";
import { add, identity, length, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import { createWorld } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

/** 1e7 m from the witchpoint, far from the planet and the sun. */
const FAR = vec(1e7, 0, 0);

/** Lave with a sun too far away to warm anything. */
const COLD: SystemLayout = {
  ...layout,
  sun: { ...layout.sun, position: vec(0, 0, 1e12) },
};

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

describe("a straight dive at the planet from 5,000 m (DEATH-08, D-09)", () => {
  it("should burn up in the atmosphere at about 1,765 m at 350 m/s", () => {
    const { player, combat } = divingFrom(5_000, 350);

    const burn = burnUntilDead(player, combat, createWorld(7), COLD);

    expect(deathsIn(burn.events)).toEqual([
      { damage: "heat", culprit: "planet" },
    ]);
    expect(Math.abs(altitudeOf(player) - 1_765)).toBeLessThan(30);
    expect(burn.death).toBeCloseTo(9.2, 0);
  });

  it("should reach the ground at 50 m/s and die of the contact", () => {
    const { player, combat } = divingFrom(5_000, 50);

    const { peak, events } = burnUntilDead(
      player,
      combat,
      createWorld(7),
      COLD,
    );

    expect(deathsIn(events)).toEqual([
      { damage: "stellar", culprit: "planet" },
    ]);
    // After t seconds the air heats by 0.25 t a second. From t = 64 on that beats
    // the cooling: c(t) = 2.5 t - 125 + 25 exp(-(t - 64) / 10), 122.2 when the
    // hull touches the ground, its radius of 73 m before the centre would.
    expect(Math.abs(peak - 122.2)).toBeLessThan(1);
    expect([combat.fwdShield, combat.aftShield]).toEqual([128, 128]);
  });
});

describe("level flight at 350 m/s over the planet", () => {
  it.each([
    { altitude: 3_985, outcome: "never pass 256 degrees", burns: false },
    { altitude: 3_980, outcome: "burn", burns: true },
  ])("should $outcome at $altitude m", ({ altitude, burns }) => {
    const start = overPlanet(altitude);
    const player = flyingAt(start);
    player.speed = 350;
    const combat = createPlayerCombatState();
    let peak = 0;

    // 100 s, ten time constants of the cooling: the cabin has settled.
    for (let tick = 0; tick < 100 * 120 && player.mode === "inFlight"; tick++) {
      player.position = start;
      step(player, combat, undefined, OPTIONS, COLD);
      peak = Math.max(peak, combat.cabinTemp);
    }

    expect(peak > 256).toBe(burns);
    expect(peak).toBeGreaterThan(250);
  });
});

describe("a ship that pulls up out of the air with a hot cabin", () => {
  it("should name the planet between 5 and 10 km, even where the sun heats too", () => {
    // Arrange: a sun 2.5 of its radii beside the climb, 200 degrees there.
    const { planet, sun } = layout;
    const system: SystemLayout = {
      ...layout,
      sun: {
        ...sun,
        position: add(overPlanet(6_000), vec(2.5 * sun.radius, 0, 0)),
      },
    };
    const player = flyingAt(
      add(planet.position, vec(0, 0, -(planet.radius + 4_900))),
    );
    // The nose is -z, so this is straight up on the -z side.
    player.speed = 350;
    const combat = createPlayerCombatState();
    combat.cabinTemp = 400;

    // Act
    const events: SimEvent[] = [];
    for (let tick = 0; tick < 600 && player.mode === "inFlight"; tick += 1) {
      events.push(...step(player, combat, undefined, OPTIONS, system));
    }

    // Assert
    expect(altitudeOf(player)).toBeGreaterThan(5_000);
    expect(altitudeOf(player)).toBeLessThan(10_000);
    expect(outsideTemperature(player.position, system.sun)).toBeGreaterThan(
      100,
    );
    expect(deathsIn(events)).toEqual([{ damage: "heat", culprit: "planet" }]);
  });
});

describe("the air factor and the partial fuel unit on a jump (D-14)", () => {
  it("should clear the air of the system left behind and keep the fuel", () => {
    const player = flyingAt(overPlanet(1_000));
    const combat = createPlayerCombatState();
    step(player, combat);
    expect(combat.airResistanceFactor).toBeCloseTo(0.8, 2);
    combat.fuelAccumulator = 0.25;

    jump(player, combat);

    expect(combat.airResistanceFactor).toBe(0);
    expect(combat.fuelAccumulator).toBe(0.25);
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

/** The point `altitude` m over the planet, on its +y side. */
function overPlanet(altitude: number): Vec3 {
  const { position, radius } = layout.planet;
  return add(position, vec(0, radius + altitude, 0));
}

/** How high the ship is over the planet, in metres. */
function altitudeOf({ position }: FlightState): number {
  const { planet } = layout;
  return length(sub(position, planet.position)) - planet.radius;
}

/** A player `altitude` m over the planet, flying straight down at `speed`. */
function divingFrom(
  altitude: number,
  speed: number,
): { player: FlightState; combat: PlayerCombatState } {
  const { position, radius } = layout.planet;
  // The nose is -z, so a ship on the +z side flies at the centre.
  const player = flyingAt(add(position, vec(0, 0, radius + altitude)));
  player.speed = speed;
  return { player, combat: createPlayerCombatState() };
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
  system: SystemLayout = layout,
): SimEvent[] {
  return stepSim(
    player,
    world,
    system,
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
  /** The hottest the cabin was. */
  readonly peak: number;
  readonly shieldsDiffered: boolean;
  readonly events: readonly SimEvent[];
}

function burnUntilDead(
  player: FlightState,
  combat: PlayerCombatState,
  world: World | undefined,
  system: SystemLayout = layout,
): Burn {
  const events: SimEvent[] = [];
  let red = Infinity;
  let firstShieldLoss = Infinity;
  let firstBankLoss = Infinity;
  let shieldsDiffered = false;
  let peak = 0;
  for (let tick = 1; tick <= 200 * 120; tick += 1) {
    const { fwdShield, energy } = combat;
    events.push(...step(player, combat, world, OPTIONS, system));
    const seconds = tick * DT;
    peak = Math.max(peak, combat.cabinTemp);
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
        peak,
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
