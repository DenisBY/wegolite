// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-flight status overlay's controller against a real session context and
 * a real input state (Phase 24, D-07). Node only, no DOM; the panel itself is
 * proven in `tests/e2e/flight-status.spec.ts`.
 */

import { describe, expect, it } from "vitest";

import type { GameLoop } from "../../../src/app/game-loop.js";
import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import { createFlightStatusController } from "../../../src/app/session/flight-status-controller.js";
import type { FlightStatusController } from "../../../src/app/session/flight-status-controller.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type {
  InputState,
  KeyboardInputSource,
} from "../../../src/input/keyboard.js";
import type { Command } from "../../../src/sim/commands.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightMode } from "../../../src/sim/flight/state.js";
import { vec } from "../../../src/sim/math.js";
import { installFlightStatus } from "../../helpers/flight-status.js";
import type { MountCall } from "../../helpers/flight-status.js";
import { laveFixture } from "../../helpers/lave.js";

const { system, layout } = laveFixture();

interface Harness {
  readonly ctx: SessionState;
  readonly input: InputState;
  readonly controller: FlightStatusController;
  readonly mountCalls: MountCall[];
  /** How often the fixed-step accumulator was emptied. */
  readonly loopResets: () => number;
  /** The session's command queue, the one the next step drains. */
  readonly pending: Command[];
  /** The chart calls, in order, each with the overlay's state at that time. */
  readonly chartCalls: string[];
  /** Press a key and hand the drained edges over, as one frame does. */
  readonly press: (code: string) => void;
}

function setMode(ctx: SessionState, mode: FlightMode): void {
  const state = initFlightState(layout);
  state.mode = mode;
  ctx.core.state = state;
}

function harness(): Harness {
  const ctx = createSessionState({
    system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  setMode(ctx, "inFlight");
  const input = createInputState();
  ctx.runtime.input = input as unknown as KeyboardInputSource;
  const mountCalls = installFlightStatus(ctx);
  let resets = 0;
  ctx.runtime.loop = {
    reset: () => {
      resets += 1;
    },
  } as unknown as GameLoop;
  const pending: Command[] = [];
  const chartCalls: string[] = [];
  const controller = createFlightStatusController(ctx, {
    pending,
    targetSystem: () => undefined,
    openChart: () => {
      chartCalls.push(`openChart status=${String(ctx.flightStatus.open)}`);
      ctx.chart.chartOpen = true;
      input.setContext("chart");
    },
    closeChart: () => {
      chartCalls.push(`closeChart status=${String(ctx.flightStatus.open)}`);
      ctx.chart.chartOpen = false;
      input.setContext("flight");
    },
    updateProbe: () => undefined,
  });
  return {
    ctx,
    mountCalls,
    pending,
    chartCalls,
    loopResets: () => resets,
    input,
    controller,
    press: (code) => {
      input.keyDown(code);
      controller.handleFlightStatusActions(input.drainFlightStatusActions());
    },
  };
}

describe("F5 in flight reaches the overlay (D-07)", () => {
  it.each(["F5", "Digit5"])(
    "queues %s for the overlay and for nothing else",
    (code) => {
      const { input } = harness();
      const sunk: string[] = [];
      input.setStationScreenHandler((action) => sunk.push(action));

      expect(input.keyDown(code)).toBe(true);

      expect(input.drainStationActions()).toEqual([]);
      expect(input.drainChartActions()).toEqual([]);
      expect(input.drainCommands()).toEqual([]);
      expect(sunk).toEqual([]);
      expect(input.drainFlightStatusActions()).toEqual(["stationStatus"]);
    },
  );

  it("opens the overlay in its own input context", () => {
    const { ctx, input, press } = harness();
    press("F5");
    expect(ctx.flightStatus.open).toBe(true);
    expect(input.getContext()).toBe("flightStatus");
  });

  it.each(["docked", "launching", "dead"] as const)(
    "refuses to open while %s",
    (mode) => {
      const { ctx, input, controller } = harness();
      setMode(ctx, mode);
      controller.handleFlightStatusActions(["stationStatus"]);
      expect(ctx.flightStatus.open).toBe(false);
      expect(input.getContext()).toBe("flight");
    },
  );

  it.each(["paused", "gameOver"] as const)(
    "refuses to open while the session is %s",
    (flag) => {
      const { ctx, input, controller } = harness();
      ctx.runtime[flag] = true;
      controller.handleFlightStatusActions(["stationStatus"]);
      expect(ctx.flightStatus.open).toBe(false);
      expect(input.getContext()).toBe("flight");
    },
  );

  it("refuses to open over the chart, whose context stays", () => {
    const { ctx, input, controller } = harness();
    ctx.chart.chartOpen = true;
    input.setContext("chart");
    controller.handleFlightStatusActions(["stationStatus"]);
    expect(ctx.flightStatus.open).toBe(false);
    expect(input.getContext()).toBe("chart");
  });
});

describe("leaving and pausing the overlay (D-07)", () => {
  it("closes on Escape and returns to the flight keys", () => {
    const { ctx, input, controller, press } = harness();
    press("F5");

    input.keyDown("Escape");
    const drained = input.drainFlightStatusActions();
    expect(drained).toEqual(["flightStatusBack"]);
    // Escape is eject in flight; over the overlay it is only Back.
    expect(input.drainCommands()).toEqual([]);

    controller.handleFlightStatusActions(drained);
    expect(ctx.flightStatus.open).toBe(false);
    expect(input.getContext()).toBe("flight");
  });

  it("closes on Escape even when a stored binding still pauses on Escape", () => {
    const stored = createInputState(
      createBindingMap({ pause: ["KeyP", "Escape"] }),
    );
    stored.setContext("flightStatus");
    stored.keyDown("Escape");
    expect(stored.consumePauseToggle()).toBe(false);
    expect(stored.drainFlightStatusActions()).toEqual(["flightStatusBack"]);
  });

  it("keeps the pause key, and a pause drops a queued close", () => {
    const { input, press } = harness();
    press("F5");

    input.keyDown("KeyP");
    expect(input.consumePauseToggle()).toBe(true);
    expect(input.drainFlightStatusActions()).toEqual([]);

    input.keyDown("Escape");
    input.setPaused(true);
    expect(input.drainFlightStatusActions()).toEqual([]);
  });
});

describe("the mounted panel (D-07b)", () => {
  function pageOf(call: MountCall | undefined): number | undefined {
    return call?.model?.page;
  }

  it("opens the mount once, on page 1 of the live profile", () => {
    const { ctx, mountCalls, press } = harness();
    ctx.core.profile = { ...ctx.core.profile, credits: 2_500 };
    press("F5");

    expect(mountCalls.map((entry) => entry.call)).toEqual(["open"]);
    expect(pageOf(mountCalls[0])).toBe(1);
    expect(mountCalls[0]?.model?.fields).toContainEqual({
      label: "Cash",
      value: "250.0 ₢",
    });
  });

  it("never touches the mount when the open is refused", () => {
    const refusals: readonly ((ctx: SessionState) => void)[] = [
      (ctx) => {
        setMode(ctx, "docked");
      },
      (ctx) => {
        setMode(ctx, "launching");
      },
      (ctx) => {
        ctx.runtime.paused = true;
      },
      (ctx) => {
        ctx.chart.chartOpen = true;
      },
    ];
    for (const refuse of refusals) {
      const { ctx, controller, mountCalls } = harness();
      refuse(ctx);
      controller.openFlightStatus();
      controller.refreshFlightStatus();
      controller.closeFlightStatus();
      expect(mountCalls).toEqual([]);
    }
  });

  it("closes the mount once and replays no hidden time", () => {
    const { controller, mountCalls, loopResets, press } = harness();
    press("F5");
    press("Escape");
    controller.closeFlightStatus();
    expect(mountCalls.map((entry) => entry.call)).toEqual(["open", "close"]);
    expect(loopResets()).toBe(1);
  });

  it("refreshes only while open, from the live profile and the held page", () => {
    const { ctx, controller, mountCalls, press } = harness();
    controller.refreshFlightStatus();
    expect(mountCalls).toEqual([]);

    press("F5");
    ctx.flightStatus.page = 2;
    ctx.core.profile = { ...ctx.core.profile, cargo: { food: 3 } };
    controller.refreshFlightStatus();
    expect(mountCalls.map((entry) => entry.call)).toEqual(["open", "render"]);
    expect(pageOf(mountCalls[1])).toBe(2);
    expect(mountCalls[1]?.model?.manifest.map((row) => row.key)).toEqual([
      "food",
    ]);

    press("Escape");
    controller.refreshFlightStatus();
    expect(mountCalls.at(-1)?.call).toBe("close");

    // Every open starts on page 1.
    press("F5");
    expect(pageOf(mountCalls.at(-1))).toBe(1);
  });
});

/** The value of one labelled row in the model of the last mount call. */
function lastField(calls: readonly MountCall[], label: string): string {
  const fields = calls.at(-1)?.model?.fields ?? [];
  return fields.find((field) => field.label === label)?.value ?? "";
}

describe("the live data behind the overlay (D-07)", () => {
  it("reads the HUD's live alert as the condition", () => {
    const { ctx, controller, mountCalls, press } = harness();
    const state = ctx.core.state;
    const combat = ctx.core.combat;
    if (state === undefined || combat === undefined)
      throw new Error("no flight");
    const { planet } = layout;
    state.position = vec(
      planet.position.x,
      planet.position.y + planet.radius + 200_000,
      planet.position.z,
    );
    press("F5");
    expect(lastField(mountCalls, "Condition")).toBe("Green");

    state.torus.massLocked = true;
    controller.refreshFlightStatus();
    expect(lastField(mountCalls, "Condition")).toBe("Yellow");

    combat.energy = 10;
    controller.refreshFlightStatus();
    expect(lastField(mountCalls, "Condition")).toBe("Red");
  });

  it("follows the live legal status while it is open (D-04)", () => {
    const { ctx, controller, mountCalls, press } = harness();
    if (ctx.core.combat === undefined) throw new Error("no combat state");
    ctx.core.combat.standing.legalStatus = 7;
    press("F5");
    expect(lastField(mountCalls, "Legal Status")).toBe("Offender (7)");

    ctx.core.combat.standing.legalStatus = 64;
    controller.refreshFlightStatus();
    expect(lastField(mountCalls, "Legal Status")).toBe("Fugitive (64)");
  });

  it("merges the pods of the hold into the manifest", () => {
    const { ctx, mountCalls, press } = harness();
    if (ctx.core.combat === undefined) throw new Error("no combat state");
    ctx.core.combat.hold = [{ commodity: "food", amount: 1 }];
    press("F5");
    const model = mountCalls.at(-1)?.model;
    expect(model?.manifest.map((row) => row.text)).toEqual(["1 t × Food"]);
    expect(model?.cargoText).toBe("Cargo 1 t (20 t)");
  });
});

describe("the keys over the open overlay (D-07)", () => {
  it.each(["F5", "Digit5"])("%s turns the page and turns it back", (code) => {
    const { ctx, mountCalls, press } = harness();
    press("F5");
    press(code);
    expect(ctx.flightStatus.page).toBe(2);
    expect(mountCalls.at(-1)?.call).toBe("render");
    expect(mountCalls.at(-1)?.model?.page).toBe(2);
    press(code);
    expect(ctx.flightStatus.page).toBe(1);
    expect(mountCalls.at(-1)?.model?.page).toBe(1);
    expect(ctx.flightStatus.open).toBe(true);
  });

  it("sets a page only while the overlay is open and the session runs", () => {
    const { ctx, controller, mountCalls, press } = harness();
    controller.setFlightStatusPage(2);
    expect(ctx.flightStatus.page).toBe(1);

    press("F5");
    ctx.runtime.paused = true;
    controller.setFlightStatusPage(2);
    expect(ctx.flightStatus.page).toBe(1);
    expect(mountCalls.map((entry) => entry.call)).toEqual(["open"]);
  });

  it.each([
    ["Digit1", "fore"],
    ["Digit2", "aft"],
    ["Digit3", "port"],
    ["Digit4", "starboard"],
  ])("%s closes the overlay and selects the %s view", (code, view) => {
    const { ctx, input, pending, press } = harness();
    press("F5");
    press(code);
    expect(ctx.flightStatus.open).toBe(false);
    expect(input.getContext()).toBe("flight");
    expect(pending).toEqual([{ kind: "setView", view }]);
  });

  it("F6 closes the overlay, then opens the chart", () => {
    const { ctx, chartCalls, mountCalls, press } = harness();
    press("F5");
    press("F6");
    expect(chartCalls).toEqual(["openChart status=false"]);
    expect(mountCalls.map((entry) => entry.call)).toEqual(["open", "close"]);
    expect(ctx.flightStatus.contextBefore).toBe("flight");
  });

  it("is read-only: no overlay key changes the profile or the combat state (T-24-16)", () => {
    for (const code of ["F5", "Digit2", "F6", "Escape"]) {
      const { ctx, press } = harness();
      if (ctx.core.combat === undefined) throw new Error("no combat state");
      ctx.core.combat.hold = [{ commodity: "food", amount: 1 }];
      const profile = ctx.core.profile;
      const before = structuredClone({ profile, combat: ctx.core.combat });

      press("F5");
      press(code);

      expect(ctx.core.profile).toBe(profile);
      expect({ profile, combat: ctx.core.combat }).toEqual(before);
    }
  });
});

describe("F5 over the in-flight chart (Oolite, PlayerEntityControls.m:3903-3913)", () => {
  function overChart(): Harness {
    const built = harness();
    built.ctx.chart.chartOpen = true;
    built.input.setContext("chart");
    return built;
  }

  it("closes the chart first, then opens the overlay on page 1", () => {
    const { ctx, input, controller, chartCalls, mountCalls } = overChart();
    ctx.flightStatus.page = 2;
    controller.openFlightStatusFromChart();
    expect(chartCalls).toEqual(["closeChart status=false"]);
    expect(ctx.chart.chartOpen).toBe(false);
    expect(ctx.flightStatus.open).toBe(true);
    expect(mountCalls.map((entry) => entry.model?.page)).toEqual([1]);
    expect(input.getContext()).toBe("flightStatus");

    // Escape then returns to the flight, not to the chart.
    controller.closeFlightStatus();
    expect(input.getContext()).toBe("flight");
  });

  it.each(["paused", "gameOver"] as const)(
    "leaves the chart open while the session is %s",
    (flag) => {
      const { ctx, input, controller, chartCalls, mountCalls } = overChart();
      ctx.runtime[flag] = true;
      controller.openFlightStatusFromChart();
      expect(chartCalls).toEqual([]);
      expect(mountCalls).toEqual([]);
      expect(ctx.chart.chartOpen).toBe(true);
      expect(input.getContext()).toBe("chart");
    },
  );

  it.each(["docked", "launching", "dead"] as const)(
    "leaves the chart open while %s",
    (mode) => {
      const { ctx, controller, chartCalls } = overChart();
      setMode(ctx, mode);
      controller.openFlightStatusFromChart();
      expect(chartCalls).toEqual([]);
      expect(ctx.chart.chartOpen).toBe(true);
      expect(ctx.flightStatus.open).toBe(false);
    },
  );
});
