// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's conditions of the priority AI (AI-06; Phase 35 plan 35-09):
 * the three conditions `oolite-missileAI.js` uses, `oolite-priorityai.js` (pin
 * 7437f22) ported condition by condition, each under its Oolite name in
 * `MISSILE_CONDITIONS` and with its source lines in its doc. Nothing here
 * draws or writes; every fact is read through `ctx.view` at the call.
 */

import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import type { PriorityCondition } from "./engine.js";
import { targetOf } from "./helpers.js";
import { launchAdjust } from "./state.js";

/** The metres a missile without warhead facts flies (`:2689`). */
const DEFAULT_RANGE = 30_000;

/** `conditionHasTarget` (`:2627-2630`): the missile has a valid target. */
export function conditionHasTarget(ctx: AiContext): boolean {
  return targetOf(ctx, ctx.self) !== NO_ENTITY;
}

/**
 * `conditionMissileNeedsLaunchEvasion` (`:2681-2684`): the launch found the
 * target in the missile's aft arc (`launchAdjust`), and the missile has not
 * turned away yet.
 */
export function conditionMissileNeedsLaunchEvasion(ctx: AiContext): boolean {
  return launchAdjust(ctx.ai);
}

/**
 * `conditionMissileOutOfFuel` (`:2687-2695`): the missile has flown farther
 * than its range; at exactly its range it has not.
 */
export function conditionMissileOutOfFuel(ctx: AiContext): boolean {
  const range = ctx.view.warhead(ctx.self)?.range ?? DEFAULT_RANGE;
  return range < ctx.view.distanceTravelled(ctx.self);
}

/** The missile's conditions by Oolite name (the reachability guard reads the keys), frozen. */
export const MISSILE_CONDITIONS = Object.freeze({
  conditionHasTarget,
  conditionMissileNeedsLaunchEvasion,
  conditionMissileOutOfFuel,
} satisfies Record<string, PriorityCondition>);
