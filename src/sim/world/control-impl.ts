// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `createShipControl`: the write-only `ShipControl` for one actor in one world
 * (FOUND-13, D-06; Pitfall 7 made structural).
 *
 * Every method is a no-op unless `id` is the actor and the actor is a live
 * dynamic entity of this world, so an AI can never write another entity (T-08-12)
 * except through the closed cross-ship members of Phase 23 (D-16, D-22, D-23;
 * plan 23-06, T-23-12), each of which writes only what Oolite's priority AI
 * writes on another ship and refuses everything else.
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
  setCargoDemand,
  setCommsPersonality,
  setPlayerRole,
} from "../ai/priority/state.js";
import type { AiComponent } from "../ai/types.js";
import type { Facing } from "../combat/mounts.js";
import type { Vec3 } from "../math.js";
import { enterBehaviour } from "../npc/enter.js";
import type { Entity } from "./entity.js";
import { BEHAVIOUR_IDS, SHARED_PARAM_KEYS } from "./ids.js";
import type { BehaviourId, EntityId, SharedParamKey } from "./ids.js";
import {
  MAX_ENTITY_MAGNITUDE,
  MAX_ROLE_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
  MAX_UINT32,
  ROLE_PATTERN,
} from "./limits.js";
import type { ShipControl } from "./control.js";
import { requestFire } from "./world.js";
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

/** A player role: a non-empty `ROLE_PATTERN` string of at most `MAX_ROLE_LENGTH`. */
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
 * The closed per-key field table of `writeShared` (D-23; plan 23-06 round-2
 * R2-M1): only the fields Oolite writes on another ship
 * (`oolite-priorityai.js`, pin 7437f22). `cd`'s `cargodemandpaid` (set and
 * deleted only on the ship itself, `:3460`, `:1519`, `:1568`) and
 * `cargoDropped` (`:4813`, Phase 23.1 by D-22) are absent, so they are
 * refused; so is the comms role, which only its own ship sets.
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
 * The control `actorId` uses to steer itself in `world`. `tick` is the current
 * simulation tick, the base of `scheduleWake`.
 */
export function createShipControl(
  world: World,
  actorId: EntityId,
  tick: number,
): ShipControl {
  /** The actor when `id` names it and it is live; otherwise undefined. */
  function actor(id: EntityId): Entity | undefined {
    return id === actorId ? world.store.get(id) : undefined;
  }

  return {
    setTarget(id: EntityId, target: EntityId): void {
      const entity = actor(id);
      if (entity === undefined || !isUint32(target)) return;
      // Oolite's `addTarget:` returns for the ship itself (ShipEntity.m:8661-8662):
      // nothing changes, the previous target included (T-14-46).
      if (target === actorId) return;
      entity.nav.targetId = target;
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
  };
}
