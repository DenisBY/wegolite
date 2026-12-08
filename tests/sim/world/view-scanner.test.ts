// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `WorldView.scanner` and the facts plumbing of the ident lock (Phase 23, plan
 * 23-04, pitfall M2).
 *
 * Every expected list is read off Oolite's C, never off a run of the port:
 * `checkScanner` (`ShipEntity.m:8448-8484`) walks the z list from the scanning
 * ship down (`z_previous`) first and then up (`z_next`), ends a direction at
 * the first ship outside `z +/- scannerRange`, keeps a ship strictly closer
 * than `scannerRange` and stops at `MAX_SCAN_NUMBER = 32` (`ShipEntity.h:99`);
 * `checkScannerIgnoringUnpowered` (`ShipEntity.m:8486-8526`) skips
 * `CLASS_ROCK` and `CLASS_CARGO` before the window test and the count. The z
 * list orders by the lower edge (`z - radius`) with ties by ascending id
 * (`src/sim/world/sorted-lists.ts`), and Oolite's z is Wegolite's `-z`.
 *
 * Every ship here has the same radius, so the list order is the Oolite-z
 * order. The cluster sits 300 km from the station along x, so no static body
 * and no player is within scanner range unless a case puts one there.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { AiContext, AiModule } from "../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/step.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { drainAiEventsNow, stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  commitWorld,
  createWorld,
  killEntity,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** Oolite's `SCANNER_MAX_RANGE` (`Entity.h`), the reach every case is read against. */
const RANGE = 25_600;

/** The cluster's origin: far from every static body along x. */
const BASE: Vec3 = {
  x: layout.station.position.x + 300_000,
  y: layout.station.position.y,
  z: layout.station.position.z,
};

describe("WorldView.scanner", () => {
  it("should walk down the z list first, then up, keeping only ships in range", () => {
    // Arrange
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const outOfRangeBelow = spawnAt(world, -50, { dx: 30_000 });
    const below100 = spawnAt(world, -100);
    const below200 = spawnAt(world, -200);
    const outsideWindowBelow = spawnAt(world, -30_000);
    const above100 = spawnAt(world, 100);
    const above300 = spawnAt(world, 300);
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const seen = view.scanner(self);

    // Assert
    expect(seen).toEqual([below100, below200, above100, above300]);
    expect(seen).not.toContain(outOfRangeBelow);
    expect(seen).not.toContain(outsideWindowBelow);
  });

  it("should end a direction at the first ship outside the z window", () => {
    // Arrange: `wide` has a large radius, so its lower edge lists it below
    // `beyond` although its centre is inside the window and in range. The
    // downward walk meets `beyond` first, outside the window, and stops there.
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const beyond = spawnAt(world, -RANGE - 1);
    const wide = spawnAt(world, -RANGE + 100, { radius: 2_000 });
    const above = spawnAt(world, 100);
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const seen = view.scanner(self);

    // Assert
    expect(seen).toEqual([above]);
    expect(seen).not.toContain(wide);
    expect(seen).not.toContain(beyond);
  });

  it("should keep a ship strictly inside the range and drop one at the range", () => {
    // Arrange
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const inside = spawnAt(world, -RANGE + 1);
    const onTheEdge = spawnAt(world, 0, { dx: RANGE });
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const seen = view.scanner(self);

    // Assert
    expect(seen).toEqual([inside]);
    expect(seen).not.toContain(onTheEdge);
  });

  it("should report exactly the 32 nearest ships below and none above when 32 are below", () => {
    // Arrange
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const below: EntityId[] = [];
    for (let k = 1; k <= 33; k += 1) below.push(spawnAt(world, -10 * k));
    const above = spawnAt(world, 10);
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const seen = view.scanner(self);

    // Assert: nearest below first (the C follows `z_previous`), the 33rd
    // below and the one above never reached.
    expect(seen).toEqual(below.slice(0, 32));
    expect(seen).not.toContain(above);
  });

  it("should walk tied ships in list order: ascending id up the list", () => {
    // Arrange: `self` is spawned first, so a ship at self's own z with a
    // higher id lies above it in the list, and two tied ships below are
    // listed lower id first, so the downward walk meets the higher id first.
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const tiedBelowLow = spawnAt(world, -100);
    const tiedBelowHigh = spawnAt(world, -100);
    const tiedWithSelf = spawnAt(world, 0);
    const above = spawnAt(world, 100);
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const seen = view.scanner(self);

    // Assert
    expect(seen).toEqual([tiedBelowHigh, tiedBelowLow, tiedWithSelf, above]);
  });

  it("should report the player in flight and never the docked player", () => {
    // Arrange
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const flying = playerAt(-100);
    const docked = { ...playerAt(-100), mode: "docked" as const };

    // Act
    const inFlight = createWorldView(world, flying, layout).scanner(self);
    const atDock = createWorldView(world, docked, layout).scanner(self);

    // Assert
    expect(inFlight).toEqual([PLAYER_ID]);
    expect(atDock).toEqual([]);
  });

  it("should skip pods but not wrecks when ignoring unpowered bodies", () => {
    // Arrange: a pod is CLASS_CARGO; a wreck is CLASS_NO_DRAW in Oolite
    // (shipdata.plist, oolite_template_wreckage-component) and here, so the
    // unpowered variant, which tests the scan class only, still scans it.
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const pod = spawnAt(world, -50, { kind: "cargo" });
    const wreck = spawnAt(world, -60, { kind: "wreckage" });
    const ship = spawnAt(world, -100);
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const all = view.scanner(self);
    const powered = view.scanner(self, true);

    // Assert
    expect(all).toEqual([pod, wreck, ship]);
    expect(powered).toEqual([wreck, ship]);
  });

  it("should skip an unpowered body before the window test when ignoring unpowered bodies", () => {
    // Arrange: the pod outside the window lies between self and `wide` in the
    // list (`wide`'s large radius lists it lower). The plain walk stops at the
    // pod; the unpowered walk skips it before testing the window
    // (`ShipEntity.m:8493-8495`) and reaches `wide`, which is in range.
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    spawnAt(world, -RANGE - 1, { kind: "cargo" });
    const wide = spawnAt(world, -RANGE + 100, { radius: 2_000 });
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const all = view.scanner(self);
    const powered = view.scanner(self, true);

    // Assert
    expect(all).toEqual([]);
    expect(powered).toEqual([wide]);
  });

  it("should not count skipped pods towards the 32 when ignoring unpowered bodies", () => {
    // Arrange: 32 pods below, then a ship below them.
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    for (let k = 1; k <= 32; k += 1) {
      spawnAt(world, -10 * k, { kind: "cargo" });
    }
    const ship = spawnAt(world, -1_000);
    const view = createWorldView(world, farPlayer(), layout);

    // Act
    const all = view.scanner(self);
    const powered = view.scanner(self, true);

    // Assert
    expect(all).toHaveLength(32);
    expect(all).not.toContain(ship);
    expect(powered).toEqual([ship]);
  });

  it("should never report a ship killed after the view built its z list", () => {
    // Arrange
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const victim = spawnAt(world, -100);
    const survivor = spawnAt(world, -200);
    const view = createWorldView(world, farPlayer(), layout);
    const before = view.scanner(self);

    // Act
    killEntity(world, victim);
    const after = view.scanner(self);

    // Assert
    expect(before).toEqual([victim, survivor]);
    expect(after).toEqual([survivor]);
  });

  it("should never report a ship retired after the view built its z list", () => {
    // Arrange
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    const retired = spawnAt(world, 100);
    const view = createWorldView(world, farPlayer(), layout);
    view.scanner(self);

    // Act
    killEntity(world, retired);
    commitWorld(world);
    const after = view.scanner(self);

    // Assert
    expect(after).toEqual([]);
  });

  it("should be empty for an unknown, dead or non-ship self", () => {
    // Arrange
    const world = createWorld(1);
    const self = spawnAt(world, 0);
    spawnAt(world, -100);
    const view = createWorldView(world, farPlayer(), layout);

    // Act / Assert
    expect(view.scanner(9_999)).toEqual([]);
    expect(view.scanner(view.mainPlanet())).toEqual([]);
    killEntity(world, self);
    expect(view.scanner(self)).toEqual([]);
  });

  it("should never exceed 32, never hold self, a dead id or a duplicate, and stay within scan(self, range)", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            oz: fc.integer({ min: -40_000, max: 40_000 }),
            dx: fc.integer({ min: -30_000, max: 30_000 }),
            pod: fc.boolean(),
            dies: fc.boolean(),
          }),
          { minLength: 1, maxLength: 80 },
        ),
        fc.nat(),
        fc.boolean(),
        (ships, pick, ignoreUnpowered) => {
          // Arrange
          const world = createWorld(1);
          const ids = ships.map((ship) =>
            spawnAt(world, ship.oz, {
              dx: ship.dx,
              kind: ship.pod ? "cargo" : "ship",
            }),
          );
          const self = ids[pick % ids.length] ?? NO_ENTITY;
          const view = createWorldView(world, farPlayer(), layout);
          view.scanner(self, ignoreUnpowered);
          const dead = new Set<EntityId>();
          ships.forEach((ship, index) => {
            const id = ids[index];
            if (ship.dies && id !== undefined && id !== self) {
              killEntity(world, id);
              dead.add(id);
            }
          });

          // Act
          const seen = view.scanner(self, ignoreUnpowered);

          // Assert
          const inRange = new Set(view.scan(self, RANGE));
          expect(seen.length).toBeLessThanOrEqual(32);
          expect(seen).not.toContain(self);
          expect(new Set(seen).size).toBe(seen.length);
          for (const id of seen) {
            expect(dead.has(id)).toBe(false);
            expect(inRange.has(id)).toBe(true);
          }
        },
      ),
    );
  });
});

describe("WorldView.playerIdentTarget", () => {
  it("should be NO_ENTITY for a view made without the facts", () => {
    // Arrange
    const view = createWorldView(createWorld(1), farPlayer(), layout);

    // Act / Assert
    expect(view.playerIdentTarget()).toBe(NO_ENTITY);
  });
});

describe("npcStepFactsFor", () => {
  it("should carry the player's locked ident target", () => {
    // Arrange
    const combat = createPlayerCombatState();
    combat.identTarget = 123;

    // Act
    const facts = npcStepFactsFor(undefined, combat);

    // Assert
    expect(facts.playerIdentTarget).toBe(123);
  });

  it("should omit the ident target when none is locked or there is no combat state", () => {
    // Arrange
    const unlocked = createPlayerCombatState();

    // Act
    const withUnlocked = npcStepFactsFor(undefined, unlocked);
    const withoutCombat = npcStepFactsFor(undefined, undefined);

    // Assert
    expect(withUnlocked).not.toHaveProperty("playerIdentTarget");
    expect(withoutCombat).toEqual({});
  });
});

describe("the ident lock through the world step", () => {
  it("should reach a think's view as the ship the player locked", () => {
    // Arrange
    const world = createWorld(1);
    const thinker = spawnAt(world, 0, { ai: true });
    const locked = spawnAt(world, -100);
    const combat = createPlayerCombatState();
    combat.identTarget = locked;
    const seen: EntityId[] = [];
    const registry = recordingRegistry(seen);
    const facts = npcStepFactsFor(undefined, combat);

    // Act
    stepWorld(world, farPlayer(), layout, DT, registry, facts);

    // Assert
    expect(seen).toEqual([locked]);
    expect(thinker).not.toBe(locked);
  });

  it("should reach an event handler's view in the immediate drain", () => {
    // Arrange
    const world = createWorld(1);
    const listener = spawnAt(world, 0, { ai: true, thinksAt: 1_000_000 });
    const locked = spawnAt(world, -100);
    const combat = createPlayerCombatState();
    combat.identTarget = locked;
    const seen: EntityId[] = [];
    postAiEvent(world, { to: listener, name: "shipTargetLost" });

    // Act
    drainAiEventsNow(
      world,
      farPlayer(),
      layout,
      0,
      [],
      recordingRegistry(seen),
      npcStepFactsFor(undefined, combat),
    );

    // Assert
    expect(seen).toEqual([locked]);
  });

  it("should read NO_ENTITY in a think when no ident is locked", () => {
    // Arrange
    const world = createWorld(1);
    spawnAt(world, 0, { ai: true });
    const seen: EntityId[] = [];

    // Act
    stepWorld(
      world,
      farPlayer(),
      layout,
      DT,
      recordingRegistry(seen),
      npcStepFactsFor(undefined, createPlayerCombatState()),
    );

    // Assert
    expect(seen).toEqual([NO_ENTITY]);
  });
});

// Helpers

interface SpawnOptions {
  /** The x offset from the cluster's origin, metres. */
  readonly dx?: number;
  readonly kind?: "ship" | "cargo" | "wreckage";
  /** Give the ship the recording module's AI. */
  readonly ai?: boolean;
  /** The tick the AI first thinks at. */
  readonly thinksAt?: number;
  /** The collision radius, metres (default 10). */
  readonly radius?: number;
}

/** The recording module is registered under a real `AiKey`; the registry is the test's own. */
const RECORDING_KEY = "test-pilot";

/** Spawn a body at Oolite z `oz` (Wegolite `z = -oz`) relative to the cluster. */
function spawnAt(
  world: World,
  oz: number,
  options: SpawnOptions = {},
): EntityId {
  const kind = options.kind ?? "ship";
  const init: SpawnInit = {
    kind,
    specKey: kind === "ship" ? "test-ship" : kind,
    scanClass:
      kind === "cargo"
        ? "CLASS_CARGO"
        : kind === "wreckage"
          ? "CLASS_NO_DRAW"
          : "CLASS_NEUTRAL",
    position: at(oz, options.dx ?? 0),
    orientation: identity(),
    radius: options.radius ?? 10,
    ...(options.ai === true
      ? {
          ai: {
            aiKey: RECORDING_KEY,
            params: {},
            wakeTick: 0,
            nextThinkTick: options.thinksAt ?? 0,
          },
        }
      : {}),
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

function at(oz: number, dx: number): Vec3 {
  return vec(BASE.x + dx, BASE.y, BASE.z - oz);
}

/** The player in flight, 300 km on the other side of the station. */
function farPlayer(): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.position = vec(
    layout.station.position.x - 300_000,
    layout.station.position.y,
    layout.station.position.z,
  );
  return state;
}

/** The player in flight at Oolite z `oz` within the cluster. */
function playerAt(oz: number): FlightState {
  const state = farPlayer();
  state.position = at(oz, 0);
  return state;
}

/** A registry whose module records `view.playerIdentTarget()` on each think and event. */
function recordingRegistry(seen: EntityId[]): AiRegistry {
  const record = (ctx: AiContext): void => {
    seen.push(ctx.view.playerIdentTarget());
  };
  const module: AiModule = {
    think: record,
    onEvent: (ctx) => record(ctx),
  };
  return { [RECORDING_KEY]: module };
}
