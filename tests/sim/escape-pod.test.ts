// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's escape pod through `stepSim` (Phase 31, DEATH-02, DEATH-09).
 *
 * Tick counting: E is the eject tick, the `stepSim` tick that runs the
 * command, `player.tick` at its start. The eject sets the forward shot timer
 * to 0 and the same tick's bookkeeping raises it to 1, so at the start of tick
 * E+k the timer is k. The ride lasts ticks E to E+1379 and tick E+1380 docks
 * the pod at the main station (Oolite's 10 s, `PlayerEntity.m:2678`, plus the
 * 1.5 s tail of the abandoned ship's explosion, CONTEXT D-01).
 *
 * Expected values come from Oolite's `launchEscapeCapsule`
 * (`PlayerEntity.m:5806-5926`) and from the rules the cases cite, never from a
 * run. A case that shows something does not happen in the pod is paired with
 * the same setup in flight, where it does, so the case can see it.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { spawnTestShooter } from "../../src/sim/ai/test-spawn.js";
import { npcLaserRay } from "../../src/sim/combat/aim.js";
import type { NpcWeapon, NpcWeapons } from "../../src/sim/combat/aim.js";
import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
  SCANNER_MAX_RANGE,
} from "../../src/sim/combat/constants.js";
import { killPlayer } from "../../src/sim/combat/death.js";
import { DEFAULT_LASER_MOUNTS, NO_LASER } from "../../src/sim/combat/mounts.js";
import { rechargeEnergyAndShields } from "../../src/sim/combat/shields.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import { resolveShots } from "../../src/sim/combat/step.js";
import type { Command } from "../../src/sim/commands.js";
import type { SimEvent } from "../../src/sim/events.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import type { ControlIntent } from "../../src/sim/flight/controller.js";
import { sanitizeFlightState } from "../../src/sim/flight/sanitize.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import {
  add,
  axisAngle,
  cross,
  dot,
  identity,
  length,
  normalizeVec,
  quat,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { statsFor } from "../../src/sim/npc/stats.js";
import {
  ejectEscapePod,
  rescueClockDelta,
} from "../../src/sim/player/escape-pod.js";
import type { EscapePodStatus } from "../../src/sim/player/outfitting.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../src/sim/world/ids.js";
import { killShip } from "../../src/sim/world/kill.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { createWorld } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { laveDockGeometry } from "../helpers/dock-pose.js";
import { fullHullTable } from "../helpers/hull-table.js";
import { laveFixture } from "../helpers/lave.js";
import { realNpcFlightTable } from "../helpers/npc-flight.js";
import { spawnShip } from "./npc/world-support.js";

const fixture = laveFixture();
const { config, layout } = fixture;
const HULLS = fullHullTable();
const NPC_FLIGHT = realNpcFlightTable();

/** Far from the station, the planet and the sun. */
const FAR = vec(1e7, 0, 0);
const WORLD_SEED = 0x31030001;
/** Flight ticks before the eject, so E is no special tick. */
const FLIGHT_TICKS = 5;
/** The ride: ticks E to E+1379; tick E+1380 docks. */
const RIDE_TICKS = 1380;

/**
 * The Cobra's bounding box (`shipdata.plist`, `cobra3-player`): its height
 * 20.9961 + 13.9688 and half its depth (37.9071 + 43.4655) / 2, the two
 * offsets of `launchEscapeCapsule` (`PlayerEntity.m:5850-5853`).
 */
const HULL_HEIGHT = 34.9649;
const HULL_HALF_DEPTH = 40.6863;

const EJECT: Command = { kind: "ejectEscapePod" };

/** The step options without a pod status. */
const BASE: StepOptions = {
  dock: laveDockGeometry(),
  npcFlight: NPC_FLIGHT,
  combat: { mounts: DEFAULT_LASER_MOUNTS },
};

/** The options with a working pod fitted. */
const OPTIONS: StepOptions = { ...BASE, escapePod: "working" };

/** A working pod with no NPC catalogue loaded: no `cobra3-player` row (D-02). */
const TRAFFIC_OFF: StepOptions = {
  dock: laveDockGeometry(),
  combat: { mounts: DEFAULT_LASER_MOUNTS },
  escapePod: "working",
};

/** The Viper's forward weapon as `ships-npc.json` carries it. */
const VIPER_BEAM: NpcWeapon = {
  laser: "EQ_WEAPON_BEAM_LASER",
  offset: vec(0, -0.15000000596046448, 35.034400939941406),
};
const WEAPONS = new Map<string, NpcWeapons>([["viper", { fore: VIPER_BEAM }]]);

/** The options of a fight: hulls and the NPC weapons, collisions off. */
const ARMED: StepOptions = {
  ...OPTIONS,
  combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: HULLS, npcWeapons: WEAPONS },
};

/** The options with the collision stage on. */
const COLLIDING: StepOptions = {
  ...OPTIONS,
  combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: HULLS, collisions: true },
};

/** A half turn about +Y: the ship faces +Z. */
const FACING_PLUS_Z = quat(0, 0, 1, 0);

describe("stepSim with the escape pod", () => {
  it("should eject on tick E, ride to tick E+1379 and dock on tick E+1380 with the rescue's clock advance", () => {
    // Arrange
    const run = flyingRun();
    const ejectTick = run.player.tick;
    const clockAtEject = run.player.clockSeconds;
    const delta = rescueClockDelta(WORLD_SEED, ejectTick);
    // Ticks E to E+1379 each add DT; the rescue tick adds only the delta.
    let expectedClock = clockAtEject;
    for (let tick = 0; tick < RIDE_TICKS; tick += 1) expectedClock += DT;
    expectedClock += delta;

    // Act: tick E
    stepRun(run, [EJECT]);

    // Assert
    expect(run.player.mode).toBe("escapePod");
    expect(run.combat.shotTicks.fore).toBe(1);

    // Act: ticks E+1 to E+1379
    for (let k = 1; k < RIDE_TICKS; k += 1) {
      const events = stepRun(run);
      expect(run.player.mode, `tick E+${String(k)}`).toBe("escapePod");
      expect(ofKind(events, "docked"), `tick E+${String(k)}`).toEqual([]);
    }

    // Act: tick E+1380
    const rescue = stepRun(run);

    // Assert
    expect(run.player.tick).toBe(ejectTick + RIDE_TICKS + 1);
    expect(ofKind(rescue, "docked")).toEqual([
      { kind: "docked", via: "escapePod", clockDelta: delta },
    ]);
    expect(delta).toBeGreaterThanOrEqual(43200);
    expect(run.player.mode).toBe("docked");
    expect(run.combat.fwdShield).toBe(BASELINE_SHIELD_LEVEL);
    expect(run.combat.aftShield).toBe(BASELINE_SHIELD_LEVEL);
    expect(run.combat.energy).toBe(COBRA_MAX_ENERGY);
    expect(run.player.clockSeconds).toBe(expectedClock);
  });
});

describe("the eject command where no pod launches (D-09, DEATH-09)", () => {
  it.each([
    ["docked", dockedRun],
    ["launching", launchingRun],
    ["dead", deadRun],
    ["riding the pod", ridingRun],
  ])("should post nothing and change nothing while %s", (_name, build) => {
    // Arrange: the same state twice
    const asked = build();
    const control = build();

    // Act: one with the command, one without
    const events = stepRun(asked, [EJECT]);
    const expected = stepRun(control);

    // Assert
    expect(events).toEqual(expected);
    expectSameRun(asked, control);
  });

  it.each<[EscapePodStatus | undefined, "noPod" | "podDamaged"]>([
    ["none", "noPod"],
    [undefined, "noPod"],
    ["damaged", "podDamaged"],
  ])(
    "should refuse in flight with pod status %s, and differ from the same tick without the command by that one event",
    (status, reason) => {
      // Arrange
      const options: StepOptions =
        status === undefined ? BASE : { ...BASE, escapePod: status };
      const asked = flyingRun();
      const control = flyingRun();
      asked.combat.hold = [{ commodity: "food", amount: 1 }];
      control.combat.hold = [{ commodity: "food", amount: 1 }];

      // Act
      const events = stepRun(asked, [EJECT], { options });
      const expected = stepRun(control, [], { options });

      // Assert
      expect(events).toEqual([{ kind: "ejectRefused", reason }, ...expected]);
      expect(asked.player.mode).toBe("inFlight");
      expectSameRun(asked, control);
    },
  );

  it.each<[string, StepOverrides]>([
    ["a combat state", { combat: false }],
    ["a world", { world: false }],
    ["the dock geometry", { options: { escapePod: "working" } }],
  ])(
    "should post nothing and stay in flight on a step without %s",
    (_name, overrides) => {
      // Arrange
      const asked = flyingRun();
      const control = flyingRun();

      // Act
      const events = stepRun(asked, [EJECT], overrides);
      const expected = stepRun(control, [], overrides);

      // Assert
      expect(events).toEqual(expected);
      expect(asked.player.mode).toBe("inFlight");
      expectSameRun(asked, control);
    },
  );
});

describe("ejectEscapePod, in Oolite's order (DEATH-02, PlayerEntity.m:5806-5926)", () => {
  /** A ship in full flight, with everything the eject resets set to a value. */
  function busyRun(): Run {
    const run = flyingRun();
    const axis = normalizeVec(vec(1, 2, 3));
    run.player.orientation = axisAngle(axis.x, axis.y, axis.z, 0.7);
    run.player.speed = 200;
    run.player.pitchRate = 0.3;
    run.player.rollRate = -0.5;
    run.player.impulse = vec(1, 2, 3);
    run.player.drift = vec(4, 5, 6);
    run.player.torus = {
      engaged: true,
      factor: 8,
      massLocked: false,
      lastFactor: 8,
    };
    run.player.hyperspaceCountdown = 7.5;
    run.player.hyperspaceTarget = { id: "leesti", dist: 10, fuelCost: 20 };
    run.combat.hold = [
      { commodity: "food", amount: 1 },
      { commodity: "furs", amount: 1 },
    ];
    run.combat.standing.legalStatus = 60;
    run.combat.energy = 200;
    run.combat.shotTicks = { fore: 5, aft: 6, port: 7, starboard: 8 };
    run.combat.lastShotTicks = 5;
    run.combat.view = "aft";
    run.combat.identEngaged = true;
    run.combat.identTarget = 1234;
    return run;
  }

  it("should post one escapePodLaunched and no countdown cancel", () => {
    const run = busyRun();

    const events = ejectEscapePod(
      run.player,
      run.combat,
      run.world,
      OPTIONS,
      config,
    );

    expect(events).toEqual([
      { kind: "escapePodLaunched", holdCargoLost: true },
    ]);
    expect(run.player.mode).toBe("escapePod");
  });

  it("should leave the hull below by its height and behind by half its depth, along the ship's own axes", () => {
    // Arrange
    const run = busyRun();
    const before = run.player.position;
    const axes = axesOf(run.player);

    // Act
    ejectEscapePod(run.player, run.combat, run.world, OPTIONS, config);

    // Assert: the move, measured along the ship's axes before the eject
    const moved = sub(before, run.player.position);
    expect(dot(moved, axes.up)).toBeCloseTo(HULL_HEIGHT, 3);
    expect(dot(moved, axes.forward)).toBeCloseTo(HULL_HALF_DEPTH, 3);
    expect(dot(moved, axes.right)).toBeCloseTo(0, 6);
  });

  it("should stop the ship, switch the torus off and clear a running countdown", () => {
    const run = busyRun();

    ejectEscapePod(run.player, run.combat, run.world, OPTIONS, config);

    expect(run.player.speed).toBe(0);
    expect(run.player.pitchRate).toBe(0);
    expect(run.player.rollRate).toBe(0);
    expect(run.player.impulse).toEqual(vec(0, 0, 0));
    expect(run.player.torus.engaged).toBe(false);
    expect(run.player.torus.factor).toBe(1);
    expect(run.player.hyperspaceCountdown).toBe(0);
    expect(run.player.hyperspaceTarget).toBeNull();
  });

  it("should launch at 15 m/s up and 90 m/s back with no abandoned ship, replacing the ship's drift", () => {
    // Arrange: traffic off, so nothing is spawned (D-02); the abandoned ship's
    // share of the drift is `tests/sim/world/doppelganger.test.ts`'s.
    const run = busyRun();
    const axes = axesOf(run.player);

    // Act
    ejectEscapePod(run.player, run.combat, run.world, TRAFFIC_OFF, config);

    // Assert
    expect(dot(run.player.drift, axes.up)).toBeCloseTo(15, 9);
    expect(dot(run.player.drift, axes.forward)).toBeCloseTo(-90, 9);
    expect(dot(run.player.drift, axes.right)).toBeCloseTo(0, 9);
  });

  it("should empty the hold, clear the legal status, leave 25 energy, zero the four shot timers and look forward", () => {
    const run = busyRun();

    ejectEscapePod(run.player, run.combat, run.world, OPTIONS, config);

    expect(run.combat.hold).toEqual([]);
    expect(run.combat.standing.legalStatus).toBe(0);
    expect(run.combat.energy).toBe(25);
    expect(run.combat.shotTicks).toEqual({
      fore: 0,
      aft: 0,
      port: 0,
      starboard: 0,
    });
    expect(run.combat.view).toBe("fore");
  });

  it("should keep the clock of the last shot and the ident lock with its target", () => {
    const run = busyRun();

    ejectEscapePod(run.player, run.combat, run.world, OPTIONS, config);

    expect(run.combat.lastShotTicks).toBe(5);
    expect(run.combat.identEngaged).toBe(true);
    expect(run.combat.identTarget).toBe(1234);
  });
});

describe("the end of the eject tick E", () => {
  it("should have run one tick of the pod: timers 1, the tick's recharge, one drift step and one tick of the clocks", () => {
    // Arrange
    const run = flyingRun();
    run.combat.shotTicks = { fore: 7, aft: 7, port: 7, starboard: 7 };
    run.combat.lastShotTicks = 7;
    const start = run.player.position;
    const clock = run.player.clockSeconds;
    // The bank the eject leaves, then this tick's recharge by the shared rule.
    const model = structuredClone(run.combat);
    model.energy = 25;
    rechargeEnergyAndShields(model, DT);

    // Act
    const events = stepRun(run, [EJECT]);

    // Assert
    expect(events[0]).toEqual({
      kind: "escapePodLaunched",
      holdCargoLost: false,
    });
    expect(ofKind(events, "escapePodLaunched")).toHaveLength(1);
    expect(run.combat.shotTicks).toEqual({
      fore: 1,
      aft: 1,
      port: 1,
      starboard: 1,
    });
    expect(run.combat.energy).toBe(model.energy);
    expect(run.combat.energy).toBeGreaterThan(25);
    expect(run.combat.lastShotTicks).toBe(8);
    expect(run.player.clockSeconds).toBe(clock + DT);
    // Facing -Z with +Y up: down by the height, back (+Z) by half the depth,
    // then one step of the drift (15 up, 90 back).
    expect(run.player.position.x).toBeCloseTo(start.x, 6);
    expect(run.player.position.y).toBeCloseTo(
      start.y - HULL_HEIGHT + 15 * DT,
      3,
    );
    expect(run.player.position.z).toBeCloseTo(
      start.z + HULL_HALF_DEPTH + 90 * DT,
      3,
    );
  });

  it("should eject once for two eject commands in one tick", () => {
    // Arrange
    const twice = flyingRun();
    const once = flyingRun();

    // Act
    const events = stepRun(twice, [EJECT, EJECT]);
    const expected = stepRun(once, [EJECT]);

    // Assert
    expect(ofKind(events, "escapePodLaunched")).toHaveLength(1);
    expect(events).toEqual(expected);
    expectSameRun(twice, once);
  });
});

describe("the ride", () => {
  const COMMANDS: readonly Command[] = [
    { kind: "dockingComputer" },
    { kind: "toggleTorus" },
    { kind: "beginHyperspace" },
    { kind: "cancelHyperspace" },
    { kind: "setView", view: "aft" },
    { kind: "cycleCompass" },
    { kind: "targetStation" },
    { kind: "rotateCargo" },
    { kind: "launch" },
    { kind: "skipLaunch" },
    { kind: "ident" },
    { kind: "untarget" },
  ];
  const FULL_INTENT: ControlIntent = {
    pitch: 1,
    roll: -1,
    speed: 1,
    precision: true,
    torusToggle: true,
    fire: true,
    jettison: true,
  };

  it("should ignore every command and the whole control intent", () => {
    // Arrange
    const flown = ridingRun();
    const control = ridingRun();

    for (let tick = 0; tick < 30; tick += 1) {
      // Act
      const events = stepRun(flown, COMMANDS, { intent: FULL_INTENT });
      const expected = stepRun(control);

      // Assert
      expect(events).toEqual(expected);
      expectSameRun(flown, control);
    }
    expect(flown.player.mode).toBe("escapePod");
  });

  it("should ignore the other commands and the intent of the eject tick too", () => {
    // Arrange
    const flown = flyingRun();
    const control = flyingRun();

    // Act
    const events = stepRun(flown, [...COMMANDS, EJECT], {
      intent: FULL_INTENT,
    });
    const expected = stepRun(control, [EJECT]);

    // Assert
    expect(events).toEqual(expected);
    expectSameRun(flown, control);
  });

  it("should count the forward shot timer up from the eject and recharge the bank by the shared rule", () => {
    // Arrange
    const run = flyingRun();
    stepRun(run, [EJECT]);
    const model = structuredClone(run.combat);

    for (let k = 1; k <= 60; k += 1) {
      // The timer at the start of tick E+k is k.
      expect(run.combat.shotTicks.fore).toBe(k);

      // Act
      stepRun(run);
      rechargeEnergyAndShields(model, DT);

      // Assert
      expect(run.combat.energy).toBe(model.energy);
      expect(run.combat.fwdShield).toBe(model.fwdShield);
      expect(run.combat.aftShield).toBe(model.aftShield);
    }
    expect(run.combat.energy).toBeGreaterThan(25);
  });

  it("should coast along the launch impulse, with the pose and the drift otherwise unchanged", () => {
    // Arrange
    const run = ridingRun();
    const start = run.player.position;
    const drift = run.player.drift;
    const orientation = run.player.orientation;

    // Act
    for (let tick = 0; tick < 120; tick += 1) stepRun(run);

    // Assert: one second of the drift
    const moved = sub(run.player.position, start);
    expect(moved.x).toBeCloseTo(drift.x, 5);
    expect(moved.y).toBeCloseTo(drift.y, 5);
    expect(moved.z).toBeCloseTo(drift.z, 5);
    expect(run.player.drift).toEqual(drift);
    expect(run.player.orientation).toEqual(orientation);
    expect(run.player.speed).toBe(0);
  });

  it("should not heat the cabin near the sun, where a ship in flight heats", () => {
    // Arrange: both 1.1 sun radii out
    const pod = flyingRun();
    const ship = flyingRun();
    pod.player.position = nearSun(1.1);
    ship.player.position = nearSun(1.1);
    const cabin = pod.combat.cabinTemp;

    // Act
    stepRun(pod, [EJECT]);
    stepRun(ship);
    for (let tick = 0; tick < 60; tick += 1) {
      stepRun(pod);
      stepRun(ship);
    }

    // Assert
    expect(pod.combat.cabinTemp).toBe(cabin);
    expect(ship.combat.cabinTemp).toBeGreaterThan(cabin);
    expect(pod.player.mode).toBe("escapePod");
  });

  it.each([
    [1379, "escapePod"],
    [1380, "docked"],
  ] as const)(
    "should, with the forward shot timer at %i at the start of a tick, end the tick %s",
    (timer, mode) => {
      // Arrange
      const run = ridingRun();
      run.combat.shotTicks.fore = timer;

      // Act
      const events = stepRun(run);

      // Assert
      expect(run.player.mode).toBe(mode);
      expect(ofKind(events, "docked")).toHaveLength(mode === "docked" ? 1 : 0);
    },
  );

  it("should key the rescue's clock advance on the eject tick, not on the rescue tick", () => {
    // Arrange: one tick before the rescue, by the timer
    const run = ridingRun();
    run.combat.shotTicks.fore = 1380;
    const rescueTick = run.player.tick;

    // Act
    const events = stepRun(run);

    // Assert: E = the rescue tick - the timer
    expect(ofKind(events, "docked")).toEqual([
      {
        kind: "docked",
        via: "escapePod",
        clockDelta: rescueClockDelta(WORLD_SEED, rescueTick - 1380),
      },
    ]);
  });
});

describe("the pod's immunity (D-05: Oolite's pod cannot collide)", () => {
  /** A Viper 1,500 m ahead of the pose, nose back at it, and its beam's shot. */
  function shotAt(run: Run) {
    const viper = spawnShip(run.world, {
      specKey: "viper",
      position: add(run.player.position, vec(0, 0, -1500)),
      orientation: FACING_PLUS_Z,
      radius: 30,
    });
    const ray = npcLaserRay(viper, VIPER_BEAM);
    if (ray === null || VIPER_BEAM.laser === NO_LASER) {
      throw new Error("the Viper's beam has no ray");
    }
    return { shooter: viper.id, ray, laser: VIPER_BEAM.laser };
  }

  function resolve(run: Run, shot: ReturnType<typeof shotAt>): SimEvent[] {
    return resolveShots(
      run.world,
      true,
      run.player,
      run.combat,
      [shot],
      ARMED,
      DT,
      layout,
    );
  }

  it("should let a laser ray through the pod hit nothing, where it hits a ship in flight", () => {
    // Arrange
    const pod = ridingRun();
    const ship = flyingRun();
    const podBank = structuredClone(pod.combat);

    // Act
    const atPod = resolve(pod, shotAt(pod));
    const atShip = resolve(ship, shotAt(ship));

    // Assert
    expect(ofKind(atShip, "shipHit").map((hit) => hit.target)).toEqual([
      PLAYER_ID,
    ]);
    expect(ofKind(atPod, "laserFired")).toHaveLength(1);
    expect(ofKind(atPod, "shipHit")).toEqual([]);
    expect(pod.combat).toEqual(podBank);
  });

  it("should not collide with a ship in the pod's way, where a ship in flight collides", () => {
    // Arrange: a Krait 60 m ahead of each on its line of motion
    const pod = ridingRun();
    const ship = flyingRun();
    ship.player.speed = 100;
    const podDrift = pod.player.drift;
    const inPodsWay = spawnShip(pod.world, {
      specKey: "krait",
      position: add(pod.player.position, scale(normalizeVec(podDrift), 60)),
      radius: HULLS.get("krait")?.collisionRadius ?? 30,
    });
    const kraitStart = inPodsWay.position;
    const kraitEnergy = inPodsWay.energy;
    spawnShip(ship.world, {
      specKey: "krait",
      position: add(ship.player.position, vec(0, 0, -60)),
      radius: HULLS.get("krait")?.collisionRadius ?? 30,
    });

    // Act
    const podHits: SimEvent[] = [];
    const shipHits: SimEvent[] = [];
    for (let tick = 0; tick < 120; tick += 1) {
      podHits.push(
        ...ofKind(stepRun(pod, [], { options: COLLIDING }), "shipHit"),
      );
      shipHits.push(
        ...ofKind(stepRun(ship, [], { options: COLLIDING }), "shipHit"),
      );
    }

    // Assert
    expect(shipHits.length).toBeGreaterThan(0);
    expect(podHits).toEqual([]);
    expect(pod.player.drift).toEqual(podDrift);
    expect(inPodsWay.position).toEqual(kraitStart);
    expect(inPodsWay.energy).toBe(kraitEnergy);
  });

  it("should survive, in the pod, the tick on which another ship's lethal shot resolves, and the whole ride under its fire", () => {
    // Arrange: find the tick of the shooter's first hit in a probe run
    const probe = shooterRun();
    let ticksToHit = 0;
    while (!hitsPlayer(stepRun(probe, [], { options: ARMED }))) {
      ticksToHit += 1;
      if (ticksToHit > 600) throw new Error("the shooter never hit");
    }
    // Two more runs brought to the start of that tick with 3 energy left.
    const dies = shooterRun();
    const ejects = shooterRun();
    for (const run of [dies, ejects]) {
      for (let tick = 0; tick < ticksToHit; tick += 1) {
        stepRun(run, [], { options: ARMED });
      }
      run.combat.fwdShield = 0;
      run.combat.aftShield = 0;
      run.combat.energy = 3;
    }

    // The bank the eject leaves, then this tick's recharge by the shared rule.
    const model = structuredClone(ejects.combat);
    model.energy = 25;
    rechargeEnergyAndShields(model, DT);

    // Act: the same tick without and with the eject
    const death = stepRun(dies, [], { options: ARMED });
    const escape = stepRun(ejects, [EJECT], { options: ARMED });

    // Assert: the shot kills the ship, and finds no player once the pod left
    expect(ofKind(death, "playerDestroyed")).toHaveLength(1);
    expect(dies.player.mode).toBe("dead");
    expect(ofKind(escape, "playerDestroyed")).toEqual([]);
    expect(hitsPlayer(escape)).toBe(false);
    expect(ejects.player.mode).toBe("escapePod");
    expect(ejects.combat.energy).toBe(model.energy);
    expect(ejects.combat.fwdShield).toBe(model.fwdShield);

    // Act: the ride under fire, to the rescue
    let shots = 0;
    for (let k = 1; k <= RIDE_TICKS; k += 1) {
      const events = stepRun(ejects, [], { options: ARMED });
      shots += ofKind(events, "laserFired").length;
      expect(ofKind(events, "playerDestroyed"), `tick E+${String(k)}`).toEqual(
        [],
      );
      expect(hitsPlayer(events), `tick E+${String(k)}`).toBe(false);
    }

    // Assert
    expect(ejects.player.mode).toBe("docked");
    expect(shots).toBeGreaterThan(0);
  });
});

describe("the ident lock in the pod (Oolite runs doBookkeeping:, never updateTargeting)", () => {
  it("should keep a lock on a ship that stays within scanner range for the whole ride, and clear it at the rescue", () => {
    // Arrange
    const run = flyingRun();
    const ship = spawnShip(run.world, {
      specKey: "krait",
      position: add(run.player.position, vec(5000, 0, 0)),
      radius: 30,
    });
    lock(run, ship);

    // Act: ticks E to E+1379
    const lost: SimEvent[] = [];
    lost.push(...ofKind(stepRun(run, [EJECT]), "identLost"));
    for (let k = 1; k < RIDE_TICKS; k += 1) {
      lost.push(...ofKind(stepRun(run), "identLost"));
    }

    // Assert
    expect(run.player.mode).toBe("escapePod");
    expect(run.combat.identEngaged).toBe(true);
    expect(run.combat.identTarget).toBe(ship.id);

    // Act: tick E+1380
    lost.push(...ofKind(stepRun(run), "identLost"));

    // Assert
    expect(run.player.mode).toBe("docked");
    expect(run.combat.identEngaged).toBe(false);
    expect(run.combat.identTarget).toBe(NO_ENTITY);
    expect(lost).toEqual([]);
  });

  it("should report a lock lost when the pod's own drift carries a ship at rest out of scanner range", () => {
    // Arrange: a ship behind the pod, 2.5 pod steps inside scanner range
    const run = ridingRun();
    const drift = run.player.drift;
    const podStep = scale(drift, DT);
    const ship = spawnShip(run.world, {
      specKey: "krait",
      position: sub(
        run.player.position,
        scale(normalizeVec(drift), SCANNER_MAX_RANGE - 2.5 * length(podStep)),
      ),
      radius: 30,
    });
    lock(run, ship);
    // The crossing tick, from the drift: the first whose end-of-tick pod
    // position lies beyond scanner range of the ship.
    let crossing = 0;
    let pod = run.player.position;
    do {
      crossing += 1;
      pod = add(pod, podStep);
    } while (length(sub(pod, ship.position)) <= SCANNER_MAX_RANGE);
    expect(crossing).toBeGreaterThan(1);

    // Act and assert: held, with no report, before the crossing tick
    for (let tick = 1; tick < crossing; tick += 1) {
      expect(ofKind(stepRun(run), "identLost"), `tick ${String(tick)}`).toEqual(
        [],
      );
      expect(run.combat.identTarget, `tick ${String(tick)}`).toBe(ship.id);
    }

    // Act: the crossing tick
    const events = stepRun(run);

    // Assert
    expect(ofKind(events, "identLost")).toHaveLength(1);
    expect(run.combat.identTarget).toBe(NO_ENTITY);
    expect(run.combat.identEngaged).toBe(true);
  });

  it("should report a lock lost when the ship's own velocity carries it out of scanner range", () => {
    // Arrange: a ship ahead of the pod, receding at three times its speed
    const run = ridingRun();
    const direction = normalizeVec(run.player.drift);
    const podSpeed = length(run.player.drift);
    const ship = spawnShip(run.world, {
      specKey: "krait",
      position: add(
        run.player.position,
        scale(direction, SCANNER_MAX_RANGE - 2.5 * 2 * podSpeed * DT),
      ),
      radius: 30,
    });
    ship.velocity = scale(direction, 3 * podSpeed);
    lock(run, ship);

    // Act
    const crossing = rideToCrossing(run, ship);

    // Assert
    expect(crossing.ticks).toBeGreaterThan(1);
    expect(crossing.heldBefore).toBe(true);
    expect(crossing.lostBefore).toBe(0);
    expect(crossing.lostOnCrossing).toBe(1);
    expect(run.combat.identTarget).toBe(NO_ENTITY);
    // The ship's own move made the crossing, not the pod's.
    expect(crossing.shipBeforeToPodAfter).toBeLessThanOrEqual(
      SCANNER_MAX_RANGE,
    );
  });

  it("should drop the lock without a report when the ship flies out of scanner range under its own thrust", () => {
    // Arrange: a steered ship ahead of the pod, flying straight away from it
    const run = ridingRun();
    const direction = normalizeVec(run.player.drift);
    const podSpeed = length(run.player.drift);
    const speed = statsFor(NPC_FLIGHT, "krait").maxFlightSpeed;
    expect(speed).toBeGreaterThan(podSpeed);
    const orientation = quatFromUnitVectors(vec(0, 0, -1), direction);
    const ship = spawnShip(run.world, {
      specKey: "krait",
      position: add(
        run.player.position,
        scale(direction, SCANNER_MAX_RANGE - 2.5 * (speed - podSpeed) * DT),
      ),
      orientation,
      radius: 30,
      speed,
      steered: true,
    });
    expect(length(ship.velocity)).toBe(0);
    lock(run, ship);

    // Act
    const crossing = rideToCrossing(run, ship);

    // Assert
    expect(crossing.ticks).toBeGreaterThan(1);
    expect(crossing.heldBefore).toBe(true);
    expect(crossing.lostBefore).toBe(0);
    expect(crossing.lostOnCrossing).toBe(0);
    expect(run.combat.identTarget).toBe(NO_ENTITY);
    expect(run.combat.identEngaged).toBe(true);
    // The ship's own move made the crossing, not the pod's.
    expect(crossing.shipBeforeToPodAfter).toBeLessThanOrEqual(
      SCANNER_MAX_RANGE,
    );
    expect(length(ship.velocity)).toBe(0);
  });

  it("should drop the lock on a destroyed ship without a report, where a ship in flight reports it", () => {
    // Arrange
    const pod = ridingRun();
    const flight = flyingRun();
    const lostBy = (run: Run): SimEvent[] => {
      const ship = spawnShip(run.world, {
        specKey: "krait",
        position: add(run.player.position, vec(5000, 0, 0)),
        radius: 30,
      });
      lock(run, ship);
      // Held for a tick, so the kill is what drops it.
      expect(ofKind(stepRun(run), "identLost")).toEqual([]);
      expect(run.combat.identTarget).toBe(ship.id);
      killShip(run.world, ship.id, NO_ENTITY, []);

      // Act
      return ofKind(stepRun(run), "identLost");
    };

    // Act
    const inPod = lostBy(pod);
    const inFlight = lostBy(flight);

    // Assert
    expect(inFlight).toHaveLength(1);
    expect(flight.combat.identTarget).toBe(NO_ENTITY);
    expect(inPod).toEqual([]);
    expect(pod.combat.identTarget).toBe(NO_ENTITY);
    expect(pod.combat.identEngaged).toBe(true);
  });

  it("should acquire no target in the pod, where a ship in flight locks what is in its sights", () => {
    // Arrange: ident engaged, no lock, a ship 1,000 m along the nose
    const pod = ridingRun();
    const flight = flyingRun();
    for (const run of [pod, flight]) {
      spawnShip(run.world, {
        specKey: "krait",
        position: add(
          run.player.position,
          rotate(run.player.orientation, vec(0, 0, -1000)),
        ),
        radius: 30,
      });
      run.combat.identEngaged = true;
      run.combat.identTarget = NO_ENTITY;
    }

    // Act
    const inPod: SimEvent[] = [];
    const inFlight: SimEvent[] = [];
    for (let tick = 0; tick < 10; tick += 1) {
      inPod.push(...ofKind(stepRun(pod), "identLocked"));
      inFlight.push(...ofKind(stepRun(flight), "identLocked"));
    }

    // Assert
    expect(inFlight).toHaveLength(1);
    expect(inPod).toEqual([]);
    expect(pod.combat.identTarget).toBe(NO_ENTITY);
  });
});

describe("the order of the eject and the rescue in the tick", () => {
  it("should eject from the sanitised pose on a tick that starts with a poisoned one", () => {
    // Arrange: one run poisoned, one repaired by hand from the same poison
    const poisoned = flyingRun();
    const repaired = flyingRun();
    for (const run of [poisoned, repaired]) {
      run.player.position = vec(Number.NaN, 0, 0);
      run.player.orientation = quat(0, 0, 0, 0);
    }
    expect(sanitizeFlightState(repaired.player, layout, config)).toBe(true);
    const sanePosition = repaired.player.position;
    const axes = axesOf(repaired.player);

    // Act
    stepRun(poisoned, [EJECT]);
    stepRun(repaired, [EJECT]);

    // Assert
    expect(poisoned.player.mode).toBe("escapePod");
    expectSameRun(poisoned, repaired);
    // One tick of the pod from the sane pose: the offsets, then 1/120 s of
    // the launch impulse.
    const moved = sub(sanePosition, poisoned.player.position);
    expect(dot(moved, axes.up)).toBeCloseTo(HULL_HEIGHT - 15 * DT, 3);
    expect(dot(moved, axes.forward)).toBeCloseTo(HULL_HALF_DEPTH + 90 * DT, 3);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 0, -DT])(
    "should throw on an eject with dt %d before anything changed",
    (dt) => {
      // Arrange
      const run = flyingRun();
      run.combat.hold = [{ commodity: "food", amount: 1 }];
      run.combat.standing.legalStatus = 40;
      const before = snapshot(run);

      // Act and assert
      // The pod block's check names stepSim: it runs before stepFlight.
      expect(() => stepRun(run, [EJECT], { dt })).toThrow(
        /stepSim requires a positive finite dt/,
      );
      expect(run.player.mode).toBe("inFlight");
      expect(run.combat.hold).toEqual([{ commodity: "food", amount: 1 }]);
      expect(snapshot(run)).toEqual(before);
    },
  );

  it("should throw on the rescue tick with a bad dt before the legal status is cleared", () => {
    // Arrange: the start of tick E+1380, with a legal status picked up during
    // the ride (a missile fired before the eject, `PlayerEntity.m:2681`)
    const run = ridingRun();
    run.combat.shotTicks.fore = 1380;
    run.combat.standing.legalStatus = 40;
    const before = snapshot(run);

    // Act and assert
    expect(() => stepRun(run, [], { dt: Number.NaN })).toThrow(
      /positive finite dt/,
    );
    expect(run.player.mode).toBe("escapePod");
    expect(run.combat.standing.legalStatus).toBe(40);
    expect(snapshot(run)).toEqual(before);
  });

  it("should clear, at the rescue, a legal status picked up during the ride", () => {
    // Arrange
    const run = ridingRun();
    run.combat.shotTicks.fore = 1380;
    run.combat.standing.legalStatus = 40;

    // Act
    stepRun(run);

    // Assert
    expect(run.player.mode).toBe("docked");
    expect(run.combat.standing.legalStatus).toBe(0);
  });
});

describe("FlightState.doppelgangerId at the world boundaries", () => {
  /** A ship of the world for a forged id to name. */
  function forgedId(run: Run): number {
    return spawnShip(run.world, {
      specKey: "krait",
      position: add(run.player.position, vec(0, 5000, 0)),
      radius: 30,
    }).id;
  }

  /** The step of a countdown's last tick with `fuel` in the tank. */
  function jumpOptions(fuel: number): StepOptions {
    return {
      ...OPTIONS,
      hyperspace: { fuel, origin: { id: "lave", x: 0, y: 0 } },
    };
  }

  /** A ship in flight on the last tick of a countdown, the id forged. */
  function jumpingRun(): Run {
    const run = flyingRun();
    run.player.doppelgangerId = forgedId(run);
    run.player.hyperspaceCountdown = 1;
    run.player.hyperspaceTarget = { id: "leesti", dist: 10, fuelCost: 20 };
    return run;
  }

  it("should hold no id after the rescue docked the pod", () => {
    // Arrange: the ride of an eject that left an abandoned ship
    const run = flyingRun();
    stepRun(run, [EJECT]);
    expect(run.player.doppelgangerId).not.toBe(NO_ENTITY);

    // Act: ticks E+1 to E+1380
    for (let k = 1; k <= RIDE_TICKS; k += 1) stepRun(run);

    // Assert
    expect(run.player.mode).toBe("docked");
    expect(run.player.doppelgangerId).toBe(NO_ENTITY);
  });

  // The pod reaches neither the jump nor the death (it leaves only through the
  // rescue's docking, and `killPlayer` returns outside flight), so both clears
  // are defensive and their cases forge an id on a ship in flight.
  it("should clear a forged id on the tick of a jump, and keep it on a refused one", () => {
    // Arrange: the same last tick of a countdown, with and without the fuel
    const jumps = jumpingRun();
    const refused = jumpingRun();
    const kept = refused.player.doppelgangerId;

    // Act
    const jumped = stepRun(jumps, [], { options: jumpOptions(70) });
    const stayed = stepRun(refused, [], { options: jumpOptions(0) });

    // Assert
    expect(ofKind(jumped, "hyperspaceJumped")).toHaveLength(1);
    expect(jumps.player.doppelgangerId).toBe(NO_ENTITY);
    expect(ofKind(stayed, "hyperspaceJumped")).toEqual([]);
    expect(refused.player.doppelgangerId).toBe(kept);
  });

  it("should clear a forged id at the player's death, and keep it where nobody dies", () => {
    // Arrange: `killPlayer` acts in flight only
    const dies = flyingRun();
    const docked = dockedRun();
    dies.player.doppelgangerId = forgedId(dies);
    docked.player.doppelgangerId = forgedId(docked);
    const kept = docked.player.doppelgangerId;

    // Act
    killPlayer(dies.player, dies.combat, { damage: "laser" }, []);
    killPlayer(docked.player, docked.combat, { damage: "laser" }, []);

    // Assert
    expect(dies.player.mode).toBe("dead");
    expect(dies.player.doppelgangerId).toBe(NO_ENTITY);
    expect(docked.player.mode).toBe("docked");
    expect(docked.player.doppelgangerId).toBe(kept);
  });
});

// Helpers

interface Run {
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
}

interface StepOverrides {
  readonly options?: StepOptions;
  readonly intent?: ControlIntent;
  readonly dt?: number;
  /** false: step without the combat state. */
  readonly combat?: false;
  /** false: step without the world. */
  readonly world?: false;
}

/** One `stepSim` tick of `run` with `commands`. */
function stepRun(
  run: Run,
  commands: readonly Command[] = [],
  overrides: StepOverrides = {},
): SimEvent[] {
  return stepSim(
    run.player,
    overrides.world === false ? undefined : run.world,
    layout,
    config,
    overrides.intent ?? ZERO_INTENT,
    commands,
    overrides.dt ?? DT,
    overrides.options ?? OPTIONS,
    overrides.combat === false ? undefined : run.combat,
  );
}

/** A new game: docked at the main station, in an empty world. */
function dockedRun(): Run {
  return {
    player: initFlightState(layout),
    combat: createPlayerCombatState(),
    world: createWorld(WORLD_SEED),
  };
}

/** One tick into the launch. */
function launchingRun(): Run {
  const run = dockedRun();
  stepRun(run, [{ kind: "launch" }]);
  return run;
}

/**
 * A player in flight far from everything, in an empty world: launched, the
 * launch skipped, parked at `FAR` facing -Z and flown for `FLIGHT_TICKS` ticks.
 */
function flyingRun(): Run {
  const run = launchingRun();
  stepRun(run, [{ kind: "skipLaunch" }]);
  run.player.position = FAR;
  run.player.orientation = identity();
  run.player.speed = 0;
  for (let tick = 0; tick < FLIGHT_TICKS; tick += 1) stepRun(run);
  return run;
}

/** A destroyed ship. */
function deadRun(): Run {
  const run = flyingRun();
  run.player.mode = "dead";
  return run;
}

/** The pod three ticks after the eject (ticks E, E+1 and E+2 done). */
function ridingRun(): Run {
  const run = flyingRun();
  stepRun(run, [EJECT]);
  stepRun(run);
  stepRun(run);
  return run;
}

/** A ship in flight with a firing Viper 1,500 m ahead, by the test hook. */
function shooterRun(): Run {
  const run = flyingRun();
  const viper = (
    JSON.parse(
      readFileSync(
        new URL("../../src/content/generated/ships-npc.json", import.meta.url),
        "utf8",
      ),
    ) as Parameters<typeof spawnTestShooter>[2][]
  ).find((record) => record.key === "viper");
  if (viper === undefined) throw new Error("no viper record");
  const spawned = spawnTestShooter(
    run.world,
    run.player,
    {
      key: viper.key,
      roles: viper.roles,
      scanClass: viper.scanClass,
      radius: viper.radius,
      maxEnergy: viper.maxEnergy,
      energyRechargeRate: viper.energyRechargeRate,
    },
    run.player.tick,
  );
  if (!spawned) throw new Error("the shooter was refused");
  return run;
}

function hitsPlayer(events: readonly SimEvent[]): boolean {
  return ofKind(events, "shipHit").some((hit) => hit.target === PLAYER_ID);
}

/** Engage ident with a lock on `ship`. */
function lock(run: Run, ship: Entity): void {
  run.combat.identEngaged = true;
  run.combat.identTarget = ship.id;
}

interface Crossing {
  /** The tick, counted from 1, whose end found the ship beyond scanner range. */
  readonly ticks: number;
  /** Whether every earlier tick ended with the lock still on the ship. */
  readonly heldBefore: boolean;
  /** `identLost` events before the crossing tick. */
  readonly lostBefore: number;
  /** `identLost` events on the crossing tick. */
  readonly lostOnCrossing: number;
  /** From the ship's position before the crossing tick to the pod's after it. */
  readonly shipBeforeToPodAfter: number;
}

/**
 * Step `run` until the end of the first tick that leaves `ship` beyond scanner
 * range of the player, read from the positions after every tick.
 */
function rideToCrossing(run: Run, ship: Entity): Crossing {
  let heldBefore = true;
  let lostBefore = 0;
  for (let ticks = 1; ticks <= 60; ticks += 1) {
    const shipBefore = ship.position;
    const lost = ofKind(stepRun(run), "identLost").length;
    if (length(sub(ship.position, run.player.position)) > SCANNER_MAX_RANGE) {
      return {
        ticks,
        heldBefore,
        lostBefore,
        lostOnCrossing: lost,
        shipBeforeToPodAfter: length(sub(shipBefore, run.player.position)),
      };
    }
    heldBefore &&= run.combat.identTarget === ship.id;
    lostBefore += lost;
  }
  throw new Error("the ship never left scanner range");
}

/** The ship's own axes in world space. */
function axesOf(player: FlightState): {
  up: Vec3;
  forward: Vec3;
  right: Vec3;
} {
  const up = rotate(player.orientation, vec(0, 1, 0));
  const forward = rotate(player.orientation, vec(0, 0, -1));
  return { up, forward, right: cross(forward, up) };
}

/** The point `radii` sun radii from the sun's centre. */
function nearSun(radii: number): Vec3 {
  const { position, radius } = layout.sun;
  return add(position, vec(0, 0, -radii * radius));
}

/** Everything a tick may change: deep copies of the two states and the hash. */
function snapshot(run: Run): unknown {
  return {
    player: structuredClone(run.player),
    combat: structuredClone(run.combat),
    hash: hashWorld(run.player, run.world, run.combat),
  };
}

/** Two runs in the same state: the flight state, the combat state, the world. */
function expectSameRun(actual: Run, expected: Run): void {
  expect(actual.player).toEqual(expected.player);
  expect(actual.combat).toEqual(expected.combat);
  expect(hashWorld(actual.player, actual.world, actual.combat)).toBe(
    hashWorld(expected.player, expected.world, expected.combat),
  );
}

function ofKind<K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );
}
