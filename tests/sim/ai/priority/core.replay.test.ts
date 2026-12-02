// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI engine core against the core oracle fixtures (Phase 23,
 * plan 23-08): the start, `setPriorities`' first-wake draw on the strict wake
 * tick, the list walker, and (Task 3) reconsideration timing and the caches.
 *
 * Every expected tick, draw and path comes from a fixture recorded by running
 * Oolite's own `oolite-priorityai.js` (pin 7437f22); the walker's synthetic
 * functions are re-implemented here exactly as the scenario defines them.
 */

import { describe, expect, it } from "vitest";

import {
  makePriorityAi,
  setPriorities,
  walkPriorities,
} from "../../../../src/sim/ai/priority/engine.js";
import type {
  PriorityCtx,
  PriorityList,
  PriorityStep,
  PriorityTables,
} from "../../../../src/sim/ai/priority/engine.js";
import { isStarted, readSlot } from "../../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import { MAX_AI_TICK } from "../../../../src/sim/ai/time.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import { ZERO_INTENT } from "../../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import { stepFlight } from "../../../../src/sim/flight/step.js";
import { identity, vec } from "../../../../src/sim/math.js";
import { DT } from "../../../../src/sim/step.js";
import { stepWorld } from "../../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import { laveFixture } from "../../../helpers/lave.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  drawSites,
  loadAiFixture,
  replayEval,
  wakeTicks,
  wakeTimeline,
} from "./replay.js";

const FIRST_WAKE_SITE = "Resources/Scripts/oolite-priorityai.js:578:41";
const PLAYER_ROLE_SITE = "Resources/Scripts/oolite-priorityai.js:1200:46";

describe("setPriorities", () => {
  it("should take its first wake from one draw and wake on the oracle's strict tick (core/first-wake)", () => {
    // Arrange: the constructor's :1200 draw belongs to playerRoleAssessment
    // (plan 23-23 replays it whole), so this replay starts at the :578 draw.
    const fixture = loadAiFixture("core/first-wake");
    const sites = drawSites(fixture, 1);
    const firstWakeIndex = sites.findIndex((d) => d.site === FIRST_WAKE_SITE);
    expect(firstWakeIndex).toBe(1);

    // Act
    const run = replayEval(
      fixture,
      { kind: "point", ship: 1, tick: 0, drawFrom: firstWakeIndex },
      (ctx) => {
        setPriorities(ctx, "trader");
      },
    );

    // Assert: one draw, the oracle's, and the tick the oracle woke on.
    expect(run.draws).toEqual([sites[firstWakeIndex]?.value]);
    expect(run.wakeTick).toBe(wakeTicks(fixture, 1)[0]);
    expect(run.wakeTick).toBe(61);
  });

  it("should keep the earlier pending wake when a later list is installed (core/walker)", () => {
    // Arrange: the trader's start asked for 0.5 s; the injected list draws
    // 0.75 s, which loses.
    const fixture = loadAiFixture("core/walker");
    const sites = drawSites(fixture, 1);

    // Act
    const run = replayEval(
      fixture,
      { kind: "point", ship: 1, tick: 0, drawFrom: 1 },
      (ctx) => {
        setPriorities(ctx, "trader");
        setPriorities(ctx, "walker");
      },
    );

    // Assert
    expect(run.draws).toEqual(
      sites.filter((d) => d.site === FIRST_WAKE_SITE).map((d) => d.value),
    );
    expect(run.wakeTick).toBe(wakeTicks(fixture, 1)[0]);
    expect(readSlot(run.params, "tree")).toBe("walker");
  });
});

describe("the initialisation think", () => {
  it("should run the constructor, then the tree's start, with the oracle's draws and first wake (core/first-wake)", () => {
    // Arrange
    const fixture = loadAiFixture("core/first-wake");
    const module = makePriorityAi(standInTables({}));
    const ai = createPriorityAi("trader", 0);

    // Act
    const run = wakeTimeline(
      { ...fixture, ticks: { first: 0, last: 0 } },
      1,
      module,
      ai,
    );

    // Assert
    expect(run.thinks).toEqual([0]);
    expect(run.draws).toEqual(
      drawSites(fixture, 1)
        .slice(0, 2)
        .map((d) => d.value),
    );
    expect(
      drawSites(fixture, 1)
        .slice(0, 2)
        .map((d) => d.site),
    ).toEqual([PLAYER_ROLE_SITE, FIRST_WAKE_SITE]);
    expect(ai.wakeTick).toBe(wakeTicks(fixture, 1)[0]);
    expect(ai.nextThinkTick).toBe(MAX_AI_TICK);
    expect(isStarted(ai)).toBe(true);
    expect(readSlot(ai.params, "comm")).toEqual([0, 0, 0]);
    expect(readSlot(ai.params, "crp")).toEqual(["generic", "generic"]);
  });
});

describe("walkPriorities", () => {
  it("should choose the oracle's behaviour by the oracle's path (core/walker)", () => {
    // Arrange
    const fixture = loadAiFixture("core/walker");
    const walker = walkerList([]);
    const firstWalk = fixture.trace.find((e) => e.type === "walk");
    if (firstWalk?.type !== "walk") throw new Error("no walk in core/walker");

    // Act
    const run = replayEval(
      fixture,
      { kind: "point", ship: 1, tick: firstWalk.tick },
      (ctx) => walkPriorities(ctx, walker.list),
    );

    // Assert: the path, the behaviour, and the entry's reconsider wake.
    expect(run.result?.path).toEqual(firstWalk.path);
    expect(run.result?.behaviour).toBe(walker.idle);
    expect(firstWalk.behaviour).toBe("behaviourWalkerIdle");
    expect(run.wakeTick).toBe(wakeTicks(fixture, 1)[1]);
  });

  it("should call every synthetic function in the oracle's order, on every wake (core/walker)", () => {
    // Arrange
    const fixture = loadAiFixture("core/walker");
    const log: string[] = [];
    const module = makePriorityAi(
      standInTables({ walker: walkerList(log).list }),
    );
    const ai = createPriorityAi("trader", 0);

    // Act
    const run = wakeTimeline(fixture, 1, module, ai, (ctx, tick) => {
      if (tick === 0) setPriorities(ctx, "walker");
    });

    // Assert: the wakes, the order of every synthetic call, the behaviour run.
    expect(run.wakes).toEqual(wakeTicks(fixture, 1));
    expect(log).toEqual(oracleSyntheticCalls(fixture));
    expect(
      run.calls
        .filter((c) => c.member === "perform")
        .map((c) => [c.tick, c.args[1]]),
    ).toEqual(
      fixture.trace.flatMap((e) =>
        e.type === "call" && e.member === "performIdle"
          ? [[e.tick, "IDLE"]]
          : [],
      ),
    );
  });
});

describe("a priority ship in a real stepWorld", () => {
  it("should think on its spawn tick, write the constructor state, and wake on its first-wake draw's strict tick", () => {
    // Arrange
    const { layout, config } = laveFixture();
    const player = initFlightState(layout);
    stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    stepFlight(
      player,
      layout,
      config,
      ZERO_INTENT,
      [{ kind: "skipLaunch" }],
      DT,
    );
    const world = createWorld(23_08);
    const spawnTick = player.tick + 1;
    const drawn: number[] = [];
    const inner = makePriorityAi({
      trees: { test: [{ behaviour: () => undefined }] },
      treeStarts: {
        test: (ctx) => {
          setPriorities(ctx, "test");
        },
      },
      handlerSets: {},
    });
    const thinkTicks: number[] = [];
    const registry = {
      priority: {
        think: (ctx: AiContext): void => {
          thinkTicks.push(ctx.view.tick);
          inner.think({
            ...ctx,
            random: () => {
              const value = ctx.random();
              drawn.push(value);
              return value;
            },
          });
        },
      },
    };
    const ai = createPriorityAi("test", spawnTick);
    const spawned = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "test-ship",
        scanClass: "CLASS_NEUTRAL",
        position: vec(0, 0, 0),
        orientation: identity(),
        radius: 50,
        speed: 0,
        ai,
      },
      player.tick,
    );
    expect(spawned.ok).toBe(true);

    // Act
    while (player.tick < spawnTick + 200) {
      stepFlight(player, layout, config, ZERO_INTENT, [], DT);
      stepWorld(world, player, layout, DT, registry);
    }

    // Assert
    expect(thinkTicks[0]).toBe(spawnTick);
    expect(drawn).toHaveLength(1);
    const firstDraw = drawn[0] ?? Number.NaN;
    expect(thinkTicks).toEqual([
      spawnTick,
      strictWakeTick(spawnTick, firstDraw),
    ]);
    const live = world.store.live[0]?.ai;
    expect(live === undefined || live === null ? false : isStarted(live)).toBe(
      true,
    );
  });
});

// Helpers

/** The test tables: the trader's start stood in by its two draws (`:1200`, then `setPriorities`). */
function standInTables(
  trees: Readonly<Record<string, PriorityList>>,
): PriorityTables {
  return {
    trees,
    treeStarts: {
      trader: (ctx: PriorityCtx) => {
        // Stand-in for playerRoleAssessment on a lone ship: one draw (:1200).
        ctx.random();
        setPriorities(ctx, "trader");
      },
    },
    handlerSets: {},
  };
}

/** The first tick T with T / 120 > now / 120 + delay, by linear search. */
function strictWakeTick(now: number, delay: number): number {
  const wake = now / 120 + delay;
  let t = now;
  while (!(t / 120 > wake)) t += 1;
  return t;
}

/**
 * The scenario's list (`core/walker` injections) with its synthetic functions
 * as `scenario.synthetic` defines them; every call is logged by name, and
 * `walker_count` is kept in the closure (a test-only parameter).
 */
function walkerList(log: string[]): {
  readonly list: PriorityList;
  readonly idle: PriorityStep;
} {
  let count = 0;
  const conditionWalkerFalse = (): boolean => {
    log.push("conditionWalkerFalse");
    return false;
  };
  const conditionWalkerTrue = (): boolean => {
    log.push("conditionWalkerTrue");
    return true;
  };
  const configurationWalkerCount = (): void => {
    count += 1;
    log.push(`configurationWalkerCount=${String(count)}`);
  };
  const behaviourWalkerWrong = (ctx: PriorityCtx): void => {
    ctx.ctl.perform(ctx.self, "TUMBLE");
  };
  const behaviourWalkerIdle = (ctx: PriorityCtx): void => {
    ctx.ctl.perform(ctx.self, "IDLE");
  };
  const list: PriorityList = [
    {
      label: "falsebranch that returns nothing",
      preconfiguration: configurationWalkerCount,
      condition: conditionWalkerFalse,
      falsebranch: [
        { notcondition: conditionWalkerTrue, behaviour: behaviourWalkerWrong },
        {
          condition: conditionWalkerTrue,
          truebranch: [
            {
              condition: conditionWalkerFalse,
              behaviour: behaviourWalkerWrong,
            },
          ],
        },
      ],
    },
    {
      notcondition: conditionWalkerTrue,
      truebranch: [{ behaviour: behaviourWalkerWrong }],
    },
    {
      notcondition: conditionWalkerFalse,
      configuration: configurationWalkerCount,
      truebranch: [
        { condition: conditionWalkerFalse, behaviour: behaviourWalkerWrong },
        {
          configuration: configurationWalkerCount,
          behaviour: behaviourWalkerIdle,
          reconsider: 7,
        },
      ],
    },
    { behaviour: behaviourWalkerWrong },
  ];
  return { list, idle: behaviourWalkerIdle };
}

/** The synthetic calls the oracle recorded, in order, in the walker log's form. */
function oracleSyntheticCalls(fixture: AiFixture): string[] {
  const out: string[] = [];
  for (const entry of fixture.trace) {
    if (entry.type !== "eval") continue;
    if (entry.fn === "configurationWalkerCount") {
      const write = entry.params.find((p) => p.key === "walker_count");
      out.push(`configurationWalkerCount=${JSON.stringify(write?.value)}`);
    } else if (entry.fn.startsWith("conditionWalker")) {
      out.push(entry.fn);
    }
  }
  return out;
}
