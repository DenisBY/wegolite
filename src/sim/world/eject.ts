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
 * An escape capsule leaves by the same routine (`launchCapsule`, Phase 32):
 * `dumpItem:`'s branch for a pod with a crew (`:10958-10961`), which points the
 * pod away from the ship instead of letting it tumble.
 *
 * A scooped capsule thrown out of a hold (D-10, plan 32-11) takes that branch
 * too. Oolite keeps the scooped capsule as the ship itself in the hold; Wegolite
 * keeps its crew on the hold entry (`HoldPod.crew`), so `ejectPod` rebuilds the
 * ship from the entry: for a pod with a crew it launches the capsule model the
 * caller adds to the source (`EjectSource.capsule`) through `launchCapsule`,
 * with the same `eject` fork for the jitter and no tumble draws. The capsule
 * gets a fresh shuttle AI and no owner: `dumpItem:` exits the suspended state
 * machine and sets `setOwner:jetto` (`:10977-10983`), and `NO_ENTITY` is
 * Wegolite's self-owner (`./formation.ts`). Being a jettison, it then sends the
 * `podEjected` event and the cargo-dumped broadcast of `dumpCargoItem:`
 * (`:10891-10900`), as for any pod. A salvager destroyed with a scooped capsule
 * aboard releases it through `releaseCrewedCapsule` (`releaseCargoPodsDebris`,
 * `:7863-7873`), at the scatter pose of `./debris.ts`, not at an eject point.
 *
 * Total: content that is not usable makes the spawn refuse, and a refusal
 * changes nothing; no function here throws.
 */

import { createShuttleAi } from "../ai/priority.js";
import type { AiComponent } from "../ai/types.js";
import type { HoldPod } from "../economy/cargo.js";
import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import {
  add,
  dot,
  length,
  normalizeVec,
  quat,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import type { RngState } from "../rng.js";
import { spawnCapsule } from "./capsule.js";
import type { CapsuleModel } from "./capsule.js";
import type { CrewRecord } from "./crew.js";
import {
  clampDebrisVelocity,
  debrisAdmitted,
  spawnCargoPiece,
} from "./debris.js";
import type { DebrisModel, Scatter } from "./debris.js";
import type { Entity } from "./entity.js";
import { NO_ENTITY, PLAYER_ID } from "./ids.js";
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
  /**
   * The escape capsule model (`DebrisContent.capsule`, plan 32-11): the model
   * of a pod with a crew, which leaves as a capsule (`ejectPod`'s crew branch),
   * and then its radius is the push's `jcr`. Absent, a pod with a crew is
   * refused.
   */
  readonly capsule?: CapsuleModel;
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
 * 10938-10943`; a missile's launch point the same way, `:10626-10630`,
 * `./missile-launch.ts`): steps of `radius`, that of what leaves, along the
 * point's own direction while it is inside the box grown by that radius. A walk
 * through the grown box is no longer than its diagonal, which bounds the steps.
 * A point at the origin has no direction (Oolite's loop would not end) and is
 * used as it is, as is one whose radius or box gives no finite, positive step
 * count.
 */
export function clearOfBox({
  position,
  box,
  radius: jcr,
}: Pick<EjectSource, "position" | "box"> & { readonly radius: number }): Vec3 {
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
 *
 * A pod with a crew (a scooped capsule, D-10) leaves as an escape capsule
 * through `launchCapsule` with `source.capsule`, a fresh shuttle AI and no
 * owner, then sends the same event and broadcast; without `source.capsule` it
 * is refused before anything is drawn.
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
  const crew = pod?.crew;
  if (crew !== undefined && source.capsule === undefined) return undefined;
  const { id, position, orientation, speed } = motionOf(dumper);
  const stream = createRngState(
    mix32(forkSeed(world.worldSeed, id, "eject"), tick >>> 0),
  );
  if (crew !== undefined && source.capsule !== undefined) {
    // `dumpItem:`'s crew branch: the six jitter draws of the same fork, no
    // tumble, a fresh shuttle AI due on the next tick and the self-owner.
    const capsule = launchCapsule(
      world,
      dumper,
      source,
      crew,
      source.capsule,
      tick,
      stream,
      createShuttleAi(tick + 1),
      NO_ENTITY,
    );
    if (capsule === undefined) return undefined;
    announceDump(world, getView, id, capsule);
    return capsule;
  }
  const offset = rotate(
    orientation,
    clearOfBox({ ...source, radius: source.model.radius }),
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
  announceDump(world, getView, id, spawned);
  return spawned;
}

/**
 * Queue the `podEjected` event of `spawned`, thrown out by `dumper`, and tell
 * the ships the dumper scans (`broadcastDump`).
 */
function announceDump(
  world: World,
  getView: () => WorldView,
  dumper: EntityId,
  spawned: Entity,
): void {
  world.podEjections.push({
    kind: "podEjected",
    pod: spawned.id,
    owner: dumper,
    commodity: spawned.podCommodity,
  });
  broadcastDump(world, getView(), dumper, spawned.id);
}

/**
 * The dot product of the nose and the eject direction below which the two count
 * as antiparallel: the threshold of `quatFromUnitVectors` (`../math.ts`), so
 * its own fallback, a half turn about another axis, is never reached from
 * `capsuleOrientation`.
 */
const ANTIPARALLEL_DOT = -0.999999;

/**
 * A launched capsule's orientation: its nose along the unit eject direction
 * `normal` (`ShipEntity.m:10958-10961`).
 *
 * Oolite sets `quaternion_rotation_between(v_eject_normal, kBasisZVector)`. An
 * Oolite orientation takes world vectors to model vectors, so that rotation
 * puts the pod's model +Z, its forward, along the eject normal. Wegolite's
 * orientation takes local vectors to world vectors and its forward is local -Z
 * (`FORWARD`; `LOCAL_FORWARD` of `../combat/ledger.ts`), so the same pose is
 * the rotation of `FORWARD` onto `normal`.
 *
 * For a direction antiparallel to the nose Oolite returns
 * `make_quaternion(0, 1, 0, 0)` (`OOQuaternion.m:224-226`), the half turn about
 * the X axis, which the mirror of z leaves a half turn about X: the capsule is
 * upside down, its nose still along the direction. Oolite takes that branch
 * only at exactly antiparallel in single precision; here every direction within
 * `ANTIPARALLEL_DOT` of it does, less than a tenth of a degree away.
 */
function capsuleOrientation(normal: Vec3): Quat {
  if (dot(FORWARD, normal) < ANTIPARALLEL_DOT) return quat(0, 1, 0, 0);
  return quatFromUnitVectors(FORWARD, normal);
}

/**
 * Launch one escape capsule with `crew` out of `dumper` at `tick`: the crew
 * branch of `dumpItem:` (`ShipEntity.m:10906-10988`), the one launch every
 * caller shares (the abandonment of `./abandon.ts`; the relaunch of a capsule
 * out of a hold, plan 32-11).
 *
 * - The debris gate is asked first, before any draw (`debrisAdmitted`), as in
 *   `ejectPod`; a caller that tested it earlier in the tick is answered the
 *   same way, since every spawn in between is already in the store.
 * - The capsule starts at the dumper's eject point pushed clear of its box by
 *   the capsule's radius (`source`, `clearOfBox` with `model`), and leaves at
 *   100 m/s along the rotated start, each world axis jittered by
 *   `(randf() - randf()) / 100`, on top of the dumper's forward axis times its
 *   flight speed (`:10941-10954`): `ejectPod`'s motion. The six jitter draws
 *   come from `stream`, the caller's open stream; no stored stream moves.
 * - It does not tumble: its nose points along the unjittered start
 *   (`capsuleOrientation`), so no orientation is drawn.
 * - `ai` and `owner` are the caller's: Oolite gives the pod its shuttle script
 *   and its owner in `launchPodWithCrew:` (`:2063-2066`), before `dumpItem:`.
 *   This function never builds an AI record.
 * - The capsule carries one unit of slaves (`spawnCapsule`, `:2064`) and has
 *   temperature 0: the ejecta temperatures of `:2063` and `:10974` are not
 *   drawn (FIDELITY E-353).
 * - The dumper is pushed back by the capsule's momentum (`recoil`, `:10955`).
 * - No `podEjected` event and no `cargoDumpedNearby`: `dumpItem:` has neither;
 *   the broadcast belongs to `dumpCargoItem` (`:10893-10900`), which a capsule
 *   never passes through.
 *
 * Returns the spawned capsule, or undefined when the world is too full or the
 * spawn was refused, which draws nothing more and changes nothing.
 */
export function launchCapsule(
  world: World,
  dumper: EjectDumper,
  source: Pick<EjectSource, "position" | "box" | "mass">,
  crew: CrewRecord,
  model: CapsuleModel,
  tick: number,
  stream: RngState,
  ai: AiComponent | null,
  owner: EntityId,
): Entity | undefined {
  if (!debrisAdmitted(world)) return undefined;
  const { position, orientation, speed } = motionOf(dumper);
  const from: EjectSource = { ...source, model };
  const offset = rotate(
    orientation,
    clearOfBox({ ...from, radius: from.model.radius }),
  );
  const normal = normalizeVec(offset);
  const jitter = (): number =>
    (rngNext(stream) - rngNext(stream)) / CARGO_EJECT_SPEED;
  const direction = add(normal, vec(jitter(), jitter(), jitter()));
  const id = spawnCapsule(world, model, {
    position: add(position, offset),
    orientation: capsuleOrientation(normal),
    velocity: clampDebrisVelocity(
      add(
        scale(rotate(orientation, FORWARD), speed),
        scale(direction, CARGO_EJECT_SPEED),
      ),
    ),
    tick,
    crew,
    ownerId: owner,
    temperature: 0,
    ai,
  });
  if (id === NO_ENTITY) return undefined;
  recoil(dumper, direction, from);
  return world.store.get(id);
}

/**
 * Release a scooped escape capsule with `crew` from a destroyed salvager's
 * hold at `tick` (D-10, plan 32-11): `releaseCargoPodsDebris`
 * (`ShipEntity.m:7814-7879`), which releases the capsule entity itself at the
 * scatter position, velocity and random orientation every surviving entry gets
 * (`piece`, drawn by `./debris.ts`), sets `CLASS_CARGO`, restores its AI and
 * makes it its own owner (`:7863-7873`). Here it is spawned through
 * `spawnCapsule` (which asks `debrisAdmitted` first) with the model's
 * `CLASS_CARGO`, a copy of `crew`, a fresh shuttle AI due on the next tick,
 * `NO_ENTITY` as the self-owner and temperature 0 (the ejecta temperature is
 * not drawn, FIDELITY E-353). Not `launchCapsule`: there is no eject point.
 *
 * `killShip` hands this to `releaseDebris` (`./kill.ts`), so `./debris.ts`
 * imports neither this module nor `./capsule.ts`. Returns the capsule, or
 * undefined when the spawn was refused, which changes nothing.
 */
export function releaseCrewedCapsule(
  world: World,
  model: CapsuleModel,
  crew: CrewRecord,
  piece: Scatter,
  tick: number,
): Entity | undefined {
  const id = spawnCapsule(world, model, {
    position: piece.position,
    orientation: piece.orientation,
    velocity: piece.velocity,
    tick,
    crew,
    ownerId: NO_ENTITY,
    temperature: 0,
    ai: createShuttleAi(tick + 1),
  });
  return id === NO_ENTITY ? undefined : world.store.get(id);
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
