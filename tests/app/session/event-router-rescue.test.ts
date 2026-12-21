// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The settlement of rescued crews through the docked arm (LAW-05, D-11,
 * D-12, plan 32-12): the real event router and station flow over a session
 * with a live world. Oolite settles the crews first (`processEscapePods`,
 * `PlayerEntity.m:6325-6370`), before the hold is unloaded, the import check
 * and the fine; the credits and Slaves tonnes go into one profile commit, and
 * only an accepted commit takes the crewed entries out of the hold and puts
 * the rescue lines on the docking report.
 */

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import type { EventRouter } from "../../../src/app/session/event-router.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import type { System } from "../../../src/content/schemas/system.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import {
  MAX_HELD_PODS,
  createPlayerCombatState,
  sanitizeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { CARGO_BAY_KEY } from "../../../src/sim/economy/cargo.js";
import type { Cargo, HoldPod } from "../../../src/sim/economy/cargo.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { applyBuy, planBuy } from "../../../src/sim/economy/trade.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { settleDraw } from "../../../src/sim/law/rescue.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import { crewDescription, crewName } from "../../../src/ui/crew-name.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import {
  committedComms,
  committedCrewContent,
  galaxy0Systems,
} from "../../helpers/crew-content.js";
import { labelsFixture } from "../../helpers/labels.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();
const COMMODITIES = commoditiesFixture();
const COMMS = committedComms();
const GALAXY = galaxy0Systems();
const CONTENT = committedCrewContent();
const INSURED = TEST_CAPSULE_CREWS[0] ?? fail();

/** The docking tick of every case. */
const DOCK_TICK = 9_001;

const DOCKED = { kind: "docked", via: "manual", clockDelta: 0 } as const;

const FOOD: HoldPod = { commodity: "food", amount: 1 };

describe("the settlement of rescued crews at docking", () => {
  it("should pay an insured crew's insurance and show Oolite's rescue line, before the unload", () => {
    // Arrange
    const crewed = crewedPod(INSURED);
    const player = dockingSession({ hold: [FOOD, crewed, FOOD] });

    // Act
    player.router.dispatch(DOCKED);

    // Assert
    expect(player.ctx.core.profile.credits).toBe(10_000 + 1250);
    expect(player.ctx.core.combat?.hold).toEqual([]);
    expect({ ...player.ctx.core.profile.cargo }).toEqual({ food: 2 });
    expect(player.ctx.core.dockReport).toEqual({
      rescue: [
        `For rescuing ${crewName(INSURED, CONTENT, "Lave")}, ${crewDescription(INSURED, CONTENT)}, their insurance pays 125.0\u00A0₢.`,
      ],
      fine: null,
    });
    // The settlement's commit comes first: the credits rise while the food
    // pods are still in the hold, then the unload merges them.
    expect(player.commits).toEqual([
      "credits=11250 cargo={} pods=3",
      'credits=11250 cargo={"food":2} pods=0',
    ]);
  });

  it("should settle only once for one docking", () => {
    const player = dockingSession({ hold: [crewedPod(INSURED)] });

    player.router.dispatch(DOCKED);
    player.router.dispatch(DOCKED);

    expect(player.ctx.core.profile.credits).toBe(10_000 + 1250);
  });

  it("should add one tonne of Slaves to the manifest for a crew with neither, and no line", () => {
    const neither = TEST_CAPSULE_CREWS[2] ?? fail();
    const player = dockingSession({ hold: [crewedPod(neither)] });

    player.router.dispatch(DOCKED);

    expect({ ...player.ctx.core.profile.cargo }).toEqual({ slaves: 1 });
    expect(player.ctx.core.profile.credits).toBe(10_000);
    expect(player.ctx.core.combat?.hold).toEqual([]);
    expect(player.ctx.core.dockReport).toBeNull();
  });

  it("should leave the player clean after a slave tonne at the import check", () => {
    const neither = TEST_CAPSULE_CREWS[2] ?? fail();
    const player = dockingSession({ hold: [crewedPod(neither)] });

    player.router.dispatch(DOCKED);

    expect(player.ctx.core.combat?.standing.legalStatus).toBe(0);
  });

  it("should pay and show no line without the 256 systems", () => {
    const player = dockingSession({
      hold: [crewedPod(INSURED)],
      galaxy: [lave.system],
    });

    player.router.dispatch(DOCKED);

    expect(player.ctx.core.profile.credits).toBe(10_000 + 1250);
    expect(player.ctx.core.combat?.hold).toEqual([]);
    expect(player.ctx.core.dockReport).toBeNull();
  });

  it("should put the rescue line before the fine's, and give the fine its status", () => {
    const player = dockingSession({ hold: [crewedPod(INSURED)] });
    player.combat.standing.legalStatus = 7;
    player.combat.markedForFines = true;

    player.router.dispatch(DOCKED);

    const report = player.ctx.core.dockReport;
    expect(report?.rescue).toHaveLength(1);
    expect(report?.rescue[0]).toMatch(/^For rescuing /u);
    expect(report?.fine?.status).toBe("clean");
    expect(report?.fine?.lines[0]).toMatch(/^You have been fined 350\.0 ₢/u);
  });

  it("should key the both-present draw by the live world's seed and the docked tick", () => {
    // Legal 1, insurance 500 at Lave's government g: reward 5 + g, insurance
    // 5000, so Oolite captures (paid the reward) when g > draw & 7 and
    // rescues (paid 5000 less the reward) otherwise.
    const both: CrewRecord = {
      ...INSURED,
      legalStatus: 1,
      insuranceCredits: 500,
    };
    const government = lave.system.government;
    const reward = 5 + government;
    const paid: number[] = [];
    for (let tick = DOCK_TICK; tick < DOCK_TICK + 16; tick += 1) {
      const player = dockingSession({ hold: [crewedPod(both)], tick });
      const seed = player.worldSeed;

      player.router.dispatch(DOCKED);

      const capture = government > (settleDraw(seed, tick, 0, 0) & 7);
      const credited = player.ctx.core.profile.credits - 10_000;
      expect(credited, `tick ${String(tick)}`).toBe(
        capture ? reward : 5000 - reward,
      );
      paid.push(credited);
    }
    // Both outcomes happen over the ticks, so the key matters.
    expect(new Set(paid)).toEqual(new Set([reward, 5000 - reward]));
  });

  it("should clear the rescue lines at the launch", () => {
    const player = dockingSession({ hold: [crewedPod(INSURED)] });
    player.router.dispatch(DOCKED);
    expect(player.ctx.core.dockReport?.rescue).toHaveLength(1);

    player.router.dispatch({ kind: "launched" });

    expect(player.ctx.core.dockReport).toBeNull();
  });

  it("should end the world after the settlement, so the draw saw it live", () => {
    const player = dockingSession({ hold: [crewedPod(INSURED)] });

    player.router.dispatch(DOCKED);

    expect(player.ctx.core.worldLifecycle?.world).toBeUndefined();
    expect(player.ctx.core.profile.credits).toBe(10_000 + 1250);
  });
});

describe("a refused credit total at docking", () => {
  /** A few decicredits short of a total `setCredits` refuses. */
  const NEAR_LIMIT = Number.MAX_SAFE_INTEGER - 3;

  it("should keep the crewed entries in the hold, unload only the crewless ones and pay nothing", () => {
    // Arrange: an insured crew and one that would become a Slaves tonne.
    const crewed = crewedPod(INSURED);
    const slave = crewedPod(TEST_CAPSULE_CREWS[2] ?? fail());
    const player = dockingSession({
      hold: [FOOD, crewed, slave, FOOD],
      credits: NEAR_LIMIT,
    });

    // Act
    player.router.dispatch(DOCKED);

    // Assert
    expect(player.ctx.core.combat?.hold).toEqual([crewed, slave]);
    expect(player.ctx.core.combat?.hold[0]?.crew).toEqual(INSURED);
    expect({ ...player.ctx.core.profile.cargo }).toEqual({ food: 2 });
    expect(player.ctx.core.profile.credits).toBe(NEAR_LIMIT);
    expect(player.ctx.core.dockReport).toBeNull();
  });

  it("should, as a documented and accepted side effect, lose one bought tonne at the next combat step", () => {
    // The refused total's side effect the docked arm's comment names (review
    // R4-9, accepted): the kept entry is invisible to the docked capacity, so
    // buying the whole free space the station shows and launching puts 36
    // entries in the 35-pod hold, and `sanitizeCombat` cuts the last one.
    // Arrange: the Large Cargo Bay (35 t) and the two food tonnes unloaded.
    const crewed = crewedPod(INSURED);
    const player = dockingSession({
      hold: [FOOD, crewed, FOOD],
      credits: NEAR_LIMIT,
      equipment: [CARGO_BAY_KEY],
    });
    player.router.dispatch(DOCKED);
    const food = COMMODITIES.find(({ key }) => key === "food") ?? fail();
    const market = withStock(
      generateMarket(
        lave.system,
        COMMODITIES,
        marketSeedForSystem(lave.system.id),
      ),
      "food",
      100,
    );
    const request = {
      market,
      profile: player.ctx.core.profile,
      commodity: food,
      units: commodityUnits(COMMODITIES),
      amount: 100,
    };

    // Act
    const plan = planBuy(request);
    const bought = applyBuy(request, plan) ?? fail();
    player.ctx.core.profile = bought.profile;
    player.router.dispatch({ kind: "launched" });
    const launchedHold = [...player.combat.hold];
    sanitizeCombat(player.combat);

    // Assert
    expect(plan.amount).toBe(33);
    expect(launchedHold).toHaveLength(36);
    expect(launchedHold[0]).toEqual(crewed);
    expect(player.combat.hold).toHaveLength(MAX_HELD_PODS);
    expect(player.combat.hold[0]).toEqual(crewed);
    expect(player.combat.hold.slice(1)).toEqual(launchedHold.slice(1, 35));
  });
});

// Helpers

interface DockingSession {
  readonly ctx: SessionState;
  readonly router: EventRouter;
  readonly combat: PlayerCombatState;
  readonly worldSeed: number;
  /** Each accepted profile commit: credits, manifest and held pods then. */
  readonly commits: string[];
}

/**
 * A session at Lave in flight, about to dock on `tick`, with a live world, the
 * committed comms, labels and galaxy 0, 10,000 decicredits and `hold`.
 */
function dockingSession(options: {
  readonly hold: readonly HoldPod[];
  readonly credits?: number;
  readonly tick?: number;
  readonly galaxy?: readonly System[];
  readonly equipment?: readonly string[];
}): DockingSession {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const state = initFlightState(lave.layout);
  state.tick = options.tick ?? DOCK_TICK;
  ctx.core.state = state;
  const combat = createPlayerCombatState();
  combat.hold = [...options.hold];
  ctx.core.combat = combat;
  ctx.core.commodities = COMMODITIES;
  ctx.core.comms = COMMS;
  ctx.core.labels = labelsFixture();
  ctx.core.profile = {
    ...newProfile(),
    credits: options.credits ?? 10_000,
    equipment: [...(options.equipment ?? [])],
    cargo: Object.create(null) as Cargo,
  };
  const lifecycle = createWorldLifecycle({ traffic: false });
  lifecycle.begin(marketSeedForSystem(lave.system.id), state.tick);
  ctx.core.worldLifecycle = lifecycle;
  const worldSeed = lifecycle.world?.worldSeed ?? fail();
  const commits: string[] = [];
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
        commits.push(
          `credits=${String(next.credits)} cargo=${JSON.stringify({ ...next.cargo })} pods=${String(ctx.core.combat?.hold.length)}`,
        );
        return true;
      },
      persistSettings: none,
      ensureSelection: none,
      renderStation: none,
      autosave: none,
      closeChart: none,
      closeFlightStatus: none,
      commsRandom: () => 0,
      galaxy: "galaxy" in options ? options.galaxy : GALAXY,
    }),
    damageFlow: none,
    hudMessages: none,
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  return { ctx, router, combat, worldSeed, commits };
}

function crewedPod(crew: CrewRecord): HoldPod {
  return { commodity: "slaves", amount: 1, crew };
}

function withStock(
  market: ReturnType<typeof generateMarket>,
  key: string,
  stock: number,
): ReturnType<typeof generateMarket> {
  return {
    ...market,
    goods: market.goods.map((good) =>
      good.key === key ? { ...good, stock } : good,
    ),
  };
}

function fail(): never {
  throw new Error("missing fixture");
}
