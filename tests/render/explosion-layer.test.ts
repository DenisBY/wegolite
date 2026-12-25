// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The drawn ship explosion (WORLD-17, D16-08, D16-22), decided in Node against
 * the layer's instance buffers and visibility: an `InstancedMesh` needs no
 * WebGL context to build, so the pool, the Oolite cloud formulas, the
 * camera-relative write, the lazy texture load and the one cloud mesh per
 * particle texture (Phase 32, D-07) are numeric assertions.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import * as THREE from "three";

import {
  BIG_BURST_DRIFT_FACTOR,
  BIG_BURST_DURATION,
  BIG_BURST_MIN_SPEED_BASE,
  BIG_BURST_MIN_SPEED_PER_RADIUS,
  BIG_BURST_SIZE_FACTOR,
  BIG_BURST_SPEED_SPAN,
  CLOUD_DRIFT_FACTOR,
  CLOUD_MAX_DRIFT_SPEED,
  EXPLOSION_MAX_PARTICLES,
  EXPLOSION_POOL,
  FLASH_ALPHA,
  FLASH_DURATION,
  FLASH_GROWTH_FACTOR,
  FLASH_MIN_GROWTH,
  SMALL_BURST_DRIFT_FACTOR,
  SMALL_BURST_DURATION,
  SMALL_BURST_MAX_SPEED,
  SMALL_BURST_MIN_SPEED,
  SMALL_BURST_SIZE_FACTOR,
  createExplosionLayer,
} from "../../src/render/bodies/explosions.js";
import type {
  ExplosionAddOptions,
  ExplosionBurstKind,
  ExplosionLayer,
  ExplosionSettings,
} from "../../src/render/bodies/explosions.js";
import { vec } from "../../src/sim/math.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../src/sim/npc/stats.js";
import type { Vec3 } from "../../src/sim/math.js";

/** The compiled `oolite-default-ship-explosion` (explosions.json). */
const DEFAULT: ExplosionSettings = {
  alpha: 0.8500000238418579,
  brightness: 1,
  colorOrder: "rgb",
  count: 25,
  duration: 1.5,
  growthRate: 1.5,
  size: 2.5,
  spread: 1,
  texture: "oolite-particle-cloud2.png",
};

/** The compiled `oolite-wreckage-explosion` (explosions.json). */
const WRECKAGE: ExplosionSettings = {
  ...DEFAULT,
  count: 10,
  duration: 4.5,
  growthRate: 0.6000000238418579,
};

/** The compiled `oolite-fragment-explosion` (explosions.json, Phase 32). */
const FRAGMENTS: ExplosionSettings = {
  alpha: 0.25,
  brightness: 1,
  colorOrder: "rgb",
  count: 5,
  duration: 1.85,
  growthRate: 7,
  size: 1,
  spread: 0.30000001192092896,
  texture: "oolite-particle-fragments.png",
};

/** The compiled `oolite-fragment-explosion-b` (explosions.json, Phase 32). */
const FRAGMENTS_B: ExplosionSettings = {
  ...FRAGMENTS,
  duration: 1.75,
  growthRate: 5,
  spread: 1,
  texture: "oolite-particle-fragments2.png",
};

const ORIGIN = vec(0, 0, 0);
const FACING = new THREE.Quaternion();

interface Recorded {
  readonly layer: ExplosionLayer;
  readonly urls: string[];
  readonly textures: THREE.Texture[];
}

function recorded(): Recorded {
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

function meshNamed(layer: ExplosionLayer, name: string): THREE.InstancedMesh {
  const mesh = layer.root.getObjectByName(name);
  if (!(mesh instanceof THREE.InstancedMesh)) {
    throw new Error(`no ${name} mesh`);
  }
  return mesh as THREE.InstancedMesh;
}

/** The cloud mesh of particle texture `texture` (D-07); it exists once an add named it. */
function cloudOf(
  layer: ExplosionLayer,
  texture: string = DEFAULT.texture,
): THREE.InstancedMesh {
  return meshNamed(layer, `explosionCloud:${texture}`);
}

/** Every cloud mesh the layer has made so far, one per particle texture. */
function cloudMeshes(layer: ExplosionLayer): THREE.InstancedMesh[] {
  return layer.root.children.filter(
    (object): object is THREE.InstancedMesh =>
      object instanceof THREE.InstancedMesh &&
      object.name.startsWith("explosionCloud:"),
  );
}

/** The cloud particles drawn over every texture's mesh. */
function cloudCount(layer: ExplosionLayer): number {
  return cloudMeshes(layer).reduce(
    (sum, mesh) => sum + (mesh.visible ? mesh.count : 0),
    0,
  );
}

function flashOf(layer: ExplosionLayer): THREE.InstancedMesh {
  return meshNamed(layer, "explosionFlash");
}

/** The visible draw objects under the layer's root. */
function drawObjects(layer: ExplosionLayer): number {
  let visible = 0;
  layer.root.traverse((object) => {
    if (object instanceof THREE.Mesh && object.visible) visible += 1;
  });
  return visible;
}

/** The flash instance `index`: half its quad edge and its alpha (Oolite's white x alpha, raw). */
function flashAt(
  layer: ExplosionLayer,
  index: number,
): { readonly size: number; readonly alpha: number; readonly position: Vec3 } {
  const mesh = flashOf(layer);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(index, matrix);
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  matrix.decompose(position, new THREE.Quaternion(), scale);
  const colours = mesh.instanceColor?.array ?? new Float32Array();
  return {
    size: scale.x / 2,
    alpha: colours[index * 3] ?? 0,
    position: vec(position.x, position.y, position.z),
  };
}

interface Particle {
  readonly position: Vec3;
  /** Half the quad's edge: Oolite's particle size. */
  readonly size: number;
  readonly rotation: THREE.Quaternion;
  /** Oolite's colour x alpha: the raw instance colour that reaches the tone map. */
  readonly display: readonly [number, number, number];
}

function particles(
  layer: ExplosionLayer,
  texture: string = DEFAULT.texture,
): Particle[] {
  const cloud = cloudOf(layer, texture);
  const out: Particle[] = [];
  const matrix = new THREE.Matrix4();
  const colours = cloud.instanceColor?.array ?? new Float32Array();
  for (let i = 0; i < cloud.count; i += 1) {
    cloud.getMatrixAt(i, matrix);
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrix.decompose(position, rotation, scale);
    out.push({
      position: vec(position.x, position.y, position.z),
      size: scale.x / 2,
      rotation,
      display: [
        colours[i * 3] ?? 0,
        colours[i * 3 + 1] ?? 0,
        colours[i * 3 + 2] ?? 0,
      ],
    });
  }
  return out;
}

function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

describe("createExplosionLayer: constants", () => {
  it("pools 16 explosions of at most 10 cloud particles (D16-08, D-09)", () => {
    expect(EXPLOSION_POOL).toBe(16);
    expect(EXPLOSION_MAX_PARTICLES).toBe(10);
    const { layer } = recorded();
    layer.add(ORIGIN, 10, DEFAULT, 0);
    const cloud = cloudOf(layer);
    expect(cloud.instanceMatrix.count).toBe(160);
    expect(cloud.instanceColor?.count).toBe(160);
    expect(cloud.frustumCulled).toBe(false);
    expect(cloud.instanceMatrix.usage).toBe(THREE.DynamicDrawUsage);
  });

  it("blends additively at opacity 1 through the tone map, without depth writes or fog", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, 10, DEFAULT, 0);
    const material = cloudOf(layer).material as THREE.MeshBasicMaterial;
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBe(1);
    expect(material.depthWrite).toBe(false);
    expect(material.toneMapped).toBe(true);
    expect(material.fog).toBe(false);
  });

  it.each(["oolite-particle-cloud2.png", "oolite-particle-flash.png"])(
    "%s is greyscale without alpha (PNG colour type 0), so the mask in map keeps the output alpha 1",
    (file) => {
      const png = readFileSync(
        new URL(`../../public/textures/${file}`, import.meta.url),
      );
      expect(png.subarray(12, 16).toString("latin1")).toBe("IHDR");
      expect(png[25]).toBe(0);
    },
  );
});

describe("createExplosionLayer: the cloud", () => {
  it("is invisible before any explosion: no cloud mesh is made yet", () => {
    const { layer } = recorded();
    layer.update(ORIGIN, FACING, 1);
    expect(cloudMeshes(layer)).toEqual([]);
    expect(drawObjects(layer)).toBe(0);
  });

  it("caps the authored 25 particles at 10 and keeps a smaller count", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 1);
    layer.update(ORIGIN, FACING, 1);
    expect(cloudOf(layer).count).toBe(10);
    expect(cloudOf(layer).visible).toBe(true);

    const small = recorded();
    small.layer.add(vec(0, 0, 0), 10, { ...DEFAULT, count: 3 }, 1);
    small.layer.update(ORIGIN, FACING, 1);
    expect(cloudOf(small.layer).count).toBe(3);
  });

  it("starts every particle at the event position, camera-relative in float64", () => {
    const { layer } = recorded();
    const camera = vec(1e9, -2e9, 3e9);
    layer.add(vec(1e9 + 1, -2e9 + 2, 3e9 + 3), 10, DEFAULT, 4);
    layer.update(camera, FACING, 4);
    for (const particle of particles(layer)) {
      expect(particle.position).toEqual(vec(1, 2, 3));
    }
  });

  it("draws speeds between size * 0.8 * spread and size * 1.2 * spread, the size starting at the speed", () => {
    const radius = 12;
    const spread = 1.5;
    const settings = { ...DEFAULT, spread };
    const size = radius * settings.size;
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), radius, settings, 2);
    // At t = 0 the size is the speed; one second later the distance is.
    layer.update(ORIGIN, FACING, 2);
    const atStart = particles(layer).map((p) => p.size);
    layer.update(ORIGIN, FACING, 3);
    const later = particles(layer);
    for (const [i, particle] of later.entries()) {
      const speed = atStart[i] ?? 0;
      expect(speed).toBeGreaterThanOrEqual(size * 0.8 * spread - 1e-3);
      expect(speed).toBeLessThanOrEqual(size * 1.2 * spread + 1e-3);
      expect(length(particle.position)).toBeCloseTo(speed, 2);
      // The size grows by growth_rate * size per second.
      expect(particle.size - speed).toBeCloseTo(settings.growthRate * size, 2);
    }
  });

  it("flies along unit directions spread over the sphere", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 0);
    layer.update(ORIGIN, FACING, 0.5);
    const signs = new Set<string>();
    for (const particle of particles(layer)) {
      signs.add(
        `${String(Math.sign(particle.position.x))}${String(Math.sign(particle.position.z))}`,
      );
    }
    // Ten random directions do not all share one quadrant.
    expect(signs.size).toBeGreaterThan(1);
  });

  it("faces the camera", () => {
    const { layer } = recorded();
    const facing = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.3, -1.1, 0.7),
    );
    layer.add(vec(0, 0, -100), 10, DEFAULT, 0);
    layer.update(ORIGIN, facing, 0.2);
    for (const particle of particles(layer)) {
      expect(Math.abs(particle.rotation.dot(facing))).toBeCloseTo(1, 5);
    }
  });

  it("orders the colour draws c1 >= c2 >= c3 by color_order, white one grey draw", () => {
    const cases: readonly [string, readonly [number, number, number]][] = [
      ["rgb", [0, 1, 2]],
      ["rbg", [0, 2, 1]],
      ["grb", [1, 0, 2]],
      ["gbr", [1, 2, 0]],
      ["brg", [2, 0, 1]],
      ["bgr", [2, 1, 0]],
    ];
    for (const [colorOrder, [first, second, third]] of cases) {
      const { layer } = recorded();
      layer.add(vec(0, 0, 0), 10, { ...DEFAULT, colorOrder }, 0);
      layer.update(ORIGIN, FACING, 0);
      for (const { display } of particles(layer)) {
        const [a, b, c] = [display[first], display[second], display[third]];
        expect(a).toBeGreaterThanOrEqual((b ?? 0) - 1e-6);
        expect(b).toBeGreaterThanOrEqual((c ?? 0) - 1e-6);
      }
    }
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, { ...DEFAULT, colorOrder: "white" }, 0);
    layer.update(ORIGIN, FACING, 0);
    for (const { display } of particles(layer)) {
      expect(display[0]).toBe(display[1]);
      expect(display[1]).toBe(display[2]);
    }
  });

  it("folds alpha * (1 - t / duration) into the colour", () => {
    const { layer } = recorded();
    // White has no channel fade, so the ratio is the alpha's alone.
    const settings = { ...DEFAULT, colorOrder: "white" };
    layer.add(vec(0, 0, 0), 10, settings, 0);
    layer.update(ORIGIN, FACING, 0);
    const start = particles(layer).map((p) => p.display[0]);
    layer.update(ORIGIN, FACING, 0.9);
    const later = particles(layer).map((p) => p.display[0]);
    for (const [i, value] of later.entries()) {
      const grey = (start[i] ?? 0) / settings.alpha;
      expect(value).toBeCloseTo(grey * settings.alpha * (1 - 0.9 / 1.5), 4);
    }
  });

  it("keeps a colour above 1 that Oolite's brightness multiplier makes (OOExplosionCloudEntity.m:151-153)", () => {
    // White draws one grey per particle from the same seeded stream whatever
    // the brightness, so brightness 2 doubles every channel; a grey above 0.5
    // becomes a component above 1, which Oolite leaves unclamped.
    const settings = { ...DEFAULT, colorOrder: "white" };
    const one = recorded();
    one.layer.add(vec(0, 0, 0), 10, settings, 0);
    one.layer.update(ORIGIN, FACING, 0);
    const two = recorded();
    two.layer.add(vec(0, 0, 0), 10, { ...settings, brightness: 2 }, 0);
    two.layer.update(ORIGIN, FACING, 0);
    const base = particles(one.layer).map((p) => p.display[0]);
    const doubled = particles(two.layer).map((p) => p.display[0]);
    expect(doubled).toHaveLength(base.length);
    for (const [i, value] of doubled.entries()) {
      expect(value).toBeCloseTo(2 * (base[i] ?? 0), 6);
    }
    expect(doubled.some((value) => value / settings.alpha > 1)).toBe(true);
  });

  it("fades the tertiary channel at half the fade rate first, the primary untouched", () => {
    // count 10 after the cap, brightness 1: fadeRate = 10 / 25 = 0.4.
    const rate = 0.4;
    const t = 0.1;
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 0);
    layer.update(ORIGIN, FACING, 0);
    const alpha0 = DEFAULT.alpha;
    const start = particles(layer).map((p) => p.display);
    layer.update(ORIGIN, FACING, t);
    const alphaT = DEFAULT.alpha * (1 - t / DEFAULT.duration);
    for (const [i, { display }] of particles(layer).entries()) {
      const before = start[i] ?? [0, 0, 0];
      const c3 = before[2] / alpha0;
      if (c3 <= 0.5 * rate * t + 0.01) continue;
      expect(display[2] / alphaT).toBeCloseTo(c3 - 0.5 * rate * t, 3);
      expect(display[1] / alphaT).toBeCloseTo(before[1] / alpha0, 3);
      expect(display[0] / alphaT).toBeCloseTo(before[0] / alpha0, 3);
    }
  });

  it("fades the secondary channel at the full rate once the tertiary is gone", () => {
    const rate = 0.4;
    // Find an event whose particle has a small tertiary channel (seeded, so
    // the search is deterministic).
    for (let x = 0; x < 200; x += 1) {
      const { layer } = recorded();
      layer.add(vec(x, 0, 0), 10, DEFAULT, 0);
      layer.update(vec(x, 0, 0), FACING, 0);
      const start = particles(layer).map((p) => p.display);
      const index = start.findIndex(
        (d) => d[2] / DEFAULT.alpha < 0.05 && d[1] / DEFAULT.alpha > 0.1,
      );
      if (index < 0) continue;
      const before = start[index] ?? [0, 0, 0];
      const c3 = before[2] / DEFAULT.alpha;
      const c2 = before[1] / DEFAULT.alpha;
      const t = c3 / (0.5 * rate) + 0.05;
      layer.update(vec(x, 0, 0), FACING, t);
      const alphaT = DEFAULT.alpha * (1 - t / DEFAULT.duration);
      const after = particles(layer)[index]?.display ?? [0, 0, 0];
      expect(after[2]).toBe(0);
      expect(after[1] / alphaT).toBeCloseTo(Math.max(c2 - rate * 0.05, 0), 3);
      expect(after[0] / alphaT).toBeCloseTo(before[0] / DEFAULT.alpha, 3);
      return;
    }
    throw new Error("no particle with a small tertiary channel in 200 events");
  });

  it("is visible while t < duration and hidden after", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 10);
    layer.update(ORIGIN, FACING, 10 + 1.49);
    expect(cloudOf(layer).visible).toBe(true);
    layer.update(ORIGIN, FACING, 10 + 1.5);
    expect(cloudOf(layer).visible).toBe(false);
    expect(cloudOf(layer).count).toBe(0);
    // An expired explosion does not come back when the clock is read again.
    layer.update(ORIGIN, FACING, 10.5);
    expect(cloudOf(layer).visible).toBe(false);
  });
});

describe("createExplosionLayer: render-only randomness", () => {
  function snapshot(position: Vec3, radius: number): number[] {
    const { layer } = recorded();
    layer.add(position, radius, DEFAULT, 0);
    // The camera at the event: the particles are origin-relative.
    layer.update(position, FACING, 0.3);
    const cloud = cloudOf(layer);
    return [
      ...cloud.instanceMatrix.array.slice(0, cloud.count * 16),
      ...(cloud.instanceColor?.array.slice(0, cloud.count * 3) ?? []),
    ];
  }

  it("gives identical particles for the same position and radius", () => {
    expect(snapshot(vec(5, 6, 7), 20)).toEqual(snapshot(vec(5, 6, 7), 20));
  });

  it("gives different particles for a different position or radius", () => {
    expect(snapshot(vec(5, 6, 7), 20)).not.toEqual(snapshot(vec(5, 6, 8), 20));
    expect(snapshot(vec(5, 6, 7), 20)).not.toEqual(snapshot(vec(5, 6, 7), 21));
  });
});

describe("createExplosionLayer: the seed variant (D-01)", () => {
  function snapshotWith(options?: ExplosionAddOptions): number[] {
    const { layer } = recorded();
    layer.add(vec(5, 6, 7), 20, DEFAULT, 0, options);
    layer.update(vec(5, 6, 7), FACING, 0.3);
    const cloud = cloudOf(layer);
    return [
      ...cloud.instanceMatrix.array.slice(0, cloud.count * 16),
      ...(cloud.instanceColor?.array.slice(0, cloud.count * 3) ?? []),
    ];
  }

  it("keeps today's particles for no options and for variant 0", () => {
    const today = snapshotWith();
    expect(today.length).toBeGreaterThan(0);
    expect(snapshotWith({ variant: 0 })).toEqual(today);
    expect(snapshotWith({})).toEqual(today);
  });

  it("gives different particles for variants 1 and 2 at one position and radius", () => {
    const today = snapshotWith();
    const one = snapshotWith({ variant: 1 });
    const two = snapshotWith({ variant: 2 });
    expect(one.length).toBeGreaterThan(0);
    expect(one).not.toEqual(today);
    expect(two).not.toEqual(today);
    expect(one).not.toEqual(two);
    // The same variant is the same explosion again.
    expect(snapshotWith({ variant: 1 })).toEqual(one);
  });

  it("skips a non-integer or negative variant before taking a slot", () => {
    for (const variant of [1.5, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const { layer } = recorded();
      layer.add(vec(1, 0, 0), 10, DEFAULT, 1, { variant });
      layer.update(ORIGIN, FACING, 1);
      expect(cloudMeshes(layer), String(variant)).toEqual([]);
      expect(cloudCount(layer), String(variant)).toBe(0);
      expect(flashOf(layer).count, String(variant)).toBe(0);
    }
    // A skipped add takes no slot: sixteen valid adds around it all survive.
    const { layer } = recorded();
    layer.add(vec(1, 0, 0), 10, DEFAULT, 1);
    layer.add(vec(99, 0, 0), 10, DEFAULT, 1, { variant: 1.5 });
    for (let i = 2; i <= 16; i += 1) layer.add(vec(i, 0, 0), 10, DEFAULT, 1);
    layer.update(ORIGIN, FACING, 1);
    expect(cloudOf(layer).count).toBe(160);
    const xs = new Set(particles(layer).map((p) => p.position.x));
    expect(xs.has(1)).toBe(true);
    expect(xs.has(99)).toBe(false);
  });
});

describe("createExplosionLayer: the per-add flash flag (D-01b)", () => {
  it("draws a cloud and never a flash for an add with flash: false", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 0, { flash: false });
    for (const t of [0, 0.1, 0.2, 0.39, 0.4, 0.5, 1.2, 1.49]) {
      layer.update(ORIGIN, FACING, t);
      expect(cloudOf(layer).visible, `t = ${String(t)}`).toBe(true);
      expect(cloudOf(layer).count, `t = ${String(t)}`).toBe(10);
      expect(flashOf(layer).count, `t = ${String(t)}`).toBe(0);
      expect(flashOf(layer).visible, `t = ${String(t)}`).toBe(false);
    }
    layer.update(ORIGIN, FACING, 1.5);
    expect(cloudOf(layer).visible).toBe(false);
  });

  it("draws the flash of an add that names a variant and no flash option", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 0, { variant: 3 });
    layer.update(ORIGIN, FACING, 0.1);
    expect(flashOf(layer).count).toBe(1);
    expect(flashOf(layer).visible).toBe(true);
    const explicit = recorded();
    explicit.layer.add(vec(0, 0, 0), 10, DEFAULT, 0, { flash: true });
    explicit.layer.update(ORIGIN, FACING, 0.1);
    expect(flashOf(explicit.layer).count).toBe(1);
  });

  it("keeps a flash-less add beside a flashing one: one flash instance", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 0, { flash: true });
    layer.add(vec(100, 0, 0), 10, DEFAULT, 0, { flash: false });
    layer.update(ORIGIN, FACING, 0.1);
    expect(cloudOf(layer).count).toBe(20);
    expect(flashOf(layer).count).toBe(1);
    expect(flashAt(layer, 0).position).toEqual(vec(0, 0, 0));
  });
});

describe("createExplosionLayer: the fragment-burst constants (D-01a)", () => {
  it("copies Oolite's small and big burst values from the pinned particle system", () => {
    // OOSmallFragmentBurstEntity: kMinSpeed = 100, kMaxSpeed = 400
    // (src/Core/Entities/OOParticleSystem.m:249-250 at pin 7437f22).
    expect(SMALL_BURST_MIN_SPEED).toBe(100);
    expect(SMALL_BURST_MAX_SPEED).toBe(400);
    // `duration:1.5` (src/Core/Entities/OOParticleSystem.m:262).
    expect(SMALL_BURST_DURATION).toBe(1.5);
    // The start size `32.0f * kMinSpeed / speed`
    // (src/Core/Entities/OOParticleSystem.m:265).
    expect(SMALL_BURST_SIZE_FACTOR).toBe(32);
    // OOBigFragmentBurstEntity: `minSpeed = 1.0f + size * 0.5f`
    // (src/Core/Entities/OOParticleSystem.m:302).
    expect(BIG_BURST_MIN_SPEED_BASE).toBe(1);
    expect(BIG_BURST_MIN_SPEED_PER_RADIUS).toBe(0.5);
    // `maxSpeed = minSpeed * 4.0f` (src/Core/Entities/OOParticleSystem.m:303).
    expect(BIG_BURST_SPEED_SPAN).toBe(4);
    // `size *= 2.0f` (src/Core/Entities/OOParticleSystem.m:310) and the growth
    // `(1.0f + timePassed) * _baseSize` (src/Core/Entities/OOParticleSystem.m:342).
    expect(BIG_BURST_SIZE_FACTOR).toBe(2);
    // `duration:1.0` (src/Core/Entities/OOParticleSystem.m:311).
    expect(BIG_BURST_DURATION).toBe(1);
  });
});

describe("createExplosionLayer: the small burst kind (D-01a)", () => {
  const radius = PLAYER_COLLISION_RADIUS_M;

  it("flies at 100 to 400 m/s, starts at 32 * 100 / speed and never grows", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), radius, DEFAULT, 0, {
      kind: "small",
      flash: false,
    });
    layer.update(ORIGIN, FACING, 0.5);
    const half = particles(layer);
    expect(half).toHaveLength(EXPLOSION_MAX_PARTICLES);
    const speeds = half.map((p) => length(p.position) / 0.5);
    for (const [i, particle] of half.entries()) {
      const speed = speeds[i] ?? 0;
      expect(speed).toBeGreaterThanOrEqual(100 - 1e-3);
      expect(speed).toBeLessThanOrEqual(400 + 1e-3);
      expect(particle.size).toBeCloseTo((32 * 100) / speed, 3);
    }
    layer.update(ORIGIN, FACING, 1.0);
    const full = particles(layer);
    for (const [i, particle] of full.entries()) {
      expect(particle.size).toBeCloseTo(half[i]?.size ?? 0, 3);
      expect(length(particle.position) / 1.0).toBeCloseTo(speeds[i] ?? 0, 2);
    }
  });

  it("lives 1.5 s: drawn at 1.49, gone at 1.5", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), radius, DEFAULT, 10, { kind: "small" });
    layer.update(ORIGIN, FACING, 10 + 1.49);
    expect(cloudOf(layer).visible).toBe(true);
    layer.update(ORIGIN, FACING, 10 + 1.5);
    expect(cloudOf(layer).visible).toBe(false);
    expect(cloudOf(layer).count).toBe(0);
  });

  it("keeps the range whatever the radius", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 12, DEFAULT, 0, { kind: "small", flash: false });
    layer.update(ORIGIN, FACING, 0.5);
    for (const particle of particles(layer)) {
      const speed = length(particle.position) / 0.5;
      expect(speed).toBeGreaterThanOrEqual(100 - 1e-3);
      expect(speed).toBeLessThanOrEqual(400 + 1e-3);
    }
  });
});

describe("createExplosionLayer: the big burst kind (D-01a)", () => {
  const radius = PLAYER_COLLISION_RADIUS_M;

  it("flies from 1 + r/2 to four times that, every particle at 2r growing to (1 + t) 2r", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), radius, DEFAULT, 0, { kind: "big", flash: false });
    layer.update(ORIGIN, FACING, 0);
    const start = particles(layer);
    expect(start).toHaveLength(EXPLOSION_MAX_PARTICLES);
    for (const particle of start) {
      expect(particle.size).toBeCloseTo(2 * radius, 3);
    }
    layer.update(ORIGIN, FACING, 0.5);
    const minSpeed = 1 + radius / 2;
    for (const particle of particles(layer)) {
      const speed = length(particle.position) / 0.5;
      expect(speed).toBeGreaterThanOrEqual(minSpeed - 1e-3);
      expect(speed).toBeLessThanOrEqual(4 * minSpeed + 1e-3);
      expect(particle.size).toBeCloseTo(2 * radius * (1 + 0.5), 3);
    }
  });

  it("lives 1.0 s: drawn at 0.99, gone at 1.0", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), radius, DEFAULT, 10, { kind: "big" });
    layer.update(ORIGIN, FACING, 10 + 0.99);
    expect(cloudOf(layer).visible).toBe(true);
    layer.update(ORIGIN, FACING, 10 + 1);
    expect(cloudOf(layer).visible).toBe(false);
    expect(cloudOf(layer).count).toBe(0);
  });
});

describe("createExplosionLayer: a kind changes three parameters only (D-01a)", () => {
  const position = vec(5, 6, 7);
  const camera = position;

  function directions(options?: ExplosionAddOptions): number[] {
    const { layer } = recorded();
    layer.add(position, 20, DEFAULT, 0, options);
    layer.update(camera, FACING, 0.1);
    return particles(layer).flatMap((p) => {
      const n = length(p.position);
      return [p.position.x / n, p.position.y / n, p.position.z / n];
    });
  }

  function startColours(options?: ExplosionAddOptions): number[] {
    const { layer } = recorded();
    layer.add(position, 20, DEFAULT, 0, options);
    layer.update(camera, FACING, 0);
    return [...(cloudOf(layer).instanceColor?.array.slice(0, 30) ?? [])];
  }

  it("draws the same directions and initial colours for both kinds and for no kind", () => {
    const plain = directions({ variant: 1 });
    expect(plain).toHaveLength(30);
    const small = directions({ kind: "small", variant: 1 });
    const big = directions({ kind: "big", variant: 1 });
    expect(small).toHaveLength(30);
    expect(big).toHaveLength(30);
    for (const [i, value] of plain.entries()) {
      expect(small[i]).toBeCloseTo(value, 4);
      expect(big[i]).toBeCloseTo(value, 4);
    }
    const plainColours = startColours({ variant: 1 });
    expect(startColours({ kind: "small", variant: 1 })).toEqual(plainColours);
    expect(startColours({ kind: "big", variant: 1 })).toEqual(plainColours);
  });

  it("skips a kind outside small and big like other bad input", () => {
    const { layer, urls } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 1, {
      kind: "medium" as unknown as ExplosionBurstKind,
    });
    layer.update(ORIGIN, FACING, 1);
    expect(cloudMeshes(layer)).toEqual([]);
    expect(cloudCount(layer)).toBe(0);
    expect(flashOf(layer).count).toBe(0);
    expect(urls).toEqual([]);
  });
});

describe("createExplosionLayer: the player's explosion as the death flow adds it (D-01, D-01b, D-09)", () => {
  function addPlayerExplosion(layer: ExplosionLayer, at: number): void {
    // Eight adds at one point: small x4 then big x4, variants 1 to 8, a flash
    // on the first alone, passed explicitly on every add.
    const point = vec(0, 0, 0);
    const r = PLAYER_COLLISION_RADIUS_M;
    layer.add(point, r, DEFAULT, at, {
      kind: "small",
      variant: 1,
      flash: true,
    });
    for (let k = 2; k <= 4; k += 1) {
      layer.add(point, r, DEFAULT, at, {
        kind: "small",
        variant: k,
        flash: false,
      });
    }
    for (let k = 5; k <= 8; k += 1) {
      layer.add(point, r, DEFAULT, at, {
        kind: "big",
        variant: k,
        flash: false,
      });
    }
  }

  it("keeps nine explosions live beside a same-moment default one, with exactly two flashes", () => {
    const { layer } = recorded();
    layer.add(vec(1000, 0, 0), 20, DEFAULT, 0);
    addPlayerExplosion(layer, 0);

    layer.update(ORIGIN, FACING, 0.1);
    expect(cloudOf(layer).count).toBe(90);
    expect(flashOf(layer).count).toBe(2);
    expect(drawObjects(layer)).toBe(2);
    const flashXs = [0, 1].map((i) => flashAt(layer, i).position.x).sort();
    expect(flashXs).toEqual([0, 1000]);

    layer.update(ORIGIN, FACING, 0.5);
    expect(flashOf(layer).count).toBe(0);
    expect(cloudOf(layer).count).toBe(90);

    // The four big bursts (1.0 s) are gone; the default cloud and the four
    // small bursts (1.5 s) remain.
    layer.update(ORIGIN, FACING, 1.2);
    expect(cloudOf(layer).count).toBe(50);

    layer.update(ORIGIN, FACING, 1.5);
    expect(cloudOf(layer).count).toBe(0);
    expect(drawObjects(layer)).toBe(0);
  });
});

describe("createExplosionLayer: the fixed pool", () => {
  it("overwrites the oldest of seventeen simultaneous explosions", () => {
    const { layer } = recorded();
    for (let i = 1; i <= 17; i += 1) layer.add(vec(i, 0, 0), 10, DEFAULT, 1);
    layer.update(ORIGIN, FACING, 1);
    expect(cloudOf(layer).count).toBe(160);
    const xs = new Set(particles(layer).map((p) => p.position.x));
    expect(xs.has(1)).toBe(false);
    for (let i = 2; i <= 17; i += 1) expect(xs.has(i)).toBe(true);
  });

  /** Metres between two sites: no particle leaves the half way to the next. */
  const SITE = 1e6;

  function addAt(
    layer: ExplosionLayer,
    site: number,
    settings: ExplosionSettings,
    time: number,
    options?: ExplosionAddOptions,
  ): void {
    layer.add(vec(site * SITE, 0, 0), 10, settings, time, options);
  }

  /** The sites that show a cloud at `time`, ascending. */
  function sitesShown(layer: ExplosionLayer, time: number): number[] {
    layer.update(ORIGIN, FACING, time);
    const sites = particles(layer).map((p) => Math.round(p.position.x / SITE));
    return [...new Set(sites)].sort((a, b) => a - b);
  }

  const range = (from: number, to: number): number[] =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it("keeps all 15 live explosions when five ships, their wrecks and the player die within 4.5 s", () => {
    const { layer } = recorded();
    for (let ship = 1; ship <= 5; ship += 1) {
      const died = (ship - 1) * 0.75;
      addAt(layer, ship, DEFAULT, died);
      addAt(layer, 10 + ship, WRECKAGE, died + 0.2, { flash: false });
    }
    for (let burst = 1; burst <= 8; burst += 1) {
      addAt(layer, 20 + burst, DEFAULT, 3.5, {
        kind: burst <= 4 ? "small" : "big",
        variant: burst,
        flash: burst === 1,
      });
    }
    // Ships 1 to 3 burned out after 1.5 s; everything else still draws.
    expect(sitesShown(layer, 3.5)).toEqual([
      4,
      5,
      ...range(11, 15),
      ...range(21, 28),
    ]);
  });

  it("keeps a long wreck cloud through fifteen short explosions that have expired", () => {
    const { layer } = recorded();
    addAt(layer, 1, WRECKAGE, 0, { flash: false });
    for (let i = 2; i <= 16; i += 1) addAt(layer, i, DEFAULT, 0.1);
    addAt(layer, 17, DEFAULT, 2);
    expect(sitesShown(layer, 2)).toEqual([1, 17]);
  });

  it("fills the free slots first, then replaces the live explosion that started earliest", () => {
    const { layer } = recorded();
    addAt(layer, 1, DEFAULT, 0);
    addAt(layer, 2, WRECKAGE, 0.1, { flash: false });
    addAt(layer, 3, DEFAULT, 0.2);
    for (let i = 4; i <= 16; i += 1) {
      addAt(layer, i, WRECKAGE, 1 + i / 100, { flash: false });
    }
    // Explosions 1 and 3 have ended, so two adds take their slots.
    addAt(layer, 17, DEFAULT, 1.8);
    addAt(layer, 18, DEFAULT, 1.8);
    expect(sitesShown(layer, 1.8)).toEqual([2, ...range(4, 18)]);
    // All 16 draw: the wreck of 0.1 s goes, then the one of 1.04 s, although
    // the short explosions of 1.8 s end before both.
    addAt(layer, 19, DEFAULT, 1.9);
    expect(sitesShown(layer, 1.9)).toEqual(range(4, 19));
    addAt(layer, 20, DEFAULT, 1.9);
    expect(sitesShown(layer, 1.9)).toEqual(range(5, 20));
  });

  it("keeps the last sixteen of twenty simultaneous explosions", () => {
    const { layer } = recorded();
    for (let i = 1; i <= 20; i += 1) addAt(layer, i, DEFAULT, 1);
    expect(sitesShown(layer, 1)).toEqual(range(5, 20));
  });

  it("keeps a slot whose flash outlives its cloud", () => {
    const { layer } = recorded();
    for (let i = 1; i <= 15; i += 1) {
      addAt(layer, i, WRECKAGE, 0, { flash: false });
    }
    addAt(layer, 16, { ...DEFAULT, duration: 0.1 }, 0.1);
    addAt(layer, 17, WRECKAGE, 0.3, { flash: false });
    expect(sitesShown(layer, 0.3)).toEqual([...range(2, 15), 17]);
    expect(flashOf(layer).count).toBe(1);
    expect(flashAt(layer, 0).position.x).toBe(16 * SITE);
  });

  it("takes a slot whose start lies in the future before a live one", () => {
    const { layer } = recorded();
    for (let i = 1; i <= 5; i += 1) addAt(layer, i, DEFAULT, 3);
    addAt(layer, 6, DEFAULT, 500);
    for (let i = 7; i <= 17; i += 1) addAt(layer, i, DEFAULT, 3);
    expect(sitesShown(layer, 3)).toEqual([...range(1, 5), ...range(7, 17)]);
  });

  it("frees a slot whose start lies in the future (a Load rewound the clock)", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 500);
    layer.update(ORIGIN, FACING, 3);
    expect(cloudOf(layer).visible).toBe(false);
    layer.update(ORIGIN, FACING, 500);
    expect(cloudOf(layer).visible).toBe(false);
  });

  it("shows nothing from the moment it is emptied, and draws the next add as before", () => {
    const { layer, urls } = recorded();
    addAt(layer, 1, DEFAULT, 1);
    addAt(layer, 2, WRECKAGE, 1, { flash: false });
    layer.update(ORIGIN, FACING, 1.1);
    expect(drawObjects(layer)).toBe(2);

    layer.clear();
    // At once, without waiting for the next update, and not only until it.
    expect(drawObjects(layer)).toBe(0);
    expect(sitesShown(layer, 1.1)).toEqual([]);
    expect(drawObjects(layer)).toBe(0);

    addAt(layer, 3, DEFAULT, 1.1);
    expect(sitesShown(layer, 1.1)).toEqual([3]);
    expect(drawObjects(layer)).toBe(2);
    // The two textures stay loaded.
    expect(urls).toHaveLength(2);
  });

  it("never reallocates its buffers or geometry while explosions come and go", () => {
    const { layer } = recorded();
    layer.add(vec(-1, 0, 0), 10, DEFAULT, 0);
    const cloud = cloudOf(layer);
    const matrixAttribute = cloud.instanceMatrix;
    const matrixArray = cloud.instanceMatrix.array;
    const colourAttribute = cloud.instanceColor;
    const colourArray = cloud.instanceColor?.array;
    const geometry = cloud.geometry;
    for (let i = 0; i < 200; i += 1) {
      layer.add(vec(i, 0, 0), 10, DEFAULT, i * 0.1);
      layer.update(ORIGIN, FACING, i * 0.1);
    }
    expect(cloud.instanceMatrix).toBe(matrixAttribute);
    expect(cloud.instanceMatrix.array).toBe(matrixArray);
    expect(cloud.instanceColor).toBe(colourAttribute);
    expect(cloud.instanceColor?.array).toBe(colourArray);
    expect(cloud.geometry).toBe(geometry);
  });
});

describe("createExplosionLayer: input checks", () => {
  it("skips non-finite input", () => {
    const { layer, urls } = recorded();
    layer.add(vec(Number.NaN, 0, 0), 10, DEFAULT, 1);
    layer.add(vec(0, 0, 0), Number.POSITIVE_INFINITY, DEFAULT, 1);
    layer.add(vec(0, 0, 0), 10, DEFAULT, Number.NaN);
    layer.add(vec(0, 0, 0), 10, { ...DEFAULT, duration: Number.NaN }, 1);
    layer.update(ORIGIN, FACING, 1);
    expect(cloudMeshes(layer)).toEqual([]);
    expect(urls).toEqual([]);
  });

  it("skips a texture name outside oolite-particle-<name>.png, building no URL", () => {
    const { layer, urls } = recorded();
    for (const texture of [
      "../secret.png",
      "oolite-particle-cloud2.png?x=1",
      "https://example.com/oolite-particle-cloud2.png",
      "oolite-particle-CLOUD.png",
    ]) {
      layer.add(vec(0, 0, 0), 10, { ...DEFAULT, texture }, 1);
    }
    layer.update(ORIGIN, FACING, 1);
    expect(cloudMeshes(layer)).toEqual([]);
    expect(urls).toEqual([]);
  });

  it("loads the cloud texture under <baseUrl>textures/ on the first add only", () => {
    const { layer, urls } = recorded();
    layer.update(ORIGIN, FACING, 1);
    expect(urls).not.toContain("/base/textures/oolite-particle-cloud2.png");
    layer.add(vec(0, 0, 0), 10, DEFAULT, 1);
    layer.add(vec(1, 0, 0), 10, DEFAULT, 1);
    expect(
      urls.filter((url) => url === "/base/textures/oolite-particle-cloud2.png"),
    ).toHaveLength(1);
  });
});

describe("createExplosionLayer: the flash (OOFlashEffectEntity.m)", () => {
  it("uses Oolite's flash constants", () => {
    expect(FLASH_DURATION).toBe(0.4);
    expect(FLASH_ALPHA).toBe(0.5);
    expect(FLASH_GROWTH_FACTOR).toBe(150);
    expect(FLASH_MIN_GROWTH).toBe(600);
    const { layer } = recorded();
    layer.add(ORIGIN, 10, DEFAULT, 0);
    expect(flashOf(layer).instanceMatrix.count).toBe(EXPLOSION_POOL);
    const material = flashOf(layer).material as THREE.MeshBasicMaterial;
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.opacity).toBe(1);
    expect(material.depthWrite).toBe(false);
    expect(material.toneMapped).toBe(true);
    expect(flashOf(layer).geometry).toBe(cloudOf(layer).geometry);
  });

  it("starts at the radius and grows by max(150 * radius, 600) per second", () => {
    for (const radius of [2, 10, 40]) {
      const { layer } = recorded();
      const camera = vec(5e8, 0, -5e8);
      layer.add(vec(5e8 + 7, 0, -5e8), radius, DEFAULT, 3);
      layer.update(camera, FACING, 3);
      expect(flashAt(layer, 0).size).toBeCloseTo(radius, 3);
      expect(flashAt(layer, 0).position).toEqual(vec(7, 0, 0));
      layer.update(camera, FACING, 3.2);
      const growth = Math.max(150 * radius, 600);
      expect(flashAt(layer, 0).size).toBeCloseTo(radius + growth * 0.2, 2);
    }
  });

  it("fades in to 0.5 over 0.667 of its life and out to 0 at 0.4 s", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 0);
    const tf = 0.667 * FLASH_DURATION;
    const expected = (t: number): number =>
      FLASH_ALPHA *
      (t < tf ? t / tf : (FLASH_DURATION - t) / (FLASH_DURATION - tf));
    for (const t of [0, 0.05, 0.2, tf - 1e-3, tf + 1e-3, 0.3, 0.39]) {
      layer.update(ORIGIN, FACING, t);
      expect(flashOf(layer).visible).toBe(true);
      expect(flashAt(layer, 0).alpha, `t = ${String(t)}`).toBeCloseTo(
        expected(t),
        4,
      );
    }
    layer.update(ORIGIN, FACING, FLASH_DURATION + 1e-6);
    expect(flashOf(layer).visible).toBe(false);
    expect(flashOf(layer).count).toBe(0);
    // The cloud lives on for its own 1.5 s.
    expect(cloudOf(layer).visible).toBe(true);
  });

  it("keeps a flash when the cloud setting is shorter than the flash", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, { ...DEFAULT, duration: 0.1 }, 0);
    layer.update(ORIGIN, FACING, 0.2);
    expect(cloudOf(layer).visible).toBe(false);
    expect(flashOf(layer).visible).toBe(true);
    layer.update(ORIGIN, FACING, 0.5);
    expect(flashOf(layer).visible).toBe(false);
  });
});

describe("createExplosionLayer: a fixed number of draw objects", () => {
  it("has three draw objects before any add (the flash, the capsule's collapse of Phase 32 and the missile's bursts of Phase 35) and the cloud after the first, all hidden with nothing live", () => {
    const meshesOf = (layer: ExplosionLayer): number => {
      let meshes = 0;
      layer.root.traverse((object) => {
        if (object instanceof THREE.Mesh) meshes += 1;
      });
      return meshes;
    };
    const { layer } = recorded();
    expect(meshesOf(layer)).toBe(3);
    layer.update(ORIGIN, FACING, 1);
    expect(drawObjects(layer)).toBe(0);
    layer.add(ORIGIN, 10, DEFAULT, 1);
    expect(meshesOf(layer)).toBe(4);
    layer.update(ORIGIN, FACING, 3);
    expect(drawObjects(layer)).toBe(0);
  });

  it("shows two while an explosion is live, one after the flash, none after the cloud", () => {
    const { layer } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 0);
    layer.update(ORIGIN, FACING, 0.1);
    expect(drawObjects(layer)).toBe(2);
    layer.update(ORIGIN, FACING, 1);
    expect(drawObjects(layer)).toBe(1);
    layer.update(ORIGIN, FACING, 1.6);
    expect(drawObjects(layer)).toBe(0);
  });

  for (const count of [16, 50]) {
    it(`never makes a third draw object for ${String(count)} explosions in one frame`, () => {
      const { layer } = recorded();
      layer.add(vec(-100, 0, 0), 10, DEFAULT, 2);
      const children = [...layer.root.children];
      for (let i = 0; i < count; i += 1) {
        layer.add(vec(i * 100, 0, 0), 10, DEFAULT, 2);
      }
      layer.update(ORIGIN, FACING, 2.1);
      expect(drawObjects(layer)).toBe(2);
      expect(layer.root.children).toEqual(children);
      expect(cloudOf(layer).count).toBe(
        EXPLOSION_POOL * EXPLOSION_MAX_PARTICLES,
      );
      expect(flashOf(layer).count).toBe(EXPLOSION_POOL);
    });
  }
});

describe("createExplosionLayer: lazy textures and disposal", () => {
  it("loads nothing when built or updated with nothing added", () => {
    const { layer, urls } = recorded();
    layer.update(ORIGIN, FACING, 1);
    layer.update(vec(1, 2, 3), FACING, 2);
    expect(urls).toEqual([]);
  });

  it("loads the cloud and the flash texture once each on the first add, nothing after", () => {
    const { layer, urls, textures } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 1);
    expect(urls).toEqual([
      "/base/textures/oolite-particle-cloud2.png",
      "/base/textures/oolite-particle-flash.png",
    ]);
    layer.add(vec(1, 0, 0), 10, DEFAULT, 1);
    layer.add(vec(2, 0, 0), 10, WRECKAGE, 1, { flash: false });
    layer.update(ORIGIN, FACING, 1.1);
    expect(urls).toHaveLength(2);
    const cloudMaterial = cloudOf(layer).material as THREE.MeshBasicMaterial;
    const flashMaterial = flashOf(layer).material as THREE.MeshBasicMaterial;
    // The masks multiply the RGB before the tone map (rule P, exposure.ts).
    expect(cloudMaterial.map).toBe(textures[0]);
    expect(flashMaterial.map).toBe(textures[1]);
    for (const texture of textures) {
      expect(texture.colorSpace).toBe(THREE.NoColorSpace);
    }
  });

  it("frees every instanced mesh, the geometry, every material and every loaded texture once", () => {
    const { layer, textures } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 1);
    layer.add(vec(0, 0, 0), 10, FRAGMENTS, 1, { flash: false });
    const counted = new Map<string, number>();
    const count = (name: string, resource: { dispose(): void }): void => {
      counted.set(name, 0);
      const target = resource as unknown as {
        addEventListener(type: string, listener: () => void): void;
      };
      target.addEventListener("dispose", () => {
        counted.set(name, (counted.get(name) ?? 0) + 1);
      });
    };
    // The instance buffers belong to the meshes: only a mesh dispose frees them.
    count("cloudMesh", cloudOf(layer));
    count("flashMesh", flashOf(layer));
    count("geometry", cloudOf(layer).geometry);
    count("cloudMaterial", cloudOf(layer).material as THREE.Material);
    count("flashMaterial", flashOf(layer).material as THREE.Material);
    count("fragmentsMesh", cloudOf(layer, FRAGMENTS.texture));
    count(
      "fragmentsMaterial",
      cloudOf(layer, FRAGMENTS.texture).material as THREE.Material,
    );
    for (const [index, texture] of textures.entries()) {
      count(`texture${String(index)}`, texture);
    }
    // Three textures: the cloud, the flash and the fragments.
    expect(counted.size).toBe(10);
    layer.dispose();
    layer.dispose();
    for (const [name, disposals] of counted) {
      expect(disposals, name).toBe(1);
    }
  });

  it("is a no-op after dispose", () => {
    const { layer, urls } = recorded();
    layer.dispose();
    expect(() => {
      layer.add(vec(0, 0, 0), 10, DEFAULT, 1);
      layer.update(ORIGIN, FACING, 1);
    }).not.toThrow();
    expect(urls).toEqual([]);
    expect(drawObjects(layer)).toBe(0);
  });
});

describe("createExplosionLayer: the burst drifts with the dying ship (D-02)", () => {
  const position = vec(5, 6, 7);
  const camera = vec(0, 0, 0);

  /** The mean offset of every drawn particle from a still twin, per axis. */
  function centreShift(
    kind: ExplosionBurstKind | undefined,
    velocity: Vec3 | undefined,
    age: number,
  ): Vec3 {
    const still = recorded().layer;
    const moving = recorded().layer;
    const base: ExplosionAddOptions =
      kind === undefined ? { flash: false } : { flash: false, kind };
    still.add(position, 20, DEFAULT, 0, base);
    moving.add(
      position,
      20,
      DEFAULT,
      0,
      velocity === undefined ? base : { ...base, velocity },
    );
    still.update(camera, FACING, age);
    moving.update(camera, FACING, age);
    const a = particles(still);
    const b = particles(moving);
    expect(b).toHaveLength(a.length);
    expect(a.length).toBeGreaterThan(0);
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < a.length; i += 1) {
      x += (b[i]?.position.x ?? 0) - (a[i]?.position.x ?? 0);
      y += (b[i]?.position.y ?? 0) - (a[i]?.position.y ?? 0);
      z += (b[i]?.position.z ?? 0) - (a[i]?.position.z ?? 0);
    }
    return vec(x / a.length, y / a.length, z / a.length);
  }

  it("pins Oolite's two burst factors and the cloud cap", () => {
    expect(SMALL_BURST_DRIFT_FACTOR).toBe(1);
    expect(BIG_BURST_DRIFT_FACTOR).toBe(0.85);
    expect(CLOUD_DRIFT_FACTOR).toBe(1);
    expect(CLOUD_MAX_DRIFT_SPEED).toBe(1000);
  });

  it("moves a small burst's centre by velocity x t (1x): 5 m along +x in 0.5 s", () => {
    const shift = centreShift("small", vec(10, 0, 0), 0.5);
    expect(shift.x).toBeCloseTo(5, 3);
    expect(shift.y).toBeCloseTo(0, 3);
    expect(shift.z).toBeCloseTo(0, 3);
  });

  it("moves a big burst's centre at 0.85x: 4.25 m in 0.5 s", () => {
    const shift = centreShift("big", vec(10, 0, 0), 0.5);
    expect(shift.x).toBeCloseTo(4.25, 3);
  });

  it("moves the ordinary cloud at 1x, cut to 1000 m/s above that", () => {
    expect(centreShift(undefined, vec(10, 0, 0), 0.5).x).toBeCloseTo(5, 3);
    // 3000 m/s along +y is cut to 1000 m/s: 500 m in 0.5 s, not 1500 m.
    const fast = centreShift(undefined, vec(0, 3000, 0), 0.5);
    expect(fast.y).toBeCloseTo(500, 1);
    expect(fast.x).toBeCloseTo(0, 3);
  });

  it("leaves a still add exactly where it was: no velocity, or a zero one", () => {
    for (const velocity of [undefined, vec(0, 0, 0)]) {
      for (const kind of [undefined, "small", "big"] as const) {
        const shift = centreShift(kind, velocity, 0.4);
        expect(shift).toEqual(vec(0, 0, 0));
      }
    }
  });

  it("moves the flash with the whole velocity (OOFlashEffectEntity.m:74-76)", () => {
    const still = recorded().layer;
    const moving = recorded().layer;
    still.add(position, 20, DEFAULT, 0);
    moving.add(position, 20, DEFAULT, 0, { velocity: vec(10, 0, 0) });
    still.update(camera, FACING, 0.2);
    moving.update(camera, FACING, 0.2);
    expect(
      flashAt(moving, 0).position.x - flashAt(still, 0).position.x,
    ).toBeCloseTo(2, 3);
  });

  it("treats a non-finite component as 0 and keeps every instance finite at the sanitiser bound", () => {
    const shift = centreShift("small", vec(Number.NaN, 10, Infinity), 0.5);
    expect(shift.x).toBeCloseTo(0, 3);
    expect(shift.y).toBeCloseTo(5, 3);
    expect(shift.z).toBeCloseTo(0, 3);
    // MAX_ENTITY_VELOCITY (1e4) per component over a whole lifetime.
    const { layer } = recorded();
    layer.add(position, 20, DEFAULT, 0, {
      kind: "big",
      velocity: vec(1e4, -1e4, 1e4),
    });
    for (const t of [0, 0.5, 0.99]) {
      layer.update(camera, FACING, t);
      for (const particle of particles(layer)) {
        expect(Number.isFinite(particle.position.x)).toBe(true);
        expect(Number.isFinite(particle.position.y)).toBe(true);
        expect(Number.isFinite(particle.position.z)).toBe(true);
      }
    }
  });
});

describe("createExplosionLayer: one cloud mesh per particle texture (Phase 32, D-07)", () => {
  it("makes the fragments' own mesh on the first add that names their texture, loads it once and draws their particles there only", () => {
    const { layer, urls, textures } = recorded();
    layer.add(vec(0, 0, 0), 10, DEFAULT, 1);
    expect(cloudMeshes(layer)).toHaveLength(1);
    // The camera at x = 0: the ship's cloud stays at 0, the fragments at 500.
    layer.add(vec(500, 0, 0), 10, FRAGMENTS, 1, { flash: false });
    expect(cloudMeshes(layer)).toHaveLength(2);
    expect(urls).toEqual([
      "/base/textures/oolite-particle-cloud2.png",
      "/base/textures/oolite-particle-flash.png",
      "/base/textures/oolite-particle-fragments.png",
    ]);
    // A second fragments add makes no mesh and loads nothing.
    layer.add(vec(600, 0, 0), 10, FRAGMENTS, 1, { flash: false });
    expect(cloudMeshes(layer)).toHaveLength(2);
    expect(urls).toHaveLength(3);

    layer.update(ORIGIN, FACING, 1);
    // The cloud2 mesh holds the ship's 10 particles, all at its origin.
    expect(cloudOf(layer).count).toBe(10);
    for (const particle of particles(layer)) {
      expect(particle.position).toEqual(vec(0, 0, 0));
    }
    // The fragments mesh holds the two fragment explosions' 5 + 5.
    const fragments = particles(layer, FRAGMENTS.texture);
    expect(fragments).toHaveLength(10);
    expect(new Set(fragments.map((p) => p.position.x))).toEqual(
      new Set([500, 600]),
    );
    const material = cloudOf(layer, FRAGMENTS.texture)
      .material as THREE.MeshBasicMaterial;
    expect(material.map).toBe(textures[2]);
    expect(material).not.toBe(cloudOf(layer).material);
    // Raw texel values: the colour sprite multiplies colour x alpha as the mask does.
    expect(textures[2]?.colorSpace).toBe(THREE.NoColorSpace);
  });

  it("gives every texture's mesh the cloud's material, buffers and quad", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, 10, DEFAULT, 0);
    layer.add(ORIGIN, 10, FRAGMENTS, 0, { flash: false });
    const cloud = cloudOf(layer);
    const fragments = cloudOf(layer, FRAGMENTS.texture);
    const a = cloud.material as THREE.MeshBasicMaterial;
    const b = fragments.material as THREE.MeshBasicMaterial;
    for (const key of [
      "blending",
      "transparent",
      "opacity",
      "depthWrite",
      "toneMapped",
      "fog",
    ] as const) {
      expect(b[key], key).toBe(a[key]);
    }
    expect(b.blending).toBe(THREE.AdditiveBlending);
    expect(fragments.geometry).toBe(cloud.geometry);
    expect(fragments.instanceMatrix.count).toBe(
      EXPLOSION_POOL * EXPLOSION_MAX_PARTICLES,
    );
    expect(fragments.instanceColor?.count).toBe(
      EXPLOSION_POOL * EXPLOSION_MAX_PARTICLES,
    );
    expect(fragments.frustumCulled).toBe(false);
  });

  it("draws the fragments with their own setting's formulas: 5 particles, alpha 0.25, gone after 1.85 s", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, 10, { ...FRAGMENTS, colorOrder: "white" }, 0, {
      flash: false,
    });
    layer.update(ORIGIN, FACING, 0);
    const start = particles(layer, FRAGMENTS.texture);
    expect(start).toHaveLength(5);
    for (const { display } of start) {
      // A white grey draw lies in [0, 1): times alpha 0.25.
      expect(display[0]).toBeLessThan(0.25);
    }
    layer.update(ORIGIN, FACING, 1.84);
    expect(cloudOf(layer, FRAGMENTS.texture).visible).toBe(true);
    layer.update(ORIGIN, FACING, 1.85);
    expect(cloudOf(layer, FRAGMENTS.texture).visible).toBe(false);
    expect(cloudOf(layer, FRAGMENTS.texture).count).toBe(0);
  });

  it("hides a texture's mesh once its explosions expire while another texture still draws", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, 10, WRECKAGE, 0, { flash: false });
    layer.add(ORIGIN, 10, FRAGMENTS, 0, { flash: false, variant: 1 });
    layer.update(ORIGIN, FACING, 1);
    expect(drawObjects(layer)).toBe(2);
    layer.update(ORIGIN, FACING, 2);
    expect(cloudOf(layer, FRAGMENTS.texture).visible).toBe(false);
    expect(cloudOf(layer).visible).toBe(true);
    expect(drawObjects(layer)).toBe(1);
  });

  it("empties every texture's mesh on clear and draws the next add of each", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, 10, DEFAULT, 0);
    layer.add(ORIGIN, 10, FRAGMENTS, 0, { flash: false });
    layer.update(ORIGIN, FACING, 0.1);
    expect(drawObjects(layer)).toBe(3);
    layer.clear();
    expect(drawObjects(layer)).toBe(0);
    layer.add(ORIGIN, 10, FRAGMENTS, 0.1, { flash: false });
    layer.update(ORIGIN, FACING, 0.2);
    expect(drawObjects(layer)).toBe(1);
    expect(cloudOf(layer, FRAGMENTS.texture).count).toBe(5);
  });

  it("moves a reused slot's particles to the new setting's mesh", () => {
    const { layer } = recorded();
    // Sixteen live ship explosions, then a seventeenth add of the fragments
    // replaces the first: its slot draws in the fragments mesh now.
    for (let i = 0; i < EXPLOSION_POOL; i += 1) {
      layer.add(vec(i, 0, 0), 10, DEFAULT, 0);
    }
    layer.add(vec(99, 0, 0), 10, FRAGMENTS, 0, { flash: false });
    layer.update(ORIGIN, FACING, 0.1);
    expect(cloudOf(layer).count).toBe(
      (EXPLOSION_POOL - 1) * EXPLOSION_MAX_PARTICLES,
    );
    expect(cloudOf(layer, FRAGMENTS.texture).count).toBe(5);
  });
});

describe("createExplosionLayer: the draw-call bound and no per-frame allocation (Phase 32, D-07, T-32-12)", () => {
  /**
   * A ship's explosion, a wreckage-component wreck (the cloud and the
   * fragments), a more-wreckage5 wreck (the fragments b), a capsule's
   * collapse and a missile's detonation, all added at `at`.
   */
  function everything(layer: ExplosionLayer, at: number): void {
    layer.add(vec(0, 0, -500), 10, DEFAULT, at);
    layer.add(vec(100, 0, -500), 17, WRECKAGE, at, { flash: false });
    layer.add(vec(100, 0, -500), 17, FRAGMENTS, at, {
      flash: false,
      variant: 1,
    });
    layer.add(vec(-100, 0, -500), 22, FRAGMENTS_B, at, { flash: false });
    layer.addCollapse(vec(0, 100, -500), at);
    layer.addMissileBurst(vec(0, -100, -500), vec(0, 0, -1), "detonation", at);
  }

  it("draws exactly six meshes with every texture, the flash, the collapse and a missile's burst live: cloud2, fragments, fragments b, flash, collapse, burst", () => {
    const { layer } = recorded();
    everything(layer, 0);
    layer.update(ORIGIN, FACING, 0.1);
    expect(drawObjects(layer)).toBe(6);
    expect(cloudMeshes(layer).map((mesh) => mesh.name)).toEqual([
      "explosionCloud:oolite-particle-cloud2.png",
      "explosionCloud:oolite-particle-fragments.png",
      "explosionCloud:oolite-particle-fragments2.png",
    ]);
    for (const mesh of cloudMeshes(layer)) {
      expect(mesh.visible, mesh.name).toBe(true);
    }
    expect(flashOf(layer).visible).toBe(true);
    // A second wave of the same adds makes no further mesh.
    everything(layer, 0.1);
    layer.update(ORIGIN, FACING, 0.2);
    expect(drawObjects(layer)).toBe(6);
    expect(cloudMeshes(layer)).toHaveLength(3);
  });

  it("draws two meshes, the cloud and the flash, with only a ship's explosion live, as before", () => {
    const { layer } = recorded();
    layer.add(ORIGIN, 10, DEFAULT, 0);
    layer.update(ORIGIN, FACING, 0.1);
    expect(drawObjects(layer)).toBe(2);
    expect(cloudMeshes(layer)).toHaveLength(1);
    expect(flashOf(layer).visible).toBe(true);
  });

  it("keeps every mesh's instance buffers over 600 updates with all of them live", () => {
    const { layer } = recorded();
    everything(layer, 0);
    layer.update(ORIGIN, FACING, 0);
    const meshes = [...cloudMeshes(layer), flashOf(layer)];
    expect(meshes).toHaveLength(4);
    const before = meshes.map((mesh) => ({
      matrix: mesh.instanceMatrix,
      matrixArray: mesh.instanceMatrix.array,
      colour: mesh.instanceColor,
      colourArray: mesh.instanceColor?.array,
    }));
    const children = [...layer.root.children];
    for (let frame = 1; frame <= 600; frame += 1) {
      const t = frame / 600;
      // Keep every texture live: a fresh wave before the shortest expires.
      if (frame % 120 === 0) everything(layer, t);
      layer.update(ORIGIN, FACING, t);
      expect(drawObjects(layer)).toBeGreaterThanOrEqual(4);
    }
    expect(layer.root.children).toEqual(children);
    for (const [index, mesh] of meshes.entries()) {
      const was = before[index];
      expect(mesh.instanceMatrix, mesh.name).toBe(was?.matrix);
      expect(mesh.instanceMatrix.array, mesh.name).toBe(was?.matrixArray);
      expect(mesh.instanceColor, mesh.name).toBe(was?.colour);
      expect(mesh.instanceColor?.array, mesh.name).toBe(was?.colourArray);
    }
  });
});
