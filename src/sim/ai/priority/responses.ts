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
 *   order (`responseArguments`, `./handlers.ts`): an entity id, a number or
 *   null. An argument that names no body the view can see is Oolite's null;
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

import type { EntityId, ScanClass } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { broadcastDistressMessage, communicate } from "./comms.js";
import { distance, reconsiderNow } from "./engine.js";
import { treeFlag } from "./flags.js";
import type {
  PriorityResponse,
  ResponseArgument,
  ResponseTable,
} from "./handlers.js";
import {
  allied,
  bountyOf,
  conditionInCombatOf,
  ignorePlayerFriendlyFire,
  isAggressive,
  isPlayer,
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
import {
  addDefenseTarget,
  cargoDemand,
  defenseTargets,
  ltcacheEntry,
  primaryAggressor,
  setCargoDemand,
  setLtcacheEntry,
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
 * - `oolite_flag_markOffenders` (`:5363-5373`) is set only by the police and
 *   station AIs; no tree of Phase 23 sets it, and the bounty write it makes
 *   has no control (`tests/sim/ai/priority/responses.property.test.ts` fails
 *   when a tree sets it).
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
  // `oolite_flag_markOffenders` (:5363-5373): no Phase 23 tree sets it.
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
 * `oolite_lastAssist`, then `reconsiderNow`. The police's bounty reduction
 * for the helper (`:5316-5322`) needs a bounty control and only a police ship
 * makes it; no Phase 23 tree is the police.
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

// ---------------------------------------------------------------------------
// The table

/**
 * The response table by Oolite name without the `responseComponent_` prefix
 * (`ResponseId`), frozen: the composition root hands it to the module through
 * `PRIORITY_TABLES.responses`.
 */
export const RESPONSES: ResponseTable = Object.freeze({
  standard_helpRequestReceived: standardHelpRequestReceived,
  standard_shipAttackedOther: standardShipAttackedOther,
  standard_shipAttackerDistracted: standardShipAttackerDistracted,
  standard_shipBeingAttacked: standardShipBeingAttacked,
  standard_shipTargetLost: standardShipTargetLost,
} satisfies Readonly<Record<string, PriorityResponse>>);
