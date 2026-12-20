// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A wreck that burns out explodes with a blast (plan 23-29, Phase 23 D-06,
 * FIDELITY E-150).
 *
 * Oolite's `takeHeatDamage:` destroys a wreck whose energy reaches 0 through
 * `getDestroyedBy:nil` (`ShipEntity.m:11690-11697`), whose `becomeExplosion`
 * deals momentum like any ship's (`:8123-8126`): `amount = 0.125 x mass`,
 * `desired_range = 2.5 x collision_radius`, and each receiver in range gets
 * `normal(p) x amount x desired_range / (|p|^2 - r^2) / receiver mass`
 * (`dealMomentumWithinDesiredRange:`, `:7680-7698`; `addImpactMoment:`,
 * `:11178-11181`). The oracle below is written from those lines, never by
 * calling the blast's own functions. Nobody is credited: the killer is nil.
 *
 * A wreck's `fragment_chance` is 0 (`shipdata.plist`, the wreckage template),
 * so it releases no wreckage of its own and no plates, and its sub-wreckage
 * needs the detail level `DETAIL_LEVEL_EXTRAS` (`ShipEntity.m:7918`, `:8053`),
 * above Wegolite's reference level (FIDELITY E-84): its explosion releases
 * nothing. What it shows is the render-only `wreckExploded` event, one wreckage
 * cloud and no flash (Phase 29, D-05, D-12), which is not a kill. A launching
 * player is not pushed (E-147, kept by Phase 23 D-07).
 */

import { describe, expect, it } from "vitest";

import { PLAYER_MASS_KG } from "../../../src/sim/combat/constants.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../../src/sim/npc/stats.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture, FIXTURE_POD } from "../../helpers/debris-fixture.js";
import { realHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();
const CONTENT = debrisFixture();
const HULLS = realHullTable();

/** Far from the station and the planet, so nothing mass-locks the player. */
const FAR = vec(1e7, 0, 0);

/** The `wreckage-component` model (the fixture's): kg and m. */
const WRECK_MASS = 3979.17;
const WRECK_RADIUS = 17.28;

/** A wreck of energy 50 burns out on its 7th tick (D16-11, `debris.test.ts`). */
const WRECK_ENERGY = 50;
const BURN_OUT_TICKS = 7;

/** The adder's hull (`ships-npc.json`): kg and m. */
const ADDER_MASS = 16045.4931640625;
const ADDER_RADIUS = 29.030517578125;

function flyingPlayer(): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  state.position = FAR;
  state.orientation = identity();
  state.speed = 0;
  return state;
}

function launchingPlayer(): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  return state;
}

function debrisOptions(): StepOptions {
  return {
    combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: HULLS, debris: CONTENT },
  };
}

function step(
  player: FlightState,
  world: World,
  combat: PlayerCombatState,
  options: StepOptions,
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

function add(a: Vec3, b: Vec3): Vec3 {
  return vec(a.x + b.x, a.y + b.y, a.z + b.z);
}

function spawnOrThrow(
  world: World,
  init: Parameters<typeof spawnEntity>[1],
  tick: number,
): Entity {
  const result = spawnEntity(world, init, tick);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function spawnWreck(world: World, at: Vec3, tick: number): Entity {
  return spawnOrThrow(
    world,
    {
      kind: "wreckage",
      specKey: "wreckage-component",
      scanClass: "CLASS_NO_DRAW",
      position: at,
      orientation: identity(),
      radius: WRECK_RADIUS,
      speed: 0,
      ai: null,
      maxEnergy: WRECK_ENERGY,
      energyRechargeRate: 0,
    },
    tick,
  );
}

function spawnPod(world: World, at: Vec3, tick: number): Entity {
  return spawnOrThrow(
    world,
    {
      kind: "cargo",
      specKey: FIXTURE_POD.key,
      scanClass: "CLASS_CARGO",
      position: at,
      orientation: identity(),
      radius: FIXTURE_POD.radius,
      speed: 0,
      ai: null,
      maxEnergy: 1,
      energyRechargeRate: 0,
    },
    tick,
  );
}

function spawnAdder(world: World, at: Vec3, tick: number): Entity {
  return spawnOrThrow(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: at,
      orientation: identity(),
      radius: ADDER_RADIUS,
      speed: 0,
      ai: null,
    },
    tick,
  );
}

/**
 * The C's push of the wreck on a receiver `offset` from it
 * (`ShipEntity.m:7680-7698`, `8123-8126`, `11178-11181`).
 */
function oraclePush(offset: Vec3, radius: number, mass: number): Vec3 {
  const amount = 0.125 * WRECK_MASS;
  const range = 2.5 * WRECK_RADIUS;
  const distanceSq = offset.x ** 2 + offset.y ** 2 + offset.z ** 2;
  expect(distanceSq).toBeLessThan((range + radius) ** 2);
  const d2 = Math.max(0.1, distanceSq - radius * radius);
  const dv = (amount * range) / d2 / mass;
  const length = Math.sqrt(distanceSq);
  return vec(
    (offset.x / length) * dv,
    (offset.y / length) * dv,
    (offset.z / length) * dv,
  );
}

function expectVecClose(actual: Vec3, expected: Vec3): void {
  for (const axis of ["x", "y", "z"] as const) {
    expect(Math.abs(actual[axis] - expected[axis])).toBeLessThanOrEqual(
      Math.abs(expected[axis]) * 1e-9,
    );
  }
}

/** Step to the wreck's burn-out tick; returns that tick's events. */
function burnOut(
  player: FlightState,
  world: World,
  combat: PlayerCombatState,
  options: StepOptions,
  wreck: Entity,
  beforeLast?: () => void,
): SimEvent[] {
  for (let i = 1; i < BURN_OUT_TICKS; i += 1) {
    step(player, world, combat, options);
    expect(wreck.dead).toBe(false);
  }
  beforeLast?.();
  const events = step(player, world, combat, options);
  expect(wreck.dead).toBe(true);
  expect(
    events.some((e) => e.kind === "entityRemoved" && e.id === wreck.id),
  ).toBe(true);
  return events;
}

describe("a burnt-out wreck explodes with its momentum (E-150, D-06)", () => {
  it("pushes a nearby pod, ship and in-flight player, and credits nobody", () => {
    const player = flyingPlayer();
    const combat = createPlayerCombatState();
    const world = createWorld(29);
    const wreckAt = add(FAR, vec(0, 0, -90));
    const podOffset = vec(20, 0, 0);
    const adderOffset = vec(0, 60, 0);
    // The wreck first, so the pod and the ship have higher ids.
    const wreck = spawnWreck(world, wreckAt, player.tick);
    const pod = spawnPod(world, add(wreckAt, podOffset), player.tick);
    const adder = spawnAdder(world, add(wreckAt, adderOffset), player.tick);
    expect(player.drift).toEqual(vec(0, 0, 0));

    const events = burnOut(
      player,
      world,
      combat,
      debrisOptions(),
      wreck,
      () => {
        // Nothing pushed anybody while the wreck burned.
        expect(pod.velocity).toEqual(vec(0, 0, 0));
        expect(adder.velocity).toEqual(vec(0, 0, 0));
        expect(player.drift).toEqual(vec(0, 0, 0));
      },
    );

    expectVecClose(
      pod.velocity,
      oraclePush(podOffset, FIXTURE_POD.radius, FIXTURE_POD.mass),
    );
    expectVecClose(
      adder.velocity,
      oraclePush(adderOffset, ADDER_RADIUS, ADDER_MASS),
    );
    expectVecClose(
      player.drift,
      oraclePush(vec(0, 0, 90), PLAYER_COLLISION_RADIUS_M, PLAYER_MASS_KG),
    );

    // No kill: no `shipDestroyed`, no tally, no legal change, no bounty.
    expect(events.some((e) => e.kind === "shipDestroyed")).toBe(false);
    expect(combat.standing).toEqual({ legalStatus: 0, kills: 0 });
  });

  it("releases nothing for a heavy wreck (no sub-wreckage at the reference detail level); its cloud is the wreckExploded event's", () => {
    const player = flyingPlayer();
    const combat = createPlayerCombatState();
    const world = createWorld(31);
    const wreck = spawnWreck(world, add(FAR, vec(0, 0, -3000)), player.tick);
    // Above `mass > 600` (`ShipEntity.m:8053`): sub-wreckage would be
    // possible at DETAIL_LEVEL_EXTRAS.
    expect(WRECK_MASS).toBeGreaterThan(600);
    let streams = "";
    let nextId = 0;
    burnOut(player, world, combat, debrisOptions(), wreck, () => {
      streams = JSON.stringify(wreck.rng);
      nextId = world.store.nextId;
    });
    expect(JSON.stringify(wreck.rng)).toBe(streams);
    expect(world.store.nextId).toBe(nextId);
    expect(world.store.live.filter((e) => !e.dead)).toHaveLength(0);
  });

  it("posts one wreckExploded on the burn-out tick, at the wreck, with no debris context too (Phase 29, D-05, D-12)", () => {
    const wreckAt = add(FAR, vec(0, 0, -90));
    for (const options of [debrisOptions(), {}]) {
      const player = flyingPlayer();
      const combat = createPlayerCombatState();
      const world = createWorld(43);
      const wreck = spawnWreck(world, wreckAt, player.tick);
      const seen: SimEvent[] = [];
      for (let i = 1; i < BURN_OUT_TICKS; i += 1) {
        seen.push(...step(player, world, combat, options));
        expect(wreck.dead).toBe(false);
      }
      // Nothing is signalled while the wreck burns.
      expect(seen.some((e) => e.kind === "wreckExploded")).toBe(false);
      const events = step(player, world, combat, options);
      expect(wreck.dead).toBe(true);
      const exploded = events.filter((e) => e.kind === "wreckExploded");
      expect(exploded).toEqual([
        {
          kind: "wreckExploded",
          position: wreckAt,
          radius: WRECK_RADIUS,
          specKey: "wreckage-component",
          velocity: vec(0, 0, 0),
        },
      ]);
      // Not a kill: no shipDestroyed, no credit.
      expect(events.some((e) => e.kind === "shipDestroyed")).toBe(false);
      expect(combat.standing).toEqual({ legalStatus: 0, kills: 0 });
      // And never again on the next tick.
      expect(
        step(player, world, combat, options).some(
          (e) => e.kind === "wreckExploded",
        ),
      ).toBe(false);
    }
  });

  it("pushes nobody without debris content", () => {
    const player = flyingPlayer();
    const combat = createPlayerCombatState();
    const world = createWorld(37);
    const wreckAt = add(FAR, vec(0, 0, -90));
    const wreck = spawnWreck(world, wreckAt, player.tick);
    const pod = spawnPod(world, add(wreckAt, vec(20, 0, 0)), player.tick);
    const events = burnOut(player, world, combat, {}, wreck);
    expect(pod.velocity).toEqual(vec(0, 0, 0));
    expect(player.drift).toEqual(vec(0, 0, 0));
    expect(events.some((e) => e.kind === "shipDestroyed")).toBe(false);
  });

  it("does not push a launching player (E-147, kept by D-07), but pushes the pod beside it", () => {
    const player = launchingPlayer();
    expect(player.mode).toBe("launching");
    const combat = createPlayerCombatState();
    const world = createWorld(41);
    const wreck = spawnWreck(
      world,
      add(player.position, vec(0, 0, -60)),
      player.tick,
    );
    const pod = spawnPod(
      world,
      add(wreck.position, vec(20, 0, 0)),
      player.tick,
    );
    burnOut(player, world, combat, debrisOptions(), wreck, () => {
      // Keep the wreck beside the moving player for the burn-out tick.
      wreck.position = add(player.position, vec(0, 0, -60));
      pod.position = add(wreck.position, vec(20, 0, 0));
      expect(player.drift).toEqual(vec(0, 0, 0));
    });
    expect(player.mode).toBe("launching");
    expect(player.drift).toEqual(vec(0, 0, 0));
    expect(pod.velocity.x).toBeGreaterThan(0);
  });
});
