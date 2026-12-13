// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The boot sequence, extracted from `main.ts` (T-3-19, T-3-21, Pitfall 14).
 *
 * The order is load-bearing and deliberately not a single `try`:
 *
 * 1. `assertContentManifest` is the **first statement of `bootApp`, outside the
 *    renderer `try`/`catch`**. A `ContentBoundaryError` must propagate as a
 *    named error before a renderer exists, so a content bug is never converted
 *    into "Wegolite needs WebGL2" and never leaves a blank canvas.
 * 2. The renderer is created and verified to really be WebGL2 inside one
 *    `try`/`catch`; every failure there becomes `{ ok: false, reason }`.
 *
 * `reason` is a short app-owned message, never a stack trace or a host path:
 * the fallback surface writes it with `textContent`.
 */

import * as THREE from "three";
import { assertContentManifest } from "../content/index.js";
import {
  MAX_PIXEL_RATIO,
  OUTPUT_BUFFER_TYPE,
  applyOutputContract,
} from "../render/exposure.js";
import { prepareFrameCounters } from "../render/frame-counters.js";

/** Create a renderer from the canvas. Injectable so the manifest proof is Node-only. */
export type RendererFactory = (
  canvas: HTMLCanvasElement,
) => THREE.WebGLRenderer;

export interface BootOptions {
  /** The imported manifest; validated first and outside the renderer catch. */
  readonly manifest: unknown;
  readonly canvas: HTMLCanvasElement;
  /** Defaults to `new THREE.WebGLRenderer(...)`. */
  readonly rendererFactory?: RendererFactory;
}

export type BootResult =
  | { readonly ok: true; readonly renderer: THREE.WebGLRenderer }
  | { readonly ok: false; readonly reason: string };

const RENDERER_CREATION_REASON =
  "WebGL2 is required to run Wegolite: the browser could not create a WebGL2 context.";
const CONTEXT_REASON =
  "WebGL2 is required to run Wegolite: this browser does not expose a WebGL2 context.";

/**
 * The fallback screen's reason for a WebGL2 context that cannot draw into the
 * HDR route's half-float scene buffer (an app-owned message, like
 * `CONTEXT_REASON`).
 */
export const HDR_BUFFER_REASON =
  "Wegolite needs a WebGL2 context that can draw into half-float colour buffers (EXT_color_buffer_float or EXT_color_buffer_half_float); this browser's context cannot.";

/**
 * The options the default factory builds the renderer with: the output buffer
 * of plan 22.3-05's architecture (`OUTPUT_BUFFER_TYPE`) beside the four
 * options the renderer has always had. Exported so Node can check them without
 * a WebGL context; r187 keeps `outputBufferType` in a closure with no getter.
 */
export function rendererOptions(
  canvas: HTMLCanvasElement,
): THREE.WebGLRendererParameters {
  return {
    canvas,
    // On the HDR route this also gives the scene target its 4-sample MSAA
    // (`WebGLOutput.js:37-46`); the owner kept it on (2026-11-30).
    antialias: true,
    stencil: false,
    powerPreference: "high-performance",
    // Never combine with reversedDepthBuffer: r187 silently disables log depth.
    logarithmicDepthBuffer: true,
    outputBufferType: OUTPUT_BUFFER_TYPE,
  };
}

function defaultRendererFactory(
  canvas: HTMLCanvasElement,
): THREE.WebGLRenderer {
  try {
    return new THREE.WebGLRenderer(rendererOptions(canvas));
  } catch (cause) {
    // V7: the fallback surface explains this; never rethrow a raw WebGL error.
    throw new Error(RENDERER_CREATION_REASON, { cause });
  }
}

/**
 * Whether a context can render the output buffer `type`: the 8-bit buffer
 * always, the half-float buffer when the context reports
 * `EXT_color_buffer_float` or `EXT_color_buffer_half_float`.
 *
 * `buildRenderer` asks it about `OUTPUT_BUFFER_TYPE` only, and on a `false`
 * refuses the context with `HDR_BUFFER_REASON`: the 8-bit buffer is the
 * per-material route's, which only a change of `OUTPUT_ARCHITECTURE` selects,
 * never a runtime fallback (code review IN-09).
 *
 * A context with `EXT_color_buffer_half_float` but not
 * `EXT_color_buffer_float` passes, while r187 still asks for
 * `EXT_color_buffer_float` for the RGBA16F target (`WebGLTextures.js:245-249`)
 * and logs one "extension not supported" warning
 * (`WebGLExtensions.js:42-49`): benign, and rare on desktop.
 */
export function outputBufferSupported(
  type: THREE.TextureDataType,
  has: (name: string) => boolean,
): boolean {
  if (type !== THREE.HalfFloatType) return true;
  return has("EXT_color_buffer_float") || has("EXT_color_buffer_half_float");
}

/**
 * Build and verify the renderer. Throws on any failure; `bootApp` converts that
 * into the `{ ok: false, reason }` shape, which `main.ts` shows on the fallback
 * screen.
 *
 * The order is fixed: the WebGL2 check, the output-buffer check (a context
 * that cannot render the HDR route's half-float buffer is refused with
 * `HDR_BUFFER_REASON`, before any target is sized), the pixel ratio capped at
 * `MAX_PIXEL_RATIO` (1.5 on the HDR route by the owner's 2026-11-30 decision,
 * 2 per material), the frame counters, then the output contract (Oolite's tone
 * map as Three's custom tone map, sRGB once, exposure 1), which lives in
 * `src/render/exposure.ts` so no caller can set a second one here.
 *
 * Every failure after the factory releases the renderer before it rethrows
 * (code review IN-11): the fallback screen never uses it. r187's
 * `renderer.dispose()` frees Three's own resources but keeps the WebGL context
 * (`WebGLRenderer.js:1088-1113`), so the context is lost explicitly first
 * (`forceContextLoss`, `:609-614`).
 *
 * r187's `renderer.dispose()` does not free the output pass's target either;
 * Wegolite never recreates a renderer after a successful boot (a context
 * restore keeps the same renderer) and disposes one only in a tab that lost
 * the game, where `main.ts` loses its context too, so the target lives no
 * longer than the renderer's context.
 */
export function buildRenderer(
  canvas: HTMLCanvasElement,
  factory: RendererFactory = defaultRendererFactory,
): THREE.WebGLRenderer {
  const renderer = factory(canvas);
  try {
    prepareRenderer(renderer);
  } catch (error) {
    renderer.forceContextLoss();
    renderer.dispose();
    throw error;
  }
  return renderer;
}

/** The checks and settings `buildRenderer` applies after the factory. */
function prepareRenderer(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext();
  if (
    typeof WebGL2RenderingContext === "undefined" ||
    !(gl instanceof WebGL2RenderingContext)
  ) {
    throw new Error(CONTEXT_REASON);
  }

  if (
    !outputBufferSupported(OUTPUT_BUFFER_TYPE, (name) =>
      renderer.extensions.has(name),
    )
  ) {
    throw new Error(HDR_BUFFER_REASON);
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  // Before any frame is drawn: `drawFrame` refuses an unprepared renderer.
  prepareFrameCounters(renderer);
  applyOutputContract(renderer);
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Validate the content manifest, then build the renderer.
 *
 * @throws {ContentBoundaryError} synchronously when the manifest is invalid.
 * This throw is **not** caught here, and it is not converted into a rejected
 * promise either: the caller sees the same module-level throw the pre-extraction
 * `main.ts` produced.
 */
export function bootApp(options: BootOptions): Promise<BootResult> {
  // T-3-21: first statement, outside the renderer `try`. Do not move it in.
  const content = assertContentManifest(options.manifest);
  console.info(
    `Wegolite: content compiled from Oolite ${content.oolite.release} (${content.oolite.commit}).`,
  );

  try {
    return Promise.resolve({
      ok: true,
      renderer: buildRenderer(options.canvas, options.rendererFactory),
    });
  } catch (error) {
    return Promise.resolve({ ok: false, reason: reasonOf(error) });
  }
}
