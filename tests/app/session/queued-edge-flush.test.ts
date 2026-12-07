// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The flush of the queued screen edges (quick 261124-pze F2).
 *
 * Node only, no DOM: a real `SessionState`, a docked flight state and a real
 * `createInputState` as the session's input source, with recording doubles for
 * the appliers. The flush mirrors the frame's routing (steps 2, 3 and 6
 * of `frame-loop.ts`), and the input layer runs it before a docked screen key
 * reaches its synchronous sink, so keys pressed in one frame apply in the order
 * they were pressed.
 */

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import { createChartController } from "../../../src/app/session/chart-controller.js";
import { createFlightStatusController } from "../../../src/app/session/flight-status-controller.js";
import { createQueuedEdgeFlush } from "../../../src/app/session/frame-loop.js";
import type { ActionId } from "../../../src/input/actions.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type {
  InputState,
  KeyboardInputSource,
} from "../../../src/input/keyboard.js";
import type { ChartOverlay } from "../../../src/ui/chart.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { installFlightStatus } from "../../helpers/flight-status.js";
import { laveFixture } from "../../helpers/lave.js";

const { system, layout } = laveFixture();

type FlushDeps = Parameters<typeof createQueuedEdgeFlush>[1];

interface Harness {
  readonly ctx: SessionState;
  readonly input: InputState;
  readonly log: string[];
  readonly flush: () => void;
}

/** A docked session with a real input state and recording appliers. */
function harness(overrides: Partial<FlushDeps> = {}): Harness {
  const ctx = createSessionState({
    system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = initFlightState(layout);
  const input = createInputState();
  ctx.runtime.input = input as unknown as KeyboardInputSource;
  const log: string[] = [];
  const deps: FlushDeps = {
    handleChartActions: (actions: readonly ActionId[]) => {
      for (const action of actions) log.push(`chart:${action}`);
    },
    handleFlightStatusActions: (actions: readonly ActionId[]) => {
      for (const action of actions) log.push(`flightStatus:${action}`);
    },
    handleSaveScreenActions: (actions: readonly ActionId[]) => {
      for (const action of actions) log.push(`save:${action}`);
    },
    applyStationAction: (action: ActionId) => {
      log.push(`station:${action}`);
    },
    ...overrides,
  };
  return { ctx, input, log, flush: createQueuedEdgeFlush(ctx, deps) };
}

describe("createQueuedEdgeFlush routing (quick 261124-pze F2)", () => {
  it("returns without an input source", () => {
    const h = harness();
    h.ctx.runtime.input = undefined;
    h.flush();
    expect(h.log).toEqual([]);
  });

  it("always hands the chart edges to the chart handler", () => {
    for (const setup of [
      (h: Harness) => {
        h.ctx.chart.chartOpen = true;
      },
      (h: Harness) => {
        h.ctx.save.saveScreenOpen = true;
      },
      (h: Harness) => {
        h.ctx.runtime.paused = true;
      },
    ]) {
      const h = harness();
      setup(h);
      h.input.setContext("chart");
      h.input.keyDown("Escape");
      h.flush();
      expect(h.log).toEqual(["chart:chartBack"]);
      expect(h.input.drainChartActions()).toEqual([]);
    }
  });

  it("hands the in-flight status edges to their handler after the chart edges", () => {
    const h = harness();
    h.input.keyDown("F5");
    h.input.keyDown("F6");
    h.flush();
    expect(h.log).toEqual(["chart:chart", "flightStatus:stationStatus"]);
    expect(h.input.drainFlightStatusActions()).toEqual([]);
  });

  it("hands the Save/Load edges over with the chart closed and discards them with it open", () => {
    const closed = harness();
    closed.ctx.save.saveScreenOpen = true;
    closed.input.setContext("saveScreen");
    closed.input.keyDown("KeyS");
    closed.flush();
    expect(closed.log).toEqual(["save:saveScreenSave"]);

    const open = harness();
    open.ctx.save.saveScreenOpen = true;
    open.input.setContext("saveScreen");
    open.input.keyDown("KeyS");
    open.ctx.chart.chartOpen = true;
    open.flush();
    expect(open.log).toEqual([]);
    expect(open.input.drainSaveScreenActions()).toEqual([]);
  });

  it("applies the station edges only docked, with no overlay open and not paused", () => {
    const docked = harness();
    docked.input.setContext("dockScreen");
    docked.input.keyDown("Escape");
    docked.flush();
    expect(docked.log).toEqual(["station:stationBack"]);

    for (const setup of [
      (h: Harness) => {
        h.ctx.chart.chartOpen = true;
      },
      (h: Harness) => {
        h.ctx.save.saveScreenOpen = true;
      },
      (h: Harness) => {
        h.ctx.runtime.paused = true;
      },
      (h: Harness) => {
        const state = initFlightState(layout);
        state.mode = "inFlight";
        h.ctx.core.state = state;
      },
    ]) {
      const h = harness();
      h.input.setContext("dockScreen");
      h.input.keyDown("Escape");
      setup(h);
      h.flush();
      expect(h.log).toEqual([]);
      expect(h.input.drainStationActions()).toEqual([]);
    }
  });

  it("drains everything and applies nothing in the game-over state", () => {
    const h = harness();
    h.input.setContext("chart");
    h.input.keyDown("Escape");
    h.ctx.runtime.gameOver = true;
    h.flush();
    expect(h.log).toEqual([]);
    expect(h.input.drainChartActions()).toEqual([]);
    expect(h.input.drainSaveScreenActions()).toEqual([]);
    expect(h.input.drainStationActions()).toEqual([]);
  });

  it("drops a queued F5 in the game-over state", () => {
    const h = harness();
    h.input.keyDown("F5");
    h.ctx.runtime.gameOver = true;
    h.flush();
    expect(h.log).toEqual([]);
    expect(h.input.drainFlightStatusActions()).toEqual([]);
  });
});

describe("the finding sequences through the real input state (quick 261124-pze F2)", () => {
  it("S then F3 on the Save/Load screen saves before Outfitting opens", () => {
    const h = harness();
    h.ctx.save.saveScreenOpen = true;
    h.input.setContext("saveScreen");
    h.input.setQueuedEdgeFlush(h.flush);
    h.input.setStationScreenHandler((action) => {
      h.log.push(`sink:${action}`);
      h.ctx.save.saveScreenOpen = false;
      h.ctx.station.stationScreen = "outfitting";
      h.input.setContext("dockScreen");
    });
    h.input.keyDown("KeyS");
    h.input.keyDown("F3");
    expect(h.log).toEqual(["save:saveScreenSave", "sink:stationOutfitting"]);
    expect(h.ctx.station.stationScreen).toBe("outfitting");
  });

  it("Escape then F6 on the docked chart ends with the chart open", () => {
    const ref: { current?: Harness } = {};
    const live = harness({
      handleChartActions: (actions: readonly ActionId[]) => {
        const h = ref.current;
        if (h === undefined) return;
        for (const action of actions) {
          h.log.push(`chart:${action}`);
          if (action === "chartBack") {
            h.ctx.chart.chartOpen = false;
            h.input.setContext("dockHome");
          }
        }
      },
    });
    ref.current = live;
    live.ctx.chart.chartOpen = true;
    live.input.setContext("chart");
    live.input.setQueuedEdgeFlush(live.flush);
    live.input.setStationScreenHandler((action) => {
      live.log.push(`sink:${action}`);
      if (action === "chart") {
        live.ctx.chart.chartOpen = true;
        live.input.setContext("chart");
      }
    });
    live.input.keyDown("Escape");
    live.input.keyDown("F6");
    expect(live.log).toEqual(["chart:chartBack", "sink:chart"]);
    expect(live.ctx.chart.chartOpen).toBe(true);
    expect(live.input.getContext()).toBe("chart");
  });
});

describe("F5 and F6 in flight with the real controllers (Phase 24, D-07)", () => {
  function flying() {
    const ctx = createSessionState({
      system,
      saveStatus: "absent",
      saveSkipReason: "",
    });
    const state = initFlightState(layout);
    state.mode = "inFlight";
    ctx.core.state = state;
    const input = createInputState();
    ctx.runtime.input = input as unknown as KeyboardInputSource;
    ctx.chart.chart = {
      show: () => undefined,
      hide: () => undefined,
      view: () => undefined,
      viewport: () => ({ width: 800, height: 600 }),
      setTitle: () => undefined,
      resetFind: () => undefined,
    } as unknown as ChartOverlay;
    const chart = createChartController(ctx, {
      galaxy: [system],
      galaxyById: new Map([[system.id, system]]),
      updateProbe: () => undefined,
      syncStationNav: () => undefined,
    });
    installFlightStatus(ctx);
    const flightStatus = createFlightStatusController(ctx, {
      pending: [],
      targetSystem: () => undefined,
      openChart: chart.openChart,
      closeChart: chart.closeChart,
      updateProbe: () => undefined,
    });
    const handed: (readonly ActionId[])[] = [];
    const flush = createQueuedEdgeFlush(ctx, {
      handleChartActions: chart.handleChartActions,
      handleFlightStatusActions: (actions) => {
        handed.push(actions);
        flightStatus.handleFlightStatusActions(actions);
      },
      handleSaveScreenActions: () => undefined,
      applyStationAction: () => undefined,
    });
    return { ctx, input, flush, handed };
  }

  // Oolite's one poll reads F5 before the chart key (PlayerEntityControls.m:
  // 3903-3913, then 3918-3945), so it ends on the chart whatever the order.
  // Here opening the chart switches the input context, which empties the
  // status queue: the F5 edge is dropped, not refused.
  it.each([
    ["F5", "F6"],
    ["F6", "F5"],
  ])("ends on the chart for %s then %s in one frame", (first, second) => {
    const { ctx, input, flush, handed } = flying();

    input.keyDown(first);
    input.keyDown(second);
    flush();

    expect(handed).toEqual([[]]);
    expect(ctx.chart.chartOpen).toBe(true);
    expect(ctx.flightStatus.open).toBe(false);
    expect(input.getContext()).toBe("chart");
  });

  it("ends on the chart too for F5, then F6 a frame later", () => {
    const { ctx, input, flush } = flying();

    input.keyDown("F5");
    flush();
    expect(ctx.flightStatus.open).toBe(true);
    input.keyDown("F6");
    flush();

    expect(ctx.chart.chartOpen).toBe(true);
    expect(ctx.flightStatus.open).toBe(false);
    expect(input.getContext()).toBe("chart");
    expect(ctx.chart.contextBeforeChart).toBe("flight");
  });
});
