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
 * - The legal status (plan 25-04): `ship.setBounty(value, reason)` reaches any
 *   ship and the `bounty` setter refuses any value but 0 for a police ship
 *   (`ShipEntity.m:7102-7118`), the player excepted from neither
 *   (`PlayerEntity.m:5982-6040`); both convert with `JS_ValueToInt32`, whose
 *   result on Oolite's engine was measured as the nearest integer, halves up
 *   (plan 25-02). The call or set is recorded on the ship that is marked, not
 *   on the ship whose script marks it. The fines mark is
 *   `ShipEntity.m:12429-12440`. The engine's own update, which cleans a marked
 *   police ship (`:2141-2150`), is not run.
 * - A station in a group (plan 25-04) is its leader and its first ship; any
 *   other shape is refused when the host is made. A station whose facts name no
 *   script is passive: it receives no event, and its script answers only the
 *   role it takes the player for and that it paid no pirate.
 * - A station whose facts name a script runs it (plan 25-06). It must lead a
 *   group, as every station does (`StationEntity.m:649-651`). Oolite has two
 *   alert values: the script reads the raw level (`OOJSStation.m:250-251`), and
 *   only `increaseAlertLevel` and `decreaseAlertLevel` ask the computed
 *   condition (`:531-564`, `ShipEntity.m:12868-12877`). The three launch calls
 *   are recorded and answered from the facts; no ship appears. The hit on a main
 *   station itself (mark, police launch, `StationEntity.m:1116-1157`) is engine
 *   code and is not run: a scenario injects the events that follow from it.
 * - `messageTime` (`ShipEntity.m:12391-12395`, `:2224-2228`): 6 s after a
 *   broadcast in range of the player, read by the distress call's gate.
 */

import {
  MAX_DEFENSE_TARGETS,
  type AiValue,
  type EvalKind,
  type FactChange,
  type GroupFacts,
  type InjectionOp,
  type ShipFacts,
  type StationFacts,
  type StationScriptFacts,
  type TraceEntry,
  type WorldFacts,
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

/** A wormhole a ship opened (`WormholeEntity.m:144-186`, `:283-292`). */
interface WormholeInfo {
  readonly label: string;
  readonly position: readonly [number, number, number];
  readonly destination: number;
  readonly arrivalTime: number;
  expiryTime: number;
  witchMass: number;
}

interface EntityState {
  readonly id: number;
  readonly ship: ShipFacts | null;
  readonly station: StationFacts | null;
  readonly wormhole: WormholeInfo | null;
  /** Gone from the universe (into a wormhole): no wake, no scanner contact. */
  removed: boolean;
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
  /** When the player last heard this ship (`messageTime` counts down from it). */
  heardAt: number | null;
  /** `_lightsActive` (`ShipEntity.m:258`): on for every new ship. */
  lightsActive: boolean;
  /** A scripted station's raw `alertLevel`, 1 to 3; unused for any other entity. */
  alertLevel: number;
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

/** `STATION_ALERT_LEVEL_GREEN` and `_RED` (`StationEntity.h:35-39`). */
const ALERT_GREEN = 1;
const ALERT_RED = 3;

/** `MAX_ESCORTS` (`ShipEntity.h:76`). */
const MAX_ESCORTS = 16;

/** `messageTime` after a message the player hears (`ShipEntity.m:12394`), s. */
const MESSAGE_SECONDS = 6;

/**
 * `JS_ValueToInt32` of Oolite's SpiderMonkey for a non-negative number: the
 * nearest integer, halves up (measured in plan 25-02: 7 x 4/5 is 6). Negative
 * fractions were not measured and are the caller's to refuse. Not the `| 0` of
 * `populator-host.ts`, which truncates.
 */
export function nearestInt32(value: number): number {
  return Math.floor(value + 0.5);
}

/** Members every JS object answers through its prototype; never inventoried. */
const OBJECT_MEMBERS = new Set([
  "valueOf",
  "constructor",
  "hasOwnProperty",
  "toJSON",
  "then",
]);

/** What an NPC's `ship.script` holds for the AI: no event handler. */
const DEFAULT_SHIP_SCRIPT: Readonly<Record<string, unknown>> = Object.freeze({
  name: "oolite-default-ship-script",
});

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
  /** Ids of the ships and stations that run a role AI, ascending. */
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
  /** Record `op` and write `value` into ship `id`'s `oolite_intership` as ship `by`. */
  writeIntership(
    id: number,
    op: InjectionOp,
    by: number,
    key: string,
    value: unknown,
  ): void;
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
  const allGroups: GroupState[] = [];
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
      return {
        ref: entity.wormhole?.label ?? `#${String(entity.id)}`,
      };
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

  /**
   * Enter `state`'s script. A scripted station's state is recorded when the
   * outermost entry into it ends, not for an event inside its own evaluation.
   */
  function enterScript<T>(state: EntityState, fn: () => T): T {
    const result = withShip(state.id, fn);
    if (state.station?.script !== undefined && !stack.includes(state.id)) {
      const target = state.target;
      trace.push({
        type: "stationState",
        ship: state.id,
        tick,
        alertLevel: state.alertLevel,
        target: target !== null && isValidTarget(target) ? target.id : null,
        defenseTargets: defenseTargetsOf(state)
          .map((t) => t.id)
          .sort((a, b) => a - b),
        wakeTime: state.wakeTime,
      });
    }
    return result;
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
    enterScript(to, () => {
      binding.invoke(name, args);
    });
  }

  // --- entities ------------------------------------------------------------

  /** `isValidTarget:` (`ShipEntity.m:8638-8656`); a wormhole is `CLASS_WORMHOLE`. */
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

  /**
   * `_defenseTargets`, an `OOWeakSet`: a ship that left the universe is not in
   * it (`compact`, `OOWeakSet.m:129-142, 214-231`). It is a set, so the order in which a
   * script sees it means nothing; here it is the order of the additions.
   */
  function defenseTargetsOf(state: EntityState): EntityState[] {
    state.defenseTargets = state.defenseTargets.filter((t) => !t.removed);
    return state.defenseTargets;
  }

  /** `addDefenseTarget:` (`ShipEntity.m:9669-9685`): a ship, once, at most 24. */
  function addDefenseTarget(state: EntityState, value: unknown): void {
    const target = isRecord(value) ? byProxy.get(value) : undefined;
    if (target === undefined || target.wormhole !== null) {
      return;
    }
    const known = defenseTargetsOf(state);
    if (known.length < MAX_DEFENSE_TARGETS && !known.includes(target)) {
      known.push(target);
    }
  }

  function addTarget(state: EntityState, target: EntityState): void {
    if (target === state) {
      return;
    }
    state.target = target;
    deliverTo(current()?.id ?? state.id, state, "shipTargetAcquired", [
      target.proxy,
    ]);
  }

  /**
   * `noteLostTarget` (`ShipEntity.m:8774-8797`). The event is recorded as
   * sent by the ship whose script cleared the target (the ship itself, or a
   * leader standing its escorts down).
   */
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
    deliverTo(current()?.id ?? state.id, state, "shipTargetLost", [
      argument?.proxy ?? null,
    ]);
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
    const facts = state.ship ?? state.station ?? state.wormhole;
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
    const answer = ship.ship.engine.dockingInstructions;
    if (answer !== undefined) {
      // The scenario's answer for a queue branch (`StationEntity.m:380-396`
      // builds the dictionary; speed and range are floats).
      return {
        destination: vec(answer.destination),
        speed: Math.fround(answer.speed),
        range: Math.fround(answer.range),
        station: station.proxy,
        match_rotation: false,
        docking_stage: answer.docking_stage,
        ai_message: answer.ai_message,
      };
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

  // --- vectors, scanner, course, witchspace (plan 23-07) ------------------

  /**
   * An entity's orientation, for the `vector*` reads. Only identity and half
   * turns (`w` of 0 or 1) are accepted: they are their own inverse, so the
   * result does not depend on which side of Oolite's quaternion convention
   * `rotate` takes.
   */
  function orientationOf(
    state: EntityState,
    what: string,
  ): readonly [number, number, number, number] | null {
    const q = state.ship?.orientation ?? state.station?.orientation;
    if (q === undefined || (Math.abs(q[0]) !== 1 && q[0] !== 0)) {
      miss(`${what} (no identity or half-turn orientation fact)`);
      return null;
    }
    return q;
  }

  function axis(
    state: EntityState,
    what: string,
    local: readonly [number, number, number],
  ): StubVector3D | undefined {
    const q = orientationOf(state, what);
    return q === null ? undefined : rotate(q, local);
  }

  function factOrMiss<T>(value: T | undefined, what: string): T | undefined {
    if (value === undefined) {
      miss(what);
    }
    return value;
  }

  function liveEntities(): EntityState[] {
    return [...entities.values()].filter((s) => !s.removed);
  }

  /**
   * `checkScanner` / `checkScannerIgnoringUnpowered` (`ShipEntity.m:8448-8526`):
   * the z-chain walk, first towards lower z (nearest z first) while within
   * `scannerRange` in z, then towards higher z; a contact counts when its
   * squared distance (a float) is under the squared range. The plain scan
   * keeps only valid targets; the unpowered variant skips rocks and cargo
   * instead. A contact sharing a z with the scanner or another contact would
   * need the z-list's insertion order, which the stub does not hold.
   */
  function scan(state: EntityState, ignoreUnpowered: boolean): EntityState[] {
    const range =
      state.ship?.scannerRange ?? state.station?.script?.scannerRange;
    if (range === undefined) {
      miss("station.checkScanner");
      return [];
    }
    const here = positionOf(state);
    const range2 = Math.fround(Math.fround(range) * Math.fround(range));
    const ships = liveEntities().filter((s) => {
      if (s === state || (s.ship === null && s.station === null)) {
        return false;
      }
      if (ignoreUnpowered) {
        const cls = s.ship?.scanClass ?? s.station?.scanClass;
        return cls !== "CLASS_ROCK" && cls !== "CLASS_CARGO";
      }
      return true;
    });
    const zOf = (s: EntityState): number => positionOf(s).z;
    const window = ships.filter((s) => Math.abs(zOf(s) - here.z) < range);
    const zs = new Set<number>([here.z]);
    for (const s of window) {
      if (zs.has(zOf(s))) {
        miss("checkScanner (two entities share a z)");
      }
      zs.add(zOf(s));
    }
    const below = window
      .filter((s) => zOf(s) < here.z)
      .sort((a, b) => zOf(b) - zOf(a));
    const above = window
      .filter((s) => zOf(s) > here.z)
      .sort((a, b) => zOf(a) - zOf(b));
    const found = [...below, ...above].filter(
      (s) =>
        (ignoreUnpowered || isValidTarget(s)) &&
        Math.fround(here.squaredDistanceTo(positionOf(s))) < range2,
    );
    if (found.length > 64) {
      miss("checkScanner (more than MAX_SCAN_NUMBER contacts)");
    }
    return found;
  }

  function collisionRadiusOf(state: EntityState): number | undefined {
    if (state.station !== null) {
      return state.station.collisionRadius;
    }
    return factOrMiss(
      state.ship?.collisionRadius,
      `ship.collisionRadius #${String(state.id)} (no fact)`,
    );
  }

  /**
   * `hazardOnRouteFromEntity:toDistance:fromPoint:` (`Universe.m:5317-5376`),
   * the answer of `checkCourseToDestination` (`OOJSShip.m:3670-3682`): the
   * first collidable entity whose centre lies within 1.1 x the summed radii
   * of the course to the destination, short of the desired range. Planet,
   * sun, stations and ships are collidable; more than one hazard would need
   * the universe's sorted order and is refused.
   */
  function hazardOnRoute(state: EntityState): unknown {
    const p1 = positionOf(state);
    const v1 = state.destination.subtract(p1);
    const nearest = v1.magnitude() - state.desiredRange;
    if (nearest < 0) {
      return null;
    }
    const f1 =
      v1.x !== 0 || v1.y !== 0 || v1.z !== 0
        ? v1.direction()
        : new StubVector3D(0, 0, 1);
    const others: {
      proxy: unknown;
      position: StubVector3D;
      radius: () => number | undefined;
    }[] = [];
    for (const s of liveEntities()) {
      if (s !== state && s.wormhole === null) {
        others.push({
          proxy: s.proxy,
          position: positionOf(s),
          radius: () => collisionRadiusOf(s),
        });
      }
    }
    for (const [proxy, item] of [
      [planet, facts.planet],
      [sun, facts.sun],
    ] as const) {
      if (item !== null) {
        others.push({
          proxy,
          position: vec(item.position),
          radius: () => item.radius,
        });
      }
    }
    const hazards: unknown[] = [];
    for (const other of others) {
      const epos = other.position.subtract(p1);
      const forward = epos.dot(f1);
      if (forward > 0 && forward < nearest) {
        const own = collisionRadiusOf(state);
        const theirs = other.radius();
        if (own === undefined || theirs === undefined) {
          return null;
        }
        const cr = 1.1 * (theirs + own);
        const p0 = p1.add(f1.multiply(forward)).subtract(other.position);
        if (p0.squaredMagnitude() < cr * cr) {
          hazards.push(other.proxy);
        }
      }
    }
    if (hazards.length > 1) {
      miss("checkCourseToDestination (several hazards)");
    }
    return hazards[0] ?? null;
  }

  /** `C fuel` in tenths of a light year (`ship.fuel` is `fuel / 10`). */
  function fuelTenths(f: ShipFacts): number {
    return Math.round(f.fuel * 10);
  }

  /**
   * `checkShipsInVicinityForWitchJumpExit` (`ShipEntity.m:12498-12530`): a
   * ship (stations included) within scanner range whose `0.1 * mass` exceeds
   * the squared distance blocks the jump. Two blockers would need the sorted
   * entity order and are refused.
   */
  function witchspaceBlocker(state: EntityState): EntityState | null {
    const here = positionOf(state);
    const k = Math.fround(0.1);
    const blockers: EntityState[] = [];
    for (const s of liveEntities()) {
      if (s === state || (s.ship === null && s.station === null)) {
        continue;
      }
      const d2 = Math.fround(here.squaredDistanceTo(positionOf(s)));
      if (d2 >= Math.fround(SCANNER_MAX_RANGE * SCANNER_MAX_RANGE)) {
        continue;
      }
      const mass = factOrMiss(
        s.ship?.mass ?? s.station?.mass,
        `mass #${String(s.id)} (no fact; blocker test)`,
      );
      if (mass !== undefined && Math.fround(k * Math.fround(mass)) > d2) {
        blockers.push(s);
      }
    }
    if (blockers.length > 1) {
      miss("exitSystem (several witchspace blockers)");
    }
    return blockers[0] ?? null;
  }

  let wormholeCount = 0;
  const wormholes: EntityState[] = [];

  /** `wormholeEscorts` (`ShipEntityAI.m:609-633`). */
  function wormholeEscorts(state: EntityState): void {
    const whole = primaryTarget(state);
    if (whole === null || whole.wormhole === null) {
      return;
    }
    const group = state.escortGroup;
    if (group !== null) {
      for (const escort of group.members.filter((s) => s !== state)) {
        addTarget(escort, whole);
        deliverTo(state.id, escort, "wormholeSuggested", [whole.proxy]);
      }
    }
    state.escortGroup = null;
  }

  /** `wormholeGroup` (`ShipEntityAI.m:1424-1437`). */
  function wormholeGroup(state: EntityState): void {
    const whole = primaryTarget(state);
    if (whole === null || whole.wormhole === null) {
      return;
    }
    for (const member of [...(state.group?.members ?? [])]) {
      addTarget(member, whole);
      deliverTo(state.id, member, "wormholeSuggested", [whole.proxy]);
    }
  }

  /**
   * `suckInShip:` (`WormholeEntity.m:236-296`) for a ship at the wormhole:
   * the mass joins the wormhole, the expiry is recomputed and capped, the ship
   * leaves the universe and `shipWillEnterWormhole` is delivered to it.
   */
  function suckInShip(whole: EntityState, ship: EntityState): boolean {
    const w = whole.wormhole;
    const f = ship.ship;
    if (w === null || f === null || f.status === "STATUS_ENTERING_WITCHSPACE") {
      return false;
    }
    const now = clock.adjustedSeconds;
    if (now > w.expiryTime) {
      return false;
    }
    if (positionOf(ship).distanceTo(vec(w.position)) > 0) {
      miss("suckInShip (ship away from the wormhole)");
      return false;
    }
    const mass = factOrMiss(f.mass, `ship.mass #${String(ship.id)} (no fact)`);
    if (mass === undefined) {
      return false;
    }
    w.witchMass += mass;
    w.expiryTime = now + w.witchMass / 4000;
    if (w.expiryTime > w.arrivalTime) {
      w.expiryTime = w.arrivalTime - 1;
    }
    f.status = "STATUS_ENTERING_WITCHSPACE";
    ship.removed = true;
    deliverTo(ship.id, ship, "shipWillEnterWormhole", []);
    return true;
  }

  /**
   * `exitSystem([id])` (`OOJSShip.m:3048-3074`) through
   * `performHyperSpaceExitReplace:toSystem:` (`ShipEntityAI.m:2392-2449`), in
   * the C's order: no motor, already leaving, no destination within
   * `0.1 * fuel` (clamped to 7 ly; `Universe.m:7586-7605`, the system's
   * neighbours by id), a blocker (`shipWitchspaceBlocked` to the caller
   * itself, `false`), the destination (`ranrot_rand() % n` at
   * `ShipEntityAI.m:2433` when none is given and more than one is in range;
   * an unlisted one returns `false`). Then the fuel, the wormhole
   * (`WormholeEntity.m:144-186`) and `enterWormhole:replacing:NO`
   * (`ShipEntity.m:11735-11763`): the wormhole becomes the target, escorts
   * are wormholed when more than one, and the ship is sucked in.
   */
  function exitSystem(state: EntityState, args: readonly unknown[]): boolean {
    const f = state.ship;
    if (f === null) {
      return false;
    }
    let systemID = -1;
    if (args.length > 0) {
      const raw = Number(args[0]);
      systemID = Number.isFinite(raw) ? Math.trunc(raw) : 0;
      if (systemID < 0 || systemID > 255) {
        miss("ship.exitSystem (bad system id: a JS error)");
        return false;
      }
    }
    if (!f.hasHyperspaceMotor || f.status === "STATUS_ENTERING_WITCHSPACE") {
      return false;
    }
    const range = Math.min(Math.fround(Math.fround(0.1) * fuelTenths(f)), 7);
    const destinations = [...facts.system.neighbours]
      .filter(
        (n) =>
          n.distance <= range &&
          (n.id !== facts.system.id || facts.system.isInterstellarSpace),
      )
      .sort((a, b) => a.id - b.id);
    if (destinations.length === 0) {
      return false;
    }
    const blocker = witchspaceBlocker(state);
    if (blocker !== null) {
      state.foundTarget = blocker;
      deliverTo(state.id, state, "shipWitchspaceBlocked", [blocker.proxy]);
      return false;
    }
    let chosen: (typeof destinations)[number] | undefined;
    if (systemID === -1) {
      let i = 0;
      if (destinations.length > 1) {
        i =
          engineDraw(state, "src/Core/Entities/ShipEntityAI.m:2433") %
          destinations.length;
      }
      chosen = destinations[i];
    } else {
      chosen = destinations.find((n) => n.id === systemID);
    }
    if (chosen === undefined) {
      return false;
    }
    const dist = Math.fround(chosen.distance);
    f.fuel = Math.trunc(fuelTenths(f) - 10 * dist) / 10;
    const now = clock.adjustedSeconds;
    const travel = Math.max(chosen.distance, 0.1) ** 2 * 3600;
    const info: WormholeInfo = {
      label: `wormhole:${String((wormholeCount += 1))}`,
      position: [f.position[0], f.position[1], f.position[2]],
      destination: chosen.id,
      arrivalTime: now + travel,
      expiryTime: now + 200000 / 4000,
      witchMass: 200000,
    };
    if (info.expiryTime > info.arrivalTime) {
      info.expiryTime = info.arrivalTime - 1;
    }
    const whole = newState(-wormholeCount, null, null, info);
    wormholes.push(whole);
    // enterWormhole:replacing:NO
    addTarget(state, whole);
    state.foundTarget = whole;
    if (
      (state.escortGroup?.members.filter((s) => s !== state).length ?? 0) > 1
    ) {
      wormholeEscorts(state);
    }
    suckInShip(whole, state);
    return true;
  }

  function isPlayerShip(state: EntityState): boolean {
    return facts.player.ship !== undefined && state.id === facts.player.ship;
  }

  /**
   * The ships that receive a broadcast (`broadcastMessage:`,
   * `ShipEntity.m:12373-12397`). The player runs no AI script, so a message it
   * hears leaves only the sender's `messageTime`.
   */
  function broadcastComms(state: EntityState, message: unknown): void {
    state.commsSent += 1;
    for (const ship of scan(state, false)) {
      if (!isPlayerShip(ship)) {
        deliverTo(state.id, ship, "commsMessageReceived", [
          message,
          state.proxy,
        ]);
      }
    }
    const id = facts.player.ship;
    if (
      id !== undefined &&
      positionOf(state).squaredDistanceTo(positionOf(entityById(id))) <
        SCANNER_MAX_RANGE * SCANNER_MAX_RANGE
    ) {
      state.heardAt = clock.adjustedSeconds;
    }
  }

  /** `messageTime`, counted down per update (`ShipEntity.m:2224-2228`). */
  function messageTimeOf(state: EntityState): number {
    return state.heardAt === null
      ? 0
      : Math.max(0, MESSAGE_SECONDS - (clock.adjustedSeconds - state.heardAt));
  }

  // --- the legal status (plan 25-04) ----------------------------------------

  /** `setBounty:withReasonAsString:` (`ShipEntity.m:7118-7137`): any ship. */
  function writeBounty(state: EntityState, amount: number): void {
    const f = state.ship ?? state.station;
    if (f === null) {
      miss("bounty of a wormhole");
      return;
    }
    // `shipBountyChanged` goes to the marked ship; no role script handles it.
    f.bounty = amount;
  }

  /** `ship.setBounty(value, reason)` (`OOJSShip.m:2808-2832`). */
  function setBountyByCall(state: EntityState, args: readonly unknown[]): void {
    const amount = Number(args[0]);
    if (
      args.length < 2 ||
      typeof args[1] !== "string" ||
      !Number.isFinite(amount) ||
      amount < 0
    ) {
      miss("ship.setBounty (bad arguments: a JS error)");
      return;
    }
    writeBounty(state, nearestInt32(amount));
  }

  /**
   * The `bounty` property's setter (`OOJSShip.m:1340-1347`): a negative value
   * is 0, then `setBounty:withReason:` by script (`ShipEntity.m:7102-7116`),
   * which leaves a police ship at what it has unless the value is 0. The
   * player's override has no class rule (`PlayerEntity.m:5987-5991`).
   */
  function setBountyByProperty(state: EntityState, value: unknown): void {
    const amount = Number(value);
    if (!Number.isFinite(amount)) {
      miss("ship.bounty (non-number write)");
      return;
    }
    const next = amount < 0 ? 0 : nearestInt32(amount);
    const scanClass = state.ship?.scanClass ?? state.station?.scanClass;
    if (scanClass === "CLASS_POLICE" && next !== 0 && !isPlayerShip(state)) {
      return;
    }
    writeBounty(state, next);
  }

  /**
   * `ship.markTargetForFines()` (`OOJSShip.m:3351-3368`): `markForFines` on
   * the current target (`ShipEntity.m:12434-12440`), which answers true only
   * for an offender that is not marked yet.
   */
  function markTargetForFines(state: EntityState): unknown {
    const target = primaryTarget(state);
    if (target === null) {
      return false;
    }
    const f = target.ship;
    if (f === null || f.scanClass === "CLASS_THARGOID") {
      return miss("ship.markTargetForFines (a station or Thargoid target)");
    }
    if (f.markedForFines === true) {
      return false;
    }
    // `legalStatus` (`ShipEntity.m:7146-7153`): a rock has none.
    f.markedForFines = f.scanClass !== "CLASS_ROCK" && f.bounty > 0;
    return f.markedForFines;
  }

  /**
   * `broadcastDistressMessageWithDumping:NO` (`ShipEntityAI.m:681-743`, the
   * JS call's form, `OOJSShip.m:3657-3663`): the unpowered scan, the found
   * target cleared, no primary aggressor ends it, then the `messageTime >
   * 2 * randf()` gate (`:693`, an engine draw), then `distressMessageReceived`
   * to every scanned ship when the sender is clean (bounty 0; every NPC here
   * has a crew). The player gets it like any ship, because the sender runs a
   * JS AI (`:714`, `hasNewAI`), and no AI script of its own handles it.
   */
  function broadcastDistress(state: EntityState): void {
    const scanned = scan(state, true);
    state.foundTarget = null;
    const aggressor = state.aggressor;
    if (aggressor === null) {
      return;
    }
    if (
      messageTimeOf(state) >
      2 * engineDraw(state, "src/Core/Entities/ShipEntityAI.m:693")
    ) {
      return;
    }
    for (const ship of scanned) {
      if ((state.ship?.bounty ?? 0) === 0) {
        deliverTo(state.id, ship, "distressMessageReceived", [
          aggressor.proxy,
          state.proxy,
        ]);
      }
    }
  }

  /** `isEscort` (`ShipEntity.m:6368-6371`): the primary role is in `oolite-escort`. */
  function isEscortShip(state: EntityState): boolean {
    return roleIsInCategory(state.ship?.primaryRole, "oolite-escort") === true;
  }

  /**
   * `setGroup:` (`ShipEntity.m:5975-5989`): leave the old group (unless it is
   * the ship's escort group; a leaving leader clears the leader), join the
   * new one.
   */
  function setGroup(ship: EntityState, group: GroupState | null): void {
    const old = ship.group;
    if (group === old) {
      return;
    }
    if (old !== null && old !== ship.escortGroup) {
      old.remove(ship);
    }
    group?.add(ship);
    ship.group = group;
  }

  /**
   * `acceptAsEscort:` (`ShipEntity.m:11926-11980`) with `canAcceptEscort:`
   * (`:11905-11924`); the plist-AI stack depth test never refuses a JS AI.
   */
  function acceptAsEscort(mother: EntityState, other: EntityState): boolean {
    const m = mother.ship;
    const o = other.ship;
    if (mother === other || m === null || o === null) {
      return false;
    }
    if (m.status !== "STATUS_IN_FLIGHT") {
      return false;
    }
    const canAccept =
      mother.dockingInstructions === null &&
      m.scanClass === o.scanClass &&
      !(m.bounty === 0 && o.bounty !== 0) &&
      !isEscortShip(mother) &&
      isEscortShip(other);
    if (!canAccept) {
      return false;
    }
    const escorts = escortGroupOf(mother);
    if (escorts.contains(other)) {
      return true;
    }
    // A patrol takes the maximum without an escort count of its own
    // (`:11951-11953`); a thargoid mothership is outside the recorded roles.
    if (
      m.maxEscorts === 0 &&
      (m.primaryRole === "police" || m.primaryRole === "hunter")
    ) {
      m.maxEscorts = MAX_ESCORTS;
    }
    if (escorts.members.length - 1 >= m.maxEscorts) {
      return false;
    }
    setGroup(other, escorts);
    if (mother.group === null) {
      setGroup(mother, escorts);
    } else if (mother.group !== escorts) {
      mother.group.add(other);
    }
    // Both run inside the offering escort's `offerToEscort` call.
    const caller = current()?.id ?? other.id;
    deliverTo(caller, mother, "shipAcceptedEscort", [other.proxy]);
    deliverTo(caller, other, "escortAccepted", [mother.proxy]);
    return true;
  }

  /**
   * `suggestEscortTo:` (`ShipEntityAI.m:641-675`), the answer of
   * `offerToEscort` (`OOJSShip.m:3294-3311`). A mother with a legal status
   * would take a `ranrot_rand()`; the scenarios' mothers are clean.
   */
  function suggestEscortTo(state: EntityState, mother: EntityState): boolean {
    if (acceptAsEscort(mother, state)) {
      if ((mother.ship?.bounty ?? 0) > 0 && (state.ship?.bounty ?? 0) <= 0) {
        miss("offerToEscort (a mother with a legal status)");
      }
      if (state.ship !== null) {
        state.ship.owner = mother.id;
      }
      setGroup(state, escortGroupOf(mother));
      return true;
    }
    if (state.ship !== null) {
      state.ship.owner = null;
    }
    deliverTo(state.id, state, "escortRejected", [mother.proxy]);
    return false;
  }

  /**
   * `dockEscorts` (`ShipEntity.m:12104-12136`): each escort (escort array
   * order) leaves the escort group, takes the station target and gets
   * `escortDock` with its delay (1.5 s, then 3 s apart); the escort group
   * is then dropped.
   */
  function dockEscorts(state: EntityState): void {
    const group = state.escortGroup;
    if (group === null || group.members.length <= 1) {
      return;
    }
    let i = 0;
    for (const escort of group.members.filter((s) => s !== state)) {
      const delay = Math.fround(i * 3.0 + 1.5);
      i += 1;
      if (escort.group === group) {
        setGroup(escort, null);
      }
      // `setTargetStation:` (the leader's station target) sets an engine
      // field no script reads; the stub does not hold it.
      deliverTo(state.id, escort, "escortDock", [delay]);
    }
    state.escortGroup = null;
  }

  /** `Ship.roleIsInCategory` (`OOJSShip.m:3956`) over the facts' categories. */
  function roleIsInCategory(role: unknown, category: unknown): unknown {
    const members = facts.roleCategories?.[String(category)];
    if (members === undefined) {
      return miss(
        `Ship.roleIsInCategory(${String(category)}) (no category fact)`,
      );
    }
    return members.includes(String(role));
  }

  /** `ship.threatAssessment(full)`, from the facts' engine answer. */
  function threatAssessment(
    answer: { full: number; quick: number } | undefined,
    full: unknown,
  ): unknown {
    if (answer === undefined) {
      return miss("ship.threatAssessment (no engine answer)");
    }
    return full ? answer.full : answer.quick;
  }

  // --- the station as an actor (plan 25-06) ---------------------------------

  /**
   * `StationEntity hasHostileTarget` (`StationEntity.m:1111-1114`): a target at
   * yellow or red. A passive station keeps its fact.
   */
  function stationHasHostileTarget(
    state: EntityState,
    station: StationFacts,
  ): boolean {
    return station.script === undefined
      ? station.hasHostileTarget
      : primaryTarget(state) !== null && state.alertLevel > ALERT_GREEN;
  }

  /**
   * `ShipEntity alertCondition` (`ShipEntity.m:12868-12877`) of a station in
   * space: never green, and not what the script reads as `alertCondition`.
   */
  function computedCondition(
    state: EntityState,
    station: StationFacts,
    script: StationScriptFacts,
  ): 2 | 3 {
    return stationHasHostileTarget(state, station) ||
      script.energy < script.maxEnergy / 4
      ? 3
      : 2;
  }

  /** `setAlertLevel:signallingScript:YES` (`StationEntity.m:1195-1222`). */
  function setAlertLevel(state: EntityState, level: number): void {
    const next = Math.min(ALERT_RED, Math.max(ALERT_GREEN, level));
    const old = state.alertLevel;
    if (next !== old) {
      state.alertLevel = next;
      deliverTo("engine", state, "alertConditionChanged", [next, old]);
    }
  }

  /** A ship in the launch queue, which the stub does not model. */
  function launchedShip(member: string): Record<string, unknown> {
    const label = `launched:${member}`;
    const proxy = passive(label, {});
    bodies.set(proxy, label);
    return proxy;
  }

  /** What `oolite-stationAI.js` calls on its station. */
  function scriptedStationMethods(
    state: EntityState,
    station: StationFacts,
    script: StationScriptFacts,
  ): Record<string, Fn> {
    const launch = (member: keyof StationScriptFacts["launches"]): unknown => {
      const answer = script.launches[member];
      if (answer === undefined) {
        return miss(`station.${member} (no launch answer)`);
      }
      return answer === "launched" ? launchedShip(member) : null;
    };
    return {
      findNearestStation: () => nearestStation(state)?.proxy ?? null,
      checkScanner: (onlyPowered) =>
        scan(state, Boolean(onlyPowered)).map((s) => s.proxy),
      addDefenseTarget: (value) => {
        addDefenseTarget(state, value);
      },
      requestHelpFromGroup: () => {
        requestHelpFromGroup(state);
      },
      hasEquipmentProviding: (key) =>
        typeof key === "string" && script.equipment.includes(key),
      // `OOJSStation.m:531-564`: both ask the computed condition, not the raw
      // level that they change.
      increaseAlertLevel: () => {
        if (computedCondition(state, station, script) < 3) {
          setAlertLevel(state, state.alertLevel + 1);
        }
      },
      decreaseAlertLevel: () => {
        if (computedCondition(state, station, script) > 1) {
          setAlertLevel(state, state.alertLevel - 1);
        }
      },
      // `StationEntity.m:1400-1403`: without a target it runs `noteLostTarget`
      // and launches nothing; the script only launches with one.
      launchDefenseShip: () =>
        primaryTarget(state) === null
          ? miss("station.launchDefenseShip (no target)")
          : launch("launchDefenseShip"),
      launchPatrol: () => launch("launchPatrol"),
      launchScavenger: () => launch("launchScavenger"),
    };
  }

  /** What only a scripted station answers. */
  function scriptedStationRead(
    state: EntityState,
    script: StationScriptFacts,
    key: string,
  ): unknown {
    switch (key) {
      case "alertCondition":
        return state.alertLevel;
      case "energy":
      case "maxEnergy":
      case "accuracy":
      case "scannerRange":
      case "primaryRole":
        return script[key];
      case "defenseTargets":
        return defenseTargetsOf(state).map((t) => t.proxy);
      case "AIScriptWakeTime":
        return state.wakeTime;
      default:
        return miss(`station.${key}`);
    }
  }

  function stationMethods(
    state: EntityState,
    station: StationFacts,
  ): Record<string, Fn> {
    return {
      threatAssessment: (full) =>
        threatAssessment(station.engine?.threatAssessment, full),
      ...(station.script === undefined
        ? {}
        : scriptedStationMethods(state, station, station.script)),
    };
  }

  function shipMethods(state: EntityState): Record<string, Fn> {
    const facts = state.ship;
    if (facts === null) {
      return state.station === null ? {} : stationMethods(state, state.station);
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
        addDefenseTarget(state, value);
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
      // `ShipCommsMessage` (`OOJSShip.m:2346-2372`): one argument is the
      // broadcast to the ships on the scanner (`ShipEntity.m:12373-12397`).
      // The narrowcast form is not modelled.
      commsMessage: (...args) => {
        if (args.length > 1) {
          miss("ship.commsMessage (narrowcast)");
          return;
        }
        broadcastComms(state, args[0]);
      },
      checkScanner: (onlyPowered) =>
        scan(state, Boolean(onlyPowered)).map((s) => s.proxy),
      checkCourseToDestination: () => hazardOnRoute(state),
      getSafeCourseToDestination: unmodelled("ship.getSafeCourseToDestination"),
      exitSystem: (...args) => exitSystem(state, args),
      // `ShipNotifyGroupOfWormhole` (`OOJSShip.m:3406`): `wormholeEntireGroup`
      // (`ShipEntityAI.m:635-639`).
      notifyGroupOfWormhole: () => {
        wormholeGroup(state);
        wormholeEscorts(state);
      },
      offerToEscort: (mother) => {
        const target = entity(mother);
        if (target === null) {
          return miss("ship.offerToEscort (not a ship: a JS error)");
        }
        return suggestEscortTo(state, target);
      },
      dockEscorts: () => {
        dockEscorts(state);
      },
      broadcastDistressMessage: () => {
        broadcastDistress(state);
      },
      threatAssessment: (full) =>
        threatAssessment(facts.engine.threatAssessment, full),
      setBounty: (...args) => {
        setBountyByCall(state, args);
      },
      markTargetForFines: () => markTargetForFines(state),
      // `ShipPatrolReportIn` (`OOJSShip.m:3329-3349`): it writes only the
      // station's `last_patrol_report_time` and returns nothing.
      patrolReportIn: (value) => {
        if ((entity(value)?.station ?? null) === null) {
          miss("ship.patrolReportIn (not a station: a JS error)");
        }
      },
      // The harness records the call and releases no pod; the port's release
      // is `scheduleNpcDump` (`src/sim/world/npc-dump.ts`).
      dumpCargo: () => undefined,
      // `ShipDamageAssessment` (`OOJSShip.m`): the engine's count of missing
      // supplies (fuel, missiles, damaged equipment), an engine answer.
      damageAssessment: () => {
        const answer = facts.engine.damageAssessment;
        return answer === undefined
          ? miss("ship.damageAssessment (no engine answer)")
          : answer;
      },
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
      case "isPlayer":
        return isPlayerShip(state);
      // No ship in these scenarios carries a cloaking device (`isCloaked`).
      case "isStation":
      case "isPlanet":
      case "isSun":
      case "isWormhole":
      case "isDerelict":
      case "isCloaked":
        return false;
      // NPCs run `oolite-default-ship-script.js`, which defines no AI
      // event handler; the player's ship script is not modelled.
      case "script":
        return isPlayerShip(state)
          ? miss("player.ship.script")
          : DEFAULT_SHIP_SCRIPT;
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
      case "markedForFines":
        return f.markedForFines ?? false;
      case "commodity":
        return factOrMiss(f.commodity, "ship.commodity (no fact)");
      case "owner": {
        const owner = factOrMiss(f.owner, "ship.owner (no fact)");
        return typeof owner === "number" ? entityById(owner).proxy : owner;
      }
      case "lightsActive":
        return state.lightsActive;
      case "position":
        return vec(f.position);
      case "velocity":
        return vec(f.velocity);
      // `cargoSpaceAvailable` (`OOJSShip.m`): capacity less the hold in use.
      case "cargoSpaceAvailable":
        return f.cargoSpaceCapacity - f.cargoSpaceUsed;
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
      case "vectorForward":
        return axis(state, "ship.vectorForward", [0, 0, 1]);
      case "vectorRight":
        return axis(state, "ship.vectorRight", [1, 0, 0]);
      case "vectorUp":
        return axis(state, "ship.vectorUp", [0, 1, 0]);
      case "collisionRadius":
        return collisionRadiusOf(state);
      case "mass":
        return factOrMiss(f.mass, "ship.mass (no fact)");
      case "distanceTravelled":
        return factOrMiss(
          f.distanceTravelled,
          "ship.distanceTravelled (no fact)",
        );
      // `ShipEntity heatInsulation`, read by `conditionSunskimPossible`
      // (`oolite-priorityai.js:1998-2006`); absent, the pristine 1 that every
      // ship starts with (Phase 30, D-05).
      case "heatInsulation":
        return f.heatInsulation ?? 1;
      // Read only by `entityCommsParams` (`oolite-priorityai.js:795-836`),
      // whose result feeds the stub `expandDescription` alone.
      case "shipClassName":
        return f.name;
      case "shipUniqueName":
        return "";
      case "crew":
        return [];
      default:
        if (state.extra.has(key)) {
          return state.extra.get(key);
        }
        return miss(`ship.${key}`);
    }
  }

  /**
   * The script of a station that runs no AI here (plan 25-04). Oolite's has
   * started and has decided what it takes the player for, so a patrol copies
   * the role without a draw (`oolite-priorityai.js:1179-1188`); every other
   * member is unmodelled: a scenario that needs one runs the station's script.
   */
  const PASSIVE_STATION_SCRIPT = passive("station.AIScript", {
    oolite_intership: passive("station.AIScript.oolite_intership", {
      oolite_player_role: "player-unknown",
      // `conditionLosingCombat` asks the leader (`:1638`). A ship writes it only
      // on itself when it pays a pirate (`:3460`), which no station does.
      cargodemandpaid: undefined,
    }),
  });

  /** A read-only object whose other members and writes land in `missing`. */
  function passive(
    label: string,
    members: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> {
    return new Proxy<Record<string, unknown>>(
      {},
      {
        get(_target, key): unknown {
          if (typeof key === "symbol" || OBJECT_MEMBERS.has(key)) {
            return undefined;
          }
          return Object.hasOwn(members, key)
            ? members[key]
            : miss(`${label}.${key}`);
        },
        set(_target, key): boolean {
          miss(`${label}.${String(key)} (write)`);
          return true;
        },
        deleteProperty(_target, key): boolean {
          miss(`${label}.${String(key)} (delete)`);
          return true;
        },
      },
    );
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
        return f[key];
      case "hasHostileTarget":
        return stationHasHostileTarget(state, f);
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
      case "vectorForward":
        return axis(state, "station.vectorForward", [0, 0, 1]);
      case "vectorRight":
        return axis(state, "station.vectorRight", [1, 0, 0]);
      case "vectorUp":
        return axis(state, "station.vectorUp", [0, 1, 0]);
      case "mass":
        return factOrMiss(f.mass, "station.mass (no fact)");
      case "group":
        return (
          state.group?.proxy ?? miss("station.group (no group in the facts)")
        );
      // A station does not fly (no `max_flight_speed`); read for every member
      // of a group (`oolite-priorityai.js:747`).
      case "maxSpeed":
        return 0;
      case "AIScript":
        return f.script === undefined
          ? PASSIVE_STATION_SCRIPT
          : (state.script ?? miss("station.AIScript (not bound)"));
      default:
        return f.script === undefined
          ? miss(`station.${key}`)
          : scriptedStationRead(state, f.script, key);
    }
  }

  /** A wormhole as a script reads it (`OOJSWormhole.m:55-160`). */
  function wormholeRead(state: EntityState, key: string): unknown {
    const w = state.wormhole;
    if (w === null) {
      return miss(`wormhole.${key}`);
    }
    switch (key) {
      case "isWormhole":
      case "isValid":
      case "isInSpace":
        return true;
      case "isShip":
      case "isStation":
      case "isPlanet":
      case "isSun":
      case "isPlayer":
        return false;
      case "position":
        return vec(w.position);
      case "expiryTime":
        return w.expiryTime;
      case "arrivalTime":
        return w.arrivalTime;
      case "destination":
        return w.destination;
      case "origin":
        return facts.system.id;
      case "scanClass":
        return "CLASS_WORMHOLE";
      // Ship properties a wormhole (an Entity) does not have.
      case "target":
      case "hasHostileTarget":
        return undefined;
      default:
        return miss(`wormhole.${key}`);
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
        const value = Reflect.get(target, key) as unknown;
        const caller = current();
        if (
          typeof key === "string" &&
          isFn(value) &&
          caller !== null &&
          caller !== owner
        ) {
          // Another ship's script calls this ship's handler directly (as
          // `noteDistraction` does, `oolite-priorityai.js:1062-1074`): the
          // call runs synchronously inside the caller, as an event to the
          // owner with its nesting depth.
          return (...args: unknown[]): unknown => {
            trace.push({
              type: "event",
              from: caller.id,
              to: owner.id,
              name: key,
              args: args.map((arg) => describe(arg)),
              depth: stack.length,
            });
            return enterScript(owner, () => Reflect.apply(value, target, args));
          };
        }
        return value;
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
    const kind =
      state.ship !== null
        ? "ship"
        : state.station !== null
          ? "station"
          : "wormhole";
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
            : kind === "station"
              ? stationRead(state, key)
              : wormholeRead(state, key);
        },
        set(_target, key, value: unknown): boolean {
          if (typeof key === "symbol") {
            return false;
          }
          if (kind === "wormhole") {
            miss(`wormhole.${key} (write)`);
            return true;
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
            case "bounty":
              setBountyByProperty(state, value);
              break;
            case "lightsActive":
              state.lightsActive = Boolean(value);
              break;
            case "primaryRole":
              // `OOJSShip.m:1249-1258`: the player's role is read-only.
              if (
                state.ship === null ||
                isPlayerShip(state) ||
                typeof value !== "string"
              ) {
                miss("ship.primaryRole (write: no NPC ship or no string)");
              } else {
                state.ship.primaryRole = value;
              }
              break;
            case "group": {
              // `kShip_group` (`OOJSShip.m:1419-1425`): a group or null goes
              // through `setGroup:` (`ShipEntity.m:5975-5989`).
              const group = isRecord(value)
                ? groupsByProxy.get(value)
                : undefined;
              if (group !== undefined) {
                setGroup(state, group);
              } else if (value === null) {
                setGroup(state, null);
              } else {
                miss("ship.group (not a group)");
              }
              break;
            }
            default:
              if (state.station?.script !== undefined) {
                miss(`station.${key} (write)`);
              } else {
                state.extra.set(key, value);
              }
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
    allGroups.push(group);
    return group;
  }

  function newState(
    id: number,
    ship: ShipFacts | null,
    station: StationFacts | null,
    wormhole: WormholeInfo | null = null,
  ): EntityState {
    const state: EntityState = {
      id,
      ship: ship === null ? null : structuredClone(ship),
      station: station === null ? null : structuredClone(station),
      wormhole,
      removed: false,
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
      heardAt: null,
      lightsActive: true,
      alertLevel: station?.script?.alertLevel ?? ALERT_GREEN,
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

  /**
   * Refuse a station group Oolite cannot have: a station without a group leads
   * its own (`StationEntity.m:649-651`), and becoming the leader made it the
   * first ship (`OOShipGroup.m:159-168`).
   */
  function checkStationGroup(g: GroupFacts): void {
    const stations = g.ships.filter((id) => entityById(id).station !== null);
    const [first] = stations;
    if (g.leader !== null && entityById(g.leader).station !== null) {
      if (g.ships[0] !== g.leader) {
        throw new Error(
          `group ${String(g.id)}: its leader, station #${String(g.leader)}, is not its first ship`,
        );
      }
    } else if (first !== undefined) {
      throw new Error(
        `group ${String(g.id)}: station #${String(first)} is a member but not its leader`,
      );
    }
    if (stations.length > 1) {
      throw new Error(`group ${String(g.id)}: more than one station`);
    }
    if (first !== undefined && entityById(first).station?.group !== g.id) {
      throw new Error(
        `group ${String(g.id)}: its station #${String(first)} does not name it as its group`,
      );
    }
  }

  /**
   * Refuse a scripted station without its group, which every station has
   * (`StationEntity.m:649-651`) and its script reads, and one whose fact
   * `hasHostileTarget` is not what its target and level give.
   */
  function checkStationScript(state: EntityState, station: StationFacts): void {
    if (state.group === null) {
      throw new Error(
        `station #${String(state.id)}: it runs a script and leads no group`,
      );
    }
    if (station.hasHostileTarget !== stationHasHostileTarget(state, station)) {
      throw new Error(
        `station #${String(state.id)}: hasHostileTarget is not what its target and alert level give`,
      );
    }
  }

  function applyFacts(): void {
    const groups = new Map<number, GroupState>();
    for (const g of facts.groups as readonly GroupFacts[]) {
      checkStationGroup(g);
      const group = makeGroup(`group:${String(g.id)}`, g.name, null);
      group.members = g.ships.map(entityById);
      group.leader = g.leader === null ? null : entityById(g.leader);
      groups.set(g.id, group);
    }
    for (const state of entities.values()) {
      const id = state.ship?.group ?? state.station?.group ?? null;
      if (id !== null) {
        const group = groups.get(id);
        if (group === undefined) {
          throw new Error(
            `${state.ship === null ? "station" : "ship"} #${String(state.id)}: no facts group ${String(id)}`,
          );
        }
        if (state.station !== null && group.leader !== state) {
          throw new Error(
            `station #${String(state.id)}: it does not lead its group ${String(id)} as first ship`,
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
      if (state.station?.script !== undefined) {
        state.defenseTargets =
          state.station.script.defenseTargets.map(entityById);
        checkStationScript(state, state.station);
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
      // A sun that has not gone and is not going nova (`OOJSSun.m`); Wegolite
      // has no nova space (a recorded cut).
      ...(label === "sun" ? { hasGoneNova: false, isGoingNova: false } : {}),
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
  const ownSystem = (other: unknown): boolean =>
    isRecord(other) && other.systemID === facts.system.id;
  const info: Record<string, unknown> = readOnly("system.info", {
    systemID: facts.system.id,
    government: facts.system.government,
    economy: facts.system.economy,
    systemsInRange: (range: unknown) =>
      facts.system.neighbours
        .filter((n) => n.distance <= Number(range ?? 7))
        .map(neighbourInfo),
    distanceToSystem: (other: unknown) =>
      ownSystem(other)
        ? 0
        : (neighbourOf(other)?.distance ??
          miss("system.info.distanceToSystem(unknown)")),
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
    /**
     * `SystemLocationFromCode` (`OOJSSystem.m:880-903`): the engine draws a
     * random point in the code's region (`Universe.m:1783-1830`); the stub
     * answers with the scenario's recorded point for the code.
     */
    locationFromCode: (code: unknown) => {
      const at = facts.system.locations?.[String(code)];
      return at === undefined
        ? miss(`system.locationFromCode(${String(code)}) (no location fact)`)
        : vec(at);
    },
    // `kSystem_wormholes` (`OOJSSystem.m`): the wormholes open in the system.
    get wormholes(): unknown[] {
      return wormholes.map((w) => w.proxy);
    },
  });

  /**
   * `System.infoForSystem(galaxy, id)` (`OOJSSystem.m:1155-1180`): the ids go
   * through `JS_ValueToInt32` (so `null` reads as system 0); the stub answers
   * for this system and its listed neighbours.
   */
  function infoForSystem(galaxy: unknown, id: unknown): unknown {
    const toInt = (value: unknown): number => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.trunc(n) : 0;
    };
    if (toInt(galaxy) !== 0) {
      return miss("System.infoForSystem (another galaxy)");
    }
    const systemID = toInt(id);
    if (systemID === facts.system.id) {
      return info;
    }
    const neighbour = facts.system.neighbours.find((n) => n.id === systemID);
    return neighbour === undefined
      ? miss(`System.infoForSystem(${String(systemID)}) (not in the facts)`)
      : neighbourInfo(neighbour);
  }

  const player = readOnly("player", {
    roleWeights: facts.player.roleWeights,
    score: facts.player.score,
    // The commander's name, read only by `entityCommsParams` for the
    // player (`oolite-priorityai.js:795-836`), whose result feeds the stub
    // `expandDescription` alone (plan 23-10).
    name: "Jameson",
    ...(facts.player.ship === undefined
      ? {}
      : { ship: entityById(facts.player.ship).proxy }),
    // `player.bounty` (`OOJSPlayer.m:269-270`) is the same figure as
    // `player.ship.bounty`: the player object carries its legal status.
    get bounty(): unknown {
      return facts.player.ship === undefined
        ? miss("player.bounty (no player ship)")
        : entityById(facts.player.ship).proxy.bounty;
    },
  });

  class AiVector3D extends StubVector3D {
    public static randomDirection(): undefined {
      return miss("Vector3D.randomDirection");
    }

    /**
     * `VectorStaticRandom` (`OOJSVector.m:1183-1195`): the engine draws a
     * point in the ball of radius `maxLength`, 1 by default
     * (`OOHPVectorRandomSpatial`, `randf()`), read by
     * `configurationSetDestinationToSunskimEnd` (`oolite-priorityai.js:4652`).
     * The stub answers with the scenario's recorded vector
     * (`facts.system.randomVector`), as `locationFromCode` answers its point;
     * a length argument is not modelled.
     */
    public static random(...args: unknown[]): StubVector3D | undefined {
      const at = facts.system.randomVector;
      if (args.length > 0) return miss("Vector3D.random(maxLength)");
      return at === undefined
        ? miss("Vector3D.random() (no randomVector fact)")
        : vec(at);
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
    Ship: readOnly("Ship", { roleIsInCategory }),
    System: readOnly("System", { infoForSystem }),
    Timer: unmodelled("Timer"),
    // The stub does not expand: the template itself is the message, so a
    // trace names which template was sent and never holds expanded text.
    expandDescription: (template: unknown) => String(template),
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
    if (fields.status === "STATUS_DEAD" || fields.status === "STATUS_DOCKED") {
      // Killed or docked: the entity leaves the universe and is released,
      // so every group's weak reference to it reads nil (`OOShipGroup.m:146-157`,
      // the member enumerators skip it).
      state.removed = true;
      for (const group of allGroups) {
        group.remove(state);
      }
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
        .filter(
          (s) =>
            (s.ship !== null && s.ship.role !== "none") ||
            s.station?.script !== undefined,
        )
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
      enterScript(state, () => {
        binding(state).start();
      });
    },
    wakeIfDue(id): void {
      const state = entityById(id);
      const wake = state.wakeTime;
      // A ship that left the universe is no longer updated.
      if (state.removed || !(wake > 0) || !(clock.adjustedSeconds > wake)) {
        return;
      }
      // ShipEntity.update: clear first, then fire the event.
      state.wakeTime = 0;
      trace.push({ type: "wake", ship: id, tick, wakeTimeWritten: wake });
      if (isFn(binding(state).global.aiAwoken)) {
        enterScript(state, () => {
          binding(state).wake();
        });
      }
    },
    inject(id, op, perform): void {
      entityById(id);
      trace.push({ type: "inject", ship: id, tick, op });
      withShip(id, perform);
    },
    writeIntership(id, op, by, key, value): void {
      const shared = entityById(id).intership;
      entityById(by);
      if (shared === null) {
        throw new Error(`ship #${String(id)} has no oolite_intership yet`);
      }
      trace.push({ type: "inject", ship: id, tick, op });
      withShip(by, () => {
        shared[key] = value;
      });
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
