// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import type { Facing } from "./combat/mounts.js";

/**
 * The command boundary (D-09, FLGT-07, Pattern 4).
 *
 * UI and input enqueue tagged values; the simulation applies them at a tick
 * boundary. No UI code mutates `FlightState`, and no sim code imports
 * `input/`, `render/` or `ui/` — the union is plain data so both sides can name
 * it without a class or a method.
 */

export type Command =
  | { kind: "launch" }
  | { kind: "skipLaunch" }
  | { kind: "toggleTorus" }
  | { kind: "setPaused"; paused: boolean }
  | { kind: "cycleCompass" }
  | { kind: "targetStation" }
  /**
   * D-11/D-12: Shift+C. Deliberately payload-free — equipment ownership travels
   * through `StepOptions.equipment`, so a shared command object can never carry
   * a forged `installed` flag (T-04-46).
   */
  | { kind: "dockingComputer" }
  /**
   * D-06: the hyperspace key. Payload-free: fuel, origin and the committed
   * target travel through `StepOptions.hyperspace`, exactly like equipment, so
   * the command can never carry a forged route or tank.
   */
  | { kind: "beginHyperspace" }
  /** D-06: a second press aborts the countdown at no cost. */
  | { kind: "cancelHyperspace" }
  /**
   * CBT-04: switch the cockpit view. The payload is a closed `Facing`; the sim
   * re-validates it with `isFacing` when it consumes the command, so a forged
   * value can never select a view that does not exist (T-13-03).
   */
  | { kind: "setView"; view: Facing }
  /** D-04: the ident key. Payload-free; the sim owns the target scan. */
  | { kind: "ident" }
  /** D-04: drop the current lock (Oolite `key_untarget_missile`). */
  | { kind: "untarget" }
  /**
   * D-03: bring the hold's next commodity to the eject position. Payload-free;
   * the sim owns the hold.
   */
  | { kind: "rotateCargo" }
  /**
   * DEATH-02: the eject key (a double Escape in the app). Payload-free: the
   * pod's state travels through `StepOptions.escapePod`, derived from the
   * profile each step, so a command can never carry a forged pod (the
   * `dockingComputer` precedent). `stepSim` handles it at the tick's start
   * (`ejectEscapePod`, `./player/escape-pod.ts`); `stepFlight` drains it as a
   * no-op.
   */
  | { kind: "ejectEscapePod" };
