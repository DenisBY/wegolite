// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The `?test=1`-only flight-start seam (Phase 26.1, D-14, option A).
 *
 * A browser spec or a Node twin that starts in flight used to Continue a save
 * written in flight. The save format loses that concept (D-01, D-02), so the scene
 * is now built from a docked save plus a flight descriptor (a pose and a
 * speed): the docked Continue restores the profile, the market, the standing
 * and the epoch, and `applyFlightStart` then writes the pose (position and
 * normalized orientation), the speed, zero pitch and roll rates, a disengaged
 * torus, mode `inFlight`, an armed dock latch, a zero station angle, launch
 * time and impulse, and the automatic compass, and resumes the world from the
 * market seed without an epoch bump. Those are the fields the in-flight
 * restore of format 6 wrote; format 7 removed it (plan 26.1-11), and the parity
 * test (`tests/app/session/flight-start-parity.test.ts`) holds the seam to the
 * records it froze.
 *
 * Rules:
 *
 * - The descriptor reaches a session only through `parseTestFlags`, which
 *   exposes it only under the hook (exactly `test=1`); the shipped bundle
 *   compiles the call out (26.1-03).
 * - Nothing under `src/persistence/` imports this module, and under `src/`
 *   only `start-session.ts` does (`tests/guards/flight-start-seam.test.ts`):
 *   the save format must never regain an in-flight state through it.
 * - The seam never taints the session and never writes the save: it is a
 *   start state, like a fixture written through `writeRaw`, not a live
 *   mutation of a running game.
 * - A malformed descriptor or a start that is not docked fails loudly with one
 *   distinctive message (`FLIGHT_START_INVALID`), never a silent docked start.
 *
 * The rates and the torus are constants: the removed restore copied them from
 * the save, and every in-flight fixture held zero rates and no torus, so the
 * descriptor carries none. The module stays free of the DOM, Three.js and
 * persistence: it imports only `src/sim/`, content types and the world
 * lifecycle.
 */

import type { Commodity } from "../../content/types.js";
import type { PlayerCombatState } from "../../sim/combat/state.js";
import { loadCargoPods } from "../../sim/economy/cargo.js";
import type { FlightState } from "../../sim/flight/state.js";
import { normalize, quat, vec } from "../../sim/math.js";
import type { PlayerProfile } from "../../sim/player/profile.js";
import { MIN_QUAT_NORM_SQ } from "../../sim/world/limits.js";
import type { WorldLifecycle } from "./world-lifecycle.js";

/**
 * The leading text of every seam failure: the marker the production-bundle
 * scan of 26.1-03 looks for, so it stays one string literal in this file.
 */
export const FLIGHT_START_INVALID =
  "Wegolite: the flight-start descriptor is invalid";

/**
 * The largest position component, in metres: the bound format 6 put on an
 * in-flight pose (its `MAX_SAVE_POSITION_MAGNITUDE`, removed in format 7).
 */
const MAX_POSITION_COMPONENT_M = 1e9;

/** The largest speed: format 6's `MAX_SAVE_SPEED`, removed in format 7. */
const MAX_SPEED = 1_000_000;

/** The number of comma-separated numbers in a descriptor. */
const DESCRIPTOR_PARTS = 8;

/** Where and how fast a seam start begins. The orientation is `[w, x, y, z]`. */
export interface FlightStartDescriptor {
  readonly position: readonly [number, number, number];
  readonly orientation: readonly [number, number, number, number];
  readonly speed: number;
}

function invalid(reason: string): Error {
  return new Error(`${FLIGHT_START_INVALID}: ${reason}`);
}

/**
 * Parse the URL form of a descriptor: exactly eight comma-separated finite
 * numbers, `x,y,z,w,qx,qy,qz,speed`. Every position component lies within
 * 1e9 m, the quaternion's squared length is at least `MIN_QUAT_NORM_SQ`, and
 * the speed lies in 0..1,000,000. Anything else throws `FLIGHT_START_INVALID`
 * with the reason.
 */
export function parseFlightStart(raw: string): FlightStartDescriptor {
  const parts = raw.split(",");
  if (parts.length !== DESCRIPTOR_PARTS) {
    throw invalid(
      `expected ${String(DESCRIPTOR_PARTS)} comma-separated numbers, got ${String(parts.length)}`,
    );
  }
  const numberAt = (index: number): number => {
    const part = parts[index];
    if (part === undefined || part === "" || part.trim() !== part) {
      throw invalid(`part ${String(index + 1)} is not a number`);
    }
    const value = Number(part);
    if (!Number.isFinite(value)) {
      throw invalid(`part ${String(index + 1)} is not a finite number`);
    }
    return value;
  };
  const position: [number, number, number] = [
    numberAt(0),
    numberAt(1),
    numberAt(2),
  ];
  const orientation: [number, number, number, number] = [
    numberAt(3),
    numberAt(4),
    numberAt(5),
    numberAt(6),
  ];
  const speed = numberAt(7);
  if (position.some((value) => Math.abs(value) > MAX_POSITION_COMPONENT_M)) {
    throw invalid("a position component lies beyond 1e9 m");
  }
  const lengthSquared = orientation.reduce((sum, value) => sum + value ** 2, 0);
  if (lengthSquared < MIN_QUAT_NORM_SQ) {
    throw invalid("the orientation has near-zero length");
  }
  if (speed < 0 || speed > MAX_SPEED) {
    throw invalid("the speed lies outside 0..1000000");
  }
  return { position, orientation, speed };
}

/** The URL form of `descriptor`: the inverse of `parseFlightStart`. */
export function formatFlightStart(descriptor: FlightStartDescriptor): string {
  return [...descriptor.position, ...descriptor.orientation, descriptor.speed]
    .map((value) => String(value))
    .join(",");
}

/**
 * Turn the docked `state` into the in-flight start `descriptor` names, in
 * place, then resume the world from `marketSeed` without an epoch bump.
 *
 * The writes are exactly those of the removed in-flight branch of
 * `restoreFromSave`: the position, the normalized orientation, the speed, zero
 * pitch and roll rates, a disengaged torus with factor 1, mode `inFlight`,
 * `dockArmed` true (the pose lies outside the corridor, so the tunnel-end clamp
 * must not move it on its first step), `stationAngle` 0, `launchElapsed` 0, a
 * zero impulse and the auto compass. The state is mutated in place so every
 * holder of it stays on the same object, as the old restore did; the
 * populator reads no player state, so the resume comes after the writes, in
 * the old order. A state that is not docked throws `FLIGHT_START_INVALID`
 * before anything changes.
 *
 * The world is born on the state's tick (Phase 26.1, D-09): the session tick
 * at the Continue, which is 0 at a cold start, the tick the old in-flight
 * restore built its world on, so the parity of the two still holds.
 */
export function applyFlightStart(
  state: FlightState,
  lifecycle: WorldLifecycle | undefined,
  marketSeed: number,
  descriptor: FlightStartDescriptor,
): void {
  if (state.mode !== "docked") {
    throw invalid(`the session is ${state.mode}, not docked`);
  }
  const [x, y, z] = descriptor.position;
  const [w, qx, qy, qz] = descriptor.orientation;
  state.position = vec(x, y, z);
  state.orientation = normalize(quat(w, qx, qy, qz));
  state.speed = descriptor.speed;
  state.pitchRate = 0;
  state.rollRate = 0;
  state.torus = {
    engaged: false,
    factor: 1,
    massLocked: false,
    lastFactor: 1,
  };
  state.mode = "inFlight";
  state.dockArmed = true;
  state.stationAngle = 0;
  state.launchElapsed = 0;
  state.impulse = vec(0, 0, 0);
  state.compassMode = "auto";
  lifecycle?.resume(marketSeed, state.tick);
}

/**
 * Load the docked profile's cargo into pods, as a launch does (Oolite's
 * `loadCargoPods`, `PlayerEntity.m:410-418`; the router's `loadHold`). A seam
 * start stands for a launch that already happened, so its hold must be the one
 * that launch would have given: the pods are appended to `combat.hold` and the
 * returned profile keeps only the safe in its manifest. The caller installs
 * the returned profile. With no pods, no combat state or no commodity list
 * nothing moves and the profile comes back unchanged, so no cargo is lost.
 */
export function loadFlightStartHold(
  profile: PlayerProfile,
  combat: PlayerCombatState | undefined,
  commodities: readonly Commodity[] | undefined,
): PlayerProfile {
  if (combat === undefined || commodities === undefined) return profile;
  const loaded = loadCargoPods(profile.cargo, commodities);
  if (loaded.pods.length === 0) return profile;
  combat.hold = [...combat.hold, ...loaded.pods];
  return { ...profile, cargo: loaded.manifest };
}
