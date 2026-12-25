// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A missile's flight, blast and death do not depend on the frame rate or on an
 * interruption (Phase 35, AI-06, CBT-22, ROADMAP criterion 4, plan 35-14).
 *
 * Two scenarios, each indexed by tick and never by frame. In the first, four
 * missiles are launched: one detonates, one is shot down, one turns away from
 * its launcher first, and two still fly at the end. In the second, the store
 * has room for one of two launches. Both are played with frame deltas of 1/30,
 * 1/60 and 1/144 s through the fixed-step accumulator (the frame runner of
 * `v7-cadence.test.ts`), and every tick must give the same hash and events.
 *
 * The run at 60 Hz also keeps a snapshot of every tick as JSON text, with a
 * copy of the player and of its combat state, which no world snapshot holds. A
 * world restored from such a text and stepped on must follow the run that was
 * not interrupted. A script step reads nothing but the tick and the world, so a
 * restored run needs no memory of its own. What lives within one step only (the
 * kept poses, the launch requests, the ends; `src/sim/world/missile-ends.ts`)
 * is never in a snapshot, because it is taken between two steps.
 *
 * The last two cases end the player's flight, by its death and by the escape
 * pod, while a missile flies. The other four boundaries of a world (docking, a
 * jump, a new game and a Load) are in `tests/app/session/world-lifecycle.test.ts`.
 */

import { describe, expect, it } from "vitest";

import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import {
  add,
  length,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import {
  FIRST_DYNAMIC_ID,
  MAX_ENTITIES,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import type { BehaviourId, EntityId } from "../../../src/sim/world/ids.js";
import type { MissileKey } from "../../../src/sim/world/limits.js";
import { requestMissileLaunch } from "../../../src/sim/world/missile-launch.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { liveEntityCount } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  missilesOf,
  missileWorld,
  stepMissiles,
} from "../../helpers/missile-scenario.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR, spawnPiece, stepScene } from "../../helpers/scoop-scenario.js";
import { hullRadius, spawnShip } from "../npc/world-support.js";

const { layout, config } = laveFixture();
const CADENCES = [30, 60, 144] as const;
const OTHER_CADENCES = CADENCES.filter((hz) => hz !== 60);

const AHEAD = vec(0, 0, -1);
const UP = vec(0, 1, 0);

describe("four missiles in flight at 30, 60 and 144 Hz", () => {
  const runs = playAll(() => flightScenario(true));
  const reference = traceAt(runs, 60);

  it("should launch four missiles, detonate one and lose one to a shot, at the ticks of the script", () => {
    const missileEvents = eventsOf(reference, /^missile/);

    expect(missileEvents).toEqual([
      [LAUNCH_A, launched(MISSILE_A, PLAYER_ID, SHIP_A)],
      [LAUNCH_B, launched(MISSILE_B, LAUNCHER_B, SHIP_B)],
      [LAUNCH_D, launched(MISSILE_D, LAUNCHER_D, SHIP_D)],
      [SHOT_AT_B, expect.objectContaining({ kind: "missileDestroyed" })],
      [
        DETONATION,
        expect.objectContaining({
          kind: "missileDetonated",
          missile: MISSILE_A,
        }),
      ],
      [LAUNCH_E, launched(MISSILE_E, PLAYER_ID, SHIP_E)],
    ]);
    // The blast reached the ship beside the target.
    expect(eventsOf(reference, /^shipHit$/)).toContainEqual([
      DETONATION,
      expect.objectContaining({ target: SHIP_C, source: MISSILE_A }),
    ]);
    expect(SHOT_AT_B).toBeLessThan(DETONATION);
  });

  it("should shoot down the hardened missile, and it alone", () => {
    const { flying } = momentAt(reference, SHOT_AT_B - 1);

    expect(flying.map(({ id, specKey }) => [id, specKey])).toEqual([
      [MISSILE_A, "missile"],
      [MISSILE_B, "ecm-proof-missile"],
      [MISSILE_D, "missile"],
    ]);
    expect(idsAt(reference, SHOT_AT_B)).toEqual([MISSILE_A, MISSILE_D]);
  });

  it("should send the missile with its target astern through its evasion, and no other", () => {
    expect(
      [MISSILE_A, MISSILE_B, MISSILE_D, MISSILE_E].map((id) => [
        id,
        firstTickOf(reference, id, "FLY_RANGE_FROM_DESTINATION"),
        firstTickOf(reference, id, "INTERCEPT_TARGET"),
      ]),
    ).toEqual([
      [MISSILE_A, undefined, FIRST_LOOK_A],
      [MISSILE_B, undefined, FIRST_LOOK_B],
      [MISSILE_D, FIRST_LOOK_D, EVASION_END],
      [MISSILE_E, undefined, FIRST_LOOK_E],
    ]);

    // It flees the point one metre above itself.
    const { flying } = momentAt(reference, FIRST_LOOK_D);
    const evading = flying.find(({ id }) => id === MISSILE_D);
    if (evading === undefined) throw new Error("the missile is gone");
    const away = sub(evading.destination, evading.position);
    expect(length(sub(away, evading.up))).toBeLessThan(1e-6);
  });

  it("should keep the missiles more than 500 m apart at the detonation, out of reach of the salvo rule", () => {
    const { flying } = momentAt(reference, DETONATION - 1);
    const detonating = flying.find(({ id }) => id === MISSILE_A);
    const others = flying.filter(({ id }) => id !== MISSILE_A);

    if (detonating === undefined) throw new Error("the missile is gone");
    expect(others.map(({ id }) => id)).toEqual([MISSILE_D]);
    for (const { position } of others) {
      expect(length(sub(position, detonating.position))).toBeGreaterThan(500);
    }
  });

  it("should end with two missiles still on their way", () => {
    const { flying } = momentAt(reference, FLIGHT_END);

    expect(flying.map(({ id, behaviour }) => [id, behaviour])).toEqual([
      [MISSILE_D, "INTERCEPT_TARGET"],
      [MISSILE_E, "INTERCEPT_TARGET"],
    ]);
  });

  it.each(OTHER_CADENCES)(
    "should give the hash and the events of the run at 60 Hz at every tick at %i Hz",
    (hz) => {
      expect(hashesAndEvents(traceAt(runs, hz))).toEqual(
        hashesAndEvents(reference),
      );
      expect(reference.moments).toHaveLength(FLIGHT_END + 1);
    },
  );

  it("should give another hash from the first launch on without the launches", () => {
    const without = play(60, flightScenario(false), false);

    const equal = without.moments.flatMap(({ hash }, since) =>
      hash === momentAt(reference, since).hash ? [since] : [],
    );
    expect(equal).toEqual(ticksFrom(0, LAUNCH_A - 1));
  });

  it(
    "should follow the uninterrupted run for 10 ticks after a restore at any tick from the first launch to 10 ticks after the detonation",
    () => {
      const restores = ticksFrom(LAUNCH_A, DETONATION + 10);

      expect(restores).toHaveLength(340);
      expect(
        restores.flatMap((from) => divergence(reference, from, from + 10)),
      ).toEqual([]);
    },
    RESTORE_TIMEOUT_MS,
  );

  it(
    "should follow the uninterrupted run to its end after a restore within 2 ticks of any change of a flight",
    () => {
      const restores = new Set(
        CHANGES.flatMap((tick) => ticksFrom(tick - 2, tick + 2)),
      );

      expect(restores.size).toBe(55);
      expect(
        [...restores].flatMap((from) =>
          divergence(reference, from, FLIGHT_END),
        ),
      ).toEqual([]);
    },
    RESTORE_TIMEOUT_MS,
  );
});

describe("two launches into a store with room for one, at 30, 60 and 144 Hz", () => {
  const runs = playAll(() => fullStoreScenario(MAX_ENTITIES - 1));
  const reference = traceAt(runs, 60);

  it("should serve the lower launcher id, which asked second, and refuse the other without a trace", () => {
    const missile = FIRST_DYNAMIC_ID + MAX_ENTITIES - 1;
    const { world } = reference.scenario.scene;

    expect(momentAt(reference, STORE_LAUNCH - 1).entities).toBe(255);
    expect(momentAt(reference, STORE_LAUNCH).entities).toBe(256);
    expect(eventsOf(reference, /./)).toEqual([
      [STORE_LAUNCH, launched(missile, STORE_LAUNCHERS[0], STORE_LAUNCHERS[1])],
    ]);
    expect(idsAt(reference, STORE_LAUNCH)).toEqual([missile]);
    expect(idsAt(reference, STORE_END)).toEqual([missile]);
    expect(world.store.nextId).toBe(missile + 1);
    expect(world.missileLaunches).toEqual([]);
  });

  it("should serve both when the store has room for both", () => {
    const roomy = play(60, fullStoreScenario(MAX_ENTITIES - 2), false);

    expect(idsAt(roomy, STORE_LAUNCH)).toHaveLength(2);
  });

  it.each(OTHER_CADENCES)(
    "should give the hash and the events of the run at 60 Hz at every tick at %i Hz",
    (hz) => {
      expect(hashesAndEvents(traceAt(runs, hz))).toEqual(
        hashesAndEvents(reference),
      );
      expect(reference.moments).toHaveLength(STORE_END + 1);
    },
  );

  it.each([STORE_LAUNCH - 1, STORE_LAUNCH, STORE_LAUNCH + 1])(
    "should follow the uninterrupted run to its end after a restore at tick %i",
    (from) => {
      expect(divergence(reference, from, STORE_END)).toEqual([]);
    },
  );
});

describe("a missile in flight when the player's own flight ends", () => {
  it("death: should end the step of the death with a missile in flight, then stand still", () => {
    // Arrange: a viper's missile homes on a player whom any hit kills, and the
    // player's own missile on a ship far away.
    const scene = missileWorld();
    const { player, world, combat } = scene;
    Object.assign(combat, { fwdShield: 0, aftShield: 0, energy: 1 });
    const victim = parkedShip(world, "python", vec(0, 0, -15_000));
    const viper = parkedShip(world, "viper", vec(2_000, 0, 0));
    launch(world, PLAYER_ID, victim);
    launch(world, viper, PLAYER_ID);

    // Act
    const events = stepUntil(scene, "playerDestroyed");

    // Assert
    expect(player.mode).toBe("dead");
    expect(events.map(({ kind }) => kind)).toContain("missileDetonated");
    expectEmptyQueues(world);
    expect(missilesOf(world).map(({ nav }) => nav.targetId)).toEqual([victim]);
    const frozen = {
      tick: player.tick,
      hash: hashWorld(player, world, combat),
      flying: structuredClone(missilesOf(world)),
    };
    for (let i = 0; i < 120; i += 1) {
      expect(stepMissiles(scene, 1)).toEqual([]);
      expect({
        tick: player.tick,
        hash: hashWorld(player, world, combat),
        flying: missilesOf(world),
      }).toEqual(frozen);
      expectEmptyQueues(world);
    }
  });

  it("escape pod: should fly the missile on to its target after the player ejected", () => {
    // Arrange
    const base = missileWorld();
    const scene: MissileScene = {
      ...base,
      options: {
        ...base.options,
        dock: laveDockGeometry(),
        escapePod: "working",
      },
    };
    const { player, world, combat, options } = scene;
    const target = parkedShip(world, "python", vec(0, 0, -3_000));
    launch(world, PLAYER_ID, target);
    stepMissiles(scene, 60);
    const [missile] = missilesOf(world);
    if (missile === undefined) throw new Error("no missile was launched");
    const eject = { kind: "ejectEscapePod" } as const;

    // Act
    stepSim(
      player,
      world,
      layout,
      config,
      ZERO_INTENT,
      [eject],
      DT,
      options,
      combat,
    );

    // Assert
    expect(player.mode).toBe("escapePod");
    expectEmptyQueues(world);
    const from = { ...missile.position };
    stepMissiles(scene, 1);
    expect(length(sub(missile.position, from))).toBeGreaterThan(1);
    const events = stepUntil(scene, "missileDetonated");
    expect(events).toContainEqual(
      expect.objectContaining({
        kind: "missileDetonated",
        missile: missile.id,
      }),
    );
    expect(player.mode).toBe("escapePod");
    expect(missilesOf(world)).toEqual([]);
  });
});

// Helpers

/** The ticks of the script, counted from the start of the scenario. */
const LAUNCH_A = 10;
const LAUNCH_B = 40;
const LAUNCH_D = 70;
const SHOT_AT_B = 280;
const LAUNCH_E = 430;
const FLIGHT_END = 660;

/**
 * What the missiles make of it, measured once at 60 Hz. The first look comes 0
 * to 1 s after the launch, by a draw, and an evasion lasts about 2 s.
 */
const FIRST_LOOK_A = 87;
const FIRST_LOOK_B = 145;
const FIRST_LOOK_D = 111;
const EVASION_END = 351;
const FIRST_LOOK_E = 478;
const DETONATION = 339;

/** Every tick at which a flight changes. */
const CHANGES = [
  LAUNCH_A,
  LAUNCH_B,
  LAUNCH_D,
  LAUNCH_E,
  FIRST_LOOK_A,
  FIRST_LOOK_B,
  FIRST_LOOK_D,
  EVASION_END,
  FIRST_LOOK_E,
  SHOT_AT_B,
  DETONATION,
];

/** The ids that the spawns of `flightScenario` get, in their order. */
const SHIP_A = 101;
const SHIP_C = 102;
const SHIP_B = 103;
const LAUNCHER_B = 104;
const SHIP_D = 105;
const LAUNCHER_D = 106;
const SHIP_E = 107;

/** The ids of the missiles. The wreckage of ship A takes the four before the last. */
const MISSILE_A = 108;
const MISSILE_B = 109;
const MISSILE_D = 110;
const MISSILE_E = 115;

/** The script of the full store: the tick of both requests, and the end. */
const STORE_LAUNCH = 5;
const STORE_END = 150;
const STORE_LAUNCHERS = [FIRST_DYNAMIC_ID, FIRST_DYNAMIC_ID + 1] as const;

/**
 * The restores take seconds alone, and six times as long in the full suite: with
 * 5 ticks on either side of a change the full runs took 81 s there.
 */
const RESTORE_TIMEOUT_MS = 120_000;

/** What the tests read of a missile after a tick. */
interface MissileState {
  readonly id: EntityId;
  readonly specKey: string;
  readonly behaviour: BehaviourId;
  readonly destination: Vec3;
  readonly position: Vec3;
  readonly up: Vec3;
}

/** The end of one tick. */
interface Moment {
  readonly hash: string;
  /** Each event as JSON text, in order. */
  readonly events: readonly string[];
  readonly flying: readonly MissileState[];
  /** The live entities. */
  readonly entities: number;
  /** What an interrupted run starts from; kept by the run at 60 Hz only. */
  readonly saved?: SavedRun;
}

interface SavedRun {
  readonly world: string;
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
}

interface Scenario {
  readonly scene: MissileScene;
  /** One tick; `since` counts from 1. It reads nothing but its arguments. */
  readonly step: (scene: MissileScene, since: number) => SimEvent[];
  readonly end: number;
}

interface Trace {
  readonly scenario: Scenario;
  /** By tick since the start; the entry 0 is the start itself. */
  readonly moments: readonly Moment[];
}

/**
 * Step until an event of `kind` is posted and return the events of that step.
 * No step may leave a launch or an end behind.
 */
function stepUntil(scene: MissileScene, kind: SimEvent["kind"]): SimEvent[] {
  for (let i = 0; i < 1_000; i += 1) {
    const events = stepMissiles(scene, 1);
    expectEmptyQueues(scene.world);
    if (events.some((event) => event.kind === kind)) return events;
  }
  throw new Error(`no ${kind} within 1,000 ticks`);
}

function expectEmptyQueues({ missileLaunches, missileEnds }: World): void {
  expect({ missileLaunches, missileEnds }).toEqual({
    missileLaunches: [],
    missileEnds: [],
  });
}

function parkedShip(world: World, specKey: string, offset: Vec3): EntityId {
  return spawnShip(world, {
    specKey,
    position: add(FAR, offset),
    radius: hullRadius(specKey),
  }).id;
}

function launch(
  world: World,
  launcherId: EntityId,
  targetId: EntityId,
  missileKey: MissileKey = "EQ_MISSILE",
): void {
  requestMissileLaunch(world, { launcherId, targetId, missileKey });
}

/** Where ship E stands from the player. */
const OFFSET_E = vec(-1_500, 2_500, -6_000);

/** Turn the player's nose to `aim`. */
function faceTo(player: FlightState, aim: Vec3): void {
  const nose = normalizeVec(sub(aim, player.position));
  player.orientation = quatFromUnitVectors(AHEAD, nose);
}

/** Turn to where the missile at `SHIP_B` will be after its next move. */
function aimAtMissileOfB({ player, world }: MissileScene): void {
  const missile = missilesOf(world).find(({ nav }) => nav.targetId === SHIP_B);
  if (missile === undefined) return;
  const nose = rotate(missile.orientation, AHEAD);
  const velocity = add(missile.velocity, scale(nose, missile.speed));
  faceTo(player, add(missile.position, scale(velocity, DT)));
}

/**
 * The player at `FAR` with ship A 2 km ahead and ship C beside it, and two
 * launchers 5 km to either side, whose targets are ahead of the one (B) and
 * dead astern of the other (D). Ship E stands off to one side, far away.
 */
function flightScenario(launches: boolean): Scenario {
  const scene = missileWorld();
  const { world } = scene;
  parkedShip(world, "python", vec(0, 0, -2_000)); // A
  parkedShip(world, "python", vec(200, 0, -2_050)); // C
  parkedShip(world, "python", vec(5_000, 0, -5_000)); // B
  parkedShip(world, "viper", vec(5_000, 0, 0));
  parkedShip(world, "python", vec(-5_000, 0, 5_000)); // D
  parkedShip(world, "viper", vec(-5_000, 0, 0));
  parkedShip(world, "python", OFFSET_E);
  return {
    scene,
    end: FLIGHT_END,
    step: (run, since) => {
      const { player, world: now, combat, options } = run;
      if (launches && since === LAUNCH_A) launch(now, PLAYER_ID, SHIP_A);
      if (launches && since === LAUNCH_B) {
        launch(now, LAUNCHER_B, SHIP_B, "EQ_HARDENED_MISSILE");
      }
      if (launches && since === LAUNCH_D) launch(now, LAUNCHER_D, SHIP_D);
      if (launches && since === LAUNCH_E) {
        faceTo(player, add(FAR, OFFSET_E));
        launch(now, PLAYER_ID, SHIP_E);
      }
      const fire = since === SHOT_AT_B;
      if (fire) aimAtMissileOfB(run);
      return stepSim(
        player,
        now,
        layout,
        config,
        fire ? { ...ZERO_INTENT, fire: true } : ZERO_INTENT,
        [],
        DT,
        options,
        combat,
      );
    },
  };
}

/**
 * `entities` in the store: two launchers, and cargo pods in rows of 16 to fill
 * it. Each launcher asks for a missile at the other in one step, the one with
 * the higher id first.
 */
function fullStoreScenario(entities: number): Scenario {
  const scene = missileWorld();
  const { world } = scene;
  parkedShip(world, "viper", vec(5_000, 0, 0));
  parkedShip(world, "viper", vec(8_000, 0, 0));
  for (let i = 0; i < entities - 2; i += 1) {
    const row = Math.floor(i / 16);
    spawnPiece(world, vec(1_000 * (i % 16), 5_000, 1_000 * row));
  }
  return {
    scene,
    end: STORE_END,
    step: ({ player, world: now, combat, options }, since) => {
      if (since === STORE_LAUNCH) {
        const [low, high] = STORE_LAUNCHERS;
        launch(now, high, low);
        launch(now, low, high);
      }
      return stepScene(player, now, combat, options);
    },
  };
}

function momentOf(
  { player, world, combat }: MissileScene,
  events: readonly SimEvent[],
  save: boolean,
): Moment {
  return {
    hash: hashWorld(player, world, combat),
    events: events.map((event) => JSON.stringify(event)),
    flying: missilesOf(world).map((missile) => ({
      id: missile.id,
      specKey: missile.specKey,
      behaviour: missile.nav.behaviour,
      destination: { ...missile.nav.destination },
      position: { ...missile.position },
      up: rotate(missile.orientation, UP),
    })),
    entities: liveEntityCount(world),
    ...(save
      ? {
          saved: {
            world: JSON.stringify(snapshotWorld(world)),
            player: structuredClone(player),
            combat: structuredClone(combat),
          },
        }
      : {}),
  };
}

/** Play `scenario` with frames of 1 / `hz` s: the runner of `v7-cadence.test.ts`. */
function play(hz: number, scenario: Scenario, save: boolean): Trace {
  const { scene, step, end } = scenario;
  const moments = [momentOf(scene, [], save)];
  let accumulator = 0;
  while (moments.length <= end) {
    accumulator += clampFrameDelta(1 / hz);
    let stepsThisFrame = 0;
    while (
      accumulator >= DT &&
      stepsThisFrame < MAX_STEPS_PER_FRAME &&
      moments.length <= end
    ) {
      const events = step(scene, moments.length);
      moments.push(momentOf(scene, events, save));
      accumulator -= DT;
      stepsThisFrame += 1;
    }
    if (stepsThisFrame === MAX_STEPS_PER_FRAME) accumulator = 0;
  }
  return { scenario, moments };
}

/** The scenario at every cadence; the run at 60 Hz keeps its snapshots. */
function playAll(build: () => Scenario): ReadonlyMap<number, Trace> {
  return new Map(CADENCES.map((hz) => [hz, play(hz, build(), hz === 60)]));
}

function traceAt(runs: ReadonlyMap<number, Trace>, hz: number): Trace {
  const trace = runs.get(hz);
  if (trace === undefined) throw new Error(`no run at ${String(hz)} Hz`);
  return trace;
}

function momentAt({ moments }: Trace, since: number): Moment {
  const moment = moments[since];
  if (moment === undefined) throw new Error(`no tick ${String(since)}`);
  return moment;
}

/** The ticks `first` to `last`, both included. */
function ticksFrom(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

const hashesAndEvents = ({ moments }: Trace): unknown[] =>
  moments.map(({ hash, events }) => ({ hash, events }));

const idsAt = (trace: Trace, since: number): EntityId[] =>
  momentAt(trace, since).flying.map(({ id }) => id);

/** The events whose kind matches, each with its tick. */
function eventsOf({ moments }: Trace, kind: RegExp): [number, SimEvent][] {
  return moments.flatMap(({ events }, since) =>
    events
      .map((text) => JSON.parse(text) as SimEvent)
      .filter((event) => kind.test(event.kind))
      .map((event): [number, SimEvent] => [since, event]),
  );
}

const launched = (
  missile: EntityId,
  shooter: EntityId,
  target: EntityId,
): SimEvent => ({ kind: "missileLaunched", missile, shooter, target });

/** The first tick after which the missile `id` has `behaviour`. */
function firstTickOf(
  { moments }: Trace,
  id: EntityId,
  behaviour: BehaviourId,
): number | undefined {
  const since = moments.findIndex(({ flying }) =>
    flying.some((it) => it.id === id && it.behaviour === behaviour),
  );
  return since < 0 ? undefined : since;
}

/**
 * Restore the snapshot of tick `from`, step to tick `to` and compare every tick
 * with `trace`. The first tick that differs, in words, or nothing.
 */
function divergence(trace: Trace, from: number, to: number): string[] {
  const { saved } = momentAt(trace, from);
  if (saved === undefined) throw new Error("the run kept no snapshots");
  const { scene, step } = trace.scenario;
  const run: MissileScene = {
    world: restoreWorld(parseWorldSnapshot(JSON.parse(saved.world) as unknown)),
    player: structuredClone(saved.player),
    combat: structuredClone(saved.combat),
    options: scene.options,
  };
  const last = Math.min(to, trace.moments.length - 1);
  for (let since = from + 1; since <= last; since += 1) {
    const events = step(run, since).map((event) => JSON.stringify(event));
    const expected = momentAt(trace, since);
    const at = `restored at ${String(from)}, tick ${String(since)}`;
    if (events.join("\n") !== expected.events.join("\n")) {
      return [`${at}: other events`];
    }
    if (hashWorld(run.player, run.world, run.combat) !== expected.hash) {
      return [`${at}: another hash`];
    }
  }
  return [];
}
