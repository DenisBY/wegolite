// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Octree-against-octree contact over hulls and their subentities (CBT-18,
 * D-01, PD-01): a literal recursive port of Oolite's `doOctreesCollide`
 * (`ShipEntity.m:1878-1942`). It decides contact only; it applies nothing
 * (no damage, no push, no record). The collision stage at the end of this
 * file (`resolveCollisions`, plan 18-11; the buoys join in plan 18-18) calls
 * it once per pair whose bounding spheres overlap.
 *
 * D-01: contact is decided octree against octree with Oolite's own crude
 * prunes (`isHitByOctree`, `./octree.ts`), never by bounding spheres alone and
 * never by exact geometry. The caller does the sphere test first, as Oolite's
 * collision pass does; this function looks at the octrees only.
 *
 * The C, in order:
 *
 * 1. hull against hull (`:1895-1900`): the other's hull is hit, return it;
 * 2. each of the prime's subentities against the whole other, by calling
 *    itself with that subentity as prime (`:1902-1911`); any contact returns
 *    the other's hull;
 * 3. the prime against each of the other's subentities, again by calling
 *    itself (`:1913-1922`); a contact returns that subentity;
 * 4. the prime's subentities against the other's subentities
 *    (`:1924-1938`). Never reached with a result: stage 2's recursion already
 *    runs the prime's subentity against the other's subentities, so a
 *    subentity-against-subentity contact returns the other's hull there
 *    (18-02 fixture `octree-sub-sub-returns-other`; review L723@2e0bfb3). The
 *    stage is not ported.
 *
 * Detached subentities (PD-01) stand in for the C's `canCollide` check on a
 * subentity (`ShipEntity.m:1858-1876`): an index in `otherDetached` or
 * `primeDetached` takes no part. Stage 2 passes `otherDetached` through, so a
 * detached subentity of the other stays out of the recursion too.
 *
 * The frames (`ShipEntity.m:1884-1894`, `Entity.m:632-646`,
 * `ShipEntity.m:2008-2025`): the other's centre and axes are resolved into the
 * prime's Oolite model frame, x right, y up, z toward the nose. Wegolite's
 * local forward is -Z, so the model axes of a pose are `rotate(q, +X)`,
 * `rotate(q, +Y)` and `rotate(q, -Z)`, as `toOoliteModelSegment` has it. A
 * subentity's authored offset is in Oolite model axes; its absolute position
 * is the parent's position plus the parent's rotation of `(x, y, -z)`, and its
 * orientation is the parent's (every solid subentity Wegolite carries is
 * authored with the identity orientation).
 *
 * Total: a non-finite position or a non-unit orientation is no contact; the
 * octree test refuses everything else it cannot use. Pure TypeScript: no
 * Three.js, no DOM.
 *
 * The collision stage (`resolveCollisions`, `colliderRank`,
 * `runContactCalls`) is documented where it is defined below.
 */

import { launchEndTick } from "../ai/priority/state.js";
import { shipDockingCorridor, wegoliteShipBox } from "../dock/corridor.js";
import type { FlightState } from "../flight/state.js";
import type { StepOptions } from "../flight/step.js";
import {
  BUOY_SUBENTITY_MASS,
  NAV_BUOY_HULL_MASS,
  NAV_BUOY_MASS,
} from "../hyperspace/countdown.js";
import { add, dot, rotate, vec } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { massFor } from "../npc/stats.js";
import type { NpcStepFacts } from "../npc/stats.js";
import { DT } from "../time.js";
import { isEscapeCapsule } from "../world/capsule.js";
import {
  debrisCorridorBoxOf,
  debrisMassOf,
  dockDebrisPiece,
} from "../world/debris.js";
import { canCollide, isCraftKind } from "../world/entity.js";
import type { Entity } from "../world/entity.js";
import { PLAYER_ID } from "../world/ids.js";
import type { EntityId } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import {
  MAX_BUOY_OFFSET,
  MAX_ENTITY_MAGNITUDE,
  MAX_ENTITY_VELOCITY,
  QUAT_UNIT_TOLERANCE,
} from "../world/limits.js";
import { compareZOrder } from "../world/sorted-lists.js";
import {
  STATIC_TARGETS,
  buoyOrientation,
  buoyPosition,
  buoySubentityTargetOf,
  isBuoyDestroyed,
  isBuoySubentityAttached,
  staticHullKey,
  stationPose,
} from "../world/statics.js";
import type { BuoyKey } from "../world/statics.js";
import { stepView } from "../world/view-impl.js";
import type { WorldView } from "../world/view.js";
import type { World } from "../world/world.js";
import { PLAYER_HULL_KEY } from "./aim.js";
import { PLAYER_MASS_KG } from "./constants.js";
import { DOCK_SCRAPE_DAMAGE_FACTOR } from "./dock-scrape.js";
import type { HullData, HullTable } from "./hit.js";
import type { HitRecord } from "./ledger.js";
import { collideWithShip } from "./response.js";
import { canScoop, npcScoopFacts, scoopIn } from "./scoop.js";
import type { PlayerCombatState } from "./state.js";
import { isHitByOctree } from "./octree.js";

/** Where a hull is and how it is turned, in Wegolite world axes. */
export interface HullPose {
  readonly position: Vec3;
  readonly orientation: Quat;
}

/**
 * The part of the other that was touched: its hull, or one of its
 * subentities by index into `HullData.subentities`.
 */
export type ContactPart =
  | { readonly kind: "hull" }
  | { readonly kind: "subentity"; readonly index: number };

/**
 * What the contact test reads of a hull. A `HullData` is one; so is a
 * `SubentityHull`, which has no subentities of its own, so stage 2 calls the
 * same function with a subentity as prime.
 */
export type ContactHull = Pick<HullData, "octree" | "subentities">;

const HULL: ContactPart = { kind: "hull" };

function finiteVec(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function isUsablePose(pose: HullPose): boolean {
  const q = pose.orientation;
  if (
    !finiteVec(pose.position) ||
    !Number.isFinite(q.w) ||
    !Number.isFinite(q.x) ||
    !Number.isFinite(q.y) ||
    !Number.isFinite(q.z)
  ) {
    return false;
  }
  const normSq = q.w * q.w + q.x * q.x + q.y * q.y + q.z * q.z;
  return Math.abs(normSq - 1) <= QUAT_UNIT_TOLERANCE;
}

/**
 * `-absolutePositionForSubentity` for a subentity of `parent`
 * (`Entity.m:632-646`): the authored Oolite-axis offset taken to Wegolite
 * local `(x, y, -z)`, turned by the parent and added to its position.
 */
function subentityPose(parent: HullPose, offset: Vec3): HullPose {
  const turned = rotate(parent.orientation, vec(offset.x, offset.y, -offset.z));
  return {
    position: vec(
      parent.position.x + turned.x,
      parent.position.y + turned.y,
      parent.position.z + turned.z,
    ),
    orientation: parent.orientation,
  };
}

/**
 * `ShipEntity.m:1878-1942` `doOctreesCollide(prime, other)`: the other's part
 * the prime touches, or `null`. See the file header for the stages, the frames
 * and why the C's fourth stage is not ported.
 */
export function doOctreesCollide(
  prime: ContactHull,
  primePose: HullPose,
  other: ContactHull,
  otherPose: HullPose,
  otherDetached?: ReadonlySet<number>,
  primeDetached?: ReadonlySet<number>,
): ContactPart | null {
  if (!isUsablePose(primePose) || !isUsablePose(otherPose)) return null;

  // `:1884-1894`: the other's centre and axes in the prime's model frame.
  const q = primePose.orientation;
  const right = rotate(q, vec(1, 0, 0));
  const up = rotate(q, vec(0, 1, 0));
  const forward = rotate(q, vec(0, 0, -1));
  const toPrime = (v: Vec3): Vec3 =>
    vec(dot(v, right), dot(v, up), dot(v, forward));
  const origin = toPrime(
    vec(
      otherPose.position.x - primePose.position.x,
      otherPose.position.y - primePose.position.y,
      otherPose.position.z - primePose.position.z,
    ),
  );
  const o = otherPose.orientation;
  const ijk: readonly [Vec3, Vec3, Vec3] = [
    toPrime(rotate(o, vec(1, 0, 0))),
    toPrime(rotate(o, vec(0, 1, 0))),
    toPrime(rotate(o, vec(0, 0, -1))),
  ];

  // `:1895-1900`: hull against hull, the prime's tree axial.
  if (isHitByOctree(prime.octree, other.octree, origin, ijk)) return HULL;

  // `:1902-1911`: each of the prime's subentities against the whole other.
  const primeSubs = prime.subentities ?? [];
  for (let i = 0; i < primeSubs.length; i += 1) {
    const sub = primeSubs[i];
    if (sub === undefined || primeDetached?.has(i) === true) continue;
    const contact = doOctreesCollide(
      sub,
      subentityPose(primePose, sub.position),
      other,
      otherPose,
      otherDetached,
    );
    if (contact !== null) return HULL;
  }

  // `:1913-1922`: the prime against each of the other's subentities.
  const otherSubs = other.subentities ?? [];
  for (let i = 0; i < otherSubs.length; i += 1) {
    const sub = otherSubs[i];
    if (sub === undefined || otherDetached?.has(i) === true) continue;
    const contact = doOctreesCollide(
      prime,
      primePose,
      sub,
      subentityPose(otherPose, sub.position),
      undefined,
      primeDetached,
    );
    if (contact !== null) return { kind: "subentity", index: i };
  }

  // `:1924-1938` is not ported (see the header); `:1940-1941` no collision.
  return null;
}

// --- The collision stage (plan 18-11) ----------------------------------------

/** A body the update order ranks: its id and where it is. */
export interface RankedBody {
  readonly id: EntityId;
  readonly position: Vec3;
}

/**
 * One octree contact by rank: `self` was the prime of `doOctreesCollide`
 * (Oolite's `e1`, the body first in the z list, `compareZOrder`; either
 * rank); `part` is the part of `other` it touched.
 */
export interface RankedContact {
  readonly self: number;
  readonly other: number;
  readonly part: ContactPart;
}

/**
 * Non-finite keys after every finite key, then ascending id: a total order
 * for any doubles, NaN included (T-18-49).
 */
function compareKeys(
  keyA: number,
  idA: EntityId,
  keyB: number,
  idB: EntityId,
): number {
  const finiteA = Number.isFinite(keyA);
  const finiteB = Number.isFinite(keyB);
  if (finiteA !== finiteB) return finiteA ? -1 : 1;
  if (finiteA && keyA !== keyB) return keyA < keyB ? -1 : 1;
  return idA - idB;
}

/**
 * Oolite's update order, the ids in the order their `update:` runs
 * (`Universe.m:6439, 6534`): `sortedEntities`, the player first, then by
 * distance from the player, nearest first. Here the player (`PLAYER_ID`)
 * comes first, then every other body by ascending squared distance from
 * `playerPosition`, ties by ascending id, a non-finite distance after every
 * finite one. Oolite keeps the list incrementally sorted from frame to frame;
 * this is an exact sort of the positions the stage sees (a FIDELITY row).
 */
export function colliderRank(
  bodies: readonly RankedBody[],
  playerPosition: Vec3,
): EntityId[] {
  const keyed = bodies.map((body) => {
    const dx = body.position.x - playerPosition.x;
    const dy = body.position.y - playerPosition.y;
    const dz = body.position.z - playerPosition.z;
    return { id: body.id, key: dx * dx + dy * dy + dz * dz };
  });
  keyed.sort((a, b) => {
    if (a.id === PLAYER_ID || b.id === PLAYER_ID) {
      if (a.id === b.id) return 0;
      return a.id === PLAYER_ID ? -1 : 1;
    }
    return compareKeys(a.key, a.id, b.key, b.id);
  });
  return keyed.map((entry) => entry.id);
}

interface ListEntry {
  readonly other: number;
  readonly part: ContactPart;
  removed: boolean;
  reverse: ListEntry | undefined;
}

/**
 * Each body's own collision list, run as Oolite runs them
 * (`-[ShipEntity manageCollisions]`, `ShipEntity.m:10991-11017`): the bodies
 * in rank order (`count` of them, ranks `0..count-1`), each through its list
 * in the other's rank order, calling `call(self, other, part)` for every
 * entry still there. A contact puts each side in the other's list
 * (`CollisionRegion.m:345-358`): the prime's (`contact.self`) entry carries
 * the touched `part`, the other's entry the prime's hull (Oolite's `e2`
 * lists `e1` itself). Whichever of the two ranks first calls first, so a
 * non-prime of lower rank calls with the prime's hull. A call that returns
 * true (collided) removes `self` from the other's list
 * (`ShipEntity.m:11149-11150`), so a hull contact is resolved once; one that
 * returns false (separating, the C's `return NO` at 11080-11081) leaves it,
 * and the other calls in its own turn with the roles swapped. For a contact
 * found through a subentity that removal misses, as in Oolite: the prime's list
 * holds the other's subentity and the other's list holds the prime, so
 * `removeObject:self` finds nothing in either list and the other body runs
 * the contact again in its own turn. Each entry still runs at most once (it is
 * marked removed before its call), so a contact is answered at most twice,
 * once per side (D-03, plan 22.2-04).
 */
export function runContactCalls(
  count: number,
  contacts: readonly RankedContact[],
  call: (self: number, other: number, part: ContactPart) => boolean,
): void {
  const lists: ListEntry[][] = [];
  for (let i = 0; i < count; i += 1) lists.push([]);
  for (const contact of contacts) {
    const forward: ListEntry = {
      other: contact.other,
      part: contact.part,
      removed: false,
      reverse: undefined,
    };
    const backward: ListEntry = {
      other: contact.self,
      part: HULL,
      removed: false,
      reverse: undefined,
    };
    // a collided call removes the caller from the other's list only when the
    // contact is a hull contact; through a subentity the C's removal misses
    if (contact.part.kind !== "subentity") {
      forward.reverse = backward;
      backward.reverse = forward;
    }
    lists[contact.self]?.push(forward);
    lists[contact.other]?.push(backward);
  }
  for (let self = 0; self < count; self += 1) {
    const list = lists[self] ?? [];
    list.sort((a, b) => a.other - b.other);
    for (const entry of list) {
      if (entry.removed) continue;
      entry.removed = true;
      if (call(self, entry.other, entry.part) && entry.reverse !== undefined) {
        entry.reverse.removed = true;
      }
    }
  }
}

/**
 * What one stage call did, for the cost guard (PITFALLS 17, plan 18-18):
 * `colliders` gathered, `sweptPairs` the sorted sweep looked at (their
 * x-intervals overlap), `narrowTests` the octree tests run (the pairs whose
 * bounding spheres overlap) and `contacts` the octree contacts found. Plain
 * counters, nothing allocated per pair.
 */
export interface CollisionStats {
  readonly colliders: number;
  readonly sweptPairs: number;
  readonly narrowTests: number;
  readonly contacts: number;
}

/**
 * One body of the stage: the player (`entity` and `buoy` undefined), a store
 * entity, a live buoy (`buoy` its key, plan 18-18) or the main station
 * (`stationPose`, Phase 22.2, D-01). `detached` holds the indices of
 * subentities that take no part (a buoy's dead subentity, PD-01). The station
 * has no entity, no buoy and no detached subentity: its pose is the layout's
 * and the flight clock's, fixed when it is gathered and carried here so no
 * later lookup can miss it, and nothing is ever written to it. `stationPose`
 * is defined exactly for the station.
 */
interface Collider {
  readonly id: EntityId;
  readonly hull: HullData;
  readonly mass: number;
  readonly destroyable: boolean;
  readonly entity: Entity | undefined;
  readonly buoy: BuoyKey | undefined;
  readonly detached: ReadonlySet<number> | undefined;
  readonly stationPose: HullPose | undefined;
}

const LOCAL_FORWARD: Vec3 = vec(0, 0, -1);
const ZERO_VEC: Vec3 = vec(0, 0, 0);

/**
 * The missiles that the tick's earlier ledger entries have already destroyed
 * (`missilesSpentBy`, `./ledger.ts`). Asked at the first live missile the stage
 * meets, so a world without one makes no extra walk.
 */
export type SpentMissiles = () => ReadonlySet<EntityId>;

const NONE_SPENT: SpentMissiles = () => new Set();

/** `n` held to `±limit`, -0 written as 0. */
function bound(n: number, limit: number): number {
  if (n > limit) return limit;
  if (n < -limit) return -limit;
  return n === 0 ? 0 : n;
}

function boundVec(v: Vec3, limit: number): Vec3 {
  return vec(bound(v.x, limit), bound(v.y, limit), bound(v.z, limit));
}

function isZeroVec(v: Vec3): boolean {
  return v.x === 0 && v.y === 0 && v.z === 0;
}

/**
 * The colliders of this tick, unranked: the in-flight player (with a combat
 * state and its hull; never while launching, A3), every live store ship and
 * missile whose spec key has a hull and a mass above 0 (`massFor`, 0 for an
 * unknown kind) and that is not one of `spentMissiles`,
 * every live pod and plate (kind `cargo`, D-07) whose spec key has a hull
 * and whose mass `debrisMassOf` gives (none without the debris content), and,
 * with a layout, each buoy that is not destroyed and whose hull is loaded
 * (PD-02, plan 18-18), and the main station when the table holds its hull
 * (the layout's `stationKey`, Phase 22.2, D-01): its own octree and
 * subentities, the layout's `stationMass`, never destroyable. Never a wreck
 * and never a destroyed buoy.
 *
 * A buoy's mass is `NAV_BUOY_MASS` while its subentity is attached and
 * `NAV_BUOY_HULL_MASS` once it is detached (`subEntityDied` subtracts the
 * subentity's mass, `ShipEntity.m:8194`, PD-01), and its detached subentity
 * takes no part in the contact test. Both buoys are Oolite's buoy template,
 * so both carry the nav buoy's mass.
 */
function gatherColliders(
  world: World,
  player: FlightState,
  combat: PlayerCombatState | undefined,
  options: StepOptions,
  hulls: HullTable,
  layout: SystemLayout | undefined,
  spentMissiles: SpentMissiles,
): Collider[] {
  const colliders: Collider[] = [];
  const playerHull = hulls.get(PLAYER_HULL_KEY);
  if (
    combat !== undefined &&
    player.mode === "inFlight" &&
    playerHull !== undefined
  ) {
    colliders.push({
      id: PLAYER_ID,
      hull: playerHull,
      mass: PLAYER_MASS_KG,
      destroyable: true,
      entity: undefined,
      buoy: undefined,
      detached: undefined,
      stationPose: undefined,
    });
  }
  if (layout !== undefined) {
    for (const row of STATIC_TARGETS) {
      if (row.layoutKey === "station") {
        const stationHull = hulls.get(staticHullKey(row, layout));
        if (stationHull !== undefined) {
          colliders.push({
            id: row.id,
            hull: stationHull,
            mass: layout.stationMass,
            destroyable: false,
            entity: undefined,
            buoy: undefined,
            detached: undefined,
            stationPose: stationPose(layout, player.stationAngle),
          });
        }
        continue;
      }
      const hull = hulls.get(row.hullKey);
      if (hull === undefined || isBuoyDestroyed(world, row.layoutKey)) continue;
      const attached = isBuoySubentityAttached(world, row.layoutKey);
      colliders.push({
        id: row.id,
        hull,
        mass: attached ? NAV_BUOY_MASS : NAV_BUOY_HULL_MASS,
        destroyable: true,
        entity: undefined,
        buoy: row.layoutKey,
        detached: attached
          ? undefined
          : new Set([buoySubentityTargetOf(row.layoutKey).subentityIndex]),
        stationPose: undefined,
      });
    }
  }
  const flight = options.npcFlight;
  const masses = options.hyperspace?.shipMasses;
  const facts: NpcStepFacts = {
    ...(flight === undefined ? {} : { flight }),
    ...(masses === undefined ? {} : { masses }),
  };
  const debris = options.combat?.debris;
  let spent: ReadonlySet<EntityId> | undefined;
  for (const entity of world.store.live) {
    // Ships, missiles, pods and plates (D-07); never a wreck, a pod in tow or a
    // missile whose fuse is not yet live.
    if (!canCollide(entity, player.tick)) continue;
    if (!isCraftKind(entity.kind) && entity.kind !== "cargo") continue;
    if (entity.kind === "missile") {
      spent ??= spentMissiles();
      if (spent.has(entity.id)) continue;
    }
    const hull = hulls.get(entity.specKey);
    if (hull === undefined) continue;
    const mass = isCraftKind(entity.kind)
      ? massFor(facts, entity.specKey)
      : debris === undefined
        ? undefined
        : debrisMassOf(entity, debris);
    if (mass === undefined || !(mass > 0) || !Number.isFinite(mass)) continue;
    colliders.push({
      id: entity.id,
      hull,
      mass,
      destroyable: true,
      entity,
      buoy: undefined,
      detached: undefined,
      stationPose: undefined,
    });
  }
  return colliders;
}

/**
 * True exactly when the stage holds the player and the main station as a pair:
 * the collision stage is on (`CombatOptions.collisions`) and the hull table
 * holds both the player's hull and the layout's station hull
 * (`gatherColliders` gathers the station only with its hull, and the player
 * only in flight and with its own). Plan 22.2-07 reads it to turn the player's
 * box contact with the station off, so the one contact is the stage's.
 */
export function stationContactByOctree(
  options: StepOptions | undefined,
  layout: SystemLayout,
): boolean {
  const combat = options?.combat;
  if (combat?.collisions !== true) return false;
  const hulls = combat.hulls;
  return hulls?.has(PLAYER_HULL_KEY) === true && hulls.has(layout.stationKey);
}

/**
 * The collision stage (CBT-18, D-01, PD-01, PD-02, PD-05): every octree
 * contact of this tick between the player, NPC ships, missiles, pods, plates,
 * with a `layout` the two buoys (plan 18-18) and, when the table holds its
 * hull, the main station (Phase 22.2, D-01), resolved by Oolite's
 * `collideWithShip` (`./response.ts`) in Oolite's update order. Runs inside
 * `resolveShots` (`./step.ts`) after the laser hits are queued and before the
 * ledger, only with `CombatOptions.collisions` (the app's opt-in).
 *
 * 1. Colliders: see `gatherColliders`. Each is ranked by `colliderRank`
 *    from the player's position.
 * 2. Broad phase: a sweep over the colliders sorted by `x - radius` (ties by
 *    id, a non-finite key last), then Oolite's sphere test
 *    `d^2 < (r1 + r2)^2` with the hull's collision radius
 *    (`CollisionRegion.m:292-297`, strict).
 * 3. Narrow phase: `doOctreesCollide(self, other)` with Oolite's prime as
 *    `self`: `e1` of the collision chain, the body first in Oolite's z list
 *    (`compareZOrder`, `../world/sorted-lists.ts`, the key the
 *    collision-chain prefilter sorts by: Oolite's z, Wegolite's `-z`, minus
 *    the collision radius, ascending, ties by id; `Entity.m:247`,
 *    `Universe.m:7044-7073`, `CollisionRegion.m:284-287, 341-343`). The octree test is not symmetric, so the prime moves the
 *    onset (owner decision 2026-11-20). The prime's list carries the part it
 *    touched, the other's the prime's hull; the call order stays the rank
 *    order. The station is Oolite's prime whenever it is in a pair
 *    (`CollisionRegion.m:327-340`), so it is `self` of every pair it is in.
 *    Before the octree test the station's docking corridor exempts the other
 *    body (`shipDockingCorridor`, `../dock/corridor.ts`; only with
 *    `StepOptions.dock`, only the player, a ship or missile with a
 *    compiled box, and a pod or plate with the debris content): an exempt body
 *    makes no narrow test and no contact. For an NPC ship, a missile, a pod and
 *    a plate the corridor also runs Oolite's side effects there (plan 23-28):
 *    in the band, a `"scrape"`
 *    record of `5 x dt x speed` from the station and the auto-centring, none
 *    for a launching ship; a pod or plate 90 % inside docks
 *    (`dockDebrisPiece`) and takes no further part in the pass.
 * 4. Response: `runContactCalls` runs each body's list in rank order; a
 *    hull contact is answered once, a contact found through a subentity from
 *    both sides (D-03). Each
 *    call reads the live positions and total velocities (drift plus
 *    forward x speed, plus the player's decaying dock `impulse`), calls
 *    `collideWithShip`, and on a contact applies at once (A5) `dv1` and
 *    `dp1` to self and `dvOtherBody` and `dpOther` to the other (or its
 *    parent for a subentity contact; `dvOtherSubentity` and
 *    `dpOtherSubentity` are never applied, an attached subentity having no
 *    motion of its own). The player's share goes to `FlightState.drift` and
 *    `position`, an entity's to `velocity` and `position`, a buoy's to
 *    `World.buoys.<key>.velocity` and `.offset` (a buoy is a mover, PD-02;
 *    it then brakes by its own thrust, `../world/drift.ts`); velocities are
 *    held to `MAX_ENTITY_VELOCITY`, entity positions to
 *    `MAX_ENTITY_MAGNITUDE` and buoy offsets to `MAX_BUOY_OFFSET` at the
 *    write. A buoy's pose is `buoyPosition` and `buoyOrientation` of the
 *    flight clock, its velocity its drift (it has no engine speed), its
 *    energy its `World.staticHealth`. The station is never written to: its
 *    pose is the layout's centre and the port quaternion at
 *    `player.stationAngle`, its velocity is zero (the roll adds no tangential
 *    velocity), its mass the layout's, it is never destroyable, no record
 *    targets it and every velocity or position change addressed to it is
 *    dropped (`StationEntity.m:1159-1170`). When the other's touched part is a
 *    buoy's attached subentity (PD-01), the other party is the subentity
 *    (`BUOY_SUBENTITY_MASS`, its `subentityEnergy`, the buoy's velocity as
 *    the parent's) and its dam2 record goes to the subentity's own id (6 or
 *    7); when the buoy is self, the contact is the buoy body's.
 * 5. Damage: one `"scrape"` record per applied side (`dam > 0.05`), self's
 *    first, each with a copy of the source's position at queue time, for the
 *    ledger to apply after the laser records. A ship brought to 0 then dies
 *    through the one kill path. The player is `destroyable` (D-11): the
 *    flags read its energy bank only, a ram that empties the bank kills it
 *    through the ledger's lethal check and `killPlayer` (`./death.ts`), and
 *    the bank floors at 0 for display.
 *
 * The destroyed flags read each body's energy as it stood before this
 * tick's ledger, so a body in two contacts of one tick decides its reversal
 * and nudge on the same energy for both (a FIDELITY divergence; Oolite
 * reads the energy after the earlier damage of the frame,
 * `ShipEntity.m:11111-11112`). No `shipCollided` event (RESEARCH A8); no
 * random draw (`takeScrapeDamage`'s roll only sets `being_mined`, asteroids,
 * `ShipEntity.m:11659-11667`).
 *
 * Scooping (CBT-11, AI-12, `./scoop.ts`): a contact of the player or an NPC
 * ship with a pod or plate first asks `canScoop` (`ShipEntity.m:11035-11042`);
 * a pod it accepts is taken in tow and gets no response. A pod it refuses is
 * rammed (PD-05). An NPC scoops only with its kind's facts
 * (`StepOptions.aiSystem`). The tow takes the pod from the other ships in its
 * scan, read through a view with the step's facts `npc`; without a `layout`
 * there is no view and they keep it.
 *
 * Missiles (Phase 35, AI-06, CBT-22): a missile whose fuse is live is a body
 * like a ship, and a ram gives it scrape damage and no blast. One that the
 * records of this tick have already destroyed is out of the way, as it is in
 * Oolite when the collisions run: `spentMissiles` names it (step 9 of the
 * order in `../world/missile-ends.ts`).
 */
export function resolveCollisions(
  world: World,
  player: FlightState,
  combat: PlayerCombatState | undefined,
  options: StepOptions,
  layout?: SystemLayout,
  dt: number = DT,
  npc?: NpcStepFacts,
  spentMissiles: SpentMissiles = NONE_SPENT,
): { records: HitRecord[]; stats: CollisionStats } {
  const records: HitRecord[] = [];
  let sweptPairs = 0;
  let narrowTests = 0;
  const hulls = options.combat?.hulls;
  if (hulls === undefined) {
    return {
      records,
      stats: { colliders: 0, sweptPairs, narrowTests, contacts: 0 },
    };
  }
  const unranked = gatherColliders(
    world,
    player,
    combat,
    options,
    hulls,
    layout,
    spentMissiles,
  );
  const done = (
    contacts: number,
  ): { records: HitRecord[]; stats: CollisionStats } => ({
    records,
    stats: { colliders: unranked.length, sweptPairs, narrowTests, contacts },
  });
  if (unranked.length < 2) return done(0);

  // A buoy's pose is read live (`buoyPosition` adds the offset a call wrote).
  // The station's is the layout's centre and the port quaternion at the
  // player's station angle, carried on its collider; nothing ever writes to it.
  const buoyOrient = buoyOrientation(player.flightTime);
  const positionOf = (c: Collider): Vec3 => {
    if (c.stationPose !== undefined) return c.stationPose.position;
    if (c.buoy !== undefined && layout !== undefined) {
      return buoyPosition(world, layout, c.buoy);
    }
    return c.entity?.position ?? player.position;
  };
  const orientationOf = (c: Collider): Quat => {
    if (c.stationPose !== undefined) return c.stationPose.orientation;
    if (c.buoy !== undefined) return buoyOrient;
    return c.entity?.orientation ?? player.orientation;
  };
  const poseOf = (c: Collider): HullPose => ({
    position: positionOf(c),
    orientation: orientationOf(c),
  });
  // Oolite's `shipIsInDockingCorridor:` for one body of a station pair
  // (`DockEntity.m:604-774`; plans 22.2-03 and 23-28). The player's box is the
  // dock geometry's, a ship's or a missile's the conversion of its compiled
  // bounding box, a pod's or a plate's the cube of its model's radius
  // (`debrisCorridorBoxOf`);
  // a buoy, a ship or missile with no compiled box, a piece with no debris
  // content and a stage with no dock geometry have no exemption. A ship
  // launching from the station (its AI holds a launch end, plan 23-18, D-04) is
  // a launching body, Oolite's `STATUS_LAUNCHING` (`DockEntity.m:718-720`); the
  // launching player is not a collider (A3).
  const dockGeometry = options.dock;
  const corridorBoxOf = (
    c: Collider,
  ): { readonly min: Vec3; readonly max: Vec3 } | undefined => {
    if (c.id === PLAYER_ID) return dockGeometry?.ship;
    const entity = c.entity;
    const debris = options.combat?.debris;
    if (entity === undefined || debris === undefined) return undefined;
    if (entity.kind === "cargo") {
      const box = debrisCorridorBoxOf(entity, debris);
      return box === undefined ? undefined : wegoliteShipBox(box);
    }
    if (!isCraftKind(entity.kind)) return undefined;
    const hull = debris.hulls.get(entity.specKey);
    return hull === undefined ? undefined : wegoliteShipBox(hull.boundingBox);
  };
  // The corridor's answer for `c` against the station `cs`, with its side
  // effects for an NPC ship, a missile, a pod and a plate (plan 23-28, todo
  // 2026-11-28-npc-docking-corridor-side-effects). The player's side effects
  // are `stepDocking`'s (`../dock/step.ts`, `./dock-scrape.ts`).
  //
  // In the band with the nose inside (`DockEntity.m:733-764`): the scrape
  // damage `5 x dt x flightSpeed` from the station, queued as a `"scrape"`
  // record on the one ledger now, before any contact record of the tick, as
  // the C takes it inside the collision pass; the station is no store ship,
  // so nobody is credited. A pod or plate has no flight speed (0), so it takes
  // none. Then the auto-centring moves the body at once, as the C's
  // `setPosition:` does. No `shipCollided` script event (RESEARCH A8). A
  // launching ship leaves the C before the band (`:718-720`) and takes
  // neither.
  //
  // The pull-in at 90 % (`:711-713`, `:765-767`): a pod or a plate docks here
  // (`dockDebrisPiece`, never `killShip`), and from then on takes no part in
  // this tick's stage; a ship's pull-in is `stepDepartures`' capture on the
  // pose alone, with or without docking instructions (plan 23-17, review
  // finding F1), never a second one here.
  //
  // Oolite also asks for pairs in the proximity-warning range whose spheres
  // do not overlap (`CollisionRegion.m:314-321`); the stage asks only for
  // overlapping pairs. Every pose the C acts on has its nose past the mouth
  // plane, and the mouth lies on the hull, inside the station's collision
  // sphere, so the overlap test passes for every one of them.
  const visitDockingCorridor = (cs: Collider, c: Collider): boolean => {
    if (dockGeometry === undefined || layout === undefined) return false;
    const box = corridorBoxOf(c);
    if (box === undefined) return false;
    const entity = c.entity;
    const ai = entity?.ai ?? null;
    const visit = shipDockingCorridor(
      layout,
      player.stationAngle,
      dockGeometry,
      poseOf(c),
      box,
      ai !== null && launchEndTick(ai) !== 0,
    );
    if (entity !== undefined && visit.kind === "band" && visit.scraped) {
      const amount = DOCK_SCRAPE_DAMAGE_FACTOR * dt * entity.speed;
      if (Number.isFinite(amount) && amount > 0) {
        records.push({
          kind: "scrape",
          target: c.id,
          source: cs.id,
          amount,
          sourcePosition: { ...positionOf(cs) },
        });
      }
      addPosition(c, visit.shift);
    }
    if (
      entity?.kind === "cargo" &&
      (visit.kind === "lane" || visit.kind === "band") &&
      visit.capture
    ) {
      dockDebrisPiece(world, entity.id, player.tick);
    }
    return visit.kind !== "collider";
  };
  const velocityOf = (c: Collider): Vec3 => {
    // The station is at rest: its roll adds no tangential velocity
    // (`ShipEntity.m:11058-11061` reads the main station's zero `velocity`).
    if (c.stationPose !== undefined) return ZERO_VEC;
    // A buoy has no engine speed: its total velocity is its drift.
    if (c.buoy !== undefined) return world.buoys[c.buoy].velocity;
    const forward = rotate(orientationOf(c), LOCAL_FORWARD);
    if (c.entity !== undefined) {
      const { velocity, speed } = c.entity;
      return vec(
        velocity.x + forward.x * speed,
        velocity.y + forward.y * speed,
        velocity.z + forward.z * speed,
      );
    }
    const { drift, impulse, speed } = player;
    return vec(
      drift.x + forward.x * speed + impulse.x,
      drift.y + forward.y * speed + impulse.y,
      drift.z + forward.z * speed + impulse.z,
    );
  };
  const energyOf = (c: Collider): number => {
    if (c.stationPose !== undefined) return world.staticHealth.station;
    if (c.buoy !== undefined) return world.staticHealth[c.buoy];
    return c.entity?.energy ?? combat?.energy ?? 0;
  };
  // The station takes no velocity or position write, whichever side of the
  // call it is on. Velocity: `StationEntity.m:1159-1162` drops
  // `adjustVelocity:` for the main station. Position: `ShipEntity.m:11143`
  // skips the other's nudge when it is the station; the nudge the C does
  // apply to the station as `self` (`:11140-11141`) is dropped here too, a
  // recorded divergence (the station is a layout constant).
  const addVelocity = (c: Collider, dv: Vec3): void => {
    if (c.stationPose !== undefined || isZeroVec(dv)) return;
    if (c.buoy !== undefined) {
      const buoy = world.buoys[c.buoy];
      buoy.velocity = boundVec(add(buoy.velocity, dv), MAX_ENTITY_VELOCITY);
    } else if (c.entity !== undefined) {
      c.entity.velocity = boundVec(
        add(c.entity.velocity, dv),
        MAX_ENTITY_VELOCITY,
      );
    } else {
      player.drift = boundVec(add(player.drift, dv), MAX_ENTITY_VELOCITY);
    }
  };
  const addPosition = (c: Collider, dp: Vec3): void => {
    if (c.stationPose !== undefined || isZeroVec(dp)) return;
    if (c.buoy !== undefined) {
      const buoy = world.buoys[c.buoy];
      buoy.offset = boundVec(add(buoy.offset, dp), MAX_BUOY_OFFSET);
    } else if (c.entity !== undefined) {
      c.entity.position = boundVec(
        add(c.entity.position, dp),
        MAX_ENTITY_MAGNITUDE,
      );
    } else {
      player.position = add(player.position, dp);
    }
  };

  // 1. Rank.
  const order = colliderRank(
    unranked.map((c) => ({ id: c.id, position: positionOf(c) })),
    player.position,
  );
  const byId = new Map(unranked.map((c) => [c.id, c]));
  const ranked: Collider[] = [];
  for (const id of order) {
    const collider = byId.get(id);
    if (collider !== undefined) ranked.push(collider);
  }

  // 2. Broad phase: sweep on x.
  const minX = ranked.map((c) => positionOf(c).x - c.hull.collisionRadius);
  const sweep = ranked.map((_, i) => i);
  sweep.sort((a, b) =>
    compareKeys(
      minX[a] ?? NaN,
      ranked[a]?.id ?? 0,
      minX[b] ?? NaN,
      ranked[b]?.id ?? 0,
    ),
  );
  const contacts: RankedContact[] = [];
  for (let s = 0; s < sweep.length; s += 1) {
    const a = sweep[s] ?? 0;
    const ca = ranked[a];
    const keyA = minX[a] ?? NaN;
    if (ca === undefined || !Number.isFinite(keyA)) break;
    const pa = positionOf(ca);
    const ra = ca.hull.collisionRadius;
    const maxX = pa.x + ra;
    for (let t = s + 1; t < sweep.length; t += 1) {
      const b = sweep[t] ?? 0;
      const cb = ranked[b];
      // A later key at or past this body's reach, or a non-finite one, ends
      // this body's run: no later key can be nearer.
      if (cb === undefined || !((minX[b] ?? NaN) < maxX)) break;
      sweptPairs += 1;
      const pb = positionOf(cb);
      const reach = ra + cb.hull.collisionRadius;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const dz = pb.z - pa.z;
      if (!(dx * dx + dy * dy + dz * dz < reach * reach)) continue;
      // 3. Narrow phase, Oolite's prime (the body first in Oolite's z list)
      // as self; the station is the prime of every pair it is in
      // (`CollisionRegion.m:327-340` tests it first); a detached subentity on
      // either side takes no part (PD-01).
      const aFirst =
        ca.stationPose !== undefined
          ? true
          : cb.stationPose !== undefined
            ? false
            : compareZOrder(
                { id: ca.id, position: pa, radius: ra },
                { id: cb.id, position: pb, radius: cb.hull.collisionRadius },
              ) < 0;
      const self = aFirst ? a : b;
      const other = aFirst ? b : a;
      const cs = ranked[self];
      const co = ranked[other];
      if (cs === undefined || co === undefined) continue;
      // A pod or plate that docked earlier in this pass is gone.
      if (cs.entity?.dead === true || co.entity?.dead === true) continue;
      // The docking corridor exempts the other body before any octree test
      // (`CollisionRegion.m:314-321, 326-338`): no narrow test, no contact.
      if (cs.stationPose !== undefined && visitDockingCorridor(cs, co)) {
        continue;
      }
      narrowTests += 1;
      const part = doOctreesCollide(
        cs.hull,
        poseOf(cs),
        co.hull,
        poseOf(co),
        co.detached,
        cs.detached,
      );
      if (part !== null) contacts.push({ self, other, part });
    }
  }
  if (contacts.length === 0) return done(0);

  // `canScoop:` then `scoopIn:` (CBT-11, AI-12). The holds are this tick's
  // already: the world step filled the NPCs' and `stepSim` stowed the player's
  // captures before this stage runs. A refused pod is rammed (PD-05). A live
  // escape capsule is taken in tow as a pod is (plan 32-08, `canScoop:` reads
  // only its scan class and cargo type, `ShipEntity.m:11183-11209`).
  const scoop = options.combat?.scoop;
  const kinds = options.aiSystem?.shipKinds;
  let view: WorldView | undefined;
  const getView = (): WorldView | undefined =>
    layout === undefined
      ? undefined
      : (view ??= stepView(world, player, layout, npc?.playerLaw, npc));
  const takeInTow = (hauler: Collider, pod: Collider): boolean => {
    if (pod.entity === undefined) return false;
    if (pod.entity.kind !== "cargo" && !isEscapeCapsule(pod.entity)) {
      return false;
    }
    if (hauler.entity?.kind === "ship") {
      const facts = npcScoopFacts(world, hauler.entity, kinds);
      if (facts === undefined) return false;
      if (!canScoop(hauler.entity, pod.entity, facts)) return false;
    } else {
      if (hauler.id !== PLAYER_ID) return false;
      if (scoop === undefined || combat === undefined) return false;
      const facts = { ...scoop, held: combat.hold.length };
      const ship = { ...poseOf(hauler), scanClass: "CLASS_PLAYER" } as const;
      if (!canScoop(ship, pod.entity, facts)) return false;
    }
    scoopIn(world, pod.entity, hauler.id, getView);
    return true;
  };

  // 4. and 5. Each body's own list, in rank order.
  runContactCalls(ranked.length, contacts, (self, other, part) => {
    const cs = ranked[self];
    const co = ranked[other];
    if (cs === undefined || co === undefined) return false;
    // A contact found before a pod or plate docked in this pass is not answered.
    if (cs.entity?.dead === true || co.entity?.dead === true) return false;
    // The scoop branch, before any response (`ShipEntity.m:11035-11042`): it
    // answers NO, so the other body's call runs too and finds the pod in tow.
    if (takeInTow(cs, co) || takeInTow(co, cs)) return false;
    const selfPosition = positionOf(cs);
    const otherPose = poseOf(co);
    const sub =
      part.kind === "subentity" ? co.hull.subentities?.[part.index] : undefined;
    if (part.kind === "subentity" && sub === undefined) return false;
    // A buoy's frangible subentity (PD-01): its own mass and energy, and its
    // own target id for dam2.
    const buoySub =
      sub !== undefined &&
      co.buoy !== undefined &&
      part.kind === "subentity" &&
      part.index === buoySubentityTargetOf(co.buoy).subentityIndex
        ? co.buoy
        : undefined;
    // A subentity contact: the subentity's absolute position and mass, its
    // parent's velocity (`ShipEntity.m:11032, 11057-11067`).
    const otherPosition =
      sub === undefined
        ? otherPose.position
        : subentityPose(otherPose, sub.position).position;
    const otherVelocity = velocityOf(co);
    const otherMass =
      sub === undefined
        ? co.mass
        : buoySub === undefined
          ? sub.mass
          : BUOY_SUBENTITY_MASS;
    const otherEnergy =
      buoySub === undefined
        ? energyOf(co)
        : world.buoys[buoySub].subentityEnergy;
    const response = collideWithShip({
      self: {
        position: selfPosition,
        velocity: velocityOf(cs),
        mass: cs.mass,
        energy: energyOf(cs),
        destroyable: cs.destroyable,
      },
      other: {
        position: otherPosition,
        velocity: sub === undefined ? otherVelocity : ZERO_VEC,
        mass: otherMass,
        energy: otherEnergy,
        destroyable: co.destroyable,
        ...(sub === undefined
          ? {}
          : {
              parentVelocity: otherVelocity,
              parentFrangible: co.hull.frangible ?? true,
            }),
      },
    });
    if (response.kind === "separating") return false;
    // Damage queued, self's first (`ShipEntity.m:11114-11128`). A buoy
    // subentity takes all of dam2 on its own id (6 or 7): a ram has no 1 %
    // bleed-through on the parent (`takeScrapeDamage`, 11639-11673; the
    // bleed is the laser rule). A non-frangible parent takes it in the
    // subentity's place (11124-11125); any other subentity's share goes to
    // its parent's id (no other collider has a subentity of its own). The
    // main station takes none (`StationEntity.m:1165-1170`): no record
    // targets it, and the other body's record names it as the source, so the
    // ledger credits nobody (`creditedKiller`: the station is no store ship).
    if (response.applied1 && cs.stationPose === undefined) {
      records.push({
        kind: "scrape",
        target: cs.id,
        source: co.id,
        amount: response.dam1,
        sourcePosition: { ...otherPosition },
      });
    }
    if (response.applied2 && co.stationPose === undefined) {
      const target =
        buoySub !== undefined && response.dam2Receiver === "other"
          ? buoySubentityTargetOf(buoySub).id
          : co.id;
      records.push({
        kind: "scrape",
        target,
        source: cs.id,
        amount: response.dam2,
        sourcePosition: { ...selfPosition },
      });
    }
    // Motion at once: the other (or its parent) first, then self
    // (`ShipEntity.m:11102-11109`), then the positions (11083, 11136-11147).
    // For a subentity contact the parent keeps `dvOtherBody` (+vel2a) even
    // when the rammer dies; `dvOtherSubentity` and `dpOtherSubentity` (the
    // C's nudge of the subentity inside its parent, 11143-11146) are never
    // applied: the subentity stays at its authored offset (a FIDELITY
    // divergence).
    addVelocity(co, response.dvOtherBody);
    addVelocity(cs, response.dv1);
    addPosition(cs, response.dp1);
    addPosition(co, response.dpOther);
    return true;
  });
  return done(contacts.length);
}
