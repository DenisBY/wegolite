// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The response components against the oracle (Phase 23 plan 23-22): every
 * recorded `eval` of a ported `responseComponent_*` in the trader, escort,
 * group and core fixtures is replayed from its recorded entry state through
 * the priority module's own event entry (`makePriorityAi(PRIORITY_TABLES)`,
 * the handler set the oracle had applied, the engine effect, the response)
 * and compared with the oracle's record of it: the draws, the parameter
 * writes, the ship sets (target, destination, desired range and speed), the
 * control calls (perform, distress, help, comms, `noteDistraction`), the
 * defense targets, the threat reads and the wake. A self-addressed event the
 * oracle delivered inside a control call or a target clear is delivered to
 * the module at that call (round-2 R2-H3, D-21). Every expected value comes
 * from the fixtures, recorded by running Oolite's `oolite-priorityai.js` (pin
 * 7437f22); none comes from running the port.
 *
 * The pirate fixtures wait for the pirate trees (Phase 23.1): their tree
 * constants are not ported yet.
 *
 * Plan 25-09 replays the police, hunter and defence fixtures the same way and
 * compares the legal statuses a response wrote: the marked ship, the value and
 * the path (the reason of `setBounty`, or the `bounty` property).
 */

import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
import { makePriorityAi } from "../../../../src/sim/ai/priority/engine.js";
import { communicationPersonalities } from "../../../../src/sim/ai/priority/comms.js";
import { HANDLER_SETS } from "../../../../src/sim/ai/priority/handlers.js";
import type {
  PriorityResponse,
  ResponseArgument,
  ResponseTable,
} from "../../../../src/sim/ai/priority/handlers.js";
import {
  lastCommHeard,
  primaryAggressor,
  readEntry,
  readSlot,
  setCommsPersonality,
  setCommsRole,
  setLastCommHeard,
  setLastCommSent,
  writeEntry,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import { SCANNER_RANGE } from "../../../../src/sim/ai/priority/helpers.js";
import {
  assistedPolice,
  markOffender,
  OFFENCE_ATTACKED_INNOCENT,
  OFFENCE_ATTACKED_POLICE,
  OFFENCE_SEEN_BY_POLICE,
} from "../../../../src/sim/law/legal-status.js";
import type { Quat } from "../../../../src/sim/math.js";
import { vec } from "../../../../src/sim/math.js";
import type {
  AiComponent,
  AiContext,
  AiEvent,
  AiEventName,
  AiModule,
} from "../../../../src/sim/ai/types.js";
import { AI_EVENT_NAMES } from "../../../../src/sim/ai/types.js";
import type {
  ScriptOffence,
  ShipControl,
} from "../../../../src/sim/world/control.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { ShipView, WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture, AiValue } from "../../../oracles/ai/schema.js";
import {
  decodeRecorded,
  engineSideAt,
  loadFixtures,
  oolitePark,
  parametersOf,
  recordedControlCalls,
  recordedThreatReads,
  replayRecorded,
  replayedControlCalls,
  treeForEntry,
} from "./eval-replay.js";
import type {
  EvalEntry,
  IndexedEval,
  OoliteState,
  OoliteValue,
  RecordedReplay,
} from "./eval-replay.js";
import {
  fakeView,
  loadAiFixture,
  recordingControl,
  refId,
  startedComponent,
} from "./replay.js";
import type { ReplayCall } from "./replay.js";

const PREFIX = "responseComponent_";

/** The families whose trees are ported (the pirate trees wait for Phase 23.1). */
const FAMILIES = ["trader", "escort", "group", "core"] as const;

/** The families of the three flying law scripts (plan 25-04). */
const LAW_FAMILIES = ["police", "hunter", "defence"] as const;

/** The replay's ids for Oolite's wormholes (`{ ref: "wormhole:N" }`): outside every fixture id. */
const WORMHOLE_BASE = 0x7fffff00;

/** The ticks per second of the oracle's clock (`clock.adjustedSeconds = tick / 120`). */
const TICKS_PER_SECOND = 120;

/** The first tick strictly past the clock time `seconds` (Oolite's `AIScriptWakeTime`). */
function tickAfter(seconds: number): number {
  let tick = Math.max(0, Math.floor(seconds * TICKS_PER_SECOND));
  while (tick / TICKS_PER_SECOND <= seconds) tick += 1;
  while (tick > 0 && (tick - 1) / TICKS_PER_SECOND > seconds) tick -= 1;
  return tick;
}

/** A recorded `{ ref: "wormhole:N" }` as N, null for anything else. */
function wormholeIndex(value: AiValue | undefined): number | null {
  if (typeof value !== "object" || value === null || !("ref" in value)) {
    return null;
  }
  const match = /^wormhole:(\d+)$/.exec(value.ref);
  return match === null ? null : Number(match[1]);
}

/** Oolite's handler name as Wegolite's event name (`shipBeingAttacked` is `shipAttacked`). */
function eventNameOf(name: string): AiEventName {
  const mapped = name === "shipBeingAttacked" ? "shipAttacked" : name;
  const found = AI_EVENT_NAMES.find((n) => n === mapped);
  if (found === undefined) throw new Error(`no Wegolite event for ${name}`);
  return found;
}

type EventEntry = Extract<AiFixture["trace"][number], { type: "event" }>;

/** One recorded response eval with the event that ran it. */
interface ResponseEval {
  readonly fixture: AiFixture;
  readonly at: IndexedEval;
  /** The response id: the `fn` without its prefix. */
  readonly id: string;
  /** The recorded event (the trace entry right before the eval). */
  readonly recorded: EventEntry;
  /** The event as Wegolite posts it. */
  readonly event: AiEvent;
}

/**
 * The recorded event as Wegolite's `AiEvent`: the JS arguments mapped back to
 * the event fields (`RESPONSE_ARGUMENTS`): `commsMessageReceived(message,
 * sender)` carries the sender in `a`; a target loss carries the lost target
 * in `a` and `b` (`noteLostTarget`); a wormhole is the replay's wormhole id; a
 * plain number (`escortDock`'s delay) travels in `n`.
 */
function eventOf(entry: EventEntry): AiEvent {
  const name = eventNameOf(entry.name);
  const to = entry.to;
  const [first, second] = entry.args;
  if (name === "commsMessageReceived") {
    return { to, name, a: refId(second) };
  }
  if (name === "shipTargetLost") {
    const lost = refId(first);
    return lost === NO_ENTITY ? { to, name } : { to, name, a: lost, b: lost };
  }
  const hole = wormholeIndex(first);
  if (hole !== null) return { to, name, a: WORMHOLE_BASE + hole };
  if (typeof first === "number") return { to, name, n: first };
  const a = refId(first);
  const b = refId(second);
  return {
    to,
    name,
    ...(a === NO_ENTITY ? {} : { a }),
    ...(b === NO_ENTITY ? {} : { b }),
  };
}

/** Every recorded response eval of `fixture`, with its event. */
function responseEvals(fixture: AiFixture): ResponseEval[] {
  const found: ResponseEval[] = [];
  fixture.trace.forEach((entry, index) => {
    if (entry.type !== "eval" || entry.kind !== "response") return;
    const recorded = fixture.trace[index - 1];
    if (recorded?.type !== "event" || recorded.to !== entry.ship) {
      throw new Error(
        `${fixture.scenario.id} #${String(index)}: no event right before the response`,
      );
    }
    found.push({
      fixture,
      at: { index, entry },
      id: entry.fn.slice(PREFIX.length),
      recorded,
      event: eventOf(recorded),
    });
  });
  return found;
}

const ALL = loadFixtures(FAMILIES).flatMap((fixture) => responseEvals(fixture));

const LAW = loadFixtures(LAW_FAMILIES).flatMap((fixture) =>
  responseEvals(fixture),
);

// ---------------------------------------------------------------------------
// The state before the eval

/** `params.hs` as the oracle's last `handlers` entry of the ship before `index` left it. */
function handlerSetAt(
  fixture: AiFixture,
  index: number,
  ship: number,
): string | null {
  let names: string[] | null = null;
  for (const entry of fixture.trace.slice(0, index)) {
    if (entry.type === "handlers" && entry.ship === ship) names = entry.names;
  }
  if (names === null) return null;
  const wanted = names
    .filter(
      (n) => n !== "aiAwoken" && n !== "shipDied" && n !== "shipKilledOther",
    )
    .map((n) => (n === "shipBeingAttacked" ? "shipAttacked" : n))
    .sort();
  if (wanted.length === 0) return null;
  for (const [id, set] of Object.entries(HANDLER_SETS)) {
    const keys = Object.keys(set).sort();
    if (JSON.stringify(keys) === JSON.stringify(wanted)) return id;
  }
  throw new Error(`no handler set has the names ${wanted.join(",")}`);
}

/** The ship's wake tick before `index`: its last `AIScriptWakeTime` write, 0 after a wake. */
function wakeTickBefore(
  fixture: AiFixture,
  index: number,
  ship: number,
): number {
  let wake = 0;
  for (const entry of fixture.trace.slice(0, index)) {
    if (entry.type === "wake" && entry.ship === ship) wake = 0;
    if (
      entry.type === "set" &&
      entry.ship === ship &&
      entry.on === undefined &&
      entry.member === "AIScriptWakeTime" &&
      typeof entry.value === "number"
    ) {
      wake = entry.value === 0 ? 0 : tickAfter(entry.value);
    }
  }
  return wake;
}

/**
 * The ship's comms clock before `index`: the tick of its last sent message
 * (`comms` entries take the tick of the entry before them) and of its last
 * `commsMessageReceived` response (`noteCommsHeard`, `:5034`).
 */
function commsClockAt(
  fixture: AiFixture,
  index: number,
  ship: number,
): { sent: number; heard: number } {
  let tick = 0;
  let sent = 0;
  let heard = 0;
  for (const entry of fixture.trace.slice(0, index)) {
    if ("tick" in entry) tick = entry.tick;
    if (entry.type === "comms" && entry.ship === ship && entry.sent) {
      sent = tick;
    }
    if (
      entry.type === "eval" &&
      entry.ship === ship &&
      entry.fn === `${PREFIX}standard_commsMessageReceived`
    ) {
      heard = tick;
    }
  }
  return { sent, heard };
}

/**
 * The comms role the tree's role script sets (`oolite-traderAI.js:39-60`,
 * `oolite-escortAI.js:34`, `oolite-policeAI.js:63`,
 * `oolite-bountyHunterAI.js:40`, `oolite-defenseShipAI.js:34`).
 */
function commsRoleOf(tree: string): string {
  if (tree === "escort" || tree === "hunter") return tree;
  if (tree === "defense-ship") return "defenseShip";
  if (tree.startsWith("police")) return "police";
  if (
    (tree === "trader-smuggler" || tree === "trader-courier") &&
    communicationPersonalities(tree).length > 0
  ) {
    return tree;
  }
  return "trader";
}

/** Restore what the entry state does not hold: the handler set, the wake, the comms clock, the witchspace slots. */
function arrangeFor(r: ResponseEval): (ai: AiComponent) => void {
  const { fixture, at } = r;
  const ship = at.entry.ship;
  return (ai) => {
    writeSlot(ai.params, "hs", handlerSetAt(fixture, at.index, ship));
    ai.wakeTick = wakeTickBefore(fixture, at.index, ship);
    const role = commsRoleOf(treeForEntry(at.entry));
    setCommsRole(ai, role);
    const personality = communicationPersonalities(role)[0];
    if (personality !== undefined) setCommsPersonality(ai, personality);
    const clock = commsClockAt(fixture, at.index, ship);
    setLastCommSent(ai, clock.sent);
    setLastCommHeard(ai, clock.heard);
    const ws = [...(readSlot(ai.params, "ws") ?? [-1, -1, 0])];
    const entry = at.entry.entry.parameters["oolite_witchspaceEntry"];
    if (typeof entry === "number") ws[0] = Math.round(entry * 120);
    if ((ws[2] ?? 0) > 0) ws[2] = WORMHOLE_BASE + (ws[2] ?? 0);
    writeSlot(ai.params, "ws", ws);
    const { oolite_waypoint: waypoint, oolite_waypointRange: range } =
      recordedWaypoint(at.entry);
    writeSlot(
      ai.params,
      "wpcur",
      Array.isArray(waypoint) && typeof range === "number"
        ? [...waypoint.map((v) => Number(v)), range]
        : null,
    );
  };
}

/** The patrol point and its range at the entry of the eval; null when unset. */
function recordedWaypoint(
  entry: EvalEntry,
): Record<"oolite_waypoint" | "oolite_waypointRange", OoliteValue> {
  const decoded = (value: AiValue | undefined): OoliteValue =>
    value === undefined ? null : decodeRecorded(value);
  return {
    oolite_waypoint: decoded(entry.entry.parameters["oolite_waypoint"]),
    oolite_waypointRange: decoded(
      entry.entry.parameters["oolite_waypointRange"],
    ),
  };
}

// ---------------------------------------------------------------------------
// The replay

/** The view and control overlays of one replay: the actor's own target writes, the wormholes. */
interface Overlay {
  readonly wrapView: (view: WorldView) => WorldView;
  readonly wrapControl: (ctl: ShipControl) => ShipControl;
  /** The control calls in the order they returned (a target set when it is made). */
  readonly log: string[];
}

/**
 * The view the replayed response reads: the actor's target as its own
 * `setTarget` calls left it (a clear also ends its hostile target), and each
 * wormhole of the event at the position of the ship that opened it (the
 * event's sender), where Oolite's wormhole opens (`WormholeEntity.m`).
 */
function overlayFor(r: ResponseEval): Overlay {
  const self = r.at.entry.ship;
  const targets = new Map<EntityId, EntityId>();
  const log: string[] = [];
  const hole = r.event.a ?? NO_ENTITY;
  const opener = r.recorded.from === "engine" ? NO_ENTITY : r.recorded.from;
  const wrapView = (view: WorldView): WorldView => ({
    ...view,
    ship: (id) => {
      const ship = view.ship(id);
      const target = targets.get(id);
      return ship === undefined || target === undefined
        ? ship
        : { ...ship, targetId: target };
    },
    hasHostileTarget: (id) =>
      targets.get(id) === NO_ENTITY ? false : view.hasHostileTarget(id),
    wormhole: (id) => {
      if (id >= WORMHOLE_BASE && id === hole) {
        const at = view.body(opener);
        return at === undefined
          ? undefined
          : { id, position: at.position, expiryTime: 0, destination: 0 };
      }
      return view.wormhole(id);
    },
  });
  const wrapControl = (ctl: ShipControl): ShipControl =>
    new Proxy(ctl, {
      get(target, member) {
        if (typeof member !== "string") return undefined;
        return (...args: unknown[]) => {
          if (member === "setTarget") {
            log.push(`setTarget ${String(args[1])}`);
            if (args[0] === self && typeof args[1] === "number") {
              targets.set(self, args[1]);
            }
          }
          const result: unknown = Reflect.apply(
            Reflect.get(target, member) as (...a: unknown[]) => unknown,
            target,
            args,
          );
          if (member !== "setTarget") log.push(member);
          return result;
        };
      },
    });
  return { wrapView, wrapControl, log };
}

/** A module over `PRIORITY_TABLES` whose responses also log their runs into `log`. */
function loggingModule(log: string[]): AiModule {
  const responses: Record<string, PriorityResponse> = {};
  for (const [id, fn] of Object.entries(PRIORITY_TABLES.responses)) {
    if (fn === undefined) continue;
    responses[id] = (ctx, args) => {
      log.push(`response ${id}`);
      fn(ctx, args);
    };
  }
  return makePriorityAi({
    ...PRIORITY_TABLES,
    responses: responses satisfies ResponseTable,
  });
}

/** What one response replay saw. */
interface ResponseRun {
  readonly run: RecordedReplay<void>;
  readonly log: readonly string[];
  readonly defenseBefore: readonly number[];
}

/** What a test changes of the recorded entry: the view the response reads, the component. */
interface Changes {
  readonly view?: (view: WorldView) => WorldView;
  readonly ai?: (ai: AiComponent) => void;
}

/** Replay `r` through the module's event entry, on the recorded handler set. */
function replayResponse(r: ResponseEval, changes: Changes = {}): ResponseRun {
  const overlay = overlayFor(r);
  const module = loggingModule(overlay.log);
  let defenseBefore: readonly number[] = [];
  const arrange = arrangeFor(r);
  const run = replayRecorded(
    r.fixture,
    r.at,
    (ctx) => {
      module.onEvent?.(ctx, r.event);
    },
    {
      skip: ["oolite_witchspaceWormhole"],
      module,
      targetSets: true,
      wrapView: (view) =>
        overlay.wrapView(
          changes.view === undefined ? view : changes.view(view),
        ),
      wrapControl: overlay.wrapControl,
      arrange: (ai) => {
        const wormhole =
          r.at.entry.entry.parameters["oolite_witchspaceWormhole"];
        const index = wormholeIndex(wormhole);
        if (index !== null) {
          const ws = [...(readSlot(ai.params, "ws") ?? [-1, -1, 0])];
          ws[2] = index;
          writeSlot(ai.params, "ws", ws);
        }
        arrange(ai);
        changes.ai?.(ai);
        defenseBefore = [...(readSlot(ai.params, "def") ?? [])];
      },
    },
  );
  return { run, log: overlay.log, defenseBefore };
}

// ---------------------------------------------------------------------------
// The comparison

/** The decoded state with the witchspace entry (set or not), the held wormhole's index and the patrol point. */
function park(ai: AiComponent): OoliteState {
  const waypoint = readSlot(ai.params, "wpcur");
  const ws = readSlot(ai.params, "ws") ?? [-1, -1, 0];
  const hole = ws[2] ?? 0;
  return {
    ...oolitePark(ai),
    oolite_witchspaceEntry: (ws[0] ?? -1) === -1 ? null : 1,
    oolite_witchspaceWormhole:
      hole === 0 ? null : hole >= WORMHOLE_BASE ? hole - WORMHOLE_BASE : hole,
    oolite_waypoint: waypoint === null ? null : waypoint.slice(0, 3),
    oolite_waypointRange: waypoint === null ? null : (waypoint[3] ?? null),
  };
}

/** `before` with the actor's own recorded parameter writes applied in order. */
function expectedParameters(
  before: OoliteState,
  entry: EvalEntry,
): { readonly state: OoliteState; readonly undecoded: string[] } {
  const next: Record<string, OoliteValue> = { ...before };
  const undecoded: string[] = [];
  for (const write of entry.params) {
    if (write.ship !== entry.ship) continue;
    if (!Object.hasOwn(next, write.key)) {
      undecoded.push(write.key);
      continue;
    }
    if (write.key === "oolite_witchspaceWormhole") {
      next[write.key] = wormholeIndex(write.value);
    } else if (write.key === "oolite_witchspaceEntry") {
      next[write.key] = write.value === null ? null : 1;
    } else {
      next[write.key] = decodeRecorded(write.value);
    }
  }
  return { state: parametersOf(next), undecoded };
}

/** The ship-set members, as the control names them. */
const SET_MEMBERS: Readonly<Record<string, string>> = {
  target: "setTarget",
  destination: "setDestination",
  desiredRange: "setDesiredRange",
  desiredSpeed: "setDesiredSpeed",
};

/** The actor's recorded ship sets of the eval, in order (the wake excluded). */
function recordedSets(entry: EvalEntry): string[] {
  return entry.sets
    .filter((s) => s.ship === entry.ship && s.member !== "AIScriptWakeTime")
    .map((s) => {
      const member = SET_MEMBERS[s.member] ?? `set ${s.member}`;
      const value =
        s.member === "target"
          ? String(refId(s.value))
          : JSON.stringify(decodeRecorded(s.value));
      return `${member} ${value}`;
    });
}

/** The replay's ship sets of the actor in the same notation. */
function replayedSets(calls: readonly ReplayCall[], self: number): string[] {
  return calls.flatMap((c) => {
    if (c.args[0] !== self) return [];
    const value = c.args[1];
    switch (c.member) {
      case "setTarget":
        return [`setTarget ${String(value)}`];
      case "setDestination": {
        const v = value as { x: number; y: number; z: number };
        return [`setDestination ${JSON.stringify([v.x, v.y, v.z])}`];
      }
      case "setDesiredRange":
      case "setDesiredSpeed":
        return [`${c.member} ${JSON.stringify(value)}`];
      default:
        return [];
    }
  });
}

/** Oolite's `perform*` methods as the behaviours `ShipControl.perform` enters (`src/sim/npc/enter.ts`). */
const PERFORMS: Readonly<Record<string, string>> = {
  performAttack: "ATTACK_TARGET",
  performFlee: "FLEE_TARGET",
  performFlyToRangeFromDestination: "FLY_RANGE_FROM_DESTINATION",
  performFaceDestination: "FACE_DESTINATION",
  performIdle: "IDLE",
};

/** The engine calls the defense-target and threat comparisons cover. */
const STATE_CALLS = new Set([
  "addDefenseTarget",
  "removeDefenseTarget",
  "clearDefenseTargets",
  "threatAssessment",
]);

/**
 * The engine calls that Wegolite does not make, with their FIDELITY row:
 * no main station reads the patrol's report.
 */
const CUT_CALLS: Readonly<Record<string, string>> = { patrolReportIn: "E-328" };

/** The control calls the actor's response made, as the oracle recorded them. */
function recordedCalls(r: ResponseEval): string[] {
  const { entry } = r.at;
  const own = entry.calls.flatMap((c) => {
    if (c.ship !== entry.ship || STATE_CALLS.has(c.member)) return [];
    if (c.member === "commsMessage") return [];
    if (Object.hasOwn(CUT_CALLS, c.member)) return [];
    const perform = PERFORMS[c.member];
    return [perform === undefined ? c.member : `perform ${perform}`];
  });
  return [...own, ...distractionsOf(r)];
}

/** The offences of the control, with the way the script writes them. */
const OFFENCES: Readonly<
  Record<ScriptOffence, { readonly by: string; readonly offence: number }>
> = {
  seenByPolice: { by: "seen by police", offence: OFFENCE_SEEN_BY_POLICE }, // :5169
  attackedPolice: { by: "attacked police", offence: OFFENCE_ATTACKED_POLICE }, // :5367
  attackedInnocent: {
    by: "the bounty property", // :5052
    offence: OFFENCE_ATTACKED_INNOCENT,
  },
};

/** A recorded string argument; a value that is no string is shown as JSON. */
function textOf(value: AiValue | undefined): string {
  return typeof value === "string" ? value : JSON.stringify(value ?? null);
}

/** The legal statuses the recorded response wrote, on any ship, rounded as the engine stores them (plan 25-02). */
function recordedMarks(entry: EvalEntry): string[] {
  const called = entry.calls.flatMap((c) =>
    c.member === "setBounty"
      ? [
          `${String(c.ship)} ${textOf(c.args[1])}: ${String(Math.round(Number(c.args[0])))}`,
        ]
      : [],
  );
  const written = entry.sets.flatMap((s) =>
    s.member === "bounty"
      ? [`${String(s.ship)} the bounty property: ${String(Number(s.value))}`]
      : [],
  );
  return [...called, ...written];
}

/** The legal statuses the replay's control calls write, in the same notation. */
function replayedMarks(
  r: ResponseEval,
  calls: readonly ReplayCall[],
): string[] {
  const sides = engineSideAt(r.fixture, r.at.index, r.at.entry.tick);
  return calls.flatMap((c) => {
    const target = Number(c.args[1]);
    const before = sides.get(target)?.bounty ?? 0;
    if (c.member === "reduceOffence") {
      return [
        `${String(target)} assisting police: ${String(assistedPolice(before))}`,
      ];
    }
    if (c.member !== "markOffender") return [];
    const { by, offence } = OFFENCES[c.args[2] as ScriptOffence];
    return [
      `${String(target)} ${by}: ${String(markOffender(before, offence))}`,
    ];
  });
}

/**
 * The end of the eval's span: the first entry after it at a later tick, a
 * wake, an injection or the next eval of the actor.
 */
function spanEnd(r: ResponseEval): number {
  const ship = r.at.entry.ship;
  for (let i = r.at.index + 1; i < r.fixture.trace.length; i += 1) {
    const entry = r.fixture.trace[i];
    if (entry === undefined) break;
    if ("tick" in entry && entry.tick > r.at.entry.tick) return i;
    if (entry.type === "wake" || entry.type === "inject") return i;
    if (entry.type === "eval" && entry.ship === ship) return i;
  }
  return r.fixture.trace.length;
}

/**
 * The `noteDistraction` calls of the eval: Oolite runs the old target's
 * `shipAttackerDistracted` inside the call (`:1062-1074`), recorded as an
 * event from the actor to that target, between the eval and the next eval or
 * wake of the actor.
 */
function distractionsOf(r: ResponseEval): string[] {
  const ship = r.at.entry.ship;
  const found: string[] = [];
  for (const entry of r.fixture.trace.slice(r.at.index + 1, spanEnd(r))) {
    if (
      entry.type === "event" &&
      entry.name === "shipAttackerDistracted" &&
      entry.from === ship &&
      entry.to !== ship
    ) {
      found.push(`noteDistraction ${String(refId(entry.args[0]))}`);
    }
  }
  return found;
}

/** The replay's control calls of the actor in the same notation. */
function replayedCalls(calls: readonly ReplayCall[], self: number): string[] {
  const own = calls.flatMap((c) => {
    if (c.args[0] !== self) return [];
    switch (c.member) {
      case "perform":
        return [`perform ${String(c.args[1])}`];
      case "broadcastDistressMessage":
      case "requestHelpFromGroup":
        return [c.member];
      default:
        return [];
    }
  });
  const distractions = calls
    .filter((c) => c.member === "noteDistraction" && c.args[0] === self)
    .map((c) => `noteDistraction ${String(c.args[1])}`);
  return [...own, ...distractions];
}

/**
 * `before` with the actor's recorded defense-target writes applied in order. A
 * recorded target clear comes before them, and the engine takes the lost target
 * out of the defense targets there (`noteLostTarget`, `ShipEntity.m:8774-8781`).
 */
function expectedDefense(
  before: readonly number[],
  { fixture, at: { entry, index } }: ResponseEval,
): number[] {
  const clears = entry.sets.some(
    (s) => s.ship === entry.ship && s.member === "target" && s.value === null,
  );
  const lost = clears
    ? engineSideAt(fixture, index, entry.tick).get(entry.ship)?.target
    : undefined;
  let def = before.filter((id) => id !== lost);
  for (const call of entry.calls) {
    if (call.ship !== entry.ship) continue;
    const id = refId(call.args[0]);
    if (call.member === "addDefenseTarget" && !def.includes(id) && id !== 0) {
      def.push(id);
    } else if (call.member === "removeDefenseTarget") {
      def = def.filter((d) => d !== id);
    } else if (call.member === "clearDefenseTargets") {
      def = [];
    }
  }
  return def;
}

/** The wake the eval left: its last own `AIScriptWakeTime` write, else the wake before it. */
function expectedWake(r: ResponseEval): number {
  const writes = r.at.entry.sets.filter(
    (s) => s.ship === r.at.entry.ship && s.member === "AIScriptWakeTime",
  );
  const last = writes.at(-1)?.value;
  return typeof last === "number"
    ? tickAfter(last)
    : wakeTickBefore(r.fixture, r.at.index, r.at.entry.ship);
}

/** What differs between one replayed response and the oracle's record, one line per difference. */
function differences(r: ResponseEval): string[] {
  const { entry } = r.at;
  const self = entry.ship;
  const where = `${r.fixture.scenario.id} #${String(r.at.index)} ${r.id} ship ${String(self)} tick ${String(entry.tick)}`;
  const { run, defenseBefore } = replayResponse(r);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  const setId = handlerSetAt(r.fixture, r.at.index, self);
  const set = setId === null ? undefined : PRIORITY_TABLES.handlerSets[setId];
  compare("handler", set?.[r.event.name] ?? null, r.id);
  compare("draws", run.draws, entry.draws);
  const expected = expectedParameters(park(run.ai), entry);
  compare("undecoded parameters", expected.undecoded, []);
  compare(
    "parameters",
    parametersOf(park(run.ai)),
    expectedParameters({ ...run.before, ...beforeExtras(r) }, entry).state,
  );
  compare("sets", replayedSets(run.calls, self), recordedSets(entry));
  compare("calls", replayedCalls(run.calls, self), recordedCalls(r));
  compare("marks", replayedMarks(r, run.calls), recordedMarks(entry));
  compare(
    "comms",
    replayedControlCalls(run.calls).filter((c) => c.startsWith("comms")),
    recordedControlCalls({
      ...entry,
      calls: entry.calls.filter((c) => c.ship === self),
    }).filter((c) => c.startsWith("comms")),
  );
  compare(
    "defense targets",
    [...(readSlot(run.ai.params, "def") ?? [])],
    expectedDefense(defenseBefore, r),
  );
  compare("threat reads", run.threatReads, recordedThreatReads(entry));
  compare("wake", run.ai.wakeTick, expectedWake(r));
  compare("registered", Object.hasOwn(PRIORITY_TABLES.responses, r.id), true);
  compare(
    "handler set after",
    readSlot(run.ai.params, "hs"),
    handlerSetAt(r.fixture, spanEnd(r), self),
  );
  compare(
    "last comms heard",
    lastCommHeard(run.ai),
    r.id === "standard_commsMessageReceived"
      ? entry.tick
      : commsClockAt(r.fixture, r.at.index, self).heard,
  );
  return out;
}

/** The witchspace parameters and the patrol point of the entry state as `park` decodes them. */
function beforeExtras(r: ResponseEval): OoliteState {
  const parameters = r.at.entry.entry.parameters;
  const entry = parameters["oolite_witchspaceEntry"];
  return {
    oolite_witchspaceEntry: typeof entry === "number" ? 1 : null,
    oolite_witchspaceWormhole: wormholeIndex(
      parameters["oolite_witchspaceWormhole"],
    ),
    ...recordedWaypoint(r.at.entry),
  };
}

/** The recorded response evals of `id` (every family, or one fixture). */
function evalsOfResponse(id: string, fixtureId?: string): ResponseEval[] {
  return ALL.filter(
    (r) =>
      r.id === id &&
      (fixtureId === undefined || r.fixture.scenario.id === fixtureId),
  );
}

// ---------------------------------------------------------------------------
// Task 1: a trader under attack (tracer)

describe("the attack responses against the oracle (Task 1)", () => {
  it.each([
    ["standard_shipBeingAttacked", 5],
    ["standard_shipAttackerDistracted", 1],
    // 29: plan 23.1-02's escort/defensive-entry adds three (its escorts'
    // requestHelpFromGroup, as in escort/mother-attacked).
    ["standard_helpRequestReceived", 29],
    ["standard_shipTargetLost", 13],
  ])("should reproduce every recorded eval of %s", (id, count) => {
    // Arrange
    const evals = evalsOfResponse(id);

    // Act
    const found = evals.flatMap((r) => differences(r));

    // Assert
    expect(found).toEqual([]);
    expect(evals).toHaveLength(count);
  });

  it("should cover the six fixtures of the tracer", () => {
    // Arrange
    const fixtures = [
      "trader/losing-flees",
      "trader/attacked-while-docking",
      "group/help-same-tick-low-first",
      "group/help-self",
      "group/help-member-self",
      "group/attacker-distracted",
    ];

    // Act
    const covered = fixtures.map(
      (id) =>
        ALL.filter(
          (r) =>
            r.fixture.scenario.id === id &&
            Object.hasOwn(PRIORITY_TABLES.responses, r.id),
        ).length,
    );

    // Assert
    expect(covered.every((n) => n > 0)).toBe(true);
  });
});

describe("the target clear of a docking trader under attack (trader/attacked-while-docking, round-2 R2-H3)", () => {
  const fixture = loadAiFixture("trader/attacked-while-docking");
  const [attacked] = responseEvalsOf(fixture, "standard_shipBeingAttacked");

  it("should clear the station target through setTarget and run its own shipTargetLost at the call, before the distress call", () => {
    // Arrange
    if (attacked === undefined) throw new Error("no shipBeingAttacked eval");

    // Act
    const { log } = replayResponse(attacked);

    // Assert: the oracle's order (#53 the clear, #55 the nested response,
    // #58 the distress call, #61-62 the defense target and the help call).
    expect(log).toEqual([
      "response standard_shipBeingAttacked",
      "setTarget 0",
      "response standard_shipTargetLost",
      "scheduleWake",
      "broadcastDistressMessage",
      "requestHelpFromGroup",
      "scheduleWake",
    ]);
  });

  it("should leave the wake the nested reconsiderNow asked for (1.7667 s, tick 213)", () => {
    // Arrange
    if (attacked === undefined) throw new Error("no shipBeingAttacked eval");

    // Act
    const { run } = replayResponse(attacked);

    // Assert
    expect(run.ai.wakeTick).toBe(213);
    expect(run.ai.wakeTick).toBe(expectedWake(attacked));
  });
});

describe("the distraction of the old target (group/attacker-distracted, D-22)", () => {
  const fixture = loadAiFixture("group/attacker-distracted");

  it("should tell the fleeing target before switching to the new attacker", () => {
    // Arrange
    const [attacked] = responseEvalsOf(fixture, "standard_shipBeingAttacked");
    if (attacked === undefined) throw new Error("no shipBeingAttacked eval");

    // Act
    const { run } = replayResponse(attacked);

    // Assert: noteDistraction(3) precedes setTarget(3) (:5450-5451).
    const order = run.calls
      .filter((c) => c.member === "noteDistraction" || c.member === "setTarget")
      .map((c) => `${c.member} ${String(c.args[1])}`);
    expect(order).toEqual(["noteDistraction 3", "setTarget 3"]);
  });

  it("should thank the new attacker once and remember it as the last assist", () => {
    // Arrange
    const [distracted] = responseEvalsOf(
      fixture,
      "standard_shipAttackerDistracted",
    );
    if (distracted === undefined) throw new Error("no distraction eval");

    // Act
    const { run } = replayResponse(distracted);

    // Assert
    expect(run.after["oolite_lastAssist"]).toBe(3);
    expect(run.ai.wakeTick).toBe(tickAfter(2.2666666666666666));
  });
});

describe("standard_shipAttackedOther (:5244-5247, no recorded eval)", () => {
  it("should only try oolite_hitTarget, which no comms setting names, so nothing is sent and no state changes", () => {
    // Arrange: no fixture records the event (plan 23-07), and
    // `$commsSettings` (`:6674-6719`, `COMMS_SETTINGS`) holds no
    // `oolite_hitTarget` template for any role, in Oolite as here.
    const fixture = loadAiFixture("trader/losing-flees");
    const [any] = responseEvalsOf(fixture, "standard_shipBeingAttacked");
    if (any === undefined) throw new Error("no eval");
    const response = PRIORITY_TABLES.responses.standard_shipAttackedOther;

    // Act
    const run = replayRecorded(fixture, any.at, (ctx) => {
      response?.(ctx, [2]);
    });

    // Assert
    expect(response).toBeDefined();
    expect(run.calls).toEqual([]);
    expect(run.after).toEqual(run.before);
    expect(run.ai.wakeTick).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Task 2: the remaining trader and escort responses

describe("the remaining recorded responses against the oracle (Task 2)", () => {
  it.each([
    ["standard_commsMessageReceived", 2],
    ["standard_distressMessageReceived", 2],
    ["standard_escortAccepted", 1],
    ["standard_shipAcceptedEscort", 1],
    ["standard_shipWillEnterWormhole", 6],
    ["standard_shipWitchspaceBlocked", 1],
    ["standard_wormholeSuggested", 8],
    ["escort_escortDock", 2],
  ])("should reproduce every recorded eval of %s", (id, count) => {
    // Arrange
    const evals = evalsOfResponse(id);

    // Act
    const found = evals.flatMap((r) => differences(r));

    // Assert
    expect(found).toEqual([]);
    expect(evals).toHaveLength(count);
  });

  it("should register every response a recorded eval runs", () => {
    // Act
    const missing = [...new Set(ALL.map((r) => r.id))].filter(
      (id) => !Object.hasOwn(PRIORITY_TABLES.responses, id),
    );

    // Assert
    expect(missing).toEqual([]);
  });
});

describe("the wormhole a leader suggests (escort/wormhole-suggested, :5645-5659)", () => {
  it("should fly to the hole, hold it, clear its target with its own target-less shipTargetLost, and drop its defense targets", () => {
    // Arrange
    const fixture = loadAiFixture("escort/wormhole-suggested");
    const [suggested] = responseEvalsOf(fixture, "standard_wormholeSuggested");
    if (suggested === undefined) throw new Error("no wormholeSuggested eval");

    // Act
    const { run, log } = replayResponse(suggested);

    // Assert: the hole opened at the mother (0, 0, -25400); the escort's top
    // speed is 370.
    expect(replayedSets(run.calls, 2)).toEqual([
      "setDestination [0,0,-25400]",
      "setDesiredRange 0",
      "setDesiredSpeed 370",
      "setTarget 0",
    ]);
    expect(log).toContain("response standard_shipTargetLost");
    expect(park(run.ai)["oolite_witchspaceWormhole"]).toBe(1);
    expect(readSlot(run.ai.params, "def")).toBeNull();
  });
});

describe("the escort's help response (escort_helpRequestReceived, :6087-6140)", () => {
  it("should turn on the enemy and reconsider when its leader asks and it has no target", () => {
    // Arrange: escort #2 of mother #1, attacked by #4 (escort/mother-attacked).
    const point = pointContext("escort/mother-attacked", 31, 2, "escort");

    // Act
    respond(point, "escort_helpRequestReceived", [1, 4]);

    // Assert
    expect(setsOf(point)).toEqual(["setTarget 4"]);
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
    expect(readSlot(point.ai.params, "def")).toEqual([4]);
  });

  it("should attack a group member's enemy when it has no hostile target", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 2, "escort");

    // Act
    respond(point, "escort_helpRequestReceived", [3, 4]);

    // Assert
    expect(setsOf(point)).toEqual(["setTarget 4"]);
    expect(callsOf(point)).toEqual(["perform ATTACK_TARGET"]);
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });

  it("should ignore an enemy allied with it", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 2, "escort");

    // Act
    respond(point, "escort_helpRequestReceived", [1, 3]);

    // Assert
    expect(point.calls).toEqual([]);
    expect(readSlot(point.ai.params, "def")).toBeNull();
  });
});

describe("the docking responses (:6048-6078)", () => {
  it("should forget the docking station and reconsider when the station withdraws clearance", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 1, "trader");
    writeEntry(point.ai, "dockingStation", 100);

    // Act
    respond(point, "docking_stationWithdrewDockingClearance", []);

    // Assert
    expect(readEntry(point.ai, "dockingStation")).toBe(0);
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });

  it("should forget the docking station and reconsider when frustrated", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 1, "trader");
    writeEntry(point.ai, "dockingStation", 100);

    // Act
    respond(point, "docking_shipAIFrustrated", []);

    // Assert: no `oolite_abortDocking` template exists, so nothing is sent.
    expect(readEntry(point.ai, "dockingStation")).toBe(0);
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
    expect(callsOf(point)).toEqual([]);
  });

  it("should reconsider when it reaches the range of the stand-in's instruction", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 1, "trader");

    // Act
    respond(point, "docking_shipAchievedDesiredRange", []);

    // Assert
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });
});

describe("the scooping responses (:6166-6178)", () => {
  it("should reconsider when it reaches the range of its course across the sun", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 1, "trader");

    // Act
    respond(point, "scooping_shipAchievedDesiredRange", []);

    // Assert
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });

  it("should reconsider when a scooped tenth fills the tank to 7 LY", () => {
    // Arrange: the handler reads the tank after the tenth is written.
    const point = withFuel(
      pointContext("escort/mother-attacked", 31, 1, "trader"),
      70,
    );

    // Act
    respond(point, "scooping_shipScoopedFuel", []);

    // Assert
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });

  it("should change nothing for a scooped tenth that leaves the tank short of 7 LY", () => {
    // Arrange
    const point = withFuel(
      pointContext("escort/mother-attacked", 31, 1, "trader"),
      69,
    );
    const before = JSON.stringify(point.ai);

    // Act
    respond(point, "scooping_shipScoopedFuel", []);

    // Assert
    expect(JSON.stringify(point.ai)).toBe(before);
    expect(point.calls).toEqual([]);
  });
});

describe("the standard responses no fixture records", () => {
  it("should clear the launch station at cruise speed (shipLaunchedFromStation, :5592-5599)", () => {
    // Arrange: escort #2, top speed 370, of a group with a 350 m/s mother.
    const point = pointContext("escort/mother-attacked", 31, 2, "escort");

    // Act
    respond(point, "standard_shipLaunchedFromStation", [100]);

    // Assert: 0.8 x 370 = 296, below the mother's 350.
    expect(setsOf(point)).toEqual([
      "setDestination [0,0,0]",
      "setDesiredSpeed 296",
      "setDesiredRange 15000",
    ]);
    expect(callsOf(point)).toEqual(["perform FLY_RANGE_FROM_DESTINATION"]);
  });

  it("should take the attacker as defense target and attack it without a hostile target (shipBeingAttackedUnsuccessfully, :5505-5528)", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 2, "escort");

    // Act
    respond(point, "standard_shipBeingAttackedUnsuccessfully", [4]);

    // Assert
    expect(readSlot(point.ai.params, "def")).toEqual([4]);
    expect(setsOf(point)).toEqual(["setTarget 4"]);
    expect(callsOf(point)).toEqual([
      "perform ATTACK_TARGET",
      "requestHelpFromGroup",
    ]);
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });

  it("should drop the missile's target and its own target with two defense targets (shipFiredMissile, :5531-5541)", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 2, "escort");
    point.ai.params["def"] = [4, 3];

    // Act
    respond(point, "standard_shipFiredMissile", [999, 4]);

    // Assert
    expect(readSlot(point.ai.params, "def")).toEqual([3]);
    expect(setsOf(point)).toEqual(["setTarget 0"]);
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });

  it("should flee a cascade weapon and remember where it is (cascadeWeaponDetected, :5013-5021)", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 2, "escort");
    point.ai.params["def"] = [3];

    // Act
    respond(point, "standard_cascadeWeaponDetected", [4]);

    // Assert
    expect(readSlot(point.ai.params, "def")).toEqual([4]);
    expect(readSlot(point.ai.params, "cscd")).toEqual([0, 3000, -24000]);
    expect(setsOf(point)).toEqual(["setTarget 4"]);
    expect(callsOf(point)).toEqual(["perform FLEE_TARGET"]);
  });

  it("should call for help against a missile and target it, with a distress call first (shipAttackedWithMissile, :5250-5291)", () => {
    // Arrange: the trader mother #1 sends distress calls and has no ECM.
    const point = pointContext("escort/mother-attacked", 31, 1, "trader", {
      targetId: 0,
    });

    // Act
    respond(point, "standard_shipAttackedWithMissile", [4, 3]);

    // Assert
    expect(primaryAggressor(point.ai)).toBe(3);
    expect(readSlot(point.ai.params, "def")).toEqual([4, 3]);
    expect(setsOf(point)).toEqual(["setTarget 4"]);
    expect(callsOf(point)).toEqual([
      "broadcastDistressMessage",
      "requestHelpFromGroup",
    ]);
  });

  it("should pop the last waypoint and reconsider (shipAchievedDesiredRange, :5201-5241)", () => {
    // Arrange
    const point = pointContext("escort/mother-attacked", 31, 1, "trader");
    point.ai.params["wp"] = [1, 2, 3, 4, 5, 6];

    // Act
    respond(point, "standard_shipAchievedDesiredRange", []);
    const first = readSlot(point.ai.params, "wp");
    respond(point, "standard_shipAchievedDesiredRange", []);

    // Assert
    expect(first).toEqual([1, 2, 3]);
    expect(readSlot(point.ai.params, "wp")).toBeNull();
    expect(point.ai.wakeTick).toBe(tickAfter(31 / 120 + 0.6));
  });

  it("should exit a station's blocking zone sideways (shipWitchspaceBlocked by a station, :5626-5642)", () => {
    // Arrange: the station turned a quarter about y, so its nose (local -z
    // here, Oolite's +z with z negated) points along -x, and the exit vector
    // nose x (0, 0, 1) is +y; the ship is at (0, 0, -25400).
    const point = pointContext("escort/mother-attacked", 31, 1, "trader", {
      stationOrientation: { w: Math.SQRT1_2, x: 0, y: Math.SQRT1_2, z: 0 },
    });

    // Act
    respond(point, "standard_shipWitchspaceBlocked", [100]);

    // Assert
    const [destination, ...rest] = setsOf(point);
    const at = JSON.parse(destination?.split(" ")[1] ?? "[]") as number[];
    expect(at.map((v) => Math.round(v))).toEqual([-12000, 40000, -25400]);
    expect(rest).toEqual(["setDesiredRange 10000", "setDesiredSpeed 280"]);
  });

  it.each([
    ["standard_approachingPlanetSurface", []],
    ["standard_offenceCommittedNearby", [4, 2]],
    ["standard_cargoDumpedNearby", [999, 4]],
    ["standard_shipLaunchedEscapePod", []],
  ] as const)(
    "should take the path of a tree without the response's flag: %s",
    (id, args) => {
      // Arrange
      const point = pointContext("escort/mother-attacked", 31, 1, "trader");

      // Act
      respond(point, id, args);

      // Assert: only the planet approach reconsiders (`:4993-4996`).
      expect(setsOf(point)).toEqual([]);
      expect(callsOf(point)).toEqual([]);
      expect(point.ai.wakeTick).toBe(
        id === "standard_approachingPlanetSurface"
          ? tickAfter(31 / 120 + 0.6)
          : 0,
      );
    },
  );
});

// ---------------------------------------------------------------------------
// Plan 25-09: the law responses

describe("standard_offenceCommittedNearby of the law scripts (:5123-5176)", () => {
  const ID = "standard_offenceCommittedNearby";

  it("should reproduce every recorded eval", () => {
    // Arrange
    const evals = LAW.filter((r) => r.id === ID);

    // Act
    const found = evals.flatMap((r) => differences(r));

    // Assert
    expect(found).toEqual([]);
    expect(evals).toHaveLength(18);
  });

  it("should announce the offence, mark the attacker and only then reconsider", () => {
    // Arrange: the message is sent here, 60 s into the flight.
    const seen = lawEval("police/offence-player", ID);

    // Act
    const { log } = replayResponse(seen);

    // Assert
    expect(log).toEqual([
      `response ${ID}`,
      "commsMessage",
      "markOffender",
      "scheduleWake",
    ]);
  });

  // Priority 4 is silent within 60 s of a message, priority 3 within 10 s
  // (:344-362). `attacker.bounty & 7 != 7` is `attacker.bounty & false`, 0 for
  // every status, where `(attacker.bounty & 7) != 7` would be true for 0 and 8.
  it.each([
    { nth: 0, bounty: 0, marked: 7 },
    { nth: 1, bounty: 7, marked: 7 },
    { nth: 2, bounty: 8, marked: 15 },
  ])(
    "should announce an attacker with a status of $bounty at priority 4 and mark it with $marked",
    ({ nth, bounty, marked }) => {
      // Arrange
      const seen = lawEval("police/offence-comms-priority", ID, nth);
      const attacker = seen.event.a ?? NO_ENTITY;
      const now = 100 * TICKS_PER_SECOND;
      const after = (seconds: number): ResponseRun =>
        replayResponse(seen, {
          view: (view) => ({ ...view, tick: now }),
          ai: (ai) => {
            setLastCommSent(ai, now - seconds * TICKS_PER_SECOND);
            setLastCommHeard(ai, now - seconds * TICKS_PER_SECOND);
          },
        });

      // Act
      const early = after(59);
      const late = after(60);

      // Assert
      expect(
        engineSideAt(seen.fixture, seen.at.index, seen.at.entry.tick).get(
          attacker,
        )?.bounty,
      ).toBe(bounty);
      expect(commsOf(early)).toEqual([]);
      expect(commsOf(late)).toEqual([
        'commsMessage "[oolite-comms-offenceDetected]"',
      ]);
      const marks = [`${String(attacker)} seen by police: ${String(marked)}`];
      expect(replayedMarks(seen, early.run.calls)).toEqual(marks);
      expect(replayedMarks(seen, late.run.calls)).toEqual(marks);
    },
  );

  it("should do nothing for an attacker that is gone", () => {
    // Arrange: the recorded offence of "police/offence-npc" that is marked.
    const seen = LAW.find(
      (r) =>
        r.id === ID &&
        r.fixture.scenario.id === "police/offence-npc" &&
        recordedMarks(r.at.entry).length > 0,
    );
    if (seen === undefined) throw new Error("no recorded mark");

    // Act
    const alive = replayResponse(seen);
    const gone = replayResponse(seen, { view: without(seen.event.a) });

    // Assert
    expect(alive.run.calls).not.toEqual([]);
    expect(gone.run.calls).toEqual([]);
    expect(readSlot(alive.run.ai.params, "def")).toEqual([seen.event.a]);
    expect(readSlot(gone.run.ai.params, "def")).toBeNull();
  });

  // Oolite reads `undefined` from a ship that is gone (`OOJSShip.m:604-607`),
  // so `victim.bounty == 0` fails and nothing is swapped.
  it("should mark the attacker of a victim that is gone, without a swap", () => {
    // Arrange: #2 hit #3, which the police would have taken as the offender.
    const swapped = lawEval("police/offence-swapped", ID);

    // Act
    const alive = replayResponse(swapped);
    const gone = replayResponse(swapped, { view: without(swapped.event.b) });

    // Assert
    expect(replayedMarks(swapped, alive.run.calls)).toEqual([
      "3 seen by police: 7",
    ]);
    expect(replayedMarks(swapped, gone.run.calls)).toEqual([
      "2 seen by police: 7",
    ]);
  });

  it.each([
    { tree: "police", calls: ["markOffender", "scheduleWake"], def: [3] },
    { tree: "defense-ship", calls: ["markOffender", "scheduleWake"], def: [3] },
    { tree: "trader", calls: [], def: null },
    { tree: "escort", calls: [], def: null },
    { tree: "pirate", calls: [], def: null },
    { tree: "hunter", calls: [], def: null },
  ])(
    "should act on the offence only in a tree that marks: $tree",
    ({ tree, calls, def }) => {
      // Arrange: the pirate #3 hits the trader #2 beside #1.
      const point = pointContext("police/offence-npc", 100, 1, tree);

      // Act
      respond(point, ID, [3, 2]);

      // Assert
      expect(point.calls.map((c) => c.member)).toEqual(calls);
      expect(readSlot(point.ai.params, "def")).toEqual(def);
    },
  );
});

describe("the other responses of the law scripts", () => {
  const COUNTS: Readonly<Record<string, number>> = {
    standard_distressMessageReceived: 5,
    standard_escortAccepted: 1,
    standard_helpRequestReceived: 22,
    standard_shipAcceptedEscort: 5,
    standard_shipAchievedDesiredRange: 7,
    standard_shipAttackerDistracted: 8,
    standard_shipBeingAttacked: 5,
    standard_shipKilledOther: 1,
    standard_shipTargetLost: 3,
  };

  it.each(Object.entries(COUNTS))(
    "should reproduce every recorded eval of %s",
    (id, count) => {
      // Arrange
      const evals = LAW.filter((r) => r.id === id);

      // Act
      const found = evals.flatMap((r) => differences(r));

      // Assert
      expect(found).toEqual([]);
      expect(evals).toHaveLength(count);
    },
  );

  it("should leave out no response that the fixtures record", () => {
    expect([...new Set(LAW.map((r) => r.id))].sort()).toEqual(
      [...Object.keys(COUNTS), "standard_offenceCommittedNearby"].sort(),
    );
  });
});

describe("standard_shipBeingAttacked of a police ship (:5363-5373)", () => {
  /** The marks that #1 makes when #2 hits it. */
  function marksWhenHit(
    tree: string,
    overrides: PointOverrides = {},
  ): readonly (readonly unknown[])[] {
    const point = pointContext("police/attacked", 100, 1, tree, overrides);
    respond(point, "standard_shipBeingAttacked", [2]);
    return lawWritesOf(point);
  }

  it("should mark the attacker before it clears its own target", () => {
    // Arrange
    const hit = lawEval("police/attacked", "standard_shipBeingAttacked");

    // Act
    const { log } = replayResponse(hit);

    // Assert: the oracle's order
    expect(log.slice(0, 3)).toEqual([
      "response standard_shipBeingAttacked",
      "markOffender",
      "setTarget 0",
    ]);
  });

  it.each(["CLASS_NEUTRAL", "CLASS_POLICE", "CLASS_THARGOID"] as const)(
    "should mark an attacker of %s",
    (scanClass) => {
      expect(
        marksWhenHit("police", { ships: { 2: { scanClass } }, random: 0.5 }),
      ).toEqual([["markOffender", 2, "attackedPolice"]]);
    },
  );

  it("should mark nobody for a stray hit that it forgives", () => {
    // Arrange: #2 aims at nobody; one hit in ten is not forgiven (:5349).
    const ships = { 2: { targetId: NO_ENTITY } };

    // Act
    const forgiven = marksWhenHit("police", { ships, random: 0.5 });
    const held = marksWhenHit("police", { ships, random: 0.05 });

    // Assert
    expect(forgiven).toEqual([]);
    expect(held).toEqual([["markOffender", 2, "attackedPolice"]]);
  });

  it("should mark nobody without the flag or without the police scan class", () => {
    expect(marksWhenHit("trader", { random: 0.5 })).toEqual([]);
    expect(
      marksWhenHit("police", {
        ships: { 1: { scanClass: "CLASS_NEUTRAL" } },
        random: 0.5,
      }),
    ).toEqual([]);
  });
});

describe("standard_shipAttackerDistracted of a police ship (:5316-5322)", () => {
  /** The status writes of #1 when the trader #2, with a status of 7, helps it. */
  function writesForHelp(
    ships: PointOverrides["ships"],
    tree = "police",
  ): readonly (readonly unknown[])[] {
    const point = pointContext("police/assisted", 65, 1, tree, {
      ...(ships === undefined ? {} : { ships }),
    });
    respond(point, "standard_shipAttackerDistracted", [2]);
    return lawWritesOf(point);
  }

  it("should reduce the status of a helper whatever the tree, as the script asks only the scan class", () => {
    expect(writesForHelp({})).toEqual([["reduceOffence", 2]]);
    expect(writesForHelp({}, "trader")).toEqual([["reduceOffence", 2]]);
  });

  it.each([
    { why: "a police helper", ships: { 2: { scanClass: "CLASS_POLICE" } } },
    {
      // #1 already fights a Thargoid (#4), so it does not turn on the helper.
      why: "a Thargoid helper",
      ships: {
        1: { targetId: 4 },
        2: { scanClass: "CLASS_THARGOID" },
        4: { scanClass: "CLASS_THARGOID" },
      },
    },
    { why: "a clean helper", ships: { 2: { bounty: 0 } } },
    {
      why: "a helped ship that is no police",
      ships: { 1: { scanClass: "CLASS_NEUTRAL" } },
    },
  ] as const)("should reduce nothing for $why", ({ ships }) => {
    expect(writesForHelp(ships)).toEqual([]);
  });
});

describe("standard_distressMessageReceived of a police ship (:5049-5055)", () => {
  it.each([
    {
      away: SCANNER_RANGE - 1,
      marks: [["markOffender", 3, "attackedInnocent"]],
    },
    { away: SCANNER_RANGE, marks: [] },
  ])(
    "should remember the call and mark an aggressor only inside the scanner: $away m",
    ({ away, marks }) => {
      // Arrange: #1 is at (10000, 0, 100000).
      const point = pointContext("police/distress-near", 1400, 1, "police", {
        ships: { 3: { position: vec(10000 + away, 0, 100000) } },
      });

      // Act
      respond(point, "standard_distressMessageReceived", [3, 2]);

      // Assert
      expect(lawWritesOf(point)).toEqual(marks);
      expect(readSlot(point.ai.params, "dist")).toEqual([2, 3, 1400]);
    },
  );
});

describe("standard_shipAchievedDesiredRange of a station patrol (:5226-5235)", () => {
  it("should clear the waypoint and make no engine call for the report", () => {
    // Arrange
    const reached = lawEval(
      "police/station-patrol",
      "standard_shipAchievedDesiredRange",
    );

    // Act
    const { run, log } = replayResponse(reached);

    // Assert
    expect(reached.at.entry.calls.map((c) => c.member)).toEqual([
      "patrolReportIn",
    ]);
    expect(log).toEqual([
      "response standard_shipAchievedDesiredRange",
      "scheduleWake",
    ]);
    expect(readSlot(run.ai.params, "wpcur")).toBeNull();
  });
});

// Helpers

/** The status writes of a point, each as its control call without the actor. */
function lawWritesOf(point: Point): readonly (readonly unknown[])[] {
  return point.calls
    .filter((c) => c.member === "markOffender" || c.member === "reduceOffence")
    .map((c) => [c.member, ...c.args.slice(1)]);
}

/** The `nth` recorded eval of the response `id` in the law fixture `fixtureId`. */
function lawEval(fixtureId: string, id: string, nth = 0): ResponseEval {
  const found = LAW.filter(
    (r) => r.fixture.scenario.id === fixtureId && r.id === id,
  )[nth];
  if (found === undefined) {
    throw new Error(`${fixtureId}: no ${id} number ${String(nth)}`);
  }
  return found;
}

/** The comms messages of a run. */
function commsOf({ run }: ResponseRun): string[] {
  return replayedControlCalls(run.calls).filter((c) => c.startsWith("comms"));
}

/** A view in which the body `gone` no longer exists. */
function without(gone: EntityId = NO_ENTITY): (view: WorldView) => WorldView {
  return (view) => ({
    ...view,
    isValid: (id) => id !== gone && view.isValid(id),
    body: (id) => (id === gone ? undefined : view.body(id)),
    ship: (id) => (id === gone ? undefined : view.ship(id)),
  });
}

/** The response evals of `id` in `fixture`, in trace order. */
function responseEvalsOf(fixture: AiFixture, id: string): ResponseEval[] {
  return responseEvals(fixture).filter((r) => r.id === id);
}

/** A started component of `tree` on `self` at `tick` of a fixture, with a recording control. */
interface Point {
  readonly ctx: AiContext;
  readonly ai: AiComponent;
  readonly calls: readonly ReplayCall[];
}

/** What a point changes of the recorded world. */
interface PointOverrides {
  readonly targetId?: number;
  readonly stationOrientation?: Quat;
  /** The changed fields of a ship, by id. */
  readonly ships?: Readonly<Partial<Record<number, Partial<ShipView>>>>;
  /** Every draw; a point without it draws nothing. */
  readonly random?: number;
}

function pointContext(
  fixtureId: string,
  tick: number,
  self: number,
  tree: string,
  overrides: PointOverrides = {},
): Point {
  const fixture = loadAiFixture(fixtureId);
  const ai = startedComponent(tree, tick);
  const control = recordingControl(fixture, { ship: self, tick, ai });
  const recorded = fakeView(fixture, tick);
  const view: WorldView = {
    ...recorded,
    ship: (id) => {
      const ship = recorded.ship(id);
      return ship === undefined ? ship : { ...ship, ...overrides.ships?.[id] };
    },
    body: (id) => {
      const body = recorded.body(id);
      return body === undefined ? body : { ...body, ...overrides.ships?.[id] };
    },
  };
  const ctx: AiContext = {
    self,
    view: {
      ...view,
      ship: (id) => {
        const ship = view.ship(id);
        return ship !== undefined &&
          id === self &&
          overrides.targetId !== undefined
          ? { ...ship, targetId: overrides.targetId }
          : ship;
      },
      body: (id) => {
        const body = view.body(id);
        return body?.kind === "station" &&
          overrides.stationOrientation !== undefined
          ? { ...body, orientation: overrides.stationOrientation }
          : body;
      },
    },
    ctl: control.ctl,
    ai,
    random: () => {
      if (overrides.random !== undefined) return overrides.random;
      throw new Error("these responses draw nothing");
    },
  };
  return { ctx, ai, calls: control.calls };
}

/** Run the registered response `id` on the point. */
function respond(
  point: Point,
  id: string,
  args: readonly ResponseArgument[],
): void {
  const table: Readonly<Record<string, PriorityResponse | undefined>> =
    PRIORITY_TABLES.responses;
  const response = Object.hasOwn(table, id) ? table[id] : undefined;
  if (response === undefined) throw new Error(`${id} is not registered`);
  response(point.ctx, args);
}

/** `point` with the actor's fuel at `tenths`; the AI state and the calls are shared. */
function withFuel(point: Point, tenths: number): Point {
  return {
    ...point,
    ctx: { ...point.ctx, view: { ...point.ctx.view, fuel: () => tenths } },
  };
}

function setsOf(point: Point): string[] {
  return replayedSets(point.calls, point.ctx.self);
}

function callsOf(point: Point): string[] {
  return replayedCalls(point.calls, point.ctx.self);
}
