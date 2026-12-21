// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's jettison (Phase 24, D-03): Oolite's `dumpCargo`
 * (`PlayerEntity.m:5928-5942`) through `dumpCargoItem:nil`, which takes the pod
 * at index 0 of the hold (`ShipEntity.m:10866-10900`, pin 7437f22). The throw
 * itself is `ejectPod` (`../world/eject.ts`).
 *
 * Dumps are more than 0.5 s apart (`ShipEntity.m:10871`,
 * `CARGO_DUMP_SPACING_TICKS`), so a held request dumps every 61 ticks.
 *
 * `rotatePlayerCargo` chooses which commodity is at index 0.
 *
 * The pod leaves the hold only once it exists in the world: a refusal leaves
 * the hold, the dump latch, the spacing and the hash as they were. With a pod
 * held it is named (`jettisonRefused`) at torus speed and in a full world; an
 * empty hold and the wait for the spacing say nothing, as in Oolite.
 *
 * Without the debris content or the docking geometry there is no pod model or
 * no hull box, and a request does nothing.
 *
 * A front entry with a crew is a scooped escape capsule (D-10, plan 32-11): it
 * leaves as a capsule with the debris content's capsule model
 * (`EjectSource.capsule`, `ejectPod`'s crew branch). Without that model a
 * request does nothing, as without a pod model; refused at the debris gate it
 * names the cap; either way the entry stays in the hold with its crew. The app loads the catalogue only
 * with traffic on (`src/app/session/start-session.ts`); production always has
 * it, and a browser spec that ejects boots with `traffic=1`.
 *
 * `stepSim` calls this in flight only and after the player's combat step, so a
 * shot of the same tick is already paid for. Whether one left is the combat
 * step's own answer (`firedThisTick`): the last-shot clock has moved on by then
 * and can no longer tell.
 */

import { TICKS_PER_SECOND } from "../ai/time.js";
import type { SimEvent } from "../events.js";
import type { FlightConfig } from "../flight/config.js";
import type { ControlIntent } from "../flight/controller.js";
import type { FlightState } from "../flight/state.js";
import type { StepOptions } from "../flight/step.js";
import { PLAYER_AFT_EJECT_POSITION, ejectPod } from "../world/eject.js";
import { PLAYER_ID } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import { stepView } from "../world/view-impl.js";
import type { World } from "../world/world.js";
import { PLAYER_MASS_KG, SHOT_TIMER_SATURATION_TICKS } from "./constants.js";
import type { PlayerCombatState } from "./state.js";

/**
 * The spacing of the dumps, `getTime - cargo_dump_time > 0.5`
 * (`ShipEntity.m:10871`), in ticks: a dump needs more than this many since the
 * last one.
 */
export const CARGO_DUMP_SPACING_TICKS = 0.5 * TICKS_PER_SECOND;

/** `flightSpeed > 4.0 * maxFlightSpeed` locks the hold (`PlayerEntity.m:5930`). */
const HOLD_LOCK_SPEED_FACTOR = 4;

/** Whether the player is too fast for the hold to open. */
export function isHoldLocked(
  player: Pick<FlightState, "speed">,
  config: Pick<FlightConfig, "maxSpeed">,
): boolean {
  return player.speed > HOLD_LOCK_SPEED_FACTOR * config.maxSpeed;
}

/** What one tick of the player's jettison reads besides the combat state. */
export interface PlayerJettisonInputs {
  readonly player: FlightState;
  readonly world: World;
  /** The layout the dump's broadcast scans in. */
  readonly layout: SystemLayout;
  readonly config: FlightConfig;
  readonly intent: ControlIntent;
  readonly options: StepOptions | undefined;
  /** Whether a player's shot left on this tick. */
  readonly firedThisTick: boolean;
}

/**
 * One tick of the universe clock for the player's last dump: Oolite compares
 * the absolute `cargo_dump_time`, so `cargoDumpTicks` advances on every stepped
 * tick, as `advanceLastShotClock` does (`./weapons.ts`), before the tick's own
 * request is tested.
 */
export function advanceCargoDumpClock(state: PlayerCombatState): void {
  state.cargoDumpTicks = Math.min(
    SHOT_TIMER_SATURATION_TICKS,
    state.cargoDumpTicks + 1,
  );
}

/**
 * One tick of the player's jettison: a request with a pod held, below torus
 * speed and with the last dump more than 0.5 s ago throws out the pod at index
 * 0, starts the spacing and sets the dump latch, unless a shot left on the same
 * tick (`cargo_dump_time > last_shot_time` is false for equal times,
 * `PlayerEntity.m:3086`). Returns the refusal, if any; the dump itself is
 * reported by `ejectPod`. The tests run in Oolite's order: the hold
 * (`PlayerEntityControls.m:1467`), the speed, the spacing.
 */
export function stepPlayerJettison(
  combat: PlayerCombatState,
  inputs: PlayerJettisonInputs,
): SimEvent[] {
  const { player, world, layout, config, intent, options } = inputs;
  const pod = combat.hold[0];
  if (intent.jettison !== true || pod === undefined) return [];
  if (isHoldLocked(player, config)) {
    return [{ kind: "jettisonRefused", reason: "torus" }];
  }
  if (combat.cargoDumpTicks <= CARGO_DUMP_SPACING_TICKS) return [];
  const model = options?.combat?.debris?.pod;
  const capsule = options?.combat?.debris?.capsule;
  const box = options?.dock?.ship;
  if (model === undefined || box === undefined) return [];
  if (pod.crew !== undefined && capsule === undefined) return [];
  const ejected = ejectPod(
    world,
    { kind: "player", flight: player },
    pod,
    player.tick,
    {
      position: PLAYER_AFT_EJECT_POSITION,
      box,
      model,
      ...(capsule === undefined ? {} : { capsule }),
      mass: PLAYER_MASS_KG,
    },
    () => stepView(world, player, layout, combat, undefined),
  );
  if (ejected === undefined) {
    return [{ kind: "jettisonRefused", reason: "cap" }];
  }
  combat.hold.shift();
  combat.cargoDumpTicks = 0;
  if (!inputs.firedThisTick) combat.cargoDumpedSinceShot = true;
  return [];
}

/** Whether `event` is a pod the player threw out, not one of an NPC. */
export function isPlayerPodEjected(
  event: SimEvent,
): event is Extract<SimEvent, { kind: "podEjected" }> {
  return event.kind === "podEjected" && event.owner === PLAYER_ID;
}

/**
 * Bring the hold's next commodity to index 0, the eject position, and name it:
 * Oolite's `rotateCargo` (`PlayerEntity.m:5944-5985`). Its first loop moves the
 * leading pods of the current commodity to the end, its second the rest of
 * them, each in hold order, so together they move that commodity behind all
 * others; a hold of one commodity keeps its order. An empty hold does nothing.
 */
export function rotatePlayerCargo(combat: PlayerCombatState): SimEvent[] {
  const current = combat.hold[0]?.commodity;
  combat.hold = [
    ...combat.hold.filter(({ commodity }) => commodity !== current),
    ...combat.hold.filter(({ commodity }) => commodity === current),
  ];
  const ready = combat.hold[0];
  if (ready === undefined) return [];
  return [{ kind: "cargoRotated", commodity: ready.commodity }];
}
