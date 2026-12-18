// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * NPC ships at the sun (AI-16, Phase 30, D-09): they heat and cool by
 * `ShipEntity`'s rule (`ShipEntity.m:2254-2265`), above 256 degrees they burn
 * (`:2271-2272`, `takeHeatDamage:`, `:11678-11705`) and die with nobody
 * credited, through the one ledger.
 *
 * The temperatures were measured in unmodified Oolite 1.93.1-255 at Lave
 * (30-RESEARCH.md, 1.5): 156.98 after 60 s at 1.10 sun radii with insulation 1,
 * 83.26 with a sun-skimmer's, death 5.3 s after 250 degrees, and exactly 60
 * after cooling at 4.5 radii. Oolite's frames were 0.17 s long there; the step
 * here is 1/120 s, which gives 156.99 and 83.29.
 *
 * Every case runs `stepSim` but the one that needs a queued player shot, which
 * hands it to `resolveShots` as `stepSim` does.
 */

import { describe, expect, it } from "vitest";

import { playerLaserRay } from "../../../src/sim/combat/aim.js";
import { stepShipHeat } from "../../../src/sim/combat/heat.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { ShotRequest } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, scale, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID, SUN_ID } from "../../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { FIXTURE_POD, FIXTURE_WRECKS } from "../../helpers/debris-fixture.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { layout, config } = laveFixture();
const HULLS = fullHullTable();
const OPTIONS: StepOptions = {
  npcFlight: realNpcFlightTable(),
  combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: HULLS },
};

/** One second of fixed steps. */
const SECOND = 120;

/** The float32 insulation of a 300 m/s sun-skimmer, `1000 / 300 + 1`. */
const SKIMMER_INSULATION = Math.fround(Math.fround(1000 / 300) + 1);

describe("an NPC ship near the sun", () => {
  it("should read 156.99 after 7,200 steps at 1.10 sun radii, and 83.29 with a sun-skimmer's insulation", () => {
    // Arrange
    const world = createWorld(30_07);
    const bare = spawnNear(world, 1.1, vec(0, 0, -1));
    const skimmer = spawnNear(world, 1.1, vec(0, 0, 1), {
      heatInsulation: SKIMMER_INSULATION,
    });

    // Act
    run(world, 60 * SECOND);

    // Assert
    expect(bare.temperature).toBeCloseTo(156.99, 2);
    expect(skimmer.temperature).toBeCloseTo(83.29, 2);
  });

  it("should heat a ship with insulation 6 more slowly than one with insulation 1, side by side", () => {
    const world = createWorld(30_07);
    const bare = spawnNear(world, 1.1, vec(0, 0, -1));
    const insulated = spawnNear(world, 1.1, vec(0, 0, 1), {
      heatInsulation: 6,
    });

    run(world, 30 * SECOND);

    expect(insulated.temperature).toBeGreaterThan(60);
    expect(insulated.temperature).toBeLessThan(bare.temperature);
  });

  it("should cool from 200 at 4.5 sun radii to exactly 60 and stay there", () => {
    const world = createWorld(30_07);
    const ship = spawnNear(world, 4.5, vec(0, 0, -1), { temperature: 200 });

    run(world, 20 * SECOND);
    const cooled = ship.temperature;
    run(world, 5 * SECOND);

    expect(cooled).toBe(60);
    expect(ship.temperature).toBe(60);
  });

  it("should burn a Cobra that starts at 250 degrees at 1.10 sun radii within about 5.3 s, with nobody credited", () => {
    // Arrange
    const world = createWorld(30_07);
    const ship = spawnNear(world, 1.1, vec(0, 0, -1), {
      temperature: 250,
      bounty: 50,
    });
    const combat = createPlayerCombatState();
    combat.standing.kills = 12;
    combat.standing.legalStatus = 7;

    // Act
    const { step, events } = runUntilDestroyed(world, ship.id, combat);

    // Assert
    expect(step / SECOND).toBeGreaterThan(5.0);
    expect(step / SECOND).toBeLessThan(5.6);
    expect(destroyedIn(events)).toEqual([[ship.id, NO_ENTITY]]);
    expect(events.map(({ kind }) => kind)).not.toContain("killRewarded");
    expect(combat.standing).toEqual({ kills: 12, legalStatus: 7 });
  });

  it("should post no hit for the burn", () => {
    const world = createWorld(30_07);
    const ship = spawnNear(world, 1.1, vec(0, 0, -1), { temperature: 300 });

    const events = run(world, 1);

    expect(ship.energy).toBeLessThan(ship.maxEnergy);
    expect(events).toEqual([]);
  });

  it("should die once, of the heat, when it touches the sun while it burns", () => {
    const world = createWorld(30_07);
    const ship = spawn(world, {
      temperature: 300,
      position: vec(0, 0, 0),
    });
    // 1 m inside its own reach of the sun.
    ship.position = add(
      layout.sun.position,
      scale(vec(0, 0, -1), layout.sun.radius + ship.radius - 1),
    );

    const events = run(world, 1);

    expect(destroyedIn(events)).toEqual([[ship.id, NO_ENTITY]]);
  });

  it("should keep a pristine 60 far from the sun", () => {
    const world = createWorld(30_07);
    const ship = spawnNear(world, 20, vec(0, 0, -1));

    run(world, 2 * SECOND);

    expect(ship.temperature).toBe(60);
  });
});

describe("a ship that a player's shot hits while it burns (AI-16, T-30-17)", () => {
  it("should die of the heat, which the ledger takes first, and pay nothing", () => {
    // Arrange
    const { world, player, combat, ship } = shotAtBurningShip(300);

    // Act
    const events = shoot(world, player, combat);

    // Assert
    expect(destroyedIn(events)).toEqual([[ship.id, NO_ENTITY]]);
    expect(
      events.filter(
        (event) => event.kind === "shipHit" && event.target === ship.id,
      ),
    ).toEqual([]);
    expect(events.map(({ kind }) => kind)).not.toContain("killRewarded");
    expect(combat.standing).toEqual({ kills: 12, legalStatus: 7 });
  });

  it("should pay the player for the same shot at a ship that does not burn", () => {
    const { world, player, combat, ship } = shotAtBurningShip(60);

    const events = shoot(world, player, combat);

    expect(destroyedIn(events)).toEqual([[ship.id, PLAYER_ID]]);
    expect(events.map(({ kind }) => kind)).toContain("killRewarded");
    expect(combat.standing.kills).toBe(13);
  });
});

describe("stepShipHeat", () => {
  it("should give one heat record from the sun for each ship above 256 degrees, in store order", () => {
    const world = createWorld(30_07);
    const hot = spawnNear(world, 1.1, vec(0, 0, -1), { temperature: 300 });
    spawnNear(world, 1.1, vec(0, 0, 1));
    const hotter = spawnNear(world, 1.1, vec(0, 1, 0), { temperature: 400 });

    const { records } = stepShipHeat(world, layout, DT);

    expect(records).toEqual([
      {
        kind: "heat",
        target: hot.id,
        source: SUN_ID,
        amount: DT * hot.temperature,
        sourcePosition: layout.sun.position,
      },
      {
        kind: "heat",
        target: hotter.id,
        source: SUN_ID,
        amount: DT * hotter.temperature,
        sourcePosition: layout.sun.position,
      },
    ]);
    expect(records[0]?.sourcePosition).not.toBe(layout.sun.position);
  });

  it("should give none at exactly 256 degrees", () => {
    const world = createWorld(30_07);
    // Far out, where 256 cools: the step ends below it.
    spawnNear(world, 20, vec(0, 0, -1), { temperature: 256 });

    expect(stepShipHeat(world, layout, DT).records).toEqual([]);
  });

  it("should neither heat nor burn a dead ship", () => {
    const world = createWorld(30_07);
    const ship = spawnNear(world, 1.1, vec(0, 0, -1), { temperature: 300 });
    ship.dead = true;

    const { records } = stepShipHeat(world, layout, DT);

    expect(records).toEqual([]);
    expect(ship.temperature).toBe(300);
  });

  it.each([
    ["pod", FIXTURE_POD.key],
    ["wreck", FIXTURE_WRECKS[0]?.key ?? "alloy"],
  ] as const)("should never heat a %s", (_name, specKey) => {
    const world = createWorld(30_07);
    const piece = spawnNear(world, 1.1, vec(0, 0, -1), {
      kind: _name === "pod" ? "cargo" : "wreckage",
      specKey,
      scanClass: "CLASS_CARGO",
      temperature: 300,
    });

    const { records } = stepShipHeat(world, layout, DT);

    expect(records).toEqual([]);
    expect(piece.temperature).toBe(300);
  });
});

// Helpers

/** A player in flight far from the sun, at rest. */
function farPlayer(): FlightState {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = vec(1e7, 0, 0);
  player.orientation = identity();
  player.speed = 0;
  return player;
}

/** Spawn an inert, motionless Cobra Mk III (256 energy, 4 a second). */
function spawn(
  world: World,
  init: Partial<SpawnInit> & Pick<SpawnInit, "position">,
): Entity {
  const specKey = init.specKey ?? "cobra3-trader";
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      orientation: identity(),
      radius: HULLS.get(specKey)?.collisionRadius ?? 30,
      maxEnergy: 256,
      energyRechargeRate: 4,
      ai: null,
      ...init,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** Spawn a ship `radii` sun radii from the sun's centre along `direction`. */
function spawnNear(
  world: World,
  radii: number,
  direction: Vec3,
  init: Partial<SpawnInit> = {},
): Entity {
  return spawn(world, {
    ...init,
    position: add(
      layout.sun.position,
      scale(direction, radii * layout.sun.radius),
    ),
  });
}

/** `steps` real steps of a far player; the events of every step. */
function run(
  world: World,
  steps: number,
  combat: PlayerCombatState = createPlayerCombatState(),
): SimEvent[] {
  const player = farPlayer();
  const events: SimEvent[] = [];
  for (let step = 0; step < steps; step += 1) {
    events.push(
      ...stepSim(
        player,
        world,
        layout,
        config,
        ZERO_INTENT,
        [],
        DT,
        OPTIONS,
        combat,
      ),
    );
  }
  return events;
}

/** Step until `id` is destroyed: that step's number and its events. */
function runUntilDestroyed(
  world: World,
  id: number,
  combat: PlayerCombatState,
): { step: number; events: SimEvent[] } {
  const player = farPlayer();
  for (let step = 1; step <= 60 * SECOND; step += 1) {
    const events = stepSim(
      player,
      world,
      layout,
      config,
      ZERO_INTENT,
      [],
      DT,
      OPTIONS,
      combat,
    );
    if (destroyedIn(events).some(([victim]) => victim === id)) {
      return { step, events };
    }
  }
  throw new Error("the ship never burned");
}

/** A player 2 km behind a ship of 1 energy at `temperature`, its nose on it. */
function shotAtBurningShip(temperature: number) {
  const world = createWorld(30_07);
  const player = farPlayer();
  const combat = createPlayerCombatState();
  combat.standing.kills = 12;
  combat.standing.legalStatus = 7;
  const ship = spawn(world, {
    position: add(player.position, vec(0, 0, -2000)),
    temperature,
    bounty: 50,
    maxEnergy: 1,
  });
  return { world, player, combat, ship };
}

/** One `resolveShots` with the player's pulse, as `stepSim` hands it. */
function shoot(
  world: World,
  player: FlightState,
  combat: PlayerCombatState,
): SimEvent[] {
  const laser = "EQ_WEAPON_PULSE_LASER";
  const shot: ShotRequest = {
    shooter: PLAYER_ID,
    ray: playerLaserRay(player.position, player.orientation, "fore", laser),
    laser,
  };
  return resolveShots(world, true, player, combat, [shot], OPTIONS, DT, layout);
}

/** Every `shipDestroyed` among `events`: the victim and its killer. */
function destroyedIn(events: readonly SimEvent[]) {
  return events.flatMap((event) =>
    event.kind === "shipDestroyed" ? [[event.id, event.killer]] : [],
  );
}
