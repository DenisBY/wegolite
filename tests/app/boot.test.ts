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
import { HalfFloatType, UnsignedByteType } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  HDR_BUFFER_REASON,
  bootApp,
  buildRenderer,
  outputBufferSupported,
  rendererOptions,
} from "../../src/app/boot.js";
import { ContentBoundaryError } from "../../src/content/index.js";
import manifest from "../../src/content/generated/manifest.json";
import {
  MAX_PIXEL_RATIO,
  OUTPUT_BUFFER_TYPE,
} from "../../src/render/exposure.js";
import { drawFrame, frameCounts } from "../../src/render/frame-counters.js";
import { OUTPUT_ARCHITECTURE } from "../../src/render/oolite-output.js";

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
    contextsLost: 0,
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
    forceContextLoss() {
      double.contextsLost += 1;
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
    // A renderer that boots is kept: neither disposed nor its context lost.
    expect(double.disposed).toBe(0);
    expect(double.contextsLost).toBe(0);
  });

  it("caps a device pixel ratio above the route's cap at MAX_PIXEL_RATIO", () => {
    vi.stubGlobal("WebGL2RenderingContext", FakeWebGL2Context);
    vi.stubGlobal("window", { devicePixelRatio: 3 });
    const double = rendererDouble();

    buildRenderer(fakeCanvas, () => asRenderer(double));

    expect(double.pixelRatios).toEqual([MAX_PIXEL_RATIO]);
  });

  it("keeps a device pixel ratio below the cap", () => {
    vi.stubGlobal("WebGL2RenderingContext", FakeWebGL2Context);
    vi.stubGlobal("window", { devicePixelRatio: 1.25 });
    const double = rendererDouble();

    buildRenderer(fakeCanvas, () => asRenderer(double));

    expect(double.pixelRatios).toEqual([1.25]);
  });
});

describe("rendererOptions", () => {
  it("asks for the decided output buffer and keeps the renderer's other options", () => {
    const options = rendererOptions(fakeCanvas);

    expect(options).toEqual({
      canvas: fakeCanvas,
      antialias: true,
      stencil: false,
      powerPreference: "high-performance",
      logarithmicDepthBuffer: true,
      outputBufferType: OUTPUT_BUFFER_TYPE,
    });
  });
});

describe("outputBufferSupported", () => {
  const none = (): boolean => false;
  const only =
    (extension: string) =>
    (name: string): boolean =>
      name === extension;

  it("accepts the 8-bit buffer whatever the context reports", () => {
    expect(outputBufferSupported(UnsignedByteType, none)).toBe(true);
  });

  it("accepts the half-float buffer with either colour-buffer extension", () => {
    expect(
      outputBufferSupported(HalfFloatType, only("EXT_color_buffer_float")),
    ).toBe(true);
    expect(
      outputBufferSupported(HalfFloatType, only("EXT_color_buffer_half_float")),
    ).toBe(true);
  });

  it("refuses the half-float buffer when the context can render neither", () => {
    expect(outputBufferSupported(HalfFloatType, none)).toBe(false);
  });
});

describe("bootApp on a context without half-float colour rendering", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.skipIf(OUTPUT_ARCHITECTURE !== "hdr-buffer")(
    "returns the named fallback reason and frees the renderer (HDR route only: per material the check never fires)",
    async () => {
      vi.stubGlobal("WebGL2RenderingContext", FakeWebGL2Context);
      vi.stubGlobal("window", { devicePixelRatio: 1 });
      const double = rendererDouble({ extensions: [] });

      const result = await bootApp({
        manifest,
        canvas: fakeCanvas,
        rendererFactory: () => asRenderer(double),
      });

      expect(result).toEqual({ ok: false, reason: HDR_BUFFER_REASON });
      expect(double.disposed).toBe(1);
      expect(double.contextsLost).toBe(1);
      // Refused before sizing a target the fallback screen will never use.
      expect(double.pixelRatios).toEqual([]);
    },
  );
});

describe("buildRenderer releases a renderer it refuses (code review IN-11)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The double whose context is not a WebGL2 context. */
  function notWebGl2() {
    const double = rendererDouble();
    // A plain object: structurally a context, but not an instance of one.
    double.getContext = () => ({});
    return double;
  }

  /** The double whose output contract cannot be applied (a Three upgrade). */
  function outputContractFails() {
    const double = rendererDouble();
    Object.defineProperty(double, "toneMapping", {
      set() {
        throw new Error("the output contract cannot be applied");
      },
    });
    return double;
  }

  it.each([
    ["a context that is not WebGL2", notWebGl2, /WebGL2/],
    [
      "a context without half-float colour rendering",
      () => rendererDouble({ extensions: [] }),
      /half-float/,
    ],
    [
      "an output contract that throws",
      outputContractFails,
      /output contract cannot be applied/,
    ],
  ])(
    "loses the context and disposes the renderer for %s, then rethrows",
    (_label, makeDouble, reason) => {
      vi.stubGlobal("WebGL2RenderingContext", FakeWebGL2Context);
      vi.stubGlobal("window", { devicePixelRatio: 1 });
      const double = makeDouble();

      expect(() => buildRenderer(fakeCanvas, () => asRenderer(double))).toThrow(
        reason,
      );
      expect(double.contextsLost).toBe(1);
      expect(double.disposed).toBe(1);
    },
  );
});
