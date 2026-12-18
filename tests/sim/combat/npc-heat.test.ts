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

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import type { AiModule } from "../../../src/sim/ai/types.js";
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
import type { AiShipKind } from "../../../src/sim/npc/stats.js";
import { npcStepFactsFor, stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID, SUN_ID } from "../../../src/sim/world/ids.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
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

/**
 * The options with the ship kinds' scoop chances: a Cobra Mk III trader and an
 * Adder that always have Fuel Scoops, a Viper that never has them.
 */
const SCOOP_OPTIONS: StepOptions = {
  ...OPTIONS,
  aiSystem: {
    ...rowSystemFacts(),
    shipKinds: kindsWithScoops({ "cobra3-trader": 1, adder: 1, viper: 0 }),
  },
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

describe("an NPC ship that skims the sun (AI-16)", () => {
  it("should take a tenth on its first step and three in the first second at 300 m/s", () => {
    // Arrange
    const world = createWorld(30_07);
    const cobra = spawnNear(world, 1.1, vec(0, 0, -1), { speed: 300 });

    // Act
    run(world, 1, SCOOP_OPTIONS);
    const first = cobra.fuel;
    run(world, SECOND - 1, SCOOP_OPTIONS);

    // Assert
    expect(first).toBe(1);
    expect(cobra.fuel).toBe(3);
  });

  it("should fill an Adder two and a half times as fast, at its own mass's charge rate", () => {
    const world = createWorld(30_07);
    const adder = spawnNear(world, 1.1, vec(0, 0, -1), {
      specKey: "adder",
      speed: 300,
    });

    run(world, 100, SCOOP_OPTIONS);

    // 250 m: 6.25 tenths at the rate 0.4, on top of the full accumulator.
    expect(adder.fuel).toBe(7);
  });

  it("should stop at 70 tenths", () => {
    const world = createWorld(30_07);
    const cobra = spawnNear(world, 1.1, vec(0, 0, -1), {
      speed: 300,
      fuel: 69,
    });

    run(world, 2 * SECOND, SCOOP_OPTIONS);

    expect(cobra.fuel).toBe(70);
  });

  it("should give nothing to a ship without scoops, nor to anyone without the step facts", () => {
    const world = createWorld(30_07);
    const viper = spawnNear(world, 1.1, vec(0, 0, -1), {
      specKey: "viper",
      speed: 300,
    });
    const elsewhere = createWorld(30_07);
    const cobra = spawnNear(elsewhere, 1.1, vec(0, 0, -1), { speed: 300 });

    run(world, SECOND, SCOOP_OPTIONS);
    run(elsewhere, SECOND);

    expect(viper.fuel).toBe(0);
    expect(cobra.fuel).toBe(0);
  });

  it("should take nothing beyond 1.1547 sun radii", () => {
    const world = createWorld(30_07);
    const cobra = spawnNear(world, 1.16, vec(0, 0, -1), { speed: 300 });

    run(world, SECOND, SCOOP_OPTIONS);

    expect(cobra.fuel).toBe(0);
  });
});

describe("shipScoopedFuel (ShipEntity.m:2243-2250, AI-16)", () => {
  it("should tell a skimming ship's AI once for each tenth, with the tank already written", () => {
    // Arrange: a Cobra Mk III with Fuel Scoops at 300 m/s, three tenths a second.
    const world = createWorld(30_07);
    const { registry, heard } = listening();
    const cobra = spawnNear(world, 1.1, vec(0, 0, -1), {
      speed: 300,
      fuel: 66,
      ai: createTestPilotAi(0),
    });

    // Act
    skimSteps(world, registry, 2 * SECOND);

    // Assert: 66 to 70 is four tenths, one event each, seen after the write.
    expect(cobra.fuel).toBe(70);
    expect(heard).toEqual([
      { to: cobra.id, name: "shipScoopedFuel", fuel: 67 },
      { to: cobra.id, name: "shipScoopedFuel", fuel: 68 },
      { to: cobra.id, name: "shipScoopedFuel", fuel: 69 },
      { to: cobra.id, name: "shipScoopedFuel", fuel: 70 },
    ]);
  });

  it("should tell nobody of a tenth taken by a ship without an AI, and nothing to a ship without scoops", () => {
    // Arrange
    const world = createWorld(30_07);
    const { registry, heard } = listening();
    const silent = spawnNear(world, 1.1, vec(0, 0, -1), { speed: 300 });
    spawnNear(world, 1.1, vec(0, 0, 1), {
      specKey: "viper",
      speed: 300,
      ai: createTestPilotAi(0),
    });

    // Act
    skimSteps(world, registry, SECOND);

    // Assert
    expect(silent.fuel).toBeGreaterThan(0);
    expect(heard).toEqual([]);
  });
});

describe("a ship that hits warmed to 256 degrees (AI-16)", () => {
  it("should take no heat damage from it", () => {
    // Arrange
    const { world, player, combat, ship } = shotAtBurningShip(250, 5_000);

    // Act
    shoot(world, player, combat);
    const warmed = ship.temperature;
    const energy = ship.energy;
    run(world, 5 * SECOND);

    // Assert
    expect(warmed).toBe(256);
    expect(ship.dead).toBe(false);
    expect(ship.energy).toBeGreaterThanOrEqual(energy);
  });
});

describe("stepShipHeat", () => {
  it("should give the tenths each skimming ship gained, by id in store order", () => {
    const world = createWorld(30_07);
    const first = spawnNear(world, 1.1, vec(0, 0, -1), { speed: 300 });
    spawnNear(world, 1.1, vec(0, 0, 1), { speed: 0 });
    const third = spawnNear(world, 1.1, vec(0, 1, 0), { speed: 300 });

    const { scooped } = stepShipHeat(world, layout, DT, () => ({
      hasScoop: true,
      mass: 214_737.6875,
    }));

    expect(scooped).toEqual([
      { id: first.id, tenths: 1 },
      { id: third.id, tenths: 1 },
    ]);
  });

  it("should give no tenths without the scoop lookup", () => {
    const world = createWorld(30_07);
    const ship = spawnNear(world, 1.1, vec(0, 0, -1), { speed: 300 });

    const { scooped } = stepShipHeat(world, layout, DT);

    expect(scooped).toEqual([]);
    expect(ship.fuel).toBe(0);
  });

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

/** What a listening AI heard: the event, and the actor's tank as its handler read it. */
interface Heard {
  readonly to: number;
  readonly name: string;
  readonly fuel: number;
}

/** A registry whose test-pilot module records every event it is given. */
function listening(): { registry: AiRegistry; heard: Heard[] } {
  const heard: Heard[] = [];
  const module: AiModule = {
    think: () => undefined,
    onEvent: (ctx, event) => {
      heard.push({
        to: ctx.self,
        name: event.name,
        fuel: ctx.view.fuel(ctx.self),
      });
    },
  };
  return { registry: { "test-pilot": module }, heard };
}

/** `steps` combat steps with the scoop facts, the AI events drained through `registry`. */
function skimSteps(world: World, registry: AiRegistry, steps: number): void {
  const player = farPlayer();
  const combat = createPlayerCombatState();
  const npc = npcStepFactsFor(SCOOP_OPTIONS, combat);
  for (let step = 0; step < steps; step += 1) {
    resolveShots(
      world,
      true,
      player,
      combat,
      [],
      SCOOP_OPTIONS,
      DT,
      layout,
      registry,
      undefined,
      [],
      npc,
    );
  }
}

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
  options: StepOptions = OPTIONS,
): SimEvent[] {
  const player = farPlayer();
  const combat = createPlayerCombatState();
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
        options,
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

/** A player 2 km behind a ship of `maxEnergy` at `temperature`, its nose on it. */
function shotAtBurningShip(temperature: number, maxEnergy = 1) {
  const world = createWorld(30_07);
  const player = farPlayer();
  const combat = createPlayerCombatState();
  combat.standing.kills = 12;
  combat.standing.legalStatus = 7;
  const ship = spawn(world, {
    position: add(player.position, vec(0, 0, -2000)),
    temperature,
    bounty: 50,
    maxEnergy,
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

/** The AI facts' ship kinds, each with the scoop chance `chances` gives it. */
function kindsWithScoops(
  chances: Readonly<Record<string, number>>,
): AiShipKind[] {
  const [template] = rowSystemFacts().shipKinds;
  if (template === undefined) throw new Error("no ship kind to copy");
  return Object.entries(chances).map(([specKey, hasScoop]) => ({
    ...template,
    specKey,
    hasScoop,
  }));
}
