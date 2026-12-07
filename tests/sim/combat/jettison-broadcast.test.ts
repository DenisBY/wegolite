// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Who hears a dump (Phase 24, D-03, plan 24-10): after a pod is out, Oolite's
 * `dumpCargoItem:` sends `cargoDumpedNearby` to every ship of
 * `checkScannerIgnoringUnpowered` (`ShipEntity.m:10894-10900`, pin 7437f22),
 * and a pirate that heard it counts the pod toward its demand
 * (`oolite-priorityai.js:4998-5010`).
 */

import { describe, expect, it } from "vitest";

import { createFlightScriptAi } from "../../../src/sim/ai/pilots/flight-script.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  cargoDemand,
  setCargoDemand,
} from "../../../src/sim/ai/priority/state.js";
import type { AiComponent } from "../../../src/sim/ai/types.js";
import { PLAYER_MASS_KG } from "../../../src/sim/combat/constants.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { SCANNER_MAX_RANGE } from "../../../src/sim/npc/constants.js";
import { ejectPod } from "../../../src/sim/world/eject.js";
import type { EjectDumper, EjectSource } from "../../../src/sim/world/eject.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { FIXTURE_POD } from "../../helpers/debris-fixture.js";
import {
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
  spawnPiece,
} from "../../helpers/scoop-scenario.js";

describe("a player's dump near a pirate with a cargo demand", () => {
  it("should raise the pirate's count by one, and not that of a pirate out of scan", () => {
    // Arrange: both pirates have thought, so both watch for cargo.
    const scene = flying([FOOD, FOOD]);
    const near = spawnPirate(scene.world, vec(0, 0, -5_000));
    const far = spawnPirate(scene.world, vec(0, 0, -60_000));
    for (let tick = 0; tick < 60; tick += 1) stepJettison(scene);
    setCargoDemand(aiOf(near), "cargodemanded", 2);
    const before = cargoDemand(aiOf(near), "cargoDropped");

    // Act
    const events = stepJettison(scene, JETTISON);

    // Assert
    expect(before).toBe(-1);
    expect(ejected(events)).toHaveLength(1);
    expect(cargoDemand(aiOf(near), "cargoDropped")).toBe(1);
    expect(cargoDemand(aiOf(far), "cargoDropped")).toBe(-1);
  });

  it("should leave the count alone when the torus refuses the dump", () => {
    const scene = flying([FOOD]);
    const near = spawnPirate(scene.world, vec(0, 0, -5_000));
    for (let tick = 0; tick < 60; tick += 1) stepJettison(scene);
    scene.player.speed = 32 * config.maxSpeed;

    const events = stepJettison(scene, JETTISON);

    expect(events).toContainEqual({ kind: "jettisonRefused", reason: "torus" });
    expect(cargoDemand(aiOf(near), "cargoDropped")).toBe(-1);
  });
});

describe("the cargoDumpedNearby broadcast of ejectPod", () => {
  it("should post one event to each scanned ship with an AI, naming the pod and the dumper", () => {
    const world = createWorld(5);
    const scanned = spawnShip(world, vec(0, 0, -5_000));
    spawnShip(world, vec(0, 0, -(SCANNER_MAX_RANGE + 1_000)));
    spawnShip(world, vec(0, 0, 5_000), null);

    const pod = eject(world);

    expect(pod).toBeDefined();
    expect(world.aiQueue).toEqual([
      { to: scanned.id, name: "cargoDumpedNearby", a: pod?.id, b: PLAYER_ID },
    ]);
  });

  it("should reach a ship behind 32 nearer pods, which are unpowered", () => {
    // The scan walks down Oolite's z first, which is up Wegolite's, and stops
    // at 32 ships: the pods lie between the player and the ship on that side.
    const world = createWorld(5);
    const ship = spawnShip(world, vec(0, 0, 10_000));
    for (let i = 1; i <= 32; i += 1) spawnPiece(world, vec(0, 0, 200 * i));
    const everything = sceneView(world).scanner(PLAYER_ID, false);
    const powered = sceneView(world).scanner(PLAYER_ID, true);

    eject(world);

    expect(everything).toHaveLength(32);
    expect(everything).not.toContain(ship.id);
    expect(powered).toEqual([ship.id]);
    expect(world.aiQueue.map(({ to }) => to)).toEqual([ship.id]);
  });

  it("should scan from an NPC that dumps, and tell neither it nor the player", () => {
    const world = createWorld(5);
    const dumper = spawnShip(world, vec(0, 0, -20_000));
    // In the dumper's scanner range and out of the player's.
    const scanned = spawnShip(world, vec(0, 0, -30_000));

    const pod = eject(world, { kind: "npc", entity: dumper });

    expect(sceneView(world).scanner(dumper.id, true)).toContain(PLAYER_ID);
    expect(world.aiQueue).toEqual([
      { to: scanned.id, name: "cargoDumpedNearby", a: pod?.id, b: dumper.id },
    ]);
  });

  it("should neither scan nor post when the pod is refused", () => {
    const world = createWorld(5);
    spawnShip(world, vec(0, 0, -5_000));
    fillTo(world, 244);
    let views = 0;

    const pod = ejectPod(world, PLAYER, FOOD, 9, SOURCE, () => {
      views += 1;
      return sceneView(world);
    });

    expect(pod).toBeUndefined();
    expect(views).toBe(0);
    expect(world.aiQueue).toEqual([]);
  });
});

// Helpers

const { config } = laveFixture();

const FOOD: HoldPod = { commodity: "food", amount: 1 };

const PLAYER: EjectDumper = { kind: "player", flight: playerInFlight() };

/** A 20 m cube that throws pods out behind it. */
const SOURCE: EjectSource = {
  position: vec(0, 0, 5),
  box: { min: vec(-10, -10, -10), max: vec(10, 10, 10) },
  model: FIXTURE_POD,
  mass: PLAYER_MASS_KG,
};

/** The player at 100 m/s with `hold`, alone in its world. */
function flying(hold: readonly HoldPod[]): JettisonScene {
  const combat = createPlayerCombatState();
  combat.hold = [...hold];
  return {
    player: playerInFlight(100),
    world: createWorld(24),
    combat,
    options: jettisonOptions(),
  };
}

function eject(world: World, dumper: EjectDumper = PLAYER): Entity | undefined {
  return ejectPod(world, dumper, FOOD, 9, SOURCE, () => sceneView(world));
}

/** A ship at `offset` from `FAR`, by default with a test pilot that holds its place. */
function spawnShip(
  world: World,
  offset: Vec3,
  ai: AiComponent | null = createFlightScriptAi(0, { script: "station" }),
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, offset),
      orientation: identity(),
      radius: 30,
      maxEnergy: 85,
      ai,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function spawnPirate(world: World, offset: Vec3): Entity {
  return spawnShip(world, offset, createPriorityAi("pirate", 0));
}

/** Add pods far away until `world` holds `count` live entities. */
function fillTo(world: World, count: number): void {
  while (world.store.live.length < count) {
    spawnPiece(world, vec(100_000 + 1_000 * world.store.live.length, 0, 0));
  }
}

function aiOf(entity: Entity): AiComponent {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}
