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
import {
  WS_DESTINATION_MINUS_ONE,
  readSlot,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture, AiValue } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  loadFixtures,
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

  /**
   * Review finding F3: Oolite reads a preselected explicit -1 through
   * `System.infoForSystem(galaxyNumber, -1)`, a system id whose chart
   * coordinates are the origin (`OOSystemDescriptionManager.m:470-475`), not
   * through `JS_ValueToInt32(null)` = system 0 as it reads null.
   */
  const preselectMinusOne = (
    originLy: number,
    systemZeroLy: number,
  ): RecordedReplay<void> =>
    replayRecorded(
      fixture,
      firstEval(fixture, SELECT),
      (ctx) => {
        writeSlot(ctx.ai.params, "ws", [-1, WS_DESTINATION_MINUS_ONE, 0]);
        configurationSelectWitchspaceDestination(ctx);
      },
      {
        wrapView: (view) => ({
          ...view,
          distanceToSystem: (id) =>
            id === -1
              ? originLy
              : id === 0
                ? systemZeroLy
                : view.distanceToSystem(id),
        }),
      },
    );

  it("should keep an explicit -1 when the chart origin is within the fuel, without a draw", () => {
    // Act: the origin 3 LY away, system 0 at 41.2 LY.
    const run = preselectMinusOne(3, 41.2);

    // Assert
    expect(run.draws).toEqual([]);
    expect(destinationAfter(run)).toBe(-1);
  });

  it("should measure an explicit -1 to the chart origin, not to system 0, and draw when the origin is out of reach", () => {
    // Act: system 0 3 LY away, the origin at 30 LY.
    const run = preselectMinusOne(30, 3);

    // Assert: [12, 31] and 0.75 give 31, as for no preselection.
    expect(run.draws).toEqual([0.75]);
    expect(destinationAfter(run)).toBe(31);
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

  it("should store an explicit -1, not none, for the current system and for a system without a route", () => {
    // Act / Assert: system 0 (41.2 LY) has no route (`:1250`, `:1266`).
    expect(destinationAfter(routeTo(7))).toBe(-1);
    expect(destinationAfter(routeTo(0))).toBe(-1);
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

/** The fixture families of the trader and escort reach (plan 23-12 truths). */
const FAMILIES = ["core", "trader", "escort", "group"] as const;

/** Every ported configuration by its Oolite name (`CONFIGURATIONS`). */
const CONFIGURATION_NAMES = [
  "configurationAcquireCombatTarget",
  "configurationAcquireDefensiveEscortTarget",
  "configurationAcquireOffensiveEscortTarget",
  "configurationAcquireScannedTarget",
  "configurationCheckScanner",
  "configurationLeaveEscortGroup",
  "configurationSelectRandomTradeStation",
  "configurationSelectWitchspaceDestination",
  "configurationSelectWitchspaceDestinationOutbound",
  "configurationSetDestinationToMainPlanet",
  "configurationSetDestinationToNearestFriendlyStation",
  "configurationSetDestinationToNearestStation",
  "configurationSetDestinationToNearestWormhole",
  "configurationSetDestinationToSelectedStation",
  "configurationSetDestinationToSunskimEnd",
  "configurationSetDestinationToSunskimStart",
  "configurationSetDestinationToWitchpoint",
  "configurationSetNearbyFriendlyStationForDocking",
  "configurationSetSelectedStationForDocking",
] as const;

type ConfigurationName = (typeof CONFIGURATION_NAMES)[number];

/**
 * The configurations no fixture of the four families records an eval of,
 * with the fixture that would reach each and why none does (plan 23-25's
 * manifest status). The sweep checks they stay unreached, so a new fixture
 * that reaches one must replay it; each has its own cases below.
 */
const UNREACHED: Readonly<Partial<Record<ConfigurationName, string>>> = {
  configurationSetDestinationToMainPlanet:
    "templateReturnToBase's approach branch (:6230, :6317) for a station near the planet; every recorded trader starts within scanner range of its station and docks; cases below",
  configurationSetDestinationToSelectedStation:
    "templateReturnToBase's approach branch (:6238, :6325); every recorded trader starts within scanner range of its station and docks; cases below",
  configurationSetDestinationToWitchpoint:
    "the trader's and escort's jump that waits for the witchpoint (oolite-traderAI.js, oolite-escortAI.js); no recorded jump flies to the witchpoint; cases below",
  configurationSetDestinationToNearestWormhole:
    "templateWitchspaceJumpAnywhere (:6395) after conditionWormholeNearby, which is false in Wegolite (no wormhole entities; plan 23-25 cut row); cases in configurations.property.test.ts",
  configurationSetDestinationToSunskimEnd:
    "the sun-skimming branches (:6429, :6455) after conditionReadyToSunskim, within 1.15 radii of the sun, where no recorded trader or escort flies before plan 30-10; cases in configurations.property.test.ts",
  configurationSetDestinationToSunskimStart:
    "the sun-skimming branches (:6435, :6461) after conditionSunskimPossible, which needs a ship's heat insulation, and no committed fixture records one before plan 30-10; cases in configurations.property.test.ts",
  configurationLeaveEscortGroup:
    "only conditionIsEscorting's left-behind branch calls it (:2653-2662), which never runs in Wegolite: a jumped leader is retired and reads as no leader (plan 23-34; the escort-release FIDELITY row of plan 23-33); cases below",
};

/** The registry viewed by name, so a missing entry reads as undefined. */
const REGISTRY: Readonly<Record<string, Configuration | undefined>> =
  CONFIGURATIONS;

/** The configuration registered under `name`; throws when none is. */
function configurationNamed(name: string): Configuration {
  return (ctx) => {
    const fn = REGISTRY[name];
    if (fn === undefined) throw new Error(`${name} is not registered`);
    fn(ctx);
  };
}

describe("every configuration over the trader, escort, group and core fixtures", () => {
  const fixtures = loadFixtures(FAMILIES);

  it("should register each configuration under its Oolite name, frozen", () => {
    // Act / Assert
    expect(Object.keys(CONFIGURATIONS).sort()).toEqual([
      ...CONFIGURATION_NAMES,
    ]);
    expect(Object.isFrozen(CONFIGURATIONS)).toBe(true);
  });

  it.each(CONFIGURATION_NAMES.map((name) => [name]))(
    "should reproduce every recorded %s eval",
    (name) => {
      // Act
      let compared = 0;
      const found: string[] = [];
      for (const fixture of fixtures) {
        const run = replayAll(fixture, name, configurationNamed(name));
        compared += run.compared;
        found.push(...run.differences);
      }

      // Assert
      expect(found).toEqual([]);
      if (Object.hasOwn(UNREACHED, name)) {
        expect(compared).toBe(0);
      } else {
        expect(compared).toBeGreaterThan(0);
      }
    },
  );

  it("should replay the draw sites :4233, :4242 and :4258 of SelectRandomTradeStation", () => {
    // Arrange: the draw sites recorded inside its evals, by fixture.
    const sites = new Set<string>();
    for (const fixture of fixtures) {
      const draws = fixture.trace.filter((e) => e.type === "draw");
      for (const at of evalsOf(
        fixture,
        "configurationSelectRandomTradeStation",
      )) {
        const before = fixture.trace
          .slice(0, at.index)
          .filter((e) => e.type === "draw" && e.ship === at.entry.ship).length;
        for (let k = 0; k < at.entry.draws.length; k += 1) {
          const draw = draws.filter((e) => e.ship === at.entry.ship)[
            before + k
          ];
          if (draw?.type === "draw") sites.add(draw.site.replace(/:\d+$/, ""));
        }
      }
    }

    // Assert: the sweep above replayed evals drawing at each site.
    expect([...sites].sort()).toEqual([
      "Resources/Scripts/oolite-priorityai.js:4233",
      "Resources/Scripts/oolite-priorityai.js:4242",
      "Resources/Scripts/oolite-priorityai.js:4258",
    ]);
  });
});

/** A view where `ship`'s target is `target` and `id`'s scan class is `scanClass`. */
function withTarget(
  ship: number,
  target: number,
  change: (view: WorldView) => WorldView = (view) => view,
): ReplayOptions {
  return {
    wrapView: (view) => {
      const changed = change(view);
      return {
        ...changed,
        ship: (id) => {
          const s = changed.ship(id);
          return s !== undefined && id === ship
            ? { ...s, targetId: target }
            : s;
        },
      };
    },
  };
}

/** A view where the body `id` has the scan class `scanClass`. */
function withScanClass(
  id: number,
  scanClass: "CLASS_CARGO" | "CLASS_BUOY",
): (view: WorldView) => WorldView {
  return (view) => ({
    ...view,
    body: (other) => {
      const b = view.body(other);
      return b !== undefined && other === id ? { ...b, scanClass } : b;
    },
    ship: (other) => {
      const s = view.ship(other);
      return s !== undefined && other === id ? { ...s, scanClass } : s;
    },
  });
}

const COMBAT = "configurationAcquireCombatTarget";
const DEFENSIVE = "configurationAcquireDefensiveEscortTarget";
const OFFENSIVE = "configurationAcquireOffensiveEscortTarget";

describe("configurationAcquireCombatTarget (:3954-4033)", () => {
  // attacked-while-docking's trader at tick 213 holds the attacker #2 as its
  // defense target and takes it (the recorded set).
  const fixture = loadAiFixture("trader/attacked-while-docking");
  const at = firstEval(fixture, COMBAT);

  it("should drop a cargo target through the control's clear and take no other (R2-H3)", () => {
    // Act
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed(COMBAT),
      withTarget(1, 2, withScanClass(2, "CLASS_CARGO")),
    );

    // Assert: removeDefenseTarget, then ship.target = null, then the
    // still-held target is in space, so it returns (:3963-3977).
    expect(replay.defenseBefore).toContain(2);
    expect(replay.defenseAfter).not.toContain(2);
    expect(replayedSets(replay.run.calls)).toEqual(["setTarget 0"]);
  });

  it("should keep a valid target that is neither allied nor cargo (:3972-3977)", () => {
    // Act
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed(COMBAT),
      withTarget(1, 2),
    );

    // Assert
    expect(replayedSets(replay.run.calls)).toEqual([]);
    expect(replay.defenseAfter).toEqual(replay.defenseBefore);
  });

  it("should forget a defense target beyond scanner range and take none (:3984-3998)", () => {
    // Arrange: #2 moved 30 km away.
    const far: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        body: (id) => {
          const b = view.body(id);
          return b !== undefined && id === 2
            ? { ...b, position: { x: 0, y: 30000, z: -25400 } }
            : b;
        },
      }),
    };

    // Act
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed(COMBAT),
      far,
    );

    // Assert
    expect(replay.defenseAfter).not.toContain(2);
    expect(replayedSets(replay.run.calls)).toEqual([]);
  });
});

describe("configurationAcquireDefensiveEscortTarget (:4036-4081)", () => {
  // mother-attacked: the mother #1 fights #4, which targets it; escorts #2
  // and #3 (escort group of #1).
  const fixture = loadAiFixture("escort/mother-attacked");
  const at = firstEval(fixture, DEFENSIVE);

  it("should take an attacker of the mother from her defense targets when she is not fighting (:4066-4078)", () => {
    // Arrange: the mother has no target; #4 is her defense target.
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed(DEFENSIVE),
      withTarget(1, 0),
    );

    // Assert
    expect(replayedSets(replay.run.calls)).toEqual(["setTarget 4"]);
  });

  it("should drop a target that is not aggressive and then take the mother's (:4047-4058)", () => {
    // Arrange: escort #2 targets #4, made calm (no hostile target), so not
    // aggressive.
    const calm: ReplayOptions = withTarget(2, 4, (view) => ({
      ...view,
      hasHostileTarget: (id) => (id === 4 ? false : view.hasHostileTarget(id)),
    }));

    // Act
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed(DEFENSIVE),
      calm,
    );

    // Assert: cleared, then the mother is fighting #4, but #4's own target
    // is the mother, so it is taken again.
    expect(replayedSets(replay.run.calls)).toEqual([
      "setTarget 0",
      "setTarget 4",
    ]);
  });

  it("should read its target again after clearing an ally (write-through, R2-M7)", () => {
    // Arrange: escort #2 targets its fellow escort #3; the control's clear
    // empties the view's target, as the world's does.
    let target = 3;
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        ship: (id) => {
          const s = view.ship(id);
          return s !== undefined && id === 2 ? { ...s, targetId: target } : s;
        },
      }),
    };
    const fn: Configuration = (ctx) => {
      const ctl = new Proxy(ctx.ctl, {
        get(inner, member, receiver): unknown {
          if (member === "setTarget") {
            return (id: number, to: number): void => {
              target = to;
              inner.setTarget(id, to);
            };
          }
          return Reflect.get(inner, member, receiver);
        },
      });
      configurationNamed(DEFENSIVE)({ ...ctx, ctl });
    };

    // Act
    const replay = replayConfiguration(fixture, at, fn, options);

    // Assert: one clear (the ally), none for a target already gone, then
    // the mother's attacker.
    expect(replayedSets(replay.run.calls)).toEqual([
      "setTarget 0",
      "setTarget 4",
    ]);
  });
});

describe("configurationAcquireOffensiveEscortTarget (:4152-4188)", () => {
  const fixture = loadAiFixture("escort/mother-attacking");
  const at = firstEval(fixture, OFFENSIVE);

  it("should take nothing when the mother's target is out of scanner range", () => {
    // Arrange: the mother's target moved 30 km away.
    const far: ReplayOptions = {
      wrapView: (view) => {
        const target = view.ship(1)?.targetId ?? 0;
        return {
          ...view,
          body: (id) => {
            const b = view.body(id);
            return b !== undefined && id === target
              ? { ...b, position: { x: 0, y: 30000, z: 0 } }
              : b;
          },
        };
      },
    };

    // Act
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed(OFFENSIVE),
      far,
    );

    // Assert
    expect(replayedSets(replay.run.calls)).toEqual([]);
    expect(replay.defenseAfter).toEqual(replay.defenseBefore);
  });
});

describe("configurationCheckScanner (:4203-4213)", () => {
  it("should scan ignoring the unpowered for the escort tree, so the pod is not listed (escort/scan-ignores-pod)", () => {
    // Arrange: the escort #1, the pod #2 at 540 m, the ship #3 at 2.1 km.
    const fixture = loadAiFixture("escort/scan-ignores-pod");
    const at = firstEval(fixture, "configurationCheckScanner");

    // Act
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed("configurationCheckScanner"),
    );

    // Assert
    expect(replay.scannerReads).toEqual(["checkScanner [true]"]);
    expect(replay.run.after["oolite_scanResults"]).toEqual([3]);
    expect(replay.run.after["oolite_scanResultSpecific"]).toBeNull();
  });

  it("should scan everything for the trader tree (trader/caution-scan)", () => {
    // Arrange
    const fixture = loadAiFixture("trader/caution-scan");
    const at = firstEval(fixture, "configurationCheckScanner");

    // Act
    const replay = replayConfiguration(
      fixture,
      at,
      configurationNamed("configurationCheckScanner"),
    );

    // Assert
    expect(replay.scannerReads).toEqual(["checkScanner []"]);
  });
});

const TRADE = "configurationSelectRandomTradeStation";

describe("configurationSelectRandomTradeStation (:4227-4266)", () => {
  it("should take the :4233 draw before asking whether the main station is friendly (pitfall C4)", () => {
    // Arrange: core/first-wake's clean trader with the main station made a
    // pirate station, which a clean ship finds unfriendly.
    const fixture = loadAiFixture("core/first-wake");
    const pirate: ReplayOptions = {
      wrapView: (view) => ({ ...view, stationAllegiance: () => "pirate" }),
    };

    // Act
    const run = replayRecorded(
      fixture,
      firstEval(fixture, TRADE),
      configurationNamed(TRADE),
      pirate,
    );

    // Assert: the 0.375 draw is taken, no friendly station is found, so none
    // is drawn for and none selected.
    expect(run.draws).toEqual([0.375]);
    expect(run.after["oolite_selectedStation"]).toBeNull();
  });

  it("should take no early draw over the fine threshold and draw once per friendly station (:4258)", () => {
    // Arrange: the offender with a bounty of 40 (over 32) at a neutral main
    // station, friendly to a ship that is no pirate.
    const fixture = loadAiFixture("trader/select-station-offender");
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        stationAllegiance: () => "neutral",
        ship: (id) => {
          const s = view.ship(id);
          return s !== undefined && id === 1 ? { ...s, bounty: 40 } : s;
        },
      }),
    };

    // Act
    const run = replayRecorded(
      fixture,
      firstEval(fixture, TRADE),
      configurationNamed(TRADE),
      options,
    );

    // Assert: the 0.25 draw is the loop's, below 1/1.
    expect(run.draws).toEqual([0.25]);
    expect(run.after["oolite_selectedStation"]).toBe(100);
  });
});

/** calm-dock's first think: the trader at z = -25400, station #100 at the origin, the planet (radius 20 km) at z = 400 km. */
function calmDock(): { fixture: AiFixture; at: IndexedEval } {
  const fixture = loadAiFixture("trader/calm-dock");
  return { fixture, at: firstEval(fixture, TRADE) };
}

describe("the destination configurations", () => {
  it("should head for the main planet at three radii (:4433-4441), and do nothing without one", () => {
    // Arrange
    const { fixture, at } = calmDock();
    const noPlanet: ReplayOptions = {
      wrapView: (view) => ({ ...view, mainPlanet: () => 0 }),
    };

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetDestinationToMainPlanet"),
    );
    const none = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetDestinationToMainPlanet"),
      noPlanet,
    );

    // Assert
    expect(replayedSets(run.calls)).toEqual([
      "setDestination [0,0,400000]",
      "setDesiredRange 60000",
      "setDesiredSpeed 350",
    ]);
    expect(replayedSets(none.calls)).toEqual([]);
  });

  it("should head for the selected station at 15 km (:4636-4645), and do nothing without one", () => {
    // Arrange
    const { fixture, at } = calmDock();
    const selected: ReplayOptions = {
      arrange: (ai) => {
        ai.params["stn"] = 100;
      },
    };

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetDestinationToSelectedStation"),
      selected,
    );
    const none = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetDestinationToSelectedStation"),
    );

    // Assert
    expect(replayedSets(run.calls)).toEqual([
      "setDestination [0,0,0]",
      "setDesiredRange 15000",
      "setDesiredSpeed 350",
    ]);
    expect(replayedSets(none.calls)).toEqual([]);
  });

  it("should stop where it is without a friendly station or a valid nearest station (:4471-4475, :4526-4529)", () => {
    // Arrange: a pirate main station, and no nearest station remembered.
    const { fixture, at } = calmDock();
    const unfriendly: ReplayOptions = {
      wrapView: (view) => ({ ...view, stationAllegiance: () => "pirate" }),
    };
    const noNearest: ReplayOptions = {
      arrange: (ai) => {
        const lt = readSlot(ai.params, "__ltcache");
        if (lt !== null)
          ai.params["__ltcache"] = [lt[0] ?? 0, -1, ...lt.slice(2)];
      },
    };

    // Act
    const friendly = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetDestinationToNearestFriendlyStation"),
      unfriendly,
    );
    const nearest = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetDestinationToNearestStation"),
      noNearest,
    );

    // Assert
    const stay = ["setDestination [0,0,-25400]", "setDesiredRange 0"];
    expect(replayedSets(friendly.calls)).toEqual(stay);
    expect(replayedSets(nearest.calls)).toEqual(stay);
  });
});

describe("the docking-station configurations (:4710-4741)", () => {
  const NEARBY = "configurationSetNearbyFriendlyStationForDocking";

  it("should not choose a nearest station beyond scanner range or none at all", () => {
    // Arrange: the station 30 km away; or no nearest station remembered.
    const { fixture, at } = calmDock();
    const far: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        body: (id) => {
          const b = view.body(id);
          return b !== undefined && id === 100
            ? { ...b, position: { x: 0, y: 30000, z: -25400 } }
            : b;
        },
      }),
    };
    const noNearest: ReplayOptions = {
      arrange: (ai) => {
        const lt = readSlot(ai.params, "__ltcache");
        if (lt !== null)
          ai.params["__ltcache"] = [lt[0] ?? 0, -1, ...lt.slice(2)];
      },
    };

    // Act
    const runs = [far, noNearest].map(
      (options) =>
        replayRecorded(fixture, at, configurationNamed(NEARBY), options).after[
          "oolite_dockingStation"
        ],
    );

    // Assert
    expect(runs).toEqual([null, null]);
  });

  it("should dock at the selected station, and at none without one", () => {
    // Arrange
    const { fixture, at } = calmDock();

    // Act
    const chosen = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetSelectedStationForDocking"),
      {
        arrange: (ai) => {
          ai.params["stn"] = 100;
        },
      },
    );
    const none = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationSetSelectedStationForDocking"),
    );

    // Assert
    expect(chosen.after["oolite_dockingStation"]).toBe(100);
    expect(none.after["oolite_dockingStation"]).toBeNull();
  });
});

describe("configurationLeaveEscortGroup (:4821-4832)", () => {
  it("should leave the escort's state and the world as they were (the left-behind branch never runs)", () => {
    // Arrange: escort #2 of escort/formation, in its mother's escort group.
    const fixture = loadAiFixture("escort/formation");
    const at = evalsOf(fixture, "conditionIsEscorting").find(
      (e) => e.entry.ship === 2,
    );
    if (at === undefined) throw new Error("no IsEscorting eval of #2");

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationNamed("configurationLeaveEscortGroup"),
    );

    // Assert
    expect(run.calls).toEqual([]);
    expect(run.after).toEqual(run.before);
  });
});
