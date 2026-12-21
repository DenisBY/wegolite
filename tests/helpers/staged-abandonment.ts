// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A staged NPC abandonment (Phase 32, plan 32-14, AI-10; shared since Phase
 * 33, plan 33-02): a real laser hit makes a trader of the populated Lave twin
 * abandon ship, so a test has a live escape capsule within a few steps.
 *
 * The fight is staged, not waited for: a pod-fitted trader of the twin is held
 * just above the abandonment threshold and a pirate is put astern of it, nose
 * on, already attacking, so its next laser shot is a hit that leaves the
 * trader below the threshold. The one thing searched is the 1-in-4 abandon
 * roll, which is keyed by the ship, the tick and the hit's ordinal: the
 * staging tick was stepped from 2 to 17 and the hits of ticks 8, 13, 15 and 18
 * passed the roll (2026-12-21, committed content, lifecycle epoch 1).
 * `ABANDON_TICK` is the first of them.
 */

import {
  PIRATE_TREE_IDS,
  TRADER_TREE_IDS,
} from "../../src/sim/ai/priority/trees.js";
import type { SimEvent } from "../../src/sim/events.js";
import {
  add,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import { npcStepFactsFor } from "../../src/sim/sim.js";
import { isEscapeCapsule } from "../../src/sim/world/capsule.js";
import { createShipControl } from "../../src/sim/world/control-impl.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { npcHasEscapePod } from "../../src/sim/world/pod-fit.js";
import { stepView } from "../../src/sim/world/view-impl.js";
import { treeOf } from "./ai-world.js";
import type { AiWorldTwin } from "./ai-world.js";

/** The tick whose hit passes the trader's abandon roll (see the header). */
export const ABANDON_TICK = 8;
/** The staged shot lands this many steps after the staging. */
export const STEPS_TO_HIT = 3;
/** The pirate's distance astern of the trader, in metres. */
export const ATTACK_RANGE = 600;
/** Oolite's abandonment threshold as a share of the full energy (`:11569`). */
export const ABANDON_ENERGY_SHARE = 0.125;

/** The trader that is hit and the pirate that hits it. */
export interface Fight {
  readonly victim: Entity;
  readonly attacker: Entity;
}

/** True when `ship` flies one of the priority trees `ids`. */
function fliesOneOf(ship: Entity, ids: readonly string[]): boolean {
  const tree = treeOf(ship);
  return typeof tree === "string" && ids.includes(tree);
}

/**
 * Step `twin` to `STEPS_TO_HIT` ticks before `hitTick`, then stage the fight:
 * the first pod-fitted trader gets its energy set one unit above the
 * abandonment threshold, and the first pirate is put `ATTACK_RANGE` astern of
 * it, nose on it, attacking it, with a think due on the next tick.
 */
export function stageFightForHitAt(twin: AiWorldTwin, hitTick: number): Fight {
  while (twin.state.tick < hitTick - STEPS_TO_HIT) twin.step();
  const { world } = twin;
  const shipKinds = twin.options.aiSystem?.shipKinds;
  const ships = world.store.live.filter(
    (entity) => entity.kind === "ship" && !entity.dead,
  );
  const victim = ships.find(
    (ship) =>
      fliesOneOf(ship, TRADER_TREE_IDS) &&
      npcHasEscapePod(world, ship, shipKinds),
  );
  const attacker = ships.find((ship) => fliesOneOf(ship, PIRATE_TREE_IDS));
  if (victim === undefined || attacker === undefined) {
    throw new Error("the twin has no pod-fitted trader or no pirate");
  }

  // Local -Z is forward, so +Z of the trader is astern of it.
  const astern = rotate(victim.orientation, vec(0, 0, 1));
  attacker.position = add(victim.position, scale(astern, ATTACK_RANGE));
  attacker.orientation = quatFromUnitVectors(
    vec(0, 0, -1),
    normalizeVec(sub(victim.position, attacker.position)),
  );
  const facts = npcStepFactsFor(twin.options, twin.combat);
  const view = stepView(
    world,
    twin.state,
    twin.layout,
    facts?.playerLaw,
    facts,
  );
  const control = createShipControl(world, attacker.id, twin.state.tick, view);
  control.setTarget(attacker.id, victim.id);
  control.perform(attacker.id, "ATTACK_TARGET");
  control.scheduleWake(attacker.id, 1);

  victim.energy = victim.maxEnergy * ABANDON_ENERGY_SHARE + 1;
  return { victim, attacker };
}

/** Take the `STEPS_TO_HIT` steps of a staged fight; the last step's events. */
export function stepToHit(step: () => SimEvent[]): SimEvent[] {
  let events: SimEvent[] = [];
  for (let taken = 0; taken < STEPS_TO_HIT; taken += 1) events = step();
  return events;
}

/** The hits `events` report on `victim`. */
export function hitsOn(
  victim: Entity,
  events: readonly SimEvent[],
): SimEvent[] {
  return events.filter(
    (event) => event.kind === "shipHit" && event.target === victim.id,
  );
}

/** The live escape capsules of `twin`'s world. */
export function capsulesOf(twin: AiWorldTwin): Entity[] {
  return twin.world.store.live.filter(
    (entity) => !entity.dead && isEscapeCapsule(entity),
  );
}
