// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law behaviours of the priority AI (AI-04, AI-05; Phase 25 plan 25-07):
 * the behaviours the police, hunter and defence-ship scripts reach that the
 * trader, escort and pirate ports do not cover, `oolite-priorityai.js` (pin
 * 7437f22) ported behaviour by behaviour in source order, each under its
 * Oolite name in `LAW_BEHAVIOURS` and with its source lines in its doc.
 *
 * The ship is driven through `ShipControl`; nothing here draws. No decoded
 * state, slot value or view read is held across a `ctx.ctl` call (plan 23-08,
 * round-2 R2-M7).
 */

import type { EntityId } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { behaviourDestroyCurrentTarget, isShipEntity } from "./behaviours.js";
import type { Behaviour } from "./behaviours.js";
import { communicate } from "./comms.js";
import { distance, getParameter, reconsiderNow } from "./engine.js";
import { applyHandlers } from "./handlers.js";
import { SCANNER_RANGE, bountyOf, scanClassOf, targetOf } from "./helpers.js";

/**
 * `behaviourCommenceAttackOnCurrentTarget` (`:2892-2896`): the opening words
 * (`oolite_beginningFight`, priority 3), then the attack of
 * `behaviourDestroyCurrentTarget`.
 */
export function behaviourCommenceAttackOnCurrentTarget(ctx: AiContext): void {
  communicate(ctx, "oolite_beginningFight", targetOf(ctx, ctx.self), 3);
  behaviourDestroyCurrentTarget(ctx);
}

/**
 * `behaviourFineCurrentTarget` (`:3146-3162`): the standard set; a police ship
 * with a target says so (`oolite_markForFines`, priority 1, which no window
 * holds back) and marks it (`ShipControl.markTargetForFines`, plan 25-03); then
 * idle.
 */
export function behaviourFineCurrentTarget(ctx: AiContext): void {
  applyHandlers(ctx, "standard");
  const target = targetOf(ctx, ctx.self);
  if (scanClassOf(ctx, ctx.self) === "CLASS_POLICE" && target !== NO_ENTITY) {
    communicate(ctx, "oolite_markForFines", target, 1);
    ctx.ctl.markTargetForFines(ctx.self);
  }
  ctx.ctl.perform(ctx.self, "IDLE");
}

/**
 * `behaviourRespondToDistressCall` (`:3559-3592`): between the two ships of
 * the remembered call, the one with the higher bounty is the aggressor. On the
 * scanner it is attacked; else the ship flies to the sender at seven times its
 * top speed, with its injectors when it has them. The standard set is applied
 * last, and even for a call without its ships.
 */
export function behaviourRespondToDistressCall(ctx: AiContext): void {
  const self = ctx.self;
  let [sender = NO_ENTITY, aggressor = NO_ENTITY] =
    getParameter(ctx, "dist") ?? [];
  if (isShipEntity(ctx, aggressor) && isShipEntity(ctx, sender)) {
    if (bountyOf(ctx, sender) > bountyOf(ctx, aggressor)) {
      [sender, aggressor] = [aggressor, sender];
    }
    if (distance(ctx, aggressor) < SCANNER_RANGE) {
      ctx.ctl.setTarget(self, aggressor);
      ctx.ctl.perform(self, "ATTACK_TARGET");
      reconsiderNow(ctx);
      communicate(ctx, "oolite_distressResponseAggressor", aggressor, 2);
    } else {
      flyTo(ctx, sender);
      communicate(ctx, "oolite_distressResponseSender", sender, 2);
    }
  }
  applyHandlers(ctx, "standard");
}

/** Fly to within 1000 m of `sender`'s hull at seven times the top speed (`:3582-3585`). */
function flyTo(ctx: AiContext, sender: EntityId): void {
  const self = ctx.self;
  const to = ctx.view.body(sender);
  const own = ctx.view.ship(self);
  if (to === undefined || own === undefined) return;
  ctx.ctl.setDestination(self, to.position);
  ctx.ctl.setDesiredRange(self, 1000 + to.radius + own.radius);
  ctx.ctl.setDesiredSpeed(self, 7 * own.maxSpeed);
  ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
}

/**
 * The law behaviours by Oolite name (the reachability guard reads the keys;
 * plan 25-10 uses them in the law trees), frozen.
 */
export const LAW_BEHAVIOURS = Object.freeze({
  behaviourCommenceAttackOnCurrentTarget,
  behaviourFineCurrentTarget,
  behaviourRespondToDistressCall,
} satisfies Record<string, Behaviour>);
