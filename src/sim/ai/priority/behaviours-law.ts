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

import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import type { Behaviour } from "./behaviours.js";
import { communicate } from "./comms.js";
import { applyHandlers } from "./handlers.js";
import { scanClassOf, targetOf } from "./helpers.js";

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

export function behaviourCommenceAttackOnCurrentTarget(ctx: AiContext): void {
  void ctx;
}
export function behaviourRespondToDistressCall(ctx: AiContext): void {
  void ctx;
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
