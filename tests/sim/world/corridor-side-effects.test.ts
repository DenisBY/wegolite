// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's docking-corridor side effects for NPC ships (plan 23-28, D-01,
 * D-04, todo 2026-11-28-npc-docking-corridor-side-effects).
 *
 * Expected values come from the C (`DockEntity.m:604-783` at pin 7437f22),
 * computed here from a hand projection of the ship's compiled box onto the
 * port axes, never read back from the corridor module:
 *
 * - the band (`:722-768`): a ship in the 1.5x footprint, out of the lane,
 *   with its nose past the mouth plane and no straddle takes
 *   `takeScrapeDamage:5 x dt x flightSpeed from:station` (`:740`) and is
 *   moved by `pos -= delta.y x vj + delta.x x vi` with
 *   `delta = 0.5 x (max + min) x (-min.z / (max.z - min.z))`, zero on an axis
 *   inside the lane (`:744-763`; the y guard is Wegolite's symmetric one,
 *   PROJECT.md Key Decisions);
 * - the aperture (`:630-653`): the Coriolis slot is taller than wide and the
 *   Cobra wider than tall, so the ship's height meets the port's width; both
 *   fit within 90 % at once, so `ww` and `hh` are half the port's sides;
 * - a launching ship leaves the C at `:718-720`, before the band, and the
 *   main station allows docking, so the launch-only lane scrape (`:696`)
 *   never runs.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  launchEndTick,
  setDockInstruction,
  setLaunchEndTick,
} from "../../../src/sim/ai/priority/state.js";
import { resolveCollisions } from "../../../src/sim/combat/collide.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { add, dot, rotate, scale, sub, vec } from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { ESCAPE_CAPSULE_RADIUS_M } from "../../../src/sim/npc/stats.js";
import { DT } from "../../../src/sim/time.js";
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import { DEBRIS_MAX_ENERGY } from "../../../src/sim/world/debris.js";
import {
  LAUNCH_DELAY_TICKS,
  dockingPortOf,
  launchFromStation,
} from "../../../src/sim/world/departure.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { FIXTURE_PLATE, FIXTURE_POD } from "../../helpers/debris-fixture.js";
import { placeShipInPortFrame } from "../../helpers/dock-pose.js";
import { dockingFacts, npcHullBoxes } from "../../helpers/docking-port.js";
import {
  SCENES,
  SCENE_CONFIG,
  playerInFlight,
  sceneOptions,
} from "../../helpers/station-scene.js";
import {
  firstContactDistance,
  sideDirection,
} from "../../helpers/station-contact.js";

const SCENE = SCENES.coriolis;
const { layout, dock } = SCENE;
const FRAME = portFrame(layout, 0);
const OPTIONS = sceneOptions(SCENE);

/** The Cobra Mk III trader's compiled collision radius (`ships-npc.json`). */
const TRADER = "cobra3-trader";
const TRADER_RADIUS = 72.69734954833984;
const TRADER_ENERGY = 256;

/** `takeScrapeDamage:5 * [UNIVERSE getTimeDelta] * [ship flightSpeed]` (`:740`). */
function scrapeDamage(flightSpeed: number): number {
  return 5 * DT * flightSpeed;
}

/** The trader's compiled box in Wegolite local axes (Oolite's z negated). */
function traderLocalCorners(): Vec3[] {
  const hull = npcHullBoxes().get(TRADER);
  if (hull === undefined) throw new Error("no trader box");
  const { min, max } = hull.boundingBox;
  const corners: Vec3[] = [];
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [-max.z, -min.z]) corners.push(vec(x, y, z));
    }
  }
  return corners;
}

interface PortBox {
  readonly min: Vec3;
  readonly max: Vec3;
}

/** `findBoundingBoxRelativeToPosition:i:j:k:` of the trader at a pose (`:627`). */
function portBoxAt(position: Vec3, orientation: Quat): PortBox {
  let min = vec(Infinity, Infinity, Infinity);
  let max = vec(-Infinity, -Infinity, -Infinity);
  for (const corner of traderLocalCorners()) {
    const rel = sub(add(position, rotate(orientation, corner)), FRAME.origin);
    const p = vec(dot(rel, FRAME.i), dot(rel, FRAME.j), dot(rel, FRAME.k));
    min = vec(Math.min(min.x, p.x), Math.min(min.y, p.y), Math.min(min.z, p.z));
    max = vec(Math.max(max.x, p.x), Math.max(max.y, p.y), Math.max(max.z, p.z));
  }
  return { min, max };
}

/** Half the port's sides, after checking the C grows neither (`:640-653`). */
function aperture(): { readonly ww: number; readonly hh: number } {
  const corners = traderLocalCorners();
  const width =
    Math.max(...corners.map((c) => c.x)) - Math.min(...corners.map((c) => c.x));
  const height =
    Math.max(...corners.map((c) => c.y)) - Math.min(...corners.map((c) => c.y));
  // The slot is taller than wide and the hull wider than tall: rotations differ.
  expect(dock.port.width < dock.port.height).toBe(true);
  expect(width > height).toBe(true);
  expect(height).toBeLessThanOrEqual(0.9 * dock.port.width);
  expect(width).toBeLessThanOrEqual(0.9 * dock.port.height);
  return { ww: dock.port.width / 2, hh: dock.port.height / 2 };
}

/** The slot-matched orientation (wings along the tall slot, nose in). */
const MATCHED = placeShipInPortFrame(layout, dock, {
  nosePastPlane: 0,
}).orientation;

/**
 * A band pose: `lateral` metres along the port's `i` axis and the nose
 * `noseInside` metres past the mouth plane.
 */
function bandPose(lateral: number, noseInside: number): Vec3 {
  const atOrigin = portBoxAt(FRAME.origin, MATCHED);
  return add(
    FRAME.origin,
    add(scale(FRAME.i, lateral), scale(FRAME.k, -noseInside - atOrigin.min.z)),
  );
}

function spawnTrader(
  world: World,
  position: Vec3,
  options: {
    readonly speed?: number;
    readonly maxEnergy?: number;
    readonly priority?: boolean;
  } = {},
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: TRADER,
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: MATCHED,
      radius: TRADER_RADIUS,
      maxEnergy: options.maxEnergy ?? TRADER_ENERGY,
      speed: options.speed ?? 0,
      ...(options.priority === true
        ? { ai: createPriorityAi("trader", 1_000_000_000) }
        : {}),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * The player far out on the station's hull side, clear of every pair, with the
 * station at angle 0 (the launch steps of `playerInFlight` roll it).
 */
function farPlayer(): FlightState {
  const player = playerInFlight(
    SCENE,
    add(layout.station.position, scale(sideDirection(layout, 0), -1e7)),
  );
  player.stationAngle = 0;
  return player;
}

function collide(world: World, player: FlightState = farPlayer()) {
  return resolveCollisions(
    world,
    player,
    createPlayerCombatState(),
    OPTIONS,
    layout,
    DT,
  );
}

function recordsOn(records: readonly HitRecord[], id: number): HitRecord[] {
  return records.filter((record) => record.target === id);
}

/** A point on the slot axis, `along` metres out of the mouth plane (negative inside). */
function onAxis(along: number): Vec3 {
  return add(FRAME.origin, scale(FRAME.k, along));
}

/** A pod (`barrel`) or a plate (`alloy`) at `position`, slot-matched, moving at `velocity`. */
function spawnPiece(
  world: World,
  specKey: "barrel" | "alloy",
  position: Vec3,
  velocity: Vec3 = vec(0, 0, 0),
): Entity {
  const model = specKey === "barrel" ? FIXTURE_POD : FIXTURE_PLATE;
  const result = spawnEntity(
    world,
    {
      kind: "cargo",
      specKey,
      scanClass: "CLASS_CARGO",
      position,
      orientation: MATCHED,
      radius: model.radius,
      maxEnergy: DEBRIS_MAX_ENERGY,
      velocity,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** The scene's options with the pod's or the plate's model radius set to `radius`. */
function withPieceRadius(
  specKey: "barrel" | "alloy",
  radius: number,
): typeof OPTIONS {
  const combat = OPTIONS.combat;
  const debris = combat?.debris;
  if (combat === undefined || debris === undefined) {
    throw new Error("the scene has no debris content");
  }
  const slot = specKey === "barrel" ? "pod" : "plate";
  return {
    ...OPTIONS,
    combat: {
      ...combat,
      debris: { ...debris, [slot]: { ...debris[slot], radius } },
    },
  };
}

/** A registry whose priority module thinks nothing and hears nothing. */
const QUIET: AiRegistry = {
  priority: { think: () => undefined, onEvent: () => undefined },
};

const SPEED = 40;
const LATERAL = 50;
const NOSE_INSIDE = 20;

describe("an NPC ship in the band (DockEntity.m:722-768)", () => {
  it("takes 5 x dt x flightSpeed from the station and is moved back toward the port centre", () => {
    // Arrange: the C's preconditions for the band branch, on the hand box.
    const { ww, hh } = aperture();
    const position = bandPose(LATERAL, NOSE_INSIDE);
    const box = portBoxAt(position, MATCHED);
    expect(box.max.x).toBeGreaterThan(ww); // out of the lane
    expect(box.max.x).toBeLessThan(1.5 * ww); // inside the 1.5x footprint
    expect(box.min.x).toBeGreaterThan(-ww); // no straddle
    expect(box.max.y).toBeLessThan(hh);
    expect(box.min.y).toBeGreaterThan(-hh);
    expect(box.min.z).toBeCloseTo(-NOSE_INSIDE, 9); // nose inside
    expect(0.9 * box.max.z + 0.1 * box.min.z).toBeGreaterThan(0); // no pull-in
    const factor = -box.min.z / (box.max.z - box.min.z);
    const deltaX = 0.5 * (box.max.x + box.min.x) * factor;
    const expected = sub(position, scale(FRAME.i, deltaX)); // y in the lane: 0
    const world = createWorld(23_28);
    const ship = spawnTrader(world, position, { speed: SPEED });

    // Act
    const { records, stats } = collide(world);

    // Assert
    expect(records).toEqual([
      {
        kind: "scrape",
        target: ship.id,
        source: MAIN_STATION_ID,
        amount: scrapeDamage(SPEED),
        sourcePosition: layout.station.position,
      },
    ]);
    expect(stats.narrowTests).toBe(0);
    expect(ship.position.x).toBeCloseTo(expected.x, 9);
    expect(ship.position.y).toBeCloseTo(expected.y, 9);
    expect(ship.position.z).toBeCloseTo(expected.z, 9);
  });

  it("is moved but takes no damage at rest", () => {
    const world = createWorld(23_28);
    const position = bandPose(LATERAL, NOSE_INSIDE);
    const ship = spawnTrader(world, position);

    const { records } = collide(world);

    expect(records).toEqual([]);
    expect(dot(sub(ship.position, position), FRAME.i)).toBeLessThan(0);
  });

  it("takes neither with its nose outside the mouth plane", () => {
    const world = createWorld(23_28);
    const position = bandPose(LATERAL, -10);
    const ship = spawnTrader(world, position, { speed: SPEED });

    const { records, stats } = collide(world);

    expect(records).toEqual([]);
    expect(stats.narrowTests).toBe(0);
    expect(ship.position).toEqual(position);
  });

  it("dies of the scrape through the one ledger with nobody credited", () => {
    // Arrange: energy below one tick's scrape.
    const world = createWorld(23_28);
    const ship = spawnTrader(world, bandPose(LATERAL, NOSE_INSIDE), {
      speed: SPEED,
      maxEnergy: 1,
    });
    expect(scrapeDamage(SPEED)).toBeGreaterThan(1);
    const player = farPlayer();

    // Act
    const events = stepSim(
      player,
      world,
      layout,
      SCENE_CONFIG,
      ZERO_INTENT,
      [],
      DT,
      OPTIONS,
      createPlayerCombatState(),
    );

    // Assert
    const destroyed = events.filter(
      (event): event is Extract<SimEvent, { kind: "shipDestroyed" }> =>
        event.kind === "shipDestroyed",
    );
    expect(destroyed.map((event) => [event.id, event.killer])).toEqual([
      [ship.id, NO_ENTITY],
    ]);
  });
});

describe("a docking NPC entering cleanly on the axis", () => {
  it("takes no scrape and is still pulled in by stepDepartures", () => {
    // Arrange: plan 23-17's lane scene, nose 30 m short of the mouth, 40 m/s.
    const world = createWorld(23_28);
    const player = initFlightState(layout);
    const pose = placeShipInPortFrame(layout, dock, {
      nosePastPlane: -30,
      forwardSpeed: SPEED,
    });
    const ship = spawnTrader(world, pose.position, {
      speed: SPEED,
      priority: true,
    });
    ship.nav.desiredSpeed = SPEED;
    if (ship.ai === null) throw new Error("no AI");
    setDockInstruction(ship.ai, {
      stage: 9,
      matchRotation: 1,
      speed: 96,
      range: 24,
    });

    // Act: the world step, then the collision stage, as stepSim orders them.
    const records: HitRecord[] = [];
    let retiredAt = -1;
    for (let tick = 1; tick <= 600 && retiredAt < 0; tick += 1) {
      player.tick = tick;
      stepWorld(world, player, layout, DT, QUIET, dockingFacts());
      if (world.store.get(ship.id) === undefined) {
        retiredAt = tick;
        break;
      }
      records.push(...collide(world, player).records);
    }

    // Assert
    expect(retiredAt).toBeGreaterThan(1);
    expect(records).toEqual([]);
    expect(ship.energy).toBe(TRADER_ENERGY);
  });
});

describe("a launching ship (D-04, DockEntity.m:696, :718-720)", () => {
  it("is neither scraped nor moved in the band while its launch end is ahead", () => {
    // Arrange: the band case's pose, the ship launching.
    const world = createWorld(23_28);
    const position = bandPose(LATERAL, NOSE_INSIDE);
    const ship = spawnTrader(world, position, { speed: SPEED, priority: true });
    if (ship.ai === null) throw new Error("no AI");
    setLaunchEndTick(ship.ai, 1_000);

    // Act
    const { records, stats } = collide(world);

    // Assert: exempt from the station collider, with no band effect.
    expect(records).toEqual([]);
    expect(stats.narrowTests).toBe(0);
    expect(ship.position).toEqual(position);
  });

  it("takes no band damage and is not pulled back in over its whole launch", () => {
    // Arrange
    const world = createWorld(23_28);
    const player = initFlightState(layout);
    player.tick = 0;
    player.stationAngle = 0;
    const port = dockingPortOf(layout, 0, dockingFacts());
    if (port === undefined)
      throw new Error("the Lave port facts are incomplete");
    const result = launchFromStation(
      world,
      port,
      { position: layout.station.position, mode: "docked" },
      {
        kind: "ship",
        specKey: TRADER,
        scanClass: "CLASS_NEUTRAL",
        position: vec(0, 0, 0),
        orientation: { w: 1, x: 0, y: 0, z: 0 },
        radius: TRADER_RADIUS,
        ai: createPriorityAi("test", 0),
      },
      0,
    );
    if (result.kind !== "launched") throw new Error("the launch failed");
    const ship = world.store.get(result.id);
    if (ship?.ai == null) throw new Error("no launched ship");
    const end = launchEndTick(ship.ai);
    expect(end).toBeGreaterThan(1);
    const energy = ship.energy;

    // Act
    const records: HitRecord[] = [];
    let collidersSeen = 0;
    while (player.tick < end) {
      player.tick += 1;
      player.stationAngle += layout.stationRollRadPerSec * DT;
      stepWorld(world, player, layout, DT, QUIET, dockingFacts());
      const outcome = collide(world, player);
      collidersSeen += outcome.stats.colliders;
      records.push(...outcome.records);
    }

    // Assert
    expect(collidersSeen).toBeGreaterThan(0);
    expect(recordsOn(records, ship.id)).toEqual([]);
    expect(world.store.get(ship.id)).toBe(ship);
    expect(ship.energy).toBe(energy);
  });
});

/**
 * Pods and plates (todo 2026-11-28-npc-docking-corridor-side-effects). Oolite
 * treats both as ships, so the corridor exempts them and pulls them in at 90 %
 * (`pullInShipIfPermitted:` into `enterDock:`, `ShipEntity.m:11706-11718`:
 * removed from the universe, the station notes the docking and holds its
 * launches 6 s, `StationEntity.m:1022-1038`, `DockEntity.m:525-532`). Their
 * corridor box is a cube of the compiled collision radius as half-extent, so a
 * piece on the axis in the slot-matched orientation has the port-frame box
 * `centre +- radius` on every axis, and the weighted depth
 * `0.9 x (c + r) + 0.1 x (c - r) = c + 0.8 r` is below 0 exactly when the
 * centre is more than `0.8 r` past the mouth plane.
 */
describe.each([
  { specKey: "barrel" as const, model: FIXTURE_POD, name: "a cargo pod" },
  { specKey: "alloy" as const, model: FIXTURE_PLATE, name: "an alloy plate" },
])("$name in the docking lane", ({ specKey, model }) => {
  it("should be exempt from the station collider while short of 90 % inside", () => {
    // Arrange: centred on the axis, 20 m out of the mouth.
    const world = createWorld(23_28);
    const piece = spawnPiece(world, specKey, onAxis(20));

    // Act
    const { records, stats } = collide(world);

    // Assert
    expect(records).toEqual([]);
    expect(stats.narrowTests).toBe(0);
    expect(world.store.get(piece.id)).toBe(piece);
  });

  it("should dock at 90 % inside and not before", () => {
    // Arrange
    const outer = createWorld(23_28);
    const short = spawnPiece(outer, specKey, onAxis(-0.8 * model.radius + 0.5));
    const inner = createWorld(23_28);
    const past = spawnPiece(inner, specKey, onAxis(-0.8 * model.radius - 0.5));

    // Act
    collide(outer);
    collide(inner);

    // Assert
    expect(outer.store.get(short.id)).toBe(short);
    expect(inner.store.get(past.id)).toBeUndefined();
  });

  it("should leave the world docked: removed, no kill, no debris, no credit, the launches held 6 s", () => {
    // Arrange: 10 m past the mouth plane.
    const world = createWorld(23_28);
    const piece = spawnPiece(world, specKey, onAxis(-10));
    const player = farPlayer();
    const others = world.store.live.length - 1;

    // Act
    const events = stepSim(
      player,
      world,
      layout,
      SCENE_CONFIG,
      ZERO_INTENT,
      [],
      DT,
      OPTIONS,
      createPlayerCombatState(),
    );

    // Assert
    expect(world.store.get(piece.id)).toBeUndefined();
    expect(events).toContainEqual({ kind: "entityRemoved", id: piece.id });
    expect(events.filter((event) => event.kind === "shipDestroyed")).toEqual(
      [],
    );
    expect(events.filter((event) => event.kind === "shipHit")).toEqual([]);
    expect(world.store.live.length).toBe(others);
    expect(world.station.launchBlockedUntil).toBe(
      player.tick + LAUNCH_DELAY_TICKS,
    );
  });

  it("should still be rammed by the station on the hull side, out of the lane", () => {
    // Arrange: just inside first contact on the port plane's side, closing.
    const dir = sideDirection(layout, 0);
    const contact = firstContactDistance(
      layout,
      SCENE.hulls,
      specKey,
      dir,
      0,
      MATCHED,
    );
    const world = createWorld(23_28);
    const piece = spawnPiece(
      world,
      specKey,
      add(layout.station.position, scale(dir, contact - 0.2)),
      scale(dir, -3),
    );

    // Act
    const { records } = collide(world);

    // Assert
    expect(recordsOn(records, piece.id).map((r) => r.source)).toEqual([
      MAIN_STATION_ID,
    ]);
  });

  it("should never throw, whatever the piece's pose, speed and model radius", () => {
    fc.assert(
      fc.property(
        fc.record({ x: fc.double(), y: fc.double(), z: fc.double() }),
        fc.record({
          w: fc.double(),
          x: fc.double(),
          y: fc.double(),
          z: fc.double(),
        }),
        fc.double(),
        fc.double(),
        fc.double({ min: -60, max: 60, noNaN: true }),
        (offset, orientation, speed, radius, along) => {
          // Arrange: near the mouth, then poisoned by the drawn values.
          const world = createWorld(23_28);
          const piece = spawnPiece(world, specKey, onAxis(along));
          piece.position = add(piece.position, offset);
          piece.orientation = orientation;
          piece.speed = speed;
          const options = withPieceRadius(specKey, radius);

          // Act
          const outcome = resolveCollisions(
            world,
            farPlayer(),
            createPlayerCombatState(),
            options,
            layout,
            DT,
          );

          // Assert: a dock is never a kill, and nothing is credited.
          expect(outcome.records.every((r) => r.source !== piece.id)).toBe(
            true,
          );
        },
      ),
    );
  });
});

/**
 * A capsule in tow (`STATUS_BEING_SCOOPED`) cannot collide (`canCollide`,
 * `ShipEntity.m:1858-1863`), so it is in no collision chain
 * (`Universe.m:6729`) and `shipIsInDockingCorridor:` is never asked about it
 * (`CollisionRegion.m:314-338`): a hauler may tow it through the lane without
 * the station taking it in. A free capsule at the same pose docks.
 */
describe("an escape capsule 90 % inside the docking lane", () => {
  it.each([
    { towed: false, docks: true, says: "should dock when it flies free" },
    { towed: true, docks: false, says: "should not dock while it is in tow" },
  ])("$says", ({ towed, docks }) => {
    // Arrange: on the axis, slot-matched, its centre 10 m past the mouth.
    const world = createWorld(23_28);
    const player = farPlayer();
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: ESCAPE_CAPSULE_KEY,
        scanClass: "CLASS_CARGO",
        position: onAxis(-10),
        orientation: MATCHED,
        radius: ESCAPE_CAPSULE_RADIUS_M,
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    const capsule = result.entity;
    if (towed) {
      capsule.nav.behaviour = "TRACTORED";
      capsule.nav.targetId = PLAYER_ID;
    }

    // Act
    player.tick = 1;
    stepWorld(world, player, layout, DT, QUIET, dockingFacts());

    // Assert
    expect(world.store.get(capsule.id) === undefined).toBe(docks);
  });
});
