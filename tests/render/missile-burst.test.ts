// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's explosion (Phase 35, D-06 to D-08), decided in Node against
 * the layer's instance buffers, as the capsule's collapse is
 * (`collapse.test.ts`): an `InstancedBufferGeometry` needs no WebGL context, so
 * the timeline of the approved mockup (`35-EXPLOSION-MOCKUP.md`,
 * `createFireballDetonation` and `createFireballBreakup`), the sprite caps, the
 * fixed centre, the two looks, the pool, the render-side seed, the reused
 * buffers and the lazy textures are numeric assertions. The expected values
 * come from the mockup's formulas, with its constants written here.
 */

import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { createExplosionLayer } from "../../src/render/bodies/explosions.js";
import type { ExplosionLayer } from "../../src/render/bodies/explosions.js";
import {
  BREAKUP_LIFE_S,
  DETONATION_LIFE_S,
  MISSILE_BURST_MAX_SPRITES,
  MISSILE_BURST_MIN_HALF_EXTENT_PX,
  MISSILE_BURST_POOL,
  createMissileBurstLayer,
} from "../../src/render/bodies/missile-burst.js";
import type {
  MissileBurstLayer,
  MissileBurstLook,
} from "../../src/render/bodies/missile-burst.js";
import { vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";

// The mockup's sprite kinds.
const BLUR = 0;
const FLASH = 1;
const FIRE = 3;
const STREAK = 4;
const GLINT = 8;

/** The most sprites of a break-up: 1 light, 3 puffs, 6 scraps, 6 flakes. */
const BREAKUP_MAX = 16;

const FACING = new THREE.Quaternion();
const ORIGIN = vec(0, 0, 0);
const AHEAD = vec(0, 0, -1);
const T0 = 3;

/** 20 bursts at fixed positions, each flying another way. */
const CASES = Array.from({ length: 20 }, (_, i) => ({
  position: vec(137.5 * i - 900, 41.25 * i, -73 * i * i),
  forward: vec(Math.cos(i), Math.sin(2.4 * i), Math.sin(i) - 0.3),
}));

interface Recorded {
  readonly layer: MissileBurstLayer;
  readonly urls: string[];
}

function recorded(seed?: (position: Vec3) => number): Recorded {
  const urls: string[] = [];
  const layer = createMissileBurstLayer(
    (url) => {
      urls.push(url);
      return new THREE.Texture();
    },
    "/base/",
    seed,
  );
  return { layer, urls };
}

interface Sprite {
  readonly kind: number;
  /** The camera-relative centre. */
  readonly centre: Vec3;
  /** The quad's first edge in metres. */
  readonly length: number;
  /** The quad's second edge in metres. */
  readonly width: number;
}

const ATTRIBUTES = ["iCentre", "iRight", "iUp", "iColour", "iShape"] as const;

function arrayOf(layer: MissileBurstLayer, name: string): Float32Array {
  const attribute = layer.mesh.geometry.getAttribute(name);
  if (!(attribute instanceof THREE.InstancedBufferAttribute)) {
    throw new Error(`no ${name} attribute`);
  }
  return attribute.array as Float32Array;
}

function instanceCount(layer: MissileBurstLayer): number {
  const geometry = layer.mesh.geometry;
  if (!(geometry instanceof THREE.InstancedBufferGeometry)) {
    throw new Error("not an instanced geometry");
  }
  return geometry.instanceCount;
}

/** The sprites the mesh draws now, in emit order. */
function sprites(layer: MissileBurstLayer): Sprite[] {
  const at3 = (array: Float32Array, i: number): Vec3 =>
    vec(array[i * 3] ?? 0, array[i * 3 + 1] ?? 0, array[i * 3 + 2] ?? 0);
  const edge = (v: Vec3): number => 2 * Math.hypot(v.x, v.y, v.z);
  const centres = arrayOf(layer, "iCentre");
  const rights = arrayOf(layer, "iRight");
  const ups = arrayOf(layer, "iUp");
  const shapes = arrayOf(layer, "iShape");
  return Array.from({ length: instanceCount(layer) }, (_, i) => ({
    kind: shapes[i * 4] ?? -1,
    centre: at3(centres, i),
    length: edge(at3(rights, i)),
    width: edge(at3(ups, i)),
  }));
}

/** The sprites of one burst added at T0, `t` seconds later, seen from the world's origin. */
function burstAt(
  look: MissileBurstLook,
  t: number,
  position: Vec3 = ORIGIN,
  forward: Vec3 = AHEAD,
  seed?: (position: Vec3) => number,
): Sprite[] {
  const { layer } = recorded(seed);
  layer.add(position, forward, look, T0);
  layer.update(ORIGIN, FACING, T0 + t);
  return sprites(layer);
}

function countOf(list: readonly Sprite[], kind: number): number {
  return list.filter((sprite) => sprite.kind === kind).length;
}

/** How far along `forward` the sprite sits, in metres from `position`. */
function along(sprite: Sprite, position: Vec3, forward: Vec3): number {
  const length = Math.hypot(forward.x, forward.y, forward.z);
  return (
    ((sprite.centre.x - position.x) * forward.x +
      (sprite.centre.y - position.y) * forward.y +
      (sprite.centre.z - position.z) * forward.z) /
    length
  );
}

const easeOut = (u: number): number => 1 - (1 - u) ** 3;

describe("createMissileBurstLayer: the detonation's timeline", () => {
  it("draws the flash, the core, the light, 9 puffs, 6 shards and 14 sparks at 0.05 s, in the mockup's sizes", () => {
    const list = burstAt("detonation", 0.05);
    expect(countOf(list, FLASH)).toBe(1);
    expect(countOf(list, BLUR)).toBe(2);
    expect(countOf(list, FIRE)).toBe(9);
    // Shards are 6 to 8.5 m wide, sparks 3.4 m.
    const streaks = list.filter((sprite) => sprite.kind === STREAK);
    expect(streaks.filter((sprite) => sprite.width > 5.9)).toHaveLength(6);
    expect(
      streaks.filter((sprite) => Math.abs(sprite.width - 3.4) < 1e-4),
    ).toHaveLength(14);
    expect(list).toHaveLength(1 + 2 + 9 + 6 + 14);

    const [flash] = list.filter((sprite) => sprite.kind === FLASH);
    expect(flash?.length).toBeCloseTo(190 + 110 * easeOut(0.05 / 0.16), 3);
    const glows = list
      .filter((sprite) => sprite.kind === BLUR)
      .map((sprite) => sprite.length);
    expect(glows).toEqual([
      expect.closeTo(64 + 36 * easeOut(0.05 / 0.22), 3),
      expect.closeTo(92 + 26 * easeOut(0.05), 3),
    ]);
    // The first puff has no reach: it only leans the way the missile flew.
    const [puff] = list.filter((sprite) => sprite.kind === FIRE);
    expect(puff?.centre.z).toBeCloseTo(-7 * easeOut(0.05 / 0.6), 4);
    expect(puff?.length).toBeGreaterThan(46 * 0.75);
  });

  it("ends the flash at 0.16 s, the core at 0.22 s and the light at 1 s, and starts the flakes after 0.2 s", () => {
    expect(countOf(burstAt("detonation", 0.15), FLASH)).toBe(1);
    expect(countOf(burstAt("detonation", 0.16), FLASH)).toBe(0);
    expect(countOf(burstAt("detonation", 0.21), BLUR)).toBe(2);
    expect(countOf(burstAt("detonation", 0.22), BLUR)).toBe(1);
    expect(countOf(burstAt("detonation", 0.95), BLUR)).toBe(1);
    expect(countOf(burstAt("detonation", 1), BLUR)).toBe(0);
    expect(countOf(burstAt("detonation", 0.2), GLINT)).toBe(0);
    expect(countOf(burstAt("detonation", 0.25), GLINT)).toBe(8);
  });

  it("draws nothing at 2.3 s: no instances and a hidden mesh", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, AHEAD, "detonation", T0);
    layer.update(ORIGIN, FACING, T0 + 1);
    expect(layer.mesh.visible).toBe(true);
    layer.update(ORIGIN, FACING, T0 + 2.3 + 1e-9);
    expect(instanceCount(layer)).toBe(0);
    expect(layer.mesh.visible).toBe(false);
    expect(DETONATION_LIFE_S).toBe(2.3);
  });
});

describe("createMissileBurstLayer: the break-up's timeline", () => {
  it("draws the light, 3 puffs, 6 scraps and 6 flakes at 0.1 s, in the mockup's sizes", () => {
    const list = burstAt("breakup", 0.1);
    expect(countOf(list, BLUR)).toBe(1);
    expect(countOf(list, FIRE)).toBe(3);
    expect(countOf(list, STREAK)).toBe(6);
    expect(countOf(list, GLINT)).toBe(6);
    expect(list).toHaveLength(BREAKUP_MAX);
    const [light] = list.filter((sprite) => sprite.kind === BLUR);
    expect(light?.length).toBeCloseTo(24 + 10 * easeOut(0.1 / 0.4), 4);
  });

  it("ends the light at 0.4 s and everything by 1.8 s", () => {
    expect(countOf(burstAt("breakup", 0.39), BLUR)).toBe(1);
    expect(countOf(burstAt("breakup", 0.4), BLUR)).toBe(0);
    const { layer } = recorded();
    layer.add(ORIGIN, AHEAD, "breakup", T0);
    layer.update(ORIGIN, FACING, T0 + 1);
    expect(layer.mesh.visible).toBe(true);
    layer.update(ORIGIN, FACING, T0 + 1.8 + 1e-9);
    expect(instanceCount(layer)).toBe(0);
    expect(layer.mesh.visible).toBe(false);
    expect(BREAKUP_LIFE_S).toBe(1.8);
  });
});

describe("createMissileBurstLayer: the sprite caps (T-35-08)", () => {
  for (const [look, cap] of [
    ["detonation", 40],
    ["breakup", BREAKUP_MAX],
  ] as const) {
    it(`never draws more than ${String(cap)} sprites for one ${look}, at 20 positions`, () => {
      expect(cap).toBeLessThanOrEqual(MISSILE_BURST_MAX_SPRITES);
      for (const { position, forward } of CASES) {
        const { layer } = recorded();
        layer.add(position, forward, look, 0);
        let most = 0;
        for (let step = 0; step <= 240; step += 1) {
          layer.update(ORIGIN, FACING, step / 100);
          most = Math.max(most, instanceCount(layer));
        }
        expect(most).toBeLessThanOrEqual(cap);
        expect(most).toBeGreaterThan(cap - 3);
      }
    });
  }
});

describe("createMissileBurstLayer: the burst stays where it was added (D-06a)", () => {
  const position = vec(120, -40, -300);
  const forward = vec(1, 2, -2);

  it("keeps the flash, the core and the light exactly on the added position for their whole life", () => {
    for (const look of ["detonation", "breakup"] as const) {
      let seen = 0;
      for (let step = 0; step < 100; step += 1) {
        for (const sprite of burstAt(look, step / 100, position, forward)) {
          if (sprite.kind !== FLASH && sprite.kind !== BLUR) continue;
          seen += 1;
          expect(sprite.centre).toEqual(position);
        }
      }
      expect(seen).toBeGreaterThan(30);
    }
  });

  it("draws the same burst 1,000 m away, sprite by sprite, at every moment", () => {
    const seed = (): number => 3501;
    const offset = vec(600, 0, -800);
    const moved = vec(position.x + 600, position.y, position.z - 800);
    for (const look of ["detonation", "breakup"] as const) {
      for (let step = 0; step <= 46; step += 1) {
        const t = step / 20;
        const here = burstAt(look, t, position, forward, seed);
        const there = burstAt(look, t, moved, forward, seed);
        expect(there).toHaveLength(here.length);
        there.forEach((sprite, i) => {
          const from = here[i]?.centre ?? ORIGIN;
          expect(sprite.centre.x - from.x).toBeCloseTo(offset.x, 3);
          expect(sprite.centre.y - from.y).toBeCloseTo(offset.y, 3);
          expect(sprite.centre.z - from.z).toBeCloseTo(offset.z, 3);
        });
      }
    }
  });

  it("subtracts the camera in float64, far from the world's origin", () => {
    const { layer } = recorded();
    layer.add(vec(5e8 + 7, 3, -5e8), AHEAD, "detonation", T0);
    layer.update(vec(5e8, 0, -5e8), FACING, T0 + 0.05);
    const [flash] = sprites(layer).filter((sprite) => sprite.kind === FLASH);
    expect(flash?.centre).toEqual(vec(7, 3, 0));
  });
});

describe("createMissileBurstLayer: the two looks can be told apart (D-07)", () => {
  it("sends every scrap and flake of a break-up forward", () => {
    for (const { position, forward } of CASES) {
      for (const t of [0.5, 1]) {
        const flying = burstAt("breakup", t, position, forward).filter(
          (sprite) => sprite.kind === STREAK || sprite.kind === GLINT,
        );
        expect(flying.length).toBeGreaterThan(0);
        for (const sprite of flying) {
          expect(along(sprite, position, forward)).toBeGreaterThan(0);
        }
      }
    }
  });

  it("gives only the detonation a flash and a core", () => {
    for (const { position, forward } of CASES) {
      const detonation = burstAt("detonation", 0.05, position, forward);
      expect(countOf(detonation, FLASH)).toBe(1);
      expect(countOf(detonation, BLUR)).toBe(2);
      for (let step = 0; step < 40; step += 1) {
        const breakup = burstAt("breakup", step / 100, position, forward);
        expect(countOf(breakup, FLASH)).toBe(0);
        expect(countOf(breakup, BLUR)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("at 1 s leaves 14 to 23 sprites on all sides of a detonation, and 6 to 12 of a break-up, all ahead", () => {
    for (const { position, forward } of CASES) {
      const behind = (sprite: Sprite): boolean =>
        along(sprite, position, forward) < 0;
      const detonation = burstAt("detonation", 1, position, forward);
      expect(detonation.length).toBeGreaterThanOrEqual(14);
      expect(detonation.length).toBeLessThanOrEqual(23);
      expect(detonation.some(behind)).toBe(true);
      const breakup = burstAt("breakup", 1, position, forward);
      expect(breakup.length).toBeGreaterThanOrEqual(6);
      expect(breakup.length).toBeLessThanOrEqual(12);
      expect(breakup.some(behind)).toBe(false);
    }
  });
});

describe("createMissileBurstLayer: the pool (T-35-08)", () => {
  it("draws four detonations of one moment in the one mesh, at most 160 sprites", () => {
    const { layer } = recorded();
    for (let i = 0; i < 4; i += 1) {
      layer.add(vec(i * 500, 0, 0), AHEAD, "detonation", T0);
    }
    let most = 0;
    for (let step = 0; step <= 230; step += 1) {
      layer.update(ORIGIN, FACING, T0 + step / 100);
      most = Math.max(most, instanceCount(layer));
    }
    expect(most).toBeLessThanOrEqual(4 * MISSILE_BURST_MAX_SPRITES);
    layer.update(ORIGIN, FACING, T0 + 0.05);
    expect(layer.mesh.visible).toBe(false); // retired: a burst never comes back
    const again = recorded().layer;
    for (let i = 0; i < 4; i += 1) {
      again.add(vec(i * 500, 0, 0), AHEAD, "detonation", T0);
    }
    again.update(ORIGIN, FACING, T0 + 0.05);
    expect(again.mesh.visible).toBe(true);
    expect(countOf(sprites(again), FLASH)).toBe(4);
  });

  it("replaces the burst that started first with a ninth", () => {
    expect(MISSILE_BURST_POOL).toBe(8);
    const { layer } = recorded();
    for (let i = 0; i <= MISSILE_BURST_POOL; i += 1) {
      layer.add(vec(i * 10_000, 0, 0), AHEAD, "detonation", i * 0.001);
    }
    layer.update(ORIGIN, FACING, 0.05);
    const flashes = sprites(layer)
      .filter((sprite) => sprite.kind === FLASH)
      .map((sprite) => Math.round(sprite.centre.x / 10_000));
    expect(flashes.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("gives an ended break-up's place to the next burst before it replaces a live one", () => {
    const { layer } = recorded();
    for (let i = 0; i < 7; i += 1) {
      layer.add(vec(i * 10_000, 0, 0), AHEAD, "detonation", 0);
    }
    layer.add(vec(70_000, 0, 0), AHEAD, "breakup", 0);
    layer.add(vec(80_000, 0, 0), AHEAD, "detonation", 1.9);
    layer.update(ORIGIN, FACING, 1.95);
    expect(layer.liveCounts()).toEqual({ detonation: 8, breakup: 0 });
  });

  it("counts the live bursts of each look at the last update", () => {
    const { layer } = recorded();
    expect(layer.liveCounts()).toEqual({ detonation: 0, breakup: 0 });
    layer.add(ORIGIN, AHEAD, "detonation", 0);
    layer.add(ORIGIN, AHEAD, "breakup", 0);
    layer.add(ORIGIN, AHEAD, "breakup", 0);
    layer.update(ORIGIN, FACING, 0.1);
    expect(layer.liveCounts()).toEqual({ detonation: 1, breakup: 2 });
    layer.update(ORIGIN, FACING, 2);
    expect(layer.liveCounts()).toEqual({ detonation: 1, breakup: 0 });
    layer.clear();
    expect(layer.liveCounts()).toEqual({ detonation: 0, breakup: 0 });
    expect(layer.mesh.visible).toBe(false);
  });
});

describe("createMissileBurstLayer: render-side randomness seeded by the event position (T-35-10)", () => {
  function picture(position: Vec3, look: MissileBurstLook): number[] {
    const { layer } = recorded();
    layer.add(position, AHEAD, look, 0);
    layer.update(position, FACING, 0.3);
    return ATTRIBUTES.flatMap((name) => [...arrayOf(layer, name)]);
  }

  it("draws the same picture for the same position and direction, and another for another position", () => {
    for (const look of ["detonation", "breakup"] as const) {
      const first = picture(vec(1234.5, -77, 9001), look);
      expect(picture(vec(1234.5, -77, 9001), look)).toEqual(first);
      expect(picture(vec(1234.5, -77, 9002), look)).not.toEqual(first);
    }
  });
});

describe("createMissileBurstLayer: reused buffers", () => {
  it("keeps the same instance arrays over 600 updates with 8 live bursts", () => {
    const { layer } = recorded();
    const before = ATTRIBUTES.map((name) => arrayOf(layer, name));
    for (let frame = 0; frame < 600; frame += 1) {
      const now = frame / 60;
      if (frame % 60 === 0) {
        layer.clear();
        for (let i = 0; i < MISSILE_BURST_POOL; i += 1) {
          layer.add(
            vec(i, frame, 0),
            AHEAD,
            i % 2 === 0 ? "detonation" : "breakup",
            now,
          );
        }
      }
      layer.update(ORIGIN, FACING, now);
      expect(layer.liveCounts()).toEqual({ detonation: 4, breakup: 4 });
    }
    ATTRIBUTES.forEach((name, i) => {
      expect(arrayOf(layer, name)).toBe(before[i]);
    });
  });
});

describe("createMissileBurstLayer: one shader material in the scene's depth (D-08)", () => {
  function materialOf(layer: MissileBurstLayer): THREE.ShaderMaterial {
    const material = layer.mesh.material;
    if (!(material instanceof THREE.ShaderMaterial)) {
      throw new Error("not a shader material");
    }
    return material;
  }

  it("blends additively, tests the depth and never writes it", () => {
    const { layer } = recorded();
    const material = materialOf(layer);
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.toneMapped).toBe(true);
    expect(layer.mesh.frustumCulled).toBe(false);
  });

  it("carries the four log-depth chunks, the vertex one after gl_Position is written", () => {
    const { vertexShader, fragmentShader } = materialOf(recorded().layer);
    expect(vertexShader).toContain("#include <logdepthbuf_pars_vertex>");
    expect(fragmentShader).toContain("#include <logdepthbuf_pars_fragment>");
    expect(fragmentShader).toContain("#include <logdepthbuf_fragment>");
    expect(
      vertexShader.indexOf("#include <logdepthbuf_vertex>"),
    ).toBeGreaterThan(vertexShader.indexOf("gl_Position ="));
  });

  it("keeps every sprite at least the mockup's 2.4 pixels wide on screen", () => {
    const { layer } = recorded();
    const { uniforms, vertexShader } = materialOf(layer);
    expect(2 * MISSILE_BURST_MIN_HALF_EXTENT_PX).toBe(2.4);
    expect(uniforms.uMinHalfExtentPx?.value).toBe(
      MISSILE_BURST_MIN_HALF_EXTENT_PX,
    );
    // Both edges of the quad take the floor before the vertex is placed.
    const placed = vertexShader.indexOf("gl_Position =");
    for (const floored of [
      "max(halfLength, narrowest)",
      "max(halfWidth, narrowest)",
    ]) {
      const at = vertexShader.indexOf(floored);
      expect(at).toBeGreaterThan(-1);
      expect(at).toBeLessThan(placed);
    }
  });

  it("reads the drawing buffer's height before each render, and keeps the last one when it is 0", () => {
    const { layer } = recorded();
    const { mesh } = layer;
    const heights = [720, 1440, 0].map((height) => {
      const renderer = {
        getDrawingBufferSize: (target: THREE.Vector2) =>
          target.set(1280, height),
      } as unknown as THREE.WebGLRenderer;
      mesh.onBeforeRender(
        renderer,
        new THREE.Scene(),
        new THREE.Camera(),
        mesh.geometry,
        materialOf(layer),
        new THREE.Group(),
      );
      return materialOf(layer).uniforms.uViewportHeight?.value as unknown;
    });
    expect(heights).toEqual([720, 1440, 1440]);
  });
});

describe("createMissileBurstLayer: lazy textures", () => {
  const FILES = [
    "/base/textures/oolite-particle-blur.png",
    "/base/textures/oolite-particle-flash.png",
    "/base/textures/oolite-particle-cloud2.png",
  ];

  it("requests nothing for the constructor and an update, and all three once for load", () => {
    const { layer, urls } = recorded();
    layer.update(ORIGIN, FACING, 1);
    expect(urls).toEqual([]);
    layer.load();
    expect(urls).toEqual(FILES);
    layer.load();
    layer.add(ORIGIN, AHEAD, "detonation", 1);
    layer.update(ORIGIN, FACING, 1.1);
    expect(urls).toEqual(FILES);
  });

  it("requests them with the first burst when nobody called load", () => {
    const { layer, urls } = recorded();
    layer.add(ORIGIN, AHEAD, "breakup", 1);
    layer.add(ORIGIN, AHEAD, "detonation", 1);
    expect(urls).toEqual(FILES);
  });
});

describe("createMissileBurstLayer: the shader is compiled when the textures arrive, not at the first burst", () => {
  /** A layer whose textures were asked for, and the three textures, not arrived yet. */
  function waiting(): {
    readonly layer: MissileBurstLayer;
    readonly textures: readonly THREE.Texture[];
  } {
    const textures: THREE.Texture[] = [];
    const layer = createMissileBurstLayer(() => {
      const texture = new THREE.Texture();
      textures.push(texture);
      return texture;
    }, "/base/");
    layer.load();
    expect(textures).toHaveLength(3);
    return { layer, textures };
  }

  /** What Three's loader does when an image arrives. */
  function arrive(textures: readonly THREE.Texture[]): void {
    for (const texture of textures) texture.needsUpdate = true;
  }

  it("draws one sprite of size zero in the next frame, once, and counts no burst", () => {
    const { layer, textures } = waiting();
    arrive(textures.slice(0, 2));
    layer.update(ORIGIN, FACING, T0);
    expect(layer.mesh.visible, "one texture is still missing").toBe(false);

    arrive(textures.slice(2));
    layer.update(ORIGIN, FACING, T0 + 0.01);
    expect(layer.mesh.visible).toBe(true);
    expect(sprites(layer)).toEqual([
      expect.objectContaining({ length: 0, width: 0 }),
    ]);
    expect(layer.liveCounts()).toEqual({ detonation: 0, breakup: 0 });

    for (const t of [0.02, 0.03, 5]) {
      layer.update(ORIGIN, FACING, T0 + t);
      expect(layer.mesh.visible, `${String(t)} s`).toBe(false);
    }
  });

  it("adds no sprite to a burst that is live by then, and none after it", () => {
    const { layer, textures } = waiting();
    layer.add(ORIGIN, AHEAD, "detonation", T0);
    layer.update(ORIGIN, FACING, T0 + 0.05);
    const before = sprites(layer);
    arrive(textures);
    layer.update(ORIGIN, FACING, T0 + 0.05);
    expect(sprites(layer)).toEqual(before);
    layer.update(ORIGIN, FACING, T0 + DETONATION_LIFE_S);
    expect(layer.mesh.visible).toBe(false);
  });
});

describe("createMissileBurstLayer: refused input (T-35-09)", () => {
  const bad = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

  it("skips a non-finite position, direction or time and a zero direction", () => {
    const { layer, urls } = recorded();
    for (const value of bad) {
      layer.add(vec(value, 0, 0), AHEAD, "detonation", 0);
      layer.add(vec(0, 0, value), AHEAD, "breakup", 0);
      layer.add(ORIGIN, vec(0, value, 0), "detonation", 0);
      layer.add(ORIGIN, vec(1, 0, value), "breakup", 0);
      layer.add(ORIGIN, AHEAD, "detonation", value);
    }
    layer.add(ORIGIN, vec(0, 0, 0), "detonation", 0);
    layer.update(ORIGIN, FACING, 0.05);
    expect(instanceCount(layer)).toBe(0);
    expect(layer.mesh.visible).toBe(false);
    expect(urls).toEqual([]);
  });

  it("takes a direction of any length", () => {
    const seed = (): number => 1;
    const unit = burstAt("breakup", 0.5, ORIGIN, vec(0, 0.6, -0.8), seed);
    const long = burstAt("breakup", 0.5, ORIGIN, vec(0, 600, -800), seed);
    expect(long).toHaveLength(unit.length);
    long.forEach((sprite, i) => {
      expect(sprite.centre.y).toBeCloseTo(unit[i]?.centre.y ?? Number.NaN, 4);
      expect(sprite.centre.z).toBeCloseTo(unit[i]?.centre.z ?? Number.NaN, 4);
    });
  });

  it("draws nothing from a non-finite camera, and draws again after it", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, AHEAD, "detonation", 0);
    layer.update(vec(Number.NaN, 0, 0), FACING, 0.05);
    expect(layer.mesh.visible).toBe(false);
    layer.update(ORIGIN, FACING, 0.05);
    expect(layer.mesh.visible).toBe(true);
  });
});

describe("the explosion layer owns the missile's bursts", () => {
  interface Owner {
    readonly layer: ExplosionLayer;
    readonly urls: string[];
    readonly textures: THREE.Texture[];
  }

  function owner(): Owner {
    const urls: string[] = [];
    const textures: THREE.Texture[] = [];
    const layer = createExplosionLayer((url) => {
      urls.push(url);
      const texture = new THREE.Texture();
      textures.push(texture);
      return texture;
    }, "/base/");
    return { layer, urls, textures };
  }

  function burstMesh(layer: ExplosionLayer): THREE.Mesh {
    const mesh = layer.root.getObjectByName("explosionMissileBurst");
    if (!(mesh instanceof THREE.Mesh)) throw new Error("no burst mesh");
    return mesh as THREE.Mesh;
  }

  it("draws a burst under its root, and clear hides it", () => {
    const { layer } = owner();
    const mesh = burstMesh(layer);
    expect(mesh.visible).toBe(false);
    layer.addMissileBurst(ORIGIN, AHEAD, "breakup", 2);
    layer.update(ORIGIN, FACING, 2.1);
    expect(mesh.visible).toBe(true);
    layer.clear();
    expect(mesh.visible).toBe(false);
    layer.update(ORIGIN, FACING, 2.2);
    expect(mesh.visible).toBe(false);
  });

  it("counts four detonations and one break-up until each look ends", () => {
    const { layer } = owner();
    const none = { detonation: 0, breakup: 0 };
    expect(layer.missileBurstCounts()).toEqual(none);
    const five = (at: number): void => {
      for (let i = 0; i < 4; i += 1) {
        layer.addMissileBurst(vec(i * 300, 0, 0), AHEAD, "detonation", at);
      }
      layer.addMissileBurst(vec(0, 300, 0), AHEAD, "breakup", at);
    };
    five(10);
    layer.update(ORIGIN, FACING, 10.1);
    expect(layer.missileBurstCounts()).toEqual({ detonation: 4, breakup: 1 });
    layer.update(ORIGIN, FACING, 12);
    expect(layer.missileBurstCounts()).toEqual({ detonation: 4, breakup: 0 });
    layer.update(ORIGIN, FACING, 12.31);
    expect(layer.missileBurstCounts()).toEqual(none);
    five(13);
    layer.update(ORIGIN, FACING, 13.1);
    layer.clear();
    expect(layer.missileBurstCounts()).toEqual(none);
  });

  it("requests the burst's textures once, and shares them by URL with the collapse and the ship clouds", () => {
    const { layer, urls } = owner();
    layer.loadMissileBurst();
    layer.loadMissileBurst();
    const three = [
      "/base/textures/oolite-particle-blur.png",
      "/base/textures/oolite-particle-flash.png",
      "/base/textures/oolite-particle-cloud2.png",
    ];
    expect(urls).toEqual(three);
    layer.addMissileBurst(ORIGIN, AHEAD, "detonation", 1);
    layer.addCollapse(ORIGIN, 1);
    layer.add(
      ORIGIN,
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
    expect(urls).toEqual(three);
  });

  it("requests no texture for a burst that nobody asks for", () => {
    const { layer, urls } = owner();
    layer.update(ORIGIN, FACING, 1);
    layer.addCollapse(ORIGIN, 1);
    layer.update(ORIGIN, FACING, 1.1);
    expect(urls).not.toContain("/base/textures/oolite-particle-cloud2.png");
  });

  it("frees the burst's geometry, material and textures once, and does nothing after", () => {
    const { layer, urls, textures } = owner();
    layer.loadMissileBurst();
    const mesh = burstMesh(layer);
    const material = mesh.material;
    if (!(material instanceof THREE.ShaderMaterial)) {
      throw new Error("not a shader material");
    }
    const freed: string[] = [];
    mesh.geometry.addEventListener("dispose", () => freed.push("geometry"));
    material.addEventListener("dispose", () => freed.push("material"));
    for (const texture of textures) {
      texture.addEventListener("dispose", () => freed.push("texture"));
    }
    layer.dispose();
    layer.dispose();
    expect(freed.sort()).toEqual([
      "geometry",
      "material",
      "texture",
      "texture",
      "texture",
    ]);
    layer.loadMissileBurst();
    layer.addMissileBurst(ORIGIN, AHEAD, "detonation", 1);
    layer.update(ORIGIN, FACING, 1.1);
    expect(mesh.visible).toBe(false);
    expect(urls).toHaveLength(3);
  });
});
