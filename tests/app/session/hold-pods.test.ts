// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's hold through the session's launch and dock (Phase 24, D-01).
 *
 * The router's station subscriber loads the hold into the combat state's pods
 * on `launched` (Oolite's `loadCargoPods`, `PlayerEntity.m:410-418`) and merges
 * them back on `docked` (`unloadCargoPods`, `:263-279`), before the station
 * opens and before the docking autosave. Every good an NPC's pod can hold goes
 * the whole way from a scoop to the sale.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { loadEquipment } from "../../../src/content/equipment.js";
import type { StationSpec, System } from "../../../src/content/types.js";
import type { InputContext } from "../../../src/input/actions.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { createHyperspaceController } from "../../../src/app/session/hyperspace-controller.js";
import type { HyperspaceControllerDeps } from "../../../src/app/session/hyperspace-controller.js";
import { buildStepOptions } from "../../../src/app/session/step-options.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import type { EventRouter } from "../../../src/app/session/event-router.js";
import {
  combatFromSave,
  profileFromSave,
  snapshotForSave,
} from "../../../src/persistence/autosave.js";
import {
  commodityAllowLists,
  encodeSave,
  isEncodedSaveValid,
  parseSave,
} from "../../../src/persistence/save.js";
import { setCargo } from "../../../src/sim/economy/cargo.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import {
  PlayerController,
  ScriptedLaunchController,
  flightView,
} from "../../../src/sim/flight/controller.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { vec } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import type { InputFrame } from "../../../src/sim/state.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import { deriveSystemLayout } from "../../../src/sim/world/layout.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import type { Cargo } from "../../../src/sim/economy/cargo.js";
import {
  createPlayerCombatState,
  serializeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { applySell, planSell } from "../../../src/sim/economy/trade.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import { createWorld } from "../../../src/sim/world/world.js";
import {
  buildMarketModel,
  buildStatusModel,
} from "../../../src/ui/station-model.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { labelsFixture } from "../../helpers/labels.js";
import { laveFixture } from "../../helpers/lave.js";
import { saveAllowLists } from "../../helpers/save-builders.js";
import {
  playerInFlight,
  scoopOptions,
  spawnPiece,
  stepScene,
} from "../../helpers/scoop-scenario.js";
import { dockGeometryOf, stationRecordsOf } from "../../helpers/stations.js";

const lave = laveFixture();
const CATALOGUE = commoditiesFixture();
const LAVE_MARKET = generateMarket(
  lave.system,
  CATALOGUE,
  marketSeedForSystem(lave.system.id),
);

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
      closeFlightStatus: () => undefined,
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

/** No stick, no throttle: the ship flies out of the launch and coasts. */
const IDLE_FRAME: InputFrame = {
  pitch: 0,
  roll: 0,
  speed: 0,
  precision: false,
};

/** The run length in fixed steps (5 s at 1/120 s). */
const CADENCE_STEPS = 600;

/**
 * A docked session holding `cargo` launched and flown for `CADENCE_STEPS`
 * fixed steps, its frames arriving every `frameDt` seconds: the real sim step,
 * every event through the real router and station flow, and the world
 * lifecycle begun on `launched` as the session does. Returns the world hash,
 * the combat text it hashes (whose `|hold:` part lists the held pods) and the
 * manifest.
 */
function launchAtCadence(
  cargo: Cargo,
  frameDt: number,
): {
  readonly hash: string;
  readonly combat: string;
  readonly manifest: Record<string, number>;
} {
  const { ctx, router } = harness(cargo);
  const state = ctx.core.state;
  const combat = ctx.core.combat;
  if (state === undefined || combat === undefined) {
    throw new Error("the harness has no flight or combat state");
  }
  const player = new PlayerController();
  const scripted = new ScriptedLaunchController();
  const lifecycle = createWorldLifecycle({ traffic: false });
  const marketSeed = marketSeedForSystem(lave.system.id);
  const options = buildStepOptions({
    fuel: ctx.core.profile.fuel,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set(ctx.core.profile.equipment),
    dock: laveDockGeometry(),
    laserMounts: ctx.core.profile.laserMounts,
  });

  let steps = 0;
  let accumulator = 0;
  while (steps < CADENCE_STEPS) {
    accumulator += clampFrameDelta(frameDt);
    let stepsThisFrame = 0;
    while (
      accumulator >= DT &&
      stepsThisFrame < MAX_STEPS_PER_FRAME &&
      steps < CADENCE_STEPS
    ) {
      const controller = state.mode === "launching" ? scripted : player;
      const events = stepSim(
        state,
        lifecycle.world,
        lave.layout,
        lave.config,
        controller.update(flightView(state), IDLE_FRAME),
        steps === 0 ? [{ kind: "launch" }] : [],
        DT,
        options,
        combat,
      );
      for (const event of events) {
        if (event.kind === "launched") lifecycle.begin(marketSeed);
        router.dispatch(event);
      }
      accumulator -= DT;
      steps += 1;
      stepsThisFrame += 1;
    }
    if (stepsThisFrame === MAX_STEPS_PER_FRAME) accumulator = 0;
  }
  return {
    hash: hashWorld(state, lifecycle.world, combat),
    combat: serializeCombat(combat),
    manifest: { ...ctx.core.profile.cargo },
  };
}

describe("the launched hold across frame rates (D-01)", () => {
  it("should hash the same after a launch with cargo and 600 steps at 30, 60 and 144 Hz", () => {
    // Arrange
    const cargo = hold({ food: 3, gold: 1250 });

    // Act
    const at30 = launchAtCadence(cargo, 1 / 30);
    const at60 = launchAtCadence(cargo, 1 / 60);
    const at144 = launchAtCadence(cargo, 1 / 144);

    // Assert
    expect(at30).toEqual(at60);
    expect(at144).toEqual(at60);
    // Not vacuous: the launch happened, and the hold rode in the hash.
    expect(at60.combat).toContain("|hold:food,1;food,1;food,1;gold,751");
    expect(at60.manifest).toEqual({ gold: 499 });
  });
});

const galaxy = JSON.parse(
  readFileSync(
    new URL("../../../src/content/generated/systems/g0.json", import.meta.url),
    "utf8",
  ),
) as System[];

describe("the held pods through a witchspace jump (D-01)", () => {
  it("should arrive with the same pods in the same order and the safe unchanged", () => {
    // Arrange: launch from Lave with 2 t of food and 1,499 kg of gold, then
    // stand in flight with the market and the target the jump needs.
    const { ctx, router } = harness(hold({ food: 2, gold: 1499 }));
    router.dispatch({ kind: "launched" });
    const state = ctx.core.state;
    if (state === undefined) throw new Error("no flight state");
    state.mode = "inFlight";
    const destination = galaxy.find((entry) => entry.id !== lave.system.id);
    if (destination === undefined) throw new Error("the galaxy has one system");
    ctx.core.layout = lave.layout;
    ctx.core.config = lave.config;
    ctx.core.stationDef = lave.stationDef;
    ctx.core.stationKey = lave.stationDef.key;
    ctx.core.dockGeometry = dockGeometryOf("coriolis");
    ctx.core.stationRecords = stationRecordsOf();
    ctx.core.marketSeed = marketSeedForSystem(lave.system.id);
    ctx.core.market = generateMarket(
      lave.system,
      commoditiesFixture(),
      ctx.core.marketSeed,
    );
    ctx.core.hyperspaceTargetId = destination.id;
    const podsBefore = ctx.core.combat?.hold.map((pod) => ({ ...pod }));
    const safeBefore = { ...ctx.core.profile.cargo };
    expect(podsBefore).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 1000 },
    ]);
    const controller = createHyperspaceController(ctx, arrivalDeps(galaxy));
    ctx.runtime.input = {
      getContext: (): InputContext => "flight",
      setContext: () => undefined,
    } as unknown as KeyboardInputSource;

    // Act: the arrival path the jump event drives.
    controller.handleHyperspaceJumped({
      destinationId: destination.id,
      clockDeltaSeconds: 576,
      fuelCost: 10,
    });

    // Assert: the jump arrived, and the hold crossed it untouched.
    expect(ctx.core.system).toBe(destination);
    expect(ctx.core.combat?.hold).toEqual(podsBefore);
    expect({ ...ctx.core.profile.cargo }).toEqual(safeBefore);
    expect(safeBefore).toEqual({ gold: 499 });
  });
});

describe("every good of the catalogue through the hold (Phase 24 review, F1)", () => {
  it.each(CATALOGUE.map(({ key, unit }) => ({ key, unit })))(
    "should scoop, save, load, dock, save, load and sell $key",
    async ({ key, unit }) => {
      // Arrange: a player that scoops one pod of the good out of space.
      const amount = unit === "t" ? 1 : 7;
      const { ctx, router } = harness(hold({}));
      const flying = playerInFlight(10);
      const combat = createPlayerCombatState();
      const world = createWorld(7);
      spawnPiece(world, vec(0, -10, -60), { commodity: key, amount });
      for (let tick = 0; tick < 600 && combat.hold.length === 0; tick += 1) {
        stepScene(flying, world, combat, scoopOptions());
      }
      expect(combat.hold).toEqual([{ commodity: key, amount }]);
      ctx.core.state = flying;

      // Act and assert: the in-flight save takes the pod and gives it back.
      const inFlight = savedAndLoaded(flying, ctx.core.profile, combat);
      expect(inFlight.combat.hold).toEqual([{ commodity: key, amount }]);
      ctx.core.profile = inFlight.profile;
      ctx.core.combat = inFlight.combat;

      // Docking puts it into the manifest, and the docked save keeps it there.
      router.dispatch(DOCKED);
      const docked = savedAndLoaded(
        initFlightState(lave.layout),
        ctx.core.profile,
        ctx.core.combat,
      );
      expect({ ...docked.profile.cargo }).toEqual({ [key]: amount });

      // F5 lists it, F8 can reach its row, and the whole amount is sold at the
      // market's price.
      const { profile } = docked;
      const status = buildStatusModel(
        profile,
        lave.system,
        labelsFixture(),
        await loadEquipment(),
        CATALOGUE,
        2,
        docked.combat.standing,
      );
      expect(status.manifest.map((row) => row.key)).toEqual([key]);
      const row = buildMarketModel(LAVE_MARKET, profile, CATALOGUE, key, {
        pending: null,
        notice: "",
      }).rows.find((entry) => entry.key === key);
      expect(row?.selectable).toBe(true);
      const commodity = CATALOGUE.find((entry) => entry.key === key);
      if (commodity === undefined) throw new Error(`no commodity ${key}`);
      const request = { market: LAVE_MARKET, profile, commodity, amount };
      const sale = applySell(request, planSell(request));
      const price = LAVE_MARKET.goods.find((good) => good.key === key)?.price;
      expect(sale?.profile.credits).toBe(
        profile.credits + amount * (price ?? Number.NaN),
      );
      expect({ ...sale?.profile.cargo }).toEqual({});
    },
  );
});

/** What the player gets back from a save of these facts, through the boot's own lists. */
function savedAndLoaded(
  state: FlightState,
  profile: PlayerProfile,
  combat: PlayerCombatState,
): { readonly profile: PlayerProfile; readonly combat: PlayerCombatState } {
  const allow = saveAllowLists(commodityAllowLists(CATALOGUE));
  const encoded = encodeSave(
    snapshotForSave(
      state,
      profile,
      lave.system,
      { key: lave.stationDef.key },
      LAVE_MARKET,
      CATALOGUE,
      { epoch: 0, anchorNextEntityId: undefined },
      combat,
    ),
  );
  expect(isEncodedSaveValid(encoded, allow)).toBe(true);
  const parsed = parseSave(encoded, allow);
  if (!parsed.ok) throw new Error(`the save is ${parsed.reason}`);
  return {
    profile: profileFromSave(parsed.save),
    combat: combatFromSave(parsed.save),
  };
}

/** Recording-free doubles for the arrival's scene, messages and saves. */
function arrivalDeps(systems: readonly System[]): HyperspaceControllerDeps {
  let entered: { system: System; stationDef: StationSpec } | undefined;
  const none = (): void => undefined;
  return {
    scenes: {
      enterSystem: (system, stationDef) => {
        entered = { system, stationDef };
        return {} as ReturnType<
          HyperspaceControllerDeps["scenes"]["enterSystem"]
        >;
      },
      layout: () =>
        entered === undefined
          ? undefined
          : deriveSystemLayout(entered.system, entered.stationDef),
    },
    galaxyById: new Map(systems.map((entry) => [entry.id, entry])),
    messages: { enqueue: none, clearPrevious: none },
    faults: undefined,
    showBootFailure: none,
    publishFailure: none,
    autosave: none,
    syncEconomyProbe: none,
    closeFlightStatus: none,
    closeChart: none,
  };
}
