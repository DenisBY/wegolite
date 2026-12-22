// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Skim the sun with an empty tank until the jump is possible (DEATH-05, Phase
 * 30, D-09, D-11).
 *
 * The whole path of the session, without the browser: the step options are
 * built by `buildStepOptions` from the live profile, `stepSim` flies the ship
 * and the real router puts each scooped tenth into the profile before the next
 * step. One case runs the real sim driver, because only the driver decides
 * where the events go between two steps of one frame.
 *
 * The expected numbers follow from Oolite's lines (`PlayerEntity.m:2643-2653`):
 * 0.010 tenths of a light year for each metre flown, so 3.5 tenths a second at
 * 350 m/s, and a unit only when the accumulator is strictly above 1, so the 70th
 * unit comes one step after the 20 s that 70 tenths take.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createDamageFlow,
  createEventRouter,
} from "../../../src/app/session/event-router.js";
import type { EventRouter } from "../../../src/app/session/event-router.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import {
  buildStepOptions,
  scoopFittingFor,
} from "../../../src/app/session/step-options.js";
import type { System } from "../../../src/content/types.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  PlayerController,
  ScriptedLaunchController,
  ZERO_INTENT,
} from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();
const { layout, config } = lave;

/** Leesti, 3.6 light years from Lave: 36 tenths of fuel. */
const LEESTI = systemById("g0-s55");

describe("a ship with an empty tank that skims the sun at 350 m/s", () => {
  it("should fill the tank to exactly 70 on step 2401, post nothing more, and then jump", () => {
    const flight = skimmer({ fuel: 0 });
    expect(beginJump(flight)).toContain("hyperspaceRefused");

    const scoopedAt = fly(flight, 1_200);
    // 35 tenths after 10 s, or 34 while the 35th is not yet strictly over 1.
    expect(fuelOf(flight)).toBeGreaterThanOrEqual(34);
    expect(fuelOf(flight)).toBeLessThanOrEqual(35);

    scoopedAt.push(...fly(flight, 1_800).map((step) => step + 1_200));
    expect(scoopedAt).toHaveLength(70);
    expect(scoopedAt[0]).toBe(35);
    expect(scoopedAt.at(-1)).toBe(2_401);
    expect(fuelOf(flight)).toBe(70);

    expect(beginJump(flight)).toContain("hyperspaceCountdownStarted");
  });

  it("should gain half as much at 175 m/s", () => {
    const flight = skimmer({ fuel: 0, speed: 175 });

    // 1.75 tenths a second: 35 in 20 s, the 35th one step later.
    expect(fly(flight, 2_401)).toHaveLength(35);
    expect(fuelOf(flight)).toBe(35);
  });
});

describe("a ship that gains nothing", () => {
  it.each<{ name: string; setup: Partial<SkimSetup> }>([
    { name: "without Fuel Scoops", setup: { equipment: [] } },
    {
      name: "with damaged Fuel Scoops",
      setup: { equipment: [], damagedEquipment: ["EQ_FUEL_SCOOPS"] },
    },
    { name: "at 1.16 sun radii", setup: { radii: 1.16 } },
    { name: "at rest", setup: { speed: 0 } },
  ])("should keep its 20 tenths $name", ({ setup }) => {
    const flight = skimmer({ fuel: 20, ...setup });

    expect(fly(flight, 600)).toEqual([]);
    expect(fuelOf(flight)).toBe(20);
    expect(flight.combat.fuelAccumulator).toBe(0);
  });
});

describe("two steps of the real sim driver in one frame, with one tenth of room", () => {
  it("should post one event, and the second step should see the full tank", () => {
    const control = driven({ fuel: 69, accumulator: 0.99 });
    control.frame(1.5 * DT);
    expect(control.flight.player.tick).toBe(1);
    expect(control.scooped()).toBe(1);

    const both = driven({ fuel: 69, accumulator: 0.99 });
    both.frame(2.5 * DT);

    expect(both.flight.player.tick).toBe(2);
    expect(both.scooped()).toBe(1);
    expect(fuelOf(both.flight)).toBe(70);
    // Stale fuel would let the second step add its share.
    expect(both.flight.combat.fuelAccumulator).toBe(
      control.flight.combat.fuelAccumulator,
    );
    expect(both.flight.combat.fuelAccumulator).toBeGreaterThan(0);
  });
});

// Helpers

interface SkimSetup {
  readonly fuel: number;
  readonly speed: number;
  readonly radii: number;
  readonly equipment: readonly string[];
  readonly damagedEquipment: readonly string[];
}

/** One flight over the live session context, with the real router. */
interface Flight {
  readonly ctx: SessionState;
  readonly router: EventRouter;
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
}

/** A ship `radii` sun radii from the sun's centre, flying across it. */
function skimmer(setup: Pick<SkimSetup, "fuel"> & Partial<SkimSetup>): Flight {
  const {
    fuel,
    speed = 350,
    radii = 1.12,
    equipment = ["EQ_FUEL_SCOOPS"],
    damagedEquipment = [],
  } = setup;
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.profile = {
    ...newProfile(),
    fuel,
    equipment,
    damagedEquipment,
  };
  const player = initFlightState(layout);
  player.mode = "inFlight";
  // The nose of the identity pose is -z, so this is a tangent.
  player.position = add(
    layout.sun.position,
    vec(radii * layout.sun.radius, 0, 0),
  );
  player.orientation = identity();
  player.speed = speed;
  const combat = createPlayerCombatState();
  ctx.core.state = player;
  ctx.core.combat = combat;
  ctx.core.layout = layout;
  ctx.core.config = config;
  const none = (): void => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: none,
    damageFlow: createDamageFlow(ctx, {
      commitProfile: (next) => {
        if (next === ctx.core.profile) return false;
        ctx.core.profile = next;
        return true;
      },
      messages: createMessageQueue(),
    }),
    hudMessages: none,
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  return { ctx, router, player, combat };
}

function fuelOf({ ctx }: Flight): number {
  return ctx.core.profile.fuel;
}

/** One fixed step as `sim-driver.ts` runs it: live options, then the router. */
function stepOnce(flight: Flight, commands: readonly Command[]): SimEvent[] {
  const { ctx, router, player, combat } = flight;
  const { profile } = ctx.core;
  const events = stepSim(
    player,
    undefined,
    layout,
    config,
    ZERO_INTENT,
    commands,
    DT,
    buildStepOptions({
      fuel: profile.fuel,
      system: lave.system,
      target: LEESTI,
      stationMass: layout.stationMass,
      equipment: new Set(profile.equipment),
      dock: undefined,
      laserMounts: profile.laserMounts,
      scoop: scoopFittingFor(profile),
    }),
    combat,
  );
  for (const event of events) router.dispatch(event);
  return events;
}

/** Fly `steps` steps; the steps, from 1, that posted each `fuelScooped`. */
function fly(flight: Flight, steps: number): number[] {
  const scoopedAt: number[] = [];
  for (let step = 1; step <= steps; step += 1) {
    for (const { kind } of stepOnce(flight, [])) {
      if (kind === "fuelScooped") scoopedAt.push(step);
    }
  }
  return scoopedAt;
}

/**
 * Ask for the jump to Leesti on a copy of the ship, so the flight itself does
 * not lose a step to the question, and answer with the kinds of the events.
 */
function beginJump(flight: Flight): string[] {
  const asked: Flight = {
    ...flight,
    player: structuredClone(flight.player),
    combat: structuredClone(flight.combat),
  };
  return stepOnce(asked, [{ kind: "beginHyperspace" }]).map(({ kind }) => kind);
}

/** A skimming ship behind the session's own driver and frame accumulator. */
function driven(setup: {
  readonly fuel: number;
  readonly accumulator: number;
}): {
  readonly flight: Flight;
  /** Run one rendered frame of `delta` seconds. */
  readonly frame: (delta: number) => void;
  /** How many `fuelScooped` events the router was handed. */
  readonly scooped: () => number;
} {
  const flight = skimmer({ fuel: setup.fuel });
  const { ctx, router } = flight;
  flight.combat.fuelAccumulator = setup.accumulator;
  ctx.runtime.loop = createGameLoop();
  ctx.runtime.input = {
    drainCommands: () => [],
    frame: () => ({ pitch: 0, roll: 0, speed: 0, precision: false }),
  } as unknown as KeyboardInputSource;
  let scooped = 0;
  const none = (): void => undefined;
  const driver = createSimDriver(ctx, {
    pending: [],
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence: createLaunchSequence(() => 0),
    onPreRollStart: none,
    onLaunchWarning: none,
    router: {
      dispatch: (event) => {
        if (event.kind === "fuelScooped") scooped += 1;
        router.dispatch(event);
      },
    },
    messages: createMessageQueue(),
    equipmentSet: () => new Set(ctx.core.profile.equipment),
    targetSystem: () => undefined,
    autosave: none,
    markHookMutation: none,
  });
  return {
    flight,
    frame: (delta) => {
      driver.advanceFrame(delta);
    },
    scooped: () => scooped,
  };
}

function systemById(id: string): System {
  const galaxy = JSON.parse(
    readFileSync(
      new URL(
        "../../../src/content/generated/systems/g0.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as System[];
  const system = galaxy.find((entry) => entry.id === id);
  if (system === undefined) throw new Error(`the galaxy has no ${id}`);
  return system;
}
