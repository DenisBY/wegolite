// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The confirmation of a jettison (Phase 24, D-04, plan 24-11). */

import { describe, expect, it } from "vitest";

import {
  createJettisonGuardState,
  stepJettisonGuard,
} from "../../src/app/jettison-guard.js";
import type { JettisonGuardInput } from "../../src/app/jettison-guard.js";

describe("stepJettisonGuard", () => {
  it("should ask for a second press on the first one, naming the key and the commodity", () => {
    const guard = guardWithFood();

    const first = guard.press(1000);

    expect(first.prompt).toBe("Press Shift+D again to jettison Food.");
    expect(first.forward).toBe(false);
  });

  it("should jettison on a second press 100 ticks later", () => {
    const guard = guardWithFood();
    guard.press(1000);

    const second = guard.press(1100);

    expect(second.forward).toBe(true);
    expect(second.prompt).toBeUndefined();
  });

  it("should not take a held key for a second press", () => {
    const guard = guardWithFood();
    guard.hold(1000);

    expect(guard.hold(1001)).toMatchObject({ forward: false });
    expect(guard.hold(1100)).toMatchObject({ forward: false });
  });
});

// Helpers

/** A guard of a ship whose next pod is Food, with one frame per call. */
function guardWithFood() {
  let state = createJettisonGuardState();
  const frame = (input: Partial<JettisonGuardInput> & { tick: number }) => {
    const result = stepJettisonGuard(state, {
      held: false,
      commodity: "Food",
      keyLabel: "Shift+D",
      ...input,
    });
    state = result.state;
    return result;
  };
  return {
    /** The key goes down on this frame or stays down. */
    hold: (tick: number, input: Partial<JettisonGuardInput> = {}) =>
      frame({ ...input, held: true, tick }),
    /** The key goes down and is up again on the next frame. */
    press: (tick: number, input: Partial<JettisonGuardInput> = {}) => {
      const pressed = frame({ ...input, held: true, tick });
      frame({ ...input, held: false, tick });
      return pressed;
    },
  };
}
