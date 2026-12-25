// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The two ends a missile's AI can ask for (Phase 35, AI-06, CBT-22): a
 * detonation, Oolite's `dealEnergyDamage` followed by `explode`
 * (`oolite-priorityai.js:3787-3789`, `:5733-5770`), and an end without a blast,
 * `explode` alone. A request waits here (`World.missileEnds`) from the think or
 * the handler that makes it until `resolveShots` (`../combat/step.ts`) carries
 * it out in the same step, through the one damage ledger and the one kill path.
 *
 * In Oolite the missile's script deals the damage and explodes it before the
 * move of that frame, so blast, wreckage, push and explosion share one point.
 * Here the missile has moved by the time the ledger runs, up to 6.25 m. So an
 * end carries the pose from before the move, and the missile is put back to it
 * (`restoreMissilePose`): it dies in the same step in every case.
 *
 * The order of the tick, from a missile's request to the last commit. This is
 * the one place in the code where it is written down.
 *
 * In `stepWorld` (`./step.ts`):
 *
 * 1. Steering, in store order. Directly before a missile is steered its pose is
 *    kept in a map of the step. A missile whose AI was taken away by a fault
 *    asks here for an end without a blast.
 * 2. Drift, wreckage, self-destructs and dumps.
 * 3. AI events and thinks. A missile asks for its end from a think or a
 *    handler; its first request of the step wins.
 * 4. Departures. The docking capture takes in a missile that stands in the
 *    slot, but not one with an open end: a missile that has asked for its end
 *    ends, and the dock does not get it (`hasOpenEnd`, plan 35-13).
 * 5. `releasePending`, then `releaseMissiles`: the launch requests of the step
 *    become missiles, and their launch events are delivered. A new missile
 *    neither moves nor thinks nor collides in this step.
 * 6. Tracking curves, the proximity pass, the flushes, the sanitizer and the
 *    first commit.
 *
 * In `resolveShots` (`../combat/step.ts`):
 *
 * 7. Heat of burning ships and missiles, recharge, cooling, then the laser hits
 *    by ascending shooter id.
 * 8. The ends. An end whose missile is no longer a live entity is dropped.
 *    Every other missile that asked is first put back to its own end's pose;
 *    then, by ascending missile id, the blast records of an end with a blast
 *    and one `missileEnd` entry.
 * 9. The collisions. A missile that the entries of steps 7 and 8 have already
 *    destroyed (`missilesSpentBy`, `../combat/ledger.ts`) is no collider (plan
 *    35-13).
 * 10. The records that the caller hands in join the list, in this order: the
 *    contacts with the planet and the sun, the scrapes of the docking slot, the
 *    player's burning cabin. Only the joining happens here; all three were
 *    measured before `resolveShots` began (`stellarContacts` in `stepSim`,
 *    `../sim.ts`), so a contact is sampled at the pose after the move.
 * 11. The ledger, once, over the entries of steps 7 to 10 in this order. A
 *    blast whose missile is already lethal is skipped (Oolite's salvo rule);
 *    the shield side of a blast uses the two poses of the record.
 * 12. Reactions: the laser hits and near misses merged by ascending shooter id
 *    (`postCombatReactions`), then the blasts in ledger order (plan 35-10).
 *    Then the kills by ascending victim id with their credit, event, wreckage
 *    and push, the player's death, the last delivery of AI events, the second
 *    commit. A launch or an end requested in step 12 is cut off and dropped.
 *
 * Without a missile there is nothing to do here: the map of step 1 is never
 * created, both queues stay empty, the exception of step 4 is never asked, step
 * 8 sees the empty queue and adds nothing, and the set of step 9 is never built.
 *
 * Who sees which pose. Between its move and step 8 such a missile stands at the
 * pose after the move, like every missile in flight, and the views, the
 * station's launch cone, the proximity pass, the laser rays and the sample
 * behind step 10 see it there. From step 8 on everything sees the kept pose:
 * the other blasts of the step, with this missile as a victim, its kill, its
 * event, its wreckage and its push. An explosion earlier in the kills of step
 * 12 may still push it, so it is put back once more directly before its own.
 *
 * Total: no function here throws.
 */

import type { Quat, Vec3 } from "../math.js";
import type { Entity } from "./entity.js";
import type { EntityId } from "./ids.js";
import type { World } from "./world.js";

/** What the end of a missile reads of its pose, by value. */
export interface MissilePose {
  readonly position: Vec3;
  readonly orientation: Quat;
  /** Its flight speed along its nose. */
  readonly speed: number;
  /** What is left of its launch's drift (`Entity.velocity`). */
  readonly drift: Vec3;
}

/** One requested end. */
export interface MissileEnd {
  readonly id: EntityId;
  /** Whether it detonates; else it ends without a blast. */
  readonly blast: boolean;
  /** Where the missile stood before its move of the step. */
  readonly pose: MissilePose;
}

/** A copy of the pose `missile` has now. */
export function missilePoseOf(missile: Readonly<Entity>): MissilePose {
  return {
    position: { ...missile.position },
    orientation: { ...missile.orientation },
    speed: missile.speed,
    drift: { ...missile.velocity },
  };
}

/** Whether the missile `id` has asked for its end in the running step. */
export function hasOpenEnd(world: World, id: EntityId): boolean {
  return world.missileEnds.some((end) => end.id === id);
}

/**
 * Queue the end of `entity` at `pose`, which `missilePoseOf` copied. Nothing
 * happens for an entity that is no live missile, or that has asked already in
 * this step, so the queue is never longer than the store.
 */
export function requestMissileEnd(
  world: World,
  entity: Entity,
  blast: boolean,
  pose: MissilePose,
): void {
  if (entity.kind !== "missile" || entity.dead) return;
  if (hasOpenEnd(world, entity.id)) return;
  world.missileEnds.push({ id: entity.id, blast, pose });
}

/**
 * The ends asked for in this step, by ascending missile id, without those whose
 * missile has left the world or is dead; the queue is empty afterwards.
 */
export function takeMissileEnds(world: World): readonly MissileEnd[] {
  if (world.missileEnds.length === 0) return [];
  return world.missileEnds
    .splice(0)
    .filter(({ id }) => world.store.get(id)?.kind === "missile")
    .sort((a, b) => a.id - b.id);
}

/** Put the missile of `end` back to where it stood before its move. */
export function restoreMissilePose(world: World, end: MissileEnd): void {
  const missile = world.store.get(end.id);
  if (missile === undefined) return;
  const { position, orientation, speed, drift } = end.pose;
  missile.position = { ...position };
  missile.orientation = { ...orientation };
  missile.speed = speed;
  missile.velocity = { ...drift };
}
