// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `createWorldView`: the read-only `WorldView` over a world, a layout and the
 * live player (FOUND-13, D-06, D-07).
 *
 * The world never holds the player: the `FlightState` comes in per call, so a
 * Load or an arrival cannot leave a view reading a replaced object (G-8). The
 * five static entities (ids 1-5) resolve through the world's stored records and
 * `layout[record.layoutKey]` at call time, so the layout stays the single
 * authority for their geometry (D-07). Every vector and quaternion that leaves
 * this module is made by `copyVec` and `copyQuat`, so no path hands out a live
 * reference (FOUND-13, Pitfall 19).
 *
 * A buoy (Phase 18, PD-06) is reported at its live position, `buoyPosition`:
 * the layout position plus the world's `buoys.<key>.offset` (PD-02), the
 * layout position itself while that offset is zero, so a world whose buoys
 * never moved reads the same numbers as before. A destroyed buoy
 * (`isBuoyDestroyed`) is not located at all: Oolite removes the entity, so it
 * is neither a valid id, nor a body, nor a scan hit, and an AI or proximity
 * alert that names it lapses.
 *
 * Per-world id scope (CONTEXT D-06 as amended 2026-11-12): the view answers for
 * the ids of its own world only.
 */

import type { PlayerStanding } from "../combat/state.js";
import type { FlightState } from "../flight/state.js";
import { SCANNER_MAX_RANGE } from "../flight/torus.js";
import { axisAngle, mul } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import type { NpcStepFacts } from "../npc/stats.js";
import type { Entity } from "./entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "./ids.js";
import type { EntityId } from "./ids.js";
import type { SystemLayout } from "./layout.js";
import { compareZOrder, OOLITE_Z } from "./sorted-lists.js";
import { buoyPosition, isBuoyDestroyed } from "./statics.js";
import type {
  BodyView,
  ScanFilter,
  ShipView,
  StandingView,
  WorldView,
} from "./view.js";
import { staticEntity } from "./world.js";
import type { World } from "./world.js";

function copyVec(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function copyQuat(q: Quat): Quat {
  return { w: q.w, x: q.x, y: q.y, z: q.z };
}

function copyBody(body: BodyView): BodyView {
  return {
    id: body.id,
    kind: body.kind,
    scanClass: body.scanClass,
    position: copyVec(body.position),
    orientation: copyQuat(body.orientation),
    speed: body.speed,
    radius: body.radius,
  };
}

function distanceSquared(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

/** A scan hit before ordering. */
interface ScanHit {
  readonly id: EntityId;
  readonly distanceSq: number;
}

/**
 * Oolite's `MAX_SCAN_NUMBER` (`ShipEntity.h:99`): the most ships one
 * `checkScanner` reports. A behavioural constant of the port (fidelity), not a
 * safety bound, so it lives here and not in `./limits.ts`.
 */
export const MAX_SCAN_NUMBER = 32;

/** The scanner's reach squared: Oolite's `scannerRange2` for `SCANNER_MAX_RANGE`. */
const SCANNER_RANGE2 = SCANNER_MAX_RANGE * SCANNER_MAX_RANGE;

/** The scan classes `checkScannerIgnoringUnpowered` skips (`ShipEntity.m:8493-8522`). */
function isUnpowered(body: BodyView): boolean {
  return body.scanClass === "CLASS_CARGO" || body.scanClass === "CLASS_ROCK";
}

/**
 * A view of `world` as seen by AI code. `player` is read on every call through
 * the object it was created with; create a new view after replacing the
 * `FlightState`. The returned view is read-only and hands out copies.
 *
 * `playerRadius` is the player's hull collision radius in metres, reported as
 * `body(PLAYER_ID).radius`. The world step passes it from its facts; a caller
 * that omits it gets 0.
 *
 * `standing` is the player's `PlayerCombatState.standing`, read on each
 * `playerStanding()` call and copied (Phase 21); a caller that omits it gets the
 * pristine standing. No call site passes it yet (Phase 25 does).
 *
 * `facts` is the tick's `NpcStepFacts` (Phase 23, plan 23-04): the members that
 * read facts the world cannot hold (the system, the player's ident lock) answer
 * from it, and with it absent answer their documented empty values, so a world
 * stepped without them reads nothing new.
 */
export function createWorldView(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  playerRadius = 0,
  standing?: PlayerStanding,
  facts?: NpcStepFacts,
): WorldView {
  /**
   * The body for `id` with live references inside it. Private: every public
   * return path copies the result through `copyBody` or `copyVec`/`copyQuat`.
   */
  function locate(id: EntityId): BodyView | undefined {
    if (id === PLAYER_ID) {
      return {
        id: PLAYER_ID,
        kind: "player",
        scanClass: "CLASS_PLAYER",
        position: player.position,
        orientation: player.orientation,
        speed: player.speed,
        radius: playerRadius,
      };
    }
    const record = staticEntity(world, id);
    if (record !== undefined) {
      const key = record.layoutKey;
      const buoyKey =
        key === "witchpoint" || key === "navBuoy" ? key : undefined;
      // A destroyed buoy is gone from the view (Oolite removes the entity).
      if (buoyKey !== undefined && isBuoyDestroyed(world, buoyKey)) {
        return undefined;
      }
      // The station's presentation roll lives in `stationAngle`; compose it
      // exactly as the renderer does (src/render/bodies/station.ts): the base
      // orientation first, then the roll about local +Z.
      const orientation: Quat =
        record.kind === "station"
          ? mul(layout.stationBaseQuat, axisAngle(0, 0, 1, player.stationAngle))
          : { w: 1, x: 0, y: 0, z: 0 };
      const body = layout[key];
      return {
        id: record.id,
        kind: record.kind,
        scanClass: record.scanClass,
        position:
          buoyKey === undefined
            ? body.position
            : buoyPosition(world, layout, buoyKey),
        orientation,
        speed: 0,
        radius: body.radius,
      };
    }
    const entity = world.store.get(id);
    if (entity === undefined) return undefined;
    return {
      id: entity.id,
      kind: entity.kind,
      scanClass: entity.scanClass,
      position: entity.position,
      orientation: entity.orientation,
      speed: entity.speed,
      radius: entity.radius,
    };
  }

  function shipOf(entity: Entity): ShipView {
    return {
      id: entity.id,
      kind: entity.kind,
      scanClass: entity.scanClass,
      position: copyVec(entity.position),
      orientation: copyQuat(entity.orientation),
      speed: entity.speed,
      radius: entity.radius,
      behaviour: entity.nav.behaviour,
      targetId: entity.nav.targetId,
      destination: copyVec(entity.nav.destination),
      desiredRange: entity.nav.desiredRange,
      desiredSpeed: entity.nav.desiredSpeed,
      bounty: entity.bounty,
      role: entity.role,
      groupId: entity.groupId,
      energy: entity.energy,
      maxEnergy: entity.maxEnergy,
      cargo: entity.cargo,
      accuracy: entity.steer.accuracy,
      escortSlot: entity.steer.escortSlot,
      ownerId: entity.ownerId,
    };
  }

  /**
   * Oolite's `isShip` bodies the scanner may report, live at call time: every
   * live dynamic entity, the main station, a buoy that is not destroyed and
   * the player unless docked or dead (`isValidTarget`,
   * `ShipEntity.m:8638-8656`, refuses a docked or dead ship; of the located
   * bodies only the player can be either). Planet and sun are no ships (the
   * C's "skip non-ships").
   */
  function scannerBody(id: EntityId): BodyView | undefined {
    if (id === PLANET_ID || id === SUN_ID) return undefined;
    if (
      id === PLAYER_ID &&
      (player.mode === "docked" || player.mode === "dead")
    ) {
      return undefined;
    }
    return locate(id);
  }

  /** The memoised z order of the scanner's bodies, built at the first `scanner` call. */
  let zOrder: readonly EntityId[] | undefined;
  function scannerZOrder(): readonly EntityId[] {
    if (zOrder !== undefined) return zOrder;
    const bodies: BodyView[] = [];
    for (const id of [
      MAIN_STATION_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
      PLAYER_ID,
    ]) {
      const body = scannerBody(id);
      if (body !== undefined) bodies.push(body);
    }
    for (const entity of world.store.live) {
      if (entity.dead) continue;
      const body = locate(entity.id);
      if (body !== undefined) bodies.push(body);
    }
    bodies.sort(compareZOrder);
    zOrder = bodies.map((body) => body.id);
    return zOrder;
  }

  /** Every id a scan may report, ascending within each group. */
  function candidateIds(): EntityId[] {
    const ids: EntityId[] = world.statics.map((record) => record.id);
    ids.push(PLAYER_ID);
    for (const entity of world.store.live) {
      if (!entity.dead) ids.push(entity.id);
    }
    return ids;
  }

  return {
    tick: player.tick,
    playerId: PLAYER_ID,
    isValid(id: EntityId): boolean {
      return locate(id) !== undefined;
    },
    body(id: EntityId): BodyView | undefined {
      const found = locate(id);
      return found === undefined ? undefined : copyBody(found);
    },
    ship(id: EntityId): ShipView | undefined {
      const entity = world.store.get(id);
      return entity === undefined ? undefined : shipOf(entity);
    },
    scan(
      self: EntityId,
      range: number,
      filter?: ScanFilter,
    ): readonly EntityId[] {
      if (!Number.isFinite(range) || range < 0) return [];
      const origin = locate(self);
      if (origin === undefined) return [];
      const rangeSq = range * range;
      const kinds = filter?.kinds;
      const hits: ScanHit[] = [];
      for (const id of candidateIds()) {
        if (id === self) continue;
        const body = locate(id);
        if (body === undefined) continue;
        if (kinds !== undefined && !kinds.includes(body.kind)) continue;
        const distanceSq = distanceSquared(origin.position, body.position);
        if (distanceSq <= rangeSq) hits.push({ id, distanceSq });
      }
      hits.sort((a, b) =>
        a.distanceSq < b.distanceSq
          ? -1
          : a.distanceSq > b.distanceSq
            ? 1
            : a.id - b.id,
      );
      return hits.map((hit) => hit.id);
    },
    mainStation(): EntityId {
      return MAIN_STATION_ID;
    },
    mainPlanet(): EntityId {
      return PLANET_ID;
    },
    sun(): EntityId {
      return SUN_ID;
    },
    playerStanding(): StandingView {
      return {
        legalStatus: standing?.legalStatus ?? 0,
        kills: standing?.kills ?? 0,
      };
    },
    groupLeader(groupId: EntityId): EntityId {
      // A linear scan: a world holds at most `MAX_WORLD_GROUPS` records.
      for (const group of world.groups) {
        if (group.id === groupId) return group.leader;
      }
      return NO_ENTITY;
    },
    scanner(self: EntityId, ignoreUnpowered = false): readonly EntityId[] {
      const order = scannerZOrder();
      const origin = scannerBody(self);
      const at = order.indexOf(self);
      if (origin === undefined || at < 0) return [];
      const selfZ = OOLITE_Z(origin.position);
      const found: EntityId[] = [];
      // One direction of the C's walk: `step` -1 follows `z_previous` (down
      // the list), +1 `z_next`. A dead or retired id is skipped as the C skips
      // a non-ship, and so is an unpowered body when asked, before the window
      // test. The window test ends the direction; the range test only filters.
      const walk = (step: -1 | 1): void => {
        for (
          let i = at + step;
          i >= 0 && i < order.length && found.length < MAX_SCAN_NUMBER;
          i += step
        ) {
          const id = order[i];
          if (id === undefined) break;
          const body = scannerBody(id);
          if (body === undefined) continue;
          if (ignoreUnpowered && isUnpowered(body)) continue;
          const z = OOLITE_Z(body.position);
          const inWindow =
            step < 0
              ? z > selfZ - SCANNER_MAX_RANGE
              : z < selfZ + SCANNER_MAX_RANGE;
          if (!inWindow) break;
          if (
            distanceSquared(origin.position, body.position) < SCANNER_RANGE2
          ) {
            found.push(id);
          }
        }
      };
      walk(-1);
      walk(1);
      return found;
    },
    playerIdentTarget(): EntityId {
      return facts?.playerIdentTarget ?? NO_ENTITY;
    },
    systemInfo: () => undefined,
    systemsInRange: () => [],
    distanceToSystem: () => -1,
    routeTo: () => [],
    stationAllegiance: () => undefined,
    equipment: () => false,
    fuel: () => 0,
    cargoSpace: () => ({ capacity: 0, used: 0, available: 0 }),
    systems: () => ({ home: -1, destination: -1 }),
    shipInRoleCategory: () => false,
    safeCourse: () => undefined,
    courseHazard: () => NO_ENTITY,
  };
}
