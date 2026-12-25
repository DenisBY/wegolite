// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The snapshot codec as a boundary (FOUND-12, T-08-24, T-08-25, T-08-55,
 * T-08-56): the parser's rejection table, the acceptance rows, the three
 * `snapshotWorld` refusals, the anti-alias checks, the field coverage table
 * that keeps the hash and the codec in agreement, and a property that keeps the
 * sanitizer and the parser in agreement. Expected reasons and values come from
 * the rules in `limits.ts` and `snapshot.ts`, never from running the code
 * under test.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { AiComponent, ParamValue } from "../../../src/sim/ai/types.js";
import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { hashFlight, initFlightState } from "../../../src/sim/flight/state.js";
import { identity, normalize, quat, vec } from "../../../src/sim/math.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import {
  BEHAVIOUR_IDS,
  ENTITY_KINDS,
  MAX_ENTITIES,
  NO_ENTITY,
  PLAYER_ID,
  SCAN_CLASSES,
} from "../../../src/sim/world/ids.js";
import {
  MAX_ENERGY_RECHARGE_RATE,
  MAX_AI_PARAMS_KEYS,
  MAX_ECM_BLASTS,
  MAX_ENTITY_CARGO,
  MAX_ENTITY_ENERGY,
  MAX_ENTITY_MAGNITUDE,
  MAX_ENTITY_MISSILES,
  MAX_ENTITY_VELOCITY,
  MAX_ESCAPE_PODS,
  MAX_ESCORT_SLOT,
  MAX_FRUSTRATION,
  MAX_NPC_DUMP_QUEUE,
  MAX_POD_AMOUNT,
  MAX_SNAPSHOT_PARAM_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
  MAX_STEER_RATE,
  MAX_UINT32,
  MAX_WORLD_GROUPS,
  BUOY_MAX_ENERGY,
  MAX_WEAPON_TEMPERATURE,
  STATION_MAX_ENERGY,
  BUOY_SUBENTITY_MAX_ENERGY,
  MAX_BUOY_OFFSET,
  MAX_SHIP_TEMPERATURE,
  MIN_HEAT_INSULATION,
  MAX_HEAT_INSULATION,
} from "../../../src/sim/world/limits.js";
import type { MissileKey } from "../../../src/sim/world/limits.js";
import {
  sanitizeEntity,
  sanitizeStation,
} from "../../../src/sim/world/sanitize.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import {
  entityHashes,
  hashWorld,
  serializeEntity,
  serializeStation,
  serializeWorldSection,
} from "../../../src/sim/world/serialize.js";
import {
  SnapshotError,
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import type {
  EntitySnapshot,
  SnapshotErrorReason,
  WorldSnapshot,
} from "../../../src/sim/world/snapshot.js";
import {
  commitWorld,
  createBuoyStates,
  createWorld,
  isNeverSpawned,
  isPristineBuoyStates,
  killEntity,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import { V5_SCALARS } from "../../helpers/v5-fields.js";

const { layout } = laveFixture();

type Plain = Record<string, unknown>;

/** A rescued trader's crew record (FOUND-21). */
const CREW: CrewRecord = {
  seed: [12, 200, 7, 0, 255, 99],
  originSystem: 7,
  legalStatus: 64,
  insuranceCredits: 250,
};

/** Crew records the parser refuses, each with one defect. */
const BAD_CREWS: readonly (readonly [string, unknown])[] = [
  ["five seed bytes", { ...CREW, seed: [1, 2, 3, 4, 5] }],
  ["a seed byte of 256", { ...CREW, seed: [1, 2, 256, 4, 5, 6] }],
  ["a seed with a hole", { ...CREW, seed: seedWithHole() }],
  ["a legal status past its bound", { ...CREW, legalStatus: 65536 }],
  ["an insurance of 1.5", { ...CREW, insuranceCredits: 1.5 }],
  ["an insurance of 1000", { ...CREW, insuranceCredits: 1000 }],
  ["an extra key", { ...CREW, name: "Ronald" }],
  ["a missing origin system", { ...CREW, originSystem: undefined }],
  ["a number", 7],
];

/** Loose write access to a field the types protect (the corrupt-input tests). */
const loose = (value: unknown): Record<string, unknown> =>
  value as Record<string, unknown>;

// ---------------------------------------------------------------------------
// Fixtures

function shipInit(index: number, ai: AiComponent | null): SpawnInit {
  return {
    kind: "ship",
    specKey: "viper",
    scanClass: "CLASS_NEUTRAL",
    position: vec(100 * (index + 1), -20 * index, 30),
    orientation: identity(),
    radius: 35,
    speed: 12.5,
    ai,
  };
}

function spawnOk(world: World, init: SpawnInit, tick = 0): Entity {
  const result = spawnEntity(world, init, tick);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const entity = result.entity;
  return entity;
}

function aiOf(entity: Entity): AiComponent {
  if (entity.ai === null) throw new Error("entity has no AI");
  return entity.ai;
}

/**
 * Three entities (ids 101 to 103) with every kind of field set to a non-default
 * value, and a spawned-then-removed fourth (id 104), so `nextId` is 105.
 */
function richWorld(): World {
  const world = createWorld(0x1234abcd);
  const rich: AiComponent = {
    aiKey: "test-pilot",
    params: {
      flag: true,
      flagOff: false,
      nothing: null,
      label: "patrol",
      gain: 3.5,
      one: 1,
      list: [1, "a", 2.5],
    },
    wakeTick: 3,
    nextThinkTick: 9,
  };
  const a = spawnOk(world, shipInit(0, rich), 7);
  const b = spawnOk(world, shipInit(1, null), 8);
  const c = spawnOk(world, shipInit(2, createTestPilotAi(9)), 9);
  a.nav.behaviour = "FLY_TO_DESTINATION";
  a.nav.targetId = b.id;
  a.nav.destination = vec(5, 6, 7);
  a.nav.desiredRange = 500;
  a.nav.desiredSpeed = 75.25;
  a.repairs = 2;
  a.maxEnergy = 85;
  a.energy = 60.5;
  a.energyRechargeRate = 2.25;
  b.maxEnergy = 250;
  b.energy = 250;
  b.energyRechargeRate = 4;
  a.ownerId = 3;
  a.speed = 80.125;
  // Every group of the steering record away from its default (plan 14-08).
  a.steer.flightRoll = 0.75;
  a.steer.flightPitch = -0.5;
  a.steer.stickRoll = 1.25;
  a.steer.stickPitch = -1.5;
  a.steer.accuracy = 3.5;
  a.steer.frustration = 2.25;
  a.steer.successFactor = -0.125;
  a.steer.pitchingOver = true;
  a.steer.jink = vec(0.5, -0.25, 0);
  a.steer.proximityAlert = b.id;
  a.steer.escortSlot = 3;
  // A curve started early in a world: negative ticks inside the signed domain.
  a.steer.trackingCount = 4;
  a.steer.trackingTicks = [10, -50, -110, -170];
  a.steer.trackingPositions = [
    vec(1, 2, 3),
    vec(-4, 5.5, 6),
    vec(7, 8, -9.25),
    vec(0, 0, 1e6),
  ];
  a.steer.saved = {
    behaviour: "FLY_TO_DESTINATION",
    targetId: c.id,
    desiredRange: 250.5,
    desiredSpeed: 40,
    destination: vec(10, -20, 30),
  };
  a.steer.entryPending = true;
  b.steer.accuracy = -2;
  b.steer.escortSlot = 15;
  b.orientation = quat(0.5, 0.5, 0.5, 0.5);
  c.position = vec(-42.5, 0.25, 1e6);
  // The v4 fields (Phase 15, FOUND-18) away from their pristine values.
  a.velocity = vec(1.5, -2.25, 0);
  a.weapon = {
    temperature: 12.5,
    lastShotTick: 6,
    missedShots: 2,
    aftTemperature: 0,
    portTemperature: 0,
    starboardTemperature: 0,
    loadedFacing: "fore",
  };
  a.cargo = 7;
  // The v5 fields (Phase 21, FOUND-20) away from their pristine values.
  a.bounty = 300;
  a.role = "police-witchpoint-patrol";
  a.groupId = b.id;
  a.cargoKind = 4;
  a.podCommodity = "gem_stones";
  a.podAmount = 34;
  a.fuel = 7;
  a.homeSystem = 12;
  a.destinationSystem = 255;
  a.hasInjectors = true;
  a.fuelAccumulator = 0.25;
  a.weapon.aftTemperature = 3.5;
  a.weapon.portTemperature = 4.25;
  a.weapon.starboardTemperature = 5.125;
  a.weaponTypes = {
    fore: null,
    aft: "EQ_WEAPON_BEAM_LASER",
    port: "EQ_WEAPON_NONE",
    starboard: null,
  };
  a.markedForFines = true;
  const gone = spawnOk(world, shipInit(3, null), 10);
  killEntity(world, gone.id);
  commitWorld(world);
  return world;
}

/** The JSON text of a snapshot, parsed back: what the save path will see. */
function jsonOf(world: World): Plain {
  return JSON.parse(JSON.stringify(snapshotWorld(world))) as Plain;
}

/** The reason `snapshotWorld` refuses `world`, or "accepted". */
function captureReasonOf(world: World): SnapshotErrorReason | "accepted" {
  try {
    snapshotWorld(world);
    return "accepted";
  } catch (error) {
    if (error instanceof SnapshotError) return error.reason;
    throw error;
  }
}

function reasonOf(input: unknown): SnapshotErrorReason | "accepted" {
  try {
    parseWorldSnapshot(input);
    return "accepted";
  } catch (error) {
    if (error instanceof SnapshotError) return error.reason;
    throw error;
  }
}

function getAt(root: unknown, path: string): unknown {
  let node = root;
  if (path === "") return node;
  for (const key of path.split(".")) node = (node as Plain)[key];
  return node;
}

function setAt(root: unknown, path: string, value: unknown): void {
  const keys = path.split(".");
  const last = keys[keys.length - 1] as string;
  (getAt(root, keys.slice(0, -1).join(".")) as Plain)[last] = value;
}

/** An own `key` made by JSON.parse, the way a hostile save would carry it. */
function withOwnKey(target: unknown, key: string): void {
  const source = JSON.parse(`{"${key}": 1}`) as Plain;
  Object.defineProperty(
    target as object,
    key,
    Object.getOwnPropertyDescriptor(source, key) as PropertyDescriptor,
  );
}

function hashOf(world: World, id: number): string | undefined {
  return entityHashes(world).find(([entityId]) => entityId === id)?.[1];
}

type Mutator = (snapshot: Plain) => void;

const set =
  (path: string, value: unknown): Mutator =>
  (snapshot) => {
    setAt(snapshot, path, value);
  };

// ---------------------------------------------------------------------------
// The parser's rejection table

const E0 = "entities.0";
const NAV = `${E0}.nav`;
const AI = `${E0}.ai`;
const STEER = `${E0}.steer`;
const VEL = `${E0}.velocity`;
const WPN = `${E0}.weapon`;
const PARAMS = `${AI}.params`;

function manyEntities(count: number): Mutator {
  return (snapshot) => {
    const first = JSON.stringify(getAt(snapshot, E0));
    snapshot.entities = Array.from({ length: count }, (_, i) => {
      const entity = JSON.parse(first) as Plain;
      entity.id = 101 + i;
      return entity;
    });
    snapshot.nextId = 101 + count;
  };
}

const REJECTIONS: readonly (readonly [string, Mutator, SnapshotErrorReason])[] =
  [
    // The root and the format.
    ["a wrong format tag", set("format", "other"), "format"],
    // Version 1 lacks the energy bank (Phase 13, CBT-07): its shape is refused.
    ["version 1", set("version", 1), "version"],
    // Version 2 lacks the steering record (Phase 14, AI-01): its shape is refused.
    ["version 2", set("version", 2), "version"],
    // Version 3 lacks velocity, weapon, cargo and staticHealth (Phase 15, FOUND-18).
    ["version 3", set("version", 3), "version"],
    // Version 4 lacks the v5 entity field set (Phase 21, FOUND-20): refused.
    ["version 4", set("version", 4), "version"],
    // Version 5 lacks the v6 entity field set (Phase 27, FOUND-21): refused.
    ["version 5", set("version", 5), "version"],
    // Version 6 lacks the v7 field set (Phase 34, FOUND-23): refused.
    ["version 6", set("version", 6), "version"],
    ["version 8", set("version", 8), "version"],
    ["worldSeed 1.5", set("worldSeed", 1.5), "world-seed"],
    ["worldSeed -1", set("worldSeed", -1), "world-seed"],
    ["worldSeed 2 ** 32", set("worldSeed", 2 ** 32), "world-seed"],
    ["worldSeed null (a NaN after JSON)", set("worldSeed", null), "world-seed"],
    ["nextId 2 ** 32 + 1", set("nextId", 2 ** 32 + 1), "next-id"],
    ["nextId 101.5", set("nextId", 101.5), "next-id"],
    ["nextId 2 ** 53 + 3", set("nextId", 2 ** 53 + 3), "next-id"],
    ["nextId 100", set("nextId", 100), "next-id"],
    ["nextId equal to the highest id", set("nextId", 103), "next-id"],
    ["entities missing", (s) => void delete s.entities, "entities"],
    ["entities not an array", set("entities", {}), "entities"],
    [
      "more than MAX_ENTITIES entities",
      manyEntities(MAX_ENTITIES + 1),
      "too-many-entities",
    ],
    ["world rng 2 ** 32", set("rng", 2 ** 32), "stream"],
    ["world rng -1", set("rng", -1), "stream"],
    ["aiDropped 2 ** 32", set("aiDropped", 2 ** 32), "counter"],
    ["aiDropped 1.5", set("aiDropped", 1.5), "counter"],
    ["an unknown root key", set("extra", 1), "unknown-key"],
    // The static health (Phase 15, FOUND-18, D-08). `asObject` refuses the
    // absent root key as not-object, and the parser does not check presence first.
    ["staticHealth missing", (s) => void delete s.staticHealth, "not-object"],
    ["staticHealth null", set("staticHealth", null), "not-object"],
    [
      "an unknown staticHealth key",
      set("staticHealth.extra", 1),
      "unknown-key",
    ],
    [
      "staticHealth.station over STATION_MAX_ENERGY",
      set("staticHealth.station", STATION_MAX_ENERGY + 1),
      "magnitude",
    ],
    [
      "staticHealth.witchpoint over BUOY_MAX_ENERGY",
      set("staticHealth.witchpoint", BUOY_MAX_ENERGY + 1),
      "magnitude",
    ],
    ["staticHealth.navBuoy -1", set("staticHealth.navBuoy", -1), "range"],
    [
      "staticHealth.witchpoint NaN",
      set("staticHealth.witchpoint", Number.NaN),
      "non-finite",
    ],
    [
      "staticHealth.station null (a NaN after JSON)",
      set("staticHealth.station", null),
      "non-finite",
    ],
    [
      "staticHealth.navBuoy as a string",
      set("staticHealth.navBuoy", "250"),
      "type",
    ],
    [
      "staticHealth.station missing",
      (s) => void delete (getAt(s, "staticHealth") as Plain).station,
      "type",
    ],
    // Entity ids.
    [
      "ids 102 then 101",
      (s) => {
        setAt(s, `${E0}.id`, 102);
        setAt(s, "entities.1.id", 101);
      },
      "entity-order",
    ],
    ["id 101 twice", set("entities.1.id", 101), "entity-order"],
    ["id 100", set(`${E0}.id`, 100), "entity-id"],
    ["id 101.5", set(`${E0}.id`, 101.5), "entity-id"],
    ["id 2 ** 53", set(`${E0}.id`, 2 ** 53), "entity-id"],
    ["id 2 ** 32", set(`${E0}.id`, 2 ** 32), "entity-id"],
    // Number slots.
    [
      "position.x null (a NaN after JSON)",
      set(`${E0}.position.x`, null),
      "non-finite",
    ],
    ["position.x NaN", set(`${E0}.position.x`, Number.NaN), "non-finite"],
    [
      "position.y Infinity",
      set(`${E0}.position.y`, Number.POSITIVE_INFINITY),
      "non-finite",
    ],
    ["position.x as a string", set(`${E0}.position.x`, "1"), "type"],
    ["position.x 1e308", set(`${E0}.position.x`, 1e308), "magnitude"],
    ["position.z -1e13", set(`${E0}.position.z`, -1e13), "magnitude"],
    ["radius null", set(`${E0}.radius`, null), "non-finite"],
    ["radius 1e308", set(`${E0}.radius`, 1e308), "magnitude"],
    ["radius 0", set(`${E0}.radius`, 0), "range"],
    ["radius -1", set(`${E0}.radius`, -1), "range"],
    ["speed -1", set(`${E0}.speed`, -1), "range"],
    ["nav.desiredSpeed -1", set(`${NAV}.desiredSpeed`, -1), "range"],
    ["nav.desiredRange -1", set(`${NAV}.desiredRange`, -1), "range"],
    ["nav.desiredRange 1e13", set(`${NAV}.desiredRange`, 1e13), "magnitude"],
    ["nav.destination.y null", set(`${NAV}.destination.y`, null), "non-finite"],
    ["nav.destination.x 1e13", set(`${NAV}.destination.x`, 1e13), "magnitude"],
    // Orientation.
    [
      "a zero quaternion",
      set(`${E0}.orientation`, { w: 0, x: 0, y: 0, z: 0 }),
      "quaternion",
    ],
    [
      "an underflowed quaternion",
      set(`${E0}.orientation`, { w: 1e-200, x: 1e-200, y: 1e-200, z: 1e-200 }),
      "quaternion",
    ],
    [
      "a subnormal quaternion w 1e-160",
      set(`${E0}.orientation`, { w: 1e-160, x: 0, y: 0, z: 0 }),
      "quaternion",
    ],
    [
      "a subnormal quaternion w 3e-161",
      set(`${E0}.orientation`, { w: 3e-161, x: 0, y: 0, z: 0 }),
      "quaternion",
    ],
    [
      "a non-unit quaternion",
      set(`${E0}.orientation`, { w: 2, x: 0, y: 0, z: 0 }),
      "quaternion",
    ],
    [
      "an overflowing quaternion",
      set(`${E0}.orientation`, { w: 1e200, x: 1e200, y: 0, z: 0 }),
      "quaternion",
    ],
    [
      "a quaternion component null",
      set(`${E0}.orientation.w`, null),
      "non-finite",
    ],
    // Counters, timers and streams.
    ["wakeTick -1", set(`${AI}.wakeTick`, -1), "counter"],
    ["wakeTick 1.5", set(`${AI}.wakeTick`, 1.5), "counter"],
    ["wakeTick 2 ** 32", set(`${AI}.wakeTick`, 2 ** 32), "counter"],
    ["nextThinkTick 2 ** 32", set(`${AI}.nextThinkTick`, 2 ** 32), "counter"],
    ["repairs 1e13", set(`${E0}.repairs`, 1e13), "counter"],
    ["repairs 2 ** 32", set(`${E0}.repairs`, 2 ** 32), "counter"],
    // The energy bank (CBT-07): strict keys, bounded limits.
    [
      "energy missing",
      (s) => void delete (getAt(s, E0) as Plain).energy,
      "type",
    ],
    [
      "maxEnergy missing",
      (s) => void delete (getAt(s, E0) as Plain).maxEnergy,
      "type",
    ],
    [
      "energyRechargeRate missing",
      (s) => void delete (getAt(s, E0) as Plain).energyRechargeRate,
      "type",
    ],
    ["energy null (a NaN after JSON)", set(`${E0}.energy`, null), "non-finite"],
    ["energy NaN", set(`${E0}.energy`, Number.NaN), "non-finite"],
    ["energy as a string", set(`${E0}.energy`, "60"), "type"],
    ["energy -1", set(`${E0}.energy`, -1), "range"],
    ["energy above its own maxEnergy", set(`${E0}.energy`, 85.5), "magnitude"],
    [
      "maxEnergy Infinity",
      set(`${E0}.maxEnergy`, Number.POSITIVE_INFINITY),
      "non-finite",
    ],
    ["maxEnergy -1", set(`${E0}.maxEnergy`, -1), "range"],
    [
      "maxEnergy over MAX_ENTITY_ENERGY",
      set(`${E0}.maxEnergy`, MAX_ENTITY_ENERGY + 1),
      "magnitude",
    ],
    [
      "energyRechargeRate null",
      set(`${E0}.energyRechargeRate`, null),
      "non-finite",
    ],
    ["energyRechargeRate -1", set(`${E0}.energyRechargeRate`, -1), "range"],
    [
      "energyRechargeRate over MAX_ENERGY_RECHARGE_RATE",
      set(`${E0}.energyRechargeRate`, MAX_ENERGY_RECHARGE_RATE + 1),
      "magnitude",
    ],
    // The steering record (AI-01, plan 14-08): strict keys, bounded limits, the
    // tracking curve's count and order.
    [
      "steer missing",
      (s) => void delete (getAt(s, E0) as Plain).steer,
      "not-object",
    ],
    ["steer null", set(STEER, null), "not-object"],
    ["an unknown steer key", set(`${STEER}.extra`, 1), "unknown-key"],
    [
      "flightRoll missing",
      (s) => void delete (getAt(s, STEER) as Plain).flightRoll,
      "type",
    ],
    [
      "flightRoll null (a NaN after JSON)",
      set(`${STEER}.flightRoll`, null),
      "non-finite",
    ],
    ["flightPitch NaN", set(`${STEER}.flightPitch`, Number.NaN), "non-finite"],
    ["stickRoll as a string", set(`${STEER}.stickRoll`, "1"), "type"],
    [
      "stickPitch over MAX_STEER_RATE",
      set(`${STEER}.stickPitch`, MAX_STEER_RATE + 1),
      "magnitude",
    ],
    [
      "flightRoll under -MAX_STEER_RATE",
      set(`${STEER}.flightRoll`, -MAX_STEER_RATE - 1),
      "magnitude",
    ],
    ["accuracy 11", set(`${STEER}.accuracy`, 11), "range"],
    ["accuracy -6", set(`${STEER}.accuracy`, -6), "range"],
    ["accuracy -99", set(`${STEER}.accuracy`, -99), "range"],
    ["accuracy null", set(`${STEER}.accuracy`, null), "non-finite"],
    ["frustration -1", set(`${STEER}.frustration`, -1), "range"],
    [
      "frustration over MAX_FRUSTRATION",
      set(`${STEER}.frustration`, MAX_FRUSTRATION + 1),
      "magnitude",
    ],
    [
      "successFactor over the magnitude cap",
      set(`${STEER}.successFactor`, MAX_ENTITY_MAGNITUDE * 10),
      "magnitude",
    ],
    ["pitchingOver 1", set(`${STEER}.pitchingOver`, 1), "type"],
    ["entryPending null", set(`${STEER}.entryPending`, null), "type"],
    ["jink.x null", set(`${STEER}.jink.x`, null), "non-finite"],
    ["an unknown jink key", set(`${STEER}.jink.extra`, 1), "unknown-key"],
    [
      "proximityAlert 2 ** 32",
      set(`${STEER}.proximityAlert`, 2 ** 32),
      "counter",
    ],
    ["proximityAlert -1", set(`${STEER}.proximityAlert`, -1), "counter"],
    ["escortSlot 16", set(`${STEER}.escortSlot`, MAX_ESCORT_SLOT + 1), "range"],
    ["escortSlot -1", set(`${STEER}.escortSlot`, -1), "range"],
    ["escortSlot 1.5", set(`${STEER}.escortSlot`, 1.5), "range"],
    ["escortSlot as a string", set(`${STEER}.escortSlot`, "3"), "type"],
    ["trackingCount 1", set(`${STEER}.trackingCount`, 1), "range"],
    ["trackingCount 2", set(`${STEER}.trackingCount`, 2), "range"],
    ["trackingCount 3", set(`${STEER}.trackingCount`, 3), "range"],
    ["trackingCount 5", set(`${STEER}.trackingCount`, 5), "range"],
    ["trackingCount -1", set(`${STEER}.trackingCount`, -1), "range"],
    ["trackingCount 4.5", set(`${STEER}.trackingCount`, 4.5), "range"],
    [
      "a tracking tick beyond the signed domain",
      set(`${STEER}.trackingTicks`, [10, -50, -110, -MAX_UINT32 - 1]),
      "magnitude",
    ],
    [
      "a tracking tick above the signed domain",
      set(`${STEER}.trackingTicks`, [MAX_UINT32 + 1, -50, -110, -170]),
      "magnitude",
    ],
    [
      "a non-integer tracking tick",
      set(`${STEER}.trackingTicks`, [10, -50.5, -110, -170]),
      "counter",
    ],
    [
      "a null tracking tick (a NaN after JSON)",
      set(`${STEER}.trackingTicks`, [10, null, -110, -170]),
      "non-finite",
    ],
    [
      "tracking ticks with only three samples",
      set(`${STEER}.trackingTicks`, [10, -50, -110]),
      "type",
    ],
    [
      "tracking ticks with five samples",
      set(`${STEER}.trackingTicks`, [10, -50, -110, -170, -230]),
      "type",
    ],
    ["tracking ticks not an array", set(`${STEER}.trackingTicks`, {}), "type"],
    [
      "a count of 4 with two equal ticks",
      set(`${STEER}.trackingTicks`, [10, -50, -50, -170]),
      "range",
    ],
    [
      "a count of 4 with increasing ticks",
      set(`${STEER}.trackingTicks`, [-170, -110, -50, 10]),
      "range",
    ],
    [
      "a count of 4 with all ticks equal",
      set(`${STEER}.trackingTicks`, [5, 5, 5, 5]),
      "range",
    ],
    [
      "a count of 0 with a stale tick",
      (s) => {
        setAt(s, `${STEER}.trackingCount`, 0);
      },
      "range",
    ],
    [
      "tracking positions with three samples",
      set(`${STEER}.trackingPositions`, [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
      ]),
      "type",
    ],
    [
      "a tracking position component over the magnitude cap",
      set(`${STEER}.trackingPositions.2.z`, 1e13),
      "magnitude",
    ],
    [
      "an unknown tracking position key",
      set(`${STEER}.trackingPositions.0.extra`, 1),
      "unknown-key",
    ],
    ["saved not an object", set(`${STEER}.saved`, 5), "not-object"],
    ["an unknown saved key", set(`${STEER}.saved.extra`, 1), "unknown-key"],
    [
      "saved behaviour WARP",
      set(`${STEER}.saved.behaviour`, "WARP"),
      "vocabulary",
    ],
    [
      "saved behaviour constructor",
      set(`${STEER}.saved.behaviour`, "constructor"),
      "vocabulary",
    ],
    [
      "saved targetId 2 ** 32",
      set(`${STEER}.saved.targetId`, 2 ** 32),
      "counter",
    ],
    ["saved desiredRange -1", set(`${STEER}.saved.desiredRange`, -1), "range"],
    [
      "saved desiredSpeed over the magnitude cap",
      set(`${STEER}.saved.desiredSpeed`, 1e13),
      "magnitude",
    ],
    [
      "saved destination.y null",
      set(`${STEER}.saved.destination.y`, null),
      "non-finite",
    ],
    [
      "saved missing a field",
      (s) => void delete (getAt(s, `${STEER}.saved`) as Plain).destination,
      "not-object",
    ],
    // The v4 entity fields (Phase 15, FOUND-18).
    ["velocity null", set(VEL, null), "not-object"],
    [
      "velocity missing",
      (s) => void delete (getAt(s, E0) as Plain).velocity,
      "not-object",
    ],
    ["an unknown velocity key", set(`${VEL}.extra`, 1), "unknown-key"],
    [
      "velocity.x over MAX_ENTITY_VELOCITY",
      set(`${VEL}.x`, MAX_ENTITY_VELOCITY + 1),
      "magnitude",
    ],
    [
      "velocity.z under -MAX_ENTITY_VELOCITY",
      set(`${VEL}.z`, -MAX_ENTITY_VELOCITY - 1),
      "magnitude",
    ],
    ["velocity.y null (a NaN after JSON)", set(`${VEL}.y`, null), "non-finite"],
    ["velocity.x NaN", set(`${VEL}.x`, Number.NaN), "non-finite"],
    ["velocity.x as a string", set(`${VEL}.x`, "1"), "type"],
    ["weapon null", set(WPN, null), "not-object"],
    [
      "weapon missing",
      (s) => void delete (getAt(s, E0) as Plain).weapon,
      "not-object",
    ],
    ["an unknown weapon key", set(`${WPN}.extra`, 1), "unknown-key"],
    // The loaded facing (plan 23.1-04, T-23.1-08): one of the four facings.
    [
      "weapon.loadedFacing an unknown facing",
      set(`${WPN}.loadedFacing`, "up"),
      "vocabulary",
    ],
    [
      "weapon.loadedFacing upper case",
      set(`${WPN}.loadedFacing`, "AFT"),
      "vocabulary",
    ],
    [
      "weapon.loadedFacing a prototype name",
      set(`${WPN}.loadedFacing`, "__proto__"),
      "vocabulary",
    ],
    [
      "weapon.loadedFacing a number",
      set(`${WPN}.loadedFacing`, 1),
      "vocabulary",
    ],
    [
      "weapon.loadedFacing null",
      set(`${WPN}.loadedFacing`, null),
      "vocabulary",
    ],
    [
      "weapon.loadedFacing an array",
      set(`${WPN}.loadedFacing`, ["aft"]),
      "vocabulary",
    ],
    // The odometer (plan 23.1-08, T-23.1-15): optional, finite, not negative.
    ["odometer -1", set(`${E0}.odometer`, -1), "range"],
    ["odometer -0.5", set(`${E0}.odometer`, -0.5), "range"],
    [
      "odometer null (a NaN after JSON)",
      set(`${E0}.odometer`, null),
      "non-finite",
    ],
    ["odometer NaN", set(`${E0}.odometer`, Number.NaN), "non-finite"],
    [
      "odometer infinite",
      set(`${E0}.odometer`, Number.POSITIVE_INFINITY),
      "non-finite",
    ],
    ["odometer as a string", set(`${E0}.odometer`, "25000"), "type"],
    // The hold deltas (plan 24-06): the first ship spawned with 7 pods.
    ["holdDumped -1", set(`${E0}.holdDumped`, -1), "range"],
    ["holdDumped over the spawn count", set(`${E0}.holdDumped`, 8), "range"],
    ["holdDumped 1.5", set(`${E0}.holdDumped`, 1.5), "range"],
    ["holdDumped as a string", set(`${E0}.holdDumped`, "1"), "type"],
    ["holdScooped as an object", set(`${E0}.holdScooped`, {}), "type"],
    [
      "holdScooped past the cargo cap",
      set(
        `${E0}.holdScooped`,
        Array.from({ length: MAX_ENTITY_CARGO - 7 + 1 }, () => ({
          commodity: "food",
          amount: 1,
        })),
      ),
      "range",
    ],
    [
      "a scooped pod that is null",
      set(`${E0}.holdScooped`, [null]),
      "not-object",
    ],
    [
      "a scooped pod with an unknown key",
      set(`${E0}.holdScooped`, [{ commodity: "food", amount: 1, extra: 0 }]),
      "unknown-key",
    ],
    [
      "a scooped pod with an empty commodity",
      set(`${E0}.holdScooped`, [{ commodity: "", amount: 1 }]),
      "string",
    ],
    [
      "a scooped pod with an illegal commodity",
      set(`${E0}.holdScooped`, [{ commodity: "Food", amount: 1 }]),
      "string",
    ],
    [
      "a scooped pod with no amount",
      set(`${E0}.holdScooped`, [{ commodity: "food", amount: 0 }]),
      "range",
    ],
    [
      "a scooped pod over MAX_POD_AMOUNT",
      set(`${E0}.holdScooped`, [
        { commodity: "food", amount: MAX_POD_AMOUNT + 1 },
      ]),
      "range",
    ],
    // The dump schedule (plan 24-12): ascending ticks, and the last dump's tick.
    ["dumpDue as an object", set(`${E0}.dumpDue`, {}), "type"],
    ["dumpDue descending", set(`${E0}.dumpDue`, [20, 10]), "range"],
    [
      "dumpDue over MAX_NPC_DUMP_QUEUE",
      set(`${E0}.dumpDue`, dueTicks(MAX_NPC_DUMP_QUEUE + 1)),
      "range",
    ],
    ["a due tick of -1", set(`${E0}.dumpDue`, [-1]), "counter"],
    ["a due tick of 1.5", set(`${E0}.dumpDue`, [1.5]), "counter"],
    ["a due tick of null", set(`${E0}.dumpDue`, [null]), "counter"],
    ["lastDumpTick -1", set(`${E0}.lastDumpTick`, -1), "counter"],
    ["lastDumpTick NaN", set(`${E0}.lastDumpTick`, Number.NaN), "counter"],
    ["lastDumpTick as a string", set(`${E0}.lastDumpTick`, "9"), "counter"],
    // The missile load (FOUND-23, D-10; T-34-04, T-34-05): an array of at most
    // MAX_ENTITY_MISSILES keys of MISSILE_KEYS, exactly as spelled.
    ["missiles as a count", set(`${E0}.missiles`, 2), "type"],
    ["missiles as an object", set(`${E0}.missiles`, {}), "type"],
    ["missiles null", set(`${E0}.missiles`, null), "type"],
    [
      "missiles over MAX_ENTITY_MISSILES",
      set(`${E0}.missiles`, missileLoad(MAX_ENTITY_MISSILES + 1)),
      "range",
    ],
    ["an unknown missile key", set(`${E0}.missiles`, ["EQ_MINE"]), "range"],
    [
      "an unknown key after a known one",
      set(`${E0}.missiles`, ["EQ_MISSILE", "EQ_QC_MINE"]),
      "range",
    ],
    [
      "a lower-case missile key",
      set(`${E0}.missiles`, ["eq_missile"]),
      "range",
    ],
    ["a missile key that is a number", set(`${E0}.missiles`, [1]), "range"],
    ["a missile key that is null", set(`${E0}.missiles`, [null]), "range"],
    // The next launch tick and the E.C.M. fitting (FOUND-23, D-09).
    ["nextMissileTick -1", set(`${E0}.nextMissileTick`, -1), "counter"],
    ["nextMissileTick 1.5", set(`${E0}.nextMissileTick`, 1.5), "counter"],
    [
      "nextMissileTick 2^32",
      set(`${E0}.nextMissileTick`, MAX_UINT32 + 1),
      "counter",
    ],
    [
      "nextMissileTick NaN",
      set(`${E0}.nextMissileTick`, Number.NaN),
      "counter",
    ],
    [
      "nextMissileTick as a string",
      set(`${E0}.nextMissileTick`, "4800"),
      "counter",
    ],
    ["nextMissileTick null", set(`${E0}.nextMissileTick`, null), "counter"],
    ["hasEcm 1", set(`${E0}.hasEcm`, 1), "type"],
    ["hasEcm null", set(`${E0}.hasEcm`, null), "type"],
    ["hasEcm as a string", set(`${E0}.hasEcm`, "true"), "type"],
    // The lamps (plan 25-07, T-25-17): optional, a boolean.
    ["lightsActive 1", set(`${E0}.lightsActive`, 1), "type"],
    ["lightsActive null", set(`${E0}.lightsActive`, null), "type"],
    ["lightsActive as a string", set(`${E0}.lightsActive`, "true"), "type"],
    [
      "weapon.temperature over MAX_WEAPON_TEMPERATURE",
      set(`${WPN}.temperature`, MAX_WEAPON_TEMPERATURE + 1),
      "magnitude",
    ],
    ["weapon.temperature -1", set(`${WPN}.temperature`, -1), "range"],
    [
      "weapon.temperature NaN",
      set(`${WPN}.temperature`, Number.NaN),
      "non-finite",
    ],
    ["weapon.lastShotTick 1.5", set(`${WPN}.lastShotTick`, 1.5), "counter"],
    ["weapon.lastShotTick -1", set(`${WPN}.lastShotTick`, -1), "counter"],
    ["weapon.missedShots -1", set(`${WPN}.missedShots`, -1), "counter"],
    ["weapon.missedShots 1.5", set(`${WPN}.missedShots`, 1.5), "counter"],
    [
      "weapon.missedShots 2 ** 32",
      set(`${WPN}.missedShots`, 2 ** 32),
      "counter",
    ],
    [
      "cargo over MAX_ENTITY_CARGO",
      set(`${E0}.cargo`, MAX_ENTITY_CARGO + 1),
      "magnitude",
    ],
    ["cargo 1.5", set(`${E0}.cargo`, 1.5), "counter"],
    ["cargo -1", set(`${E0}.cargo`, -1), "counter"],
    [
      "cargo missing",
      (s) => void delete (getAt(s, E0) as Plain).cargo,
      "counter",
    ],
    ["spawnTick 2 ** 32", set(`${E0}.spawnTick`, 2 ** 32), "counter"],
    ["ownerId 2 ** 32", set(`${E0}.ownerId`, 2 ** 32), "counter"],
    ["nav.targetId 2 ** 32", set(`${NAV}.targetId`, 2 ** 32), "counter"],
    ["rng.ai -1", set(`${E0}.rng.ai`, -1), "stream"],
    ["rng.ai 2 ** 32", set(`${E0}.rng.ai`, 2 ** 32), "stream"],
    ["rng.combat 2 ** 32", set(`${E0}.rng.combat`, 2 ** 32), "stream"],
    // Closed vocabularies.
    ["kind planet", set(`${E0}.kind`, "planet"), "vocabulary"],
    ["kind constructor", set(`${E0}.kind`, "constructor"), "vocabulary"],
    ["scanClass CLASS_FOO", set(`${E0}.scanClass`, "CLASS_FOO"), "vocabulary"],
    ["behaviour WARP", set(`${NAV}.behaviour`, "WARP"), "vocabulary"],
    ["aiKey trader", set(`${AI}.aiKey`, "trader"), "vocabulary"],
    // Strings and params.
    ["an empty specKey", set(`${E0}.specKey`, ""), "string"],
    [
      "a specKey over the string cap",
      set(`${E0}.specKey`, "k".repeat(MAX_SNAPSHOT_STRING_LENGTH + 1)),
      "string",
    ],
    [
      "a param string over the string cap",
      set(`${PARAMS}.label`, "k".repeat(MAX_SNAPSHOT_STRING_LENGTH + 1)),
      "string",
    ],
    [
      "a param key over the string cap",
      set(`${PARAMS}.${"k".repeat(MAX_SNAPSHOT_STRING_LENGTH + 1)}`, 1),
      "string",
    ],
    ["an empty param key", set(`${PARAMS}.`, 1), "string"],
    [
      "a param array over the length cap",
      set(
        `${PARAMS}.list`,
        Array.from({ length: MAX_SNAPSHOT_PARAM_LENGTH + 1 }, () => 1),
      ),
      "param",
    ],
    [
      "a param array element string over the cap",
      set(`${PARAMS}.list`, ["k".repeat(MAX_SNAPSHOT_STRING_LENGTH + 1)]),
      "string",
    ],
    [
      "more than MAX_AI_PARAMS_KEYS keys",
      (s) => {
        const params: Plain = {};
        for (let i = 0; i < MAX_AI_PARAMS_KEYS + 1; i += 1)
          params[`k${String(i)}`] = i;
        setAt(s, PARAMS, params);
      },
      "param",
    ],
    ["a nested object param", set(`${PARAMS}.nested`, { a: 1 }), "param"],
    ["a nested array param", set(`${PARAMS}.nested`, [[1]]), "param"],
    [
      "an object inside a param array",
      set(`${PARAMS}.list`, [{ a: 1 }]),
      "param",
    ],
    ["an array inside a param array", set(`${PARAMS}.list`, [[1]]), "param"],
    [
      "a null element in a param array",
      set(`${PARAMS}.list`, [1, null]),
      "param",
    ],
    [
      "a true element in a param array",
      set(`${PARAMS}.list`, [1, true]),
      "param",
    ],
    [
      "a false element in a param array",
      set(`${PARAMS}.list`, [false]),
      "param",
    ],
    [
      "a NaN element in a param array",
      set(`${PARAMS}.list`, [Number.NaN]),
      "non-finite",
    ],
    [
      "a param number over the magnitude cap",
      set(`${PARAMS}.gain`, 1e13),
      "magnitude",
    ],
    [
      "a NaN scalar param (in process)",
      set(`${PARAMS}.gain`, Number.NaN),
      "non-finite",
    ],
    // Unknown keys at every object level.
    ["an unknown entity key", set(`${E0}.extra`, 1), "unknown-key"],
    ["an unknown position key", set(`${E0}.position.extra`, 1), "unknown-key"],
    [
      "an unknown orientation key",
      set(`${E0}.orientation.extra`, 1),
      "unknown-key",
    ],
    ["an unknown rng key", set(`${E0}.rng.extra`, 1), "unknown-key"],
    ["an unknown nav key", set(`${NAV}.extra`, 1), "unknown-key"],
    [
      "an unknown nav.destination key",
      set(`${NAV}.destination.extra`, 1),
      "unknown-key",
    ],
    ["an unknown ai key", set(`${AI}.extra`, 1), "unknown-key"],
    // Missing objects.
    [
      "position missing",
      (s) => void delete (getAt(s, E0) as Plain).position,
      "not-object",
    ],
    ["nav not an object", set(NAV, []), "not-object"],
    ["ai as a number", set(AI, 5), "not-object"],
    ["params as an array", set(PARAMS, []), "not-object"],
  ];

const FORBIDDEN_LEVELS = [
  "",
  "staticHealth",
  E0,
  `${E0}.position`,
  `${E0}.orientation`,
  `${E0}.rng`,
  NAV,
  `${NAV}.destination`,
  AI,
  PARAMS,
  STEER,
  VEL,
  WPN,
  `${STEER}.jink`,
  `${STEER}.saved`,
  `${STEER}.saved.destination`,
  `${STEER}.trackingPositions.0`,
] as const;

describe("parseWorldSnapshot rejections", () => {
  it("accepts the unmodified rich snapshot", () => {
    expect(reasonOf(jsonOf(richWorld()))).toBe("accepted");
  });

  it("has at least twenty rows", () => {
    expect(REJECTIONS.length).toBeGreaterThanOrEqual(20);
  });

  it.each(REJECTIONS.map((row) => [...row]))(
    "rejects %s with its own reason",
    (_name, mutate, reason) => {
      const snapshot = jsonOf(richWorld());
      mutate(snapshot);
      expect(reasonOf(snapshot)).toBe(reason);
      // restoreWorld validates through the parser, so it refuses the same input.
      expect(() => restoreWorld(snapshot as unknown as WorldSnapshot)).toThrow(
        SnapshotError,
      );
    },
  );

  it.each([null, 42, "text", true, []])(
    "rejects the non-object input %j as not-object",
    (input) => {
      expect(reasonOf(input)).toBe("not-object");
    },
  );

  const forbiddenRows = FORBIDDEN_LEVELS.flatMap((level) =>
    ["__proto__", "constructor", "prototype"].map(
      (key) => [level === "" ? "root" : level, key] as const,
    ),
  );
  it.each(forbiddenRows.map((row) => [...row]))(
    "rejects an own %s key named %s as forbidden-key",
    (level, key) => {
      const snapshot = jsonOf(richWorld());
      withOwnKey(getAt(snapshot, level === "root" ? "" : level), key);
      expect(reasonOf(snapshot)).toBe("forbidden-key");
    },
  );

  it("rejects an own __proto__ key in a whole JSON text", () => {
    const text = JSON.stringify(jsonOf(richWorld())).replace(
      '"format"',
      '"__proto__":{"polluted":true},"format"',
    );
    const input = JSON.parse(text) as unknown;
    expect(reasonOf(input)).toBe("forbidden-key");
    expect(({} as Plain).polluted).toBeUndefined();
  });

  it("rejects a tampered snapshot passed straight to restoreWorld", () => {
    for (const mutate of [set(`${E0}.id`, 101.5), set(`${E0}.radius`, -1)]) {
      const snapshot = jsonOf(richWorld());
      mutate(snapshot);
      expect(() => restoreWorld(snapshot as unknown as WorldSnapshot)).toThrow(
        SnapshotError,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// Acceptance rows

describe("parseWorldSnapshot acceptance", () => {
  it("accepts a quaternion within QUAT_UNIT_TOLERANCE and keeps it exactly", () => {
    const snapshot = jsonOf(richWorld());
    const orientation = { w: 1 + 2.5e-10, x: 0, y: 0, z: 0 };
    setAt(snapshot, `${E0}.orientation`, orientation);
    expect(reasonOf(snapshot)).toBe("accepted");
    const restored = restoreWorld(snapshot as unknown as WorldSnapshot);
    expect(restored.store.live[0]?.orientation).toEqual(orientation);
  });

  it("accepts scalar params null, true and false and a mixed array", () => {
    const snapshot = jsonOf(richWorld());
    const params = getAt(snapshot, PARAMS) as Plain;
    params.a = null;
    params.b = true;
    params.c = false;
    params.mixed = [1, "x"];
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(JSON.stringify(snapshot)) as unknown),
    );
    const restoredParams = aiOf(restored.store.live[0] as Entity).params;
    expect(restoredParams.a).toBeNull();
    expect(restoredParams.b).toBe(true);
    expect(restoredParams.c).toBe(false);
    expect(restoredParams.mixed).toEqual([1, "x"]);
  });

  it("accepts a JSON text whose scalar param is null and restores that null", () => {
    const snapshot = jsonOf(richWorld());
    expect(getAt(snapshot, `${PARAMS}.nothing`)).toBeNull();
    const text = JSON.stringify(snapshot);
    expect(text).toContain('"nothing":null');
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    expect(aiOf(restored.store.live[0] as Entity).params.nothing).toBeNull();
  });

  it("accepts nextId 2 ** 32 with an entity of id 0xffffffff, the state allocate reaches", () => {
    const snapshot = jsonOf(richWorld());
    snapshot.entities = [{ ...(getAt(snapshot, E0) as Plain), id: MAX_UINT32 }];
    snapshot.nextId = 2 ** 32;
    expect(reasonOf(snapshot)).toBe("accepted");
    const restored = restoreWorld(snapshot as unknown as WorldSnapshot);
    expect(restored.store.nextId).toBe(2 ** 32);
    // The counter cannot issue another id: allocation is refused.
    expect(spawnEntity(restored, shipInit(0, null), 0)).toEqual({
      ok: false,
      reason: "idExhausted",
    });
  });

  it.each([0, MAX_UINT32])("accepts worldSeed %i", (worldSeed) => {
    const snapshot = jsonOf(richWorld());
    snapshot.worldSeed = worldSeed;
    expect(reasonOf(snapshot)).toBe("accepted");
    expect(restoreWorld(snapshot as unknown as WorldSnapshot).worldSeed).toBe(
      worldSeed,
    );
  });

  it("parses its own output again (the null-prototype params are accepted)", () => {
    const text = JSON.stringify(snapshotWorld(richWorld()));
    const once = parseWorldSnapshot(JSON.parse(text) as unknown);
    const twice = parseWorldSnapshot(once);
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
    expect(twice).toEqual(once);
    expect(
      Object.getPrototypeOf(
        aiOf(restoreWorld(twice).store.live[0] as Entity).params,
      ),
    ).toBeNull();
  });

  it("reads each input property exactly once and copies what it read", () => {
    const input = parseWorldSnapshot(jsonOf(richWorld()));
    const entity = input.entities[0] as EntitySnapshot;
    let reads = 0;
    Object.defineProperty(entity, "radius", {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        // A getter that changes its answer cannot pass one value and supply another.
        return reads === 1 ? 25 : -1;
      },
    });
    const parsed = parseWorldSnapshot(input);
    expect(reads).toBe(1);
    expect(parsed.entities[0]?.radius).toBe(25);
  });
});

// ---------------------------------------------------------------------------
// The steering record under version 4 (AI-01, plan 14-08; version 4 is FOUND-18)

describe("the steering record in the snapshot", () => {
  const aSteer = (world: World): Entity["steer"] =>
    (world.store.live[0] as Entity).steer;

  it("writes version 7 and the record of every entity", () => {
    const snapshot = snapshotWorld(richWorld());
    expect(snapshot.version).toBe(7);
    const [a, b, c] = snapshot.entities;
    expect(a?.steer).toEqual({
      flightRoll: 0.75,
      flightPitch: -0.5,
      stickRoll: 1.25,
      stickPitch: -1.5,
      accuracy: 3.5,
      frustration: 2.25,
      successFactor: -0.125,
      pitchingOver: true,
      jink: { x: 0.5, y: -0.25, z: 0 },
      proximityAlert: 102,
      escortSlot: 3,
      trackingCount: 4,
      trackingTicks: [10, -50, -110, -170],
      trackingPositions: [
        { x: 1, y: 2, z: 3 },
        { x: -4, y: 5.5, z: 6 },
        { x: 7, y: 8, z: -9.25 },
        { x: 0, y: 0, z: 1e6 },
      ],
      saved: {
        behaviour: "FLY_TO_DESTINATION",
        targetId: 103,
        desiredRange: 250.5,
        desiredSpeed: 40,
        destination: { x: 10, y: -20, z: 30 },
      },
      entryPending: true,
    });
    expect([b?.steer.accuracy, b?.steer.escortSlot]).toEqual([-2, 15]);
    expect(c?.steer.accuracy).toBe(-100);
    expect(c?.steer.saved).toBeNull();
    expect(c?.steer.trackingCount).toBe(0);
  });

  it("restores the record so the restored world hashes like the source", () => {
    const player = initFlightState(layout);
    const world = richWorld();
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));
    expect(aSteer(restored)).toEqual(aSteer(world));
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
  });

  it("restores fresh objects: the restored record aliases neither the source nor the snapshot", () => {
    const world = richWorld();
    const parsed = parseWorldSnapshot(jsonOf(world));
    const restored = restoreWorld(parsed);
    const before = serializeWorldSection(restored);
    const source = aSteer(world);
    const copy = aSteer(restored);
    expect(copy).not.toBe(source);
    expect(copy.jink).not.toBe(source.jink);
    expect(copy.trackingTicks).not.toBe(source.trackingTicks);
    expect(copy.trackingPositions[1]).not.toBe(source.trackingPositions[1]);
    expect(copy.saved).not.toBe(source.saved);
    // Mutating the source or the parsed snapshot afterwards changes nothing.
    source.jink = vec(9, 9, 9);
    source.trackingTicks[0] = 99;
    (parsed.entities[0] as EntitySnapshot).steer.trackingPositions[0].x = 77;
    expect(serializeWorldSection(restored)).toBe(before);
  });

  it("writes a curve that does not exist in its canonical form: zero ticks and positions", () => {
    const world = richWorld();
    const steer = aSteer(world);
    steer.trackingCount = 0;
    const entry = snapshotWorld(world).entities[0] as EntitySnapshot;
    expect(entry.steer.trackingTicks).toEqual([0, 0, 0, 0]);
    expect(entry.steer.trackingPositions).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    ]);
    // The stale samples change neither the hash nor the round trip.
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));
    expect(entityHashes(restored)).toEqual(entityHashes(world));
  });

  it("accepts a negative tick inside the signed domain in a strictly decreasing set", () => {
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${STEER}.trackingTicks`, [0, -1, -2, -MAX_UINT32]);
    expect(reasonOf(snapshot)).toBe("accepted");
    const restored = restoreWorld(snapshot as unknown as WorldSnapshot);
    expect((restored.store.live[0] as Entity).steer.trackingTicks).toEqual([
      0,
      -1,
      -2,
      -MAX_UINT32,
    ]);
  });

  it("accepts the unresolved accuracy sentinel, the resolved bounds and the largest slot", () => {
    for (const accuracy of [-100, -5, 10]) {
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${STEER}.accuracy`, accuracy);
      expect(reasonOf(snapshot)).toBe("accepted");
    }
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${STEER}.escortSlot`, MAX_ESCORT_SLOT);
    expect(reasonOf(snapshot)).toBe("accepted");
  });

  it("accepts a saved condition of null and of an object", () => {
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${STEER}.saved`, null);
    expect(reasonOf(snapshot)).toBe("accepted");
    expect(
      aSteer(restoreWorld(snapshot as unknown as WorldSnapshot)).saved,
    ).toBeNull();
  });

  it("normalises -0 in the record and refuses a non-finite value", () => {
    const world = richWorld();
    const steer = aSteer(world);
    steer.flightRoll = -0;
    steer.jink = vec(-0, 0, -0);
    steer.successFactor = -0;
    steer.trackingTicks = [10, -50, -110, -170];
    const entry = snapshotWorld(world).entities[0] as EntitySnapshot;
    expect(Object.is(entry.steer.flightRoll, 0)).toBe(true);
    expect(Object.is(entry.steer.jink.x, 0)).toBe(true);
    expect(Object.is(entry.steer.successFactor, 0)).toBe(true);
    steer.frustration = Number.NaN;
    expect(() => snapshotWorld(world)).toThrow(SnapshotError);
  });

  it("refuses a hand-built version-2 snapshot of the previous shape", () => {
    const snapshot = jsonOf(richWorld());
    snapshot.version = 2;
    for (const entity of snapshot.entities as Plain[]) delete entity.steer;
    expect(reasonOf(snapshot)).toBe("version");
    expect(() => restoreWorld(snapshot as unknown as WorldSnapshot)).toThrow(
      SnapshotError,
    );
  });

  it("refuses a hand-built version-3 snapshot of the previous shape", () => {
    const snapshot = jsonOf(richWorld());
    snapshot.version = 3;
    delete snapshot.staticHealth;
    for (const entity of snapshot.entities as Plain[]) {
      delete entity.velocity;
      delete entity.weapon;
      delete entity.cargo;
    }
    expect(reasonOf(snapshot)).toBe("version");
    expect(() => restoreWorld(snapshot as unknown as WorldSnapshot)).toThrow(
      SnapshotError,
    );
  });
});

describe("the v4 entity fields in the snapshot (FOUND-18)", () => {
  it("writes velocity, weapon and cargo and round-trips them through JSON", () => {
    const world = richWorld();
    const [a, b] = snapshotWorld(world).entities;
    expect(a?.velocity).toEqual({ x: 1.5, y: -2.25, z: 0 });
    expect(a?.weapon).toEqual({
      temperature: 12.5,
      lastShotTick: 6,
      missedShots: 2,
      aftTemperature: 3.5,
      portTemperature: 4.25,
      starboardTemperature: 5.125,
    });
    expect(a?.cargo).toBe(7);
    expect(b?.velocity).toEqual({ x: 0, y: 0, z: 0 });
    expect(b?.weapon).toEqual({
      temperature: 0,
      lastShotTick: 0,
      missedShots: 0,
      aftTemperature: 0,
      portTemperature: 0,
      starboardTemperature: 0,
    });
    expect(b?.cargo).toBe(0);
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
    const source = world.store.live[0] as Entity;
    const copy = restored.store.live[0] as Entity;
    expect(copy.velocity).toEqual(source.velocity);
    expect(copy.velocity).not.toBe(source.velocity);
    expect(copy.weapon).toEqual(source.weapon);
    expect(copy.weapon).not.toBe(source.weapon);
    expect(copy.cargo).toBe(7);
  });

  it("accepts the bounds themselves", () => {
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${VEL}.x`, MAX_ENTITY_VELOCITY);
    setAt(snapshot, `${VEL}.y`, -MAX_ENTITY_VELOCITY);
    setAt(snapshot, `${WPN}.temperature`, MAX_WEAPON_TEMPERATURE);
    setAt(snapshot, `${WPN}.lastShotTick`, MAX_UINT32);
    setAt(snapshot, `${WPN}.missedShots`, MAX_UINT32);
    setAt(snapshot, `${E0}.cargo`, MAX_ENTITY_CARGO);
    expect(reasonOf(snapshot)).toBe("accepted");
  });

  it("normalises -0 in the v4 fields and refuses a non-finite value", () => {
    const world = richWorld();
    const entity = world.store.live[0] as Entity;
    entity.velocity = vec(-0, 0, -0);
    entity.weapon.temperature = -0;
    const entry = snapshotWorld(world).entities[0] as EntitySnapshot;
    expect(Object.is(entry.velocity.x, 0)).toBe(true);
    expect(Object.is(entry.velocity.z, 0)).toBe(true);
    expect(Object.is(entry.weapon.temperature, 0)).toBe(true);
    for (const poison of [
      (e: Entity) => (e.velocity = vec(0, Number.NaN, 0)),
      (e: Entity) => (e.weapon.temperature = Number.POSITIVE_INFINITY),
      (e: Entity) => (e.cargo = Number.NaN),
    ]) {
      const bad = richWorld();
      poison(bad.store.live[0] as Entity);
      expect(() => snapshotWorld(bad)).toThrow(SnapshotError);
    }
  });
});

describe("the loaded weapon facing in the snapshot (plan 23.1-04, D-08 amendment)", () => {
  it("should omit loadedFacing for a ship with the forward facing loaded, the pristine value", () => {
    // Arrange
    const world = richWorld();

    // Act
    const entities = snapshotWorld(world).entities;

    // Assert
    for (const entity of entities) {
      expect(Object.hasOwn(entity.weapon, "loadedFacing")).toBe(false);
    }
  });

  it("should write a non-forward loaded facing and restore it through JSON", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    target.weapon.loadedFacing = "aft";

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    expect(
      (JSON.parse(text) as { entities: { weapon: unknown }[] }).entities[0]
        ?.weapon,
    ).toMatchObject({ loadedFacing: "aft" });
    expect((restored.store.live[0] as Entity).weapon.loadedFacing).toBe("aft");
    expect((restored.store.live[1] as Entity).weapon.loadedFacing).toBe("fore");
    expect(entityHashes(restored)).toEqual(entityHashes(world));
  });

  it("should read a snapshot without the key, or with an explicit forward facing, as the forward facing", () => {
    // Arrange: a version-5 snapshot written before the amendment has no key
    const absent = jsonOf(richWorld());
    const explicit = jsonOf(richWorld());
    setAt(explicit, `${WPN}.loadedFacing`, "fore");

    // Act
    const fromAbsent = restoreWorld(parseWorldSnapshot(absent));
    const fromExplicit = restoreWorld(parseWorldSnapshot(explicit));

    // Assert
    expect((fromAbsent.store.live[0] as Entity).weapon.loadedFacing).toBe(
      "fore",
    );
    expect(entityHashes(fromExplicit)).toEqual(entityHashes(fromAbsent));
  });

  it("should accept each of the four facings and refuse anything else (T-23.1-08)", () => {
    for (const facing of ["fore", "aft", "port", "starboard"]) {
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${WPN}.loadedFacing`, facing);
      expect(reasonOf(snapshot), facing).toBe("accepted");
    }
    fc.assert(
      fc.property(
        fc
          .anything()
          .filter(
            (value) =>
              value !== undefined &&
              !["fore", "aft", "port", "starboard"].includes(value as string),
          ),
        (value) => {
          const snapshot = jsonOf(richWorld());
          setAt(snapshot, `${WPN}.loadedFacing`, value);
          expect(reasonOf(snapshot)).not.toBe("accepted");
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("the odometer in the hash and the snapshot (plan 23.1-08, D-08 amendment)", () => {
  it("should leave a ship that has not counted a metre without an odo segment or key", () => {
    // Arrange: every entity of the rich world has odometer 0, the pristine value.
    const world = richWorld();

    // Act
    const lines = world.store.live.map((entity) => serializeEntity(entity));
    const entities = snapshotWorld(world).entities;

    // Assert: the entity line and the snapshot are those of an entity
    // without the field, so every hash pinned before it holds.
    expect(lines.some((line) => line.includes("odo:"))).toBe(false);
    for (const entity of entities) {
      expect(Object.hasOwn(entity, "odometer")).toBe(false);
    }
  });

  it("should append the odometer as the last segment of the entity line once it moves", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    const before = serializeEntity(target);
    target.odometer = Math.fround(25_000.25);

    // Act
    const after = serializeEntity(target);

    // Assert
    expect(after).toBe(`${before};odo:25000.250000`);
  });

  it("should write a non-zero odometer and restore it through JSON", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    target.odometer = Math.fround(210_000.5);

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    expect(
      (JSON.parse(text) as { entities: Record<string, unknown>[] }).entities[0]
        ?.odometer,
    ).toBe(210_000.5);
    expect((restored.store.live[0] as Entity).odometer).toBe(210_000.5);
    expect((restored.store.live[1] as Entity).odometer).toBe(0);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
  });

  it("should read a snapshot without the key, or with an explicit 0, as 0", () => {
    // Arrange: a version-5 snapshot written before the amendment has no key.
    const absent = jsonOf(richWorld());
    const explicit = jsonOf(richWorld());
    setAt(explicit, `${E0}.odometer`, 0);

    // Act
    const fromAbsent = restoreWorld(parseWorldSnapshot(absent));
    const fromExplicit = restoreWorld(parseWorldSnapshot(explicit));

    // Assert
    expect((fromAbsent.store.live[0] as Entity).odometer).toBe(0);
    expect((fromExplicit.store.live[0] as Entity).odometer).toBe(0);
    expect(entityHashes(fromExplicit)).toEqual(entityHashes(fromAbsent));
  });

  it("should repair a non-finite or negative odometer to 0 and keep a distance", () => {
    // Arrange
    const answers = [Number.NaN, Number.POSITIVE_INFINITY, -1, 25_000.25].map(
      (odometer) => {
        const entity = richWorld().store.live[0] as Entity;
        entity.odometer = odometer;
        const repaired = sanitizeEntity(entity);
        return [repaired, entity.odometer] as const;
      },
    );

    // Assert
    expect(answers).toEqual([
      [true, 0],
      [true, 0],
      [true, 0],
      [false, 25_000.25],
    ]);
  });

  it("should refuse a non-finite odometer when snapshotting a world", () => {
    // Arrange
    const bad = richWorld();
    (bad.store.live[0] as Entity).odometer = Number.NaN;

    // Act / Assert
    expect(() => snapshotWorld(bad)).toThrow(SnapshotError);
  });
});

describe("the hold deltas in the hash and the snapshot (plan 24-06, D-08 amendment)", () => {
  it("should leave a hold as it spawned without a hold segment or key", () => {
    // Arrange: the first ship holds 7 pods, none dumped or scooped.
    const world = richWorld();

    // Act
    const lines = world.store.live.map((entity) => serializeEntity(entity));
    const entities = snapshotWorld(world).entities;

    // Assert
    expect(lines.some((line) => line.includes("hold:"))).toBe(false);
    for (const entity of entities) {
      expect(Object.hasOwn(entity, "holdScooped")).toBe(false);
      expect(Object.hasOwn(entity, "holdDumped")).toBe(false);
    }
  });

  it("should append the deltas as one segment after the odometer", () => {
    // Arrange
    const target = richWorld().store.live[0] as Entity;
    target.odometer = 5;
    const before = serializeEntity(target);
    target.holdDumped = 3;

    // Act
    const dumped = serializeEntity(target);
    target.holdScooped = [
      { commodity: "gold", amount: 9 },
      { commodity: "food", amount: 1 },
    ];
    const both = serializeEntity(target);

    // Assert
    expect(dumped).toBe(`${before};hold:3`);
    expect(both).toBe(`${before};hold:3,"gold",9,"food",1`);
  });

  it("should restore the deltas through JSON, sharing no array with the source", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    target.holdDumped = 3;
    target.holdScooped = [{ commodity: "gold", amount: 9 }];

    // Act
    const snapshot = snapshotWorld(world);
    const text = JSON.stringify(snapshot);
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    const hashes = entityHashes(world);
    target.holdScooped.shift();

    // Assert
    const back = restored.store.live[0] as Entity;
    expect(back.holdDumped).toBe(3);
    expect(back.holdScooped).toEqual([{ commodity: "gold", amount: 9 }]);
    expect(entityHashes(restored)).toEqual(hashes);
    expect(JSON.stringify(snapshot)).toBe(text);
  });

  it("should read a snapshot without the keys, or with pristine ones, as no change", () => {
    // Arrange: a version-5 snapshot written before the amendment has no keys.
    const explicit = jsonOf(richWorld());
    setAt(explicit, `${E0}.holdDumped`, 0);
    setAt(explicit, `${E0}.holdScooped`, []);

    // Act
    const worlds = [jsonOf(richWorld()), explicit].map((json) =>
      restoreWorld(parseWorldSnapshot(json)),
    );

    // Assert
    for (const world of worlds) {
      const entity = world.store.live[0] as Entity;
      expect([entity.holdDumped, entity.holdScooped]).toEqual([0, []]);
      expect(entityHashes(world)).toEqual(entityHashes(richWorld()));
    }
  });

  it.each<[string, unknown, number]>([
    ["equal to the spawn count", 7, 7],
    ["above it", 8, 7],
    ["negative", -1, 0],
    ["a fraction", 1.5, 0],
    ["NaN", Number.NaN, 0],
    ["infinite", Number.POSITIVE_INFINITY, 0],
    ["not a number", "3", 0],
  ])("should hold a dumped count %s to 0..cargo", (_name, value, expected) => {
    // Arrange
    const entity = richWorld().store.live[0] as Entity;
    (entity as { holdDumped: unknown }).holdDumped = value;

    // Act
    const repaired = sanitizeEntity(entity);

    // Assert
    expect(entity.holdDumped).toBe(expected);
    expect(repaired).toBe(value !== expected);
    expect(sanitizeEntity(entity)).toBe(false);
  });

  it("should drop a scooped pod with a bad key or amount and keep the others in order", () => {
    // Arrange
    const gold = { commodity: "gold", amount: 9 };
    const food = { commodity: "food", amount: 1 };
    const entity = richWorld().store.live[0] as Entity;
    (entity as { holdScooped: unknown }).holdScooped = [
      { commodity: "", amount: 1 },
      gold,
      { commodity: "Gold", amount: 1 },
      { commodity: "food", amount: 0 },
      { commodity: "food", amount: 1.5 },
      { commodity: "food", amount: MAX_POD_AMOUNT + 1 },
      { commodity: "food", amount: Number.NaN },
      null,
      food,
    ];

    // Act
    const repaired = sanitizeEntity(entity);

    // Assert
    expect(repaired).toBe(true);
    expect(entity.holdScooped).toEqual([gold, food]);
    expect(sanitizeEntity(entity)).toBe(false);
  });

  it("should reset a scooped list that is no array and cut one past the cargo cap", () => {
    // Arrange: 7 spawn pods, 2 of them dumped, leave room for 195 scooped ones.
    const none = richWorld().store.live[0] as Entity;
    (none as { holdScooped: unknown }).holdScooped = "gold";
    const full = richWorld().store.live[0] as Entity;
    full.holdDumped = 2;
    full.holdScooped = Array.from({ length: 250 }, (_, i) => ({
      commodity: "gold",
      amount: i + 1,
    }));

    // Act
    const repaired = [sanitizeEntity(none), sanitizeEntity(full)];

    // Assert: the newest pods stay.
    expect(repaired).toEqual([true, true]);
    expect(none.holdScooped).toEqual([]);
    expect(full.holdScooped.map((pod) => pod.amount)).toEqual(
      Array.from({ length: MAX_ENTITY_CARGO - 5 }, (_, i) => i + 1),
    );
  });

  it("should refuse a non-finite dumped count or amount when snapshotting a world", () => {
    // Arrange
    const count = richWorld();
    (count.store.live[0] as Entity).holdDumped = Number.NaN;
    const amount = richWorld();
    (amount.store.live[0] as Entity).holdScooped = [
      { commodity: "gold", amount: Number.NaN },
    ];

    // Act / Assert
    expect(() => snapshotWorld(count)).toThrow(SnapshotError);
    expect(() => snapshotWorld(amount)).toThrow(SnapshotError);
  });
});

describe("the lamps in the hash and the snapshot (plan 25-07, D-08 amendment)", () => {
  it.each([undefined, false])(
    "should leave a ship whose lamps are %s without a segment or key",
    (dark) => {
      // Arrange
      const world = richWorld();
      const before = JSON.stringify(snapshotWorld(world));
      const hashes = entityHashes(world);
      if (dark !== undefined) {
        (world.store.live[0] as Entity).lightsActive = dark;
      }

      // Act / Assert
      expect(before).not.toContain("lightsActive");
      expect(JSON.stringify(snapshotWorld(world))).toBe(before);
      expect(entityHashes(world)).toEqual(hashes);
    },
  );

  it("should append lit lamps as one segment after the dump schedule", () => {
    // Arrange
    const target = richWorld().store.live[0] as Entity;
    target.lastDumpTick = 0;
    const before = serializeEntity(target);

    // Act
    target.lightsActive = true;

    // Assert
    expect(serializeEntity(target)).toBe(`${before};lights:1`);
  });

  it("should restore lit lamps through JSON, and read an explicit false as dark", () => {
    // Arrange
    const world = richWorld();
    (world.store.live[0] as Entity).lightsActive = true;
    const explicit = jsonOf(richWorld());
    setAt(explicit, `${E0}.lightsActive`, false);

    // Act
    const lit = restoreWorld(parseWorldSnapshot(jsonOf(world)));
    const dark = restoreWorld(parseWorldSnapshot(explicit));

    // Assert
    expect(lit.store.live[0]?.lightsActive).toBe(true);
    expect(entityHashes(lit)).toEqual(entityHashes(world));
    expect(dark.store.live[0]).not.toHaveProperty("lightsActive");
  });
});

describe("the dump schedule in the hash and the snapshot (plan 24-12, D-08 amendment)", () => {
  it("should leave a ship that never dumped without a dump segment or key", () => {
    // Arrange
    const world = richWorld();

    // Act
    const lines = world.store.live.map((entity) => serializeEntity(entity));
    const entities = snapshotWorld(world).entities;

    // Assert
    expect(lines.some((line) => line.includes("dump:"))).toBe(false);
    for (const entity of entities) {
      expect(Object.hasOwn(entity, "dumpDue")).toBe(false);
      expect(Object.hasOwn(entity, "lastDumpTick")).toBe(false);
    }
  });

  it("should append the last dump and the due ticks as one segment after the hold", () => {
    // Arrange
    const target = richWorld().store.live[0] as Entity;
    target.holdDumped = 1;
    const before = serializeEntity(target);

    // Act
    target.dumpDue = [190, 280];
    const due = serializeEntity(target);
    target.lastDumpTick = 0;
    const both = serializeEntity(target);

    // Assert: a dump on tick 0 is not "never".
    expect(due).toBe(`${before};dump:-,190,280`);
    expect(both).toBe(`${before};dump:0,190,280`);
  });

  it("should restore the schedule through JSON", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    target.dumpDue = [190, 190, 280];
    target.lastDumpTick = 0;

    // Act
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));

    // Assert
    const back = restored.store.live[0] as Entity;
    expect([back.dumpDue, back.lastDumpTick]).toEqual([[190, 190, 280], 0]);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
  });

  it("should read a snapshot without the keys as a ship that never dumped", () => {
    const world = restoreWorld(parseWorldSnapshot(jsonOf(richWorld())));

    const entity = world.store.live[0] as Entity;
    expect(entity.dumpDue).toEqual([]);
    expect(entity.lastDumpTick).toBeUndefined();
  });

  it.each<[string, unknown]>([
    ["that is no array", "190"],
    ["that is not ascending", [280, 190]],
    ["with a negative tick", [-1, 190]],
    ["with a fraction", [190.5]],
    ["with NaN", [190, Number.NaN]],
    ["with a string", ["190"]],
    ["over MAX_NPC_DUMP_QUEUE", dueTicks(257)],
  ])("should empty a list of due ticks %s", (_name, value) => {
    // Arrange
    const entity = richWorld().store.live[0] as Entity;
    (entity as { dumpDue: unknown }).dumpDue = value;

    // Act
    const repaired = sanitizeEntity(entity);

    // Assert
    expect(repaired).toBe(true);
    expect(entity.dumpDue).toEqual([]);
    expect(sanitizeEntity(entity)).toBe(false);
  });

  it("should keep a list of exactly 256 due ticks, in the sanitizer and the parser", () => {
    // Arrange
    const world = richWorld();
    const entity = world.store.live[0] as Entity;
    entity.dumpDue = dueTicks(256);

    // Act
    const repaired = sanitizeEntity(entity);
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));

    // Assert
    expect(repaired).toBe(false);
    expect(entity.dumpDue).toEqual(dueTicks(256));
    expect(restored.store.live[0]?.dumpDue).toEqual(dueTicks(256));
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "9", null])(
    "should unset a last dump tick of %s",
    (value) => {
      // Arrange
      const entity = richWorld().store.live[0] as Entity;
      (entity as { lastDumpTick: unknown }).lastDumpTick = value;

      // Act
      const repaired = sanitizeEntity(entity);

      // Assert
      expect(repaired).toBe(true);
      expect(entity).not.toHaveProperty("lastDumpTick");
      expect(sanitizeEntity(entity)).toBe(false);
    },
  );

  it("should refuse a non-finite tick when snapshotting a world", () => {
    // Arrange
    const due = richWorld();
    (due.store.live[0] as Entity).dumpDue = [Number.NaN];
    const last = richWorld();
    (last.store.live[0] as Entity).lastDumpTick = Number.NaN;

    // Act / Assert
    expect(() => snapshotWorld(due)).toThrow(SnapshotError);
    expect(() => snapshotWorld(last)).toThrow(SnapshotError);
  });
});

/** `count` ascending ticks, one schedule step apart. */
function dueTicks(count: number): number[] {
  return Array.from({ length: count }, (_, i) => 90 * (i + 1));
}

describe("the v5 entity fields in the snapshot (FOUND-20)", () => {
  /** A v5 entity key set to `value` in the first entity of a JSON snapshot. */
  const withKey = (key: string, value: unknown): Plain => {
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.${key}`, value);
    return snapshot;
  };

  it("writes every v5 field for every entity, pristine values included", () => {
    const [a, b] = snapshotWorld(richWorld()).entities;
    expect(a).toMatchObject({
      bounty: 300,
      role: "police-witchpoint-patrol",
      groupId: 102,
      cargoKind: 4,
      podCommodity: "gem_stones",
      podAmount: 34,
      fuel: 7,
      homeSystem: 12,
      destinationSystem: 255,
      hasInjectors: true,
      fuelAccumulator: 0.25,
      weaponTypes: {
        fore: null,
        aft: "EQ_WEAPON_BEAM_LASER",
        port: "EQ_WEAPON_NONE",
        starboard: null,
      },
      markedForFines: true,
    });
    expect(a?.weapon).toMatchObject({
      aftTemperature: 3.5,
      portTemperature: 4.25,
      starboardTemperature: 5.125,
    });
    expect(b).toMatchObject({
      bounty: 0,
      role: "",
      groupId: 0,
      cargoKind: 0,
      podCommodity: "",
      podAmount: 0,
      fuel: 0,
      homeSystem: -1,
      destinationSystem: -1,
      hasInjectors: false,
      fuelAccumulator: 1,
      weaponTypes: { fore: null, aft: null, port: null, starboard: null },
      markedForFines: false,
    });
    expect(b?.weapon).toMatchObject({
      aftTemperature: 0,
      portTemperature: 0,
      starboardTemperature: 0,
    });
  });

  it.each(V5_SCALARS.map((field) => [field.key, field] as const))(
    "%s: round-trips the accepted values, refuses one step outside and the wrong type, refuses a missing key",
    (key, field) => {
      for (const good of field.accepted) {
        const world = richWorld();
        (world.store.live[0] as unknown as Plain)[key] = good;
        const text = JSON.stringify(snapshotWorld(world));
        const restored = restoreWorld(
          parseWorldSnapshot(JSON.parse(text) as unknown),
        );
        expect((restored.store.live[0] as unknown as Plain)[key]).toBe(good);
        expect(entityHashes(restored)).toEqual(entityHashes(world));
        expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
      }
      for (const bad of [...field.outOfBound, ...field.wrongType]) {
        expect(reasonOf(withKey(key, bad)), `${key} = ${String(bad)}`).not.toBe(
          "accepted",
        );
      }
      const snapshot = jsonOf(richWorld());
      delete (getAt(snapshot, E0) as Plain)[key];
      expect(reasonOf(snapshot)).not.toBe("accepted");
    },
  );

  it.each([
    ["fuelAccumulator -0.000001", "fuelAccumulator", -0.000001],
    ["fuelAccumulator 1.000001", "fuelAccumulator", 1.000001],
    ["fuelAccumulator NaN", "fuelAccumulator", Number.NaN],
    ["fuelAccumulator null", "fuelAccumulator", null],
    ["fuelAccumulator a string", "fuelAccumulator", "1"],
    ["fuelAccumulator undefined", "fuelAccumulator", undefined],
    ["hasInjectors a number", "hasInjectors", 1],
    ["hasInjectors null", "hasInjectors", null],
    ["hasInjectors undefined", "hasInjectors", undefined],
    // The v5 injector object left the format with D-07: an exact-keys refusal.
    ["the removed injector key", "injector", { accumulator: 1 }],
    ["the removed injector key at null", "injector", null],
    ["weaponTypes null", "weaponTypes", null],
    ["weaponTypes missing a facing", "weaponTypes", { fore: null }],
    [
      "weaponTypes an unknown facing",
      "weaponTypes",
      { fore: null, aft: null, port: null, starboard: null, up: null },
    ],
    [
      "weaponTypes lower case key",
      "weaponTypes",
      { fore: "eq_weapon_beam", aft: null, port: null, starboard: null },
    ],
    [
      "weaponTypes a 33-character key",
      "weaponTypes",
      {
        fore: `EQ_WEAPON_${"A".repeat(23)}`,
        aft: null,
        port: null,
        starboard: null,
      },
    ],
    [
      "weaponTypes a number",
      "weaponTypes",
      { fore: 5, aft: null, port: null, starboard: null },
    ],
    [
      "weaponTypes a prototype name",
      "weaponTypes",
      { fore: "__proto__", aft: null, port: null, starboard: null },
    ],
    ["weapon.aftTemperature over the bound", "weapon.aftTemperature", 1001],
    ["weapon.portTemperature -1", "weapon.portTemperature", -1],
    ["weapon.starboardTemperature NaN", "weapon.starboardTemperature", NaN],
  ] as const)("refuses %s", (_name, path, value) => {
    const snapshot = jsonOf(richWorld());
    if (path.startsWith("weapon.")) {
      setAt(snapshot, `${WPN}.${path.slice("weapon.".length)}`, value);
    } else {
      setAt(snapshot, `${E0}.${path}`, value);
    }
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it("accepts the fuel accumulator at 0, 0.5 and 1 with and without injectors, a 32-character weapon type and the none type", () => {
    for (const fuelAccumulator of [0, 1, 0.5]) {
      for (const hasInjectors of [true, false]) {
        const snapshot = jsonOf(richWorld());
        setAt(snapshot, `${E0}.fuelAccumulator`, fuelAccumulator);
        setAt(snapshot, `${E0}.hasInjectors`, hasInjectors);
        expect(reasonOf(snapshot)).toBe("accepted");
      }
    }
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.weaponTypes.fore`, `EQ_WEAPON_${"A".repeat(22)}`);
    expect(reasonOf(snapshot)).toBe("accepted");
    setAt(snapshot, `${E0}.weaponTypes.fore`, "EQ_WEAPON_NONE");
    expect(reasonOf(snapshot)).toBe("accepted");
  });

  it("round-trips the injectors, the accumulator, the facings and the fine mark and keeps null distinct from none", () => {
    const world = richWorld();
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    const copy = restored.store.live[0] as Entity;
    expect(copy.hasInjectors).toBe(true);
    expect(copy.fuelAccumulator).toBe(0.25);
    expect(copy.weaponTypes.port).toBe("EQ_WEAPON_NONE");
    expect(copy.weaponTypes.fore).toBeNull();
    expect(copy.markedForFines).toBe(true);
    expect(copy.weapon.aftTemperature).toBe(3.5);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("refuses an unknown entity key", () => {
    expect(reasonOf(withKey("bountyX", 1))).toBe("unknown-key");
  });

  it("refuses a non-finite v5 number when snapshotting", () => {
    for (const key of ["bounty", "groupId", "cargoKind", "podAmount", "fuel"]) {
      const world = richWorld();
      (world.store.live[0] as unknown as Plain)[key] = Number.NaN;
      expect(() => snapshotWorld(world)).toThrow(SnapshotError);
    }
  });

  it("refuses a snapshot of version 4, 5, 6 or 8 for any entity content", () => {
    for (const version of [4, 5, 6, 8]) {
      const snapshot = jsonOf(richWorld());
      snapshot.version = version;
      expect(reasonOf(snapshot)).toBe("version");
    }
  });
});

describe("the static health in the snapshot (FOUND-18, D-08)", () => {
  it("writes the pristine maxima and round-trips a damaged buoy", () => {
    const player = initFlightState(layout);
    const world = richWorld();
    expect(snapshotWorld(world).staticHealth).toEqual({
      station: 25000,
      witchpoint: 250,
      navBuoy: 250,
    });
    world.staticHealth.witchpoint = 100;
    world.staticHealth.station = 24000.5;
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    expect(restored.staticHealth).toEqual({
      station: 24000.5,
      witchpoint: 100,
      navBuoy: 250,
    });
    expect(restored.staticHealth).not.toBe(world.staticHealth);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("writes -0 as 0 and refuses a non-finite value", () => {
    const world = richWorld();
    world.staticHealth.navBuoy = -0;
    world.staticHealth.station = 0;
    const entry = snapshotWorld(world);
    expect(Object.is(entry.staticHealth.navBuoy, 0)).toBe(true);
    expect(Object.is(entry.staticHealth.station, 0)).toBe(true);
    world.staticHealth.witchpoint = Number.NaN;
    expect(() => snapshotWorld(world)).toThrow(SnapshotError);
  });

  it("accepts the bounds themselves and zero", () => {
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, "staticHealth.station", 0);
    setAt(snapshot, "staticHealth.witchpoint", 0);
    expect(reasonOf(snapshot)).toBe("accepted");
    setAt(snapshot, "staticHealth.station", STATION_MAX_ENERGY);
    setAt(snapshot, "staticHealth.navBuoy", BUOY_MAX_ENERGY);
    expect(reasonOf(snapshot)).toBe("accepted");
  });
});

/** A world whose buoys are moved, drifting, damaged and routing. */
function movedBuoys(): World {
  const world = richWorld();
  world.buoys.navBuoy.offset = vec(3, -2.5, 1e5);
  world.buoys.navBuoy.velocity = vec(0.5, 0, -12);
  world.buoys.witchpoint.subentityEnergy = 120;
  world.buoys.witchpoint.subentityTakingDamage = true;
  return world;
}

/** The buoy rows (T-18-39, T-18-51): a path, a mutation and the reason. */
const BUOY_REJECTIONS: readonly (readonly [
  string,
  Mutator,
  SnapshotErrorReason,
])[] = [
  [
    "buoys.navBuoy.offset.x",
    set("buoys.navBuoy.offset.x", Number.NaN),
    "non-finite",
  ],
  [
    "buoys.witchpoint.velocity.z",
    set("buoys.witchpoint.velocity.z", Number.POSITIVE_INFINITY),
    "non-finite",
  ],
  [
    "buoys.navBuoy.subentityEnergy",
    set("buoys.navBuoy.subentityEnergy", null),
    "non-finite",
  ],
  [
    "buoys.navBuoy.offset.y",
    set("buoys.navBuoy.offset.y", MAX_BUOY_OFFSET + 1),
    "magnitude",
  ],
  [
    "buoys.witchpoint.offset.z",
    set("buoys.witchpoint.offset.z", -(MAX_BUOY_OFFSET + 1)),
    "magnitude",
  ],
  [
    "buoys.navBuoy.velocity.x",
    set("buoys.navBuoy.velocity.x", MAX_ENTITY_VELOCITY + 1),
    "magnitude",
  ],
  [
    "buoys.witchpoint.subentityEnergy",
    set("buoys.witchpoint.subentityEnergy", -1),
    "range",
  ],
  [
    "buoys.witchpoint.subentityEnergy",
    set("buoys.witchpoint.subentityEnergy", BUOY_SUBENTITY_MAX_ENERGY + 0.5),
    "magnitude",
  ],
  [
    "buoys.navBuoy.subentityTakingDamage",
    set("buoys.navBuoy.subentityTakingDamage", 1),
    "type",
  ],
  [
    "buoys.navBuoy.subentityTakingDamage",
    set("buoys.navBuoy.subentityTakingDamage", "yes"),
    "type",
  ],
  [
    "buoys.witchpoint.subentityTakingDamage",
    set("buoys.witchpoint.subentityEnergy", 0),
    "range",
  ],
  [
    "buoys.navBuoy",
    (s) => void delete (getAt(s, "buoys") as Plain).navBuoy,
    "not-object",
  ],
  ["buoys", set("buoys", null), "not-object"],
  ["buoys", set("buoys.extra", 1), "unknown-key"],
  ["buoys.witchpoint", set("buoys.witchpoint.extra", 1), "unknown-key"],
  ["buoys.navBuoy.offset", set("buoys.navBuoy.offset.w", 1), "unknown-key"],
  ["buoys.navBuoy.velocity", set("buoys.navBuoy.velocity.w", 1), "unknown-key"],
];

describe("buoy bounds at the snapshot boundary (T-18-39, T-18-51)", () => {
  it("accepts the moved-buoys snapshot", () => {
    expect(reasonOf(jsonOf(movedBuoys()))).toBe("accepted");
  });

  it.each(
    BUOY_REJECTIONS.map(
      ([path, mutate, reason]) => [path, reason, mutate] as const,
    ),
  )("rejects a bad %s as %s, naming the path", (path, reason, mutate) => {
    const snapshot = jsonOf(movedBuoys());
    mutate(snapshot);
    expect(reasonOf(snapshot)).toBe(reason);
    expect(() => parseWorldSnapshot(snapshot)).toThrow(`snapshot.${path}`);
    expect(() => restoreWorld(snapshot as unknown as WorldSnapshot)).toThrow(
      SnapshotError,
    );
  });

  it("rejects an own __proto__ key in the buoy record", () => {
    const snapshot = jsonOf(movedBuoys());
    withOwnKey(getAt(snapshot, "buoys.navBuoy"), "__proto__");
    expect(reasonOf(snapshot)).toBe("forbidden-key");
  });

  it("accepts the bounds themselves", () => {
    const snapshot = jsonOf(movedBuoys());
    setAt(snapshot, "buoys.navBuoy.offset.x", MAX_BUOY_OFFSET);
    setAt(snapshot, "buoys.navBuoy.offset.y", -MAX_BUOY_OFFSET);
    setAt(snapshot, "buoys.navBuoy.velocity.z", -MAX_ENTITY_VELOCITY);
    setAt(snapshot, "buoys.navBuoy.subentityEnergy", 0);
    setAt(snapshot, "buoys.witchpoint.subentityEnergy", 0.5);
    expect(reasonOf(snapshot)).toBe("accepted");
    setAt(snapshot, "buoys.navBuoy.subentityEnergy", BUOY_SUBENTITY_MAX_ENERGY);
    setAt(snapshot, "buoys.navBuoy.subentityTakingDamage", true);
    expect(reasonOf(snapshot)).toBe("accepted");
  });
});

describe("the buoy states in the snapshot (PD-01, PD-02)", () => {
  it("writes no buoys key for pristine buoys", () => {
    const snapshot = snapshotWorld(richWorld());
    expect(Object.hasOwn(snapshot, "buoys")).toBe(false);
    expect(JSON.stringify(snapshot)).not.toContain("buoys");
  });

  it("round-trips moved buoys to an equal hash and an equal text", () => {
    const player = initFlightState(layout);
    const world = movedBuoys();
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    expect(restored.buoys).toEqual(world.buoys);
    expect(restored.buoys).not.toBe(world.buoys);
    expect(restored.buoys.navBuoy.offset).not.toBe(world.buoys.navBuoy.offset);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("restores pristine buoys from a snapshot without the key", () => {
    const player = initFlightState(layout);
    const snapshot = jsonOf(movedBuoys());
    delete snapshot.buoys;
    const restored = restoreWorld(snapshot as unknown as WorldSnapshot);
    expect(isPristineBuoyStates(restored.buoys)).toBe(true);
    expect(restored.buoys).toEqual(createBuoyStates());
    expect(hashWorld(player, restored)).toBe(hashWorld(player, richWorld()));
  });

  it("writes -0 as 0 and refuses a non-finite value", () => {
    const world = richWorld();
    world.buoys.witchpoint.offset = vec(-0, 4, 0);
    const entry = snapshotWorld(world);
    expect(Object.is(entry.buoys?.witchpoint.offset.x, 0)).toBe(true);
    world.buoys.navBuoy.velocity = vec(0, Number.NaN, 0);
    expect(() => snapshotWorld(world)).toThrow(SnapshotError);
  });
});

// ---------------------------------------------------------------------------
// The edges

describe("snapshot edges", () => {
  it("restores a snapshot whose keys were written in reverse order to the same hashes", () => {
    const world = richWorld();
    const reverse = (value: unknown): unknown => {
      if (Array.isArray(value)) return (value as unknown[]).map(reverse);
      if (typeof value === "object" && value !== null) {
        const out: Plain = {};
        for (const key of Object.keys(value).reverse()) {
          out[key] = reverse((value as Plain)[key]);
        }
        return out;
      }
      return value;
    };
    const reversed = reverse(jsonOf(world));
    const restored = restoreWorld(parseWorldSnapshot(reversed));
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(
      JSON.stringify(snapshotWorld(world)),
    );
  });

  it("round-trips a never-spawned world and hashes it exactly as hashFlight", () => {
    const player = initFlightState(layout);
    const world = createWorld(99);
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));
    expect(isNeverSpawned(restored)).toBe(true);
    expect(hashWorld(player, restored)).toBe(hashFlight(player));
  });

  it("restores an empty world with aiDropped 5 as not never-spawned and hashes it differently", () => {
    const player = initFlightState(layout);
    const world = createWorld(99);
    world.aiDropped = 5;
    const snapshot = parseWorldSnapshot(jsonOf(world));
    expect(snapshot.entities).toEqual([]);
    expect(snapshot.nextId).toBe(101);
    const restored = restoreWorld(snapshot);
    expect(restored.aiDropped).toBe(5);
    expect(isNeverSpawned(restored)).toBe(false);
    expect(hashWorld(player, restored)).not.toBe(hashFlight(player));
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
  });

  it("gives the same next id after killing the highest id, never the killed id", () => {
    const world = createWorld(5);
    for (let i = 0; i < 3; i += 1) spawnOk(world, shipInit(i, null));
    killEntity(world, 103);
    commitWorld(world);
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));
    expect(restored.store.nextId).toBe(world.store.nextId);
    const live = spawnOk(world, shipInit(4, null));
    const again = spawnOk(restored, shipInit(4, null));
    expect(again.id).toBe(live.id);
    expect(live.id).toBe(104);
    expect(live.id).not.toBe(103);
  });

  it("restores per-world restore scope: the stored counter, a fresh world at 101, no shared store", () => {
    const original = createWorld(77);
    for (let i = 0; i < 5; i += 1) spawnOk(original, shipInit(i, null));
    killEntity(original, 105);
    commitWorld(original);
    const snapshot = snapshotWorld(original);
    expect(snapshot.nextId).toBe(106);
    const restored = restoreWorld(snapshot);
    expect(restored).not.toBe(original);
    expect(restored.store).not.toBe(original.store);
    expect(spawnOk(restored, shipInit(7, null)).id).toBe(106);
    // The restart belongs to new worlds: the same seed issues 101 first.
    expect(spawnOk(createWorld(77), shipInit(7, null)).id).toBe(101);
    // Spawning in the restored world never touched the original.
    expect(original.store.nextId).toBe(106);
    expect(original.store.live.map((e) => e.id)).toEqual([101, 102, 103, 104]);
  });
});

// ---------------------------------------------------------------------------
// The energy bank (CBT-07)

describe("the energy bank in the snapshot", () => {
  it("writes the three fields of every entity", () => {
    const snapshot = snapshotWorld(richWorld());
    const [a, b] = snapshot.entities;
    expect([a?.energy, a?.maxEnergy, a?.energyRechargeRate]).toEqual([
      60.5, 85, 2.25,
    ]);
    expect([b?.energy, b?.maxEnergy, b?.energyRechargeRate]).toEqual([
      250, 250, 4,
    ]);
  });

  it("restores a drained bank so the restored world hashes like the source", () => {
    const player = initFlightState(layout);
    const world = richWorld();
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));
    const a = restored.store.live[0] as Entity;
    expect([a.energy, a.maxEnergy, a.energyRechargeRate]).toEqual([
      60.5, 85, 2.25,
    ]);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
  });

  it("keeps a bank of exactly zero energy and normalises a -0 energy", () => {
    const world = richWorld();
    (world.store.live[0] as Entity).energy = -0;
    const snapshot = snapshotWorld(world);
    expect(Object.is(snapshot.entities[0]?.energy, 0)).toBe(true);
    expect(reasonOf(JSON.parse(JSON.stringify(snapshot)))).toBe("accepted");
  });
});

// ---------------------------------------------------------------------------
// snapshotWorld refusals

describe("snapshotWorld refusals", () => {
  function reasonOfSnapshot(world: World): SnapshotErrorReason | "ok" {
    try {
      snapshotWorld(world);
      return "ok";
    } catch (error) {
      if (error instanceof SnapshotError) return error.reason;
      throw error;
    }
  }

  it("refuses an uncommitted dead entity", () => {
    const world = richWorld();
    killEntity(world, 102);
    expect(reasonOfSnapshot(world)).toBe("uncommitted");
    commitWorld(world);
    expect(reasonOfSnapshot(world)).toBe("ok");
  });

  it("refuses an undrained AI event", () => {
    const world = richWorld();
    postAiEvent(world, { to: 101, name: "shipAttacked" });
    expect(reasonOfSnapshot(world)).toBe("queue-not-empty");
    world.aiQueue.length = 0;
    expect(reasonOfSnapshot(world)).toBe("ok");
  });

  it("refuses an unresolved fire request", () => {
    const world = richWorld();
    world.fireQueue.push({ id: 101, facing: "fore" });
    expect(reasonOfSnapshot(world)).toBe("queue-not-empty");
    world.fireQueue.length = 0;
    expect(reasonOfSnapshot(world)).toBe("ok");
  });

  it("refuses a missile's end that is not carried out", () => {
    const world = richWorld();
    world.missileEnds.push({
      id: 101,
      blast: true,
      pose: {
        position: vec(0, 0, 0),
        orientation: identity(),
        speed: 0,
        drift: vec(0, 0, 0),
      },
    });
    expect(reasonOfSnapshot(world)).toBe("queue-not-empty");
    world.missileEnds.length = 0;
    expect(reasonOfSnapshot(world)).toBe("ok");
  });

  it("refuses an unserved missile launch", () => {
    const world = richWorld();
    world.missileLaunches.push({
      launcherId: 101,
      targetId: PLAYER_ID,
      missileKey: "EQ_MISSILE",
    });
    expect(reasonOfSnapshot(world)).toBe("queue-not-empty");
    world.missileLaunches.length = 0;
    expect(reasonOfSnapshot(world)).toBe("ok");
  });

  const POISON: readonly (readonly [string, (world: World) => void])[] = [
    [
      "position.x NaN",
      (w) => {
        (w.store.live[0] as Entity).position = vec(Number.NaN, 0, 0);
      },
    ],
    [
      "radius Infinity",
      (w) => {
        (w.store.live[1] as Entity).radius = Number.POSITIVE_INFINITY;
      },
    ],
    [
      "a scalar param NaN",
      (w) => {
        aiOf(w.store.live[0] as Entity).params.gain = Number.NaN;
      },
    ],
    [
      "an array param element -Infinity",
      (w) => {
        aiOf(w.store.live[0] as Entity).params.list = [
          1,
          Number.NEGATIVE_INFINITY,
        ];
      },
    ],
    [
      "nav.destination.z NaN",
      (w) => {
        (w.store.live[0] as Entity).nav.destination = vec(0, 0, Number.NaN);
      },
    ],
    [
      "orientation.w NaN",
      (w) => {
        (w.store.live[2] as Entity).orientation = quat(Number.NaN, 0, 0, 0);
      },
    ],
    [
      "rng.combat NaN",
      (w) => {
        (w.store.live[0] as Entity).rng.combat = Number.NaN;
      },
    ],
    [
      "energy NaN",
      (w) => {
        (w.store.live[0] as Entity).energy = Number.NaN;
      },
    ],
    [
      "maxEnergy Infinity",
      (w) => {
        (w.store.live[1] as Entity).maxEnergy = Number.POSITIVE_INFINITY;
      },
    ],
    [
      "energyRechargeRate NaN",
      (w) => {
        (w.store.live[0] as Entity).energyRechargeRate = Number.NaN;
      },
    ],
    [
      "steer.flightRoll NaN",
      (w) => {
        (w.store.live[0] as Entity).steer.flightRoll = Number.NaN;
      },
    ],
    [
      "steer.jink.y Infinity",
      (w) => {
        (w.store.live[1] as Entity).steer.jink = vec(
          0,
          Number.POSITIVE_INFINITY,
          0,
        );
      },
    ],
    [
      "a steer tracking tick NaN",
      (w) => {
        (w.store.live[0] as Entity).steer.trackingTicks[1] = Number.NaN;
      },
    ],
    [
      "a steer tracking position -Infinity",
      (w) => {
        (w.store.live[0] as Entity).steer.trackingPositions[2] = vec(
          0,
          0,
          Number.NEGATIVE_INFINITY,
        );
      },
    ],
    [
      "steer.saved.desiredRange NaN",
      (w) => {
        const saved = (w.store.live[0] as Entity).steer.saved;
        if (saved === null) throw new Error("no saved condition");
        saved.desiredRange = Number.NaN;
      },
    ],
    [
      "wakeTick Infinity",
      (w) => {
        aiOf(w.store.live[0] as Entity).wakeTick = Number.POSITIVE_INFINITY;
      },
    ],
    [
      "world rng NaN",
      (w) => {
        w.rng.s = Number.NaN;
      },
    ],
    [
      "aiDropped NaN",
      (w) => {
        w.aiDropped = Number.NaN;
      },
    ],
  ];

  it.each(POISON.map((row) => [...row]))(
    "refuses %s with the non-finite reason and returns nothing",
    (_name, poison) => {
      const world = richWorld();
      poison(world);
      let returned: unknown = "never ran";
      expect(() => {
        returned = snapshotWorld(world);
      }).toThrow(SnapshotError);
      expect(returned).toBe("never ran");
      expect(reasonOfSnapshot(world)).toBe("non-finite");
    },
  );

  it("refuses a valid-then-poisoned entity rather than emitting a null", () => {
    const world = createWorld(3);
    const entity = spawnOk(world, shipInit(0, createTestPilotAi(0)));
    entity.position = vec(Number.NaN, 0, 0);
    expect(() => JSON.stringify(snapshotWorld(world))).toThrow(SnapshotError);
  });

  it("refuses an unsanitised NaN while the JSON text of a hand-built null is refused by the parser", () => {
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.position.x`, null);
    expect(reasonOf(snapshot)).toBe("non-finite");
    const params = jsonOf(richWorld());
    setAt(params, `${PARAMS}.list`, [1, null]);
    expect(reasonOf(params)).toBe("param");
  });
});

// ---------------------------------------------------------------------------
// No aliasing

describe("snapshotWorld, parseWorldSnapshot and restoreWorld share no references", () => {
  it("leaves the live world unchanged when the returned snapshot is mutated", () => {
    const world = richWorld();
    const before = entityHashes(world);
    const sectionBefore = serializeWorldSection(world);
    const snapshot = snapshotWorld(world);
    const first = snapshot.entities[0] as EntitySnapshot;
    first.position.x = 999_999;
    first.orientation.w = 0;
    first.nav.destination.y = 999_999;
    first.rng.ai = 1;
    const ai = first.ai as AiComponent;
    ai.params.gain = 123;
    (ai.params.list as (number | string)[])[0] = 999;
    ai.params.added = 1;
    snapshot.entities.length = 0;
    expect(entityHashes(world)).toEqual(before);
    expect(serializeWorldSection(world)).toBe(sectionBefore);
    expect(aiOf(world.store.live[0] as Entity).params.gain).toBe(3.5);
    expect(aiOf(world.store.live[0] as Entity).params.list).toEqual([
      1,
      "a",
      2.5,
    ]);
  });

  it("leaves the parsed output untouched by later mutation of the raw input", () => {
    const raw = jsonOf(richWorld());
    const parsed = parseWorldSnapshot(raw);
    const text = JSON.stringify(parsed);
    setAt(raw, `${E0}.position.x`, 5);
    setAt(raw, `${PARAMS}.list`, [9]);
    (getAt(raw, `${E0}.orientation`) as Plain).w = 0;
    expect(JSON.stringify(parsed)).toBe(text);
  });

  it("leaves the restored world unchanged when the snapshot is mutated afterwards", () => {
    const parsed = parseWorldSnapshot(jsonOf(richWorld()));
    const restored = restoreWorld(parsed);
    const before = entityHashes(restored);
    const sectionBefore = serializeWorldSection(restored);
    const first = parsed.entities[0] as EntitySnapshot;
    first.position.x = 999_999;
    first.orientation.w = 0;
    first.nav.destination.y = 999_999;
    const ai = first.ai as AiComponent;
    ai.params.gain = 123;
    ai.params.added = 1;
    (ai.params.list as (number | string)[])[0] = 999;
    parsed.entities.length = 0;
    expect(entityHashes(restored)).toEqual(before);
    expect(serializeWorldSection(restored)).toBe(sectionBefore);
  });
});

// ---------------------------------------------------------------------------
// The hash and the codec cover the same fields

interface Mutation {
  readonly name: string;
  readonly apply: (entity: Entity) => void;
}

/**
 * One row per `Entity` field: adding a field to `Entity` fails typecheck here
 * until a row exists. `id` is the identity and `dead` is never snapshotted (an
 * uncommitted dead entity is refused), so both have no mutation. Every numeric
 * mutation changes its value by at least 1, far above `canon`'s 1e-6
 * resolution, and the orientation stays a unit quaternion.
 */
const ENTITY_FIELDS: Record<keyof Entity, readonly Mutation[]> = {
  id: [],
  dead: [],
  kind: [
    {
      name: "ship to cargo",
      apply: (e) => {
        (e as { kind: string }).kind = "cargo";
      },
    },
  ],
  position: [
    {
      name: "x + 1",
      apply: (e) => {
        e.position = vec(e.position.x + 1, e.position.y, e.position.z);
      },
    },
  ],
  orientation: [
    {
      name: "another unit quaternion",
      apply: (e) => {
        e.orientation = quat(0, 1, 0, 0);
      },
    },
  ],
  radius: [
    {
      name: "+ 1",
      apply: (e) => {
        e.radius += 1;
      },
    },
  ],
  speed: [
    {
      name: "+ 1",
      apply: (e) => {
        e.speed += 1;
      },
    },
  ],
  scanClass: [
    {
      name: "neutral to cargo",
      apply: (e) => {
        e.scanClass = "CLASS_CARGO";
      },
    },
  ],
  specKey: [
    {
      name: "append x",
      apply: (e) => {
        e.specKey += "x";
      },
    },
  ],
  ownerId: [
    {
      name: "+ 1",
      apply: (e) => {
        e.ownerId += 1;
      },
    },
  ],
  spawnTick: [
    {
      name: "+ 1",
      apply: (e) => {
        e.spawnTick += 1;
      },
    },
  ],
  rng: [
    {
      name: "rng.ai",
      apply: (e) => {
        e.rng.ai = (e.rng.ai + 1) >>> 0;
      },
    },
    {
      name: "rng.combat",
      apply: (e) => {
        e.rng.combat = (e.rng.combat + 1) >>> 0;
      },
    },
  ],
  nav: [
    {
      name: "behaviour",
      apply: (e) => {
        e.nav.behaviour = "STOP_STILL";
      },
    },
    {
      name: "targetId",
      apply: (e) => {
        e.nav.targetId += 1;
      },
    },
    {
      name: "destination.x",
      apply: (e) => {
        e.nav.destination = vec(
          e.nav.destination.x + 1,
          e.nav.destination.y,
          e.nav.destination.z,
        );
      },
    },
    {
      name: "desiredRange",
      apply: (e) => {
        e.nav.desiredRange += 1;
      },
    },
    {
      name: "desiredSpeed",
      apply: (e) => {
        e.nav.desiredSpeed += 1;
      },
    },
  ],
  ai: [
    {
      name: "a number param",
      apply: (e) => {
        aiOf(e).params.gain = 4.5;
      },
    },
    {
      name: 'the number 1 replaced by the string "1" (same digits, other type)',
      apply: (e) => {
        aiOf(e).params.one = "1";
      },
    },
    {
      name: "null replaced by false",
      apply: (e) => {
        aiOf(e).params.nothing = false;
      },
    },
    {
      name: "an array element",
      apply: (e) => {
        aiOf(e).params.list = [1, "b", 2.5];
      },
    },
    {
      name: "an added param key",
      apply: (e) => {
        aiOf(e).params.extra = 7;
      },
    },
    {
      name: "wakeTick",
      apply: (e) => {
        aiOf(e).wakeTick += 1;
      },
    },
    {
      name: "nextThinkTick",
      apply: (e) => {
        aiOf(e).nextThinkTick += 1;
      },
    },
    {
      name: "the component removed",
      apply: (e) => {
        e.ai = null;
      },
    },
  ],
  repairs: [
    {
      name: "+ 1",
      apply: (e) => {
        e.repairs += 1;
      },
    },
  ],
  energy: [
    {
      name: "- 1",
      apply: (e) => {
        e.energy -= 1;
      },
    },
  ],
  maxEnergy: [
    {
      name: "+ 1",
      apply: (e) => {
        e.maxEnergy += 1;
      },
    },
  ],
  energyRechargeRate: [
    {
      name: "+ 1",
      apply: (e) => {
        e.energyRechargeRate += 1;
      },
    },
  ],
  // The v4 fields (Phase 15, FOUND-18): every leaf changes the entity hash.
  velocity: [
    {
      name: "x + 1",
      apply: (e) => {
        e.velocity = vec(e.velocity.x + 1, e.velocity.y, e.velocity.z);
      },
    },
    {
      name: "removed (pristine)",
      apply: (e) => {
        e.velocity = vec(0, 0, 0);
      },
    },
  ],
  weapon: [
    {
      name: "aftTemperature + 1",
      apply: (e) => {
        e.weapon.aftTemperature += 1;
      },
    },
    {
      name: "portTemperature + 1",
      apply: (e) => {
        e.weapon.portTemperature += 1;
      },
    },
    {
      name: "starboardTemperature + 1",
      apply: (e) => {
        e.weapon.starboardTemperature += 1;
      },
    },
    {
      name: "temperature + 1",
      apply: (e) => {
        e.weapon.temperature += 1;
      },
    },
    {
      name: "lastShotTick + 1",
      apply: (e) => {
        e.weapon.lastShotTick += 1;
      },
    },
    {
      name: "missedShots + 1",
      apply: (e) => {
        e.weapon.missedShots += 1;
      },
    },
    {
      name: "loadedFacing fore to aft",
      apply: (e) => {
        e.weapon.loadedFacing = "aft";
      },
    },
    {
      name: "loadedFacing fore to starboard",
      apply: (e) => {
        e.weapon.loadedFacing = "starboard";
      },
    },
  ],
  cargo: [
    {
      name: "+ 1",
      apply: (e) => {
        e.cargo += 1;
      },
    },
  ],
  // The v5 fields (Phase 21, FOUND-20): every leaf changes the entity hash.
  bounty: [
    {
      name: "+ 1",
      apply: (e) => {
        e.bounty += 1;
      },
    },
    {
      name: "removed (pristine)",
      apply: (e) => {
        e.bounty = 0;
      },
    },
  ],
  role: [
    {
      name: "changed",
      apply: (e) => {
        e.role = "trader";
      },
    },
    {
      name: "removed (pristine)",
      apply: (e) => {
        e.role = "";
      },
    },
  ],
  groupId: [
    {
      name: "changed",
      apply: (e) => {
        e.groupId = e.groupId + 1;
      },
    },
    {
      name: "removed (pristine)",
      apply: (e) => {
        e.groupId = 0;
      },
    },
  ],
  cargoKind: [
    {
      name: "changed",
      apply: (e) => {
        e.cargoKind = e.cargoKind === 6 ? 5 : 6;
      },
    },
    {
      name: "removed (pristine)",
      apply: (e) => {
        e.cargoKind = 0;
      },
    },
  ],
  podCommodity: [
    {
      name: "changed",
      apply: (e) => {
        e.podCommodity = "food";
      },
    },
    {
      name: "removed (pristine commodity, amount stays)",
      apply: (e) => {
        e.podCommodity = "";
      },
    },
  ],
  podAmount: [
    {
      name: "+ 1",
      apply: (e) => {
        e.podAmount += 1;
      },
    },
    {
      name: "removed (pristine amount, commodity stays)",
      apply: (e) => {
        e.podAmount = 0;
      },
    },
  ],
  fuel: [
    {
      name: "+ 1",
      apply: (e) => {
        e.fuel += 1;
      },
    },
    {
      name: "removed (pristine)",
      apply: (e) => {
        e.fuel = 0;
      },
    },
  ],
  homeSystem: [
    {
      name: "changed",
      apply: (e) => {
        e.homeSystem += 1;
      },
    },
    {
      name: "removed (unset, destination stays)",
      apply: (e) => {
        e.homeSystem = -1;
      },
    },
  ],
  // The injector flag and the per-ship accumulator (D-07, plan 27-03).
  hasInjectors: [
    {
      name: "removed (inj: becomes facc:)",
      apply: (e) => {
        e.hasInjectors = false;
      },
    },
  ],
  fuelAccumulator: [
    {
      name: "changed with injectors",
      apply: (e) => {
        e.fuelAccumulator = 0.5;
      },
    },
    {
      name: "to Oolite's initial 1",
      apply: (e) => {
        e.fuelAccumulator = 1;
      },
    },
  ],
  weaponTypes: [
    {
      name: "fore overridden",
      apply: (e) => {
        e.weaponTypes.fore = "EQ_WEAPON_PULSE_LASER";
      },
    },
    {
      name: "aft changed",
      apply: (e) => {
        e.weaponTypes.aft = "EQ_WEAPON_MILITARY_LASER";
      },
    },
    {
      name: "port back to the record's type (null)",
      apply: (e) => {
        e.weaponTypes.port = null;
      },
    },
    {
      name: "starboard explicitly none",
      apply: (e) => {
        e.weaponTypes.starboard = "EQ_WEAPON_NONE";
      },
    },
  ],
  markedForFines: [
    {
      name: "cleared",
      apply: (e) => {
        e.markedForFines = !e.markedForFines;
      },
    },
  ],
  // The odometer (plan 23.1-08): a float32 distance in metres.
  odometer: [
    {
      name: "a patrol's distance",
      apply: (e) => {
        e.odometer = Math.fround(e.odometer + 25_000.25);
      },
    },
    {
      name: "grown by one metre",
      apply: (e) => {
        e.odometer = Math.fround(e.odometer + 1);
      },
    },
  ],
  // The hold deltas (plan 24-06): dumped from the 7 spawn pods, and scooped.
  holdDumped: [
    {
      name: "one pod dumped",
      apply: (e) => {
        e.holdDumped += 1;
      },
    },
  ],
  holdScooped: [
    {
      name: "one pod scooped",
      apply: (e) => {
        e.holdScooped = [{ commodity: "gold", amount: 9 }];
      },
    },
    {
      name: "one capsule scooped with its crew",
      apply: (e) => {
        e.holdScooped = [{ commodity: "slaves", amount: 1, crew: CREW }];
      },
    },
  ],
  // The dump schedule (plan 24-12).
  dumpDue: [
    {
      name: "two calls queued",
      apply: (e) => {
        e.dumpDue = [190, 280];
      },
    },
  ],
  lastDumpTick: [
    {
      name: "dumped on tick 0",
      apply: (e) => {
        e.lastDumpTick = 0;
      },
    },
  ],
  // The lamps (plan 25-07).
  lightsActive: [
    {
      name: "lit",
      apply: (e) => {
        e.lightsActive = true;
      },
    },
  ],
  temperature: [
    {
      name: "+ 1",
      apply: (e) => {
        e.temperature += 1;
      },
    },
  ],
  heatInsulation: [
    {
      name: "1 to 6",
      apply: (e) => {
        e.heatInsulation = 6;
      },
    },
  ],
  // The abandoned-ship state (FOUND-21, plan 27-03).
  hulk: [
    {
      name: "abandoned",
      apply: (e) => {
        e.hulk = true;
      },
    },
  ],
  selfDestructTick: [
    {
      name: "set on a hulk",
      apply: (e) => {
        e.hulk = true;
        e.selfDestructTick = 1202;
      },
    },
  ],
  escapePodsLaunched: [
    {
      name: "one pod launched",
      apply: (e) => {
        e.escapePodsLaunched = 1;
      },
    },
  ],
  // The missile load (FOUND-23, D-10, snapshot v7).
  missiles: [
    {
      name: "empty to one missile",
      apply: (e) => {
        e.missiles = ["EQ_MISSILE"];
      },
    },
    {
      name: "two types, the hardened one first",
      apply: (e) => {
        e.missiles = ["EQ_HARDENED_MISSILE", "EQ_MISSILE"];
      },
    },
  ],
  // The next launch tick and the E.C.M. fitting (FOUND-23, D-09, snapshot v7).
  nextMissileTick: [
    {
      name: "0 to a later tick",
      apply: (e) => {
        e.nextMissileTick = 4800;
      },
    },
    {
      name: "the last tick",
      apply: (e) => {
        e.nextMissileTick = MAX_UINT32;
      },
    },
  ],
  hasEcm: [
    {
      name: "none to fitted",
      apply: (e) => {
        e.hasEcm = true;
      },
    },
  ],
  crew: [
    {
      name: "null to a crew record",
      apply: (e) => {
        e.crew = CREW;
      },
    },
  ],
  destinationSystem: [
    {
      name: "changed",
      apply: (e) => {
        e.destinationSystem -= 1;
      },
    },
    {
      name: "removed (unset, home stays)",
      apply: (e) => {
        e.destinationSystem = -1;
      },
    },
  ],
  // The steering record (plan 14-08): one mutation per field group, each far
  // above `canon`'s resolution.
  steer: [
    ...(
      [
        "flightRoll",
        "flightPitch",
        "stickRoll",
        "stickPitch",
        "successFactor",
      ] as const
    ).map((field): Mutation => ({
      name: field,
      apply: (e) => {
        e.steer[field] += 1;
      },
    })),
    {
      name: "accuracy",
      apply: (e) => {
        e.steer.accuracy = e.steer.accuracy === 7 ? 6 : 7;
      },
    },
    {
      name: "frustration",
      apply: (e) => {
        e.steer.frustration += 1;
      },
    },
    {
      name: "pitchingOver",
      apply: (e) => {
        e.steer.pitchingOver = !e.steer.pitchingOver;
      },
    },
    {
      name: "jink",
      apply: (e) => {
        e.steer.jink = vec(e.steer.jink.x, e.steer.jink.y + 1, e.steer.jink.z);
      },
    },
    {
      name: "proximityAlert",
      apply: (e) => {
        e.steer.proximityAlert += 1;
      },
    },
    {
      name: "escortSlot",
      apply: (e) => {
        e.steer.escortSlot = (e.steer.escortSlot + 1) % (MAX_ESCORT_SLOT + 1);
      },
    },
    {
      name: "a tracking tick",
      apply: (e) => {
        e.steer.trackingTicks[3] -= 1;
      },
    },
    {
      name: "a tracking position",
      apply: (e) => {
        const p = e.steer.trackingPositions[1];
        e.steer.trackingPositions[1] = vec(p.x + 1, p.y, p.z);
      },
    },
    {
      name: "the curve removed (count 0)",
      apply: (e) => {
        e.steer.trackingCount = 0;
      },
    },
    {
      name: "saved removed",
      apply: (e) => {
        e.steer.saved = null;
      },
    },
    {
      name: "saved behaviour",
      apply: (e) => {
        if (e.steer.saved !== null) e.steer.saved.behaviour = "IDLE";
      },
    },
    {
      name: "saved targetId",
      apply: (e) => {
        if (e.steer.saved !== null) e.steer.saved.targetId += 1;
      },
    },
    {
      name: "saved desiredRange",
      apply: (e) => {
        if (e.steer.saved !== null) e.steer.saved.desiredRange += 1;
      },
    },
    {
      name: "saved desiredSpeed",
      apply: (e) => {
        if (e.steer.saved !== null) e.steer.saved.desiredSpeed += 1;
      },
    },
    {
      name: "saved destination",
      apply: (e) => {
        if (e.steer.saved !== null) {
          const d = e.steer.saved.destination;
          e.steer.saved.destination = vec(d.x, d.y, d.z + 1);
        }
      },
    },
    {
      name: "entryPending",
      apply: (e) => {
        e.steer.entryPending = !e.steer.entryPending;
      },
    },
  ],
};

const ENTITY_FIELD_CASES = Object.keys(ENTITY_FIELDS)
  .sort()
  .flatMap((field) =>
    ENTITY_FIELDS[field as keyof Entity].map(
      (mutation) => [`${field}: ${mutation.name}`, mutation] as const,
    ),
  );

describe("the serializer and the codec cover the same entity fields", () => {
  it("has a mutation for every field except the identity and the dead flag", () => {
    const empty = Object.keys(ENTITY_FIELDS)
      .filter((field) => ENTITY_FIELDS[field as keyof Entity].length === 0)
      .sort();
    expect(empty).toEqual(["dead", "id"]);
  });

  it.each(ENTITY_FIELD_CASES.map((row) => [...row]))(
    "%s changes only that entity's hash and survives the round trip",
    (_name, mutation) => {
      const world = richWorld();
      const target = world.store.live[0] as Entity;
      const others = world.store.live
        .slice(1)
        .map((entity) => [entity.id, hashOf(world, entity.id)]);
      const before = hashOf(world, target.id);
      mutation.apply(target);
      expect(hashOf(world, target.id)).not.toBe(before);
      expect(others).toEqual(
        world.store.live
          .slice(1)
          .map((entity) => [entity.id, hashOf(world, entity.id)]),
      );
      const text = JSON.stringify(snapshotWorld(world));
      const restored = restoreWorld(
        parseWorldSnapshot(JSON.parse(text) as unknown),
      );
      expect(entityHashes(restored)).toEqual(entityHashes(world));
      expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
    },
  );
});

describe("the serializer and the codec cover the same world-level fields", () => {
  const WORLD_FIELDS: Record<
    "worldSeed" | "nextId" | "rng" | "aiDropped",
    (world: World) => void
  > = {
    worldSeed: (w) => {
      (w as { worldSeed: number }).worldSeed = w.worldSeed + 1;
    },
    nextId: (w) => {
      const extra = spawnOk(w, shipInit(9, null));
      killEntity(w, extra.id);
      commitWorld(w);
    },
    rng: (w) => {
      w.rng.s = (w.rng.s + 1) >>> 0;
    },
    aiDropped: (w) => {
      w.aiDropped += 1;
    },
  };

  it.each(Object.keys(WORLD_FIELDS))(
    "%s changes the world section and survives the round trip",
    (field) => {
      const world = richWorld();
      const before = serializeWorldSection(world);
      WORLD_FIELDS[field as keyof typeof WORLD_FIELDS](world);
      expect(serializeWorldSection(world)).not.toBe(before);
      const snapshot = snapshotWorld(world);
      expect(typeof snapshot.rng).toBe("number");
      expect(snapshot.rng).toBe(world.rng.s);
      expect(snapshot.worldSeed).toBe(world.worldSeed);
      expect(snapshot.nextId).toBe(world.store.nextId);
      expect(snapshot.aiDropped).toBe(world.aiDropped);
      const restored = restoreWorld(
        parseWorldSnapshot(JSON.parse(JSON.stringify(snapshot)) as unknown),
      );
      expect(serializeWorldSection(restored)).toBe(
        serializeWorldSection(world),
      );
    },
  );
});

// ---------------------------------------------------------------------------
// The sanitizer and the parser agree

const EDGE_NUMBERS = [
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  -0,
  0,
  1e200,
  -1e200,
  1e13,
  1e12,
  -1,
  1.5,
  2 ** 32,
  2 ** 32 - 1,
  Number.MAX_SAFE_INTEGER,
  1e-200,
];

const num = fc.oneof(
  fc.double(),
  fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  fc.constantFrom(...EDGE_NUMBERS),
  fc.integer({ min: -1000, max: 1000 }),
);

const vecArb = fc.record({ x: num, y: num, z: num });

const QUAT_CASES = [
  { w: 1, x: 0, y: 0, z: 0 },
  { w: 0, x: 1, y: 0, z: 0 },
  { w: 1e-160, x: 0, y: 0, z: 0 },
  { w: 3e-161, x: 0, y: 0, z: 0 },
  { w: 1 + 2.5e-10, x: 0, y: 0, z: 0 },
  { w: 1e-200, x: 1e-200, y: 1e-200, z: 1e-200 },
  { w: 2, x: 0, y: 0, z: 0 },
  { w: 0, x: 0, y: 0, z: 0 },
];

const unitQuat = fc
  .tuple(
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
  )
  .map(([w, x, y, z]) => normalize(quat(w, x, y, z)));

const quatArb = fc.oneof(
  fc.constantFrom(...QUAT_CASES),
  fc.record({ w: num, x: num, y: num, z: num }),
  unitQuat,
);

const enumLeaf = (valid: readonly string[]) =>
  fc.oneof(
    fc.constantFrom(...valid),
    fc.string({ maxLength: 12 }),
    fc.constantFrom("constructor", "__proto__", "toString", ""),
  );

const paramKey = fc.oneof(
  fc.string({ maxLength: 6 }),
  fc.constantFrom(
    "",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "k".repeat(MAX_SNAPSHOT_STRING_LENGTH + 1),
  ),
);

const paramScalar = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  num,
  fc.string({ maxLength: MAX_SNAPSHOT_STRING_LENGTH + 40 }),
);

const paramArray = fc.array(
  fc.oneof(num, fc.string({ maxLength: 160 }), fc.constant(null), fc.boolean()),
  { maxLength: MAX_SNAPSHOT_PARAM_LENGTH + 16 },
);

const paramsArb = fc
  .oneof(
    fc.array(fc.tuple(paramKey, fc.oneof(paramScalar, paramArray)), {
      maxLength: MAX_AI_PARAMS_KEYS + 8,
    }),
    fc.constant(
      Array.from(
        { length: MAX_AI_PARAMS_KEYS + 8 },
        (_, i) => [`key${String(i)}`, i] as const,
      ),
    ),
  )
  .map((pairs) => {
    const params = Object.create(null) as Record<string, ParamValue>;
    for (const [key, value] of pairs) params[key] = value as ParamValue;
    return params;
  });

/** Four strictly decreasing signed ticks: a legitimate started curve. */
const decreasingTicks = fc
  .uniqueArray(fc.integer({ min: -1000, max: 1000 }), {
    minLength: 4,
    maxLength: 4,
  })
  .map((ticks) => ticks.sort((a, b) => b - a));

const tickList = fc.oneof(
  decreasingTicks,
  fc.array(num, { minLength: 4, maxLength: 4 }),
  fc.array(num, { maxLength: 6 }),
);

const positionList = fc.oneof(
  fc.array(vecArb, { minLength: 4, maxLength: 4 }),
  fc.array(vecArb, { maxLength: 6 }),
);

const savedArb = fc.oneof(
  fc.constant(null),
  fc.record({
    behaviour: enumLeaf(BEHAVIOUR_IDS),
    targetId: num,
    desiredRange: num,
    desiredSpeed: num,
    destination: vecArb,
  }),
);

const fieldsArb = fc.record(
  {
    kind: enumLeaf(ENTITY_KINDS),
    scanClass: enumLeaf(SCAN_CLASSES),
    behaviour: enumLeaf(BEHAVIOUR_IDS),
    aiKey: enumLeaf(["test-pilot"]),
    position: vecArb,
    destination: vecArb,
    orientation: quatArb,
    radius: num,
    speed: num,
    desiredSpeed: num,
    desiredRange: num,
    specKey: fc.oneof(
      fc.string({ maxLength: 200 }),
      fc.constantFrom("", "k".repeat(MAX_SNAPSHOT_STRING_LENGTH + 1), "ship"),
    ),
    ownerId: num,
    spawnTick: num,
    targetId: num,
    rngAi: num,
    rngCombat: num,
    repairs: num,
    energy: num,
    maxEnergy: num,
    energyRechargeRate: num,
    wakeTick: num,
    nextThinkTick: num,
    params: paramsArb,
    flightRoll: num,
    flightPitch: num,
    stickRoll: num,
    stickPitch: num,
    accuracy: fc.oneof(num, fc.constantFrom(-100, -5, 10, 11, -6)),
    frustration: num,
    successFactor: num,
    pitchingOver: fc.oneof(fc.boolean(), fc.constant(1)),
    entryPending: fc.oneof(fc.boolean(), fc.constant("yes")),
    jink: vecArb,
    proximityAlert: num,
    escortSlot: fc.oneof(num, fc.integer({ min: 0, max: 15 })),
    trackingCount: fc.oneof(fc.constantFrom(0, 4), fc.constantFrom(0, 4), num),
    trackingTicks: tickList,
    trackingPositions: positionList,
    saved: savedArb,
    // The v4 fields (Phase 15, FOUND-18): in-domain and out-of-domain leaves.
    velocity: fc.oneof(
      vecArb,
      fc.record({
        x: fc.integer({ min: -10001, max: 10001 }),
        y: fc.integer({ min: -10001, max: 10001 }),
        z: fc.integer({ min: -10001, max: 10001 }),
      }),
    ),
    weaponTemperature: fc.oneof(
      num,
      fc.double({ min: 0, max: 1001, noNaN: true }),
    ),
    weaponLastShotTick: fc.oneof(num, fc.integer({ min: 0, max: 5000 })),
    weaponMissedShots: fc.oneof(num, fc.integer({ min: 0, max: 50 })),
    weaponLoadedFacing: fc.oneof(
      fc.constantFrom("fore", "aft", "port", "starboard"),
      fc.string(),
    ),
    cargo: fc.oneof(num, fc.integer({ min: -2, max: 202 })),
  },
  { requiredKeys: [] },
);

type Fields = typeof fieldsArb extends fc.Arbitrary<infer T> ? T : never;

/** Write the generated values straight onto the live entity, bypassing spawn. */
function applyFields(entity: Entity, f: Fields): void {
  if (f.kind !== undefined) (entity as { kind: string }).kind = f.kind;
  if (f.scanClass !== undefined) {
    (entity as { scanClass: string }).scanClass = f.scanClass;
  }
  if (f.behaviour !== undefined) {
    (entity.nav as { behaviour: string }).behaviour = f.behaviour;
  }
  if (f.position !== undefined) entity.position = f.position;
  if (f.destination !== undefined) entity.nav.destination = f.destination;
  if (f.orientation !== undefined) entity.orientation = f.orientation;
  if (f.radius !== undefined) entity.radius = f.radius;
  if (f.speed !== undefined) entity.speed = f.speed;
  if (f.desiredSpeed !== undefined) entity.nav.desiredSpeed = f.desiredSpeed;
  if (f.desiredRange !== undefined) entity.nav.desiredRange = f.desiredRange;
  if (f.specKey !== undefined) entity.specKey = f.specKey;
  if (f.ownerId !== undefined) entity.ownerId = f.ownerId;
  if (f.spawnTick !== undefined) entity.spawnTick = f.spawnTick;
  if (f.targetId !== undefined) entity.nav.targetId = f.targetId;
  if (f.rngAi !== undefined) entity.rng.ai = f.rngAi;
  if (f.rngCombat !== undefined) entity.rng.combat = f.rngCombat;
  if (f.repairs !== undefined) entity.repairs = f.repairs;
  if (f.energy !== undefined) entity.energy = f.energy;
  if (f.maxEnergy !== undefined) entity.maxEnergy = f.maxEnergy;
  if (f.energyRechargeRate !== undefined) {
    entity.energyRechargeRate = f.energyRechargeRate;
  }
  const steer = loose(entity.steer);
  if (f.flightRoll !== undefined) steer.flightRoll = f.flightRoll;
  if (f.flightPitch !== undefined) steer.flightPitch = f.flightPitch;
  if (f.stickRoll !== undefined) steer.stickRoll = f.stickRoll;
  if (f.stickPitch !== undefined) steer.stickPitch = f.stickPitch;
  if (f.accuracy !== undefined) steer.accuracy = f.accuracy;
  if (f.frustration !== undefined) steer.frustration = f.frustration;
  if (f.successFactor !== undefined) steer.successFactor = f.successFactor;
  if (f.pitchingOver !== undefined) steer.pitchingOver = f.pitchingOver;
  if (f.entryPending !== undefined) steer.entryPending = f.entryPending;
  if (f.jink !== undefined) steer.jink = f.jink;
  if (f.proximityAlert !== undefined) steer.proximityAlert = f.proximityAlert;
  if (f.escortSlot !== undefined) steer.escortSlot = f.escortSlot;
  if (f.trackingCount !== undefined) steer.trackingCount = f.trackingCount;
  if (f.trackingTicks !== undefined) steer.trackingTicks = f.trackingTicks;
  if (f.trackingPositions !== undefined) {
    steer.trackingPositions = f.trackingPositions;
  }
  if (f.saved !== undefined) steer.saved = f.saved;
  if (f.velocity !== undefined) entity.velocity = f.velocity;
  if (f.weaponTemperature !== undefined) {
    entity.weapon.temperature = f.weaponTemperature;
  }
  if (f.weaponLastShotTick !== undefined) {
    entity.weapon.lastShotTick = f.weaponLastShotTick;
  }
  if (f.weaponMissedShots !== undefined) {
    entity.weapon.missedShots = f.weaponMissedShots;
  }
  if (f.weaponLoadedFacing !== undefined) {
    // A junk string is the sanitizer's to repair (to "fore").
    (entity.weapon as { loadedFacing: string }).loadedFacing =
      f.weaponLoadedFacing;
  }
  if (f.cargo !== undefined) entity.cargo = f.cargo;
  if (entity.ai !== null) {
    const ai = entity.ai;
    if (f.aiKey !== undefined) (ai as { aiKey: string }).aiKey = f.aiKey;
    if (f.wakeTick !== undefined) ai.wakeTick = f.wakeTick;
    if (f.nextThinkTick !== undefined) ai.nextThinkTick = f.nextThinkTick;
    if (f.params !== undefined) ai.params = f.params;
  }
}

describe("sanitizer and parser agree across every entity leaf", () => {
  it("snapshots, parses and restores every sanitized world, and sanitizing twice changes nothing", () => {
    const player = initFlightState(layout);
    let survivors = 0;
    let withAi = 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: MAX_UINT32 }),
        fc.array(fc.tuple(fc.boolean(), fieldsArb), {
          minLength: 1,
          maxLength: 4,
        }),
        (seed, specs) => {
          const world = createWorld(seed);
          specs.forEach(([ai], index) => {
            spawnOk(world, shipInit(index, ai ? createTestPilotAi(0) : null));
          });
          expect(world.store.live.length).toBe(specs.length);
          world.store.live.forEach((entity, index) => {
            applyFields(entity, (specs[index] as (typeof specs)[number])[1]);
          });
          for (const entity of world.store.live) sanitizeEntity(entity);
          // The sanitizer has no id counter, so it leaves a missile an id that
          // the parser refuses because no entity ever had it (`missileIds`).
          // The game never gives one, so a missile here gets legal ones.
          for (const entity of world.store.live) {
            if (entity.kind !== "missile") continue;
            const ids = [0, 3, 100, ...world.store.live.map(({ id }) => id)];
            entity.nav.targetId = ids[entity.nav.targetId % ids.length] ?? 0;
            entity.ownerId = ids[entity.ownerId % ids.length] ?? 0;
          }
          // An unknown kind makes sanitize kill the entity; commit removes it.
          commitWorld(world);
          survivors += world.store.live.length;
          withAi += world.store.live.filter((e) => e.ai !== null).length;

          expect(() => hashWorld(player, world)).not.toThrow();
          const text = JSON.stringify(snapshotWorld(world));
          const parsed = parseWorldSnapshot(JSON.parse(text) as unknown);
          const restored = restoreWorld(parsed);
          expect(entityHashes(restored)).toEqual(entityHashes(world));
          expect(JSON.stringify(snapshotWorld(restored))).toBe(text);

          // Sanitize is idempotent: a second call repairs nothing.
          for (const entity of world.store.live) {
            expect(sanitizeEntity(entity)).toBe(false);
          }
          expect(JSON.stringify(snapshotWorld(world))).toBe(text);
        },
      ),
      { numRuns: 300 },
    );
    // The property was not vacuous: entities and AI components survived.
    expect(survivors).toBeGreaterThan(0);
    expect(withAi).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// The v5 world records (FOUND-20, plan 21-06): station, groups, populator.

/** A world with every v5 world record set. */
function recordWorld(): World {
  const world = richWorld();
  world.station = { alert: 3, launched: 4, marks: [100, 101, 205] };
  world.groups = [
    { id: 101, leader: 101 },
    { id: 102, leader: 101 },
  ];
  world.populator = { nextTick: 2400, rolls: 3 };
  return world;
}

/** `world` with `groups` as its group records. */
function withGroups(world: World, groups: World["groups"]): World {
  world.groups = groups;
  return world;
}

/** `count` ascending ids from `first`. */
const idRun = (first: number, count: number): number[] =>
  Array.from({ length: count }, (_, i) => first + i);

/** A name, the path text the message must name, a mutation and the reason. */
const RECORD_REJECTIONS: readonly (readonly [
  string,
  string,
  Mutator,
  SnapshotErrorReason,
])[] = [
  ["station.alert 4", "station.alert", set("station.alert", 4), "range"],
  ["station.alert -1", "station.alert", set("station.alert", -1), "range"],
  ["station.alert 1.5", "station.alert", set("station.alert", 1.5), "range"],
  ["station.alert '1'", "station.alert", set("station.alert", "1"), "type"],
  [
    "station.alert NaN",
    "station.alert",
    set("station.alert", Number.NaN),
    "non-finite",
  ],
  [
    "station.launched 256",
    "station.launched",
    set("station.launched", 256),
    "range",
  ],
  [
    "station.launched -1",
    "station.launched",
    set("station.launched", -1),
    "range",
  ],
  [
    "station.launched 0.5",
    "station.launched",
    set("station.launched", 0.5),
    "range",
  ],
  [
    "station.marks with 33 ids",
    "station.marks",
    set("station.marks", idRun(100, 33)),
    "range",
  ],
  [
    "station.marks with a repeat",
    "station.marks[1]",
    set("station.marks", [101, 101]),
    "entity-order",
  ],
  [
    "station.marks descending",
    "station.marks[1]",
    set("station.marks", [205, 101]),
    "entity-order",
  ],
  [
    "station.marks below the player id",
    "station.marks[0]",
    set("station.marks", [99]),
    "entity-id",
  ],
  [
    "station.marks above uint32",
    "station.marks[0]",
    set("station.marks", [2 ** 32]),
    "entity-id",
  ],
  [
    "station.marks with a fraction",
    "station.marks[0]",
    set("station.marks", [101.5]),
    "entity-id",
  ],
  [
    "station.marks with a string element",
    "station.marks[0]",
    set("station.marks", ["101"]),
    "type",
  ],
  [
    "station.marks not an array",
    "station.marks",
    set("station.marks", 5),
    "type",
  ],
  [
    "station with an extra key",
    "station",
    set("station.extra", 1),
    "unknown-key",
  ],
  ...[-1, 1.5, 2 ** 32].map(
    (tick) =>
      [
        `station.ecmDueTick ${String(tick)}`,
        "station.ecmDueTick",
        set("station.ecmDueTick", tick),
        "range",
      ] as const,
  ),
  [
    "station.ecmDueTick '9'",
    "station.ecmDueTick",
    set("station.ecmDueTick", "9"),
    "type",
  ],
  [
    "station.ecmDueTick null",
    "station.ecmDueTick",
    set("station.ecmDueTick", null),
    "non-finite",
  ],
  ["station null", "station", set("station", null), "not-object"],
  [
    "station.marks missing",
    "station.marks",
    (s) => void delete (getAt(s, "station") as Plain).marks,
    "type",
  ],
  [
    "257 groups",
    "groups",
    set(
      "groups",
      idRun(101, MAX_WORLD_GROUPS + 1).map((id) => ({ id, leader: id })),
    ),
    "range",
  ],
  [
    "groups with a repeated id",
    "groups[1].id",
    set("groups", [
      { id: 101, leader: 101 },
      { id: 101, leader: 102 },
    ]),
    "entity-order",
  ],
  [
    "groups with descending ids",
    "groups[1].id",
    set("groups", [
      { id: 105, leader: 105 },
      { id: 101, leader: 101 },
    ]),
    "entity-order",
  ],
  [
    "a group id below the dynamic range",
    "groups[0].id",
    set("groups", [{ id: 100, leader: 101 }]),
    "range",
  ],
  [
    "a group leader below the dynamic range",
    "groups[0].leader",
    set("groups", [{ id: 101, leader: 100 }]),
    "range",
  ],
  [
    "a fractional group leader",
    "groups[0].leader",
    set("groups", [{ id: 101, leader: 101.5 }]),
    "range",
  ],
  [
    "a string group leader",
    "groups[0].leader",
    set("groups", [{ id: 101, leader: "101" }]),
    "type",
  ],
  ["groups not an array", "groups", set("groups", {}), "type"],
  // The main station's group (plan 25-12): id 3 only with leader 3, first.
  ...[1, 2, 4, 50, 99].map(
    (id) =>
      [
        `the static group id ${String(id)}`,
        "groups[0].id",
        set("groups", [{ id, leader: id }]),
        "range",
      ] as const,
  ),
  [
    "the station's group with another leader",
    "groups[0].leader",
    set("groups", [{ id: 3, leader: 101 }]),
    "range",
  ],
  [
    "a dynamic group led by the station",
    "groups[0].leader",
    set("groups", [{ id: 101, leader: 3 }]),
    "range",
  ],
  [
    "the station's group after a dynamic group",
    "groups[1].id",
    set("groups", [
      { id: 101, leader: 101 },
      { id: 3, leader: 3 },
    ]),
    "entity-order",
  ],
  [
    "the station's group twice",
    "groups[1].id",
    set("groups", [
      { id: 3, leader: 3 },
      { id: 3, leader: 3 },
    ]),
    "entity-order",
  ],
  [
    "the station in a member order",
    "groups[0].memberOrder[0]",
    set("groups", [{ id: 3, leader: 3, memberOrder: [3, 101] }]),
    "entity-id",
  ],
  [
    "a group with an extra key",
    "groups[0]",
    set("groups", [{ id: 101, leader: 101, extra: 1 }]),
    "unknown-key",
  ],
  ["a null group record", "groups[0]", set("groups", [null]), "not-object"],
  // The member order (plan 23.1-23, widen-only inside version 5).
  [
    "a member order that is not an array",
    "groups[0].memberOrder",
    set("groups", [{ id: 101, leader: 101, memberOrder: "102/101" }]),
    "type",
  ],
  [
    "a member order with a non-integer id",
    "groups[0].memberOrder[1]",
    set("groups", [{ id: 101, leader: 101, memberOrder: [102, 101.5] }]),
    "entity-id",
  ],
  [
    "a member order with an id below the first dynamic id",
    "groups[0].memberOrder[1]",
    set("groups", [{ id: 101, leader: 101, memberOrder: [102, 100] }]),
    "entity-id",
  ],
  [
    "a member order with an id above MAX_UINT32",
    "groups[0].memberOrder[1]",
    set("groups", [
      { id: 101, leader: 101, memberOrder: [102, MAX_UINT32 + 1] },
    ]),
    "entity-id",
  ],
  [
    "a member order with a repeated id",
    "groups[0].memberOrder[2]",
    set("groups", [{ id: 101, leader: 101, memberOrder: [102, 101, 102] }]),
    "entity-id",
  ],
  [
    "a member order of MAX_ENTITIES + 1 ids",
    "groups[0].memberOrder",
    set("groups", [
      {
        id: 101,
        leader: 101,
        memberOrder: idRun(101, MAX_ENTITIES + 1).reverse(),
      },
    ]),
    "range",
  ],
  [
    "populator.nextTick -1",
    "populator.nextTick",
    set("populator.nextTick", -1),
    "counter",
  ],
  [
    "populator.nextTick 2^32",
    "populator.nextTick",
    set("populator.nextTick", 2 ** 32),
    "counter",
  ],
  [
    "populator.rolls 1.5",
    "populator.rolls",
    set("populator.rolls", 1.5),
    "counter",
  ],
  [
    "populator with an extra key",
    "populator",
    set("populator.extra", 1),
    "unknown-key",
  ],
  ["populator null", "populator", set("populator", null), "not-object"],
];

describe("the v5 world records at the snapshot boundary (FOUND-20, plan 21-06)", () => {
  it("accepts the record world", () => {
    expect(reasonOf(jsonOf(recordWorld()))).toBe("accepted");
  });

  it.each(
    RECORD_REJECTIONS.map(
      ([name, at, mutate, reason]) => [name, at, reason, mutate] as const,
    ),
  )("rejects %s, naming %s as %s", (_name, at, reason, mutate) => {
    const snapshot = jsonOf(recordWorld());
    mutate(snapshot);
    expect(reasonOf(snapshot)).toBe(reason);
    expect(() => parseWorldSnapshot(snapshot)).toThrow(`snapshot.${at}`);
    expect(() => restoreWorld(snapshot as unknown as WorldSnapshot)).toThrow(
      SnapshotError,
    );
  });

  it("rejects an own __proto__ key in a record", () => {
    const snapshot = jsonOf(recordWorld());
    withOwnKey(getAt(snapshot, "station"), "__proto__");
    expect(reasonOf(snapshot)).toBe("forbidden-key");
    const second = jsonOf(recordWorld());
    withOwnKey(getAt(second, "populator"), "__proto__");
    expect(reasonOf(second)).toBe("forbidden-key");
  });

  it("accepts the bounds themselves", () => {
    const snapshot = jsonOf(recordWorld());
    setAt(snapshot, "station.alert", 0);
    expect(reasonOf(snapshot)).toBe("accepted");
    setAt(snapshot, "station.alert", 3);
    setAt(snapshot, "station.launched", 255);
    setAt(snapshot, "station.marks", idRun(100, 32));
    setAt(
      snapshot,
      "groups",
      idRun(101, MAX_WORLD_GROUPS).map((id) => ({ id, leader: id })),
    );
    setAt(snapshot, "populator.nextTick", MAX_UINT32);
    setAt(snapshot, "populator.rolls", MAX_UINT32);
    expect(reasonOf(snapshot)).toBe("accepted");
    setAt(snapshot, "station.marks", [MAX_UINT32]);
    setAt(snapshot, "groups", [{ id: MAX_UINT32, leader: 101 }]);
    expect(reasonOf(snapshot)).toBe("accepted");
  });

  it("accepts the station's group in front of the dynamic groups (plan 25-12)", () => {
    const snapshot = jsonOf(recordWorld());
    setAt(snapshot, "groups", [
      { id: 3, leader: 3 },
      { id: 101, leader: 101 },
    ]);
    expect(reasonOf(snapshot)).toBe("accepted");
    setAt(snapshot, "groups", [{ id: 3, leader: 3 }]);
    expect(reasonOf(snapshot)).toBe("accepted");
  });

  it("accepts a group whose leader equals its id (the founding leader)", () => {
    const snapshot = jsonOf(recordWorld());
    setAt(snapshot, "groups", [{ id: 150, leader: 150 }]);
    expect(reasonOf(snapshot)).toBe("accepted");
  });
});

describe("the v5 world records in the snapshot (FOUND-20, plan 21-06)", () => {
  it("writes no key for pristine records", () => {
    const snapshot = snapshotWorld(richWorld());
    for (const key of ["station", "groups", "populator"]) {
      expect(Object.hasOwn(snapshot, key)).toBe(false);
    }
    const text = JSON.stringify(snapshot);
    // `staticHealth.station` is a different, older leaf: look for the top key.
    expect(text).not.toContain('"station":{"alert"');
    expect(text).not.toContain('"groups"');
    expect(text).not.toContain('"populator"');
  });

  it("writes only the key of the record that is not pristine", () => {
    const world = richWorld();
    world.station.alert = 2;
    expect(Object.keys(snapshotWorld(world)).sort()).toEqual(
      [
        "format",
        "version",
        "worldSeed",
        "nextId",
        "rng",
        "aiDropped",
        "staticHealth",
        "station",
        "entities",
      ].sort(),
    );
    const grouped = richWorld();
    grouped.groups = [{ id: 101, leader: 101 }];
    expect(Object.hasOwn(snapshotWorld(grouped), "groups")).toBe(true);
    expect(Object.hasOwn(snapshotWorld(grouped), "station")).toBe(false);
    const timed = richWorld();
    timed.populator.rolls = 1;
    expect(Object.hasOwn(snapshotWorld(timed), "populator")).toBe(true);
  });

  it("round-trips a group's member order to an equal hash and an equal order (plan 23.1-23)", () => {
    // Arrange: two live entities in group 101, stored in descending order.
    const player = initFlightState(layout);
    const world = richWorld();
    const [first, second] = world.store.live;
    if (first === undefined || second === undefined)
      throw new Error("two entities");
    first.groupId = 101;
    second.groupId = 101;
    world.groups = [
      { id: 101, leader: 101, memberOrder: [second.id, first.id] },
    ];

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    expect(restored.groups).toEqual([
      { id: 101, leader: 101, memberOrder: [second.id, first.id] },
    ]);
    expect(restored.groups[0]?.memberOrder).not.toBe(
      world.groups[0]?.memberOrder,
    );
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
  });

  it("repairs a member order that is not a list instead of throwing a TypeError (review fix F3)", () => {
    // Arrange: a corrupt in-memory record, whose order is not an array.
    // `sanitizeGroups` deletes such a value; the snapshot's finite-number
    // check must not dereference it first.
    const world = richWorld();
    const [member] = world.store.live;
    if (member === undefined) throw new Error("one entity");
    member.groupId = 101;
    const group = { id: 101, leader: 101 };
    Reflect.set(group, "memberOrder", 7);
    world.groups = [group];

    // Act
    const snapshot = snapshotWorld(world);

    // Assert
    expect(snapshot.groups).toEqual([{ id: 101, leader: 101 }]);
  });

  it("still refuses a non-finite id in a member order (review fix F3)", () => {
    // Arrange
    const world = richWorld();
    world.groups = [{ id: 101, leader: 101, memberOrder: [Number.NaN] }];

    // Act and assert
    expect(() => snapshotWorld(world)).toThrow(SnapshotError);
  });

  it("round-trips the station's group, alone and in front of a dynamic group, with its ships (plan 25-12)", () => {
    // Arrange: 101 in the station's group, 102 and 103 in group 102.
    const player = initFlightState(layout);
    const world = richWorld();
    const [patrol, leader, wingman] = world.store.live;
    if (patrol === undefined || leader === undefined || wingman === undefined)
      throw new Error("three entities");
    patrol.groupId = 3;
    const alone = JSON.stringify(
      snapshotWorld(withGroups(world, [{ id: 3, leader: 3 }])),
    );
    leader.groupId = 102;
    wingman.groupId = 102;
    withGroups(world, [
      { id: 3, leader: 3 },
      { id: 102, leader: 102 },
    ]);

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    const restoredAlone = restoreWorld(
      parseWorldSnapshot(JSON.parse(alone) as unknown),
    );

    // Assert
    expect(restoredAlone.groups).toEqual([{ id: 3, leader: 3 }]);
    expect(restored.groups).toEqual([
      { id: 3, leader: 3 },
      { id: 102, leader: 102 },
    ]);
    expect(restored.store.live.map((e) => e.groupId)).toEqual([3, 102, 102]);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("round-trips every record to an equal hash, an equal text and no shared reference", () => {
    const player = initFlightState(layout);
    const world = recordWorld();
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );
    expect(restored.station).toEqual(world.station);
    expect(restored.groups).toEqual(world.groups);
    expect(restored.populator).toEqual(world.populator);
    expect(restored.station).not.toBe(world.station);
    expect(restored.station.marks).not.toBe(world.station.marks);
    expect(restored.groups).not.toBe(world.groups);
    expect(restored.groups[0]).not.toBe(world.groups[0]);
    expect(restored.populator).not.toBe(world.populator);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  describe("a corrupted record world snapshots into text the parser reads back (review SIM-WR-02)", () => {
    /** Groups out of order, marks out of order, a launch count past 255. */
    function corrupted(): World {
      const world = createWorld(5);
      // One live member per group: commitWorld prunes a record whose group is
      // empty (D-11), and this case is about the repair of a live one.
      spawnOk(world, { ...shipInit(0, null), groupId: 105 });
      spawnOk(world, { ...shipInit(1, null), groupId: 102 });
      world.groups.push({ id: 105, leader: 105 }, { id: 102, leader: 102 });
      world.station.marks.push(140, 120);
      world.station.launched = 300;
      return world;
    }

    /** The repaired records: sorted, and an out-of-bound leaf at its pristine value. */
    function expectRepaired(world: World): void {
      expect(world.groups).toEqual([
        { id: 102, leader: 102 },
        { id: 105, leader: 105 },
      ]);
      expect(world.station.marks).toEqual([120, 140]);
      // 21-06's recorded design: pristine 0, not a clamp to 255.
      expect(world.station.launched).toBe(0);
    }

    function roundTrip(world: World): World {
      const text = JSON.stringify(snapshotWorld(world));
      const restored = restoreWorld(
        parseWorldSnapshot(JSON.parse(text) as unknown),
      );
      expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
      return restored;
    }

    it("round-trips after a step, which repairs the records before it runs", () => {
      const player = initFlightState(layout);
      const world = corrupted();
      stepWorld(world, player, layout, 1 / 60);
      expectRepaired(world);
      const restored = roundTrip(world);
      expectRepaired(restored);
      expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    });

    it("round-trips before any step or hash call", () => {
      const player = initFlightState(layout);
      const world = corrupted();
      const restored = roundTrip(world);
      expectRepaired(world);
      expectRepaired(restored);
      expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    });
  });

  it("restores pristine records from a snapshot without the keys", () => {
    const player = initFlightState(layout);
    const snapshot = jsonOf(recordWorld());
    delete snapshot.station;
    delete snapshot.groups;
    delete snapshot.populator;
    const restored = restoreWorld(snapshot as unknown as WorldSnapshot);
    expect(restored.station).toEqual({ alert: 1, launched: 0, marks: [] });
    expect(restored.groups).toEqual([]);
    expect(restored.populator).toEqual({ nextTick: 0, rolls: 0 });
    expect(hashWorld(player, restored)).toBe(hashWorld(player, richWorld()));
  });

  it("refuses to snapshot a non-finite record leaf and writes -0 as 0", () => {
    const world = richWorld();
    world.station.launched = Number.NaN;
    expect(() => snapshotWorld(world)).toThrow(SnapshotError);
    const second = richWorld();
    second.populator.nextTick = Number.POSITIVE_INFINITY;
    expect(() => snapshotWorld(second)).toThrow(SnapshotError);
    const third = richWorld();
    third.station.alert = 2;
    third.station.launched = -0;
    expect(Object.is(snapshotWorld(third).station?.launched, 0)).toBe(true);
  });
});

describe("the group record's addedAsGroup mark (plan 25-12)", () => {
  it("should keep the mark through a snapshot round trip", () => {
    // Arrange
    const world = recordWorld();
    world.groups = [
      { id: 101, leader: 101, addedAsGroup: true },
      { id: 102, leader: 101 },
    ];

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    expect(restored.groups).toEqual(world.groups);
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should write no key for a record without the mark", () => {
    // Arrange
    const world = recordWorld();

    // Act
    const groups = snapshotWorld(world).groups ?? [];

    // Assert
    expect(groups.map((group) => Object.keys(group))).toEqual([
      ["id", "leader"],
      ["id", "leader"],
    ]);
  });

  it.each([
    ["false", false],
    ["1", 1],
    ["the string true", "true"],
    ["null", null],
  ])("should refuse a mark of %s, naming its path", (_name, value) => {
    // Arrange
    const snapshot = jsonOf(recordWorld());
    setAt(snapshot, "groups", [{ id: 101, leader: 101, addedAsGroup: value }]);

    // Act
    const parse = () => parseWorldSnapshot(snapshot);

    // Assert
    expect(parse).toThrow("snapshot.groups[0].addedAsGroup");
  });

  it("should refuse the mark on the main station's group", () => {
    // Arrange
    const snapshot = jsonOf(recordWorld());
    setAt(snapshot, "groups", [{ id: 3, leader: 3, addedAsGroup: true }]);

    // Act
    const parse = () => parseWorldSnapshot(snapshot);

    // Assert
    expect(parse).toThrow("snapshot.groups[0].addedAsGroup");
  });
});

// ---------------------------------------------------------------------------
// The station's traffic and patrol launches (plan 26-07, widen-only inside v5).
// The expected texts are literals written from the plan's token spellings
// (`traffic.<roll>.<gate>.<member>[.<group>]`, `patrol.<role>`), never
// computed with the serializer under test.

describe("the station's traffic and patrol launches through every persistence layer (plan 26-07)", () => {
  it("should print a traffic entry after a police entry and round-trip both to an equal record and hash", () => {
    // Arrange
    const world = queueWorld([
      { kind: "police", role: "police", target: 101 },
      { kind: "traffic", roll: 3, gate: 17, member: 0 },
    ]);
    const before = hashWorld(initFlightState(layout), world);

    // Act
    const line = serializeStation(world.station);
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));

    // Assert
    expect(line).toBe(
      "station:3,4,100/101/205;pend:police.police.101/traffic.3.17.0",
    );
    expect(restored.station).toEqual(world.station);
    expect(hashWorld(initFlightState(layout), restored)).toBe(before);
  });

  it("should print a traffic entry's group of a live entity and round-trip it", () => {
    // Arrange: 102 is a live entity of the record world.
    const world = queueWorld([
      { kind: "traffic", roll: 3, gate: 17, member: 0, group: 102 },
    ]);
    const before = hashWorld(initFlightState(layout), world);

    // Act
    const line = serializeStation(world.station);
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));

    // Assert
    expect(line).toBe("station:3,4,100/101/205;pend:traffic.3.17.0.102");
    expect(restored.station).toEqual(world.station);
    expect(hashWorld(initFlightState(layout), restored)).toBe(before);
  });

  it("should print the nil group of an escort its abandoning mother released, keep it through the sanitizer and round-trip it (Phase 32)", () => {
    // Arrange
    const world = queueWorld([
      { kind: "traffic", roll: 3, gate: 17, member: 1, group: NO_ENTITY },
    ]);
    const before = hashWorld(initFlightState(layout), world);
    const queue = structuredClone(world.station.pending);

    // Act
    const repairs = sanitizeStation(world);
    const line = serializeStation(world.station);
    const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));

    // Assert
    expect(repairs).toBe(0);
    expect(world.station.pending).toEqual(queue);
    expect(line).toBe("station:3,4,100/101/205;pend:traffic.3.17.1.0");
    expect(restored.station).toEqual(world.station);
    expect(hashWorld(initFlightState(layout), restored)).toBe(before);
  });

  it("should print a patrol entry with no target and round-trip it", () => {
    // Arrange
    const world = queueWorld([{ kind: "patrol", role: "interceptor" }]);
    const before = hashWorld(initFlightState(layout), world);

    // Act
    const line = serializeStation(world.station);
    const snapshot = jsonOf(world);
    const restored = restoreWorld(parseWorldSnapshot(snapshot));

    // Assert
    expect(line).toBe("station:3,4,100/101/205;pend:patrol.interceptor");
    expect(getAt(snapshot, "station.pending")).toEqual([
      { kind: "patrol", role: "interceptor" },
    ]);
    expect(restored.station).toEqual(world.station);
    expect(hashWorld(initFlightState(layout), restored)).toBe(before);
  });

  it("should keep a valid traffic, patrol and defence queue through the sanitizer with no repair", () => {
    // Arrange
    const world = queueWorld([
      { kind: "traffic", roll: 3, gate: 17, member: 0, group: 102 },
      { kind: "patrol", role: "police" },
      { kind: "defence", role: "interceptor", target: 100 },
    ]);
    const queue = structuredClone(world.station.pending);

    // Act
    const repairs = sanitizeStation(world);

    // Assert
    expect(repairs).toBe(0);
    expect(world.station.pending).toEqual(queue);
  });

  it("should print and encode a police and defence queue in the same bytes as before the widening", () => {
    // Arrange
    const world = queueWorld([
      { kind: "police", role: "interceptor", target: 101 },
      { kind: "defence", role: "police", target: 100 },
    ]);

    // Act
    const line = serializeStation(world.station);
    const text = JSON.stringify(snapshotWorld(world).station);

    // Assert
    expect(line).toBe(
      "station:3,4,100/101/205;pend:police.interceptor.101/defence.police.100",
    );
    expect(text).toBe(
      '{"alert":3,"launched":4,"marks":[100,101,205],"pending":[' +
        '{"kind":"police","role":"interceptor","target":101},' +
        '{"kind":"defence","role":"police","target":100}]}',
    );
  });
});

/** The traffic bound of plan 26-07 (`launchingQueueLength` scale, `oolite-populator.js:2639-2653`). */
const TRAFFIC_BOUND = 16;
/** Oolite's `STATION_MAX_POLICE`, the bound of the other entries (plan 25-12). */
const OTHER_BOUND = 8;

const TRAFFIC = { kind: "traffic", roll: 3, gate: 17, member: 0 } as const;
const PATROL = { kind: "patrol", role: "police" } as const;

/** A name, the path the message must name, the queue and the reason. */
const QUEUE_REJECTIONS: readonly (readonly [
  string,
  string,
  readonly unknown[],
  SnapshotErrorReason,
])[] = [
  [
    "a roll above uint32",
    "station.pending[0].roll",
    [{ ...TRAFFIC, roll: MAX_UINT32 + 1 }],
    "range",
  ],
  [
    "a negative roll",
    "station.pending[0].roll",
    [{ ...TRAFFIC, roll: -1 }],
    "range",
  ],
  [
    "a fractional roll",
    "station.pending[0].roll",
    [{ ...TRAFFIC, roll: 1.5 }],
    "range",
  ],
  [
    "a gate past the 30 gates",
    "station.pending[0].gate",
    [{ ...TRAFFIC, gate: 30 }],
    "range",
  ],
  [
    "a negative gate",
    "station.pending[0].gate",
    [{ ...TRAFFIC, gate: -1 }],
    "range",
  ],
  [
    "a member above MAX_ESCORTS",
    "station.pending[0].member",
    [{ ...TRAFFIC, member: 17 }],
    "range",
  ],
  [
    "a group below the first dynamic id",
    "station.pending[0].group",
    [{ ...TRAFFIC, group: 100 }],
    "range",
  ],
  [
    "a group above uint32",
    "station.pending[0].group",
    [{ ...TRAFFIC, group: MAX_UINT32 + 1 }],
    "range",
  ],
  [
    "a string group",
    "station.pending[0].group",
    [{ ...TRAFFIC, group: "102" }],
    "type",
  ],
  [
    "a traffic entry without its member",
    "station.pending[0].member",
    [{ kind: "traffic", roll: 3, gate: 17 }],
    "type",
  ],
  [
    "an unknown kind",
    "station.pending[0].kind",
    [{ kind: "shuttle", roll: 3, gate: 17, member: 0 }],
    "vocabulary",
  ],
  [
    "a patrol entry with a target",
    "station.pending[0]",
    [{ ...PATROL, target: 101 }],
    "unknown-key",
  ],
  [
    "a traffic entry with a role",
    "station.pending[1]",
    [PATROL, { ...TRAFFIC, role: "police" }],
    "unknown-key",
  ],
  [
    "a patrol entry with an unknown role",
    "station.pending[0].role",
    [{ kind: "patrol", role: "police-station-patrol" }],
    "vocabulary",
  ],
  [
    "a 17th traffic entry",
    "station.pending",
    [PATROL, ...Array.from({ length: TRAFFIC_BOUND + 1 }, () => TRAFFIC)],
    "range",
  ],
  [
    "a 9th entry of the other kinds among traffic",
    "station.pending",
    [
      ...Array.from({ length: TRAFFIC_BOUND }, () => TRAFFIC),
      ...Array.from({ length: OTHER_BOUND - 1 }, () => PATROL),
      { kind: "police", role: "police", target: 101 },
      { kind: "defence", role: "interceptor", target: 100 },
    ],
    "range",
  ],
];

describe("the station's traffic and patrol launches at the snapshot boundary (plan 26-07, T-26-15)", () => {
  it.each(
    QUEUE_REJECTIONS.map(
      ([name, at, queue, reason]) => [name, at, reason, queue] as const,
    ),
  )("should refuse %s, naming %s as %s", (_name, at, reason, queue) => {
    // Arrange
    const snapshot = jsonOf(recordWorld());
    setAt(snapshot, "station.pending", structuredClone(queue));

    // Act
    const parse = (): unknown => parseWorldSnapshot(snapshot);

    // Assert
    expect(reasonOf(snapshot)).toBe(reason);
    expect(parse).toThrow(`snapshot.${at}`);
  });

  it("should accept 16 traffic entries beside 8 entries of the other kinds, in any order", () => {
    // Arrange
    const snapshot = jsonOf(recordWorld());
    const others = [
      PATROL,
      { kind: "police", role: "interceptor", target: 101 },
      { kind: "defence", role: "police", target: 100 },
      PATROL,
      PATROL,
      PATROL,
      PATROL,
      PATROL,
    ];
    const queue = Array.from({ length: TRAFFIC_BOUND }, (_, i) => ({
      ...TRAFFIC,
      member: i,
    })).flatMap((entry, i) => [
      entry,
      ...(i < others.length ? [others[i]] : []),
    ]);
    setAt(snapshot, "station.pending", queue);

    // Act
    const restored = restoreWorld(parseWorldSnapshot(snapshot));

    // Assert
    expect(restored.station.pending).toEqual(queue);
  });

  it("should accept the field bounds themselves", () => {
    // Arrange
    const snapshot = jsonOf(recordWorld());
    setAt(snapshot, "station.pending", [
      { kind: "traffic", roll: 0, gate: 0, member: 0, group: 101 },
      {
        kind: "traffic",
        roll: MAX_UINT32,
        gate: 29,
        member: 16,
        group: MAX_UINT32,
      },
    ]);

    // Act
    const reason = reasonOf(snapshot);

    // Assert
    expect(reason).toBe("accepted");
  });
});

describe("the v6 entity fields in the snapshot (FOUND-21)", () => {
  it("should keep a ship's cabin temperature through snapshot, parse and restore", () => {
    // Arrange
    const world = richWorld();
    (world.store.live[0] as Entity).temperature = 212.5;

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    expect((restored.store.live[0] as Entity).temperature).toBe(212.5);
    expect((restored.store.live[1] as Entity).temperature).toBe(60);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should write the pristine temperature 60 for a ship that never heated", () => {
    // Act
    const entities = snapshotWorld(richWorld()).entities;

    // Assert
    expect(entities.map((e) => e.temperature)).toEqual([60, 60, 60]);
  });

  it("should refuse a snapshot without the temperature key", () => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    delete (getAt(snapshot, E0) as Plain).temperature;

    // Act / Assert
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it("should refuse an unknown v6-looking entity key", () => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.temperatureX`, 60);

    // Act / Assert
    expect(reasonOf(snapshot)).toBe("unknown-key");
  });

  it.each([
    ["-1", -1],
    ["above MAX_SHIP_TEMPERATURE", MAX_SHIP_TEMPERATURE * 2],
    ["null (a NaN after JSON)", null],
    ["a string", "60"],
  ] as const)("should refuse a temperature of %s", (_name, value) => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.temperature`, value);

    // Act / Assert
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it("should accept the temperature bounds 0 and MAX_SHIP_TEMPERATURE", () => {
    for (const temperature of [0, MAX_SHIP_TEMPERATURE]) {
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${E0}.temperature`, temperature);
      expect(reasonOf(snapshot)).toBe("accepted");
    }
  });

  it("should refuse a non-finite temperature when snapshotting", () => {
    // Arrange
    const world = richWorld();
    (world.store.live[0] as Entity).temperature = Number.NaN;

    // Act / Assert
    expect(() => snapshotWorld(world)).toThrow(SnapshotError);
  });

  it("should keep a ship's heat insulation exactly through snapshot, parse and restore", () => {
    // Arrange
    const world = richWorld();
    (world.store.live[0] as Entity).heatInsulation = 6 + 2 ** -50;

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    expect((restored.store.live[0] as Entity).heatInsulation).toBe(
      6 + 2 ** -50,
    );
    expect((restored.store.live[1] as Entity).heatInsulation).toBe(1);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should write the pristine heat insulation 1 and refuse a snapshot without the key", () => {
    // Arrange
    const snapshot = jsonOf(richWorld());

    // Act / Assert
    expect(getAt(snapshot, `${E0}.heatInsulation`)).toBe(1);
    delete (getAt(snapshot, E0) as Plain).heatInsulation;
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it.each([
    ["0.1, below MIN_HEAT_INSULATION", 0.1],
    ["0", 0],
    ["2e7, above MAX_HEAT_INSULATION", 2e7],
    ["null (a NaN after JSON)", null],
    ["a string", "1"],
  ] as const)("should refuse a heat insulation of %s", (_name, value) => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.heatInsulation`, value);

    // Act / Assert
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it("should accept the heat insulation bounds 0.125 and 1e7", () => {
    for (const heatInsulation of [MIN_HEAT_INSULATION, MAX_HEAT_INSULATION]) {
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${E0}.heatInsulation`, heatInsulation);
      expect(reasonOf(snapshot)).toBe("accepted");
    }
  });

  it("should keep an entity's crew and a held pod's crew through snapshot, parse and restore", () => {
    // Arrange
    const world = richWorld();
    const first = world.store.live[0] as Entity;
    first.crew = CREW;
    first.holdScooped = [
      { commodity: "slaves", amount: 1, crew: CREW },
      { commodity: "food", amount: 2 },
    ];

    // Act
    const snapshot = snapshotWorld(world);
    const text = JSON.stringify(snapshot);
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    const copy = restored.store.live[0] as Entity;
    expect(copy.crew).toEqual(CREW);
    expect(copy.holdScooped).toEqual([
      { commodity: "slaves", amount: 1, crew: CREW },
      { commodity: "food", amount: 2 },
    ]);
    expect((restored.store.live[1] as Entity).crew).toBeNull();
    expect(snapshot.entities[0]?.holdScooped?.[1]).not.toHaveProperty("crew");
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should repair a crew seed with a hole so the sanitised world round-trips", () => {
    // Arrange
    const world = richWorld();
    const first = world.store.live[0] as Entity;
    const sparse = { ...CREW, seed: seedWithHole() };
    loose(first).crew = sparse;
    loose(first).holdScooped = [
      { commodity: "slaves", amount: 1, crew: sparse },
    ];
    sanitizeEntity(first);

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    const copy = restored.store.live[0] as Entity;
    expect(copy.crew).toBeNull();
    expect(copy.holdScooped).toEqual([{ commodity: "slaves", amount: 1 }]);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
  });

  it("should refuse a non-finite crew number on an entity or a held pod when snapshotting a world", () => {
    // Arrange
    const entityCrew = richWorld();
    (entityCrew.store.live[0] as Entity).crew = {
      ...CREW,
      legalStatus: Number.NaN,
    };
    const podCrew = richWorld();
    (podCrew.store.live[0] as Entity).holdScooped = [
      {
        commodity: "slaves",
        amount: 1,
        crew: {
          ...CREW,
          seed: [12, 200, Number.POSITIVE_INFINITY, 0, 255, 99],
        },
      },
    ];

    // Act / Assert
    expect(captureReasonOf(entityCrew)).toBe("non-finite");
    expect(captureReasonOf(podCrew)).toBe("non-finite");
  });

  it("should write crew null for an entity without crew and refuse a missing crew key", () => {
    // Arrange
    const snapshot = jsonOf(richWorld());

    // Act / Assert
    expect(getAt(snapshot, `${E0}.crew`)).toBeNull();
    delete (getAt(snapshot, E0) as Plain).crew;
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it.each(BAD_CREWS)("should refuse an entity crew with %s", (_name, crew) => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.crew`, crew);

    // Act / Assert
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it.each(BAD_CREWS)(
    "should refuse a held pod's crew with %s",
    (_name, crew) => {
      // Arrange
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${E0}.holdScooped`, [
        { commodity: "slaves", amount: 1, crew },
      ]);

      // Act / Assert
      expect(reasonOf(snapshot)).not.toBe("accepted");
    },
  );

  it("should accept a held pod with a valid crew and refuse one with another extra key", () => {
    const good = jsonOf(richWorld());
    setAt(good, `${E0}.holdScooped`, [
      {
        commodity: "slaves",
        amount: 1,
        crew: { ...CREW, seed: [...CREW.seed] },
      },
    ]);
    expect(reasonOf(good)).toBe("accepted");
    const extra = jsonOf(richWorld());
    setAt(extra, `${E0}.holdScooped`, [
      { commodity: "slaves", amount: 1, name: "Ronald" },
    ]);
    expect(reasonOf(extra)).toBe("unknown-key");
  });

  it("should always restore the same hashWorld for random in-domain temperatures", () => {
    const temperatureArb = fc.double({
      min: 0,
      max: MAX_SHIP_TEMPERATURE,
      noNaN: true,
    });
    fc.assert(
      fc.property(
        fc.tuple(temperatureArb, temperatureArb, temperatureArb),
        (temperatures) => {
          // Arrange
          const world = richWorld();
          world.store.live.forEach((entity, i) => {
            entity.temperature = temperatures[i] ?? Number.NaN;
          });
          const player = initFlightState(layout);

          // Act
          const restored = restoreWorld(
            parseWorldSnapshot(
              JSON.parse(JSON.stringify(snapshotWorld(world))) as unknown,
            ),
          );

          // Assert
          expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("the per-ship fuel accumulator in the snapshot (D-07, plan 27-03)", () => {
  it("should keep the accumulator of a ship without injectors through snapshot, parse and restore", () => {
    // Arrange: the sun skim of Phase 30 may move it on a ship without injectors.
    const world = richWorld();
    const target = world.store.live[1] as Entity;
    target.fuelAccumulator = 0.5;

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    const copy = restored.store.live[1] as Entity;
    expect(copy.hasInjectors).toBe(false);
    expect(copy.fuelAccumulator).toBe(0.5);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should write both fields for every entity, pristine values included", () => {
    // Act
    const entities = snapshotWorld(richWorld()).entities;

    // Assert
    expect(entities.map((e) => [e.hasInjectors, e.fuelAccumulator])).toEqual([
      [true, 0.25],
      [false, 1],
      [false, 1],
    ]);
  });

  it.each(["hasInjectors", "fuelAccumulator"])(
    "should refuse a snapshot without the %s key",
    (key) => {
      // Arrange
      const snapshot = jsonOf(richWorld());
      delete (getAt(snapshot, E0) as Plain)[key];

      // Act / Assert
      expect(reasonOf(snapshot)).not.toBe("accepted");
    },
  );

  it("should refuse a snapshot that still holds the version-5 injector object", () => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.injector`, { accumulator: 0.25 });

    // Act / Assert
    expect(reasonOf(snapshot)).toBe("unknown-key");
  });
});

describe("the abandoned-ship state in the snapshot (FOUND-21, plan 27-03)", () => {
  it("should keep the hulk, its self-destruct tick and the launched pods through snapshot, parse and restore", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    target.hulk = true;
    target.selfDestructTick = 1202;
    target.escapePodsLaunched = 3;

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    const copy = restored.store.live[0] as Entity;
    expect(copy.hulk).toBe(true);
    expect(copy.selfDestructTick).toBe(1202);
    expect(copy.escapePodsLaunched).toBe(3);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should write the hulk and the pod count always and the tick only when present", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[1] as Entity;
    target.hulk = true;
    target.selfDestructTick = 0;

    // Act
    const entities = snapshotWorld(world).entities;

    // Assert
    expect(entities.map((e) => [e.hulk, e.escapePodsLaunched])).toEqual([
      [false, 0],
      [true, 0],
      [false, 0],
    ]);
    expect(entities.map((e) => "selfDestructTick" in e)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it.each(["hulk", "escapePodsLaunched"])(
    "should refuse a snapshot without the %s key",
    (key) => {
      // Arrange
      const snapshot = jsonOf(richWorld());
      delete (getAt(snapshot, E0) as Plain)[key];

      // Act / Assert
      expect(reasonOf(snapshot)).not.toBe("accepted");
    },
  );

  it.each([
    ["hulk a number", "hulk", 1],
    ["hulk null", "hulk", null],
    ["escapePodsLaunched -1", "escapePodsLaunched", -1],
    ["escapePodsLaunched 0.5", "escapePodsLaunched", 0.5],
    ["escapePodsLaunched 66", "escapePodsLaunched", MAX_ESCAPE_PODS + 1],
    ["escapePodsLaunched a string", "escapePodsLaunched", "1"],
  ] as const)("should refuse %s", (_name, key, value) => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.${key}`, value);

    // Act / Assert
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it.each([
    ["-1", -1],
    ["1.5", 1.5],
    ["MAX_UINT32 + 1", MAX_UINT32 + 1],
    ["null", null],
    ["a string", "1202"],
  ] as const)(
    "should refuse a self-destruct tick of %s on a hulk",
    (_name, value) => {
      // Arrange
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${E0}.hulk`, true);
      setAt(snapshot, `${E0}.selfDestructTick`, value);

      // Act / Assert
      expect(reasonOf(snapshot)).not.toBe("accepted");
    },
  );

  it("should refuse a self-destruct tick on a ship that is not a hulk", () => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    setAt(snapshot, `${E0}.selfDestructTick`, 1202);

    // Act / Assert
    expect(reasonOf(snapshot)).not.toBe("accepted");
  });

  it("should accept the bounds: tick 0 and MAX_UINT32 on a hulk, 0 and MAX_ESCAPE_PODS pods", () => {
    for (const [tick, pods] of [
      [0, 0],
      [MAX_UINT32, MAX_ESCAPE_PODS],
    ] as const) {
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${E0}.hulk`, true);
      setAt(snapshot, `${E0}.selfDestructTick`, tick);
      setAt(snapshot, `${E0}.escapePodsLaunched`, pods);
      expect(reasonOf(snapshot)).toBe("accepted");
    }
  });
});

describe("the missile load in the snapshot (FOUND-23, D-10)", () => {
  it("should keep the load and its order through snapshot, parse and restore", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    target.missiles = ["EQ_HARDENED_MISSILE", "EQ_MISSILE", "EQ_MISSILE"];

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    expect((restored.store.live[0] as Entity).missiles).toEqual([
      "EQ_HARDENED_MISSILE",
      "EQ_MISSILE",
      "EQ_MISSILE",
    ]);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should write the load for every entity, the empty one included", () => {
    // Arrange
    const world = richWorld();
    (world.store.live[1] as Entity).missiles = ["EQ_MISSILE"];

    // Act
    const entities = snapshotWorld(world).entities;

    // Assert
    expect(entities.map((e) => e.missiles)).toEqual([[], ["EQ_MISSILE"], []]);
  });

  it("should restore a ship without a missile to the empty load", () => {
    // Act
    const restored = restoreWorld(snapshotWorld(richWorld()));

    // Assert
    expect(restored.store.live.map((e) => e.missiles)).toEqual([[], [], []]);
  });

  it("should refuse a snapshot without the missiles key", () => {
    // Arrange: the shape of a version-6 entity under the version-7 label.
    const snapshot = jsonOf(richWorld());
    delete (getAt(snapshot, E0) as Plain)["missiles"];

    // Act / Assert
    expect(reasonOf(snapshot)).toBe("type");
  });

  it("should accept a load of exactly MAX_ENTITY_MISSILES and refuse one more", () => {
    // Arrange
    const full = jsonOf(richWorld());
    const over = jsonOf(richWorld());
    setAt(full, `${E0}.missiles`, missileLoad(MAX_ENTITY_MISSILES));
    setAt(over, `${E0}.missiles`, missileLoad(MAX_ENTITY_MISSILES + 1));

    // Act / Assert
    expect(MAX_ENTITY_MISSILES).toBe(32);
    expect(reasonOf(full)).toBe("accepted");
    expect(reasonOf(over)).toBe("range");
  });

  it("should refuse a load with a hole", () => {
    // Arrange: a sparse array, as only an in-memory caller can pass it.
    const snapshot = snapshotWorld(richWorld());
    const sparse = new Array<string>(2);
    sparse[1] = "EQ_MISSILE";
    (snapshot.entities[0] as unknown as Plain)["missiles"] = sparse;

    // Act / Assert
    expect(reasonOf(snapshot)).toBe("range");
  });

  it("should copy the list at the spawn, in the snapshot and at the restore", () => {
    // Arrange
    const given = ["EQ_MISSILE", "EQ_HARDENED_MISSILE"] as const;
    const callers: MissileKey[] = [...given];
    const world = createWorld(0x1234abcd);
    const spawned = spawnOk(world, {
      ...shipInit(0, null),
      missiles: callers,
    });

    // Act: change each copy in turn, after the next one was taken.
    callers.push("EQ_MISSILE");
    const snapshot = snapshotWorld(world);
    spawned.missiles.push("EQ_MISSILE");
    const restored = restoreWorld(snapshot);
    (snapshot.entities[0] as EntitySnapshot).missiles.length = 0;
    const copy = restored.store.live[0] as Entity;
    const again = snapshotWorld(restored);
    copy.missiles.reverse();

    // Assert: every copy holds what it held when it was taken.
    expect(callers).toEqual([...given, "EQ_MISSILE"]);
    expect(spawned.missiles).toEqual([...given, "EQ_MISSILE"]);
    expect(snapshot.entities[0]?.missiles).toEqual([]);
    expect(copy.missiles).toEqual([...given].reverse());
    expect(again.entities[0]?.missiles).toEqual([...given]);
  });
});

describe("the next launch tick and the E.C.M. fitting in the snapshot (FOUND-23, D-09)", () => {
  it("should keep both through snapshot, parse and restore", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[0] as Entity;
    target.nextMissileTick = 4800;
    target.hasEcm = true;

    // Act
    const text = JSON.stringify(snapshotWorld(world));
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(text) as unknown),
    );

    // Assert
    const copy = restored.store.live[0] as Entity;
    expect(copy.nextMissileTick).toBe(4800);
    expect(copy.hasEcm).toBe(true);
    expect(entityHashes(restored)).toEqual(entityHashes(world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("should write both always, at rest too", () => {
    // Arrange
    const world = richWorld();
    const target = world.store.live[1] as Entity;
    target.nextMissileTick = 1;
    target.hasEcm = true;

    // Act
    const entities = snapshotWorld(world).entities;

    // Assert
    expect(entities.map((e) => [e.nextMissileTick, e.hasEcm])).toEqual([
      [0, false],
      [1, true],
      [0, false],
    ]);
  });

  it.each(["nextMissileTick", "hasEcm"])(
    "should refuse a snapshot without the %s key",
    (key) => {
      // Arrange
      const snapshot = jsonOf(richWorld());
      delete (getAt(snapshot, E0) as Plain)[key];

      // Act / Assert
      expect(reasonOf(snapshot)).not.toBe("accepted");
    },
  );

  it("should accept the bounds: tick 0 and MAX_UINT32, with and without an E.C.M.", () => {
    for (const [tick, ecm] of [
      [0, false],
      [MAX_UINT32, true],
    ] as const) {
      const snapshot = jsonOf(richWorld());
      setAt(snapshot, `${E0}.nextMissileTick`, tick);
      setAt(snapshot, `${E0}.hasEcm`, ecm);
      expect(reasonOf(snapshot)).toBe("accepted");
    }
  });

  it("should refuse a non-finite next launch tick when snapshotting, and write -0 as 0", () => {
    // Arrange
    const broken = richWorld();
    (broken.store.live[0] as Entity).nextMissileTick = Number.NaN;
    const negativeZero = richWorld();
    (negativeZero.store.live[0] as Entity).nextMissileTick = -0;

    // Act
    const written = snapshotWorld(negativeZero).entities[0];

    // Assert
    expect(() => snapshotWorld(broken)).toThrow(SnapshotError);
    expect(Object.is(written?.nextMissileTick, 0)).toBe(true);
  });
});

/** A legal blast of the main station in the JSON form of the snapshot. */
const BLAST = {
  ownerId: 3,
  position: { x: 1.5, y: -2, z: 0 },
  startTick: 40,
  pulsesLeft: 4,
};

/** `count` legal blasts of ship 101, one per tick. */
const blastRun = (count: number): (typeof BLAST)[] =>
  Array.from({ length: count }, (_, i) => ({
    ...BLAST,
    ownerId: 101,
    startTick: i,
  }));

/** Rows as in `RECORD_REJECTIONS`: `richWorld` with one list written into it. */
const BLAST_REJECTIONS: readonly (readonly [
  string,
  string,
  unknown,
  SnapshotErrorReason,
])[] = [
  ["a list that is an object", "ecmBlasts", {}, "type"],
  ["a list that is null", "ecmBlasts", null, "type"],
  [
    "257 blasts, before it reads one",
    "ecmBlasts",
    [null, ...blastRun(MAX_ECM_BLASTS)],
    "range",
  ],
  ["a null entry", "ecmBlasts[1]", [BLAST, null], "not-object"],
  [
    "an entry with an extra key",
    "ecmBlasts[0]",
    [{ ...BLAST, radius: 6400 }],
    "unknown-key",
  ],
  [
    "a position with an extra key",
    "ecmBlasts[0].position",
    [{ ...BLAST, position: { ...BLAST.position, w: 1 } }],
    "unknown-key",
  ],
  ...(
    [
      ["no entity", 0],
      ["the planet", 1],
      ["a buoy", 4],
      ["the last reserved static id", 99],
      ["a fraction", 101.5],
      ["a negative id", -101],
      ["the next id, never issued", 105],
      ["an id above uint32", 2 ** 32],
    ] as const
  ).map(
    ([name, ownerId]) =>
      [
        `an owner that is ${name}`,
        "ecmBlasts[0].ownerId",
        [{ ...BLAST, ownerId }],
        "entity-id",
      ] as const,
  ),
  [
    "an owner that is a string",
    "ecmBlasts[0].ownerId",
    [{ ...BLAST, ownerId: "101" }],
    "type",
  ],
  [
    "a second blast of one owner and tick",
    "ecmBlasts[2]",
    [BLAST, { ...BLAST, ownerId: 101 }, { ...BLAST, pulsesLeft: 1 }],
    "entity-id",
  ],
  [
    "a missing position",
    "ecmBlasts[0].position",
    [{ ...BLAST, position: undefined }],
    "not-object",
  ],
  [
    "a NaN coordinate",
    "ecmBlasts[0].position.y",
    [{ ...BLAST, position: { x: 0, y: Number.NaN, z: 0 } }],
    "non-finite",
  ],
  [
    "a coordinate past the magnitude cap",
    "ecmBlasts[0].position.z",
    [{ ...BLAST, position: { x: 0, y: 0, z: 2 * MAX_ENTITY_MAGNITUDE } }],
    "magnitude",
  ],
  ...[-1, 1.5, 2 ** 32, "40"].map(
    (startTick) =>
      [
        `a start tick of ${JSON.stringify(startTick)}`,
        "ecmBlasts[0].startTick",
        [{ ...BLAST, startTick }],
        "counter",
      ] as const,
  ),
  ...[0, 5, 1.5, -1].map(
    (pulsesLeft) =>
      [
        `${String(pulsesLeft)} pulses left`,
        "ecmBlasts[0].pulsesLeft",
        [{ ...BLAST, pulsesLeft }],
        "range",
      ] as const,
  ),
];

describe("the E.C.M. blasts at the snapshot boundary (FOUND-23, D-09, T-34-08, T-34-09)", () => {
  it.each(BLAST_REJECTIONS)(
    "should reject %s, naming %s",
    (_name, at, list, reason) => {
      // Arrange: entities 101 to 103 live, 104 issued and gone, nextId 105.
      const snapshot = jsonOf(richWorld());
      snapshot.ecmBlasts = list;

      // Act and assert
      expect(reasonOf(snapshot)).toBe(reason);
      expect(() => parseWorldSnapshot(snapshot)).toThrow(`snapshot.${at}`);
    },
  );

  it("should reject an own __proto__ key in an entry", () => {
    const snapshot = jsonOf(richWorld());
    const entry = { ...BLAST };
    withOwnKey(entry, "__proto__");
    snapshot.ecmBlasts = [entry];

    expect(reasonOf(snapshot)).toBe("forbidden-key");
  });

  it.each<[string, unknown]>([
    ["256 blasts", blastRun(256)],
    [
      "every kind of owner, a dead ship among them, in one tick",
      [3, 100, 101, 104].map((ownerId) => ({ ...BLAST, ownerId })),
    ],
    [
      "two blasts of one owner from different ticks",
      [BLAST, { ...BLAST, startTick: 41 }],
    ],
    [
      "the bounds of the numbers",
      [
        { ...BLAST, startTick: 0, pulsesLeft: 1 },
        { ...BLAST, startTick: MAX_UINT32, pulsesLeft: 4 },
        {
          ...BLAST,
          position: { x: -MAX_ENTITY_MAGNITUDE, y: 0, z: MAX_ENTITY_MAGNITUDE },
        },
      ],
    ],
  ])("should accept %s and return them as they are", (_name, list) => {
    // Arrange
    const snapshot = jsonOf(richWorld());
    snapshot.ecmBlasts = list;

    // Act
    const parsed = parseWorldSnapshot(snapshot);

    // Assert
    expect(parsed.ecmBlasts).toEqual(list);
  });
});

/** Ids no missile of `richWorld` can name: 101 to 103 live there, 104 is gone, 105 is next. */
const UNISSUED_IDS = [
  ["the planet", 1],
  ["the sun", 2],
  ["the last reserved static id", 99],
  ["the next id, never issued", 105],
  ["the largest id", MAX_UINT32],
] as const;

describe("the ids of a missile at the snapshot boundary (AI-06, plan 35-14)", () => {
  it.each(UNISSUED_IDS)(
    "should refuse a missile whose target is %s",
    (_name, id) => {
      const snapshot = jsonOf(missileOf({ targetId: id }));

      expect(reasonOf(snapshot)).toBe("entity-id");
      expect(() => parseWorldSnapshot(snapshot)).toThrow(
        "snapshot.entities[1].nav.targetId",
      );
    },
  );

  it.each([
    ...UNISSUED_IDS,
    ["the witchpoint buoy", 4],
    ["the nav buoy", 5],
  ] as const)("should refuse a missile whose owner is %s", (_name, id) => {
    const snapshot = jsonOf(missileOf({ ownerId: id }));

    expect(reasonOf(snapshot)).toBe("entity-id");
    expect(() => parseWorldSnapshot(snapshot)).toThrow(
      "snapshot.entities[1].ownerId",
    );
  });

  it.each([
    ["nothing", 0],
    ["the main station", 3],
    ["the witchpoint buoy", 4],
    ["the nav buoy", 5],
    ["the player", 100],
    ["a ship in the world", 101],
    ["a ship that is gone", 104],
  ])("should accept a missile whose target is %s", (_name, targetId) => {
    const world = missileOf({ targetId });

    expect(restoredText(world)).toBe(JSON.stringify(snapshotWorld(world)));
  });

  it.each([
    ["nobody", 0],
    ["the main station", 3],
    ["the player", 100],
    ["a ship in the world", 101],
    ["a ship that is gone", 104],
  ])("should accept a missile whose owner is %s", (_name, ownerId) => {
    const world = missileOf({ ownerId });

    expect(restoredText(world)).toBe(JSON.stringify(snapshotWorld(world)));
  });

  it.each(UNISSUED_IDS)(
    "should still accept a ship whose target and owner are %s",
    (_name, id) => {
      const world = richWorld();
      const [ship] = world.store.live;
      if (ship === undefined) throw new Error("the world has no ship");
      ship.nav.targetId = id;
      ship.ownerId = id;

      expect(restoredText(world)).toBe(JSON.stringify(snapshotWorld(world)));
    },
  );
});

// Helpers

/** `richWorld` with its second entity a missile of the player's at ship 101. */
function missileOf(ids: {
  readonly targetId?: number;
  readonly ownerId?: number;
}): World {
  const world = richWorld();
  const missile = world.store.live[1];
  if (missile === undefined) throw new Error("the world has no second entity");
  loose(missile).kind = "missile";
  missile.nav.targetId = ids.targetId ?? 101;
  missile.ownerId = ids.ownerId ?? 100;
  return world;
}

/** The snapshot text of `world` after one restore. */
function restoredText(world: World): string {
  const text = JSON.stringify(snapshotWorld(world));
  const restored = restoreWorld(
    parseWorldSnapshot(JSON.parse(text) as unknown),
  );
  return JSON.stringify(snapshotWorld(restored));
}

/** A load of `count` standard missiles. */
function missileLoad(count: number): string[] {
  return Array.from({ length: count }, () => "EQ_MISSILE");
}

/** Six seed slots with index 1 left as a hole: `[12, <hole>, 7, 0, 255, 99]`. */
function seedWithHole(): number[] {
  const seed = new Array<number>(6);
  seed[0] = 12;
  seed[2] = 7;
  seed[3] = 0;
  seed[4] = 255;
  seed[5] = 99;
  return seed;
}

/** The record world (entities 101 to 103 live) whose station queues `pending`. */
function queueWorld(pending: readonly unknown[]): World {
  const world = recordWorld();
  loose(world.station).pending = structuredClone(pending);
  return world;
}
