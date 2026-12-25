// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The ident system (INPUT-01, D-04): R engages it and locks the nearest ship in
 * the sights of the current view, U drops the lock, and a lock is lost when its
 * ship leaves scanner range or the world.
 *
 * A port of Oolite's targeting: `handleButtonIdent` and the untarget key
 * (`PlayerEntityControls.m` pinned `:1255-1258`, `:1404-1418`, `:4758-4773`),
 * `updateTargeting` (`PlayerEntity.m:3699-3750`), `isValidTarget` (`:3595-3628`)
 * and `firstEntityTargetedByPlayer` (`Universe.m:5648-5710`). The search is
 * sphere-based on the target's collision radius and tied to the view
 * direction, so it needs no hull data and works with traffic off.
 *
 * The targets are everything Oolite's search lists that `canCollide`
 * (`Universe.m:5689-5707`, plan 18-06, CBT-17): the main station and the two
 * buoys (the static targets of `../world/statics.ts`, ids 3 to 5, at their
 * live position, PD-02, and their layout radius, the collision radius), the
 * dynamic ships and missiles, and the pods and plates (kind `cargo`, D-07). A
 * wreck, a pod in tow or a missile whose fuse is not yet live cannot collide
 * and is never locked (`canCollide`); a destroyed buoy is no target (D-05); a
 * buoy's frangible subentity is no entity of its own in Oolite's list and is
 * never a target either.
 *
 * The combat step runs it in two halves, both inside `./step.ts` so `../sim.ts`
 * is unchanged:
 *
 * - `stepIdent` runs before the world step, with the drained commands and the
 *   flight events: the R and U keys and the silent clear on a jump commit.
 * - `updateIdentTarget` runs after shot resolution, against the world as the
 *   world step left it: it drops an invalid lock and acquires a new one.
 *
 * The target id is an id of the current world only. It is held in
 * `PlayerCombatState`, never outside `src/sim`, and is cleared at dock
 * (`dockReset`), at jump commit (here) and by a fresh combat state on Load or
 * Continue, so no id outlives its world.
 */

import type { Command } from "../commands.js";
import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { add, dot, lengthSquared, rotate, scale, sub, vec } from "../math.js";
import type { Vec3 } from "../math.js";
import { canCollide, isCraftKind } from "../world/entity.js";
import type { Entity } from "../world/entity.js";
import { NO_ENTITY } from "../world/ids.js";
import type { EntityId } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import {
  STATIC_TARGETS,
  buoyPosition,
  isBuoyDestroyed,
  staticIdentKey,
  staticTargetById,
} from "../world/statics.js";
import type { StaticTarget } from "../world/statics.js";
import type { World } from "../world/world.js";
import { laserFrame } from "./aim.js";
import {
  COBRA_VIEW_OFFSETS,
  IDENT_ACQUIRE_RANGE,
  SCANNER_MAX_RANGE,
  toWegoliteLocal,
} from "./constants.js";
import type { PlayerCombatState } from "./state.js";

/** A locked target as the HUD frames it: where it is and its collision radius. */
export interface IdentTargetSnapshot {
  readonly position: Vec3;
  readonly radius: number;
}

function hasEvent(
  events: readonly SimEvent[],
  kind: SimEvent["kind"],
): boolean {
  return events.some((event) => event.kind === kind);
}

/**
 * The ident sphere of a static target now: the station at its layout centre,
 * a buoy at its live position (`buoyPosition`, PD-02), each with its layout
 * radius, Oolite's collision radius (`../world/layout.ts`). Undefined for a
 * destroyed buoy (D-05).
 */
function staticSphere(
  row: StaticTarget,
  world: World,
  layout: SystemLayout,
): IdentTargetSnapshot | undefined {
  if (row.layoutKey === "station") {
    return {
      position: layout.station.position,
      radius: layout.station.radius,
    };
  }
  if (isBuoyDestroyed(world, row.layoutKey)) return undefined;
  return {
    position: buoyPosition(world, layout, row.layoutKey),
    radius: layout[row.layoutKey].radius,
  };
}

/**
 * Whether a store entity can be the target a lock holds: a live ship, missile,
 * pod or plate (D-07). A pod taken in tow under the lock stays its target; a
 * new lock also asks `canCollide`.
 */
function isTargetableEntity(entity: Entity): boolean {
  return !entity.dead && (isCraftKind(entity.kind) || entity.kind === "cargo");
}

/**
 * The target `id` names now, or undefined when it names no target of this
 * world: a static row (a buoy not destroyed) or a live ship, missile, pod or
 * plate.
 */
function targetSphere(
  world: World,
  layout: SystemLayout,
  id: EntityId,
): IdentTargetSnapshot | undefined {
  const row = staticTargetById(id);
  if (row !== undefined) return staticSphere(row, world, layout);
  const entity = world.store.get(id);
  if (entity === undefined || !isTargetableEntity(entity)) return undefined;
  return { position: entity.position, radius: entity.radius };
}

/**
 * The velocity the world step's drift stage applied this tick to the target
 * `id` names, read the way that stage applies it: a store entity's `velocity`
 * (`stepShipDrift` brakes and stores it, then moves the ship by it; a pod's
 * drift moves by it unbraked), a buoy's `world.buoys[key].velocity`
 * (`stepBuoyDrift`, the same), and zero for the main station, a layout
 * constant. It is the Newtonian velocity only, never the thrust vector
 * (`forward x speed`): Oolite moves a ship by its thrust before the ship's
 * `zero_distance` is taken, and by its velocity after (see
 * `updateIdentTarget`). Zero for an id that names no target.
 */
function targetDriftVelocity(world: World, id: EntityId): Vec3 {
  const row = staticTargetById(id);
  if (row !== undefined) {
    return row.layoutKey === "station"
      ? vec(0, 0, 0)
      : world.buoys[row.layoutKey].velocity;
  }
  return world.store.get(id)?.velocity ?? vec(0, 0, 0);
}

/**
 * Whether `target` lies within scanner range of `observer`, 25,600 m
 * inclusive. Written so a non-finite distance is never within range.
 */
function withinScannerRange(target: Vec3, observer: Vec3): boolean {
  return (
    lengthSquared(sub(target, observer)) <=
    SCANNER_MAX_RANGE * SCANNER_MAX_RANGE
  );
}

/**
 * What a tick of the pod tells the ident step (Phase 31): the tick's `dt` and
 * the pod's position at the start of the tick, before the eject on the eject
 * tick. One value, so a caller passes both or neither.
 */
export interface PodTickFacts {
  readonly dt: number;
  readonly startPosition: Vec3;
}

/**
 * Whether the target `id` names, which exists, stood within scanner range of
 * the pod's start-of-tick position before its own Newtonian velocity moved it
 * this tick: the test for the "target-lost" report in the pod (see
 * `updateIdentTarget`). False for a target that is gone, and without the pod's
 * tick facts.
 */
function inRangeBeforeOwnVelocity(
  world: World,
  layout: SystemLayout,
  id: EntityId,
  pod: PodTickFacts | undefined,
): boolean {
  if (pod === undefined) return false;
  const sphere = targetSphere(world, layout, id);
  if (sphere === undefined) return false;
  const before = sub(
    sphere.position,
    scale(targetDriftVelocity(world, id), pod.dt),
  );
  return withinScannerRange(before, pod.startPosition);
}

/**
 * Whether the locked target is still valid (`isValidTarget`): it is a target of
 * this world (a static row whose buoy is not destroyed, or a live ship, pod or
 * plate) and lies within scanner range of the player. Oolite loses a target
 * when `zero_distance > SCANNER_MAX_RANGE2`, so a target at exactly 25,600 m
 * is still valid. The test is written so a non-finite distance is never valid.
 */
function isValidTarget(
  world: World,
  player: FlightState,
  id: EntityId,
  layout: SystemLayout,
): boolean {
  const sphere = targetSphere(world, layout, id);
  if (sphere === undefined) return false;
  return withinScannerRange(sphere.position, player.position);
}

/**
 * `-[Universe firstEntityTargetedByPlayer]`: the nearest target whose collision
 * sphere the view axis passes through, within `IDENT_ACQUIRE_RANGE` (100 m
 * inside the scanner range) and in front of the view. The origin is the player
 * position plus the view offset rotated by the ship's orientation; the axis is
 * the facing's forward from `laserFrame`, the same rotation the lasers and the
 * cameras use. Candidates are visited in ascending id: the static targets (the
 * station, 3, and the buoys, 4 and 5, unless destroyed, at their live position
 * and layout radius), then the live dynamic ships, pods and plates of the
 * store; the strict `<` keeps the first on an equal distance. What cannot
 * collide, a wreck or a pod in tow, is skipped, as is a `CLASS_NO_DRAW` entity,
 * as Oolite skips both (`Universe.m:5691`). Returns `NO_ENTITY` when nothing is in the sights.
 */
function firstEntityTargetedByPlayer(
  player: FlightState,
  combat: PlayerCombatState,
  world: World,
  layout: SystemLayout,
): EntityId {
  const frame = laserFrame(player.orientation, combat.view);
  const origin = add(
    player.position,
    rotate(
      player.orientation,
      toWegoliteLocal(COBRA_VIEW_OFFSETS[combat.view]),
    ),
  );
  let nearest2 = IDENT_ACQUIRE_RANGE * IDENT_ACQUIRE_RANGE;
  let hit: EntityId = NO_ENTITY;
  const consider = (id: EntityId, position: Vec3, radius: number): void => {
    const rp = sub(position, origin);
    const dist2 = lengthSquared(rp);
    if (!(dist2 < nearest2)) return;
    const df = dot(frame.forward, rp);
    if (!(df > 0 && df * df < nearest2)) return;
    const du = dot(frame.up, rp);
    const dr = dot(frame.right, rp);
    if (du * du + dr * dr < radius * radius) {
      hit = id;
      nearest2 = dist2;
    }
  };
  // The static targets first: their ids (3 to 5) are below every store id.
  for (const row of STATIC_TARGETS) {
    const sphere = staticSphere(row, world, layout);
    if (sphere !== undefined) consider(row.id, sphere.position, sphere.radius);
  }
  for (const entity of world.store.live) {
    if (!isTargetableEntity(entity) || !canCollide(entity, player.tick))
      continue;
    if (entity.scanClass === "CLASS_NO_DRAW") continue;
    consider(entity.id, entity.position, entity.radius);
  }
  return hit;
}

/**
 * The pre-world half: the ident and untarget commands and the jump clear.
 *
 * A `hyperspaceJumped` step clears the target silently and keeps the engaged
 * flag (the old world is replaced right after the step, so its id would name
 * nothing). The commands count only in flight and only when the ship was in
 * flight at the start of the step too, as `setView` does (`inFlightAtStart` is
 * false on the tick that completes the launch).
 *
 * `ident` (R), as Oolite's `handleButtonIdent`: engage ident. A lock that
 * exists is cleared first and the next update re-acquires whatever is in the
 * sights.
 *
 * `untarget` (U, Oolite's `key_untarget_missile`): drop the lock and switch
 * ident off; `wasEngaged` says whether Oolite prints "Ident system
 * deactivated." (true) or "Missiles on safety." (false).
 */
export function stepIdent(
  combat: PlayerCombatState,
  player: FlightState,
  commands: readonly Command[],
  flightEvents: readonly SimEvent[],
  inFlightAtStart: boolean,
  events: SimEvent[],
): void {
  if (hasEvent(flightEvents, "hyperspaceJumped")) {
    combat.identTarget = NO_ENTITY;
  }
  if (player.mode !== "inFlight" || !inFlightAtStart) return;
  for (const command of commands) {
    if (command.kind === "ident") {
      // D-04: advisor-recommended deviation, owner-confirmed 2026-11-15.
      // R while a lock exists clears it and re-acquires what is in the sights,
      // as Oolite's `handleButtonIdent` ("Clear current target if we're already
      // in Ident mode"). D-04 read literally ("pressing R again clears the
      // lock") would instead clear the target, switch ident off and emit
      // `identOff { wasEngaged: true }` here, and change the D-04 case of
      // `tests/sim/combat/ident.test.ts`. Nothing else depends on this branch.
      if (combat.identEngaged && combat.identTarget !== NO_ENTITY) {
        combat.identTarget = NO_ENTITY;
      }
      combat.identEngaged = true;
      events.push({ kind: "identEngaged" });
    } else if (command.kind === "untarget") {
      const wasEngaged = combat.identEngaged;
      combat.identTarget = NO_ENTITY;
      combat.identEngaged = false;
      events.push({ kind: "identOff", wasEngaged });
    }
  }
}

/**
 * The post-world half (`updateTargeting`): runs after shot resolution and the
 * kills, only on a tick that stepped the world. A lock on a pod that another
 * ship took this tick (`World.playerDibs`) goes first, without a report
 * (`ShipEntity.m:8718-8733, 8774-8797`). A target that is no longer
 * valid is dropped with `identLost` (ident stays engaged), so a buoy destroyed
 * this tick loses its lock on the same tick (D-05); then, with ident engaged,
 * no target and the player in flight, the target in the sights is locked and
 * `identLocked` carries its spec key: a static's compiled ident name key, or
 * the entity's spec key.
 *
 * In the escape pod (Phase 31, plan 31-03) the world still steps, so this half
 * still runs, but Oolite's escape sequence runs `doBookkeeping:` and never
 * `updateTargeting` (`PlayerEntity.m:2419-2425, 3222-3227, 3417`). So the pod
 * acquires nothing, keeps a lock that is still valid, and drops one that is
 * not. Whether the drop is reported follows Oolite's frame order. The player
 * updates first in each frame (`Universe.m:6433-6439, 5086-5088`). A target
 * takes its `zero_distance` in its own update (`Entity.m:858`), after its
 * thrust move (`ShipEntity.m:2415` reaches `moveForward:` at `:5843`, before
 * `[super update:]` at `:2462`) and before its Newtonian velocity move
 * (`Entity.m:868-870`). The pod then moves (`applyVelocity:`) and runs
 * `doBookkeeping:`, whose `primaryTarget` getter discards silently a target
 * whose `zero_distance` is beyond range (`ShipEntity.m:8718-8723`,
 * `PlayerEntity.m:3595-3603`) and whose range check prints "target-lost" for a
 * target the getter still accepts (`PlayerEntity.m:2835-2839`). By the cause
 * of the loss:
 *
 * | Cause                                   | Oolite        | Here        |
 * | --------------------------------------- | ------------- | ----------- |
 * | The pod's own move                      | "target-lost" | `identLost` |
 * | The target's own Newtonian velocity     | "target-lost" | `identLost` |
 * | The target's own thrust move            | silent        | silent      |
 * | The target removed or destroyed         | silent        | silent      |
 *
 * The rule: `identLost` is posted, only while ident is engaged, when the
 * target still exists and its position minus its own Newtonian velocity x `dt`
 * (`targetDriftVelocity`) lies within scanner range of `pod.startPosition`,
 * the pod's position at the start of the tick, before the eject on the eject
 * tick (the ship's position, from which Oolite's targets measured that
 * frame). Every other drop is silent, as every drop is without `pod`: only the
 * flight callers omit it, and they never ride the pod. The position is captured by `stepSim`, not recomputed from the
 * drift: the subtraction does not undo the addition bit for bit, a push can
 * change the drift after the move, and the eject's offset is no part of the
 * drift.
 *
 * Five residuals remain, all of tick granularity, a recorded divergence (plan
 * 31-08's FIDELITY row on the pod's target-lost frame order; the todo
 * `2026-12-07-target-lost-on-destroyed-or-vanished-lock` gives the same cause
 * table for flight, which this function leaves as it is):
 *
 * - (a) a tick in which the pod's move and the target's own move cross the
 *   range together;
 * - (b) a velocity or position change after the drift stage of the same tick
 *   (a collision's response or a blast push), after which the stored velocity
 *   is not the one the drift applied;
 * - (c) a target that crossed inward by its own velocity in the previous tick,
 *   which Oolite drops silently on its stale `zero_distance` and Wegolite
 *   keeps;
 * - (d) a target carried out of range by its own velocity and back within
 *   range before Oolite's next range check reads it, which Oolite keeps and
 *   Wegolite drops with `identLost`;
 * - (e) a position forged outside the simulation (a test or probe hook), which
 *   Oolite would report and Wegolite reads as a move of the target's own.
 */
export function updateIdentTarget(
  combat: PlayerCombatState,
  player: FlightState,
  world: World,
  events: SimEvent[],
  layout: SystemLayout,
  pod?: PodTickFacts,
): void {
  if (world.playerDibs.includes(combat.identTarget)) {
    combat.identTarget = NO_ENTITY;
  }
  if (player.mode === "escapePod") {
    if (
      combat.identTarget !== NO_ENTITY &&
      !isValidTarget(world, player, combat.identTarget, layout)
    ) {
      const report =
        combat.identEngaged &&
        inRangeBeforeOwnVelocity(world, layout, combat.identTarget, pod);
      combat.identTarget = NO_ENTITY;
      if (report) events.push({ kind: "identLost" });
    }
    return;
  }
  if (
    combat.identTarget !== NO_ENTITY &&
    !isValidTarget(world, player, combat.identTarget, layout)
  ) {
    combat.identTarget = NO_ENTITY;
    if (combat.identEngaged) events.push({ kind: "identLost" });
  }
  if (
    combat.identEngaged &&
    combat.identTarget === NO_ENTITY &&
    player.mode === "inFlight"
  ) {
    const found = firstEntityTargetedByPlayer(player, combat, world, layout);
    if (found !== NO_ENTITY) {
      const row = staticTargetById(found);
      // The main station is the system's own kind (Phase 22.1, WORLD-20).
      const specKey =
        row === undefined
          ? world.store.get(found)?.specKey
          : staticIdentKey(row, layout);
      if (specKey !== undefined) {
        combat.identTarget = found;
        events.push({ kind: "identLocked", specKey });
      }
    }
  }
}

/**
 * The locked target's position and collision radius, for the HUD frame and the
 * probe, or undefined when nothing is locked, there is no world or no layout,
 * or the id names no target of the world (a destroyed buoy, a ship that is
 * gone). A static's position is its live one. Read-only; no id leaves it.
 */
export function identTargetSnapshot(
  combat: PlayerCombatState,
  world: World | undefined,
  layout: SystemLayout | undefined,
): IdentTargetSnapshot | undefined {
  if (
    world === undefined ||
    layout === undefined ||
    combat.identTarget === NO_ENTITY
  ) {
    return undefined;
  }
  return targetSphere(world, layout, combat.identTarget);
}
