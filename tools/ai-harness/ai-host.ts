// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The multi-ship stub engine of the priority-AI recorder (Phase 23, plan
 * 23-03): everything Oolite's priority AI library and its role AIs read from
 * the engine (pin 7437f22), answered from a scenario's facts and recorded as
 * the trace of `tests/oracles/ai/schema.ts`.
 *
 * Dev-only. Nothing under `src/` or `public/` may import this module, and the
 * harness sentinel rides on every vm global (`tests/guards/harness-isolation`,
 * `check:dist`).
 *
 * What the engine models, each from its Oolite source:
 *
 * - One recording `ship` Proxy per ship and per station (stable identity, so
 *   the scripts' `==` comparisons hold). Every script write and every engine
 *   call lands in the trace; every read or call the stub cannot answer lands in
 *   `missing`, and a fixture is valid only when `missing` is empty.
 * - The script-side target write (`OOJSShip.m:1383-1389`,
 *   `EntityOOJavaScriptExtensions.m:126-147`): a ship target goes through
 *   `addTarget` (`ShipEntity.m:8656-8667`, `shipTargetAcquired` to itself);
 *   `null` with a valid current target (`primaryTarget`, `:8718-8735`) runs
 *   `noteLostTarget` (`:8774-8797`: the target leaves the defense targets, an
 *   equal primary aggressor is cleared, the target is cleared and
 *   `shipTargetLost` is delivered to the ship's own handler, with `null` as the
 *   argument when the target is not a valid ship); `null` with no valid target
 *   only clears (`removeTarget:nil`, `:8673-8676`).
 * - Oolite's lazy escort group (`ShipEntity.m:5991-5999`): never null, made on
 *   first use with the ship as its leader and first member
 *   (`OOShipGroup.m:159-167`), the same object afterwards. A ship whose facts
 *   give escorts takes its escort group as its group when it has none
 *   (`setUpEscorts`, `ShipEntity.m:1588-1592`, `setUpMixedEscorts`,
 *   `:1634-1638`), fixed the first time the facts give escorts; each listed
 *   escort's group is the leader's escort group (`setUpOneEscort`, `:1748`).
 *   Ships sharing a facts group id share one group object; a ship with
 *   neither reads `group` as null (`OOJSShip.m:728-730`). Group objects answer
 *   `ships`, `count`, `leader`, `name`, `containsShip`, `addShip` and
 *   `removeShip` (`OOJSShipGroup.m:64-79`); the writers are recorded as calls.
 * - Synchronous `doScriptEvent` delivery: an event runs the recipient's
 *   handler inside the caller, with the current-ship stack pushed, and is
 *   recorded with its nesting depth.
 * - `Math.random` per ship: the draw comes from the current ship's scripted
 *   sequence and records its `file:line:column` site from the V8 stack; engine
 *   draws come from a separate per-ship sequence.
 * - The clock `tick / 120` from an integer tick and the strict wake
 *   (`ShipEntity.m:2480-2483`); the AI start in ascending ship id
 *   (`ShipEntity.m:2347-2351`).
 * - Eval wrappers on every `condition*`, `configuration*`, `behaviour*` and
 *   `responseComponent*` prototype method, the controller's private
 *   parameters mirrored through its `setParameter`, the chosen priority-list
 *   entry recorded as a `walk`, `applyHandlers` and `communicate` recorded.
 */

import type {
  AiValue,
  EvalKind,
  FactChange,
  GroupFacts,
  InjectionOp,
  ShipFacts,
  StationFacts,
  TraceEntry,
  WorldFacts,
} from "../../tests/oracles/ai/schema.js";
import { AI_HARNESS_SENTINEL, StubVector3D } from "./host.js";

/** Engine frames per game second; the clock is `tick / TICKS_PER_SECOND`. */
export const TICKS_PER_SECOND = 120;

/** `SCANNER_MAX_RANGE` (`OOTypes.h`), metres. */
export const SCANNER_MAX_RANGE = 25600;

type Fn = (...args: unknown[]) => unknown;

/** How the engine enters one ship's AI script. */
export interface ScriptBinding {
  /** The ship's `AIScript` object (the role context's global). */
  readonly global: Record<string, unknown>;
  /** `doScriptEvent("aiStarted")`. */
  start(): void;
  /** `doScriptEvent("aiAwoken")`. */
  wake(): void;
  /** Run handler `name` with `args` (the handler exists). */
  invoke(name: string, args: readonly unknown[]): void;
}

type EvalEntry = Extract<TraceEntry, { type: "eval" }>;
type CallEntry = Extract<TraceEntry, { type: "call" }>;
type SetEntry = Extract<TraceEntry, { type: "set" }>;

class GroupState {
  public leader: EntityState | null;
  public members: EntityState[];
  public name: string;
  public readonly label: string;
  public proxy: Record<string, unknown> = {};

  public constructor(label: string, name: string, leader: EntityState | null) {
    this.label = label;
    this.name = name;
    this.leader = leader;
    this.members = leader === null ? [] : [leader];
  }

  public contains(ship: EntityState): boolean {
    return this.members.includes(ship);
  }

  /** `OOShipGroup addShip:` (no-op when present). */
  public add(ship: EntityState): void {
    if (!this.contains(ship)) {
      this.members.push(ship);
    }
  }

  /** `OOShipGroup removeShip:` (`OOShipGroup.m:268-296`): swap-remove. */
  public remove(ship: EntityState): boolean {
    if (this.leader === ship) {
      this.leader = null;
    }
    const at = this.members.indexOf(ship);
    if (at < 0) {
      return false;
    }
    const last = this.members.pop();
    if (last !== undefined && at < this.members.length) {
      this.members[at] = last;
    }
    return true;
  }
}

interface EntityState {
  readonly id: number;
  readonly ship: ShipFacts | null;
  readonly station: StationFacts | null;
  proxy: Record<string, unknown>;
  target: EntityState | null;
  defenseTargets: EntityState[];
  aggressor: EntityState | null;
  foundTarget: EntityState | null;
  destination: StubVector3D;
  desiredRange: number;
  desiredSpeed: number;
  wakeTime: number;
  dockingInstructions: Record<string, unknown> | null;
  group: GroupState | null;
  escortGroup: GroupState | null;
  groupFixed: boolean;
  binding: ScriptBinding | null;
  script: Record<string, unknown> | null;
  intership: Record<string, unknown> | null;
  readonly extra: Map<string, unknown>;
  commsSent: number;
  controller: object | null;
  readonly parameters: Map<string, unknown>;
}

const NON_TARGET_STATUSES = new Set([
  "STATUS_ENTERING_WITCHSPACE",
  "STATUS_IN_HOLD",
  "STATUS_DOCKED",
  "STATUS_DEAD",
]);

/** `Entity isInSpace` (`Entity.m:1033-1048`). */
const IN_SPACE_STATUSES = new Set([
  "STATUS_IN_FLIGHT",
  "STATUS_DOCKING",
  "STATUS_LAUNCHING",
  "STATUS_AUTOPILOT_ENGAGED",
  "STATUS_WITCHSPACE_COUNTDOWN",
  "STATUS_BEING_SCOOPED",
  "STATUS_EFFECT",
  "STATUS_ACTIVE",
]);

/** Members every JS object answers through its prototype; never inventoried. */
const OBJECT_MEMBERS = new Set([
  "valueOf",
  "constructor",
  "hasOwnProperty",
  "toJSON",
  "then",
]);

const EVAL_PREFIXES: readonly (readonly [string, EvalKind])[] = [
  ["condition", "condition"],
  ["configuration", "configuration"],
  ["behaviour", "behaviour"],
  ["responseComponent", "response"],
];

function evalKindOf(name: string): EvalKind | null {
  for (const [prefix, kind] of EVAL_PREFIXES) {
    if (name.startsWith(prefix)) {
      return kind;
    }
  }
  return null;
}

function isFn(value: unknown): value is Fn {
  return typeof value === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function vec(value: readonly [number, number, number]): StubVector3D {
  return new StubVector3D(value[0], value[1], value[2]);
}

/** Rotate `v` by the unit quaternion `[w, x, y, z]`. */
function rotate(
  q: readonly [number, number, number, number],
  v: readonly [number, number, number],
): StubVector3D {
  const [w, x, y, z] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return new StubVector3D(
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx),
  );
}

/** The `file:line:column` of the caller of `Math.random` (stack frame 2). */
export function drawSiteFromStack(stack: string | undefined): string {
  const line = stack?.split("\n")[2]?.trim() ?? "";
  const match = /\(?([^\s()]+:\d+:\d+)\)?$/.exec(line);
  return match?.[1] ?? `unknown:${line}`;
}

export interface AiHostInput {
  readonly facts: WorldFacts;
  readonly draws: ReadonlyMap<number, readonly number[]>;
  readonly engineDraws: ReadonlyMap<number, readonly number[]>;
}

export interface AiHost {
  readonly trace: TraceEntry[];
  readonly missing: Set<string>;
  readonly logs: string[];
  /** The world globals every context gets (sentinel included). */
  readonly globals: Readonly<Record<string, unknown>>;
  readonly worldScripts: Record<string, unknown>;
  /** The `Math.random` replacement every context gets. */
  readonly draw: () => number;
  /** The ship or station Proxy of `id`. */
  entity(id: number): Record<string, unknown>;
  /** Ids of the ships that run a role AI, ascending. */
  aiShipIds(): number[];
  bind(id: number, binding: ScriptBinding): void;
  setTick(tick: number): void;
  applyChange(change: FactChange): void;
  /** Wrap the library's controller and prototype (after its file has run). */
  installLibrary(
    library: Record<string, unknown>,
    synthetic: Readonly<Record<string, Fn>>,
  ): void;
  start(id: number): void;
  /** Fire `aiAwoken` when the clock is strictly past the wake time. */
  wakeIfDue(id: number): void;
  /** Run `perform` as an injected script call into ship `id`. */
  inject(id: number, op: InjectionOp, perform: () => void): void;
  /** `doScriptEvent`: run `to`'s handler `name` synchronously if it exists. */
  deliver(
    from: number | "engine",
    to: number,
    name: string,
    args: readonly unknown[],
  ): void;
  /** The controller of ship `id` (after its `aiStarted`). */
  controller(id: number): object | null;
  /** Encode a host-boundary value for the trace. */
  describe(value: unknown): AiValue;
  /** Run `fn` with ship `id` as the current ship (host cases and tests). */
  withShip<T>(id: number, fn: () => T): T;
  /**
   * An engine-side `randf()`/`ranrot_rand()` taken for ship `id` at the C
   * `site` (for example `ShipEntityAI.m:693`); the seam the engine stubs of
   * distress and escort set-up use (plan 23-07).
   */
  engineDraw(id: number, site: string): number;
}

export function createAiHost(input: AiHostInput): AiHost {
  const trace: TraceEntry[] = [];
  const missing = new Set<string>();
  const logs: string[] = [];
  const facts = input.facts;
  const entities = new Map<number, EntityState>();
  const byProxy = new WeakMap<object, EntityState>();
  const groupsByProxy = new WeakMap<object, GroupState>();
  const bodies = new WeakMap<object, string>();
  const fnNames = new WeakMap<object, string>();
  const controllers = new WeakMap<object, EntityState>();
  const stack: number[] = [];
  const evals: EvalEntry[] = [];
  const drawn = new Map<number, number>();
  const engineDrawn = new Map<number, number>();
  const clock = { adjustedSeconds: 0, seconds: 0 };
  let tick = 0;

  const miss = (name: string): undefined => {
    missing.add(name);
    return undefined;
  };
  const unmodelled =
    (name: string): Fn =>
    () =>
      miss(name);

  function current(): EntityState | null {
    const id = stack[stack.length - 1];
    return id === undefined ? null : (entities.get(id) ?? null);
  }

  function requireCurrent(what: string): EntityState {
    const ship = current();
    if (ship === null) {
      throw new Error(`${what} outside a script entry`);
    }
    return ship;
  }

  function describe(value: unknown, depth = 0): AiValue {
    if (value === undefined) {
      return { u: true };
    }
    if (value === null || typeof value === "boolean") {
      return value;
    }
    if (typeof value === "number") {
      if (Object.is(value, -0)) {
        return { num: "-0" };
      }
      if (Number.isNaN(value)) {
        return { num: "NaN" };
      }
      if (!Number.isFinite(value)) {
        return { num: value > 0 ? "Infinity" : "-Infinity" };
      }
      return value;
    }
    if (typeof value === "string") {
      return value;
    }
    if (isFn(value)) {
      return { fn: fnNames.get(value) ?? (value.name || "anonymous") };
    }
    if (typeof value === "bigint" || typeof value === "symbol") {
      return value.toString();
    }
    const entity = byProxy.get(value);
    if (entity !== undefined) {
      return { ref: `#${String(entity.id)}` };
    }
    const group = groupsByProxy.get(value);
    if (group !== undefined) {
      return { ref: group.label };
    }
    const body = bodies.get(value);
    if (body !== undefined) {
      return { ref: body };
    }
    if (value instanceof StubVector3D) {
      return { v: [value.x, value.y, value.z] };
    }
    if (depth > 6) {
      return { ref: "<deep>" };
    }
    if (Array.isArray(value)) {
      return value.map((item: unknown) => describe(item, depth + 1));
    }
    return { o: describeRecord(value, depth + 1) };
  }

  function describeRecord(value: object, depth = 0): Record<string, AiValue> {
    const out: Record<string, AiValue> = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = describe(Reflect.get(value, key), depth);
    }
    return out;
  }

  // --- recording ----------------------------------------------------------

  function recordCall(entry: Omit<CallEntry, "type" | "tick">): void {
    trace.push({ type: "call", tick, ...entry });
    for (const frame of evals) {
      frame.calls.push({ ...entry });
    }
  }

  function recordSet(entry: Omit<SetEntry, "type" | "tick">): void {
    trace.push({ type: "set", tick, ...entry });
    for (const frame of evals) {
      frame.sets.push({ ...entry });
    }
  }

  function withShip<T>(id: number, fn: () => T): T {
    stack.push(id);
    try {
      return fn();
    } finally {
      stack.pop();
    }
  }

  function nextDraw(
    sequences: ReadonlyMap<number, readonly number[]>,
    counts: Map<number, number>,
    ship: EntityState,
    kind: string,
  ): { index: number; value: number } {
    const index = counts.get(ship.id) ?? 0;
    const value = sequences.get(ship.id)?.[index];
    if (value === undefined) {
      throw new Error(
        `ship ${String(ship.id)}: scripted ${kind} exhausted after ${String(index)} draws`,
      );
    }
    counts.set(ship.id, index + 1);
    return { index, value };
  }

  const draw = (): number => {
    const site = drawSiteFromStack(new Error().stack);
    const ship = requireCurrent("Math.random()");
    const { index, value } = nextDraw(input.draws, drawn, ship, "draws");
    trace.push({ type: "draw", ship: ship.id, index, value, site });
    for (const frame of evals) {
      frame.draws.push(value);
    }
    return value;
  };

  /** An engine-side `randf()`/`ranrot_rand()` taken for `ship` at C `site`. */
  function engineDraw(ship: EntityState, site: string): number {
    const { index, value } = nextDraw(
      input.engineDraws,
      engineDrawn,
      ship,
      "engine draws",
    );
    trace.push({ type: "engineDraw", ship: ship.id, index, value, site });
    return value;
  }

  // --- events --------------------------------------------------------------

  function deliverTo(
    from: number | "engine",
    to: EntityState,
    name: string,
    args: readonly unknown[],
  ): void {
    const binding = to.binding;
    if (binding === null || !isFn(binding.global[name])) {
      return;
    }
    trace.push({
      type: "event",
      from,
      to: to.id,
      name,
      args: args.map((arg) => describe(arg)),
      depth: stack.length,
    });
    withShip(to.id, () => {
      binding.invoke(name, args);
    });
  }

  // --- entities ------------------------------------------------------------

  function isValidTarget(state: EntityState): boolean {
    if (state.ship !== null) {
      return !NON_TARGET_STATUSES.has(state.ship.status);
    }
    return true;
  }

  /** `primaryTarget` (`ShipEntity.m:8718-8735`): an invalid target is dropped. */
  function primaryTarget(state: EntityState): EntityState | null {
    if (state.target !== null && !isValidTarget(state.target)) {
      state.target = null;
    }
    return state.target;
  }

  function addTarget(state: EntityState, target: EntityState): void {
    if (target === state) {
      return;
    }
    state.target = target;
    deliverTo(state.id, state, "shipTargetAcquired", [target.proxy]);
  }

  /** `noteLostTarget` (`ShipEntity.m:8774-8797`). */
  function noteLostTarget(state: EntityState): void {
    const target = primaryTarget(state);
    let argument: EntityState | null = null;
    if (target !== null) {
      state.defenseTargets = state.defenseTargets.filter((t) => t !== target);
      argument =
        target.ship !== null || target.station !== null ? target : null;
      if (argument !== null && !isValidTarget(argument)) {
        argument = null;
      }
      if (state.aggressor === target) {
        state.aggressor = null;
      }
      state.target = null;
    }
    deliverTo(state.id, state, "shipTargetLost", [argument?.proxy ?? null]);
  }

  /** The script-side `ship.target = value` (`OOJSShip.m:1383-1389`). */
  function setTargetForScript(state: EntityState, value: unknown): void {
    if (value === null) {
      if (primaryTarget(state) !== null) {
        noteLostTarget(state);
      } else {
        state.target = null;
      }
      return;
    }
    const target = isRecord(value) ? byProxy.get(value) : undefined;
    if (target === undefined) {
      throw new TypeError("ship.target: value is neither null nor a ship");
    }
    addTarget(state, target);
  }

  function escortGroupOf(state: EntityState): GroupState {
    if (state.escortGroup === null) {
      state.escortGroup = makeGroup(
        `escort:${String(state.id)}`,
        "escort group",
        state,
      );
    }
    return state.escortGroup;
  }

  function nearestStation(from: EntityState): EntityState | null {
    let best: EntityState | null = null;
    let bestDistance = Infinity;
    const here = positionOf(from);
    for (const state of entities.values()) {
      if (state.station === null) {
        continue;
      }
      const d = here.distanceTo(vec(state.station.position));
      if (d < bestDistance) {
        best = state;
        bestDistance = d;
      }
    }
    return best;
  }

  function positionOf(state: EntityState): StubVector3D {
    const facts = state.ship ?? state.station;
    if (facts === null) {
      throw new Error(`entity ${String(state.id)} has no position`);
    }
    return vec(facts.position);
  }

  /**
   * `dockingInstructionsForShip:` for a ship not yet on approach and farther
   * than `SCANNER_MAX_RANGE` from the dock: the pre-queue `APPROACH` answer
   * (`DockEntity.m:268-272`, built by `OOMakeDockingInstructions`,
   * `StationEntity.m:380-396`; speed and range are stored as floats). Every
   * other branch (queue, back-off, side approach) is unmodelled.
   */
  function dockingInstructionsFor(
    station: EntityState,
    ship: EntityState,
  ): Record<string, unknown> | null {
    const facts = station.station;
    if (facts === null || ship.ship === null) {
      return null;
    }
    const dock = vec(facts.position).add(rotate(facts.orientation, facts.port));
    if (positionOf(ship).distanceTo(dock) > SCANNER_MAX_RANGE) {
      return {
        destination: dock,
        speed: Math.fround(ship.ship.maxSpeed),
        range: Math.fround(10000),
        station: station.proxy,
        match_rotation: false,
        docking_stage: -1,
        ai_message: "APPROACH",
      };
    }
    miss("station.dockingInstructionsForShip(on approach)");
    return null;
  }

  /** `requestDockingCoordinates` + `recallDockingInstructions` (`ShipEntityAI.m:486-552`). */
  function requestDocking(state: EntityState): unknown {
    const ship = state.ship;
    if (ship === null) {
      return null;
    }
    const station =
      state.target?.station !== null && state.target !== null
        ? state.target
        : nearestStation(state);
    const tooFar =
      station === null ||
      positionOf(station).distanceTo(positionOf(state)) >=
        SCANNER_MAX_RANGE * 2.5;
    if (station === null || (tooFar && state.dockingInstructions === null)) {
      state.dockingInstructions = null;
      return null;
    }
    const instructions = dockingInstructionsFor(station, state);
    state.dockingInstructions = instructions;
    if (instructions === null) {
      return null;
    }
    const destination = instructions.destination;
    if (destination instanceof StubVector3D) {
      state.destination = new StubVector3D(
        destination.x,
        destination.y,
        destination.z,
      );
    }
    state.desiredSpeed = Math.min(Number(instructions.speed), ship.maxSpeed);
    state.desiredRange = Number(instructions.range);
    addTarget(state, station);
    return { ...instructions };
  }

  /** `groupAttackTarget` (`ShipEntityAI.m:315-345`): help requests to the group. */
  function requestHelpFromGroup(state: EntityState): void {
    const target = primaryTarget(state);
    if (target === null) {
      return;
    }
    const group = state.group;
    if (group === null) {
      state.foundTarget = target;
      deliverTo(state.id, state, "helpRequestReceived", [
        state.proxy,
        target.proxy,
      ]);
      return;
    }
    for (const member of [...group.members]) {
      member.foundTarget = target;
      deliverTo(state.id, member, "helpRequestReceived", [
        state.proxy,
        target.proxy,
      ]);
      const escorts = member.escortGroup;
      if (
        escorts !== null &&
        escorts !== member.group &&
        escorts.members.length > 1
      ) {
        for (const escort of escorts.members.filter((s) => s !== member)) {
          escort.foundTarget = target;
          deliverTo(state.id, escort, "helpRequestReceived", [
            state.proxy,
            target.proxy,
          ]);
        }
      }
    }
  }

  function shipMethods(state: EntityState): Record<string, Fn> {
    const facts = state.ship;
    if (facts === null) {
      return {};
    }
    const entity = (value: unknown): EntityState | null =>
      isRecord(value) ? (byProxy.get(value) ?? null) : null;
    return {
      findNearestStation: () => nearestStation(state)?.proxy ?? null,
      requestDockingInstructions: () => requestDocking(state),
      requestHelpFromGroup: () => {
        requestHelpFromGroup(state);
      },
      addDefenseTarget: (value) => {
        const target = entity(value);
        if (target !== null && !state.defenseTargets.includes(target)) {
          state.defenseTargets.push(target);
        }
      },
      removeDefenseTarget: (value) => {
        const target = entity(value);
        state.defenseTargets = state.defenseTargets.filter((t) => t !== target);
      },
      clearDefenseTargets: () => {
        state.defenseTargets = [];
      },
      hasEquipmentProviding: (key) =>
        typeof key === "string" && facts.equipment.includes(key),
      commsMessage: () => {
        state.commsSent += 1;
        // Delivery of `commsMessageReceived` to the ships in range is not
        // modelled yet (plan 23-07); a fixture that sends comms is refused.
        miss("engine.commsMessage broadcast");
      },
      exitSystem: () =>
        facts.engine.exitSystem ?? miss("ship.exitSystem (no engine answer)"),
      offerToEscort: () =>
        facts.engine.offerToEscort ??
        miss("ship.offerToEscort (no engine answer)"),
    };
  }

  function shipRead(state: EntityState, key: string): unknown {
    const f = state.ship;
    if (f === null) {
      return miss(`ship.${key}`);
    }
    switch (key) {
      case "isShip":
        return true;
      case "isStation":
      case "isPlanet":
      case "isSun":
      case "isPlayer":
      case "isWormhole":
      case "isDerelict":
        return false;
      case "isValid":
        return f.status !== "STATUS_DEAD";
      case "isInSpace":
        return IN_SPACE_STATUSES.has(f.status);
      case "id":
        return state.id;
      case "displayName":
        return f.name;
      case "name":
      case "primaryRole":
      case "scanClass":
      case "status":
      case "speed":
      case "maxSpeed":
      case "energy":
      case "maxEnergy":
      case "accuracy":
      case "bounty":
      case "isPirate":
      case "alertCondition":
      case "scannerRange":
      case "entityPersonality":
      case "hasHostileTarget":
      case "isFleeing":
      case "cargoSpaceCapacity":
      case "cargoSpaceUsed":
      case "hasHyperspaceMotor":
      case "fuel":
      case "homeSystem":
      case "destinationSystem":
      case "maxEscorts":
        return f[key];
      case "position":
        return vec(f.position);
      case "velocity":
        return vec(f.velocity);
      case "cargoList":
        return f.cargoList.map((c) => ({
          commodity: c.commodity,
          quantity: c.quantity,
        }));
      case "target":
        return primaryTarget(state)?.proxy ?? null;
      case "defenseTargets":
        return state.defenseTargets.map((t) => t.proxy);
      case "AIPrimaryAggressor":
        return state.aggressor?.proxy ?? null;
      case "AIFoundTarget":
        return state.foundTarget?.proxy ?? null;
      case "AIScript":
        return state.script ?? miss("ship.AIScript (no script)");
      case "AIScriptWakeTime":
        return state.wakeTime;
      case "destination":
        return new StubVector3D(
          state.destination.x,
          state.destination.y,
          state.destination.z,
        );
      case "desiredRange":
        return state.desiredRange;
      case "desiredSpeed":
        return state.desiredSpeed;
      case "dockingInstructions":
        return state.dockingInstructions === null
          ? null
          : { ...state.dockingInstructions };
      case "group":
        return state.group?.proxy ?? null;
      case "escortGroup":
        return escortGroupOf(state).proxy;
      case "escorts":
        return escortGroupOf(state)
          .members.filter((s) => s !== state)
          .map((s) => s.proxy);
      default:
        if (state.extra.has(key)) {
          return state.extra.get(key);
        }
        return miss(`ship.${key}`);
    }
  }

  function stationRead(state: EntityState, key: string): unknown {
    const f = state.station;
    if (f === null) {
      return miss(`station.${key}`);
    }
    switch (key) {
      case "isShip":
      case "isStation":
      case "isValid":
      case "isInSpace":
        return true;
      case "isPlanet":
      case "isSun":
      case "isPlayer":
      case "isWormhole":
      case "isPirate":
        return false;
      case "id":
        return state.id;
      case "displayName":
        return f.name;
      case "name":
      case "allegiance":
      case "isMainStation":
      case "scanClass":
      case "collisionRadius":
      case "bounty":
      case "hasHostileTarget":
        return f[key];
      case "status":
        return "STATUS_ACTIVE";
      case "position":
        return vec(f.position);
      case "target":
        return primaryTarget(state)?.proxy ?? null;
      case "market": {
        const market: Record<string, unknown> = {};
        for (const [commodity, entry] of Object.entries(f.market)) {
          market[commodity] = { ...entry };
        }
        return market;
      }
      default:
        return miss(`station.${key}`);
    }
  }

  /** The recording Proxy around the script's `oolite_intership` object. */
  function intershipProxy(
    owner: EntityState,
    raw: Record<string, unknown>,
  ): Record<string, unknown> {
    return new Proxy(raw, {
      set(target, key, value: unknown): boolean {
        if (typeof key === "string") {
          trace.push({
            type: "intership",
            ship: owner.id,
            by: current()?.id ?? owner.id,
            tick,
            key,
            value: describe(value),
          });
        }
        return Reflect.set(target, key, value);
      },
      deleteProperty(target, key): boolean {
        if (typeof key === "string") {
          trace.push({
            type: "intership",
            ship: owner.id,
            by: current()?.id ?? owner.id,
            tick,
            key,
          });
        }
        return Reflect.deleteProperty(target, key);
      },
    });
  }

  /** `ship.AIScript`: the script object, its `oolite_intership` recorded. */
  function scriptProxy(
    owner: EntityState,
    global: Record<string, unknown>,
  ): Record<string, unknown> {
    return new Proxy(global, {
      get(target, key): unknown {
        if (key === "oolite_intership" && owner.intership !== null) {
          return owner.intership;
        }
        return Reflect.get(target, key) as unknown;
      },
      set(target, key, value: unknown): boolean {
        if (key === "oolite_intership" && isRecord(value)) {
          owner.intership = intershipProxy(owner, value);
        }
        return Reflect.set(target, key, value);
      },
      deleteProperty(target, key): boolean {
        return Reflect.deleteProperty(target, key);
      },
    });
  }

  function entityProxy(state: EntityState): Record<string, unknown> {
    const kind = state.ship !== null ? "ship" : "station";
    const methods = shipMethods(state);
    const proxy = new Proxy<Record<string, unknown>>(
      {},
      {
        get(_target, key): unknown {
          if (typeof key === "symbol") {
            return undefined;
          }
          if (key === "toString") {
            return () => `[${kind} #${String(state.id)}]`;
          }
          if (OBJECT_MEMBERS.has(key)) {
            return undefined;
          }
          const method = Object.hasOwn(methods, key) ? methods[key] : undefined;
          if (method !== undefined || key.startsWith("perform")) {
            return (...args: unknown[]): unknown => {
              const returned =
                method === undefined ? undefined : method(...args);
              recordCall({
                ship: state.id,
                member: key,
                args: args.map((arg) => describe(arg)),
                ...(returned === undefined
                  ? {}
                  : { returned: describe(returned) }),
              });
              return returned;
            };
          }
          return kind === "ship"
            ? shipRead(state, key)
            : stationRead(state, key);
        },
        set(_target, key, value: unknown): boolean {
          if (typeof key === "symbol") {
            return false;
          }
          recordSet({ ship: state.id, member: key, value: describe(value) });
          switch (key) {
            case "target":
              setTargetForScript(state, value);
              break;
            case "AIScriptWakeTime":
              state.wakeTime = Number(value);
              break;
            case "destination":
              if (value instanceof StubVector3D) {
                state.destination = new StubVector3D(value.x, value.y, value.z);
              } else {
                miss("ship.destination (non-vector write)");
              }
              break;
            case "desiredRange":
              state.desiredRange = Number(value);
              break;
            case "desiredSpeed":
              state.desiredSpeed = Number(value);
              break;
            default:
              state.extra.set(key, value);
          }
          return true;
        },
      },
    );
    byProxy.set(proxy, state);
    return proxy;
  }

  function groupProxy(group: GroupState): Record<string, unknown> {
    const shipOf = (value: unknown): EntityState | null =>
      isRecord(value) ? (byProxy.get(value) ?? null) : null;
    const writer =
      (member: string, body: (ship: EntityState | null) => unknown): Fn =>
      (...args: unknown[]) => {
        const caller = requireCurrent(`group.${member}`);
        const returned = body(shipOf(args[0]));
        recordCall({
          ship: caller.id,
          member,
          args: args.map((arg) => describe(arg)),
          on: group.label,
          ...(returned === undefined ? {} : { returned: describe(returned) }),
        });
        return returned;
      };
    const methods: Record<string, Fn> = {
      containsShip: (value) => {
        const ship = shipOf(value);
        return ship !== null && group.contains(ship);
      },
      // `ShipGroupAddShip` (`OOJSShipGroup.m:237-292`): the escort-group
      // branch (`acceptAsEscort:`) is not modelled.
      addShip: writer("addShip", (ship) => {
        if (ship === null || group.contains(ship)) {
          return undefined;
        }
        if (group.leader?.escortGroup === group) {
          return miss("group.addShip (escort group)");
        }
        group.add(ship);
        return true;
      }),
      // `ShipGroupRemoveShip` (`OOShipGroup.m:268-296`): the removed ship's
      // group becomes nil (`setGroup:nil`, `ShipEntity.m:5975-5989`).
      removeShip: writer("removeShip", (ship) => {
        if (ship === null) {
          return undefined;
        }
        const found = group.remove(ship);
        if (found) {
          const own = ship.group;
          if (own !== null && own !== ship.escortGroup && own !== group) {
            own.remove(ship);
          }
          ship.group = null;
        }
        return found;
      }),
    };
    const proxy = new Proxy<Record<string, unknown>>(
      {},
      {
        get(_target, key): unknown {
          if (typeof key === "symbol" || OBJECT_MEMBERS.has(key)) {
            return undefined;
          }
          switch (key) {
            case "ships":
              return group.members.map((s) => s.proxy);
            case "count":
              return group.members.length;
            case "leader":
              return group.leader?.proxy ?? null;
            case "name":
              return group.name;
            case "toString":
              return () => `[ShipGroup ${group.label}]`;
            default:
              return Object.hasOwn(methods, key)
                ? methods[key]
                : miss(`group.${key}`);
          }
        },
        set(_target, key, value: unknown): boolean {
          if (typeof key === "symbol") {
            return false;
          }
          const caller = requireCurrent(`group.${key} write`);
          recordSet({
            ship: caller.id,
            member: key,
            value: describe(value),
            on: group.label,
          });
          if (key === "leader") {
            const ship = shipOf(value);
            if (ship === null) {
              group.leader = null;
            } else {
              group.add(ship);
              group.leader = ship;
            }
          } else if (key === "name") {
            group.name = String(value);
          } else {
            miss(`group.${key} (write)`);
          }
          return true;
        },
      },
    );
    groupsByProxy.set(proxy, group);
    return proxy;
  }

  function makeGroup(
    label: string,
    name: string,
    leader: EntityState | null,
  ): GroupState {
    const group = new GroupState(label, name, leader);
    group.proxy = groupProxy(group);
    return group;
  }

  function newState(
    id: number,
    ship: ShipFacts | null,
    station: StationFacts | null,
  ): EntityState {
    const state: EntityState = {
      id,
      ship: ship === null ? null : structuredClone(ship),
      station: station === null ? null : structuredClone(station),
      proxy: {},
      target: null,
      defenseTargets: [],
      aggressor: null,
      foundTarget: null,
      destination: new StubVector3D(),
      desiredRange: 0,
      desiredSpeed: 0,
      wakeTime: 0,
      dockingInstructions: null,
      group: null,
      escortGroup: null,
      groupFixed: false,
      binding: null,
      script: null,
      intership: null,
      extra: new Map(),
      commsSent: 0,
      controller: null,
      parameters: new Map(),
    };
    state.proxy = entityProxy(state);
    return state;
  }

  function entityById(id: number): EntityState {
    const state = entities.get(id);
    if (state === undefined) {
      throw new Error(`no entity #${String(id)} in the facts`);
    }
    return state;
  }

  for (const ship of facts.ships) {
    entities.set(ship.id, newState(ship.id, ship, null));
  }
  for (const station of facts.stations) {
    if (entities.has(station.id)) {
      throw new Error(`entity id ${String(station.id)} is used twice`);
    }
    entities.set(station.id, newState(station.id, null, station));
  }

  /** Apply the escort structure of one ship's facts (R4-M3, R5-M1). */
  function applyEscorts(leader: EntityState): void {
    const escorts = leader.ship?.escorts ?? [];
    if (escorts.length === 0 && leader.escortGroup === null) {
      return;
    }
    const group = escortGroupOf(leader);
    const listed = escorts.map(entityById);
    for (const member of group.members) {
      if (
        member !== leader &&
        !listed.includes(member) &&
        member.group === group
      ) {
        member.group = null;
      }
    }
    group.members = [leader, ...listed];
    group.leader = leader;
    if (escorts.length > 0 && !leader.groupFixed) {
      leader.groupFixed = true;
      if (leader.group === null) {
        leader.group = group;
      }
    }
    for (const escort of listed) {
      escort.group = group;
    }
  }

  function applyFacts(): void {
    const groups = new Map<number, GroupState>();
    for (const g of facts.groups as readonly GroupFacts[]) {
      const group = makeGroup(`group:${String(g.id)}`, g.name, null);
      group.members = g.ships.map(entityById);
      group.leader = g.leader === null ? null : entityById(g.leader);
      groups.set(g.id, group);
    }
    for (const state of entities.values()) {
      const id = state.ship?.group ?? null;
      if (id !== null) {
        const group = groups.get(id);
        if (group === undefined) {
          throw new Error(
            `ship #${String(state.id)}: no facts group ${String(id)}`,
          );
        }
        state.group = group;
      }
      const f = state.ship ?? state.station;
      if (f?.target !== null && f !== null) {
        state.target = entityById(f.target);
      }
      if (state.ship !== null) {
        state.defenseTargets = state.ship.defenseTargets.map(entityById);
        state.aggressor =
          state.ship.aggressor === null
            ? null
            : entityById(state.ship.aggressor);
      }
    }
    for (const state of entities.values()) {
      if (state.ship !== null) {
        applyEscorts(state);
      }
    }
  }
  applyFacts();

  // --- world globals -------------------------------------------------------

  function body(
    label: string,
    value: { position: [number, number, number]; radius: number },
  ): Record<string, unknown> {
    const values: Record<string, unknown> = {
      isShip: false,
      isStation: false,
      isPlanet: label === "planet",
      isSun: label === "sun",
      isPlayer: false,
      isValid: true,
      isInSpace: true,
      radius: value.radius,
      collisionRadius: value.radius,
    };
    const proxy = new Proxy<Record<string, unknown>>(
      {},
      {
        get(_target, key): unknown {
          if (typeof key === "symbol" || OBJECT_MEMBERS.has(key)) {
            return undefined;
          }
          if (key === "position") {
            return vec(value.position);
          }
          if (key === "toString") {
            return () => `[${label}]`;
          }
          return Object.hasOwn(values, key)
            ? values[key]
            : miss(`${label}.${key}`);
        },
      },
    );
    bodies.set(proxy, label);
    return proxy;
  }

  /** A read-only global whose unknown members land in `missing`. */
  function readOnly(
    label: string,
    values: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> {
    return new Proxy<Record<string, unknown>>(
      {},
      {
        get(_target, key): unknown {
          if (typeof key === "symbol" || OBJECT_MEMBERS.has(key)) {
            return undefined;
          }
          if (Object.hasOwn(values, key)) {
            return values[key];
          }
          return miss(`${label}.${key}`);
        },
        set(_target, key): boolean {
          miss(`${label}.${String(key)} (write)`);
          return true;
        },
      },
    );
  }

  const planet = facts.planet === null ? null : body("planet", facts.planet);
  const sun = facts.sun === null ? null : body("sun", facts.sun);
  const stations = facts.stations.map((s) => entityById(s.id).proxy);
  const mainStation =
    facts.stations.find((s) => s.isMainStation) === undefined
      ? null
      : entityById(facts.stations.find((s) => s.isMainStation)?.id ?? 0).proxy;

  const neighbourInfo = (
    n: WorldFacts["system"]["neighbours"][number],
  ): Record<string, unknown> =>
    readOnly(`system.info[${String(n.id)}]`, { systemID: n.id, name: n.name });
  const neighbourOf = (
    info: unknown,
  ): WorldFacts["system"]["neighbours"][number] | undefined => {
    const id = isRecord(info) ? info.systemID : undefined;
    return facts.system.neighbours.find((n) => n.id === id);
  };
  const info = readOnly("system.info", {
    systemID: facts.system.id,
    government: facts.system.government,
    economy: facts.system.economy,
    systemsInRange: (range: unknown) =>
      facts.system.neighbours
        .filter((n) => n.distance <= Number(range ?? 7))
        .map(neighbourInfo),
    distanceToSystem: (other: unknown) =>
      neighbourOf(other)?.distance ??
      miss("system.info.distanceToSystem(unknown)"),
    routeToSystem: (other: unknown) => {
      const n = neighbourOf(other);
      if (n === undefined) {
        return miss("system.info.routeToSystem(unknown)");
      }
      return n.route === null ? null : { route: [...n.route] };
    },
  });

  const system = readOnly("system", {
    ID: facts.system.id,
    info,
    isInterstellarSpace: facts.system.isInterstellarSpace,
    mainStation,
    mainPlanet: planet,
    planets: planet === null ? [] : [planet],
    stations,
    sun,
  });

  const player = readOnly("player", {
    roleWeights: facts.player.roleWeights,
    score: facts.player.score,
  });

  class AiVector3D extends StubVector3D {
    public static randomDirection(): undefined {
      return miss("Vector3D.randomDirection");
    }
  }

  const worldScripts: Record<string, unknown> = {};
  const globals: Record<string, unknown> = {
    worldScripts,
    clock,
    system,
    player,
    galaxyNumber: 0,
    Vector3D: AiVector3D,
    Ship: readOnly("Ship", {
      roleIsInCategory: unmodelled("Ship.roleIsInCategory"),
    }),
    System: readOnly("System", {
      infoForSystem: unmodelled("System.infoForSystem"),
    }),
    Timer: unmodelled("Timer"),
    expandDescription: unmodelled("expandDescription"),
    log: (...args: unknown[]): void => {
      logs.push(args.map(String).join(" "));
    },
    __aiHarnessSentinel: AI_HARNESS_SENTINEL,
  };

  // --- the library ---------------------------------------------------------

  function controllerState(controller: unknown): EntityState {
    const state = isRecord(controller)
      ? controllers.get(controller)
      : undefined;
    if (state === undefined) {
      throw new Error("eval wrapper called on an unknown controller");
    }
    return state;
  }

  function snapshot(
    controller: Record<string, unknown>,
    state: EntityState,
  ): EvalEntry["entry"] {
    const parameters: Record<string, AiValue> = {};
    for (const key of [...state.parameters.keys()].sort()) {
      parameters[key] = describe(state.parameters.get(key));
    }
    const cache = controller.__cache;
    const ltcache = controller.__ltcache;
    const role = controller.playerRole;
    return {
      parameters,
      cache: isRecord(cache) ? describeRecord(cache) : {},
      ltcache: isRecord(ltcache) ? describeRecord(ltcache) : {},
      ...(typeof role === "string" ? { playerRole: role } : {}),
    };
  }

  function evalWrapper(name: string, kind: EvalKind, original: Fn): Fn {
    const wrapper = function (this: unknown, ...args: unknown[]): unknown {
      const state = controllerState(this);
      const self = isRecord(this) ? this : {};
      const entry: EvalEntry = {
        type: "eval",
        ship: state.id,
        tick,
        fn: name,
        kind,
        entry: snapshot(self, state),
        args: args.map((arg) => describe(arg)),
        draws: [],
        params: [],
        calls: [],
        sets: [],
      };
      trace.push(entry);
      evals.push(entry);
      try {
        const result = original.apply(this, args);
        if (result !== undefined) {
          entry.result = describe(result);
        }
        return result;
      } finally {
        evals.pop();
      }
    };
    Object.defineProperty(wrapper, "name", { value: name });
    fnNames.set(wrapper, name);
    return wrapper;
  }

  type Path = (number | "t" | "f")[];

  /** Copy a priority list, tagging every behaviour with its entry path. */
  function tagList(list: unknown, path: Path): unknown {
    if (!Array.isArray(list)) {
      return list;
    }
    return list.map((raw: unknown, index: number): unknown => {
      if (!isRecord(raw)) {
        return raw;
      }
      const at: Path = [...path, index];
      const entry: Record<string, unknown> = { ...raw };
      const behaviour = raw.behaviour;
      if (isFn(behaviour)) {
        const tagged = function (this: unknown, ...args: unknown[]): unknown {
          trace.push({
            type: "walk",
            ship: controllerState(this).id,
            tick,
            path: at,
            behaviour:
              fnNames.get(behaviour) ?? (behaviour.name || "anonymous"),
          });
          return behaviour.apply(this, args);
        };
        fnNames.set(tagged, fnNames.get(behaviour) ?? behaviour.name);
        entry.behaviour = tagged;
      }
      if (Array.isArray(raw.truebranch)) {
        entry.truebranch = tagList(raw.truebranch, [...at, "t"]);
      }
      if (Array.isArray(raw.falsebranch)) {
        entry.falsebranch = tagList(raw.falsebranch, [...at, "f"]);
      }
      return entry;
    });
  }

  function adoptController(
    controller: Record<string, unknown>,
    ship: unknown,
  ): void {
    const state = isRecord(ship) ? byProxy.get(ship) : undefined;
    if (state === undefined) {
      throw new Error("PriorityAIController made for an unknown ship");
    }
    controllers.set(controller, state);
    state.controller = controller;
    const original = (key: string): Fn => {
      const value = controller[key];
      if (!isFn(value)) {
        throw new Error(`PriorityAIController has no ${key}`);
      }
      return value;
    };
    const setParameter = original("setParameter");
    controller.setParameter = function (
      this: unknown,
      key: unknown,
      value: unknown,
    ): void {
      setParameter.call(this, key, value);
      const name = String(key);
      state.parameters.set(name, value);
      const write = { ship: state.id, key: name, value: describe(value) };
      trace.push({ type: "param", tick, ...write });
      for (const frame of evals) {
        frame.params.push(write);
      }
    };
    const setPriorities = original("setPriorities");
    controller.setPriorities = function (
      this: unknown,
      list: unknown,
      delay: unknown,
    ): unknown {
      return setPriorities.call(this, tagList(list, []), delay);
    };
    const applyHandlers = original("applyHandlers");
    controller.applyHandlers = function (
      this: unknown,
      handlers: unknown,
    ): unknown {
      const result = applyHandlers.call(this, handlers);
      trace.push({
        type: "handlers",
        ship: state.id,
        tick,
        names: isRecord(handlers) ? Object.keys(handlers) : [],
      });
      return result;
    };
    const communicate = original("communicate");
    controller.communicate = function (
      this: unknown,
      key: unknown,
      params: unknown,
      priority: unknown,
    ): unknown {
      const before = state.commsSent;
      const result = communicate.call(this, key, params, priority);
      trace.push({
        type: "comms",
        ship: state.id,
        key: String(key),
        priority: Number(priority),
        sent: state.commsSent > before,
      });
      return result;
    };
  }

  function installLibrary(
    library: Record<string, unknown>,
    synthetic: Readonly<Record<string, Fn>>,
  ): void {
    const Original = library.PriorityAIController;
    if (!isFn(Original)) {
      throw new Error("the library defines no PriorityAIController");
    }
    const prototype: unknown = Reflect.get(Original, "prototype");
    if (!isRecord(prototype)) {
      throw new Error("PriorityAIController has no prototype");
    }
    for (const [name, fn] of Object.entries(synthetic)) {
      if (evalKindOf(name) === null || name in prototype) {
        throw new Error(
          `synthetic ${name}: not a fresh condition/configuration/behaviour/response`,
        );
      }
      prototype[name] = fn;
    }
    for (const name of Object.keys(prototype)) {
      const kind = evalKindOf(name);
      const fn = prototype[name];
      if (kind !== null && isFn(fn)) {
        prototype[name] = evalWrapper(name, kind, fn);
      }
    }
    const Controller = function (ship: unknown): object {
      const controller: unknown = Reflect.construct(Original, [ship]);
      if (!isRecord(controller)) {
        throw new Error("PriorityAIController did not construct an object");
      }
      adoptController(controller, ship);
      return controller;
    };
    worldScripts["oolite-libPriorityAI"] = new Proxy(library, {
      get(target, key): unknown {
        return key === "PriorityAIController"
          ? Controller
          : (Reflect.get(target, key) as unknown);
      },
    });
  }

  // --- the engine loop -----------------------------------------------------

  function setTick(next: number): void {
    tick = next;
    clock.adjustedSeconds = next / TICKS_PER_SECOND;
    clock.seconds = clock.adjustedSeconds;
  }

  function applyChange(change: FactChange): void {
    const state = entityById(change.ship);
    const f = state.ship;
    if (f === null) {
      throw new Error(`fact change for station #${String(change.ship)}`);
    }
    const fields: Omit<FactChange, "tick" | "ship"> = structuredClone(change);
    Reflect.deleteProperty(fields, "tick");
    Reflect.deleteProperty(fields, "ship");
    Object.assign(f, fields);
    if (fields.target !== undefined) {
      state.target = fields.target === null ? null : entityById(fields.target);
    }
    if (fields.defenseTargets !== undefined) {
      state.defenseTargets = fields.defenseTargets.map(entityById);
    }
    if (fields.aggressor !== undefined) {
      state.aggressor =
        fields.aggressor === null ? null : entityById(fields.aggressor);
    }
    if (fields.escorts !== undefined) {
      applyEscorts(state);
    }
    if (fields.group !== undefined) {
      miss("fact change of a facts group id");
    }
  }

  function binding(state: EntityState): ScriptBinding {
    if (state.binding === null) {
      throw new Error(`ship #${String(state.id)} has no AI script`);
    }
    return state.binding;
  }

  return {
    trace,
    missing,
    logs,
    globals,
    worldScripts,
    draw,
    entity: (id) => entityById(id).proxy,
    aiShipIds: () =>
      [...entities.values()]
        .filter((s) => s.ship !== null && s.ship.role !== "none")
        .map((s) => s.id)
        .sort((a, b) => a - b),
    bind(id, scriptBinding): void {
      const state = entityById(id);
      state.binding = scriptBinding;
      state.script = scriptProxy(state, scriptBinding.global);
    },
    setTick,
    applyChange,
    installLibrary,
    start(id): void {
      const state = entityById(id);
      trace.push({ type: "start", ship: id, tick });
      withShip(id, () => {
        binding(state).start();
      });
    },
    wakeIfDue(id): void {
      const state = entityById(id);
      const wake = state.wakeTime;
      if (!(wake > 0) || !(clock.adjustedSeconds > wake)) {
        return;
      }
      // ShipEntity.update: clear first, then fire the event.
      state.wakeTime = 0;
      trace.push({ type: "wake", ship: id, tick, wakeTimeWritten: wake });
      if (isFn(binding(state).global.aiAwoken)) {
        withShip(id, () => {
          binding(state).wake();
        });
      }
    },
    inject(id, op, perform): void {
      entityById(id);
      trace.push({ type: "inject", ship: id, tick, op });
      withShip(id, perform);
    },
    deliver(from, to, name, args): void {
      deliverTo(from, entityById(to), name, args);
    },
    controller: (id) => entityById(id).controller,
    describe: (value) => describe(value),
    withShip,
    engineDraw: (id, site) => engineDraw(entityById(id), site),
  };
}
