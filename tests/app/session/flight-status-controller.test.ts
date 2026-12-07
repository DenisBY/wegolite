// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-flight status overlay's controller against a real session context and
 * a real input state (Phase 24, D-07). Node only, no DOM; the panel itself is
 * proven in `tests/e2e/flight-status.spec.ts`.
 */

import { describe, expect, it } from "vitest";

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
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightMode } from "../../../src/sim/flight/state.js";
import { laveFixture } from "../../helpers/lave.js";

const { system, layout } = laveFixture();

interface Harness {
  readonly ctx: SessionState;
  readonly input: InputState;
  readonly controller: FlightStatusController;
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
  const controller = createFlightStatusController(ctx, {
    updateProbe: () => undefined,
  });
  return {
    ctx,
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
