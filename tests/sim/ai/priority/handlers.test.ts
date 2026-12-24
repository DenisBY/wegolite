// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's handler sets as data, the argument mapping and the engine
 * effects at delivery (Phase 23 plan 23-11). Expected values come from
 * Oolite's sources at pin 7437f22 (`oolite-priorityai.js:255-299`,
 * `:4888-4946`; `ShipEntity.m`, `ShipEntityAI.m` at the lines cited in
 * `src/sim/ai/priority/handlers.ts`), never from a run of the code under test.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  PRIORITY_TABLES,
  createPriorityAi,
  priorityAi,
} from "../../../../src/sim/ai/priority.js";
import { makePriorityAi } from "../../../../src/sim/ai/priority/engine.js";
import { RESPONSES } from "../../../../src/sim/ai/priority/responses.js";
import type { PriorityTables } from "../../../../src/sim/ai/priority/engine.js";
import {
  ENGINE_EFFECTS,
  HANDLER_SETS,
  STANDARD_SET_IDS,
  applyHandlers,
} from "../../../../src/sim/ai/priority/handlers.js";
import type {
  ResponseArgument,
  ResponseId,
  ResponseTable,
} from "../../../../src/sim/ai/priority/handlers.js";
import {
  addDefenseTarget,
  defenseTargets,
  foundTarget,
  primaryAggressor,
  setPrimaryAggressor,
} from "../../../../src/sim/ai/priority/state.js";
import { AI_EVENT_NAMES } from "../../../../src/sim/ai/types.js";
import type {
  AiComponent,
  AiContext,
  AiEventName,
  ParamValue,
} from "../../../../src/sim/ai/types.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import { createWorldView } from "../../../../src/sim/world/view-impl.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import { laveFixture } from "../../../helpers/lave.js";
import { startedComponent } from "./replay.js";

const { layout } = laveFixture();

describe("HANDLER_SETS", () => {
  it("should map every handler name of responsesAddStandard, read from the standard set, to a name in AI_EVENT_NAMES", () => {
    // Arrange: responsesAddStandard's assignments (:4890-4915) without the
    // kill entry, Oolite's shipBeingAttacked spelt shipAttacked.
    const oolite = [
      "approachingPlanetSurface",
      "cargoDumpedNearby",
      "cascadeWeaponDetected",
      "commsMessageReceived",
      "distressMessageReceived",
      "escortAccepted",
      "helpRequestReceived",
      "offenceCommittedNearby",
      "shipAcceptedEscort",
      "shipAttackedOther",
      "shipAttackedWithMissile",
      "shipAttackerDistracted",
      "shipAttacked",
      "shipBeingAttackedUnsuccessfully",
      "shipFiredMissile",
      "shipLaunchedEscapePod",
      "shipLaunchedFromStation",
      "shipWillEnterWormhole",
      "wormholeSuggested",
      "shipTargetLost",
      "playerWillEnterWitchspace",
    ];

    // Act
    const names = Object.keys(HANDLER_SETS.standard);

    // Assert
    expect([...names].sort()).toEqual([...oolite].sort());
    for (const name of names) expect(AI_EVENT_NAMES).toContain(name);
  });

  it("should name only events of AI_EVENT_NAMES in every set, the docking, escort and scooping additions included", () => {
    // Arrange
    const additions = [
      "stationWithdrewDockingClearance", // responsesAddDocking :4929
      "shipAchievedDesiredRange", // :4930, :4944, :2733
      "shipAIFrustrated", // :4931
      "escortDock", // responsesAddEscort :4938
      "shipScoopedFuel", // responsesAddScooping :4945
      "shipWitchspaceBlocked", // behaviourEnterWitchspace :3055
    ];

    // Act
    const names = new Set(
      Object.values(HANDLER_SETS).flatMap((set) => Object.keys(set)),
    );

    // Assert
    for (const name of additions) expect(names).toContain(name);
    for (const name of names) expect(AI_EVENT_NAMES).toContain(name);
  });

  it("should compose the behaviours' additions after the standard responses, later entries winning", () => {
    // Assert: :2959 (docking), :4937 (escort overrides the help request),
    // :3049 (track the player), :3055 (blocked jump), :2733 (approach).
    expect(HANDLER_SETS.docking.shipAIFrustrated).toBe(
      "docking_shipAIFrustrated",
    );
    expect(HANDLER_SETS.docking.helpRequestReceived).toBe(
      "standard_helpRequestReceived",
    );
    expect(HANDLER_SETS.escort.helpRequestReceived).toBe(
      "escort_helpRequestReceived",
    );
    expect(HANDLER_SETS.escort.escortDock).toBe("escort_escortDock");
    expect(HANDLER_SETS.witchspaceTrackPlayer.playerWillEnterWitchspace).toBe(
      "trackPlayer_playerWillEnterWitchspace",
    );
    expect(HANDLER_SETS.witchspaceJump.shipWitchspaceBlocked).toBe(
      "standard_shipWitchspaceBlocked",
    );
    expect(HANDLER_SETS.witchspaceJump.playerWillEnterWitchspace).toBe(
      "standard_playerWillEnterWitchspace",
    );
    expect(HANDLER_SETS.approachDestination.shipAchievedDesiredRange).toBe(
      "standard_shipAchievedDesiredRange",
    );
    expect(HANDLER_SETS.standard.shipAchievedDesiredRange).toBeUndefined();
  });

  it("should carry no kill-notification key in any set, and ENGINE_EFFECTS no kill-notification row", () => {
    // Arrange
    const killNames = ["shipKilledOther", "shipTargetDestroyed"];

    // Act
    const keys = Object.values(HANDLER_SETS).flatMap((set) => Object.keys(set));

    // Assert
    for (const name of killNames) {
      expect(keys).not.toContain(name);
      expect(Object.keys(ENGINE_EFFECTS)).not.toContain(name);
    }
  });

  it("should give the missile no standard response (oolite-missileAI.js, responsesAddMissile :4965-4971)", () => {
    const responses = Object.values(HANDLER_SETS.missile);
    expect(responses.length).toBeGreaterThan(0);
    for (const response of responses) {
      expect(response).not.toMatch(/^standard_/);
    }
  });

  it("should be what PRIORITY_TABLES hands to the module, with plan 23-22's kill entry and frozen response table", () => {
    // Plan 23-22 spreads its kill entry into the standard-composed sets.
    expect(Object.keys(PRIORITY_TABLES.handlerSets)).toEqual(
      Object.keys(HANDLER_SETS),
    );
    for (const [id, set] of Object.entries(HANDLER_SETS)) {
      expect(PRIORITY_TABLES.handlerSets[id]).toMatchObject(set);
    }
    expect(PRIORITY_TABLES.responses).toBe(RESPONSES);
    expect(Object.isFrozen(PRIORITY_TABLES.responses)).toBe(true);
  });
});

describe("STANDARD_SET_IDS", () => {
  it("should hold each id once and equal the sets that map shipAttacked to standard_shipBeingAttacked", () => {
    // Arrange
    const composed = Object.entries(HANDLER_SETS)
      .filter(([, set]) => set.shipAttacked === "standard_shipBeingAttacked")
      .map(([id]) => id);

    // Assert
    expect(new Set(STANDARD_SET_IDS).size).toBe(STANDARD_SET_IDS.length);
    expect([...STANDARD_SET_IDS].sort()).toEqual([...composed].sort());
    expect(STANDARD_SET_IDS.length).toBeGreaterThan(1);
    expect(STANDARD_SET_IDS).toContain("docking");
    expect(STANDARD_SET_IDS).toContain("escort");
  });
});

describe("applyHandlers", () => {
  it("should write hs and nothing else", () => {
    // Arrange
    const ai = startedComponent("trader", 0);
    const before = { ...ai.params };
    const ctx = contextOf(ai, new Set());

    // Act
    applyHandlers(ctx, "docking");

    // Assert
    expect({ ...ai.params, hs: undefined }).toEqual({
      ...before,
      hs: undefined,
    });
    expect(ai.params["hs"]).toBe("docking");
  });

  it("should leave no event handled for an id that names no set, as Oolite's empty handler object", () => {
    // Arrange
    const heard: string[] = [];
    const module = makePriorityAi(tablesRecording(heard));
    const ai = startedComponent("trader", 0);
    const ctx = contextOf(ai, new Set());

    // Act
    applyHandlers(ctx, "docking");
    module.onEvent?.(ctx, { to: 101, name: "shipAIFrustrated" });
    applyHandlers(ctx, "noSuchSet");
    module.onEvent?.(ctx, { to: 101, name: "shipAIFrustrated" });
    module.onEvent?.(ctx, { to: 101, name: "helpRequestReceived", a: 5 });

    // Assert
    expect(heard).toEqual(["docking_shipAIFrustrated(null,null,null)"]);
  });
});

describe("the priority onEvent", () => {
  it("should call the response the active set registers with Oolite's arguments, after the engine effect", () => {
    // Arrange: helpRequestReceived(ally, enemy) (ShipEntityAI.m:328).
    const heard: string[] = [];
    const module = makePriorityAi(
      tablesRecording(heard, (ctx) => `found=${String(foundTarget(ctx.ai))}`),
    );
    const ai = startedComponent("trader", 0);
    const ctx = contextOf(ai, new Set());
    applyHandlers(ctx, "standard");

    // Act
    module.onEvent?.(ctx, {
      to: 101,
      name: "helpRequestReceived",
      a: 201,
      b: 202,
    });

    // Assert
    expect(heard).toEqual(["standard_helpRequestReceived(201,202) found=202"]);
  });

  it("should pass commsMessageReceived its message, then its sender", () => {
    // Arrange: receiveCommsMessage:from: (ShipEntity.m:12412).
    const heard: string[] = [];
    const module = makePriorityAi(tablesRecording(heard));
    const ai = startedComponent("trader", 0);
    const ctx = contextOf(ai, new Set());
    applyHandlers(ctx, "standard");

    // Act
    module.onEvent?.(ctx, {
      to: 101,
      name: "commsMessageReceived",
      a: 301,
      n: 4,
    });

    // Assert
    expect(heard).toEqual(["standard_commsMessageReceived(4,301)"]);
  });

  it("should apply the engine effect and call nothing for an event the active set does not register", () => {
    // Arrange
    const heard: string[] = [];
    const module = makePriorityAi(tablesRecording(heard));
    const ai = startedComponent("trader", 0);
    const ctx = contextOf(ai, new Set());
    applyHandlers(ctx, "standard");

    // Act: shipWitchspaceBlocked (ShipEntityAI.m:2423) has no standard entry.
    module.onEvent?.(ctx, { to: 101, name: "shipWitchspaceBlocked", a: 77 });

    // Assert
    expect(heard).toEqual([]);
    expect(foundTarget(ai)).toBe(77);
  });

  it("should still set the aggressor and the found target for a hit the response ignores (friendly fire)", () => {
    // Arrange: an escort set and no response function (the response would
    // ignore a group member's hit); Oolite writes both at the hit
    // (ShipEntity.m:11474-11475) whatever the script does.
    const module = makePriorityAi({
      trees: {},
      treeStarts: {},
      handlerSets: HANDLER_SETS,
      responses: {},
    });
    const ai = startedComponent("escort", 0);
    const ctx = contextOf(ai, new Set());
    applyHandlers(ctx, "escort");

    // Act
    module.onEvent?.(ctx, { to: 101, name: "shipAttacked", a: 301 });

    // Assert
    expect(primaryAggressor(ai)).toBe(301);
    expect(foundTarget(ai)).toBe(301);
  });

  it("should set the aggressor and the found target on a near miss", () => {
    // Arrange (ShipEntity.m:10231-10232)
    const module = makePriorityAi(tablesRecording([]));
    const ai = startedComponent("trader", 0);
    const ctx = contextOf(ai, new Set());

    // Act
    module.onEvent?.(ctx, {
      to: 101,
      name: "shipBeingAttackedUnsuccessfully",
      a: 302,
    });

    // Assert
    expect(primaryAggressor(ai)).toBe(302);
    expect(foundTarget(ai)).toBe(302);
  });

  it("should pass null for a lost target that is no longer valid, and still remove b from the defense targets and clear an aggressor equal to b", () => {
    // Arrange (ShipEntity.m:8777-8791)
    const heard: string[] = [];
    const module = makePriorityAi(tablesRecording(heard));
    const ai = startedComponent("trader", 0);
    const live = new Set([401, 402]);
    const isLive = (id: number): boolean => live.has(id);
    addDefenseTarget(ai, 401, isLive);
    addDefenseTarget(ai, 402, isLive);
    setPrimaryAggressor(ai, 401);
    const ctx = contextOf(ai, live);
    applyHandlers(ctx, "standard");

    // Act
    module.onEvent?.(ctx, { to: 101, name: "shipTargetLost", b: 401 });

    // Assert
    expect(heard).toEqual(["standard_shipTargetLost(null)"]);
    expect(defenseTargets(ai, isLive)).toEqual([402]);
    expect(primaryAggressor(ai)).toBe(0);
  });

  it("should keep an aggressor that is not the lost target", () => {
    // Arrange
    const module = makePriorityAi(tablesRecording([]));
    const ai = startedComponent("trader", 0);
    setPrimaryAggressor(ai, 403);
    const ctx = contextOf(ai, new Set([401, 403]));

    // Act
    module.onEvent?.(ctx, { to: 101, name: "shipTargetLost", a: 401, b: 401 });

    // Assert
    expect(primaryAggressor(ai)).toBe(403);
  });

  it("should drop an id the view does not answer as valid while it removes b (plan 23-08's liveness rule)", () => {
    // Arrange
    const module = makePriorityAi(tablesRecording([]));
    const ai = startedComponent("trader", 0);
    const everLive = (): boolean => true;
    addDefenseTarget(ai, 401, everLive);
    addDefenseTarget(ai, 402, everLive);
    addDefenseTarget(ai, 405, everLive);
    const live = new Set([401, 402]);
    const ctx = contextOf(ai, live);

    // Act
    module.onEvent?.(ctx, { to: 101, name: "shipTargetLost", b: 401 });

    // Assert
    expect(defenseTargets(ai, everLive)).toEqual([402]);
  });

  it("should change no slot for a shipTargetLost without b (no target was held)", () => {
    // Arrange
    const module = makePriorityAi(tablesRecording([]));
    const ai = startedComponent("trader", 0);
    const live = new Set([401]);
    addDefenseTarget(ai, 401, (id) => live.has(id));
    setPrimaryAggressor(ai, 401);
    const before = JSON.stringify(ai.params);
    const ctx = contextOf(ai, live);

    // Act
    module.onEvent?.(ctx, { to: 101, name: "shipTargetLost" });

    // Assert
    expect(JSON.stringify(ai.params)).toBe(before);
  });

  it("should store the engine effect on a priority-built component that has not started, and run no response", () => {
    // Arrange: fresh from createPriorityAi, as a launching ship is.
    const heard: string[] = [];
    const module = makePriorityAi(tablesRecording(heard));
    const ai = createPriorityAi("trader", 10);
    const ctx = contextOf(ai, new Set());

    // Act
    module.onEvent?.(ctx, { to: 101, name: "shipAttacked", a: 7 });

    // Assert
    expect(primaryAggressor(ai)).toBe(7);
    expect(foundTarget(ai)).toBe(7);
    expect(heard).toEqual([]);
  });

  it("should be the registered module, flagged for the per-think drain and inline self-delivery", () => {
    expect(priorityAi.drainAfterThink).toBe(true);
    expect(typeof priorityAi.onEvent).toBe("function");
  });

  it("should never throw for any params, set id and event, with a response id that has no function", () => {
    const withoutResponses = makePriorityAi({
      ...PRIORITY_TABLES,
      responses: {},
    });
    fc.assert(
      fc.property(
        fc.dictionary(fc.string(), fc.jsonValue()),
        fc.oneof(fc.constantFrom(...Object.keys(HANDLER_SETS)), fc.string()),
        fc.oneof(
          fc.constantFrom(...AI_EVENT_NAMES),
          fc.constantFrom("toString", "__proto__", "constructor"),
        ),
        fc.option(fc.nat(), { nil: undefined }),
        fc.option(fc.nat(), { nil: undefined }),
        fc.boolean(),
        (params, hs, name, a, b, started) => {
          // Arrange
          const ai: AiComponent = started
            ? startedComponent("trader", 0)
            : {
                aiKey: "priority",
                params: { ...(params as Record<string, ParamValue>) },
                wakeTick: 0,
                nextThinkTick: 0,
              };
          ai.params["hs"] = hs;
          const event = {
            to: 101,
            name: name as AiEventName,
            ...(a === undefined ? {} : { a }),
            ...(b === undefined ? {} : { b }),
          };

          // Act / Assert: a table without functions (plan 23-22's responses
          // read the view members this stub does not answer).
          expect(() =>
            withoutResponses.onEvent?.(contextOf(ai, new Set([a ?? 0])), event),
          ).not.toThrow();
        },
      ),
    );
  });
});

describe("the write-through rule at a control call (round-2 R2-M7)", () => {
  it("should let a behaviour read, after a control call, the found target its own handler wrote inline during the call, and keep it after the think", () => {
    // Arrange: the behaviour calls a control member; the stub control runs
    // the module's own onEvent on the same context, synchronously, as the
    // world step's inline sink does (D-21).
    const readAfterCall: number[] = [];
    const tables: PriorityTables = {
      trees: {
        writeThrough: [
          {
            behaviour: (ctx) => {
              applyHandlers(ctx, "standard");
              ctx.ctl.setDesiredSpeed(ctx.self, 0);
              readAfterCall.push(foundTarget(ctx.ai));
            },
          },
        ],
      },
      treeStarts: {},
      handlerSets: HANDLER_SETS,
      responses: {},
    };
    const module = makePriorityAi(tables);
    const ai = startedComponent("writeThrough", 0);
    const world = createWorld(23_11);
    const player = initFlightState(layout);
    const real = createShipControl(world, 101, player.tick);
    const ctx: AiContext = {
      self: 101,
      view: createWorldView(world, player, layout),
      ctl: new Proxy(real, {
        get(target, member, receiver): unknown {
          if (member !== "setDesiredSpeed") {
            return Reflect.get(target, member, receiver);
          }
          return (): void => {
            module.onEvent?.(ctx, {
              to: 101,
              name: "helpRequestReceived",
              a: 501,
              b: 502,
            });
          };
        },
      }) satisfies ShipControl,
      ai,
      random: () => 0.5,
    };

    // Act
    module.think(ctx);

    // Assert
    expect(readAfterCall).toEqual([502]);
    expect(foundTarget(ai)).toBe(502);
  });
});

// Helpers

/**
 * Tables over `HANDLER_SETS` whose every response records
 * `<id>(<args>)`, plus `extra(ctx)` when given.
 */
function tablesRecording(
  heard: string[],
  extra?: (ctx: AiContext) => string,
): PriorityTables {
  const responses: Partial<
    Record<
      ResponseId,
      (ctx: AiContext, args: readonly ResponseArgument[]) => void
    >
  > = {};
  for (const set of Object.values(HANDLER_SETS)) {
    for (const id of Object.values(set)) {
      responses[id] = (ctx, args) => {
        const tail = extra === undefined ? "" : ` ${extra(ctx)}`;
        heard.push(`${id}(${args.map(String).join(",")})${tail}`);
      };
    }
  }
  const table: ResponseTable = responses;
  return {
    trees: {},
    treeStarts: {},
    handlerSets: HANDLER_SETS,
    responses: table,
  };
}

/**
 * A context for ship 101 over `ai`, whose view answers `isValid` from `live`;
 * any other view or control member throws, so a test sees an unexpected read.
 */
function contextOf(ai: AiComponent, live: ReadonlySet<number>): AiContext {
  const view = new Proxy(
    {},
    {
      get(_target, member): unknown {
        if (member === "isValid") return (id: number) => live.has(id);
        throw new Error(`unexpected view member ${String(member)}`);
      },
    },
  );
  const ctl = new Proxy(
    {},
    {
      get(_target, member): unknown {
        throw new Error(`unexpected control member ${String(member)}`);
      },
    },
  );
  return {
    self: 101,
    view: view as WorldView,
    ctl: ctl as ShipControl,
    ai,
    random: () => {
      throw new Error("unexpected draw");
    },
  };
}
