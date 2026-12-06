// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate configurations of the priority AI (AI-04; Phase 23.1 plan
 * 23.1-11): the configurations the four pirate trees reach that the trader
 * and escort configurations (`./configurations.ts`) do not cover,
 * `oolite-priorityai.js` (pin 7437f22) ported configuration by configuration,
 * each under its Oolite name in `PIRATE_CONFIGURATIONS` and with its source
 * lines in its doc.
 *
 * - **Reads.** Every fact is read through `ctx.view` at the call (D-16, D-22).
 * - **Draws.** Through `ctx.random()` at the JS site's position only.
 * - **Writes.** Parameters go to the existing slots (D-24, no new key); the
 *   one cross-ship write, a group member's `oolite_cargoDropped` reset to 0
 *   (`:4813`), goes through the closed `ctx.ctl.writeShared` (the D-22
 *   amendment). No decoded state is held across a `ctx.ctl` call (R2-M7).
 */

import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import type { Configuration } from "./configurations.js";
import { groupOf, groupShips, isPackedTruthy } from "./helpers.js";
import { cargoDemand, setCargoDemand } from "./state.js";

// ---------------------------------------------------------------------------
// The cargo demand (`:4794-4816`)

/**
 * `configurationForgetCargoDemand` (`:4794-4816`). A ship that demanded cargo
 * (`oolite_intership.cargodemanded` truthy) forgets the demand and whether it
 * was met (both deleted, the packed -1), then every ship of its group with a
 * priority AI (`ship.AIScript.oolite_priorityai`, set by the constructor,
 * `:53`: the view's `sharedParam` answers a started priority component only)
 * has its `oolite_cargoDropped` set to 0, in the group's order
 * (`group.ships`, Oolite's `OOShipGroup` array, plan 23.1-23): the actor on
 * its own state, every other member through `writeShared`. Oolite's
 * commented-out deletion of the leader's demand (`:4796-4799`) is not ported,
 * as it is not run.
 */
export function configurationForgetCargoDemand(ctx: AiContext): void {
  if (!isPackedTruthy(cargoDemand(ctx.ai, "cargodemanded"))) return;
  setCargoDemand(ctx.ai, "cargodemanded", -1);
  setCargoDemand(ctx.ai, "cargodemandmet", -1);
  // and make the group lose the cargo count from the last demand
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) return;
  for (const ship of groupShips(ctx, group)) {
    if (ship === ctx.self) {
      setCargoDemand(ctx.ai, "cargoDropped", 0);
    } else if (ctx.view.sharedParam(ship, "cd") !== undefined) {
      ctx.ctl.writeShared(ctx.self, ship, "cd", "cargoDropped", 0);
    }
  }
}

/**
 * The pirate configurations by Oolite name (the reachability guard of plan
 * 23-25 reads the keys; plan 23.1-15 registers them in the pirate trees),
 * frozen.
 */
export const PIRATE_CONFIGURATIONS = Object.freeze({
  configurationForgetCargoDemand,
} satisfies Record<string, Configuration>);
