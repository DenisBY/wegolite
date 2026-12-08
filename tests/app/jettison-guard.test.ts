// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The confirmation of a jettison (Phase 24, D-04, plan 24-11). */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  createJettisonGuardState,
  recordJettison,
  stepJettisonGuard,
} from "../../src/app/jettison-guard.js";
import type { JettisonGuardInput } from "../../src/app/jettison-guard.js";

/** 3 s and 10 s at 120 ticks a second. */
const CONFIRM_WITHIN = 360;
const STAYS_CONFIRMED = 1200;

const PROMPT = "Press Shift+D again to jettison Food.";

describe("stepJettisonGuard", () => {
  it("should ask for a second press on the first one, naming the key and the commodity", () => {
    const guard = guardWithFood();

    const first = guard.press(1000);

    expect(first.prompt).toBe(PROMPT);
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

  it("should confirm up to 3 s after the first press and ask again after that", () => {
    const onTime = guardWithFood();
    onTime.press(1000);
    expect(onTime.press(1000 + CONFIRM_WITHIN).forward).toBe(true);

    const late = guardWithFood();
    late.press(1000);
    const again = late.press(1000 + CONFIRM_WITHIN + 1);
    expect(again.forward).toBe(false);
    expect(again.prompt).toBe(PROMPT);
    // The late press opened its own window.
    expect(late.press(1000 + 2 * CONFIRM_WITHIN).forward).toBe(true);
  });

  it("should ask again when the next pod is no longer the one the prompt named", () => {
    const guard = guardWithFood();
    guard.press(1000);

    const changed = guard.press(1100, { commodity: "Computers" });

    expect(changed.forward).toBe(false);
    expect(changed.prompt).toBe("Press Shift+D again to jettison Computers.");
    // That press asked for Computers and opened its own 3 s.
    expect(
      guard.press(1100 + CONFIRM_WITHIN, { commodity: "Computers" }).forward,
    ).toBe(true);
  });

  it("should jettison at once up to 10 s after the last jettison and ask again after that", () => {
    const soon = confirmedGuard(1000);
    expect(soon.press(1000 + STAYS_CONFIRMED).forward).toBe(true);

    const late = confirmedGuard(1000);
    const again = late.press(1000 + STAYS_CONFIRMED + 1);
    expect(again.forward).toBe(false);
    expect(again.prompt).toBe(PROMPT);
  });

  it("should count the 10 s from the last pod that left, not from the first", () => {
    const guard = confirmedGuard(1000);
    guard.jettisoned(2000);

    expect(guard.press(2000 + STAYS_CONFIRMED).forward).toBe(true);
  });

  it("should not extend the 10 s by a press that threw nothing out", () => {
    const guard = confirmedGuard(1000);
    guard.press(2000);

    expect(guard.press(1000 + STAYS_CONFIRMED + 1).forward).toBe(false);
  });

  it("should jettison on every frame of a held key once confirmed", () => {
    const guard = guardWithFood();
    guard.press(1000);

    expect(guard.hold(1100).forward).toBe(true);
    expect(guard.hold(1102).forward).toBe(true);
    expect(guard.hold(1200).forward).toBe(true);
  });

  it("should refuse at torus speed without asking or jettisoning", () => {
    const guard = guardWithFood();

    const refused = guard.press(1000, { torus: true });

    expect(refused).toMatchObject({ forward: false, refused: true });
    expect(refused.prompt).toBeUndefined();
  });

  it("should ask first on the next press at normal speed after a refused one", () => {
    const guard = guardWithFood();
    guard.press(1000);
    guard.press(1010, { torus: true });

    const next = guard.press(1020);

    expect(next.forward).toBe(false);
    expect(next.prompt).toBe(PROMPT);
  });

  it("should not jettison a held key when the ship slows down from torus speed", () => {
    const guard = guardWithFood();
    guard.hold(1000, { torus: true });

    const slowed = guard.hold(1002);

    expect(slowed).toMatchObject({ forward: false, refused: false });
    expect(slowed.prompt).toBeUndefined();
  });

  it.each([{ torus: false }, { torus: true }])(
    "should do nothing with an empty hold (torus speed: $torus)",
    ({ torus }) => {
      const guard = confirmedGuard(1000);

      const pressed = guard.press(1010, { torus, commodity: undefined });

      expect(pressed).toMatchObject({ forward: false, refused: false });
      expect(pressed.prompt).toBeUndefined();
    },
  );

  it("should always confirm a second press within 3 s, whenever the first was", () => {
    fc.assert(
      fc.property(
        fc.nat(),
        fc.integer({ min: 0, max: CONFIRM_WITHIN }),
        (first, gap) => {
          const guard = guardWithFood();
          guard.press(first);

          expect(guard.press(first + gap).forward).toBe(true);
        },
      ),
    );
  });

  it("should never jettison when no two presses are within 3 s of each other", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: CONFIRM_WITHIN + 1, max: 10_000 })),
        (gaps) => {
          const guard = guardWithFood();
          let tick = 0;

          for (const gap of gaps) {
            tick += gap;
            expect(guard.press(tick)).toMatchObject({
              forward: false,
              prompt: PROMPT,
            });
          }
        },
      ),
    );
  });

  it("should never ask again while the jettisons are at most 10 s apart", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: STAYS_CONFIRMED })),
        (gaps) => {
          let tick = 1000;
          const guard = confirmedGuard(tick);

          for (const gap of gaps) {
            tick += gap;
            expect(guard.press(tick).forward).toBe(true);
            guard.jettisoned(tick);
          }
        },
      ),
    );
  });
});

// Helpers

/** A guard of a ship whose next pod is Food, with one frame per call. */
function guardWithFood() {
  let state = createJettisonGuardState();
  const frame = (input: Partial<JettisonGuardInput> & { tick: number }) => {
    const result = stepJettisonGuard(state, {
      held: false,
      torus: false,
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
    /** A pod of the player left the hold at `tick`. */
    jettisoned: (tick: number): void => {
      state = recordJettison(state, tick);
    },
  };
}

/** A guard whose confirmed press threw a pod out at `tick`. */
function confirmedGuard(tick: number) {
  const guard = guardWithFood();
  guard.press(tick);
  guard.press(tick);
  return guard;
}
