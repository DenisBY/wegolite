// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI reachability walk (Phase 23, plan 23-10; AI-13's Phase 23
 * part): what each of the recorded role AIs can reach in Oolite's
 * `Resources/Scripts/oolite-priorityai.js` (pin 7437f22), written as
 * `tests/oracles/ai/fixtures/manifest.json`.
 *
 * Method (23-RESEARCH "Engine Port Inventory"): plain text over the pinned
 * files, read through `readPinnedAiScripts` so every digest is checked first.
 * The roots of a role are its role file's `ai.X` references and the
 * constructor (`this.PriorityAIController`, `:38-592`) with every member it
 * installs; the walk is the transitive closure over the `this.X` references
 * of each reached function. It over-approximates on purpose: a reference in a
 * dead branch or behind a flag no role sets still counts (the manifest's
 * `unreached` status records those, with the reason).
 *
 * The manifest holds Oolite's facts (functions with their kind, line span,
 * roles and engine calls; `Math.random()` sites as `file:line:column`, the
 * column V8's stack reports for `random`; the engine calls; the events the
 * reached handler sets listen to) and, per entry, a status (`port`, `cut` or
 * `unreached`; no status defers since plan 25-13 closed the law reach).
 * Statuses, producers and owners are curated:
 * a rerun keeps them from the committed file and derives them by rule only for
 * a new entry, so the rerun test checks Oolite's facts byte for byte.
 *
 * Usage (the pinned tree mounted read-only, as for `ai-record.ts`):
 *
 *   docker compose run --rm -e OOLITE_SRC=/oolite \
 *     -v /tmp/oolite-7437f22:/oolite:ro test \
 *     npx tsx tools/ai-harness/ai-reach.ts --out tests/oracles/ai/fixtures/manifest.json
 *
 * Dev-only: nothing under `src/` or `public/` imports this module.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { z } from "zod";

import { AI_EVENT_NAMES } from "../../src/sim/ai/types.js";
import {
  AI_LIBRARY_FILE,
  AI_ORACLE_PIN,
  AI_ROLE_FILES,
  AI_ROLES,
  AI_SCRIPT_FILES,
  AiManifestSchema,
  ENGINE_RETURN_TYPES,
  type AiManifest,
  type AiRole,
  type ManifestDisposition,
  type ManifestEvent,
  type ManifestFunctionKind,
} from "../../tests/oracles/ai/schema.js";
import { readPinnedAiScripts, type PinnedScript } from "./load.js";
import { stableJson } from "./ai-record.js";

/** The name the manifest gives the constructor's own body. */
export const CONSTRUCTOR_NAME = "PriorityAIController";

type Place = "prototype" | "member" | "constructor";

/** One function of the library and the lines that are its own body. */
interface FunctionSpan {
  readonly name: string;
  readonly place: Place;
  /** 1-based, inclusive. */
  readonly first: number;
  readonly last: number;
  /** The 1-based numbers of the lines that belong to this function alone. */
  readonly own: readonly number[];
}

/** The facts of one reached function. */
export interface FunctionFact {
  readonly kind: ManifestFunctionKind;
  readonly place: Place;
  readonly first: number;
  readonly last: number;
  readonly roles: AiRole[];
  readonly engineCalls: string[];
}

export interface DrawSiteFact {
  readonly function: string;
  readonly roles: AiRole[];
}

export interface EngineCallFact {
  readonly count: number;
  readonly functions: string[];
  readonly roles: AiRole[];
  readonly resultUsed: boolean;
}

export interface EventFact {
  readonly ooliteName: string;
  readonly handlers: string[];
  readonly roles: AiRole[];
}

/** Everything the walk derives from the pinned files. */
export interface ReachFacts {
  readonly functions: ReadonlyMap<string, FunctionFact>;
  readonly drawSites: ReadonlyMap<string, DrawSiteFact>;
  /** Every `Math.random()` site of the library, reachable or not. */
  readonly allDrawSites: readonly string[];
  readonly engineCalls: ReadonlyMap<string, EngineCallFact>;
  readonly events: ReadonlyMap<string, EventFact>;
  readonly totals: Readonly<Record<AiRole, number>>;
}

const PROTOTYPE_START =
  /^PriorityAIController\.prototype\.([A-Za-z_]\w*) = function/;
const MEMBER_START = /^\tthis\.([A-Za-z_]\w*) = function/;
const CONSTRUCTOR_START = /^this\.PriorityAIController = function/;

function lineAt(lines: readonly string[], number: number): string {
  return lines[number - 1] ?? "";
}

function range(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/**
 * The functions of the library with their line spans. A prototype method and
 * the constructor end at the first `}` in column 0 after their start; a
 * constructor member at the first `\t}` after its start. The brace may carry a
 * semicolon and a comment: the constructor ends with `}; // end object
 * constructor` (`:590`), and a walk that missed it took `allied` (`:601-658`)
 * for a part of the constructor (until plan 25-04). The constructor's own lines
 * are its span without its members'.
 */
function functionSpans(lines: readonly string[]): FunctionSpan[] {
  const closeAfter = (start: number, close: "}" | "\t}"): number => {
    for (let n = start + 1; n <= lines.length; n += 1) {
      const line = lineAt(lines, n);
      if (
        line.startsWith(close) &&
        /^;?\s*(?:\/\/.*)?$/.test(line.slice(close.length))
      ) {
        return n;
      }
    }
    throw new Error(
      `${AI_LIBRARY_FILE}: no closing ${JSON.stringify(close)} after line ${String(start)}`,
    );
  };
  const spans: FunctionSpan[] = [];
  let constructorFound = false;
  for (let n = 1; n <= lines.length; n += 1) {
    const line = lineAt(lines, n);
    if (CONSTRUCTOR_START.test(line)) {
      const end = closeAfter(n, "}");
      const memberLines = new Set<number>();
      for (let m = n + 1; m < end; m += 1) {
        const name = MEMBER_START.exec(lineAt(lines, m))?.[1];
        if (name !== undefined) {
          const memberEnd = closeAfter(m, "\t}");
          spans.push({
            name,
            place: "member",
            first: m,
            last: memberEnd,
            own: range(m, memberEnd),
          });
          for (const k of range(m, memberEnd)) {
            memberLines.add(k);
          }
          m = memberEnd;
        }
      }
      spans.push({
        name: CONSTRUCTOR_NAME,
        place: "constructor",
        first: n,
        last: end,
        own: range(n, end).filter((k) => !memberLines.has(k)),
      });
      constructorFound = true;
      n = end;
      continue;
    }
    const name = PROTOTYPE_START.exec(line)?.[1];
    if (name !== undefined) {
      const end = closeAfter(n, "}");
      spans.push({
        name,
        place: "prototype",
        first: n,
        last: end,
        own: range(n, end),
      });
      n = end;
    }
  }
  if (!constructorFound) {
    throw new Error(`${AI_LIBRARY_FILE}: no PriorityAIController constructor`);
  }
  return spans.sort((a, b) => a.first - b.first);
}

/** The kind of a library function, from Oolite's naming convention. */
export function functionKind(name: string): ManifestFunctionKind {
  if (name.startsWith("condition")) {
    return "condition";
  }
  if (name.startsWith("configuration")) {
    return "configuration";
  }
  if (name.startsWith("behaviour")) {
    return "behaviour";
  }
  if (
    name.startsWith("responseComponent_") ||
    name.startsWith("responsesAdd")
  ) {
    return "response";
  }
  if (name.startsWith("template")) {
    return "template";
  }
  return "helper";
}

function references(body: string, receiver: "this" | "ai"): Set<string> {
  const found = new Set<string>();
  const pattern =
    receiver === "this" ? /\bthis\.([A-Za-z_]\w*)/g : /\bai\.([A-Za-z_]\w*)/g;
  for (const match of body.matchAll(pattern)) {
    if (match[1] !== undefined) {
      found.add(match[1]);
    }
  }
  return found;
}

/** `this.ship.<member>(` calls on one line, with whether each result is used. */
function engineCallsOn(
  line: string,
): { member: string; resultUsed: boolean }[] {
  const calls: { member: string; resultUsed: boolean }[] = [];
  for (const match of line.matchAll(/\bthis\.ship\.([A-Za-z_]\w*)\s*\(/g)) {
    const member = match[1];
    if (member === undefined) {
      continue;
    }
    // A statement start before the call (nothing, or `{`, `;`, `}` just
    // before it, or the `)` of an `if (...)` on the same line) discards the
    // result; anything else (`=`, `if (`, `return`, `!`, `&&`, an argument)
    // uses it.
    const before = line.slice(0, match.index).trim();
    calls.push({ member, resultUsed: !/(^|[{};)])$/.test(before) });
  }
  return calls;
}

/** `Math.random()` sites of one line, at the column V8's stack reports. */
function drawSitesOn(line: string, number: number): string[] {
  // V8 places a method call's column at the property name (`random`).
  return [...line.matchAll(/\bMath\.random\s*\(/g)].map(
    (match) =>
      `${AI_LIBRARY_FILE}:${String(number)}:${String(match.index + 6)}`,
  );
}

/** `handlers.<event> = this.<response>` (or an inline function) in `body`. */
function handlerAssignments(
  body: string,
  owner: string,
): { event: string; handler: string }[] {
  const found: { event: string; handler: string }[] = [];
  for (const match of body.matchAll(
    /\bhandlers\.([A-Za-z_]\w*)\s*=\s*(?:this\.([A-Za-z_]\w*)|function)/g,
  )) {
    const event = match[1];
    if (event !== undefined) {
      found.push({ event, handler: match[2] ?? `(inline in ${owner})` });
    }
  }
  return found;
}

/** Oolite's handler names whose `AI_EVENT_NAMES` entry has another name. */
const OOLITE_TO_WEGOLITE: Readonly<Record<string, string>> = {
  shipBeingAttacked: "shipAttacked",
};

/** The `AI_EVENT_NAMES` entry of an Oolite handler name, or `null`. */
export function wegoliteEventName(ooliteName: string): string | null {
  const name = OOLITE_TO_WEGOLITE[ooliteName] ?? ooliteName;
  return (AI_EVENT_NAMES as readonly string[]).includes(name) ? name : null;
}

function sortedRoles(roles: Iterable<AiRole>): AiRole[] {
  const set = new Set(roles);
  return AI_ROLES.filter((role) => set.has(role));
}

function siteOrder(site: string): number {
  const [, line = "0", column = "0"] = site.split(":");
  return Number(line) * 1000 + Number(column);
}

/**
 * Walk the pinned library and role files. Pure: the scripts come from
 * `readPinnedAiScripts`, whose digests are already checked.
 */
export function analyseReach(
  scripts: ReadonlyMap<string, PinnedScript>,
): ReachFacts {
  const library = scripts.get(AI_LIBRARY_FILE);
  if (library === undefined) {
    throw new Error(`${AI_LIBRARY_FILE} was not read`);
  }
  const lines = library.source.split("\n");
  const spans = functionSpans(lines);
  const byName = new Map(spans.map((s) => [s.name, s]));
  const bodyOf = (span: FunctionSpan): string =>
    span.own.map((n) => lineAt(lines, n)).join("\n");
  const steps = new Map(
    spans.map((s) => [
      s.name,
      [...references(bodyOf(s), "this")].filter((n) => byName.has(n)),
    ]),
  );
  // Every controller runs the constructor and carries its members.
  const roots = spans.filter((s) => s.place !== "prototype").map((s) => s.name);

  const reachedBy = new Map<string, Set<AiRole>>();
  const reachCount = new Map<AiRole, number>();
  for (const role of AI_ROLES) {
    const roleScript = scripts.get(AI_ROLE_FILES[role]);
    if (roleScript === undefined) {
      throw new Error(`${AI_ROLE_FILES[role]} was not read`);
    }
    const queue = [
      ...roots,
      ...[...references(roleScript.source, "ai")].filter((n) => byName.has(n)),
    ];
    const seen = new Set<string>();
    for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
      if (!seen.has(name)) {
        seen.add(name);
        queue.push(...(steps.get(name) ?? []));
      }
    }
    for (const name of seen) {
      const set = reachedBy.get(name) ?? new Set<AiRole>();
      set.add(role);
      reachedBy.set(name, set);
    }
    reachCount.set(role, seen.size);
  }
  const total = (role: AiRole): number => reachCount.get(role) ?? 0;
  const totals: Record<AiRole, number> = {
    trader: total("trader"),
    escort: total("escort"),
    pirate: total("pirate"),
    pirateFighter: total("pirateFighter"),
    pirateFreighter: total("pirateFreighter"),
    pirateInterceptor: total("pirateInterceptor"),
    police: total("police"),
    hunter: total("hunter"),
    defence: total("defence"),
    station: total("station"),
  };

  const functions = new Map<string, FunctionFact>();
  const drawSites = new Map<string, DrawSiteFact>();
  const calls = new Map<
    string,
    { count: number; functions: Set<string>; roles: Set<AiRole>; used: boolean }
  >();
  const events = new Map<
    string,
    { handlers: Set<string>; roles: Set<AiRole> }
  >();
  for (const span of spans) {
    const reached = reachedBy.get(span.name);
    if (reached === undefined) {
      continue;
    }
    const roles = sortedRoles(reached);
    const members = new Set<string>();
    for (const n of span.own) {
      const line = lineAt(lines, n);
      for (const site of drawSitesOn(line, n)) {
        drawSites.set(site, { function: span.name, roles });
      }
      for (const call of engineCallsOn(line)) {
        members.add(call.member);
        const entry = calls.get(call.member) ?? {
          count: 0,
          functions: new Set<string>(),
          roles: new Set<AiRole>(),
          used: false,
        };
        entry.count += 1;
        entry.functions.add(span.name);
        for (const role of roles) {
          entry.roles.add(role);
        }
        entry.used ||= call.resultUsed;
        calls.set(call.member, entry);
      }
    }
    for (const { event, handler } of handlerAssignments(
      bodyOf(span),
      span.name,
    )) {
      const entry = events.get(event) ?? {
        handlers: new Set<string>(),
        roles: new Set<AiRole>(),
      };
      entry.handlers.add(handler);
      for (const role of roles) {
        entry.roles.add(role);
      }
      events.set(event, entry);
    }
    functions.set(span.name, {
      kind: functionKind(span.name),
      place: span.place,
      first: span.first,
      last: span.last,
      roles,
      engineCalls: [...members].sort(),
    });
  }

  const allDrawSites = range(1, lines.length).flatMap((n) =>
    drawSitesOn(lineAt(lines, n), n),
  );
  return {
    functions,
    drawSites: new Map(
      [...drawSites].sort(([a], [b]) => siteOrder(a) - siteOrder(b)),
    ),
    allDrawSites,
    engineCalls: new Map(
      [...calls]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([member, e]) => [
          member,
          {
            count: e.count,
            functions: [...e.functions].sort(),
            roles: sortedRoles(e.roles),
            resultUsed: e.used,
          },
        ]),
    ),
    events: new Map(
      [...events]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([name, e]) => [
          name,
          {
            ooliteName: name,
            handlers: [...e.handlers].sort(),
            roles: sortedRoles(e.roles),
          },
        ]),
    ),
    totals,
  };
}

// --- the curated seeds: statuses, return types, producers -------------------

interface Cut {
  readonly reason: string;
  readonly owner: string;
  /** The FIDELITY row that records the cut (seeded since plan 23.1-15). */
  readonly fidelity?: string;
}

const MISSILES: Cut = {
  reason:
    "NPCs carry no missiles and fire no ECM (zero NPC missiles, FIDELITY E-194)",
  owner: "after v2.4 (FIDELITY E-194)",
};
const ESCAPE_PODS: Cut = {
  reason:
    "no escape pods in v2.4: the launch handler and its 10 s self-destruct timer (:5579-5591) never run",
  owner: "AI-10 (deferred)",
};
/** The police script's capsule scan (plan 25-10). */
const CAPSULE_SCAN: Cut = {
  reason:
    "no escape capsules in v2.4: the scan is always false, and no police hull of the base game can scoop, so Oolite's is false for them before its draw",
  owner: "AI-10 (deferred)",
  fidelity: "E-368",
};
const SUNSKIM: Cut = {
  reason:
    "no sun-skimming in v2.4: the sun-skim conditions answer false, so the scooping handlers and destinations are never installed",
  owner: "after v2.4 (no sun-skimming requirement)",
};
const WORMHOLE_SEARCH: Cut = {
  reason:
    "no wormhole entity is visible to third parties (the D-02 jump stand-in leaves no wormhole object)",
  owner: "after v2.4 (D-02 stand-in)",
};
const INTERSTELLAR: Cut = {
  reason:
    "no interstellar or nova space in v2.4: the condition is always false",
  owner: "after v2.4",
};
const CASCADE: Cut = {
  reason: "no cascade weapons (Q-mines) in v2.4",
  owner: "after v2.4",
};
const PURSUIT: Cut = {
  reason:
    "no witchspace pursuit: the world is replaced at the player's jump, so no NPC sees playerWillEnterWitchspace",
  owner: "after v2.4",
};
const NOVA: Cut = {
  reason: "no nova space in v2.4: the condition is always false",
  owner: "after v2.4",
  fidelity: "E-323",
};
/** The main station's salvager entry (plan 25-13, AI-14). */
const STATION_SALVAGER: Cut = {
  reason:
    "the main station launches no salvager: its scan for salvage and its launchScavenger entry are not ported, and an evaluation that would reach them runs the calm step instead (AI-14)",
  owner: "AI-14 (deferred)",
  fidelity: "E-374",
};
/** The main station's patrol entry (plan 25-13, D-02). */
const STATION_PATROL: Cut = {
  reason:
    "the main station does not replace a lost police patrol: the entry's alert step and its 60 s reconsideration are the calm step, its launchPatrol is not made (D-02)",
  owner: "Phase 26 (D-02, todo 2026-12-08-station-patrol-replacement)",
  fidelity: "E-375",
};
/** The main station's missile and cascade handlers (plan 25-13). */
const STATION_MISSILES: Cut = {
  reason:
    "no NPC carries a missile in v2.4, so no station hears shipAttackedWithMissile",
  owner: "after v2.4 (CBT-09)",
  fidelity: "E-373",
};
const STATION_CASCADE: Cut = {
  reason:
    "no cascade weapons (Q-mines) in v2.4, so no station hears cascadeWeaponDetected",
  owner: "after v2.4",
  fidelity: "E-373",
};

/** Recorded cuts (23-RESEARCH "Engine Port Inventory"), by function. */
const FUNCTION_CUTS: Readonly<Record<string, Cut>> = {
  behaviourStationLaunchSalvager: STATION_SALVAGER,
  conditionScannerContainsSalvage: STATION_SALVAGER,
  behaviourStationLaunchPatrol: STATION_PATROL,
  responseComponent_station_shipAttackedWithMissile: STATION_MISSILES,
  responseComponent_station_cascadeWeaponDetected: STATION_CASCADE,
  fireECM: MISSILES,
  responseComponent_standard_shipAttackedWithMissile: MISSILES,
  responseComponent_standard_shipFiredMissile: MISSILES,
  responseComponent_standard_shipLaunchedEscapePod: ESCAPE_PODS,
  conditionScannerContainsEscapePods: CAPSULE_SCAN,
  conditionSunskimPossible: SUNSKIM,
  conditionReadyToSunskim: SUNSKIM,
  behaviourSunskim: SUNSKIM,
  responsesAddScooping: SUNSKIM,
  responseComponent_scooping_shipAchievedDesiredRange: SUNSKIM,
  responseComponent_scooping_shipScoopedFuel: SUNSKIM,
  configurationSetDestinationToSunskimStart: SUNSKIM,
  configurationSetDestinationToSunskimEnd: SUNSKIM,
  conditionWormholeNearby: WORMHOLE_SEARCH,
  configurationSetDestinationToNearestWormhole: WORMHOLE_SEARCH,
  conditionInInterstellarSpace: INTERSTELLAR,
  conditionInNovaSpace: NOVA,
  conditionCascadeDetected: CASCADE,
  responseComponent_standard_cascadeWeaponDetected: CASCADE,
  responseComponent_standard_playerWillEnterWitchspace: PURSUIT,
  responseComponent_trackPlayer_playerWillEnterWitchspace: PURSUIT,
};

/** An `unreached` disposition's reason and owner. */
interface Unreached {
  readonly reason: string;
  readonly owner?: string;
}

/**
 * The main station's traffic entry (plan 25-13): the static walk lists it, but
 * no evaluation of the main station reaches it, because the patrol entry in
 * front of it has no working condition (`notcondition:
 * ai.conditionScannerContainsPatrol`, defined nowhere, `oolite-stationAI.js`)
 * and so always runs.
 */
const STATION_TRAFFIC: Unreached = {
  reason:
    "the patrol entry in front of the traffic entry has no working condition (conditionScannerContainsPatrol is defined nowhere), so it always runs and no evaluation of the main station reaches the traffic entry",
  owner: "plan 25-13",
};

/** Recorded `unreached` functions that a new manifest seeds, by function. */
const FUNCTION_UNREACHED: Readonly<Record<string, Unreached>> = {
  behaviourStationManageTraffic: STATION_TRAFFIC,
  configurationStationReduceAlertLevel: STATION_TRAFFIC,
};

/**
 * Functions ported although the committed manifest records them `unreached`
 * (or recorded them `deferred-25`, a status plan 25-13 removed): a committed
 * disposition is kept on a rerun, so a function
 * that becomes reachable (plan 23.1-15) or ported is listed here. The interceptor script sets its
 * generator at its start (`oolite-pirateInterceptorAI.js:49`, `:57`) and
 * `configurationSetWaypoint` reads it (`oolite-priorityai.js:4695`); both
 * are ported in `src/sim/ai/priority/waypoints.ts` (plan 23.1-11). The law
 * functions are plan 25-07's (`conditions-law.ts`, `behaviours-law.ts`,
 * `configurations-law.ts` and the shared modules there).
 */
const NOW_PORTED: ReadonlySet<string> = new Set([
  "getWaypointGenerator",
  "setWaypointGenerator",
  "behaviourCommenceAttackOnCurrentTarget",
  "behaviourFineCurrentTarget",
  "behaviourRespondToDistressCall",
  "conditionCoinFlip",
  "conditionGroupLeaderIsStation",
  "conditionHasReceivedDistressCall",
  "conditionHomeStationExists",
  "conditionHomeStationNearby",
  "conditionMothershipIsAttackingHostileTarget",
  "conditionScannerContainsFineableOffender",
  "conditionScannerContainsFugitive",
  "conditionScannerContainsHuntableOffender",
  "conditionScannerContainsSeriousOffender",
  "conditionScannerContainsSuspiciousShip",
  "configurationEscortGroupLeader",
  "configurationLightsOff",
  "configurationLightsOn",
  "configurationSetDestinationToHomeStation",
  "configurationSetDestinationToScannedTarget",
  "configurationSetHomeStationForDocking",
  "homeStation",
  "templateLeadHuntingMission",
  "waypointsWitchpointPatrol",
]);

/**
 * The patrol's report (plan 25-09): the station patrol's tree sets the flag, so
 * the call is reached, but no main station of the base game reads the report.
 */
const PATROL_REPORT: Cut = {
  reason:
    "patrolReportIn only writes the station's last_patrol_report_time (StationEntity.m:1778-1781), which only the engine's own patrol launch reads (:849-852), and that launch never runs for a station with a JS AI (:827), as every main station has",
  owner: "Phase 26 (D-02)",
  fidelity: "E-328",
};

/**
 * Functions and engine calls cut although the committed manifest recorded them
 * `unreached` (or `deferred-25`, before plan 25-13): their cuts replace the
 * committed labels on a rerun.
 */
const NOW_CUT: ReadonlySet<string> = new Set([
  "conditionScannerContainsEscapePods",
  "patrolReportIn",
]);

/** Recorded cuts, by engine call. */
const ENGINE_CALL_SEEDS: Readonly<Record<string, ManifestDisposition>> = {
  fireECM: { status: "cut", ...MISSILES },
  explode: { status: "cut", ...ESCAPE_PODS },
  patrolReportIn: { status: "cut", ...PATROL_REPORT },
};

/** The value a used engine call returns (`OOJSShip.m`). */
const ENGINE_RETURNS: Readonly<
  Record<string, (typeof ENGINE_RETURN_TYPES)[number]>
> = {
  checkCourseToDestination: "entity-or-null",
  checkScanner: "entities",
  damageAssessment: "number",
  exitSystem: "boolean",
  findNearestStation: "entity-or-null",
  getSafeCourseToDestination: "vector",
  hasEquipmentProviding: "boolean",
  offerToEscort: "boolean",
};

interface EventSeed {
  readonly producer: "none" | string[];
  readonly owner: string;
  readonly note?: string;
}

const PLAN = (n: string): string => `plan 23-${n} (Phase 23)`;

/**
 * D-18: each event's producer (`src/` files that post it, or `none`) and the
 * phase, plan or requirement that owns it, as seeded for a new entry. A rerun
 * keeps the committed labels, which `tests/guards/ai-reachability.test.ts`
 * holds to the `src/` files that post each event today (plan 23-25).
 */
const EVENT_SEEDS: Readonly<Record<string, EventSeed>> = {
  approachingPlanetSurface: { producer: "none", owner: PLAN("19") },
  cargoDumpedNearby: {
    producer: "none",
    owner: "Phase 24 (cargo pods and scooping)",
  },
  cascadeWeaponDetected: { producer: "none", owner: `cut: ${CASCADE.reason}` },
  commsMessageReceived: { producer: "none", owner: PLAN("15") },
  distressMessageReceived: { producer: "none", owner: PLAN("35") },
  escortAccepted: { producer: "none", owner: PLAN("35") },
  escortDock: {
    producer: ["src/sim/world/requests.ts"],
    owner: "quick task 261209-mow (owner decision 2026-12-09)",
    note: "Oolite posts escortDock to each escort when its mother is cleared to dock (dockEscorts, ShipEntity.m:12130); Wegolite's dockEscortsFor posts it at the mother's first on-axis docking answer",
  },
  helpRequestReceived: { producer: "none", owner: PLAN("35") },
  offenceCommittedNearby: {
    producer: ["src/sim/world/offence.ts"],
    owner: "Phase 25 (police and station AI)",
    note: "the police in range hear it inside the laser hit since plan 25-11 (Oolite's broadcastHitByLaserFrom, ShipEntity.m:12280-12305); the main station's share is plan 25-13 (D-18)",
  },
  playerWillEnterWitchspace: {
    producer: "none",
    owner: `cut: ${PURSUIT.reason}`,
  },
  shipAIFrustrated: {
    producer: ["src/sim/npc/track.ts"],
    owner: "Phase 14 (NPC steering)",
  },
  shipAcceptedEscort: { producer: "none", owner: PLAN("35") },
  shipAchievedDesiredRange: {
    producer: [
      "src/sim/npc/behaviours/fly-to-destination.ts",
      "src/sim/npc/behaviours/intercept.ts",
    ],
    owner: "Phase 14 (NPC steering)",
  },
  shipBeingAttacked: { producer: "none", owner: PLAN("21") },
  shipAttackedOther: { producer: "none", owner: PLAN("21") },
  shipAttackedWithMissile: {
    producer: "none",
    owner: `cut: ${MISSILES.reason}`,
  },
  shipAttackerDistracted: { producer: "none", owner: PLAN("06") },
  shipBeingAttackedUnsuccessfully: { producer: "none", owner: PLAN("21") },
  shipFiredMissile: { producer: "none", owner: `cut: ${MISSILES.reason}` },
  shipKilledOther: {
    producer: ["src/sim/world/kill.ts"],
    owner: "Phase 15 (kill credit; D-13 narrowing in plan 23-05)",
  },
  shipLaunchedEscapePod: {
    producer: "none",
    owner:
      "AI-10 (deferred): no escape pods in v2.4; the handler body is a recorded cut",
  },
  shipLaunchedFromStation: {
    producer: ["src/sim/world/departure.ts"],
    owner: PLAN("18"),
  },
  shipScoopedFuel: { producer: "none", owner: `cut: ${SUNSKIM.reason}` },
  shipScoopedOther: {
    producer: "none",
    owner: "Phase 24 (salvage and scooping); pirate reach only (Phase 23.1)",
  },
  shipTargetLost: {
    producer: ["src/sim/npc/target.ts", "src/sim/world/kill.ts"],
    owner: "plans 23-05 and 23-06 (Phase 23)",
  },
  shipWillEnterWormhole: { producer: "none", owner: PLAN("19") },
  shipWitchspaceBlocked: { producer: "none", owner: PLAN("19") },
  stationWithdrewDockingClearance: {
    producer: ["src/sim/world/station-launch.ts"],
    owner:
      "plan 25-14 (Phase 25): the station's launch decisions abort the dockings (abortAllDockings) of every ship holding docking instructions, the D-01 stand-in's approach queue",
  },
  wormholeSuggested: { producer: "none", owner: PLAN("19") },
};

/** D-18's outbound calls: engine calls that tell the world something. */
const OUTBOUND_SEEDS: Readonly<Record<string, EventSeed>> = {
  patrolReportIn: {
    producer: "none",
    owner: PATROL_REPORT.owner,
    note: "an outbound engine call, not an event: only the police AI's oolite_flag_patrolStation reaches it, and the call is cut (D-18, FIDELITY E-328)",
  },
};

/**
 * The status rule for an entry without a committed status: its recorded cut
 * or `unreached` (`seed`), else `port`. Every role is ported since plan 25-13,
 * so the rule never defers (Phase 23.1 closed the pirate reach the same way).
 */
function seedDisposition(
  seed: ManifestDisposition | undefined,
): ManifestDisposition {
  return seed ?? { status: "port" };
}

function cutOf(cut: Cut | undefined): ManifestDisposition | undefined {
  return cut === undefined ? undefined : { status: "cut", ...cut };
}

function unreachedOf(
  unreached: Unreached | undefined,
): ManifestDisposition | undefined {
  return unreached === undefined
    ? undefined
    : { status: "unreached", ...unreached };
}

/** The curated fields of a committed entry: its disposition. */
function dispositionOf(
  entry:
    | AiManifest["functions"][string]
    | AiManifest["drawSites"][string]
    | AiManifest["engineCalls"][string]
    | undefined,
): ManifestDisposition | undefined {
  if (entry === undefined) {
    return undefined;
  }
  switch (entry.status) {
    case "port":
      return { status: entry.status };
    case "cut":
      return {
        status: entry.status,
        reason: entry.reason,
        owner: entry.owner,
        ...(entry.fidelity === undefined ? {} : { fidelity: entry.fidelity }),
      };
    case "unreached":
      return {
        status: entry.status,
        reason: entry.reason,
        ...(entry.owner === undefined ? {} : { owner: entry.owner }),
      };
    default: {
      const exhaustive: never = entry;
      return exhaustive;
    }
  }
}

/** What a rerun keeps of a committed manifest; header and totals are the walk's. */
export type CommittedLabels = Pick<
  AiManifest,
  "functions" | "drawSites" | "engineCalls" | "events"
>;

/**
 * The manifest: the walk's facts, each entry's disposition from `previous`
 * (the committed manifest) or, for a new entry, from the status rule and the
 * seeds above; events keep their committed producer, owner and note.
 */
export function buildManifest(
  scripts: ReadonlyMap<string, PinnedScript>,
  facts: ReachFacts,
  previous: CommittedLabels | null,
): AiManifest {
  const keep = (
    section: "functions" | "drawSites" | "engineCalls",
    key: string,
  ): ManifestDisposition | undefined =>
    previous === null ? undefined : dispositionOf(previous[section][key]);

  const functions: AiManifest["functions"] = {};
  for (const [name, f] of facts.functions) {
    functions[name] = {
      kind: f.kind,
      place: f.place,
      lines: [f.first, f.last],
      roles: f.roles,
      engineCalls: f.engineCalls,
      ...(NOW_PORTED.has(name)
        ? { status: "port" as const }
        : ((NOW_CUT.has(name) ? undefined : keep("functions", name)) ??
          seedDisposition(
            cutOf(FUNCTION_CUTS[name]) ?? unreachedOf(FUNCTION_UNREACHED[name]),
          ))),
    };
  }
  const drawSites: AiManifest["drawSites"] = {};
  for (const [site, d] of facts.drawSites) {
    drawSites[site] = {
      function: d.function,
      roles: d.roles,
      ...(keep("drawSites", site) ??
        seedDisposition(
          functions[d.function]?.status === "cut"
            ? cutOf(FUNCTION_CUTS[d.function])
            : undefined,
        )),
    };
  }
  const engineCalls: AiManifest["engineCalls"] = {};
  for (const [member, c] of facts.engineCalls) {
    const returns = ENGINE_RETURNS[member];
    if (c.resultUsed && returns === undefined) {
      throw new Error(
        `engine call ${member}: a reached call site uses its result, but ENGINE_RETURNS has no type for it`,
      );
    }
    // A call made only from cut functions is cut with them.
    const callerCuts = c.functions.map((name) => FUNCTION_CUTS[name]);
    const inherited = callerCuts.every((cut) => cut !== undefined)
      ? cutOf(callerCuts[0])
      : undefined;
    engineCalls[member] = {
      count: c.count,
      functions: c.functions,
      roles: c.roles,
      resultUsed: c.resultUsed,
      ...(c.resultUsed && returns !== undefined ? { returns } : {}),
      ...((NOW_CUT.has(member) ? undefined : keep("engineCalls", member)) ??
        seedDisposition(ENGINE_CALL_SEEDS[member] ?? inherited)),
    };
  }
  const events: AiManifest["events"] = {};
  const curated = (
    name: string,
    seeds: Readonly<Record<string, EventSeed>>,
  ) => {
    const old = previous?.events[name];
    if (old !== undefined && !NOW_CUT.has(name)) {
      return {
        producer: old.producer,
        owner: old.owner,
        ...(old.note === undefined ? {} : { note: old.note }),
      };
    }
    const seed = seeds[name];
    if (seed === undefined) {
      throw new Error(
        `event ${name}: no committed producer and owner and no seed (D-18)`,
      );
    }
    return {
      producer: seed.producer,
      owner: seed.owner,
      ...(seed.note === undefined ? {} : { note: seed.note }),
    };
  };
  for (const [name, e] of facts.events) {
    events[name] = {
      direction: "inbound",
      wegoliteName: wegoliteEventName(name),
      handlers: e.handlers,
      roles: e.roles,
      ...curated(name, EVENT_SEEDS),
    } satisfies ManifestEvent;
  }
  for (const name of Object.keys(OUTBOUND_SEEDS)) {
    const call = facts.engineCalls.get(name);
    if (call !== undefined) {
      events[name] = {
        direction: "outbound",
        callers: call.functions,
        roles: call.roles,
        ...curated(name, OUTBOUND_SEEDS),
      } satisfies ManifestEvent;
    }
  }

  const union = facts.functions.size;
  return AiManifestSchema.parse({
    header: {
      pin: AI_ORACLE_PIN,
      scripts: AI_SCRIPT_FILES.map((file) => {
        const script = scripts.get(file);
        if (script === undefined) {
          throw new Error(`${file} was not read`);
        }
        return { file, sha256: script.sha256, lines: script.lines };
      }),
      method:
        "tools/ai-harness/ai-reach.ts: per role, the transitive closure over this.X references from the role file's ai.X references and the constructor with its members (:38-592), over-approximating (a reference in a dead branch or behind an unset flag counts); statuses, producers and owners are curated and kept across reruns",
    },
    totals: {
      functions: facts.totals,
      union,
      drawSites: {
        reachable: facts.drawSites.size,
        all: facts.allDrawSites.length,
      },
    },
    functions,
    drawSites,
    engineCalls,
    events,
  });
}

/** The manifest's file form: sorted keys, two-space indent, final newline. */
export function manifestText(manifest: AiManifest): string {
  const sorted: unknown = JSON.parse(stableJson(manifest));
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

/**
 * Read the labels of a committed manifest, or `null` when there is none. Its
 * header and totals are not read: they change with each added script or role,
 * and a rerun writes them anew.
 */
export function readManifest(path: string): CommittedLabels | null {
  if (!existsSync(path)) {
    return null;
  }
  const { functions, drawSites, engineCalls, events } = AiManifestSchema.shape;
  return z
    .object({ functions, drawSites, engineCalls, events })
    .parse(JSON.parse(readFileSync(path, "utf8")));
}

/** Walk the pinned tree at `oolitesrc` and build the manifest over `previous`. */
export function generateManifest(
  oolitesrc: string,
  previous: CommittedLabels | null,
): AiManifest {
  const scripts = readPinnedAiScripts(oolitesrc);
  return buildManifest(scripts, analyseReach(scripts), previous);
}

function main(args: readonly string[]): void {
  const oolitesrc = process.env.OOLITE_SRC ?? "";
  if (oolitesrc === "") {
    throw new Error("OOLITE_SRC must name a tree built from Oolite 7437f22");
  }
  const at = args.indexOf("--out");
  const out = at >= 0 ? args[at + 1] : undefined;
  if (out === undefined) {
    throw new Error("--out <manifest.json> is required");
  }
  const manifest = generateManifest(oolitesrc, readManifest(out));
  writeFileSync(out, manifestText(manifest));
  const t = manifest.totals;
  process.stdout.write(
    `${out}: ${AI_ROLES.map((r) => `${r} ${String(t.functions[r])}`).join(", ")}; union ${String(t.union)}; draw sites ${String(t.drawSites.reachable)} of ${String(t.drawSites.all)}\n`,
  );
}

const invoked = process.argv[1];
if (invoked !== undefined && import.meta.url === pathToFileURL(invoked).href) {
  try {
    main(process.argv.slice(2));
  } catch (error: unknown) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
