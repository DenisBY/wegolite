// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The main station's launches (plan 25-14, D-01): the two launch rules of
 * Oolite's station, their shared counter and the launch queue.
 *
 * - `queuePolice` is `launchPolice` (`StationEntity.m:1311-1364`): up to four
 *   ships per call while fewer than `STATION_MAX_POLICE` (8) are out, each an
 *   `interceptor` when `(Ranrot() & 3) + 9 < techlevel`, else `police`.
 * - `queueDefender` is `launchDefenseShip` (`:1367-1459`): one ship while
 *   fewer than `STATION_MAX_DEFENSE_SHIPS` (3) are out, an `interceptor` when
 *   `(Ranrot() & 7) + 6 <= techlevel`, else `police`.
 * - Both count into `World.station.launched`, Oolite's `defenders_launched`,
 *   when they queue a ship (`defenders_launched++`); only a docking
 *   (`addShipToStationCount:`, `:1066-1083`) or the drop of a queued ship
 *   that never launched (Oolite never counts it) lowers it, never a death.
 * - A queued ship goes to the front of `World.station.pending`, as
 *   `addShipToLaunchQueue:withPriority:YES` puts it (`DockEntity.m:790-802`),
 *   so the last queued leaves first. `releasePending` launches the first entry
 *   once per tick in the world step's departure phase, as the dock releases one
 *   ship per update (`DockEntity.m:1130-1145`), through `launchFromStation`, the
 *   one launch path, whose block keeps two launches at least 6 s apart.
 *
 * The station (`./station-responder.ts`) decides; `stationLaunchPort` is its
 * launch port on the world. Without the launch facts (traffic or the AI off)
 * there is no port, so nothing is queued or counted and such a world hashes as
 * before.
 *
 * The draws: Oolite's `Ranrot()` and the new ship's set-up draws come from one
 * global stream. Here each comes from the stateless "station" fork of the
 * world seed for `MAIN_STATION_ID`, mixed with the tick, a salt per use and
 * the queue position, so no existing stream moves and a snapshot replays the
 * same ships (T-25-39).
 */
import { dockInstruction } from "../ai/priority/state.js";
import type { StationLaunchFacts } from "../npc/stats.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import { createShipControl } from "./control-impl.js";
import {
  deferLaunch,
  holdLaunchesAfterAbort,
  launchFromStation,
} from "./departure.js";
import type { DockingPort, LaunchPlayer } from "./departure.js";
import { ensureStationGroup } from "./group-members.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "./ids.js";
import type { EntityId } from "./ids.js";
import { MAX_STATION_LAUNCHED, MAX_STATION_PENDING } from "./limits.js";
import { roleExists } from "./population/kit.js";
import { buildStationLaunchShip } from "./population/spawn.js";
import type { PopulationDraws } from "./population/streams.js";
import { STATION_MAX_POLICE } from "./station-responder.js";
import type {
  StationDefenseAnswer,
  StationLaunchPort,
} from "./station-responder.js";
import type { WorldView } from "./view.js";
import { postAiEvent } from "./world.js";
import type {
  StationPendingRole,
  StationTargetedLaunch,
  World,
} from "./world.js";

/** Oolite's `max_defense_ships` default (`StationEntity.m:599`): `launchDefenseShip` returns at it. */
export const STATION_MAX_DEFENSE_SHIPS = 3;

/** The ships one `launchPolice` call queues at most (`StationEntity.m:1329`). */
const POLICE_PER_CALL = 4;

/** The salts of the stateless launch draws: one per use, so no two uses share a draw. */
const POLICE_ROLE_SALT = 1;
const DEFENCE_ROLE_SALT = 2;
const SHIP_SALT = 3;

const U32_RANGE = 4_294_967_296;

/**
 * The main station's launch port on `world` for the evaluation or hit of
 * `tick` (plan 25-14), or undefined without the launch facts: then the
 * station decides and launches nothing.
 */
export function stationLaunchPort(
  world: World,
  view: WorldView,
  facts: StationLaunchFacts | undefined,
  tick: number,
): StationLaunchPort | undefined {
  if (facts === undefined) return undefined;
  return {
    launchPolice: (target) => {
      queuePolice(world, target, facts, tick);
    },
    launchDefenseShip: (target) =>
      queueDefender(world, view, target, facts, tick),
  };
}

/**
 * `launchPolice` (`StationEntity.m:1311-1364`): while fewer than
 * `STATION_MAX_POLICE` ships are out, up to four ships against `target`, each
 * counted and put in front of the queue. The role draw is
 * `(Ranrot() & 3) + 9 < techlevel` for an interceptor, a fresh draw each
 * iteration (keyed by the queue length before the call plus the iteration);
 * a role no record carries queues nothing (`newShipWithRole:` gives nil) and
 * the loop goes on with the next draw.
 * The responder calls this only with a live target below the cap (it handles
 * a lost one itself, `noteLostTarget`); at the cap the loop does not run.
 * The dockings are aborted after the loop, so also at the cap
 * (`abortAllDockings`, `:1364`). Returns the number queued.
 */
export function queuePolice(
  world: World,
  target: EntityId,
  facts: StationLaunchFacts,
  tick: number,
): number {
  let queued = 0;
  const base = pendingLength(world);
  for (
    let i = 0;
    i < POLICE_PER_CALL && world.station.launched < STATION_MAX_POLICE;
    i += 1
  ) {
    const draw = u32Draw(world, tick, POLICE_ROLE_SALT, base + i);
    const role: StationPendingRole =
      (draw & 3) + 9 < facts.techlevel ? "interceptor" : "police";
    if (!roleExists(facts.records, role)) continue;
    if (!enqueue(world, { kind: "police", role, target })) break;
    queued += 1;
  }
  abortAllDockings(world, tick);
  return queued;
}

/**
 * `launchDefenseShip` (`StationEntity.m:1367-1459`), in Oolite's order: the
 * role draw `(Ranrot() & 7) + 6 <= techlevel` for an interceptor; refused
 * while `STATION_MAX_DEFENSE_SHIPS` or more ships are out (police included,
 * the counter is shared); `targetLost` when `target` is not alive, so the
 * station runs `noteLostTarget`; refused when no record carries the role;
 * else one ship against `target`, counted and put in front of the queue, and
 * the dockings are aborted (`:1458`), which no refusal does.
 */
export function queueDefender(
  world: World,
  view: WorldView,
  target: EntityId,
  facts: StationLaunchFacts,
  tick: number,
): StationDefenseAnswer {
  const draw = u32Draw(world, tick, DEFENCE_ROLE_SALT, pendingLength(world));
  const role: StationPendingRole =
    (draw & 7) + 6 <= facts.techlevel ? "interceptor" : "police";
  if (world.station.launched >= STATION_MAX_DEFENSE_SHIPS) return "refused";
  if (target === NO_ENTITY || !view.isValid(target)) return "targetLost";
  if (!roleExists(facts.records, role)) return "refused";
  if (!enqueue(world, { kind: "defence", role, target })) return "refused";
  abortAllDockings(world, tick);
  return "queued";
}

/**
 * `abortAllDockings` (`DockEntity.m:89-127`) after a launch decision: every
 * live ship that holds docking instructions (the stand-in's approach queue,
 * E-265), in ascending id, is sent `stationWithdrewDockingClearance` (the
 * legacy `DOCKING_ABORTED` message is a cut: no legacy AI), and the launch
 * block moves to 6 s after `tick` (`last_launch_time = now`, `:126`), so the
 * first queued ship leaves 6 s after the decision. The instructions
 * themselves stay: Oolite's station forgets the ship (`shipsOnApproach`),
 * which the stand-in does not keep, and the ship's response drops its
 * docking station and reconsiders. `no_docking_while_launching` (`:93`), which
 * answers `TRY_AGAIN_LATER` to a new request while ships wait to launch, is
 * cut with the queue's other answers (E-265).
 */
function abortAllDockings(world: World, tick: number): void {
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.ai === null) continue;
    if (dockInstruction(entity.ai) === null) continue;
    postAiEvent(world, {
      to: entity.id,
      name: "stationWithdrewDockingClearance",
    });
  }
  holdLaunchesAfterAbort(world, tick);
}

/**
 * The dock's release of one queued ship (`DockEntity.m:1130-1145`), once per
 * tick in the departure phase. Nothing without an entry, the port or the
 * launch facts, and nothing while the launch block lies ahead (the group
 * record is not touched then, so a waiting queue does not make and prune it
 * every tick). Otherwise the station's group record is made sure of
 * (`ensureStationGroup`; when it cannot be made, at `MAX_WORLD_GROUPS`, the
 * ship gets no group), the first entry's ship is built
 * (`buildStationLaunchShip`) and launched (`launchFromStation`):
 *
 * - launched: the entry leaves the queue, the ship takes its accuracy and,
 *   when the entry's target is still alive, that target (`addTarget:`);
 * - a wait: the entry stays (the slot is blocked or occupied);
 * - refused at the entity cap (`storeFull`, `idExhausted`): the entry stays
 *   and the slot is blocked 2 s ahead (`deferLaunch`), so no spawn is tried
 *   before then;
 * - any other refusal, or no ship for the role: the entry leaves the queue,
 *   which could never launch it, and the counter goes down by one (floored
 *   at 0): Oolite counts only a ship that was built and fits the dock
 *   (`StationEntity.m:1344-1359`, `:1416-1428`).
 *
 * A traffic entry (plan 26-07) is not built yet: once the block allows a
 * release, it leaves the queue and the counter, which never counted it, stays
 * as it is; plan 26-09 builds it. A patrol entry leaves the queue as a
 * police entry no record can build does, the counter down by one (floored at
 * 0); plan 26-11 builds it. Neither touches the station's group record.
 *
 * A record made for a launch that waits or is refused stays empty only until
 * the commit at the end of the same `stepWorld`, which prunes it.
 */
export function releasePending(
  world: World,
  port: DockingPort | undefined,
  player: LaunchPlayer,
  facts: StationLaunchFacts | undefined,
  tick: number,
): void {
  const pending = world.station.pending;
  const entry = pending?.[0];
  if (pending === undefined || entry === undefined) return;
  if (port === undefined || facts === undefined) return;
  const blockedUntil = world.station.launchBlockedUntil;
  if (blockedUntil !== undefined && tick < blockedUntil) return;
  if (entry.kind === "traffic") {
    // Plan 26-09 builds the traffic launch. Until then the entry leaves the
    // queue untouched by the counter, which never counted it (D-01).
    dropFirst(world);
    return;
  }
  if (entry.kind === "patrol") {
    // Plan 26-11 builds the patrol launch. Until then the entry leaves the
    // queue as an unlaunchable police launch does: uncounted, floored at 0.
    dropUnlaunched(world);
    return;
  }
  const grouped = ensureStationGroup(world);
  const built = buildStationLaunchShip(
    entry,
    facts.records,
    facts.systemIndex,
    drawsOf(world, tick, SHIP_SALT, pending.length),
    tick,
    grouped ? STATION_GROUP_ID : NO_ENTITY,
  );
  if (built === undefined) {
    dropUnlaunched(world);
    return;
  }
  const result = launchFromStation(world, port, player, built.init, tick);
  switch (result.kind) {
    case "wait":
      return;
    case "refused":
      if (result.reason === "storeFull" || result.reason === "idExhausted") {
        deferLaunch(world, tick);
      } else {
        dropUnlaunched(world);
      }
      return;
    case "launched": {
      dropFirst(world);
      const ship = world.store.get(result.id);
      if (ship === undefined) return;
      ship.steer.accuracy = built.accuracy;
      if (isAlive(world, entry.target)) {
        createShipControl(world, ship.id, tick).setTarget(
          ship.id,
          entry.target,
        );
      }
      return;
    }
  }
}

/** The number of queued launches. */
function pendingLength(world: World): number {
  return world.station.pending?.length ?? 0;
}

/**
 * Put `entry` in front of the queue and count it (saturating at
 * `MAX_STATION_LAUNCHED`). False, with nothing written, when the queue holds
 * `MAX_STATION_PENDING` police, defence or patrol entries already; queued
 * traffic (plan 26-07) never counts, so it never refuses a police launch. Play gets there too: a docking
 * police ship (patrol police included) or defence ship lowers the counter
 * (`countDockedShip`) while queued launches still wait, so the counter's
 * caps do not bound the queue. The launch is then dropped, where Oolite's
 * queue has no cap (FIDELITY E-384).
 */
function enqueue(world: World, entry: StationTargetedLaunch): boolean {
  const station = world.station;
  const pending = station.pending ?? [];
  let bounded = 0;
  for (const queued of pending) {
    if (queued.kind !== "traffic") bounded += 1;
  }
  if (bounded >= MAX_STATION_PENDING) return false;
  station.pending = [entry, ...pending];
  station.launched = Math.min(MAX_STATION_LAUNCHED, station.launched + 1);
  return true;
}

/**
 * Remove the first queued launch, which never left, and uncount it (floored
 * at 0, as a docking lowers it).
 */
function dropUnlaunched(world: World): void {
  dropFirst(world);
  world.station.launched = Math.max(0, world.station.launched - 1);
}

/** Remove the first queued launch; an emptied queue is absent. */
function dropFirst(world: World): void {
  const rest = world.station.pending?.slice(1) ?? [];
  if (rest.length === 0) {
    delete world.station.pending;
  } else {
    world.station.pending = rest;
  }
}

/**
 * Whether `id` is alive for a launched ship to take as its target: the player
 * always (a queue is released only in a world, which exists only while the
 * player is out of the station), a ship while it is live.
 */
function isAlive(world: World, id: EntityId): boolean {
  if (id === PLAYER_ID) return true;
  const entity = world.store.get(id);
  return entity !== undefined && !entity.dead;
}

/** The stateless launch stream of `tick`, `salt` and `position`. */
function launchSeed(
  world: World,
  tick: number,
  salt: number,
  position: number,
): number {
  const station = forkSeed(world.worldSeed, MAIN_STATION_ID, "station");
  return mix32(mix32(mix32(station, tick >>> 0), salt), position >>> 0);
}

/** One draw of the launch stream as Oolite's `Ranrot()`: an unsigned 32-bit integer. */
function u32Draw(
  world: World,
  tick: number,
  salt: number,
  position: number,
): number {
  const state = createRngState(launchSeed(world, tick, salt, position));
  return Math.floor(rngNext(state) * U32_RANGE) >>> 0;
}

/** The launch stream as the populator's draws: one stream whatever the tag. */
function drawsOf(
  world: World,
  tick: number,
  salt: number,
  position: number,
): PopulationDraws {
  const state = createRngState(launchSeed(world, tick, salt, position));
  return {
    next: () => rngNext(state),
    nextU32: () => rngNext(state) * U32_RANGE,
  };
}
