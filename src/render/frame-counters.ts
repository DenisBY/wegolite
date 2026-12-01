// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Route-neutral draw counters for the probe (Phase 22.3, plan 15).
 *
 * The probe publishes the draw calls, triangles and drawn frames of the frame
 * on screen, and the draw-call budget specs gate on them. Three r187's own
 * counters do not keep that meaning on every output route:
 *
 * - `render()` adds 1 to `info.render.frame` at every call
 *   (`WebGLRenderer.js:1710`) and, while `info.autoReset` is true, zeroes the
 *   calls and triangles at the start of every call (`:1744`);
 * - on the HDR output route (`outputBufferType: HalfFloatType`), the output
 *   pass draws its full-screen triangle through a nested `render()`
 *   (`WebGLOutput.js:289-292`), so with the defaults one drawn frame would
 *   report the output triangle alone (1 call, 1 triangle) and two frames.
 *
 * So the counters are owned here instead: `info.autoReset` is turned off once,
 * `drawFrame` resets the counters once per drawn frame (`info.reset()` zeroes
 * calls, triangles, points and lines but not the frame number,
 * `WebGLInfo.js:52-59`), and `renders` is the app's own count of drawn frames.
 * The counts are correct on both output routes: `calls` and `triangles` cover
 * every draw of the frame, the HDR route's output pass included, and a drawn
 * frame adds exactly 1 to `renders`.
 */

import type * as THREE from "three";

/** One drawn frame's counters, as the probe publishes them. */
export interface FrameCounts {
  readonly calls: number;
  readonly triangles: number;
  readonly renders: number;
}

/** Drawn frames per prepared renderer. */
const drawnFrames = new WeakMap<THREE.WebGLRenderer, number>();

/**
 * Take over the renderer's counters: turn Three's per-render reset off and
 * start this renderer's drawn-frame count at 0. `buildRenderer` calls it once.
 */
export function prepareFrameCounters(renderer: THREE.WebGLRenderer): void {
  renderer.info.autoReset = false;
  drawnFrames.set(renderer, 0);
}

/**
 * Draw one frame: reset the counters, render, and count the frame.
 *
 * The frame counts only when Three's own frame number advanced across the
 * call: r187's `render` returns early on a lost context without advancing it,
 * and such a call drew nothing. It also leaves the calls, triangles, points
 * and lines of the last drawn frame in place, so a draw attempted during a
 * loss (a resize, say) does not publish zeros.
 *
 * @throws {Error} when `prepareFrameCounters` never ran for this renderer, so
 * a forgotten prepare fails on the first drawn frame on either route instead
 * of publishing a plausible zero.
 */
export function drawFrame(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Object3D,
  camera: THREE.Camera,
): void {
  const drawn = drawnFrames.get(renderer);
  if (drawn === undefined) {
    throw new Error(
      "Wegolite: frame counters not prepared for this renderer (call prepareFrameCounters in buildRenderer)",
    );
  }
  const { info } = renderer;
  const { frame: frameBefore, calls, triangles, points, lines } = info.render;
  // Asserted on every frame, not only in `prepareFrameCounters`: a context
  // restore replaces `renderer.info` and r187 copies the flag across
  // (`WebGLRenderer.js:1133-1141`); a Three that stopped copying it would bring
  // back the output-pass-only counts (code review IN-02).
  info.autoReset = false;
  info.reset();
  renderer.render(scene, camera);
  if (info.render.frame !== frameBefore) {
    drawnFrames.set(renderer, drawn + 1);
  } else {
    // Nothing was drawn (a lost context): keep the last drawn frame's counts
    // rather than the zeros of the reset above (code review WR-04).
    Object.assign(info.render, { calls, triangles, points, lines });
  }
}

/**
 * The last drawn frame's calls and triangles and the number of frames drawn.
 * A renderer never prepared reports its `info` counters and 0 renders.
 */
export function frameCounts(renderer: THREE.WebGLRenderer): FrameCounts {
  return {
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    renders: drawnFrames.get(renderer) ?? 0,
  };
}
