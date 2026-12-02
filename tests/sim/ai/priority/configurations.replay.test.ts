// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The configurations against the oracle (Phase 23 plan 23-16): every
 * recorded `eval` of a ported configuration is replayed from its recorded
 * entry state (`./eval-replay.ts`) and compared with the oracle's own record
 * of it: the draws, the parameter writes, the ship sets (target, destination,
 * desired range and speed) in order, the engine calls (the scanner read, the
 * defense-target writes, the comms messages) and the cache entries the walk's
 * next behaviour eval found. Every expected value comes from the fixtures,
 * recorded by running Oolite's `oolite-priorityai.js` (pin 7437f22); none
 * comes from running the port.
 */

import { describe, expect, it } from "vitest";

import { CONFIGURATIONS } from "../../../../src/sim/ai/priority/configurations.js";
import {
  configurationSelectWitchspaceDestination,
  configurationSelectWitchspaceDestinationOutbound,
  configurationSetDestinationToWitchpoint,
  setWitchspaceRouteTo,
} from "../../../../src/sim/ai/priority/configurations.js";
import { readSlot } from "../../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture, AiValue } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  decodeRecorded,
  evalsOf,
  expectedAfter,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
  recordedControlCalls,
  replayRecorded,
  replayedControlCalls,
} from "./eval-replay.js";
import type {
  IndexedEval,
  OoliteState,
  RecordedReplay,
  ReplayOptions,
} from "./eval-replay.js";
import { loadAiFixture, refId } from "./replay.js";
import type { ReplayCall } from "./replay.js";

/** A configuration under test, as the replay runs it. */
type Configuration = (ctx: AiContext) => void;

/** The ship-set members a configuration writes, as the control names them. */
const SET_MEMBERS: Readonly<Record<string, string>> = {
  target: "setTarget",
  destination: "setDestination",
  desiredRange: "setDesiredRange",
  desiredSpeed: "setDesiredSpeed",
};

/** A recorded set value in the replay's notation: an id, a vector or a number. */
function setValue(member: string, value: AiValue): string {
  if (member === "target") return String(refId(value));
  return JSON.stringify(decodeRecorded(value));
}

/** The recorded ship sets of an eval, in order. */
function recordedSets(at: IndexedEval): string[] {
  return at.entry.sets.map(
    (s) =>
      `${SET_MEMBERS[s.member] ?? `set ${s.member}`} ${setValue(s.member, s.value)}`,
  );
}

/** The replay's ship sets in the same notation. */
function replayedSets(calls: readonly ReplayCall[]): string[] {
  return calls.flatMap((c) => {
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

/** The engine calls a configuration may make; any other recorded call is unported. */
const KNOWN_CALLS = new Set([
  "checkScanner",
  "commsMessage",
  "addDefenseTarget",
  "removeDefenseTarget",
]);

/** `before` with the eval's recorded defense-target writes applied in order. */
function expectedDefense(before: readonly number[], at: IndexedEval): number[] {
  let def = [...before];
  for (const call of at.entry.calls) {
    const id = refId(call.args[0]);
    if (call.member === "addDefenseTarget" && !def.includes(id)) {
      def.push(id);
    } else if (call.member === "removeDefenseTarget") {
      def = def.filter((d) => d !== id);
    }
  }
  return def;
}

/**
 * The parameters after the eval as the oracle recorded them. The `ws` slot
 * stores Oolite's null and its explicit -1 alike (plan 23-14), so a recorded
 * -1 destination reads as null.
 */
function expectedParameters(before: OoliteState, at: IndexedEval): OoliteState {
  const after = { ...parametersOf(expectedAfter(before, at.entry)) };
  if (after["oolite_witchspaceDestination"] === -1) {
    after["oolite_witchspaceDestination"] = null;
  }
  return after;
}

/** What one configuration replay saw beyond `replayRecorded`'s record. */
interface ConfigurationReplay {
  readonly run: RecordedReplay<void>;
  readonly scannerReads: readonly string[];
  readonly defenseBefore: readonly number[];
  readonly defenseAfter: readonly number[];
}

/** Replay `at` through `fn`, recording the scanner reads and the defense targets. */
function replayConfiguration(
  fixture: AiFixture,
  at: IndexedEval,
  fn: Configuration,
  options: ReplayOptions = {},
): ConfigurationReplay {
  const scannerReads: string[] = [];
  let defenseBefore: readonly number[] = [];
  const run = replayRecorded(fixture, at, fn, {
    ...options,
    wrapView: (view: WorldView): WorldView => {
      const inner = options.wrapView?.(view) ?? view;
      return {
        ...inner,
        scanner: (self, ignoreUnpowered) => {
          scannerReads.push(
            `checkScanner ${JSON.stringify(ignoreUnpowered === true ? [true] : [])}`,
          );
          return inner.scanner(self, ignoreUnpowered);
        },
      };
    },
    arrange: (ai) => {
      options.arrange?.(ai);
      defenseBefore = [...(readSlot(ai.params, "def") ?? [])];
    },
  });
  return {
    run,
    scannerReads,
    defenseBefore,
    defenseAfter: [...(readSlot(run.ai.params, "def") ?? [])],
  };
}

/** What differs between one replayed eval and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  fn: Configuration,
  options: ReplayOptions = {},
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const { run, scannerReads, defenseBefore, defenseAfter } =
    replayConfiguration(fixture, at, fn, options);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  compare("result", run.result, entry.result);
  compare("draws", run.draws, entry.draws);
  compare(
    "parameters",
    parametersOf(run.after),
    expectedParameters(run.before, at),
  );
  compare("sets", replayedSets(run.calls), recordedSets(at));
  compare(
    "comms",
    replayedControlCalls(run.calls).filter((c) => c.startsWith("comms")),
    recordedControlCalls(entry).filter((c) => c.startsWith("comms")),
  );
  compare(
    "scanner",
    scannerReads,
    entry.calls
      .filter((c) => c.member === "checkScanner")
      .map((c) => `checkScanner ${JSON.stringify(c.args)}`),
  );
  compare("defense targets", defenseAfter, expectedDefense(defenseBefore, at));
  compare(
    "unported calls",
    entry.calls.filter((c) => !KNOWN_CALLS.has(c.member)).map((c) => c.member),
    [],
  );
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes = cacheWrites(run.before, run.after);
    compare("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
}

/** Every difference over the recorded evals of `fn` in `fixture`. */
function replayAll(
  fixture: AiFixture,
  name: string,
  fn: Configuration,
  options: ReplayOptions = {},
): { readonly compared: number; readonly differences: string[] } {
  let compared = 0;
  const found: string[] = [];
  for (const at of evalsOf(fixture, name)) {
    compared += 1;
    found.push(...differences(fixture, at, fn, options));
  }
  return { compared, differences: found };
}

/** The first recorded eval of `fn` in `fixture`. */
function firstEval(fixture: AiFixture, fn: string): IndexedEval {
  const at = evalsOf(fixture, fn)[0];
  if (at === undefined) {
    throw new Error(`${fixture.scenario.id}: no ${fn} eval`);
  }
  return at;
}

/** The decoded witchspace destination after a replay. */
function destinationAfter(run: RecordedReplay<void>): unknown {
  return run.after["oolite_witchspaceDestination"];
}

const SELECT = "configurationSelectWitchspaceDestination";
const OUTBOUND = "configurationSelectWitchspaceDestinationOutbound";

describe("the outbound witchspace choice (trader/not-profitable-jump, :4320-4364)", () => {
  // The plain trader (home and destination system 7, 7 LY of fuel, a
  // hyperspace motor) sees systems 12 (3.6 LY) and 31 (5.2 LY) in range and
  // system 0 at 41.2 LY.
  const fixture = loadAiFixture("trader/not-profitable-jump");

  it.each([
    [OUTBOUND, configurationSelectWitchspaceDestinationOutbound],
    [SELECT, configurationSelectWitchspaceDestination],
  ] as const)(
    "should reproduce every recorded eval of %s: the choice, the ws write and the draw",
    (name, fn) => {
      // Act
      const run = replayAll(fixture, name, fn);

      // Assert
      expect(run.differences).toEqual([]);
      expect(run.compared).toBe(2);
    },
  );

  it("should pick the second of the two systems in range with the 0.75 draw at :4336", () => {
    // Act
    const run = replayRecorded(
      fixture,
      firstEval(fixture, OUTBOUND),
      configurationSelectWitchspaceDestinationOutbound,
    );

    // Assert: floor(0.75 x 2) = 1 picks system 31, as the oracle did.
    expect(run.draws).toEqual([0.75]);
    expect(destinationAfter(run)).toBe(31);
  });

  it("should keep the destination it already holds, without a draw (tick 2462)", () => {
    // Arrange
    const at = evalsOf(fixture, OUTBOUND)[1];
    if (at === undefined) throw new Error("no second outbound eval");

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationSelectWitchspaceDestinationOutbound,
    );

    // Assert
    expect(run.draws).toEqual([]);
    expect(destinationAfter(run)).toBe(31);
  });

  it("should treat an unset destination as system 0 when that system is within the fuel (JS_ValueToInt32(null))", () => {
    // Arrange: system 0 moved to 3 LY away.
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        distanceToSystem: (id) => (id === 0 ? 3 : view.distanceToSystem(id)),
      }),
    };

    // Act
    const run = replayRecorded(
      fixture,
      firstEval(fixture, SELECT),
      configurationSelectWitchspaceDestination,
      options,
    );

    // Assert: "already got a destination", so no draw and no choice.
    expect(run.draws).toEqual([]);
    expect(destinationAfter(run)).toBeNull();
  });

  it("should clear the destination without a hyperspace motor or with no system in range", () => {
    // Arrange
    const at = evalsOf(fixture, SELECT)[1];
    if (at === undefined) throw new Error("no second select eval");
    const noMotor: ReplayOptions = {
      wrapView: (view) => ({ ...view, hyperspaceMotor: () => false }),
    };
    const nothingInRange: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        fuel: () => 30,
        systemsInRange: () => [],
      }),
    };

    // Act
    const motorless = replayRecorded(
      fixture,
      at,
      configurationSelectWitchspaceDestination,
      noMotor,
    );
    const stranded = replayRecorded(
      fixture,
      at,
      configurationSelectWitchspaceDestination,
      nothingInRange,
    );

    // Assert: the held 31 is forgotten in both, and nothing is drawn.
    expect(destinationAfter(motorless)).toBeNull();
    expect(destinationAfter(stranded)).toBeNull();
    expect([...motorless.draws, ...stranded.draws]).toEqual([]);
  });
});

describe("setWitchspaceRouteTo (:1242-1280)", () => {
  // courier-transit's courier: home system 3, destination system 12 (3.6
  // LY), 7 LY of fuel, in system 7.
  const fixture = loadAiFixture("trader/courier-transit");

  it("should reproduce the courier's outbound route to its destination", () => {
    // Act
    const run = replayAll(
      fixture,
      OUTBOUND,
      configurationSelectWitchspaceDestinationOutbound,
    );

    // Assert
    expect(run.differences).toEqual([]);
    expect(run.compared).toBe(2);
  });

  /** Route the courier to `dest` with the view changed by `wrap`. */
  const routeTo = (
    dest: number | null,
    wrap: (view: WorldView) => WorldView = (view) => view,
  ): RecordedReplay<void> =>
    replayRecorded(
      fixture,
      firstEval(fixture, OUTBOUND),
      (ctx) => {
        setWitchspaceRouteTo(ctx, dest);
      },
      { wrapView: wrap },
    );

  it("should choose a system strictly nearer than the fuel, and route through the next system otherwise", () => {
    // Arrange: 31 is 5.2 LY away; with 5.2 LY of fuel it is not strictly
    // nearer, so the route [7, 12, 31] gives 12 (3.6 LY).
    const exact = (view: WorldView): WorldView => ({
      ...view,
      fuel: () => 52,
      routeTo: (id) => (id === 31 ? [7, 12, 31] : view.routeTo(id)),
    });

    // Act / Assert
    expect(destinationAfter(routeTo(31))).toBe(31);
    expect(destinationAfter(routeTo(31, exact))).toBe(12);
  });

  it("should store -1 for the current system and for a system without a route", () => {
    // Act / Assert: system 0 (41.2 LY) has no route.
    expect(destinationAfter(routeTo(7))).toBeNull();
    expect(destinationAfter(routeTo(0))).toBeNull();
  });

  it("should store none when the next system of the route is out of reach", () => {
    // Arrange: 2 LY of fuel; the route to 31 goes through 12 (3.6 LY).
    const short = (view: WorldView): WorldView => ({
      ...view,
      fuel: () => 20,
      routeTo: (id) => (id === 31 ? [7, 12, 31] : view.routeTo(id)),
    });

    // Act / Assert
    expect(destinationAfter(routeTo(31, short))).toBeNull();
  });

  it("should pick any destination, drawing once, for no destination or a negative one", () => {
    // Arrange: the plain trader of not-profitable-jump, whose script holds
    // the 0.75 draw of its own choice.
    const plain = loadAiFixture("trader/not-profitable-jump");
    const at = firstEval(plain, OUTBOUND);
    const routeFrom = (dest: number | null): RecordedReplay<void> =>
      replayRecorded(plain, at, (ctx) => {
        setWitchspaceRouteTo(ctx, dest);
      });

    // Act
    const runs = [routeFrom(null), routeFrom(-1)];

    // Assert: [12, 31] and 0.75 give 31.
    expect(runs.map((r) => r.draws)).toEqual([[0.75], [0.75]]);
    expect(runs.map(destinationAfter)).toEqual([31, 31]);
  });
});

describe("configurationSetDestinationToWitchpoint (:4685-4690)", () => {
  // No fixture of the four families records an eval of it: the trader and
  // escort trees reach it only on a jump that waits for the witchpoint, which
  // no recorded trader does. The case reads Oolite's lines.
  it("should head for the origin at 10 km and cruise speed", () => {
    // Arrange: the hostile-station trader cruises at its top speed, 350 m/s.
    const fixture = loadAiFixture("trader/hostile-station");
    const at = firstEval(
      fixture,
      "configurationSetDestinationToNearestStation",
    );

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationSetDestinationToWitchpoint,
    );

    // Assert
    expect(replayedSets(run.calls)).toEqual([
      "setDestination [0,0,0]",
      "setDesiredRange 10000",
      "setDesiredSpeed 350",
    ]);
  });
});

describe("CONFIGURATIONS", () => {
  it("should be frozen and register the outbound choice under its Oolite name", () => {
    expect(Object.isFrozen(CONFIGURATIONS)).toBe(true);
    expect(
      CONFIGURATIONS.configurationSelectWitchspaceDestinationOutbound,
    ).toBe(configurationSelectWitchspaceDestinationOutbound);
  });
});
