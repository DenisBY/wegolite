// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's dust field (D-04, FLGT-04, Phase 22.3 WORLD-27, FIDELITY E-224).
 *
 * Pure numeric assertions in Node on the field's buffers: the field wraps
 * inside its box for any camera delta, each vertex fades by the length of its
 * own clip-space position (`oolite-dust.vertex:63, 73-74`), the colour is
 * premultiplied (rule P), and the points take Oolite's size in drawing-buffer
 * pixels (`DustEntity.m:282-286`).
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  createDust,
  DUST_DEFAULT_BOX,
  DUST_DEFAULT_COUNT,
  DUST_MAX_COUNT,
  dustFadeFor,
  dustPointSize,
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
  readonly pixelRatio?: number;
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
    pixelRatio: options.pixelRatio ?? 1,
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
function placeMote(dust: Dust, position: Vec3, frame: DustFrame): void {
  dust.positions[0] = position.x;
  dust.positions[1] = position.y;
  dust.positions[2] = position.z;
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

/** Today's dust colour in the working space (plan 22.3-12 ports Oolite's). */
const DUST_COLOUR = new THREE.Color(0xbfe3ff);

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

  it("falls back to Oolite's 2000 m box for an invalid size", () => {
    expect(DUST_DEFAULT_BOX).toBe(2_000);
    expect(wrapDustCoordinate(1_010, 0)).toBeCloseTo(-990, 9);
    expect(wrapDustCoordinate(10, Number.NaN)).toBe(10);
  });
});

describe("dust field", () => {
  it("is Oolite's 600 motes in a 2000 m box, preallocated", () => {
    const dust = createDust();
    expect(DUST_DEFAULT_COUNT).toBe(600);
    expect(dust.count).toBe(600);
    expect(dust.box).toBe(2_000);
    expect(dust.positions).toHaveLength(600 * 3);
    for (const value of dust.positions) {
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
    const delta = vec(10_000.5, -7_300.25, 2_000_123);
    dust.update(delta, frameFor());

    for (let index = 0; index < dust.count; index += 1) {
      const offset = index * 3;
      const expected = [
        wrapDustCoordinate((before[offset] ?? 0) - delta.x, 2_000),
        wrapDustCoordinate((before[offset + 1] ?? 0) - delta.y, 2_000),
        wrapDustCoordinate((before[offset + 2] ?? 0) - delta.z, 2_000),
      ];
      for (const [axis, value] of expected.entries()) {
        const actual = dust.positions[offset + axis] ?? NaN;
        expect(actual).toBeCloseTo(value, 2);
        expect(actual).toBeGreaterThanOrEqual(-1_000);
        expect(actual).toBeLessThan(1_000);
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

describe("dust points in ordinary flight (DustEntity.m:282-286)", () => {
  it("draws the 600 motes as points, the lines hidden", () => {
    const dust = createDust();
    dust.update(vec(0, 0, -3), frameFor());
    expect(dust.object).toBeInstanceOf(THREE.Group);
    expect(dust.object.name).toBe("dust");
    expect(dust.points).toBeInstanceOf(THREE.Points);
    expect(dust.points.visible).toBe(true);
    expect(dust.lines.visible).toBe(false);
    expect(dust.points.geometry.drawRange.start).toBe(0);
    expect(dust.points.geometry.drawRange.count).toBe(600);
    expect(dust.points.geometry.getAttribute("position").count).toBe(600);
  });

  it("gives a mote on the view axis at 300 m the full intensity, premultiplied", () => {
    const dust = createDust();
    placeMote(dust, vec(0, 0, -300), frameFor());
    const { intensity } = dustPointSize(1920);
    const rgba = rgbaOf(dust.points, 0);
    expect(rgba.a).toBeCloseTo(intensity, 6);
    expect(rgba.r).toBeCloseTo(DUST_COLOUR.r * intensity, 6);
    expect(rgba.g).toBeCloseTo(DUST_COLOUR.g * intensity, 6);
    expect(rgba.b).toBeCloseTo(DUST_COLOUR.b * intensity, 6);
  });

  it("halves the alpha where the clip length is 750 and clears it at 1100 m", () => {
    const dust = createDust();
    const { intensity } = dustPointSize(1920);
    // 2 - 750 x 0.002 = 0.5.
    placeMote(dust, vec(0, 0, -axisDistanceForClipLength(750)), frameFor());
    const half = rgbaOf(dust.points, 0);
    expect(half.a).toBeCloseTo(0.5 * intensity, 5);
    expect(half.g).toBeCloseTo(DUST_COLOUR.g * 0.5 * intensity, 5);

    placeMote(dust, vec(0, 0, -1_100), frameFor());
    const gone = rgbaOf(dust.points, 0);
    expect(gone.a).toBe(0);
    expect(gone.r).toBe(0);
  });

  it("fades a mote behind the camera by its own clip length too", () => {
    const dust = createDust();
    placeMote(dust, vec(0, 0, 900), frameFor());
    expect(rgbaOf(dust.points, 0).a).toBe(0);
  });

  it("sizes the points in drawing-buffer pixels as Oolite does", () => {
    expect(dustPointSize(1920)).toEqual({ size: 3, intensity: 0.8 });
    expect(dustPointSize(3840)).toEqual({ size: 5, intensity: 0.96 });
    expect(dustPointSize(800)).toEqual({ size: 1, intensity: 1 });
    expect(dustPointSize(0)).toEqual({ size: 1, intensity: 0 });
    expect(dustPointSize(Number.NaN)).toEqual({ size: 1, intensity: 0 });
    expect(dustPointSize(-5)).toEqual({ size: 1, intensity: 0 });
  });

  it("divides the material size by the pixel ratio, which Three multiplies back", () => {
    const dust = createDust();
    dust.update(
      vec(0, 0, 0),
      frameFor({ drawingBufferWidthPx: 3840, pixelRatio: 2 }),
    );
    expect(dust.points.material.size).toBe(2.5);
    expect(dust.points.material.sizeAttenuation).toBe(false);
    dust.update(vec(0, 0, 0), frameFor({ drawingBufferWidthPx: 1920 }));
    expect(dust.points.material.size).toBe(3);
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
