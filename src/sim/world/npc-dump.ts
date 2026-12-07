// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC throws pods out of its hold (LAW-06, Phase 24 D-08, plan 24-12):
 * Oolite's `dumpCargoItem:` with no preferred good (`ShipEntity.m:10866-10901`,
 * pin 7437f22), through the same `ejectPod` as the player's jettison.
 *
 * - The pod is index 0 of the hold. It is read first (`npcHoldFront`) and taken
 *   out only when its entity exists (`npcHoldCommitDump`), so a world too full
 *   for another piece leaves the hold and the hash as they were and tells
 *   nobody (FIDELITY E-354).
 * - It leaves from the kind's `aft_eject_position`, or from one pod radius
 *   behind the bounding box when the kind has none (`:10930-10936`).
 *
 * This is a module of its own, not part of `npc-hold.ts`, so that the hold does
 * not import the ejection (`tests/guards/import-cycles.test.ts`).
 */

import { wegoliteShipBox } from "../dock/corridor.js";
import { vec } from "../math.js";
import { statsFor } from "../npc/stats.js";
import type { NpcStepFacts } from "../npc/stats.js";
import { hullMassOf, hullOf } from "./debris.js";
import { ejectPod } from "./eject.js";
import type { Entity } from "./entity.js";
import { npcHoldCommitDump, npcHoldFront } from "./npc-hold.js";
import type { WorldView } from "./view.js";
import type { World } from "./world.js";

/**
 * Throw the front pod of `entity`'s hold out at `tick`. Returns the pod, or
 * undefined, changing nothing, when the hold is empty, the world is too full,
 * or the step has no debris content or no hull record for the ship.
 */
export function dumpOneNpcPod(
  world: World,
  entity: Entity,
  tick: number,
  npc: NpcStepFacts | undefined,
  getView: () => WorldView,
): Entity | undefined {
  const content = npc?.debris;
  if (content === undefined) return undefined;
  const hull = hullOf(content, entity.specKey);
  const mass = hullMassOf(hull);
  if (hull === undefined || mass === undefined) return undefined;
  const front = npcHoldFront(world, entity, content);
  if (front === undefined) return undefined;

  const model = content.pod;
  const box = wegoliteShipBox(hull.boundingBox);
  const position =
    statsFor(npc?.flight, entity.specKey).aftEjectPosition ??
    vec(0, 0, box.max.z + model.radius);
  const pod = ejectPod(
    world,
    { kind: "npc", entity },
    front ?? undefined,
    tick,
    { position, box, model, mass },
    getView,
  );
  if (pod !== undefined) npcHoldCommitDump(entity);
  return pod;
}
