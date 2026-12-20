// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The totality of every response component (Phase 23 plan 23-22, threat
 * T-23-45), its registration, its recorded cuts and the flag tripwire.
 *
 * - Every response id of `RESPONSE_IDS` names a function in `RESPONSES`.
 * - Over generated views (any target, hostile target, fleeing, energy,
 *   scanner and station), arbitrary packed params, any handler set and
 *   arbitrary event arguments (ids of the world, dead ids, none, fractions,
 *   negative and huge numbers), every response never throws and addresses
 *   every control call to the actor, 200 cases per response.
 * - The recorded cuts do nothing at all, and each names its reason.
 * - A cut flag is set by no tree: the first tree that sets one fails here,
 *   where the branch must be ported or its cut recorded. A flag that a tree
 *   sets although its branch is cut names the FIDELITY row of the cut (plan
 *   25-09).
 * - A ship that is no police and whose tree marks nobody writes no legal
 *   status (threat T-25-24).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { TREE_CONSTANTS } from "../../../../src/sim/ai/priority/flags.js";
import {
  HANDLER_SETS,
  RESPONSE_IDS,
} from "../../../../src/sim/ai/priority/handlers.js";
import type {
  PriorityResponse,
  ResponseArgument,
} from "../../../../src/sim/ai/priority/handlers.js";
import {
  CUT_FLAGS,
  RESPONSE_CUTS,
  RESPONSES,
  SET_BUT_CUT_FLAGS,
} from "../../../../src/sim/ai/priority/responses.js";
import {
  PRIORITY_PARAM_KEYS,
  writeConstructorState,
} from "../../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiContext,
  ParamValue,
} from "../../../../src/sim/ai/types.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import { fakeView, loadAiFixture, recordingControl } from "./replay.js";
import type { ReplayCall } from "./replay.js";

const RUNS = { numRuns: 200 };

describe("RESPONSES", () => {
  it("should hold a function for every response id the handler sets may name", () => {
    // Act
    const missing = RESPONSE_IDS.filter(
      (id) => typeof responseNamed(id) !== "function",
    );

    // Assert
    expect(missing).toEqual([]);
    expect(Object.isFrozen(RESPONSES)).toBe(true);
  });

  it("should hold a function for every response id of every handler set", () => {
    // Act
    const missing = Object.values(HANDLER_SETS)
      .flatMap((set) => Object.values(set))
      .filter((id) => typeof responseNamed(id) !== "function");

    // Assert
    expect(missing).toEqual([]);
  });
});

describe("RESPONSE_CUTS", () => {
  it("should cut exactly the player-tracking and pursuit responses, each with its reason", () => {
    // Assert
    expect(Object.keys(RESPONSE_CUTS).sort()).toEqual([
      "expectWitchspace_shipTargetLost",
      "standard_playerWillEnterWitchspace",
      "trackPlayer_playerWillEnterWitchspace",
    ]);
    for (const reason of Object.values(RESPONSE_CUTS)) {
      expect(reason.length).toBeGreaterThan(20);
    }
  });

  it.each(Object.keys(RESPONSE_CUTS).map((id) => [id]))(
    "should make no call and change no state: %s",
    (id) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Arrange
          const { ctx, calls } = contextOf(c);
          const before = JSON.stringify(ctx.ai);

          // Act
          responseNamed(id)?.(ctx, c.args);

          // Assert
          expect(calls).toEqual([]);
          expect(JSON.stringify(ctx.ai)).toBe(before);
        }),
        { numRuns: 50 },
      );
    },
  );
});

describe("the cut flags", () => {
  const flagsSet = new Set(
    Object.values(TREE_CONSTANTS).flatMap((constants) => constants.flags),
  );

  it("should be set by no tree", () => {
    expect(CUT_FLAGS.filter((flag) => flagsSet.has(flag))).toEqual([]);
    // Plan 32-06: the shuttle tree sets `allowPlanetaryLanding`, so no flag is cut.
    expect(CUT_FLAGS).toEqual([]);
  });

  it("should name an existing FIDELITY row for each flag a tree sets although its branch is cut", () => {
    // Arrange
    const rows = new Set(
      [
        ...readFileSync(join(process.cwd(), "FIDELITY.md"), "utf8").matchAll(
          /\|\s*(E-\d+)\s*\|\s*$/gm,
        ),
      ].map((match) => match[1]),
    );

    // Act / Assert
    // Plan 32-09 ports the self-destruct of an abandoned hull (E-320 closed).
    expect(SET_BUT_CUT_FLAGS).toEqual({
      patrolStation: "E-328",
    });
    expect(Object.isFrozen(SET_BUT_CUT_FLAGS)).toBe(true);
    for (const [flag, row] of Object.entries(SET_BUT_CUT_FLAGS)) {
      expect(rows, flag).toContain(row);
      expect([...flagsSet], flag).toContain(flag);
    }
  });
});

describe("the legal status (T-25-24)", () => {
  it.each(RESPONSE_IDS.map((id) => [id]))(
    "should be written by no ship that is no police and marks nobody: %s",
    (id) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Arrange
          const { ctx, calls } = contextOf({
            ...c,
            police: false,
            tree: MARKING_TREES.includes(c.tree) ? "hunter" : c.tree,
          });

          // Act
          responseNamed(id)?.(ctx, c.args);

          // Assert
          expect(calls.filter((call) => isLawWrite(call))).toEqual([]);
        }),
        RUNS,
      );
    },
  );
});

describe("every response's totality (T-23-45)", () => {
  it.each(RESPONSE_IDS.map((id) => [id]))(
    "should never throw and address every control call to the actor: %s",
    (id) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Arrange
          const { ctx, calls } = contextOf(c);

          // Act
          responseNamed(id)?.(ctx, c.args);

          // Assert
          expect(calls.every((call) => call.args[0] === c.self)).toBe(true);
        }),
        RUNS,
      );
    },
  );
});

// Helpers

/** The trees whose script sets `oolite_flag_markOffenders`. */
const MARKING_TREES: readonly string[] = [
  "police",
  "police-station-patrol",
  "defense-ship",
];

function isLawWrite(call: ReplayCall): boolean {
  return call.member === "markOffender" || call.member === "reduceOffence";
}

/** The table viewed by name, so a missing entry reads as undefined. */
const TABLE: Readonly<Record<string, PriorityResponse | undefined>> = RESPONSES;

function responseNamed(id: string): PriorityResponse | undefined {
  return Object.hasOwn(TABLE, id) ? TABLE[id] : undefined;
}

/** One generated case over escort/formation's world (#1 the mother, #2 and #3 her escorts, #100 the main station). */
interface Case {
  readonly self: EntityId;
  /** Whether the actor is a police ship. */
  readonly police: boolean;
  readonly target: EntityId;
  readonly hostile: boolean;
  readonly fleeing: boolean;
  readonly energy: number;
  readonly scanner: readonly EntityId[];
  readonly mainStation: EntityId;
  readonly ecm: boolean;
  readonly tree: string;
  readonly hs: string;
  readonly params: Record<string, ParamValue>;
  readonly args: readonly ResponseArgument[];
  readonly draws: readonly number[];
}

/** Ids of the world, a dead one (999) and none (0). */
const idArb = fc.constantFrom<EntityId>(0, 1, 2, 3, 100, 999);

const argArb: fc.Arbitrary<ResponseArgument> = fc.oneof(
  idArb,
  fc.constant(null),
  fc.double(),
  fc.integer(),
  fc.constantFrom(0x7ffffff0, 0x7fffff01, 2 ** 40),
);

const caseArb: fc.Arbitrary<Case> = fc.record({
  self: fc.constantFrom<EntityId>(1, 2, 3, 999),
  police: fc.boolean(),
  target: idArb,
  hostile: fc.boolean(),
  fleeing: fc.boolean(),
  energy: fc.double({ noNaN: true }),
  scanner: fc.array(idArb),
  mainStation: idArb,
  ecm: fc.boolean(),
  tree: fc.constantFrom(
    "trader",
    "trader-smuggler",
    "trader-courier",
    "escort",
    "hunter",
    ...MARKING_TREES,
    "replay",
  ),
  hs: fc.oneof(fc.constantFrom(...Object.keys(HANDLER_SETS)), fc.string()),
  params: fc.dictionary(
    fc.constantFrom(...PRIORITY_PARAM_KEYS),
    fc.oneof(
      fc.anything(),
      fc.array(fc.oneof(idArb, fc.double())),
      fc.integer(),
    ),
  ) as fc.Arbitrary<Record<string, ParamValue>>,
  args: fc.array(argArb, { maxLength: 3 }),
  draws: fc.array(
    fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
    { minLength: 1 },
  ),
});

const FORMATION = loadAiFixture("escort/formation");

/** The case's world: escort/formation's view with the generated facts over it. */
function viewOf(c: Case): WorldView {
  const view = fakeView(FORMATION, 61);
  return {
    ...view,
    body: (id) => {
      const body = view.body(id);
      return body !== undefined && id === c.self && c.police
        ? { ...body, scanClass: "CLASS_POLICE" }
        : body;
    },
    ship: (id) => {
      const s = view.ship(id);
      return s !== undefined && id === c.self
        ? { ...s, targetId: c.target, energy: c.energy }
        : s;
    },
    scanner: () => c.scanner,
    mainStation: () => c.mainStation,
    hasHostileTarget: () => c.hostile,
    isFleeing: () => c.fleeing,
    equipment: () => c.ecm,
    // The fixture records no threat answer for these ships.
    threatAssessment: () => 1,
  };
}

/** A started priority component of the case's tree, the generated params written over it. */
function componentOf(c: Case): AiComponent {
  const ai: AiComponent = {
    aiKey: "priority",
    params: { tree: c.tree },
    wakeTick: 0,
    nextThinkTick: 0xffffffff,
  };
  writeConstructorState(ai, 7200);
  Object.assign(ai.params, c.params, { tree: c.tree, hs: c.hs });
  return ai;
}

/** The case's context with a control that records every call. */
function contextOf(c: Case): {
  readonly ctx: AiContext;
  readonly calls: readonly ReplayCall[];
} {
  const control = recordingControl(FORMATION, { ship: 0x7ffffffe, tick: 0 });
  let next = 0;
  return {
    ctx: {
      self: c.self,
      view: viewOf(c),
      ctl: control.ctl,
      ai: componentOf(c),
      random: () => {
        const value = c.draws[next % c.draws.length] ?? 0;
        next += 1;
        return value;
      },
    },
    calls: control.calls,
  };
}
