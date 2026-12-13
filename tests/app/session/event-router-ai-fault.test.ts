// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A contained NPC AI fault in ordinary play (quick 261212-dnv, v2.4 milestone
 * audit W-2). The sim emits `aiFaulted` when an AI module throws or idles a
 * priority ship; without a subscriber the fault showed only as a ship gone
 * idle. The router's default wiring, which `src/app/game-session.ts` gets,
 * prints one `Wegolite:` console warning that names the entity, its role and
 * ship, the fault site and the world epoch.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import { createEventRouter } from "../../../src/app/session/event-router.js";
import type { EventRouter } from "../../../src/app/session/event-router.js";
import {
  createWorldLifecycle,
  restoreWorldAnchor,
} from "../../../src/app/session/world-lifecycle.js";
import type { WorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { MAIN_STATION_ID } from "../../../src/sim/world/ids.js";
import { spawnEntity } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

/** Any finite market seed; the lifecycle derives the world seed from it. */
const MARKET_SEED = 12_345;

let warn: MockInstance<typeof console.warn>;

beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  warn.mockRestore();
});

describe("an NPC AI fault in ordinary play (tracer)", () => {
  it("should print one Wegolite warning naming the entity, its role and ship, the site and the world epoch", () => {
    // Arrange
    const h = inFlight();
    const id = h.spawnShip({ role: "police", specKey: "viper" });

    // Act
    h.router.dispatch({ kind: "aiFaulted", id, site: "think" });

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
    const line = warningLine(0);
    expect(line.startsWith("Wegolite:")).toBe(true);
    expect(line).toContain('"think"');
    expect(line).toContain(`entity ${String(id)} `);
    expect(line).toContain("role police,");
    expect(line).toContain("ship viper)");
    expect(line).toContain("world epoch 1");
  });

  it("should print nothing for another routed kind", () => {
    // Arrange
    const h = inFlight();

    // Act
    h.router.dispatch({ kind: "torusEngaged", factor: 2 });

    // Assert
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("one AI-fault warning per entity per world", () => {
  it("should stay silent when the same entity faults again in the same world, at any site", () => {
    // Arrange
    const h = inFlight();
    const id = h.spawnShip({ role: "trader", specKey: "cobra3-trader" });
    h.router.dispatch({ kind: "aiFaulted", id, site: "think" });

    // Act
    h.router.dispatch({ kind: "aiFaulted", id, site: "think" });
    h.router.dispatch({ kind: "aiFaulted", id, site: "idleFallback" });

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("should name the site noBehaviour once, and stay silent for the same entity's next noBehaviour in the same world", () => {
    // Arrange
    const h = inFlight();
    const id = h.spawnShip({ role: "trader", specKey: "cobra3-trader" });

    // Act
    h.router.dispatch({ kind: "aiFaulted", id, site: "noBehaviour" });
    h.router.dispatch({ kind: "aiFaulted", id, site: "noBehaviour" });

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warningLine(0)).toContain('"noBehaviour"');
    expect(warningLine(0)).toContain(`entity ${String(id)} `);
  });

  it("should warn once more for a second entity in the same world", () => {
    // Arrange
    const h = inFlight();
    const first = h.spawnShip({ role: "trader", specKey: "cobra3-trader" });
    const second = h.spawnShip({ role: "pirate", specKey: "sidewinder" });
    h.router.dispatch({ kind: "aiFaulted", id: first, site: "think" });

    // Act
    h.router.dispatch({ kind: "aiFaulted", id: second, site: "event" });

    // Assert
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warningLine(1)).toContain(`entity ${String(second)} `);
    expect(warningLine(1)).toContain("role pirate,");
  });

  it("should warn again for a reused id in a new world of the next epoch", () => {
    // Arrange: ids restart at 101 in every new world.
    const h = inFlight();
    expect(h.spawnShip({ role: "police", specKey: "viper" })).toBe(101);
    h.router.dispatch({ kind: "aiFaulted", id: 101, site: "think" });
    h.lifecycle.end();
    h.lifecycle.begin(MARKET_SEED);
    expect(h.spawnShip({ role: "police", specKey: "viper" })).toBe(101);

    // Act
    h.router.dispatch({ kind: "aiFaulted", id: 101, site: "think" });

    // Assert
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warningLine(1)).toContain("entity 101 ");
    expect(warningLine(1)).toContain("world epoch 2");
  });

  it("should warn again for a reused id in a new world that resumes the same epoch", () => {
    // Arrange: a restore re-anchors at the epoch, and a flight start then
    // resumes a new world without a bump, as the flight-start seam does.
    const h = inFlight();
    expect(h.spawnShip({ role: "police", specKey: "viper" })).toBe(101);
    h.router.dispatch({ kind: "aiFaulted", id: 101, site: "think" });
    restoreWorldAnchor(h.lifecycle, h.lifecycle.epoch);
    h.lifecycle.resume(MARKET_SEED, 0);
    expect(h.spawnShip({ role: "police", specKey: "viper" })).toBe(101);

    // Act
    h.router.dispatch({ kind: "aiFaulted", id: 101, site: "think" });

    // Assert
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warningLine(1)).toContain("world epoch 1");
  });
});

describe("the subject of an AI-fault warning", () => {
  it("should name the main station by its static kind", () => {
    // Arrange
    const h = inFlight();

    // Act
    h.router.dispatch({
      kind: "aiFaulted",
      id: MAIN_STATION_ID,
      site: "event",
    });

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warningLine(0)).toContain('"event"');
    expect(warningLine(0)).toContain(`entity ${String(MAIN_STATION_ID)} `);
    expect(warningLine(0)).toContain("(station)");
  });

  it("should say an id that is neither live nor static is not in the live world", () => {
    // Arrange
    const h = inFlight();

    // Act
    h.router.dispatch({ kind: "aiFaulted", id: 999, site: "think" });

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warningLine(0)).toContain("entity 999 ");
    expect(warningLine(0)).toContain("(not in the live world)");
  });

  it("should still print one warning, and not throw, when no world is live", () => {
    // Arrange
    const h = inFlight();
    h.lifecycle.end();

    // Act
    const dispatch = (): void => {
      h.router.dispatch({ kind: "aiFaulted", id: 101, site: "think" });
    };

    // Assert
    expect(dispatch).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warningLine(0)).toContain("(not in the live world)");
  });
});

// Helpers

/** The one string argument of the `index`-th console warning. */
function warningLine(index: number): string {
  const args = warn.mock.calls[index];
  expect(args).toHaveLength(1);
  const line: unknown = args?.[0];
  if (typeof line !== "string") throw new Error("warning is not one string");
  return line;
}

interface InFlight {
  readonly ctx: SessionState;
  readonly lifecycle: WorldLifecycle;
  readonly router: EventRouter;
  /** Spawn a ship in the live world and return its id. */
  spawnShip(facts: { role: string; specKey: string }): number;
}

/** A session in flight in a real world of epoch 1, with the router's default AI-fault wiring. */
function inFlight(): InFlight {
  const ctx = createSessionState({
    system: laveFixture().system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const lifecycle = createWorldLifecycle({ traffic: false });
  lifecycle.begin(MARKET_SEED);
  ctx.core.worldLifecycle = lifecycle;
  const none = (): void => undefined;
  // No aiFaultLog is supplied: the router installs its own, as in play.
  const router = createEventRouter(ctx, {
    stationFlow: none,
    damageFlow: none,
    hudMessages: none,
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  return {
    ctx,
    lifecycle,
    router,
    spawnShip: ({ role, specKey }) => {
      const world = lifecycle.world;
      if (world === undefined) throw new Error("no world");
      const spawned = spawnEntity(
        world,
        {
          kind: "ship",
          specKey,
          role,
          scanClass: "CLASS_NEUTRAL",
          position: { x: 0, y: 0, z: 20_000 },
          orientation: { w: 1, x: 0, y: 0, z: 0 },
          radius: 50,
        },
        0,
      );
      if (!spawned.ok) throw new Error(`spawn refused: ${spawned.reason}`);
      return spawned.entity.id;
    },
  };
}
