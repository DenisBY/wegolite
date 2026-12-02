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
  distance,
  getParameter,
  makePriorityAi,
  reconsiderIn,
  reconsiderNow,
  setParameter,
  setPriorities,
  walkPriorities,
} from "../../../../src/sim/ai/priority/engine.js";
import type {
  PriorityCtx,
  PriorityList,
  PriorityStep,
  PriorityTables,
} from "../../../../src/sim/ai/priority/engine.js";
import {
  cachedPosition,
  isStarted,
  ltcacheEntry,
  readSlot,
  setLtcacheEntry,
} from "../../../../src/sim/ai/priority/state.js";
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
  refId,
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
      responses: {},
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

describe("reconsiderNow, reconsiderIn and the caches over a trader's wakes", () => {
  it.each([
    ["core/reconsider-bands"],
    ["core/earlier-wake"],
    ["core/ltcache-expiry"],
    ["core/stale-cache-handler"],
  ])("should wake every ship of %s on the oracle's ticks", (id) => {
    // Arrange
    const fixture = loadAiFixture(id);
    const traders = fixture.facts.ships.filter((s) => s.role === "trader");
    expect(traders.length).toBeGreaterThan(0);

    for (const trader of traders) {
      const module = makePriorityAi(
        standInTables({ trader: standInTraderList([]) }),
      );
      const ai = createPriorityAi("trader", 0);

      // Act
      const run = wakeTimeline(fixture, trader.id, module, ai, (ctx, tick) => {
        applyInjections(fixture, trader.id, ctx, tick);
      });

      // Assert
      expect(run.wakes, `ship ${String(trader.id)}`).toEqual(
        wakeTicks(fixture, trader.id),
      );
    }
  });

  it("should wake each accuracy band on the oracle's tick from a cleared wake (core/reconsider-bands)", () => {
    // Arrange
    const fixture = loadAiFixture("core/reconsider-bands");

    for (const trader of fixture.facts.ships) {
      const [first, second] = wakeTicks(fixture, trader.id);
      if (first === undefined) throw new Error("no first wake");

      // Act: behaviourReconsider's reconsiderNow (:3470) on the first wake.
      const run = replayEval(
        fixture,
        { kind: "point", ship: trader.id, tick: first },
        (ctx) => {
          reconsiderNow(ctx);
        },
      );

      // Assert
      expect(run.wakeTick, `accuracy ${String(trader.accuracy)}`).toBe(second);
    }
  });

  it("should clear __ltcache only once its 60 s are past, and __cache on every reconsideration (core/ltcache-expiry)", () => {
    // Arrange
    const fixture = loadAiFixture("core/ltcache-expiry");
    const seen: CacheSnapshot[] = [];
    const module = makePriorityAi(
      standInTables({ trader: standInTraderList(seen) }),
    );

    // Act
    wakeTimeline(fixture, 1, module, createPriorityAi("trader", 0));

    // Assert: what the first function of each walk read, as the oracle's
    // first eval entry of that tick records it.
    expect(seen).toEqual(oracleCacheSnapshots(fixture, 1));
  });

  it("should let a handler between two thinks read the position the last reconsideration cached (core/stale-cache-handler)", () => {
    // Arrange: the handler's eval entry, restored; the pending wake is the
    // one the first wake set.
    const fixture = loadAiFixture("core/stale-cache-handler");
    const response = fixture.trace.find(
      (e) =>
        e.type === "eval" &&
        e.fn === "responseComponent_standard_helpRequestReceived",
    );
    if (response?.type !== "eval") throw new Error("no handler eval");
    const pending = wakeTicks(fixture, 1)[1] ?? 0;

    // Act
    const run = replayEval(
      fixture,
      { kind: "eval", entry: response, tree: "trader" },
      (ctx) => {
        ctx.ai.wakeTick = pending;
        return standInHelpRequestReceived(ctx, 2);
      },
    );

    // Assert: 24 km from the cached point, not 27 km from where the ship is
    // now, so the handler asks to reconsider (earlier wake kept) and flies
    // nowhere.
    expect(run.result).toBe(24000);
    expect(run.calls.filter((c) => c.member === "perform")).toEqual([]);
    expect(run.wakeTick).toBe(pending);
  });
});

// Helpers (Task 3)

/** Scanner range of the fixtures' traders (`scannerRange` fact). */
const SCANNER_RANGE = 25600;

interface CacheSnapshot {
  readonly tick: number;
  readonly fineThreshold: number;
  readonly nearestStation: number;
  readonly positionCached: boolean;
}

/**
 * The trader's list as the timing fixtures walk it (`oolite-traderAI.js`,
 * paths `[4,t,0,f,0]` and `[4,t,0,t,0]`), stood in: a station selected means
 * `behaviourDockWithStation` with `reconsider: 30` (`:121-126`); none means
 * the trade-station configuration (its `:4233` draw, the conditions' caching
 * of the position and the fine threshold) and `behaviourReconsider`
 * (`reconsiderNow`, `:3465-3471`). The first entry records the caches the
 * walk starts with.
 */
function standInTraderList(seen: CacheSnapshot[]): PriorityList {
  return [
    {
      preconfiguration: (ctx) => {
        seen.push({
          tick: ctx.view.tick,
          fineThreshold: ltcacheEntry(ctx.ai, "fineThreshold"),
          nearestStation: ltcacheEntry(ctx.ai, "nearestStation"),
          positionCached: cachedPosition(ctx.ai) !== null,
        });
      },
      condition: () => false,
    },
    {
      condition: (ctx) => getParameter(ctx, "stn") !== null,
      behaviour: () => undefined,
      reconsider: 30,
    },
    {
      configuration: (ctx) => {
        distance(ctx, ctx.view.mainStation());
        setLtcacheEntry(ctx.ai, "fineThreshold", 32);
        ctx.random();
        setParameter(ctx, "stn", ctx.view.mainStation());
      },
      behaviour: (ctx) => {
        reconsiderNow(ctx);
      },
    },
  ];
}

/**
 * `responseComponent_standard_helpRequestReceived`'s branch for a ship with
 * no hostile target (`:5093-5107`): too far by the cached `distance()`, fly
 * to it; else `reconsiderNow`. Returns the distance it read.
 */
function standInHelpRequestReceived(ctx: PriorityCtx, enemy: number): number {
  const d = distance(ctx, enemy);
  if (d > SCANNER_RANGE) {
    ctx.ctl.perform(ctx.self, "TRACK_TARGET");
    return d;
  }
  reconsiderNow(ctx);
  return d;
}

/** The fixture's injected calls for `ship` at `tick`, applied on `ctx`. */
function applyInjections(
  fixture: AiFixture,
  ship: number,
  ctx: PriorityCtx,
  tick: number,
): void {
  for (const injection of fixture.injections) {
    if (injection.ship !== ship || injection.tick !== tick) continue;
    const op = injection.op;
    if (op.kind === "reconsiderIn") reconsiderIn(ctx, op.delta);
    else if (op.kind === "reconsiderNow") reconsiderNow(ctx);
    else if (op.kind === "event" && op.name === "helpRequestReceived") {
      standInHelpRequestReceived(ctx, refId(op.args[1]));
    } else {
      throw new Error(`no stand-in for the injection ${op.kind}`);
    }
  }
}

/** The caches each walk of `ship` started with, from the oracle's first eval entry per wake. */
function oracleCacheSnapshots(
  fixture: AiFixture,
  ship: number,
): CacheSnapshot[] {
  const out: CacheSnapshot[] = [];
  const wakes = new Set(wakeTicks(fixture, ship));
  for (const entry of fixture.trace) {
    if (entry.type !== "eval" || entry.ship !== ship) continue;
    if (!wakes.has(entry.tick) || out.some((s) => s.tick === entry.tick)) {
      continue;
    }
    const fine = entry.entry.ltcache["oolite_fineThreshold"];
    out.push({
      tick: entry.tick,
      fineThreshold: typeof fine === "number" ? fine : -1,
      nearestStation: refId(entry.entry.ltcache["oolite_nearestStation"]),
      positionCached: "oolite_position" in entry.entry.cache,
    });
  }
  return out;
}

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
    responses: {},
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
