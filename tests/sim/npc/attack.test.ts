// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's ident lock in `targetTargetsSelf` (plan 23-21, the folded todo
 * `2026-11-19-player-ident-lock-in-target-targets-self.md`).
 *
 * Oolite's ident lock makes the locked ship the player's primary target
 * (`PlayerEntity.m:3739-3746`), so `[target primaryTarget] == self` holds for
 * an NPC attacking the player while the player has it locked. The attack
 * dispatcher's weapons-heating back-off (`ShipEntity.m:4122-4126`) runs only
 * while the target is not targeting the attacker: a heated attacker the player
 * has locked keeps attacking.
 *
 * The world case runs the real `stepSim` with the player's combat state, so the
 * lock reaches the steering through `npcStepFactsFor` (plan 23-04) and
 * `WorldView.playerIdentTarget`, not through a hand-built view. Its expected
 * behaviours come from the dispatcher's lines for a Viper (beam laser, range
 * 15,000 m, `equipment.plist`) 3,000 m from the player with the forward weapon
 * at 100 (heating: at or above `0.25f * 256` and below `0.85f * 256`,
 * `ShipEntity.m:4079-4090`) and accuracy 5:
 *
 * - unlocked: the heating branch, the target not aiming at the ship, range
 *   below `0.5 x 15,000` (4122-4126): `ATTACK_FLY_FROM_TARGET`;
 * - locked: that branch is skipped; not within `0.035 x 15,000` (4128), so the
 *   ordinary chain (4156-4170): not a sniper (3,000 m is under the 12,500 m
 *   entry range), accuracy not below `COMBAT_AI_ISNT_AWFUL` (0):
 *   `ATTACK_FLY_TO_TARGET`.
 */

import { describe, expect, it } from "vitest";

import { createFlightScriptAi } from "../../../src/sim/ai/pilots/flight-script.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Quat } from "../../../src/sim/math.js";
import { targetTargetsSelf } from "../../../src/sim/npc/behaviours/attack.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import { realHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { target } from "./attack-support.js";
import { createSyntheticView } from "./oracle-runner.js";

const { layout, config } = laveFixture();

const OPTIONS: StepOptions = {
  npcFlight: realNpcFlightTable(),
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: realHullTable(),
    npcWeapons: realNpcWeapons(),
  },
};

/** Far from the station and the planet. */
const FAR = vec(1e7, 0, 0);

/** Nose to +Z: towards the player, who sits at `FAR` on the attacker's +Z side. */
const FACING_PLUS_Z: Quat = { w: 0, x: 0, y: 1, z: 0 };

/** A heating forward weapon: at or above 64, below 217.6 (4079-4090). */
const HEATING_TEMPERATURE = 100;

describe("targetTargetsSelf reads the player's ident lock (PlayerEntity.m:3739-3746)", () => {
  const SELF = 201;

  function viewWithLock(lock: EntityId): WorldView {
    const base = createSyntheticView(
      [target(1000, { id: SELF, targetId: PLAYER_ID })],
      undefined,
      1,
    );
    return { ...base, playerIdentTarget: () => lock };
  }

  it("should be true for the player while the player has the ship locked", () => {
    expect(targetTargetsSelf(viewWithLock(SELF), PLAYER_ID, SELF)).toBe(true);
  });

  it("should be false for the player with no lock or a lock on another ship", () => {
    expect(targetTargetsSelf(viewWithLock(NO_ENTITY), PLAYER_ID, SELF)).toBe(
      false,
    );
    expect(targetTargetsSelf(viewWithLock(SELF + 1), PLAYER_ID, SELF)).toBe(
      false,
    );
  });
});

describe("a heated attacker the player has locked keeps attacking (ShipEntity.m:4122-4126, through stepSim)", () => {
  interface Run {
    readonly behaviour: string;
    readonly lockAfter: EntityId;
    readonly targetAfter: EntityId;
  }

  /** A player launched, in flight at `FAR`, nose to -Z, at rest. */
  function flyingPlayer(): FlightState {
    const state = initFlightState(layout);
    stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    stepFlight(
      state,
      layout,
      config,
      ZERO_INTENT,
      [{ kind: "skipLaunch" }],
      DT,
    );
    state.position = FAR;
    state.orientation = identity();
    state.speed = 0;
    return state;
  }

  /**
   * One `stepSim` of a Viper attacking the player 3,000 m ahead of it, its
   * forward weapon heating, with or without the player's ident lock on it.
   */
  function run(locked: boolean): Run {
    const player = flyingPlayer();
    const world = createWorld(7);
    const combat = createPlayerCombatState();
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "viper",
        scanClass: "CLASS_NEUTRAL",
        position: vec(FAR.x, FAR.y, FAR.z - 3000),
        orientation: FACING_PLUS_Z,
        radius: 30,
        maxEnergy: 180,
        ai: createFlightScriptAi(player.tick, {
          script: "attack",
          targetId: PLAYER_ID,
          fire: false,
        }),
      },
      player.tick,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    const attacker = result.entity;
    attacker.weapon.temperature = HEATING_TEMPERATURE;
    attacker.steer.accuracy = 5;
    attacker.nav.targetId = PLAYER_ID;
    attacker.nav.behaviour = "ATTACK_TARGET";
    if (locked) {
      combat.identEngaged = true;
      combat.identTarget = attacker.id;
    }

    // Step until the dispatcher has chosen (the spawn tick steers nothing);
    // the weapon cools 0.05 a tick, so it stays in the heating band.
    for (
      let tick = 0;
      tick < 10 && attacker.nav.behaviour === "ATTACK_TARGET";
      tick += 1
    ) {
      stepSim(
        player,
        world,
        layout,
        config,
        ZERO_INTENT,
        [],
        DT,
        OPTIONS,
        combat,
      );
    }

    return {
      behaviour: attacker.nav.behaviour,
      lockAfter: combat.identTarget,
      targetAfter: attacker.nav.targetId,
    };
  }

  it("should back off to cool when the player has not locked it", () => {
    // Act
    const unlocked = run(false);

    // Assert
    expect(unlocked.targetAfter).toBe(PLAYER_ID);
    expect(unlocked.lockAfter).toBe(NO_ENTITY);
    expect(unlocked.behaviour).toBe("ATTACK_FLY_FROM_TARGET");
  });

  it("should keep attacking when the player has it locked", () => {
    // Act
    const locked = run(true);

    // Assert: the lock held through the step, and the heating back-off did not run.
    expect(locked.targetAfter).toBe(PLAYER_ID);
    expect(locked.lockAfter).not.toBe(NO_ENTITY);
    expect(locked.behaviour).toBe("ATTACK_FLY_TO_TARGET");
  });
});
