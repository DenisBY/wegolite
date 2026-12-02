// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The `onEvent` handler tripwire (Phase 17, D-12 and D-13.3; raised to two by
 * Phase 23 plan 23-05, D-13).
 *
 * Phase 15 criterion 1 had the kill path post `shipTargetLost` to every ship
 * whose target died, so a holder could hear it twice (at kill time, then from
 * its own steering) and only an idempotent handler was safe. Phase 23 D-13
 * narrowed it to Oolite's rule, with the owner's edit to that criterion: the
 * killer whose target was the victim hears it at kill time, every other holder
 * that tracks its target once from its own steering
 * (`src/sim/world/kill.ts`). That settled the todo, and the same commit gave
 * the priority AI its `onEvent`: `flight-script` and `priority` are the two
 * handlers.
 *
 * The check is a runtime count over `AI_REGISTRY`: how many registered modules
 * define `onEvent`. It fails above two. A third handler (a combat, escort or
 * trader module of its own) must first show that it gets each event the kill
 * and retire paths post exactly as Oolite delivers it, then raise
 * `MAX_ON_EVENT_HANDLERS` in the same commit.
 */

import { describe, expect, it } from "vitest";

import { AI_REGISTRY } from "../../src/sim/ai/registry.js";

const ON_EVENT_TODO =
  ".planning/todos/completed/2026-11-18-narrow-kill-time-ship-target-lost.md";

/** How many registry modules may define `onEvent`: `flight-script` and `priority`. */
const MAX_ON_EVENT_HANDLERS = 2;

const ON_EVENT_RULE = `a third AI module defines onEvent: the kill-time shipTargetLost is already narrowed to Oolite's rule (Phase 23 D-13, settled, see ${ON_EVENT_TODO}); check that the new handler gets the kill and retire events exactly as Oolite delivers them, then raise MAX_ON_EVENT_HANDLERS to 3 in the same commit`;

/** A registry of modules: `think` is required so a module is never a weak type. */
type OnEventRegistry = Readonly<
  Record<string, { readonly think: unknown; readonly onEvent?: unknown }>
>;

/** Registry modules whose `onEvent` is a function. */
function onEventHandlerCount(registry: OnEventRegistry): number {
  return Object.values(registry).filter(
    (module) => typeof module.onEvent === "function",
  ).length;
}

/** The rule's message when `registry` breaks the bound, else `null`. */
function onEventViolation(registry: OnEventRegistry): string | null {
  const count = onEventHandlerCount(registry);
  return count > MAX_ON_EVENT_HANDLERS
    ? `${ON_EVENT_RULE} (found ${count})`
    : null;
}

describe("at most two AI modules handle events", () => {
  it("has both handlers in AI_REGISTRY, so the bound is not vacuous", () => {
    // Vacuity floor: an emptied registry or a lost handler must not pass as
    // "at most two". Adding an unrelated pilot without onEvent is fine.
    expect(Object.keys(AI_REGISTRY).length).toBeGreaterThan(0);
    expect(
      onEventHandlerCount(AI_REGISTRY),
      `fewer than two registered AI modules define onEvent, so the two-handler bound is vacuous: see ${ON_EVENT_TODO}`,
    ).toBe(MAX_ON_EVENT_HANDLERS);
  });

  it("holds the bound on the real registry", () => {
    expect(onEventViolation(AI_REGISTRY), ON_EVENT_RULE).toBeNull();
  });

  it("passes a registry of two modules that define onEvent", () => {
    const registry = {
      first: { think: () => undefined, onEvent: () => undefined },
      second: { think: () => undefined, onEvent: () => undefined },
    };

    expect(onEventHandlerCount(registry)).toBe(2);
    expect(onEventViolation(registry)).toBeNull();
  });

  it("fails for a registry of three modules that define onEvent, naming the settled decision and the next threshold", () => {
    const registry = {
      first: { think: () => undefined, onEvent: () => undefined },
      second: { think: () => undefined, onEvent: () => undefined },
      third: { think: () => undefined, onEvent: () => undefined },
    };

    const message = onEventViolation(registry);

    expect(onEventHandlerCount(registry)).toBe(3);
    expect(message).not.toBeNull();
    expect(message).toContain(
      ".planning/todos/completed/2026-11-18-narrow-kill-time-ship-target-lost.md",
    );
    expect(message).toContain("Phase 23 D-13, settled");
    expect(message).toContain("raise MAX_ON_EVENT_HANDLERS to 3");
  });

  it("does not count a module without a function onEvent", () => {
    const registry = {
      first: { think: () => undefined, onEvent: () => undefined },
      second: { think: () => undefined, onEvent: () => undefined },
      third: { think: () => undefined },
      fourth: { think: () => undefined, onEvent: undefined },
      fifth: { think: () => undefined, onEvent: "not a function" },
    };

    expect(onEventHandlerCount(registry)).toBe(2);
    expect(onEventViolation(registry)).toBeNull();
  });
});
