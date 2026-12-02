// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The composed simulation step (FOUND-11, D-14).
 *
 * `stepSim` is the one function the session calls per fixed step: it runs the
 * unchanged `stepFlight` first and then `stepWorld`. The world side mutates
 * the `FlightState` in two places only, both inside `resolveShots`: the
 * collision stage (`./combat/collide.ts`, CBT-18, D-01), which writes the
 * player's `drift` and `position` when the player's hull touches a ship, pod
 * or plate (only with the app's `CombatOptions.collisions` opt-in), and the
 * explosion blast (`./world/debris.ts`, D-03), whose push on the in-flight
 * player is added to its `drift` after the tick's kills (only with debris
 * content). The world
 * enters `stepFlight` read-only, as a ship field (WORLD-10): mass lock and
 * jump blockage count the NPC ships, and `stepFlight` never mutates the
 * world.
 */

import { AI_REGISTRY } from "./ai/registry.js";
import { stationContactByOctree } from "./combat/collide.js";
import { dockScrapeRecords } from "./combat/dock-scrape.js";
import { resolveShots, stepPlayerCombat } from "./combat/step.js";
import type { ShotRequest } from "./combat/step.js";
import type { PlayerCombatState } from "./combat/state.js";
import type { Command } from "./commands.js";
import type { SimEvent } from "./events.js";
import type { FlightConfig } from "./flight/config.js";
import type { ControlIntent } from "./flight/controller.js";
import type { FlightState } from "./flight/state.js";
import { stepFlight } from "./flight/step.js";
import type { StepOptions } from "./flight/step.js";
import type { NpcStepFacts } from "./npc/stats.js";
import { NO_ENTITY } from "./world/ids.js";
import type { SystemLayout } from "./world/layout.js";
import { createShipField } from "./world/ship-field.js";
import { stepWorld } from "./world/step.js";
import type { World } from "./world/world.js";

/**
 * One fixed step: `stepFlight`, then, only when a combat state is passed,
 * `stepPlayerCombat`, then, only when a world is passed, the player is
 * launching or in flight after the flight step, and the flight events hold no
 * `hyperspaceJumped`, `stepWorld`, then `resolveShots`. Returns the flight
 * events followed by the combat pre-world events, the world events and the
 * resolution events.
 *
 * Jump-step rule (PROJECT.md Key Decisions row (h)): on the step that emits
 * `hyperspaceJumped` the player has already moved to the destination while
 * `layout` is still the origin's, and the arrival replaces the world right
 * after the step, so the old world is not stepped on that tick. The rule is
 * deterministic and identical at every frame cadence, because it reads only
 * the step's own events.
 *
 * `resolveShots` gets the layout too: the AI events the kills post are delivered
 * at once, before the tick's second commit (`drainAiEventsNow`, FOUND-19), and
 * that drain builds a world view over the layout.
 *
 * Ship field: when a world is passed, one `ShipField` is built from it before
 * the flight step, so the flight step sees the world as it stood at the end of
 * the previous tick (the world is stepped after the flight step). The field is
 * read-only and is built once per tick.
 *
 * Slot damage (DOCK-09): each `scrape` flight event of the tick becomes one
 * `"scrape"` record from the main station (`dockScrapeRecords`), passed to
 * `resolveShots`, which applies it after the collision records. It needs no
 * world and no hull table.
 *
 * Combat (CBT-04 to CBT-07, DOCK-10): the optional trailing `combat` state is
 * the player's views, lasers, shields and energy. A caller that passes none
 * has no player combat step (no lasers, shields or ident lock). Shots are
 * queued before the world step and resolved after it, so a hit lands at one
 * fixed point of the tick and `stepWorld` always sees the energy of the
 * previous tick (RESEARCH A6). The shots are resolved against the world only
 * when the world was stepped this tick, and then whether or not `combat` was
 * passed: the NPC shots, the ledger, the kills, the immediate AI drain and the
 * second `commitWorld` never depend on the player's combat state.
 */
export function stepSim(
  player: FlightState,
  world: World | undefined,
  layout: SystemLayout,
  config: FlightConfig,
  intent: ControlIntent,
  commands: readonly Command[],
  dt: number,
  options?: StepOptions,
  combat?: PlayerCombatState,
): SimEvent[] {
  // A dead player freezes the simulation (D-01): no field, tick or hash moves.
  if (player.mode === "dead") return [];
  const ships =
    world === undefined
      ? undefined
      : createShipField(world, options?.hyperspace?.shipMasses);
  // The player's station contact (Phase 22.2, D-04, D-05, D-05a): the collision
  // stage's whenever both hulls are loaded and this tick has a world and a
  // combat state (the conditions under which the stage holds the player);
  // otherwise the dock contact box answers.
  const stationOctree =
    world !== undefined &&
    combat !== undefined &&
    stationContactByOctree(options, layout);
  const events = stepFlight(
    player,
    layout,
    config,
    intent,
    commands,
    dt,
    options,
    ships,
    { stationOctree },
  );
  const flightEvents = [...events];
  // The slot's band damage (DOCK-09, D-05): one record per band tick, read
  // from the speed the band tick had, before any later stage can touch it.
  const stationScrapes = dockScrapeRecords(flightEvents, player, layout, dt);

  let shots: ShotRequest[] = [];
  if (combat !== undefined) {
    const stepped = stepPlayerCombat(
      combat,
      player,
      intent,
      commands,
      flightEvents,
      options,
      dt,
    );
    events.push(...stepped.events);
    shots = stepped.shots;
  }

  let worldStepped = false;
  let facts: NpcStepFacts | undefined;
  if (
    world !== undefined &&
    (player.mode === "launching" || player.mode === "inFlight") &&
    !flightEvents.some((event) => event.kind === "hyperspaceJumped")
  ) {
    facts = npcStepFactsFor(options, combat);
    events.push(...stepWorld(world, player, layout, dt, AI_REGISTRY, facts));
    worldStepped = true;
  }

  events.push(
    ...resolveShots(
      world,
      worldStepped,
      player,
      combat,
      shots,
      options,
      dt,
      layout,
      undefined,
      undefined,
      stationScrapes,
      facts,
    ),
  );
  return events;
}

/**
 * The facts `stepSim` hands to the world step and to the tick's immediate AI
 * drain, built once per stepped tick. Absent keys are omitted
 * (exactOptionalPropertyTypes), so a caller that supplies none of them builds
 * `{}` and every world steps as before.
 *
 * - `flight`, `masses`: the steering facts (`StepOptions.npcFlight`,
 *   `hyperspace.shipMasses`). The player's collision radius is the compiled
 *   constant, so no hull table is read here.
 * - `system`: `StepOptions.aiSystem` (Phase 23, plan 23-04; the app fills it in
 *   plan 23-24).
 * - `playerIdentTarget`: the player's locked ident target
 *   (`PlayerCombatState.identTarget` as `stepPlayerCombat` left it this tick),
 *   omitted when none is locked (`NO_ENTITY`) or when there is no combat state.
 *   Oolite's ident lock makes the locked ship the player's primary target
 *   (`PlayerEntity.m:3739-3746`), which the NPC AI reads.
 */
export function npcStepFactsFor(
  options: StepOptions | undefined,
  combat: PlayerCombatState | undefined,
): NpcStepFacts {
  const flight = options?.npcFlight;
  const masses = options?.hyperspace?.shipMasses;
  const system = options?.aiSystem;
  const identTarget = combat?.identTarget ?? NO_ENTITY;
  return {
    ...(flight === undefined ? {} : { flight }),
    ...(masses === undefined ? {} : { masses }),
    ...(system === undefined ? {} : { system }),
    ...(identTarget === NO_ENTITY ? {} : { playerIdentTarget: identTarget }),
  };
}
