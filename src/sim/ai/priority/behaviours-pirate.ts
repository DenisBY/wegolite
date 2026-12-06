// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate behaviours of the priority AI (AI-04; Phase 23.1 plan
 * 23.1-14): the behaviours the four pirate trees reach that the trader and
 * escort port (`./behaviours.ts`) does not cover, `oolite-priorityai.js`
 * (pin 7437f22) ported behaviour by behaviour, each under its Oolite name in
 * `PIRATE_BEHAVIOURS` and with its source lines in its doc.
 *
 * - **Reads.** Every fact is read through `ctx.view` at the call (D-16,
 *   D-22); the group model is the helpers' (`./helpers.ts`).
 * - **Writes.** The ship is driven through `ShipControl`; its parameters go
 *   to the existing slots (D-24, no new key). The one new cross-ship write
 *   is the group join (`ShipControl.joinGroup`, the D-22 amendment of this
 *   plan).
 * - **Write-through** (plan 23-08, round-2 R2-M7): no decoded state, slot
 *   value or view read is held across a `ctx.ctl` call.
 */

import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import type { Behaviour } from "./behaviours.js";
import { groupOf, targetOf } from "./helpers.js";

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
 * The pirate behaviours by Oolite name (the reachability guard of plan
 * 23-25 reads the keys; plan 23.1-15 registers them in the pirate trees),
 * frozen.
 */
export const PIRATE_BEHAVIOURS = Object.freeze({
  behaviourJoinTargetGroup,
} satisfies Record<string, Behaviour>);
