// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile scenes (Phase 35, AI-06, CBT-22, plan 35-02): the player in free
 * flight far from every body, the real NPC flight stats, hulls and bounding
 * boxes, each with rows for the two missiles, and the warhead table of the
 * compiled missile catalogue. A missile enters a scene only as it does in play,
 * through a request and the drain of the world step.
 */

import { readFileSync } from "node:fs";

import { AI_REGISTRY } from "../../src/sim/ai/registry.js";
import type { AiModule } from "../../src/sim/ai/types.js";
import { applyPlayerPush, resolveShots } from "../../src/sim/combat/step.js";
import type { ShotRequest } from "../../src/sim/combat/step.js";
import { stellarContacts } from "../../src/sim/combat/stellar.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { HullData, HullTable } from "../../src/sim/combat/hit.js";
import type { SimEvent } from "../../src/sim/events.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { quatFromUnitVectors, vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { flightTableFrom, statsFor } from "../../src/sim/npc/stats.js";
import type {
  FlightRecord,
  NpcFlightStats,
  NpcStepFacts,
} from "../../src/sim/npc/stats.js";
import { npcStepFactsFor } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { DEFAULT_FRAGMENT_CHANCE } from "../../src/sim/world/debris.js";
import type {
  DebrisBox,
  DebrisContent,
  DebrisHull,
} from "../../src/sim/world/debris.js";
import type { Entity } from "../../src/sim/world/entity.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import { requestMissileLaunch } from "../../src/sim/world/missile-launch.js";
import type { MissileLaunchRequest } from "../../src/sim/world/missile-launch.js";
import { stationRandomFor } from "../../src/sim/world/station-responder.js";
import { stepWorld } from "../../src/sim/world/step.js";
import type { AiRegistry } from "../../src/sim/world/step.js";
import type {
  MissileFacts,
  WarheadTable,
} from "../../src/sim/world/warheads.js";
import { createWorld } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { debrisFixtureWithBoxes } from "./debris-fixture.js";
import { fullHullTable } from "./hull-table.js";
import { laveFixture } from "./lave.js";
import { realNpcFlightTable } from "./npc-flight.js";
import { playerInFlight, scoopOptions, stepScene } from "./scoop-scenario.js";

/** The fields of a compiled missile record the scenes read. */
interface MissileCatalogueRecord extends Omit<MissileFacts, "specKey"> {
  readonly key: string;
  readonly maxFlightSpeed: number;
  readonly maxFlightRoll: number;
  readonly maxFlightPitch: number;
  readonly thrust: number;
}

function readGenerated(file: string): unknown {
  return JSON.parse(
    readFileSync(
      new URL(`../../src/content/generated/${file}`, import.meta.url),
      "utf8",
    ),
  );
}

const RECORDS = readGenerated(
  "ships-missiles.json",
) as readonly MissileCatalogueRecord[];

/**
 * The extremes of the vendored models in Oolite's axes, `oolite_missile.dat`
 * and `oolite_missile_hardhead.dat` under `third_party/oolite/Models/`: the
 * compiled missile record carries no bounding box.
 */
const MISSILE_BOXES: ReadonlyMap<string, DebrisBox> = new Map([
  [
    "missile",
    {
      min: { x: -1.59019, y: -1.4583, z: -10.4474 },
      max: { x: 1.59019, y: 1.4583, z: 10.4474 },
    },
  ],
  [
    "ecm-proof-missile",
    {
      min: { x: -2.1372, y: -2.1372, z: -9.69881 },
      max: { x: 2.1372, y: 2.1372, z: 9.0355 },
    },
  ],
]);

/** The warhead table of the compiled missile catalogue, by missile type. */
export function missileWarheads(): WarheadTable {
  return new Map(
    RECORDS.map((record): [MissileFacts["missileType"], MissileFacts] => [
      record.missileType,
      {
        specKey: record.key,
        missileType: record.missileType,
        blastPower: record.blastPower,
        blastRadius: record.blastRadius,
        blastShaping: record.blastShaping,
        proximity: record.proximity,
        range: record.range,
        ecmResponse: record.ecmResponse,
        radius: record.radius,
        mass: record.mass,
        maxEnergy: record.maxEnergy,
        energyRechargeRate: record.energyRechargeRate,
      },
    ]),
  );
}

/**
 * The real flight table with a row for each missile. Throws when a row is
 * missing or unusable, because `statsFor` answers Oolite's defaults then
 * without a word.
 */
function missileFlightTable(): readonly NpcFlightStats[] {
  const records: FlightRecord[] = RECORDS.map((record) => ({
    key: record.key,
    maxFlightSpeed: record.maxFlightSpeed,
    maxFlightRoll: record.maxFlightRoll,
    maxFlightPitch: record.maxFlightPitch,
    thrust: record.thrust,
    mass: record.mass,
    forwardWeapon: "EQ_WEAPON_NONE",
  }));
  const table = [...realNpcFlightTable(), ...flightTableFrom(records)];
  for (const key of ["missile", "ecm-proof-missile"]) {
    if (statsFor(table, key).specKey !== key) {
      throw new Error(`the flight table has no usable row for ${key}`);
    }
  }
  return table;
}

function missileHullTable(): HullTable {
  const table = new Map<string, HullData>(fullHullTable());
  const hulls = readGenerated("ships-missile-hulls.json") as readonly (Pick<
    HullData,
    "collisionRadius" | "octree"
  > & { readonly key: string })[];
  for (const { key, collisionRadius, octree } of hulls) {
    table.set(key, { collisionRadius, octree });
  }
  return table;
}

function missileDebris(): DebrisContent {
  const base = debrisFixtureWithBoxes();
  const hulls = new Map<string, DebrisHull>(base.hulls);
  for (const record of RECORDS) {
    const boundingBox = MISSILE_BOXES.get(record.key);
    if (boundingBox === undefined) {
      throw new Error(`no bounding box for ${record.key}`);
    }
    hulls.set(record.key, {
      mass: record.mass,
      fragmentChance: DEFAULT_FRAGMENT_CHANCE,
      boundingBox,
    });
  }
  return { ...base, hulls };
}

const { layout, config } = laveFixture();
const FLIGHT = missileFlightTable();
const HULLS = missileHullTable();
const DEBRIS = missileDebris();
const WARHEADS = missileWarheads();

/** A world with the player in flight and what `stepSim` needs to step it. */
export interface MissileScene {
  readonly player: FlightState;
  readonly world: World;
  readonly combat: PlayerCombatState;
  readonly options: StepOptions;
}

export interface MissileWorldOptions {
  readonly worldSeed?: number;
  /** The player's flight speed in m/s; 0 by default. */
  readonly playerSpeed?: number;
  /** Replaces the real warhead table; null steps the world without one. */
  readonly warheads?: WarheadTable | null;
}

/** An empty world: the player at `FAR` (`./scoop-scenario.ts`), facing -Z. */
export function missileWorld(options: MissileWorldOptions = {}): MissileScene {
  const { worldSeed = 1, playerSpeed = 0, warheads = WARHEADS } = options;
  const base = scoopOptions();
  if (base.combat === undefined) throw new Error("the scene has no combat");
  return {
    player: playerInFlight(playerSpeed),
    world: createWorld(worldSeed),
    combat: createPlayerCombatState(),
    options: {
      ...base,
      npcFlight: FLIGHT,
      ...(warheads === null ? {} : { warheads }),
      combat: { ...base.combat, hulls: HULLS, debris: DEBRIS },
    },
  };
}

/** `ticks` steps of the whole simulation with no input, and their events. */
export function stepMissiles(scene: MissileScene, ticks: number): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i += 1) {
    events.push(
      ...stepScene(scene.player, scene.world, scene.combat, scene.options),
    );
  }
  return events;
}

/** The live missiles, ascending by id. */
export function missilesOf(world: World): Entity[] {
  return world.store.live.filter((entity) => entity.kind === "missile");
}

/**
 * Request a launch and step the scene `ticks` times, the step of the launch
 * included. Throws when the drain spawned no missile, or more than one: a
 * request that must be refused is pushed and stepped by the test itself.
 */
export function launchAndStep(
  scene: MissileScene,
  request: MissileLaunchRequest,
  ticks = 1,
): { readonly missile: Entity; readonly events: readonly SimEvent[] } {
  const before = new Set(missilesOf(scene.world).map((entity) => entity.id));
  requestMissileLaunch(scene.world, request);
  const events = stepMissiles(scene, 1);
  const [missile, ...others] = missilesOf(scene.world).filter(
    (entity) => !before.has(entity.id),
  );
  if (missile === undefined || others.length > 0) {
    throw new Error(
      `the drain spawned ${String(missile === undefined ? 0 : others.length + 1)} missiles for one request`,
    );
  }
  events.push(...stepMissiles(scene, ticks - 1));
  return { missile, events };
}

/** Where a test puts a missile that is already in flight. */
export interface MissilePlacement {
  readonly position: Vec3;
  /** The unit vector it flies along. */
  readonly nose: Vec3;
  /** Its flight speed in m/s; it is also the speed the missile then keeps. */
  readonly speed: number;
}

/**
 * Launch a missile through the real drain, step the world 31 ticks and then set
 * the live missile down at `pose`, without what is left of the launch's drift.
 *
 * It flies first because of the fuse of plan 35-13: a missile younger than 30
 * ticks cannot collide, so nothing could hit it where it is put.
 *
 * It flies on along its nose: its own AI may have turned it to its target by
 * then, or be about to, so it is laid to sleep. An order of `stepWithEnds` wakes
 * it.
 */
export function placeMissile(
  scene: MissileScene,
  pose: MissilePlacement,
  request: MissileLaunchRequest,
): Entity {
  const { missile } = launchAndStep(scene, request, 31);
  missile.position = { ...pose.position };
  missile.orientation = quatFromUnitVectors(vec(0, 0, -1), pose.nose);
  missile.speed = pose.speed;
  missile.nav.desiredSpeed = pose.speed;
  missile.velocity = vec(0, 0, 0);
  missile.nav.behaviour = "IDLE";
  if (missile.ai !== null) missile.ai.wakeTick = 0;
  return missile;
}

/** What `stepWorldWith` hands on to the resolution of the shots. */
interface SteppedWorld {
  readonly events: SimEvent[];
  readonly facts: NpcStepFacts;
  readonly stationRandom: () => number;
}

/** The world stage of one tick with `registry`, as `stepSim` runs it. */
function stepWorldWith(
  scene: MissileScene,
  registry: AiRegistry,
): SteppedWorld {
  const { player, world, combat, options } = scene;
  player.tick += 1;
  const facts = npcStepFactsFor(
    options,
    combat,
    { player, layout, world },
    config,
  );
  const stationRandom = stationRandomFor(world, player.tick);
  const push = { x: 0, y: 0, z: 0 };
  const events = stepWorld(
    world,
    player,
    layout,
    DT,
    registry,
    facts,
    push,
    [],
    stationRandom,
  );
  applyPlayerPush(player, push);
  return { events, facts, stationRandom };
}

/**
 * One tick of the full world with `registry` and the laser shots `shots`:
 * `stepWorld` and then `resolveShots`, in the order and with the facts of
 * `stepSim`. The player does not fly and fires nothing but `shots`.
 */
export function stepWithRegistry(
  scene: MissileScene,
  registry: AiRegistry,
  shots: readonly ShotRequest[] = [],
): SimEvent[] {
  const { player, world, combat, options } = scene;
  const { events, facts, stationRandom } = stepWorldWith(scene, registry);
  const stellarRecords = stellarContacts(world, true, player, layout);
  events.push(
    ...resolveShots(
      world,
      true,
      player,
      combat,
      shots,
      options,
      DT,
      layout,
      registry,
      undefined,
      [],
      facts,
      stationRandom,
      stellarRecords,
    ),
  );
  return events;
}

/** Which missiles ask for an end in a step, and for which one. */
export type EndOrders = ReadonlyMap<EntityId, "detonate" | "selfDestruct">;

/**
 * The real registry, but the missiles of `ends` think only of their end: the
 * priority module is a copy of the real one with its `think` wrapped. Every
 * other think, every handler and every other module is the real one.
 */
function registryWithEnds(world: World, ends: EndOrders): AiRegistry {
  const { priority } = AI_REGISTRY;
  const think: AiModule["think"] = (ctx) => {
    const end = ends.get(ctx.self);
    if (end === undefined || world.store.get(ctx.self)?.kind !== "missile") {
      return priority.think(ctx);
    }
    ctx.ctl[end](ctx.self);
  };
  return { ...AI_REGISTRY, priority: { ...priority, think } };
}

/** Make the missiles of `ends` think in the next step. */
function wakeForEnds({ player, world }: MissileScene, ends: EndOrders): void {
  for (const id of ends.keys()) {
    const ai = world.store.get(id)?.ai;
    if (ai) ai.wakeTick = player.tick + 1;
  }
}

/**
 * One tick of the full world (`stepWithRegistry`) in which each missile of
 * `ends` asks for its end, through the real think and the real control, without
 * a tree of its own.
 *
 * This stays the route for the tests of what an end does. What makes a missile
 * ask for one is tested on its tree.
 */
export function stepWithEnds(
  scene: MissileScene,
  ends: EndOrders,
  shots: readonly ShotRequest[] = [],
): SimEvent[] {
  wakeForEnds(scene, ends);
  return stepWithRegistry(scene, registryWithEnds(scene.world, ends), shots);
}

/**
 * The first half of `stepWithEnds`: the world step alone, which leaves the ends
 * in the queue. For the tests of the queue.
 */
export function stepWorldWithEnds(
  scene: MissileScene,
  ends: EndOrders,
): SimEvent[] {
  wakeForEnds(scene, ends);
  return stepWorldWith(scene, registryWithEnds(scene.world, ends)).events;
}
