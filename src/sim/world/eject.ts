// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * One cargo pod thrown out of a ship (Phase 24, D-03): Oolite's
 * `dumpItem:` (`ShipEntity.m:10903-10990`, pin 7437f22), shared by the player's
 * jettison (`../combat/jettison.ts`) and the NPC dumps (`./npc-dump.ts`).
 *
 * - The pod starts at the dumper's eject point, pushed along its own direction
 *   until it is clear of the dumper's bounding box grown by the pod's collision
 *   radius (`:10941-10943`, `clearOfBox`).
 * - It leaves at 100 m/s along the rotated start, each world axis jittered by
 *   `(randf() - randf()) / 100` (`:10950-10952`), on top of the dumper's forward
 *   axis times its flight speed (`:10954`). The dumper's own drift velocity is
 *   not part of it.
 * - It is true cargo, so it tumbles: its orientation is `quaternion_set_random`
 *   (`:10966`, `randomQuaternion`), as for every released piece. The roll and
 *   pitch rates (`:10964-10965`) are not drawn, because the render layer derives
 *   the tumble from the orientation (FIDELITY E-86); the ejecta temperature
 *   (`:10974`) is not drawn either (FIDELITY E-353).
 * - The six jitter draws and then the four of the orientation come from a
 *   stateless "eject" fork per dumper and tick, so a dump moves no stored stream.
 *
 * The point, the box and the start are in Wegolite's local axes (Oolite's with
 * z negated); the mirror of both leaves the push mirrored, so it is the same
 * port.
 *
 * Messages (D-03b): once the pod is out, every ship the dumper scans hears
 * `cargoDumpedNearby` (`broadcastDump`), which is how a pirate counts what it is
 * paid. `dumpCargoItem` first runs `[self broadcastAIMessage:@"CARGO_DUMPED"]`
 * (`:10893`). That is a message of the plist state machines with no priority-AI
 * handler and no name in `AI_EVENT_NAMES`, so it is not posted, as
 * `../npc/target.ts` does not post `TARGET_LOST`.
 *
 * A world too full for another piece refuses the throw before anything is drawn
 * or moved (`debrisAdmitted`). Oolite removes and announces the pod first and
 * loses it at its cap (FIDELITY E-354).
 *
 * Total: content that is not usable makes the spawn refuse, and a refusal
 * changes nothing; no function here throws.
 */

import type { HoldPod } from "../economy/cargo.js";
import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { add, length, normalizeVec, rotate, scale, sub, vec } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import {
  clampDebrisVelocity,
  debrisAdmitted,
  spawnCargoPiece,
} from "./debris.js";
import type { DebrisModel } from "./debris.js";
import type { Entity } from "./entity.js";
import { PLAYER_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import { randomQuaternion } from "./placement.js";
import type { WorldView } from "./view.js";
import { postAiEvent } from "./world.js";
import type { World } from "./world.js";

/** `eject_speed` for cargo, m/s (`ShipEntity.m:10915`). */
export const CARGO_EJECT_SPEED = 100;

/**
 * The player Cobra's `aft_eject_position` (`shipdata.plist`,
 * `oolite_template_cobra3`) in Wegolite's axes. A literal because `src/sim` may
 * not import the catalogue; `tests/contract/player-eject-position.test.ts` pins
 * it to the compiled player ship.
 */
export const PLAYER_AFT_EJECT_POSITION: Vec3 = Object.freeze(
  vec(0, -13.25, 23.8),
);

/** Local forward: the nose points along -Z. */
const FORWARD = vec(0, 0, -1);

/** The ship a pod leaves: the player, held beside the store, or an NPC. */
export type EjectDumper =
  | { readonly kind: "player"; readonly flight: FlightState }
  | { readonly kind: "npc"; readonly entity: Entity };

/** Where and as what a pod leaves its ship. */
export interface EjectSource {
  /** The dumper's eject point in Wegolite's local axes. */
  readonly position: Vec3;
  /** The dumper's bounding box in Wegolite's local axes. */
  readonly box: { readonly min: Vec3; readonly max: Vec3 };
  /** The pod model (`DebrisContent.pod`); its radius is Oolite's `jcr`. */
  readonly model: DebrisModel;
  /** The dumper's mass in kg, which its reaction divides by. */
  readonly mass: number;
}

/** What `dumpItem:` reads of the dumper. */
interface DumperMotion {
  readonly id: EntityId;
  readonly position: Vec3;
  readonly orientation: Quat;
  readonly speed: number;
}

function motionOf(dumper: EjectDumper): DumperMotion {
  if (dumper.kind === "npc") return dumper.entity;
  const { position, orientation, speed } = dumper.flight;
  return { id: PLAYER_ID, position, orientation, speed };
}

/** Whether `p` is strictly inside `box` grown by `margin` on every side. */
function insideGrownBox(
  p: Vec3,
  box: EjectSource["box"],
  margin: number,
): boolean {
  return (
    p.x > box.min.x - margin &&
    p.x < box.max.x + margin &&
    p.y > box.min.y - margin &&
    p.y < box.max.y + margin &&
    p.z > box.min.z - margin &&
    p.z < box.max.z + margin
  );
}

/**
 * The eject point pushed out of the dumper's bounding box (`ShipEntity.m:
 * 10938-10943`): steps of the pod's radius along the point's own direction
 * while it is inside the box grown by that radius. A walk through the grown box
 * is no longer than its diagonal, which bounds the steps. A point at the origin
 * has no direction (Oolite's loop would not end) and is used as it is, as is
 * one whose radius or box gives no finite, positive step count.
 */
function clearOfBox({ position, box, model }: EjectSource): Vec3 {
  const jcr = model.radius;
  const step = scale(normalizeVec(position), jcr);
  const diagonal = length(sub(box.max, box.min)) + 2 * Math.sqrt(3) * jcr;
  const maxSteps = Math.ceil(diagonal / jcr) + 1;
  if (length(step) === 0 || !Number.isFinite(maxSteps)) return position;
  let start = position;
  for (let i = 0; i < maxSteps && insideGrownBox(start, box, jcr); i += 1) {
    start = add(start, step);
  }
  return start;
}

/**
 * Push `dumper` back from a pod thrown along `direction`: `-eject_speed * [jetto
 * mass] / [self mass]` (`ShipEntity.m:10916`, `:10955`), into the player's drift
 * or the NPC's velocity. Masses that give no finite push move nothing.
 */
function recoil(
  dumper: EjectDumper,
  direction: Vec3,
  { model, mass }: EjectSource,
): void {
  const speed = (-CARGO_EJECT_SPEED * model.mass) / mass;
  if (!Number.isFinite(speed)) return;
  const push = scale(direction, speed);
  if (dumper.kind === "player") {
    const { flight } = dumper;
    flight.drift = clampDebrisVelocity(add(flight.drift, push));
  } else {
    const { entity } = dumper;
    entity.velocity = clampDebrisVelocity(add(entity.velocity, push));
  }
}

/**
 * Tell the ships `dumper` scans that it threw out `pod` (`ShipEntity.m:
 * 10894-10900`). The scan is `checkScannerIgnoringUnpowered`, so drifting pods
 * never take a ship's place among the 32 it reports. The player and a ship
 * without an AI have no script to hear it, as in `broadcastComms`.
 */
function broadcastDump(
  world: World,
  view: WorldView,
  dumper: EntityId,
  pod: EntityId,
): void {
  for (const to of view.scanner(dumper, true)) {
    if (to === view.playerId) continue;
    const recipient = world.store.get(to);
    if (recipient === undefined || recipient.ai === null) continue;
    postAiEvent(world, { to, name: "cargoDumpedNearby", a: pod, b: dumper });
  }
}

/**
 * Throw one pod out of `dumper` at `tick` (see the module comment). `pod` is
 * what it carries; undefined ejects an anonymous pod. Returns the spawned
 * entity, pushes the dumper back, queues the `podEjected` event and tells the
 * scanned ships, or returns undefined when the world is too full or the spawn
 * was refused (`spawnCargoPiece`), which changes nothing. `getView` gives the view the broadcast scans with; a refusal never
 * calls it.
 */
export function ejectPod(
  world: World,
  dumper: EjectDumper,
  pod: HoldPod | undefined,
  tick: number,
  source: EjectSource,
  getView: () => WorldView,
): Entity | undefined {
  if (!debrisAdmitted(world)) return undefined;
  const { id, position, orientation, speed } = motionOf(dumper);
  const offset = rotate(orientation, clearOfBox(source));
  const stream = createRngState(
    mix32(forkSeed(world.worldSeed, id, "eject"), tick >>> 0),
  );
  const jitter = (): number =>
    (rngNext(stream) - rngNext(stream)) / CARGO_EJECT_SPEED;
  const direction = add(
    normalizeVec(offset),
    vec(jitter(), jitter(), jitter()),
  );
  // After the jitter, as the C draws them.
  const tumble = randomQuaternion(stream);
  const spawned = spawnCargoPiece(
    world,
    source.model,
    {
      position: add(position, offset),
      orientation: tumble,
      velocity: clampDebrisVelocity(
        add(
          scale(rotate(orientation, FORWARD), speed),
          scale(direction, CARGO_EJECT_SPEED),
        ),
      ),
    },
    tick,
    pod,
  );
  if (spawned === undefined) return undefined;
  recoil(dumper, direction, source);
  world.podEjections.push({
    kind: "podEjected",
    pod: spawned.id,
    owner: id,
    commodity: spawned.podCommodity,
  });
  broadcastDump(world, getView(), id, spawned.id);
  return spawned;
}

/**
 * Move the queued `podEjected` events into `events`, in dump order, and empty
 * the queue (`stepWorld`, `drainAiEventsNow`), so it is empty at every tick
 * boundary.
 */
export function flushPodEjections(world: World, events: SimEvent[]): void {
  if (world.podEjections.length === 0) return;
  events.push(...world.podEjections);
  world.podEjections = [];
}
