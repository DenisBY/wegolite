// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law functions against the oracle (Phase 25 plan 25-07): every recorded
 * `eval` of a ported law condition, behaviour or configuration over the
 * police, hunter and defence fixtures is replayed from its recorded entry
 * state (`./eval-replay.ts`), in Wegolite's frame (`./pirate-replay.ts`), and
 * compared with the oracle's own record of it:
 *
 * - the result of a condition and the draws in order;
 * - the parameter writes and the cache entries the walk's next behaviour
 *   found;
 * - the ship sets in order (target, destination in Oolite's frame, desired
 *   range and speed, lamps, primary role);
 * - the control calls as they returned, the comms, the defense targets, the
 *   wake and the handler set.
 *
 * The component names the tree whose constants the entry recorded
 * (`treeForEntry`), and the view holds what the trace left before the eval:
 * targets, bounties, fine marks, roles, escorts and group leaders. Every
 * expected value of the sweep comes from the fixtures, recorded by running
 * Oolite's `oolite-priorityai.js` (pin 7437f22); the tables after it hold the
 * boundaries the fixtures do not reach, with values from Oolite's source.
 */

import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
import { LAW_BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours-law.js";
import { LAW_CONDITIONS } from "../../../../src/sim/ai/priority/conditions-law.js";
import { LAW_CONFIGURATIONS } from "../../../../src/sim/ai/priority/configurations-law.js";
import { makePriorityAi } from "../../../../src/sim/ai/priority/engine.js";
import {
  defenseTargets,
  readEntry,
  readSlot,
  setCommsPersonality,
  setCommsRole,
  setLastCommHeard,
  setLastCommSent,
  setLtcacheEntry,
  writeEntry,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { ScanClass } from "../../../../src/sim/world/ids.js";
import type { BodyView, WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  commsClockAt,
  decodeRecorded,
  evalsOf,
  expectedAfter,
  expectedDefense,
  expectedWake,
  handlerNames,
  handlerSetAt,
  handlersAfter,
  leadersBefore,
  loadFixtures,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
  recordedControlCalls,
  replayRecorded,
  replayedControlCalls,
  wakeTickBefore,
  withRecordedLeaders,
} from "./eval-replay.js";
import type {
  EvalEntry,
  IndexedEval,
  OoliteState,
  RecordedReplay,
  ReplayOptions,
} from "./eval-replay.js";
import {
  inWegoliteFrame,
  mirror,
  pirateState,
  restorePirateEntry,
} from "./pirate-replay.js";
import { refId } from "./replay.js";
import type { ReplayCall } from "./replay.js";

/** The fixture families of the three flying law scripts. */
const FAMILIES = ["police", "hunter", "defence"] as const;

const FIXTURES = loadFixtures(FAMILIES);

/** A ported function under test, as the replay runs it. */
type Ported = (ctx: AiContext) => unknown;

/** One row of the sweep: the function and the eval floor. */
interface Row {
  readonly name: string;
  /** The evals the fixtures hold today (may grow, never fall). */
  readonly atLeast: number;
}

const CONDITION_ROWS: readonly Row[] = [
  { name: "conditionScannerContainsFineableOffender", atLeast: 50 },
];

const BEHAVIOUR_ROWS: readonly Row[] = [
  { name: "behaviourFineCurrentTarget", atLeast: 8 },
];

const CONFIGURATION_ROWS: readonly Row[] = [
  { name: "configurationLightsOff", atLeast: 50 },
  { name: "configurationLightsOn", atLeast: 72 },
];

/** The ported functions by Oolite name. */
const PORTED: Readonly<Record<string, Ported>> = {
  ...LAW_CONDITIONS,
  ...LAW_BEHAVIOURS,
  ...LAW_CONFIGURATIONS,
};

describe("every law function over the police, hunter and defence fixtures", () => {
  it.each([
    ["LAW_CONDITIONS", LAW_CONDITIONS, CONDITION_ROWS],
    ["LAW_BEHAVIOURS", LAW_BEHAVIOURS, BEHAVIOUR_ROWS],
    ["LAW_CONFIGURATIONS", LAW_CONFIGURATIONS, CONFIGURATION_ROWS],
  ] as const)(
    "should register each function of %s under its Oolite name",
    (_name, table, rows) => {
      // Act / Assert
      expect(Object.keys(table).sort()).toEqual(rows.map((r) => r.name).sort());
      expect(Object.isFrozen(table)).toBe(true);
    },
  );

  it.each(
    [...CONDITION_ROWS, ...BEHAVIOUR_ROWS, ...CONFIGURATION_ROWS].map(
      (r) => [r.name, r.atLeast] as const,
    ),
  )(
    "should reproduce every recorded eval of %s (at least %i)",
    (name, atLeast) => {
      // Arrange
      const fn = registered(name);
      let compared = 0;
      const found: string[] = [];

      // Act
      for (const fixture of FIXTURES) {
        for (const at of evalsOf(fixture, name)) {
          compared += 1;
          found.push(...differences(fixture, at, fn));
        }
      }

      // Assert
      expect(found).toEqual([]);
      expect(compared).toBeGreaterThanOrEqual(atLeast);
    },
  );
});

describe("conditionScannerContainsFineableOffender (:2186-2196)", () => {
  const scan = LAW_CONDITIONS.conditionScannerContainsFineableOffender;

  // T = 50 - 6 x government (`:838-845`): 50 in an anarchy, 8 in a corporate state.
  it.each([
    { government: 0, bounty: 0, fineable: false },
    { government: 0, bounty: 1, fineable: true },
    { government: 0, bounty: 50, fineable: true },
    { government: 0, bounty: 51, fineable: false },
    { government: 3, bounty: 32, fineable: true },
    { government: 3, bounty: 33, fineable: false },
    { government: 7, bounty: 8, fineable: true },
    { government: 7, bounty: 9, fineable: false },
  ])(
    "should answer $fineable for a bounty of $bounty under government $government",
    ({ government, bounty, fineable }) => {
      expect(scanFor(scan, { bounty }, government).found).toBe(fineable);
    },
  );

  it.each<[string, Candidate, boolean]>([
    ["a marked ship", { bounty: 5, marked: true }, false],
    ["a police ship", { bounty: 5, scanClass: "CLASS_POLICE" }, false],
    ["a cargo pod", { bounty: 5, scanClass: "CLASS_CARGO" }, false],
    ["a derelict", { bounty: 5, kind: "wreckage" }, false],
    ["the unmarked player", { bounty: 5, kind: "player" }, true],
    ["the marked player", { bounty: 5, kind: "player", marked: true }, false],
    [
      "the player whatever its class",
      { bounty: 5, kind: "player", scanClass: "CLASS_PLAYER" },
      true,
    ],
  ])("should answer for %s as Oolite", (_name, candidate, fineable) => {
    expect(scanFor(scan, candidate, 3).found).toBe(fineable);
  });

  it("should remember the offender it found and keep the old one when it finds none", () => {
    expect(scanFor(scan, { bounty: 5 }, 3).remembered).toBe(CANDIDATE);
    expect(scanFor(scan, { bounty: 0 }, 3).remembered).toBe(EARLIER);
  });
});

describe("behaviourFineCurrentTarget (:3146-3162)", () => {
  const fixture = fixtureNamed("police/fine-offenders");
  const at = firstEval(fixture, "behaviourFineCurrentTarget");
  const fine = LAW_BEHAVIOURS.behaviourFineCurrentTarget;

  it("should say so, mark the target and idle, in that order", () => {
    // Act
    const run = replayLaw(fixture, at, fine);

    // Assert
    expect(
      run.calls.filter((c) => c.member !== "scheduleWake").map((c) => c.member),
    ).toEqual(["commsMessage", "markTargetForFines", "perform"]);
    expect(readSlot(run.ai.params, "hs")).toBe("standard");
  });

  it.each<[string, (view: WorldView) => WorldView]>([
    [
      "a ship that is no police",
      (view) => withBody(view, at.entry.ship, { scanClass: "CLASS_NEUTRAL" }),
    ],
    ["no target", (view) => withTarget(view, at.entry.ship, NO_ENTITY)],
  ])("should only idle for %s", (_name, wrapView) => {
    // Act
    const run = replayLaw(fixture, at, fine, { wrapView });

    // Assert
    expect(run.calls.map((c) => c.member)).toEqual(["perform"]);
  });
});

// Helpers

/** The ship a scan table puts on the scanner. */
const CANDIDATE = 2;

/** The ship an earlier scan of the same ship remembered. */
const EARLIER = 3;

/** One scanned body; a neutral ship unless it says otherwise. */
interface Candidate {
  readonly bounty: number;
  readonly kind?: BodyView["kind"];
  readonly scanClass?: ScanClass;
  readonly marked?: boolean;
  readonly role?: string;
}

/**
 * The answer of a scan condition with `candidate` alone on the scanner of a
 * police ship without a target, in a system of `government`; the draw is the
 * fixture's. `remembered` is `oolite_scanResultSpecific` after it.
 */
function scanFor(
  condition: (ctx: AiContext) => boolean,
  candidate: Candidate,
  government: number,
): { readonly found: boolean; readonly remembered: number } {
  const fixture = fixtureNamed("police/fine-offenders");
  const at = firstEval(fixture, "conditionScannerContainsFineableOffender");
  const { bounty, kind = "ship", scanClass = "CLASS_NEUTRAL" } = candidate;
  const run = replayLaw(fixture, at, condition, {
    wrapView: (view) => {
      const seen = withBody(
        withTarget(view, at.entry.ship, NO_ENTITY),
        CANDIDATE,
        { kind, scanClass },
      );
      return {
        ...seen,
        playerId: kind === "player" ? CANDIDATE : view.playerId,
        playerStanding: () => ({ legalStatus: bounty, kills: 0 }),
        ship: (id) => {
          const ship = seen.ship(id);
          if (id !== CANDIDATE || ship === undefined) return ship;
          if (kind === "player") return undefined;
          return { ...ship, bounty, role: candidate.role ?? ship.role };
        },
        markedForFines: (id) => id === CANDIDATE && candidate.marked === true,
        systemInfo: () => ({ systemId: 7, galaxy: 0, government, economy: 0 }),
      };
    },
    arrange: (ai) => {
      writeSlot(ai.params, "scan", [CANDIDATE]);
      writeEntry(ai, "scanResultSpecific", EARLIER);
      setLtcacheEntry(ai, "fineThreshold", -1);
    },
  });
  return {
    found: run.result,
    remembered: readEntry(run.ai, "scanResultSpecific"),
  };
}

/** `view` with the body `id` (and its ship) changed. */
function withBody(
  view: WorldView,
  id: number,
  change: Partial<Pick<BodyView, "kind" | "scanClass" | "position">>,
): WorldView {
  return {
    ...view,
    body: (other) => {
      const body = view.body(other);
      return other === id && body !== undefined ? { ...body, ...change } : body;
    },
  };
}

/** `view` with the ship `id` aiming at `target`. */
function withTarget(view: WorldView, id: number, target: number): WorldView {
  return {
    ...view,
    ship: (other) => {
      const ship = view.ship(other);
      return other === id && ship !== undefined
        ? { ...ship, targetId: target }
        : ship;
    },
  };
}

function fixtureNamed(id: string): AiFixture {
  const found = FIXTURES.find((f) => f.scenario.id === id);
  if (found === undefined) throw new Error(`no fixture ${id}`);
  return found;
}

function firstEval(fixture: AiFixture, fn: string): IndexedEval {
  const [at] = evalsOf(fixture, fn);
  if (at === undefined) throw new Error(`${fixture.scenario.id}: no ${fn}`);
  return at;
}

/** The registered law function `name`; throws when it is not registered. */
function registered(name: string): Ported {
  const found = Object.hasOwn(PORTED, name) ? PORTED[name] : undefined;
  if (found === undefined) throw new Error(`${name} is not registered`);
  return found;
}

/** The comms role each law script gives its controller (`oolite-*AI.js`). */
const COMMS_ROLES: Readonly<Record<string, string>> = {
  police: "police",
  hunter: "hunter",
  defence: "defenseShip",
};

/** `pirateState` with the witchspace entry time, which an attack forgets. */
function lawState(ai: AiComponent): OoliteState {
  const entry = readSlot(ai.params, "ws")?.[0] ?? -1;
  return {
    ...pirateState(ai),
    oolite_witchspaceEntry: entry === -1 ? null : entry / 120,
  };
}

/** What one law replay saw beyond `replayRecorded`'s record. */
interface LawReplay<T> extends RecordedReplay<T> {
  /** The control calls as they returned (the oracle records a call when it returns). */
  readonly returned: readonly ReplayCall[];
  readonly lawBefore: OoliteState;
  readonly defenseBefore: readonly number[];
}

/**
 * Replay `at` through `fn` on the priority module over `PRIORITY_TABLES` in
 * Wegolite's frame: the handler set, the wake, the comms role and the comms
 * clock restored from the trace before it, the recorded group leaders
 * applied; `options` wraps the view and arranges the component last.
 */
function replayLaw<T>(
  fixture: AiFixture,
  at: IndexedEval,
  fn: (ctx: AiContext) => T,
  options: ReplayOptions = {},
): LawReplay<T> {
  const self = at.entry.ship;
  const role = fixture.facts.ships.find((s) => s.id === self)?.role ?? "none";
  const returned: ReplayCall[] = [];
  let lawBefore: OoliteState = {};
  let defenseBefore: readonly number[] = [];
  const run = replayRecorded(fixture, at, fn, {
    ...options,
    module: makePriorityAi(PRIORITY_TABLES),
    nestedFromEval: true,
    wrapControl: (ctl) => recordingReturns(ctl, returned),
    wrapView: (fake) => {
      const view = inWegoliteFrame(
        withRecordedLeaders(fake, leadersBefore(fixture, at.index)),
      );
      return options.wrapView?.(view) ?? view;
    },
    arrange: (ai) => {
      restorePirateEntry(ai, at.entry);
      writeSlot(ai.params, "hs", handlerSetAt(fixture, at.index, self));
      ai.wakeTick = wakeTickBefore(fixture, at.index, self);
      setCommsRole(ai, COMMS_ROLES[role] ?? "generic");
      setCommsPersonality(ai, "generic");
      const clock = commsClockAt(fixture, at.index, self);
      setLastCommSent(ai, clock.sent);
      setLastCommHeard(ai, clock.heard);
      options.arrange?.(ai);
      lawBefore = lawState(ai);
      defenseBefore = defenseTargets(ai, () => true);
    },
  });
  return { ...run, returned, lawBefore, defenseBefore };
}

/** `ctl`, with every call kept in `returned` once it returned. */
function recordingReturns(
  ctl: ShipControl,
  returned: ReplayCall[],
): ShipControl {
  return new Proxy(ctl, {
    get(target, member) {
      if (typeof member !== "string") return undefined;
      const inner = Reflect.get(target, member) as (...a: unknown[]) => unknown;
      return (...args: unknown[]): unknown => {
        const result = Reflect.apply(inner, target, args);
        returned.push({ member, args });
        return result;
      };
    },
  });
}

/** The ship-set members a law function writes, as the control names them. */
const SET_MEMBERS: Readonly<Record<string, string>> = {
  target: "setTarget",
  destination: "setDestination",
  desiredRange: "setDesiredRange",
  desiredSpeed: "setDesiredSpeed",
  lightsActive: "setLights",
};

/** The recorded ship sets of the actor, in order (the wake excluded). */
function recordedSets(entry: EvalEntry): string[] {
  return entry.sets
    .filter((s) => s.member !== "AIScriptWakeTime")
    .map((s) => {
      const member = SET_MEMBERS[s.member] ?? `set ${s.member}`;
      const value =
        typeof s.value === "string" ? s.value : decodeRecorded(s.value);
      return `${member} ${JSON.stringify(value)}`;
    });
}

/** The replay's ship sets in the same notation, a destination mirrored back. */
function replayedSets(calls: readonly ReplayCall[]): string[] {
  return calls.flatMap((c) => {
    const value = c.args[1];
    if (c.member === "setDestination") {
      const v = mirror(value as Vec3);
      return [`setDestination ${JSON.stringify([v.x, v.y, v.z])}`];
    }
    return Object.values(SET_MEMBERS).includes(c.member)
      ? [`${c.member} ${JSON.stringify(value)}`]
      : [];
  });
}

/** Oolite's `perform*` methods as the behaviours `ShipControl.perform` enters. */
const PERFORMS: Readonly<Record<string, string>> = {
  performAttack: "ATTACK_TARGET",
  performFlyToRangeFromDestination: "FLY_RANGE_FROM_DESTINATION",
  performIdle: "IDLE",
};

/** The calls compared elsewhere (the defense targets and the comms). */
const NOT_CONTROL_CALLS = new Set([
  "addDefenseTarget",
  "removeDefenseTarget",
  "commsMessage",
]);

/** The actor's engine calls of the eval in the control's notation; a ship argument by id. */
function recordedCalls(entry: EvalEntry): string[] {
  return entry.calls.flatMap((c) => {
    if (NOT_CONTROL_CALLS.has(c.member)) return [];
    const perform = PERFORMS[c.member];
    if (perform !== undefined) return [`perform ${perform}`];
    return [[c.member, ...c.args.map((a) => refId(a))].join(" ")];
  });
}

/** The control calls that are no ship set, no comms and no wake. */
function replayedCalls(calls: readonly ReplayCall[]): string[] {
  const elsewhere = new Set([
    ...Object.values(SET_MEMBERS),
    "commsMessage",
    "scheduleWake",
  ]);
  return calls
    .filter((c) => !elsewhere.has(c.member))
    .map((c) => [c.member, ...c.args.slice(1)].map(String).join(" "));
}

/** What differs between one replayed eval and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  fn: Ported,
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const run = replayLaw(fixture, at, fn);
  const after = lawState(run.ai);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  // A condition without a group or leader answers Oolite's falsy value.
  compare(
    "result",
    run.result,
    entry.kind === "condition" ? entry.result === true : undefined,
  );
  compare("draws", run.draws, entry.draws);
  compare(
    "writes of other ships",
    [...entry.params, ...entry.sets, ...entry.calls].filter(
      (w) => w.ship !== entry.ship,
    ),
    [],
  );
  compare(
    "parameters",
    parametersOf(after),
    parametersOf(expectedAfter(run.lawBefore, entry)),
  );
  compare("sets", replayedSets(run.calls), recordedSets(entry));
  compare("calls", replayedCalls(run.returned), recordedCalls(entry));
  compare(
    "comms",
    replayedControlCalls(run.calls).filter((c) => c.startsWith("comms")),
    recordedControlCalls(entry).filter((c) => c.startsWith("comms")),
  );
  compare(
    "defense targets",
    defenseTargets(run.ai, () => true),
    expectedDefense(run.defenseBefore, entry),
  );
  compare("wake", run.ai.wakeTick, expectedWake(fixture, at));
  compare(
    "handlers after",
    handlerNames(readSlot(run.ai.params, "hs")),
    handlersAfter(fixture, at),
  );
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes = cacheWrites(run.lawBefore, after);
    compare("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
}
