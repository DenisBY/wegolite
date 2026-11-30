// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The session's one calibration card (plan 22.3-14; review rounds 2 and 3).
 *
 * The `?test=1` hook member `showCalibrationCard(distance)` reaches this host
 * through the probe publisher. The host owns at most one card and remembers the
 * scene it added the card to, so the rules below hold whatever the session does
 * between calls:
 *
 * - `show(distance)` with a finite distance in [10, 10000] metres first
 *   releases any card it holds, then builds one, places it ahead of the active
 *   system scene's camera, adds it to that scene and asks for a redraw (a paused
 *   or manual-clock frame would otherwise never show it);
 * - `show(null)` releases the card; any other value (NaN, an infinity, out of
 *   range, a non-number at runtime: the hook is a page boundary) is ignored,
 *   never thrown on;
 * - with no active system scene `show` does nothing;
 * - `release()` and `dispose()` remove the mesh from the scene it was added to
 *   (which a dock or a jump may already have retired) and free the card; both
 *   are idempotent.
 *
 * The card is never registered in a system scene's own disposal registry
 * (`SystemScene.dispose()` is an explicit list), so nothing is freed twice. The
 * session releases the card before the hook's `swapSystem` and `disposeSystem`
 * and disposes the host on session dispose.
 */

import type * as THREE from "three";

import { createCalibrationCard } from "../../render/calibration-card.js";
import type { CalibrationCard } from "../../render/calibration-card.js";
import type { SystemScene } from "../../render/system-scene.js";

/** The nearest and farthest card distances the host accepts, in metres. */
export const CALIBRATION_CARD_MIN_DISTANCE = 10;
export const CALIBRATION_CARD_MAX_DISTANCE = 10_000;

export interface CalibrationCardHostDeps {
  /** The active system scene, or `undefined` outside a system. */
  readonly activeScene: () => Pick<SystemScene, "scene" | "camera"> | undefined;
  /** Ask the session for a redraw, so a paused or manual-clock frame shows the card. */
  readonly requestRedraw: () => void;
}

export interface CalibrationCardHost {
  /** Show the card `distance` metres ahead of the camera, or remove it with `null`. */
  show(distance: number | null): void;
  /** Remove and free a held card; idempotent. */
  release(): void;
  /** Free a held card at session teardown; idempotent. */
  dispose(): void;
}

/** True for a distance the host accepts; the value comes from page script. */
function isAcceptedDistance(distance: unknown): distance is number {
  return (
    typeof distance === "number" &&
    Number.isFinite(distance) &&
    distance >= CALIBRATION_CARD_MIN_DISTANCE &&
    distance <= CALIBRATION_CARD_MAX_DISTANCE
  );
}

export function createCalibrationCardHost(
  deps: CalibrationCardHostDeps,
): CalibrationCardHost {
  let held: { card: CalibrationCard; scene: THREE.Scene } | undefined;

  function release(): void {
    if (held === undefined) return;
    const { card, scene } = held;
    held = undefined;
    scene.remove(card.mesh);
    card.dispose();
  }

  function show(distance: number | null): void {
    if (distance === null) {
      release();
      return;
    }
    if (!isAcceptedDistance(distance)) return;
    const active = deps.activeScene();
    if (active === undefined) return;
    release();
    const card = createCalibrationCard();
    card.place(active.camera, distance);
    active.scene.add(card.mesh);
    held = { card, scene: active.scene };
    deps.requestRedraw();
  }

  return { show, release, dispose: release };
}
