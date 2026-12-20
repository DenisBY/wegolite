// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape capsule's collapse (Phase 32, D-06 amended, D-06b), decided in
 * Node against the layer's instance buffers: an `InstancedBufferGeometry`
 * needs no WebGL context, so the timeline of the approved mockup
 * (`32-EXPLOSION-MOCKUP.md`, `createCollapse`), the sprite cap, the pool, the
 * render-side seed, the reused buffers and the lazy textures are numeric
 * assertions. The expected values come from the mockup's formulas, with its
 * constants written here.
 */

import { describe, expect, it } from "vitest";
import * as THREE from "three";

import {
  COLLAPSE_MAX_SPRITES,
  COLLAPSE_POOL,
  COLLAPSE_SECONDS,
  PINCH,
  createCollapseLayer,
} from "../../src/render/bodies/collapse.js";
import type { CollapseLayer } from "../../src/render/bodies/collapse.js";
import { createExplosionLayer } from "../../src/render/bodies/explosions.js";
import { vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";

/** The mockup's capsule radius, the unit of its sizes. */
const R = 5.9;

// The mockup's sprite kinds.
const BLUR = 0;
const FLASH = 1;
const RING = 5;
const RAYS = 6;
const GLINT = 8;

const FACING = new THREE.Quaternion();
const CAMERA = vec(0, 0, 0);

interface Recorded {
  readonly layer: CollapseLayer;
  readonly urls: string[];
}

function recorded(): Recorded {
  const urls: string[] = [];
  const layer = createCollapseLayer((url) => {
    urls.push(url);
    return new THREE.Texture();
  }, "/base/");
  return { layer, urls };
}

interface Sprite {
  readonly kind: number;
  /** The camera-relative centre. */
  readonly centre: Vec3;
  /** The quad's edge in metres. */
  readonly size: number;
  readonly colour: readonly [number, number, number];
}

function arrayOf(layer: CollapseLayer, name: string): Float32Array {
  const attribute = layer.mesh.geometry.getAttribute(name);
  if (!(attribute instanceof THREE.InstancedBufferAttribute)) {
    throw new Error(`no ${name} attribute`);
  }
  return attribute.array as Float32Array;
}

function instanceCount(layer: CollapseLayer): number {
  const geometry = layer.mesh.geometry;
  if (!(geometry instanceof THREE.InstancedBufferGeometry)) {
    throw new Error("not an instanced geometry");
  }
  return geometry.instanceCount;
}

/** The sprites the mesh draws now. */
function sprites(layer: CollapseLayer): Sprite[] {
  const centres = arrayOf(layer, "iCentre");
  const rights = arrayOf(layer, "iRight");
  const colours = arrayOf(layer, "iColour");
  const shapes = arrayOf(layer, "iShape");
  const out: Sprite[] = [];
  for (let i = 0; i < instanceCount(layer); i += 1) {
    out.push({
      kind: shapes[i * 4] ?? -1,
      centre: vec(
        centres[i * 3] ?? 0,
        centres[i * 3 + 1] ?? 0,
        centres[i * 3 + 2] ?? 0,
      ),
      size:
        2 *
        Math.hypot(
          rights[i * 3] ?? 0,
          rights[i * 3 + 1] ?? 0,
          rights[i * 3 + 2] ?? 0,
        ),
      colour: [
        colours[i * 3] ?? 0,
        colours[i * 3 + 1] ?? 0,
        colours[i * 3 + 2] ?? 0,
      ],
    });
  }
  return out;
}

function kinds(layer: CollapseLayer): number[] {
  return sprites(layer)
    .map((sprite) => sprite.kind)
    .sort((a, b) => a - b);
}

function ofKind(layer: CollapseLayer, kind: number): Sprite[] {
  return sprites(layer).filter((sprite) => sprite.kind === kind);
}

const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

/** A ring sprite's radius: the ring sits at 0.75 of the quad's half edge. */
function ringRadius(sprite: Sprite): number {
  return (sprite.size / 2) * 0.75;
}

describe("createCollapseLayer: the timeline of the approved mockup", () => {
  const T0 = 3;

  it("draws only the pinch, the glow and the falling ring, 40 ms after the death", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), T0);
    layer.update(CAMERA, FACING, T0 + 0.04);
    expect(kinds(layer)).toEqual([BLUR, RING]);
    const u = 0.04 / 0.085;
    const [ring] = ofKind(layer, RING);
    const [glow] = ofKind(layer, BLUR);
    expect(ringRadius(ring as Sprite)).toBeCloseTo(R * mix(3.4, 0.5, u * u), 4);
    expect((glow as Sprite).size).toBeCloseTo(R * mix(4.8, 1.6, u * u), 4);
  });

  it("releases the flash, the blur, the rays, the shock ring, the afterglow and 12 motes at 0.1 s, the mesh visible", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), T0);
    layer.update(CAMERA, FACING, T0 + 0.1);
    expect(layer.mesh.visible).toBe(true);
    expect(instanceCount(layer)).toBeGreaterThan(0);
    expect(kinds(layer)).toEqual([
      BLUR,
      BLUR,
      FLASH,
      RING,
      RAYS,
      ...Array<number>(12).fill(GLINT),
    ]);
    // The flash runs 70 + 70 easeOut(u) metres, u = s / 0.14.
    const s = 0.1 - PINCH;
    const u = s / 0.14;
    const [flash] = ofKind(layer, FLASH);
    expect((flash as Sprite).size).toBeCloseTo(70 + 70 * (1 - (1 - u) ** 3), 4);
    // Its level falls as (1 - u)^2 from the release's, grey throughout (the
    // tone gain scales the level, tests/render/collapse-tone.test.ts).
    const peak = recorded().layer;
    peak.add(vec(0, 0, 0), T0);
    peak.update(CAMERA, FACING, T0 + PINCH + 1e-9);
    const [released] = ofKind(peak, FLASH);
    const level = (released as Sprite).colour[0];
    expect((flash as Sprite).colour).toEqual([
      expect.closeTo(level * (1 - u) ** 2, 5),
      expect.closeTo(level * (1 - u) ** 2, 5),
      expect.closeTo(level * (1 - u) ** 2, 5),
    ]);
    // The rays span 15 capsule radii.
    expect((ofKind(layer, RAYS)[0] as Sprite).size).toBeCloseTo(15 * R, 4);
  });

  it("keeps the echo ring until 0.7 s after the pinch and drops it after", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), T0);
    // The echo ring alone of the rings; the shock ring ended at 0.5 s.
    layer.update(CAMERA, FACING, T0 + PINCH + 0.7 - 0.025);
    expect(ofKind(layer, RING)).toHaveLength(1);
    layer.update(CAMERA, FACING, T0 + PINCH + 0.7 + 0.005);
    expect(ofKind(layer, RING)).toHaveLength(0);
    // The afterglow and the motes remain.
    expect(ofKind(layer, BLUR)).toHaveLength(1);
    expect(ofKind(layer, GLINT).length).toBeGreaterThan(0);
  });

  it("draws nothing at 1.7 s: no instances and a hidden mesh", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), T0);
    layer.update(CAMERA, FACING, T0 + 0.5);
    expect(layer.mesh.visible).toBe(true);
    layer.update(CAMERA, FACING, T0 + COLLAPSE_SECONDS);
    expect(instanceCount(layer)).toBe(0);
    expect(layer.mesh.visible).toBe(false);
    expect(COLLAPSE_SECONDS).toBe(1.7);
  });

  it("drifts its centre with the dead capsule's velocity", () => {
    const { layer } = recorded();
    layer.add(vec(10, 20, 30), T0, vec(0, 0, 40));
    layer.update(vec(1, 1, 1), FACING, T0 + 0.1);
    const [flash] = ofKind(layer, FLASH);
    expect((flash as Sprite).centre.x).toBeCloseTo(9, 4);
    expect((flash as Sprite).centre.y).toBeCloseTo(19, 4);
    expect((flash as Sprite).centre.z).toBeCloseTo(29 + 40 * 0.1, 3);
  });
});

describe("createCollapseLayer: the sprite cap and the pool (T-32-08)", () => {
  it(`never draws more than ${String(COLLAPSE_MAX_SPRITES)} sprites for one collapse`, () => {
    expect(COLLAPSE_MAX_SPRITES).toBe(18);
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 0);
    let most = 0;
    for (let t = 0; t <= 1.8; t += 0.001) {
      layer.update(CAMERA, FACING, t);
      most = Math.max(most, instanceCount(layer));
    }
    expect(most).toBe(COLLAPSE_MAX_SPRITES);
  });

  it("draws at most 36 sprites for two concurrent collapses, in one mesh", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 0);
    layer.add(vec(500, 0, 0), 0);
    let most = 0;
    for (let t = 0; t <= 1.8; t += 0.001) {
      layer.update(CAMERA, FACING, t);
      most = Math.max(most, instanceCount(layer));
    }
    expect(most).toBe(2 * COLLAPSE_MAX_SPRITES);
  });

  it("replaces the oldest collapse past the pool, never throwing", () => {
    const { layer } = recorded();
    for (let i = 0; i <= COLLAPSE_POOL; i += 1) {
      expect(() => {
        layer.add(vec(i * 10_000, 0, 0), i * 0.001);
      }).not.toThrow();
    }
    layer.update(CAMERA, FACING, 0.1 + COLLAPSE_POOL * 0.001);
    const flashes = ofKind(layer, FLASH).map((sprite) =>
      Math.round(sprite.centre.x / 10_000),
    );
    expect(flashes.sort((a, b) => a - b)).toEqual(
      Array.from({ length: COLLAPSE_POOL }, (_, i) => i + 1),
    );
    expect(instanceCount(layer)).toBeLessThanOrEqual(
      COLLAPSE_POOL * COLLAPSE_MAX_SPRITES,
    );
  });
});

describe("createCollapseLayer: render-side randomness seeded by the event position", () => {
  function moteOffsets(position: Vec3): number[] {
    const { layer } = recorded();
    layer.add(position, 0);
    layer.update(CAMERA, FACING, 0.6);
    return ofKind(layer, GLINT).flatMap((sprite) => [
      sprite.centre.x - position.x,
      sprite.centre.y - position.y,
      sprite.centre.z - position.z,
      sprite.size,
    ]);
  }

  it("gives the same mote directions, speeds and lives for the same position", () => {
    const first = moteOffsets(vec(1234.5, -77, 9001));
    expect(first.length).toBeGreaterThan(0);
    expect(moteOffsets(vec(1234.5, -77, 9001))).toEqual(first);
  });

  it("gives others for another position", () => {
    const first = moteOffsets(vec(1234.5, -77, 9001));
    const other = moteOffsets(vec(1234.5, -77, 9002));
    expect(other).not.toEqual(first);
  });
});

describe("createCollapseLayer: reused buffers", () => {
  it("keeps the same instance arrays over 600 updates", () => {
    const { layer } = recorded();
    const names = ["iCentre", "iRight", "iUp", "iColour", "iShape"];
    const before = names.map((name) => arrayOf(layer, name));
    for (let frame = 0; frame < 600; frame += 1) {
      if (frame % 60 === 0) layer.add(vec(frame, 0, 0), frame / 60);
      layer.update(CAMERA, FACING, frame / 60);
    }
    expect(names.map((name) => arrayOf(layer, name))).toEqual(before);
    names.forEach((name, i) => {
      expect(arrayOf(layer, name)).toBe(before[i]);
    });
  });
});

describe("createCollapseLayer: one shader material, additive, tone-mapped", () => {
  it("draws with one additive ShaderMaterial without depth test or writes", () => {
    const { layer } = recorded();
    const material = layer.mesh.material;
    expect(material).toBeInstanceOf(THREE.ShaderMaterial);
    const shader = material as THREE.ShaderMaterial;
    expect(shader.blending).toBe(THREE.AdditiveBlending);
    expect(shader.depthTest).toBe(false);
    expect(shader.depthWrite).toBe(false);
    expect(shader.toneMapped).toBe(true);
    expect(layer.mesh.frustumCulled).toBe(false);
  });
});

describe("createCollapseLayer: lazy textures", () => {
  it("requests nothing until the first collapse, then the blur and flash textures once", () => {
    const { layer, urls } = recorded();
    layer.update(CAMERA, FACING, 1);
    expect(urls).toEqual([]);
    layer.add(vec(0, 0, 0), 1);
    expect(urls).toEqual([
      "/base/textures/oolite-particle-blur.png",
      "/base/textures/oolite-particle-flash.png",
    ]);
    layer.add(vec(1, 0, 0), 1);
    layer.update(CAMERA, FACING, 1.1);
    expect(urls).toHaveLength(2);
  });

  it("shares the flash texture with the explosion layer's own", () => {
    const urls: string[] = [];
    const layer = createExplosionLayer((url) => {
      urls.push(url);
      return new THREE.Texture();
    }, "/base/");
    layer.add(
      vec(0, 0, 0),
      10,
      {
        alpha: 0.85,
        brightness: 1,
        colorOrder: "rgb",
        count: 25,
        duration: 1.5,
        growthRate: 1.5,
        size: 2.5,
        spread: 1,
        texture: "oolite-particle-cloud2.png",
      },
      1,
    );
    layer.addCollapse(vec(0, 0, 0), 1);
    expect(urls).toEqual([
      "/base/textures/oolite-particle-cloud2.png",
      "/base/textures/oolite-particle-flash.png",
      "/base/textures/oolite-particle-blur.png",
    ]);
  });
});

describe("the explosion layer drives the collapse", () => {
  it("draws the collapse under its root, and clear hides it", () => {
    const layer = createExplosionLayer(() => new THREE.Texture(), "/");
    const mesh = layer.root.getObjectByName("explosionCollapse");
    expect(mesh).toBeInstanceOf(THREE.Mesh);
    layer.addCollapse(vec(0, 0, 0), 2, { velocity: vec(0, 0, 0) });
    layer.update(CAMERA, FACING, 2.1);
    expect(mesh?.visible).toBe(true);
    layer.clear();
    expect(mesh?.visible).toBe(false);
    layer.update(CAMERA, FACING, 2.2);
    expect(mesh?.visible).toBe(false);
  });
});
