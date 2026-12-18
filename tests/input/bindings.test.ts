// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The binding map and the DOM-free input core (D-12, FLGT-07).
 *
 * These tests drive `createInputState` directly: no browser, no synthetic
 * `KeyboardEvent`. They pin the contract the app relies on — a rebind replaces
 * the old code, a conflict names the other action, an edge command fires once
 * per non-repeat keydown, and `clearAll` cannot be undone by a late keyup.
 */

import { describe, expect, it } from "vitest";

import {
  ACTION_CONTEXTS,
  ACTION_IDS,
  ACTION_LABELS,
  DEFAULT_BINDINGS,
  RESERVED_F_KEYS,
  SHIFT_REQUIRED_ACTIONS,
  STATION_SCREEN_ACTIONS,
} from "../../src/input/actions.js";
import type { ActionId } from "../../src/input/actions.js";
import {
  MAX_CODES_PER_ACTION,
  bindAction,
  capCodes,
  chordLabel,
  codeLabel,
  contextsOverlap,
  createBindingMap,
  detectConflict,
  labelFor,
  resetBindings,
  unbindAction,
} from "../../src/input/bindings.js";
import { createInputState } from "../../src/input/keyboard.js";

describe("createBindingMap", () => {
  it("matches the researched default table", () => {
    const map = createBindingMap();

    for (const [action, codes] of Object.entries(DEFAULT_BINDINGS)) {
      expect(map[action as keyof typeof DEFAULT_BINDINGS]).toEqual([...codes]);
    }
    expect(map.pause).toEqual(["KeyP"]);
    expect(map.targetStation).toEqual(["KeyQ"]);
    expect(map.ident).toEqual(["KeyR"]);
    expect(map.untarget).toEqual(["KeyU"]);
    expect(map.fire).toEqual(["KeyA"]);
    expect(map.eject).toEqual(["Escape"]);
    expect(map.launch).toEqual(["Digit1", "F1"]);
    expect(map.precision).toEqual(["ControlLeft", "ControlRight"]);
  });

  it("uses a null prototype", () => {
    expect(Object.getPrototypeOf(createBindingMap())).toBeNull();
  });

  it("keeps an explicit empty array instead of refilling the default", () => {
    const map = createBindingMap({ rollRight: [] });

    expect(map.rollRight).toEqual([]);
    expect(map.rollLeft).toEqual(["ArrowLeft"]);
  });
});

describe("bindAction", () => {
  it("replaces the action's old code so the old key stops acting", () => {
    const map = createBindingMap();

    expect(bindAction(map, "rollRight", "KeyL")).toEqual({ ok: true });
    expect(map.rollRight).toEqual(["KeyL"]);
    expect(detectConflict(map, "rollRight", "KeyL")).toBeUndefined();
  });

  it("rejects a code bound to another action and names that action", () => {
    const map = createBindingMap();

    expect(bindAction(map, "rollLeft", "ArrowRight")).toEqual({
      ok: false,
      conflict: "rollRight",
    });
    // The other action is never silently unbound.
    expect(map.rollRight).toEqual(["ArrowRight"]);
    expect(map.rollLeft).toEqual(["ArrowLeft"]);
  });

  it("allows rebinding an action to one of its own codes", () => {
    const map = createBindingMap();

    expect(bindAction(map, "pause", "KeyP")).toEqual({ ok: true });
    expect(map.pause).toEqual(["KeyP"]);
  });
});

describe("unbindAction and resetBindings", () => {
  it("removes one code and leaves the others", () => {
    const map = createBindingMap();

    expect(unbindAction(map, "launch", "F1")).toBe(true);
    expect(map.launch).toEqual(["Digit1"]);
    expect(unbindAction(map, "launch", "KeyQ")).toBe(false);
  });

  it("clears every code when no code is given", () => {
    const map = createBindingMap();

    expect(unbindAction(map, "pause")).toBe(true);
    expect(map.pause).toEqual([]);
    expect(unbindAction(map, "pause")).toBe(false);
  });

  it("restores the default table", () => {
    const map = createBindingMap();
    bindAction(map, "rollRight", "KeyL");
    unbindAction(map, "torus");

    resetBindings(map);

    expect(map.rollRight).toEqual(["ArrowRight"]);
    expect(map.torus).toEqual(["KeyJ"]);
  });
});

describe("labels and the code cap", () => {
  it("labels codes for the UI and hint text", () => {
    expect(codeLabel("KeyW")).toBe("W");
    expect(codeLabel("Digit1")).toBe("1");
    expect(codeLabel("ArrowRight")).toBe("Right arrow");
    expect(codeLabel("Escape")).toBe("Esc");
    expect(codeLabel("ControlLeft")).toBe("Left Ctrl");
  });

  it("joins every code for an action and marks an unbound one", () => {
    const map = createBindingMap();

    expect(labelFor(map, "pause")).toBe("P");
    expect(labelFor(map, "viewFore")).toBe("1 / F1");
    expect(labelFor(map, "rollRight")).toBe("Right arrow");

    unbindAction(map, "rollRight");
    expect(labelFor(map, "rollRight")).toBe("(unbound)");
  });

  it("renders the Shift chord for a shift-required action", () => {
    const map = createBindingMap();

    expect(labelFor(map, "dockingComputer")).toBe("Shift+C");
    // An ordinary action keeps its plain label.
    expect(labelFor(map, "rollRight")).toBe("Right arrow");

    // The chord follows the rebound code, not a fixed default.
    bindAction(map, "dockingComputer", "KeyK");
    expect(chordLabel("dockingComputer", "KeyK")).toBe("Shift+K");
    expect(labelFor(map, "dockingComputer")).toBe("Shift+K");
  });

  it("caps an array at four distinct valid codes", () => {
    const capped = capCodes([
      "KeyA",
      "KeyB",
      "KeyA",
      "",
      "KeyC",
      "KeyD",
      "KeyE",
    ]);

    expect(capped).toHaveLength(MAX_CODES_PER_ACTION);
    expect(capped).toEqual(["KeyA", "KeyB", "KeyC", "KeyD"]);
  });
});

describe("context-aware conflicts", () => {
  it("allows rebinding rollRight to ArrowRight because flight and dockScreen do not overlap", () => {
    const map = createBindingMap();
    // stationRight already owns ArrowRight in dockScreen; the flight action may
    // share the code because the two contexts never coexist.
    expect(bindAction(map, "rollRight", "ArrowRight")).toEqual({ ok: true });
    expect(map.rollRight).toEqual(["ArrowRight"]);
    expect(map.stationRight).toEqual(["ArrowRight"]);
  });

  it("drops a tampered duplicate whose contexts overlap", () => {
    const map = createBindingMap({ stationConfirm: ["ArrowRight"] });
    // stationRight comes first in ACTION_IDS and keeps the code; a confirm
    // bound to the same arrow could otherwise commit on one arrow press.
    expect(map.stationRight).toEqual(["ArrowRight"]);
    expect(map.stationConfirm).toEqual([]);
  });

  it("binds Escape to Back in the screens and to eject in flight, not to pause", () => {
    const map = createBindingMap();
    expect(map.pause).toEqual(["KeyP"]);
    expect(map.stationBack).toEqual(["Escape", "Backspace"]);
    expect(map.eject).toEqual(["Escape"]);
  });

  it("keeps the documented Escape pair for a stored pause-on-Escape blob", () => {
    // The exemption survives for stored blobs; pause precedes eject in
    // ACTION_IDS, so pause keeps Escape and eject is left unbound.
    const map = createBindingMap({ pause: ["KeyP", "Escape"] });
    expect(map.pause).toEqual(["KeyP", "Escape"]);
    expect(map.stationBack).toEqual(["Escape", "Backspace"]);
    expect(map.eject).toEqual([]);
  });

  it("has no two default actions with overlapping contexts on one code", () => {
    const owners = new Map<string, ActionId[]>();
    for (const action of ACTION_IDS) {
      for (const code of DEFAULT_BINDINGS[action]) {
        const list = owners.get(code) ?? [];
        owners.set(code, [...list, action]);
      }
    }
    const clashes: string[] = [];
    for (const [code, actions] of owners) {
      for (const [index, left] of actions.entries()) {
        for (const right of actions.slice(index + 1)) {
          if (!contextsOverlap(left, right)) continue;
          // Shift picks the one, the plain key the other.
          const needsShift = SHIFT_REQUIRED_ACTIONS.has(left);
          if (needsShift !== SHIFT_REQUIRED_ACTIONS.has(right)) continue;
          clashes.push(`${code}: ${left} / ${right}`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it("lets a plain and a Shift-required action share a code, as ident and rotateCargo do", () => {
    const map = createBindingMap();

    expect(map.ident).toEqual(["KeyR"]);
    expect(map.rotateCargo).toEqual(["KeyR"]);
    expect(detectConflict(map, "rotateCargo", "KeyR")).toBeUndefined();
  });

  it("still reports two Shift-required actions on one code", () => {
    const map = createBindingMap();

    expect(detectConflict(map, "jettison", "KeyR")).toBe("rotateCargo");
  });
});

describe("createInputState", () => {
  it("turns held codes into axes in [-1, 1]", () => {
    const state = createInputState();

    state.keyDown("ArrowRight");
    expect(state.frame().roll).toBe(1);
    state.keyDown("ArrowLeft");
    expect(state.frame().roll).toBe(0);
    state.keyUp("ArrowRight");
    expect(state.frame().roll).toBe(-1);
    state.keyUp("ArrowLeft");

    state.keyDown("ArrowUp");
    expect(state.frame().pitch).toBe(-1);
    state.keyDown("ArrowDown");
    expect(state.frame().pitch).toBe(0);
    state.keyUp("ArrowUp");
    state.keyUp("ArrowDown");

    state.keyDown("KeyW");
    expect(state.frame().speed).toBe(1);
    state.keyDown("KeyS");
    expect(state.frame().speed).toBe(0);

    state.keyDown("ControlLeft");
    expect(state.frame().precision).toBe(true);
  });

  it("enqueues an edge command once per non-repeat keydown", () => {
    const state = createInputState();

    expect(state.keyDown("KeyJ")).toBe(true);
    expect(state.keyDown("KeyJ", true)).toBe(true);
    expect(state.drainCommands()).toEqual([{ kind: "toggleTorus" }]);
    expect(state.drainCommands()).toEqual([]);

    state.keyDown("KeyJ");
    expect(state.drainCommands()).toEqual([{ kind: "toggleTorus" }]);
  });

  it("maps every edge action to its command", () => {
    const state = createInputState();

    state.keyDown("Backslash");
    state.keyDown("KeyQ");
    state.keyDown("KeyR");
    state.keyDown("KeyU");

    expect(state.drainCommands()).toEqual([
      { kind: "cycleCompass" },
      { kind: "targetStation" },
      { kind: "ident" },
      { kind: "untarget" },
    ]);
  });

  it("maps the number and function keys to the four views in flight", () => {
    const state = createInputState();

    for (const code of [
      "Digit1",
      "Digit2",
      "Digit3",
      "Digit4",
      "F1",
      "F2",
      "F3",
      "F4",
    ]) {
      expect(state.keyDown(code)).toBe(true);
      state.keyUp(code);
    }

    expect(state.drainCommands()).toEqual([
      { kind: "setView", view: "fore" },
      { kind: "setView", view: "aft" },
      { kind: "setView", view: "port" },
      { kind: "setView", view: "starboard" },
      { kind: "setView", view: "fore" },
      { kind: "setView", view: "aft" },
      { kind: "setView", view: "port" },
      { kind: "setView", view: "starboard" },
    ]);
  });

  it("launches from Digit1 and F1 on the docked home screen only", () => {
    const state = createInputState();
    state.setContext("dockHome");

    state.keyDown("Digit1");
    state.keyDown("F1");
    expect(state.drainCommands()).toEqual([
      { kind: "launch" },
      { kind: "launch" },
    ]);
  });

  it("holds fire in flight and reports none on the docked home screen", () => {
    const state = createInputState();

    expect(state.frame().fire).toBe(false);
    state.keyDown("KeyA");
    expect(state.frame().fire).toBe(true);
    expect(state.drainCommands()).toEqual([]);
    state.keyUp("KeyA");
    expect(state.frame().fire).toBe(false);

    state.keyDown("KeyA");
    state.setContext("dockHome");
    expect(state.frame().fire).toBeUndefined();
    state.keyDown("KeyA");
    expect(state.frame().fire).toBeUndefined();
  });

  it("makes a quick double Escape in flight send one eject command and no pause toggle (D-10)", () => {
    let now = 0;
    const state = createInputState(createBindingMap(), { now: () => now });

    expect(state.keyDown("Escape")).toBe(true);
    state.keyUp("Escape");
    now += 100;
    expect(state.keyDown("Escape")).toBe(true);
    state.keyUp("Escape");

    expect(state.drainCommands()).toEqual([{ kind: "ejectEscapePod" }]);
    expect(state.consumePauseToggle()).toBe(false);
  });

  it("queues a fresh setView object per keydown", () => {
    const state = createInputState();
    state.keyDown("Digit2");
    const first = state.drainCommands();
    state.keyUp("Digit2");
    state.keyDown("Digit2");
    const second = state.drainCommands();

    expect(second[0]).toEqual(first[0]);
    expect(second[0]).not.toBe(first[0]);
  });

  it("requires Shift for the docking computer and never fires on plain C", () => {
    const state = createInputState();

    // Plain C is bound but shift-required, so it queues nothing at all.
    expect(state.keyDown("KeyC")).toBe(true);
    expect(state.drainCommands()).toEqual([]);

    state.keyDown("KeyC", false, { shift: true });
    expect(state.drainCommands()).toEqual([{ kind: "dockingComputer" }]);

    // A repeat keydown never queues a second activation.
    state.keyDown("KeyC", true, { shift: true });
    expect(state.drainCommands()).toEqual([]);
  });

  it("queues a fresh command object for every Shift+C keydown", () => {
    const state = createInputState();

    state.keyDown("KeyC", false, { shift: true });
    const first = state.drainCommands();
    state.keyUp("KeyC");
    state.keyDown("KeyC", false, { shift: true });
    const second = state.drainCommands();

    expect(first).toEqual([{ kind: "dockingComputer" }]);
    expect(second).toEqual([{ kind: "dockingComputer" }]);
    // No shared EDGE_COMMANDS singleton is reused between activations.
    expect(second[0]).not.toBe(first[0]);
  });

  it("resolves a KeyC rebind chord-aware: Shift+C docks, plain C pauses", () => {
    const map = createBindingMap();
    map.pause = ["KeyC"];
    map.dockingComputer = ["KeyC"];
    const state = createInputState(map);

    state.keyDown("KeyC", false, { shift: true });
    expect(state.drainCommands()).toEqual([{ kind: "dockingComputer" }]);
    expect(state.consumePauseToggle()).toBe(false);

    state.keyUp("KeyC");
    state.keyDown("KeyC", false, { shift: false });
    expect(state.drainCommands()).toEqual([]);
    expect(state.consumePauseToggle()).toBe(true);
  });

  it("treats every bound pause code as one pause edge", () => {
    const state = createInputState(
      createBindingMap({ pause: ["KeyP", "Escape"] }),
    );

    state.keyDown("KeyP");
    expect(state.consumePauseToggle()).toBe(true);
    expect(state.consumePauseToggle()).toBe(false);

    state.keyDown("Escape");
    expect(state.consumePauseToggle()).toBe(true);
  });

  it("does not pause on Escape with the default table", () => {
    const state = createInputState();

    state.keyDown("Escape");
    expect(state.consumePauseToggle()).toBe(false);
  });

  it("clears held codes and pending commands", () => {
    const state = createInputState();
    state.keyDown("ArrowRight");
    state.keyDown("KeyJ");

    state.clearAll();

    expect(state.frame().roll).toBe(0);
    expect(state.drainCommands()).toEqual([]);
    expect(state.consumePauseToggle()).toBe(false);
  });

  it("cannot restore a held key from a keyup that arrives after clearAll", () => {
    const state = createInputState();
    state.keyDown("ArrowRight");
    expect(state.frame().roll).toBe(1);

    state.clearAll();
    state.keyUp("ArrowRight");

    expect(state.frame().roll).toBe(0);
  });

  it("uses the replaced table after setBindings", () => {
    const map = createBindingMap();
    const state = createInputState(map);

    bindAction(map, "rollRight", "KeyL");
    state.setBindings(map);

    state.keyDown("ArrowRight");
    expect(state.frame().roll).toBe(0);
    state.keyUp("ArrowRight");

    state.keyDown("KeyL");
    expect(state.frame().roll).toBe(1);
  });

  it("reports whether a code is bound", () => {
    const state = createInputState();

    expect(state.isBound("KeyJ")).toBe(true);
    expect(state.isBound("KeyZ")).toBe(false);
  });
});

describe("chart and hyperspace bindings", () => {
  it("registers every new action with its default code", () => {
    expect(ACTION_IDS).toContain("chart");
    expect(ACTION_IDS).toContain("hyperspace");
    // Digit6 is Oolite's alias for F6 (quick 261125-gmc).
    expect(DEFAULT_BINDINGS.chart).toEqual(["F6", "Digit6"]);
    expect(DEFAULT_BINDINGS.hyperspace).toEqual(["KeyH"]);
    expect(DEFAULT_BINDINGS.chartConfirm).toEqual(["Enter"]);
    expect(DEFAULT_BINDINGS.chartRange).toEqual(["Tab"]);
    expect(DEFAULT_BINDINGS.chartBack).toEqual(["Escape"]);
    expect(DEFAULT_BINDINGS.flightStatusBack).toEqual(["Escape"]);
    // Find planet (quick task 261118-cyo): / focuses the chart's search box.
    expect(DEFAULT_BINDINGS.chartFind).toEqual(["Slash"]);
    expect(ACTION_LABELS.chartFind).toBe("Find planet");
    expect(codeLabel("Slash")).toBe("/");
    // The browser would otherwise reload or cycle panels on F6.
    expect(RESERVED_F_KEYS.has("F6")).toBe(true);
  });

  it("scopes every chart edge to the chart context only", () => {
    for (const action of [
      "chartUp",
      "chartDown",
      "chartLeft",
      "chartRight",
      "chartConfirm",
      "chartRange",
      "chartBack",
      "chartFind",
    ] as const) {
      expect(ACTION_CONTEXTS[action]).toEqual(["chart"]);
    }
    // The Back of the in-flight status overlay (Phase 24, D-07).
    expect(ACTION_CONTEXTS.flightStatusBack).toEqual(["flightStatus"]);
    // F6 opens the chart in flight and from every docked screen, the F2
    // screen included; on the chart it stays live and the session ignores it
    // (owner decision 2026-11-24, docked-f-keys).
    // Over the in-flight status overlay it closes the overlay first (Phase 24).
    expect(ACTION_CONTEXTS.chart).toEqual([
      "flight",
      "dockHome",
      "dockScreen",
      "chart",
      "saveScreen",
      "flightStatus",
    ]);
    // H is flight-scoped: inert while docked.
    expect(ACTION_CONTEXTS.hyperspace).toEqual(["flight"]);
  });

  it("gives the status overlay its keys, each bound to one action there (Phase 24, D-07)", () => {
    const live = ACTION_IDS.filter((action) =>
      ACTION_CONTEXTS[action].includes("flightStatus"),
    );
    const owners = new Map<string, string>();
    for (const action of live) {
      for (const code of DEFAULT_BINDINGS[action]) {
        expect(owners.get(code), `${code} is bound twice`).toBeUndefined();
        owners.set(code, action);
      }
    }
    expect(Object.fromEntries(owners)).toEqual({
      F5: "stationStatus",
      Digit5: "stationStatus",
      KeyP: "pause",
      F6: "chart",
      Digit6: "chart",
      F1: "viewFore",
      Digit1: "viewFore",
      F2: "viewAft",
      Digit2: "viewAft",
      F3: "viewPort",
      Digit3: "viewPort",
      F4: "viewStarboard",
      Digit4: "viewStarboard",
      Escape: "flightStatusBack",
    });
  });

  it("keeps the arrow keys conflict-free across flight, dockScreen and chart", () => {
    const map = createBindingMap();
    expect(map.pitchForward).toEqual(["ArrowUp"]);
    expect(map.stationUp).toEqual(["ArrowUp"]);
    expect(map.chartUp).toEqual(["ArrowUp"]);
    expect(map.chartDown).toEqual(["ArrowDown"]);
    expect(map.chartLeft).toEqual(["ArrowLeft"]);
    expect(map.chartRight).toEqual(["ArrowRight"]);
  });

  it("queues chart edges and never drains them as sim commands", () => {
    const state = createInputState();
    state.setContext("chart");

    state.keyDown("ArrowUp");
    state.keyDown("Enter");
    state.keyDown("Tab");
    state.keyDown("KeyH");

    expect(state.drainChartActions()).toEqual([
      "chartUp",
      "chartConfirm",
      "chartRange",
    ]);
    expect(state.drainCommands()).toEqual([]);
  });

  it("Escape in the chart is Back and never pause; KeyP still pauses", () => {
    const state = createInputState();
    state.setContext("chart");

    expect(state.keyDown("Escape")).toBe(true);
    expect(state.consumePauseToggle()).toBe(false);
    expect(state.drainChartActions()).toEqual(["chartBack"]);

    state.keyDown("KeyP");
    expect(state.consumePauseToggle()).toBe(true);
  });

  it("Escape in dockHome is inert by default and pauses for a stored blob", () => {
    const state = createInputState();
    state.setContext("dockHome");

    expect(state.keyDown("Escape")).toBe(false);
    expect(state.consumePauseToggle()).toBe(false);
    expect(state.drainChartActions()).toEqual([]);

    const legacy = createInputState(
      createBindingMap({ pause: ["KeyP", "Escape"] }),
    );
    legacy.setContext("dockHome");
    legacy.keyDown("Escape");
    expect(legacy.consumePauseToggle()).toBe(true);
  });

  it("F6 queues in flight and goes to the synchronous sink everywhere else", () => {
    const state = createInputState();
    const sunk: string[] = [];
    state.setStationScreenHandler((action) => sunk.push(action));
    state.keyDown("F6");
    expect(state.drainChartActions()).toEqual(["chart"]);
    expect(sunk).toEqual([]);

    for (const context of [
      "dockHome",
      "dockScreen",
      "chart",
      "saveScreen",
    ] as const) {
      state.setContext(context);
      expect(state.keyDown("F6")).toBe(true);
      expect(state.drainChartActions()).toEqual([]);
    }
    expect(sunk).toEqual(["chart", "chart", "chart", "chart"]);
  });
});

describe("save screen bindings", () => {
  it("registers F2, the rows and the direct Save/Load shortcuts", () => {
    expect(ACTION_IDS).toContain("saveLoad");
    // Digit2 is Oolite's alias for F2 (quick 261125-gmc).
    expect(DEFAULT_BINDINGS.saveLoad).toEqual(["F2", "Digit2"]);
    expect(DEFAULT_BINDINGS.saveScreenUp).toEqual(["ArrowUp"]);
    expect(DEFAULT_BINDINGS.saveScreenDown).toEqual(["ArrowDown"]);
    expect(DEFAULT_BINDINGS.saveScreenSave).toEqual(["KeyS"]);
    expect(DEFAULT_BINDINGS.saveScreenLoad).toEqual(["KeyL"]);
    expect(DEFAULT_BINDINGS.saveScreenReturn).toEqual(["Escape"]);
    // Enter follows the focused control; Y is the direct confirm (G-3).
    expect(DEFAULT_BINDINGS.saveScreenActivate).toEqual(["Enter"]);
    expect(DEFAULT_BINDINGS.saveScreenConfirm).toEqual(["KeyY"]);
    expect(DEFAULT_BINDINGS.saveScreenCancel).toEqual(["KeyN"]);
    // The browser would otherwise open its own help/search panel on F2.
    expect(RESERVED_F_KEYS.has("F2")).toBe(true);
  });

  it("scopes every screen action to saveScreen only", () => {
    for (const action of [
      "saveScreenUp",
      "saveScreenDown",
      "saveScreenSave",
      "saveScreenLoad",
      "saveScreenReturn",
      "saveScreenActivate",
      "saveScreenConfirm",
      "saveScreenCancel",
    ] as const) {
      expect(ACTION_CONTEXTS[action]).toEqual(["saveScreen"]);
    }
    // F2 is docked-only: never in flight and inert on its own screen; over
    // the chart it is live (docked-f-keys).
    expect(ACTION_CONTEXTS.saveLoad).toEqual([
      "dockHome",
      "dockScreen",
      "chart",
    ]);
    expect(ACTION_CONTEXTS.pause).toContain("saveScreen");
  });

  it("keeps Enter on saveScreenActivate when old settings still bind Enter to confirm", () => {
    // Settings persist the full map, so a player who saved before the split
    // carries Enter on saveScreenConfirm. Enter must still follow focus.
    const map = createBindingMap({ saveScreenConfirm: ["Enter", "KeyY"] });
    expect(map.saveScreenActivate).toEqual(["Enter"]);
    expect(map.saveScreenConfirm).toEqual(["KeyY"]);
  });

  it("sends F2 to the synchronous sink from home, a section and the chart, never in flight or on its own screen", () => {
    const state = createInputState();
    const sunk: string[] = [];
    state.setStationScreenHandler((action) => sunk.push(action));
    for (const context of ["dockHome", "dockScreen", "chart"] as const) {
      state.setContext(context);
      expect(state.keyDown("F2")).toBe(true);
      expect(state.drainSaveScreenActions()).toEqual([]);
    }
    expect(sunk).toEqual(["saveLoad", "saveLoad", "saveLoad"]);

    for (const context of ["flight", "saveScreen"] as const) {
      state.setContext(context);
      // Still a reserved key: handled, so the browser never takes it.
      expect(state.keyDown("F2")).toBe(true);
      expect(state.drainSaveScreenActions()).toEqual([]);
    }
    expect(sunk).toHaveLength(3);
  });

  it("Escape in saveScreen is Return and never pause; KeyP still pauses", () => {
    const state = createInputState();
    state.setContext("saveScreen");

    expect(state.keyDown("Escape")).toBe(true);
    expect(state.consumePauseToggle()).toBe(false);
    expect(state.drainSaveScreenActions()).toEqual(["saveScreenReturn"]);

    state.keyDown("KeyP");
    expect(state.consumePauseToggle()).toBe(true);
  });

  it("never leaks Save/Load/Return into flight or the station computer", () => {
    const state = createInputState();
    state.setContext("flight");
    // S is the flight speed-down action; L is unbound in flight.
    state.keyDown("KeyS");
    expect(state.drainSaveScreenActions()).toEqual([]);
    expect(state.keyDown("KeyL")).toBe(false);
    expect(state.drainSaveScreenActions()).toEqual([]);

    state.keyUp("KeyS");
    state.setContext("dockScreen");
    state.keyDown("KeyS");
    state.keyDown("KeyL");
    state.keyDown("KeyY");
    state.keyDown("KeyN");
    expect(state.drainSaveScreenActions()).toEqual([]);
    // Y/N and S/L keep their station meanings, never the save-screen ones.
    expect(state.drainStationActions()).toEqual([
      "stationConfirm",
      "stationCancel",
    ]);
  });

  it("drains save screen edges separately from the sim and chart queues", () => {
    const state = createInputState();
    state.setContext("saveScreen");

    state.keyDown("ArrowDown");
    state.keyDown("Enter");
    state.keyDown("KeyY");
    state.keyDown("KeyS");
    state.keyDown("KeyL");

    expect(state.drainSaveScreenActions()).toEqual([
      "saveScreenDown",
      "saveScreenActivate",
      "saveScreenConfirm",
      "saveScreenSave",
      "saveScreenLoad",
    ]);
    expect(state.drainCommands()).toEqual([]);
    expect(state.drainChartActions()).toEqual([]);
    expect(state.drainStationActions()).toEqual([]);
    expect(state.frame()).toEqual({
      pitch: 0,
      roll: 0,
      speed: 0,
      precision: false,
    });
  });

  it("clears a queued save edge on a context change", () => {
    const state = createInputState();
    state.setContext("saveScreen");
    state.keyDown("ArrowDown");
    state.setContext("dockHome");
    expect(state.drainSaveScreenActions()).toEqual([]);
  });
});

describe("the digit aliases 2 and 6 (quick 261125-gmc)", () => {
  it("keeps Digit2 on both the aft view and Save/Load, whose contexts are disjoint", () => {
    const map = createBindingMap();
    expect(map.viewAft).toEqual(["Digit2", "F2"]);
    expect(map.saveLoad).toEqual(["F2", "Digit2"]);
    expect(contextsOverlap("viewAft", "saveLoad")).toBe(false);
  });

  it("gives Digit6 to the chart alone", () => {
    const map = createBindingMap();
    expect(map.chart).toEqual(["F6", "Digit6"]);
    const owners = ACTION_IDS.filter((action) =>
      map[action].includes("Digit6"),
    );
    expect(owners).toEqual(["chart"]);
  });

  it("keeps the F-key first, so the tab strip and hints still advertise F2 and F6", () => {
    expect(DEFAULT_BINDINGS.saveLoad[0]).toBe("F2");
    expect(DEFAULT_BINDINGS.chart[0]).toBe("F6");
  });

  it("queues Digit6 in flight and sends it to the synchronous sink everywhere else", () => {
    const state = createInputState();
    const sunk: string[] = [];
    state.setStationScreenHandler((action) => sunk.push(action));
    expect(state.keyDown("Digit6")).toBe(true);
    expect(state.drainChartActions()).toEqual(["chart"]);
    expect(sunk).toEqual([]);

    for (const context of [
      "dockHome",
      "dockScreen",
      "chart",
      "saveScreen",
    ] as const) {
      state.setContext(context);
      state.keyUp("Digit6");
      expect(state.keyDown("Digit6"), context).toBe(true);
      expect(state.drainChartActions()).toEqual([]);
    }
    expect(sunk).toEqual(["chart", "chart", "chart", "chart"]);
  });

  it("opens Save/Load on Digit2 from home, a section and the chart, never on its own screen", () => {
    const state = createInputState();
    const sunk: string[] = [];
    state.setStationScreenHandler((action) => sunk.push(action));
    for (const context of ["dockHome", "dockScreen", "chart"] as const) {
      state.setContext(context);
      state.keyUp("Digit2");
      expect(state.keyDown("Digit2"), context).toBe(true);
      expect(state.drainSaveScreenActions()).toEqual([]);
      expect(state.drainCommands()).toEqual([]);
    }
    expect(sunk).toEqual(["saveLoad", "saveLoad", "saveLoad"]);

    state.setContext("saveScreen");
    state.keyUp("Digit2");
    expect(state.keyDown("Digit2")).toBe(false);
    expect(sunk).toHaveLength(3);
    expect(state.drainSaveScreenActions()).toEqual([]);
  });

  it("keeps Digit2 the aft view in flight", () => {
    const state = createInputState();
    const sunk: string[] = [];
    state.setStationScreenHandler((action) => sunk.push(action));
    expect(state.keyDown("Digit2")).toBe(true);
    expect(sunk).toEqual([]);
    expect(state.drainCommands()).toEqual([{ kind: "setView", view: "aft" }]);
  });
});

describe("interfaces screen action", () => {
  it("registers F4 and Digit4 as a docked-only screen-open action", () => {
    expect(ACTION_IDS).toContain("stationInterfaces");
    expect(DEFAULT_BINDINGS.stationInterfaces).toEqual(["F4", "Digit4"]);
    expect(ACTION_CONTEXTS.stationInterfaces).toEqual([
      "dockHome",
      "dockScreen",
      "chart",
      "saveScreen",
    ]);
    expect(STATION_SCREEN_ACTIONS.has("stationInterfaces")).toBe(true);
    expect(ACTION_LABELS.stationInterfaces).toBe("Interfaces");
  });

  it("keeps every action label unique", () => {
    const labels = ACTION_IDS.map((action) => ACTION_LABELS[action]);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("reserves F1 and F4 beside the existing F-keys", () => {
    for (const code of ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8"]) {
      expect(RESERVED_F_KEYS.has(code)).toBe(true);
    }
  });

  it("opens through the synchronous station-screen handler", () => {
    for (const code of ["F4", "Digit4"]) {
      for (const context of [
        "dockHome",
        "dockScreen",
        "chart",
        "saveScreen",
      ] as const) {
        const state = createInputState();
        const opened: string[] = [];
        state.setStationScreenHandler((action) => opened.push(action));
        state.setContext(context);
        expect(state.keyDown(code)).toBe(true);
        expect(opened).toEqual(["stationInterfaces"]);
        expect(state.drainStationActions()).toEqual([]);
      }
    }
  });

  it("opens nothing in flight: F4 and Digit4 are the starboard view there", () => {
    const state = createInputState();
    const opened: string[] = [];
    state.setStationScreenHandler((action) => opened.push(action));
    expect(state.keyDown("F4")).toBe(true);
    expect(state.keyDown("Digit4")).toBe(true);
    expect(opened).toEqual([]);
    expect(state.drainCommands()).toEqual([
      { kind: "setView", view: "starboard" },
      { kind: "setView", view: "starboard" },
    ]);
    expect(state.drainStationActions()).toEqual([]);
  });
});

describe("F-keys from a focused text field (quick 261124-pze F11)", () => {
  it("fires only the docked screen keys from a text field", () => {
    const state = createInputState(createBindingMap({ chartRange: ["F7"] }));
    const sunk: string[] = [];
    state.setStationScreenHandler((action) => sunk.push(action));
    state.setContext("chart");

    // F7 bound to a chart edge: handled, but nothing fires from the box.
    expect(state.keyDown("F7", false, { shift: false, textField: true })).toBe(
      true,
    );
    expect(state.drainChartActions()).toEqual([]);

    // The same key outside a text field queues the chart edge.
    state.keyUp("F7");
    expect(state.keyDown("F7", false, { shift: false })).toBe(true);
    expect(state.drainChartActions()).toEqual(["chartRange"]);

    // A docked screen key still reaches the synchronous sink.
    expect(state.keyDown("F6", false, { shift: false, textField: true })).toBe(
      true,
    );
    expect(sunk).toEqual(["chart"]);
  });
});

describe("no saveLoad edge is ever queued (quick 261124-pze F3)", () => {
  it("F2 never reaches the Save/Load queue in any context", () => {
    for (const context of [
      "flight",
      "dockHome",
      "dockScreen",
      "chart",
      "saveScreen",
      "gameOver",
    ] as const) {
      const state = createInputState();
      state.setStationScreenHandler(() => undefined);
      state.setContext(context);
      state.keyDown("F2");
      expect(state.drainSaveScreenActions(), context).toEqual([]);
    }
  });
});

describe("stored blobs after the context widening (quick 261124-pze F6)", () => {
  // The docked screen keys now also live on the chart and the Save/Load
  // screen, so a custom table saved earlier can give a station section action
  // and a chart or Save/Load action the same code. Alpha policy (no players):
  // no migration, a CHANGELOG note instead. The earlier ACTION_IDS entry keeps
  // the shared code; these cases pin which one that is.
  it("Market on KeyS keeps the code and Save loses it", () => {
    const map = createBindingMap({ stationMarket: ["KeyS"] });
    expect(map.stationMarket).toEqual(["KeyS"]);
    expect(map.saveScreenSave).toEqual([]);
  });

  it("chart up on Digit8 loses it to the Market's digit alias", () => {
    const map = createBindingMap({ chartUp: ["Digit8"] });
    expect(map.stationMarket).toEqual(["F8", "Digit8"]);
    expect(map.chartUp).toEqual([]);
  });
});
