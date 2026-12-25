// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's behaviours of the priority AI (AI-06; Phase 35 plan 35-09),
 * `oolite-priorityai.js` (pin 7437f22), each under its Oolite name in
 * `MISSILE_BEHAVIOURS` and with its source lines in its doc. The homing itself
 * is the steering's (`../../npc/missile-track.ts`), and what an end does is
 * `../../world/missile-ends.ts`'s. Nothing here draws.
 *
 * The evasion after a launch is `behaviourApproachDestination`
 * (`./behaviours.ts`), which any ship flies, so for its two seconds a missile
 * has a handler set with the standard responses. A hit still tells it nothing,
 * in the evasion or later: `hasAi` in `src/sim/combat/step.ts` answers yes for a
 * ship only, so no `shipAttacked` is posted to a missile. For the evasion this
 * is a divergence from Oolite (FIDELITY.md, E-466); while the missile homes,
 * Oolite's own handler set has no answer to a hit either.
 */

import type { AiContext } from "../types.js";
import type { Behaviour } from "./behaviours.js";
import { conditionHasTarget } from "./conditions-missile.js";
import { applyHandlers } from "./handlers.js";
import type { HandlerSetId } from "./handlers.js";

/** The gap to the target, in metres, at which a missile without warhead facts detonates (`:3744`). */
const DEFAULT_PROXIMITY = 25;

/**
 * `behaviourMissileInterceptTarget` (`:3733-3755`): the missile's own handler
 * set, with nothing of the standard one, and the flight at the target. Within
 * the desired range, hull to hull, the engine posts `shipAchievedDesiredRange`,
 * on which the missile detonates.
 */
export function behaviourMissileInterceptTarget(ctx: AiContext): void {
  const self = ctx.self;
  applyHandlers(ctx, "missile" satisfies HandlerSetId);
  ctx.ctl.setDesiredRange(
    self,
    ctx.view.warhead(self)?.proximity ?? DEFAULT_PROXIMITY,
  );
  if (conditionHasTarget(ctx)) ctx.ctl.perform(self, "INTERCEPT_TARGET");
  else ctx.ctl.perform(self, "IDLE");
}

/** `behaviourMissileSelfDestruct` (`:3787-3789`): the end without a blast. */
export function behaviourMissileSelfDestruct(ctx: AiContext): void {
  ctx.ctl.selfDestruct(ctx.self);
}

/** The missile's behaviours by Oolite name (the reachability guard reads the keys), frozen. */
export const MISSILE_BEHAVIOURS = Object.freeze({
  behaviourMissileInterceptTarget,
  behaviourMissileSelfDestruct,
} satisfies Record<string, Behaviour>);
