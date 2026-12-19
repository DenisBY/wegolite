// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's escape pod (Phase 31, DEATH-02, DEATH-09).
 *
 * Oolite's `launchEscapeCapsule` (`PlayerEntity.m:5806-5926`) turns the ship
 * into its escape capsule: the status becomes `STATUS_ESCAPE_SEQUENCE`, the
 * capsule leaves the hull below and behind it, coasts for
 * `ESCAPE_SEQUENCE_TIME` (10.0 s) and is then docked at the main station
 * (`PlayerEntity.m:2678-2736`). The pod is not a death (D-11): nothing here
 * reaches `killPlayer` or posts `playerDestroyed`.
 *
 * Tick counting, used by every plan of the phase. E is the eject tick: the
 * `stepSim` tick that runs the command, `player.tick` at its start. The eject
 * sets the four shot timers to 0 and the same tick's `coolWeapons` raises them
 * to 1, so at the start of tick E+k the forward shot timer is k. The ride
 * timer is that timer, Oolite's `forward_shot_time`, with no field of its own
 * (D-13). Compared at the start of a tick with `>=`: the abandoned ship's
 * moment comes on tick E+1200 and the rescue on tick E+1380. Oolite's eject
 * frame already runs `doBookkeeping:` and adds one frame to the timer before
 * its strict `shot_time > 10.0` test (`PlayerEntity.m:2488-2491`, `:2678`), so
 * its end comes on frame E+1200 too.
 *
 * The rescue waits for the abandoned ship's explosion to fade (D-01, a
 * recorded divergence: Oolite docks in the frame of the explosion and hides
 * the scene behind the docking tunnel).
 */

import { FACINGS } from "../combat/mounts.js";
import type { PlayerCombatState } from "../combat/state.js";
import type { SimEvent } from "../events.js";
import type { FlightConfig } from "../flight/config.js";
import { clearHyperspaceAttempt } from "../flight/state.js";
import type { FlightState } from "../flight/state.js";
import type { StepOptions } from "../flight/step.js";
import { add, rotate, scale, sub, vec } from "../math.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import {
  DOPPELGANGER_SPEC_KEY,
  spawnDoppelganger,
} from "../world/doppelganger.js";
import { NO_ENTITY, PLAYER_ID } from "../world/ids.js";
import type { World } from "../world/world.js";

/** Oolite's `ESCAPE_SEQUENCE_TIME`, 10.0 s, at 120 ticks a second. */
export const ESCAPE_SEQUENCE_TICKS = 1200;

/**
 * The explosion's fading tail (D-01): the 1.5 s of
 * `oolite-default-ship-explosion`. The cloud is added at the end of tick
 * E+1200, so the rescue on tick E+1380 docks on the last tick of its fade,
 * with under 1 % of its alpha left. A literal because `src/sim` may not import
 * content; `tests/contract/escape-explosion-tail.test.ts` pins it to the
 * compiled effect.
 */
export const ESCAPE_EXPLOSION_TAIL_TICKS = 180;

/** The forward shot timer, at the start of a tick, that ends the ride. */
export const ESCAPE_RESCUE_TICKS =
  ESCAPE_SEQUENCE_TICKS + ESCAPE_EXPLOSION_TAIL_TICKS;

/** The pod's energy at the eject (`energy = 25`, `PlayerEntity.m:5912`). */
export const ESCAPE_POD_ENERGY = 25;

/** The launch impulse along the ship's up axis, m/s (`PlayerEntity.m:5878`). */
const LAUNCH_UP_SPEED = 15;
/** The launch impulse against the ship's forward axis, m/s (`:5879`). */
const LAUNCH_BACK_SPEED = 90;

/** The shortest rescue: 12 hours, in seconds (`PlayerEntity.m:5830`). */
const RESCUE_BASE_SECONDS = 43200;
/** One step of the rescue delay: an hour and a half, in seconds. */
const RESCUE_STEP_SECONDS = 5400;
/** How many values `ranrot_rand() & 127` has. */
const RESCUE_DRAWS = 128;

const LOCAL_UP = vec(0, 1, 0);
/** Local forward (-Z) in ship space. */
const LOCAL_FORWARD = vec(0, 0, -1);

/**
 * Oolite's rescue delay for one draw in [0, 1): `43200 + 5400 *
 * (ranrot_rand() & 127)` seconds (`PlayerEntity.m:5830`), 12 hours to a little
 * over eight days. A draw outside [0, 1) is held to the nearest end, so the
 * result is always an integer in 43,200..729,000 (T-31-06).
 */
export function rescueDeltaForDraw(draw: number): number {
  const step = Number.isFinite(draw) ? Math.floor(draw * RESCUE_DRAWS) : 0;
  const bounded = Math.min(RESCUE_DRAWS - 1, Math.max(0, step));
  return RESCUE_BASE_SECONDS + RESCUE_STEP_SECONDS * bounded;
}

/**
 * The seconds the rescue adds to the ship clock for an eject on `ejectTick` in
 * the world of `worldSeed` (D-06, D-13): the keyed, stateless stream "rescue"
 * forked from the world seed and the player's id and mixed with the eject
 * tick, as the docking fine's draw is (`dockFineDraw`). No stored stream
 * moves, and nothing is drawn from "eject".
 */
export function rescueClockDelta(worldSeed: number, ejectTick: number): number {
  const state = createRngState(
    mix32(forkSeed(worldSeed, PLAYER_ID, "rescue"), ejectTick >>> 0),
  );
  return rescueDeltaForDraw(rngNext(state));
}

/**
 * The eject command (DEATH-02, DEATH-09, D-09), in Oolite's order
 * (`launchEscapeCapsule`, `PlayerEntity.m:5806-5926`).
 *
 * Nothing happens, and nothing is posted, unless the player is in flight and
 * the step has a combat state, a world and the dock geometry (the hull's
 * bounding box): Oolite polls the key in flight only
 * (`PlayerEntityControls.m:658-663`), so docked, launching, dead and an eject
 * inside the pod are silent. In flight, `options.escapePod` decides: none posts
 * `ejectRefused` with reason `noPod`, a damaged pod `podDamaged`, and a working
 * pod ejects:
 *
 * - the abandoned ship is spawned first, at the ship's own pose, before the
 *   mode switch and the pose offset (`:5833-5843`): its velocity is the ship's
 *   forward axis times its speed, the speed held to `config.maxSpeed`
 *   (`fmin(flightSpeed, maxFlightSpeed)`, `:5833`), and its temperature the
 *   cabin's. It exists only when the step's flight table holds its record
 *   (traffic content loaded, D-02) and the world accepts the spawn; otherwise
 *   the eject goes on without it, as Oolite's `if (doppelganger)`.
 *   `player.doppelgangerId` names it, or stays `NO_ENTITY`;
 * - the mode becomes `"escapePod"`;
 * - the pose moves down by the hull's height and back by half its depth, along
 *   the ship's own up and forward axes (`:5850-5853`);
 * - the speed, the pitch and roll rates and the dock impulse are 0, the torus
 *   drive is off and a hyperspace countdown is cleared with no cancel event
 *   (`:5865-5870`; the status change ends Oolite's countdown status);
 * - the drift is the launch impulse, 15 m/s up and 90 m/s back (`:5877-5880`),
 *   added to the abandoned ship's velocity, which is zero when there is no
 *   abandoned ship (Oolite's nil `doppelganger`);
 * - the hold is emptied, never the manifest's safe (`:5910`, D-08), the legal
 *   status is 0 (`:5893-5894`), the energy is 25 (`:5912`), the four shot
 *   timers are 0 (`:5918-5921`; `lastShotTicks` is not one of them) and the
 *   view is fore (`:5813`).
 *
 * The ident lock and its target stay as they are: `launchEscapeCapsule` clears
 * neither `ident_engaged` nor the primary target, and `enterDock:` clears the
 * ident at the rescue (`PlayerEntity.m:6271`), as the rescue's `dockReset` does
 * here.
 *
 * The pod itself is removed from the profile by the app, at the
 * `escapePodLaunched` event (`withoutEscapePod`).
 */
export function ejectEscapePod(
  player: FlightState,
  combat: PlayerCombatState | undefined,
  world: World | undefined,
  options: StepOptions | undefined,
  config: FlightConfig,
): SimEvent[] {
  const hull = options?.dock?.ship;
  if (
    !(player.mode === "inFlight") ||
    combat === undefined ||
    world === undefined ||
    hull === undefined
  ) {
    return [];
  }
  const status = options?.escapePod ?? "none";
  if (status === "none") return [{ kind: "ejectRefused", reason: "noPod" }];
  if (status === "damaged") {
    return [{ kind: "ejectRefused", reason: "podDamaged" }];
  }

  const up = rotate(player.orientation, LOCAL_UP);
  const forward = rotate(player.orientation, LOCAL_FORWARD);
  // The abandoned ship, before the mode switch and the pose offset, so it
  // stands where the ship stood. Its spawn tick is the tick this tick's world
  // step reads: the flight step, which runs after the eject, adds one first.
  const abandonedVelocity = scale(
    forward,
    Math.min(player.speed, config.maxSpeed),
  );
  const trafficLoaded =
    options?.npcFlight?.some((row) => row.specKey === DOPPELGANGER_SPEC_KEY) ??
    false;
  player.doppelgangerId = trafficLoaded
    ? spawnDoppelganger(
        world,
        player,
        abandonedVelocity,
        combat.cabinTemp,
        player.tick + 1,
      )
    : NO_ENTITY;

  player.mode = "escapePod";
  const height = hull.max.y - hull.min.y;
  const depth = hull.max.z - hull.min.z;
  player.position = sub(
    sub(player.position, scale(up, height)),
    scale(forward, depth / 2),
  );
  player.speed = 0;
  player.pitchRate = 0;
  player.rollRate = 0;
  player.impulse = vec(0, 0, 0);
  player.torus = {
    engaged: false,
    factor: 1,
    massLocked: false,
    lastFactor: 1,
  };
  clearHyperspaceAttempt(player);
  const launch = add(
    scale(up, LAUNCH_UP_SPEED),
    scale(forward, -LAUNCH_BACK_SPEED),
  );
  // `[doppelganger velocity]` is the zero vector for a nil doppelganger.
  player.drift =
    player.doppelgangerId === NO_ENTITY
      ? launch
      : add(abandonedVelocity, launch);

  const holdCargoLost = combat.hold.length > 0;
  combat.hold = [];
  combat.standing.legalStatus = 0;
  combat.energy = ESCAPE_POD_ENERGY;
  for (const facing of FACINGS) combat.shotTicks[facing] = 0;
  combat.view = "fore";

  return [{ kind: "escapePodLaunched", holdCargoLost }];
}
