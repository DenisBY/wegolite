// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The AI-13 reachability guard for the trader, escort and pirate trees
 * (Phase 23, plan 23-25; success criterion 4, pitfall C10; D-19; the pirate
 * reach closed by plan 23.1-15).
 *
 * The reachability manifest (`tests/oracles/ai/fixtures/manifest.json`, plan
 * 23-10) lists every function, engine call and event Oolite's priority
 * library reaches from the recorded role files, with a status per entry:
 * `port`, `cut` (a recorded cut with its FIDELITY row) or `unreached` (Oolite
 * never runs it for these roles). This guard holds the statuses to the port:
 *
 * - every `port` function is registered in the port table of its kind
 *   (`HELPERS` and the engine core, `COMBAT_CONDITIONS`, `ROUTE_CONDITIONS`,
 *   `CONFIGURATIONS`, `BEHAVIOURS`, `RESPONSES`, the handler sets,
 *   `TEMPLATES`), and every `port` engine call has its Wegolite call in the
 *   port's source;
 * - no entry has a status outside those three: every role's reach is ported,
 *   cut or unreached. Phase 23's `deferred-23.1` (the pirate reach, D-19) is
 *   gone since plan 23.1-15, and Phase 25's `deferred-25` (the law reach)
 *   since plan 25-13. The raw manifest is scanned before the schema parse, so
 *   a wrong status names its entry here;
 * - every behaviour id a trader or escort entry can request through a
 *   `perform*` engine call (`ShipEntityAI.m:350-479`), and every id the
 *   port's own `perform` calls name, has a route in `BEHAVIOUR_ROUTES` or is
 *   a recorded cut with a FIDELITY row;
 * - every `cut` entry names a FIDELITY row that exists;
 * - the trees (`TREES`, through `PRIORITY_TABLES`) use only registered
 *   functions whose entries are `port` or `cut`, and no response
 *   `RESPONSE_CUTS` names is `port`;
 * - the missile script is in no manifest: a recorded role more would record
 *   every fixture header again. Its functions and responses stand in
 *   `OUTSIDE_MANIFEST` instead, each with its line in Oolite. A tree function
 *   and a response of a handler set must be in the manifest or there, and an
 *   entry there must be in use and not in the manifest (plan 35-09). What
 *   proves them is the recorded flights and blasts of plan 35-01;
 * - D-18: every event names the `src/` files that post it (an inbound
 *   `name: "<event>"`, comments excluded) or make the call (the outbound
 *   `patrolReportIn(`), and `none` only while nothing does, so a producer
 *   that lands behind a `none` (`shipLaunchedEscapePod` with no producer in
 *   v2.4, the police AI's `patrolReportIn`, a permanent cut, FIDELITY E-328)
 *   fails here until its label is updated. An event delivered at once (`deliver({ to, name:
 *   "<event>" })`, the offence broadcast of plan 25-11) is produced by the
 *   file that builds it, as a posted one is.
 *
 * Each rule has a synthetic failing input; a vacuity floor keeps the real
 * check from passing over an emptied manifest or table.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// The composition root first: it imports every leaf table in its order
// (`tests/sim/ai/priority/import-order.test.ts`).
import { PRIORITY_TABLES } from "../../src/sim/ai/priority.js";
import { BEHAVIOURS } from "../../src/sim/ai/priority/behaviours.js";
import { LAW_BEHAVIOURS } from "../../src/sim/ai/priority/behaviours-law.js";
import { MISSILE_BEHAVIOURS } from "../../src/sim/ai/priority/behaviours-missile.js";
import { PIRATE_BEHAVIOURS } from "../../src/sim/ai/priority/behaviours-pirate.js";
import {
  broadcastAttackMessage,
  broadcastDistressMessage,
  communicate,
  entityCommsParams,
  noteCommsHeard,
  setCommunicationsRole,
} from "../../src/sim/ai/priority/comms.js";
import { COMBAT_CONDITIONS } from "../../src/sim/ai/priority/conditions-combat.js";
import { LAW_CONDITIONS } from "../../src/sim/ai/priority/conditions-law.js";
import { MISSILE_CONDITIONS } from "../../src/sim/ai/priority/conditions-missile.js";
import { PIRATE_CONDITIONS } from "../../src/sim/ai/priority/conditions-pirate.js";
import { ROUTE_CONDITIONS } from "../../src/sim/ai/priority/conditions-route.js";
import { SUPPLIES_CONDITIONS } from "../../src/sim/ai/priority/conditions-supplies.js";
import {
  CONFIGURATIONS,
  setWitchspaceRouteTo,
} from "../../src/sim/ai/priority/configurations.js";
import { LAW_CONFIGURATIONS } from "../../src/sim/ai/priority/configurations-law.js";
import { MISSILE_CONFIGURATIONS } from "../../src/sim/ai/priority/configurations-missile.js";
import { PIRATE_CONFIGURATIONS } from "../../src/sim/ai/priority/configurations-pirate.js";
import {
  distance,
  getParameter,
  makePriorityAi,
  reconsiderIn,
  reconsiderNow,
  setParameter,
  setPriorities,
} from "../../src/sim/ai/priority/engine.js";
import type { PriorityList } from "../../src/sim/ai/priority/engine.js";
import {
  applyHandlers,
  HANDLER_SETS,
} from "../../src/sim/ai/priority/handlers.js";
import type { HandlerSet } from "../../src/sim/ai/priority/handlers.js";
import { HELPERS } from "../../src/sim/ai/priority/helpers.js";
import {
  RESPONSE_CUTS,
  RESPONSES,
} from "../../src/sim/ai/priority/responses.js";
import {
  commsPersonality,
  commsRole,
  setCommsPersonality,
} from "../../src/sim/ai/priority/state.js";
import { TEMPLATES } from "../../src/sim/ai/priority/templates.js";
import {
  getWaypointGenerator,
  setWaypointGenerator,
  waypointsSpacelanePatrol,
  waypointsStationPatrol,
  waypointsWitchpointPatrol,
} from "../../src/sim/ai/priority/waypoints.js";
import { BEHAVIOUR_ROUTES } from "../../src/sim/npc/dispatch.js";
import {
  AiManifestSchema,
  MANIFEST_STATUSES,
  type AiManifest,
  type ManifestEvent,
  type ManifestFunctionKind,
} from "../oracles/ai/schema.js";
import {
  listFilesUnder,
  listSrcFiles,
  withoutComments,
} from "./source-scan.js";

const REPO_ROOT = process.cwd();
const MANIFEST_PATH = "tests/oracles/ai/fixtures/manifest.json";
const FIDELITY_PATH = "FIDELITY.md";
/** The port's source: where its `perform` and engine calls are written. */
const PORT_DIR = "src/sim/ai/priority";
/** The main station's script, ported as one responder (plan 25-13). */
const STATION_PORT_FILE = "src/sim/world/station-responder.ts";

const RESPONSE_PREFIX = "responseComponent_";

/**
 * The behaviour ids each `perform*` engine call can set
 * (`ShipEntityAI.m:350-479`, pin 7437f22): `performFlee` may take either
 * evasive id (`:383-389`), `performLandOnPlanet` falls back to IDLE away from
 * a surface (`:419-432`).
 */
const PERFORM_IDS: Readonly<Record<string, readonly string[]>> = {
  performAttack: ["ATTACK_TARGET"],
  performBuoyTumble: ["TUMBLE"],
  performCollect: ["COLLECT_TARGET"],
  performEscort: ["FORMATION_FORM_UP"],
  performFaceDestination: ["FACE_DESTINATION"],
  performFlee: ["FLEE_TARGET", "EVASIVE_ACTION", "FLEE_EVASIVE_ACTION"],
  performFlyToRangeFromDestination: ["FLY_RANGE_FROM_DESTINATION"],
  performHold: ["TRACK_TARGET"],
  performIdle: ["IDLE"],
  performIntercept: ["INTERCEPT_TARGET"],
  performLandOnPlanet: ["LAND_ON_PLANET", "IDLE"],
  performMining: ["ATTACK_MINING_TARGET"],
  performScriptedAI: ["SCRIPTED_AI"],
  performScriptedAttackAI: ["SCRIPTED_ATTACK_AI"],
  performStop: ["STOP_STILL"],
  performTumble: ["TUMBLE"],
};

/**
 * Where the port makes each other engine call: the call written in the
 * port's source (`ctx.ctl.X(`, `ctx.view.X(` or a function `X(`).
 */
const ENGINE_CALL_PORTS: Readonly<Record<string, string>> = {
  addDefenseTarget: "addDefenseTarget(",
  broadcastDistressMessage: "ctx.ctl.broadcastDistressMessage(",
  checkCourseToDestination: "ctx.view.courseHazard(",
  checkScanner: "ctx.view.scanner(",
  clearDefenseTargets: "clearDefenseTargets(",
  commsMessage: "ctx.ctl.commsMessage(",
  damageAssessment: "ctx.view.damageAssessment(",
  dockEscorts: "ctx.ctl.dockEscorts(",
  dumpCargo: "ctx.ctl.dumpCargo(",
  // Plan 32-09: the self-destruct timer that `ship.explode()` ends.
  explode: "ctx.ctl.startSelfDestruct(",
  exitSystem: "ctx.ctl.exitSystem(",
  findNearestStation: "nearestStation(",
  getSafeCourseToDestination: "ctx.view.safeCourse(",
  hasEquipmentProviding: "ctx.view.equipment(",
  markTargetForFines: "ctx.ctl.markTargetForFines(",
  notifyGroupOfWormhole: "ctx.ctl.notifyGroupOfWormhole(",
  offerToEscort: "ctx.ctl.offerToEscort(",
  removeDefenseTarget: "removeDefenseTarget(",
  requestDockingInstructions: "ctx.ctl.requestDockingInstructions(",
  requestHelpFromGroup: "ctx.ctl.requestHelpFromGroup(",
  // The main station's responder (plan 25-13, `STATION_PORTS`).
  decreaseAlertLevel: "function lowerAlert(",
  increaseAlertLevel: "function raiseAlert(",
  launchDefenseShip: "port?.launchDefenseShip(",
  launchPatrol: "port?.launchPatrol(",
};

/**
 * The main station's script (`oolite-stationAI.js` on the priority library) is
 * ported as one responder over its record (`STATION_PORT_FILE`, plan 25-13),
 * not through the priority tables: each function with the code in the
 * responder that ports it. The handlers that only send comms
 * (`commsMessageReceived`, `shipAttackedOther`, `shipFiredMissile`,
 * `shipKilledOther`) are the responder's empty default branch, since the
 * station's comms role has no template for them.
 */
const STATION_PORTS: Readonly<Record<string, string>> = {
  responsesAddStation: "export function deliverStationEvent(",
  behaviourStationLaunchDefenseShips: "function launchDefenseShips(",
  behaviourStationLaunchPatrol: "port?.launchPatrol(",
  behaviourStationRespondToDistressCall: "function respondToDistressCall(",
  configurationStationValidateTarget: "function validateTarget(",
  responseComponent_station_shipBeingAttacked: "function onBeingAttacked(",
  responseComponent_station_distressMessageReceived: "function onDistress(",
  responseComponent_station_helpRequestReceived: "function onHelpRequest(",
  responseComponent_station_offenceCommittedNearby: "function onOffence(",
  responseComponent_station_shipTargetLost: 'case "shipTargetLost":',
  responseComponent_station_commsMessageReceived:
    "export function deliverStationEvent(",
  responseComponent_station_shipAttackedOther:
    "export function deliverStationEvent(",
  responseComponent_station_shipFiredMissile:
    "export function deliverStationEvent(",
  responseComponent_station_shipKilledOther:
    "export function deliverStationEvent(",
};

/**
 * The library's engine core outside `HELPERS`: each constructor member or
 * prototype helper with the Wegolite function that ports it. Oolite's
 * `clearHandlers` is the first step of `setPriorities` (`:570`), its
 * `communicationsRole` and `communicationsPersonality` getters are the
 * state's comms slots, and the constructor is the module itself. The
 * waypoint generator's accessors and the three generators the pirate
 * interceptor and the police use are `waypoints.ts`'s (plans 23.1-11 and
 * 25-07).
 */
const CORE_PORTS: Readonly<Record<string, unknown>> = {
  PriorityAIController: makePriorityAi,
  applyHandlers,
  broadcastAttackMessage,
  broadcastDistressMessage,
  clearHandlers: setPriorities,
  communicate,
  communicationsPersonality: commsPersonality,
  communicationsRole: commsRole,
  distance,
  entityCommsParams,
  getParameter,
  noteCommsHeard,
  reconsiderIn,
  reconsiderNow,
  setCommunicationsPersonality: setCommsPersonality,
  setCommunicationsRole,
  setParameter,
  setPriorities,
  setWitchspaceRouteTo,
  getWaypointGenerator,
  setWaypointGenerator,
  waypointsSpacelanePatrol,
  waypointsStationPatrol,
  waypointsWitchpointPatrol,
};

/**
 * The library helpers the port absorbs into the world rather than a
 * function: `cleanup` runs on `shipDied` (`:80-83`, `:300-322`) to stop the
 * ECM timer and unbind the handlers, and in Wegolite a dead ship's AI
 * component leaves the world with it and a dead entity gets no event;
 * `noteDistraction` (`:1062-1075`) is `ShipControl.noteDistraction` (plan
 * 23-06), written as a control call.
 */
const ABSORBED_HELPERS: Readonly<Record<string, string>> = {
  cleanup: "a dead ship's AI component leaves the world with the ship",
  noteDistraction: "ctx.ctl.noteDistraction(",
};

/** `responsesAdd*` builds a handler set: the id it is registered under. */
const HANDLER_SET_BUILDERS: Readonly<Record<string, string>> = {
  responsesAddDocking: "docking",
  responsesAddEscort: "escort",
  responsesAddScooping: "sunskim",
  responsesAddStandard: "standard",
};

/**
 * What the missile's AI uses and no manifest entry covers, by Oolite name, with
 * the line that defines it.
 */
const OUTSIDE_MANIFEST: Readonly<Record<string, string>> = {
  conditionHasTarget: "oolite-priorityai.js:2627",
  conditionMissileNeedsLaunchEvasion: "oolite-priorityai.js:2681",
  conditionMissileOutOfFuel: "oolite-priorityai.js:2687",
  configurationMissileAdjustLaunch: "oolite-priorityai.js:4370",
  behaviourMissileInterceptTarget: "oolite-priorityai.js:3733",
  behaviourMissileSelfDestruct: "oolite-priorityai.js:3787",
  responseComponent_missile_commsMessageReceived: "oolite-priorityai.js:5663",
  responseComponent_missile_shipHitByECM: "oolite-priorityai.js:5669",
  responseComponent_missile_shipTargetLost: "oolite-priorityai.js:5727",
  responseComponent_missile_shipAchievedDesiredRange:
    "oolite-priorityai.js:5733",
};

/** A recorded behaviour-id cut: the FIDELITY row that records it. */
type BehaviourCuts = Readonly<Record<string, string>>;

/** Every behaviour id cut for the trader and escort reach (none today). */
const BEHAVIOUR_CUTS: BehaviourCuts = {};

/** The port's tables, by name: the keys a manifest entry must be among. */
interface PortTables {
  readonly conditions: ReadonlySet<string>;
  readonly configurations: ReadonlySet<string>;
  readonly behaviours: ReadonlySet<string>;
  /** Response ids without the `responseComponent_` prefix. */
  readonly responses: ReadonlySet<string>;
  readonly handlerSets: ReadonlySet<string>;
  readonly templates: ReadonlySet<string>;
  readonly helpers: ReadonlySet<string>;
}

/** One `perform` call the port writes: its file and the id it names. */
interface PerformRequest {
  readonly file: string;
  readonly id: string;
}

/** Everything one reachability check reads. */
interface ReachInput {
  readonly manifest: AiManifest;
  readonly tables: PortTables;
  /** `BEHAVIOUR_ROUTES` keys. */
  readonly routed: ReadonlySet<string>;
  readonly behaviourCuts: BehaviourCuts;
  /** The port's comment-stripped source, joined, the station's responder included. */
  readonly portSource: string;
  /** The ids the port's `perform` calls name. */
  readonly requested: readonly PerformRequest[];
  /** The `E-` ids of the FIDELITY.md mechanics rows. */
  readonly fidelityRows: ReadonlySet<string>;
  /** The trees by tree id, and every registered function by name. */
  readonly trees: Readonly<Record<string, PriorityList>>;
  readonly functionNames: ReadonlyMap<unknown, string>;
  /** The handler sets by id: event name to response id. */
  readonly handlerSets: Readonly<Record<string, HandlerSet>>;
  /** `OUTSIDE_MANIFEST`. */
  readonly outsideManifest: Readonly<Record<string, string>>;
  /** `RESPONSE_CUTS` keys (response ids). */
  readonly responseCuts: readonly string[];
}

/** Whether the port registers the function `name` of kind `kind`. */
function isPorted(
  tables: PortTables,
  portSource: string,
  name: string,
  kind: ManifestFunctionKind,
): boolean {
  const station = STATION_PORTS[name];
  if (station !== undefined) return portSource.includes(station);
  switch (kind) {
    case "condition":
      return tables.conditions.has(name);
    case "configuration":
      return tables.configurations.has(name);
    case "behaviour":
      return tables.behaviours.has(name);
    case "response": {
      const set = HANDLER_SET_BUILDERS[name];
      if (set !== undefined) return tables.handlerSets.has(set);
      return (
        name.startsWith(RESPONSE_PREFIX) &&
        tables.responses.has(name.slice(RESPONSE_PREFIX.length))
      );
    }
    case "template":
      return tables.templates.has(name);
    case "helper": {
      if (tables.helpers.has(name)) return true;
      const absorbed = ABSORBED_HELPERS[name];
      if (absorbed === undefined) return false;
      return !absorbed.endsWith("(") || portSource.includes(absorbed);
    }
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

/** The behaviour ids a `perform*` call `call` can set, or undefined. */
function performIdsOf(call: string): readonly string[] | undefined {
  return Object.hasOwn(PERFORM_IDS, call) ? PERFORM_IDS[call] : undefined;
}

/** Every function a priority list references, depth first. */
function treeFunctions(list: PriorityList): unknown[] {
  const found: unknown[] = [];
  for (const entry of list) {
    for (const fn of [
      entry.preconfiguration,
      entry.notcondition,
      entry.condition,
      entry.configuration,
      entry.behaviour,
    ]) {
      if (fn !== undefined) found.push(fn);
    }
    if (entry.truebranch !== undefined)
      found.push(...treeFunctions(entry.truebranch));
    if (entry.falsebranch !== undefined)
      found.push(...treeFunctions(entry.falsebranch));
  }
  return found;
}

/** A function's own name for a message, or a placeholder. */
function functionLabel(fn: unknown): string {
  return typeof fn === "function" && fn.name !== ""
    ? fn.name
    : "an anonymous function";
}

/** A behaviour id is satisfied by a route or by a cut with an existing row. */
function idProblem(input: ReachInput, id: string): string | null {
  if (input.routed.has(id)) return null;
  const row = input.behaviourCuts[id];
  if (row === undefined) {
    return "has no route in BEHAVIOUR_ROUTES and is no recorded cut";
  }
  return input.fidelityRows.has(row)
    ? null
    : `is cut with FIDELITY row ${row}, which does not exist`;
}

/** Every violation of the reachability rules over `input`. */
function reachabilityViolations(input: ReachInput): string[] {
  const found: string[] = [];
  const { manifest } = input;

  for (const [name, entry] of Object.entries(manifest.functions)) {
    if (
      entry.status === "port" &&
      !isPorted(input.tables, input.portSource, name, entry.kind)
    ) {
      found.push(
        `functions.${name} (${entry.kind}): port but in no port table`,
      );
    }
  }

  for (const [name, entry] of Object.entries(manifest.engineCalls)) {
    if (entry.status !== "port") continue;
    if (name.startsWith("perform")) {
      const ids = performIdsOf(name);
      if (ids === undefined) {
        found.push(`engineCalls.${name}: a perform call with no known ids`);
        continue;
      }
      for (const id of ids) {
        const problem = idProblem(input, id);
        if (problem !== null) {
          found.push(`engineCalls.${name} requests ${id}, which ${problem}`);
        }
      }
    } else {
      const call = ENGINE_CALL_PORTS[name];
      if (call === undefined || !input.portSource.includes(call)) {
        found.push(
          `engineCalls.${name}: port but the port's source makes no such call`,
        );
      }
    }
  }

  for (const { file, id } of input.requested) {
    const problem = idProblem(input, id);
    if (problem !== null) {
      found.push(`${file} performs ${id}, which ${problem}`);
    }
  }

  const cuts: [string, string | undefined][] = [];
  for (const [name, entry] of Object.entries(manifest.functions)) {
    if (entry.status === "cut")
      cuts.push([`functions.${name}`, entry.fidelity]);
  }
  for (const [name, entry] of Object.entries(manifest.engineCalls)) {
    if (entry.status === "cut") {
      cuts.push([`engineCalls.${name}`, entry.fidelity]);
    }
  }
  for (const [key, row] of cuts) {
    if (row === undefined) {
      found.push(`${key}: cut with no FIDELITY row`);
    } else if (!input.fidelityRows.has(row)) {
      found.push(`${key}: cut with FIDELITY row ${row}, which does not exist`);
    }
  }

  const used = new Set<string>();
  for (const [tree, list] of Object.entries(input.trees)) {
    for (const fn of treeFunctions(list)) {
      const name = input.functionNames.get(fn);
      if (name === undefined) {
        found.push(
          `tree ${tree} uses ${functionLabel(fn)}, which no port table registers`,
        );
        continue;
      }
      used.add(name);
      if (Object.hasOwn(input.outsideManifest, name)) continue;
      const status = manifest.functions[name]?.status;
      if (status !== "port" && status !== "cut") {
        found.push(
          `tree ${tree} uses ${name}, whose manifest entry is ${status ?? "missing"}`,
        );
      }
    }
  }

  for (const [set, handlers] of Object.entries(input.handlerSets)) {
    for (const id of Object.values(handlers)) {
      const name = `${RESPONSE_PREFIX}${id}`;
      used.add(name);
      if (
        !Object.hasOwn(manifest.functions, name) &&
        !Object.hasOwn(input.outsideManifest, name)
      ) {
        found.push(
          `handler set ${set} answers with ${name}, which is neither in the manifest nor in OUTSIDE_MANIFEST`,
        );
      }
    }
  }

  for (const name of Object.keys(input.outsideManifest)) {
    if (!used.has(name)) {
      found.push(
        `OUTSIDE_MANIFEST names ${name}, which no tree and no handler set uses`,
      );
    }
    if (Object.hasOwn(manifest.functions, name)) {
      found.push(`OUTSIDE_MANIFEST names ${name}, which the manifest covers`);
    }
  }

  for (const id of input.responseCuts) {
    const name = `${RESPONSE_PREFIX}${id}`;
    if (manifest.functions[name]?.status === "port") {
      found.push(
        `functions.${name}: port, but RESPONSE_CUTS records it as doing nothing`,
      );
    }
  }

  return found;
}

// ---------------------------------------------------------------------------
// The statuses, before the schema parse

const STATUS_SECTIONS = ["functions", "drawSites", "engineCalls"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isKnownStatus(
  status: unknown,
): status is (typeof MANIFEST_STATUSES)[number] {
  return MANIFEST_STATUSES.some((known) => known === status);
}

interface RawStatus {
  /** `section.key`. */
  readonly key: string;
  readonly status: unknown;
  readonly roles: readonly unknown[];
}

/** Every entry's status and roles in the raw manifest. */
function rawStatuses(raw: unknown): RawStatus[] {
  if (!isRecord(raw)) return [];
  return STATUS_SECTIONS.flatMap((section) => {
    const entries = raw[section];
    if (!isRecord(entries)) return [];
    return Object.entries(entries).map(([key, entry]): RawStatus => {
      const roles = isRecord(entry) ? entry["roles"] : undefined;
      return {
        key: `${section}.${key}`,
        status: isRecord(entry) ? entry["status"] : undefined,
        roles: Array.isArray(roles) ? roles : [],
      };
    });
  });
}

/** Every raw entry whose status is unknown, one line each. */
function wrongStatuses(raw: unknown): string[] {
  return rawStatuses(raw).flatMap(({ key, status }) =>
    isKnownStatus(status)
      ? []
      : [
          `${key}: status ${String(status)} is none of ${MANIFEST_STATUSES.join(", ")}`,
        ],
  );
}

// ---------------------------------------------------------------------------
// The real input

function read(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

/** The `E-` ids in the last cell of the FIDELITY.md mechanics rows. */
function fidelityRowIds(text: string): Set<string> {
  const ids = new Set<string>();
  for (const line of text.split("\n")) {
    const match = /\|\s*(E-\d{2,3})\s*\|\s*$/.exec(line);
    if (match?.[1] !== undefined) ids.add(match[1]);
  }
  return ids;
}

/** The ids the port's `perform` calls name, per file. */
function performRequests(
  files: readonly { readonly path: string; readonly source: string }[],
): PerformRequest[] {
  const found: PerformRequest[] = [];
  for (const { path, source } of files) {
    for (const match of source.matchAll(/\bperform\([^,()]*,\s*"(\w+)"/g)) {
      if (match[1] !== undefined) found.push({ file: path, id: match[1] });
    }
  }
  return found;
}

const keys = (table: object): Set<string> => new Set(Object.keys(table));

function realTables(): PortTables {
  return {
    conditions: new Set([
      ...Object.keys(COMBAT_CONDITIONS),
      ...Object.keys(ROUTE_CONDITIONS),
      ...Object.keys(PIRATE_CONDITIONS),
      ...Object.keys(LAW_CONDITIONS),
      ...Object.keys(SUPPLIES_CONDITIONS),
      ...Object.keys(MISSILE_CONDITIONS),
    ]),
    configurations: new Set([
      ...Object.keys(CONFIGURATIONS),
      ...Object.keys(PIRATE_CONFIGURATIONS),
      ...Object.keys(LAW_CONFIGURATIONS),
      ...Object.keys(MISSILE_CONFIGURATIONS),
    ]),
    behaviours: new Set([
      ...Object.keys(BEHAVIOURS),
      ...Object.keys(PIRATE_BEHAVIOURS),
      ...Object.keys(LAW_BEHAVIOURS),
      ...Object.keys(MISSILE_BEHAVIOURS),
    ]),
    responses: keys(RESPONSES),
    handlerSets: keys(HANDLER_SETS),
    templates: keys(TEMPLATES),
    helpers: new Set([...Object.keys(HELPERS), ...Object.keys(CORE_PORTS)]),
  };
}

/** Every registered tree-level function by identity, with its Oolite name. */
function realFunctionNames(): Map<unknown, string> {
  const names = new Map<unknown, string>();
  for (const table of [
    COMBAT_CONDITIONS,
    ROUTE_CONDITIONS,
    PIRATE_CONDITIONS,
    LAW_CONDITIONS,
    SUPPLIES_CONDITIONS,
    CONFIGURATIONS,
    PIRATE_CONFIGURATIONS,
    LAW_CONFIGURATIONS,
    BEHAVIOURS,
    PIRATE_BEHAVIOURS,
    LAW_BEHAVIOURS,
    MISSILE_CONDITIONS,
    MISSILE_CONFIGURATIONS,
    MISSILE_BEHAVIOURS,
  ]) {
    for (const [name, fn] of Object.entries(table)) names.set(fn, name);
  }
  return names;
}

function realInput(): ReachInput {
  const portFiles = listFilesUnder(PORT_DIR)
    .filter((path) => path.endsWith(".ts"))
    .map((path) => ({ path, source: withoutComments(read(path)) }));
  return {
    manifest: AiManifestSchema.parse(JSON.parse(read(MANIFEST_PATH))),
    tables: realTables(),
    routed: new Set(BEHAVIOUR_ROUTES.keys()),
    behaviourCuts: BEHAVIOUR_CUTS,
    portSource: [
      ...portFiles.map((file) => file.source),
      withoutComments(read(STATION_PORT_FILE)),
    ].join("\n"),
    requested: performRequests(portFiles),
    fidelityRows: fidelityRowIds(read(FIDELITY_PATH)),
    trees: PRIORITY_TABLES.trees,
    functionNames: realFunctionNames(),
    handlerSets: HANDLER_SETS,
    outsideManifest: OUTSIDE_MANIFEST,
    responseCuts: Object.keys(RESPONSE_CUTS),
  };
}

const REAL = realInput();
const RAW_MANIFEST: unknown = JSON.parse(read(MANIFEST_PATH));

const isFidelityViolation = (violation: string): boolean =>
  violation.includes("FIDELITY row");

describe("AI-13: every role's reach is ported or a recorded cut", () => {
  it("checks a real manifest, real tables and real trees (vacuity floor)", () => {
    const trader = Object.values(REAL.manifest.functions).filter((entry) =>
      entry.roles.includes("trader"),
    );
    const ported = Object.values(REAL.manifest.functions).filter(
      (entry) => entry.status === "port",
    );
    expect(trader.length).toBeGreaterThan(100);
    expect(ported.length).toBeGreaterThan(100);
    expect(REAL.requested.length).toBeGreaterThan(10);
    expect(REAL.routed.size).toBeGreaterThan(10);
    expect(treeFunctions(REAL.trees["trader"] ?? []).length).toBeGreaterThan(
      30,
    );
    expect(treeFunctions(REAL.trees["escort"] ?? []).length).toBeGreaterThan(
      10,
    );
    for (const tree of [
      "pirate",
      "pirate-fighter",
      "pirate-freighter-away",
      "pirate-interceptor-local",
      "pirate-aegis-raider-local",
    ]) {
      expect(treeFunctions(REAL.trees[tree] ?? []).length).toBeGreaterThan(30);
    }
    expect(REAL.fidelityRows.size).toBeGreaterThan(100);
  });

  it("has no unknown status, so no deferred one", () => {
    // Arrange: vacuity floor, the scan sees every section's entries and roles.
    const statuses = rawStatuses(RAW_MANIFEST);
    expect(statuses.length).toBeGreaterThan(200);
    expect(statuses.filter(({ roles }) => roles.length === 0)).toEqual([]);

    // Act / Assert
    expect(wrongStatuses(RAW_MANIFEST)).toEqual([]);
  });

  it("finds every port entry in its table, every requested id routed and every tree function registered", () => {
    expect(
      reachabilityViolations(REAL).filter(
        (violation) => !isFidelityViolation(violation),
      ),
    ).toEqual([]);
  });

  it("gives everything outside the manifest its line in Oolite", () => {
    const sources = Object.values(OUTSIDE_MANIFEST);
    expect(sources.length).toBeGreaterThanOrEqual(6);
    for (const source of sources) {
      expect(source).toMatch(/^oolite-(?:priorityai|missileAI)\.js:\d+$/);
    }
  });

  it("points every recorded cut at a FIDELITY row that exists", () => {
    const cuts = [
      ...Object.values(REAL.manifest.functions),
      ...Object.values(REAL.manifest.engineCalls),
    ].filter((entry) => entry.status === "cut");

    // 19 since plan 32-09 ported the escape-pod response and its `explode`
    // call; the floor only keeps the check from running over nothing.
    expect(cuts.length).toBeGreaterThan(15);
    expect(reachabilityViolations(REAL).filter(isFidelityViolation)).toEqual(
      [],
    );
  });
});

describe("each reachability rule fails on a synthetic input", () => {
  const withFunction = (
    name: string,
    entry: AiManifest["functions"][string],
  ): ReachInput => ({
    ...REAL,
    manifest: {
      ...REAL.manifest,
      functions: { ...REAL.manifest.functions, [name]: entry },
    },
  });

  it("fails when a ported behaviour leaves BEHAVIOURS, naming it", () => {
    const behaviours = keys(BEHAVIOURS);
    behaviours.delete("behaviourFleeCombat");
    const input: ReachInput = {
      ...REAL,
      tables: { ...REAL.tables, behaviours },
    };

    expect(reachabilityViolations(input)).toContain(
      "functions.behaviourFleeCombat (behaviour): port but in no port table",
    );
  });

  /** The committed manifest, raw, with `fields` written over one entry. */
  const withEntry = (
    section: (typeof STATUS_SECTIONS)[number],
    key: string,
    fields: Readonly<Record<string, unknown>>,
  ): unknown => {
    const raw: unknown = JSON.parse(read(MANIFEST_PATH));
    if (!isRecord(raw)) throw new Error("the manifest is no object");
    const entries = raw[section];
    const entry = isRecord(entries) ? entries[key] : undefined;
    if (!isRecord(entries) || !isRecord(entry)) {
      throw new Error(`no ${section}.${key} entry`);
    }
    entries[key] = { ...entry, ...fields };
    return raw;
  };

  it.each([
    ["functions", "behaviourRobTarget"],
    ["drawSites", "Resources/Scripts/oolite-priorityai.js:3354:37"],
    ["engineCalls", "damageAssessment"],
  ] as const)(
    "fails when %s.%s is deferred to 23.1 again, here and in the schema",
    (section, key) => {
      // Arrange
      const raw = withEntry(section, key, { status: "deferred-23.1" });

      // Act / Assert
      expect(wrongStatuses(raw)).toEqual([
        `${section}.${key}: status deferred-23.1 is none of port, cut, unreached`,
      ]);
      expect(AiManifestSchema.safeParse(raw).success).toBe(false);
    },
  );

  it.each([
    ["functions", "conditionScannerContainsFugitive"],
    ["functions", "responseComponent_station_shipBeingAttacked"],
    ["drawSites", "Resources/Scripts/oolite-priorityai.js:5844:13"],
    ["engineCalls", "launchDefenseShip"],
  ] as const)(
    "fails when %s.%s is deferred to Phase 25 again, here and in the schema",
    (section, key) => {
      // Arrange: the status plan 25-13 removed, with its old owner.
      const raw = withEntry(section, key, {
        status: "deferred-25",
        owner: "plan 25-13",
      });

      // Act / Assert
      expect(wrongStatuses(raw)).toEqual([
        `${section}.${key}: status deferred-25 is none of port, cut, unreached`,
      ]);
      expect(AiManifestSchema.safeParse(raw).success).toBe(false);
    },
  );

  it("fails when a pirate tree's function leaves its port table, naming the tree", () => {
    // Arrange: the patrol condition no longer registered.
    const names = new Map(
      [...REAL.functionNames].filter(
        ([, name]) => name !== "conditionPatrolIsOver",
      ),
    );

    // Act
    const violations = reachabilityViolations({
      ...REAL,
      functionNames: names,
    });

    // Assert
    expect(violations).toContain(
      "tree pirate-interceptor-local uses conditionPatrolIsOver, which no port table registers",
    );
    expect(violations).toContain(
      "tree pirate-aegis-raider-away uses conditionPatrolIsOver, which no port table registers",
    );
  });

  it("fails when a missile's function or response is neither in the manifest nor in OUTSIDE_MANIFEST", () => {
    // Arrange
    const missing = [
      "conditionMissileOutOfFuel",
      "responseComponent_missile_shipTargetLost",
    ];
    const outsideManifest = Object.fromEntries(
      Object.entries(OUTSIDE_MANIFEST).filter(
        ([name]) => !missing.includes(name),
      ),
    );

    // Act / Assert
    expect(reachabilityViolations({ ...REAL, outsideManifest })).toEqual([
      "tree missile uses conditionMissileOutOfFuel, whose manifest entry is missing",
      "handler set missile answers with responseComponent_missile_shipTargetLost, which is neither in the manifest nor in OUTSIDE_MANIFEST",
    ]);
  });

  it("fails on an entry of OUTSIDE_MANIFEST that nothing uses or that the manifest covers", () => {
    expect(
      reachabilityViolations({
        ...REAL,
        outsideManifest: {
          ...OUTSIDE_MANIFEST,
          behaviourMissileInterceptCoordinates: "oolite-priorityai.js:3700",
          behaviourFleeCombat: "oolite-priorityai.js:3500",
        },
      }),
    ).toEqual([
      "OUTSIDE_MANIFEST names behaviourMissileInterceptCoordinates, which no tree and no handler set uses",
      "OUTSIDE_MANIFEST names behaviourFleeCombat, which the manifest covers",
    ]);
  });

  it("fails when a requested behaviour id loses its route", () => {
    const routed = new Set(REAL.routed);
    routed.delete("FORMATION_FORM_UP");

    const violations = reachabilityViolations({ ...REAL, routed });

    expect(violations).toContain(
      "engineCalls.performEscort requests FORMATION_FORM_UP, which has no route in BEHAVIOUR_ROUTES and is no recorded cut",
    );
    expect(
      violations.some((v) =>
        v.endsWith(
          "performs FORMATION_FORM_UP, which has no route in BEHAVIOUR_ROUTES and is no recorded cut",
        ),
      ),
    ).toBe(true);
  });

  it("passes an unrouted id that is a recorded cut with an existing row, and fails one whose row is missing", () => {
    const routed = new Set(REAL.routed);
    routed.delete("FACE_DESTINATION");

    const cut = reachabilityViolations({
      ...REAL,
      routed,
      behaviourCuts: { FACE_DESTINATION: "E-194" },
    });
    const missing = reachabilityViolations({
      ...REAL,
      routed,
      behaviourCuts: { FACE_DESTINATION: "E-999" },
    });

    expect(cut.filter((v) => v.includes("FACE_DESTINATION"))).toEqual([]);
    expect(missing).toContain(
      "engineCalls.performFaceDestination requests FACE_DESTINATION, which is cut with FIDELITY row E-999, which does not exist",
    );
  });

  it("fails when the port performs an id with no route", () => {
    const violations = reachabilityViolations({
      ...REAL,
      requested: [
        { file: "src/sim/ai/priority/synthetic.ts", id: "TRACK_TARGET" },
      ],
    });

    expect(violations).toContain(
      "src/sim/ai/priority/synthetic.ts performs TRACK_TARGET, which has no route in BEHAVIOUR_ROUTES and is no recorded cut",
    );
  });

  it("fails when a port engine call has no call in the port's source", () => {
    expect(
      reachabilityViolations({
        ...REAL,
        portSource: REAL.portSource.replaceAll("ctx.ctl.offerToEscort(", ""),
      }),
    ).toContain(
      "engineCalls.offerToEscort: port but the port's source makes no such call",
    );
  });

  it("fails when the station's responder loses a handler or a launch decision (plan 25-13)", () => {
    // Arrange
    const portSource = REAL.portSource
      .replaceAll("function onOffence(", "")
      .replaceAll("port?.launchDefenseShip(", "");

    // Act
    const violations = reachabilityViolations({ ...REAL, portSource });

    // Assert
    expect(violations).toEqual(
      expect.arrayContaining([
        "functions.responseComponent_station_offenceCommittedNearby (response): port but in no port table",
        "engineCalls.launchDefenseShip: port but the port's source makes no such call",
      ]),
    );
  });

  it("fails when a cut names no FIDELITY row or a row that does not exist", () => {
    const wormhole = REAL.manifest.functions["conditionWormholeNearby"];
    if (wormhole?.status !== "cut")
      throw new Error("conditionWormholeNearby is not cut");
    const bare: typeof wormhole = { ...wormhole };
    delete bare.fidelity;

    const none = reachabilityViolations(
      withFunction("conditionWormholeNearby", bare),
    );
    const unknown = reachabilityViolations(
      withFunction("conditionWormholeNearby", { ...bare, fidelity: "E-999" }),
    );

    expect(none).toContain(
      "functions.conditionWormholeNearby: cut with no FIDELITY row",
    );
    expect(unknown).toContain(
      "functions.conditionWormholeNearby: cut with FIDELITY row E-999, which does not exist",
    );
  });

  it("fails when a tree uses a function no table registers, one the manifest records unreached, or one it lacks", () => {
    const behaviourStray = (): void => undefined;
    const responseUnreached = (): void => undefined;
    const behaviourInvented = (): void => undefined;
    const names = new Map(REAL.functionNames);
    names.set(
      responseUnreached,
      "responseComponent_expectWitchspace_shipTargetLost",
    );
    names.set(behaviourInvented, "behaviourInvented");

    const violations = reachabilityViolations({
      ...REAL,
      functionNames: names,
      trees: {
        synthetic: [
          { behaviour: behaviourStray },
          { behaviour: responseUnreached },
          { behaviour: behaviourInvented },
        ],
      },
    });

    expect(violations).toContain(
      "tree synthetic uses behaviourStray, which no port table registers",
    );
    expect(violations).toContain(
      "tree synthetic uses responseComponent_expectWitchspace_shipTargetLost, whose manifest entry is unreached",
    );
    expect(violations).toContain(
      "tree synthetic uses behaviourInvented, whose manifest entry is missing",
    );
  });

  it("fails when RESPONSE_CUTS names a response the manifest calls port", () => {
    expect(
      reachabilityViolations({
        ...REAL,
        responseCuts: [...REAL.responseCuts, "standard_shipBeingAttacked"],
      }),
    ).toContain(
      "functions.responseComponent_standard_shipBeingAttacked: port, but RESPONSE_CUTS records it as doing nothing",
    );
  });
});

// ---------------------------------------------------------------------------
// D-18: producer labels

/** A source file, comment-stripped by the caller. */
interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** Characters with a meaning in a regular expression, escaped. */
function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The files that produce `event`: those that post an inbound event by its
 * Wegolite name (`name: "<name>"`) or make the outbound call (`<key>(`).
 */
function producersOf(
  key: string,
  event: ManifestEvent,
  files: readonly SourceFile[],
): string[] {
  let pattern: RegExp;
  if (event.direction === "outbound") {
    pattern = new RegExp(`\\b${escaped(key)}\\s*\\(`);
  } else if (event.wegoliteName === null) {
    return [];
  } else {
    pattern = new RegExp(`\\bname:\\s*"${escaped(event.wegoliteName)}"`);
  }
  return files
    .filter((file) => pattern.test(file.source))
    .map((file) => file.path)
    .sort();
}

/** Every event whose label differs from the files that produce it today. */
function producerViolations(
  events: AiManifest["events"],
  files: readonly SourceFile[],
): string[] {
  const found: string[] = [];
  for (const [key, event] of Object.entries(events)) {
    const actual = producersOf(key, event, files);
    const declared =
      event.producer === "none" ? [] : [...event.producer].sort();
    if (declared.length === 0 && actual.length > 0) {
      found.push(
        `events.${key}: produced by ${actual.join(", ")} while the manifest says none (owner: ${event.owner})`,
      );
    } else if (declared.join("\n") !== actual.join("\n")) {
      found.push(
        `events.${key}: the manifest names ${declared.join(", ")} but ${actual.length === 0 ? "nothing" : actual.join(", ")} produces it`,
      );
    }
  }
  return found;
}

const SRC_FILES: readonly SourceFile[] = listSrcFiles().map((path) => ({
  path,
  source: withoutComments(read(path)),
}));

describe("D-18: every event names its real producer", () => {
  it("scans a real src tree and finds a producer already labelled (vacuity floor)", () => {
    expect(SRC_FILES.length).toBeGreaterThan(100);
    const shipKilledOther = REAL.manifest.events["shipKilledOther"];
    if (shipKilledOther === undefined) throw new Error("no shipKilledOther");
    expect(producersOf("shipKilledOther", shipKilledOther, SRC_FILES)).toEqual([
      "src/sim/world/kill.ts",
    ]);
  });

  it("labels every event with the src files that produce it today", () => {
    expect(producerViolations(REAL.manifest.events, SRC_FILES)).toEqual([]);
  });

  const posting = (name: string): SourceFile => ({
    path: "src/sim/world/synthetic.ts",
    source: withoutComments(
      `postAiEvent(world, { to: id, name: "${name}" });\n`,
    ),
  });
  const noneOf = (key: string): AiManifest["events"] => {
    const event = REAL.manifest.events[key];
    if (event === undefined) throw new Error(`no ${key} event`);
    return { [key]: { ...event, producer: "none" } };
  };

  it.each(["offenceCommittedNearby", "shipLaunchedEscapePod"])(
    "fails when src posts %s while the manifest says none",
    (key) => {
      const owner = REAL.manifest.events[key]?.owner ?? "";

      expect(producerViolations(noneOf(key), [posting(key)])).toEqual([
        `events.${key}: produced by src/sim/world/synthetic.ts while the manifest says none (owner: ${owner})`,
      ]);
    },
  );

  it("fails when src calls patrolReportIn while the manifest says none", () => {
    const caller: SourceFile = {
      path: "src/sim/ai/priority/synthetic.ts",
      source: withoutComments("ctx.ctl.patrolReportIn(ctx.self);\n"),
    };

    const owner = REAL.manifest.events.patrolReportIn?.owner ?? "";
    expect(producerViolations(noneOf("patrolReportIn"), [caller])).toEqual([
      `events.patrolReportIn: produced by src/sim/ai/priority/synthetic.ts while the manifest says none (owner: ${owner})`,
    ]);
  });

  it("counts an event built for an immediate delivery as produced", () => {
    const delivery: SourceFile = {
      path: "src/sim/world/synthetic.ts",
      source: withoutComments(
        'deliver({\n  to: officer,\n  name: "offenceCommittedNearby",\n  a: attacker,\n});\n',
      ),
    };

    expect(
      producerViolations(noneOf("offenceCommittedNearby"), [delivery]),
    ).toEqual([
      "events.offenceCommittedNearby: produced by src/sim/world/synthetic.ts while the manifest says none (owner: Phase 25 (police and station AI))",
    ]);
  });

  it("does not count a comment that names the event", () => {
    const comment: SourceFile = {
      path: "src/sim/world/synthetic.ts",
      source: withoutComments(
        '// postAiEvent(world, { to: id, name: "offenceCommittedNearby" });\n',
      ),
    };

    expect(
      producerViolations(noneOf("offenceCommittedNearby"), [comment]),
    ).toEqual([]);
  });

  it("fails when a labelled producer no longer produces the event", () => {
    const event = REAL.manifest.events["shipKilledOther"];
    if (event === undefined) throw new Error("no shipKilledOther event");

    expect(
      producerViolations(
        { shipKilledOther: { ...event, producer: ["src/sim/world/kill.ts"] } },
        [],
      ),
    ).toEqual([
      "events.shipKilledOther: the manifest names src/sim/world/kill.ts but nothing produces it",
    ]);
  });
});
