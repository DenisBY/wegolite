// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player combat state: the pristine predicate, the dock and launch resets
 * (DOCK-10, F7), the repairing sanitiser (T-13-09) and the canonical text, and
 * that a docked session hashes like its reload (Phase 30).
 *
 * Reset values come from `PlayerEntity.m:6321-6325` (docked) and `:6439-6448`
 * (launch); shot timers are not reset because Oolite only advances them in
 * bookkeeping (`:2487-2491`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { combatFromSave } from "../../../src/persistence/autosave.js";
import { SHOT_TIMER_SATURATION_TICKS } from "../../../src/sim/combat/constants.js";
import type { Facing } from "../../../src/sim/combat/mounts.js";
import {
  MAX_HELD_PODS,
  createPlayerCombatState,
  dockReset,
  isHeldPod,
  isPristineCombat,
  launchReset,
  sanitizeCombat,
  serializeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { DOCK_COMPUTER_KEY } from "../../../src/sim/dock/computer.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import { MAX_BOUNTY, MAX_KILL_TALLY } from "../../../src/sim/world/limits.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { laveFixture } from "../../helpers/lave.js";

const FACING_LIST: readonly Facing[] = ["fore", "aft", "port", "starboard"];

/** A state with every field away from its pristine value. */
function dirtyState(): PlayerCombatState {
  return {
    view: "starboard",
    fwdShield: 40,
    aftShield: 50,
    energy: 100,
    cabinTemp: 150,
    laserTemp: { fore: 11, aft: 22, port: 33, starboard: 44 },
    shotTicks: { fore: 1, aft: 2, port: 3, starboard: 4 },
    lastShotTicks: 1,
    identEngaged: true,
    identTarget: 77,
    standing: { legalStatus: 0, kills: 0 },
    fleeing: 3,
    cargoDumpedSinceShot: false,
    cargoDumpTicks: SHOT_TIMER_SATURATION_TICKS,
    hold: [],
    fuelAccumulator: 0,
    airResistanceFactor: 0,
  };
}

/** Every single-field edit of a pristine state, named. */
function singleFieldEdits(): readonly (readonly [
  string,
  (state: PlayerCombatState) => void,
])[] {
  const edits: [string, (state: PlayerCombatState) => void][] = [
    ["view", (s) => void (s.view = "aft")],
    ["fwdShield", (s) => void (s.fwdShield = 127)],
    ["aftShield", (s) => void (s.aftShield = 127)],
    ["energy", (s) => void (s.energy = 255)],
    ["cabinTemp", (s) => void (s.cabinTemp = 61)],
    ["identEngaged", (s) => void (s.identEngaged = true)],
    ["identTarget", (s) => void (s.identTarget = 9)],
    ["standing.legalStatus", (s) => void (s.standing.legalStatus = 64)],
    ["standing.kills", (s) => void (s.standing.kills = 3)],
    ["fleeing", (s) => void (s.fleeing = 1)],
    ["lastShotTicks", (s) => void (s.lastShotTicks = 5)],
    ["cargoDumpedSinceShot", (s) => void (s.cargoDumpedSinceShot = true)],
    ["cargoDumpTicks", (s) => void (s.cargoDumpTicks = 5)],
    ["markedForFines", (s) => void (s.markedForFines = true)],
    ["hold", (s) => void s.hold.push({ commodity: "food", amount: 1 })],
    ["fuelAccumulator", (s) => void (s.fuelAccumulator = 0.25)],
    ["airResistanceFactor", (s) => void (s.airResistanceFactor = 0.5)],
  ];
  for (const facing of FACING_LIST) {
    edits.push([`laserTemp.${facing}`, (s) => void (s.laserTemp[facing] = 1)]);
    edits.push([`shotTicks.${facing}`, (s) => void (s.shotTicks[facing] = 5)]);
  }
  return edits;
}

describe("createPlayerCombatState and isPristineCombat", () => {
  it("creates the documented start state", () => {
    expect(createPlayerCombatState()).toEqual({
      view: "fore",
      fwdShield: 128,
      aftShield: 128,
      energy: 256,
      cabinTemp: 60,
      laserTemp: { fore: 0, aft: 0, port: 0, starboard: 0 },
      shotTicks: {
        fore: SHOT_TIMER_SATURATION_TICKS,
        aft: SHOT_TIMER_SATURATION_TICKS,
        port: SHOT_TIMER_SATURATION_TICKS,
        starboard: SHOT_TIMER_SATURATION_TICKS,
      },
      lastShotTicks: SHOT_TIMER_SATURATION_TICKS,
      identEngaged: false,
      identTarget: 0,
      standing: { legalStatus: 0, kills: 0 },
      fleeing: 0,
      cargoDumpedSinceShot: false,
      cargoDumpTicks: SHOT_TIMER_SATURATION_TICKS,
      hold: [],
      fuelAccumulator: 0,
      airResistanceFactor: 0,
    });
  });

  it("returns a fresh object every time", () => {
    const first = createPlayerCombatState();
    const second = createPlayerCombatState();
    expect(first).not.toBe(second);
    expect(first.standing).not.toBe(second.standing);
    expect(first.hold).not.toBe(second.hold);
    expect(first.laserTemp).not.toBe(second.laserTemp);
    expect(first.shotTicks).not.toBe(second.shotTicks);
  });

  it("is pristine when freshly created", () => {
    expect(isPristineCombat(createPlayerCombatState())).toBe(true);
  });

  for (const [name, edit] of singleFieldEdits()) {
    it(`is not pristine after changing ${name}`, () => {
      const state = createPlayerCombatState();
      edit(state);
      expect(isPristineCombat(state)).toBe(false);
    });
  }
});

describe("dockReset (DOCK-10)", () => {
  it("restores shields, energy, laser temperatures, cabin, view and ident", () => {
    const state = dirtyState();
    dockReset(state);
    expect(state.fwdShield).toBe(128);
    expect(state.aftShield).toBe(128);
    expect(state.energy).toBe(256);
    expect(state.laserTemp).toEqual({ fore: 0, aft: 0, port: 0, starboard: 0 });
    expect(state.cabinTemp).toBe(60);
    expect(state.view).toBe("fore");
    expect(state.identEngaged).toBe(false);
    expect(state.identTarget).toBe(0);
  });

  it("sets the fleeing status to NONE, as the docked alert does (PlayerEntity.m:3082)", () => {
    const state = createPlayerCombatState();
    state.fleeing = 3;
    dockReset(state);
    expect(state.fleeing).toBe(0);
  });

  it("leaves the shot timers unchanged (F7)", () => {
    const state = dirtyState();
    dockReset(state);
    expect(state.shotTicks).toEqual({ fore: 1, aft: 2, port: 3, starboard: 4 });
  });

  it("brings a dirty state with saturated timers back to pristine", () => {
    const state = dirtyState();
    state.shotTicks = createPlayerCombatState().shotTicks;
    state.lastShotTicks = SHOT_TIMER_SATURATION_TICKS;
    dockReset(state);
    expect(isPristineCombat(state)).toBe(true);
  });
});

describe("the partial fuel unit and the air factor at docking (Phase 30)", () => {
  it("should make a docked session hash like its reload, on the docking tick and after it", () => {
    // Arrange: in flight by the station, with both values carried.
    const { layout, config } = laveFixture();
    const player = initFlightState(layout);
    const combat = createPlayerCombatState();
    const step = (commands: Parameters<typeof stepSim>[5]): void => {
      stepSim(
        player,
        undefined,
        layout,
        config,
        ZERO_INTENT,
        commands,
        DT,
        { equipment: new Set([DOCK_COMPUTER_KEY]) },
        combat,
      );
    };
    step([{ kind: "launch" }]);
    step([{ kind: "skipLaunch" }]);
    for (let tick = 0; tick < 600; tick += 1) step([]);
    expect(player.mode).toBe("inFlight");
    combat.standing = { legalStatus: 7, kills: 12 };
    combat.hold = [{ commodity: "food", amount: 1 }];
    combat.fuelAccumulator = 0.25;
    combat.airResistanceFactor = 0.5;

    // Act
    step([{ kind: "dockingComputer" }]);

    // Assert: the state a Load rebuilds, with the same pods in the hold.
    expect(player.mode).toBe("docked");
    const reloaded = combatFromSave({ legalStatus: 7, kills: 12 });
    reloaded.hold = [{ commodity: "food", amount: 1 }];
    for (let tick = 0; tick < 30; tick += 1) {
      expect(hashWorld(player, undefined, combat)).toBe(
        hashWorld(player, undefined, reloaded),
      );
      step([]);
    }
  });
});

describe("the standing survives a dock and a launch (FOUND-20)", () => {
  it("leaves legalStatus and kills equal through dockReset and launchReset", () => {
    const state = dirtyState();
    state.standing = { legalStatus: 64, kills: 12 };
    dockReset(state);
    expect(state.standing).toEqual({ legalStatus: 64, kills: 12 });
    state.view = "aft";
    launchReset(state);
    expect(state.standing).toEqual({ legalStatus: 64, kills: 12 });
  });

  it("a state whose only difference is the standing is not pristine after dockReset", () => {
    const state = createPlayerCombatState();
    state.standing.legalStatus = 64;
    dockReset(state);
    expect(isPristineCombat(state)).toBe(false);
  });
});

describe("the held pods survive a dock and a launch (D-02; plan 24-04 adds the load and the merge)", () => {
  it("leaves the hold and its order unchanged through dockReset and launchReset", () => {
    const state = dirtyState();
    state.hold = [
      { commodity: "gold", amount: 7 },
      { commodity: "food", amount: 1 },
    ];
    dockReset(state);
    launchReset(state);
    expect(state.hold).toEqual([
      { commodity: "gold", amount: 7 },
      { commodity: "food", amount: 1 },
    ]);
  });
});

describe("the fines mark survives a dock and a launch (K3, PlayerEntity.m:6980)", () => {
  it("stays set through dockReset and launchReset, which clears the dump latch beside it", () => {
    const state = dirtyState();
    state.markedForFines = true;
    state.cargoDumpedSinceShot = true;
    dockReset(state);
    launchReset(state);
    expect(state.markedForFines).toBe(true);
    expect(state.cargoDumpedSinceShot).toBe(false);
  });
});

describe("launchReset", () => {
  it("sets the view to fore, the four temperatures to 0 and both shields full", () => {
    const state = dirtyState();
    launchReset(state);
    expect(state.view).toBe("fore");
    expect(state.laserTemp).toEqual({ fore: 0, aft: 0, port: 0, starboard: 0 });
    expect(state.fwdShield).toBe(128);
    expect(state.aftShield).toBe(128);
  });

  it("clears the dump latch, as loading the pods does (PlayerEntity.m:418)", () => {
    const state = createPlayerCombatState();
    state.cargoDumpedSinceShot = true;
    launchReset(state);
    expect(state.cargoDumpedSinceShot).toBe(false);
  });

  it("saturates the time since the last dump, so the next one is not spaced", () => {
    const state = createPlayerCombatState();
    state.cargoDumpTicks = 3;
    launchReset(state);
    expect(state.cargoDumpTicks).toBe(SHOT_TIMER_SATURATION_TICKS);
  });

  it("does not touch energy, cabin, timers or ident", () => {
    const state = dirtyState();
    launchReset(state);
    expect(state.energy).toBe(100);
    expect(state.cabinTemp).toBe(150);
    expect(state.shotTicks).toEqual({ fore: 1, aft: 2, port: 3, starboard: 4 });
    expect(state.identEngaged).toBe(true);
    expect(state.identTarget).toBe(77);
  });
});

describe("sanitizeCombat", () => {
  it("changes nothing on a valid state and reports 0 repairs", () => {
    for (const state of [createPlayerCombatState(), dirtyState()]) {
      const before = serializeCombat(state);
      expect(sanitizeCombat(state)).toBe(0);
      expect(serializeCombat(state)).toBe(before);
    }
  });

  it("repairs non-finite shields, energy and cabin to their pristine values", () => {
    const state = createPlayerCombatState();
    state.fwdShield = Number.NaN;
    state.aftShield = Number.POSITIVE_INFINITY;
    state.energy = Number.NEGATIVE_INFINITY;
    state.cabinTemp = Number.NaN;
    expect(sanitizeCombat(state)).toBe(4);
    expect(state.fwdShield).toBe(128);
    expect(state.aftShield).toBe(128);
    expect(state.energy).toBe(256);
    expect(state.cabinTemp).toBe(60);
  });

  it("clamps finite out-of-range shields, energy, cabin and temperatures", () => {
    const state = createPlayerCombatState();
    state.fwdShield = -5;
    state.aftShield = 500;
    state.energy = 999;
    state.cabinTemp = -10;
    state.laserTemp = { fore: -1, aft: 9999, port: 3, starboard: 256 };
    expect(sanitizeCombat(state)).toBe(6);
    expect(state.fwdShield).toBe(0);
    expect(state.aftShield).toBe(128);
    expect(state.energy).toBe(256);
    expect(state.cabinTemp).toBe(0);
    expect(state.laserTemp).toEqual({
      fore: 0,
      aft: 256,
      port: 3,
      starboard: 256,
    });
  });

  it("keeps a cabin above 256 degrees, up to the bound of a ship's temperature", () => {
    const state = createPlayerCombatState();
    state.cabinTemp = 300;
    expect(sanitizeCombat(state)).toBe(0);
    expect(state.cabinTemp).toBe(300);

    state.cabinTemp = 1e9;
    expect(sanitizeCombat(state)).toBe(1);
    expect(state.cabinTemp).toBe(1e6);
  });

  it("repairs a non-finite laser temperature to 0", () => {
    const state = createPlayerCombatState();
    state.laserTemp.port = Number.NaN;
    state.laserTemp.starboard = Number.POSITIVE_INFINITY;
    expect(sanitizeCombat(state)).toBe(2);
    expect(state.laserTemp.port).toBe(0);
    expect(state.laserTemp.starboard).toBe(0);
  });

  it("repairs non-integer, negative, non-finite and over-range timers to saturation", () => {
    const state = createPlayerCombatState();
    state.shotTicks = {
      fore: 1.5,
      aft: -1,
      port: Number.NaN,
      starboard: SHOT_TIMER_SATURATION_TICKS + 1,
    };
    expect(sanitizeCombat(state)).toBe(4);
    for (const facing of FACING_LIST) {
      expect(state.shotTicks[facing]).toBe(SHOT_TIMER_SATURATION_TICKS);
    }
  });

  it("repairs a malformed time since the last shot to saturation, one repair each", () => {
    for (const bad of [1.5, -1, Number.NaN, SHOT_TIMER_SATURATION_TICKS + 1]) {
      const state = createPlayerCombatState();
      state.lastShotTicks = bad;
      expect(sanitizeCombat(state)).toBe(1);
      expect(state.lastShotTicks).toBe(SHOT_TIMER_SATURATION_TICKS);
    }
  });

  it("keeps a valid integer timer", () => {
    const state = createPlayerCombatState();
    state.shotTicks.fore = 0;
    state.shotTicks.aft = SHOT_TIMER_SATURATION_TICKS - 1;
    expect(sanitizeCombat(state)).toBe(0);
    expect(state.shotTicks.fore).toBe(0);
    expect(state.shotTicks.aft).toBe(SHOT_TIMER_SATURATION_TICKS - 1);
  });

  it("repairs an unknown view to fore", () => {
    const state = createPlayerCombatState();
    (state as { view: unknown }).view = "up";
    expect(sanitizeCombat(state)).toBe(1);
    expect(state.view).toBe("fore");
  });

  it("repairs a non-boolean ident flag and a non-uint32 target", () => {
    for (const target of [
      -1,
      1.5,
      2 ** 32,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      const state = createPlayerCombatState();
      state.identTarget = target;
      expect(sanitizeCombat(state)).toBe(1);
      expect(state.identTarget).toBe(0);
    }
    const flagged = createPlayerCombatState();
    (flagged as { identEngaged: unknown }).identEngaged = "yes";
    expect(sanitizeCombat(flagged)).toBe(1);
    expect(flagged.identEngaged).toBe(false);
  });

  it("keeps the largest valid target id", () => {
    const state = createPlayerCombatState();
    state.identTarget = 0xffffffff;
    expect(sanitizeCombat(state)).toBe(0);
    expect(state.identTarget).toBe(0xffffffff);
  });

  it("is idempotent", () => {
    const state = createPlayerCombatState();
    state.fwdShield = Number.NaN;
    state.laserTemp.fore = 7000;
    state.shotTicks.aft = 0.5;
    (state as { view: unknown }).view = 3;
    state.identTarget = -4;
    expect(sanitizeCombat(state)).toBe(5);
    const once = serializeCombat(state);
    expect(sanitizeCombat(state)).toBe(0);
    expect(serializeCombat(state)).toBe(once);
  });

  it("makes a poisoned state serialisable", () => {
    const state = createPlayerCombatState();
    state.energy = Number.NaN;
    state.laserTemp.aft = Number.POSITIVE_INFINITY;
    expect(() => serializeCombat(state)).toThrow(/non-finite/);
    sanitizeCombat(state);
    expect(() => serializeCombat(state)).not.toThrow();
  });
});

describe("sanitizeCombat on the fleeing status (plan 23.1-06, T-23.1-11)", () => {
  it("keeps each of the five statuses with 0 repairs", () => {
    for (const status of [-1, 0, 1, 2, 3] as const) {
      const state = createPlayerCombatState();
      state.fleeing = status;
      expect(sanitizeCombat(state)).toBe(0);
      expect(state.fleeing).toBe(status);
    }
  });

  it("repairs a non-integer, an out-of-range, a non-finite and a non-number status to NONE, one repair each", () => {
    for (const bad of [1.5, 4, -2, Number.NaN, Number.POSITIVE_INFINITY, "3"]) {
      const state = createPlayerCombatState();
      (state as { fleeing: unknown }).fleeing = bad;
      expect(sanitizeCombat(state), String(bad)).toBe(1);
      expect(state.fleeing).toBe(0);
      expect(sanitizeCombat(state)).toBe(0);
    }
  });

  it("property: any value in the fleeing slot is repaired to a status and stays serialisable", () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const state = createPlayerCombatState();
        (state as { fleeing: unknown }).fleeing = value;
        sanitizeCombat(state);
        expect([-1, 0, 1, 2, 3]).toContain(state.fleeing);
        expect(() => serializeCombat(state)).not.toThrow();
        expect(sanitizeCombat(state)).toBe(0);
      }),
    );
  });
});

describe("sanitizeCombat on the dump latch (T-24-30)", () => {
  it("keeps both booleans with 0 repairs", () => {
    for (const latch of [true, false]) {
      const state = createPlayerCombatState();
      state.cargoDumpedSinceShot = latch;
      expect(sanitizeCombat(state)).toBe(0);
      expect(state.cargoDumpedSinceShot).toBe(latch);
    }
  });

  it("repairs a value that is not a boolean to false, one repair each", () => {
    for (const bad of [1, "true", null, undefined]) {
      const state = createPlayerCombatState();
      (state as { cargoDumpedSinceShot: unknown }).cargoDumpedSinceShot = bad;
      expect(sanitizeCombat(state), String(bad)).toBe(1);
      expect(state.cargoDumpedSinceShot).toBe(false);
      expect(sanitizeCombat(state)).toBe(0);
    }
  });
});

describe("sanitizeCombat on the fines mark (T-25-08)", () => {
  it("keeps a set mark and an absent one with 0 repairs", () => {
    const marked = createPlayerCombatState();
    marked.markedForFines = true;
    expect(sanitizeCombat(marked)).toBe(0);
    expect(marked.markedForFines).toBe(true);

    const unmarked = createPlayerCombatState();
    expect(sanitizeCombat(unmarked)).toBe(0);
    expect(unmarked).not.toHaveProperty("markedForFines");
  });

  it("removes any other value, one repair each", () => {
    for (const bad of [1, "true", null, {}, false]) {
      const state = createPlayerCombatState();
      (state as { markedForFines: unknown }).markedForFines = bad;
      expect(sanitizeCombat(state), JSON.stringify(bad)).toBe(1);
      expect(state).not.toHaveProperty("markedForFines");
      expect(isPristineCombat(state)).toBe(true);
      expect(sanitizeCombat(state)).toBe(0);
    }
  });
});

describe("sanitizeCombat on the standing (FOUND-20)", () => {
  it("keeps the bounds and reports 0 repairs", () => {
    const state = createPlayerCombatState();
    state.standing = { legalStatus: MAX_BOUNTY, kills: MAX_KILL_TALLY };
    expect(sanitizeCombat(state)).toBe(0);
    expect(state.standing).toEqual({
      legalStatus: MAX_BOUNTY,
      kills: MAX_KILL_TALLY,
    });
  });

  it("repairs a negative, a non-integer and an over-range leaf to 0 and counts each", () => {
    const state = createPlayerCombatState();
    state.standing = { legalStatus: -1, kills: 2.5 };
    expect(sanitizeCombat(state)).toBe(2);
    expect(state.standing).toEqual({ legalStatus: 0, kills: 0 });
    state.standing = { legalStatus: MAX_BOUNTY + 1, kills: MAX_KILL_TALLY + 1 };
    expect(sanitizeCombat(state)).toBe(2);
    expect(state.standing).toEqual({ legalStatus: 0, kills: 0 });
  });

  it("repairs one leaf without touching its neighbour", () => {
    const state = createPlayerCombatState();
    state.standing = { legalStatus: Number.NaN, kills: 9 };
    expect(sanitizeCombat(state)).toBe(1);
    expect(state.standing).toEqual({ legalStatus: 0, kills: 9 });
  });

  it("replaces a standing that is not an object and counts one repair", () => {
    for (const bad of [undefined, null, 5, "x"]) {
      const state = createPlayerCombatState();
      (state as { standing: unknown }).standing = bad;
      expect(sanitizeCombat(state)).toBe(1);
      expect(state.standing).toEqual({ legalStatus: 0, kills: 0 });
    }
  });

  it("turns -0 into 0 without a repair", () => {
    const state = createPlayerCombatState();
    state.standing = { legalStatus: -0, kills: -0 };
    expect(sanitizeCombat(state)).toBe(0);
    expect(Object.is(state.standing.legalStatus, 0)).toBe(true);
    expect(Object.is(state.standing.kills, 0)).toBe(true);
  });

  /** Any value a corrupted leaf could hold. */
  const malformedLeaf = fc.oneof(
    fc.integer(),
    fc.double({ noNaN: false }),
    fc.constantFrom(
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -0,
      MAX_BOUNTY,
      MAX_BOUNTY + 1,
      MAX_KILL_TALLY,
      MAX_KILL_TALLY + 1,
      Number.MAX_SAFE_INTEGER,
    ),
    fc.string(),
    fc.boolean(),
    fc.constant(null),
    fc.constant(undefined),
    fc.array(fc.integer()),
    fc.record({ a: fc.integer() }),
  );
  const malformedStanding = fc.oneof(
    fc.record({ legalStatus: malformedLeaf, kills: malformedLeaf }),
    malformedLeaf,
  );

  it("property: arbitrary malformed standing never throws, is repaired, valid and idempotent", () => {
    fc.assert(
      fc.property(malformedStanding, (standing) => {
        const state = createPlayerCombatState();
        (state as { standing: unknown }).standing = standing;
        expect(() => sanitizeCombat(state)).not.toThrow();
        const { legalStatus, kills } = state.standing;
        expect(Number.isSafeInteger(legalStatus)).toBe(true);
        expect(legalStatus).toBeGreaterThanOrEqual(0);
        expect(legalStatus).toBeLessThanOrEqual(MAX_BOUNTY);
        expect(Number.isSafeInteger(kills)).toBe(true);
        expect(kills).toBeGreaterThanOrEqual(0);
        expect(kills).toBeLessThanOrEqual(MAX_KILL_TALLY);
        expect(() => isPristineCombat(state)).not.toThrow();
        expect(() => serializeCombat(state)).not.toThrow();
        const text = serializeCombat(state);
        expect(sanitizeCombat(state)).toBe(0);
        expect(serializeCombat(state)).toBe(text);
      }),
      { numRuns: 300 },
    );
  });
});

describe("serializeCombat", () => {
  it("is one combat= line in a fixed field order", () => {
    const text = serializeCombat(createPlayerCombatState());
    expect(text.startsWith("combat=")).toBe(true);
    expect(text).not.toContain("\n");
    expect(text).toBe(
      "combat=view:fore|shield:128.000000,128.000000|energy:256.000000|cabin:60.000000|" +
        "temp:0.000000,0.000000,0.000000,0.000000|" +
        "shot:12000,12000,12000,12000|ident:false:0",
    );
  });

  it("serialises a dirty state field by field", () => {
    expect(serializeCombat(dirtyState())).toBe(
      "combat=view:starboard|shield:40.000000,50.000000|energy:100.000000|cabin:150.000000|" +
        "temp:11.000000,22.000000,33.000000,44.000000|shot:1,2,3,4|ident:true:77|flee:3",
    );
  });

  it("prints a NONE fleeing status as nothing, so the line is the one pinned at aa9922bc", () => {
    // The dirty state's text at aa9922bc, before the fleeing status existed.
    const state = dirtyState();
    state.fleeing = 0;
    expect(serializeCombat(state)).toBe(
      "combat=view:starboard|shield:40.000000,50.000000|energy:100.000000|cabin:150.000000|" +
        "temp:11.000000,22.000000,33.000000,44.000000|shot:1,2,3,4|ident:true:77",
    );
  });

  it("prints the fleeing status as a |flee: last part only while it is not NONE", () => {
    const pristineText = serializeCombat(createPlayerCombatState());
    expect(pristineText).not.toContain("flee:");
    const state = createPlayerCombatState();
    state.fleeing = -1;
    expect(serializeCombat(state)).toBe(`${pristineText}|flee:-1`);
    state.fleeing = 1;
    expect(serializeCombat(state)).toBe(`${pristineText}|flee:1`);
    state.standing.kills = 2;
    expect(serializeCombat(state)).toBe(`${pristineText}|std:0,2|flee:1`);
    state.standing.kills = 0;
    state.fleeing = 0;
    expect(serializeCombat(state)).toBe(pristineText);
  });

  it("prints the time since the last shot as a |last: last part only while it differs from the smallest facing timer", () => {
    // In flight both clocks advance together, so the shot: part already
    // carries it and the line is unchanged; after a dock it runs ahead.
    const state = dirtyState();
    const flying = serializeCombat(state);
    expect(flying).not.toContain("last:");
    state.lastShotTicks = 1201;
    expect(serializeCombat(state)).toBe(`${flying}|last:1201`);
  });

  it("prints the standing as a |std: suffix only while it is not pristine", () => {
    const pristineText = serializeCombat(createPlayerCombatState());
    expect(pristineText).not.toContain("std:");
    const state = createPlayerCombatState();
    state.standing.legalStatus = 64;
    const text = serializeCombat(state);
    expect(text).toBe(`${pristineText}|std:64,0`);
    state.standing.kills = 7;
    expect(serializeCombat(state)).toBe(`${pristineText}|std:64,7`);
    state.standing = { legalStatus: 0, kills: 7 };
    expect(serializeCombat(state)).toBe(`${pristineText}|std:0,7`);
    // Strip-and-rehash: deleting the suffix reproduces the pristine text.
    state.standing = { legalStatus: 0, kills: 0 };
    expect(serializeCombat(state)).toBe(pristineText);
  });

  it("is deterministic for equal states", () => {
    expect(serializeCombat(dirtyState())).toBe(serializeCombat(dirtyState()));
  });

  it("differs for each field, including view, identEngaged and identTarget", () => {
    const base = serializeCombat(createPlayerCombatState());
    const seen = new Set<string>([base]);
    for (const [name, edit] of singleFieldEdits()) {
      const state = createPlayerCombatState();
      edit(state);
      const text = serializeCombat(state);
      expect(text, name).not.toBe(base);
      seen.add(text);
    }
    // Every edit produced its own text, none collided with another.
    expect(seen.size).toBe(singleFieldEdits().length + 1);
  });

  it("rounds to six digits so float noise below that does not change the text", () => {
    const first = createPlayerCombatState();
    const second = createPlayerCombatState();
    first.energy = 100;
    second.energy = 100 + 1e-9;
    expect(serializeCombat(first)).toBe(serializeCombat(second));
  });
});

describe("sanitizeCombat on the held pods (D-02, T-24-04)", () => {
  it("keeps a valid hold, a 1,000,000 g pod included, with 0 repairs and the order unchanged", () => {
    const state = createPlayerCombatState();
    state.hold = [
      { commodity: "gem_stones", amount: 1_000_000 },
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
    ];
    expect(sanitizeCombat(state)).toBe(0);
    expect(state.hold).toEqual([
      { commodity: "gem_stones", amount: 1_000_000 },
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
    ]);
  });

  it.each<readonly [string, unknown]>([
    ["an amount of 0", { commodity: "food", amount: 0 }],
    [
      "an amount above 1,000,000",
      { commodity: "gem_stones", amount: 1_000_001 },
    ],
    ["a fractional amount", { commodity: "gold", amount: 1.5 }],
    ["a non-finite amount", { commodity: "gold", amount: Number.NaN }],
    ["an upper-case key", { commodity: "Food", amount: 1 }],
    ["an empty key", { commodity: "", amount: 1 }],
    ["the prototype key", { commodity: "__proto__", amount: 1 }],
    ["a key over 64 characters", { commodity: "a".repeat(65), amount: 1 }],
    ["a non-string key", { commodity: 7, amount: 1 }],
    ["a missing amount", { commodity: "food" }],
    ["null", null],
    ["a string", "food"],
  ])("drops a pod with %s and keeps its neighbours in order", (_name, bad) => {
    const state = createPlayerCombatState();
    const hold: unknown[] = [
      { commodity: "food", amount: 1 },
      bad,
      { commodity: "gold", amount: 3 },
    ];
    // A hostile value a corrupt input could carry: the sanitizer's own domain.
    state.hold = hold as HoldPod[];
    expect(sanitizeCombat(state)).toBe(1);
    expect(state.hold).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 3 },
    ]);
  });

  it("keeps the first MAX_HELD_PODS pods of a longer hold and counts one repair", () => {
    expect(MAX_HELD_PODS).toBe(35);
    const state = createPlayerCombatState();
    state.hold = Array.from({ length: MAX_HELD_PODS + 2 }, (_, index) => ({
      commodity: "gold",
      amount: index + 1,
    }));
    expect(sanitizeCombat(state)).toBe(1);
    expect(state.hold).toHaveLength(MAX_HELD_PODS);
    expect(state.hold[0]).toEqual({ commodity: "gold", amount: 1 });
    expect(state.hold[MAX_HELD_PODS - 1]).toEqual({
      commodity: "gold",
      amount: MAX_HELD_PODS,
    });
  });

  it("replaces a hold that is not an array with an empty one and counts one repair", () => {
    const state = createPlayerCombatState();
    const notAList: unknown = { commodity: "food", amount: 1 };
    state.hold = notAList as HoldPod[];
    expect(sanitizeCombat(state)).toBe(1);
    expect(state.hold).toEqual([]);
  });

  it("property: any hold is repaired to valid pods, stays serialisable and is idempotent", () => {
    fc.assert(
      fc.property(fc.array(fc.anything()), (values) => {
        const state = createPlayerCombatState();
        state.hold = values as HoldPod[];
        sanitizeCombat(state);
        expect(state.hold.length).toBeLessThanOrEqual(MAX_HELD_PODS);
        for (const pod of state.hold) {
          expect(pod.commodity).toMatch(/^[a-z0-9_]{1,64}$/);
          expect(Number.isInteger(pod.amount)).toBe(true);
          expect(pod.amount).toBeGreaterThanOrEqual(1);
          expect(pod.amount).toBeLessThanOrEqual(1_000_000);
        }
        expect(() => serializeCombat(state)).not.toThrow();
        expect(sanitizeCombat(state)).toBe(0);
      }),
    );
  });
});

describe("the held pods' crew (FOUND-21)", () => {
  const CREW: CrewRecord = {
    seed: [12, 200, 7, 0, 255, 99],
    originSystem: 7,
    legalStatus: 64,
    insuranceCredits: 250,
  };

  it("should accept a pod with a valid crew or none, and reject one with an invalid crew", () => {
    expect(isHeldPod({ commodity: "slaves", amount: 1, crew: CREW })).toBe(
      true,
    );
    expect(isHeldPod({ commodity: "slaves", amount: 1 })).toBe(true);
    expect(
      isHeldPod({
        commodity: "slaves",
        amount: 1,
        crew: { ...CREW, legalStatus: 65536 },
      }),
    ).toBe(false);
  });

  it("should reject a pod whose crew holds an insurance no character holds", () => {
    expect(
      isHeldPod({
        commodity: "slaves",
        amount: 1,
        crew: { ...CREW, insuranceCredits: 1000 },
      }),
    ).toBe(false);
  });

  it("should strip an invalid crew from a held pod, keep the pod and count one repair", () => {
    // Arrange
    const state = createPlayerCombatState();
    const hold: unknown[] = [
      { commodity: "slaves", amount: 1, crew: { ...CREW, seed: [1, 2, 3] } },
      { commodity: "slaves", amount: 1, crew: CREW },
    ];
    state.hold = hold as HoldPod[];

    // Act
    const repairs = sanitizeCombat(state);

    // Assert
    expect(repairs).toBe(1);
    expect(state.hold).toEqual([
      { commodity: "slaves", amount: 1 },
      { commodity: "slaves", amount: 1, crew: CREW },
    ]);
    expect(sanitizeCombat(state)).toBe(0);
  });

  it("should print +<crew> after a crewed pod's amount in the hold part only", () => {
    // Arrange
    const state = createPlayerCombatState();
    const pristineText = serializeCombat(state);
    state.hold = [
      { commodity: "slaves", amount: 1, crew: CREW },
      { commodity: "food", amount: 2 },
    ];

    // Act
    const text = serializeCombat(state);

    // Assert
    expect(text).toBe(
      `${pristineText}|hold:slaves,1+12.200.7.0.255.99.7.64.250;food,2`,
    );
  });
});

describe("sanitizeCombat on the time since the last dump (D-03)", () => {
  it("keeps both bounds with 0 repairs", () => {
    for (const ticks of [0, SHOT_TIMER_SATURATION_TICKS]) {
      const state = createPlayerCombatState();
      state.cargoDumpTicks = ticks;
      expect(sanitizeCombat(state)).toBe(0);
      expect(state.cargoDumpTicks).toBe(ticks);
    }
  });

  it("property: any value is repaired to a tick count and stays serialisable", () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const state = createPlayerCombatState();
        (state as { cargoDumpTicks: unknown }).cargoDumpTicks = value;
        sanitizeCombat(state);
        expect(Number.isInteger(state.cargoDumpTicks)).toBe(true);
        expect(state.cargoDumpTicks).toBeGreaterThanOrEqual(0);
        expect(state.cargoDumpTicks).toBeLessThanOrEqual(
          SHOT_TIMER_SATURATION_TICKS,
        );
        expect(() => serializeCombat(state)).not.toThrow();
        expect(sanitizeCombat(state)).toBe(0);
      }),
    );
  });
});

describe("serializeCombat on the time since the last dump (D-03)", () => {
  it("prints it as a |dump: part between the latch and the hold, only while it is not saturated", () => {
    const pristineText = serializeCombat(createPlayerCombatState());
    expect(pristineText).not.toContain("dump:");
    const state = createPlayerCombatState();
    state.cargoDumpTicks = 0;
    expect(serializeCombat(state)).toBe(`${pristineText}|dump:0`);
    state.cargoDumpedSinceShot = true;
    state.hold = [{ commodity: "food", amount: 1 }];
    expect(serializeCombat(state)).toBe(
      `${pristineText}|dsl:true|dump:0|hold:food,1`,
    );
  });
});

describe("serializeCombat on the dump latch (D-03)", () => {
  it("prints it as a |dsl: part before the hold, only while it is set", () => {
    const pristineText = serializeCombat(createPlayerCombatState());
    expect(pristineText).not.toContain("dsl:");
    const state = createPlayerCombatState();
    state.cargoDumpedSinceShot = true;
    expect(serializeCombat(state)).toBe(`${pristineText}|dsl:true`);
    state.hold = [{ commodity: "food", amount: 1 }];
    expect(serializeCombat(state)).toBe(`${pristineText}|dsl:true|hold:food,1`);
  });
});

describe("serializeCombat on the fines mark (T-25-07)", () => {
  it("prints it as a |fine: part before the hold, only while it is set", () => {
    const pristineText = serializeCombat(createPlayerCombatState());
    expect(pristineText).toBe(
      "combat=view:fore|shield:128.000000,128.000000|energy:256.000000|cabin:60.000000|" +
        "temp:0.000000,0.000000,0.000000,0.000000|shot:12000,12000,12000,12000|ident:false:0",
    );
    const state = createPlayerCombatState();
    state.markedForFines = true;
    expect(serializeCombat(state)).toBe(`${pristineText}|fine:true`);
    state.cargoDumpedSinceShot = true;
    state.hold = [{ commodity: "food", amount: 1 }];
    expect(serializeCombat(state)).toBe(
      `${pristineText}|dsl:true|fine:true|hold:food,1`,
    );
  });
});

describe("serializeCombat on the held pods (D-02)", () => {
  it("prints an empty hold as nothing, so every existing combat line is unchanged", () => {
    // The dirty state's line before the hold existed (see the field-by-field case).
    expect(serializeCombat(dirtyState())).toBe(
      "combat=view:starboard|shield:40.000000,50.000000|energy:100.000000|cabin:150.000000|" +
        "temp:11.000000,22.000000,33.000000,44.000000|shot:1,2,3,4|ident:true:77|flee:3",
    );
    expect(serializeCombat(createPlayerCombatState())).not.toContain("hold:");
  });

  it("prints the pods as a |hold: last part in list order", () => {
    const pristineText = serializeCombat(createPlayerCombatState());
    const state = createPlayerCombatState();
    state.hold = [
      { commodity: "gold", amount: 7 },
      { commodity: "food", amount: 1 },
    ];
    expect(serializeCombat(state)).toBe(`${pristineText}|hold:gold,7;food,1`);
    state.lastShotTicks = 5;
    expect(serializeCombat(state)).toBe(
      `${pristineText}|last:5|hold:gold,7;food,1`,
    );
  });

  it("is order-sensitive: the same pods in another order give another line", () => {
    const first = createPlayerCombatState();
    first.hold = [
      { commodity: "gold", amount: 7 },
      { commodity: "food", amount: 1 },
    ];
    const second = createPlayerCombatState();
    second.hold = [
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 7 },
    ];
    expect(serializeCombat(first)).not.toBe(serializeCombat(second));
  });

  it("keeps two pods of one commodity as two entries", () => {
    const one = createPlayerCombatState();
    one.hold = [{ commodity: "food", amount: 1 }];
    const two = createPlayerCombatState();
    two.hold = [
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
    ];
    expect(serializeCombat(two)).toBe(`${serializeCombat(one)};food,1`);
  });
});
