// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The configurations of the priority AI that the trader and escort trees
 * reach (AI-02, AI-03; Phase 23 plan 23-16): `oolite-priorityai.js` (pin
 * 7437f22) ported configuration by configuration, each under its Oolite name
 * in `CONFIGURATIONS`, with `setWitchspaceRouteTo` (`:1242-1280`).
 *
 * A configuration sets a target, a destination or a parameter; it draws only
 * through `ctx.random()` at the JS site's position. Write-through (plan
 * 23-08, round-2 R2-M7): no decoded state or slot value is held across a
 * `ctx.ctl` call, because a target clear can run the ship's own handler
 * inline during the call; every value read after a call is read again.
 */

import type { AiContext } from "../types.js";
import { communicate } from "./comms.js";
import { cruiseSpeed } from "./helpers.js";
import { getParameter, setParameter } from "./engine.js";

/** A configuration as the tree walk calls it. */
export type Configuration = (ctx: AiContext) => void;

/** The `ws` slot's entries (`state.ts`): entry tick, destination system, wormhole. */
const WS_DESTINATION = 1;

/** The witchpoint's range (`:4688`). */
const WITCHPOINT_RANGE = 10000;

/** `this.ship.fuel` in light years: the view reports tenths (`Entity.fuel`). */
function fuelLy(ctx: AiContext): number {
  return ctx.view.fuel(ctx.self) / 10;
}

/**
 * `getParameter("oolite_witchspaceDestination")`: the system id, -1 for
 * none. The `ws` slot stores Oolite's null and an explicit -1 alike as -1
 * (plan 23-14).
 */
function witchspaceDestination(ctx: AiContext): number {
  return getParameter(ctx, "ws")?.[WS_DESTINATION] ?? -1;
}

/**
 * `setParameter("oolite_witchspaceDestination", dest)`: `dest` is a system
 * id, or -1 for Oolite's null and -1; the other `ws` entries are kept.
 */
function setWitchspaceDestination(ctx: AiContext, dest: number): void {
  const ws = getParameter(ctx, "ws") ?? [-1, -1, 0];
  setParameter(ctx, "ws", [ws[0] ?? -1, dest, ws[2] ?? 0]);
}

/**
 * The comms param a system name stands for: the sim holds no names, so the
 * param holds a reference the app resolves (as `commsEntityRef` does for
 * entities, plan 23-15). No compiled template uses
 * `oolite_selectedWitchspaceDestination` at the pin, so nothing is sent.
 */
function systemCommsRef(id: number): string {
  return `system:${String(id)}`;
}

/** `communicate("oolite_selectedWitchspaceDestination", ..., 4)` (`:1258`, `:1272`, `:4338`). */
function announceDestination(ctx: AiContext, id: number): void {
  communicate(
    ctx,
    "oolite_selectedWitchspaceDestination",
    { oolite_witchspaceDestination: systemCommsRef(id) },
    4,
  );
}

/**
 * `system.info.distanceToSystem(System.infoForSystem(galaxyNumber, id))`;
 * undefined for a system the view does not know (it answers -1), which Oolite
 * never meets: its galaxy holds every system id.
 */
function knownDistance(ctx: AiContext, id: number): number | undefined {
  const d = ctx.view.distanceToSystem(id);
  return d >= 0 ? d : undefined;
}

/**
 * `setWitchspaceRouteTo(dest)` (`:1242-1280`):
 *
 * - no destination (null or negative): `configurationSelectWitchspaceDestination`;
 * - the current system: the destination is -1;
 * - a system nearer than the fuel (strictly): that system, announced;
 * - else the next system of the route (`routeToSystem`, by jumps) when it is
 *   nearer than the fuel, announced; no route: -1; a next system out of
 *   reach: null (both stored as -1).
 */
export function setWitchspaceRouteTo(
  ctx: AiContext,
  dest: number | null,
): void {
  if (dest === null || dest < 0) {
    configurationSelectWitchspaceDestination(ctx);
    return;
  }
  if (dest === ctx.view.systemInfo()?.systemId) {
    setWitchspaceDestination(ctx, -1);
    return;
  }
  const fuel = fuelLy(ctx);
  const direct = knownDistance(ctx, dest);
  if (direct !== undefined && direct < fuel) {
    setWitchspaceDestination(ctx, dest);
    announceDestination(ctx, dest);
    return;
  }
  const route = ctx.view.routeTo(dest);
  const next = route[1];
  if (next === undefined) {
    // `if (!route)`: an unreachable system (the view lists no route).
    setWitchspaceDestination(ctx, -1);
    return;
  }
  const step = knownDistance(ctx, next);
  if (step !== undefined && step < fuel) {
    setWitchspaceDestination(ctx, next);
    announceDestination(ctx, next);
    return;
  }
  setWitchspaceDestination(ctx, -1);
}

/**
 * `configurationSelectWitchspaceDestination` (`:4320-4345`):
 *
 * - no hyperspace motor: no destination;
 * - a preselected destination other than the current system within the fuel
 *   (inclusive) is kept. Oolite reads an unset destination (null) through
 *   `System.infoForSystem`, whose `JS_ValueToInt32` makes it system 0
 *   (`OOJSSystem.m:1155-1180`), and `null != system.ID` always holds; so an
 *   unset destination counts as preselected when system 0 is within the
 *   fuel, as it does in Oolite;
 * - else one draw (`:4336`) picks `possible[floor(u * n)]` of
 *   `systemsInRange(fuel)` in the view's order (Phase 22's
 *   `Neighbourhood.inRange`, ascending id), announced; none in range: no
 *   destination.
 */
export function configurationSelectWitchspaceDestination(ctx: AiContext): void {
  if (!ctx.view.hyperspaceMotor(ctx.self)) {
    setWitchspaceDestination(ctx, -1);
    return;
  }
  const fuel = fuelLy(ctx);
  const preselected = witchspaceDestination(ctx);
  const unset = preselected === -1;
  const elsewhere = unset || preselected !== ctx.view.systemInfo()?.systemId;
  const d = knownDistance(ctx, unset ? 0 : preselected);
  if (elsewhere && d !== undefined && d <= fuel) {
    // we've already got a destination
    return;
  }
  const possible = ctx.view.systemsInRange(fuel);
  if (possible.length > 0) {
    const selected = possible[Math.floor(ctx.random() * possible.length)] ?? -1;
    setWitchspaceDestination(ctx, selected);
    announceDestination(ctx, selected);
  } else {
    setWitchspaceDestination(ctx, -1);
  }
}

/**
 * `configurationSelectWitchspaceDestinationOutbound` (`:4357-4364`): a ship
 * whose home and destination systems are the same picks any destination;
 * otherwise it routes to its destination system.
 */
export function configurationSelectWitchspaceDestinationOutbound(
  ctx: AiContext,
): void {
  const route = ctx.view.systems(ctx.self);
  if (route.home === route.destination) {
    configurationSelectWitchspaceDestination(ctx);
    return;
  }
  setWitchspaceRouteTo(ctx, route.destination);
}

/**
 * `configurationSetDestinationToWitchpoint` (`:4685-4690`): the witchpoint at
 * the origin, 10 km, at cruise speed.
 */
export function configurationSetDestinationToWitchpoint(ctx: AiContext): void {
  ctx.ctl.setDestination(ctx.self, { x: 0, y: 0, z: 0 });
  ctx.ctl.setDesiredRange(ctx.self, WITCHPOINT_RANGE);
  ctx.ctl.setDesiredSpeed(ctx.self, cruiseSpeed(ctx));
}

/**
 * The configurations by Oolite name (the reachability guard of plan 23-25
 * reads the keys), frozen.
 */
export const CONFIGURATIONS = Object.freeze({
  configurationSelectWitchspaceDestination,
  configurationSelectWitchspaceDestinationOutbound,
  configurationSetDestinationToWitchpoint,
} satisfies Record<string, Configuration>);
