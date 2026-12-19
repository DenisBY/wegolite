// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The abandoned ship of the escape sequence through `stepSim` (Phase 31,
 * DEATH-02, D-01, D-02).
 *
 * Oolite's `launchEscapeCapsule` leaves a doppelganger of the player's ship
 * where the ship stood: the proxy of the player's hull, `CLASS_NEUTRAL`, with
 * no AI, the player as its owner, the velocity "forward times the clamped
 * speed", speed 0 and thrust 0, so it drifts on unbraked
 * (`PlayerEntity.m:5785-5804`, `:5833-5843`). At the end of the sequence it
 * explodes (`[doppelganger becomeExplosion]`, `:2717`), when it still exists.
 *
 * Tick counting, as in `tests/sim/escape-pod.test.ts`: E is the eject tick,
 * the `stepSim` tick that runs the command, and at the start of tick E+k the
 * forward shot timer is k. The abandoned ship is spawned on tick E, does not
 * move on it (Oolite's frame takes its entity list before the player's
 * update, `Universe.m:6432-6440`), moves on every later tick, explodes on tick
 * E+1200 and the rescue follows on tick E+1380 (CONTEXT D-01).
 *
 * Expected values come from the Oolite lines the cases cite, never from a run.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  axisAngle,
  dot,
  identity,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import {
  doppelgangerAlive,
  explodeDoppelganger,
  liveDoppelgangerId,
  spawnDoppelganger,
} from "../../../src/sim/world/doppelganger.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAX_ENTITIES,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import { killShip } from "../../../src/sim/world/kill.js";
import {
  hashWorld,
  serializeWorldSection,
} from "../../../src/sim/world/serialize.js";
import { createEntityStore } from "../../../src/sim/world/store.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const fixture = laveFixture();
const { config, layout } = fixture;

/** Far from the station, the planet and the sun. */
const FAR = vec(1e7, 0, 0);
const WORLD_SEED = 0x31040001;
/** Flight ticks before the eject, so E is no special tick. */
const FLIGHT_TICKS = 5;
/** The abandoned ship explodes on tick E+1200 (Oolite's 10.0 s). */
const EXPLOSION_TICK = 1200;
/** The rescue docks the pod on tick E+1380 (the 1.5 s tail, D-01). */
const RESCUE_TICK = 1380;

const EJECT: Command = { kind: "ejectEscapePod" };

/**
 * Traffic on: the flight table holds the `cobra3-player` row (D-02), and the
 * debris content is loaded, so a kill that released debris would show it.
 */
const OPTIONS: StepOptions = {
  dock: laveDockGeometry(),
  npcFlight: realNpcFlightTable(),
  combat: { mounts: DEFAULT_LASER_MOUNTS, debris: debrisFixture() },
  escapePod: "working",
};

/** Traffic off: no NPC catalogue, so no `cobra3-player` row (D-02). */
const TRAFFIC_OFF: StepOptions = {
  dock: laveDockGeometry(),
  combat: { mounts: DEFAULT_LASER_MOUNTS },
  escapePod: "working",
};

/** A catalogue that lacks the player's hull: the row is the sign, not the table. */
const NO_PLAYER_ROW: StepOptions = {
  ...OPTIONS,
  npcFlight: realNpcFlightTable().filter(
    (row) => row.specKey !== "cobra3-player",
  ),
};

/** An attitude with no axis aligned to the world's. */
const TILTED = tilted();

describe("the abandoned ship at the eject (DEATH-02, PlayerEntity.m:5785-5843)", () => {
  it("should stand at the ship's pre-eject pose at the end of tick E, as a neutral Cobra with no AI that the player owns", () => {
    // Arrange
    const run = flyingRun({ orientation: TILTED, speed: 200 });
    const position = run.player.position;

    // Act: tick E
    stepRun(run, [EJECT]);

    // Assert
    const ships = liveShips(run.world);
    expect(ships).toHaveLength(1);
    const abandoned = only(ships);
    expect(abandoned.specKey).toBe("cobra3-player");
    expect(abandoned.ownerId).toBe(PLAYER_ID);
    expect(abandoned.ai).toBeNull();
    expect(abandoned.scanClass).toBe("CLASS_NEUTRAL");
    // It has not moved on its spawn tick (`Universe.m:6432-6440`).
    expect(abandoned.position).toEqual(position);
    expect(abandoned.orientation).toEqual(TILTED);
    expect(run.player.doppelgangerId).toBe(abandoned.id);
  });

  it("should carry no cargo and the cabin's temperature", () => {
    // Arrange: `setTemperature:[self temperature]` (`PlayerEntity.m:5799`); no
    // `setCargoFlag:` call fills its hold (`ShipEntity.m:7323-7345`)
    const run = flyingRun({ speed: 200 });
    run.combat.cabinTemp = 137;

    // Act: the forged spawn alone, so no world step cools the hull first
    const id = spawnDoppelganger(
      run.world,
      run.player,
      vec(0, 0, -200),
      run.combat.cabinTemp,
      run.player.tick + 1,
    );

    // Assert
    const abandoned = run.world.store.get(id);
    expect(abandoned?.cargo).toBe(0);
    expect(abandoned?.temperature).toBe(137);
  });

  it("should keep the cabin's temperature through its spawn tick and cool from the next", () => {
    // Arrange: far from the sun a hull at 137 degrees cools on every update.
    // Oolite's frame copies its entity list before the player's update adds
    // the doppelganger (`Universe.m:6432-6440`), so its first update, the
    // temperature step with it (`ShipEntity.m:2230-2272`), is on tick E+1
    const run = flyingRun({ speed: 200 });
    run.combat.cabinTemp = 137;

    // Act: tick E, then tick E+1
    stepRun(run, [EJECT]);
    const atEndOfE = only(liveShips(run.world)).temperature;
    stepRun(run);
    const atEndOfE1 = only(liveShips(run.world)).temperature;

    // Assert
    expect(atEndOfE).toBe(137);
    expect(atEndOfE1).toBeLessThan(137);
  });

  it("should drift forward at the ship's speed with its own speed 0", () => {
    // Arrange
    const run = flyingRun({ orientation: TILTED, speed: 200 });
    const forward = forwardOf(TILTED);

    // Act
    stepRun(run, [EJECT]);

    // Assert: `setVelocity: v_forward x flightSpeed`, `setSpeed: 0.0`
    const abandoned = only(liveShips(run.world));
    expectVecCloseTo(abandoned.velocity, scale(forward, 200));
    expect(abandoned.speed).toBe(0);
  });

  it("should give the pod the abandoned ship's velocity plus 15 m/s up and minus 90 m/s forward", () => {
    // Arrange
    const run = flyingRun({ orientation: TILTED, speed: 200 });
    const up = rotate(TILTED, vec(0, 1, 0));
    const forward = forwardOf(TILTED);

    // Act
    stepRun(run, [EJECT]);

    // Assert: `[doppelganger velocity] + 15 v_up - 90 v_forward` (`:5877-5880`)
    expect(dot(run.player.drift, up)).toBeCloseTo(15, 9);
    expect(dot(run.player.drift, forward)).toBeCloseTo(200 - 90, 9);
  });

  it("should drift at the ship's maximum speed when the torus drive carried the ship faster", () => {
    // Arrange: `flightSpeed = fmin(flightSpeed, maxFlightSpeed)` (`:5833`)
    const run = flyingRun({ orientation: TILTED, speed: 400 });
    run.player.torus = {
      engaged: true,
      factor: 2,
      massLocked: false,
      lastFactor: 2,
    };
    expect(config.maxSpeed).toBe(350);

    // Act
    stepRun(run, [EJECT]);

    // Assert
    const abandoned = only(liveShips(run.world));
    expectVecCloseTo(abandoned.velocity, scale(forwardOf(TILTED), 350));
  });
});

describe("the abandoned ship during the ride (thrust 0, PlayerEntity.m:5842)", () => {
  it("should stand 600 ticks of its velocity from the pre-eject position at the end of tick E+600, unbraked", () => {
    // Arrange
    const run = flyingRun({ orientation: TILTED, speed: 200 });
    const start = run.player.position;
    const velocity = scale(forwardOf(TILTED), 200);

    // Act: ticks E to E+600
    stepRun(run, [EJECT]);
    for (let k = 1; k <= 600; k += 1) stepRun(run);

    // Assert: unmoved on tick E, then DT x its velocity on each of 600 ticks
    const abandoned = only(liveShips(run.world));
    expectVecCloseTo(abandoned.velocity, velocity);
    // 1e7 m carries an ulp of about 2e-9 m, so 600 additions round.
    expectVecCloseTo(
      sub(abandoned.position, start),
      scale(velocity, 600 * DT),
      5,
    );
  });
});

describe("the abandoned ship's explosion (D-01, PlayerEntity.m:2678-2717)", () => {
  it("should still drift at the end of tick E+1199 and explode on tick E+1200, once, with nobody credited and nothing left behind", () => {
    // Arrange
    const run = flyingRun({ orientation: TILTED, speed: 200 });
    stepRun(run, [EJECT]);
    const id = run.player.doppelgangerId;

    // Act: ticks E+1 to E+1199
    for (let k = 1; k < EXPLOSION_TICK; k += 1) {
      const events = stepRun(run);
      expect(ofKind(events, "shipDestroyed"), `tick E+${String(k)}`).toEqual(
        [],
      );
    }

    // Assert: the end of tick E+1199
    expect(run.world.store.get(id)?.specKey).toBe("cobra3-player");
    expect(run.player.doppelgangerId).toBe(id);
    expect(run.combat.shotTicks.fore).toBe(EXPLOSION_TICK);

    // Act: tick E+1200
    const explosion = stepRun(run);

    // Assert: one explosion, no killer, no wreck, plate or pod, the id cleared
    const destroyed = ofKind(explosion, "shipDestroyed");
    expect(destroyed).toHaveLength(1);
    expect(destroyed[0]?.id).toBe(id);
    expect(destroyed[0]?.specKey).toBe("cobra3-player");
    expect(destroyed[0]?.killer).toBe(NO_ENTITY);
    expect(liveEntities(run.world)).toEqual([]);
    expect(run.player.doppelgangerId).toBe(NO_ENTITY);
    expect(run.player.mode).toBe("escapePod");

    // Act: ticks E+1201 to E+1380
    const later: SimEvent[] = [];
    for (let k = EXPLOSION_TICK + 1; k <= RESCUE_TICK; k += 1) {
      expect(run.player.mode, `tick E+${String(k)}`).toBe("escapePod");
      later.push(...stepRun(run));
    }

    // Assert: no second explosion, and the rescue on tick E+1380
    expect(ofKind(later, "shipDestroyed")).toEqual([]);
    expect(ofKind(later, "docked")).toHaveLength(1);
    expect(run.player.mode).toBe("docked");
  });

  it.each<[string, { specKey: string; ownerId: number }]>([
    ["another record", { specKey: "krait", ownerId: PLAYER_ID }],
    ["another owner", { specKey: "cobra3-player", ownerId: NO_ENTITY }],
  ])(
    "should explode nothing through a stale id that names a live ship of %s, and forget the id",
    (_name, who) => {
      // Arrange: the start of tick E+1200 by the timer, the id forged
      const run = ridingRun();
      const stranger = spawnDrifter(run, who);
      run.combat.shotTicks.fore = EXPLOSION_TICK;
      run.player.doppelgangerId = stranger.id;

      // Act
      const events = stepRun(run);

      // Assert
      expect(ofKind(events, "shipDestroyed")).toEqual([]);
      expect(run.world.store.get(stranger.id)).toBe(stranger);
      expect(run.player.doppelgangerId).toBe(NO_ENTITY);
    },
  );

  it("should throw on tick E+1200 with a non-finite dt before the abandoned ship explodes", () => {
    // Arrange: the start of tick E+1200
    const run = flyingRun({ orientation: TILTED, speed: 200 });
    stepRun(run, [EJECT]);
    for (let k = 1; k < EXPLOSION_TICK; k += 1) stepRun(run);
    const id = run.player.doppelgangerId;
    const hash = hashWorld(run.player, run.world, run.combat);

    // Act and assert
    expect(() => stepRun(run, [], Number.NaN)).toThrow(/positive finite dt/);
    expect(run.world.store.get(id)?.specKey).toBe("cobra3-player");
    expect(run.player.doppelgangerId).toBe(id);
    expect(hashWorld(run.player, run.world, run.combat)).toBe(hash);
  });
});

describe("a stale doppelganger id before the explosion", () => {
  it("should leave the drift of the other ship it names exactly as without the id", () => {
    // Arrange: two equal rides at the end of tick E+600, each with a moving
    // AI-less Krait spawned on the tick the next world step reads; one id is
    // forged to name the Krait, the other is cleared.
    const forged = rideWithDrifter();
    const control = rideWithDrifter();
    forged.run.player.doppelgangerId = forged.drifter.id;
    control.run.player.doppelgangerId = NO_ENTITY;

    // Act
    stepRun(forged.run);
    stepRun(control.run);

    // Assert: neither the thrust-0 drift nor the spawn-tick hold reached it.
    // The world sections are compared, never the full hash: the flight state
    // hashes a doppelganger id other than NO_ENTITY as its own line.
    expect(forged.drifter.position).toEqual(control.drifter.position);
    expect(forged.drifter.velocity).toEqual(control.drifter.velocity);
    expect(forged.drifter.position).not.toEqual(DRIFTER_START);
    expect(serializeWorldSection(forged.run.world)).toBe(
      serializeWorldSection(control.run.world),
    );
  });
});

describe("the eject with no abandoned ship (D-02, Oolite's `if (doppelganger)`)", () => {
  it.each<[string, StepOptions]>([
    ["with traffic off", TRAFFIC_OFF],
    ["with a catalogue that lacks the player's hull", NO_PLAYER_ROW],
  ])(
    "should spawn nothing %s, launch at 15 up and 90 back, and ride to the rescue on tick E+1380",
    (_name, options) => {
      // Arrange
      const run = flyingRun({ orientation: TILTED, speed: 200 }, options);
      const up = rotate(TILTED, vec(0, 1, 0));
      const forward = forwardOf(TILTED);

      // Act: tick E
      const eject = stepRun(run, [EJECT], DT, options);

      // Assert: the nil doppelganger's velocity is the zero vector
      expect(ofKind(eject, "escapePodLaunched")).toHaveLength(1);
      expect(liveEntities(run.world)).toEqual([]);
      expect(run.player.doppelgangerId).toBe(NO_ENTITY);
      expect(doppelgangerAlive(run.world, run.player)).toBe(false);
      expect(dot(run.player.drift, up)).toBeCloseTo(15, 9);
      expect(dot(run.player.drift, forward)).toBeCloseTo(-90, 9);

      // Act: ticks E+1 to E+1380
      const ride: SimEvent[] = [];
      for (let k = 1; k <= RESCUE_TICK; k += 1) {
        expect(run.player.mode, `tick E+${String(k)}`).toBe("escapePod");
        ride.push(...stepRun(run, [], DT, options));
      }

      // Assert
      expect(ofKind(ride, "shipDestroyed")).toEqual([]);
      expect(ofKind(ride, "docked")).toHaveLength(1);
      expect(run.player.mode).toBe("docked");
    },
  );

  it("should eject with the nil drift, and throw nothing, when the world's store is full", () => {
    // Arrange: MAX_ENTITIES inert ships, far from the player and each other
    const run = flyingRun({ speed: 200 });
    for (let index = 0; index < MAX_ENTITIES; index += 1) {
      spawnInert(run.world, vec(-1e7, 1e5 * index, 0));
    }

    // Act
    const events = stepRun(run, [EJECT]);

    // Assert
    expect(ofKind(events, "escapePodLaunched")).toHaveLength(1);
    expect(run.player.mode).toBe("escapePod");
    expect(run.player.doppelgangerId).toBe(NO_ENTITY);
    expect(liveEntities(run.world)).toHaveLength(MAX_ENTITIES);
    expect(run.player.drift).toEqual(vec(0, 15, 90));
  });

  it("should eject with the nil drift, and throw nothing, when the world's id range is spent", () => {
    // Arrange
    const flown = flyingRun({ speed: 200 });
    const run: Run = {
      ...flown,
      world: {
        ...flown.world,
        store: createEntityStore({ nextId: 2 ** 32, entities: [] }),
      },
    };

    // Act
    const events = stepRun(run, [EJECT]);

    // Assert
    expect(ofKind(events, "escapePodLaunched")).toHaveLength(1);
    expect(run.player.mode).toBe("escapePod");
    expect(run.player.doppelgangerId).toBe(NO_ENTITY);
    expect(liveEntities(run.world)).toEqual([]);
    expect(run.player.drift).toEqual(vec(0, 15, 90));
  });
});

describe("an abandoned ship another ship destroyed during the ride", () => {
  it("should leave nothing to explode on tick E+1200 and post no second shipDestroyed", () => {
    // Arrange: an NPC's kill of the abandoned ship after tick E+300
    const run = flyingRun({ speed: 200 });
    stepRun(run, [EJECT]);
    for (let k = 1; k <= 300; k += 1) stepRun(run);
    const id = run.player.doppelgangerId;
    const hunter = spawnInert(run.world, add(FAR, vec(0, 9000, 0)));
    const kill: SimEvent[] = [];
    expect(killShip(run.world, id, hunter.id, kill)).toBe(true);
    expect(ofKind(kill, "shipDestroyed")).toHaveLength(1);

    // Act: ticks E+301 to E+1200
    const ride: SimEvent[] = [];
    for (let k = 301; k <= EXPLOSION_TICK; k += 1) ride.push(...stepRun(run));

    // Assert: Oolite's nil `foundTarget`
    expect(ofKind(ride, "shipDestroyed")).toEqual([]);
    expect(run.player.doppelgangerId).toBe(NO_ENTITY);
    expect(run.world.store.get(hunter.id)).toBe(hunter);
  });
});

describe("the explosion is no kill (D-01, T-31-08)", () => {
  it("should post no reward and change neither the legal status nor the kill count, even for an abandoned ship with a bounty", () => {
    // Arrange: the start of tick E+1200 by the timer
    const run = ridingRun();
    const abandoned = run.world.store.get(run.player.doppelgangerId);
    if (abandoned === undefined) throw new Error("no abandoned ship");
    abandoned.bounty = 50;
    run.combat.shotTicks.fore = EXPLOSION_TICK;
    run.combat.standing.kills = 7;
    const standing = structuredClone(run.combat.standing);

    // Act
    const events = stepRun(run);

    // Assert
    expect(ofKind(events, "shipDestroyed").map((e) => e.killer)).toEqual([
      NO_ENTITY,
    ]);
    expect(ofKind(events, "killRewarded")).toEqual([]);
    expect(ofKind(events, "legalStatusChanged")).toEqual([]);
    expect(run.combat.standing).toEqual(standing);
    expect(liveEntities(run.world)).toEqual([]);
  });
});

describe("doppelgangerAlive", () => {
  it("should read true from the end of tick E to the end of tick E+1199 and false from the end of tick E+1200", () => {
    // Arrange
    const run = flyingRun({ speed: 200 });
    expect(doppelgangerAlive(run.world, run.player)).toBe(false);

    // Act and assert: ticks E to E+1199
    stepRun(run, [EJECT]);
    expect(doppelgangerAlive(run.world, run.player)).toBe(true);
    for (let k = 1; k < EXPLOSION_TICK; k += 1) {
      stepRun(run);
      expect(doppelgangerAlive(run.world, run.player), `E+${String(k)}`).toBe(
        true,
      );
    }

    // Act and assert: tick E+1200
    stepRun(run);
    expect(doppelgangerAlive(run.world, run.player)).toBe(false);
  });

  it("should read false once another ship destroyed the abandoned ship, while the id still names it", () => {
    // Arrange
    const run = ridingRun();
    const id = run.player.doppelgangerId;
    expect(doppelgangerAlive(run.world, run.player)).toBe(true);

    // Act
    killShip(run.world, id, NO_ENTITY, []);

    // Assert: only the timer clears the id
    expect(run.player.doppelgangerId).toBe(id);
    expect(doppelgangerAlive(run.world, run.player)).toBe(false);
  });

  it.each<[string, { specKey: string; ownerId: number }]>([
    ["another record", { specKey: "krait", ownerId: PLAYER_ID }],
    ["another owner", { specKey: "cobra3-player", ownerId: NO_ENTITY }],
  ])(
    "should read false for a stale id that names a live ship of %s",
    (_name, who) => {
      // Arrange
      const run = ridingRun();
      const stranger = spawnDrifter(run, who);

      // Act
      run.player.doppelgangerId = stranger.id;

      // Assert
      expect(doppelgangerAlive(run.world, run.player)).toBe(false);
    },
  );
});

describe("spawnDoppelganger", () => {
  it("should never throw, and should name the one ship it added or nothing, whatever it is given (T-31-07)", () => {
    // Mostly values a flight can hold, so the spawn is exercised too, mixed
    // with any double at all (NaN and the infinities included).
    const mostly = (sane: fc.Arbitrary<number>): fc.Arbitrary<number> =>
      fc.oneof(
        { weight: 9, arbitrary: sane },
        { weight: 1, arbitrary: fc.double() },
      );
    const metres = mostly(fc.double({ min: -1e9, max: 1e9, noNaN: true }));
    const speed = mostly(fc.double({ min: -350, max: 350, noNaN: true }));
    fc.assert(
      fc.property(
        fc.record({ x: metres, y: metres, z: metres }),
        fc.record({ x: speed, y: speed, z: speed }),
        mostly(fc.double({ min: 0, max: 1000, noNaN: true })),
        mostly(fc.nat()),
        (position, velocity, temperature, tick) => {
          // Arrange
          const world = createWorld(WORLD_SEED);

          // Act
          const id = spawnDoppelganger(
            world,
            { position, orientation: identity() },
            velocity,
            temperature,
            tick,
          );

          // Assert
          const ids = liveEntities(world).map((entity) => entity.id);
          expect(ids).toEqual(id === NO_ENTITY ? [] : [id]);
          expect(liveDoppelgangerId(world, id)).toBe(id);
        },
      ),
    );
  });
});

describe("explodeDoppelganger", () => {
  it("should never destroy anything but a live cobra3-player ship the player owns, whatever id it is given (T-31-09)", () => {
    fc.assert(
      fc.property(
        // The id of one of the four ships, or any number at all
        fc.oneof(fc.nat({ max: 3 }), fc.double(), fc.integer()),
        fc.boolean(),
        (drawn, namesAShip) => {
          // Arrange: one ship of ours among strangers of each kind
          const world = createWorld(WORLD_SEED);
          const ours = spawnDoppelganger(
            world,
            { position: FAR, orientation: identity() },
            vec(0, 0, -200),
            60,
            1,
          );
          spawnInert(world, add(FAR, vec(0, 3000, 0)));
          spawnInert(world, add(FAR, vec(0, 6000, 0)), {
            specKey: "krait",
            ownerId: PLAYER_ID,
          });
          spawnInert(world, add(FAR, vec(0, 9000, 0)), {
            specKey: "cobra3-player",
            ownerId: NO_ENTITY,
          });
          const before = liveEntities(world).map((entity) => entity.id);
          const id = (namesAShip ? before[drawn] : undefined) ?? drawn;
          const events: SimEvent[] = [];

          // Act
          const exploded = explodeDoppelganger(world, id, events);

          // Assert
          const gone = before.filter(
            (other) => world.store.get(other) === undefined,
          );
          expect(exploded).toBe(id === ours);
          expect(gone).toEqual(id === ours ? [ours] : []);
          expect(ofKind(events, "shipDestroyed").map((e) => e.id)).toEqual(
            gone,
          );
        },
      ),
    );
  });
});

// Helpers

interface Run {
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
}

/** Where the stranger of the stale-id cases is spawned. */
const DRIFTER_START = add(FAR, vec(0, 5000, 0));

/** One `stepSim` tick of `run` with `commands`. */
function stepRun(
  run: Run,
  commands: readonly Command[] = [],
  dt: number = DT,
  options: StepOptions = OPTIONS,
): SimEvent[] {
  return stepSim(
    run.player,
    run.world,
    layout,
    config,
    ZERO_INTENT,
    commands,
    dt,
    options,
    run.combat,
  );
}

/**
 * A player in flight far from everything, in an empty world: launched, the
 * launch skipped, parked at `FAR` and flown at rest for `FLIGHT_TICKS` ticks,
 * then given the attitude and the speed of the case.
 */
function flyingRun(
  pose: { orientation?: Quat; speed?: number } = {},
  options: StepOptions = OPTIONS,
): Run {
  const run: Run = {
    player: initFlightState(layout),
    combat: createPlayerCombatState(),
    world: createWorld(WORLD_SEED),
  };
  stepRun(run, [{ kind: "launch" }], DT, options);
  stepRun(run, [{ kind: "skipLaunch" }], DT, options);
  run.player.position = FAR;
  run.player.orientation = identity();
  run.player.speed = 0;
  for (let tick = 0; tick < FLIGHT_TICKS; tick += 1) {
    stepRun(run, [], DT, options);
  }
  run.player.orientation = pose.orientation ?? identity();
  run.player.speed = pose.speed ?? 0;
  return run;
}

/** The pod three ticks after an eject at rest (ticks E, E+1 and E+2 done). */
function ridingRun(): Run {
  const run = flyingRun();
  stepRun(run, [EJECT]);
  stepRun(run);
  stepRun(run);
  return run;
}

/**
 * A moving ship with no AI at `DRIFTER_START`, spawned with the tick the next
 * world step of `run` reads (the flight step adds one to `player.tick` first).
 */
function spawnDrifter(
  run: Run,
  who: { specKey: string; ownerId: number },
): Entity {
  const result = spawnEntity(
    run.world,
    {
      kind: "ship",
      scanClass: "CLASS_NEUTRAL",
      position: DRIFTER_START,
      orientation: identity(),
      radius: 50,
      ai: null,
      velocity: vec(30, 0, 0),
      ...who,
    },
    run.player.tick + 1,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A ship at rest with no AI: a Krait nobody owns unless `who` says otherwise. */
function spawnInert(
  world: World,
  position: Vec3,
  who: { specKey: string; ownerId: number } = {
    specKey: "krait",
    ownerId: NO_ENTITY,
  },
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: 50,
      ai: null,
      ...who,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A ride at the end of tick E+600 with a drifting Krait the player owns. */
function rideWithDrifter(): { run: Run; drifter: Entity } {
  const run = flyingRun({ orientation: TILTED, speed: 200 });
  stepRun(run, [EJECT]);
  for (let k = 1; k <= 600; k += 1) stepRun(run);
  const drifter = spawnDrifter(run, { specKey: "krait", ownerId: PLAYER_ID });
  return { run, drifter };
}

function tilted(): Quat {
  const axis = normalizeVec(vec(1, 2, 3));
  return axisAngle(axis.x, axis.y, axis.z, 0.7);
}

/** The world direction of the ship's nose (local -Z). */
function forwardOf(orientation: Quat): Vec3 {
  return rotate(orientation, vec(0, 0, -1));
}

/** Every entity the store still holds alive. */
function liveEntities(world: World): Entity[] {
  return world.store.live.filter((entity) => !entity.dead);
}

function liveShips(world: World): Entity[] {
  return liveEntities(world).filter((entity) => entity.kind === "ship");
}

function only<T>(items: readonly T[]): T {
  const [first] = items;
  if (first === undefined || items.length !== 1) {
    throw new Error(`expected one item, found ${String(items.length)}`);
  }
  return first;
}

function expectVecCloseTo(actual: Vec3, expected: Vec3, digits = 9): void {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
  expect(actual.z).toBeCloseTo(expected.z, digits);
}

function ofKind<K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );
}
