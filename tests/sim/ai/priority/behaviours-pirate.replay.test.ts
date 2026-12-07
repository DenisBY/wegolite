// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate behaviours against the oracle (Phase 23.1 plan 23.1-14): every
 * recorded behaviour `eval` of a ported pirate behaviour over the pirate
 * fixtures is replayed from its recorded entry state (`./eval-replay.ts`) in
 * Wegolite's frame (`./pirate-replay.ts`) and compared with the oracle's own
 * record of it:
 *
 * - the draws in order;
 * - the actor's own parameter writes;
 * - the actor's own `oolite_intership` writes and those on other ships, which
 *   the port makes through `writeShared`;
 * - the ship sets (target, destination in Oolite's frame, desired range and
 *   speed) in order, and the group join (Oolite's `group` set, the control's
 *   `joinGroup`);
 * - the control calls (perform, help requests) as they returned, and the
 *   comms;
 * - the defense targets, the course reads, the wake and the handler set the
 *   behaviour left.
 *
 * A self-addressed event the oracle delivered inside a control call (the
 * help request's own `helpRequestReceived`) is delivered to the priority
 * module at that call (D-21). Every expected value comes from the fixtures,
 * recorded by running Oolite's `oolite-priorityai.js` (pin 7437f22); none
 * comes from running the port.
 */

import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
import * as pirate from "../../../../src/sim/ai/priority/behaviours-pirate.js";
import { makePriorityAi } from "../../../../src/sim/ai/priority/engine.js";
import type { PriorityList } from "../../../../src/sim/ai/priority/engine.js";
import { HANDLER_SETS } from "../../../../src/sim/ai/priority/handlers.js";
import {
  cargoDemand,
  readEntry,
  readSlot,
  setCommsPersonality,
  setCommsRole,
  setLastCommHeard,
  setCargoDemand,
  setLastCommSent,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { CargoDemandField } from "../../../../src/sim/ai/priority/state.js";
import { TEMPLATES } from "../../../../src/sim/ai/priority/templates.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture, AiValue } from "../../../oracles/ai/schema.js";
import {
  evalsOf,
  loadFixtures,
  recordedControlCalls,
  replayedControlCalls,
} from "./eval-replay.js";
import type { EvalEntry, IndexedEval, ReplayOptions } from "./eval-replay.js";
import { mirror, replayPirate } from "./pirate-replay.js";
import type { PirateReplay } from "./pirate-replay.js";
import { groupRefId, refId, wakeTickOfSeconds } from "./replay.js";
import type { ReplayCall } from "./replay.js";

/** A behaviour under test, as the replay runs it. */
type Behaviour = (ctx: AiContext) => void;

/** The fixture family that reaches the pirate behaviours. */
const FAMILIES = ["pirate"] as const;

const FIXTURES = loadFixtures(FAMILIES);

/** One row of the sweep: the behaviour and the eval floor. */
interface Row {
  readonly name: string;
  /** The evals the fixtures hold today (Pitfall 2: may grow, never fall). */
  readonly atLeast: number;
}

/** Every ported pirate behaviour with the eval count the fixtures hold. */
const ROWS: readonly Row[] = [
  { name: "behaviourFollowGroupLeader", atLeast: 5 },
  { name: "behaviourJoinTargetGroup", atLeast: 1 },
  { name: "behaviourLandOnPlanet", atLeast: 1 },
  { name: "behaviourRobTarget", atLeast: 5 },
];

describe("every pirate behaviour over the pirate fixtures", () => {
  it("should register the four recorded behaviours and behaviourCollectSalvage under their Oolite names", () => {
    // Act / Assert
    expect(Object.keys(pirate.PIRATE_BEHAVIOURS).sort()).toEqual(
      [...ROWS.map((r) => r.name), "behaviourCollectSalvage"].sort(),
    );
    expect(Object.isFrozen(pirate.PIRATE_BEHAVIOURS)).toBe(true);
  });

  it.each(ROWS.map((r) => [r.name, r.atLeast] as const))(
    "should reproduce every recorded eval of %s (at least %i)",
    (name, atLeast) => {
      // Arrange
      const fn = registered(name);
      let compared = 0;
      const found: string[] = [];

      // Act
      for (const fixture of FIXTURES) {
        for (const at of evalsOf(fixture, name)) {
          if (at.entry.kind !== "behaviour") continue;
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

describe("behaviourJoinTargetGroup (:3377-3386)", () => {
  // fighter-join-target-group tick 61: fighter #1, with no group, targets
  // the freighter #2, which leads group 9.
  const fixture = FIXTURES.find(
    (f) => f.scenario.id === "pirate/fighter-join-target-group",
  );
  if (fixture === undefined) throw new Error("no join fixture");
  const at = evalAt(fixture, "behaviourJoinTargetGroup", 1, 61);

  it("should join the target's group through the closed write, then idle", () => {
    // Act
    const run = replay(fixture, at, pirate.behaviourJoinTargetGroup);

    // Assert
    expect(controlLog(run.entered, 1)).toEqual(["joinGroup 9", "perform IDLE"]);
  });

  it("should only idle when the target has no group", () => {
    // Arrange
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        ship: (id) => {
          const ship = view.ship(id);
          return ship === undefined || id !== 2
            ? ship
            : { ...ship, groupId: NO_ENTITY };
        },
      }),
    };

    // Act
    const run = replay(fixture, at, pirate.behaviourJoinTargetGroup, options);

    // Assert
    expect(controlLog(run.entered, 1)).toEqual(["perform IDLE"]);
  });

  it("should fail the replay when the join is skipped (mutation)", () => {
    // Arrange
    const idleOnly: Behaviour = (ctx) => ctx.ctl.perform(ctx.self, "IDLE");

    // Act
    const found = differences(fixture, at, idleOnly);

    // Assert
    expect(found).toEqual([
      'pirate/fighter-join-target-group behaviourJoinTargetGroup ship 1 tick 61: sets [] != ["joinGroup 9"]',
    ]);
  });
});

describe("behaviourRobTarget (:3594-3702)", () => {
  it("should record the demand with a group leader that is another ship through writeShared, before the victim's", () => {
    // Arrange: rob-odds-excellent tick 61, pirate #1 of group 9 robbing the
    // trader #4, with #2 read as the group's leader. The demand is Oolite's
    // ceil(20/20 x (1 + 0.5 + (8 - 3)/8) x (1 + 0.5)) = 4 (draws 3619:29 and
    // 3624:21, odds excellent), under the 40 t two scooping ships hold and
    // the 5 t each of the two that can scoop.
    const fixture = fixtureNamed("pirate/rob-odds-excellent");
    const at = evalAt(fixture, "behaviourRobTarget", 1, 61);
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        groupLeader: (group) => (group === 9 ? 2 : view.groupLeader(group)),
      }),
    };

    // Act
    const run = replay(fixture, at, pirate.behaviourRobTarget, options);

    // Assert
    expect(replayedIntership(run.entered, 1)).toEqual([
      "2.cargodemanded=4",
      "4.cargodemand=4",
    ]);
    expect(ownState(run.ai)["intership.cargodemanded"]).toBeNull();
  });

  it("should stop the scooping walk at the shrinking ship count, as Oolite's loop does (freighter-lead-mission)", () => {
    // Arrange: the freighter #1 scoops, the fighter #2 does not, so the
    // count falls to 2 and the fighter #3 is never asked.
    const fixture = fixtureNamed("pirate/freighter-lead-mission");
    const at = evalAt(fixture, "behaviourRobTarget", 1, 61);

    // Act
    const run = replay(fixture, at, pirate.behaviourRobTarget);

    // Assert
    expect(run.equipmentReads).toEqual([1, 2]);
  });

  it("should only attack and ask for help when a demand is already recorded", () => {
    // Arrange: rob-odds-good, the lone pirate #1 holding a demand of 3.
    const fixture = fixtureNamed("pirate/rob-odds-good");
    const at = evalAt(fixture, "behaviourRobTarget", 1, 61);

    // Act
    const run = replay(fixture, at, pirate.behaviourRobTarget, {
      arrange: (ai) => setCargoDemand(ai, "cargodemanded", 3),
    });

    // Assert
    expect(run.draws).toEqual([]);
    expect(controlLog(run.entered, 1)).toEqual([
      "perform ATTACK_TARGET",
      "requestHelpFromGroup",
    ]);
    expect(replayedIntership(run.entered, 1)).toEqual([]);
    expect(ownState(run.ai)["oolite_lastPirateVictim"]).toBeNull();
    expect(readSlot(run.ai.params, "hs")).toBe("standard");
  });

  it("should fail the replay when the demand draws are not the recorded ones (mutation)", () => {
    // Arrange
    const fixture = fixtureNamed("pirate/rob-odds-excellent");
    const at = evalAt(fixture, "behaviourRobTarget", 1, 61);
    const mutated: Behaviour = (ctx) =>
      pirate.behaviourRobTarget({ ...ctx, random: () => 0 * ctx.random() });

    // Act
    const found = differences(fixture, at, mutated);

    // Assert
    expect(found.some((d) => d.includes("writes on other ships"))).toBe(true);
  });
});

describe("behaviourFollowGroupLeader (:3341-3360)", () => {
  // fighter-follow-leader tick 61: pirate #2 of group 9, led by #1.
  const fixture = fixtureNamed("pirate/fighter-follow-leader");
  const at = evalAt(fixture, "behaviourFollowGroupLeader", 2, 61);

  it("should aim ten seconds ahead of a moving leader along its forward axis, in Oolite's frame", () => {
    // Arrange: the leader at (200000, 0, 1000) in Oolite's frame, with no
    // rotation and 100 m/s, so Oolite's vectorForward is +z there.
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        body: (id) => {
          const body = view.body(id);
          return body === undefined || id !== 1
            ? body
            : { ...body, speed: 100 };
        },
        ship: (id) => {
          const ship = view.ship(id);
          return ship === undefined || id !== 1
            ? ship
            : { ...ship, speed: 100 };
        },
      }),
    };

    // Act
    const run = replay(fixture, at, pirate.behaviourFollowGroupLeader, options);

    // Assert: 200000 + 0, 0 + 0, 1000 + 100 x 10; speed min(300, 150).
    expect(replayedSets(run.entered, 2)).toEqual([
      "setDestination [200000,0,2000]",
      "setDesiredRange 1000",
      "setDesiredSpeed 150",
    ]);
  });

  it("should idle with the standard set when it has no group leader", () => {
    // Arrange
    const options: ReplayOptions = {
      wrapView: (view) => ({ ...view, groupLeader: () => NO_ENTITY }),
    };

    // Act
    const run = replay(fixture, at, pirate.behaviourFollowGroupLeader, options);

    // Assert
    expect(run.draws).toEqual([]);
    expect(controlLog(run.entered, 2)).toEqual(["perform IDLE"]);
    expect(readSlot(run.ai.params, "hs")).toBe("standard");
  });
});

describe("behaviourLandOnPlanet (:3388-3395)", () => {
  it("should slow to a quarter of its top speed, land, and drop its wake and its handlers (enough-loot-planet)", () => {
    // Arrange
    const fixture = fixtureNamed("pirate/enough-loot-planet");
    const at = evalAt(fixture, "behaviourLandOnPlanet", 1, 134);

    // Act
    const run = replay(fixture, at, pirate.behaviourLandOnPlanet, {
      arrange: (ai) => {
        ai.wakeTick = 9999;
      },
    });

    // Assert
    expect(controlLog(run.entered, 1)).toEqual([
      "setDesiredSpeed",
      "perform LAND_ON_PLANET",
    ]);
    expect(replayedSets(run.entered, 1)).toEqual(["setDesiredSpeed 75"]);
    expect(run.ai.wakeTick).toBe(0);
    expect(readSlot(run.ai.params, "hs")).toBeNull();
  });
});

describe("behaviourCollectSalvage (:2882-2889)", () => {
  it("should add the scooped-other handler to the standard set and perform the collect", () => {
    // Arrange: any pirate's think will do; no recorded scenario has a pod.
    const fixture = fixtureNamed("pirate/fighter-join-target-group");
    const at = evalAt(fixture, "behaviourJoinTargetGroup", 1, 61);

    // Act
    const run = replay(fixture, at, pirate.behaviourCollectSalvage, {
      arrange: (ai) => writeSlot(ai.params, "hs", null),
    });

    // Assert
    expect(readSlot(run.ai.params, "hs")).toBe("collectSalvage");
    expect(HANDLER_SETS.collectSalvage).toEqual({
      ...HANDLER_SETS.standard,
      shipScoopedOther: "standard_shipScoopedOther",
    });
    expect(controlLog(run.entered, 1)).toEqual(["perform COLLECT_TARGET"]);
  });
});

describe("the pirate templates (:6263-6437)", () => {
  it("should expand templateLeadPirateMission to Oolite's priority list (:6263-6296)", () => {
    // Assert
    expect(shapeOf(TEMPLATES.templateLeadPirateMission)).toEqual([
      {
        label: "Pirate mission",
        condition: "conditionInNovaSpace",
        truebranch: shapeOf(TEMPLATES.templateWitchspaceJumpAnywhere),
      },
      {
        preconfiguration: "configurationForgetCargoDemand",
        condition: "conditionScannerContainsPirateVictims",
        configuration: "configurationAcquireScannedTarget",
        truebranch: [
          {
            label: "Check odds",
            condition: "conditionCombatOddsGood",
            behaviour: "behaviourRobTarget",
            reconsider: 5,
          },
        ],
      },
      {
        condition: "conditionInInterstellarSpace",
        truebranch: shapeOf(TEMPLATES.templateWitchspaceJumpAnywhere),
      },
      {
        label: "Lurk",
        configuration: "configurationSetDestinationToPirateLurk",
        behaviour: "behaviourApproachDestination",
        reconsider: 30,
      },
    ]);
  });

  it("should expand templateReturnToBaseOrPlanet to Oolite's priority list (:6344-6386), the unconditional planet entry included", () => {
    // Assert: `this.conditionPlanetExists` (:6375) is defined nowhere at
    // the pin, so Oolite's entry has no condition and always holds.
    expect(shapeOf(TEMPLATES.templateReturnToBaseOrPlanet)).toEqual([
      {
        label: "Return to base or planet",
        condition: "conditionFriendlyStationNearby",
        configuration: "configurationSetNearbyFriendlyStationForDocking",
        behaviour: "behaviourDockWithStation",
        reconsider: 30,
      },
      {
        condition: "conditionFriendlyStationExists",
        configuration: "configurationSetDestinationToNearestFriendlyStation",
        behaviour: "behaviourApproachDestination",
        reconsider: 30,
      },
      {
        condition: "conditionHasSelectedPlanet",
        truebranch: [
          {
            preconfiguration: "configurationSetDestinationToSelectedPlanet",
            condition: "conditionNearDestination",
            behaviour: "behaviourLandOnPlanet",
          },
          { behaviour: "behaviourApproachDestination", reconsider: 30 },
        ],
      },
      {
        configuration: "configurationSelectPlanet",
        behaviour: "behaviourReconsider",
      },
      {
        condition: "conditionCanWitchspaceOut",
        configuration: "configurationSelectWitchspaceDestination",
        behaviour: "behaviourEnterWitchspace",
        reconsider: 20,
      },
    ]);
  });

  it("should expand templateWitchspaceJumpInbound to Oolite's priority list (:6417-6437)", () => {
    // Assert
    expect(shapeOf(TEMPLATES.templateWitchspaceJumpInbound)).toEqual([
      {
        label: "Jump inbound",
        preconfiguration: "configurationSelectWitchspaceDestinationInbound",
        condition: "conditionCanWitchspaceOnRoute",
        behaviour: "behaviourEnterWitchspace",
        reconsider: 20,
      },
      {
        condition: "conditionReadyToSunskim",
        configuration: "configurationSetDestinationToSunskimEnd",
        behaviour: "behaviourSunskim",
        reconsider: 20,
      },
      {
        condition: "conditionSunskimPossible",
        configuration: "configurationSetDestinationToSunskimStart",
        behaviour: "behaviourApproachDestination",
        reconsider: 30,
      },
    ]);
  });
});

/** A priority list as plain data: every function by its name, the fields in Oolite's names. */
function shapeOf(list: PriorityList): unknown[] {
  return list.map((entry) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(entry) as [string, unknown][]) {
      if (typeof value === "function") out[key] = value.name;
      else if (Array.isArray(value)) out[key] = shapeOf(value as PriorityList);
      else out[key] = value;
    }
    return out;
  });
}

/** The loaded pirate fixture `id`. */
function fixtureNamed(id: string): AiFixture {
  const found = FIXTURES.find((f) => f.scenario.id === id);
  if (found === undefined) throw new Error(`no fixture ${id}`);
  return found;
}

// ---------------------------------------------------------------------------
// The replay

/** What one behaviour replay saw beyond the pirate replay's record. */
interface BehaviourReplay extends PirateReplay<void> {
  /** The actor's control calls as they were made (the oracle records a set when it is made). */
  readonly entered: readonly ReplayCall[];
  /** The control calls as they returned (the oracle records a call when it returns). */
  readonly returned: readonly ReplayCall[];
  readonly ownBefore: OwnState;
  readonly defenseBefore: readonly EntityId[];
  readonly courseReads: number;
  /** The ships whose cargo scoops the behaviour asked about, in order (`hasEquipmentProviding`). */
  readonly equipmentReads: readonly EntityId[];
}

/** The actor's own state a pirate behaviour writes, under Oolite's names. */
type OwnState = Readonly<Record<string, unknown>>;

const INTERSHIP_FIELDS: readonly CargoDemandField[] = [
  "cargodemand",
  "cargodemanded",
  "cargodemandmet",
  "cargodemandpaid",
];

/** The actor's parameters and `oolite_intership` fields a pirate behaviour writes. */
function ownState(ai: AiComponent): OwnState {
  const victim = readEntry(ai, "lastPirateVictim");
  const intership = Object.fromEntries(
    INTERSHIP_FIELDS.map((field) => {
      const value = cargoDemand(ai, field);
      return [`intership.${field}`, value === -1 ? null : value];
    }),
  );
  return {
    oolite_lastPirateVictim: victim === NO_ENTITY ? null : victim,
    oolite_waypoints: readSlot(ai.params, "wp"),
    ...intership,
  };
}

/**
 * Replay `at` through `fn` on the priority module over `PRIORITY_TABLES`: the
 * handler set, the wake, the pirate comms role and the comms clock restored
 * from the trace before it; the course checks answered as recorded; nested
 * self-addressed events delivered to the module at their call.
 */
function replay(
  fixture: AiFixture,
  at: IndexedEval,
  fn: Behaviour,
  options: ReplayOptions = {},
): BehaviourReplay {
  const self = at.entry.ship;
  const entered: ReplayCall[] = [];
  const returned: ReplayCall[] = [];
  const courses = recordedCourses(at.entry);
  let courseReads = 0;
  const equipmentReads: EntityId[] = [];
  let ownBefore: OwnState = {};
  let defenseBefore: readonly EntityId[] = [];
  const module = makePriorityAi(PRIORITY_TABLES);
  const wrapControl = (ctl: ShipControl): ShipControl =>
    new Proxy(ctl, {
      get(target, member) {
        if (typeof member !== "string") return undefined;
        const inner = Reflect.get(target, member) as (
          ...a: unknown[]
        ) => unknown;
        return (...args: unknown[]): unknown => {
          entered.push({ member, args });
          const result = Reflect.apply(inner, target, args);
          returned.push({ member, args });
          return result;
        };
      },
    });
  const run = replayPirate(fixture, at, fn, {
    ...options,
    module,
    nestedFromEval: true,
    wrapControl: (ctl) => wrapControl(options.wrapControl?.(ctl) ?? ctl),
    wrapView: (view) => {
      const led = withRecordedLeaders(view, leadersBefore(fixture, at.index));
      const wrapped = options.wrapView?.(led) ?? led;
      return {
        ...wrapped,
        equipment: (id, key) => {
          if (key === "EQ_CARGO_SCOOPS") equipmentReads.push(id);
          return wrapped.equipment(id, key);
        },
        courseHazard: () => {
          const answer = courses[courseReads] ?? NO_ENTITY;
          courseReads += 1;
          return answer;
        },
      };
    },
    arrange: (ai) => {
      writeSlot(ai.params, "hs", handlerSetAt(fixture, at.index, self));
      ai.wakeTick = wakeTickBefore(fixture, at.index, self);
      // The pirate scripts' comms role (`oolite-pirateAI.js:39`); the role
      // lists only the generic personality.
      setCommsRole(ai, "pirate");
      setCommsPersonality(ai, "generic");
      const clock = commsClockAt(fixture, at.index, self);
      setLastCommSent(ai, clock.sent);
      setLastCommHeard(ai, clock.heard);
      options.arrange?.(ai);
      ownBefore = ownState(ai);
      defenseBefore = [...(readSlot(ai.params, "def") ?? [])];
    },
  });
  return {
    ...run,
    entered,
    returned,
    ownBefore,
    defenseBefore,
    courseReads,
    equipmentReads,
  };
}

/**
 * The group leaders the trace appointed before `index` (`group.leader = ...`,
 * the oracle's `set` entries on `group:N`), last one wins: the facts hold
 * only the leader at the start.
 */
function leadersBefore(
  fixture: AiFixture,
  index: number,
): ReadonlyMap<EntityId, EntityId> {
  const leaders = new Map<EntityId, EntityId>();
  for (const entry of fixture.trace.slice(0, index)) {
    if (entry.type !== "set" || entry.member !== "leader") continue;
    const match = /^group:(\d+)$/.exec(entry.on ?? "");
    if (match?.[1] === undefined) continue;
    leaders.set(Number(match[1]), refId(entry.value));
  }
  return leaders;
}

/** `view` with the recorded leaders (weak, as the facts view: a dead one reads none). */
function withRecordedLeaders(
  view: WorldView,
  leaders: ReadonlyMap<EntityId, EntityId>,
): WorldView {
  return {
    ...view,
    groupLeader: (group) => {
      const leader = leaders.get(group);
      if (leader === undefined) return view.groupLeader(group);
      return view.ship(leader) === undefined ? NO_ENTITY : leader;
    },
  };
}

/** The registered pirate behaviour `name`; throws when it is not registered. */
function registered(name: string): Behaviour {
  const found = Object.entries(pirate.PIRATE_BEHAVIOURS).find(
    ([key]) => key === name,
  );
  if (found === undefined) throw new Error(`${name} is not registered`);
  return found[1];
}

/** The first recorded eval of `fn` by `ship` at `tick` in `fixture`. */
function evalAt(
  fixture: AiFixture,
  fn: string,
  ship: number,
  tick: number,
): IndexedEval {
  const at = evalsOf(fixture, fn).find(
    (e) => e.entry.ship === ship && e.entry.tick === tick,
  );
  if (at === undefined) {
    throw new Error(
      `${fixture.scenario.id}: no ${fn} eval of ship ${String(ship)} at tick ${String(tick)}`,
    );
  }
  return at;
}

// ---------------------------------------------------------------------------
// The trace before and after the eval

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
  const wanted = handlerKeys(names);
  if (wanted.length === 0) return null;
  for (const [id, set] of Object.entries(HANDLER_SETS)) {
    if (JSON.stringify(Object.keys(set).sort()) === JSON.stringify(wanted)) {
      return id;
    }
  }
  throw new Error(`no handler set has the names ${wanted.join(",")}`);
}

/** Oolite's handler names as the keys of a Wegolite handler set, sorted. */
function handlerKeys(names: readonly string[]): string[] {
  return names
    .filter(
      (n) => n !== "aiAwoken" && n !== "shipDied" && n !== "shipKilledOther",
    )
    .map((n) => (n === "shipBeingAttacked" ? "shipAttacked" : n))
    .sort();
}

/** The event names the handler set `id` handles; none for no set. */
function handlerNames(id: string | null): string[] {
  const set =
    id === null
      ? undefined
      : Object.entries(HANDLER_SETS).find(([k]) => k === id)?.[1];
  return set === undefined ? [] : Object.keys(set).sort();
}

/** The handler names the oracle's last `handlers` entry of the ship in the eval's span holds. */
function handlersAfter(fixture: AiFixture, at: IndexedEval): string[] {
  let names: string[] | null = null;
  for (const entry of fixture.trace.slice(0, spanEnd(fixture, at))) {
    if (entry.type === "handlers" && entry.ship === at.entry.ship) {
      names = entry.names;
    }
  }
  return names === null ? [] : handlerKeys(names);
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
      wake = wakeTickOfSeconds(entry.value);
    }
  }
  return wake;
}

/** The wake the eval left: its last own `AIScriptWakeTime` write, else the wake before it. */
function expectedWake(fixture: AiFixture, at: IndexedEval): number {
  const writes = at.entry.sets.filter(
    (s) => s.ship === at.entry.ship && s.member === "AIScriptWakeTime",
  );
  const last = writes.at(-1)?.value;
  return typeof last === "number"
    ? wakeTickOfSeconds(last)
    : wakeTickBefore(fixture, at.index, at.entry.ship);
}

/** The ship's comms clock before `index`: its last sent message and its last heard one. */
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
      entry.fn === "responseComponent_standard_commsMessageReceived"
    ) {
      heard = tick;
    }
  }
  return { sent, heard };
}

/**
 * The end of the eval's span: the first entry at a later tick, a wake, an
 * injection or a walk (the next think of any ship).
 */
function spanEnd(fixture: AiFixture, at: IndexedEval): number {
  for (let i = at.index + 1; i < fixture.trace.length; i += 1) {
    const entry = fixture.trace[i];
    if (entry === undefined) break;
    if ("tick" in entry && entry.tick > at.entry.tick) return i;
    if (
      entry.type === "wake" ||
      entry.type === "inject" ||
      entry.type === "walk"
    ) {
      return i;
    }
  }
  return fixture.trace.length;
}

/** The actor's `oolite_intership` writes the oracle recorded in the eval's span, by owner. */
function recordedIntership(
  fixture: AiFixture,
  at: IndexedEval,
): { own: Record<string, unknown>; others: string[] } {
  const own: Record<string, unknown> = {};
  const others: string[] = [];
  for (const entry of fixture.trace.slice(at.index + 1, spanEnd(fixture, at))) {
    if (entry.type !== "intership" || entry.by !== at.entry.ship) continue;
    const value = intershipValue(entry.value);
    if (entry.ship === at.entry.ship) own[`intership.${entry.key}`] = value;
    else others.push(`${String(entry.ship)}.${entry.key}=${String(value)}`);
  }
  return { own, others };
}

/** A recorded intership value as the packed field reads back: a flag as 1 or 0, a delete as null. */
function intershipValue(value: AiValue | undefined): number | null {
  if (typeof value === "boolean") return value ? 1 : 0;
  return typeof value === "number" ? value : null;
}

/** The replay's `writeShared` calls on other ships, in the recorded notation. */
function replayedIntership(
  calls: readonly ReplayCall[],
  self: number,
): string[] {
  return calls.flatMap((c) => {
    if (c.member !== "writeShared" || c.args[0] !== self) return [];
    const value = c.args[4];
    const packed =
      typeof value === "boolean" ? (value ? 1 : 0) : (value as number);
    return [`${String(c.args[1])}.${String(c.args[3])}=${String(packed)}`];
  });
}

/** A recorded parameter as `ownState` decodes it. */
function decodeParameter(key: string, value: AiValue): unknown {
  if (key === "oolite_lastPirateVictim") {
    const id = refId(value);
    return id === NO_ENTITY ? null : id;
  }
  if (key === "oolite_waypoints") {
    if (!Array.isArray(value)) return null;
    return value.flatMap((v) =>
      typeof v === "object" && v !== null && "v" in v ? [...v.v] : [],
    );
  }
  return undefined;
}

/** The actor's own recorded parameter writes over `before`; a key `ownState` does not hold is undecoded. */
function expectedOwn(
  before: OwnState,
  fixture: AiFixture,
  at: IndexedEval,
): { state: OwnState; undecoded: string[] } {
  const next: Record<string, unknown> = { ...before };
  const undecoded: string[] = [];
  for (const write of at.entry.params) {
    if (write.ship !== at.entry.ship) continue;
    if (!Object.hasOwn(next, write.key)) {
      undecoded.push(write.key);
      continue;
    }
    next[write.key] = decodeParameter(write.key, write.value);
  }
  return {
    state: { ...next, ...recordedIntership(fixture, at).own },
    undecoded,
  };
}

/** The recorded `checkCourseToDestination` answers of the actor, in order. */
function recordedCourses(entry: EvalEntry): EntityId[] {
  return entry.calls
    .filter(
      (c) => c.member === "checkCourseToDestination" && c.ship === entry.ship,
    )
    .map((c) => refId(c.returned));
}

/** The ship-set members, as the control names them. */
const SET_MEMBERS: Readonly<Record<string, string>> = {
  target: "setTarget",
  destination: "setDestination",
  desiredRange: "setDesiredRange",
  desiredSpeed: "setDesiredSpeed",
};

/** The actor's recorded ship sets of the eval, in order (the wake excluded), positions in Oolite's frame. */
function recordedSets(entry: EvalEntry): string[] {
  return entry.sets
    .filter((s) => s.ship === entry.ship && s.member !== "AIScriptWakeTime")
    .map((s) => {
      if (s.member === "group")
        return `joinGroup ${String(groupRefId(s.value))}`;
      if (s.member === "target") return `setTarget ${String(refId(s.value))}`;
      const value = s.value;
      const decoded =
        typeof value === "object" && value !== null && "v" in value
          ? [...value.v]
          : value;
      return `${SET_MEMBERS[s.member] ?? `set ${s.member}`} ${JSON.stringify(decoded)}`;
    });
}

/** The replay's ship sets and group joins of the actor in the same notation, a destination mirrored back. */
function replayedSets(calls: readonly ReplayCall[], self: number): string[] {
  return calls.flatMap((c) => {
    if (c.args[0] !== self) return [];
    const value = c.args[1];
    switch (c.member) {
      case "joinGroup":
        return [`joinGroup ${String(value)}`];
      case "setTarget":
        return [`setTarget ${String(value)}`];
      case "setDestination": {
        const v = mirror(value as Vec3);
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
  performFlyToRangeFromDestination: "FLY_RANGE_FROM_DESTINATION",
  performIdle: "IDLE",
  performLandOnPlanet: "LAND_ON_PLANET",
};

/** The engine calls compared elsewhere (the defense targets, the reads, the comms). */
const NOT_CONTROL_CALLS = new Set([
  "addDefenseTarget",
  "removeDefenseTarget",
  "clearDefenseTargets",
  "threatAssessment",
  "checkCourseToDestination",
  "hasEquipmentProviding",
  "commsMessage",
]);

/** The control calls the actor made in the eval, as the oracle recorded them (a group's own calls excluded). */
function recordedCalls(entry: EvalEntry): string[] {
  return entry.calls.flatMap((c) => {
    if (c.ship !== entry.ship || c.on !== undefined) return [];
    if (NOT_CONTROL_CALLS.has(c.member)) return [];
    const perform = PERFORMS[c.member];
    return [perform === undefined ? c.member : `perform ${perform}`];
  });
}

/** The control members the replay compares with the oracle's calls. */
const REPLAYED_MEMBERS = new Set(["requestHelpFromGroup"]);

/** The replay's control calls of the actor in the same notation. */
function replayedCalls(calls: readonly ReplayCall[], self: number): string[] {
  return calls.flatMap((c) => {
    if (c.args[0] !== self) return [];
    if (c.member === "perform") return [`perform ${String(c.args[1])}`];
    return REPLAYED_MEMBERS.has(c.member) ? [c.member] : [];
  });
}

/** The actor's sets and calls in the order they were made, for the unit cases. */
function controlLog(calls: readonly ReplayCall[], self: number): string[] {
  return calls.flatMap((c) => {
    if (c.args[0] !== self) return [];
    if (c.member === "perform") return [`perform ${String(c.args[1])}`];
    if (c.member === "joinGroup") return [`joinGroup ${String(c.args[1])}`];
    return [c.member];
  });
}

/** `before` with the actor's recorded defense-target writes applied in order. */
function expectedDefense(
  before: readonly number[],
  entry: EvalEntry,
): number[] {
  let def = [...before];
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

/** What differs between one replayed behaviour and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  fn: Behaviour,
): string[] {
  const { entry } = at;
  const self = entry.ship;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(self)} tick ${String(entry.tick)}`;
  const run = replay(fixture, at, fn);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  compare("draws", run.draws, entry.draws);
  const own = expectedOwn(run.ownBefore, fixture, at);
  compare("undecoded parameters", own.undecoded, []);
  compare("own state", ownState(run.ai), own.state);
  compare(
    "writes on other ships",
    replayedIntership(run.entered, self),
    recordedIntership(fixture, at).others,
  );
  compare("sets", replayedSets(run.entered, self), recordedSets(entry));
  compare("calls", replayedCalls(run.returned, self), recordedCalls(entry));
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
    expectedDefense(run.defenseBefore, entry),
  );
  compare("course reads", run.courseReads, recordedCourses(entry).length);
  compare(
    "cargo scoop reads",
    run.equipmentReads,
    entry.calls
      .filter((c) => c.member === "hasEquipmentProviding")
      .map((c) => c.ship),
  );
  compare("wake", run.ai.wakeTick, expectedWake(fixture, at));
  compare(
    "handlers after",
    handlerNames(readSlot(run.ai.params, "hs")),
    handlersAfter(fixture, at),
  );
  return out;
}
