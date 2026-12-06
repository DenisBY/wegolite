// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate replays' shared frame and state (Phase 23.1 plan 23.1-11), for
 * the configuration and waypoint replay tests:
 *
 * - **The frame.** The fixtures hold Oolite's world, where Wegolite's is the
 *   same world with z negated (`src/sim/world/layout.ts` rule 4). The replay
 *   hands the port the recorded world in Wegolite's frame (every position z
 *   negated, an orientation `(w, x, y, z)` as `(w, -x, -y, z)`, the same
 *   rotation seen in the mirror) and its tests compare positions back in
 *   Oolite's, so a port that confuses the frames fails.
 * - **The state.** `oolitePark` with the pirate parameters, and the entry
 *   parameters `restoreEntryState` leaves to the port plans.
 * - **The groups.** The recorded group joins before the eval.
 */

import {
  cachedPosition,
  readEntry,
  readSlot,
  setCachedPosition,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type {
  BodyView,
  ShipView,
  WorldView,
} from "../../../../src/sim/world/view.js";
import type { AiFixture, AiValue } from "../../../oracles/ai/schema.js";
import { decodeRecorded, oolitePark, replayRecorded } from "./eval-replay.js";
import type {
  EvalEntry,
  IndexedEval,
  OoliteState,
  RecordedReplay,
  ReplayOptions,
} from "./eval-replay.js";
import { swapRemoved } from "./replay.js";

/** Oolite's world and Wegolite's are mirror images in z (`layout.ts` rule 4). */
export function mirror(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: -v.z };
}

/** A recorded position as a list in the other frame. */
export function mirrorList(v: readonly number[]): number[] {
  const [x = 0, y = 0, z = 0] = v;
  return [x, y, -z];
}

/** `body` in the other frame: its position mirrored, its rotation seen in the mirror. */
export function mirrorBody<T extends BodyView>(body: T): T {
  const q = body.orientation;
  return {
    ...body,
    position: mirror(body.position),
    orientation: { w: q.w, x: -q.x, y: -q.y, z: q.z },
  };
}

/** The replay's view of the recorded world, in Wegolite's frame. */
export function inWegoliteFrame(view: WorldView): WorldView {
  return {
    ...view,
    body: (id) => {
      const body = view.body(id);
      return body === undefined ? undefined : mirrorBody(body);
    },
    ship: (id): ShipView | undefined => {
      const ship = view.ship(id);
      return ship === undefined
        ? undefined
        : { ...mirrorBody(ship), destination: mirror(ship.destination) };
    },
    locationFromCode: (code, random) =>
      mirror(view.locationFromCode(code, random)),
  };
}

/**
 * `view` with the trace's recorded group joins before `at` applied as
 * `setGroup:` does (`ShipEntity.m:5975-5989`): the ship reads its new group,
 * is swap-removed from the one it left and appended to the new one (the
 * pirate condition replay's `withRecordedGroups`, joins only: no recorded
 * move before a configuration eval takes a ship out of a group it leads).
 */
export function withRecordedJoins(
  view: WorldView,
  fixture: AiFixture,
  at: IndexedEval,
): WorldView {
  const joins = new Map<EntityId, EntityId>();
  for (const e of fixture.trace.slice(0, at.index)) {
    if (e.type !== "set" || e.member !== "group" || e.on !== undefined) {
      continue;
    }
    const value = e.value;
    const ref =
      typeof value === "object" && value !== null && "ref" in value
        ? value.ref
        : undefined;
    const match = typeof ref === "string" ? /^group:(\d+)$/.exec(ref) : null;
    joins.set(e.ship, match === null ? NO_ENTITY : Number(match[1]));
  }
  if (joins.size === 0) return view;
  return {
    ...view,
    ship: (id) => {
      const ship = view.ship(id);
      const group = joins.get(id);
      return ship === undefined || group === undefined
        ? ship
        : { ...ship, groupId: group };
    },
    groupMembers: (group) => {
      let members = view.groupMembers(group);
      for (const [id, to] of joins) {
        const from = view.ship(id)?.groupId ?? NO_ENTITY;
        if (to === group && !members.includes(id)) members = [...members, id];
        else if (from === group && to !== group) {
          members = swapRemoved(members, id);
        }
      }
      return [...members];
    },
  };
}

export function ref(id: number): number | null {
  return id === 0 ? null : id;
}

export function numberOrNull(value: number): number | null {
  return value === -1 ? null : value;
}

/**
 * `oolitePark` with the pirate parameters, positions in Oolite's frame: the
 * dropped cargo, the selected planet, the waypoint and its range (`wpcur`)
 * and the lurk point.
 */
export function pirateState(ai: AiComponent): OoliteState {
  const park = oolitePark(ai);
  const position = park["__cache.oolite_position"];
  const waypoint = readSlot(ai.params, "wpcur");
  const lurk = readSlot(ai.params, "lurk");
  return {
    ...park,
    "__cache.oolite_position": Array.isArray(position)
      ? mirrorList(position)
      : null,
    oolite_cargoDropped: numberOrNull(readEntry(ai, "cargoDropped")),
    oolite_selectedPlanet: ref(readSlot(ai.params, "pln") ?? 0),
    oolite_waypoint: waypoint === null ? null : mirrorList(waypoint),
    oolite_waypointRange: waypoint === null ? null : (waypoint[3] ?? null),
    oolite_pirateLurk: lurk === null ? null : mirrorList(lurk),
  };
}

/** A recorded vector parameter in Wegolite's frame; null when unset. */
export function recordedVector(value: AiValue | undefined): number[] | null {
  const decoded = value === undefined ? null : decodeRecorded(value);
  return Array.isArray(decoded) ? mirrorList(decoded) : null;
}

/**
 * Restore what `restoreEntryState` leaves to the port plans
 * (`UNREAD_PARAMETERS`): the waypoint, its range and the lurk point, in
 * Wegolite's frame; and the cached position moved into it.
 */
export function restorePirateEntry(ai: AiComponent, entry: EvalEntry): void {
  const parameters = entry.entry.parameters;
  const waypoint = recordedVector(parameters["oolite_waypoint"]);
  const range = parameters["oolite_waypointRange"];
  writeSlot(
    ai.params,
    "wpcur",
    waypoint === null || typeof range !== "number"
      ? null
      : [...waypoint, range],
  );
  writeSlot(ai.params, "lurk", recordedVector(parameters["oolite_pirateLurk"]));
  const position = cachedPosition(ai);
  if (position !== null) setCachedPosition(ai, mirror(position));
}

/** What one pirate replay saw beyond `replayRecorded`'s record. */
export interface PirateReplay<T> extends RecordedReplay<T> {
  /** `pirateState` after the restore and the caller's arrange. */
  readonly pirateBefore: OoliteState;
}

/**
 * Replay `at` through `fn` in Wegolite's frame on the constant-free replay
 * tree (no pirate tree is ported before plan 23.1-15), the recorded group
 * joins applied and the pirate entry parameters restored; `options` wraps the
 * view and arranges the component last.
 */
export function replayPirate<T>(
  fixture: AiFixture,
  at: IndexedEval,
  fn: (ctx: AiContext) => T,
  options: ReplayOptions = {},
): PirateReplay<T> {
  let pirateBefore: OoliteState = {};
  const run = replayRecorded(fixture, at, fn, {
    ...options,
    tree: "replay",
    wrapView: (fake) => {
      const view = inWegoliteFrame(withRecordedJoins(fake, fixture, at));
      return options.wrapView?.(view) ?? view;
    },
    arrange: (ai) => {
      restorePirateEntry(ai, at.entry);
      options.arrange?.(ai);
      pirateBefore = pirateState(ai);
    },
  });
  return { ...run, pirateBefore };
}
