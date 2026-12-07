// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The jettison scenes (Phase 24, D-03, plan 24-08): the player of the scooping
 * scenes, whose ship also has the docking geometry that gives its hull box, with
 * one tick per control intent through the real `stepSim`.
 */

import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { Command } from "../../src/sim/commands.js";
import type { SimEvent } from "../../src/sim/events.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import type { ControlIntent } from "../../src/sim/flight/controller.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../src/sim/npc/stats.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { createWorldView } from "../../src/sim/world/view-impl.js";
import type { WorldView } from "../../src/sim/world/view.js";
import type { World } from "../../src/sim/world/world.js";
import { laveDockGeometry } from "./dock-pose.js";
import { laveFixture } from "./lave.js";
import { playerInFlight, scoopOptions } from "./scoop-scenario.js";

const { layout, config } = laveFixture();

/** No input but a jettison request. */
export const JETTISON: ControlIntent = { ...ZERO_INTENT, jettison: true };

/** No input but the fire key. */
export const FIRE: ControlIntent = { ...ZERO_INTENT, fire: true };

/** The app's step options for a ship without scoops, the dock geometry included. */
export function jettisonOptions(): StepOptions {
  return {
    ...scoopOptions({ working: false, capacityPods: 20 }),
    dock: laveDockGeometry(),
  };
}

/** The player's part of a scene. */
export interface JettisonScene {
  readonly player: FlightState;
  readonly world: World;
  readonly combat: PlayerCombatState;
  readonly options: StepOptions;
}

/** One tick of the whole simulation with `intent`. */
export function stepJettison(
  scene: JettisonScene,
  intent: ControlIntent = ZERO_INTENT,
  commands: readonly Command[] = [],
): SimEvent[] {
  return stepSim(
    scene.player,
    scene.world,
    layout,
    config,
    intent,
    commands,
    DT,
    scene.options,
    scene.combat,
  );
}

/** A fresh view of `world` with the player of the scenes in flight. */
export function sceneView(
  world: World,
  player: FlightState = playerInFlight(),
): WorldView {
  return createWorldView(world, player, layout, PLAYER_COLLISION_RADIUS_M);
}

/** The pods thrown out among `events`, in order. */
export function ejected(
  events: readonly SimEvent[],
): Extract<SimEvent, { kind: "podEjected" }>[] {
  return events.filter((event) => event.kind === "podEjected");
}
