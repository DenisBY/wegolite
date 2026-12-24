// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The response components of the priority AI (AI-02, AI-03; Phase 23 plan
 * 23-22): the `responseComponent_*` functions of `oolite-priorityai.js` (pin
 * 7437f22) that the trader and escort handler sets use, ported one by one and
 * registered by their Oolite name, without the prefix, in the frozen
 * `RESPONSES` table that `HANDLER_SETS` refers to by id (`./handlers.ts`).
 *
 * - **Arguments.** A response receives the JS handler's arguments in Oolite's
 *   order (`responseArguments`, `./handlers.ts`): an entity id, a number, a
 *   commodity key or null. An argument that names no body is Oolite's null;
 *   where the JS reads a property of it first (`whom.target`), the handler
 *   ends there with a TypeError, and the port returns at the same point.
 * - **Draws.** Every `Math.random()` is `ctx.random()` at the same program
 *   point and short-circuit position (pattern 2).
 * - **Engine state.** `this.ship.target = x` is `ctx.ctl.setTarget` (plan
 *   23-35's script-side clear delivers the ship's own `shipTargetLost` at the
 *   call, round-2 R2-H3); the defense targets, the primary aggressor and the
 *   own `oolite_intership` fields are the engine-side and shared slots of
 *   `./state.ts`.
 * - **The write-through rule** (round-2 R2-M7, `./engine.ts`): no response
 *   holds a decoded state or slot value across a `ctx.ctl` call, because an
 *   inline handler may run during the call; every read happens where Oolite
 *   reads.
 * - **Imports** (round-3 R3-M2): `ResponseId` and `HandlerSet` come from
 *   `./handlers.ts` as types only, and no value does; neither `./engine.ts`
 *   nor `./handlers.ts` imports this module. The table reaches the module
 *   through `PRIORITY_TABLES` in the composition root
 *   (`src/sim/ai/priority.ts`).
 */

import {
  add,
  cross,
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../math.js";
import type { EntityId, ScanClass } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import {
  broadcastDistressMessage,
  communicate,
  noteCommsHeard,
} from "./comms.js";
import {
  distance,
  getParameter,
  reconsiderNow,
  setParameter,
} from "./engine.js";
import { treeFlag } from "./flags.js";
import type { TreeFlag } from "./flags.js";
import type {
  HandlerSet,
  PriorityResponse,
  ResponseArgument,
  ResponseId,
} from "./handlers.js";
import {
  allied,
  bountyOf,
  conditionInCombatOf,
  cruiseSpeed,
  groupOf,
  ignorePlayerFriendlyFire,
  isAggressive,
  isPlayer,
  isStation,
  leaderOf,
  respondToThargoids,
  rememberedRef,
  scanClassOf,
  SCANNER_RANGE,
  setRememberedRef,
  shipInRoleCategory,
  targetIsWormhole,
  targetOf,
  threatAssessment,
} from "./helpers.js";
import { MISSILE_RESPONSES } from "./responses-missile.js";
import {
  addDefenseTarget,
  cacheEntry,
  cargoDemand,
  clearDefenseTargets,
  defenseTargets,
  ltcacheEntry,
  primaryAggressor,
  removeDefenseTarget,
  setCargoDemand,
  setLtcacheEntry,
  setPrimaryAggressor,
  writeEntry,
  writeSlot,
} from "./state.js";

// ---------------------------------------------------------------------------
// Arguments and facts

/** A response's arguments, as `responseArguments` maps them. */
type Args = readonly ResponseArgument[];

/** Argument `i` as an entity id: `NO_ENTITY` for null, a number that is no id, or none. */
function entityArg(args: Args, i: number): EntityId {
  const value = args[i];
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : NO_ENTITY;
}

/** JS truthiness of an entity reference: `id` names a body the view can see. */
function exists(ctx: AiContext, id: EntityId): boolean {
  return id !== NO_ENTITY && ctx.view.isValid(id);
}

/** Oolite's `isShip`: any body but the planet and the sun (a station is a ship). */
function isShip(ctx: AiContext, id: EntityId): boolean {
  const kind = ctx.view.body(id)?.kind;
  return kind !== undefined && kind !== "planet" && kind !== "sun";
}

/** `this.ship.target` as JS truthiness: a live ship target or a held wormhole. */
function hasTarget(ctx: AiContext): boolean {
  return targetOf(ctx, ctx.self) !== NO_ENTITY || targetIsWormhole(ctx);
}

/** `this.ship.target.scanClass == "CLASS_THARGOID"`; false without a ship target (a wormhole has none). */
function targetIsThargoid(ctx: AiContext): boolean {
  return scanClassOf(ctx, targetOf(ctx, ctx.self)) === "CLASS_THARGOID";
}

/** `ship.energy / ship.maxEnergy`; NaN for anything the view has no ship for (every comparison false). */
function energyRatio(ctx: AiContext, id: EntityId): number {
  const ship = ctx.view.ship(id);
  return ship === undefined ? Number.NaN : ship.energy / ship.maxEnergy;
}

/** The live defense targets of the actor (`this.ship.defenseTargets`). */
function ownDefenseTargets(ctx: AiContext): readonly EntityId[] {
  return defenseTargets(ctx.ai, (id) => ctx.view.isValid(id));
}

/** `this.ship.addDefenseTarget(id)`. */
function addOwnDefenseTarget(ctx: AiContext, id: EntityId): void {
  addDefenseTarget(ctx.ai, id, (other) => ctx.view.isValid(other));
}

/** A packed `oolite_intership` or `__ltcache` number as JS truthiness: -1 (unset), 0 and NaN are falsy. */
function packedTruthy(value: number): boolean {
  return value !== -1 && value !== 0 && !Number.isNaN(value);
}

const THARGOID: ScanClass = "CLASS_THARGOID";

/**
 * `whom.scanClass == "CLASS_THARGOID" && this.ship.scanClass !=
 * "CLASS_THARGOID" && (!this.ship.target || this.ship.target.scanClass !=
 * "CLASS_THARGOID")`: the test before `respondToThargoids` (`:5084`,
 * `:5296`, `:5412`).
 */
function thargoidArrives(ctx: AiContext, whom: EntityId): boolean {
  return (
    scanClassOf(ctx, whom) === THARGOID &&
    scanClassOf(ctx, ctx.self) !== THARGOID &&
    !targetIsThargoid(ctx)
  );
}

// ---------------------------------------------------------------------------
// The attack responses

/**
 * `responseComponent_standard_shipBeingAttacked(whom)` (`:5330-5502`),
 * Wegolite's `shipAttacked`. The engine has already made `whom` the primary
 * aggressor and the found target (`ENGINE_EFFECTS`).
 *
 * - Friendly fire (`:5332-5362`): an ally's or the police's hit on a clean
 *   ship is answered with `oolite_friendlyFire` and ignored; any other
 *   stray NPC hit is ignored unless the draw at `:5349` is at most 0.1; the
 *   player's stray hit is forgiven in combat when `ignorePlayerFriendlyFire`
 *   says so.
 * - With `oolite_flag_markOffenders` (`:5363-5373`) a police ship marks an
 *   attacker of any class with 15 ("attacked police"), before it looks at its
 *   own target.
 * - A non-hostile target that is not the aggressor (the station a docking
 *   ship holds) is cleared through `ctl.setTarget(self, NO_ENTITY)`
 *   (`:5374-5378`, round-2 R2-H3), whose own `shipTargetLost` runs at the
 *   call.
 * - Distress call, surrender (`:5379-5410`): `player.setPlayerRole` has no
 *   control (the player's role weights are fixed, D8, `WorldView.playerRoleWeights`),
 *   so the surrender only marks `__ltcache.oolite_assassinPlayer`.
 * - Thargoids (`:5412-5423`), the new assailant (`:5425-5444`), the target
 *   switch with `noteDistraction` before each switch (`:5445-5473`, D-22,
 *   the draws at `:5456` and `:5466` in that order), the player's cargo
 *   demand (`:5474-5490`).
 * - `this.ship.escortGroup` always exists (`ShipEntity.m:5991-5999`), so the
 *   group is always asked for help (`:5492-5495`); a hit from outside the
 *   scanner without a hostile target starts an attack (`:5496-5500`); then
 *   `reconsiderNow`.
 */
function standardShipBeingAttacked(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const whom = entityArg(args, 0);
  // `whom.target` on a null whom: the JS handler ends with a TypeError.
  if (!exists(ctx, whom)) return;
  if (targetOf(ctx, whom) !== self) {
    if (!isPlayer(ctx, whom)) {
      // was accidental
      if (allied(ctx, whom, self)) {
        communicate(ctx, "oolite_friendlyFire", whom, 3);
        return; // ignore it
      }
      // clean ships ignore friendly fire from police
      if (
        bountyOf(ctx, self) === 0 &&
        scanClassOf(ctx, whom) === "CLASS_POLICE"
      ) {
        communicate(ctx, "oolite_friendlyFire", whom, 3);
        return;
      }
      // usually ignore it anyway as we know they didn't mean to (:5349)
      if (ctx.random() > 0.1) return;
    } else if (conditionInCombatOf(ctx) && ignorePlayerFriendlyFire(ctx)) {
      // only ignore the player's friendly fire if already in combat
      communicate(ctx, "oolite_friendlyFire", whom, 2);
      return;
    }
  }
  if (treeFlag(ctx, "markOffenders")) {
    // The other branch (:5369-5372), 63 for an attack on the main station, is
    // out of reach and left out: the station has its own responses (E-367).
    if (scanClassOf(ctx, self) === "CLASS_POLICE") {
      ctx.ctl.markOffender(self, whom, "attackedPolice");
    }
  }
  if (
    hasTarget(ctx) &&
    !ctx.view.hasHostileTarget(self) &&
    !isTargetAggressor(ctx)
  ) {
    // don't get confused and shoot the station!
    ctx.ctl.setTarget(self, NO_ENTITY);
  }
  if (treeFlag(ctx, "sendsDistressCalls")) broadcastDistressMessage(ctx);
  if (ctx.view.isFleeing(self)) {
    communicate(ctx, "oolite_surrender", {}, 3);
    if (
      isPlayer(ctx, whom) &&
      packedTruthy(cargoDemand(ctx.ai, "cargodemandpaid")) &&
      (ctx.view.ship(self)?.energy ?? 0) < 16 &&
      !packedTruthy(ltcacheEntry(ctx.ai, "assassinPlayer"))
    ) {
      // Firing on surrendered traders means you're probably trying to kill
      // them rather than rob them (:5386-5409); the player's role weights
      // have no control (see above).
      setLtcacheEntry(ctx.ai, "assassinPlayer", 1);
    }
  }
  if (thargoidArrives(ctx, whom)) {
    if (respondToThargoids(ctx, whom, true)) {
      reconsiderNow(ctx);
      return;
    }
  }
  if (scanClassOf(ctx, whom) !== THARGOID && targetIsThargoid(ctx)) {
    // now is not a good time. Everything is friendly fire right now...
    return;
  }
  if (!ownDefenseTargets(ctx).includes(whom)) {
    communicate(ctx, "oolite_newAssailiant", whom, 3);
    addOwnDefenseTarget(ctx, whom);
    // for military laser reactions
    if (!hasTarget(ctx) && distance(ctx, whom) > SCANNER_RANGE) {
      ctx.ctl.setTarget(self, whom);
    }
  } else {
    // else we know about this attacker already
    const own = ctx.view.ship(self);
    if (own !== undefined && own.energy * 4 < own.maxEnergy) {
      communicate(ctx, "oolite_attackLowEnergy", whom, 2);
      // but at low energy still reconsider
      ctx.ctl.requestHelpFromGroup(self);
    }
  }
  if (ctx.view.hasHostileTarget(self)) {
    switchToMoreSeriousAttacker(ctx, whom);
  } else if (
    isPlayer(ctx, whom) &&
    !packedTruthy(cargoDemand(ctx.ai, "cargodemand")) &&
    !packedTruthy(cargoDemand(ctx.ai, "cargodemandpaid"))
  ) {
    // don't need to check here: most AIs won't check if a cargo demand
    // exists, so setting it is harmless (:5474-5490)
    const capacity = ctx.view.cargoSpace(self).capacity;
    const share = shipInRoleCategory(ctx, whom, "oolite-pirate")
      ? 10
      : shipInRoleCategory(ctx, whom, "oolite-assassin")
        ? 20 // worth a try
        : 15;
    setCargoDemand(ctx.ai, "cargodemand", Math.ceil(capacity / share));
  }
  // `this.ship.escortGroup != null`: always (ShipEntity.m:5991-5999).
  ctx.ctl.requestHelpFromGroup(self);
  if (!ctx.view.hasHostileTarget(self) && distance(ctx, whom) > SCANNER_RANGE) {
    // deal with being shot at from outside scanner range
    ctx.ctl.perform(self, "ATTACK_TARGET");
  }
  reconsiderNow(ctx);
}

/** `this.ship.target == this.ship.AIPrimaryAggressor` for a ship target (a wormhole is never the aggressor). */
function isTargetAggressor(ctx: AiContext): boolean {
  const target = targetOf(ctx, ctx.self);
  return target !== NO_ENTITY && target === primaryAggressor(ctx.ai);
}

/**
 * The target switch of `standard_shipBeingAttacked` while the ship has a
 * hostile target (`:5445-5473`): away from a target that runs, now and then
 * (the draw at `:5456`) from one that is not aiming at the ship, and toward
 * the more dangerous attacker (the draw at `:5466`, after both threat
 * reads). Each switch first tells the old target (`noteDistraction`, D-22).
 */
function switchToMoreSeriousAttacker(ctx: AiContext, whom: EntityId): void {
  const self = ctx.self;
  const target = targetOf(ctx, self);
  let switches: boolean;
  if (!isAggressive(ctx, target)) {
    // if our current target is running away, switch targets
    switches = true;
  } else if (targetOf(ctx, target) !== self) {
    // if our current target isn't aiming at us, occasionally switch
    switches = ctx.random() < 0.2;
  } else {
    // tend to switch to the more dangerous one
    const theirs = threatAssessment(ctx, whom, true);
    const ours = threatAssessment(ctx, target, true);
    switches = theirs > ours * (1 + ctx.random());
  }
  if (!switches) return;
  ctx.ctl.noteDistraction(self, whom);
  ctx.ctl.setTarget(self, whom);
}

/**
 * `responseComponent_standard_shipAttackerDistracted(whom)` (`:5294-5327`):
 * the attacker this ship was fighting turned to `whom`. A Thargoid takes
 * priority (`respondToThargoids`); otherwise a new helper is thanked
 * (priority 1 for the player, else 3) and remembered as
 * `oolite_lastAssist`, then `reconsiderNow`. A police ship also reduces the
 * status of such a helper by a fifth (`:5316-5322`), unless it is clean, the
 * police or a Thargoid; the script asks the scan class and no flag.
 */
function standardShipAttackerDistracted(ctx: AiContext, args: Args): void {
  const whom = entityArg(args, 0);
  if (thargoidArrives(ctx, whom)) {
    // frying pan, fire
    if (respondToThargoids(ctx, whom, false)) {
      reconsiderNow(ctx);
      return;
    }
  }
  if (rememberedRef(ctx, "lastAssist") !== whom) {
    communicate(ctx, "oolite_thanksForHelp", whom, isPlayer(ctx, whom) ? 1 : 3);
    if (
      scanClassOf(ctx, ctx.self) === "CLASS_POLICE" &&
      scanClassOf(ctx, whom) !== "CLASS_POLICE" &&
      scanClassOf(ctx, whom) !== THARGOID &&
      bountyOf(ctx, whom) > 0
    ) {
      ctx.ctl.reduceOffence(ctx.self, whom);
    }
    setRememberedRef(ctx, "lastAssist", whom);
  }
  reconsiderNow(ctx);
}

/** `responseComponent_standard_shipAttackedOther(other)` (`:5244-5247`): `oolite_hitTarget` at priority 4. */
function standardShipAttackedOther(ctx: AiContext, args: Args): void {
  communicate(ctx, "oolite_hitTarget", entityArg(args, 0), 4);
}

/**
 * `responseComponent_standard_helpRequestReceived(ally, enemy)`
 * (`:5069-5110`), overridden for escorts. Nothing for an enemy that is no
 * ship or an ally; otherwise the enemy becomes a defense target. An ECM
 * against a missile in range (`:5080-5083`) has no control: no Phase 23 ship
 * fires missiles. A Thargoid is answered by `respondToThargoids`. Without a
 * hostile target the ship rushes toward an enemy beyond its scanner
 * (`:5093-5104`, no reconsideration) or reconsiders; with one it turns on the
 * enemy when it is in better shape than the ally and not already helping
 * (`:5109-5119`).
 */
function standardHelpRequestReceived(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const ally = entityArg(args, 0);
  const enemy = entityArg(args, 1);
  if (!isShip(ctx, enemy)) return;
  if (allied(ctx, self, enemy)) return;
  addOwnDefenseTarget(ctx, enemy);
  // The ECM against a missile (:5080-5083): no Phase 23 ship fires missiles.
  if (thargoidArrives(ctx, enemy)) {
    if (respondToThargoids(ctx, enemy, false)) {
      reconsiderNow(ctx);
      return; // not in a combat mode
    }
  }
  if (!ctx.view.hasHostileTarget(self)) {
    // can't see the target
    if (distance(ctx, enemy) > SCANNER_RANGE) {
      const position = ctx.view.body(enemy)?.position;
      if (position !== undefined) ctx.ctl.setDestination(self, position);
      ctx.ctl.setDesiredRange(self, SCANNER_RANGE * 0.75);
      // rush to help on injectors if possible
      ctx.ctl.setDesiredSpeed(self, (ctx.view.ship(self)?.maxSpeed ?? 0) * 7);
      ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
      // don't reconsider just yet
      return;
    }
    reconsiderNow(ctx);
    return; // not in a combat mode
  }
  if (energyRatio(ctx, ally) < energyRatio(ctx, self)) {
    // not in worse shape than ally
    const target = targetOf(ctx, self);
    if (targetOf(ctx, target) !== ally && target !== targetOf(ctx, ally)) {
      // not already helping, go for it...
      communicate(ctx, "oolite_startHelping", enemy, 4);
      ctx.ctl.setTarget(self, enemy);
      reconsiderNow(ctx);
    }
  }
}

/** `responseComponent_standard_shipTargetLost(_target)` (`:5613-5616`): `reconsiderNow`. */
function standardShipTargetLost(ctx: AiContext): void {
  reconsiderNow(ctx);
}

/**
 * `responseComponent_standard_shipBeingAttackedUnsuccessfully(whom)`
 * (`:5505-5528`). Its `this.ship.primaryAggressor = whom` writes an expando:
 * the ship's property is `AIPrimaryAggressor` (`OOJSShip.m:334`), and the
 * engine has already made `whom` the aggressor at the event's site
 * (`ENGINE_EFFECTS`), so only the distress call is ported. A new attacker
 * becomes a defense target with a reconsideration; the player's stray shot
 * sets a cargo demand; without a hostile target the ship attacks and asks
 * its group for help.
 */
function standardShipBeingAttackedUnsuccessfully(
  ctx: AiContext,
  args: Args,
): void {
  const self = ctx.self;
  const whom = entityArg(args, 0);
  if (treeFlag(ctx, "sendsDistressCalls")) broadcastDistressMessage(ctx);
  if (!ownDefenseTargets(ctx).includes(whom)) {
    addOwnDefenseTarget(ctx, whom);
    reconsiderNow(ctx);
  }
  if (
    !ctx.view.hasHostileTarget(self) &&
    isPlayer(ctx, whom) &&
    !packedTruthy(cargoDemand(ctx.ai, "cargodemand")) &&
    !packedTruthy(cargoDemand(ctx.ai, "cargodemandpaid"))
  ) {
    const capacity = ctx.view.cargoSpace(self).capacity;
    setCargoDemand(ctx.ai, "cargodemand", Math.ceil(capacity / 15));
  }
  if (!ctx.view.hasHostileTarget(self)) {
    ctx.ctl.setTarget(self, whom);
    ctx.ctl.perform(self, "ATTACK_TARGET");
    ctx.ctl.requestHelpFromGroup(self);
  }
}

/**
 * `responseComponent_standard_shipAttackedWithMissile(missile, whom)`
 * (`:5250-5291`): the distress call names `whom` as the aggressor; with an
 * ECM (`fireECM` has no control before Phase 38; the event comes from the
 * launch, `src/sim/world/missile-launch.ts`) both become defense targets and
 * the ship reconsiders unless already in combat; without one it says so,
 * targets the missile (keeping a missile it already flees) while it asks its
 * group for help, and reconsiders.
 */
function standardShipAttackedWithMissile(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const missile = entityArg(args, 0);
  const whom = entityArg(args, 1);
  if (treeFlag(ctx, "sendsDistressCalls")) {
    setPrimaryAggressor(ctx.ai, exists(ctx, whom) ? whom : NO_ENTITY);
    broadcastDistressMessage(ctx);
  }
  if (ctx.view.equipment(self, "EQ_ECM")) {
    // `this.fireECM()`: no ECM control (see above).
    addOwnDefenseTarget(ctx, missile);
    addOwnDefenseTarget(ctx, whom);
    // but don't usually reconsider immediately, because the ECM will
    // probably get it, unless the missile is the start of an attack
    if (!packedTruthy(cacheEntry(ctx.ai, "conditionInCombat"))) {
      reconsiderNow(ctx);
    }
    return;
  }
  communicate(ctx, "oolite_incomingMissile", whom, 3);
  addOwnDefenseTarget(ctx, missile);
  addOwnDefenseTarget(ctx, whom);
  const target = targetOf(ctx, self);
  if (scanClassOf(ctx, target) === "CLASS_MISSILE") {
    // keep fleeing first missile
    ctx.ctl.setTarget(self, missile);
    ctx.ctl.requestHelpFromGroup(self); // anyone got an ECM?
    ctx.ctl.setTarget(self, target);
  } else {
    ctx.ctl.setTarget(self, missile);
    ctx.ctl.requestHelpFromGroup(self); // anyone got an ECM?
  }
  reconsiderNow(ctx);
}

/**
 * `responseComponent_standard_shipFiredMissile(missile, target)`
 * (`:5531-5541`): with more than one defense target the missile's target is
 * dropped from them, the own target cleared and the ship reconsiders, to
 * spread missiles out; then `oolite_firedMissile`.
 */
function standardShipFiredMissile(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const target = entityArg(args, 1);
  if (ownDefenseTargets(ctx).length > 1) {
    removeDefenseTarget(ctx.ai, target, (id) => ctx.view.isValid(id));
    ctx.ctl.setTarget(self, NO_ENTITY);
    reconsiderNow(ctx);
  }
  communicate(ctx, "oolite_firedMissile", target, 4);
}

/**
 * `responseComponent_standard_cascadeWeaponDetected(weapon)` (`:5013-5021`):
 * the weapon becomes the only defense target, its position is remembered
 * (`oolite_cascadeDetected`), and the ship turns on it to flee. A weapon the
 * view cannot see ends the JS handler at `weapon.position`.
 */
function standardCascadeWeaponDetected(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const weapon = entityArg(args, 0);
  clearDefenseTargets(ctx.ai);
  addOwnDefenseTarget(ctx, weapon);
  const position = ctx.view.body(weapon)?.position;
  if (position === undefined) return;
  setParameter(ctx, "cscd", [position.x, position.y, position.z]);
  ctx.ctl.setTarget(self, weapon);
  ctx.ctl.perform(self, "FLEE_TARGET");
  reconsiderNow(ctx);
}

/**
 * `responseComponent_standard_commsMessageReceived(message, sender)`
 * (`:5024-5035`): a hostile sender aiming at a ship not yet in combat is
 * attacked at once (the pirate demand); either way the message is noted as
 * heard. A sender the view cannot see ends the JS handler at
 * `sender.target`.
 */
function standardCommsMessageReceived(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const sender = entityArg(args, 1);
  if (!exists(ctx, sender)) return;
  if (
    targetOf(ctx, sender) === self &&
    !ctx.view.hasHostileTarget(self) &&
    ctx.view.hasHostileTarget(sender)
  ) {
    ctx.ctl.setTarget(self, sender);
    ctx.ctl.perform(self, "ATTACK_TARGET");
    reconsiderNow(ctx);
  }
  noteCommsHeard(ctx);
}

/**
 * `responseComponent_standard_distressMessageReceived(aggressor, sender)`
 * (`:5038-5059`): only for a tree that listens for distress calls (the police
 * and the hunter); a police or GalCop aggressor is ignored; a police ship marks
 * an aggressor inside its scanner with 8 through the `bounty` property
 * (`:5048-5054`; a GalCop station would too, but it has its own responses); the
 * distress trio is remembered (the time as a tick, as the comms clock) and the
 * ship reconsiders.
 */
function standardDistressMessageReceived(ctx: AiContext, args: Args): void {
  if (!treeFlag(ctx, "listenForDistressCall")) return;
  const aggressor = entityArg(args, 0);
  const sender = entityArg(args, 1);
  if (!exists(ctx, aggressor)) return;
  if (
    scanClassOf(ctx, aggressor) === "CLASS_POLICE" ||
    (isStation(ctx, aggressor) &&
      ctx.view.stationAllegiance(aggressor) === "galcop")
  ) {
    return;
  }
  if (
    scanClassOf(ctx, ctx.self) === "CLASS_POLICE" &&
    distance(ctx, aggressor) < SCANNER_RANGE
  ) {
    ctx.ctl.markOffender(ctx.self, aggressor, "attackedInnocent");
  }
  setParameter(ctx, "dist", [sender, aggressor, ctx.view.tick]);
  reconsiderNow(ctx);
}

/** `responseComponent_standard_escortAccepted(escort)` (`:5062-5065`). */
function standardEscortAccepted(ctx: AiContext, args: Args): void {
  communicate(ctx, "oolite_escortAccepted", entityArg(args, 0), 2);
}

/** `responseComponent_standard_shipAcceptedEscort(mother)` (`:5194-5197`). */
function standardShipAcceptedEscort(ctx: AiContext, args: Args): void {
  communicate(ctx, "oolite_escortMotherAccepted", entityArg(args, 0), 2);
}

/**
 * The swap of `standard_offenceCommittedNearby` (`:5130-5144`): between two
 * clean ships of which the police prefer the attacker, a victim that is
 * fighting too counts as the offender, because the attacker probably defends
 * itself. A victim that is gone has no bounty to compare (`OOJSShip.m:604-607`
 * answers undefined), so nothing is swapped.
 */
function victimIsOffender(
  ctx: AiContext,
  attacker: EntityId,
  victim: EntityId,
): boolean {
  if (!exists(ctx, victim)) return false;
  if (bountyOf(ctx, attacker) !== 0 || bountyOf(ctx, victim) !== 0) {
    return false;
  }
  const inCategory = (id: EntityId, category: string): boolean =>
    shipInRoleCategory(ctx, id, category);
  return (
    ((inCategory(victim, "oolite-police-dislike") &&
      !inCategory(attacker, "oolite-police-dislike")) ||
      (inCategory(attacker, "oolite-police-like") &&
        !inCategory(victim, "oolite-police-like"))) &&
    ctx.view.hasHostileTarget(victim)
  );
}

/**
 * `responseComponent_standard_offenceCommittedNearby(attacker, victim)`
 * (`:5123-5176`): the victim's own handlers take its case; an offence beyond
 * the scanner or by the police is ignored, and so is one whose attacker is
 * gone (Oolite calls the handler while both ships live). Only a tree with
 * `oolite_flag_markOffenders` goes on, in this order:
 *
 * - the two ships may change places (`victimIsOffender`);
 * - an NPC's stray shot at a ship the police dislike is forgiven: that ship
 *   becomes a defense target, and nothing is reconsidered (`:5145-5154`);
 * - the player's friendly fire is answered and forgiven (`:5155-5159`);
 * - the offence is announced, the attacker marked with 7 ("seen by police")
 *   and made a defense target, and the ship reconsiders.
 */
function standardOffenceCommittedNearby(ctx: AiContext, args: Args): void {
  let attacker = entityArg(args, 0);
  let victim = entityArg(args, 1);
  if (ctx.self === victim) return; // other handlers can get this one
  if (!exists(ctx, attacker)) return;
  if (distance(ctx, attacker) > SCANNER_RANGE) return; // can't mark what you can't see
  if (scanClassOf(ctx, attacker) === "CLASS_POLICE") return; // ignored
  if (!treeFlag(ctx, "markOffenders")) return;
  if (victimIsOffender(ctx, attacker, victim)) {
    [attacker, victim] = [victim, attacker];
  }
  if (isPlayer(ctx, attacker)) {
    if (ignorePlayerFriendlyFire(ctx)) {
      communicate(ctx, "oolite_friendlyFire", attacker, 3);
      return;
    }
  } else {
    const aimedAt = targetOf(ctx, attacker);
    if (
      aimedAt !== victim &&
      bountyOf(ctx, attacker) === 0 &&
      isShip(ctx, aimedAt) &&
      shipInRoleCategory(ctx, aimedAt, "oolite-police-dislike")
    ) {
      // but we might go after the pirate/assassin ourselves in a bit
      addOwnDefenseTarget(ctx, aimedAt);
      return;
    }
  }
  // `if (attacker.bounty & 7 != 7)` (:5161) chooses priority 3, else 4. In JS
  // `!=` binds tighter than `&`: `7 != 7` is false, and `bounty & false` is 0
  // for every status. Oolite therefore always takes priority 4. This is not
  // to be repaired (FIDELITY E-366).
  communicate(ctx, "oolite_offenceDetected", attacker, 4);
  ctx.ctl.markOffender(ctx.self, attacker, "seenByPolice");
  if (isShip(ctx, attacker)) addOwnDefenseTarget(ctx, attacker);
  reconsiderNow(ctx);
}

/**
 * `responseComponent_standard_approachingPlanetSurface()` (`:4981-4995`):
 * a ship allowed to land slows to a quarter of its top speed, lands, drops
 * its pending wake and its handlers and says so; any other ship
 * reconsiders. Only the shuttle tree allows landing (`TREE_CONSTANTS`, plan
 * 32-06).
 *
 * Nothing posts its event (plan 32-06), as in Oolite, whose engine sends
 * `shipApproachingPlanetSurface` (`ShipEntity.m:6685`) while the handler is
 * registered as `approachingPlanetSurface` (`:4890`): the handler and its
 * table entry stay as the script has them, and never run.
 */
function standardApproachingPlanetSurface(ctx: AiContext): void {
  if (!treeFlag(ctx, "allowPlanetaryLanding")) {
    reconsiderNow(ctx);
    return;
  }
  const self = ctx.self;
  ctx.ctl.setDesiredSpeed(self, (ctx.view.ship(self)?.maxSpeed ?? 0) / 4);
  ctx.ctl.perform(self, "LAND_ON_PLANET");
  ctx.ai.wakeTick = 0; // cancel reconsiderations
  writeSlot(ctx.ai.params, "hs", null); // cancel interruptions
  communicate(ctx, "oolite_landingOnPlanet", {}, 4);
}

/**
 * `responseComponent_standard_cargoDumpedNearby(_cargo, _ship)`
 * (`:4998-5010`): a tree that watches for cargo counts the drops in
 * `oolite_cargoDropped` (unset counts as 0).
 */
function standardCargoDumpedNearby(ctx: AiContext): void {
  if (!treeFlag(ctx, "watchForCargo")) return;
  const previously = cargoDemand(ctx.ai, "cargoDropped");
  setCargoDemand(
    ctx.ai,
    "cargoDropped",
    (previously === -1 ? 0 : previously) + 1,
  );
}

/**
 * `responseComponent_standard_shipLaunchedEscapePod()` (`:5579-5589`, plan
 * 32-09, D-01): `oolite_eject` at priority 1, which no comms role has a
 * template for, so nothing is said; then, under the tree's
 * `oolite_flag_selfDestructAbandonedShip` (the police tree and the defence
 * ship's, `oolite-policeAI.js:37`, `oolite-defenseShipAI.js:38`), the 10 s
 * self-destruct timer of the abandoned hull, written once
 * (`ShipControl.startSelfDestruct`, the `__oolite_self_destruct` guard).
 * A ship that abandons while it is still launching gets no timer: its paused
 * AI has no handler set, as Oolite's JS AI has not started then
 * (`ShipEntity.m:2355-2362`).
 */
function standardShipLaunchedEscapePod(ctx: AiContext): void {
  communicate(ctx, "oolite_eject", {}, 1);
  if (treeFlag(ctx, "selfDestructAbandonedShip")) {
    ctx.ctl.startSelfDestruct(ctx.self);
  }
}

/**
 * `responseComponent_standard_shipLaunchedFromStation(station)`
 * (`:5592-5599`): clear the station at cruise speed to 15 km. A station the
 * view cannot see ends the JS handler at `station.position`.
 */
function standardShipLaunchedFromStation(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const position = ctx.view.body(entityArg(args, 0))?.position;
  if (position === undefined) return;
  ctx.ctl.setDestination(self, position);
  ctx.ctl.setDesiredSpeed(self, cruiseSpeed(ctx));
  ctx.ctl.setDesiredRange(self, 15000);
  ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
}

/**
 * `responseComponent_standard_shipScoopedOther(other)` (`:5602-5610`): a pod
 * with a commodity is announced with `oolite_scoopedCargo` at priority 4; the
 * count of dropped pods is forgotten and the ship reconsiders. The param holds
 * the commodity key, because the sim has no display names. No comms role holds
 * the message at the pin, so nothing is sent.
 */
function standardShipScoopedOther(ctx: AiContext, args: Args): void {
  const commodity = args[0];
  if (typeof commodity === "string") {
    communicate(
      ctx,
      "oolite_scoopedCargo",
      { oolite_goodsDescription: commodity },
      4,
    );
  }
  setCargoDemand(ctx.ai, "cargoDropped", -1);
  reconsiderNow(ctx);
}

/**
 * `responseComponent_standard_shipAchievedDesiredRange()` (`:5201-5241`):
 * the last waypoint of `oolite_waypoints` is popped (the list unset when it
 * empties); without a list, a reached patrol point (`oolite_waypoint` within
 * 1 km plus its range of the destination) is announced and forgotten, and a
 * station patrol reports in to the station that leads its group (the engine
 * call is cut, `SET_BUT_CUT_FLAGS`); then `reconsiderNow`. `wp` is flat triples.
 */
function standardShipAchievedDesiredRange(ctx: AiContext): void {
  const waypoints = getParameter(ctx, "wp");
  if (waypoints !== null) {
    if (waypoints.length > 0) {
      const rest = waypoints.slice(0, Math.max(0, waypoints.length - 3));
      setParameter(ctx, "wp", rest.length === 0 ? null : rest);
    }
  } else {
    const patrol = getParameter(ctx, "wpcur");
    const destination = ctx.view.ship(ctx.self)?.destination;
    if (patrol !== null && destination !== undefined) {
      const [x = 0, y = 0, z = 0, range = 0] = patrol;
      if (length(sub(destination, vec(x, y, z))) < 1000 + range) {
        // finished patrol to waypoint: clear route
        communicate(ctx, "oolite_waypointReached", {}, 3);
        setParameter(ctx, "wpcur", null);
        if (treeFlag(ctx, "patrolStation")) {
          const station = leaderOf(ctx, groupOf(ctx, ctx.self));
          if (isStation(ctx, station)) {
            communicate(ctx, "oolite_patrolReportIn", station, 4);
            // `this.ship.patrolReportIn(station)` (:5234) is cut (E-328):
            // no main station reads the report.
          }
        }
      }
    }
  }
  reconsiderNow(ctx);
}

/**
 * `responseComponent_standard_shipWillEnterWormhole()` (`:5619-5623`): the
 * held wormhole is forgotten and every handler dropped
 * (`applyHandlers({})`).
 */
function standardShipWillEnterWormhole(ctx: AiContext): void {
  const ws = getParameter(ctx, "ws") ?? [-1, -1, 0];
  setParameter(ctx, "ws", [ws[0] ?? -1, ws[1] ?? -1, 0]);
  writeSlot(ctx.ai.params, "hs", null);
}

/** Wegolite's local forward axis (-Z); Oolite's `vectorForward` is its +Z with z negated. */
const LOCAL_FORWARD = vec(0, 0, -1);

/**
 * `responseComponent_standard_shipWitchspaceBlocked(blocker)` (`:5626-5642`):
 * say so, then fly clear of the blocker at cruise speed without
 * reconsidering: from a station, 12 km along its nose and 40 km along the
 * nose crossed with the world z axis ("fixed exitVector to stop problems
 * with rotating stations"), to within 10 km; from anything else, to 30 km of
 * it. The witchspace entry time is forgotten. Oolite's world maps to
 * Wegolite's by negating z, a reflection, so `nose x z` keeps its form here
 * with Wegolite's nose and z (`M(a x b) = -(Ma x Mb)`, `Mz = -z`). A blocker
 * the view cannot see ends the JS handler at `blocker.isStation`.
 */
function standardShipWitchspaceBlocked(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const blocker = entityArg(args, 0);
  communicate(ctx, "oolite_witchspaceBlocked", blocker, 3);
  const body = ctx.view.body(blocker);
  if (body === undefined) return;
  if (body.kind === "station") {
    const nose = rotate(body.orientation, LOCAL_FORWARD);
    const exitVector = cross(normalizeVec(nose), vec(0, 0, 1));
    const from = ctx.view.body(self)?.position ?? vec(0, 0, 0);
    ctx.ctl.setDestination(
      self,
      add(from, add(scale(nose, 12000), scale(exitVector, 40000))),
    );
    ctx.ctl.setDesiredRange(self, 10000);
  } else {
    ctx.ctl.setDestination(self, body.position);
    ctx.ctl.setDesiredRange(self, 30000);
  }
  ctx.ctl.setDesiredSpeed(self, cruiseSpeed(ctx));
  ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
  const ws = getParameter(ctx, "ws") ?? [-1, -1, 0];
  setParameter(ctx, "ws", [-1, ws[1] ?? -1, ws[2] ?? 0]);
  // no reconsidering yet
}

/**
 * `responseComponent_standard_wormholeSuggested(hole)` (`:5645-5659`): fly
 * into the hole at top speed, hold it as `oolite_witchspaceWormhole`, clear
 * the target the suggestion set (the wormhole, plan 23-19's held-wormhole
 * marker: plan 23-35's clear then posts the ship's own target-less
 * `shipTargetLost`, round-3 R3-M4) and drop the defense targets, without
 * reconsidering. The hole's position is the view's `wormhole(hole)` (plan
 * 23-19: the virtual wormhole the leader's jump gave its followers); a hole
 * the view cannot see ends the JS handler at `hole.position`.
 */
function standardWormholeSuggested(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const hole = entityArg(args, 0);
  const position = ctx.view.wormhole(hole)?.position;
  if (position === undefined) return;
  ctx.ctl.setDestination(self, position);
  ctx.ctl.setDesiredRange(self, 0);
  ctx.ctl.setDesiredSpeed(self, ctx.view.ship(self)?.maxSpeed ?? 0);
  ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
  const ws = getParameter(ctx, "ws") ?? [-1, -1, 0];
  setParameter(ctx, "ws", [ws[0] ?? -1, ws[1] ?? -1, hole]);
  // wormhole suggestions include setting primary target, so unset it
  ctx.ctl.setTarget(self, NO_ENTITY);
  // also clear defense targets to make it more likely that the ship will
  // reach the wormhole
  clearDefenseTargets(ctx.ai);
  // don't reconsider
}

// ---------------------------------------------------------------------------
// The kill notification (D-17)

/**
 * `responseComponent_standard_shipKilledOther(other)` (`:5544-5576`), comms
 * only: an ally's death is regretted; else the message names the victim as
 * the target or not, crewed or not. D-17: this is the one priority file that
 * names the kill notification (`tests/guards/kill-credit-consumers.test.ts`);
 * the handler never reads the credit, and a killer that died in the same tick
 * is never told (every kill of a tick is resolved before the drain, and a dead
 * entity gets no event), so the asymmetric same-tick credit (D-10) cannot
 * reach it. No `oolite_killed*` template exists in `$commsSettings`
 * (`:6674-6719`) or the compiled table, so nothing is sent
 * (`tests/guards/comms-killed-template.test.ts` fails on the first one, where
 * the credit and the reads below are settled, Phase 25).
 *
 * By the drain the victim is gone from the view, and the kill path has
 * already cleared a target that was the victim (`noteTargetDestroyed` before
 * `noteKilledBy`, D-13, `src/sim/world/kill.ts`): `allied` reads false and
 * the target test reads the cleared target. Wegolite keeps no crew roster;
 * the kill path names only ship victims, every one piloted, so a named
 * victim reads as crewed.
 */
function standardShipKilledOther(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const other = entityArg(args, 0);
  const crewed = other !== NO_ENTITY;
  const ally = allied(ctx, self, other);
  if ((ctx.view.ship(self)?.targetId ?? NO_ENTITY) === other) {
    if (ally) {
      communicate(ctx, "oolite_killedAlly", other, 3);
    } else if (crewed) {
      communicate(ctx, "oolite_killedTarget", other, 2);
    } else {
      communicate(ctx, "oolite_killedUncrewedTarget", other, 3);
    }
  } else if (ally) {
    communicate(ctx, "oolite_killedAlly", other, 3);
  } else if (crewed) {
    communicate(ctx, "oolite_killedNonTarget", other, 3);
  } else {
    communicate(ctx, "oolite_killedUncrewedNonTarget", other, 3);
  }
}

/**
 * The kill entry of `responsesAddStandard` (`:4905`), the event name to
 * `standard_shipKilledOther`, frozen. The composition root
 * (`src/sim/ai/priority.ts`) spreads it into every handler set of
 * `STANDARD_SET_IDS` without spelling the name (D-17, round-2 R2-H1,
 * round-3 R3-M2, round-4 R4-M2), so this file stays the only priority file
 * that names it.
 */
export const STANDARD_KILL_ENTRY: HandlerSet = Object.freeze({
  shipKilledOther: "standard_shipKilledOther",
} satisfies HandlerSet);

// ---------------------------------------------------------------------------
// The docking and escort responses

/**
 * `responseComponent_docking_shipAchievedDesiredRange()` (`:6048-6058`):
 * reconsider when the held instruction says APPROACH, BACK_OFF or
 * APPROACH_COORDINATES. The docking set is applied only once the stand-in
 * answered (`behaviourDockWithStation`, `:2957-3012`), and the stand-in
 * (plan 23-17) answers only those three (it keeps no queue: no
 * HOLD_POSITION or TRY_AGAIN_LATER), so the ship always reconsiders.
 */
function dockingShipAchievedDesiredRange(ctx: AiContext): void {
  reconsiderNow(ctx);
}

/**
 * `responseComponent_scooping_shipAchievedDesiredRange()` (`:6166-6169`;
 * Phase 30, D-05): reconsider at once, at the end of the course across the
 * sun.
 */
function scoopingShipAchievedDesiredRange(ctx: AiContext): void {
  reconsiderNow(ctx);
}

/** `this.ship.fuel == 7` (`:6174`): a full tank, in tenths. */
const FULL_TANK_TENTHS = 70;

/**
 * `responseComponent_scooping_shipScoopedFuel()` (`:6172-6178`; Phase 30,
 * D-05): reconsider at once when the tenth just scooped filled the tank. The
 * combat step writes the tenth before it posts the event, as Oolite does
 * (`ShipEntity.m:2247-2249`), so the tank read here is the full one.
 */
function scoopingShipScoopedFuel(ctx: AiContext): void {
  if (ctx.view.fuel(ctx.self) === FULL_TANK_TENTHS) reconsiderNow(ctx);
}

/**
 * `responseComponent_docking_shipAIFrustrated()` (`:6061-6071`): abort the
 * docking, say so, forget the station and reconsider. The stand-in keeps no
 * clearance or queue to abort (plan 23-17), so `abortDockingForShip` has
 * nothing to undo here.
 */
function dockingShipAIFrustrated(ctx: AiContext): void {
  communicate(ctx, "oolite_abortDocking", {}, 3);
  writeEntry(ctx.ai, "dockingStation", NO_ENTITY);
  reconsiderNow(ctx);
}

/** `responseComponent_docking_stationWithdrewDockingClearance()` (`:6074-6078`). */
function dockingStationWithdrewDockingClearance(ctx: AiContext): void {
  writeEntry(ctx.ai, "dockingStation", NO_ENTITY);
  reconsiderNow(ctx);
}

/** `responseComponent_escort_escortDock()` (`:6081-6084`): `reconsiderNow`. */
function escortEscortDock(ctx: AiContext): void {
  reconsiderNow(ctx);
}

/**
 * `responseComponent_escort_helpRequestReceived(ally, enemy)`
 * (`:6087-6140`): never against an ally; the enemy becomes a defense target
 * (twice, as Oolite does); a Thargoid is answered first; the leader's call
 * is always answered unless the ship already fights the leader's attacker;
 * otherwise the ship attacks without a hostile target, or switches when it
 * is in better shape than the ally and not already helping. The ECM against
 * a missile has no control (no Phase 23 ship fires missiles). A ship without
 * a group ends the JS handler at `this.ship.group.leader`.
 */
function escortHelpRequestReceived(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const ally = entityArg(args, 0);
  const enemy = entityArg(args, 1);
  if (allied(ctx, self, enemy)) return;
  addOwnDefenseTarget(ctx, enemy);
  // The ECM against a missile (:6094-6097): no control.
  if (thargoidArrives(ctx, enemy)) {
    if (respondToThargoids(ctx, enemy, false)) {
      reconsiderNow(ctx);
      return;
    }
  }
  const group = groupOf(ctx, self);
  if (group === NO_ENTITY) return;
  // always help the leader
  if (ally === leaderOf(ctx, group)) {
    const target = targetOf(ctx, self);
    if (
      !hasTarget(ctx) ||
      !ctx.view.hasHostileTarget(self) ||
      targetOf(ctx, target) !== ally
    ) {
      ctx.ctl.setTarget(self, enemy);
      reconsiderNow(ctx);
      return;
    }
  }
  addOwnDefenseTarget(ctx, enemy);
  // The ECM against a missile (:6117-6121): no control.
  if (!ctx.view.hasHostileTarget(self)) {
    ctx.ctl.setTarget(self, enemy);
    ctx.ctl.perform(self, "ATTACK_TARGET");
    reconsiderNow(ctx);
    return; // not in a combat mode
  }
  if (energyRatio(ctx, ally) < energyRatio(ctx, self)) {
    // not in worse shape than ally
    const target = targetOf(ctx, self);
    if (targetOf(ctx, target) !== ally && target !== targetOf(ctx, ally)) {
      // not already helping, go for it...
      ctx.ctl.setTarget(self, enemy);
      reconsiderNow(ctx);
    }
  }
}

// ---------------------------------------------------------------------------
// The recorded cuts

/** A recorded cut: Oolite's response has no reach in Phase 23 and does nothing here. */
function cut(): void {
  // Deliberately nothing: see RESPONSE_CUTS.
}

/**
 * The responses that do nothing here, each with its reason (plan 23-25 lists
 * them as cut rows).
 */
export const RESPONSE_CUTS = Object.freeze({
  trackPlayer_playerWillEnterWitchspace:
    "the world is replaced at the player's jump, so no NPC follows the player into witchspace and nothing posts playerWillEnterWitchspace (:6181-6193)",
  standard_playerWillEnterWitchspace:
    "the world is replaced at the player's jump, so nothing posts playerWillEnterWitchspace to the ships of the old system (:5179-5191)",
  expectWitchspace_shipTargetLost:
    "only the witchspace-pursuit branch of responsesAddStandard uses it (:4917-4921), which only the assassin AI sets; no ported set names it, and the world keeps no wormhole list to search (:6143-6163)",
} satisfies Readonly<Partial<Record<ResponseId, string>>>);

/**
 * The tree flags whose response branches are cut or unverified, and that no
 * tree sets. The first tree that sets one fails
 * `tests/sim/ai/priority/responses.property.test.ts`. None since Phase 32:
 * the shuttle tree sets `allowPlanetaryLanding` (plan 32-06), the last entry.
 */
export const CUT_FLAGS: readonly TreeFlag[] = Object.freeze([]);

/**
 * The tree flags that a tree sets although their response branch is cut, with
 * the FIDELITY row that records the cut (`oolite-policeAI.js:43`): the
 * patrol's report to its station. The timed explosion of an abandoned ship
 * (`selfDestructAbandonedShip`, E-320) is ported since plan 32-09.
 */
export const SET_BUT_CUT_FLAGS = Object.freeze({
  patrolStation: "E-328",
} satisfies Readonly<Partial<Record<TreeFlag, string>>>);

// ---------------------------------------------------------------------------
// The table

/**
 * The response table by Oolite name without the `responseComponent_` prefix
 * (`ResponseId`), frozen: the composition root hands it to the module through
 * `PRIORITY_TABLES.responses`. Every response id has a function.
 */
export const RESPONSES: Readonly<Record<ResponseId, PriorityResponse>> =
  Object.freeze({
    standard_approachingPlanetSurface: standardApproachingPlanetSurface,
    standard_cargoDumpedNearby: standardCargoDumpedNearby,
    standard_cascadeWeaponDetected: standardCascadeWeaponDetected,
    standard_commsMessageReceived: standardCommsMessageReceived,
    standard_distressMessageReceived: standardDistressMessageReceived,
    standard_escortAccepted: standardEscortAccepted,
    standard_helpRequestReceived: standardHelpRequestReceived,
    standard_offenceCommittedNearby: standardOffenceCommittedNearby,
    standard_shipAcceptedEscort: standardShipAcceptedEscort,
    standard_shipAttackedOther: standardShipAttackedOther,
    standard_shipAttackedWithMissile: standardShipAttackedWithMissile,
    standard_shipAttackerDistracted: standardShipAttackerDistracted,
    standard_shipBeingAttacked: standardShipBeingAttacked,
    standard_shipBeingAttackedUnsuccessfully:
      standardShipBeingAttackedUnsuccessfully,
    standard_shipFiredMissile: standardShipFiredMissile,
    standard_shipKilledOther: standardShipKilledOther,
    standard_shipLaunchedEscapePod: standardShipLaunchedEscapePod,
    standard_shipLaunchedFromStation: standardShipLaunchedFromStation,
    standard_shipScoopedOther: standardShipScoopedOther,
    standard_shipWillEnterWormhole: standardShipWillEnterWormhole,
    standard_wormholeSuggested: standardWormholeSuggested,
    standard_shipTargetLost: standardShipTargetLost,
    standard_playerWillEnterWitchspace: cut,
    standard_shipAchievedDesiredRange: standardShipAchievedDesiredRange,
    standard_shipWitchspaceBlocked: standardShipWitchspaceBlocked,
    trackPlayer_playerWillEnterWitchspace: cut,
    docking_stationWithdrewDockingClearance:
      dockingStationWithdrewDockingClearance,
    docking_shipAchievedDesiredRange: dockingShipAchievedDesiredRange,
    docking_shipAIFrustrated: dockingShipAIFrustrated,
    escort_helpRequestReceived: escortHelpRequestReceived,
    escort_escortDock: escortEscortDock,
    scooping_shipAchievedDesiredRange: scoopingShipAchievedDesiredRange,
    scooping_shipScoopedFuel: scoopingShipScoopedFuel,
    expectWitchspace_shipTargetLost: cut,
    ...MISSILE_RESPONSES,
  });
