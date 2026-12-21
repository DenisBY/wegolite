// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Node twin of a populated session with the priority AI on (Phase 23,
 * plan 23-30, D-19), and the scenario tools that read it.
 *
 * It builds what a `?test=1&ai=1` session builds, through the same shared
 * sources as the tick replay (`tests/helpers/tick-script.ts`):
 *
 * - the content: the committed NPC, debris, explosion and commodity records
 *   plus the two AI tables (`auto-ai-map.json`, `role-categories.json`),
 *   validated with the strict schemas and built by `trafficContent`, so
 *   `TrafficContent.ai` is present as with the AI flag on;
 * - the world: `createWorldLifecycle` with `createSystemPopulate(..., () =>
 *   true)` over the system's layout and the galaxy-0 list, begun at the
 *   `launched` event from the system's market seed, as the event router does;
 * - the step: `stepSim` with `buildStepOptions` carrying the dock geometry, the
 *   masses, the full hull table (ship and static hulls), the NPC weapons, the
 *   flight table, the debris and the AI content (`aiSystemFactsFor` through
 *   `buildStepOptions`), as `sim-driver.ts` passes them with the flag on.
 *
 * The player launches (`launch`, then `skipLaunch`) and is then flown by the
 * caller's intent. Expected outcomes in the tests that use it come from
 * Oolite's rules, never from this twin. Node only: `readFileSync`, no DOM, no
 * timing (the cost reading times it from `tests/measure/`).
 */

import { readFileSync } from "node:fs";

import {
  buildStepOptions,
  internalDamageFactsFor,
} from "../../src/app/session/step-options.js";
import type { AiStepContent } from "../../src/app/session/step-options.js";
import {
  createSystemPopulate,
  trafficContent,
} from "../../src/app/session/traffic.js";
import type { TrafficContent } from "../../src/app/session/traffic.js";
import { createWorldLifecycle } from "../../src/app/session/world-lifecycle.js";
import { parseComms } from "../../src/content/comms.js";
import { AutoAiMapSchema } from "../../src/content/schemas/auto-ai-map.js";
import { CommoditySchema } from "../../src/content/schemas/commodity.js";
import { EquipmentSchema } from "../../src/content/schemas/equipment.js";
import type { Equipment } from "../../src/content/schemas/equipment.js";
import { ExplosionCatalogueSchema } from "../../src/content/schemas/explosion.js";
import { RoleCategoriesSchema } from "../../src/content/schemas/role-categories.js";
import { DebrisCatalogueSchema } from "../../src/content/schemas/ship-debris.js";
import { NpcShipCatalogueSchema } from "../../src/content/schemas/ship-npc.js";
import type { Commodity, System } from "../../src/content/types.js";
import { createFlightScriptAi } from "../../src/sim/ai/pilots/flight-script.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { Command } from "../../src/sim/commands.js";
import type { DockGeometry } from "../../src/sim/dock/geometry.js";
import { loadCargoPods } from "../../src/sim/economy/cargo.js";
import type { Cargo } from "../../src/sim/economy/cargo.js";
import { marketSeedForSystem } from "../../src/sim/economy/market.js";
import type { SimEvent } from "../../src/sim/events.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import type { ControlIntent } from "../../src/sim/flight/controller.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { add, identity, length, sub, vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { newProfile } from "../../src/sim/player/profile.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { crewContentFrom } from "../../src/sim/world/crew-character.js";
import type { CrewContent } from "../../src/sim/world/crew-character.js";
import type { Entity } from "../../src/sim/world/entity.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import { deriveSystemLayout } from "../../src/sim/world/layout.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { isScanClass } from "../../src/sim/world/populate.js";
import { killEntity, spawnEntity } from "../../src/sim/world/world.js";
import type { RepopulatorRates } from "../../src/sim/world/population/plan.js";
import type { World } from "../../src/sim/world/world.js";
import { laveDockGeometry } from "./dock-pose.js";
import { fullHullTable } from "./hull-table.js";
import { laveFixture } from "./lave.js";
import { dockGeometryOf, stationSpecOf } from "./stations.js";

/** A committed generated file, read with `readFileSync` and parsed. */
function committedJson(name: string): unknown {
  return JSON.parse(
    readFileSync(
      new URL(`../../src/content/generated/${name}`, import.meta.url),
      "utf8",
    ),
  );
}

let cachedContent: TrafficContent | undefined;
let cachedCommodities: readonly Commodity[] | undefined;
let cachedGalaxy: readonly System[] | undefined;

function commodities(): readonly Commodity[] {
  cachedCommodities ??= (committedJson("commodities.json") as unknown[]).map(
    (record) => CommoditySchema.parse(record),
  );
  return cachedCommodities;
}

let cachedEquipment: readonly Equipment[] | undefined;

/** The committed equipment catalogue, validated with the strict schema. */
function equipmentCatalogue(): readonly Equipment[] {
  cachedEquipment ??= (committedJson("equipment.json") as unknown[]).map(
    (record) => EquipmentSchema.parse(record),
  );
  return cachedEquipment;
}

/** The galaxy-0 system list as the session's galaxy getter holds it. */
export function galaxy0(): readonly System[] {
  // The committed list, read as tick-script.ts and lavePopulatedWorld read it.
  cachedGalaxy ??= committedJson("systems/g0.json") as System[];
  return cachedGalaxy;
}

/** The committed traffic content with the two AI tables, as with `?test=1&ai=1`. */
export function committedAiTrafficContent(): TrafficContent {
  cachedContent ??= trafficContent(
    NpcShipCatalogueSchema.parse(committedJson("ships-npc.json")),
    {
      debris: DebrisCatalogueSchema.parse(committedJson("ships-debris.json")),
      explosions: ExplosionCatalogueSchema.parse(
        committedJson("explosions.json"),
      ),
      commodities: commodities(),
      autoAi: AutoAiMapSchema.parse(committedJson("auto-ai-map.json")),
      roleCategories: RoleCategoriesSchema.parse(
        committedJson("role-categories.json"),
      ),
    },
  );
  return cachedContent;
}

let cachedCrew: CrewContent | undefined;

/**
 * The crew tables of the committed comms and galaxy 0 (Phase 32, plan 32-14):
 * built as the app's `crewContentOf` builds them, each system as
 * `{ name, government, inhabitant }` in index order, so the twin's NPCs
 * abandon ship as a session's do.
 */
function crewContent(): CrewContent {
  if (cachedCrew === undefined) {
    const comms = parseComms(committedJson("comms.json"));
    cachedCrew = crewContentFrom(
      comms.entries,
      comms.digrams,
      galaxy0().map(({ name, government, inhabitant }) => ({
        name,
        government,
        inhabitant,
      })),
    );
  }
  return cachedCrew;
}

/** The AI step content the sim driver passes with the flag on. */
export function aiStepContent(content: TrafficContent): AiStepContent {
  const ai = content.ai;
  if (ai === undefined) throw new Error("the content carries no AI tables");
  return {
    galaxy: galaxy0(),
    commodities: commodities(),
    roleCategories: ai.roleCategories,
    shipKinds: ai.shipKinds,
    launchRecords: ai.launchRecords,
    crew: crewContent(),
  };
}

/** A populated session with the AI on, after the player's launch. */
export interface AiWorldTwin {
  readonly state: FlightState;
  readonly combat: PlayerCombatState;
  readonly system: System;
  readonly layout: SystemLayout;
  readonly config: ReturnType<typeof laveFixture>["config"];
  readonly content: TrafficContent;
  /** The options every step receives (the same object each tick). */
  readonly options: StepOptions;
  /** The live world. */
  readonly world: World;
  /** One fixed step with `intent` (idle by default); returns its events. */
  step(intent?: ControlIntent, commands?: readonly Command[]): SimEvent[];
}

/** What `aiWorldTwin` builds. */
export interface AiWorldTwinOptions {
  /**
   * The lifecycle epoch of the live world (`worldSeedFor(marketSeed, epoch)`),
   * 1 by default: `epoch - 1` worlds are begun and ended first.
   */
  readonly epoch?: number;
  /**
   * Called once with the freshly populated live world, before its first
   * step: a scenario arranges its starting facts here (a ship's route, fuel).
   */
  readonly arrange?: (world: World) => void;
  /**
   * The galaxy-0 system the player launches in (`g0-s<index>`), Lave by
   * default. Its layout, main station and dock geometry are the session's.
   */
  readonly systemId?: string;
  /**
   * The player's hold (plan 23.1-17). Given, the player has launched with it
   * as the session launches (Phase 24, D-01): the combat state's stored hold
   * holds its pods (`loadCargoPods`), and the step carries the player's
   * internal-damage facts as the session builds them (`internalDamageFactsFor`
   * over the committed equipment and commodities), so the AI sees the hold's
   * capacity and use (`NpcStepFacts.playerHold`). Absent, as before, the step
   * carries none and the player's hold reads empty with capacity 0.
   */
  readonly playerCargo?: Cargo;
  /**
   * Ask for repopulation (Phase 26, WORLD-19), off by default: the step
   * options then carry the repopulation facts, built by `buildStepOptions`
   * from the traffic and AI content as the session will build them (plan
   * 26-12), and the world's repopulation clock runs. Off, the twin is the
   * twin it was before Phase 26 and its hashes do not move.
   */
  readonly repop?: boolean;
  /**
   * Test-only: maps the system's repopulator rates to the rates the facts
   * carry, so a test can force a gate to fire (plans 26-08 to 26-14). Read
   * only with `repop`; no production path can change a rate.
   */
  readonly repopRates?: (rates: RepopulatorRates) => RepopulatorRates;
}

/**
 * Remove every pirate-role ship (role `pirate` or `pirate-*`) of `world`, for
 * an `arrange` hook before the first step; returns how many. Since the
 * switch-on (plan 23.1-20) every priority ship carries the `fire` param from
 * its creation (`createPriorityAi`, the A3 rule), so a scenario about another
 * ship's conduct removes the pirates whose robberies would otherwise share its
 * world.
 */
export function removePirateShips(world: World): number {
  const pirates = world.store.live.filter((ship) =>
    (ship.role ?? "").startsWith("pirate"),
  );
  for (const ship of pirates) killEntity(world, ship.id);
  return pirates.length;
}

/** The system record, layout and dock geometry the twin flies in. */
function systemScene(systemId: string | undefined): {
  readonly system: System;
  readonly layout: SystemLayout;
  readonly dock: DockGeometry;
} {
  const lave = laveFixture();
  if (systemId === undefined || systemId === lave.system.id) {
    return {
      system: lave.system,
      layout: lave.layout,
      dock: laveDockGeometry(),
    };
  }
  const system = galaxy0().find((entry) => entry.id === systemId);
  if (system === undefined) throw new Error(`no galaxy-0 system ${systemId}`);
  return {
    system,
    layout: deriveSystemLayout(system, stationSpecOf(system.station)),
    dock: dockGeometryOf(system.station),
  };
}

/**
 * A populated session with the AI on, in Lave unless `systemId` says
 * otherwise. The player has launched and the live world exists; the next
 * world step is the caller's.
 */
export function aiWorldTwin(twinOptions: AiWorldTwinOptions = {}): AiWorldTwin {
  const epoch = twinOptions.epoch ?? 1;
  const { config } = laveFixture();
  const { system, layout, dock } = systemScene(twinOptions.systemId);
  const content = committedAiTrafficContent();
  const state = initFlightState(layout);
  const combat = createPlayerCombatState();
  const profile = newProfile();
  const marketSeed = marketSeedForSystem(system.id);
  const lifecycle = createWorldLifecycle({
    traffic: true,
    populate: createSystemPopulate(
      () => content,
      () => layout,
      () => system,
      () => galaxy0(),
      () => true,
    ),
  });
  for (let i = 1; i < epoch; i += 1) {
    lifecycle.begin(marketSeed);
    lifecycle.end();
  }
  const cargo = twinOptions.playerCargo;
  if (cargo !== undefined) {
    combat.hold = loadCargoPods(cargo, commodities()).pods;
  }
  const built = buildStepOptions({
    fuel: profile.fuel,
    system,
    target: undefined,
    stationMass: layout.stationMass,
    equipment: new Set(profile.equipment),
    dock,
    shipMasses: content.masses,
    laserMounts: profile.laserMounts,
    hulls: fullHullTable(),
    npcWeapons: content.weapons,
    npcFlight: content.flight,
    ...(content.debris === undefined ? {} : { debris: content.debris }),
    ...(cargo === undefined
      ? {}
      : {
          internalDamage: internalDamageFactsFor(profile, equipmentCatalogue()),
        }),
    ai: aiStepContent(content),
    ...(content.ai === undefined
      ? {}
      : {
          population: {
            records: content.populationRecords,
            autoAi: content.ai.autoAiMap,
            lanes: layout,
          },
        }),
    repop: twinOptions.repop ?? false,
  });
  const options = withRepopRates(built, twinOptions.repopRates);

  const step = (
    intent: ControlIntent = ZERO_INTENT,
    commands: readonly Command[] = [],
  ): SimEvent[] => {
    const events = stepSim(
      state,
      lifecycle.world,
      layout,
      config,
      intent,
      commands,
      DT,
      options,
      combat,
    );
    for (const event of events) {
      if (event.kind === "launched") {
        lifecycle.begin(marketSeed);
        const world = lifecycle.world;
        if (world !== undefined) twinOptions.arrange?.(world);
      } else if (event.kind === "docked") lifecycle.end();
    }
    return events;
  };

  step(ZERO_INTENT, [{ kind: "launch" }]);
  step(ZERO_INTENT, [{ kind: "skipLaunch" }]);
  for (let i = 0; i < 4 && lifecycle.world === undefined; i += 1) step();
  if (lifecycle.world === undefined) {
    throw new Error("the twin's launch began no world");
  }

  return {
    state,
    combat,
    system,
    layout,
    config,
    content,
    options,
    get world(): World {
      const world = lifecycle.world;
      if (world === undefined) throw new Error("the twin has no live world");
      return world;
    },
    step,
  };
}

/** The step options with the test-only rates override applied to the repopulation facts. */
function withRepopRates(
  options: StepOptions,
  repopRates: AiWorldTwinOptions["repopRates"],
): StepOptions {
  const facts = options.repopulation;
  if (facts === undefined || repopRates === undefined) return options;
  return {
    ...options,
    repopulation: { ...facts, rates: repopRates(facts.rates) },
  };
}

/** Ticks of full pitch that turn the launched player off the dock axis. */
const PARK_PITCH_TICKS = 90;
/** Ticks at full speed that carry the player clear of the axis and the buoy. */
const PARK_CRUISE_TICKS = 1_200;
/** Ticks at full brake that bring the player to rest. */
const PARK_BRAKE_TICKS = 600;
/** Every tick of the parking manoeuvre. */
export const PARK_TICKS =
  PARK_PITCH_TICKS + PARK_CRUISE_TICKS + PARK_BRAKE_TICKS;

/**
 * The player's intent on the `index`-th tick after the launch (0-based) of the
 * parking manoeuvre, idle after it: full pitch off the dock axis, full speed
 * clear of it and of the station's nav buoy, full brake to rest some
 * kilometres beside the station. An idle launched Cobra flies straight into
 * the buoy, 10 km out on the axis, and then the world freezes (D-01).
 */
export function parkingIntent(index: number): ControlIntent {
  if (index < PARK_PITCH_TICKS) return { ...ZERO_INTENT, pitch: 1 };
  if (index < PARK_PITCH_TICKS + PARK_CRUISE_TICKS) {
    return { ...ZERO_INTENT, speed: 1 };
  }
  if (index < PARK_TICKS) return { ...ZERO_INTENT, speed: -1 };
  return ZERO_INTENT;
}

/** Fly the whole parking manoeuvre; returns its events. */
export function parkPlayer(twin: AiWorldTwin): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < PARK_TICKS; i += 1) {
    events.push(...twin.step(parkingIntent(i)));
  }
  return events;
}

/**
 * Put the resting player `metres` from `position` (along +x), as if it had
 * flown there: a listener for the comms a scenario expects to reach it.
 */
export function placePlayerNear(
  twin: AiWorldTwin,
  position: Vec3,
  metres: number,
): void {
  twin.state.position = add(position, vec(metres, 0, 0));
  twin.state.speed = 0;
}

/** The record key of the test attacker: the `?test=1` hooks' viper. */
const ATTACKER_KEY = "viper";

/**
 * Spawn a viper `metres` from `target` (along +z) flying Oolite's attack
 * behaviours at `target` and firing (the flight-script pilot of the
 * `?test=1` attacker hook, aimed at a ship instead of the player). Throws when
 * the world refuses it, so a scenario can never pass without its fight.
 */
export function spawnAttacker(
  twin: AiWorldTwin,
  target: Entity,
  metres: number,
): Entity {
  const record = twin.content.records.find(
    (entry) => entry.key === ATTACKER_KEY,
  );
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new Error("no viper record with a known scan class");
  }
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: add(target.position, vec(0, 0, metres)),
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai: createFlightScriptAi(twin.state.tick, {
        script: "attack",
        targetId: target.id,
        fire: true,
      }),
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the attacker was refused: ${result.reason}`);
  return result.entity;
}

/** The compiled top speed of a hull (`max_flight_speed`). */
export function maxFlightSpeedOf(twin: AiWorldTwin, specKey: string): number {
  const stats = twin.content.flight.find((entry) => entry.specKey === specKey);
  if (stats === undefined) throw new Error(`no flight record for ${specKey}`);
  return stats.maxFlightSpeed;
}

/** The live debris pieces (cargo pods and wreckage) of a world. */
export function debrisCount(world: World): number {
  return world.store.live.filter(
    (entity) =>
      !entity.dead && (entity.kind === "cargo" || entity.kind === "wreckage"),
  ).length;
}

/** The distance between two points. */
export function distanceBetween(a: Vec3, b: Vec3): number {
  return length(sub(a, b));
}

/** What a scenario run saw. */
export interface RunLog {
  /** Every event of every stepped tick, in order. */
  readonly events: SimEvent[];
  /** The tick each removed entity left on (`entityRemoved`). */
  readonly removedAt: Map<EntityId, number>;
  /** Where each removed entity was on the last tick it was live. */
  readonly lastPosition: Map<EntityId, Vec3>;
  /** The most debris pieces live at any tick boundary of the run. */
  maxDebris: number;
  /** The ticks stepped. */
  ticks: number;
}

/**
 * Step the twin idle for at most `maxTicks`, or until `done` answers true
 * after a step, recording what a scenario asserts on. Throws if the player
 * dies, because a dead player freezes the world (D-01) and every later
 * assertion would read a frozen world.
 */
export function runTwin(
  twin: AiWorldTwin,
  maxTicks: number,
  done: (log: RunLog) => boolean = () => false,
): RunLog {
  const log: RunLog = {
    events: [],
    removedAt: new Map(),
    lastPosition: new Map(),
    maxDebris: debrisCount(twin.world),
    ticks: 0,
  };
  const before = new Map<EntityId, Vec3>();
  for (let i = 0; i < maxTicks; i += 1) {
    before.clear();
    for (const entity of twin.world.store.live) {
      before.set(entity.id, entity.position);
    }
    const events = twin.step();
    log.ticks += 1;
    if (twin.state.mode === "dead") throw new Error("the player died");
    for (const event of events) {
      log.events.push(event);
      if (event.kind !== "entityRemoved") continue;
      log.removedAt.set(event.id, twin.state.tick);
      const position = before.get(event.id);
      if (position !== undefined) log.lastPosition.set(event.id, position);
    }
    log.maxDebris = Math.max(log.maxDebris, debrisCount(twin.world));
    if (done(log)) break;
  }
  return log;
}

/** The ships of `world` whose leader is `leader` (Oolite's escorts). */
export function escortsOf(world: World, leader: Entity): Entity[] {
  return world.store.live.filter(
    (entity) => entity.ownerId === leader.id && entity.role === "escort",
  );
}

/** The tree a ship's priority AI flies, or null. */
export function treeOf(entity: Entity): unknown {
  return entity.ai?.aiKey === "priority" ? entity.ai.params["tree"] : null;
}
