// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's contact with the station, by path (Phase 22.2, D-04, D-05,
 * D-05a, DOCK-09).
 *
 * With the station's and the player's hulls both loaded the player's station
 * contact is Oolite's: the collision stage's `collideWithShip` after the octree
 * test (`CollisionRegion.m:327-340`), and `stepDocking` runs no contact box
 * (`octreeContact`). With either hull missing (the traffic-off bundle, `?test=1`,
 * an arrival before the lazy hull merge) the D-06 contact box and plan 18-10's
 * bounce answer: the recorded fallback, a FIDELITY divergence.
 *
 * Every pose is built with `placeShipInPortFrame`; every expectation comes from
 * the C's rules, the requirement's formula or an independent oracle (the
 * corridor classifier and the box SAT, which the step under test calls too, are
 * public pure functions and are used only to pick which poses the box answers).
 */

import { describe, expect, it } from "vitest";

import { STATION_KINDS } from "../../src/content/stations.js";
import type { StationKind } from "../../src/content/stations.js";
import { PLAYER_HULL_KEY } from "../../src/sim/combat/aim.js";
import { doOctreesCollide } from "../../src/sim/combat/collide.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import { classifyCorridor, dockSnapshot } from "../../src/sim/dock/corridor.js";
import type { CorridorOutcome } from "../../src/sim/dock/corridor.js";
import { hullContact } from "../../src/sim/dock/hull.js";
import type { SimEvent } from "../../src/sim/events.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { add, rotate, scale, vec } from "../../src/sim/math.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { MAIN_STATION_ID, PLAYER_ID } from "../../src/sim/world/ids.js";
import { stationPose } from "../../src/sim/world/statics.js";
import { createWorld } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { placeShipInPortFrame } from "../helpers/dock-pose.js";
import type { PortPose } from "../helpers/dock-pose.js";
import {
  SCENES,
  SCENE_CONFIG,
  playerInFlight,
  sceneOptions,
} from "../helpers/station-scene.js";
import type { Scene } from "../helpers/station-scene.js";

const FORWARD_SHIELD = 128;
const PLAYER_BANK = 256;

/** The scene's hull table without the station's hull, or without the player's. */
function withoutHull(scene: Scene, key: string): StepOptions {
  const hulls = new Map(scene.hulls);
  hulls.delete(key);
  return sceneOptions(scene, true, hulls);
}

/** A pose in the scene's port frame at station angle 0. */
function pose(
  scene: Scene,
  nosePastPlane: number,
  rollFromMatched: number,
  lateral = 0,
  forwardSpeed = 0,
): PortPose {
  return placeShipInPortFrame(scene.layout, scene.dock, {
    nosePastPlane,
    rollFromMatched,
    lateral,
    forwardSpeed,
    stationAngle: 0,
  });
}

function outcomeAt(scene: Scene, at: PortPose): CorridorOutcome {
  return classifyCorridor(
    dockSnapshot(scene.layout, at, scene.dock, 0),
    scene.dock,
  ).outcome;
}

/**
 * The roll (0 or a quarter turn) at which the Cobra fits the kind's slot: the
 * one that puts the ship in the lane 30 m inside the mouth (Oolite's
 * `slotTwistedForShip` decides it per kind).
 */
function matchedRoll(scene: Scene): number {
  for (const roll of [0, Math.PI / 2]) {
    if (outcomeAt(scene, pose(scene, 30, roll)) === "lane") return roll;
  }
  throw new Error(`no roll fits the ${scene.kind} slot`);
}

/**
 * A roll at which the ship, nose 5 m inside the mouth and centred, straddles
 * the slot: the classifier's opposite-edge outcome (`DockEntity.m:727`). The
 * first roll of a 5 degree sweep that does; wings across the slot for the
 * Coriolis.
 */
function straddleRoll(scene: Scene): number {
  for (let step = 0; step <= 36; step += 1) {
    const roll = (step * Math.PI) / 36;
    if (outcomeAt(scene, pose(scene, 5, roll)) === "straddle") return roll;
  }
  throw new Error(`no roll straddles the ${scene.kind} slot`);
}

interface Flight {
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
}

/** The player in flight at `at`, the dock latch armed, flying at its speed. */
function flightAt(scene: Scene, at: PortPose): Flight {
  const player = playerInFlight(scene, at.position, at.orientation);
  player.stationAngle = 0;
  player.dockArmed = true;
  player.speed = at.speed;
  return { player, combat: createPlayerCombatState(), world: createWorld(7) };
}

function stepOnce(
  scene: Scene,
  flight: Flight,
  stepOptions: StepOptions,
): SimEvent[] {
  return stepSim(
    flight.player,
    flight.world,
    scene.layout,
    SCENE_CONFIG,
    ZERO_INTENT,
    [],
    DT,
    stepOptions,
    flight.combat,
  );
}

/** Every event of `ticks` steps, one array per tick. */
function run(
  scene: Scene,
  flight: Flight,
  stepOptions: StepOptions,
  ticks: number,
): SimEvent[][] {
  const perTick: SimEvent[][] = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    perTick.push(stepOnce(scene, flight, stepOptions));
  }
  return perTick;
}

function countOf(events: readonly SimEvent[], kind: SimEvent["kind"]): number {
  return events.filter((event) => event.kind === kind).length;
}

/** Hits on the player from the station. */
function stationHitsOnPlayer(events: readonly SimEvent[]): number {
  return events.filter(
    (event) =>
      event.kind === "shipHit" &&
      event.target === PLAYER_ID &&
      event.source === MAIN_STATION_ID,
  ).length;
}

describe.each(STATION_KINDS)("%s: a clean slot entry", (kind: StationKind) => {
  const scene = SCENES[kind];

  it("at 30 m/s docks with no contact, no bounce and no shield or energy loss", () => {
    const roll = matchedRoll(scene);
    // The ship starts 15 m outside the mouth, nose in, and keeps the slot's
    // roll as the station turns: the clean entry a pilot flies.
    const start = pose(scene, -15, roll, 0, 30);
    const flight = flightAt(scene, start);
    const events: SimEvent[] = [];
    for (
      let tick = 0;
      tick < 600 && flight.player.mode === "inFlight";
      tick += 1
    ) {
      const nextAngle =
        flight.player.stationAngle + scene.layout.stationRollRadPerSec * DT;
      flight.player.orientation = placeShipInPortFrame(
        scene.layout,
        scene.dock,
        {
          nosePastPlane: 0,
          rollFromMatched: roll,
          stationAngle: nextAngle,
        },
      ).orientation;
      events.push(...stepOnce(scene, flight, sceneOptions(scene)));
    }

    expect(flight.player.mode).toBe("docked");
    expect(countOf(events, "docked")).toBe(1);
    expect(stationHitsOnPlayer(events)).toBe(0);
    expect(countOf(events, "bounce")).toBe(0);
    expect(countOf(events, "scrape")).toBe(0);
    expect(flight.combat.fwdShield).toBe(FORWARD_SHIELD);
    expect(flight.combat.energy).toBe(PLAYER_BANK);
  });
});

describe.each(STATION_KINDS)("%s: a straddle", (kind: StationKind) => {
  const scene = SCENES[kind];

  it("wings across the slot, nose 5 m inside, is at most one contact of the stage, exactly one where the octrees meet, and never a bounce", () => {
    const at = pose(scene, 5, straddleRoll(scene), 0, 10);
    expect(outcomeAt(scene, at)).toBe("straddle");
    const horizon = 8;
    // Where the octrees meet along the straight path (the nose points down the
    // dock axis; the station turns by its roll each tick): Oolite's own test,
    // the station as the prime, decides whether the straddle is a contact.
    const stationHull = scene.hulls.get(scene.layout.stationKey);
    const playerHull = scene.hulls.get(PLAYER_HULL_KEY);
    if (stationHull === undefined || playerHull === undefined) {
      throw new Error("a hull is missing from the table");
    }
    const forward = rotate(at.orientation, vec(0, 0, -1));
    let octreesMeet = false;
    for (let tick = 1; tick <= horizon; tick += 1) {
      octreesMeet ||=
        doOctreesCollide(
          stationHull,
          stationPose(
            scene.layout,
            scene.layout.stationRollRadPerSec * DT * tick,
          ),
          playerHull,
          {
            position: add(at.position, scale(forward, at.speed * DT * tick)),
            orientation: at.orientation,
          },
        ) !== null;
    }

    const flight = flightAt(scene, at);
    const ticks = run(scene, flight, sceneOptions(scene), horizon);
    const all = ticks.flat();

    expect(countOf(all, "bounce")).toBe(0);
    expect(flight.player.bounceCount).toBe(0);
    expect(stationHitsOnPlayer(all)).toBe(octreesMeet ? 1 : 0);
    // The contact is one tick's, and the ticks after it carry none.
    const contactTick = ticks.findIndex(
      (events) => stationHitsOnPlayer(events) > 0,
    );
    if (octreesMeet) {
      expect(contactTick).toBeGreaterThanOrEqual(0);
      expect(
        ticks
          .slice(contactTick + 1)
          .reduce((sum, events) => sum + stationHitsOnPlayer(events), 0),
      ).toBe(0);
    }
  });
});

/** The poses of the invariant: where the box would, or would not, answer. */
function invariantPoses(scene: Scene): Record<string, PortPose> {
  const { contactPort } = scene.dock;
  return {
    straddle: pose(scene, 5, straddleRoll(scene), 0, 10),
    faceplate: pose(
      scene,
      -(contactPort.zMax - 1),
      matchedRoll(scene),
      300,
      10,
    ),
    hullSide: pose(scene, 30, matchedRoll(scene), 450, 10),
    lateral450: pose(scene, -30, matchedRoll(scene), 450, 10),
  };
}

describe.each(STATION_KINDS)("%s: the path follows the hulls", (kind) => {
  const scene = SCENES[kind];
  const poses = invariantPoses(scene);

  it.each(Object.keys(poses))(
    "with both hulls loaded no bounce event occurs at the %s pose",
    (name) => {
      const at = poses[name];
      if (at === undefined) throw new Error(name);
      const flight = flightAt(scene, at);
      const events = run(scene, flight, sceneOptions(scene), 60).flat();
      expect(countOf(events, "bounce")).toBe(0);
      expect(flight.player.bounceCount).toBe(0);
    },
  );

  it.each([
    { missing: "the station hull", key: scene.layout.stationKey },
    { missing: "the player hull", key: PLAYER_HULL_KEY },
  ])(
    "with $missing missing the box answers the straddle pose with one bounce",
    ({ key }) => {
      const at = poses["straddle"];
      if (at === undefined) throw new Error("no straddle pose");
      const flight = flightAt(scene, at);
      const events = run(scene, flight, withoutHull(scene, key), 1).flat();
      expect(countOf(events, "bounce")).toBe(1);
    },
  );

  it.each(["faceplate", "hullSide", "lateral450"])(
    "with the station hull missing the %s pose bounces exactly when the contact box overlaps it",
    (name) => {
      const at = poses[name];
      if (at === undefined) throw new Error(name);
      const snapshot = dockSnapshot(scene.layout, at, scene.dock, 0);
      const outside =
        classifyCorridor(snapshot, scene.dock).outcome === "outside";
      const overlaps = hullContact(snapshot, scene.dock.contactPort) !== null;
      const flight = flightAt(scene, at);
      const events = run(
        scene,
        flight,
        withoutHull(scene, scene.layout.stationKey),
        1,
      ).flat();
      expect(countOf(events, "bounce")).toBe(outside && overlaps ? 1 : 0);
    },
  );
});

/**
 * One tick shape of the owner check: what `stepSim` is given. The collision
 * stage owns the player's station contact exactly when the stage holds the
 * player and the station as a pair, and the box is then off; the box owns it
 * otherwise. Four places decide this (`stepSim`'s `stationOctree`, the
 * `collisions` and `hulls` gate of `resolveShots`, and the player and station
 * rows of `gatherColliders`), so a drift between them lets the player pass
 * through the station (no answer) or hit it twice (both answer).
 */
interface TickShape {
  readonly name: string;
  readonly owner: "stage" | "box";
  readonly world: boolean;
  readonly combat: boolean;
  readonly options: (scene: Scene) => StepOptions;
}

const TICK_SHAPES: readonly TickShape[] = [
  {
    name: "both hulls, a world and a combat state",
    owner: "stage",
    world: true,
    combat: true,
    options: (scene) => sceneOptions(scene),
  },
  {
    name: "no combat state",
    owner: "box",
    world: true,
    combat: false,
    options: (scene) => sceneOptions(scene),
  },
  {
    name: "no world",
    owner: "box",
    world: false,
    combat: true,
    options: (scene) => sceneOptions(scene),
  },
  {
    name: "collisions off",
    owner: "box",
    world: true,
    combat: true,
    options: (scene) => {
      const base = sceneOptions(scene);
      const combat = base.combat;
      if (combat === undefined) throw new Error("no combat options");
      return { ...base, combat: { ...combat, collisions: false } };
    },
  },
  {
    name: "no station hull",
    owner: "box",
    world: true,
    combat: true,
    options: (scene) => withoutHull(scene, scene.layout.stationKey),
  },
  {
    name: "no player hull",
    owner: "box",
    world: true,
    combat: true,
    options: (scene) => withoutHull(scene, PLAYER_HULL_KEY),
  },
];

/** One tick of `shape` from `at`: what answered the player's contact. */
function answersOf(
  scene: Scene,
  shape: TickShape,
  at: PortPose,
): { readonly bounces: number; readonly stationHits: number } {
  const flight = flightAt(scene, at);
  const events = stepSim(
    flight.player,
    shape.world ? flight.world : undefined,
    scene.layout,
    SCENE_CONFIG,
    ZERO_INTENT,
    [],
    DT,
    shape.options(scene),
    shape.combat ? flight.combat : undefined,
  );
  return {
    bounces: countOf(events, "bounce"),
    stationHits: stationHitsOnPlayer(events),
  };
}

/**
 * The first pose of a sweep along the dock axis, at the straddling roll,
 * where the stage answers with both hulls loaded and the box answers with
 * collisions off: a contact both owners would take, so the shapes can be told
 * apart by who answered.
 */
function contestedPose(scene: Scene): PortPose {
  const stage = TICK_SHAPES[0];
  const box = TICK_SHAPES[3];
  if (stage === undefined || box === undefined) throw new Error("no shapes");
  const roll = straddleRoll(scene);
  for (let past = -40; past <= 60; past += 1) {
    const at = pose(scene, past, roll, 0, 10);
    if (
      answersOf(scene, stage, at).stationHits === 1 &&
      answersOf(scene, box, at).bounces === 1
    ) {
      return at;
    }
  }
  throw new Error(`no pose at the ${scene.kind} station that both owners take`);
}

describe.each(STATION_KINDS)(
  "%s: the player's station contact has exactly one owner",
  (kind: StationKind) => {
    const scene = SCENES[kind];

    it.each(TICK_SHAPES)(
      "with $name the $owner answers a contact both would take, and nothing else does",
      (shape) => {
        const at = contestedPose(scene);
        const answers = answersOf(scene, shape, at);
        expect(answers).toEqual(
          shape.owner === "stage"
            ? { bounces: 0, stationHits: 1 }
            : { bounces: 1, stationHits: 0 },
        );
      },
    );
  },
);
