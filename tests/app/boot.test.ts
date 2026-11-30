// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The boot failure taxonomy (T-3-21, WORLD-05).
 *
 * This is the honest proof for the content-manifest contract: `manifest.json` is
 * a build-time module import bundled into the app chunk, not a runtime fetch, so
 * a Playwright `page.route` on it never fires. Injecting an invalid manifest
 * into `bootApp` here is the only test that can actually exercise the boundary.
 *
 * Both directions are asserted so the two failure classes stay distinct:
 *
 * - invalid manifest → a named `ContentBoundaryError` and a never-called renderer
 *   factory (moving the assert inside the renderer `try` fails this test);
 * - valid manifest + throwing factory → `{ ok: false, reason }`, no throw.
 */

import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { bootApp, buildRenderer } from "../../src/app/boot.js";
import { ContentBoundaryError } from "../../src/content/index.js";
import manifest from "../../src/content/generated/manifest.json";
import { drawFrame, frameCounts } from "../../src/render/frame-counters.js";

const fakeCanvas = {} as unknown as HTMLCanvasElement;

function captureThrow(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("expected bootApp to throw");
}

describe("bootApp failure taxonomy", () => {
  it("throws a named ContentBoundaryError before the renderer exists", () => {
    const factory = vi.fn(() => {
      throw new Error("the renderer factory must not run for a bad manifest");
    });

    const error = captureThrow(() =>
      bootApp({ manifest: {}, canvas: fakeCanvas, rendererFactory: factory }),
    );

    expect(error).toBeInstanceOf(ContentBoundaryError);
    expect((error as Error).name).toBe("ContentBoundaryError");
    // `{}` fails on the two literal fields, so the message must name a real
    // path, not only the anonymous root.
    expect((error as Error).message).toMatch(/format/);
    expect((error as Error).message).toMatch(/schemaVersion/);
    expect(factory).not.toHaveBeenCalled();
  });

  it("returns { ok: false } instead of throwing when the renderer cannot be created", async () => {
    const factory = vi.fn(() => {
      throw new Error("no WebGL2 here");
    });

    const result = await bootApp({
      manifest,
      canvas: fakeCanvas,
      rendererFactory: factory,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/WebGL2/);
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

/** A stand-in for the browser's WebGL2 context class, so `instanceof` holds. */
class FakeWebGL2Context {}

interface RendererDoubleOptions {
  /** The WebGL extensions the context reports (`renderer.extensions.has`). */
  readonly extensions?: readonly string[];
}

/**
 * The surface `buildRenderer` and `drawFrame` use, with `info` shaped as
 * Three r187's `WebGLInfo`: `render` advances the frame number and adds one
 * frame's draws; `reset` zeroes the draws, not the frame number.
 */
function rendererDouble(options: RendererDoubleOptions = {}) {
  const extensions = new Set(
    options.extensions ?? [
      "EXT_color_buffer_float",
      "EXT_color_buffer_half_float",
    ],
  );
  const info = {
    autoReset: true,
    render: { calls: 0, triangles: 0, points: 0, lines: 0, frame: 0 },
    memory: { geometries: 0, textures: 0 },
    programs: [],
    reset() {
      info.render.calls = 0;
      info.render.triangles = 0;
      info.render.points = 0;
      info.render.lines = 0;
    },
  };
  const double = {
    info,
    pixelRatios: [] as number[],
    disposed: 0,
    extensions: { has: (name: string) => extensions.has(name) },
    getContext: () => new FakeWebGL2Context(),
    setPixelRatio(ratio: number) {
      double.pixelRatios.push(ratio);
    },
    render() {
      info.render.frame += 1;
      if (info.autoReset) info.reset();
      info.render.calls += 4;
      info.render.triangles += 36;
    },
    dispose() {
      double.disposed += 1;
    },
  };
  return double;
}

function asRenderer(
  double: ReturnType<typeof rendererDouble>,
): THREE.WebGLRenderer {
  return double as unknown as THREE.WebGLRenderer;
}

describe("buildRenderer", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a renderer whose frames draw and count through the frame counters", () => {
    vi.stubGlobal("WebGL2RenderingContext", FakeWebGL2Context);
    vi.stubGlobal("window", { devicePixelRatio: 1 });
    const double = rendererDouble();

    const renderer = buildRenderer(fakeCanvas, () => asRenderer(double));
    drawFrame(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());

    expect(frameCounts(renderer)).toEqual({
      calls: 4,
      triangles: 36,
      renders: 1,
    });
  });
});
