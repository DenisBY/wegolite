// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors
import { describe, expect, it } from "vitest";
import { allowsChordKey, createInputState } from "../../src/input/keyboard";
import type { InputState } from "../../src/input/keyboard";

const plain = { ctrlKey: false, metaKey: false, altKey: false };

describe("allowsChordKey (WR-01)", () => {
  it("lets a plain key through", () => {
    expect(allowsChordKey({ code: "KeyA", ...plain }, false)).toBe(true);
  });

  it("lets a bound flight key through while only Ctrl is held", () => {
    expect(
      allowsChordKey({ code: "KeyA", ...plain, ctrlKey: true }, true),
    ).toBe(true);
  });

  it("keeps an unbound or non-flight Ctrl chord with the browser", () => {
    expect(
      allowsChordKey({ code: "KeyZ", ...plain, ctrlKey: true }, false),
    ).toBe(false);
  });

  it("never turns a Meta or Alt chord into game input", () => {
    expect(
      allowsChordKey({ code: "KeyA", ...plain, metaKey: true }, true),
    ).toBe(false);
    expect(allowsChordKey({ code: "KeyA", ...plain, altKey: true }, true)).toBe(
      false,
    );
    expect(
      allowsChordKey(
        { code: "KeyA", ...plain, ctrlKey: true, altKey: true },
        true,
      ),
    ).toBe(false);
  });

  it("always allows the Control key itself", () => {
    expect(
      allowsChordKey({ code: "ControlLeft", ...plain, ctrlKey: true }, false),
    ).toBe(true);
  });

  it("fires on A while precision (Ctrl) is already held", () => {
    const state = createInputState();
    state.keyDown("ControlLeft");
    expect(state.keyDown("KeyA")).toBe(true);
    expect(state.frame().fire).toBe(true);
    expect(state.frame().precision).toBe(true);
  });
});

describe("the Shift chords of the cargo keys", () => {
  const SHIFT = { shift: true };

  it("should ident on R and rotate the cargo on Shift+R", () => {
    const state = createInputState();

    state.keyDown("KeyR", false, { shift: false });
    expect(state.drainCommands()).toEqual([{ kind: "ident" }]);

    state.keyUp("KeyR");
    state.keyDown("KeyR", false, SHIFT);
    expect(state.drainCommands()).toEqual([{ kind: "rotateCargo" }]);
  });

  it("should neither jettison nor rotate without Shift", () => {
    const state = createInputState();

    state.keyDown("KeyD", false, { shift: false });
    state.keyDown("KeyR", false, { shift: false });

    expect(state.frame().jettison).toBe(false);
    expect(state.drainCommands()).not.toContainEqual({ kind: "rotateCargo" });
  });

  it("should rotate once for a held key", () => {
    const state = createInputState();

    state.keyDown("KeyR", false, SHIFT);
    state.keyDown("KeyR", true, SHIFT);
    state.keyDown("KeyR", true, SHIFT);

    expect(state.drainCommands()).toEqual([{ kind: "rotateCargo" }]);
  });

  it("should hold the jettison while both Shift and D are down", () => {
    const state = createInputState();
    expect(state.frame().jettison).toBe(false);

    state.keyDown("KeyD", false, SHIFT);
    expect(state.frame().jettison).toBe(true);
    expect(state.frame().jettison).toBe(true);
  });

  it.each([
    ["D is released", (state: InputState) => state.keyUp("KeyD")],
    ["Shift is released", (state: InputState) => state.keyUp("ShiftLeft")],
    ["the window loses the focus", (state: InputState) => state.clearAll()],
    [
      "the chart opens and closes",
      (state: InputState) => {
        state.setContext("chart");
        state.setContext("flight");
      },
    ],
    [
      "the game is paused and resumed",
      (state: InputState) => {
        state.setPaused(true);
        state.setPaused(false);
      },
    ],
  ])("should end the held jettison when %s", (_when, release) => {
    const state = createInputState();
    state.keyDown("KeyD", false, SHIFT);

    release(state);

    expect(state.frame().jettison).toBe(false);
  });
});
