// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shaped blast of a detonating missile (CBT-22, Phase 35): Oolite's
 * `dealEnergyDamage:atRange:withBias:` (`ShipEntity.m:7599-7658`) as a pure
 * function from poses to damage records. It applies nothing and changes
 * nothing: `applyLedger` (`./ledger.ts`) stays the one place that lowers an
 * energy. Not to be confused with the momentum push of an explosion
 * (`blastFrom`, `../world/debris.ts`), which a missile's end deals as well.
 *
 * Who is hit (`:7602-7606`, `Universe.m:5862-5901`): every ship entity whose hull
 * lies nearer to the blast than `blastRadius x sqrt(blastPower)`, at most the
 * scanner range, but for the detonating missile itself. Oolite's
 * `IsShipPredicate` takes ships, stations, buoys, pods, plates, wreckage and
 * missiles alike; `isWreckage` only keeps a wreck out of the collisions
 * (`ShipEntity.m:1865`). The planet and the sun are no ships.
 *
 * In which order: Oolite's `sortedEntities`, by distance from the player and
 * then by id (`precedesInSortedEntities`).
 *
 * Which poses: the blast takes the missile's pose before its move of the tick,
 * which the caller keeps and hands in as `BlastOrigin`; a victim takes its pose
 * at the call. Each record copies both, so the ledger can tell the side of the
 * player's hull that was hit even when a collision has moved it since.
 */

import { dot, length, lengthSquared, normalizeVec, sub, vec } from "../math.js";
import type { Vec3 } from "../math.js";
import type { FlightState } from "../flight/state.js";
import { playerCollisionRadius } from "../npc/stats.js";
import { playerVelocity, shipVelocity } from "../world/drift.js";
import { PLAYER_ID } from "../world/ids.js";
import type { EntityId, EntityKind } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import { precedesInSortedEntities } from "../world/ship-field.js";
import {
  buoyPosition,
  isBuoyDestroyed,
  STATIC_TARGETS,
} from "../world/statics.js";
import type { MissileFacts } from "../world/warheads.js";
import type { World } from "../world/world.js";
import { SCANNER_MAX_RANGE } from "./constants.js";
import type { BlastHitRecord } from "./ledger.js";

/**
 * The highest closing speed that adds damage, in m/s: "cap effective closing
 * speed to 1.0LM or injector-collisions can still do ridiculous damage"
 * (`ShipEntity.m:7625-7629`).
 */
export const MISSILE_CLOSING_CAP = 1000;

/** The three facts of a warhead that shape its blast. */
type BlastFacts = Pick<
  MissileFacts,
  "blastPower" | "blastRadius" | "blastShaping"
>;

/** The detonating missile, with its pose before its move of the tick. */
export interface BlastOrigin {
  readonly id: EntityId;
  readonly position: Vec3;
  /** Its total velocity: the drift and the forward axis times the speed. */
  readonly velocity: Vec3;
}

/** One body in the blast's reach. */
interface Victim {
  readonly id: EntityId;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly radius: number;
}

const AT_REST: Vec3 = vec(0, 0, 0);

/**
 * The energy a blast takes from one victim (`ShipEntity.m:7611-7638`).
 *
 * `toVictim` runs from the missile's centre to the victim's. The scaled
 * distance is the one to the victim's hull; the missile's own radius is not
 * subtracted. The closing speed is the length of the velocity difference times
 * the cosine between the missile's course and `toVictim`: negative for a victim
 * behind the missile, which so takes less than `blastPower`. Inside one blast
 * radius the damage is whole, beyond it falls with the square of the distance.
 * Never below 0, and 0 for an input that is not finite.
 */
export function missileBlastDamage(
  facts: BlastFacts,
  missileVelocity: Vec3,
  toVictim: Vec3,
  victimRadius: number,
  victimVelocity: Vec3,
): number {
  const distance = (length(toVictim) - victimRadius) / facts.blastRadius;
  const ahead = dot(normalizeVec(missileVelocity), normalizeVec(toVictim));
  const closing = Math.min(
    MISSILE_CLOSING_CAP,
    ahead * length(sub(missileVelocity, victimVelocity)),
  );
  const whole = facts.blastPower + facts.blastShaping * closing;
  const damage = distance > 1 ? whole / (distance * distance) : whole;
  return Number.isFinite(damage) && damage > 0 ? damage : 0;
}

/**
 * The damage records of the blast of `end`, one per victim it hurts, in
 * Oolite's order; none when the missile is no longer in the store. `source` is
 * the missile and `responsible` its launcher: the player, a live entity, or the
 * missile itself once the launcher is gone (`:7639-7643`). See the module
 * comment for the victims, the order and the poses.
 */
export function missileBlastRecords(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  end: BlastOrigin,
  facts: BlastFacts,
): BlastHitRecord[] {
  const missile = world.store.get(end.id);
  if (missile === undefined) return [];
  const launcher = missile.ownerId;
  const responsible =
    launcher === PLAYER_ID || world.store.get(launcher) !== undefined
      ? launcher
      : end.id;
  const reach = Math.min(
    facts.blastRadius * Math.sqrt(facts.blastPower),
    SCANNER_MAX_RANGE,
  );
  const found: { readonly order: number; readonly record: BlastHitRecord }[] =
    [];
  for (const victim of blastCandidates(world, player, layout, end.id)) {
    const toVictim = sub(victim.position, end.position);
    // `EntityInRange` (`Universe.m:5862-5868`): strict, over the squares.
    const limit = reach + victim.radius;
    if (!(lengthSquared(toVictim) < limit * limit)) continue;
    const amount = missileBlastDamage(
      facts,
      end.velocity,
      toVictim,
      victim.radius,
      victim.velocity,
    );
    if (amount === 0) continue;
    found.push({
      order: lengthSquared(sub(victim.position, player.position)),
      record: {
        kind: "blast",
        target: victim.id,
        source: end.id,
        responsible,
        amount,
        sourcePosition: { ...end.position },
        targetPosition: { ...victim.position },
      },
    });
  }
  found.sort((a, b) => {
    const [idA, idB] = [a.record.target, b.record.target];
    if (precedesInSortedEntities(a.order, idA, b.order, idB)) return -1;
    return precedesInSortedEntities(b.order, idB, a.order, idA) ? 1 : 0;
  });
  return found.map(({ record }) => record);
}

/** Every body a blast can hurt, at its pose now, but for the missile itself. */
function blastCandidates(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  missile: EntityId,
): Victim[] {
  const candidates: Victim[] = [];
  // Launching too, as for a laser (`./step.ts`): only the push of an explosion
  // spares a launching player (FIDELITY.md, E-147).
  if (player.mode === "launching" || player.mode === "inFlight") {
    candidates.push({
      id: PLAYER_ID,
      position: player.position,
      velocity: playerVelocity(player),
      radius: playerCollisionRadius(player.mode),
    });
  }
  for (const { id, layoutKey } of STATIC_TARGETS) {
    const { position, radius } = layout[layoutKey];
    if (layoutKey === "station") {
      candidates.push({ id, position, velocity: AT_REST, radius });
      continue;
    }
    if (isBuoyDestroyed(world, layoutKey)) continue;
    candidates.push({
      id,
      position: buoyPosition(world, layout, layoutKey),
      velocity: world.buoys[layoutKey].velocity,
      radius,
    });
  }
  for (const entity of world.store.live) {
    if (entity.dead || entity.id === missile) continue;
    if (!isBlastVictim(entity.kind)) continue;
    candidates.push({
      id: entity.id,
      position: entity.position,
      velocity: shipVelocity(entity),
      radius: entity.radius,
    });
  }
  return candidates;
}

/** Oolite's `IsShipPredicate` over the store: a new kind must decide here. */
function isBlastVictim(kind: EntityKind): boolean {
  switch (kind) {
    case "ship":
    case "station":
    case "cargo":
    case "wreckage":
    case "missile":
      return true;
  }
}
