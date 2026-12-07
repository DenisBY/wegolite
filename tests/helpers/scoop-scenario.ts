// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The scooping scenes (Phase 24, CBT-11, plan 24-07): the player in free flight
 * far from every body, facing -Z, with pods and plates around it, stepped
 * through the real `stepSim` with the app's collision stage on.
 */

import { aiSystemFactsFor } from "../../src/app/session/step-options.js";
import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import type { ScoopFitting } from "../../src/sim/combat/scoop.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { SimEvent } from "../../src/sim/events.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import { stepFlight } from "../../src/sim/flight/step.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { add, identity, vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { DEBRIS_MAX_ENERGY } from "../../src/sim/world/debris.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { spawnEntity } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { committedAiTrafficContent, galaxy0 } from "./ai-world.js";
import { commoditiesFixture } from "./commodities.js";
import { debrisFixture, FIXTURE_PLATE, FIXTURE_POD } from "./debris-fixture.js";
import { fullHullTable } from "./hull-table.js";
import { laveFixture } from "./lave.js";
import { realNpcFlightTable } from "./npc-flight.js";

const { layout, config, system } = laveFixture();
const HULLS = fullHullTable();
const NPC_FLIGHT = realNpcFlightTable();
const DEBRIS = debrisFixture();

/** Far from the station and the planet, so nothing mass-locks the player. */
export const FAR = vec(1e7, 0, 0);

/** Working scoops on a ship with room for `capacityPods`. */
export function workingScoop(capacityPods = 20): ScoopFitting {
  return { working: true, capacityPods };
}

/**
 * The app's step options for a ship with `scoop` (none when undefined);
 * `collisions` false leaves the collision stage out.
 */
export function scoopOptions(
  scoop: ScoopFitting | undefined = workingScoop(),
  collisions = true,
): StepOptions {
  return {
    npcFlight: NPC_FLIGHT,
    combat: {
      mounts: DEFAULT_LASER_MOUNTS,
      debris: DEBRIS,
      ...(collisions ? { hulls: HULLS, collisions: true } : {}),
      ...(scoop === undefined ? {} : { scoop }),
    },
  };
}

/**
 * The app's options with the NPC kinds' scoops and holds, and a player with
 * `scoop`, which does not work by default.
 */
export function npcScoopOptions(
  scoop: ScoopFitting = { working: false, capacityPods: 20 },
): StepOptions {
  const { ai } = committedAiTrafficContent();
  if (ai === undefined) throw new Error("the content has no AI facts");
  return {
    ...scoopOptions(scoop),
    aiSystem: aiSystemFactsFor(system, {
      galaxy: galaxy0(),
      commodities: commoditiesFixture(),
      roleCategories: ai.roleCategories,
      shipKinds: ai.shipKinds,
    }),
  };
}

/** A player launched, skipped to flight, at `FAR`, facing -Z at `speed` m/s. */
export function playerInFlight(speed = 0): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  state.position = FAR;
  state.orientation = identity();
  state.speed = speed;
  return state;
}

/** What a spawned piece carries; a pod of 1 t of Food at rest by default. */
export interface PieceInit {
  readonly model?: "pod" | "plate";
  readonly commodity?: string;
  readonly amount?: number;
  readonly velocity?: Vec3;
}

/** A pod or plate at `offset` from `FAR` (-z is ahead, -y is below). */
export function spawnPiece(
  world: World,
  offset: Vec3,
  init: PieceInit = {},
): Entity {
  const model = init.model === "plate" ? FIXTURE_PLATE : FIXTURE_POD;
  const result = spawnEntity(
    world,
    {
      kind: "cargo",
      specKey: model.key,
      scanClass: "CLASS_CARGO",
      position: add(FAR, offset),
      orientation: identity(),
      radius: model.radius,
      maxEnergy: DEBRIS_MAX_ENERGY,
      velocity: init.velocity ?? vec(0, 0, 0),
      podCommodity: init.commodity ?? "food",
      podAmount: init.amount ?? 1,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** One tick of the whole simulation with no input. */
export function stepScene(
  player: FlightState,
  world: World,
  combat: PlayerCombatState,
  options: StepOptions,
): SimEvent[] {
  return stepSim(
    player,
    world,
    layout,
    config,
    ZERO_INTENT,
    [],
    DT,
    options,
    combat,
  );
}

/** The scoop events among `events`, in order. */
export function scooped(
  events: readonly SimEvent[],
): Extract<SimEvent, { kind: "cargoScooped" }>[] {
  return events.filter((event) => event.kind === "cargoScooped");
}
