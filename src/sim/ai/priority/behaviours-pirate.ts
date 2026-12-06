// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate behaviours of the priority AI (AI-04; Phase 23.1 plan
 * 23.1-14): the behaviours the four pirate trees reach that the trader and
 * escort port (`./behaviours.ts`) does not cover, `oolite-priorityai.js`
 * (pin 7437f22) ported behaviour by behaviour in source order, each under its
 * Oolite name in `PIRATE_BEHAVIOURS` and with its source lines in its doc.
 *
 * - **Reads.** Every fact is read through `ctx.view` at the call (D-16,
 *   D-22); the group model is the helpers' (`./helpers.ts`).
 * - **Draws.** Only through `ctx.random()` at the JS site (`:3354:37`,
 *   `:3619:29`, `:3624:21`); the attack range draw stays on the combat stream
 *   behind the control.
 * - **Writes.** The ship is driven through `ShipControl`; its parameters go
 *   to the existing slots (D-24, no new key). The cross-ship writes are the
 *   closed ones: the demand on the group leader and the victim through
 *   `writeShared` (`cd` `cargodemanded` and `cargodemand`, D-23), and the
 *   group join through `joinGroup` (the D-22 amendment of this plan).
 * - **Write-through** (plan 23-08, round-2 R2-M7): no decoded state, slot
 *   value or view read is held across a `ctx.ctl` call.
 *
 * `behaviourCollectSalvage` is a recorded cut (FIDELITY E-342): registered
 * so the pirate trees resolve their salvage node, it collects nothing.
 */

import { add, rotate, scale, vec } from "../../math.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { EntityId } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { behaviourApproachDestination } from "./behaviours.js";
import type { Behaviour } from "./behaviours.js";
import { communicate, entityCommsParams } from "./comms.js";
import { conditionCombatOddsExcellent } from "./conditions-pirate.js";
import { applyHandlers } from "./handlers.js";
import { groupOf, groupShips, leaderOf, targetOf } from "./helpers.js";
import { cargoDemand, setCargoDemand, writeEntry, writeSlot } from "./state.js";

/** Wegolite's local forward axis (-Z); Oolite's `vectorForward` is its +Z with z negated. */
const LOCAL_FORWARD = vec(0, 0, -1);

/** `this.ship.maxSpeed`. */
function maxSpeed(ctx: AiContext): number {
  return ctx.view.ship(ctx.self)?.maxSpeed ?? 0;
}

// ---------------------------------------------------------------------------
// Cuts (FIDELITY E-342)

/**
 * `behaviourCollectSalvage` (`:2882-2889`), a recorded cut (FIDELITY E-342,
 * todo `2026-12-04-pirate-salvage-collection.md`): Wegolite collects no
 * cargo before Phase 24. Registered like `behaviourSunskim` but without its
 * perform: it applies the standard set only (Oolite's
 * `responsesAddStandard`, `:4888-4924`, adds no `shipScoopedOther`) and
 * performs nothing; Oolite's two further lines, the
 * `standard_shipScoopedOther` handler (`:2886`) and `performCollect`
 * (`:2888`), are cut. It is unreachable while
 * `conditionScannerContainsSalvageForMe` cannot match (its commodity term,
 * `SALVAGE_POD_COMMODITY`, is cut, plan 23.1-09) and exists so the pirate,
 * fighter and freighter trees resolve their salvage node
 * (`oolite-pirateAI.js:72-79`); `tests/guards/salvage-predicates-tripwire.test.ts`
 * watches the collect path.
 */
export function behaviourCollectSalvage(ctx: AiContext): void {
  applyHandlers(ctx, "standard");
}

// ---------------------------------------------------------------------------
// Groups

/**
 * `behaviourFollowGroupLeader` (`:3341-3360`): without a group or a leader,
 * the standard set and idle; else fly towards a point ten seconds ahead of
 * the leader along its forward axis, at a range of 500 m plus up to 1 km
 * (the draw at `:3354:37`) and at most one and a half times the leader's
 * speed, through `behaviourApproachDestination`.
 */
export function behaviourFollowGroupLeader(ctx: AiContext): void {
  const self = ctx.self;
  const group = groupOf(ctx, self);
  const gl = leaderOf(ctx, group);
  const body = gl === NO_ENTITY ? undefined : ctx.view.body(gl);
  if (body === undefined) {
    applyHandlers(ctx, "standard");
    ctx.ctl.perform(self, "IDLE");
    return;
  }
  const forward = rotate(body.orientation, LOCAL_FORWARD);
  ctx.ctl.setDestination(
    self,
    add(body.position, scale(forward, body.speed * 10)),
  );
  ctx.ctl.setDesiredRange(self, 500 + ctx.random() * 1000);
  // Read again after the calls (R2-M7).
  const speed = ctx.view.body(gl)?.speed ?? 0;
  ctx.ctl.setDesiredSpeed(self, Math.min(maxSpeed(ctx), speed * 1.5));
  behaviourApproachDestination(ctx);
}

/**
 * `behaviourJoinTargetGroup` (`:3377-3386`): with a target in a group, the
 * ship joins that group (`this.ship.target.group.addShip(this.ship)`, then
 * `this.ship.group = this.ship.target.group`: one closed write,
 * `ShipControl.joinGroup`, D-22 amendment); then it idles. No handler set is
 * applied: the ship keeps the one it had, as Oolite's does.
 */
export function behaviourJoinTargetGroup(ctx: AiContext): void {
  const target = targetOf(ctx, ctx.self);
  const group = target === NO_ENTITY ? NO_ENTITY : groupOf(ctx, target);
  if (group !== NO_ENTITY) ctx.ctl.joinGroup(ctx.self, group);
  ctx.ctl.perform(ctx.self, "IDLE");
}

/**
 * `behaviourLandOnPlanet` (`:3388-3395`): slow to a quarter of the top
 * speed, land (`performLandOnPlanet`), drop the pending wake ("cancel
 * reconsiderations") and every handler ("cancel interruptions"), and say so
 * at priority 4 (no comms role holds `oolite_landingOnPlanet`, so nothing is
 * sent). The same steps as `standard_approachingPlanetSurface` without its
 * flag (`./responses.ts`).
 */
export function behaviourLandOnPlanet(ctx: AiContext): void {
  const self = ctx.self;
  ctx.ctl.setDesiredSpeed(self, maxSpeed(ctx) / 4);
  ctx.ctl.perform(self, "LAND_ON_PLANET");
  ctx.ai.wakeTick = 0; // cancel reconsiderations
  writeSlot(ctx.ai.params, "hs", null); // cancel interruptions
  communicate(ctx, "oolite_landingOnPlanet", {}, 4);
}

// ---------------------------------------------------------------------------
// Robbery

/**
 * The demand already recorded (`:3596-3610`): the group leader's
 * `oolite_intership.cargodemanded` when the ship has a group with a leader
 * (another ship's through `sharedParam`, undefined without a started
 * priority AI; the ship's own when it leads), else its own; null for none
 * (Oolite's falsy test: unset or 0).
 */
function recordedDemand(
  ctx: AiContext,
  group: EntityId,
  leader: EntityId,
): number | null {
  let demanded: number | undefined;
  if (group !== NO_ENTITY && leader !== NO_ENTITY) {
    demanded =
      leader === ctx.self
        ? cargoDemand(ctx.ai, "cargodemanded")
        : ctx.view.sharedParam(leader, "cd")?.cargodemanded;
  } else {
    demanded = cargoDemand(ctx.ai, "cargodemanded");
  }
  return demanded !== undefined && demanded > 0 ? demanded : null;
}

/**
 * Oolite's demand on `target` (`:3612-3666`): a twentieth of its hold, times
 * one plus a draw (`:3619:29`) plus the system's lawlessness, times one plus
 * a second draw (`:3624:21`) when the odds are excellent, rounded up; at
 * most what the ship, or the scooping ships of its group, can still hold;
 * halved (rounded up) until it is at most 5 t per scooping ship; at least 2.
 * The group walk is Oolite's loop whose bound shrinks with each ship that
 * cannot scoop, so the ships at its end may never be asked.
 */
function demandOn(ctx: AiContext, target: EntityId, group: EntityId): number {
  const self = ctx.self;
  const hascargo = ctx.view.cargoSpace(target).capacity;
  let demand = hascargo / 20;
  demand =
    demand *
    (1 + ctx.random() + (8 - (ctx.view.systemInfo()?.government ?? 0)) / 8);
  // between 5% and 15% of cargo
  if (conditionCombatOddsExcellent(ctx)) {
    // if we have overwhelming force, can get away with demanding more
    demand *= 1 + ctx.random();
    // between 5% and 30% of cargo
  }
  demand = Math.ceil(demand); // round it up so there's always at least 1
  let maxdemand = 0;
  let gc = 1;
  if (group === NO_ENTITY) {
    if (ctx.view.equipment(self, "EQ_CARGO_SCOOPS")) {
      maxdemand = ctx.view.cargoSpace(self).available;
    }
  } else {
    gc = groupShips(ctx, group).length;
    for (let i = 0; i < gc; i += 1) {
      const ship = groupShips(ctx, group)[i] ?? NO_ENTITY;
      if (ctx.view.equipment(ship, "EQ_CARGO_SCOOPS")) {
        maxdemand += ctx.view.cargoSpace(ship).available;
      } else {
        gc -= 1; // this ship can't help scoop
      }
    }
  }
  if (demand > maxdemand) {
    demand = maxdemand; // don't ask for more than we can carry
  }
  while (demand > gc * 5) {
    // asking for more than 5TC each probably means there won't be time to
    // pick it all up anyway
    demand = Math.ceil(demand / 2);
  }
  if (demand < 2) {
    demand = 2;
  }
  return demand;
}

/**
 * `behaviourRobTarget` (`:3594-3702`).
 *
 * - With no demand recorded (`recordedDemand`), the ship computes one
 *   (`demandOn`), records it with its group leader (its own field when it
 *   leads or has no group, else the leader's through `writeShared`) and
 *   tells the victim (`writeShared` on its `cargodemand`, when the victim
 *   runs a started priority AI), attacks (before the message, `:3685`),
 *   sends the priority-1 demand (`oolite_makePirateDemand` with the victim's
 *   params and `oolite_demandSize`), asks its group for help and remembers
 *   the victim (`oolite_lastPirateVictim`).
 * - Then, always: the standard set, attack, ask the group for help.
 *
 * Oolite's script throws, and so ends the behaviour, where it reads a
 * missing target's hold (`:3613`) or writes the demand into a leader with
 * no `oolite_intership` (`:3672`); the port ends there too.
 */
export function behaviourRobTarget(ctx: AiContext): void {
  const self = ctx.self;
  const group = groupOf(ctx, self);
  const leader = leaderOf(ctx, group);
  if (recordedDemand(ctx, group, leader) === null) {
    const target = targetOf(ctx, self);
    if (target === NO_ENTITY) return;
    const demand = demandOn(ctx, target, group);
    // Record our demand with the group leader
    if (group !== NO_ENTITY && leader !== NO_ENTITY && leader !== self) {
      if (ctx.view.sharedParam(leader, "cd") === undefined) return;
      ctx.ctl.writeShared(self, leader, "cd", "cargodemanded", demand);
    } else {
      setCargoDemand(ctx.ai, "cargodemanded", demand);
    }
    // Inform the victim of the demand, if possible
    if (ctx.view.sharedParam(target, "cd") !== undefined) {
      ctx.ctl.writeShared(self, target, "cd", "cargodemand", demand);
    }
    const commsparams = {
      ...entityCommsParams(ctx, target),
      oolite_demandSize: String(demand),
    };
    ctx.ctl.perform(self, "ATTACK_TARGET"); // must be before the comms message
    communicate(ctx, "oolite_makePirateDemand", commsparams, 1);
    ctx.ctl.requestHelpFromGroup(self);
    // prevents choosing this ship twice in a row; either it beat us, or we
    // just robbed it
    writeEntry(ctx.ai, "lastPirateVictim", target);
  }
  applyHandlers(ctx, "standard");
  ctx.ctl.perform(self, "ATTACK_TARGET");
  ctx.ctl.requestHelpFromGroup(self);
}

/**
 * The pirate behaviours by Oolite name (the reachability guard of plan
 * 23-25 reads the keys; plan 23.1-15 registers them in the pirate trees),
 * frozen.
 */
export const PIRATE_BEHAVIOURS = Object.freeze({
  behaviourCollectSalvage,
  behaviourFollowGroupLeader,
  behaviourJoinTargetGroup,
  behaviourLandOnPlanet,
  behaviourRobTarget,
} satisfies Record<string, Behaviour>);
