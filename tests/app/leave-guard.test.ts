// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The question before the page is left in flight (Phase 26.1, D-03). */

import { describe, expect, it, vi } from "vitest";

import {
  installLeaveGuard,
  leaveNeedsConfirm,
} from "../../src/app/leave-guard.js";
import type {
  LeaveEvent,
  LeaveGuardTarget,
} from "../../src/app/leave-guard.js";
import type { FlightMode } from "../../src/sim/flight/state.js";

describe("leaveNeedsConfirm", () => {
  it.each<FlightMode>(["launching", "inFlight", "escapePod"])(
    "should ask while %s with the latch clear on a live session",
    (mode) => {
      expect(leaveNeedsConfirm(mode, false, false)).toBe(true);
    },
  );

  it.each<FlightMode | undefined>(["docked", "dead", undefined])(
    "should not ask in mode %s (undefined is the title)",
    (mode) => {
      expect(leaveNeedsConfirm(mode, false, false)).toBe(false);
    },
  );

  it.each<FlightMode>(["docked", "launching", "inFlight", "escapePod", "dead"])(
    "should not ask in %s once the game-over latch is set",
    (mode) => {
      expect(leaveNeedsConfirm(mode, true, false)).toBe(false);
    },
  );

  it.each<FlightMode | undefined>([
    "docked",
    "launching",
    "inFlight",
    "escapePod",
    "dead",
    undefined,
  ])("should not ask for a disposed session (mode %s)", (mode) => {
    expect(leaveNeedsConfirm(mode, false, true)).toBe(false);
    expect(leaveNeedsConfirm(mode, true, true)).toBe(false);
  });
});

/** A target that keeps its one listener and lets the test fire an event. */
function fakeTarget(): {
  readonly target: LeaveGuardTarget;
  fire(): { readonly cancelled: boolean };
  readonly listening: () => boolean;
} {
  let listener: ((event: LeaveEvent) => void) | undefined;
  return {
    target: {
      addEventListener(_type, handler, options) {
        listener = handler;
        options.signal.addEventListener(
          "abort",
          () => {
            listener = undefined;
          },
          { once: true },
        );
      },
    },
    fire() {
      const preventDefault = vi.fn();
      listener?.({ preventDefault });
      return { cancelled: preventDefault.mock.calls.length > 0 };
    },
    listening: () => listener !== undefined,
  };
}

describe("installLeaveGuard", () => {
  it("should cancel the event exactly when the decision is true at that moment", () => {
    const fake = fakeTarget();
    let needs = false;
    installLeaveGuard(fake.target, () => needs, new AbortController().signal);

    expect(fake.fire().cancelled).toBe(false);
    needs = true;
    expect(fake.fire().cancelled).toBe(true);
    needs = false;
    expect(fake.fire().cancelled).toBe(false);
  });

  it("should stop cancelling once the signal aborts", () => {
    const fake = fakeTarget();
    const controller = new AbortController();
    installLeaveGuard(fake.target, () => true, controller.signal);
    expect(fake.fire().cancelled).toBe(true);

    controller.abort();

    expect(fake.listening()).toBe(false);
    expect(fake.fire().cancelled).toBe(false);
  });
});
