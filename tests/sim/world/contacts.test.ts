// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The scanner's NPC contacts (Phase 12, plan 12-10, WORLD-15 scanner half).
 *
 * A contact is an id-free snapshot rebuilt from the live world: the oracles are
 * the id-scope rule (no field carries an entity id), the copy rule (mutating a
 * contact never changes an entity) and Oolite's scanner colour classes (police
 * apart from every other ship). Pods and plates are Oolite's `CLASS_CARGO` and
 * show on the scanner within its range (CBT-11).
 */

import { describe, expect, it } from "vitest";

import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { vec } from "../../../src/sim/math.js";
import {
  cargoContacts,
  debrisContacts,
  npcContacts,
} from "../../../src/sim/world/contacts.js";
import type { ScanClass } from "../../../src/sim/world/ids.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { killShip } from "../../../src/sim/world/kill.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { createWorld } from "../../../src/sim/world/world.js";
import {
  debrisFixture,
  FIXTURE_PLATE,
  FIXTURE_POD,
  FIXTURE_WRECKS,
} from "../../helpers/debris-fixture.js";
import { LAVE_EPOCH1_WORLD_SEED } from "../../helpers/inert-world.js";
import {
  playerInFlight,
  scooped,
  scoopOptions,
  spawnPiece,
  stepScene,
} from "../../helpers/scoop-scenario.js";

const IDENTITY = { w: 1, x: 0, y: 0, z: 0 };

function spawnShip(
  world: World,
  specKey: string,
  scanClass: ScanClass,
  x: number,
): void {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass,
      position: { x, y: 2 * x, z: 3 * x },
      orientation: IDENTITY,
      radius: 40,
    },
    0,
  );
  expect(result.ok).toBe(true);
}

describe("npcContacts", () => {
  it("is empty without a world", () => {
    expect(npcContacts(undefined)).toEqual([]);
  });

  it("is empty for a world with no entity", () => {
    expect(npcContacts(createWorld(LAVE_EPOCH1_WORLD_SEED))).toEqual([]);
  });

  it("lists live ships in ascending id order and skips a dead one", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnShip(world, "adder", "CLASS_NEUTRAL", 100);
    spawnShip(world, "viper", "CLASS_POLICE", 200);
    spawnShip(world, "sidewinder", "CLASS_NEUTRAL", 300);
    // The first ship dies this tick: it is still in the store until the commit.
    expect(killEntity(world, 101)).toBe(true);

    const contacts = npcContacts(world);
    expect(contacts.map((contact) => contact.specKey)).toEqual([
      "viper",
      "sidewinder",
    ]);
    expect(contacts.map((contact) => contact.kind)).toEqual([
      "police",
      "neutral",
    ]);
    expect(contacts[0]?.position).toEqual({ x: 200, y: 400, z: 600 });
    expect(contacts[0]?.orientation).toEqual(IDENTITY);
    expect(contacts[0]?.radius).toBe(40);
  });

  it("maps CLASS_POLICE to police and every other scan class to neutral", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnShip(world, "a", "CLASS_POLICE", 1);
    spawnShip(world, "b", "CLASS_MILITARY", 2);
    spawnShip(world, "c", "CLASS_NEUTRAL", 3);
    spawnShip(world, "d", "CLASS_THARGOID", 4);
    expect(npcContacts(world).map((contact) => contact.kind)).toEqual([
      "police",
      "neutral",
      "neutral",
      "neutral",
    ]);
  });

  it("skips an entity that is not a ship", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    const cargo = spawnEntity(
      world,
      {
        kind: "cargo",
        specKey: "canister",
        scanClass: "CLASS_CARGO",
        position: { x: 5, y: 5, z: 5 },
        orientation: IDENTITY,
        radius: 4,
      },
      0,
    );
    expect(cargo.ok).toBe(true);
    spawnShip(world, "adder", "CLASS_NEUTRAL", 10);
    expect(npcContacts(world)).toHaveLength(1);
  });

  it("carries no entity id and exactly the five snapshot fields", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnShip(world, "adder", "CLASS_NEUTRAL", 100);
    const contact = npcContacts(world)[0];
    expect(Object.keys(contact ?? {}).sort()).toEqual([
      "kind",
      "orientation",
      "position",
      "radius",
      "specKey",
    ]);
    expect(JSON.stringify(contact)).not.toMatch(/"(id|ownerId|targetId)"/);
  });

  it("returns copies: mutating a contact never changes an entity", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnShip(world, "adder", "CLASS_NEUTRAL", 100);
    const contact = npcContacts(world)[0];
    expect(contact).toBeDefined();
    const position = contact?.position as { x: number; y: number; z: number };
    const orientation = contact?.orientation as {
      w: number;
      x: number;
      y: number;
      z: number;
    };
    position.x = -1;
    orientation.w = 0;

    const entity = world.store.live[0];
    expect(entity?.position).toEqual({ x: 100, y: 200, z: 300 });
    expect(entity?.orientation).toEqual(IDENTITY);
    expect(npcContacts(world)[0]?.position).toEqual({ x: 100, y: 200, z: 300 });
  });
});

function spawnDebris(
  world: World,
  kind: "cargo" | "wreckage",
  specKey: string,
  x: number,
  radius: number,
  velocity?: { x: number; y: number; z: number },
): void {
  const result = spawnEntity(
    world,
    {
      kind,
      specKey,
      scanClass: "CLASS_CARGO",
      position: { x, y: -x, z: 0.5 * x },
      orientation: { w: 0.5, x: 0.5, y: 0.5, z: 0.5 },
      radius,
      ...(velocity === undefined ? {} : { velocity }),
    },
    0,
  );
  expect(result.ok).toBe(true);
}

describe("debrisContacts (WORLD-17)", () => {
  it("is empty without a world and for a world with no entity", () => {
    expect(debrisContacts(undefined)).toEqual([]);
    expect(debrisContacts(createWorld(LAVE_EPOCH1_WORLD_SEED))).toEqual([]);
  });

  it("lists live cargo and wreckage in ascending id order, skipping ships and the dead", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnDebris(world, "cargo", "barrel", 10, 4);
    spawnShip(world, "adder", "CLASS_NEUTRAL", 20);
    spawnDebris(world, "wreckage", "wreck1", 30, 60);
    spawnDebris(world, "wreckage", "alloy", 40, 3);
    spawnDebris(world, "cargo", "barrel", 50, 4);
    // The plate dies this tick: it is still in the store until the commit.
    const plate = world.store.live.find((entity) => entity.specKey === "alloy");
    if (plate === undefined) throw new Error("no plate");
    expect(killEntity(world, plate.id)).toBe(true);

    const contacts = debrisContacts(world);
    expect(contacts.map((contact) => contact.specKey)).toEqual([
      "barrel",
      "wreck1",
      "barrel",
    ]);
    expect(contacts[1]?.position).toEqual({ x: 30, y: -30, z: 15 });
    expect(contacts[1]?.orientation).toEqual({
      w: 0.5,
      x: 0.5,
      y: 0.5,
      z: 0.5,
    });
    expect(contacts[1]?.radius).toBe(60);
    // npcContacts is unchanged: ships only.
    expect(npcContacts(world).map((contact) => contact.specKey)).toEqual([
      "adder",
    ]);
  });

  it("carries no entity id and exactly the six snapshot fields", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnDebris(world, "cargo", "barrel", 10, 4);
    const contact = debrisContacts(world)[0];
    expect(Object.keys(contact ?? {}).sort()).toEqual([
      "kind",
      "orientation",
      "position",
      "radius",
      "specKey",
      "velocity",
    ]);
    expect(JSON.stringify(contact)).not.toMatch(/"(id|ownerId|targetId)"/);
  });

  it("copies the piece's velocity for the dead view's drift (D-01c), a rest piece's as zero", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnDebris(world, "cargo", "barrel", 10, 4, { x: 12, y: -3, z: 40 });
    spawnDebris(world, "wreckage", "wreck1", 20, 20);
    const contacts = debrisContacts(world);
    expect(contacts[0]?.velocity).toEqual({ x: 12, y: -3, z: 40 });
    expect(contacts[1]?.velocity).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("returns copies: mutating a contact's velocity never changes the entity's", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnDebris(world, "cargo", "barrel", 10, 4, { x: 12, y: -3, z: 40 });
    const velocity = debrisContacts(world)[0]?.velocity as {
      x: number;
      y: number;
      z: number;
    };
    velocity.x = -1;
    velocity.z = 0;
    expect(world.store.live[0]?.velocity).toEqual({ x: 12, y: -3, z: 40 });
  });

  it("returns copies: mutating a contact never changes an entity", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnDebris(world, "wreckage", "wreck2", 10, 50);
    const contact = debrisContacts(world)[0];
    const position = contact?.position as { x: number; y: number; z: number };
    const orientation = contact?.orientation as {
      w: number;
      x: number;
      y: number;
      z: number;
    };
    position.x = -1;
    orientation.w = 0;
    const entity = world.store.live[0];
    expect(entity?.position).toEqual({ x: 10, y: -10, z: 5 });
    expect(entity?.orientation).toEqual({ w: 0.5, x: 0.5, y: 0.5, z: 0.5 });
  });
});

/** Oolite's scanner range in metres (`SCANNER_MAX_RANGE`). */
const SCANNER_RANGE = 25_600;
const ORIGIN = { x: 0, y: 0, z: 0 };

/** A pod (radius 4) `distance` metres ahead of the origin, along -Z. */
function spawnPodAhead(world: World, distance: number): void {
  const result = spawnEntity(
    world,
    {
      kind: "cargo",
      specKey: "barrel",
      scanClass: "CLASS_CARGO",
      position: { x: 0, y: 0, z: -distance },
      orientation: IDENTITY,
      radius: 4,
    },
    0,
  );
  expect(result.ok).toBe(true);
}

function onScanner(world: World, origin = ORIGIN) {
  return cargoContacts(debrisContacts(world), origin, SCANNER_RANGE);
}

describe("cargoContacts (CBT-11)", () => {
  it("shows a pod 5 km ahead where it is, as cargo", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnPodAhead(world, 5_000);
    const contacts = onScanner(world);
    expect(contacts).toHaveLength(1);
    expect(contacts[0]?.kind).toBe("cargo");
    expect(contacts[0]?.position).toEqual({ x: 0, y: 0, z: -5_000 });
  });

  it("shows a pod until its hull is beyond the scanner range (HeadUpDisplay.m:1167-1176)", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnPodAhead(world, SCANNER_RANGE + 4);
    expect(onScanner(world)).toHaveLength(1);
    expect(onScanner(world, { x: 0, y: 0, z: 1 })).toEqual([]);
  });

  it("shows the pods and plates of a kill and none of its wrecks, in id order", () => {
    // shipdata.plist: barrel and alloy are CLASS_CARGO (633, 205); all five
    // wreckage models take CLASS_NO_DRAW from one template (4243).
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    for (let i = 0; i < 12; i += 1) {
      const ship = spawnEntity(
        world,
        {
          kind: "ship",
          specKey: "anaconda",
          scanClass: "CLASS_NEUTRAL",
          position: { x: 500 * i, y: 0, z: 0 },
          orientation: IDENTITY,
          radius: 100,
          cargo: 20,
        },
        0,
      );
      if (!ship.ok) throw new Error(ship.reason);
      const debris = { tick: 0, content: debrisFixture() };
      killShip(world, ship.entity.id, PLAYER_ID, [], debris);
    }
    const all = debrisContacts(world).map((contact) => contact.specKey);
    const wrecks = new Set(FIXTURE_WRECKS.map((wreck) => wreck.key));
    // The kills left all three sorts (vacuity guard).
    expect(all).toContain(FIXTURE_POD.key);
    expect(all).toContain(FIXTURE_PLATE.key);
    expect(all.some((key) => wrecks.has(key))).toBe(true);

    expect(onScanner(world).map((contact) => contact.specKey)).toEqual(
      all.filter((key) => !wrecks.has(key)),
    );
  });

  it("keeps a pod in tow on the scanner until it is scooped", () => {
    const player = playerInFlight(10);
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    const combat = createPlayerCombatState();
    const pod = spawnPiece(world, vec(0, -10, -60));
    const options = scoopOptions();

    let towed = 0;
    let taken = false;
    for (let tick = 0; tick < 600 && !taken; tick += 1) {
      taken = scooped(stepScene(player, world, combat, options)).length > 0;
      if (pod.nav.behaviour === "TRACTORED" && !taken) towed += 1;
      expect(onScanner(world, player.position)).toHaveLength(taken ? 0 : 1);
    }
    expect(towed).toBeGreaterThan(0);
    expect(taken).toBe(true);
  });
});
