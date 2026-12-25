// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `killShip`: the one idempotent kill path (FOUND-19, D-02, D-04, D-13).
 *
 * It lives in `src/sim/world/` because the debris expiry inside `stepWorld`
 * calls it: debris leaves the world through this same function (D-02). It does
 * reach combat code, the hull geometry that `./debris.ts` places pieces with.
 * What it must not import is the part of combat that calls it or decides a kill
 * (`../combat/step.ts`, `../combat/ledger.ts`, `../combat/kill-credit.ts`): the
 * caller hands it the killer, and it records and announces the death. It marks
 * an entity dead through `world.store.kill`; the entity leaves `live` at the
 * next `commitWorld`, which the caller runs (the second commit of
 * `resolveShots`, `../combat/step.ts`).
 *
 * A ship leaves the world through this function when it dies and through
 * `retireShip` (`./retire.ts`) when it departs (docks, jumps, lands, expires),
 * and nowhere else in non-test code (pitfall C11): a departure never explodes,
 * drops cargo or credits a kill, and a death never vanishes without them.
 * `tests/guards/departure-path.test.ts` keeps the two call sets apart. The bare
 * `killEntity` of `./world.ts` is a test-only primitive, and the one other
 * removal is the sanitiser's repair of an entity whose kind is unknown
 * (`sanitizeEntity`), which is never a ship.
 *
 * The credit is the caller's claim, the damage ledger's for a kill in combat
 * (`../combat/ledger.ts`), and it is final (D11): `PLAYER_ID` and any other
 * ship of the store are kept, whether or not that ship died earlier in the same
 * tick. Two ships that kill each other in one tick are therefore credited to
 * each other, whatever their ids. Only an id that names no such ship (nobody,
 * the victim itself, a static, debris, a ship already committed away, a
 * malformed number) becomes `NO_ENTITY`. What the credit is worth is settled by
 * `../combat/kill-credit.ts`, not here.
 *
 * Notifications (D-04, FOUND-19; narrowed to Oolite's rule by Phase 23 D-13).
 * After its event, the death of a ship or a missile posts AI events through
 * `postAiEvent` (never delivered here), only to the credited killer while it is
 * a live NPC ship, in Oolite's order. Oolite's laser kill calls `[hunter
 * noteTargetDestroyed:self]` before the victim dies (`ShipEntity.m:11560-11562`);
 * when the victim was the hunter's primary target, `noteTargetDestroyed`
 * (8806-8813) calls `removeTarget:` (8673-8676), whose `noteLostTarget`
 * (8774-8797) clears the target and posts `shipTargetLost` with the victim,
 * still a valid target at that moment (8785), then posts
 * `shipTargetDestroyed`. Then `noteKilledBy` posts `shipKilledOther` to the
 * killer (7758-7762). So: when the killer's `nav.targetId` is the victim, it
 * gets `shipTargetLost` (`a` and `b` the victim), then `shipTargetDestroyed`
 * (`a` the victim), and its `nav.targetId` becomes `NO_ENTITY`; then every NPC
 * killer gets `shipKilledOther` (`a` the victim). The killer's behaviour is
 * left as it was: one still in a tracking behaviour finds no target on its
 * next update and its steering posts a second, target-less `shipTargetLost`
 * and goes idle (`noteLostTargetAndGoIdle`, `../npc/target.ts`), as Oolite's
 * `canStillTrackPrimaryTarget` answers NO for no target (8696-8701).
 *
 * Third parties that held the victim are told nothing here: as in Oolite, a
 * holder whose behaviour tracks its target learns of the loss one update later
 * through its own steering (`noteLostTargetAndGoIdle`, 8799-8804), exactly
 * once, and a holder whose behaviour does not track never hears of it. A
 * killer that is already dead at this call is told nothing, though the kill is
 * credited to it, and the player has no AI (its lock ends through
 * `updateIdentTarget`). The caller delivers the events with `drainAiEventsNow`
 * before the tick's second commit.
 *
 * Apart from the killer's own `nav.targetId` above (Oolite's `removeTarget:`),
 * `killShip` never rewrites another ship's reference to the victim. Every field
 * that holds another entity's id tolerates a removed id:
 *
 * - `nav.targetId`: `targetBody` re-reads through `view.body` on every use
 *   (`../npc/target.ts`); a gone target runs `noteLostTargetAndGoIdle`, which
 *   posts `shipTargetLost` and writes 0.
 * - `steer.proximityAlert`: `proximityAlertBody` resolves through `view.body`
 *   and clears a gone id (`../npc/avoid.ts`); `runProximityPass` rewrites the
 *   alerts every tick.
 * - `steer.saved.targetId`: restored into `nav.targetId` by
 *   `resumePostProximityAlert` (`../npc/avoid.ts`), then read through
 *   `targetBody`.
 * - an escort's `ownerId`: `behaviourFormationFormUp` reads the leader through
 *   `view.ship`, undefined when gone (`../npc/behaviours/formation.ts`);
 *   `refreshEscorts` runs only for a live, steered leader, so a dead leader's
 *   followers keep their last destination.
 * - a test pilot's `params.targetId`: `hold` re-checks `view.isValid` and drops
 *   to seek (`../ai/pilots/test-pilot.ts`).
 *
 * Debris (Phase 16, `./debris.ts`). When the caller passes a `DebrisContext`,
 * a ship's debris is released here, after `shipDestroyed` and the kill
 * notifications, into the same tick: `releaseDebris` draws from the victim's own
 * `combat` stream and spawns the pieces, the pods with the contents of the
 * victim's current hold (`currentHold`, `./npc-hold.ts`, Phase 24 D-08); a
 * scooped escape capsule in it leaves as a capsule (`releaseCrewedCapsule`,
 * `./eject.ts`, D-10, plan 32-11). They are spawned after `stepWorld`'s
 * sanitise pass, are in the domain by construction, post no event and stay live
 * through the caller's second commit. Without a context nothing is released.
 *
 * The player, the station and the buoys are never in the store, so they never
 * die here (D-13). A buoy brought to 0 energy is announced by `destroyBuoy`
 * below instead (Phase 18, CBT-17): it stays in `world.statics`, its health
 * stays 0 for the life of the world (D-04), and it releases no debris (a
 * recorded divergence: Oolite's buoy releases 3 wrecks and 0 to 3 plates,
 * `ShipEntity.m:7916, 8050-8081`, drawn from a per-entity stream statics do not
 * have). With a debris context it blasts, as Oolite's buoy does (D-03): its
 * attached subentity first, then its hull (`blastBuoy`).
 *
 * Total (D-15): a missing, static, dead or non-finite id changes nothing and
 * returns false.
 */

import type { SimEvent } from "../events.js";
import { rotate, vec } from "../math.js";
import type { Vec3 } from "../math.js";
import { blastBuoy, blastDebrisPiece, releaseDebris } from "./debris.js";
import type { DebrisContext } from "./debris.js";
import { shipVelocity } from "./drift.js";
import { releaseCrewedCapsule } from "./eject.js";
import type { Entity } from "./entity.js";
import { NO_ENTITY, PLAYER_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import type { SystemLayout } from "./layout.js";
import { MAX_UINT32 } from "./limits.js";
import { currentHold } from "./npc-hold.js";
import { buoyPosition } from "./statics.js";
import type { StaticTarget } from "./statics.js";
import { postAiEvent } from "./world.js";
import type { World } from "./world.js";

/**
 * The killer to record: the player, a ship other than the victim that is still
 * in the store (dead this tick or not, D11), or nobody.
 */
function creditOf(world: World, victim: EntityId, killer: EntityId): EntityId {
  if (killer === PLAYER_ID) return PLAYER_ID;
  if (!Number.isSafeInteger(killer) || killer < 0 || killer > MAX_UINT32) {
    return NO_ENTITY;
  }
  if (killer === NO_ENTITY || killer === victim) return NO_ENTITY;
  // `live` still holds the tick's dead until the commit; `get` hides them.
  const ship = world.store.live.find((entity) => entity.id === killer);
  return ship?.kind === "ship" ? killer : NO_ENTITY;
}

/**
 * Tell the killer, in Oolite's order (D-13): when the victim was its target,
 * `shipTargetLost` then `shipTargetDestroyed` and its target cleared
 * (`noteTargetDestroyed`), then `shipKilledOther` (`noteKilledBy`). Nobody
 * else is told: third parties learn from their own steering, and a killer that
 * died earlier in the same tick gets no AI event.
 */
function notifyKill(world: World, victim: EntityId, killer: EntityId): void {
  const hunter = world.store.get(killer);
  if (hunter?.kind !== "ship") return;
  if (hunter.nav.targetId === victim) {
    hunter.nav.targetId = NO_ENTITY;
    postAiEvent(world, {
      to: killer,
      name: "shipTargetLost",
      a: victim,
      b: victim,
    });
    postAiEvent(world, { to: killer, name: "shipTargetDestroyed", a: victim });
  }
  postAiEvent(world, { to: killer, name: "shipKilledOther", a: victim });
}

/** A value copy of `v`; a non-finite component counts as 0 (events carry finite values). */
function copyVec(v: Vec3): Vec3 {
  const c = (n: number): number => (Number.isFinite(n) ? n : 0);
  return { x: c(v.x), y: c(v.y), z: c(v.z) };
}

/**
 * Destroy the entity `id`: returns false (and changes nothing) when it is
 * missing, already dead or static; otherwise marks it dead and returns true.
 *
 * A ship also gets a `shipDestroyed` event with its position, radius and spec
 * key and the credited killer, and posts the kill notifications described
 * above, then, with a `debris` context, releases its debris, whose blast ends
 * the release. A missile ends through `endMissile` below. Cargo and wreckage are
 * only marked dead, release nothing and post no `shipDestroyed`; with a `debris`
 * context a pod or a plate then blasts from its centre with its model mass and
 * radius (`blastDebrisPiece`, D-03: Oolite's `becomeExplosion` deals momentum
 * for every exploding ship, `ShipEntity.m:8121-8126`). A wreck blasts the same
 * way with a context. Its burn-down kills it (`stepDebris`, `./step.ts`) or a
 * missile's blast does (`../combat/blast.ts`, Phase 35; no laser or ram reaches
 * a wreck), and whoever launched that missile is told and paid nothing. The
 * burn-down passes the tick's blast context and no killer, as Oolite's
 * `takeHeatDamage:` calls `getDestroyedBy:nil` (`ShipEntity.m:11690-11697`,
 * plan 23-29, Phase 23 D-06, FIDELITY E-150). Its `fragment_chance` is 0 and
 * its sub-wreckage needs the detail level EXTRAS (`ShipEntity.m:7918`), above
 * Wegolite's reference level (E-84), so a wreck's explosion releases nothing:
 * the blast is all it does to the world. What it shows is one render-only
 * `wreckExploded` event (Phase 29, D-05, D-12), posted for a wreck with or
 * without a context, with value copies of its position and total velocity, its
 * model's spec key (plan 32-01, D-08) and no id and no credit. A pod or a plate
 * posts nothing.
 */
export function killShip(
  world: World,
  id: EntityId,
  killer: EntityId,
  events: SimEvent[],
  debris?: DebrisContext,
  /** The lethal hit's (`LethalHit.detonated`); only a missile's event reads it. */
  detonated = false,
): boolean {
  const entity = world.store.get(id);
  if (entity === undefined) return false;
  // Capture before the kill: `kill` flips `dead`, and a ship's fields stay valid.
  const kind = entity.kind;
  if (!world.store.kill(id)) return false;
  if (kind === "missile") {
    const credited = creditOf(world, id, killer);
    endMissile(world, entity, credited, events, debris, detonated);
    return true;
  }
  if (kind !== "ship") {
    // A pod, a plate or a burnt-out wreck explodes too: its blast, after it
    // is marked dead (D-03; a wreck since plan 23-29, D-06).
    if ((kind === "cargo" || kind === "wreckage") && debris !== undefined) {
      blastDebrisPiece(world, entity, debris);
    }
    // The wreck's cloud (Phase 29, D-05, D-12): render-only, once, by value.
    if (kind === "wreckage") {
      events.push({
        kind: "wreckExploded",
        position: copyVec(entity.position),
        radius: entity.radius,
        specKey: entity.specKey,
        velocity: shipVelocity(entity),
      });
    }
    return true;
  }
  const credited = creditOf(world, id, killer);
  events.push({
    kind: "shipDestroyed",
    id,
    position: {
      x: entity.position.x,
      y: entity.position.y,
      z: entity.position.z,
    },
    radius: entity.radius,
    specKey: entity.specKey,
    killer: credited,
    // A fresh vector, never the entity's drift (D-02).
    velocity: shipVelocity(entity),
  });
  notifyKill(world, id, credited);
  if (debris !== undefined) {
    const hold = currentHold(world, entity, debris.content);
    // A scooped capsule in the hold flies again (D-10, plan 32-11).
    releaseDebris(world, entity, hold, debris, releaseCrewedCapsule);
  }
  return true;
}

/** Wegolite's local forward axis (-Z). */
const LOCAL_FORWARD = vec(0, 0, -1);

/**
 * The end of `missile`, already marked dead, whatever ended it (Phase 35, D-02,
 * D-06). Instead of a `shipDestroyed` it posts one event with copies of its
 * position and nose: `missileDetonated` when it ended by detonating, else the
 * render-only `missileDestroyed`. The damage of a blast is not dealt here: its
 * records went through the ledger before the kills (`../combat/step.ts`). Its
 * killer hears of the kill as of a ship's (`noteKilledBy:`,
 * `ShipEntity.m:7743-7765`). It carries nothing, so with a `debris` context it
 * leaves only wreckage, by a ship's own draws (`becomeExplosion`, `:8042-8069`),
 * and its explosion pushes what is near, as a ship's does (`:8123-8126`).
 *
 * The event, the wreckage and the push all start from the pose the missile has
 * now.
 */
function endMissile(
  world: World,
  missile: Entity,
  credited: EntityId,
  events: SimEvent[],
  debris: DebrisContext | undefined,
  detonated: boolean,
): void {
  const position = copyVec(missile.position);
  const forward = copyVec(rotate(missile.orientation, LOCAL_FORWARD));
  events.push(
    detonated
      ? { kind: "missileDetonated", missile: missile.id, position, forward }
      : { kind: "missileDestroyed", position, forward },
  );
  notifyKill(world, missile.id, credited);
  if (debris !== undefined) releaseDebris(world, missile, [], debris);
}

/**
 * Announce the destruction of the buoy `target` (Phase 18, CBT-17, D-04, D-13):
 * one `shipDestroyed` with the static id, a copy of its live position
 * (`buoyPosition`, PD-02), its layout radius, its ident key as the spec key
 * (`"buoy"` or `"buoy-witchpoint"`) and the killer credited as for a ship.
 * Returns whether it emitted.
 *
 * Total: it does nothing for the station, or for a buoy whose health is not
 * exactly 0 (the ledger floors a lethal hit at 0 and collects it once, so a
 * buoy is announced once per world). The buoy never enters or leaves any
 * collection and posts no AI notification (no NPC targets a static). With a
 * `debris` context it then explodes in the C's order (`blastBuoy`,
 * `ShipEntity.m:8115-8126`): its subentity, while attached, from the buoy's
 * centre with its own mass and radius, then the hull with
 * `NAV_BUOY_HULL_MASS` and the layout radius; the blast writes only the
 * receivers' velocities (and the context's player accumulator).
 */
export function destroyBuoy(
  world: World,
  target: StaticTarget,
  killer: EntityId,
  events: SimEvent[],
  layout: SystemLayout,
  debris?: DebrisContext,
): boolean {
  if (target.layoutKey === "station") return false;
  if (world.staticHealth[target.healthKey] !== 0) return false;
  const position = buoyPosition(world, layout, target.layoutKey);
  events.push({
    kind: "shipDestroyed",
    id: target.id,
    position: { x: position.x, y: position.y, z: position.z },
    radius: layout[target.layoutKey].radius,
    specKey: target.identKey,
    killer: creditOf(world, target.id, killer),
    // A buoy's flight speed is 0, so its total velocity is its drift (a copy).
    velocity: copyVec(world.buoys[target.layoutKey].velocity),
  });
  if (debris !== undefined) blastBuoy(world, layout, target.layoutKey, debris);
  return true;
}
