// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cargo scooping (CBT-11, Phase 24 D-01), Oolite's three stages at the pin
 * `7437f22`:
 *
 * 1. The scoop branch of the collision stage (`collideWithShip:`,
 *    `ShipEntity.m:11035-11042`): on a contact, `canScoop:` (`11183-11209`)
 *    and then `scoopIn:` (`11235-11238`), which only calls the pod's
 *    `getTractoredBy:` (`11211-11233`). `./collide.ts` runs it.
 * 2. The tractor (`behaviour_tractored:`, `3729-3803`) on every tick, until the
 *    pod is within twice its radius of the hauler's tractor point.
 *    `../world/step.ts` (`stepDebris`) runs it before the pod drifts.
 * 3. The capture (`scoopUp:`, `scoopUpProcess:`, `11244-11378`): the pod leaves
 *    the world and its contents go into the hold at index 0, the eject
 *    position (`11343`).
 *
 * "Dibs!" (AI-12, plan 24-15): both the start of the tow and the capture take
 * the pod from every other ship that has it as its target, "to stop other ships
 * from trying to scoop/shoot this cargo". The first reads the pod's scan
 * (`11223-11231`), the second the scooper's (`11366-11374`). The player's target
 * is its ident lock, which is combat state, so its loss travels on
 * `World.playerDibs` to `updateIdentTarget` (`./ident.ts`).
 *
 * State. Oolite's `STATUS_BEING_SCOOPED` is `nav.behaviour === "TRACTORED"`
 * with `nav.targetId` the hauler (A-07); both are hashed and in the world
 * snapshot already, so a tow adds no field.
 *
 * The player's hold belongs to the combat state, which `stepWorld` does not
 * have, so a player capture travels as a `PlayerCapture` record: `stepWorld`
 * appends it to the caller's accumulator and `stepSim` inserts it
 * (`stowCaptures`). An NPC's hold is in the world (`../world/npc-hold.ts`), so
 * `stepWorld` fills it at the capture and tells the scooper's AI with
 * `shipScoopedOther` (AI-12, plan 24-14).
 *
 * Escape capsules (LAW-05, AI-17, plan 32-08). A live escape capsule
 * (`isEscapeCapsule`) is scooped exactly as a pod: Oolite's `canScoop:` reads
 * only the scan class and the cargo type, and the capsule's template is
 * `CLASS_CARGO` with `CARGO_SLAVES`. The tow turns its AI off, the capture
 * carries its crew into the hold (`HoldPod.crew`), and a capsule let go gets a
 * fresh shuttle AI and no owner (`releaseTow`).
 *
 * Messages (D-03b). Oolite's `[shipAI message:@"CARGO_SCOOPED"]` and
 * `@"HOLD_FULL"` (`11346-11348`) are legacy messages to a plist AI: no
 * priority-AI handler reads them and `AI_EVENT_NAMES` has no such name, so they
 * are not posted, as `../npc/target.ts` does for `TARGET_LOST`. The one
 * consumer Oolite has for the player, `interpretAIMessage:` printing
 * "Cargo hold full." on HOLD_FULL (`PlayerEntity.m:5152-5157`), is the
 * `holdFull` flag of the `cargoScooped` event.
 *
 * Axes: Wegolite's are Oolite's with z negated, its local forward is -Z.
 */

import { createShuttleAi } from "../ai/priority.js";
import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { add, dot, length, rotate, sub, vec } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { npcHasScoop, shipKindFor } from "../npc/stats.js";
import type { AiShipKind, NpcFlightStats } from "../npc/stats.js";
import { isEscapeCapsule } from "../world/capsule.js";
import { copyCrew } from "../world/crew.js";
import type { CrewRecord } from "../world/crew.js";
import { playerVelocity, shipVelocity } from "../world/drift.js";
import type { Entity } from "../world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../world/ids.js";
import type { EntityId, ScanClass } from "../world/ids.js";
import { MAX_ENTITY_CARGO, MAX_ENTITY_VELOCITY } from "../world/limits.js";
import { noteLostTarget } from "../world/lost-target.js";
import { npcHoldCount } from "../world/npc-hold.js";
import type { WorldView } from "../world/view.js";
import type { World } from "../world/world.js";
import type { PlayerCombatState } from "./state.js";

const f = Math.fround;

/** Oolite's `TRACTOR_FORCE` (`ShipEntity.h:94`). */
export const TRACTOR_FORCE = 2500;

/** "250m range for tractor beam" (`ShipEntity.m:3767`). */
export const TRACTOR_RANGE_M = 250;

/**
 * The player's tractor point in ship axes: the `scoop_position`
 * "0.0 -5.5 25.0" of the player's shipdata record, which Oolite reads into
 * `tractor_position` (`ShipEntity.m:483`), z negated. A literal because
 * `src/sim` may not import the catalogue;
 * `tests/contract/player-scoop-position.test.ts` pins it to the compiled record.
 */
export const PLAYER_SCOOP_POSITION: Vec3 = Object.freeze(vec(0, -5.5, -25));

const LOCAL_FORWARD: Vec3 = vec(0, 0, -1);
const LOCAL_UP: Vec3 = vec(0, 1, 0);

/**
 * The player's scoop as the app reads it from the validated profile each step
 * (`CombatOptions.scoop`).
 */
export interface ScoopFitting {
  /** A cargo scoop is fitted and not damaged (`hasCargoScoop`, `ShipEntity.m:3543-3546`). */
  readonly working: boolean;
  /** Oolite's `maxAvailableCargoSpace`, in pods. */
  readonly capacityPods: number;
}

/** What the scoop tests of one hauler read: its fitting and the pods it holds. */
export interface ScoopFacts extends ScoopFitting {
  /** Oolite's `[cargo count]`. */
  readonly held: number;
}

/**
 * What the scoop tests read of the NPC `ship`: its own scoop fitting
 * (`npcHasScoop`), its kind's `max_cargo` and the pods it holds. No hold has more than `MAX_ENTITY_CARGO`
 * pods, which only the Anaconda's 250 exceeds. Undefined without its kind's
 * facts; such a ship scoops nothing.
 */
export function npcScoopFacts(
  world: World,
  ship: Entity,
  kinds: readonly AiShipKind[] | undefined,
): ScoopFacts | undefined {
  const kind = shipKindFor(kinds, ship.specKey);
  if (kind === undefined) return undefined;
  return {
    working: npcHasScoop(world.worldSeed, ship.id, kind.hasScoop),
    capacityPods: Math.min(kind.maxCargo, MAX_ENTITY_CARGO),
    held: npcHoldCount(ship),
  };
}

/** The ship that would scoop, as `canScoop` sees it. */
export interface ScoopHauler {
  readonly position: Vec3;
  readonly orientation: Quat;
  readonly scanClass: ScanClass;
}

/**
 * `canScoop:` (`ShipEntity.m:11183-11209`), its tests in order: the scoop
 * works, the hold has room, the hauler is not itself cargo (no power), the
 * other body is cargo and holds something, and it is not behind the hauler. The
 * player scoops on the underside, so for it the pod is not above the ship
 * either. A pod exactly abeam or level passes.
 *
 * The other body is a cargo pod or plate, or a live escape capsule
 * (`isEscapeCapsule`, plan 32-08): Oolite asks only for `CLASS_CARGO` and a
 * cargo type, which the capsule's template gives (`CARGO_SLAVES`); a hulk has
 * none and stays out.
 *
 * Oolite's `CARGO_NOT_CARGO` is a pod with no contents here. Its `isStation`
 * test has no counterpart: a station is a static body, never an `Entity`.
 */
export function canScoop(
  hauler: ScoopHauler,
  pod: Entity,
  facts: ScoopFacts,
): boolean {
  if (!facts.working) return false;
  if (facts.held >= facts.capacityPods) return false;
  if (hauler.scanClass === "CLASS_CARGO") return false;
  if (pod.kind !== "cargo" && !isEscapeCapsule(pod)) return false;
  if (pod.scanClass !== "CLASS_CARGO") return false;
  if (pod.podCommodity === "" || pod.podAmount <= 0) return false;
  const loc = sub(pod.position, hauler.position);
  if (dot(rotate(hauler.orientation, LOCAL_FORWARD), loc) < 0) return false;
  return !(
    hauler.scanClass === "CLASS_PLAYER" &&
    dot(rotate(hauler.orientation, LOCAL_UP), loc) > 0
  );
}

/** The step's view, built at the first read; undefined without a layout. */
export type GetScoopView = () => WorldView | undefined;

/**
 * Whether a live entity is being towed to the player: Oolite's
 * `STATUS_BEING_SCOOPED` with the player as the hauler, `nav.behaviour`
 * `TRACTORED` and `nav.targetId` the player (A-07, `scoopIn`). Read-only; the
 * HUD's scoop indicator asks it each frame (Phase 30, D-03), so the entity id
 * stays inside the simulation. No world means no tow.
 */
export function towedToPlayer(world: World | undefined): boolean {
  if (world === undefined) return false;
  return world.store.live.some(
    (entity) =>
      !entity.dead &&
      entity.nav.behaviour === "TRACTORED" &&
      entity.nav.targetId === PLAYER_ID,
  );
}

/**
 * `scoopIn:` into `getTractoredBy:` (`ShipEntity.m:11211-11238`): the pod is
 * taken in tow by `haulerId`, and the other ships in the pod's scan lose it. A
 * pod already in tow keeps its hauler ("Act only once"). Without a view nobody
 * loses it. The player loses its lock without a report: `noteLostTarget` prints
 * nothing (`8774-8797`).
 *
 * An escape capsule also loses its AI and its desired speed: Oolite's
 * `desired_speed = 0.0` and `setAITo:@"nullAI.plist"`, "to prevent AI from
 * changing status or behaviour" (`11215-11216`). With no AI it is not steered;
 * the world step tows it (`stepTowedCapsules`, `../world/step.ts`). Its hauler
 * becomes its owner (`setOwner:other`, `11220`) until it is scooped or let go
 * (`releaseTow`). A cargo pod keeps the owner it had: Oolite's `setOwner:`
 * here and at its release (`3787`) apply to it too, a residual reported by
 * the Phase 32 code review fix pass (finding EX-10) and not yet ported.
 */
export function scoopIn(
  world: World,
  pod: Entity,
  haulerId: EntityId,
  getView: GetScoopView,
): void {
  if (pod.nav.behaviour === "TRACTORED") return;
  pod.nav.behaviour = "TRACTORED";
  pod.nav.targetId = haulerId;
  if (isEscapeCapsule(pod)) {
    pod.nav.desiredSpeed = 0;
    pod.ai = null;
    pod.ownerId = haulerId;
  }
  const view = getView();
  for (const id of view?.scanner(pod.id, true) ?? []) {
    if (id === haulerId) continue;
    if (id === PLAYER_ID) {
      if (view?.playerIdentTarget() === pod.id) world.playerDibs.push(pod.id);
      continue;
    }
    const ship = world.store.get(id);
    if (ship?.nav.targetId === pod.id) noteLostTarget(world, ship);
  }
}

/**
 * The end of `scoopUp:` (`ShipEntity.m:11360-11375`): the ships in the scan of
 * `scooperId` that went for the pod after its tow began lose it. Runs once the
 * pod has left the world, so their event names no valid target.
 *
 * The player loses its lock on a pod another ship scooped wherever it is: a pod
 * in a hold is no valid target (`PlayerEntity.m:3614`), and `primaryTarget`
 * drops an invalid one without a message (`ShipEntity.m:8718-8733`). `stepSim`
 * clears the lock on a pod the player scooped itself.
 */
export function loseCapturedPod(
  world: World,
  podId: EntityId,
  scooperId: EntityId,
  getView: GetScoopView,
): void {
  const view = getView();
  for (const id of view?.scanner(scooperId, true) ?? []) {
    const ship = world.store.get(id);
    if (id !== scooperId && ship?.nav.targetId === podId) {
      noteLostTarget(world, ship);
    }
  }
  if (scooperId !== PLAYER_ID && view?.playerIdentTarget() === podId) {
    world.playerDibs.push(podId);
  }
}

/**
 * The pod is let go on `tick`: it drifts again and is a collider again
 * (`ShipEntity.m:3783-3793`, and `11260` for a full hold at the capture).
 *
 * An escape capsule (plan 32-08) also gets no owner (Oolite's `setOwner:self`,
 * `3787`; Wegolite's self-owner is `NO_ENTITY`), so it never reads as the
 * escort of the ship it left, and a fresh shuttle AI whose first think is due
 * on the tick after the release: Oolite's `exitStateMachineWithMessage:` pops
 * the null AI back to the capsule's script, which it rebuilds from its file
 * name (`AI.m:237-262`, `ShipEntityAI.m:265-282`), so no parameter survives.
 * It is braked again from the next drift, being no longer `TRACTORED`.
 *
 * Its AI flag story (`tests/guards/priority-ai-unspawned.test.ts`): a capsule
 * is in play only through `combat.ejection`, which plan 32-14 switches on with
 * the AI flag, or through the `?test=1` capsule hook (plan 32-04).
 */
export function releaseTow(pod: Entity, tick: number): void {
  pod.nav.behaviour = "IDLE";
  pod.nav.targetId = NO_ENTITY;
  if (isEscapeCapsule(pod)) {
    pod.ownerId = NO_ENTITY;
    pod.ai = createShuttleAi(tick + 1);
  }
}

/** The ship that tows, as `tractorStep` sees it. */
export interface TractorHauler {
  /** `absoluteTractorPosition` (`ShipEntity.m:1400-1403`). */
  readonly point: Vec3;
  /** Its total velocity: drift plus forward speed (`ShipEntity.m:11158-11166`). */
  readonly velocity: Vec3;
}

/** The pod is within reach of the scoop and was left alone, or it was pulled. */
export type TractorOutcome = "inReach" | "pulled";

/**
 * One tick of `behaviour_tractored:` (`ShipEntity.m:3729-3803`) on `pod` of
 * `mass` kg. It changes the pod's velocity by exactly three terms, with
 * `tf = TRACTOR_FORCE / mass` and `dp` from the pod to the tractor point:
 *
 * - the velocity difference times `0.25 x tf x dt` (`3743-3748`): the
 *   hauler's total velocity less the pod's (`[self velocity]`, its drift plus
 *   its forward axis times its speed, `11158-11166`; a capsule in tow keeps
 *   its forward speed), added to the pod's drift;
 * - `dp` times `0.5 x tf x dt` (`3751-3755`);
 * - `dp` times `5 x tf x dt / |dp|^2`, none at the point itself (`3757-3763`).
 *
 * There is no damping: the thrust of 25 set for it is 0 again before the
 * method returns (`3799-3802`), and `applyThrust:` brakes only with a thrust.
 * Within twice the pod's radius of the point, strictly, the pod is in reach and
 * its velocity is left alone (`3731, 3736-3741`).
 *
 * The velocity and the locals `tf`, `moment` and `d2` are GLfloat in the C and
 * round here; `dp` and the distance are doubles. The result is held to
 * `MAX_ENTITY_VELOCITY`.
 */
export function tractorStep(
  pod: Entity,
  hauler: TractorHauler,
  mass: number,
  dt: number,
): TractorOutcome {
  const dp = sub(hauler.point, pod.position);
  const distanceSq = dot(dp, dp);
  if (Math.sqrt(distanceSq) < pod.radius * 2) return "inReach";
  const tf = f(TRACTOR_FORCE / f(mass));
  const matching = f(dt * 0.25 * tf);
  const spring = f(dt * 0.5 * tf);
  const d2 = f(distanceSq);
  const inverse = d2 > 0 ? f((dt * 5 * tf) / d2) : 0;
  const pull = (
    podV: number,
    podTotalV: number,
    haulerV: number,
    d: number,
  ): number => {
    const matched = f(f(podV) + f(matching * f(f(haulerV) - f(podTotalV))));
    const sprung = f(matched + spring * d);
    const pulled = f(sprung + inverse * d);
    const bounded = Math.max(
      -MAX_ENTITY_VELOCITY,
      Math.min(MAX_ENTITY_VELOCITY, pulled),
    );
    return bounded === 0 ? 0 : bounded;
  };
  const { velocity } = pod;
  const total = shipVelocity(pod);
  pod.velocity = vec(
    pull(velocity.x, total.x, hauler.velocity.x, dp.x),
    pull(velocity.y, total.y, hauler.velocity.y, dp.y),
    pull(velocity.z, total.z, hauler.velocity.z, dp.z),
  );
  return "pulled";
}

/**
 * True when `pod` is out of the reach of a tractor at `point`, strictly more
 * than the two collision radii and `TRACTOR_RANGE_M` away (`ShipEntity.m:3767`).
 * Oolite measures it before the pod moves, after the pull of the same tick.
 */
export function outOfTractorRange(
  pod: Entity,
  point: Vec3,
  haulerRadius: number,
): boolean {
  const reach = f(f(haulerRadius) + f(pod.radius) + TRACTOR_RANGE_M);
  return length(sub(point, pod.position)) > reach;
}

/**
 * One pod the player's scoop took this tick. `pod` is its id, which names no
 * live entity any more: the capture has removed it.
 */
export interface PlayerCapture {
  readonly pod: EntityId;
  readonly commodity: string;
  readonly amount: number;
  /**
   * The crew of a scooped escape capsule (LAW-05, plan 32-08), a copy of the
   * capsule's; absent for a body with no crew.
   */
  readonly crew?: CrewRecord;
}

/** The player as the ship that tows. */
export function playerTractorHauler(player: FlightState): TractorHauler {
  return {
    point: add(
      player.position,
      rotate(player.orientation, PLAYER_SCOOP_POSITION),
    ),
    velocity: playerVelocity(player),
  };
}

/**
 * The NPC `ship` as the ship that tows. Its tractor point is its kind's
 * `scoop_position`, the ship's centre for a kind without one
 * (`oo_vectorForKey:`, `ShipEntity.m:483`).
 */
export function npcTractorHauler(
  ship: Entity,
  { scoopPosition }: NpcFlightStats,
): TractorHauler {
  return {
    point:
      scoopPosition === undefined
        ? ship.position
        : add(ship.position, rotate(ship.orientation, scoopPosition)),
    velocity: shipVelocity(ship),
  };
}

/**
 * `scoopUp:` for the player (`ShipEntity.m:11244-11378`): the pod leaves the
 * world, with no explosion and no credit (`11378`), and its contents are
 * recorded for the hold, with a copy of its crew when it has one (an escape
 * capsule, plan 32-08). It leaves `live` at the next `commitWorld`, whose
 * caller emits its `entityRemoved`. Then the dibs of `loseCapturedPod`.
 */
export function scoopUp(
  world: World,
  pod: Entity,
  captures: PlayerCapture[],
  getView: GetScoopView,
): void {
  if (!world.store.kill(pod.id)) return;
  captures.push({
    pod: pod.id,
    commodity: pod.podCommodity,
    amount: pod.podAmount,
    ...(pod.crew === null ? {} : { crew: copyCrew(pod.crew) }),
  });
  loseCapturedPod(world, pod.id, PLAYER_ID, getView);
}

/**
 * Put this tick's captures into the player's hold, in capture order, each at
 * index 0 (`ShipEntity.m:11343`), so the later of two sits first. Returns one
 * `cargoScooped` per capture; `holdFull` is Oolite's `HOLD_FULL` test right
 * after the insert (`11347-11348`).
 *
 * A capture with a crew (an escape capsule, plan 32-08) puts it on the hold
 * entry and on the event, each its own copy, so no two holders share a record.
 */
export function stowCaptures(
  combat: PlayerCombatState,
  captures: readonly PlayerCapture[],
  capacityPods: number,
): SimEvent[] {
  const events: SimEvent[] = [];
  for (const { commodity, amount, crew } of captures) {
    combat.hold.unshift({
      commodity,
      amount,
      ...(crew === undefined ? {} : { crew: copyCrew(crew) }),
    });
    events.push({
      kind: "cargoScooped",
      scooper: PLAYER_ID,
      commodity,
      amount,
      holdFull: combat.hold.length >= capacityPods,
      ...(crew === undefined ? {} : { crew: copyCrew(crew) }),
    });
  }
  return events;
}
