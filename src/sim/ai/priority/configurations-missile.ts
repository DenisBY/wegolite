// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's configuration of the priority AI (AI-06; Phase 35 plan 35-09),
 * `oolite-priorityai.js` (pin 7437f22), under its Oolite name in
 * `MISSILE_CONFIGURATIONS`. Nothing here draws.
 */

import { add, rotate, vec } from "../../math.js";
import type { AiContext } from "../types.js";
import type { Configuration } from "./configurations.js";
import { setLaunchAdjust } from "./state.js";

/** Wegolite's local up axis (+Y), Oolite's `vectorUp`. */
const LOCAL_UP = vec(0, 1, 0);

/** The range the evasion keeps from its point, far beyond what it flies (`:4378`). */
const EVASION_RANGE = 100_000;

/**
 * `configurationMissileAdjustLaunch` (`:4370-4380`): the evasion of a missile
 * whose target stood behind it at the launch. It clears the launch adjust and
 * flies away from the point one metre above the missile, so the nose tilts
 * down, away from the launcher above it.
 */
export function configurationMissileAdjustLaunch(ctx: AiContext): void {
  const self = ctx.self;
  setLaunchAdjust(ctx.ai, false);
  const missile = ctx.view.ship(self);
  if (missile === undefined) return;
  ctx.ctl.setDestination(
    self,
    add(missile.position, rotate(missile.orientation, LOCAL_UP)),
  );
  ctx.ctl.setDesiredRange(self, EVASION_RANGE);
  ctx.ctl.setDesiredSpeed(self, missile.maxSpeed);
}

/** The missile's configurations by Oolite name (the reachability guard reads the keys), frozen. */
export const MISSILE_CONFIGURATIONS = Object.freeze({
  configurationMissileAdjustLaunch,
} satisfies Record<string, Configuration>);
