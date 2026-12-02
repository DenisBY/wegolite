// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The behaviours of the priority AI that the trader and escort trees reach
 * (AI-02, AI-03; Phase 23 plan 23-20): `oolite-priorityai.js` (pin 7437f22)
 * ported behaviour by behaviour, each under its Oolite name in `BEHAVIOURS`.
 *
 * A behaviour selects its handler set (`applyHandlers`, plan 23-11), drives
 * the ship through `ShipControl` (the perform entries, destination, range,
 * speed, the D-01 docking seam, the D-02 jump) and writes its parameters. It
 * draws only through `ctx.random()` at the JS site's position; the engine's
 * own draws (the attack range, the flee choice, the jump destination) stay
 * on the combat stream behind the control.
 *
 * Write-through (plan 23-08, round-2 R2-M7): no decoded state, slot value or
 * view read is held across a `ctx.ctl` call, because an event addressed to
 * the ship itself is delivered inline during the call (D-21: a help request,
 * a witchspace block, an escort acceptance, a target clear) and its handler
 * may write the same state; every value used after a call is read again.
 *
 * No behaviour writes the `fire` param: fire in ordinary play is CBT-19,
 * Phase 23.1 (D-19).
 */

import { NO_ENTITY } from "../../world/ids.js";
import type { DockingInstructions } from "../../world/control.js";
import type { AiContext } from "../types.js";
import { communicate } from "./comms.js";
import { distance, reconsiderNow } from "./engine.js";
import { applyHandlers } from "./handlers.js";
import { dockingClearPos, readEntry, writeEntry } from "./state.js";

/** A behaviour as the tree walk calls it. */
export type Behaviour = (ctx: AiContext) => void;

/** `ship.target = null`: the control's clear (plan 23-35's script-side clear, R2-H3). */
function clearTarget(ctx: AiContext): void {
  ctx.ctl.setTarget(ctx.self, NO_ENTITY);
}

/** The TRY_AGAIN_LATER clearance distance from the station (`:2982`). */
const DOCKING_CLEAR_RANGE = 5000;

/**
 * The station's answer as a plain message string, so the switch below ports
 * every case of Oolite's (`:2967-3011`), including the four the D-01
 * stand-in never gives (`DockingInstructions`, `src/sim/world/control.ts`):
 * a faithful station port behind the same seam can give them.
 */
function dockingMessage(instructions: DockingInstructions): string {
  return instructions.aiMessage;
}

/**
 * `behaviourDockWithStation` (`:2953-3013`). The docking station becomes the
 * target (`:2956`), then the station is asked through the D-01 seam
 * (`ShipControl.requestDockingInstructions`, plan 23-17), which also recalls
 * the answer into the ship (destination, speed, range, the station as
 * target), as Oolite's `requestDockingCoordinates` does.
 *
 * - No answer: IDLE and reconsider, without applying the docking handlers
 *   (Oolite returns before `applyHandlers`, `:2961-2966`).
 * - `TOO_BIG_TO_DOCK`, `DOCKING_REFUSED`: forget the docking station, clear
 *   the target through the control (plan 23-35's script-side clear delivers
 *   the ship's own `shipTargetLost` at the call, round-2 R2-H3) and
 *   reconsider.
 * - `HOLD_POSITION`: say so and face the station.
 * - `TRY_AGAIN_LATER`: within 5 km of the station, fly to the kept clearance
 *   point. Oolite draws a new one with `Vector3D.randomDirection`, an engine
 *   draw that has no seam yet: the stand-in never answers TRY_AGAIN_LATER,
 *   so without a kept point the ship keeps its destination (a station port
 *   that answers it adds the draw).
 * - `APPROACH_COORDINATES`, `APPROACH`, `BACK_OFF`: fly to range. Oolite
 *   first releases the escorts of a cleared mother (`:2997-3005`,
 *   `oolite_dockEscorts` and `dockEscorts`); D-01 has the stand-in replace
 *   escort release on clearance (FIDELITY "NPC docking stand-in (D-01)"),
 *   so neither the announcement nor the release happens here.
 *
 * The docking handler set (`docking`: standard, then docking) is applied
 * last (`:3012`), so an event delivered inline during the request reaches
 * the set the ship held before.
 */
export function behaviourDockWithStation(ctx: AiContext): void {
  const self = ctx.self;
  const station = readEntry(ctx.ai, "dockingStation");
  ctx.ctl.setTarget(self, station);
  const instructions = ctx.ctl.requestDockingInstructions(self, station);
  if (instructions === null) {
    ctx.ctl.perform(self, "IDLE");
    reconsiderNow(ctx);
    return;
  }
  switch (dockingMessage(instructions)) {
    case "TOO_BIG_TO_DOCK":
    case "DOCKING_REFUSED":
      writeEntry(ctx.ai, "dockingStation", NO_ENTITY);
      clearTarget(ctx);
      reconsiderNow(ctx);
      break;
    case "HOLD_POSITION": {
      communicate(ctx, "oolite_dockingWait", {}, 4);
      const at = ctx.view.body(station)?.position;
      if (at !== undefined) ctx.ctl.setDestination(self, at);
      ctx.ctl.perform(self, "FACE_DESTINATION");
      // and will reconsider in a little bit
      break;
    }
    case "TRY_AGAIN_LATER": {
      if (distance(ctx, station) < DOCKING_CLEAR_RANGE) {
        const clear = dockingClearPos(ctx.ai);
        if (clear !== null) ctx.ctl.setDestination(self, clear);
      }
      ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
      break;
    }
    case "APPROACH_COORDINATES":
    case "APPROACH":
    case "BACK_OFF":
      // Escort release on clearance (:2997-3005) is the D-01 stand-in's.
      ctx.ctl.perform(self, "FLY_RANGE_FROM_DESTINATION");
      break;
    default:
      break;
  }
  applyHandlers(ctx, "docking");
}

/**
 * The behaviours by Oolite name (the reachability guard of plan 23-25 reads
 * the keys), frozen.
 */
export const BEHAVIOURS = Object.freeze({
  behaviourDockWithStation,
} satisfies Record<string, Behaviour>);
