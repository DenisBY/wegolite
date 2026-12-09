// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The hyperspace arrival and the player's standing with the law (LAW-02, K3):
 * the legal status becomes its integer half (`PlayerEntity.m:6887`, C's `int`
 * division) and the fines mark is cleared (`:6980`). Nothing else clears the
 * mark: not a docking and not a launch.
 *
 * Every tick is a real `stepSim`.
 */

import { describe, expect, it } from "vitest";

import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import { DOCK_COMPUTER_KEY } from "../../../src/sim/dock/computer.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { vec } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/step.js";
import { createWorld } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

const TARGET = { id: "g0-s9", x: 28, y: 60 };
const OPTIONS: StepOptions = {
  equipment: new Set([DOCK_COMPUTER_KEY]),
  hyperspace: {
    fuel: 70,
    origin: { id: "g0-s7", x: 20, y: 173 },
    target: TARGET,
  },
};

describe("the hyperspace arrival (LAW-02)", () => {
  it.each([
    { before: 64, after: 32 },
    { before: 7, after: 3 },
    { before: 1, after: 0 },
    { before: 0, after: 0 },
  ])("should turn a status of $before into $after", ({ before, after }) => {
    // Arrange
    const player = beforeArrival(1);
    const combat = standingWith(before);

    // Act
    const events = step(player, combat);

    // Assert
    expect(kindsOf(events)).toContain("hyperspaceJumped");
    expect(combat.standing.legalStatus).toBe(after);
  });

  it("should clear the fines mark and leave the kill tally", () => {
    // Arrange
    const player = beforeArrival(1);
    const combat = markedWith(7);
    combat.standing.kills = 12;

    // Act
    step(player, combat);

    // Assert
    expect(combat).not.toHaveProperty("markedForFines");
    expect(combat.standing.kills).toBe(12);
  });
});

describe("every other tick", () => {
  it("should leave the status and the mark while the countdown runs", () => {
    // Arrange
    const player = beforeArrival(2);
    const combat = markedWith(64);

    // Act
    const events = step(player, combat);

    // Assert
    expect(kindsOf(events)).not.toContain("hyperspaceJumped");
    expectUntouched(combat, 64);
  });

  it("should leave the status and the mark when the ship docks", () => {
    // Arrange: at the dock's mouth, inside the docking computer's range, with
    // the highest status the main station still guides in (LAW-03).
    const player = initFlightState(layout);
    player.mode = "inFlight";
    const combat = markedWith(50);

    // Act
    const events = step(player, combat, [{ kind: "dockingComputer" }]);

    // Assert
    expect(kindsOf(events)).toContain("docked");
    expectUntouched(combat, 50);
  });

  it("should leave the status and the mark at a launch, which clears the dump latch", () => {
    // Arrange
    const player = initFlightState(layout);
    const combat = markedWith(64);
    combat.cargoDumpedSinceShot = true;

    // Act
    const events = step(player, combat, [{ kind: "launch" }]);

    // Assert
    expect(kindsOf(events)).toContain("launched");
    expect(combat.cargoDumpedSinceShot).toBe(false);
    expectUntouched(combat, 64);
  });
});

// Helpers

function kindsOf(events: readonly SimEvent[]): SimEvent["kind"][] {
  return events.map((event) => event.kind);
}

function standingWith(legalStatus: number): PlayerCombatState {
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = legalStatus;
  return combat;
}

function markedWith(legalStatus: number): PlayerCombatState {
  const combat = standingWith(legalStatus);
  combat.markedForFines = true;
  return combat;
}

function expectUntouched(combat: PlayerCombatState, status: number): void {
  expect(combat.standing.legalStatus).toBe(status);
  expect(combat.markedForFines).toBe(true);
}

/** A player far from every body whose jump happens in `ticks` ticks. */
function beforeArrival(ticks: number): FlightState {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = vec(1e7, 0, 0);
  player.hyperspaceCountdown = ticks;
  player.hyperspaceTarget = { id: TARGET.id, dist: 9, fuelCost: 36 };
  return player;
}

function step(
  player: FlightState,
  combat: PlayerCombatState,
  commands: readonly Command[] = [],
): SimEvent[] {
  return stepSim(
    player,
    createWorld(1),
    layout,
    config,
    ZERO_INTENT,
    commands,
    DT,
    OPTIONS,
    combat,
  );
}
