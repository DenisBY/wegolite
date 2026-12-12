// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The behaviours of the priority AI that the trader and escort trees reach
 * (AI-02, AI-03; Phase 23 plan 23-20): `oolite-priorityai.js` (pin 7437f22)
 * ported behaviour by behaviour, each under its Oolite name in `BEHAVIOURS`.
 *
 * A behaviour selects its handler set (`applyHandlers`, plan 23-11), drives
 * the ship through `ShipControl` (the perform entries, destination, range,
 * speed, the D-01 docking seam, the D-02 jump) and writes its parameters. It
 * draws only through `ctx.random()` at the JS site's position; the engine's
 * own draws (the attack range, the flee choice, the jump destination) stay
 * on the combat stream behind the control.
 *
 * Write-through (plan 23-08, round-2 R2-M7): no decoded state, slot value or
 * view read is held across a `ctx.ctl` call, because an event addressed to
 * the ship itself is delivered inline during the call (D-21: a help request,
 * a witchspace block, an escort acceptance, a target clear) and its handler
 * may write the same state; every value used after a call is read again.
 *
 * No behaviour writes the `fire` param: fire in ordinary play is CBT-19,
 * Phase 23.1 (D-19).
 */

import { add, length, rotate, scale, sub, vec } from "../../math.js";
import type { Vec3 } from "../../math.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { EntityId } from "../../world/ids.js";
import type { DockingInstructions } from "../../world/control.js";
import { TICKS_PER_SECOND } from "../time.js";
import type { AiContext } from "../types.js";
import { broadcastAttackMessage, communicate } from "./comms.js";
import { conditionAllEscortsInFlight } from "./conditions-combat.js";
import {
  distance,
  getParameter,
  reconsiderNow,
  setParameter,
} from "./engine.js";
import { treeFlag } from "./flags.js";
import { applyHandlers } from "./handlers.js";
import type { HandlerSetId } from "./handlers.js";
import {
  SCANNER_RANGE,
  cascadeDetected,
  cruiseSpeed,
  escortGroupShips,
  forgetCascade,
  groupOf,
  groupShips,
  isAggressive,
  isFighting,
  isLiveBody,
  leaderOf,
  rememberedRef,
  respondToThargoids,
  scanClassOf,
  setRememberedRef,
  targetOf,
} from "./helpers.js";
import {
  PARAM_ARRAY_LENGTH,
  cargoDemand,
  defenseTargets,
  dockingClearPos,
  heldWormhole,
  ltcacheEntry,
  primaryAggressor,
  readEntry,
  removeDefenseTarget,
  setCargoDemand,
  setLtcacheEntry,
  witchspaceDestinationOf,
  writeEntry,
} from "./state.js";

/** A behaviour as the tree walk calls it. */
export type Behaviour = (ctx: AiContext) => void;

/** `ship.target = null`: the control's clear (plan 23-35's script-side clear, R2-H3). */
function clearTarget(ctx: AiContext): void {
  ctx.ctl.setTarget(ctx.self, NO_ENTITY);
}

/** Wegolite's local forward axis (-Z); Oolite's `vectorForward` is its +Z with z negated. */
const LOCAL_FORWARD = vec(0, 0, -1);

/** Wegolite's local right axis (+X), Oolite's `vectorRight` under the same mapping. */
const LOCAL_RIGHT = vec(1, 0, 0);

/**
 * The clock in seconds (`clock.seconds`, `clock.adjustedSeconds`): `tick / 120`,
 * the world-tick clock, for the wormhole expiry. It never meets a comms stamp,
 * which is on the comms clock of src/sim/ai/priority/comms.ts.
 */
function clockSeconds(ctx: AiContext): number {
  return ctx.view.tick / TICKS_PER_SECOND;
}

/** Ticks in `seconds`, for the timers kept as ticks (15 s is 1800 ticks). */
function ticksIn(seconds: number): number {
  return seconds * TICKS_PER_SECOND;
}

/** The ship's live position (`this.ship.position`); undefined when it is gone. */
function positionOf(ctx: AiContext, id: EntityId): Vec3 | undefined {
  return ctx.view.body(id)?.position;
}

/** `this.ship.maxSpeed`. */
function maxSpeed(ctx: AiContext): number {
  return ctx.view.ship(ctx.self)?.maxSpeed ?? 0;
}

/** Oolite's `entity.isShip`: any body but the planet and the sun. */
export function isShipEntity(ctx: AiContext, id: EntityId): boolean {
  const kind = ctx.view.body(id)?.kind;
  return kind !== undefined && kind !== "planet" && kind !== "sun";
}

/** `this.ship.group.count > 1 || this.ship.escortGroup.count > 1` (`:3097`). */
function inGroupOrEscorted(ctx: AiContext): boolean {
  const group = groupOf(ctx, ctx.self);
  return (
    (group !== NO_ENTITY && groupShips(ctx, group).length > 1) ||
    escortGroupShips(ctx, ctx.self).length > 1
  );
}

/** Apply the standard set (`responsesAddStandard`, then `applyHandlers`). */
function applyStandard(ctx: AiContext): void {
  applyHandlers(ctx, "standard" satisfies HandlerSetId);
}

/** The TRY_AGAIN_LATER clearance distance from the station (`:2982`). */
const DOCKING_CLEAR_RANGE = 5000;

/**
 * The station's answer as a plain message string, so the switch below ports
 * every case of Oolite's (`:2967-3011`), including the four the D-01
 * stand-in never gives (`DockingInstructions`, `src/sim/world/control.ts`):
 * a faithful station port behind the same seam can give them.
 */
function dockingMessage(instructions: DockingInstructions): string {
  return instructions.aiMessage;
}

/**
 * `behaviourDockWithStation` (`:2953-3013`). The docking station becomes the
 * target (`:2956`), then the station is asked through the D-01 seam
 * (`ShipControl.requestDockingInstructions`, plan 23-17), which also recalls
 * the answer into the ship (destination, speed, range, the station as
 * target), as Oolite's `requestDockingCoordinates` does.
 *
 * - No answer: IDLE and reconsider, without applying the docking handlers
 *   (Oolite returns before `applyHandlers`, `:2961-2966`).
 * - `TOO_BIG_TO_DOCK`, `DOCKING_REFUSED`: forget the docking station, clear
 *   the target through the control (plan 23-35's script-side clear delivers
 *   the ship's own `shipTargetLost` at the call, round-2 R2-H3) and
 *   reconsider.
 * - `HOLD_POSITION`: say so and face the station.
 * - `TRY_AGAIN_LATER`: within 5 km of the station, fly to the kept clearance
 *   point. Oolite draws a new one with `Vector3D.randomDirection`, an engine
 *   draw that has no seam yet: the stand-in never answers TRY_AGAIN_LATER,
 *   so without a kept point the ship keeps its destination (a station port
 *   that answers it adds the draw).
 * - `APPROACH_COORDINATES`, `APPROACH`, `BACK_OFF`: fly to range. On
 *   `APPROACH_COORDINATES` at docking stage 2 or more, a mother whose escort
 *   group holds more than herself first releases her escorts
 *   (`:2997-3005`, the `oolite_dockEscorts` announcement, which has no
 *   template and sends nothing, then `dockEscorts`; quick task 261209-mow).
 *   The stand-in's first `APPROACH_COORDINATES` is stage 4, so the release
 *   comes earlier and farther out than at Oolite's stage-2 answer (FIDELITY
 *   "NPC docking stand-in (D-01)").
 *
 * The docking handler set (`docking`: standard, then docking) is applied
 * last (`:3012`), so an event delivered inline during the request reaches
 * the set the ship held before.
 */
export function behaviourDockWithStation(ctx: AiContext): void {
  const self = ctx.self;
  const station = readEntry(ctx.ai, "dockingStation");
  ctx.ctl.setTarget(self, station);
  const instructions = ctx.ctl.requestDockingInstructions(self, station);
  if (instructions === null) {
    ctx.ctl.perform(self, "IDLE");
    reconsiderNow(ctx);
    return;
  }
  const message = dockingMessage(instructions);
  switch (message) {
    case "TOO_BIG_TO_DOCK":
    case "DOCKING_REFUSED":
      writeEntry(ctx.ai, "dockingStation", NO_ENTITY);
      clearTarget(ctx);
      reconsiderNow(ctx);
      break;
    case "HOLD_POSITION": {
      communicate(ctx, "oolite_dockingWait", {}, 4);
      const at = ctx.view.body(station)?.position;
      if (at !== undefined) ctx.ctl.setDestination(self, at);
      ctx.ctl.perform(self, "FACE_DESTINATION");
      // and will reconsider in a little bit
      break;
    }
    case "TRY_AGAIN_LATER": {
      if (distance(ctx, station) < DOCKING_CLEAR_RANGE) {
        const clear = dockingClearPos(ctx.ai);
        if (clear !== null) ctx.ctl.setDestination(self, clear);
      }
      ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
      break;
    }
    case "APPROACH_COORDINATES":
    case "APPROACH":
    case "BACK_OFF":
      // Docking clearance has been granted: release the escorts (:2997-3005).
      if (
        message === "APPROACH_COORDINATES" &&
        escortGroupShips(ctx, self).length > 1 &&
        instructions.dockingStage >= 2
      ) {
        communicate(ctx, "oolite_dockEscorts", {}, 3);
        ctx.ctl.dockEscorts(self);
      }
      ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
      break;
    default:
      break;
  }
  applyHandlers(ctx, "docking");
}

// ---------------------------------------------------------------------------
// Approach, leave and reconsider

/** `desiredRange` for a waypoint (`:2738`, `:2757`, `:2767`, `:2784`). */
const WAYPOINT_RANGE = 100;

/** The last point of a flat waypoint list (`waypoints[waypoints.length - 1]`). */
function lastWaypoint(waypoints: readonly number[]): Vec3 | undefined {
  const n = waypoints.length;
  if (n < 3) return undefined;
  const [x, y, z] = waypoints.slice(n - 3);
  if (x === undefined || y === undefined || z === undefined) return undefined;
  return { x, y, z };
}

/**
 * The most numbers `wp` keeps: 21 whole waypoints, the most the params bound
 * (`PARAM_ARRAY_LENGTH`, 64 numbers, D-24) holds. Oolite's `oolite_waypoints`
 * has no bound (`:2734-2789`); here a 22nd waypoint drops the oldest, so the
 * list is never written over the bound, which would delete it (review
 * finding F2, FIDELITY row).
 */
const MAX_WAYPOINT_NUMBERS = Math.floor(PARAM_ARRAY_LENGTH / 3) * 3;

/**
 * Fly via `point`: the waypoint list grows by it, its oldest waypoint dropped
 * past `MAX_WAYPOINT_NUMBERS`, and it becomes the destination at 100 m.
 */
function addWaypoint(
  ctx: AiContext,
  waypoints: readonly number[] | null,
  point: Vec3,
): number[] {
  const grown = [...(waypoints ?? []), point.x, point.y, point.z];
  const next =
    grown.length > MAX_WAYPOINT_NUMBERS
      ? grown.slice(grown.length - MAX_WAYPOINT_NUMBERS)
      : grown;
  ctx.ctl.setDestination(ctx.self, point);
  ctx.ctl.setDesiredRange(ctx.self, WAYPOINT_RANGE);
  return next;
}

/**
 * `ship.getSafeCourseToDestination()` with the ship's current destination
 * and range, read from the view after the writes before it (write-through).
 */
function safeCourse(ctx: AiContext): Vec3 | undefined {
  const own = ctx.view.ship(ctx.self);
  if (own === undefined) return undefined;
  return ctx.view.safeCourse(ctx.self, own.destination, own.desiredRange);
}

/** `ship.checkCourseToDestination()` with the ship's current destination and range. */
function courseHazard(ctx: AiContext): EntityId {
  const own = ctx.view.ship(ctx.self);
  if (own === undefined) return NO_ENTITY;
  return ctx.view.courseHazard(ctx.self, own.destination, own.desiredRange);
}

/**
 * `behaviourApproachDestination` (`:2727-2792`): the approach set (standard
 * plus `shipAchievedDesiredRange`), then:
 *
 * - with waypoints, the last becomes the destination at 100 m;
 * - the course is checked (`checkCourseToDestination`, the view's
 *   `courseHazard`); a planet other than the selected one, or the sun,
 *   closer than 1.3 radii (the cached position) adds the point mirrored
 *   through the ship as a waypoint, and closer than 3 radii the safe course
 *   (`getSafeCourseToDestination`);
 * - any other blocker within scanner range adds the safe course when it has
 *   no group. Oolite's test is `!blocker.group || !blocker.group.leader ==
 *   this.ship`, whose second half compares a boolean with a ship and is never
 *   true, so a grouped blocker never adds one; kept as Oolite has it;
 * - the waypoints are kept (`oolite_waypoints`), the set applied and the ship
 *   flies to range.
 */
export function behaviourApproachDestination(ctx: AiContext): void {
  const self = ctx.self;
  let waypoints: readonly number[] | null = getParameter(ctx, "wp");
  if (waypoints !== null) {
    const last = lastWaypoint(waypoints);
    if (last !== undefined) ctx.ctl.setDestination(self, last);
    ctx.ctl.setDesiredRange(self, WAYPOINT_RANGE);
  }
  const blocker = courseHazard(ctx);
  const body = blocker === NO_ENTITY ? undefined : ctx.view.body(blocker);
  if (body !== undefined) {
    if (body.kind === "planet" || body.kind === "sun") {
      // the selected planet can't block
      if (body.kind === "sun" || getParameter(ctx, "pln") !== blocker) {
        const here = positionOf(ctx, self);
        if (distance(ctx, blocker) < body.radius * 1.3) {
          if (here !== undefined) {
            const away = sub(here, sub(body.position, here));
            waypoints = addWaypoint(ctx, waypoints, away);
          }
        } else if (distance(ctx, blocker) < body.radius * 3) {
          const safe = safeCourse(ctx);
          if (safe !== undefined) waypoints = addWaypoint(ctx, waypoints, safe);
        }
      }
    } else if (distance(ctx, blocker) < SCANNER_RANGE) {
      // our own escorts are not a blocker! (Oolite's test, see above)
      if (groupOf(ctx, blocker) === NO_ENTITY) {
        const safe = safeCourse(ctx);
        if (safe !== undefined) waypoints = addWaypoint(ctx, waypoints, safe);
      }
    }
  }
  setParameter(ctx, "wp", waypoints === null ? null : [...waypoints]);
  applyHandlers(ctx, "approachDestination");
  ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
}

/** `desiredRange` when leaving a destination's vicinity (`:3400`). */
const LEAVE_DESTINATION_RANGE = 60000;

/** `desiredRange` when leaving a target's vicinity (`:3415`). */
const LEAVE_TARGET_RANGE = 27500;

/**
 * `behaviourLeaveVicinityOfDestination` (`:3398-3405`): 60 km from the
 * destination at top speed, announced, through `behaviourApproachDestination`.
 */
export function behaviourLeaveVicinityOfDestination(ctx: AiContext): void {
  ctx.ctl.setDesiredRange(ctx.self, LEAVE_DESTINATION_RANGE);
  ctx.ctl.setDesiredSpeed(ctx.self, maxSpeed(ctx));
  communicate(ctx, "oolite_leaveVicinity", targetOf(ctx, ctx.self), 3);
  behaviourApproachDestination(ctx);
}

/**
 * `behaviourLeaveVicinityOfTarget` (`:3407-3420`): without a target,
 * reconsider; else 27.5 km from the target at top speed, announced, through
 * `behaviourApproachDestination`.
 */
export function behaviourLeaveVicinityOfTarget(ctx: AiContext): void {
  const target = targetOf(ctx, ctx.self);
  const at = target === NO_ENTITY ? undefined : positionOf(ctx, target);
  if (at === undefined) {
    reconsiderNow(ctx);
    return;
  }
  ctx.ctl.setDestination(ctx.self, at);
  ctx.ctl.setDesiredRange(ctx.self, LEAVE_TARGET_RANGE);
  ctx.ctl.setDesiredSpeed(ctx.self, maxSpeed(ctx));
  communicate(ctx, "oolite_leaveVicinity", targetOf(ctx, ctx.self), 3);
  behaviourApproachDestination(ctx);
}

/** `behaviourReconsider` (`:3465-3471`): the standard set, then reconsider. */
export function behaviourReconsider(ctx: AiContext): void {
  applyStandard(ctx);
  reconsiderNow(ctx);
}

// ---------------------------------------------------------------------------
// Witchspace (D-02)

/** The `ws` slot's entries (`state.ts`): entry tick, destination system, wormhole. */
const WS_ENTRY = 0;
const WS_DESTINATION = 1;
const WS_WORMHOLE = 2;

/** The `ws` slot as a fresh triple ([-1, -1, 0] when unset). */
function witchspacePlan(ctx: AiContext): [number, number, number] {
  const ws = getParameter(ctx, "ws");
  return [
    ws?.[WS_ENTRY] ?? -1,
    ws?.[WS_DESTINATION] ?? -1,
    ws?.[WS_WORMHOLE] ?? 0,
  ];
}

/** Write one entry of the `ws` slot, read afresh (write-through). */
function setWitchspaceEntry(
  ctx: AiContext,
  index: typeof WS_ENTRY | typeof WS_WORMHOLE,
  value: number,
): void {
  const ws = witchspacePlan(ctx);
  ws[index] = value;
  setParameter(ctx, "ws", ws);
}

/** `setParameter("oolite_witchspaceEntry", null)`. */
function forgetWitchspaceEntry(ctx: AiContext): void {
  setWitchspaceEntry(ctx, WS_ENTRY, -1);
}

/** The delay before the jump once the drive is engaged (`:3105`, `:3250`). */
const WITCHSPACE_ENTRY_SECONDS = 15;

/** `__ltcache.oolite_nearestStation` while it is valid, else none. */
function nearestValidStation(ctx: AiContext): EntityId {
  const station = ltcacheEntry(ctx.ai, "nearestStation");
  return station > 0 && isLiveBody(ctx, station) ? station : NO_ENTITY;
}

/**
 * The point to fly to while the drive charges or the escorts launch
 * (`:3063-3071`, `:3108-3116`): `forward` metres along the station's nose
 * and 30 km along its right from the ship when the station is within
 * `near` metres, else `ahead` metres along the ship's own nose.
 */
function clearOfStation(
  ctx: AiContext,
  near: number,
  forward: number,
  ahead: number,
): Vec3 | undefined {
  const here = ctx.view.body(ctx.self);
  if (here === undefined) return undefined;
  const station = nearestValidStation(ctx);
  const st = station === NO_ENTITY ? undefined : ctx.view.body(station);
  if (st !== undefined && distance(ctx, station) < near) {
    const offset = add(
      scale(rotate(st.orientation, LOCAL_FORWARD), forward),
      scale(rotate(st.orientation, LOCAL_RIGHT), 30000),
    );
    return add(here.position, offset);
  }
  return add(
    here.position,
    scale(rotate(here.orientation, LOCAL_FORWARD), ahead),
  );
}

/**
 * Fly clear at cruise speed (`:3066-3079`, `:3111-3124`): the point, 10 km,
 * the safe course when the way is blocked, then to range.
 */
function flyClear(ctx: AiContext, point: Vec3 | undefined): void {
  if (point !== undefined) ctx.ctl.setDestination(ctx.self, point);
  ctx.ctl.setDesiredRange(ctx.self, 10000);
  ctx.ctl.setDesiredSpeed(ctx.self, cruiseSpeed(ctx));
  if (courseHazard(ctx) !== NO_ENTITY) {
    const safe = safeCourse(ctx);
    if (safe !== undefined) ctx.ctl.setDestination(ctx.self, safe);
  }
  ctx.ctl.perform(ctx.self, "FLY_RANGE_FROM_DESTINATION");
}

/**
 * `behaviourEnterWitchspace` (`:3016-3127`).
 *
 * - **A held wormhole** (`oolite_witchspaceWormhole`, the `ws` slot's
 *   reference, read through `WorldView.wormhole`, plan 23-19): once it has
 *   collapsed (the view no longer finds it, or its expiry is past) it is
 *   forgotten. Oolite's follower also leaves a group whose leader is still
 *   `STATUS_ENTERING_WITCHSPACE`; the D-02 stand-in retires a jumping
 *   leader at once and the view reads it as no leader, so that branch has
 *   nothing to leave. A live one is flown into at top speed, range 0, with
 *   the player-tracking set (`witchspaceTrackPlayer`).
 * - **No destination** (`oolite_witchspaceDestination`): the
 *   player-tracking set, nothing else.
 * - **A destination**: the jump set (`witchspaceJump`, standard plus
 *   `shipWitchspaceBlocked`) is applied before trying. While an escort or
 *   group member is not in flight, the ship flies 12 km along a station
 *   within 15 km and 30 km to its right, or 300 km ahead. Once the entry
 *   time has passed, `exitSystem(destination)` (D-02; a block delivers
 *   `shipWitchspaceBlocked` to the set just applied before it returns
 *   false, D-21); only when it returns true are the group notified and the
 *   entry time cleared (`:3085-3091`). Otherwise the drive is engaged
 *   (announced, the entry time set 15 s ahead, kept as a tick) and the ship
 *   flies 8 km along a station within 5 km and 30 km to its right, or 30 km
 *   ahead, at cruise speed.
 */
export function behaviourEnterWitchspace(ctx: AiContext): void {
  const self = ctx.self;
  const ref = witchspacePlan(ctx)[WS_WORMHOLE];
  if (ref !== 0) {
    const wormhole = ctx.view.wormhole(ref);
    if (wormhole === undefined || wormhole.expiryTime < clockSeconds(ctx)) {
      // the wormhole we were trying for has expired
      setWitchspaceEntry(ctx, WS_WORMHOLE, 0);
    } else {
      ctx.ctl.setDestination(self, wormhole.position);
      ctx.ctl.setDesiredRange(self, 0);
      ctx.ctl.setDesiredSpeed(self, maxSpeed(ctx));
      ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
      applyHandlers(ctx, "witchspaceTrackPlayer");
      return;
    }
  }
  // `destID == null` (`:3045`): an explicit -1 is not null and takes the
  // jump branch (review finding F3).
  const destination = witchspaceDestinationOf(
    witchspacePlan(ctx)[WS_DESTINATION],
  );
  if (destination === null) {
    // look for wormholes out of here; no systems in range
    applyHandlers(ctx, "witchspaceTrackPlayer");
    return;
  }
  // set up the handlers before trying it
  applyHandlers(ctx, "witchspaceJump");
  const entry = witchspacePlan(ctx)[WS_ENTRY];
  if (!conditionAllEscortsInFlight(ctx)) {
    // wait for escorts to launch
    flyClear(ctx, clearOfStation(ctx, 15000, 12000, 300000));
  } else if (entry !== -1 && entry < ctx.view.tick) {
    // this should work; if it doesn't, we'll get blocked. `exitSystem(-1)`
    // fails its argument check before any jump (`OOJSShip.m:3063-3067`), so
    // an explicit -1 never reaches the control (whose -1 is the argument-less
    // random jump of `behaviourFleeCombat`).
    if (destination !== -1 && ctx.ctl.exitSystem(self, destination)) {
      ctx.ctl.notifyGroupOfWormhole(self);
      forgetWitchspaceEntry(ctx);
    }
  } else {
    if (entry === -1) {
      communicate(
        ctx,
        inGroupOrEscorted(ctx)
          ? "oolite_engageWitchspaceDriveGroup"
          : "oolite_engageWitchspaceDrive",
        {},
        4,
      );
      setWitchspaceEntry(
        ctx,
        WS_ENTRY,
        ctx.view.tick + ticksIn(WITCHSPACE_ENTRY_SECONDS),
      );
    }
    flyClear(ctx, clearOfStation(ctx, 5000, 8000, 30000));
  }
}

// ---------------------------------------------------------------------------
// Flight

/** `desiredRange` when fleeing a cascade or a mine (`:3178`, `:3189`). */
const CASCADE_RANGE = 30000;

/** The injector speeds Oolite asks for (`:3190`, `:3275`); the injector port clamps them (CBT-20). */
const CASCADE_SPEED_FACTOR = 10;
const WORMHOLE_SPEED_FACTOR = 7;

/**
 * `__ltcache.oolite_considerWitchspaceFlee` (`:3233-3243`; 0 unset, else 1
 * or -1): a hyperspace motor, away from the home system, a system within
 * the fuel. No ported tree sets `oolite_flag_neverFleeToWitchspace`, and
 * Wegolite has no interstellar space (`conditionInInterstellarSpace`).
 */
function considerWitchspaceFlee(ctx: AiContext): number {
  const known = ltcacheEntry(ctx.ai, "considerWitchspaceFlee");
  if (known !== 0) return known;
  const fuel = ctx.view.fuel(ctx.self) / 10;
  const home = ctx.view.systems(ctx.self).home;
  const here = ctx.view.systemInfo()?.systemId;
  const consider =
    ctx.view.hyperspaceMotor(ctx.self) &&
    here !== home &&
    ctx.view.systemsInRange(fuel).length > 0
      ? 1
      : -1;
  setLtcacheEntry(ctx.ai, "considerWitchspaceFlee", consider);
  return consider;
}

/**
 * The ship's own leader as `this.ship.group.leader` reads it while that
 * leader enters witchspace (`oolite-priorityai.js:3261-3264`): the owner when
 * it names another ship (an escort's group is its owner's escort group),
 * else the raw leader of its group record, dead or retired included;
 * `NO_ENTITY` without either.
 */
function rawLeaderOf(ctx: AiContext): EntityId {
  const own = ctx.view.ship(ctx.self);
  if (own === undefined) return NO_ENTITY;
  if (own.ownerId !== NO_ENTITY && own.ownerId !== ctx.self) {
    return own.ownerId;
  }
  return own.groupId === NO_ENTITY
    ? NO_ENTITY
    : ctx.view.groupRecordLeader(own.groupId);
}

/**
 * The wormhole of a departed leader to follow (`oolite-priorityai.js:
 * 3261-3281`): Oolite looks, only when the ship's group has a leader that is
 * not the ship itself, for a wormhole within 100 m of that leader in
 * `STATUS_ENTERING_WITCHSPACE` and within scanner range of the ship. The
 * D-02 stand-in retires a jumping ship at once and gives each member of its
 * group its own copy of the wormhole it opened at its position (plan 23-19),
 * so here the leader's wormhole is the one the ship holds when the ship's
 * own raw leader opened it (D-07, Phase 26.1): the escort owner for an
 * escort (its group is the owner's escort group), else the leader stored in
 * its group record (`groupRecordLeader`, which still names a retired
 * leader). A wormhole a group mate opened is not followed. It must not have
 * collapsed and must lie within scanner range.
 */
function departedLeaderWormhole(ctx: AiContext): Vec3 | undefined {
  const held = heldWormhole(ctx.ai);
  if (held === null) return undefined;
  const leader = rawLeaderOf(ctx);
  if (leader === NO_ENTITY || leader === ctx.self || held.ref !== leader) {
    return undefined;
  }
  const wormhole = ctx.view.wormhole(held.ref);
  const here = positionOf(ctx, ctx.self);
  if (wormhole === undefined || here === undefined) return undefined;
  if (!(wormhole.expiryTime > clockSeconds(ctx))) return undefined;
  if (!(length(sub(wormhole.position, here)) < SCANNER_RANGE)) {
    return undefined;
  }
  return wormhole.position;
}

/**
 * `behaviourFleeCombat` (`:3163-3285`), with the standard set.
 *
 * - **A cascade** (`oolite_cascadeDetected`) within scanner range: from a
 *   mine still seen, a plain flee 30 km; else fly 30 km from it at ten times
 *   the top speed (`:3190`), announced (Oolite compares two vector objects,
 *   which always differ, so it always announces). Out of range it is
 *   forgotten. (No cascade weapon exists in v2.4, so no event sets it.)
 * - **The target**: with none, or one beyond 1.25 scanner ranges, the
 *   primary aggressor within range, else the first fighting defense target
 *   within range.
 * - **The announcements**: continuing (priority 4) after a flight, starting
 *   (priority 3) under a quarter of the energy; the target is remembered as
 *   `oolite_lastFleeing`.
 * - **The witchspace flight**: once per long-term cache period the ship
 *   weighs it (`considerWitchspaceFlee`). If so, the drive is engaged
 *   (announced, 15 s, kept as a tick), and after the 15 s the argument-less
 *   `exitSystem()` jumps to a system the engine draws; only when it returns
 *   true are the group notified and the timer cleared (`:3245-3259`).
 * - **A departed leader's wormhole** (`departedLeaderWormhole`): fly into it
 *   at seven times the top speed (`:3275`).
 * - Else a flee to scanner range.
 *
 * The 10x and 7x speeds reach the native clamp of the injector port (plans
 * 23-27 and 23-09, CBT-20).
 */
export function behaviourFleeCombat(ctx: AiContext): void {
  const self = ctx.self;
  applyStandard(ctx);
  const cascade = cascadeDetected(ctx);
  if (cascade !== null) {
    const here = positionOf(ctx, self);
    if (here !== undefined && length(sub(cascade, here)) < SCANNER_RANGE) {
      const first = defenseTargets(ctx.ai, (id) => ctx.view.isValid(id))[0];
      if (first !== undefined && scanClassOf(ctx, first) === "CLASS_MINE") {
        // if the mine is still visible, conventional fleeing works
        ctx.ctl.setTarget(self, first);
        ctx.ctl.setDesiredRange(self, CASCADE_RANGE);
        ctx.ctl.perform(self, "FLEE_TARGET");
        return;
      }
      communicate(ctx, "oolite_quiriumCascade", {}, 4);
      ctx.ctl.setDestination(self, cascade);
      ctx.ctl.setDesiredRange(self, CASCADE_RANGE);
      ctx.ctl.setDesiredSpeed(self, CASCADE_SPEED_FACTOR * maxSpeed(ctx));
      ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
      return;
    }
    forgetCascade(ctx);
  }
  const target = targetOf(ctx, self);
  if (target === NO_ENTITY || distance(ctx, target) > SCANNER_RANGE * 1.25) {
    const aggressor = primaryAggressor(ctx.ai);
    if (
      aggressor !== NO_ENTITY &&
      ctx.view.isValid(aggressor) &&
      distance(ctx, aggressor) < SCANNER_RANGE
    ) {
      ctx.ctl.setTarget(self, aggressor);
    } else {
      const dts = defenseTargets(ctx.ai, (id) => ctx.view.isValid(id));
      for (const dt of dts) {
        if (distance(ctx, dt) < SCANNER_RANGE && isFighting(ctx, dt)) {
          ctx.ctl.setTarget(self, dt);
          break;
        }
      }
    }
  }
  const own = ctx.view.ship(self);
  if (rememberedRef(ctx, "lastFleeing") !== NO_ENTITY) {
    communicate(ctx, "oolite_continueFleeing", targetOf(ctx, self), 4);
  } else if (own !== undefined && own.energy < own.maxEnergy / 4) {
    communicate(ctx, "oolite_startFleeing", targetOf(ctx, self), 3);
  }
  const fleeing = targetOf(ctx, self);
  if (fleeing !== NO_ENTITY) setRememberedRef(ctx, "lastFleeing", fleeing);

  if (considerWitchspaceFlee(ctx) === 1) {
    if (ltcacheEntry(ctx.ai, "witchspaceflee") === -1) {
      communicate(ctx, "oolite_engageWitchspaceDriveFlee", {}, 2);
      setLtcacheEntry(
        ctx.ai,
        "witchspaceflee",
        ctx.view.tick + ticksIn(WITCHSPACE_ENTRY_SECONDS),
      );
    }
    if (ltcacheEntry(ctx.ai, "witchspaceflee") < ctx.view.tick) {
      if (ctx.ctl.exitSystem(self)) {
        ctx.ctl.notifyGroupOfWormhole(self);
        setLtcacheEntry(ctx.ai, "witchspaceflee", -1);
      }
    }
  }
  const wormhole = departedLeaderWormhole(ctx);
  if (wormhole !== undefined) {
    // if the leader has departed and the wormhole is reachable, go for it!
    ctx.ctl.setDestination(self, wormhole);
    ctx.ctl.setDesiredSpeed(self, maxSpeed(ctx) * WORMHOLE_SPEED_FACTOR);
    ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
    return;
  }
  ctx.ctl.setDesiredRange(self, SCANNER_RANGE);
  ctx.ctl.perform(self, "FLEE_TARGET");
}

/**
 * `behaviourPayOffPirates` (`:3455-3462`): the demanded cargo is dumped, one
 * pod now and one every 0.75 s after (plan 24-13), the agreement announced
 * (priority 1), the demand dropped and marked paid (`oolite_intership`, the
 * ship's own `cd`), then `behaviourFleeCombat`.
 */
export function behaviourPayOffPirates(ctx: AiContext): void {
  const demand = cargoDemand(ctx.ai, "cargodemand");
  ctx.ctl.dumpCargo(ctx.self, demand);
  communicate(
    ctx,
    "oolite_agreeingToDumpCargo",
    { oolite_demandSize: String(demand) },
    1,
  );
  setCargoDemand(ctx.ai, "cargodemand", -1);
  setCargoDemand(ctx.ai, "cargodemandpaid", 1);
  behaviourFleeCombat(ctx);
}

// ---------------------------------------------------------------------------
// Fights

/**
 * Oolite's Thargoid special case (`:2907-2915`, `:3504-3512`): with
 * `oolite_flag_noSpecialThargoidReaction` set, a ship that is no Thargoid
 * and whose non-Thargoid target targets a Thargoid turns on it
 * (`respondToThargoids`) and attacks. No ported tree sets the flag and no
 * ship is a Thargoid in v2.4. True when it attacked.
 */
function thargoidReaction(ctx: AiContext, target: EntityId): boolean {
  if (!treeFlag(ctx, "noSpecialThargoidReaction")) return false;
  const theirs = targetOf(ctx, target);
  if (
    scanClassOf(ctx, ctx.self) !== "CLASS_THARGOID" &&
    scanClassOf(ctx, target) !== "CLASS_THARGOID" &&
    theirs !== NO_ENTITY &&
    scanClassOf(ctx, theirs) === "CLASS_THARGOID"
  ) {
    respondToThargoids(ctx, theirs, true);
    ctx.ctl.perform(ctx.self, "ATTACK_TARGET");
    return true;
  }
  return false;
}

/**
 * Entering or continuing the attack on the target (`:2935-2947`,
 * `:3534-3543`): entering (no hostile target yet) is announced at priority
 * 3 and asks the group for help; the ship's own `helpRequestReceived` runs
 * inline at the call (D-21), with no hostile target yet, and reconsiders
 * (`:5093-5107`). Continuing is announced at priority 4.
 */
function announceAttack(ctx: AiContext): void {
  const self = ctx.self;
  const target = targetOf(ctx, self);
  if (target === NO_ENTITY) return;
  if (!ctx.view.hasHostileTarget(self)) {
    // entering attack mode
    broadcastAttackMessage(ctx, target, "beginning", 3);
    ctx.ctl.requestHelpFromGroup(self);
  } else {
    broadcastAttackMessage(ctx, target, "continuing", 4);
  }
}

/**
 * `behaviourRepelCurrentTarget` (`:3490-3553`): the witchspace entry time is
 * forgotten and the standard set applied; without a valid ship target,
 * reconsider.
 *
 * - **Repelled** (the target is no longer aggressive): the escort group
 *   stands down through `ShipControl.standDownEscorts` (D-22), which walks
 *   Oolite's `escortGroup.ships` with the ship itself first (the group is
 *   created on first read with the ship in it, `ShipEntity.m:5991-5999`), so
 *   the ship's own target clear and its `shipTargetLost` happen inside that
 *   call (`:3525`, round-3 R3-M5); then the target leaves the defense targets
 *   and the target is cleared (`:3529-3530`), which finds no target left and
 *   posts nothing.
 * - **Still aggressive**: the attack is announced (`announceAttack`, the
 *   help request with its inline handler, D-21); a ship at full energy
 *   whose tree lets its escorts cover its retreat and that has escorts
 *   flees; else it attacks.
 */
export function behaviourRepelCurrentTarget(ctx: AiContext): void {
  const self = ctx.self;
  forgetWitchspaceEntry(ctx);
  applyStandard(ctx);
  const target = targetOf(ctx, self);
  if (target === NO_ENTITY || !isShipEntity(ctx, target)) {
    reconsiderNow(ctx);
    return;
  }
  if (thargoidReaction(ctx, target)) return;
  if (!isAggressive(ctx, target)) {
    // repelling succeeded: also tell escorts to stop attacking it
    ctx.ctl.standDownEscorts(self, target);
    removeDefenseTarget(ctx.ai, target, (id) => ctx.view.isValid(id));
    clearTarget(ctx);
    return;
  }
  announceAttack(ctx);
  const own = ctx.view.ship(self);
  if (
    own !== undefined &&
    own.energy === own.maxEnergy &&
    treeFlag(ctx, "escortsCoverRetreat") &&
    escortGroupShips(ctx, self).length > 1
  ) {
    // if has escorts, and is not yet taking damage, run and let the
    // escorts take them on
    ctx.ctl.perform(self, "FLEE_TARGET");
    return;
  }
  ctx.ctl.perform(self, "ATTACK_TARGET");
}

// ---------------------------------------------------------------------------
// Cuts (plan 23-25's cut rows)

/**
 * `behaviourSunskim` (`:3705-3712`), a recorded cut: Wegolite has no NPC
 * sun-skimming, so `conditionSunskimPossible` and `conditionReadyToSunskim`
 * are false (plan 23-14) and no tree selects it. Registered as Oolite has it
 * (the standard and scooping sets, then fly to range) for the reach.
 */
export function behaviourSunskim(ctx: AiContext): void {
  applyHandlers(ctx, "sunskim");
  ctx.ctl.perform(ctx.self, "FLY_RANGE_FROM_DESTINATION");
}

// ---------------------------------------------------------------------------
// Escorts

/**
 * `behaviourEscortMothership` (`:3130-3143`): with a group leader the
 * formation is announced (priority 4); the escort set (standard, then
 * escort) is applied and the ship takes its formation slot
 * (`performEscort`, FORMATION_FORM_UP) at range 0. Oolite reads
 * `this.ship.group.leader` and would throw without a group; here no group
 * reads as no leader.
 */
export function behaviourEscortMothership(ctx: AiContext): void {
  const group = groupOf(ctx, ctx.self);
  const leader = group === NO_ENTITY ? NO_ENTITY : leaderOf(ctx, group);
  if (leader !== NO_ENTITY) {
    communicate(ctx, "oolite_escortFormation", leader, 4);
  }
  applyHandlers(ctx, "escort");
  ctx.ctl.setDesiredRange(ctx.self, 0);
  ctx.ctl.perform(ctx.self, "FORMATION_FORM_UP");
}

/**
 * `behaviourRejoinMothership` (`:3476-3487`): catch up with a distant
 * mothership as `behaviourEscortMothership` does, without the announcement.
 */
export function behaviourRejoinMothership(ctx: AiContext): void {
  applyHandlers(ctx, "escort");
  ctx.ctl.setDesiredRange(ctx.self, 0);
  ctx.ctl.perform(ctx.self, "FORMATION_FORM_UP");
}

/**
 * `behaviourOfferToEscort` (`:3432-3452`): the standard set; without a
 * scanned candidate (`oolite_scanResultSpecific`), reconsider; else offer to
 * escort it (`ShipControl.offerToEscort`, plan 23-35, whose acceptance
 * delivers the ship's own `escortAccepted` at the call, D-21) and reconsider
 * only when the offer was accepted; a refusal waits for the next scheduled
 * reconsideration.
 */
export function behaviourOfferToEscort(ctx: AiContext): void {
  applyStandard(ctx);
  const possible = readEntry(ctx.ai, "scanResultSpecific");
  if (possible === NO_ENTITY) {
    reconsiderNow(ctx);
    return;
  }
  if (ctx.ctl.offerToEscort(ctx.self, possible)) {
    // accepted
    reconsiderNow(ctx);
  }
}

/**
 * `behaviourDestroyCurrentTarget` (`:2899-2949`): the witchspace entry time
 * is forgotten and the standard set applied; the Thargoid special case
 * (`thargoidReaction`); with a target, the attack is announced and, when
 * entering attack mode, the group asked for help, the ship's own
 * `helpRequestReceived` running inline at the call (`announceAttack`, D-21);
 * then the ship attacks (`performAttack`, whose range draw stays on the
 * combat stream behind the control).
 */
export function behaviourDestroyCurrentTarget(ctx: AiContext): void {
  forgetWitchspaceEntry(ctx);
  applyStandard(ctx);
  const target = targetOf(ctx, ctx.self);
  if (target !== NO_ENTITY && thargoidReaction(ctx, target)) return;
  announceAttack(ctx);
  ctx.ctl.perform(ctx.self, "ATTACK_TARGET");
}

/**
 * The behaviours by Oolite name (the reachability guard of plan 23-25 reads
 * the keys), frozen.
 */
export const BEHAVIOURS = Object.freeze({
  behaviourApproachDestination,
  behaviourDestroyCurrentTarget,
  behaviourDockWithStation,
  behaviourEnterWitchspace,
  behaviourEscortMothership,
  behaviourFleeCombat,
  behaviourLeaveVicinityOfDestination,
  behaviourLeaveVicinityOfTarget,
  behaviourOfferToEscort,
  behaviourPayOffPirates,
  behaviourReconsider,
  behaviourRejoinMothership,
  behaviourRepelCurrentTarget,
  behaviourSunskim,
} satisfies Record<string, Behaviour>);
