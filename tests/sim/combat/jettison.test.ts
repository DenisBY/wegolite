// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The jettison (Phase 24, D-03) against Oolite's `dumpCargoItem:`
 * and `dumpItem:` (`ShipEntity.m:10866-10990`, pin 7437f22): the pod at index 0
 * leaves behind the ship at 100 m/s plus the ship's forward motion, and the
 * dump latch is `cargo_dump_time > last_shot_time` (`PlayerEntity.m:3086`). A
 * dump is refused at torus speed and in a full world, and pushes its ship back.
 * Expected points and velocities are derived by hand from the C.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { PLAYER_MASS_KG } from "../../../src/sim/combat/constants.js";
import { stepPlayerJettison } from "../../../src/sim/combat/jettison.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import {
  dot,
  identity,
  length,
  normalize,
  quat,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import {
  createRngState,
  forkSeed,
  mix32,
  rngNext,
} from "../../../src/sim/rng.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import { ejectPod } from "../../../src/sim/world/eject.js";
import type { EjectDumper, EjectSource } from "../../../src/sim/world/eject.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { MAX_ENTITY_VELOCITY } from "../../../src/sim/world/limits.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { FIXTURE_POD } from "../../helpers/debris-fixture.js";
import {
  FIRE,
  JETTISON,
  ejected,
  jettisonOptions,
  sceneView,
  stepJettison,
} from "../../helpers/jettison-scenario.js";
import type { JettisonScene } from "../../helpers/jettison-scenario.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  FAR,
  playerInFlight,
  scoopOptions,
  spawnPiece,
} from "../../helpers/scoop-scenario.js";

describe("the player's jettison through stepSim", () => {
  it("should move the only pod from the hold to behind the ship, flying away, and name it", () => {
    // Arrange
    const scene = flying([FOOD]);

    // Act
    const events = stepJettison(scene, JETTISON);

    // Assert
    const pod = onlyPod(scene.world);
    expect(ejected(events)).toEqual([
      {
        kind: "podEjected",
        pod: pod.id,
        owner: PLAYER_ID,
        commodity: "food",
      },
    ]);
    expect(pod).toMatchObject({ podCommodity: "food", podAmount: 1 });
    // The nose points along -Z, so behind is +Z.
    const offset = sub(pod.position, scene.player.position);
    expect(offset.z).toBeGreaterThan(0);
    expect(dot(pod.velocity, offset)).toBeGreaterThan(0);
    expect(scene.combat.hold).toEqual([]);
  });

  it("should take the pod at index 0 and keep the order of the rest", () => {
    const scene = flying([GOLD, FOOD, FOOD]);

    stepJettison(scene, JETTISON);

    expect(onlyPod(scene.world)).toMatchObject({
      podCommodity: "gold",
      podAmount: 7,
    });
    expect(scene.combat.hold).toEqual([FOOD, FOOD]);
  });

  it("should not touch the ship it leaves", () => {
    const scene = flying([FOOD]);

    stepJettison(scene, JETTISON);
    for (let tick = 0; tick < 120; tick += 1) stepJettison(scene);

    const pod = onlyPod(scene.world);
    expect(pod.energy).toBe(pod.maxEnergy);
    expect(scene.combat.aftShield).toBe(128);
  });

  it("should do nothing with an empty hold", () => {
    expectNoEffect(() => flying([]));
  });

  it("should do nothing with an empty hold at torus speed either", () => {
    // The key is tested with `[cargo count] > 0` (PlayerEntityControls.m:1467),
    // before `dumpCargo` can refuse.
    expectNoEffect(() => flying([], jettisonOptions(), TORUS_SPEED));
  });

  it("should do nothing without the debris content", () => {
    expectNoEffect(() => flying([FOOD], withoutDebris()));
  });

  it("should do nothing without the docking geometry", () => {
    // The scooping scenes' options carry the debris content and no dock.
    expectNoEffect(() => flying([FOOD], scoopOptions()));
  });

  it("should do nothing while the player is launching", () => {
    expectNoEffect(() => {
      const scene = { ...flying([FOOD]), player: launching() };
      expect(scene.player.mode).toBe("launching");
      return scene;
    });
  });
});

describe("a refused jettison", () => {
  it("should name the torus and change nothing at torus speed", () => {
    expectNoEffect(
      () => flying([FOOD], jettisonOptions(), TORUS_SPEED),
      [{ kind: "jettisonRefused", reason: "torus" }],
    );
  });

  it("should dump at four times the maximum speed and refuse just above it", () => {
    // `flightSpeed > 4.0 * maxFlightSpeed` is strict (PlayerEntity.m:5930).
    const limit = 4 * config.maxSpeed;
    const at = flying([FOOD], jettisonOptions(), limit);
    const above = flying([FOOD], jettisonOptions(), limit + 1e-6);

    const atEvents = request(at);
    const aboveEvents = request(above);

    expect(atEvents).toEqual([]);
    expect(at.combat.hold).toEqual([]);
    expect(aboveEvents).toEqual([{ kind: "jettisonRefused", reason: "torus" }]);
    expect(above.combat.hold).toEqual([FOOD]);
  });

  it("should name the torus within 0.5 s of a dump too", () => {
    // `dumpCargo` tests the speed before `dumpCargoItem:` tests the time.
    const scene = flying([FOOD, GOLD]);
    stepJettison(scene, JETTISON);
    scene.player.speed = TORUS_SPEED;

    expect(request(scene)).toEqual([
      { kind: "jettisonRefused", reason: "torus" },
    ]);
  });

  it("should say nothing while it only waits for the spacing", () => {
    const scene = flying([FOOD, GOLD]);
    stepJettison(scene, JETTISON);

    expect(request(scene)).toEqual([]);
    expect(scene.combat.hold).toEqual([GOLD]);
  });

  it("should dump into a world of 243 entities", () => {
    const scene = crowded([FOOD], 243);

    const events = stepJettison(scene, JETTISON);

    expect(ejected(events)).toHaveLength(1);
    expect(scene.world.store.live).toHaveLength(244);
    expect(scene.combat.hold).toEqual([]);
  });

  it("should name the cap and keep the pod first in the hold with 244 entities", () => {
    // The debris gate admits a piece below 0.95 x 256 = 243.2 live entities.
    expectNoEffect(
      () => crowded([GOLD, FOOD], 244),
      [{ kind: "jettisonRefused", reason: "cap" }],
    );
  });
});

describe("the eject reaction (ShipEntity.m:10955)", () => {
  it("should push the player the other way by about 0.46 m/s for a barrel", () => {
    // 100 m/s x 993.37 kg / 214,737.6875 kg = 0.4626 m/s.
    const scene = flying([FOOD]);

    stepJettison(scene, JETTISON);

    const { drift, position } = scene.player;
    const away = sub(onlyPod(scene.world).position, position);
    expect(length(drift)).toBeGreaterThan(0.45);
    expect(length(drift)).toBeLessThan(0.475);
    expect(dot(drift, away)).toBeLessThan(0);
  });

  it("should add to the player's drift, along the jittered direction", () => {
    const world = createWorld(5);
    const flight = playerInFlight(200);
    flight.drift = vec(30, -40, 50);

    eject(world, { kind: "player", flight });

    expectClose(
      flight.drift,
      add3(
        vec(30, -40, 50),
        scale(thrownBy(5, PLAYER_ID, 9), -FIXTURE_POD.mass / SOURCE.mass),
      ),
    );
  });

  it("should add to an NPC's velocity by the NPC's own mass", () => {
    const world = createWorld(5);
    const entity = spawnShip(world, vec(500, 0, 0), 80);
    entity.velocity = vec(1, 2, 3);
    const source = { ...SOURCE, mass: 20_000 };

    eject(world, { kind: "npc", entity }, { source });

    expectClose(
      entity.velocity,
      add3(
        vec(1, 2, 3),
        scale(thrownBy(5, entity.id, 9), -FIXTURE_POD.mass / 20_000),
      ),
    );
  });

  it("should leave a dumper whose mass is not usable where it was", () => {
    const flight = playerInFlight();
    const source = { ...SOURCE, mass: 0 };

    eject(createWorld(5), { kind: "player", flight }, { source });

    expect(flight.drift).toEqual(vec(0, 0, 0));
  });

  it("should not push a dumper whose pod was refused", () => {
    const { world, player } = crowded([], 244);

    expect(eject(world, { kind: "player", flight: player })).toBeUndefined();
    expect(player.drift).toEqual(vec(0, 0, 0));
  });
});

describe("the dump latch (cargo_dump_time > last_shot_time)", () => {
  it("should be set by a dump and cleared by a later shot", () => {
    const scene = flying([FOOD]);

    stepJettison(scene, JETTISON);
    const afterDump = scene.combat.cargoDumpedSinceShot;
    const events = stepJettison(scene, FIRE);

    expect(afterDump).toBe(true);
    expect(events.map((event) => event.kind)).toContain("laserFired");
    expect(scene.combat.cargoDumpedSinceShot).toBe(false);
  });

  it("should stay clear when the player fires on the tick of the dump", () => {
    const scene = flying([FOOD]);

    const events = stepJettison(scene, { ...JETTISON, fire: true });

    expect(events.map((event) => event.kind)).toContain("laserFired");
    expect(ejected(events)).toHaveLength(1);
    expect(scene.combat.cargoDumpedSinceShot).toBe(false);
  });

  it("should be set by a dump one tick after a shot", () => {
    const scene = flying([FOOD]);

    stepJettison(scene, FIRE);
    stepJettison(scene, JETTISON);

    expect(scene.combat.hold).toEqual([]);
    expect(scene.combat.cargoDumpedSinceShot).toBe(true);
  });
});

describe("the spacing of a held request (ShipEntity.m:10871)", () => {
  it("should dump every 61 ticks, the first tick after more than 0.5 s", () => {
    // `getTime - cargo_dump_time > 0.5` is strict: 60 ticks are exactly 0.5 s.
    const scene = flying([FOOD, GOLD, FOOD, GOLD]);

    const dumps: number[] = [];
    for (let tick = 0; tick <= 182; tick += 1) {
      if (ejected(stepJettison(scene, JETTISON)).length > 0) dumps.push(tick);
    }

    expect(dumps).toEqual([0, 61, 122]);
    expect(scene.combat.hold).toEqual([GOLD]);
  });

  it("should dump at once after a launch, however recent the last dump", () => {
    // `loadCargoPods` sets `cargo_dump_time = 0` (PlayerEntity.m:418).
    const scene = flying([FOOD, GOLD]);
    stepJettison(scene, JETTISON);
    const { layout } = laveFixture();
    const relaunched = { ...scene, player: initFlightState(layout) };
    stepJettison(relaunched, ZERO_INTENT, [{ kind: "launch" }]);
    stepJettison(relaunched, ZERO_INTENT, [{ kind: "skipLaunch" }]);

    const events = stepJettison(relaunched, JETTISON);

    expect(ejected(events)).toHaveLength(1);
  });

  it("should not space the next dump by a request the world refused", () => {
    // `cargo_dump_time` is written only by a dump (ShipEntity.m:10987).
    const scene = flying([FOOD]);
    stepJettison({ ...scene, options: withoutDebris() }, JETTISON);

    expect(ejected(stepJettison(scene, JETTISON))).toHaveLength(1);
  });
});

describe("a held jettison across frame rates", () => {
  const reference = replay(60);

  it("should throw out three pods and let them drift", () => {
    expect(reference.hold).toEqual([GOLD]);
    expect(reference.dumps).toEqual([0, 61, 122]);
  });

  it.each([30, 144])("should hash every tick at %i Hz as at 60 Hz", (hz) => {
    expect(replay(hz)).toEqual(reference);
  });
});

describe("ejectPod", () => {
  it("should spawn and return a pod of the source's model", () => {
    const world = createWorld(5);

    const pod = eject(world, { kind: "player", flight: playerInFlight() });

    expect(world.store.get(pod?.id ?? 0)).toBe(pod);
    expect(pod).toMatchObject({
      kind: "cargo",
      specKey: FIXTURE_POD.key,
      radius: POD_RADIUS,
      spawnTick: 9,
    });
  });

  it("should turn the pod by the fork's draws after the six of the jitter", () => {
    // `quaternion_set_random` (ShipEntity.m:10966, OOQuaternion.m:41-48): four
    // components of `Ranrot() % 1024 - 511.5`, normalised.
    const [w, x, y, z] = ejectDraws(5, PLAYER_ID, 9, 10)
      .slice(6)
      .map((u) => Math.floor(u * 1024) - 511.5);
    const raw = quat(w ?? 0, x ?? 0, y ?? 0, z ?? 0);

    expect(orientationAt(9)).toEqual(normalize(raw));
  });

  it("should always turn the pod by a unit quaternion off the identity, the same for the same dump", () => {
    fc.assert(
      fc.property(fc.nat(), fc.nat(), (seed, tick) => {
        const { w, x, y, z } = orientationAt(tick, seed);

        expect(Math.hypot(w, x, y, z)).toBeCloseTo(1, 12);
        expect(Math.hypot(x, y, z)).toBeGreaterThan(0);
        expect(orientationAt(tick, seed)).toEqual({ w, x, y, z });
      }),
    );
  });

  it("should turn two dumps of one ship differently", () => {
    expect(orientationAt(70)).not.toEqual(orientationAt(9));
  });

  it("should push the start out of the box grown by the pod's radius, in steps of it", () => {
    // -5, then -7, -9, -11 and -13: the first at or past -(10 + 2).
    expect(ejectOffset(SOURCE)).toEqual(vec(0, 0, -13));
  });

  it("should use a start already clear of the grown box as it is", () => {
    // Exactly on the grown face: the C's comparisons are strict.
    const position = vec(0, 0, -12);
    expect(ejectOffset({ ...SOURCE, position })).toEqual(position);
  });

  it("should use a start at the ship's origin as it is, with only the jitter to move the pod", () => {
    const world = createWorld(5);
    const flight = playerInFlight(50);
    const source = { ...SOURCE, position: vec(0, 0, 0) };

    const pod = eject(world, { kind: "player", flight }, { source });

    expect(pod?.position).toEqual(FAR);
    expectVelocity(pod, add3(vec(0, 0, -50), jitterOf(5, PLAYER_ID, 9)));
  });

  it("should throw the pod at 100 m/s plus the ship's forward motion and the fork's jitter, without its drift", () => {
    // v_forward * flightSpeed + (v_eject + jitter / 100) * 100: the start is
    // along -Z, so 200 + 100 m/s forward (ShipEntity.m:10950-10954).
    const world = createWorld(5);
    const flight = playerInFlight(200);
    flight.drift = vec(30, -40, 50);

    const pod = eject(world, { kind: "player", flight });

    expectVelocity(pod, add3(vec(0, 0, -300), jitterOf(5, PLAYER_ID, 9)));
  });

  it("should clamp a velocity beyond the entity domain", () => {
    const flight = playerInFlight(2 * MAX_ENTITY_VELOCITY);

    const pod = eject(createWorld(5), { kind: "player", flight });

    expect(pod?.velocity.z).toBe(-MAX_ENTITY_VELOCITY);
  });

  it("should throw an anonymous pod out of an NPC from its own pose, speed and fork", () => {
    const world = createWorld(5);
    const entity = spawnShip(world, vec(500, 0, 0), 80);

    const pod = eject(world, { kind: "npc", entity }, { pod: undefined });

    expect(pod?.position).toEqual(vec(500, 0, -13));
    expectVelocity(pod, add3(vec(0, 0, -180), jitterOf(5, entity.id, 9)));
    expect(pod?.podCommodity).toBe("");
    expect(world.podEjections).toEqual([
      {
        kind: "podEjected",
        pod: pod?.id,
        owner: entity.id,
        commodity: "",
      },
    ]);
  });
});

// Helpers

const FOOD: HoldPod = { commodity: "food", amount: 1 };
const GOLD: HoldPod = { commodity: "gold", amount: 7 };

const { layout: LAYOUT, config } = laveFixture();

/** The speed of a torus drive at its smallest factor. */
const TORUS_SPEED = 32 * config.maxSpeed;

/** The pod radius of the hand-derived push-out. */
const POD_RADIUS = 2;

/** A 20 m cube with its eject point 5 m ahead of the centre. */
const SOURCE: EjectSource = {
  position: vec(0, 0, -5),
  box: { min: vec(-10, -10, -10), max: vec(10, 10, 10) },
  model: { ...FIXTURE_POD, radius: POD_RADIUS },
  mass: PLAYER_MASS_KG,
};

/** The player at `speed` m/s with `hold`, alone in its world. */
function flying(
  hold: readonly HoldPod[],
  options: StepOptions = jettisonOptions(),
  speed = 100,
): JettisonScene {
  const combat = createPlayerCombatState();
  combat.hold = [...hold];
  return {
    player: playerInFlight(speed),
    world: createWorld(24),
    combat,
    options,
  };
}

/** The player with `hold` and `count` pods adrift far away. */
function crowded(hold: readonly HoldPod[], count: number): JettisonScene {
  const scene = flying(hold);
  for (let i = 0; i < count; i += 1) {
    spawnPiece(scene.world, vec(100_000 + 1_000 * i, 0, 0));
  }
  return scene;
}

/** The jettison stage alone, at the player's speed as it is. */
function request({
  player,
  world,
  combat,
  options,
}: JettisonScene): SimEvent[] {
  return stepPlayerJettison(combat, {
    player,
    world,
    layout: LAYOUT,
    config,
    intent: JETTISON,
    options,
    firedThisTick: false,
  });
}

interface Replay {
  /** The world hash after each tick, in tick order. */
  readonly hashes: readonly string[];
  /** The ticks on which a pod left. */
  readonly dumps: readonly number[];
  readonly hold: readonly HoldPod[];
}

/**
 * Four pods held, the request held for 150 ticks and 210 ticks of drift,
 * stepped by frames of 1/`hz` seconds.
 */
function replay(hz: number): Replay {
  const scene = flying([FOOD, FOOD, FOOD, GOLD]);
  const hashes: string[] = [];
  const dumps: number[] = [];
  let accumulator = 0;
  while (hashes.length < 360) {
    accumulator += clampFrameDelta(1 / hz);
    for (
      let steps = 0;
      accumulator >= DT && steps < MAX_STEPS_PER_FRAME && hashes.length < 360;
      steps += 1
    ) {
      const tick = hashes.length;
      const events = stepJettison(scene, tick < 150 ? JETTISON : ZERO_INTENT);
      accumulator -= DT;
      if (ejected(events).length > 0) dumps.push(tick);
      hashes.push(hashOf(scene));
    }
  }
  return { hashes, dumps, hold: scene.combat.hold };
}

function withoutDebris(): StepOptions {
  return { ...jettisonOptions(), combat: { mounts: DEFAULT_LASER_MOUNTS } };
}

/** A player one tick after the launch command. */
function launching(): FlightState {
  const { layout } = laveFixture();
  const player = initFlightState(layout);
  stepJettison({ ...flying([]), player }, ZERO_INTENT, [{ kind: "launch" }]);
  return player;
}

/** A jettison request in `scene` must leave what no request leaves, and add only `refusal`. */
function expectNoEffect(
  scene: () => JettisonScene,
  refusal: readonly SimEvent[] = [],
): void {
  const requested = scene();
  const idle = scene();

  const events = stepJettison(requested, JETTISON);
  const idleEvents = stepJettison(idle);

  expect(events).toEqual([...idleEvents, ...refusal]);
  expect(requested.combat).toEqual(idle.combat);
  expect(hashOf(requested)).toBe(hashOf(idle));
}

function hashOf({ player, world, combat }: JettisonScene): string {
  return hashWorld(player, world, combat);
}

function onlyPod(world: World): Entity {
  const [pod, ...others] = world.store.live;
  if (pod === undefined || others.length > 0) {
    throw new Error("expected one entity in the world");
  }
  return pod;
}

/** What `eject` throws out, when and from where. */
interface EjectInit {
  readonly pod?: HoldPod | undefined;
  readonly tick?: number;
  readonly source?: EjectSource;
}

/** `ejectPod` with a pod of Food out of `SOURCE` at tick 9 unless `init` says otherwise. */
function eject(
  world: World,
  dumper: EjectDumper,
  init: EjectInit = {},
): Entity | undefined {
  const { pod, tick, source } = { pod: FOOD, tick: 9, source: SOURCE, ...init };
  return ejectPod(world, dumper, pod, tick, source, () => sceneView(world));
}

/** Where `source` puts a pod relative to a player at `FAR` facing -Z. */
function ejectOffset(source: EjectSource): Vec3 {
  const pod = eject(
    createWorld(5),
    { kind: "player", flight: playerInFlight() },
    { source },
  );
  if (pod === undefined) throw new Error("the pod was refused");
  return sub(pod.position, FAR);
}

/** The first `count` draws of the fork of one dump. */
function ejectDraws(
  worldSeed: number,
  id: EntityId,
  tick: number,
  count: number,
): number[] {
  const stream = createRngState(mix32(forkSeed(worldSeed, id, "eject"), tick));
  return Array.from({ length: count }, () => rngNext(stream));
}

/** The orientation of a pod the player throws out at `tick`. */
function orientationAt(tick: number, worldSeed = 5): Quat {
  const pod = eject(
    createWorld(worldSeed),
    { kind: "player", flight: playerInFlight() },
    { tick },
  );
  if (pod === undefined) throw new Error("the pod was refused");
  return pod.orientation;
}

/** 100 x `(randf() - randf()) / 100` per axis, from the dump's own fork. */
function jitterOf(worldSeed: number, id: EntityId, tick: number): Vec3 {
  const u = ejectDraws(worldSeed, id, tick, 6);
  const at = (i: number): number => u[i] ?? Number.NaN;
  return vec(at(0) - at(1), at(2) - at(3), at(4) - at(5));
}

/** The throw out of `SOURCE` alone: 100 m/s along -Z with the dump's jitter. */
function thrownBy(worldSeed: number, id: EntityId, tick: number): Vec3 {
  return add3(vec(0, 0, -100), jitterOf(worldSeed, id, tick));
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return vec(a.x + b.x, a.y + b.y, a.z + b.z);
}

function expectVelocity(pod: Entity | undefined, expected: Vec3): void {
  if (pod === undefined) throw new Error("the pod was refused");
  expectClose(pod.velocity, expected);
}

function expectClose(actual: Vec3, expected: Vec3): void {
  expect(actual.x).toBeCloseTo(expected.x, 9);
  expect(actual.y).toBeCloseTo(expected.y, 9);
  expect(actual.z).toBeCloseTo(expected.z, 9);
}

function spawnShip(world: World, position: Vec3, speed: number): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: 30,
      speed,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}
