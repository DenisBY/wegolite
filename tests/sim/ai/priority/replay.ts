// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The replay harness of the priority-AI port (Phase 23, plan 23-08): every
 * port plan (23-11 to 23-23, 23-33) replays one ported function, or a whole
 * start, against an oracle fixture recorded from Oolite's own scripts
 * (`tests/oracles/ai/`, plan 23-03).
 *
 * - `loadAiFixture` parses a fixture with `AiFixtureSchema`.
 * - `fakeView(fixture, tick)` answers every `WorldView` member from the
 *   fixture's facts (with the scenario's fact changes up to `tick` applied).
 *   It is typed `WorldView`, so a member a later plan adds fails typecheck
 *   here until that plan answers it.
 * - `recordingControl(fixture, options)` is a Proxy that records every
 *   control call, so a later `ShipControl` member needs no harness edit. A
 *   member the oracle recorded a return value for (`exitSystem`,
 *   `offerToEscort`) returns that value. A self-addressed event the oracle
 *   delivered nested in that call (`shipWitchspaceBlocked` from `exitSystem`,
 *   `helpRequestReceived` from `requestHelpFromGroup`, `escortAccepted` from
 *   `offerToEscort`, `shipTargetLost` from a target clear) is delivered to the
 *   replayed module's own `onEvent` on the same context before the call
 *   returns, as plan 23-11's inline sink does under D-21 (round-2 R2-H3).
 *   `scheduleWake` also applies the world's earlier-wins rule to the
 *   component when one is given.
 * - `scriptedRandom(fixture, ship)` returns the ship's recorded
 *   `Math.random()` values in order and counts them; the engine draws
 *   (`engineDraws`, `randf()` in the C) are never fed to it.
 * - `replayEval(fixture, at, fn)` restores a recorded eval entry's state (or
 *   starts from a given point), runs one function on a fresh context, and
 *   returns the result, the draws, the params and the calls for comparison.
 *   With `targetSets` (plan 23-22) a `setTarget` call is matched against the
 *   actor's recorded target sets and delivers the self-addressed events the
 *   oracle recorded right after each (round-2 R2-H3).
 *
 * The oracle side never imports Wegolite code; this harness is the bridge.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  NO_ENTITY,
  type AiEquipmentKey,
  type BehaviourId,
  type EntityId,
  type ScanClass,
  BEHAVIOUR_IDS,
  SCAN_CLASSES,
} from "../../../../src/sim/world/ids.js";
import {
  AI_EVENT_NAMES,
  type AiComponent,
  type AiContext,
  type AiEvent,
  type AiEventName,
  type AiModule,
  type ParamValue,
} from "../../../../src/sim/ai/types.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import { readSharedParam } from "../../../../src/sim/world/view-impl.js";
import type {
  BodyView,
  CargoSpaceView,
  ShipSystemsView,
  ShipView,
  StationAllegiance,
  SystemInfoView,
  WorldView,
} from "../../../../src/sim/world/view.js";
import { identity, length, sub } from "../../../../src/sim/math.js";
import { wakeTickAfter } from "../../../../src/sim/ai/time.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import {
  AiFixtureSchema,
  type AiFixture,
  type AiValue,
  type ShipFacts,
  type StationFacts,
  type TraceEntry,
} from "../../../oracles/ai/schema.js";
import {
  readSlot,
  setCacheEntry,
  setCachedOdds,
  setCachedPosition,
  setDockingClearPos,
  setLtcacheEntry,
  writeConstructorState,
  writeEntry,
  writeSlot,
  type CacheEntryName,
  type LtcacheEntryName,
  type PriorityEntryName,
} from "../../../../src/sim/ai/priority/state.js";

/** The fake view's player id: outside every fixture's ship and station ids. */
export const FAKE_PLAYER_ID = 0x7ffffff0;
/** The fake view's planet and sun ids. */
export const FAKE_PLANET_ID = 0x7ffffff1;
export const FAKE_SUN_ID = 0x7ffffff2;

/** Oolite's `SCANNER_MAX_RANGE` (`ShipEntity.h`). */
const SCANNER_MAX_RANGE = 25600;

/** The statuses of a ship that has left the universe (dead, or docked and retired). */
const GONE_STATUSES: readonly string[] = ["STATUS_DEAD", "STATUS_DOCKED"];

/** Parse a fixture under `tests/oracles/ai/fixtures/`, e.g. `core/first-wake`. */
export function loadAiFixture(id: string): AiFixture {
  const path = join(process.cwd(), "tests/oracles/ai/fixtures", `${id}.json`);
  return AiFixtureSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

// ---------------------------------------------------------------------------
// The view

/** The ship facts of `id` at `tick`: the scenario's changes up to it applied in order. */
export function shipFactsAt(
  fixture: AiFixture,
  id: number,
  tick: number,
): ShipFacts | undefined {
  const base = fixture.facts.ships.find((ship) => ship.id === id);
  if (base === undefined) return undefined;
  let facts: ShipFacts = base;
  for (const change of fixture.changes) {
    if (change.ship !== id || change.tick > tick) continue;
    const defined = Object.fromEntries(
      Object.entries(change).filter(
        ([key, value]) =>
          key !== "tick" && key !== "ship" && value !== undefined,
      ),
    );
    facts = { ...facts, ...defined };
  }
  return facts;
}

function vec3(v: readonly [number, number, number]): Vec3 {
  return { x: v[0], y: v[1], z: v[2] };
}

function scanClassOf(name: string): ScanClass {
  return (SCAN_CLASSES as readonly string[]).includes(name)
    ? (name as ScanClass)
    : "CLASS_NOT_SET";
}

function behaviourOf(name: string): BehaviourId {
  const bare = name.replace(/^BEHAVIOUR_/, "");
  return (BEHAVIOUR_IDS as readonly string[]).includes(bare)
    ? (bare as BehaviourId)
    : "IDLE";
}

const ALLEGIANCES: readonly StationAllegiance[] = [
  "galcop",
  "hunter",
  "neutral",
  "pirate",
  "thargoid",
];

/**
 * A `WorldView` over the fixture's facts at `tick`. Ship and station ids are
 * the fixture's; the player, planet and sun get the `FAKE_*` ids.
 *
 * The plan 23-34 members read the recorded facts: `alertCondition`,
 * `hasHostileTarget`, `isFleeing`, `maxEscorts`, the escorts and the defense
 * targets per ship (ids the view knows only), the facts groups' ships,
 * `player.roleWeights` and `player.score`. `sharedParam` reads the AI
 * components the replay holds (`components`, by ship id) under the world's
 * own rule (`readSharedParam`); a ship without one reads `undefined`.
 *
 * The plan 23-38 members: `ship(id).maxSpeed` is the facts' `maxSpeed`;
 * `threatAssessment` is the ship's recorded engine answer
 * (`engine.threatAssessment`, full or quick), the player's through
 * `facts.player.ship`; the planet, the sun and an unknown id answer 0, and a
 * ship or station without a recorded answer throws, naming the fixture and
 * the id, rather than guess. `roleInCategory` and `shipInRoleCategory` (with
 * the ship's primary role) read `facts.roleCategories`, false for a category
 * the facts do not list. `scanner(self, true)` skips `CLASS_CARGO` and
 * `CLASS_ROCK` bodies (`ShipEntity.m:8486-8526`).
 *
 * Plan 23-12: the player's ship among the facts (`facts.player.ship`) is the
 * view's `playerId`, a `player` body that `ship` does not answer (the real
 * view's rule), with its target as the ident target and its bounty as the
 * legal status. A ship whose status is `STATUS_DEAD` or `STATUS_DOCKED` has
 * left the universe and the view no longer sees it (a dead facts-group leader
 * reads none, the weak leader). A ship with escorts and no facts group
 * founds its escort group: its `groupId` is its own id, each escort's
 * `groupId` and `ownerId` are the mother's, and `groupLeader` and
 * `groupMembers` answer for that id (`ShipEntity.m:1588-1592`, Wegolite's
 * rule in `src/sim/world/requests.ts`).
 *
 * Plan 23-14 (D-15): `holdComposition` is the ship's `cargoList` fact (the
 * oracle takes the hold as a scenario fact) and `marketCommodity` the main
 * station's market entry.
 */
export function fakeView(
  fixture: AiFixture,
  tick: number,
  components: ReadonlyMap<EntityId, AiComponent> = new Map(),
): WorldView {
  const facts = fixture.facts;
  // Plan 23-12: the player's ship among the facts is the view's player
  // (Oolite's `isPlayer`), else the fake id.
  const playerId = facts.player.ship ?? FAKE_PLAYER_ID;
  // A dead or docked ship has left the universe (Wegolite retires it), so
  // the view no longer sees it (plan 23-12).
  const ship = (id: EntityId): ShipFacts | undefined => {
    const f = shipFactsAt(fixture, id, tick);
    return f === undefined || GONE_STATUSES.includes(f.status) ? undefined : f;
  };
  const station = (id: EntityId): StationFacts | undefined =>
    facts.stations.find((s) => s.id === id);

  // Plan 23-12: a ship with escorts and no facts group shares its escort
  // group as its group (`ShipEntity.m:1588-1592`), Wegolite's rule that the
  // ship founds the group its escorts join (`groupId` its own id, each
  // escort's `ownerId` the mother; `src/sim/world/requests.ts`).
  const motherOf = (id: EntityId): EntityId => {
    const own = shipFactsAt(fixture, id, tick);
    if (own === undefined || own.group !== null) return NO_ENTITY;
    const mother = facts.ships.find(
      (s) =>
        shipFactsAt(fixture, s.id, tick)?.escorts.includes(id) === true &&
        shipFactsAt(fixture, s.id, tick)?.group === null,
    );
    return mother?.id ?? NO_ENTITY;
  };
  const foundsEscortGroup = (id: EntityId): boolean => {
    const own = shipFactsAt(fixture, id, tick);
    return own !== undefined && own.group === null && own.escorts.length > 0;
  };
  const groupIdOf = (id: EntityId, f: ShipFacts): EntityId =>
    f.group ?? (foundsEscortGroup(id) ? id : motherOf(id));

  const shipView = (id: EntityId): ShipView | undefined => {
    const f = ship(id);
    if (f === undefined || id === playerId) return undefined;
    return {
      id,
      kind: "ship",
      scanClass: scanClassOf(f.scanClass),
      position: vec3(f.position),
      orientation: identity(),
      speed: f.speed,
      radius: 0,
      behaviour: behaviourOf(f.behaviour),
      targetId: f.target ?? NO_ENTITY,
      destination: vec3(f.position),
      desiredRange: 0,
      desiredSpeed: 0,
      bounty: f.bounty,
      role: f.primaryRole,
      groupId: groupIdOf(id, f),
      energy: f.energy,
      maxEnergy: f.maxEnergy,
      cargo: f.cargoSpaceUsed,
      accuracy: f.accuracy,
      escortSlot: 0,
      ownerId: motherOf(id),
      maxSpeed: f.maxSpeed,
    };
  };

  const body = (id: EntityId): BodyView | undefined => {
    const s = shipView(id);
    if (s !== undefined) return s;
    const p = id === playerId ? ship(id) : undefined;
    if (p !== undefined) {
      return {
        id,
        kind: "player",
        scanClass: scanClassOf(p.scanClass),
        position: vec3(p.position),
        orientation: identity(),
        speed: p.speed,
        radius: 0,
      };
    }
    const st = station(id);
    if (st !== undefined) {
      const [w, x, y, z] = st.orientation;
      return {
        id,
        kind: "station",
        scanClass: scanClassOf(st.scanClass),
        position: vec3(st.position),
        orientation: { w, x, y, z },
        speed: 0,
        radius: st.collisionRadius,
      };
    }
    if (id === FAKE_PLANET_ID && facts.planet !== null) {
      return {
        id,
        kind: "planet",
        scanClass: "CLASS_NO_DRAW",
        position: vec3(facts.planet.position),
        orientation: identity(),
        speed: 0,
        radius: facts.planet.radius,
      };
    }
    if (id === FAKE_SUN_ID && facts.sun !== null) {
      return {
        id,
        kind: "sun",
        scanClass: "CLASS_NO_DRAW",
        position: vec3(facts.sun.position),
        orientation: identity(),
        speed: 0,
        radius: facts.sun.radius,
      };
    }
    return undefined;
  };

  const allIds = (): EntityId[] => [
    ...facts.ships.map((s) => s.id),
    ...facts.stations.map((s) => s.id),
    ...(facts.planet === null ? [] : [FAKE_PLANET_ID]),
    ...(facts.sun === null ? [] : [FAKE_SUN_ID]),
  ];

  const within = (
    self: EntityId,
    range: number,
    strict: boolean,
    keep: (id: EntityId) => boolean = () => true,
  ) => {
    const from = body(self);
    if (from === undefined || !(range >= 0)) return [];
    return allIds()
      .filter((id) => id !== self && keep(id))
      .map((id) => {
        const other = body(id);
        return {
          id,
          d:
            other === undefined
              ? Infinity
              : length(sub(other.position, from.position)),
        };
      })
      .filter(({ d }) => (strict ? d < range : d <= range))
      .sort((a, b) => a.d - b.d || a.id - b.id)
      .map(({ id }) => id);
  };

  const roleInCategory = (role: string, category: string): boolean => {
    const categories = facts.roleCategories;
    if (categories === undefined || !Object.hasOwn(categories, category)) {
      return false;
    }
    return categories[category]?.includes(role) ?? false;
  };

  const threatAssessment = (id: EntityId, full: boolean): number => {
    const shipId =
      id === FAKE_PLAYER_ID || id === playerId ? facts.player.ship : id;
    const f = shipId === undefined ? undefined : ship(shipId);
    if (f === undefined && station(id) === undefined) return 0;
    const answer = f?.engine.threatAssessment;
    if (answer === undefined) {
      throw new Error(
        `fakeView(${fixture.scenario.id}): no recorded threatAssessment for id ${String(id)}`,
      );
    }
    return full ? answer.full : answer.quick;
  };

  const isUnpowered = (id: EntityId): boolean => {
    const scanClass = body(id)?.scanClass;
    return scanClass === "CLASS_CARGO" || scanClass === "CLASS_ROCK";
  };

  const neighbour = (id: number) =>
    facts.system.neighbours.find((n) => n.id === id);

  /** A fresh list of the ids the view knows, in the facts' order. */
  const known = (ids: readonly EntityId[]): EntityId[] =>
    ids.filter((id) => body(id) !== undefined);

  /** A facts group's leader (weak: a dead one reads none), or the founder of an escort group. */
  const groupLeaderOf = (groupId: EntityId): EntityId => {
    const record = facts.groups.find((g) => g.id === groupId);
    const leader =
      record !== undefined
        ? (record.leader ?? NO_ENTITY)
        : foundsEscortGroup(groupId)
          ? groupId
          : NO_ENTITY;
    return ship(leader) === undefined ? NO_ENTITY : leader;
  };

  /** A facts group's ships, or an escort group's founder and escorts, ascending. */
  const groupMemberIdsOf = (groupId: EntityId): EntityId[] => {
    const record = facts.groups.find((g) => g.id === groupId);
    if (record !== undefined) return known(record.ships);
    if (groupId === NO_ENTITY) return [];
    return known(
      facts.ships
        .map((s) => s.id)
        .filter((id) => {
          const f = shipFactsAt(fixture, id, tick);
          return f !== undefined && groupIdOf(id, f) === groupId;
        })
        .sort((a, b) => a - b),
    );
  };

  const view: WorldView = {
    tick,
    playerId,
    isValid: (id) => body(id) !== undefined,
    body,
    ship: shipView,
    scan: (self, range) => within(self, range, false),
    mainStation: () =>
      facts.stations.find((s) => s.isMainStation)?.id ?? NO_ENTITY,
    mainPlanet: () => (facts.planet === null ? NO_ENTITY : FAKE_PLANET_ID),
    sun: () => (facts.sun === null ? NO_ENTITY : FAKE_SUN_ID),
    playerStanding: () => ({
      legalStatus: ship(playerId)?.bounty ?? 0,
      kills: facts.player.score,
    }),
    groupLeader: groupLeaderOf,
    // `checkScannerIgnoringUnpowered` (`ShipEntity.m:8486-8526`) skips a
    // `CLASS_CARGO` or `CLASS_ROCK` body before the range test and the cap.
    scanner: (self, ignoreUnpowered = false) =>
      within(
        self,
        SCANNER_MAX_RANGE,
        true,
        (id) => !(ignoreUnpowered && isUnpowered(id)),
      ).slice(0, 32),
    playerIdentTarget: () => ship(playerId)?.target ?? NO_ENTITY,
    systemInfo: (): SystemInfoView => ({
      systemId: facts.system.id,
      galaxy: 0,
      government: facts.system.government,
      economy: facts.system.economy,
    }),
    systemsInRange: (range) =>
      facts.system.neighbours
        .filter((n) => n.distance <= range)
        .map((n) => n.id)
        .sort((a, b) => a - b),
    distanceToSystem: (id) =>
      id === facts.system.id ? 0 : (neighbour(id)?.distance ?? -1),
    routeTo: (id) =>
      id === facts.system.id ? [id] : (neighbour(id)?.route ?? []),
    stationAllegiance: (id) => {
      const allegiance = station(id)?.allegiance;
      return ALLEGIANCES.find((a) => a === allegiance);
    },
    equipment: (id, key: AiEquipmentKey) =>
      ship(id)?.equipment.includes(key) ?? false,
    fuel: (id) => (ship(id)?.fuel ?? 0) * 10,
    hyperspaceMotor: (id) => ship(id)?.hasHyperspaceMotor ?? false,
    wormhole: () => undefined,
    cargoSpace: (id): CargoSpaceView => {
      const f = ship(id);
      if (f === undefined) return { capacity: 0, used: 0, available: 0 };
      return {
        capacity: f.cargoSpaceCapacity,
        used: f.cargoSpaceUsed,
        available: Math.max(0, f.cargoSpaceCapacity - f.cargoSpaceUsed),
      };
    },
    // Plan 23-14 (D-15): the hold is the scenario's `cargoList` fact, and the
    // market the main station's.
    holdComposition: (id) =>
      (ship(id)?.cargoList ?? []).map(({ commodity, quantity }) => ({
        commodity,
        quantity,
      })),
    marketCommodity: (commodity) => {
      const market = facts.stations.find((s) => s.isMainStation)?.market;
      const good =
        market !== undefined && Object.hasOwn(market, commodity)
          ? market[commodity]
          : undefined;
      return good === undefined
        ? undefined
        : {
            priceEconomic: good.price_economic,
            peakExport: good.peak_export,
            peakImport: good.peak_import,
          };
    },
    systems: (id): ShipSystemsView => {
      const f = ship(id);
      return f === undefined
        ? { home: -1, destination: -1 }
        : { home: f.homeSystem, destination: f.destinationSystem };
    },
    shipInRoleCategory: (id, category) => {
      const f = ship(id);
      return f !== undefined && roleInCategory(f.primaryRole, category);
    },
    roleInCategory,
    safeCourse: (_self, destination) => ({ ...destination }),
    courseHazard: () => NO_ENTITY,
    hasHostileTarget: (id) => ship(id)?.hasHostileTarget ?? false,
    alertCondition: (id) => ship(id)?.alertCondition ?? 0,
    playerScore: () => facts.player.score,
    threatAssessment,
    isFleeing: (id) => ship(id)?.isFleeing ?? false,
    defenseTargets: (id) => known(ship(id)?.defenseTargets ?? []),
    maxEscorts: (id) => ship(id)?.maxEscorts ?? 0,
    groupMembers: groupMemberIdsOf,
    escortsOf: (id) => known(ship(id)?.escorts ?? []),
    sharedParam: (target, key) => readSharedParam(components.get(target), key),
    playerRoleWeights: () => [...facts.player.roleWeights],
  };
  return view;
}

// ---------------------------------------------------------------------------
// The control

/** One recorded control call. */
export interface ReplayCall {
  readonly member: string;
  readonly args: readonly unknown[];
}

export interface RecordingOptions {
  /** The actor. */
  readonly ship: number;
  /** The tick the calls happen at (the oracle's call entries are matched at it). */
  readonly tick: number;
  /** When given, `scheduleWake` applies the world's earlier-wins rule to it. */
  readonly ai?: AiComponent;
  /** Delivers a nested self-addressed event (the module's own `onEvent` on the same context). */
  readonly deliver?: (event: AiEvent) => void;
  /**
   * Plan 23-22 (round-2 R2-H3): match each `setTarget` call against the
   * actor's recorded `target` set entries at the tick, in order, and deliver
   * the self-addressed events the oracle recorded right after that entry
   * (the `shipTargetLost` of a script-side clear, `noteLostTarget` inside the
   * setter) before the call returns. The oracle records a set when it is
   * made, so its nested events follow it, where a call's precede its entry.
   */
  readonly targetSets?: boolean;
  /**
   * Plan 23-20: the trace index the nested-event window of the first matched
   * call starts after (the replayed eval's own index), so a self-addressed
   * event of an earlier tick is never taken as nested in this tick's call.
   * Unset: the window starts at the trace's beginning, as before.
   */
  readonly nestedFrom?: number;
}

export interface RecordingControl {
  readonly ctl: ShipControl;
  readonly calls: ReplayCall[];
}

/** The id an `AiValue` reference names, NO_ENTITY for anything else. */
export function refId(value: AiValue | undefined): EntityId {
  if (typeof value !== "object" || value === null || !("ref" in value)) {
    return NO_ENTITY;
  }
  const match = /^#(\d+)$/.exec(value.ref);
  if (match !== null) return Number(match[1]);
  if (value.ref === "player") return FAKE_PLAYER_ID;
  if (value.ref === "planet") return FAKE_PLANET_ID;
  if (value.ref === "sun") return FAKE_SUN_ID;
  return NO_ENTITY;
}

/**
 * Plan 23-20: a recorded `dockingInstructions` dictionary (`{ o: {...} }`
 * with an `ai_message`, `OOJSShip.m:3621-3637`) as the D-01 seam returns it
 * (`DockingInstructions`, `src/sim/world/control.ts`); undefined for any
 * other object.
 */
function dockingInstructionsOf(
  value: AiValue,
): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || !("o" in value)) {
    return undefined;
  }
  const o = value.o;
  const message = o["ai_message"];
  const destination = o["destination"];
  if (typeof message !== "string") return undefined;
  return {
    aiMessage: message,
    destination:
      typeof destination === "object" &&
      destination !== null &&
      "v" in destination
        ? vec3(destination.v)
        : { x: 0, y: 0, z: 0 },
    speed: typeof o["speed"] === "number" ? o["speed"] : 0,
    range: typeof o["range"] === "number" ? o["range"] : 0,
    matchRotation: o["match_rotation"] === true,
    dockingStage:
      typeof o["docking_stage"] === "number" ? o["docking_stage"] : 0,
  };
}

/** A recorded return value as the control returns it. */
function returnedValue(value: AiValue | undefined): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") return value;
  if ("ref" in value) return refId(value);
  const instructions = dockingInstructionsOf(value);
  if (instructions !== undefined) return instructions;
  throw new Error(
    `recordingControl: no conversion for the returned value ${JSON.stringify(value)}`,
  );
}

/** Oolite's handler name as Wegolite's event name (`shipBeingAttacked` is `shipAttacked`). */
function eventNameOf(name: string): AiEventName {
  const mapped = name === "shipBeingAttacked" ? "shipAttacked" : name;
  const found = AI_EVENT_NAMES.find((n) => n === mapped);
  if (found === undefined) {
    throw new Error(`recordingControl: no Wegolite event for ${name}`);
  }
  return found;
}

function isWakeTicks(ticks: unknown): ticks is number {
  return typeof ticks === "number" && Number.isSafeInteger(ticks) && ticks >= 1;
}

/**
 * The control of `options.ship` at `options.tick`: every call recorded; a
 * member with a recorded oracle return gives that value (matched in order per
 * member); the self-addressed events the oracle recorded nested in that call
 * are delivered through `options.deliver` before it returns.
 *
 * The oracle records a call after it returns (`ai-host.ts` `recordCall`), so
 * the events nested in it precede its entry. They are the self-addressed
 * (`from` = `to` = the ship) events between the previous consumed call entry
 * of the ship at this tick and this one, at the shallowest depth among them
 * (a deeper one was delivered inside a handler).
 */
export function recordingControl(
  fixture: AiFixture,
  options: RecordingOptions,
): RecordingControl {
  const calls: ReplayCall[] = [];
  const own: { index: number; entry: Extract<TraceEntry, { type: "call" }> }[] =
    [];
  fixture.trace.forEach((entry, index) => {
    if (
      entry.type === "call" &&
      entry.ship === options.ship &&
      entry.tick === options.tick &&
      entry.on === undefined
    ) {
      own.push({ index, entry });
    }
  });
  const consumed = new Set<number>();
  let lastIndex = options.nestedFrom ?? -1;
  // Plan 23-22: the actor's recorded target sets at the tick, in trace order.
  const targetSets: number[] = [];
  fixture.trace.forEach((entry, index) => {
    if (
      entry.type === "set" &&
      entry.member === "target" &&
      entry.ship === options.ship &&
      entry.tick === options.tick &&
      entry.on === undefined
    ) {
      targetSets.push(index);
    }
  });

  /**
   * The self-addressed `shipTargetLost` events recorded right after the target
   * set at `at` when it is a clear: only a clear runs `noteLostTarget` inside
   * the setter (`addTarget:` replaces a target silently, `ShipEntity.m:8658-8666`),
   * so any other self event there belongs to a later call.
   */
  const eventsAfterSet = (at: number): { events: AiEvent[]; last: number } => {
    const events: AiEvent[] = [];
    let last = at;
    const set = fixture.trace[at];
    if (set?.type !== "set" || set.value !== null) return { events, last };
    for (let i = at + 1; i < fixture.trace.length; i += 1) {
      const entry = fixture.trace[i];
      if (
        entry?.type !== "event" ||
        entry.name !== "shipTargetLost" ||
        entry.from !== options.ship ||
        entry.to !== options.ship
      ) {
        break;
      }
      const a = refId(entry.args[0]);
      events.push({
        to: options.ship,
        name: eventNameOf(entry.name),
        ...(a === NO_ENTITY ? {} : { a, b: a }),
      });
      last = i;
    }
    return { events, last };
  };

  const nestedEvents = (until: number): AiEvent[] => {
    const window = fixture.trace
      .slice(lastIndex + 1, until)
      .filter(
        (entry): entry is Extract<TraceEntry, { type: "event" }> =>
          entry.type === "event" &&
          entry.from === options.ship &&
          entry.to === options.ship,
      );
    if (window.length === 0) return [];
    const depth = Math.min(...window.map((entry) => entry.depth));
    return window
      .filter((entry) => entry.depth === depth)
      .map((entry) => {
        const a = refId(entry.args[0]);
        const b = refId(entry.args[1]);
        return {
          to: options.ship,
          name: eventNameOf(entry.name),
          ...(a === NO_ENTITY ? {} : { a }),
          ...(b === NO_ENTITY ? {} : { b }),
        };
      });
  };

  const call = (member: string, args: unknown[]): unknown => {
    calls.push({ member, args });
    if (options.targetSets === true && member === "setTarget") {
      const at = targetSets.find((index) => !consumed.has(index));
      if (at === undefined) return undefined;
      consumed.add(at);
      const nested = eventsAfterSet(at);
      lastIndex = Math.max(lastIndex, nested.last);
      for (const event of nested.events) options.deliver?.(event);
      return undefined;
    }
    const ai = options.ai;
    if (member === "scheduleWake" && ai !== undefined) {
      const [id, ticks] = args;
      if (id === options.ship && isWakeTicks(ticks)) {
        const wake = options.tick + ticks;
        if (wake <= 0xffffffff) {
          ai.wakeTick = ai.wakeTick === 0 ? wake : Math.min(ai.wakeTick, wake);
        }
      }
    }
    const match = own.find(
      ({ index, entry }) => !consumed.has(index) && entry.member === member,
    );
    if (match === undefined) return undefined;
    consumed.add(match.index);
    for (const event of nestedEvents(match.index)) options.deliver?.(event);
    lastIndex = match.index;
    return returnedValue(match.entry.returned);
  };

  const ctl = new Proxy({} as ShipControl, {
    get(_target, member) {
      if (typeof member !== "string") return undefined;
      return (...args: unknown[]) => call(member, args);
    },
  });
  return { ctl, calls };
}

// ---------------------------------------------------------------------------
// The random stream

export interface ScriptedRandom {
  readonly random: () => number;
  /** The values drawn so far, in order. */
  readonly drawn: readonly number[];
}

/**
 * The ship's recorded `Math.random()` values, from index `from`, in order;
 * throws when the script runs out (a draw the oracle never made).
 */
export function scriptedRandom(
  fixture: AiFixture,
  ship: number,
  from = 0,
): ScriptedRandom {
  const values = fixture.draws.find((d) => d.ship === ship)?.values ?? [];
  const drawn: number[] = [];
  let next = from;
  return {
    random: () => {
      const value = values[next];
      if (value === undefined) {
        throw new Error(
          `scriptedRandom: ship ${String(ship)} drew past its ${String(values.length)} recorded values`,
        );
      }
      next += 1;
      drawn.push(value);
      return value;
    },
    drawn,
  };
}

/** The ship's recorded draws with their sites, in order. */
export function drawSites(
  fixture: AiFixture,
  ship: number,
): { readonly value: number; readonly site: string }[] {
  return fixture.trace
    .filter(
      (entry): entry is Extract<TraceEntry, { type: "draw" }> =>
        entry.type === "draw" && entry.ship === ship,
    )
    .map(({ value, site }) => ({ value, site }));
}

// ---------------------------------------------------------------------------
// Restoring a recorded entry state

type EvalEntry = Extract<TraceEntry, { type: "eval" }>;

const LTCACHE_NAMES: Readonly<Record<string, LtcacheEntryName>> = {
  oolite_nearestStation: "nearestStation",
  oolite_homeStation: "homeStation",
  oolite_cruiseSpeed: "cruiseSpeed",
  oolite_fineThreshold: "fineThreshold",
  oolite_conditionCargoIsProfitableHere: "conditionCargoIsProfitableHere",
  oolite_conditionScannerContainsSalvageForGroup:
    "conditionScannerContainsSalvageForGroup",
  oolite_conditionSuppliesLow: "conditionSuppliesLow",
  oolite_considerWitchspaceFlee: "considerWitchspaceFlee",
  oolite_sentDistressMessage: "sentDistressMessage",
  oolite_witchspaceflee: "witchspaceflee",
  oolite_shipInRoleCategory: "shipInRoleCategory",
  oolite_assassinPlayer: "assassinPlayer",
};

const CACHE_NAMES: Readonly<Record<string, CacheEntryName>> = {
  oolite_conditionInCombat: "conditionInCombat",
  oolite_conditionCanScoopCargo: "conditionCanScoopCargo",
  oolite_friendlyStationExists: "friendlyStationExists",
};

const PARAM_ENTRY_NAMES: Readonly<Record<string, PriorityEntryName>> = {
  oolite_lastFleeing: "lastFleeing",
  oolite_lastAssist: "lastAssist",
  oolite_lastPirateVictim: "lastPirateVictim",
  oolite_scanResultSpecific: "scanResultSpecific",
  oolite_dockingStation: "dockingStation",
  oolite_groupPower: "groupPower",
  oolite_cargoDropped: "cargoDropped",
};

const PARAM_REF_KEYS = {
  oolite_rememberedTarget: "tgt",
  oolite_selectedStation: "stn",
  oolite_selectedPlanet: "pln",
} as const;

/** A recorded scalar as a packed number: refs as ids, booleans as 0/1, null as `unset`. */
function packedNumber(value: AiValue, unset: number): number {
  if (value === null) return unset;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value;
  if (typeof value === "object" && "ref" in value) return refId(value);
  throw new Error(`restore: no packed number for ${JSON.stringify(value)}`);
}

/**
 * A recorded wormhole reference (`{ ref: "wormhole:N" }`) as the non-zero
 * number N the `ws` slot holds; null as 0 (none). Wegolite's wormhole has no
 * entity id yet (plan 23-19 decides the encoding); only "held or not" is read.
 */
function wormholeRef(value: AiValue): number {
  if (value === null) return 0;
  if (typeof value === "object" && "ref" in value) {
    const match = /^wormhole:(\d+)$/.exec(value.ref);
    if (match !== null) return Number(match[1]);
  }
  throw new Error(`restore: no wormhole for ${JSON.stringify(value)}`);
}

/** A recorded vector as a `Vec3`; throws for anything else. */
function vectorOf(name: string, value: AiValue): Vec3 {
  if (typeof value !== "object" || value === null || !("v" in value)) {
    throw new Error(`restore: ${name} is not a vector`);
  }
  return vec3(value.v);
}

/**
 * Pack a recorded eval entry's state (`parameters`, `__cache`, `__ltcache`,
 * `playerRole`) into `ai`, which must be started. The `oolite_flag_*`
 * parameters and `oolite_friendlyRoles` are tree constants, never state, and
 * are skipped, as are the names in `skip` (a scenario's synthetic
 * parameters); any other name the harness cannot pack throws, so a replay
 * never runs on silently dropped state.
 */
export function restoreEntryState(
  ai: AiComponent,
  entry: EvalEntry["entry"],
  skip: readonly string[] = [],
): void {
  const params = ai.params;
  for (const [name, value] of Object.entries(entry.parameters)) {
    if (
      name.startsWith("oolite_flag_") ||
      name === "oolite_friendlyRoles" ||
      name === "oolite_personalityMatchesLeader" ||
      skip.includes(name)
    ) {
      continue;
    }
    const entryName = PARAM_ENTRY_NAMES[name];
    if (entryName !== undefined) {
      const unset =
        entryName === "groupPower" || entryName === "cargoDropped" ? -1 : 0;
      writeEntry(ai, entryName, packedNumber(value, unset));
      continue;
    }
    if (Object.hasOwn(PARAM_REF_KEYS, name)) {
      const key = PARAM_REF_KEYS[name as keyof typeof PARAM_REF_KEYS];
      writeSlot(params, key, value === null ? null : refId(value));
      continue;
    }
    if (name === "oolite_scanResults") {
      writeSlot(
        params,
        "scan",
        Array.isArray(value) ? value.map((v) => refId(v)) : null,
      );
      continue;
    }
    // Plan 23-14: the witchspace plan's destination and wormhole, packed into
    // `ws` ([entry tick, destination system, wormhole]; -1, -1 and 0 unset).
    // `oolite_witchspaceEntry` is plan 23-16's and stays skipped.
    if (
      name === "oolite_witchspaceDestination" ||
      name === "oolite_witchspaceWormhole"
    ) {
      const ws = [...(readSlot(params, "ws") ?? [-1, -1, 0])];
      if (name === "oolite_witchspaceDestination") {
        ws[1] = packedNumber(value, -1);
      } else {
        ws[2] = wormholeRef(value);
      }
      writeSlot(params, "ws", ws);
      continue;
    }
    if (name === "oolite_playerFriendlyFireAlready") {
      writeSlot(params, "ff", typeof value === "boolean" ? value : null);
      continue;
    }
    throw new Error(`restore: no packed slot for the parameter ${name}`);
  }
  for (const [name, value] of Object.entries(entry.cache)) {
    if (name === "oolite_position") {
      setCachedPosition(ai, vectorOf(name, value));
      continue;
    }
    if (name === "oolite_oddsAssessment") {
      if (typeof value !== "number") {
        throw new Error(`restore: __cache.${name} is not a number`);
      }
      setCachedOdds(ai, value);
      continue;
    }
    const cacheName = CACHE_NAMES[name];
    if (cacheName === undefined) {
      throw new Error(`restore: no packed slot for __cache.${name}`);
    }
    setCacheEntry(ai, cacheName, packedNumber(value, -1));
  }
  for (const [name, value] of Object.entries(entry.ltcache)) {
    if (name === "oolite_dockingclearpos") {
      setDockingClearPos(ai, vectorOf(name, value));
      continue;
    }
    const ltName = LTCACHE_NAMES[name];
    if (ltName === undefined) {
      throw new Error(`restore: no packed slot for __ltcache.${name}`);
    }
    setLtcacheEntry(
      ai,
      ltName,
      packedNumber(value, ltName === "homeStation" ? 0 : -1),
    );
  }
  if (entry.playerRole !== undefined) {
    writeSlot(params, "prole", entry.playerRole);
    writeEntry(ai, "playerRoleKnown", 1);
  }
}

// ---------------------------------------------------------------------------
// One function, replayed

/** Where a replay starts: a recorded eval entry, or a given point. */
export type ReplayAt =
  | {
      readonly kind: "eval";
      readonly entry: EvalEntry;
      /** The scenario's synthetic parameter names, skipped by the restore. */
      readonly skip?: readonly string[];
      /** The index of the first scripted draw this function takes. */
      readonly drawFrom?: number;
      /** The tree id the component names (default "replay"). */
      readonly tree?: string;
    }
  | {
      readonly kind: "point";
      readonly ship: number;
      readonly tick: number;
      /** The component's params; default: a started component of the tree "replay". */
      readonly params?: Record<string, ParamValue>;
      readonly drawFrom?: number;
      readonly wakeTick?: number;
    };

export interface ReplayResult<T> {
  readonly result: T;
  readonly draws: readonly number[];
  readonly params: Record<string, ParamValue>;
  readonly calls: readonly ReplayCall[];
  readonly wakeTick: number;
  readonly ai: AiComponent;
}

/** A started priority component of the tree `tree` at `tick` (the constructor state written). */
export function startedComponent(tree: string, tick: number): AiComponent {
  const ai: AiComponent = {
    aiKey: "priority",
    params: { tree },
    wakeTick: 0,
    nextThinkTick: 0xffffffff,
  };
  writeConstructorState(ai, wakeTickAfter(tick, 60));
  return ai;
}

/**
 * Run `fn` once on a fresh context at `at`, with the ship's scripted random
 * stream; self-addressed events nested in a control call go to `module`'s
 * `onEvent` on the same context.
 */
export function replayEval<T>(
  fixture: AiFixture,
  at: ReplayAt,
  fn: (ctx: AiContext) => T,
  module?: AiModule,
  control: Pick<RecordingOptions, "targetSets" | "nestedFrom"> = {},
): ReplayResult<T> {
  const ship = at.kind === "eval" ? at.entry.ship : at.ship;
  const tick = at.kind === "eval" ? at.entry.tick : at.tick;
  let ai: AiComponent;
  if (at.kind === "eval") {
    ai = startedComponent(at.tree ?? "replay", tick);
    restoreEntryState(ai, at.entry.entry, at.skip);
  } else {
    ai =
      at.params === undefined
        ? startedComponent("replay", tick)
        : {
            aiKey: "priority",
            params: at.params,
            wakeTick: at.wakeTick ?? 0,
            nextThinkTick: 0xffffffff,
          };
    if (at.wakeTick !== undefined) ai.wakeTick = at.wakeTick;
  }
  const stream = scriptedRandom(fixture, ship, at.drawFrom ?? 0);
  const holder: { ctx?: AiContext } = {};
  const recording = recordingControl(fixture, {
    ship,
    tick,
    ai,
    deliver: (event) => {
      if (holder.ctx !== undefined) module?.onEvent?.(holder.ctx, event);
    },
    ...control,
  });
  const ctx: AiContext = {
    self: ship,
    view: fakeView(fixture, tick),
    ctl: recording.ctl,
    ai,
    random: stream.random,
  };
  holder.ctx = ctx;
  const result = fn(ctx);
  return {
    result,
    draws: stream.drawn,
    params: ai.params,
    calls: recording.calls,
    wakeTick: ai.wakeTick,
    ai,
  };
}

/** The recorded wake ticks of `ship`, in order. */
export function wakeTicks(fixture: AiFixture, ship: number): number[] {
  return fixture.trace
    .filter(
      (entry): entry is Extract<TraceEntry, { type: "wake" }> =>
        entry.type === "wake" && entry.ship === ship,
    )
    .map((entry) => entry.tick);
}

// ---------------------------------------------------------------------------
// A ship's wakes over a fixture's ticks

/** What a timeline run saw. */
export interface WakeTimeline {
  /** The ticks the module thought on: the start, then every wake. */
  readonly thinks: readonly number[];
  /** The ticks the ship woke on (the start excluded). */
  readonly wakes: readonly number[];
  readonly draws: readonly number[];
  readonly calls: readonly (ReplayCall & { readonly tick: number })[];
  readonly ai: AiComponent;
}

/**
 * Run one ship of `fixture` through `module` from its start tick to the
 * fixture's last tick, in the recorder's per-tick order (`schema.ts`): the
 * start (`ai.nextThinkTick` due), then `inject` for the tick (the scenario's
 * injected script calls, applied by the caller on the tick's context), then
 * the wake when `ai.wakeTick` is due (the world's rule, `step.ts`). One
 * scripted random stream runs through the whole timeline.
 */
export function wakeTimeline(
  fixture: AiFixture,
  ship: number,
  module: AiModule,
  ai: AiComponent,
  inject: (ctx: AiContext, tick: number) => void = () => undefined,
): WakeTimeline {
  const stream = scriptedRandom(fixture, ship);
  const thinks: number[] = [];
  const wakes: number[] = [];
  const calls: (ReplayCall & { tick: number })[] = [];
  for (let tick = fixture.ticks.first; tick <= fixture.ticks.last; tick += 1) {
    const holder: { ctx?: AiContext } = {};
    const control = recordingControl(fixture, {
      ship,
      tick,
      ai,
      deliver: (event) => {
        if (holder.ctx !== undefined) module.onEvent?.(holder.ctx, event);
      },
    });
    const ctx: AiContext = {
      self: ship,
      view: fakeView(fixture, tick),
      ctl: control.ctl,
      ai,
      random: stream.random,
    };
    holder.ctx = ctx;
    if (tick >= ai.nextThinkTick) {
      thinks.push(tick);
      module.think(ctx);
    }
    inject(ctx, tick);
    if (ai.wakeTick > 0 && tick >= ai.wakeTick) {
      ai.wakeTick = 0;
      wakes.push(tick);
      thinks.push(tick);
      module.think(ctx);
    }
    for (const c of control.calls) calls.push({ ...c, tick });
  }
  return { thinks, wakes, draws: stream.drawn, calls, ai };
}
