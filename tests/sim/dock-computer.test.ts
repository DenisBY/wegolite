// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking computer (DOCK-05, D-11, D-12).
 *
 * The two contracts a plausible implementation gets wrong are pinned here:
 *
 * 1. the clock delta is **exactly** 1,200 s — the tick increments, but
 *    `flightTime` and `stationAngle` do not advance, because a command-phase
 *    terminal transition suppresses step 5;
 * 2. a mode-changing command is gated on the mode at the start of the tick, so
 *    a dock and a launch drained together cannot both take effect.
 *
 * The aegis boundary is Oolite's inclusive `<=` (the same predicate the HUD
 * reads), so exactly 51,200 m docks and one metre beyond denies.
 */

import { describe, expect, it } from "vitest";

import {
  DOCK_COMPUTER_KEY,
  dockWithComputer,
} from "../../src/sim/dock/computer.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import {
  dockMouthPosition,
  initFlightState,
} from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import { stepFlight } from "../../src/sim/flight/step.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import type { Command } from "../../src/sim/commands.js";
import { add, scale } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { DT } from "../../src/sim/time.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { DockDeniedReason, SimEvent } from "../../src/sim/events.js";
import {
  dockFineDraw,
  marksForFinesOnDocking,
} from "../../src/sim/law/dock-check.js";
import { stepSim } from "../../src/sim/sim.js";
import { PLAYER_ID } from "../../src/sim/world/ids.js";
import {
  STATION_ALERT_GREEN,
  STATION_ALERT_RED,
  STATION_ALERT_YELLOW,
} from "../../src/sim/world/limits.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { createWorld } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../helpers/dock-pose.js";
import { laveFixture } from "../helpers/lave.js";

const fixture = laveFixture();
const { layout, config } = fixture;

const EQUIPPED: StepOptions = {
  equipment: new Set([DOCK_COMPUTER_KEY]),
};
const UNEQUIPPED: StepOptions = { equipment: new Set<string>() };

function inFlight(): FlightState {
  const state = initFlightState(layout);
  // The dock-mouth pose starts `inFlight` for the computer tests: it is the
  // position a skipped launch hands over at, and it is inside the aegis.
  state.mode = "inFlight";
  return state;
}

function fromStation(distance: number): Vec3 {
  return add(layout.station.position, scale(layout.stationToPlanet, -distance));
}

function step(
  state: FlightState,
  commands: readonly Command[],
  options: StepOptions = EQUIPPED,
): ReturnType<typeof stepFlight> {
  return stepFlight(state, layout, config, ZERO_INTENT, commands, DT, options);
}

describe("dockWithComputer", () => {
  it("ignores a request unless the ship is in flight", () => {
    const state = initFlightState(layout);
    const events = dockWithComputer(state, layout, true);

    expect(events).toEqual([]);
    expect(state.mode).toBe("docked");
    expect(state.dockCount).toBe(0);
  });

  it("refuses without the computer and outside the station aegis", () => {
    const state = inFlight();

    expect(dockWithComputer(state, layout, false)).toEqual([
      { kind: "dockDenied", reason: "notInstalled" },
    ]);
    expect(state.mode).toBe("inFlight");

    state.position = fromStation(layout.stationAegisRange + 1);
    expect(dockWithComputer(state, layout, true)).toEqual([
      { kind: "dockDenied", reason: "outsideAegis" },
    ]);
    expect(state.mode).toBe("inFlight");
  });

  it("leaves an armed attempt untouched when the dock is refused", () => {
    const state = inFlight();
    state.hyperspaceCountdown = 500;
    state.hyperspaceTarget = { id: "diso", dist: 9, fuelCost: 36 };

    expect(dockWithComputer(state, layout, false)).toEqual([
      { kind: "dockDenied", reason: "notInstalled" },
    ]);
    expect(state.hyperspaceCountdown).toBe(500);
    expect(state.hyperspaceTarget).toEqual({
      id: "diso",
      dist: 9,
      fuelCost: 36,
    });
  });
});

describe("Shift+C through stepFlight", () => {
  it("docks on the same tick with exactly +1200 s and no flight-time advance", () => {
    const state = inFlight();
    // A docked ship never carries an engaged drive.
    state.torus = {
      engaged: true,
      factor: 32,
      massLocked: false,
      lastFactor: 32,
    };
    state.speed = 120;
    // An armed attempt must not survive a computer dock (gap G-2).
    state.hyperspaceCountdown = 500;
    state.hyperspaceTarget = { id: "diso", dist: 9, fuelCost: 36 };

    const before = {
      tick: state.tick,
      clockSeconds: state.clockSeconds,
      flightTime: state.flightTime,
      stationAngle: state.stationAngle,
      dockCount: state.dockCount,
    };

    const events = step(state, [{ kind: "dockingComputer" }]);

    expect(state.mode).toBe("docked");
    expect(state.tick).toBe(before.tick + 1);
    expect(state.clockSeconds - before.clockSeconds).toBe(1200);
    expect(state.flightTime).toBe(before.flightTime);
    expect(state.stationAngle).toBe(before.stationAngle);
    expect(state.speed).toBe(0);
    expect(state.pitchRate).toBe(0);
    expect(state.rollRate).toBe(0);
    expect(state.impulse).toEqual({ x: 0, y: 0, z: 0 });
    expect(state.torus.engaged).toBe(false);
    expect(state.torus.factor).toBe(1);
    expect(state.torus.massLocked).toBe(false);
    expect(state.torus.lastFactor).toBe(1);
    expect(state.position).toEqual(dockMouthPosition(layout));
    expect(state.orientation).toEqual(layout.stationBaseQuat);
    expect(state.dockArmed).toBe(false);
    expect(state.dockCount).toBe(before.dockCount + 1);
    expect(state.hyperspaceCountdown).toBe(0);
    expect(state.hyperspaceTarget).toBeNull();
    expect(events).toEqual([
      { kind: "docked", via: "computer", clockDelta: 1200 },
    ]);
  });

  it("refuses when the computer is not fitted, without docking or a clock jump", () => {
    const state = inFlight();
    const before = state.clockSeconds;

    const events = step(state, [{ kind: "dockingComputer" }], UNEQUIPPED);

    expect(state.mode).toBe("inFlight");
    expect(state.clockSeconds - before).toBeLessThan(1);
    // The refusal is the dock event under test; the normal mass-lock feedback
    // of a step that stayed in flight is allowed alongside it.
    expect(events).toContainEqual({
      kind: "dockDenied",
      reason: "notInstalled",
    });
    expect(events.map((event) => event.kind)).not.toContain("docked");
  });

  it("docks exactly at the aegis boundary and denies one unit beyond it", () => {
    const atRange = inFlight();
    atRange.position = fromStation(layout.stationAegisRange);
    const docked = step(atRange, [{ kind: "dockingComputer" }]);
    expect(atRange.mode).toBe("docked");
    expect(docked).toEqual([
      { kind: "docked", via: "computer", clockDelta: 1200 },
    ]);

    const beyond = inFlight();
    beyond.position = fromStation(layout.stationAegisRange + 1);
    const denied = step(beyond, [{ kind: "dockingComputer" }]);
    expect(beyond.mode).toBe("inFlight");
    expect(denied).toContainEqual({
      kind: "dockDenied",
      reason: "outsideAegis",
    });
    expect(denied.map((event) => event.kind)).not.toContain("docked");
  });

  it("ignores the command while docked or while launching", () => {
    const docked = initFlightState(layout);
    const dockedBefore = docked.clockSeconds;
    const dockEvents = step(docked, [{ kind: "dockingComputer" }]);
    expect(docked.mode).toBe("docked");
    expect(docked.clockSeconds).toBe(dockedBefore);
    expect(dockEvents).toEqual([]);

    const launching = initFlightState(layout);
    step(launching, [{ kind: "launch" }]);
    const launchBefore = launching.clockSeconds;
    const launchEvents = step(launching, [{ kind: "dockingComputer" }]);
    expect(launching.mode).toBe("launching");
    expect(launchEvents).toEqual([]);
    // Only the normal +dt launch step, never a +1200 dock.
    expect(launching.clockSeconds - launchBefore).toBeLessThan(1);
  });

  it("docks once when Shift+C and launch are drained on the same tick", () => {
    const state = inFlight();
    const before = state.clockSeconds;
    const launchCountBefore = state.launchCount;

    const events = step(state, [
      { kind: "dockingComputer" },
      { kind: "launch" },
    ]);

    // `launch` is gated on the mode at the start of the tick (`inFlight`), so
    // the same-tick relaunch is ignored: one transition, +1200 s only.
    expect(state.mode).toBe("docked");
    expect(state.launchCount).toBe(launchCountBefore);
    expect(state.clockSeconds - before).toBe(1200);
    expect(events).toEqual([
      { kind: "docked", via: "computer", clockDelta: 1200 },
    ]);
  });

  it("is a no-op on a command list with a launch already taken this tick", () => {
    const state = initFlightState(layout);
    const before = state.clockSeconds;

    const events = step(
      state,
      [{ kind: "launch" }, { kind: "dockingComputer" }],
      EQUIPPED,
    );

    expect(state.mode).toBe("launching");
    expect(state.launchCount).toBe(1);
    expect(state.clockSeconds - before).toBe(600);
    expect(events.map((event) => event.kind)).toEqual(["launched"]);
  });
});

/**
 * The law at the docking computer (LAW-03, D-08, K2), through `stepSim`, which
 * takes the red alert, the status and the station's hostility at the tick's
 * start (`PlayerEntityControls.m:4653-4711`). A refused docking is a tick
 * without the command plus the refusal: nothing else of the flight or the
 * standing moves.
 */
// The stepSim flights of the law (LAW-03, plan 25-16).

interface Flight {
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
}

interface StationSetup {
  readonly alert: number;
  readonly targetsPlayer: boolean;
}

function flightAt(
  distance: number,
  legalStatus: number,
  station?: StationSetup,
): Flight {
  const player = inFlight();
  player.position = fromStation(distance);
  player.hyperspaceCountdown = 500;
  player.hyperspaceTarget = { id: "diso", dist: 9, fuelCost: 36 };
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = legalStatus;
  const world = createWorld(7);
  if (station !== undefined) {
    world.station.alert = station.alert;
    if (station.targetsPlayer) world.station.target = PLAYER_ID;
  }
  return { player, combat, world };
}

function simStep(
  flight: Flight,
  commands: readonly Command[],
  options: StepOptions = EQUIPPED,
  withCombat = true,
): SimEvent[] {
  return stepSim(
    flight.player,
    flight.world,
    layout,
    config,
    ZERO_INTENT,
    commands,
    DT,
    options,
    withCombat ? flight.combat : undefined,
  );
}

describe("the docking computer's refusals through stepSim", () => {
  /** Step one flight with Shift+C and its twin without, and compare them. */
  function expectRefused(make: () => Flight, reason: DockDeniedReason): void {
    const refused = make();
    const control = make();
    const events = simStep(refused, [{ kind: "dockingComputer" }]);
    const controlEvents = simStep(control, []);

    expect(refused.player.mode).toBe("inFlight");
    expect(events.filter((event) => event.kind === "dockDenied")).toEqual([
      { kind: "dockDenied", reason },
    ]);
    expect(events.filter((event) => event.kind !== "dockDenied")).toEqual(
      controlEvents,
    );
    expect(refused.player).toEqual(control.player);
    expect(refused.player.mode).toBe("inFlight");
    expect(refused.player.hyperspaceCountdown).toBe(
      control.player.hyperspaceCountdown,
    );
    expect(refused.combat.standing).toEqual(control.combat.standing);
    expect(refused.combat.markedForFines).toBe(control.combat.markedForFines);
  }

  it("should dock a status of 50 in the aegis, beyond the scanner", () => {
    const flight = flightAt(40_000, 50);
    const events = simStep(flight, [{ kind: "dockingComputer" }]);
    expect(flight.player.mode).toBe("docked");
    expect(events).toContainEqual({
      kind: "docked",
      via: "computer",
      clockDelta: 1200,
    });
  });

  it("should refuse a status of 51 at 25,600 m and change nothing", () => {
    expectRefused(() => flightAt(25_600, 51), "denied");
  });

  it.each([51, 64])(
    "should give a status of %i at 25,601 m the distance text",
    (status) => {
      expectRefused(() => flightAt(25_601, status), "outsideAegis");
    },
  );

  it.each([STATION_ALERT_YELLOW, STATION_ALERT_RED])(
    "should refuse a clean player whom the station at alert %i fights, 30 km out",
    (alert) => {
      expectRefused(
        () => flightAt(30_000, 0, { alert, targetsPlayer: true }),
        "denied",
      );
    },
  );

  it("should dock a clean player at a green station that still has the player as its target", () => {
    const flight = flightAt(30_000, 0, {
      alert: STATION_ALERT_GREEN,
      targetsPlayer: true,
    });
    simStep(flight, [{ kind: "dockingComputer" }]);
    expect(flight.player.mode).toBe("docked");
  });

  it("should give a fugitive at red alert the red-alert text", () => {
    // A station that fights the player within the scanner turns the alert red (K8).
    expectRefused(
      () =>
        flightAt(10_000, 64, { alert: STATION_ALERT_RED, targetsPlayer: true }),
      "redAlert",
    );
  });

  it("should give a fugitive at red alert without the computer the equipment text", () => {
    const flight = flightAt(10_000, 64, {
      alert: STATION_ALERT_RED,
      targetsPlayer: true,
    });
    const events = simStep(flight, [{ kind: "dockingComputer" }], UNEQUIPPED);
    expect(events).toContainEqual({
      kind: "dockDenied",
      reason: "notInstalled",
    });
  });

  it("should refuse nothing in a step without a combat state", () => {
    const flight = flightAt(10_000, 64, {
      alert: STATION_ALERT_RED,
      targetsPlayer: true,
    });
    simStep(flight, [{ kind: "dockingComputer" }], EQUIPPED, false);
    expect(flight.player.mode).toBe("docked");
  });

  it("should let a fugitive whom the station fights dock by hand", () => {
    const geometry = laveDockGeometry();
    const flight = flightAt(10_000, 64, {
      alert: STATION_ALERT_RED,
      targetsPlayer: true,
    });
    const slot = placeShipInPortFrame(layout, geometry, {
      nosePastPlane: 90,
      rollFromMatched: 0,
      stationAngle: flight.player.stationAngle,
    });
    flight.player.position = slot.position;
    flight.player.orientation = slot.orientation;
    flight.player.speed = 0;
    flight.player.dockArmed = true;
    const events: SimEvent[] = [];
    for (
      let tick = 0;
      tick < 10 && flight.player.mode === "inFlight";
      tick += 1
    ) {
      events.push(...simStep(flight, [], { ...EQUIPPED, dock: geometry }));
    }
    expect(flight.player.mode).toBe("docked");
    expect(events).toContainEqual({
      kind: "docked",
      via: "manual",
      clockDelta: 0,
    });
  });
});

describe("the fine roll of a docking by computer (LAW-03)", () => {
  /** A corporate state's government, as Leesti's. */
  const CORPORATE = 7;
  const CORPORATE_EQUIPPED: StepOptions = {
    ...EQUIPPED,
    government: CORPORATE,
  };

  /**
   * The first tick from `from` on whose draw the roll marks (`marks`) or not
   * a status of `legalStatus` in a corporate state, over the world seed 7 that
   * `flightAt` gives every flight.
   */
  function tickWhere(marks: boolean, legalStatus: number, from = 0): number {
    for (let tick = from; tick < from + 10_000; tick += 1) {
      const draw = dockFineDraw(7, tick);
      if (
        marksForFinesOnDocking({ draw, government: CORPORATE, legalStatus }) ===
        marks
      ) {
        return tick;
      }
    }
    throw new Error("no such tick in 10,000");
  }

  function dockedByComputerAt(tick: number, legalStatus: number): Flight {
    const flight = flightAt(10_000, legalStatus);
    flight.player.tick = tick;
    simStep(flight, [{ kind: "dockingComputer" }], CORPORATE_EQUIPPED);
    expect(flight.player.mode).toBe("docked");
    return flight;
  }

  it("should mark the player on a tick whose draw marks", () => {
    const flight = dockedByComputerAt(tickWhere(true, 50), 50);
    expect(flight.combat.markedForFines).toBe(true);
  });

  it("should leave an unmarked player alone on a tick whose draw does not mark", () => {
    const flight = dockedByComputerAt(tickWhere(false, 50), 50);
    expect(flight.combat.markedForFines).toBeUndefined();
  });

  it("should keep the mark of a marked player on a tick whose draw does not mark", () => {
    const flight = flightAt(10_000, 50);
    flight.combat.markedForFines = true;
    flight.player.tick = tickWhere(false, 50);
    simStep(flight, [{ kind: "dockingComputer" }], CORPORATE_EQUIPPED);
    expect(flight.player.mode).toBe("docked");
    expect(flight.combat.markedForFines).toBe(true);
  });

  it("should never mark a clean player", () => {
    for (const tick of [0, 1, 2, tickWhere(true, 255)]) {
      const flight = dockedByComputerAt(tick, 0);
      expect(flight.combat.markedForFines).toBeUndefined();
    }
  });

  it("should not roll for a docking by hand", () => {
    const geometry = laveDockGeometry();
    const flight = flightAt(10_000, 50);
    const slot = placeShipInPortFrame(layout, geometry, {
      nosePastPlane: 90,
      rollFromMatched: 0,
      stationAngle: flight.player.stationAngle,
    });
    flight.player.position = slot.position;
    flight.player.orientation = slot.orientation;
    flight.player.speed = 0;
    flight.player.dockArmed = true;
    flight.player.tick = tickWhere(true, 50);
    for (
      let tick = 0;
      tick < 10 && flight.player.mode === "inFlight";
      tick += 1
    ) {
      simStep(flight, [], { ...CORPORATE_EQUIPPED, dock: geometry });
    }
    expect(flight.player.mode).toBe("docked");
    expect(flight.combat.markedForFines).toBeUndefined();
  });

  it("should move no stored stream: the hash differs from a docking without the roll only by the mark", () => {
    const tick = tickWhere(true, 50);
    const rolled = dockedByComputerAt(tick, 50);
    const unrolled = flightAt(10_000, 50);
    unrolled.player.tick = tick;
    // Without the government fact there is no roll.
    simStep(unrolled, [{ kind: "dockingComputer" }], EQUIPPED);

    expect(rolled.combat.markedForFines).toBe(true);
    expect(unrolled.combat.markedForFines).toBeUndefined();
    delete rolled.combat.markedForFines;
    expect(hashWorld(rolled.player, rolled.world, rolled.combat)).toBe(
      hashWorld(unrolled.player, unrolled.world, unrolled.combat),
    );
  });

  it("should give two replays of one docking one answer", () => {
    for (const tick of [0, 17, 4_242]) {
      expect(dockedByComputerAt(tick, 50).combat.markedForFines).toBe(
        dockedByComputerAt(tick, 50).combat.markedForFines,
      );
    }
  });
});
