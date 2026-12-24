// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `createShipControl`: the write-only `ShipControl` for one actor in one world
 * (FOUND-13, D-06; Pitfall 7 made structural).
 *
 * Every method is a no-op unless `id` is the actor and the actor is a live
 * dynamic entity of this world, so an AI can never write another entity (T-08-12)
 * except through the closed cross-ship members of Phase 23 (D-16, D-22, D-23;
 * plan 23-06, T-23-12) and the law writes of Phase 25 (plan 25-03, T-25-06),
 * each of which writes only what Oolite's priority AI writes on another ship or
 * on the player and refuses everything else.
 * Every argument is checked against the shared serialised domain of
 * `./limits.ts`, the same domain `spawnEntity`, `sanitizeEntity` and the
 * snapshot parser enforce, so a legitimate AI write is never turned into
 * hashed repair noise one tick later (T-08-51). Out-of-domain calls are
 * ignored, never clamped, because clamping would silently change what the AI
 * asked for, and never throw, because a malformed AI write must not crash the
 * frame loop.
 *
 * Per-world id scope (CONTEXT D-06 as amended 2026-11-12): the actor id and a
 * `setTarget` target are ids of `world` only.
 */

import {
  isStarted,
  primaryAggressor,
  removeDefenseTarget,
  setCargoDemand,
  setCommsPersonality,
  setPlayerRole,
  setPrimaryAggressor,
  setWormholeTargetUntil,
  wormholeTargetUntil,
} from "../ai/priority/state.js";
import { TICKS_PER_SECOND } from "../ai/time.js";
import type { AiComponent } from "../ai/types.js";
import type { Facing } from "../combat/mounts.js";
import {
  assistedPolice,
  markOffender,
  mayRaiseBountyProperty,
  OFFENCE_ATTACKED_INNOCENT,
  OFFENCE_ATTACKED_POLICE,
  OFFENCE_SEEN_BY_POLICE,
} from "../law/legal-status.js";
import type { PlayerLaw } from "../law/legal-status.js";
import type { Vec3 } from "../math.js";
import { enterBehaviour } from "../npc/enter.js";
import { targetBody } from "../npc/target.js";
import { broadcastComms } from "./comms.js";
import type { Entity } from "./entity.js";
import { escortsOf } from "./escort-order.js";
import { addGroupMember } from "./group-members.js";
import {
  BEHAVIOUR_IDS,
  NO_ENTITY,
  PLAYER_ID,
  SHARED_PARAM_KEYS,
} from "./ids.js";
import type { BehaviourId, EntityId, SharedParamKey } from "./ids.js";
import {
  MAX_ENTITY_MAGNITUDE,
  MAX_ROLE_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
  MAX_UINT32,
  ROLE_PATTERN,
} from "./limits.js";
import type {
  DockingInstructions,
  ScriptOffence,
  ShipControl,
} from "./control.js";
import {
  dockingInstructionsFor,
  enterWormholeFor,
  exitSystemFor,
} from "./departure.js";
import type { DockingPort, ExitFacts } from "./departure.js";
import { missilePoseOf, requestMissileEnd } from "./missile-ends.js";
import type { MissilePose } from "./missile-ends.js";
import { scheduleNpcDump } from "./npc-dump.js";
import {
  dockEscortsFor,
  offerEscort,
  postDistress,
  postHelpRequest,
} from "./requests.js";
import { isBuoyDestroyed } from "./statics.js";
import type { WorldView } from "./view.js";
import {
  inlineActorIs,
  postAiEvent,
  requestFire,
  staticEntity,
} from "./world.js";
import type { World } from "./world.js";

function isUint32(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0 && n <= MAX_UINT32;
}

function isBounded(n: number): boolean {
  return Number.isFinite(n) && Math.abs(n) <= MAX_ENTITY_MAGNITUDE;
}

/** A finite value in `[0, MAX_ENTITY_MAGNITUDE]`. */
function isNonNegativeBounded(n: number): boolean {
  return isBounded(n) && n >= 0;
}

/**
 * The self-destruct delay of an abandoned police or defence hull, 10 s
 * (`oolite-priorityai.js:5586`), in ticks (`ShipControl.startSelfDestruct`).
 */
const SELF_DESTRUCT_TICKS = 10 * TICKS_PER_SECOND;

/** The status bits of each offence a script can mark (`ShipControl.markOffender`). */
const OFFENCE_BITS: Readonly<Record<ScriptOffence, number>> = {
  seenByPolice: OFFENCE_SEEN_BY_POLICE,
  attackedInnocent: OFFENCE_ATTACKED_INNOCENT,
  attackedPolice: OFFENCE_ATTACKED_POLICE,
};

/** A value `writeShared` carries; each field takes one shape of it. */
type SharedValue = number | boolean | string;

/** Write one shared field when `value` has its shape; otherwise nothing. */
type SharedFieldWriter = (ai: AiComponent, value: SharedValue) => void;

/**
 * A cargo count (`cargodemand`, `cargodemanded`): finite, non-negative and
 * inside the shared magnitude. Oolite only ever writes a positive count there
 * (`oolite-priorityai.js:3640-3668`); -1 is the packed "unset" of `cd`, so a
 * negative value would be a cross-ship delete, which Oolite never does.
 */
function isCargoCount(value: SharedValue): value is number {
  return typeof value === "number" && isNonNegativeBounded(value);
}

/** A role: a non-empty `ROLE_PATTERN` string of at most `MAX_ROLE_LENGTH`. */
function isRole(value: SharedValue): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_ROLE_LENGTH &&
    ROLE_PATTERN.test(value)
  );
}

/** A comms personality: a string of at most `MAX_SNAPSHOT_STRING_LENGTH`. */
function isPersonality(value: SharedValue): value is string {
  return (
    typeof value === "string" && value.length <= MAX_SNAPSHOT_STRING_LENGTH
  );
}

/**
 * The reset of a group member's dropped-cargo count
 * (`configurationForgetCargoDemand`, `oolite-priorityai.js:4808-4815`): the
 * number 0 and nothing else. Oolite's only cross-ship write of
 * `oolite_cargoDropped` is that reset; a member's own count grows only on
 * the member itself (`:5008`, `:5608`).
 */
function isCargoDroppedReset(value: SharedValue): value is 0 {
  return value === 0;
}

/**
 * The closed per-key field table of `writeShared` (D-23; plan 23-06 round-2
 * R2-M1): only the fields Oolite writes on another ship
 * (`oolite-priorityai.js`, pin 7437f22). `cd`'s `cargodemandpaid` (set and
 * deleted only on the ship itself, `:3460`, `:1519`, `:1568`) is absent, so
 * it is refused; so is the comms role, which only its own ship sets.
 * `cargoDropped` takes the value 0 only (the D-22 amendment of Phase 23.1,
 * plan 23.1-11: the group reset of `:4813`); any other value is refused.
 */
const SHARED_FIELDS: Readonly<
  Record<SharedParamKey, Readonly<Record<string, SharedFieldWriter>>>
> = Object.freeze({
  cd: Object.freeze({
    // The pirate's demand told to its victim (`:3681`).
    cargodemand: (ai: AiComponent, value: SharedValue): void => {
      if (isCargoCount(value)) setCargoDemand(ai, "cargodemand", value);
    },
    // The demand recorded with the group leader (`:3672`).
    cargodemanded: (ai: AiComponent, value: SharedValue): void => {
      if (isCargoCount(value)) setCargoDemand(ai, "cargodemanded", value);
    },
    // The recorder's demand marked met (`:2081`), packed as 1 or 0.
    cargodemandmet: (ai: AiComponent, value: SharedValue): void => {
      if (typeof value === "boolean") {
        setCargoDemand(ai, "cargodemandmet", value ? 1 : 0);
      }
    },
    // The group forgets the last demand's dropped cargo (`:4813`), 0 only.
    cargoDropped: (ai: AiComponent, value: SharedValue): void => {
      if (isCargoDroppedReset(value)) setCargoDemand(ai, "cargoDropped", 0);
    },
  }),
  prole: Object.freeze({
    // The group leader's player role, decided for it by a member (`:1184`).
    role: (ai: AiComponent, value: SharedValue): void => {
      if (isRole(value)) setPlayerRole(ai, value);
    },
  }),
  crp: Object.freeze({
    // A follower's comms personality, set by its leader (`:547`).
    personality: (ai: AiComponent, value: SharedValue): void => {
      if (isPersonality(value)) setCommsPersonality(ai, value);
    },
  }),
});

/** The writer of `key`'s `field`, looked up by own property only (no prototype names). */
function sharedFieldWriter(
  key: string,
  field: string,
): SharedFieldWriter | undefined {
  if (!(SHARED_PARAM_KEYS as readonly string[]).includes(key)) return undefined;
  const fields = SHARED_FIELDS[key as SharedParamKey];
  return Object.hasOwn(fields, field) ? fields[field] : undefined;
}

/**
 * True exactly when `createWorldView(world, ...).isValid(id)` is
 * (`./view-impl.ts`, its `locate`): the player, a static unless it is a
 * destroyed buoy, or a live dynamic entity. The one liveness rule of the
 * priority AI's defense targets (plan 23-08's `IsLive`), for world code that
 * has no view; never a live-ship test, so a defense target that is the player
 * or the station survives a write (plan 23-06 round-5 LOW).
 */
export function isValidInWorld(world: World, id: EntityId): boolean {
  if (id === PLAYER_ID) return true;
  const record = staticEntity(world, id);
  if (record !== undefined) {
    const key = record.layoutKey;
    return !(
      (key === "witchpoint" || key === "navBuoy") &&
      isBuoyDestroyed(world, key)
    );
  }
  return world.store.get(id) !== undefined;
}

/**
 * The actor's escort group in Oolite's `escortGroup.ships` order: the actor
 * first, always (`ShipEntity.m:5991-5999` makes a lone ship its own group's
 * leader and member, `OOShipGroup.m:159-167`), then the live ships whose
 * owner is the actor in `escortsOf`'s order (the actor's group order for the
 * escorts its group lists, then formation slot and id; plan 23.1-23), each
 * only when it runs the actor's AI key.
 */
function escortGroupShips(world: World, self: Entity): Entity[] {
  const aiKey = self.ai?.aiKey;
  const escorts = escortsOf(world, self.id).filter(
    (ship) => ship.ai !== null && ship.ai.aiKey === aiKey,
  );
  return [self, ...escorts];
}

/**
 * The control `actorId` uses to steer itself in `world`. `tick` is the current
 * simulation tick, the base of `scheduleWake`. `view` is the actor's own
 * `WorldView`, the one its think reads (`invoke` in `./step.ts` passes it;
 * plan 23-35): the group requests read the target validity, the groups, the
 * scan, the role categories and the escort capacity through it, and the
 * script-side target clear its liveness rule. A control built without a view
 * (a unit test) refuses the members that need one. `port` is the step's
 * docking facts (`dockingPortOf`, plan 23-17), which the docking request
 * reads; a control built without it answers no docking request. `exit` is
 * the step's exit facts (the layout, the player and the NPC masses, plan
 * 23-19), which the witchspace exit reads, whose debris content and flight
 * table a cargo dump reads (plan 24-13), and whose `playerLaw` the law writes
 * on the player change (plan 25-03); a control built without it refuses every
 * exit, every dump and every law write on the player. `startPoses` holds the
 * missiles' poses from before their move of this step (Phase 35,
 * `./missile-ends.ts`); a missile it does not know ends where it is now.
 */
export function createShipControl(
  world: World,
  actorId: EntityId,
  tick: number,
  view?: WorldView,
  port?: DockingPort,
  exit?: ExitFacts,
  startPoses?: ReadonlyMap<EntityId, MissilePose>,
): ShipControl {
  const actorView = view;

  /** The actor when `id` names it and it is live; otherwise undefined. */
  function actor(id: EntityId): Entity | undefined {
    return id === actorId ? world.store.get(id) : undefined;
  }

  /** Ask for the end of the actor `id`, a missile (`ShipControl.detonate`). */
  function endActor(id: EntityId, blast: boolean): void {
    const self = actor(id);
    if (self === undefined) return;
    const pose = startPoses?.get(id) ?? missilePoseOf(self);
    requestMissileEnd(world, self, blast, pose);
  }

  /** The player's law, unless the player is dead or the step has none. */
  function livePlayerLaw(): PlayerLaw | undefined {
    return exit?.player.mode === "dead" ? undefined : exit?.npc?.playerLaw;
  }

  /** The live ship `id` names; a pod, a static and the player are none. */
  function liveShip(id: EntityId): Entity | undefined {
    const entity = world.store.get(id);
    return entity?.kind === "ship" ? entity : undefined;
  }

  /**
   * Drop the held-wormhole marker (plan 23-08's `wormholeTargetUntil`; plan
   * 23-19 writes it): Oolite's one `_primaryTarget` holds a ship or a
   * wormhole, never both. Written only when set, so a component without one
   * is never touched.
   */
  function dropHeldWormhole(entity: Entity): void {
    const ai = entity.ai;
    if (ai !== null && wormholeTargetUntil(ai) !== 0) {
      setWormholeTargetUntil(ai, 0);
    }
  }

  /**
   * `this.ship.target = null` (`OOJSShip.m:1383-1385`): `removeTarget:` with
   * the validated `primaryTarget` (`EntityOOJavaScriptExtensions.m:126-147`,
   * `ShipEntity.m:8673-8678`, `:8718-8735`). It runs Oolite's
   * `noteLostTarget` (`:8774-8797`) only for the script-side clear (plan
   * 23-35, round-2 R2-H3): the actor's `drainAfterThink` module is running
   * (`inlineActorIs`, plan 23-11) and the control holds its view; for every
   * other module (the Phase 14 and 17 pilots) it stays the plain clear, so
   * their worlds do not move.
   *
   * - A valid ship target (the rule of `targetBody`, which
   *   `noteLostTargetAndGoIdle` uses): it leaves the defense targets
   *   (`removeDefenseTarget` with the view's `isValid` as the liveness check,
   *   plan 23-08's one rule), the aggressor is cleared when it is the target,
   *   the target and any held wormhole are cleared, and `shipTargetLost(a =
   *   b = target)` is posted to the actor, which plan 23-11 delivers inline,
   *   at the call.
   * - Else an unexpired held wormhole (plan 23-08's `wormholeTargetUntil`
   *   after now; a wormhole is valid until it collapses,
   *   `WormholeEntity.m:615-618`): the marker is cleared and `shipTargetLost`
   *   is posted with neither `a` nor `b` (a wormhole is no ship, no defense
   *   target and no aggressor, `ShipEntity.m:8777-8789`), so
   *   `standard_shipTargetLost` reconsiders (`oolite-priorityai.js:5613-5616`,
   *   `:5654`).
   * - Else only the clear: no event (`:8673-8678`).
   *
   * The delivery's engine effect (plan 23-11) repeats the `def` and aggressor
   * clears: a no-op inline; when D-21's depth cap queues the event (a clear
   * inside an inline handler), it runs at the drain, late, so a defense
   * target or aggressor the ship took again in between is removed then. Plan
   * 23-33's D-16 row names this as a 23.1 check.
   */
  function clearTarget(entity: Entity): void {
    const ai = entity.ai;
    if (
      actorView === undefined ||
      ai === null ||
      !inlineActorIs(world, actorId)
    ) {
      entity.nav.targetId = NO_ENTITY;
      return;
    }
    const lost = targetBody(entity, actorView);
    entity.nav.targetId = NO_ENTITY;
    if (lost !== undefined) {
      removeDefenseTarget(ai, lost.id, (id) => actorView.isValid(id));
      if (primaryAggressor(ai) === lost.id) {
        setPrimaryAggressor(ai, NO_ENTITY);
      }
      dropHeldWormhole(entity);
      postAiEvent(world, {
        to: actorId,
        name: "shipTargetLost",
        a: lost.id,
        b: lost.id,
      });
      return;
    }
    if (wormholeTargetUntil(ai) > tick) {
      setWormholeTargetUntil(ai, 0);
      postAiEvent(world, { to: actorId, name: "shipTargetLost" });
    }
  }

  return {
    setTarget(id: EntityId, target: EntityId): void {
      const entity = actor(id);
      if (entity === undefined || !isUint32(target)) return;
      // Oolite's `addTarget:` returns for the ship itself (ShipEntity.m:8661-8662):
      // nothing changes, the previous target included (T-14-46).
      if (target === actorId) return;
      if (target === NO_ENTITY) {
        clearTarget(entity);
      } else {
        // `addTarget:` replaces whatever `_primaryTarget` held, a wormhole
        // included (ShipEntity.m:8658-8666), so the held-wormhole marker goes.
        dropHeldWormhole(entity);
        entity.nav.targetId = target;
      }
      // `addTarget:` restarts the reaction-time tracking curve (8659-8665). The
      // start needs the target's position, so it is left pending: the world
      // step runs the literal start after the think phase's final drain, at the
      // think tick (plan 14-12). No other steering field changes here.
      entity.steer.trackingCount = 0;
    },
    setDestination(id: EntityId, destination: Vec3): void {
      const entity = actor(id);
      if (
        entity === undefined ||
        !isBounded(destination.x) ||
        !isBounded(destination.y) ||
        !isBounded(destination.z)
      ) {
        return;
      }
      entity.nav.destination = {
        x: destination.x,
        y: destination.y,
        z: destination.z,
      };
    },
    setDesiredRange(id: EntityId, range: number): void {
      const entity = actor(id);
      if (entity === undefined || !isNonNegativeBounded(range)) return;
      entity.nav.desiredRange = range;
    },
    setDesiredSpeed(id: EntityId, speed: number): void {
      const entity = actor(id);
      if (entity === undefined || !isNonNegativeBounded(speed)) return;
      entity.nav.desiredSpeed = speed;
    },
    perform(id: EntityId, behaviour: BehaviourId): void {
      const entity = actor(id);
      // Membership by includes, never `in` or indexing: "constructor" and the
      // other prototype names are not behaviours.
      if (
        entity === undefined ||
        !(BEHAVIOUR_IDS as readonly string[]).includes(behaviour)
      ) {
        return;
      }
      // The context-free part of Oolite's perform* method at once, the rest at
      // the actor's next update (plan 14-09, `enterBehaviour`).
      enterBehaviour(entity, behaviour);
    },
    scheduleWake(id: EntityId, ticks: number): void {
      const entity = actor(id);
      if (entity === undefined || entity.ai === null) return;
      if (!Number.isSafeInteger(ticks) || ticks < 1) return;
      const wake = tick + ticks;
      if (!isUint32(wake)) return;
      // Oolite's never-later rule: a pending wake is only ever brought forward.
      const pending = entity.ai.wakeTick;
      entity.ai.wakeTick = pending === 0 ? wake : Math.min(pending, wake);
    },
    fire(id: EntityId, facing?: Facing): void {
      const entity = actor(id);
      if (entity === undefined) return;
      // One shot per actor and facing per tick (T-13-21), the queue bound and
      // the facing check are `requestFire`'s, the one push the steering route
      // shares.
      requestFire(world, id, facing);
    },
    writeShared(
      id: EntityId,
      target: EntityId,
      key: SharedParamKey,
      field: string,
      value: SharedValue,
    ): void {
      const self = actor(id);
      if (self === undefined || self.ai === null) return;
      const writer = sharedFieldWriter(key, field);
      if (writer === undefined) return;
      const other = world.store.get(target);
      if (other === undefined || other.kind !== "ship" || other.ai === null) {
        return;
      }
      // Oolite writes the `oolite_intership` of a ship running the same
      // priority AI, which exists only once its constructor ran (`:52`).
      if (other.ai.aiKey !== self.ai.aiKey || !isStarted(other.ai)) return;
      // One field, at once, through the state accessor: the key's other
      // fields stay as they were (D-23).
      writer(other.ai, value);
    },
    standDownEscorts(id: EntityId, target: EntityId): void {
      const self = actor(id);
      if (self === undefined || self.ai === null) return;
      if (!isUint32(target) || target === NO_ENTITY) return;
      const isLive = (other: EntityId): boolean => isValidInWorld(world, other);
      // `behaviourRepelCurrentTarget` (`oolite-priorityai.js:3517-3530`): every
      // ship of the escort group drops `target` from its defense targets
      // (`:3521`), and one targeting it has it cleared (`:3522-3525`); the
      // leader's own `:3529-3530` then find nothing left to clear.
      for (const ship of escortGroupShips(world, self)) {
        const ai = ship.ai;
        if (ai === null) continue;
        removeDefenseTarget(ai, target, isLive);
        if (ship.nav.targetId !== target) continue;
        // `ship.target = null` runs `removeTarget:` and so `noteLostTarget`
        // (`EntityOOJavaScriptExtensions.m:126-147`, `ShipEntity.m:8673-8676`,
        // `:8774-8797`): the aggressor goes with the target when it is the
        // same ship, then `shipTargetLost`.
        if (primaryAggressor(ai) === target) {
          setPrimaryAggressor(ai, NO_ENTITY);
        }
        ship.nav.targetId = NO_ENTITY;
        postAiEvent(world, {
          to: ship.id,
          name: "shipTargetLost",
          a: target,
          b: target,
        });
      }
    },
    noteDistraction(id: EntityId, whom: EntityId): void {
      const self = actor(id);
      if (self === undefined) return;
      if (!isUint32(whom) || whom === NO_ENTITY) return;
      // The target as it is at the call (`:1064`), before any switch.
      const current = self.nav.targetId;
      if (current === NO_ENTITY) return;
      if (world.store.get(current)?.kind !== "ship") return;
      postAiEvent(world, {
        to: current,
        name: "shipAttackerDistracted",
        a: whom,
      });
    },
    appointGroupLeader(
      id: EntityId,
      groupId: EntityId,
      leader: EntityId,
    ): void {
      const self = actor(id);
      if (self === undefined || !isUint32(groupId) || !isUint32(leader)) {
        return;
      }
      // `this.ship.group.leader = ...` (`oolite-priorityai.js:4749-4757`): the
      // actor's own group, and a leader from its ships.
      if (groupId === NO_ENTITY || self.groupId !== groupId) return;
      if (world.store.get(leader)?.groupId !== groupId) return;
      const record = world.groups.find((group) => group.id === groupId);
      if (record === undefined) return;
      record.leader = leader;
    },
    joinGroup(id: EntityId, groupId: EntityId): void {
      const self = actor(id);
      if (self === undefined || !isUint32(groupId) || groupId === NO_ENTITY) {
        return;
      }
      // `this.ship.target.group` (`oolite-priorityai.js:3379-3382`): the
      // group of the actor's live target, read at the call.
      const target = world.store.get(self.nav.targetId);
      if (target === undefined || target.kind !== "ship") return;
      if (target.groupId !== groupId) return;
      if (!world.groups.some((group) => group.id === groupId)) return;
      // `addShip:` then `setGroup:` (`OOShipGroup.m:247-266`,
      // `ShipEntity.m:5975-5989`): the one membership writer.
      addGroupMember(world, groupId, id);
    },
    requestHelpFromGroup(id: EntityId): void {
      if (actor(id) === undefined || actorView === undefined) return;
      postHelpRequest(world, actorView, id);
    },
    broadcastDistressMessage(id: EntityId): void {
      if (actor(id) === undefined || actorView === undefined) return;
      postDistress(world, actorView, id, tick);
    },
    offerToEscort(id: EntityId, mother: EntityId): boolean {
      if (actor(id) === undefined || actorView === undefined) return false;
      if (!isUint32(mother)) return false;
      return offerEscort(world, actorView, id, mother, tick);
    },
    commsMessage(
      id: EntityId,
      key: string,
      params: Readonly<Record<string, string>>,
    ): void {
      if (actor(id) === undefined || actorView === undefined) return;
      // `broadcastComms` checks the key and the params (T-23-30).
      broadcastComms(world, actorView, id, key, params, tick);
    },
    requestDockingInstructions(
      id: EntityId,
      station: EntityId,
    ): DockingInstructions | null {
      if (actor(id) === undefined || port === undefined) return null;
      if (!isUint32(station)) return null;
      // The stand-in checks the ship, its AI and box, and the station.
      return dockingInstructionsFor(world, port, id, station);
    },
    exitSystem(id: EntityId, destination?: number): boolean {
      if (actor(id) === undefined) return false;
      if (actorView === undefined || exit === undefined) return false;
      // The stand-in checks the motor, the status, the range, the blockers
      // and the destination, in the C's order.
      return exitSystemFor(world, actorView, exit, id, destination, tick);
    },
    notifyGroupOfWormhole(id: EntityId): void {
      // `wormholeEntireGroup` after a successful exit: the actor has left and
      // `exitSystemFor` already gave its group and escorts their wormholes.
      void id;
    },
    enterWormhole(id: EntityId): void {
      if (actor(id) === undefined || exit === undefined) return;
      // The stand-in checks the held wormhole, its collapse and the reach.
      enterWormholeFor(world, exit, id, tick);
    },
    dumpCargo(id: EntityId, count: number): void {
      const entity = actor(id);
      const npc = exit?.npc;
      if (entity === undefined || actorView === undefined) return;
      // Without the content no pod could ever leave, so nothing is queued.
      if (npc?.debris === undefined) return;
      // `scheduleNpcDump` checks the count.
      scheduleNpcDump(world, entity, count, tick, npc, () => actorView);
    },
    markOffender(id: EntityId, target: EntityId, offence: ScriptOffence): void {
      if (actor(id) === undefined) return;
      if (!Object.hasOwn(OFFENCE_BITS, offence)) return;
      const bits = OFFENCE_BITS[offence];
      if (target === PLAYER_ID) {
        const standing = livePlayerLaw()?.standing;
        if (standing === undefined) return;
        standing.legalStatus = markOffender(standing.legalStatus, bits);
        return;
      }
      const ship = liveShip(target);
      if (ship === undefined) return;
      if (
        offence === "attackedInnocent" &&
        !mayRaiseBountyProperty(ship.scanClass)
      ) {
        return;
      }
      ship.bounty = markOffender(ship.bounty, bits);
    },
    reduceOffence(id: EntityId, target: EntityId): void {
      if (actor(id) === undefined) return;
      if (target === PLAYER_ID) {
        const standing = livePlayerLaw()?.standing;
        if (standing === undefined) return;
        standing.legalStatus = assistedPolice(standing.legalStatus);
        return;
      }
      const ship = liveShip(target);
      if (ship !== undefined) ship.bounty = assistedPolice(ship.bounty);
    },
    markTargetForFines(id: EntityId): boolean {
      const self = actor(id);
      if (self === undefined) return false;
      // The target as it is at the call (`OOJSShip.m:3359`).
      const target = self.nav.targetId;
      if (target === PLAYER_ID) {
        const law = livePlayerLaw();
        if (law === undefined || exit?.player.mode === "docked") return false;
        if (law.markedForFines === true) return false;
        if (law.standing.legalStatus <= 0) return false;
        law.markedForFines = true;
        return true;
      }
      const ship = liveShip(target);
      if (ship === undefined || ship.markedForFines) return false;
      ship.markedForFines = ship.bounty > 0;
      return ship.markedForFines;
    },
    setLights(id: EntityId, on: boolean): void {
      const self = actor(id);
      if (self === undefined || typeof on !== "boolean") return;
      if (on) self.lightsActive = true;
      else delete self.lightsActive;
    },
    setPrimaryRole(id: EntityId, target: EntityId, role: string): void {
      const self = actor(id);
      // An empty role is a ship's own (`spawnEntity` takes one): a refused
      // escort must get it back.
      if (self === undefined || (role !== "" && !isRole(role))) return;
      // The leader as `group.leader` reads it (`WorldView.groupLeader`): a
      // live ship that left the group is not its leader (`OOShipGroup.m:
      // 277-278`), so a member cannot recast an abandoned hulk.
      const own = world.groups.find((group) => group.id === self.groupId);
      const leader =
        own !== undefined && world.store.get(own.leader)?.groupId === own.id
          ? own.leader
          : NO_ENTITY;
      if (target !== self.id && (leader === NO_ENTITY || target !== leader)) {
        return;
      }
      const ship = world.store.get(target);
      if (ship !== undefined) ship.role = role;
    },
    dockEscorts(id: EntityId): void {
      if (actor(id) === undefined) return;
      dockEscortsFor(world, id);
    },
    startSelfDestruct(id: EntityId): void {
      const self = actor(id);
      if (self === undefined || !self.hulk) return;
      if (self.selfDestructTick !== undefined) return;
      // Held at the clock's last tick, as the station's launch block is
      // (`blockLaunches`, `./departure.ts`): a wrapped uint32 would be a
      // moment already past.
      self.selfDestructTick = Math.min(MAX_UINT32, tick + SELF_DESTRUCT_TICKS);
    },
    detonate(id: EntityId): void {
      endActor(id, true);
    },
    selfDestruct(id: EntityId): void {
      endActor(id, false);
    },
  };
}
