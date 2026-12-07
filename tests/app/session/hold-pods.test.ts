// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's hold through the session's launch and dock (Phase 24, D-01).
 *
 * The router's station subscriber loads the hold into the combat state's pods
 * on `launched` (Oolite's `loadCargoPods`, `PlayerEntity.m:410-418`) and merges
 * them back on `docked` (`unloadCargoPods`, `:263-279`), before the station
 * opens and before the docking autosave.
 */

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import type { EventRouter } from "../../../src/app/session/event-router.js";
import { setCargo } from "../../../src/sim/economy/cargo.js";
import type { Cargo } from "../../../src/sim/economy/cargo.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();

/** A null-prototype hold, as the sim builds one. */
function hold(entries: Record<string, number>): Cargo {
  let cargo: Cargo = Object.create(null) as Cargo;
  for (const [key, quantity] of Object.entries(entries)) {
    cargo = setCargo(cargo, key, quantity);
  }
  return cargo;
}

interface Harness {
  readonly ctx: SessionState;
  readonly router: EventRouter;
  /** What the station subscriber did, in order, with the hold at that moment. */
  readonly log: string[];
}

/** A docked session whose profile holds `cargo`, routed through the real station flow. */
function harness(cargo: Cargo): Harness {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = initFlightState(lave.layout);
  ctx.core.combat = createPlayerCombatState();
  ctx.core.commodities = commoditiesFixture();
  ctx.core.profile = { ...newProfile(), cargo };
  const log: string[] = [];
  const holdText = (): string =>
    `pods=${String(ctx.core.combat?.hold.length)} cargo=${JSON.stringify({ ...ctx.core.profile.cargo })}`;
  const none = (): void => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: createStationFlow(ctx, {
      launchSequence: { reset: none, markSeen: none },
      docked: { show: none, hide: none },
      hudCanvas: { hidden: true },
      messages: { enqueue: none },
      syncStationNav: none,
      syncEconomyProbe: none,
      commitProfile: (next: PlayerProfile) => {
        if (next === ctx.core.profile) return false;
        ctx.core.profile = next;
        log.push(`commit ${holdText()}`);
        return true;
      },
      persistSettings: none,
      ensureSelection: none,
      renderStation: none,
      autosave: () => {
        log.push(`autosave ${holdText()}`);
      },
      closeChart: () => {
        log.push(`closeChart ${holdText()}`);
        ctx.chart.chartOpen = false;
      },
    }),
    damageFlow: none,
    hudMessages: none,
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  return { ctx, router, log };
}

const DOCKED = { kind: "docked", via: "manual", clockDelta: 0 } as const;

describe("the hold at launch (D-01)", () => {
  it("should hold the cargo as ordered pods and keep only the safe in the manifest", () => {
    // Arrange
    const { ctx, router } = harness(
      hold({ food: 3, gold: 1250, gem_stones: 1_000_000 }),
    );

    // Act
    router.dispatch({ kind: "launched" });

    // Assert
    expect(ctx.core.combat?.hold).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 751 },
      { commodity: "gem_stones", amount: 500_001 },
    ]);
    expect({ ...ctx.core.profile.cargo }).toEqual({
      gold: 499,
      gem_stones: 499_999,
    });
  });

  it("should commit nothing for a hold within the safe", () => {
    const { ctx, router, log } = harness(hold({ gold: 499 }));
    const before = ctx.core.profile;

    router.dispatch({ kind: "launched" });

    expect(ctx.core.combat?.hold).toEqual([]);
    expect(ctx.core.profile).toBe(before);
    expect(log).toEqual([]);
  });

  it("should move nothing without a combat state, so no cargo is lost", () => {
    const { ctx, router } = harness(hold({ food: 3 }));
    ctx.core.combat = undefined;

    router.dispatch({ kind: "launched" });

    expect({ ...ctx.core.profile.cargo }).toEqual({ food: 3 });
  });
});

describe("the hold at docking (D-01)", () => {
  it("should merge every pod back, so the manifest after the dock equals the one before the launch", () => {
    // Arrange
    const cargo = hold({ food: 3, gold: 1250, gem_stones: 1_000_000 });
    const { ctx, router } = harness(cargo);
    router.dispatch({ kind: "launched" });

    // Act
    router.dispatch(DOCKED);

    // Assert
    expect(ctx.core.combat?.hold).toEqual([]);
    expect({ ...ctx.core.profile.cargo }).toEqual({ ...cargo });
  });

  it("should merge before it closes the chart and before the docking autosave", () => {
    const { ctx, router, log } = harness(hold({ food: 2 }));
    router.dispatch({ kind: "launched" });
    ctx.chart.chartOpen = true;
    log.length = 0;

    router.dispatch(DOCKED);

    expect(log).toEqual([
      'commit pods=0 cargo={"food":2}',
      'closeChart pods=0 cargo={"food":2}',
      'autosave pods=0 cargo={"food":2}',
    ]);
  });

  it("should merge a pod the hold gained in flight into the manifest", () => {
    const { ctx, router } = harness(hold({ gold: 400 }));
    router.dispatch({ kind: "launched" });
    ctx.core.combat?.hold.push({ commodity: "gold", amount: 1000 });

    router.dispatch(DOCKED);

    expect({ ...ctx.core.profile.cargo }).toEqual({ gold: 1400 });
  });

  it("should commit nothing when the hold is empty", () => {
    const { ctx, router, log } = harness(hold({ gold: 400 }));
    const before = ctx.core.profile;

    router.dispatch(DOCKED);

    expect(ctx.core.profile).toBe(before);
    expect(log).toEqual(['autosave pods=0 cargo={"gold":400}']);
  });
});
