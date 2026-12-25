// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The trees that read Oolite's odometer (AI-04; Phase 23.1 plan 23.1-08,
 * OQ6 decided round 1 2026-12-04, REVIEWS Q4 adopted 3:0).
 *
 * Oolite keeps `GLfloat distanceTravelled` on every entity, zero at creation
 * (`Entity.h:128`), and adds each step's `delta_t * flightSpeed` in
 * `moveForward:` (`Entity.m:796-800`, called from `ShipEntity.m:5843`). Only
 * three priority-AI functions read it: `conditionPatrolIsOver`
 * (`oolite-priorityai.js:2698-2707`), `waypointsWitchpointPatrol`
 * (`:6637-6645`) and `conditionMissileOutOfFuel` (`:2687-2695`). Wegolite
 * accumulates the odometer, as a float32, only for a ship whose tree is in
 * `ODOMETER_TREES` (`../../npc/flight.ts`), so every other ship keeps 0, which
 * the hash and the snapshot omit, and no pinned hash moves.
 *
 * The odometer counts from AI creation, which is spawn for every populated
 * ship, while Oolite's counts from spawn for every ship. The two agree only
 * because no ship changes tree after its AI is created: `createPriorityAi`
 * names the tree, and a tree start's `setPriorities` names that same tree.
 * `tests/guards/odometer-readers.test.ts` enforces both rules, and fails when
 * a later change would move a ship onto a reader tree mid-life (it would start
 * from 0 where Oolite's odometer already counts its whole flight).
 *
 * The readers are the interceptor trees whose start branch patrols (plan
 * 23.1-15), the patrolling law trees (plan 25-10) and the missile's, which ends
 * it when its range is spent (`oolite-missileAI.js:52`, plan 35-09). The
 * interceptor's `local` and `away` branches of both role branches reach
 * `conditionPatrolIsOver` (`oolite-pirateInterceptorAI.js:123`, `:158`); its
 * `outbound` and `home` branches do not. The police list has it in both patrol
 * branches (`oolite-policeAI.js:133`, `:172`), so all three police trees read,
 * and the hunter reads it in its hunting mission
 * (`oolite-bountyHunterAI.js:113`, `oolite-priorityai.js:6248`). Every other
 * tree reaches no reader. The guard asserts this list equals the set of trees
 * that reach a reader.
 */

import type { AiComponent } from "../types.js";
import { isPriorityBuilt, readSlot } from "./state.js";
import type { TreeId } from "./trees.js";

/** The tree ids whose ships accumulate the odometer, frozen. */
export const ODOMETER_TREES: readonly TreeId[] = Object.freeze([
  "pirate-interceptor-local",
  "pirate-interceptor-away",
  "pirate-aegis-raider-local",
  "pirate-aegis-raider-away",
  "police",
  "police-station-patrol",
  "police-witchpoint-patrol",
  "hunter",
  "missile",
]);

/**
 * True when `ai` is a priority AI (`isPriorityBuilt`: its own `tree` slot is
 * a string) whose tree is in `ODOMETER_TREES`; false for no AI, another AI
 * module or any other tree.
 */
export function readsOdometer(ai: AiComponent | null): boolean {
  if (ai === null || !isPriorityBuilt(ai)) return false;
  const tree = readSlot(ai.params, "tree");
  return tree !== null && ODOMETER_TREES.some((id) => id === tree);
}
