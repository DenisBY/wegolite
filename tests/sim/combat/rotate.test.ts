// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Choosing what the next jettison throws out (Phase 24, D-03) against Oolite's
 * `rotateCargo` (`PlayerEntity.m:5944-5985`, pin 7437f22). The expected orders
 * are derived by hand from the C loops.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { rotatePlayerCargo } from "../../../src/sim/combat/jettison.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { createWorld } from "../../../src/sim/world/world.js";
import {
  JETTISON,
  jettisonOptions,
  stepJettison,
} from "../../helpers/jettison-scenario.js";
import type { JettisonScene } from "../../helpers/jettison-scenario.js";
import { laveFixture } from "../../helpers/lave.js";
import { playerInFlight } from "../../helpers/scoop-scenario.js";

describe("rotatePlayerCargo", () => {
  it("should bring the next commodity to the front and sort the first one to the end", () => {
    // Two foods move to the end, then gold is first. The scan of the places
    // behind it finds the third food and moves it to the end too.
    const combat = holding([FOOD, FOOD, GOLD, FOOD, GEMS]);

    const events = rotatePlayerCargo(combat);

    expect(combat.hold).toEqual([GOLD, GEMS, FOOD, FOOD, FOOD]);
    expect(events).toEqual([{ kind: "cargoRotated", commodity: "gold" }]);
  });

  it("should come round to the first commodity after one press per commodity", () => {
    const combat = holding([FOOD, FOOD, GOLD, FOOD, GEMS]);

    const named = [1, 2, 3].flatMap(() => rotatePlayerCargo(combat));

    expect(named).toEqual([
      { kind: "cargoRotated", commodity: "gold" },
      { kind: "cargoRotated", commodity: "gem_stones" },
      { kind: "cargoRotated", commodity: "food" },
    ]);
    expect(combat.hold).toEqual([FOOD, FOOD, FOOD, GOLD, GEMS]);
  });

  it("should keep the order of a hold of one commodity and name it", () => {
    // The first loop moves all three pods to the end, one after the other.
    const hold = [gold(7), gold(3), gold(5)];
    const combat = holding(hold);

    const events = rotatePlayerCargo(combat);

    expect(combat.hold).toEqual(hold);
    expect(events).toEqual([{ kind: "cargoRotated", commodity: "gold" }]);
  });

  it("should do nothing with an empty hold", () => {
    const combat = holding([]);

    expect(rotatePlayerCargo(combat)).toEqual([]);
    expect(combat).toEqual(createPlayerCombatState());
  });

  it("should always order the hold as Oolite's loops do", () => {
    // The amounts tell pods of one commodity apart.
    const holds = fc
      .array(fc.constantFrom("food", "gold", "gem_stones"), { minLength: 1 })
      .map((names) =>
        names.map((commodity, i): HoldPod => ({ commodity, amount: i + 1 })),
      );
    fc.assert(
      fc.property(holds, (hold) => {
        const combat = holding(hold);

        rotatePlayerCargo(combat);

        expect(combat.hold).toEqual(rotateCargoOfOolite(hold));
      }),
    );
  });
});

describe("the rotateCargo command through stepSim", () => {
  it("should rotate the hold in flight and say what is ready", () => {
    const scene = flying([FOOD, GOLD]);

    const events = stepJettison(scene, ZERO_INTENT, [ROTATE]);

    expect(events).toContainEqual({ kind: "cargoRotated", commodity: "gold" });
    expect(scene.combat.hold).toEqual([GOLD, FOOD]);
  });

  it("should rotate after the dump of the same tick", () => {
    // Oolite polls the dump key first (PlayerEntityControls.m:1465-1479).
    const scene = flying([FOOD, GOLD, GEMS]);

    stepJettison(scene, JETTISON, [ROTATE]);

    expect(scene.world.store.live.map((pod) => pod.podCommodity)).toEqual([
      "food",
    ]);
    expect(scene.combat.hold).toEqual([GEMS, GOLD]);
  });

  it("should do nothing while the player is docked", () => {
    const { layout } = laveFixture();
    const scene = { ...flying([FOOD, GOLD]), player: initFlightState(layout) };

    expect(scene.player.mode).toBe("docked");
    expect(stepJettison(scene, ZERO_INTENT, [ROTATE])).toEqual([]);
    expect(scene.combat.hold).toEqual([FOOD, GOLD]);
  });
});

// Helpers

const ROTATE: Command = { kind: "rotateCargo" };

const FOOD: HoldPod = { commodity: "food", amount: 1 };
const GOLD = gold(7);
const GEMS: HoldPod = { commodity: "gem_stones", amount: 4 };

function gold(amount: number): HoldPod {
  return { commodity: "gold", amount };
}

function holding(hold: readonly HoldPod[]): PlayerCombatState {
  const combat = createPlayerCombatState();
  combat.hold = [...hold];
  return combat;
}

/** The player at 100 m/s with `hold`, alone in its world. */
function flying(hold: readonly HoldPod[]): JettisonScene {
  return {
    player: playerInFlight(100),
    world: createWorld(24),
    combat: holding(hold),
    options: jettisonOptions(),
  };
}

/** The two loops of `rotateCargo`, line by line, for a hold that is not empty. */
function rotateCargoOfOolite(hold: readonly HoldPod[]): HoldPod[] {
  const cargo = [...hold];
  const current = cargo[0]?.commodity;
  let rotates = 0;
  do {
    cargo.push(...cargo.splice(0, 1));
    rotates += 1;
  } while (cargo[0]?.commodity === current && rotates < cargo.length);
  for (let i = 1; i < cargo.length - rotates; i += 1) {
    if (cargo[i]?.commodity === current) {
      cargo.push(...cargo.splice(i, 1));
      i -= 1;
      rotates += 1;
    }
  }
  return cargo;
}
