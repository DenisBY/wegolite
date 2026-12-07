// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The autosave contract (DOCK-07, D-13, D-15, T-04-48).
 *
 * These tests use the real Lave layout and the real `stepFlight`. The shipped
 * launch anchor is taken before `beginLaunch` (D-17): the state is still docked,
 * the +600 s transition has not been applied, and the blob records mode
 * `"docked"` with the pre-launch clock. `snapshotForSave` copies the clock of the
 * state it is given, so the snapshot cases below prove that with both states:
 * the pre-launch anchor (clock `NEW_GAME_CLOCK_SECONDS`, floored) and a state already past
 * `beginLaunch` (that clock + 600, floored). The memory store proves revision
 * ordering; Playwright proves the same contract against real IndexedDB.
 */

import { describe, expect, it } from "vitest";

import { MemorySaveStore } from "../../src/persistence/memory-store.js";
import {
  profileFromSave,
  queueAutosave,
  restoreFromSave,
  snapshotForSave,
} from "../../src/persistence/autosave.js";
import type { SaveWorldCounters } from "../../src/persistence/autosave.js";
import { encodeSave, parseSave } from "../../src/persistence/save.js";
import {
  FRESH_WORLD_NEXT_ENTITY_ID,
  MAX_SAVE_CHARS,
  MAX_SAVE_CLOCK_DELTA,
  MAX_SAVE_CREDITS,
  MAX_SAVE_EPOCH,
  MAX_SAVE_EQUIPMENT,
  MAX_SAVE_NEXT_ENTITY_ID,
  SAVE_VERSION,
} from "../../src/persistence/save.js";
import type {
  SaveAllowLists,
  SaveInputs,
  SaveV5,
} from "../../src/persistence/save.js";
import {
  PlayerController,
  flightView,
} from "../../src/sim/flight/controller.js";
import {
  initFlightState,
  CLOCK_START,
  NEW_GAME_CLOCK_SECONDS,
} from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import { completeLaunch } from "../../src/sim/flight/launch.js";
import { stepFlight } from "../../src/sim/flight/step.js";
import { stepDocking } from "../../src/sim/dock/step.js";
import {
  applyWitchpointArrival,
  drawWitchpointExit,
} from "../../src/sim/hyperspace/arrival.js";
import type { Command } from "../../src/sim/commands.js";
import {
  arrivalMarketSeed,
  generateMarket,
  marketSeedForSystem,
} from "../../src/sim/economy/market.js";
import { killPlayer } from "../../src/sim/combat/death.js";
import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import {
  newProfile,
  purchase,
  setCredits,
} from "../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../src/sim/player/profile.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { DT } from "../../src/sim/time.js";
import { laveDockGeometry } from "../helpers/dock-pose.js";
import { laveFixture, scriptedFrame } from "../helpers/lave.js";

const lave = laveFixture();
const { layout, config } = lave;
const player = new PlayerController();

const COMMODITIES = commoditiesFixture();
const SEED = 0x12345678;
const MARKET = generateMarket(lave.system, COMMODITIES, SEED);
/** The wire-shaped market (mutable goods array) for literal SaveV3 fixtures. */
const MARKET_SNAPSHOT = {
  systemId: MARKET.systemId,
  seed: MARKET.seed,
  goods: MARKET.goods.map((good) => ({ ...good })),
};

/** The 17 commodity keys a market snapshot may carry (Alien Items included). */
const MARKET_GOODS = new Set(COMMODITIES.map((commodity) => commodity.key));

const ALLOW: SaveAllowLists = {
  equipment: new Set(["EQ_DOCK_COMP"]),
  damageableEquipment: new Set(["EQ_DOCK_COMP"]),
  systems: new Set(["g0-s7"]),
  stations: new Set(["coriolis-station"]),
  commodities: new Map([
    ["food", "t"],
    ["gold", "kg"],
    ["gem_stones", "g"],
  ]),
  marketGoods: MARKET_GOODS,
};

const SYSTEM = { id: "g0-s7" };
const STATION = { key: "coriolis-station" };

/** Counters of a session with no world lifecycle yet: epoch 0, no anchor. */
const NO_WORLD: SaveWorldCounters = {
  epoch: 0,
  anchorNextEntityId: undefined,
};
const DOCK_COMPUTER = { key: "EQ_DOCK_COMP", price: 15_000, techLevel: 9 };

function launch(state: FlightState): void {
  const intent = player.update(flightView(state), scriptedFrame(0, 0, 0));
  stepFlight(state, layout, config, intent, [{ kind: "launch" }], DT);
}

/** Advance one fixed step with the same scripted, zero-input intent. */
function step(state: FlightState, commands: readonly Command[] = []): void {
  const intent = player.update(flightView(state), scriptedFrame(0, 0, 0));
  stepFlight(state, layout, config, intent, commands, DT);
}

function profileWithCredits(credits: number): PlayerProfile {
  return setCredits(newProfile(), credits);
}

/**
 * The largest equipment tuple the v1 schema allows, built from control
 * characters so every character encodes to six bytes: this is the worst case
 * for the blob length, not merely the in-memory shape.
 */
function maximumEquipment(): string[] {
  return Array.from({ length: MAX_SAVE_EQUIPMENT }, (_, index) => {
    const first = String.fromCharCode(index % 32).repeat(32);
    const second = String.fromCharCode(Math.floor(index / 32) + 1).repeat(32);
    return `${first}${second}`;
  });
}

const MAX_EQUIPMENT = maximumEquipment();

const MAX_ALLOW: SaveAllowLists = {
  equipment: new Set(MAX_EQUIPMENT),
  damageableEquipment: new Set(),
  systems: new Set(["g0-s7"]),
  stations: new Set(["coriolis-station"]),
  commodities: ALLOW.commodities,
  marketGoods: MARKET_GOODS,
};

describe("snapshotForSave", () => {
  it("refuses a dead state before any mapping (DEATH-06), never encoding it as docked", () => {
    const state = initFlightState(layout);
    launch(state);
    completeLaunch(state);
    expect(state.mode).toBe("inFlight");
    // The dead state is built through the one death path, never by assignment.
    killPlayer(state, createPlayerCombatState(), { damage: "laser" }, []);
    expect(state.mode).toBe("dead");
    expect(() =>
      snapshotForSave(
        state,
        newProfile(),
        SYSTEM,
        STATION,
        MARKET,
        COMMODITIES,
        NO_WORLD,
        createPlayerCombatState(),
      ),
    ).toThrow(/a dead player is never saved/);
  });

  it("still maps a launching state to docked and keeps the in-flight mode for a live flight", () => {
    const state = initFlightState(layout);
    launch(state);
    expect(state.mode).toBe("launching");
    const launching = snapshotForSave(
      state,
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(launching.mode).toBe("docked");
    completeLaunch(state);
    expect(state.mode).toBe("inFlight");
    const flying = snapshotForSave(
      state,
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(flying.mode).toBe("inFlight");
  });

  it("takes the pre-launch anchor while still docked, before beginLaunch (D-17)", () => {
    const state = initFlightState(layout);
    const profile = newProfile();

    const inputs = snapshotForSave(
      state,
      profile,
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    // No launch command has run, so beginLaunch has not applied +600 s yet.
    // A new game starts at the scenario clock, floored by the snapshot
    // (quick task 261117-pij).
    expect(inputs.clockSeconds).toBe(Math.floor(NEW_GAME_CLOCK_SECONDS));
    const parsed = parseSave(encodeSave(inputs), ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.mode).toBe("docked");
    expect(parsed.save.clockSeconds).toBe(Math.floor(NEW_GAME_CLOCK_SECONDS));
  });

  it("records the clock of the state it is given, docked mode and identities", () => {
    const state = initFlightState(layout);
    // A state already past beginLaunch: the snapshot copies its +600 s clock.
    launch(state);
    const profile = newProfile();

    const inputs = snapshotForSave(
      state,
      profile,
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(inputs.clockSeconds).toBe(Math.floor(NEW_GAME_CLOCK_SECONDS + 600));
    expect(inputs.credits).toBe(1000);
    expect(inputs.equipment).toEqual([]);
    expect(inputs.systemId).toBe("g0-s7");
    expect(inputs.stationKey).toBe("coriolis-station");

    const encoded = encodeSave(inputs);
    const parsed = parseSave(encoded, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // The snapshot resumes docked at the clock of the state it was given.
    expect(parsed.save.mode).toBe("docked");
    expect(parsed.save.clockSeconds).toBe(
      Math.floor(NEW_GAME_CLOCK_SECONDS + 600),
    );
  });

  it("round-trips a fractional clock after flight, a dock and a relaunch", async () => {
    const state = initFlightState(layout);
    // New game -> launch: the clock is integer and valid.
    launch(state);
    completeLaunch(state);
    // Fly for two simulated seconds; every in-flight tick advances the clock
    // by DT (1/120), so it is fractional when the ship docks.
    for (let stepIndex = 0; stepIndex < 240; stepIndex += 1) {
      step(state);
    }
    state.mode = "docked";
    const liveClock = state.clockSeconds;
    expect(Number.isInteger(liveClock)).toBe(false);

    // Relaunch: +600 s, then the `launched` handler takes this snapshot.
    step(state, [{ kind: "launch" }]);
    expect(state.clockSeconds).toBeGreaterThan(liveClock + 599);

    const store = new MemorySaveStore();
    const inputs = snapshotForSave(
      state,
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    const result = await queueAutosave(store, 1, inputs, ALLOW);
    expect(result.committed).toBe(true);

    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // The writer floors the fractional live clock, so the blob this build
    // writes is always one its own parser accepts.
    expect(parsed.save.clockSeconds).toBe(Math.floor(liveClock) + 600);
    expect(parsed.save.clockSeconds - state.clockSeconds).toBeLessThan(1);
    expect(parsed.save.clockSeconds - state.clockSeconds).toBeGreaterThan(-1);
  });

  it("writes the reduced balance after a purchase", async () => {
    const purchased = purchase(profileWithCredits(20_000), DOCK_COMPUTER);
    expect(purchased.credits).toBe(5000);

    const store = new MemorySaveStore();
    const inputs = snapshotForSave(
      initFlightState(layout),
      purchased,
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    const result = await queueAutosave(store, 1, inputs, ALLOW);
    expect(result.committed).toBe(true);

    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.credits).toBe(5000);
    expect(parsed.save.equipment).toEqual(["EQ_DOCK_COMP"]);
  });
});

describe("canonical snapshot and Phase 4 defaults", () => {
  it("sorts cargo by commodity sortOrder and omits zero entries", () => {
    const profile: PlayerProfile = {
      ...newProfile(),
      cargo: { gem_stones: 1000, food: 2, gold: 100, computers: 0 },
    };
    const inputs = snapshotForSave(
      initFlightState(layout),
      profile,
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );

    const expected = COMMODITIES.filter(
      (commodity) =>
        commodity.key in profile.cargo && profile.cargo[commodity.key]! > 0,
    )
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((commodity) => commodity.key);
    expect(inputs.cargo.map((entry) => entry.key)).toEqual(expected);
    expect(inputs.cargo.every((entry) => entry.quantity > 0)).toBe(true);
    expect(inputs.market?.seed).toBe(SEED);
  });

  it("round-trips credits, cargo, counts and the seed exactly", () => {
    const profile: PlayerProfile = {
      ...newProfile(),
      credits: 4321,
      cargo: { food: 3, gold: 499 },
      fuel: 42,
      missiles: 2,
      passengerBerths: 1,
    };
    const inputs = snapshotForSave(
      initFlightState(layout),
      profile,
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );

    const parsed = parseSave(encodeSave(inputs), ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.credits).toBe(4321);
    expect(parsed.save.cargo).toEqual(inputs.cargo);
    expect(parsed.save.fuel).toBe(42);
    expect(parsed.save.missiles).toBe(2);
    expect(parsed.save.passengerBerths).toBe(1);
    expect(parsed.save.market?.seed).toBe(SEED);

    const restored = profileFromSave(parsed.save);
    expect(restored.credits).toBe(4321);
    expect(restored.cargo).toEqual({ food: 3, gold: 499 });
    expect(restored.fuel).toBe(42);
    expect(restored.missiles).toBe(2);
    expect(restored.passengerBerths).toBe(1);

    const again = snapshotForSave(
      initFlightState(layout),
      restored,
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(again).toEqual(inputs);
  });

  it("defaults a field-less Phase 4 blob to an empty hold and a fresh ship", () => {
    const save: SaveV5 = {
      version: SAVE_VERSION,
      laserMounts: DEFAULT_LASER_MOUNTS,
      epoch: 0,
      nextEntityId: FRESH_WORLD_NEXT_ENTITY_ID,
      legalStatus: 0,
      kills: 0,
      pods: [],
      mode: "docked",
      clockSeconds: CLOCK_START + 600,
      credits: 1000,
      equipment: [],
      damagedEquipment: [],
      system: { id: "g0-s7" },
      station: { key: "coriolis-station" },
      marketSeed: SEED,
    };
    const profile = profileFromSave(save);

    expect(profile.credits).toBe(1000);
    expect(profile.cargo).toEqual({});
    expect(Object.getPrototypeOf(profile.cargo)).toBeNull();
    expect(profile.fuel).toBe(70);
    expect(profile.missiles).toBe(3);
    expect(profile.passengerBerths).toBe(0);
    expect(profile.equipment).toEqual([]);
    expect(profile.damagedEquipment).toEqual([]);
  });

  it("folds one legacy alias into its count and drops it", () => {
    const save: SaveV5 = {
      version: SAVE_VERSION,
      laserMounts: DEFAULT_LASER_MOUNTS,
      epoch: 0,
      nextEntityId: FRESH_WORLD_NEXT_ENTITY_ID,
      legalStatus: 0,
      kills: 0,
      pods: [],
      mode: "docked",
      clockSeconds: CLOCK_START + 600,
      credits: 1000,
      equipment: ["EQ_DOCK_COMP", "EQ_MISSILE", "EQ_PASSENGER_BERTH"],
      damagedEquipment: [],
      system: { id: "g0-s7" },
      station: { key: "coriolis-station" },
      marketSeed: SEED,
    };
    const profile = profileFromSave(save);

    expect(profile.equipment).toEqual(["EQ_DOCK_COMP"]);
    expect(profile.damagedEquipment).toEqual([]);
    expect(profile.missiles).toBe(1);
    expect(profile.passengerBerths).toBe(1);
  });

  it("adds the alias to an explicit zero rather than replacing it", () => {
    const save: SaveV5 = {
      version: SAVE_VERSION,
      laserMounts: DEFAULT_LASER_MOUNTS,
      epoch: 0,
      nextEntityId: FRESH_WORLD_NEXT_ENTITY_ID,
      legalStatus: 0,
      kills: 0,
      pods: [],
      mode: "docked",
      clockSeconds: CLOCK_START + 600,
      credits: 1000,
      equipment: ["EQ_MISSILE", "EQ_PASSENGER_BERTH"],
      damagedEquipment: [],
      missiles: 0,
      passengerBerths: 0,
      system: { id: "g0-s7" },
      station: { key: "coriolis-station" },
      marketSeed: SEED,
    };
    const profile = profileFromSave(save);

    // The same rule the validator measures: never `max(count, 1)`.
    expect(profile.missiles).toBe(1);
    expect(profile.passengerBerths).toBe(1);
    expect(profile.damagedEquipment).toEqual([]);
  });
});

describe("writer bounds", () => {
  const maximumInputs: SaveInputs = {
    clockSeconds: CLOCK_START + MAX_SAVE_CLOCK_DELTA,
    credits: MAX_SAVE_CREDITS,
    equipment: MAX_EQUIPMENT,
    damagedEquipment: [],
    cargo: [],
    fuel: 70,
    missiles: 3,
    passengerBerths: 0,
    mode: "docked",
    marketSeed: SEED,
    systemId: "g0-s7",
    stationKey: "coriolis-station",
    epoch: MAX_SAVE_EPOCH,
    nextEntityId: MAX_SAVE_NEXT_ENTITY_ID,
    legalStatus: 0,
    kills: 0,
    pods: [],
    laserMounts: DEFAULT_LASER_MOUNTS,
  };

  it("fits the maximum tuple inside MAX_SAVE_CHARS even with worst-case escaping", async () => {
    const store = new MemorySaveStore();
    // Control characters double the pressure: every one encodes as `\u00XX`.
    // The worst-case referents must also be allow-listed: the writer gate
    // enforces the reader's system/station allow-lists (T-06-36).
    const result = await queueAutosave(
      store,
      1,
      {
        ...maximumInputs,
        systemId: "\u0000".repeat(16),
        stationKey: "\u0000".repeat(64),
      },
      {
        ...MAX_ALLOW,
        systems: new Set(["\u0000".repeat(16)]),
        stations: new Set(["\u0000".repeat(64)]),
      },
    );

    expect(result.committed).toBe(true);
    expect(store.raw).not.toBeNull();
    expect(store.raw!.length).toBeLessThanOrEqual(MAX_SAVE_CHARS);
  });

  it("round-trips the maximum equipment tuple through the parser", async () => {
    const store = new MemorySaveStore();
    const result = await queueAutosave(store, 1, maximumInputs, MAX_ALLOW);
    expect(result.committed).toBe(true);

    const parsed = parseSave(store.raw, MAX_ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.equipment).toEqual(MAX_EQUIPMENT);
    expect(parsed.save.credits).toBe(MAX_SAVE_CREDITS);
    expect(parsed.save.clockSeconds).toBe(CLOCK_START + MAX_SAVE_CLOCK_DELTA);
  });
});

describe("queueAutosave failure paths", () => {
  it("reports a rejected store without throwing", async () => {
    const store = new MemorySaveStore({ rejectWrites: true });
    const inputs = snapshotForSave(
      initFlightState(layout),
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    const result = await queueAutosave(store, 1, inputs, ALLOW);
    expect(result.committed).toBe(false);
    expect(result.reason).toContain("rejected");
  });

  it("reports a swallowed write failure without throwing", async () => {
    const store = new MemorySaveStore({ failWrites: true });
    const inputs = snapshotForSave(
      initFlightState(layout),
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    const result = await queueAutosave(store, 1, inputs, ALLOW);
    expect(result).toMatchObject({ committed: false, revision: 1 });
    expect(result.reason).toBe("write-failed");
  });

  it("refuses to commit a snapshot its own schema rejects", async () => {
    const store = new MemorySaveStore();
    const valid = snapshotForSave(
      initFlightState(layout),
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    // A negative balance cannot be encoded into a blob `parseSave` accepts.
    const result = await queueAutosave(
      store,
      1,
      { ...valid, credits: -1 },
      ALLOW,
    );

    expect(result).toMatchObject({
      committed: false,
      revision: 1,
      reason: "invalid-save",
    });
    expect(store.writes).toHaveLength(0);
    expect(store.raw).toBeNull();
  });

  it("over-capacity snapshot is refused and leaves the previous bytes", async () => {
    const store = new MemorySaveStore();
    const valid = snapshotForSave(
      initFlightState(layout),
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect((await queueAutosave(store, 1, valid, ALLOW)).committed).toBe(true);
    const previous = store.raw;
    expect(previous).not.toBeNull();

    // 20 t of food already fills every pod; 500 kg of gold needs one more.
    const overCapacity = {
      ...valid,
      cargo: [
        { key: "food", quantity: 20 },
        { key: "gold", quantity: 500 },
      ],
    };
    const rejected = await queueAutosave(store, 2, overCapacity, ALLOW);
    expect(rejected).toMatchObject({
      committed: false,
      revision: 2,
      reason: "invalid-save",
    });
    expect(store.raw).toBe(previous);
    expect(store.writes).toHaveLength(1);

    // The rejected snapshot must not poison the next valid write.
    const nextValid = { ...valid, credits: 900 };
    expect((await queueAutosave(store, 3, nextValid, ALLOW)).committed).toBe(
      true,
    );
    expect(store.writes).toHaveLength(2);
  });
});

describe("revision ordering", () => {
  it("commits revisions in order and ignores a late older write", async () => {
    const store = new MemorySaveStore();
    const first = snapshotForSave(
      initFlightState(layout),
      profileWithCredits(1000),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    const second = snapshotForSave(
      initFlightState(layout),
      profileWithCredits(2000),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );

    expect((await queueAutosave(store, 1, first, ALLOW)).committed).toBe(true);
    expect((await queueAutosave(store, 2, second, ALLOW)).committed).toBe(true);
    expect(store.writes).toHaveLength(2);
    expect(store.committedRevision).toBe(2);

    const late = await queueAutosave(store, 1, first, ALLOW);
    expect(late).toMatchObject({ committed: false, revision: 1 });
    expect(late.reason).toBe("stale");

    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.credits).toBe(2000);
  });
});

describe("restoreFromSave", () => {
  it("restores docked mode at the saved clock with a market snapshot", () => {
    const save: SaveV5 = {
      version: SAVE_VERSION,
      laserMounts: DEFAULT_LASER_MOUNTS,
      epoch: 0,
      nextEntityId: FRESH_WORLD_NEXT_ENTITY_ID,
      legalStatus: 0,
      kills: 0,
      pods: [],
      mode: "docked",
      clockSeconds: CLOCK_START + 660,
      credits: 5000,
      equipment: ["EQ_DOCK_COMP"],
      damagedEquipment: [],
      system: { id: "g0-s7" },
      station: { key: "coriolis-station" },
      market: MARKET_SNAPSHOT,
    };

    const restored = restoreFromSave(save, layout, profileFromSave);

    expect(restored.state.mode).toBe("docked");
    expect(restored.state.clockSeconds).toBe(CLOCK_START + 660);
    expect(restored.state.speed).toBe(0);
    // D-13: the docked pose is derived from the layout, never stored.
    expect(restored.state.position).toEqual(initFlightState(layout).position);
    expect(restored.profile.credits).toBe(5000);
    expect(restored.profile.equipment).toEqual(["EQ_DOCK_COMP"]);
    expect(restored.profile.damagedEquipment).toEqual([]);
    expect(restored.market).toEqual(MARKET);
    expect(restored.marketSeed).toBeUndefined();
  });

  it("returns the persisted market seed when the blob carries one", () => {
    const save: SaveV5 = {
      version: SAVE_VERSION,
      laserMounts: DEFAULT_LASER_MOUNTS,
      epoch: 0,
      nextEntityId: FRESH_WORLD_NEXT_ENTITY_ID,
      legalStatus: 0,
      kills: 0,
      pods: [],
      mode: "docked",
      clockSeconds: CLOCK_START + 660,
      credits: 5000,
      equipment: [],
      damagedEquipment: [],
      marketSeed: SEED,
      system: { id: "g0-s7" },
      station: { key: "coriolis-station" },
    };

    const restored = restoreFromSave(save, layout, profileFromSave);
    expect(restored.marketSeed).toBe(SEED);
    expect(restored.market).toBeUndefined();
    expect(restored.profile.damagedEquipment).toEqual([]);
  });
});

describe("docked and in-flight round trips", () => {
  function expectVecClose(
    actual: { readonly x: number; readonly y: number; readonly z: number },
    expected: { readonly x: number; readonly y: number; readonly z: number },
    digits: number,
  ): void {
    expect(actual.x).toBeCloseTo(expected.x, digits);
    expect(actual.y).toBeCloseTo(expected.y, digits);
    expect(actual.z).toBeCloseTo(expected.z, digits);
  }

  it("round-trips a docked save: clock and mode, with the pose derived", async () => {
    const state = initFlightState(layout);
    const store = new MemorySaveStore();
    const inputs = snapshotForSave(
      state,
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(inputs.mode).toBe("docked");
    expect(inputs.flight).toBeUndefined();

    const written = await queueAutosave(store, 1, inputs, ALLOW);
    expect(written.committed).toBe(true);

    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const restored = restoreFromSave(parsed.save, layout, profileFromSave);

    expect(restored.state.mode).toBe("docked");
    expect(restored.state.clockSeconds).toBe(Math.floor(state.clockSeconds));
    expect(restored.state.position).toEqual(initFlightState(layout).position);
    expect(restored.state.speed).toBe(0);
    expect(restored.market).toEqual(MARKET);
  });

  it("round-trips an in-flight save: pose, speed, rates, torus and clock", async () => {
    const state = initFlightState(layout);
    launch(state);
    completeLaunch(state);
    for (let stepIndex = 0; stepIndex < 12; stepIndex += 1) step(state);
    // A mid-torus factor is never persisted; only the engaged flag is.
    state.torus.engaged = true;

    const store = new MemorySaveStore();
    const inputs = snapshotForSave(
      state,
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(inputs.mode).toBe("inFlight");
    expect(inputs.flight?.torus).toBe(true);
    expect(inputs.flight?.position).toEqual([
      state.position.x,
      state.position.y,
      state.position.z,
    ]);

    const written = await queueAutosave(store, 1, inputs, ALLOW);
    expect(written.committed).toBe(true);

    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const restored = restoreFromSave(parsed.save, layout, profileFromSave);
    const live = state;

    expect(restored.state.mode).toBe("inFlight");
    expect(restored.state.clockSeconds).toBe(Math.floor(live.clockSeconds));
    expectVecClose(restored.state.position, live.position, 6);
    expect(restored.state.orientation.w).toBeCloseTo(live.orientation.w, 6);
    expect(restored.state.orientation.x).toBeCloseTo(live.orientation.x, 6);
    expect(restored.state.orientation.y).toBeCloseTo(live.orientation.y, 6);
    expect(restored.state.orientation.z).toBeCloseTo(live.orientation.z, 6);
    expect(restored.state.speed).toBeCloseTo(live.speed, 9);
    expect(restored.state.pitchRate).toBeCloseTo(live.pitchRate, 9);
    expect(restored.state.rollRate).toBeCloseTo(live.rollRate, 9);
    expect(restored.state.torus).toEqual({
      engaged: true,
      factor: 1,
      massLocked: false,
      lastFactor: 1,
    });
    // Pitfall 7: the in-flight restore checklist; the restored state is
    // corridor-clear, so its dock latch is armed.
    expect(restored.state.dockArmed).toBe(true);
    expect(restored.state.stationAngle).toBe(0);
    expect(restored.state.launchElapsed).toBe(0);
    expect(restored.state.impulse).toEqual({ x: 0, y: 0, z: 0 });
    expect(restored.state.compassMode).toBe("auto");
    // SAVE-06: the goods are the live market's, not a regeneration.
    expect(restored.market?.goods).toEqual(MARKET.goods);
  });

  it("keeps a restored witchpoint arrival still through the first docking step", async () => {
    // A real arrival at Lave from another galaxy-0 system, written and read
    // back through the game's own writer and parser, so the reader contract is
    // exercised rather than a hand-built state.
    const arrived = initFlightState(layout);
    applyWitchpointArrival(
      arrived,
      layout,
      config,
      drawWitchpointExit(marketSeedForSystem("g0-s55")),
    );
    const store = new MemorySaveStore();
    const inputs = snapshotForSave(
      arrived,
      newProfile(),
      SYSTEM,
      STATION,
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(inputs.mode).toBe("inFlight");

    const written = await queueAutosave(store, 1, inputs, ALLOW);
    expect(written.committed).toBe(true);

    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const restored = restoreFromSave(parsed.save, layout, profileFromSave);
    expect(restored.state.mode).toBe("inFlight");
    const position = { ...restored.state.position };
    const orientation = { ...restored.state.orientation };

    const events = stepDocking(restored.state, layout, laveDockGeometry(), 0);

    expect(events).toEqual([]);
    expect(restored.state.position).toEqual(position);
    expect(restored.state.orientation).toEqual(orientation);
    expect(restored.state.dockArmed).toBe(true);
  });

  it("a reloaded in-flight arrival keeps the drawn pose and does not re-draw it", async () => {
    // The offset is drawn at the jump commit from the origin's market seed. The
    // session then persists the arrival market seed, which is the seed a re-roll
    // on reload would use.
    const originSeed = marketSeedForSystem("g0-s55");
    const arrived = initFlightState(layout);
    applyWitchpointArrival(
      arrived,
      layout,
      config,
      drawWitchpointExit(originSeed),
    );
    const persistedMarket = {
      ...MARKET,
      seed: arrivalMarketSeed(SYSTEM.id, originSeed),
    };
    const store = new MemorySaveStore();
    const inputs = snapshotForSave(
      arrived,
      newProfile(),
      SYSTEM,
      STATION,
      persistedMarket,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    expect(inputs.mode).toBe("inFlight");

    const written = await queueAutosave(store, 1, inputs, ALLOW);
    expect(written.committed).toBe(true);

    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const restored = restoreFromSave(parsed.save, layout, profileFromSave);
    // The restore installs the saved pose, within the SAVE-03 float tolerance.
    expect(restored.state.position.x).toBeCloseTo(arrived.position.x, 6);
    expect(restored.state.position.y).toBeCloseTo(arrived.position.y, 6);
    expect(restored.state.position.z).toBeCloseTo(arrived.position.z, 6);

    // A re-roll from the persisted seed gives a different pose, so the equality
    // above proves the restore installed the saved pose and did not draw again.
    const reroll = initFlightState(layout);
    applyWitchpointArrival(
      reroll,
      layout,
      config,
      drawWitchpointExit(persistedMarket.seed),
    );
    expect(reroll.position).not.toEqual(restored.state.position);
  });

  it("refuses an invalid snapshot and never calls store.write", async () => {
    const store = new MemorySaveStore();
    const staleMarket = { ...MARKET, systemId: "g9-s1" };
    const inputs = snapshotForSave(
      initFlightState(layout),
      newProfile(),
      SYSTEM,
      STATION,
      staleMarket,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );

    const result = await queueAutosave(store, 1, inputs, ALLOW);
    expect(result).toMatchObject({
      committed: false,
      revision: 1,
      reason: "invalid-save",
    });
    expect(store.writes).toHaveLength(0);
    expect(store.raw).toBeNull();
  });
});
