// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The scanner's NPC contacts (Phase 12, plan 12-10, WORLD-15 scanner half).
 *
 * A contact is an id-free snapshot rebuilt from the live world: the oracles are
 * the id-scope rule (no field carries an entity id), the copy rule (mutating a
 * contact never changes an entity) and Oolite's scanner colour classes (police
 * apart from every other ship). Pods and plates are Oolite's `CLASS_CARGO` and
 * show on the scanner within its range (CBT-11). A ship that fights the player
 * carries the hostile flag, Oolite's `isHostile` of the scanner
 * (`HeadUpDisplay.m:1212-1215`; plan 25-16), which is presentation only.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { vec } from "../../../src/sim/math.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import {
  cargoContacts,
  debrisContacts,
  npcContacts,
} from "../../../src/sim/world/contacts.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import type {
  BehaviourId,
  EntityId,
  ScanClass,
} from "../../../src/sim/world/ids.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import { killShip } from "../../../src/sim/world/kill.js";
import { STATION_ALERT_RED } from "../../../src/sim/world/limits.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { createWorld } from "../../../src/sim/world/world.js";
import {
  debrisFixture,
  FIXTURE_PLATE,
  FIXTURE_POD,
  FIXTURE_WRECKS,
} from "../../helpers/debris-fixture.js";
import { aiWorldTwin } from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";
import { LAVE_EPOCH1_WORLD_SEED } from "../../helpers/inert-world.js";
import {
  playerInFlight,
  scooped,
  scoopOptions,
  spawnPiece,
  stepScene,
} from "../../helpers/scoop-scenario.js";

const IDENTITY = { w: 1, x: 0, y: 0, z: 0 };

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const CAPSULE: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

function fail(message: string): never {
  throw new Error(message);
}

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

  it("gives a hulk and an escape capsule, both CLASS_CARGO ships, the cargo kind (ShipEntity.m:5654-5657)", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnShip(world, "viper", "CLASS_POLICE", 1);
    spawnShip(world, "cobra3", "CLASS_NEUTRAL", 2);
    spawnShip(world, "cobra3", "CLASS_NEUTRAL", 3);
    const hulk = world.store.live[2];
    if (hulk === undefined) throw new Error("no hulk");
    // The hand-off's writes (`abandonShip`): a hulk of the cargo class.
    hulk.hulk = true;
    hulk.scanClass = "CLASS_CARGO";
    const capsule = spawnCapsule(world, CAPSULE, {
      position: vec(4, 8, 12),
      orientation: IDENTITY,
      velocity: vec(0, 0, 0),
      tick: 0,
      crew: TEST_CAPSULE_CREWS[0] ?? fail("no test crew"),
      ownerId: NO_ENTITY,
      temperature: 0,
      ai: null,
    });
    expect(capsule).not.toBe(NO_ENTITY);

    expect(
      npcContacts(world).map(({ specKey, kind }) => [specKey, kind]),
    ).toEqual([
      ["viper", "police"],
      ["cobra3", "neutral"],
      ["cobra3", "cargo"],
      [ESCAPE_CAPSULE_KEY, "cargo"],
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

describe("npcContacts missiles (plan 35-18)", () => {
  /** A missile aimed at the player and owned by the player. */
  function spawnMissile(world: World, x: number): Entity {
    const result = spawnEntity(
      world,
      {
        kind: "missile",
        specKey: "missile",
        scanClass: "CLASS_MISSILE",
        position: { x, y: 2 * x, z: 3 * x },
        orientation: IDENTITY,
        radius: 3,
        ownerId: PLAYER_ID,
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    result.entity.nav.targetId = PLAYER_ID;
    return result.entity;
  }

  it("lists a live missile among the ships in ascending id order, with its own kind", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnShip(world, "adder", "CLASS_NEUTRAL", 100);
    spawnMissile(world, 200);
    spawnShip(world, "viper", "CLASS_POLICE", 300);

    expect(
      npcContacts(world).map(({ specKey, kind }) => [specKey, kind]),
    ).toEqual([
      ["adder", "neutral"],
      ["missile", "missile"],
      ["viper", "police"],
    ]);
  });

  // Oolite returns missile_color before it reads hostility
  // (ShipEntity.m:5663-5664), and every missile with a target has a hostile one.
  it("never marks a missile hostile, even aimed at the player, and carries no id and no owner", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnMissile(world, 200);

    const contact = npcContacts(world)[0];
    expect(contact).not.toHaveProperty("hostile");
    expect(Object.keys(contact ?? {}).sort()).toEqual([
      "kind",
      "orientation",
      "position",
      "radius",
      "specKey",
    ]);
    expect(contact?.position).toEqual({ x: 200, y: 400, z: 600 });
    expect(contact?.radius).toBe(3);
  });

  it("skips a missile that is dead and waits for the commit", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    const missile = spawnMissile(world, 200);
    expect(npcContacts(world)).toHaveLength(1);
    expect(killEntity(world, missile.id)).toBe(true);

    expect(npcContacts(world)).toEqual([]);
  });
});

describe("npcContacts hostility (plan 25-16)", () => {
  /** A ship of `scanClass` flying `behaviour` at `targetId`. */
  function fighter(
    world: World,
    scanClass: ScanClass,
    behaviour: BehaviourId,
    targetId: EntityId,
  ): Entity {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "viper",
        scanClass,
        position: { x: 1_000, y: 0, z: 0 },
        orientation: IDENTITY,
        radius: 40,
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    result.entity.nav.behaviour = behaviour;
    result.entity.nav.targetId = targetId;
    return result.entity;
  }

  function hostility(world: World): (boolean | undefined)[] {
    return npcContacts(world).map((contact) => contact.hostile);
  }

  it.each(["ATTACK_TARGET", "ATTACK_FLY_FROM_TARGET", "FLEE_TARGET"] as const)(
    "should mark a ship flying %s at the player hostile",
    (behaviour) => {
      const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
      fighter(world, "CLASS_NEUTRAL", behaviour, PLAYER_ID);
      fighter(world, "CLASS_POLICE", behaviour, PLAYER_ID);
      expect(hostility(world)).toEqual([true, true]);
    },
  );

  it("should leave the key off for a pirate attacking a trader and a patrol that only watches the player", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    const trader = fighter(world, "CLASS_NEUTRAL", "IDLE", NO_ENTITY);
    fighter(world, "CLASS_NEUTRAL", "ATTACK_TARGET", trader.id);
    fighter(world, "CLASS_POLICE", "TRACK_TARGET", PLAYER_ID);
    expect(hostility(world)).toEqual([undefined, undefined, undefined]);
    for (const contact of npcContacts(world)) {
      expect(contact).not.toHaveProperty("hostile");
    }
  });

  it("should read the saved behaviour while the ship avoids a collision", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    for (const saved of ["ATTACK_TARGET", "FLY_TO_DESTINATION"] as const) {
      const ship = fighter(
        world,
        "CLASS_NEUTRAL",
        "AVOID_COLLISION",
        PLAYER_ID,
      );
      ship.steer.saved = {
        behaviour: saved,
        targetId: PLAYER_ID,
        desiredRange: 0,
        desiredSpeed: 0,
        destination: vec(0, 0, 0),
      };
    }
    expect(hostility(world)).toEqual([true, undefined]);
  });

  it("should leave the main station out while it fights the player", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    world.station.alert = STATION_ALERT_RED;
    world.station.target = PLAYER_ID;
    expect(npcContacts(world)).toEqual([]);
  });

  it(
    "should change no hash: a fight stepped while reading the contacts hashes as one stepped without",
    () => {
      const read = policeFight();
      const unread = policeFight();
      const seen: (boolean | undefined)[] = [];
      for (let tick = 0; tick < FIGHT_TICKS; tick += 1) {
        read.step();
        seen.push(...hostility(read.world));
        unread.step();
      }

      expect(seen).toContain(true);
      expect(hashWorld(read.state, read.world, read.combat)).toBe(
        hashWorld(unread.state, unread.world, unread.combat),
      );
    },
    FIGHT_TIMEOUT_MS,
  );
});

/** Twenty simulated seconds: a police ship sees a fugitive and attacks. */
const FIGHT_TICKS = 20 * TICKS_PER_SECOND;
const FIGHT_TIMEOUT_MS = 120_000;

/**
 * A Lave twin without its populated ships, with a fugitive player at rest and
 * a police Viper with the police tree 5 km away.
 */
function policeFight(): AiWorldTwin {
  const twin = aiWorldTwin({
    arrange: (world) => {
      for (const entity of [...world.store.live]) killEntity(world, entity.id);
    },
  });
  twin.state.position = vec(0, 0, -150_000);
  twin.state.orientation = IDENTITY;
  twin.state.speed = 0;
  twin.state.dockArmed = true;
  twin.combat.standing.legalStatus = 64;
  const record = twin.content.records.find((entry) => entry.key === "viper");
  if (record === undefined) throw new Error("no viper record");
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: "CLASS_POLICE",
      position: vec(0, 5_000, -150_000),
      orientation: IDENTITY,
      radius: record.radius,
      speed: 0,
      ai: createPriorityAi("police", twin.state.tick),
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
      role: "police",
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return twin;
}

describe("npcContacts lights (plan 25-17)", () => {
  it("should report lights exactly for a ship whose lamps are lit, and leave the key off otherwise", () => {
    const world = createWorld(LAVE_EPOCH1_WORLD_SEED);
    spawnShip(world, "viper", "CLASS_POLICE", 100);
    spawnShip(world, "viper", "CLASS_POLICE", 200);
    spawnShip(world, "adder", "CLASS_NEUTRAL", 300);
    const [lit, dark] = world.store.live;
    if (lit === undefined || dark === undefined) throw new Error("no ships");
    lit.lightsActive = true;
    dark.lightsActive = false;

    const contacts = npcContacts(world);
    expect(contacts[0]?.lights).toBe(true);
    expect(contacts.map((contact) => contact.lights)).toEqual([
      true,
      undefined,
      undefined,
    ]);
    expect(contacts[1]).not.toHaveProperty("lights");
    expect(contacts[2]).not.toHaveProperty("lights");
  });

  it(
    "should show the lights of a police Viper that fights a fugitive",
    () => {
      const twin = policeFight();
      const seen: (boolean | undefined)[] = [];
      for (let tick = 0; tick < FIGHT_TICKS; tick += 1) {
        twin.step();
        seen.push(...npcContacts(twin.world).map((contact) => contact.lights));
      }
      expect(seen).toContain(true);
    },
    FIGHT_TIMEOUT_MS,
  );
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
