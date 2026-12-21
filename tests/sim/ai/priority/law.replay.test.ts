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
  homeStation,
  targetOf,
} from "../../../../src/sim/ai/priority/helpers.js";
import {
  defenseTargets,
  ltcacheEntry,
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
import { TEMPLATES } from "../../../../src/sim/ai/priority/templates.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import { vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { ScanClass } from "../../../../src/sim/world/ids.js";
import type {
  BodyView,
  ShipView,
  WorldView,
} from "../../../../src/sim/world/view.js";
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
  shapeOf,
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
import { fakeView, refId } from "./replay.js";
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
  { name: "conditionScannerContainsFugitive", atLeast: 81 },
  { name: "conditionScannerContainsSeriousOffender", atLeast: 55 },
  { name: "conditionScannerContainsHuntableOffender", atLeast: 19 },
  { name: "conditionScannerContainsSuspiciousShip", atLeast: 2 },
  // Ported (plan 32-10, FIDELITY E-368): false for every recorded police hull,
  // which cannot scoop, before the scan and its draw, as in Oolite.
  { name: "conditionScannerContainsEscapePods", atLeast: 42 },
  { name: "conditionCoinFlip", atLeast: 28 },
  { name: "conditionGroupLeaderIsStation", atLeast: 40 },
  { name: "conditionHasReceivedDistressCall", atLeast: 89 },
  { name: "conditionMothershipIsAttackingHostileTarget", atLeast: 7 },
  { name: "conditionHomeStationExists", atLeast: 3 },
  { name: "conditionHomeStationNearby", atLeast: 6 },
];

const BEHAVIOUR_ROWS: readonly Row[] = [
  { name: "behaviourFineCurrentTarget", atLeast: 8 },
  { name: "behaviourCommenceAttackOnCurrentTarget", atLeast: 14 },
  { name: "behaviourRespondToDistressCall", atLeast: 6 },
];

const CONFIGURATION_ROWS: readonly Row[] = [
  { name: "configurationLightsOff", atLeast: 50 },
  { name: "configurationLightsOn", atLeast: 72 },
  { name: "configurationSetDestinationToScannedTarget", atLeast: 1 },
  { name: "configurationSetDestinationToHomeStation", atLeast: 1 },
  { name: "configurationSetHomeStationForDocking", atLeast: 3 },
  { name: "configurationEscortGroupLeader", atLeast: 7 },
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

describe("the offender scans (:2198-2222)", () => {
  const fugitive = LAW_CONDITIONS.conditionScannerContainsFugitive;
  const serious = LAW_CONDITIONS.conditionScannerContainsSeriousOffender;
  const huntable = LAW_CONDITIONS.conditionScannerContainsHuntableOffender;

  // T = 50 - 6 x government: 50 in an anarchy, 32 at 3, 8 in a corporate state.
  it.each([
    { name: "fugitive", scan: fugitive, government: 7, bounty: 50, yes: false },
    { name: "fugitive", scan: fugitive, government: 7, bounty: 51, yes: true },
    { name: "serious", scan: serious, government: 3, bounty: 32, yes: false },
    { name: "serious", scan: serious, government: 3, bounty: 33, yes: true },
    { name: "serious", scan: serious, government: 7, bounty: 8, yes: false },
    { name: "serious", scan: serious, government: 7, bounty: 9, yes: true },
    { name: "huntable", scan: huntable, government: 0, bounty: 25, yes: false },
    { name: "huntable", scan: huntable, government: 0, bounty: 26, yes: true },
    { name: "huntable", scan: huntable, government: 3, bounty: 16, yes: false },
    { name: "huntable", scan: huntable, government: 3, bounty: 17, yes: true },
  ])(
    "should answer $yes to $name for a bounty of $bounty under government $government",
    ({ scan, government, bounty, yes }) => {
      expect(scanFor(scan, { bounty }, government).found).toBe(yes);
    },
  );

  it.each([
    ["fugitive", fugitive],
    ["serious", serious],
    ["huntable", huntable],
  ] as const)(
    "should take the player but no cargo, rock or buoy as %s",
    (_name, scan) => {
      // Arrange
      const found = (candidate: Omit<Candidate, "bounty">): boolean =>
        scanFor(scan, { bounty: 100, ...candidate }, 3).found;

      // Act / Assert
      expect(found({ kind: "player", scanClass: "CLASS_PLAYER" })).toBe(true);
      expect(found({ scanClass: "CLASS_POLICE" })).toBe(true);
      expect(found({ scanClass: "CLASS_CARGO" })).toBe(false);
      expect(found({ scanClass: "CLASS_ROCK" })).toBe(false);
      expect(found({ scanClass: "CLASS_BUOY" })).toBe(false);
    },
  );
});

describe("conditionScannerContainsSuspiciousShip (:2404-2410)", () => {
  const scan = LAW_CONDITIONS.conditionScannerContainsSuspiciousShip;

  it.each<[string, Candidate, boolean]>([
    [
      "a ship in the police's disliked roles",
      { bounty: 0, category: "oolite-police-dislike" },
      true,
    ],
    [
      "a ship in another category",
      { bounty: 100, category: "oolite-trader" },
      false,
    ],
    [
      "a ship without a primary role",
      { bounty: 0, category: "oolite-police-dislike", role: "" },
      false,
    ],
  ])("should answer for %s as Oolite", (_name, candidate, suspicious) => {
    expect(scanFor(scan, candidate, 3).found).toBe(suspicious);
  });
});

describe("conditionCoinFlip (:2562-2565)", () => {
  it.each([
    { draw: 0, heads: true },
    { draw: 0.4999999, heads: true },
    { draw: 0.5, heads: false },
    { draw: 0.9999999, heads: false },
  ])("should answer $heads for the one draw $draw", ({ draw, heads }) => {
    // Arrange
    const fixture = fixtureNamed("police/suspicious-ship");
    const at = firstEval(fixture, "conditionCoinFlip");
    let draws = 0;

    // Act
    const run = replayLaw(fixture, at, (ctx) =>
      LAW_CONDITIONS.conditionCoinFlip({
        ...ctx,
        random: () => {
          draws += 1;
          return draw;
        },
      }),
    );

    // Assert
    expect(run.result).toBe(heads);
    expect(draws).toBe(1);
  });
});

describe("conditionHasReceivedDistressCall (:2592-2608)", () => {
  const fixture = fixtureNamed("police/distress-near");
  const at = firstEval(fixture, "conditionHasReceivedDistressCall");
  const SENDER = 2;
  const AGGRESSOR = 3;
  const NOW = 10000;
  const THIRTY_SECONDS = 30 * 120;

  /** The answer and the remembered call for one `[sender, aggressor, tick]` at `NOW`. */
  const received = (
    call: readonly [number, number, number],
    senderAway = 1000,
  ): { readonly answer: boolean; readonly call: readonly number[] | null } => {
    const run = replayLaw(
      fixture,
      at,
      LAW_CONDITIONS.conditionHasReceivedDistressCall,
      {
        wrapView: (view) => {
          const own = view.body(at.entry.ship);
          if (own === undefined) throw new Error("no actor");
          const { x, y, z } = own.position;
          return {
            ...withBody(view, SENDER, { position: vec(x + senderAway, y, z) }),
            tick: NOW,
          };
        },
        arrange: (ai) => {
          writeSlot(ai.params, "dist", [...call]);
        },
      },
    );
    return { answer: run.result, call: readSlot(run.ai.params, "dist") };
  };

  it("should hold for 30 s after the call and not after", () => {
    // Arrange
    const oldest = [SENDER, AGGRESSOR, NOW - THIRTY_SECONDS] as const;

    // Act / Assert
    expect(received(oldest)).toEqual({ answer: true, call: oldest });
    expect(received([SENDER, AGGRESSOR, NOW - THIRTY_SECONDS - 1])).toEqual({
      answer: false,
      call: null,
    });
  });

  it("should forget the call of a sender beyond the scanner", () => {
    // Arrange
    const call = [SENDER, AGGRESSOR, NOW] as const;

    // Act / Assert
    expect(received(call, 25600)).toEqual({ answer: true, call });
    expect(received(call, 25601)).toEqual({ answer: false, call: null });
  });

  it.each([
    ["a sender that is gone", [99, AGGRESSOR, NOW]],
    ["an aggressor that is gone", [SENDER, 99, NOW]],
    ["no sender", [NO_ENTITY, AGGRESSOR, NOW]],
  ] as const)("should forget the call of %s", (_name, call) => {
    expect(received(call)).toEqual({ answer: false, call: null });
  });
});

describe("behaviourRespondToDistressCall (:3559-3592)", () => {
  const respond = LAW_BEHAVIOURS.behaviourRespondToDistressCall;
  const fixture = fixtureNamed("police/distress-near");
  const at = firstEval(fixture, "behaviourRespondToDistressCall");
  const SENDER = 2;
  const AGGRESSOR = 3;

  it.each([
    { sender: 10, aggressor: 10, attacked: AGGRESSOR },
    { sender: 10, aggressor: 11, attacked: AGGRESSOR },
    { sender: 11, aggressor: 10, attacked: SENDER },
  ])(
    "should attack #$attacked when the sender's bounty is $sender and the aggressor's $aggressor",
    ({ sender, aggressor, attacked }) => {
      // Act
      const run = replayLaw(fixture, at, respond, {
        wrapView: (view) =>
          withBounty(withBounty(view, SENDER, sender), AGGRESSOR, aggressor),
      });

      // Assert
      expect(replayedSets(run.calls)).toEqual([
        `setTarget ${String(attacked)}`,
      ]);
      expect(replayedCalls(run.calls)).toEqual(["perform ATTACK_TARGET"]);
    },
  );

  it("should fly to the sender at seven times its top speed while the aggressor is out of sight", () => {
    // Arrange: the aggressor exactly at the scanner's edge, which is not inside it.
    const own = fixture.facts.ships.find((s) => s.id === at.entry.ship);
    const sender = fixture.facts.ships.find((s) => s.id === SENDER);
    if (own === undefined || sender === undefined) throw new Error("no ships");

    // Act
    const run = replayLaw(fixture, at, respond, {
      wrapView: (view) => {
        const from = view.body(own.id)?.position;
        if (from === undefined) throw new Error("no actor");
        return withBody(view, AGGRESSOR, {
          position: vec(from.x + 25600, from.y, from.z),
        });
      },
    });

    // Assert
    expect(replayedSets(run.calls)).toEqual([
      `setDestination ${JSON.stringify(sender.position)}`,
      `setDesiredRange ${String(1000 + (sender.collisionRadius ?? NaN) + (own.collisionRadius ?? NaN))}`,
      `setDesiredSpeed ${String(7 * own.maxSpeed)}`,
    ]);
    expect(replayedCalls(run.calls)).toEqual([
      "perform FLY_RANGE_FROM_DESTINATION",
    ]);
  });

  it("should apply the standard handlers last", () => {
    // Arrange
    const during: (string | null)[] = [];
    let params: AiComponent["params"] | undefined;

    // Act
    const run = replayLaw(fixture, at, respond, {
      arrange: (ai) => {
        writeSlot(ai.params, "hs", "docking");
        params = ai.params;
      },
      wrapControl: (ctl) =>
        new Proxy(ctl, {
          get(target, member) {
            if (member === "perform" && params !== undefined) {
              during.push(readSlot(params, "hs"));
            }
            return Reflect.get(target, member) as unknown;
          },
        }),
    });

    // Assert
    expect(during).toEqual(["docking"]);
    expect(readSlot(run.ai.params, "hs")).toBe("standard");
  });

  it("should only apply the standard handlers for a call whose aggressor is gone", () => {
    // Act
    const run = replayLaw(fixture, at, respond, {
      arrange: (ai) => {
        writeSlot(ai.params, "dist", [SENDER, 99, at.entry.tick]);
      },
    });

    // Assert
    expect(run.calls).toEqual([]);
    expect(readSlot(run.ai.params, "hs")).toBe("standard");
  });
});

describe("configurationSetDestinationToScannedTarget (:4612-4622)", () => {
  it("should leave the course alone when the scanned ship is gone", () => {
    // Arrange
    const fixture = fixtureNamed("police/suspicious-ship");
    const name = "configurationSetDestinationToScannedTarget";

    // Act
    const run = replayLaw(
      fixture,
      firstEval(fixture, name),
      LAW_CONFIGURATIONS[name],
      {
        arrange: (ai) => {
          writeEntry(ai, "scanResultSpecific", 99);
        },
      },
    );

    // Assert
    expect(run.calls).toEqual([]);
  });
});

describe("conditionMothershipIsAttackingHostileTarget (:1729-1741)", () => {
  it("should not follow a leader whose target is no threat", () => {
    // Arrange
    const fixture = fixtureNamed("defence/mothership-attacking");
    const name = "conditionMothershipIsAttackingHostileTarget";
    const at = firstEval(fixture, name);
    const target = fixture.facts.stations[0]?.target ?? NO_ENTITY;
    const attack = (wrapView: (view: WorldView) => WorldView): boolean =>
      replayLaw(fixture, at, LAW_CONDITIONS[name], { wrapView }).result;

    // Act / Assert
    expect(attack((view) => view)).toBe(true);
    expect(
      attack((view) => ({
        ...view,
        hasHostileTarget: (id) => id !== target && view.hasHostileTarget(id),
      })),
    ).toBe(false);
  });
});

describe("homeStation (:901-935)", () => {
  const fixture = fixtureNamed("defence/home-approach");
  const at = firstEval(fixture, "conditionHomeStationExists");
  const STATION = 100;
  const OTHER_STATION = 101;
  const GROUP = 9;

  /**
   * The home of a ship with the given owner and group, from the cache entry
   * `cached` (-1: none yet), and the cache entry after it.
   */
  const homeOf = (
    ship: { readonly owner?: number; readonly group?: readonly number[] },
    cached = -1,
    friendly = true,
  ): { readonly home: number; readonly cached: number } => {
    const run = replayLaw(fixture, at, homeStation, {
      wrapView: (view) => {
        const twoStations = withOtherStation(view, STATION, OTHER_STATION);
        return {
          ...withShip(twoStations, at.entry.ship, {
            ownerId: ship.owner ?? NO_ENTITY,
            groupId: ship.group === undefined ? NO_ENTITY : GROUP,
          }),
          groupMembers: () => ship.group ?? [],
          stationAllegiance: () => (friendly ? "galcop" : "pirate"),
        };
      },
      arrange: (ai) => {
        setLtcacheEntry(ai, "homeStation", cached);
      },
    });
    return { home: run.result, cached: ltcacheEntry(run.ai, "homeStation") };
  };

  it("should be the owner when that is a friendly station, whatever the group holds", () => {
    const group = [OTHER_STATION, at.entry.ship];
    expect(homeOf({ owner: STATION, group })).toEqual({
      home: STATION,
      cached: STATION,
    });
  });

  it("should be the last station of the group without an owner", () => {
    const group = [STATION, OTHER_STATION, at.entry.ship];
    expect(homeOf({ group })).toEqual({
      home: OTHER_STATION,
      cached: OTHER_STATION,
    });
  });

  it("should remember that there is none", () => {
    // Arrange
    const none = { home: NO_ENTITY, cached: 0 };

    // Act / Assert
    expect(homeOf({})).toEqual(none);
    expect(homeOf({ owner: STATION }, 0)).toEqual(none);
  });

  it("should be no station that is not friendly", () => {
    expect(homeOf({ owner: STATION, group: [STATION] }, -1, false)).toEqual({
      home: NO_ENTITY,
      cached: 0,
    });
  });

  it("should keep a cached station that exists and look again for one that is gone", () => {
    expect(homeOf({ owner: STATION }, OTHER_STATION).home).toBe(OTHER_STATION);
    expect(homeOf({ owner: STATION }, 99)).toEqual({
      home: STATION,
      cached: STATION,
    });
  });
});

describe("conditionHomeStationNearby (:1898-1907)", () => {
  it.each([
    { away: 25599, nearby: true },
    { away: 25600, nearby: false },
  ])("should answer $nearby for a home $away m away", ({ away, nearby }) => {
    // Arrange
    const fixture = fixtureNamed("defence/home-dock");
    const name = "conditionHomeStationNearby";
    const at = firstEval(fixture, name);

    // Act
    const run = replayLaw(fixture, at, LAW_CONDITIONS[name], {
      wrapView: (view) => {
        const from = view.body(at.entry.ship)?.position;
        if (from === undefined) throw new Error("no actor");
        return withBody(view, 100, {
          position: vec(from.x + away, from.y, from.z),
        });
      },
    });

    // Assert
    expect(run.result).toBe(nearby);
  });
});

describe("the home station's configurations without a home", () => {
  const fixture = fixtureNamed("defence/home-approach");
  const noHome = (ai: AiComponent): void => {
    setLtcacheEntry(ai, "homeStation", 0);
    writeEntry(ai, "dockingStation", EARLIER);
  };

  it("should stay where the ship is (:4410-4414)", () => {
    // Arrange
    const name = "configurationSetDestinationToHomeStation";
    const at = firstEval(fixture, name);
    const own = fixture.facts.ships.find((s) => s.id === at.entry.ship);

    // Act
    const run = replayLaw(fixture, at, LAW_CONFIGURATIONS[name], {
      arrange: noHome,
    });

    // Assert
    expect(replayedSets(run.calls)).toEqual([
      `setDestination ${JSON.stringify(own?.position)}`,
      "setDesiredRange 0",
    ]);
  });

  it("should keep the docking station (:4727-4735)", () => {
    // Arrange
    const at = firstEval(fixture, "conditionHomeStationExists");

    // Act
    const run = replayLaw(
      fixture,
      at,
      LAW_CONFIGURATIONS.configurationSetHomeStationForDocking,
      { arrange: noHome },
    );

    // Assert
    expect(readEntry(run.ai, "dockingStation")).toBe(EARLIER);
  });
});

describe("configurationEscortGroupLeader (:4769-4792)", () => {
  const offer = LAW_CONFIGURATIONS.configurationEscortGroupLeader;
  const WINGMAN = firstEval(
    fixtureNamed("police/wingman-refused"),
    "configurationEscortGroupLeader",
  ).entry.ship;

  /** What a wingman's first offer in the fixture `id` did, in order. */
  const offerIn = (id: string, options: ReplayOptions = {}): string[] => {
    const fixture = fixtureNamed(id);
    const at = firstEval(fixture, "configurationEscortGroupLeader");
    const run = replayLaw(fixture, at, offer, options);
    return run.calls.map((c) => [c.member, ...c.args.slice(2)].join(" "));
  };

  it("should take the escort role, offer itself and keep the role when it is accepted", () => {
    expect(offerIn("police/wingman-accepted")).toEqual([
      "setPrimaryRole wingman",
      "offerToEscort",
    ]);
  });

  it("should get its old role back when it is refused", () => {
    expect(offerIn("police/wingman-refused")).toEqual([
      "setPrimaryRole wingman",
      "offerToEscort",
      "setPrimaryRole police-witchpoint-patrol",
    ]);
  });

  it.each<[string, ReplayOptions]>([
    [
      "leads the group",
      {
        wrapView: (view) => ({ ...view, groupLeader: () => WINGMAN }),
      },
    ],
    [
      "has no leader",
      { wrapView: (view) => ({ ...view, groupLeader: () => NO_ENTITY }) },
    ],
    [
      "has no group",
      {
        wrapView: (view) => withShip(view, WINGMAN, { groupId: NO_ENTITY }),
      },
    ],
    [
      "is already in the leader's escort group",
      { wrapView: (view) => ({ ...view, escortsOf: () => [WINGMAN] }) },
    ],
    ["has no escort role", { tree: "hunter" }],
  ])("should make no offer when the ship %s", (_name, options) => {
    expect(offerIn("police/wingman-refused", options)).toEqual([]);
  });
});

describe("templateLeadHuntingMission (:6203-6261)", () => {
  it("should expand to Oolite's priority list", () => {
    // Arrange
    const approach = {
      behaviour: "behaviourApproachDestination",
      reconsider: 30,
    };

    // Act / Assert
    expect(shapeOf(TEMPLATES.templateLeadHuntingMission)).toEqual([
      {
        condition: "conditionInInterstellarSpace",
        truebranch: shapeOf(TEMPLATES.templateWitchspaceJumpAnywhere),
      },
      {
        condition: "conditionHasWaypoint",
        configuration: "configurationSetDestinationToWaypoint",
        ...approach,
      },
      {
        condition: "conditionHasSelectedStation",
        truebranch: [
          {
            condition: "conditionSelectedStationNearby",
            configuration: "configurationSetSelectedStationForDocking",
            behaviour: "behaviourDockWithStation",
            reconsider: 30,
          },
          {
            condition: "conditionSelectedStationNearMainPlanet",
            truebranch: [
              {
                notcondition: "conditionMainPlanetNearby",
                configuration: "configurationSetDestinationToMainPlanet",
                ...approach,
              },
            ],
          },
          {
            configuration: "configurationSetDestinationToSelectedStation",
            ...approach,
          },
        ],
      },
      {
        condition: "conditionMainPlanetNearby",
        truebranch: [
          {
            condition: "conditionPatrolIsOver",
            configuration: "configurationSelectRandomTradeStation",
            behaviour: "behaviourReconsider",
          },
        ],
      },
      { configuration: "configurationSetWaypoint", ...approach },
    ]);
  });
});

describe("the main station as a ship", () => {
  const fixture = fixtureNamed("defence/mothership-attacking");
  const station = fixture.facts.stations.find((s) => s.isMainStation);
  if (station === undefined) throw new Error("no main station");

  it("should answer its target to the law functions", () => {
    // Arrange
    const at = firstEval(
      fixture,
      "conditionMothershipIsAttackingHostileTarget",
    );

    // Act
    const run = replayLaw(fixture, at, (ctx) => targetOf(ctx, station.id));

    // Assert
    expect(station.target).not.toBeNull();
    expect(run.result).toBe(station.target);
  });

  it("should answer the recorded station facts in the replay's view", () => {
    // Act
    const view = fakeView(fixture, 0);

    // Assert
    expect(view.groupLeader(station.group ?? NO_ENTITY)).toBe(station.id);
    expect(view.hasHostileTarget(station.id)).toBe(true);
    expect(view.threatAssessment(station.id, true)).toBe(
      station.engine?.threatAssessment?.full,
    );
    expect(view.sharedParam(station.id, "prole")).toBe("player-unknown");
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
  /** The one role category the candidate is in. */
  readonly category?: string;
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
        shipInRoleCategory: (id, category) =>
          id === CANDIDATE && category === candidate.category,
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

/** `view` with the ship `id` changed. */
function withShip(
  view: WorldView,
  id: number,
  change: Partial<
    Pick<ShipView, "targetId" | "bounty" | "ownerId" | "groupId">
  >,
): WorldView {
  return {
    ...view,
    ship: (other) => {
      const ship = view.ship(other);
      return other === id && ship !== undefined ? { ...ship, ...change } : ship;
    },
  };
}

/** `view` with a second station `copy`, in all a copy of `station`. */
function withOtherStation(
  view: WorldView,
  station: number,
  copy: number,
): WorldView {
  return {
    ...view,
    isValid: (id) => id === copy || view.isValid(id),
    body: (id) => {
      if (id !== copy) return view.body(id);
      const body = view.body(station);
      return body === undefined ? undefined : { ...body, id: copy };
    },
  };
}

/** `view` with the ship `id` aiming at `target`. */
function withTarget(view: WorldView, id: number, target: number): WorldView {
  return withShip(view, id, { targetId: target });
}

/** `view` with the ship `id` wanted for `bounty`. */
function withBounty(view: WorldView, id: number, bounty: number): WorldView {
  return withShip(view, id, { bounty });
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
    wrapControl: (ctl) =>
      recordingReturns(options.wrapControl?.(ctl) ?? ctl, returned),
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
  primaryRole: "setPrimaryRole",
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
    if (c.member === "setPrimaryRole") {
      const [id, target, role] = c.args;
      const whose = target === id ? "" : `of ${String(target)} `;
      return [`setPrimaryRole ${whose}${JSON.stringify(role)}`];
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
  // A behaviour ends the walk: the next one recorded is nested in it.
  const later =
    entry.kind === "behaviour" ? undefined : nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes = cacheWrites(run.lawBefore, after);
    compare("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
}
