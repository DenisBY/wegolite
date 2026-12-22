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
 * - A ship dumps only when more than 0.5 s passed since its last dump
 *   (`:10871`), and only a dump starts that time again (`:10987`).
 * - A front entry with a crew is a salvaged escape capsule (D-10, plan 32-11):
 *   it leaves as a capsule with the debris content's capsule model
 *   (`EjectSource.capsule`, `ejectPod`'s crew branch), from one capsule radius
 *   behind the box when the kind has no eject point; without that model the
 *   dump does nothing.
 *
 * A script asks for several pods at once, `dumpCargo(n)` (`OOJSShip.m:2157-2190`):
 * the first call is made now and every later one is queued 0.75 s after the one
 * before. `Entity.dumpDue` holds one tick per queued call, so a second request
 * adds to the first, and each call is made once, whether a pod leaves or not.
 * The calls of a ship that has left the world go with it (FIDELITY E-356).
 *
 * This is a module of its own, not part of `npc-hold.ts`, so that the hold does
 * not import the ejection (`tests/guards/import-cycles.test.ts`).
 */

import { TICKS_PER_SECOND } from "../ai/time.js";
import { CARGO_DUMP_SPACING_TICKS } from "../combat/jettison.js";
import { wegoliteShipBox } from "../dock/corridor.js";
import { vec } from "../math.js";
import { statsFor } from "../npc/stats.js";
import type { NpcStepFacts } from "../npc/stats.js";
import { hullMassOf, hullOf } from "./debris.js";
import { ejectPod } from "./eject.js";
import type { Entity } from "./entity.js";
import { MAX_NPC_DUMP_QUEUE } from "./limits.js";
import { npcHoldCommitDump, npcHoldFront } from "./npc-hold.js";
import type { WorldView } from "./view.js";
import type { World } from "./world.js";

/** The most pods one `dumpCargo` may ask for (`OOJSShip.m:2178-2182`). */
const MAX_NPC_DUMP_CALLS = 64;

/** The ticks between the calls of one `dumpCargo`: 0.75 s (`OOJSShip.m:2187`). */
const NPC_DUMP_INTERVAL_TICKS = 0.75 * TICKS_PER_SECOND;

/**
 * Throw the front pod of `entity`'s hold out at `tick`. Returns the pod, or
 * undefined, changing nothing, when the ship dumped at most 0.5 s ago, the hold
 * is empty, the world is too full, or the step has no debris content or no hull
 * record for the ship, or no capsule model for a front entry with a crew.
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
  const last = entity.lastDumpTick;
  if (last !== undefined && tick - last <= CARGO_DUMP_SPACING_TICKS) {
    return undefined;
  }
  const hull = hullOf(content, entity.specKey);
  const mass = hullMassOf(hull);
  if (hull === undefined || mass === undefined) return undefined;
  const front = npcHoldFront(world, entity, content);
  if (front === undefined) return undefined;

  const model = content.pod;
  const capsule = content.capsule;
  const crewed = front?.crew !== undefined;
  if (crewed && capsule === undefined) return undefined;
  // Oolite's `jcr` is the radius of what leaves (`ShipEntity.m:10922`).
  const leaving = crewed && capsule !== undefined ? capsule : model;
  const box = wegoliteShipBox(hull.boundingBox);
  const position =
    statsFor(npc?.flight, entity.specKey).aftEjectPosition ??
    vec(0, 0, box.max.z + leaving.radius);
  const pod = ejectPod(
    world,
    { kind: "npc", entity },
    front ?? undefined,
    tick,
    {
      position,
      box,
      model,
      ...(capsule === undefined ? {} : { capsule }),
      mass,
    },
    getView,
  );
  if (pod === undefined) return undefined;
  npcHoldCommitDump(entity);
  entity.lastDumpTick = tick;
  return pod;
}

/**
 * Throw `count` pods out of `entity`'s hold: one now and one every 0.75 s after
 * (`stepNpcDumps`). A count that is not an integer from 1 to
 * `MAX_NPC_DUMP_CALLS` does nothing. A queue that would pass
 * `MAX_NPC_DUMP_QUEUE` keeps its earliest calls.
 */
export function scheduleNpcDump(
  world: World,
  entity: Entity,
  count: number,
  tick: number,
  npc: NpcStepFacts | undefined,
  getView: () => WorldView,
): void {
  if (!Number.isInteger(count) || count < 1 || count > MAX_NPC_DUMP_CALLS) {
    return;
  }
  const later = Array.from(
    { length: count - 1 },
    (_, i) => tick + NPC_DUMP_INTERVAL_TICKS * (i + 1),
  );
  entity.dumpDue = [...entity.dumpDue, ...later]
    .sort((a, b) => a - b)
    .slice(0, MAX_NPC_DUMP_QUEUE);
  dumpOneNpcPod(world, entity, tick, npc, getView);
}

/**
 * Make every queued call that is due at `tick`, in ascending id. A call is used
 * up even when no pod leaves. Without debris content nothing can be thrown out,
 * and the queues stay as they are.
 */
export function stepNpcDumps(
  world: World,
  tick: number,
  npc: NpcStepFacts | undefined,
  getView: () => WorldView,
): void {
  if (npc?.debris === undefined) return;
  // The length snapshot: the pods thrown out here land behind it.
  const ships = world.store.live.length;
  for (let i = 0; i < ships; i += 1) {
    const entity = world.store.live[i];
    if (entity === undefined || entity.dead) continue;
    for (
      let due = entity.dumpDue[0];
      due !== undefined && due <= tick;
      due = entity.dumpDue[0]
    ) {
      entity.dumpDue = entity.dumpDue.slice(1);
      dumpOneNpcPod(world, entity, tick, npc, getView);
    }
  }
}
