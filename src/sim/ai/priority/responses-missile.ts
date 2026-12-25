// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's responses of the priority AI (AI-06; Phase 35 plan 35-09): the
 * `responseComponent_missile_*` functions of `oolite-priorityai.js` (pin
 * 7437f22), by response id in `MISSILE_RESPONSES`, which `./responses.ts`
 * spreads into the response table. The handler set `missile` alone names them
 * (`./handlers.ts`).
 *
 * Not here: the answer to a target that cloaks (`:5718-5724`), because nothing
 * cloaks here.
 */

import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { noteCommsHeard } from "./comms.js";
import { reconsiderNow } from "./engine.js";
import type {
  PriorityResponse,
  ResponseArgument,
  ResponseId,
} from "./handlers.js";

/** `responseComponent_missile_commsMessageReceived` (`:5663-5666`). */
function missileCommsMessageReceived(ctx: AiContext): void {
  noteCommsHeard(ctx);
}

/**
 * `responseComponent_missile_shipHitByECM` (`:5669-5715`) with the source of
 * the pulse: a standard missile ends without a blast, a hardened one as it
 * draws (`WarheadView.ecmAnswer`). A missile without facts is no hardened one
 * and ends (`:5714`). Then a new look in every case, as after the response
 * function of the hardened missile (`:5674-5679`); a missile that ends no
 * longer needs it.
 */
function missileShipHitByEcm(
  ctx: AiContext,
  [source]: readonly ResponseArgument[],
): void {
  const from = typeof source === "number" ? source : NO_ENTITY;
  const answer = ctx.view.warhead(ctx.self)?.ecmAnswer(from) ?? "destroy";
  if (answer === "detonate") ctx.ctl.detonate(ctx.self);
  else if (answer === "destroy") ctx.ctl.selfDestruct(ctx.self);
  reconsiderNow(ctx);
}

/**
 * `responseComponent_missile_shipTargetLost` (`:5727-5730`): only a new look.
 * What ends the missile is its tree, or the range event of a homing missile,
 * which comes first (`behaviourInterceptTarget`, `../../npc/behaviours/intercept.ts`).
 */
function missileShipTargetLost(ctx: AiContext): void {
  reconsiderNow(ctx);
}

/**
 * `responseComponent_missile_shipAchievedDesiredRange` (`:5733-5770`): the
 * detonation. The step reads the warhead's facts when it carries it out. No
 * stock file names a script function of its own (`oolite_missile_detonation`,
 * `:5735-5750`).
 */
function missileShipAchievedDesiredRange(ctx: AiContext): void {
  ctx.ctl.detonate(ctx.self);
}

/** The missile's responses by response id, frozen. */
export const MISSILE_RESPONSES = Object.freeze({
  missile_commsMessageReceived: missileCommsMessageReceived,
  missile_shipHitByECM: missileShipHitByEcm,
  missile_shipTargetLost: missileShipTargetLost,
  missile_shipAchievedDesiredRange: missileShipAchievedDesiredRange,
} satisfies Partial<Record<ResponseId, PriorityResponse>>);
