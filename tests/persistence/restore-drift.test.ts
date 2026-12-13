// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A Load never carries the player's drift (CBT-18, D-02, D-04 save half).
 *
 * Saves are unchanged by the drift: `snapshotForSave` writes no drift, and
 * `restoreFromSave` starts from `initFlightState`, whose drift is zero. Since
 * format 7 (Phase 26.1, D-02) only a docked state is saved, so a drifting
 * player in flight is not saved at all, and a docked state that still carries
 * a drift restores at rest, with no `drift=` line in the flight hash. The save and restore run through the
 * game's own writer and parser, as in `autosave.test.ts`.
 */

import { describe, expect, it } from "vitest";

import {
  profileFromSave,
  queueAutosave,
  restoreFromSave,
  snapshotForSave,
} from "../../src/persistence/autosave.js";
import type { SaveWorldCounters } from "../../src/persistence/autosave.js";
import { MemorySaveStore } from "../../src/persistence/memory-store.js";
import { parseSave } from "../../src/persistence/save.js";
import { generateMarket } from "../../src/sim/economy/market.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import { completeLaunch } from "../../src/sim/flight/launch.js";
import {
  initFlightState,
  serializeFlight,
} from "../../src/sim/flight/state.js";
import { stepFlight } from "../../src/sim/flight/step.js";
import { vec } from "../../src/sim/math.js";
import { newProfile } from "../../src/sim/player/profile.js";
import { DT } from "../../src/sim/time.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { laveFixture } from "../helpers/lave.js";
import { saveAllowLists } from "../helpers/save-builders.js";

const lave = laveFixture();
const { layout, config } = lave;
const COMMODITIES = commoditiesFixture();
const MARKET = generateMarket(lave.system, COMMODITIES, 0x12345678);

const ALLOW = saveAllowLists({
  equipment: new Set(["EQ_DOCK_COMP"]),
  systems: new Set(["g0-s7"]),
  stations: new Set(["coriolis-station"]),
  commodities: new Map([["food", "t"]]),
});

const NO_WORLD: SaveWorldCounters = { epoch: 0 };

describe("restoreFromSave and the drift", () => {
  it("refuses to save a player drifting in flight (format 7 holds a docked state only)", () => {
    const state = initFlightState(layout);
    stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    completeLaunch(state);
    state.drift = vec(68, -12, 5);
    for (let tick = 0; tick < 12; tick += 1) {
      stepFlight(state, layout, config, ZERO_INTENT, [], DT);
    }
    expect(state.mode).toBe("inFlight");
    expect(serializeFlight(state)).toContain("drift=");

    expect(() =>
      snapshotForSave(
        state,
        newProfile(),
        { id: "g0-s7" },
        { key: "coriolis-station" },
        MARKET,
        COMMODITIES,
        NO_WORLD,
        createPlayerCombatState(),
      ),
    ).toThrow(Error);
  });

  it("restores a docked save with zero drift", async () => {
    const state = initFlightState(layout);
    state.drift = vec(1, 2, 3);

    const store = new MemorySaveStore();
    const inputs = snapshotForSave(
      state,
      newProfile(),
      { id: "g0-s7" },
      { key: "coriolis-station" },
      MARKET,
      COMMODITIES,
      NO_WORLD,
      createPlayerCombatState(),
    );
    const written = await queueAutosave(store, 1, inputs, ALLOW);
    expect(written.committed).toBe(true);
    expect(JSON.stringify(inputs)).not.toContain("drift");
    const parsed = parseSave(store.raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const restored = restoreFromSave(parsed.save, layout, profileFromSave);
    expect(restored.state.mode).toBe("docked");
    expect(restored.state.drift).toEqual(vec(0, 0, 0));
  });
});
