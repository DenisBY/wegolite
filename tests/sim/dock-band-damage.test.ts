// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking slot's band damage (DOCK-09, Phase 22.2, D-05), through `stepSim`.
 *
 * Oolite hurts a ship it corrects in the slot's safety band: `5 x dt x flight
 * speed` through `takeScrapeDamage:` (`DockEntity.m:740`). Every case below
 * drives the composed step (flight, combat, ledger) and reads what the player
 * can observe: the shield and energy banks and the `shipHit` event. The
 * expected amounts come from the requirement formula, never from the code under
 * test.
 */

import { describe, expect, it } from "vitest";

import { BASELINE_SHIELD_LEVEL } from "../../src/sim/combat/constants.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { SimEvent } from "../../src/sim/events.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { MAIN_STATION_ID, PLAYER_ID } from "../../src/sim/world/ids.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../helpers/dock-pose.js";
import type { PlaceShipOptions } from "../helpers/dock-pose.js";
import { laveFixture } from "../helpers/lave.js";

const { layout, config } = laveFixture();
const geometry = laveDockGeometry();

/** Oolite's rule, `5 * dt * flightSpeed`, written from the requirement. */
function bandDamage(ticks: number, speed: number): number {
  return ticks * 5 * DT * speed;
}

/** Nose 10 m inside the mouth plane, 35 m off the axis: in the safety band. */
const BAND_POSE: PlaceShipOptions = {
  nosePastPlane: 10,
  lateral: 35,
  rollFromMatched: 0,
};

function flyingAt(pose: PlaceShipOptions, speed: number): FlightState {
  const placed = placeShipInPortFrame(layout, geometry, pose);
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.position = placed.position;
  state.orientation = placed.orientation;
  state.speed = speed;
  state.dockArmed = true;
  return state;
}

function tick(
  state: FlightState,
  combat: PlayerCombatState | undefined,
  options: StepOptions = { dock: geometry },
): SimEvent[] {
  return stepSim(
    state,
    undefined,
    layout,
    config,
    ZERO_INTENT,
    [],
    DT,
    options,
    combat,
  );
}

function slotHits(events: readonly SimEvent[]): SimEvent[] {
  return events.filter(
    (event) =>
      event.kind === "shipHit" &&
      event.target === PLAYER_ID &&
      event.source === MAIN_STATION_ID,
  );
}

describe("slot band damage (DOCK-09)", () => {
  it("charges one band tick 5 x dt x flight speed to the forward shield", () => {
    const state = flyingAt(BAND_POSE, 40);
    const combat = createPlayerCombatState();

    const events = tick(state, combat);

    expect(events.filter((event) => event.kind === "scrape")).toHaveLength(1);
    const hits = slotHits(events);
    expect(hits).toHaveLength(1);
    const expected = bandDamage(1, 40);
    expect(expected).toBeCloseTo(1.6667, 4);
    expect(hits[0]).toMatchObject({ shield: true });
    expect(
      (hits[0] as Extract<SimEvent, { kind: "shipHit" }>).amount,
    ).toBeCloseTo(expected, 9);
    expect(combat.fwdShield).toBeCloseTo(BASELINE_SHIELD_LEVEL - expected, 9);
    expect(combat.aftShield).toBe(BASELINE_SHIELD_LEVEL);
  });

  it("charges nothing at flight speed 0", () => {
    const state = flyingAt(BAND_POSE, 0);
    const combat = createPlayerCombatState();

    const events = tick(state, combat);

    expect(events.filter((event) => event.kind === "scrape")).toHaveLength(1);
    expect(slotHits(events)).toHaveLength(0);
    expect(combat.fwdShield).toBe(BASELINE_SHIELD_LEVEL);
    expect(combat.aftShield).toBe(BASELINE_SHIELD_LEVEL);
  });

  it("charges nothing in the lane", () => {
    const state = flyingAt(
      { nosePastPlane: 10, lateral: 0, rollFromMatched: 0 },
      40,
    );
    const combat = createPlayerCombatState();

    const events = tick(state, combat);

    expect(events.filter((event) => event.kind === "scrape")).toHaveLength(0);
    expect(slotHits(events)).toHaveLength(0);
    expect(combat.fwdShield).toBe(BASELINE_SHIELD_LEVEL);
  });

  it("charges nothing outside the band", () => {
    const state = flyingAt(
      { nosePastPlane: -200, lateral: 200, rollFromMatched: 0 },
      40,
    );
    const combat = createPlayerCombatState();

    const events = tick(state, combat);

    expect(events.filter((event) => event.kind === "scrape")).toHaveLength(0);
    expect(slotHits(events)).toHaveLength(0);
    expect(combat.fwdShield).toBe(BASELINE_SHIELD_LEVEL);
  });
});
