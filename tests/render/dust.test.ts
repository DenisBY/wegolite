// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's dust field (D-04, FLGT-04, Phase 22.3 WORLD-27, FIDELITY E-224).
 *
 * Pure numeric assertions in Node on the field's buffers: the field wraps
 * inside its box for any camera delta, each vertex fades by the length of its
 * own clip-space position (`oolite-dust.vertex:63, 73-74`), the colour is
 * premultiplied (rule P), and the points are one CSS pixel at full intensity
 * (FIDELITY E-246, a deliberate divergence from `DustEntity.m:282-286`).
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  createDust,
  DUST_DEFAULT_BOX,
  DUST_DEFAULT_COUNT,
  DUST_MAX_COUNT,
  DUST_SHADOW_FLOOR,
  DUST_WARP_BOX,
  DUST_WARP_COUNT,
  dustFadeFor,
  dustLineIntensity,
  dustColourFor,
  dustSunlitColourFor,
  wrapDustCoordinate,
} from "../../src/render/bodies/dust.js";
import type { Dust, DustFrame } from "../../src/render/bodies/dust.js";
import { CAMERA_FAR, CAMERA_NEAR } from "../../src/render/system-scene.js";
import { vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";

const dustSource = readFileSync(
  new URL("../../src/render/bodies/dust.ts", import.meta.url),
  "utf8",
);

/** Drop comment-only lines so documentation cannot satisfy an assertion. */
const dustCode = dustSource
  .split("\n")
  .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
  .join("\n");

/** The game's flight camera at the render origin, looking along -z. */
function flightCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(
    57.2,
    1.5,
    CAMERA_NEAR,
    CAMERA_FAR,
  );
  camera.updateMatrixWorld();
  return camera;
}

interface FrameOptions {
  readonly velocity?: Vec3;
  readonly atHyperspeed?: boolean;
  readonly hyperspeedFactor?: number;
  readonly drawingBufferWidthPx?: number;
}

/** A frame from the flight camera, in ordinary flight unless told otherwise. */
function frameFor(options: FrameOptions = {}): DustFrame {
  const camera = flightCamera();
  return {
    velocity: options.velocity ?? vec(0, 0, -200),
    atHyperspeed: options.atHyperspeed ?? false,
    hyperspeedFactor: options.hyperspeedFactor ?? 32,
    viewProjection: new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
    drawingBufferWidthPx: options.drawingBufferWidthPx ?? 1920,
  };
}

/**
 * The distance along the view axis whose clip-space position has `length`,
 * solved from the camera's projection: on the axis `clip = (0, 0, -e10 d +
 * e14, d)`.
 */
function axisDistanceForClipLength(length: number): number {
  const e = flightCamera().projectionMatrix.elements;
  const a = -(e[10] ?? 0);
  const b = e[14] ?? 0;
  // (a d + b)^2 + d^2 = length^2
  const qa = a * a + 1;
  const qb = 2 * a * b;
  const qc = b * b - length * length;
  return (-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
}

/** Put mote 0 at a camera-local position and draw one still frame. */
/** Put mote 0 of both fields at `position`, then draw one still frame. */
function placeMote(dust: Dust, position: Vec3, frame: DustFrame): void {
  dust.positions[0] = position.x;
  dust.positions[1] = position.y;
  dust.positions[2] = position.z;
  dust.warpPositions[0] = position.x;
  dust.warpPositions[1] = position.y;
  dust.warpPositions[2] = position.z;
  dust.update(vec(0, 0, 0), frame);
}

/** The RGBA of one vertex of a child's colour attribute. */
function rgbaOf(
  object: THREE.Object3D & { geometry: THREE.BufferGeometry },
  vertex: number,
) {
  const attribute = object.geometry.getAttribute("color");
  return {
    r: attribute.getX(vertex),
    g: attribute.getY(vertex),
    b: attribute.getZ(vertex),
    a: attribute.getW(vertex),
  };
}

/** The field's base colour before its first `setColour`: white. */
const DUST_COLOUR = { r: 1, g: 1, b: 1 } as const;

describe("dust wrap", () => {
  it("keeps every coordinate inside the half-open box", () => {
    const box = 500;
    expect(wrapDustCoordinate(0, box)).toBe(0);
    expect(wrapDustCoordinate(249.9, box)).toBeCloseTo(249.9, 9);
    expect(wrapDustCoordinate(260, box)).toBeCloseTo(-240, 9);
    expect(wrapDustCoordinate(-260, box)).toBeCloseTo(240, 9);
    expect(wrapDustCoordinate(1_000, box)).toBeCloseTo(0, 9);
    // A value exactly on the upper edge wraps to the lower edge.
    expect(wrapDustCoordinate(250, box)).toBe(-250);

    for (const value of [-10_000, -501, -250, 250, 501, 10_000]) {
      const wrapped = wrapDustCoordinate(value, box);
      expect(wrapped).toBeGreaterThanOrEqual(-box / 2);
      expect(wrapped).toBeLessThan(box / 2);
    }
  });

  it("falls back to the point field's 500 m box for an invalid size", () => {
    expect(DUST_DEFAULT_BOX).toBe(500);
    expect(wrapDustCoordinate(1_010, 0)).toBeCloseTo(10, 9);
    expect(wrapDustCoordinate(10, Number.NaN)).toBe(10);
  });
});

describe("dust field", () => {
  it("is the pre-22.3 density for points, 800 motes in a 500 m box, and Oolite's 600 in 2000 m for the warp lines, preallocated", () => {
    const dust = createDust();
    expect(DUST_DEFAULT_COUNT).toBe(800);
    expect(dust.count).toBe(800);
    expect(dust.box).toBe(500);
    expect(dust.positions).toHaveLength(800 * 3);
    for (const value of dust.positions) {
      expect(Number.isFinite(value)).toBe(true);
      expect(Math.abs(value)).toBeLessThanOrEqual(250);
    }
    expect(DUST_WARP_COUNT).toBe(600);
    expect(DUST_WARP_BOX).toBe(2_000);
    expect(dust.warpPositions).toHaveLength(600 * 3);
    for (const value of dust.warpPositions) {
      expect(Number.isFinite(value)).toBe(true);
      expect(Math.abs(value)).toBeLessThanOrEqual(1_000);
    }
    expect(dust.active).toBe(true);
  });

  it("subtracts the camera delta and wraps each axis", () => {
    const box = 500;
    const dust = createDust(64, box);
    const before = Float32Array.from(dust.positions);
    dust.update(vec(10, -4, 3), frameFor());

    for (let index = 0; index < dust.count; index += 1) {
      const offset = index * 3;
      expect(dust.positions[offset]).toBeCloseTo(
        wrapDustCoordinate((before[offset] ?? 0) - 10, box),
        3,
      );
      expect(dust.positions[offset + 1]).toBeCloseTo(
        wrapDustCoordinate((before[offset + 1] ?? 0) + 4, box),
        3,
      );
      expect(dust.positions[offset + 2]).toBeCloseTo(
        wrapDustCoordinate((before[offset + 2] ?? 0) - 3, box),
        3,
      );
    }
  });

  it("wraps a camera delta larger than the box into the box, without a reseed", () => {
    const dust = createDust();
    const before = Float32Array.from(dust.positions);
    const warpBefore = Float32Array.from(dust.warpPositions);
    const delta = vec(10_000.5, -7_300.25, 2_000_123);
    dust.update(delta, frameFor());

    for (const [heads, start, box, count] of [
      [dust.positions, before, 500, dust.count],
      [dust.warpPositions, warpBefore, 2_000, DUST_WARP_COUNT],
    ] as const) {
      for (let index = 0; index < count; index += 1) {
        const offset = index * 3;
        const expected = [
          wrapDustCoordinate((start[offset] ?? 0) - delta.x, box),
          wrapDustCoordinate((start[offset + 1] ?? 0) - delta.y, box),
          wrapDustCoordinate((start[offset + 2] ?? 0) - delta.z, box),
        ];
        for (const [axis, value] of expected.entries()) {
          const actual = heads[offset + axis] ?? NaN;
          expect(actual).toBeCloseTo(value, 2);
          expect(actual).toBeGreaterThanOrEqual(-box / 2);
          expect(actual).toBeLessThan(box / 2);
        }
      }
    }
  });

  it("reuses the typed arrays across updates", () => {
    const dust = createDust(300, 500);
    const positionsLength = dust.positions.length;
    const colours = dust.points.geometry.getAttribute("color").array;

    for (let step = 0; step < 20; step += 1) {
      dust.update(vec(1.5, 0.25, -0.5), frameFor());
    }

    expect(dust.positions.length).toBe(positionsLength);
    expect(dust.points.geometry.getAttribute("color").array).toBe(colours);
  });

  it("caps the particle count", () => {
    const dust = createDust(5_000, 500);
    expect(dust.count).toBe(DUST_MAX_COUNT);
    dust.dispose();
  });

  it("uses no unseeded randomness", () => {
    expect(dustCode.length).toBeGreaterThan(1_000);
    expect(dustCode).not.toMatch(/Math\.random/);
    expect(dustCode).not.toMatch(/\bDate\.now\b|\bnew Date\b/);
  });
});

describe("dust fade (oolite-dust.vertex:63, 73)", () => {
  it("is 1 at the origin of clip space and clamps to [0, 1]", () => {
    expect(dustFadeFor([0, 0, 0, 0])).toBe(1);
    expect(dustFadeFor([0, 0, 0, 500])).toBe(1);
    expect(dustFadeFor([0, 0, 600, 0])).toBeCloseTo(0.8, 12);
    expect(dustFadeFor([300, 0, 0, 400])).toBeCloseTo(1, 12);
    expect(dustFadeFor([0, 0, 0, 1_000])).toBe(0);
    expect(dustFadeFor([0, 0, 0, 5_000])).toBe(0);
  });
});

describe("dust points in ordinary flight (FIDELITY E-246)", () => {
  it("draws the 800 motes as points, the lines hidden", () => {
    const dust = createDust();
    dust.update(vec(0, 0, -3), frameFor());
    expect(dust.object).toBeInstanceOf(THREE.Group);
    expect(dust.object.name).toBe("dust");
    expect(dust.points).toBeInstanceOf(THREE.Points);
    expect(dust.points.visible).toBe(true);
    expect(dust.lines.visible).toBe(false);
    expect(dust.points.geometry.drawRange.start).toBe(0);
    expect(dust.points.geometry.drawRange.count).toBe(800);
    expect(dust.points.geometry.getAttribute("position").count).toBe(800);
  });

  it("gives a mote on the view axis at 300 m alpha 1 at any valid width, premultiplied", () => {
    // Full intensity whatever the screen (G-22.3-1); Oolite's rule gave 0.8 at
    // 1920 and 2560 and 0.96 at 3840.
    for (const width of [800, 1920, 2560, 3840]) {
      const dust = createDust();
      placeMote(
        dust,
        vec(0, 0, -300),
        frameFor({ drawingBufferWidthPx: width }),
      );
      const rgba = rgbaOf(dust.points, 0);
      expect(rgba.a).toBeCloseTo(1, 6);
      expect(rgba.r).toBeCloseTo(DUST_COLOUR.r, 6);
      expect(rgba.g).toBeCloseTo(DUST_COLOUR.g, 6);
      expect(rgba.b).toBeCloseTo(DUST_COLOUR.b, 6);
    }
  });

  it("halves the alpha where the clip length is 750 and clears it at 1100 m", () => {
    const dust = createDust();
    // 2 - 750 x 0.002 = 0.5.
    placeMote(dust, vec(0, 0, -axisDistanceForClipLength(750)), frameFor());
    const half = rgbaOf(dust.points, 0);
    expect(half.a).toBeCloseTo(0.5, 5);
    expect(half.g).toBeCloseTo(DUST_COLOUR.g * 0.5, 5);

    placeMote(dust, vec(0, 0, -1_100), frameFor());
    const gone = rgbaOf(dust.points, 0);
    expect(gone.a).toBe(0);
    expect(gone.r).toBe(0);
    expect(gone.g).toBe(0);
    expect(gone.b).toBe(0);
  });

  it("draws no point for a non-finite or non-positive drawing-buffer width", () => {
    for (const width of [0, -5, Number.NaN, Infinity]) {
      const dust = createDust();
      placeMote(
        dust,
        vec(0, 0, -300),
        frameFor({ drawingBufferWidthPx: width }),
      );
      const rgba = rgbaOf(dust.points, 0);
      expect(rgba).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    }
  });

  it("draws nothing as built, and the mote at 300 m at alpha 1 after one valid frame", () => {
    const dust = createDust();
    const colours = dust.points.geometry.getAttribute("color");
    expect(colours.count).toBe(800);
    for (let vertex = 0; vertex < colours.count; vertex += 1) {
      expect(colours.getW(vertex)).toBe(0);
    }
    placeMote(dust, vec(0, 0, -300), frameFor());
    expect(rgbaOf(dust.points, 0).a).toBeCloseTo(1, 6);
  });

  it("fades a mote behind the camera by its own clip length too", () => {
    const dust = createDust();
    placeMote(dust, vec(0, 0, 900), frameFor());
    expect(rgbaOf(dust.points, 0).a).toBe(0);
  });

  it("draws every point at one CSS pixel at any drawing-buffer width (G-22.3-1)", () => {
    // Three multiplies the material size by the renderer's pixel ratio, so
    // size 1 without attenuation is one CSS pixel.
    const dust = createDust();
    for (const width of [800, 1280, 1920, 2560, 3840, 0, Number.NaN]) {
      dust.update(vec(0, 0, -3), frameFor({ drawingBufferWidthPx: width }));
      expect(dust.points.visible).toBe(true);
      expect(dust.points.material.size).toBe(1);
      expect(dust.points.material.sizeAttenuation).toBe(false);
    }
  });

  it("blends premultiplied colour without writing depth (rule P)", () => {
    const dust = createDust();
    for (const material of [dust.points.material, dust.lines.material]) {
      expect(material.blending).toBe(THREE.CustomBlending);
      expect(material.blendSrc).toBe(THREE.OneFactor);
      expect(material.blendDst).toBe(THREE.OneMinusSrcAlphaFactor);
      expect(material.premultipliedAlpha).toBe(false);
      expect(material.vertexColors).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(material.transparent).toBe(true);
    }
  });
});

/** Both ends of mote 0's line segment. */
function segmentOf(dust: Dust): { head: Vec3; tail: Vec3 } {
  const positions = dust.lines.geometry.getAttribute("position");
  return {
    head: vec(positions.getX(0), positions.getY(0), positions.getZ(0)),
    tail: vec(positions.getX(1), positions.getY(1), positions.getZ(1)),
  };
}

/** Copies of the visible child's position and colour buffers. */
function snapshot(dust: Dust): { positions: number[]; colours: number[] } {
  const child = dust.lines.visible ? dust.lines : dust.points;
  return {
    positions: Array.from(child.geometry.getAttribute("position").array),
    colours: Array.from(child.geometry.getAttribute("color").array),
  };
}

describe("dust warp lines at hyperspeed (DustEntity.m:246-249, 288-294)", () => {
  it("draws lines and hides the points above the maximum speed", () => {
    const dust = createDust();
    dust.update(
      vec(0, 0, -3),
      frameFor({ atHyperspeed: true, velocity: vec(0, 0, -11_200) }),
    );
    expect(dust.lines).toBeInstanceOf(THREE.LineSegments);
    expect(dust.lines.visible).toBe(true);
    expect(dust.points.visible).toBe(false);
    expect(dust.lines.geometry.drawRange.count).toBe(1_200);
    expect(dust.lines.geometry.getAttribute("position").count).toBe(1_200);
  });

  it("runs each line from the mote to the mote minus velocity / factor: 350 m at factor 32", () => {
    const dust = createDust();
    placeMote(
      dust,
      vec(10, -20, -300),
      frameFor({
        atHyperspeed: true,
        velocity: vec(0, 0, -11_200),
        hyperspeedFactor: 32,
      }),
    );
    const { head, tail } = segmentOf(dust);
    expect(head).toEqual(vec(10, -20, -300));
    expect(tail.x).toBeCloseTo(10, 4);
    expect(tail.y).toBeCloseTo(-20, 4);
    expect(tail.z).toBeCloseTo(50, 4);
  });

  it("keeps a maximum-speed-long line at factor 1024", () => {
    const dust = createDust();
    placeMote(
      dust,
      vec(0, 0, -300),
      frameFor({
        atHyperspeed: true,
        velocity: vec(0, 0, -358_400),
        hyperspeedFactor: 1_024,
      }),
    );
    const { head, tail } = segmentOf(dust);
    expect(tail.z - head.z).toBeCloseTo(350, 4);
    expect(tail.x).toBe(head.x);
    expect(tail.y).toBe(head.y);
  });

  it("fades each end of a line by its own clip position", () => {
    const dust = createDust();
    // Head 300 m ahead, tail 1000 m further out along -z.
    placeMote(
      dust,
      vec(0, 0, -300),
      frameFor({
        atHyperspeed: true,
        velocity: vec(0, 0, 32_000),
        hyperspeedFactor: 32,
      }),
    );
    const intensity = dustLineIntensity(1920);
    const head = rgbaOf(dust.lines, 0);
    const tail = rgbaOf(dust.lines, 1);
    expect(head.a).toBeCloseTo(intensity, 6);
    expect(head.b).toBeCloseTo(DUST_COLOUR.b * intensity, 6);
    expect(tail.a).toBe(0);
    expect(tail.b).toBe(0);
  });

  it("carries Oolite's line width times intensity on one pixel", () => {
    // Oolite draws 1 px at 0.5, 1 px at 0.8, 2 px at 0.6 and 3 px at 0.8.
    expect(dustLineIntensity(800)).toBe(0.5);
    expect(dustLineIntensity(1280)).toBe(0.8);
    expect(dustLineIntensity(1920)).toBe(1);
    expect(dustLineIntensity(3840)).toBe(1);
    expect(dustLineIntensity(0)).toBe(0);
    expect(dustLineIntensity(Number.NaN)).toBe(0);

    const dust = createDust();
    placeMote(
      dust,
      vec(0, 0, -axisDistanceForClipLength(750)),
      frameFor({
        atHyperspeed: true,
        velocity: vec(0, 0, -100),
        drawingBufferWidthPx: 1280,
      }),
    );
    expect(rgbaOf(dust.lines, 0).a).toBeCloseTo(0.5 * 0.8, 5);
  });

  it("writes only finite values for a non-finite velocity, factor or view width", () => {
    const dust = createDust();
    for (const frame of [
      frameFor({ atHyperspeed: true, velocity: vec(Number.NaN, 1, -500) }),
      frameFor({
        atHyperspeed: true,
        velocity: vec(Infinity, -Infinity, -500),
      }),
      frameFor({ atHyperspeed: true, hyperspeedFactor: Number.NaN }),
      frameFor({ atHyperspeed: true, hyperspeedFactor: 0 }),
      frameFor({ atHyperspeed: true, drawingBufferWidthPx: Infinity }),
      frameFor({ drawingBufferWidthPx: Number.NaN }),
    ]) {
      dust.update(vec(Number.NaN, 5, Infinity), frame);
      for (const child of [dust.points, dust.lines]) {
        for (const name of ["position", "color"]) {
          for (const value of child.geometry.getAttribute(name).array) {
            expect(Number.isFinite(value)).toBe(true);
          }
        }
      }
      expect(Number.isFinite(dust.points.material.size)).toBe(true);
    }
  });

  it("counts a factor below 1 as 1 and a non-finite velocity component as 0", () => {
    const dust = createDust();
    placeMote(
      dust,
      vec(0, 0, -300),
      frameFor({
        atHyperspeed: true,
        velocity: vec(Number.NaN, 0, -40),
        hyperspeedFactor: 0.25,
      }),
    );
    const { tail } = segmentOf(dust);
    expect(tail.x).toBe(0);
    expect(tail.z).toBeCloseTo(-260, 4);
  });
});

describe("dust still frames (todo 2026-11-24-dust-streaks-while-paused)", () => {
  it("leaves the points unchanged on a repeated still frame", () => {
    const dust = createDust();
    const frame = frameFor({ velocity: vec(0, 0, -350) });
    dust.update(vec(0, 0, -5), frame);
    const before = snapshot(dust);
    dust.update(vec(0, 0, 0), frame);
    dust.update(vec(0, 0, 0), frame);
    expect(dust.points.visible).toBe(true);
    expect(snapshot(dust)).toEqual(before);
  });

  it("leaves the lines unchanged on a repeated still frame, along the motion", () => {
    const dust = createDust();
    const frame = frameFor({
      atHyperspeed: true,
      velocity: vec(0, 0, -11_200),
    });
    dust.update(vec(0, 0, -500), frame);
    const before = snapshot(dust);
    dust.update(vec(0, 0, 0), frame);
    dust.update(vec(0, 0, 0), frame);
    expect(dust.lines.visible).toBe(true);
    expect(snapshot(dust)).toEqual(before);
    // Every line lies along the velocity: no random-axis streaks.
    const positions = dust.lines.geometry.getAttribute("position");
    for (let mote = 0; mote < DUST_WARP_COUNT; mote += 1) {
      expect(positions.getX(2 * mote + 1)).toBe(positions.getX(2 * mote));
      expect(positions.getY(2 * mote + 1)).toBe(positions.getY(2 * mote));
      expect(
        positions.getZ(2 * mote + 1) - positions.getZ(2 * mote),
      ).toBeCloseTo(350, 2);
    }
  });

  it("draws still points, not streaks, with zero motion and a zero delta", () => {
    const dust = createDust();
    dust.update(vec(0, 0, 0), frameFor({ velocity: vec(0, 0, 0) }));
    expect(dust.points.visible).toBe(true);
    expect(dust.lines.visible).toBe(false);
  });
});

/** The compiled galaxy-0 system records, read from the committed bytes. */
const galaxyZero = JSON.parse(
  readFileSync(
    new URL("../../src/content/generated/systems/g0.json", import.meta.url),
    "utf8",
  ),
) as { name: string; sun_color: number[] }[];

function sunColourOf(name: string): readonly number[] {
  const found = galaxyZero.filter((record) => record.name === name);
  const [only] = found;
  if (found.length !== 1 || only === undefined) {
    throw new Error(
      `g0.json has ${String(found.length)} systems named ${name}`,
    );
  }
  return only.sun_color;
}

function expectRgb(actual: readonly number[], expected: readonly number[]) {
  expect(actual).toHaveLength(3);
  for (const [index, value] of expected.entries()) {
    expect(Math.abs((actual[index] ?? Number.NaN) - value)).toBeLessThan(1e-6);
  }
}

describe("dust colour (Universe.m:1413-1428, DustEntity.m:304-307)", () => {
  it("is 0.5 x the system's sun colour + 0.5: Lave, Oresri, Isence and Biramabi", () => {
    // The plan's hand values from the compiled `sun_color` of each record.
    expectRgb(dustSunlitColourFor(sunColourOf("Lave")), [1, 1, 1]);
    expectRgb(
      dustSunlitColourFor(sunColourOf("Oresri")),
      [0.904602, 0.835714, 0.60999],
    );
    expectRgb(
      dustSunlitColourFor(sunColourOf("Isence")),
      [0.905784, 0.858792, 0.618818],
    );
    expectRgb(
      dustSunlitColourFor(sunColourOf("Biramabi")),
      [0.604708, 0.872367, 0.911209],
    );
  });

  it("counts a non-finite component as 1 and clamps to [0, 1] first", () => {
    expectRgb(dustSunlitColourFor([Number.NaN, -2, 3, 0.5]), [1, 0.5, 1]);
    expectRgb(dustSunlitColourFor([]), [1, 1, 1]);
  });

  it("is the sunlit colour while sunlit, and in shadow the ambient colour raised to 0.4 of the sunlit one", () => {
    const sunlit = [0.6, 0.87, 0.91] as const;
    const ambient = [0.05, 0.06, 0.07] as const;
    expect(DUST_SHADOW_FLOOR).toBe(0.4);
    expect(dustColourFor(true, sunlit, ambient)).toEqual(sunlit);
    const shaded = dustColourFor(false, sunlit, ambient);
    expect(shaded[0]).toBeCloseTo(0.24, 12);
    expect(shaded[1]).toBeCloseTo(0.348, 12);
    expect(shaded[2]).toBeCloseTo(0.364, 12);
  });

  it("keeps an ambient channel brighter than the floor in shadow", () => {
    const sunlit = [0.6, 0.6, 0.6] as const;
    const ambient = [0.5, 0.1, 0.1] as const;
    const shaded = dustColourFor(false, sunlit, ambient);
    expect(shaded[0]).toBe(0.5);
    expect(shaded[1]).toBeCloseTo(0.24, 12);
    expect(shaded[2]).toBeCloseTo(0.24, 12);
  });

  /**
   * Mote 0 at 300 m (alpha 1 at width 800), mote 1 where its fade is 0.5, in
   * both the point and the warp-line field.
   */
  function twoMotes(): Dust {
    const dust = createDust();
    const motes = [0, 0, -300, 0, 0, -axisDistanceForClipLength(750)];
    dust.positions.set(motes);
    dust.warpPositions.set(motes);
    return dust;
  }

  it("writes the new colour premultiplied into every vertex on the next update, at alpha 1 and 0.5", () => {
    const dust = twoMotes();
    const colour = [0.604708, 0.872367, 0.911209] as const;
    dust.setColour(colour);
    dust.update(vec(0, 0, 0), frameFor({ drawingBufferWidthPx: 800 }));
    const full = rgbaOf(dust.points, 0);
    const half = rgbaOf(dust.points, 1);
    expect(full.a).toBeCloseTo(1, 6);
    expect(full.r).toBeCloseTo(colour[0], 6);
    expect(full.g).toBeCloseTo(colour[1], 6);
    expect(full.b).toBeCloseTo(colour[2], 6);
    expect(half.a).toBeCloseTo(0.5, 5);
    expect(half.r).toBeCloseTo(colour[0] * 0.5, 5);
    expect(half.g).toBeCloseTo(colour[1] * 0.5, 5);
    expect(half.b).toBeCloseTo(colour[2] * 0.5, 5);
  });

  it("writes the colour into the warp lines too", () => {
    const dust = twoMotes();
    dust.setColour([0.2, 0.4, 0.6]);
    dust.update(
      vec(0, 0, 0),
      frameFor({
        atHyperspeed: true,
        velocity: vec(0, 0, -320),
        drawingBufferWidthPx: 1_600,
      }),
    );
    const head = rgbaOf(dust.lines, 0);
    expect(head.a).toBeCloseTo(1, 6);
    expect(head.r).toBeCloseTo(0.2, 6);
    expect(head.g).toBeCloseTo(0.4, 6);
    expect(head.b).toBeCloseTo(0.6, 6);
  });

  it("leaves the colour attribute unchanged on a setColour until the next update (paused)", () => {
    const dust = twoMotes();
    const still = frameFor({ drawingBufferWidthPx: 800 });
    dust.update(vec(0, 0, 0), still);
    const before = snapshot(dust);
    dust.setColour([0.1, 0.2, 0.3]);
    expect(snapshot(dust)).toEqual(before);
    dust.update(vec(0, 0, 0), still);
    const after = rgbaOf(dust.points, 0);
    expect(after.r).toBeCloseTo(0.1, 6);
    expect(after.g).toBeCloseTo(0.2, 6);
    expect(after.b).toBeCloseTo(0.3, 6);
  });

  it("does not write the colour attribute for a colour equal to the stored one", () => {
    const dust = twoMotes();
    const attribute = dust.points.geometry.getAttribute("color");
    if (!(attribute instanceof THREE.BufferAttribute)) {
      throw new Error("the colour attribute is not a BufferAttribute");
    }
    dust.setColour([0.5, 0.5, 0.5]);
    const version = attribute.version;
    dust.setColour([0.5, 0.5, 0.5]);
    expect(attribute.version).toBe(version);
  });
});
