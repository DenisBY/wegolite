// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape capsule's explosion, the owner's "Collapse" (AI-17, Phase 32
 * D-06 amended, D-06a, D-06b; a recorded FIDELITY divergence from Oolite's
 * `[slowcloud, fastspark, flash]`).
 *
 * The look is the approved mockup, `32-EXPLOSION-MOCKUP.md`'s
 * `createCollapse`, ported verbatim: for `PINCH` (85 ms) after the death the
 * capsule's glow (the blur texture) and a thin ring shrink into a point; then
 * a hard white flash (the flash texture, 0.14 s), a short white blur (0.2 s),
 * an uneven star of rays (0.4 s), a shock ring out to about 7 capsule radii
 * (0.5 s) with a fainter echo ring (0.06 to 0.7 s after the pinch), a
 * blue-white afterglow cooling to deep blue over 1 s, and 12 motes of cold
 * light that drift out at 9 to 26 m/s, glint and wink off (1.0 to 1.6 s). At
 * most `COLLAPSE_MAX_SPRITES` (18) sprites at once, nothing after
 * `COLLAPSE_SECONDS`. The ring, rays and glint shapes are the mockup's
 * `FRAGMENT_SHADER` functions; the billboard is its `uploadSprites` (the
 * camera's own right and up axes orient every quad, Oolite's shared
 * billboard). Sizes are the mockup's, in metres of its `CAPSULE_RADIUS` 5.9
 * (`COLLAPSE_RADIUS`; the compiled capsule is 5.8928 m).
 *
 * Two departures from the mockup's drawing, neither in its look: the mockup's
 * `MIN_SPRITE_PIXELS` floor is dropped, because the explosion layer's `update`
 * gets no camera projection; and the collapse's centre drifts with the dead
 * capsule's velocity, as every explosion of the layer does (the cloud's D-02
 * drift), where the mockup showed a capsule at rest.
 *
 * **Drawing.** One `THREE.Mesh` over an `InstancedBufferGeometry` quad and one
 * `ShaderMaterial`, over a fixed pool of `COLLAPSE_POOL` collapses of
 * `COLLAPSE_MAX_SPRITES` instances each: one draw call while any collapse is
 * live, none otherwise, however many capsules die. An add takes a slot that
 * no longer draws; only when every slot still draws does it replace the
 * collapse that started first. The instance arrays are allocated once;
 * `update` writes them in place and sets `instanceCount`, with no allocation
 * per frame. The material blends additively without depth test or depth
 * writes, and its fragment shader ends in `<tonemapping_fragment>` and
 * `<colorspace_fragment>`: the sprite colour, already multiplied by its alpha
 * as the mockup's display values are, reaches the tone map in RGB with alpha
 * 1 (rule P, `src/render/exposure.ts`).
 *
 * **Tone gains (D-06b).** The mockup's colours are display values: its
 * fragment shader writes them straight to the screen. The game sends every
 * sprite through its tone map, Oolite's `ACESFilm` and `pow(1/2.2)` encode
 * (`src/render/exposure.ts`), which dims white to 0.80 and lifts dim blues
 * (the afterglow's peak, 0.30 0.39 0.50, would show as 0.51 0.58 0.63). So
 * each segment's colour is multiplied by one gain triple (`GAIN_WHITE` to
 * `GAIN_MOTE`), solved on the CPU twin of the tone map
 * (`src/render/oolite-output.ts`, `ooliteAcesFilm` and `ooliteEncode`) so the
 * segment's peak colour lands on the mockup's display value, a full channel
 * on 0.95 (a display of 1 would need an infinite input).
 * `tests/render/collapse-tone.test.ts` holds every peak within 10% of the
 * mockup. A single scalar per segment fits the white segments but not the
 * tinted ones (the afterglow's best scalar misses by 11%), because the curve
 * changes their channel ratios, hence a gain per channel. The gains touch the
 * colours only: the sizes, radii, timings and shapes are the mockup's, and the
 * `DARK` cut-off reads the colour before the gain.
 *
 * **Presentation only.** The motes' random values come from mulberry32 (the
 * mockup's `createRandom`) seeded with a 32-bit FNV-1a hash of the event
 * position's three `Math.fround` coordinates, never from a sim stream or an
 * entity id. `update` evaluates every sprite as a closed function of the time
 * since the death, so a frame-rate change does not change the picture.
 * Camera-relative like the rest of the layer: the centre is kept in float64
 * and the camera subtracted before the float32 write.
 *
 * **Textures.** `oolite-particle-blur.png` and `oolite-particle-flash.png` are
 * requested through `loadTexture` on the first `add`, never at a cold start,
 * as raw coverage masks (`NoColorSpace`). They belong to whoever supplies the
 * loader: the explosion layer shares them with its own and frees them;
 * `dispose` here frees the geometry and the material.
 */

import * as THREE from "three";
import type { Vec3 } from "../../sim/math.js";

/** The most sprites one collapse draws at once: 6 shapes and 12 motes. */
export const COLLAPSE_MAX_SPRITES = 18;

/** Seconds after the death by which a collapse draws nothing (the mockup's `duration`). */
export const COLLAPSE_SECONDS = 1.7;

/** Collapses drawn at once; a further one replaces the one that started first. */
export const COLLAPSE_POOL = 8;

/** Seconds of implosion before the release (the mockup's `PINCH`). */
export const PINCH = 0.085;

/** The mockup's capsule radius in metres, the unit of its sizes (`CAPSULE_RADIUS`). */
export const COLLAPSE_RADIUS = 5.9;

/** Motes of cold light per collapse. */
export const COLLAPSE_MOTES = 12;

/** Load one texture by URL; the explosion layer passes its shared loader. */
export type CollapseTextureLoader = (url: string) => THREE.Texture;

/** The collapse sprites of the explosion layer. */
export interface CollapseLayer {
  /** The one draw object, hidden while no collapse is live. */
  readonly mesh: THREE.Mesh;
  /**
   * Add a collapse at `position` (world space), starting at `flightTime` and
   * drifting at `velocity` m/s (a non-finite component counts as 0). A
   * non-finite position or time is skipped.
   */
  add(position: Vec3, flightTime: number, velocity?: Vec3): void;
  /**
   * Rewrite the live sprites camera-relative, facing the camera, and retire
   * the expired collapses. `flightTime` is the clock they were added with.
   */
  update(
    cameraWorld: Vec3,
    cameraQuaternion: THREE.Quaternion,
    flightTime: number,
  ): void;
  /** Drop every collapse and hide the mesh; the buffers stay for the next add. */
  clear(): void;
  /** Free the geometry, its instance buffers and the material. */
  dispose(): void;
}

// The sprite kinds the fragment shader draws (the mockup's numbers).
const KIND_BLUR = 0;
const KIND_FLASH = 1;
const KIND_RING = 5;
const KIND_RAYS = 6;
const KIND_GLINT = 8;

/** Where the ring sits inside its quad, as a fraction of the half edge (the shader's RING_RADIUS). */
const RING_RADIUS = 0.75;

/**
 * Colours below this are not worth a sprite (the mockup's `DARK`), compared
 * with the mockup's own colour before the tone gain, so the gains move no
 * segment's end.
 */
const DARK = 1 / 512;

/** One tone gain per channel (red, green, blue). */
type Gain = readonly [number, number, number];

/** The tone gain of the white segments: the pinch glow, the flash, the release blur and the rays. */
const GAIN_WHITE: Gain = [3.49, 3.49, 3.49];
/** The tone gain of the ring that falls in during the pinch. */
const GAIN_PINCH_RING: Gain = [0.558, 1.066, 2.212];
/** The tone gain of the shock ring. */
const GAIN_SHOCK: Gain = [1.485, 3.581, 3.546];
/** The tone gain of the echo ring. */
const GAIN_ECHO: Gain = [0.341, 0.344, 0.571];
/** The tone gain of the afterglow. */
const GAIN_AFTERGLOW: Gain = [0.424, 0.472, 0.643];
/** The tone gain of the motes. */
const GAIN_MOTE: Gain = [0.342, 1.051, 3.561];

const TAU = Math.PI * 2;

const BLUR_TEXTURE = "oolite-particle-blur.png";
const FLASH_TEXTURE = "oolite-particle-flash.png";

const CAPACITY = COLLAPSE_POOL * COLLAPSE_MAX_SPRITES;

// Per mote: direction (3), speed, life, size, spin, twinkle, phase.
const MOTE_FLOATS = 9;

const VERTEX_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute vec3 iCentre; // the sprite's centre, camera-relative
attribute vec3 iRight;  // half the quad's first edge
attribute vec3 iUp;     // half the quad's second edge
attribute vec3 iColour; // display colour, already multiplied by alpha
attribute vec4 iShape;  // kind and three parameters

varying vec2 vPoint;    // -1..1 across the quad
varying vec3 vColour;
varying vec4 vShape;

void main() {
  vPoint = position.xy * 2.0;
  vColour = iColour;
  vShape = iShape;
  vec3 world = iCentre + iRight * vPoint.x + iUp * vPoint.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);

  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

#define RING_RADIUS 0.75
#define KIND_BLUR 0
#define KIND_FLASH 1
#define KIND_RING 5
#define KIND_RAYS 6

uniform sampler2D uBlur;
uniform sampler2D uFlash;

varying vec2 vPoint;
varying vec3 vColour;
varying vec4 vShape;

// A soft ring at RING_RADIUS of the quad's half edge; "width" is a fraction of
// that radius. "fill" adds the faint inside of a bubble, brighter at the rim.
float ring(vec2 p, float width, float fill) {
  float r = length(p) / RING_RADIUS;
  float d = (r - 1.0) / width;
  float band = exp(-d * d);
  float inside = fill * r * r * r * step(r, 1.0);
  return min(1.0, band + inside);
}

// An uneven star: five strong rays and eleven fine ones, some longer than others.
float rays(vec2 p, float reach, float seed) {
  float r = length(p);
  float a = atan(p.y, p.x);
  float strong = pow(0.5 + 0.5 * sin(a * 5.0 + seed * 6.2832), 8.0);
  float fine = pow(0.5 + 0.5 * sin(a * 11.0 - seed * 11.0 + 1.3), 12.0);
  float uneven = 0.6 + 0.4 * sin(a * 2.0 + seed * 3.7);
  float longRay = max(0.0, 1.0 - r / (reach * uneven));
  float shortRay = max(0.0, 1.0 - r / (reach * 0.55));
  return min(1.0, strong * longRay * longRay + 0.6 * fine * shortRay * shortRay);
}

// A tumbling flake: a small point, and a four-armed glint that "flash" (0 to 1)
// lights up when a face catches the light.
float glint(vec2 p, float flash) {
  vec2 a = abs(p);
  float core = max(0.0, 1.0 - dot(p, p) * 30.0);
  float armX = max(0.0, 1.0 - a.x) * max(0.0, 1.0 - a.y * 9.0);
  float armY = max(0.0, 1.0 - a.y) * max(0.0, 1.0 - a.x * 9.0);
  return min(1.0, core * core * (0.35 + 0.65 * flash) + flash * (armX * armX + armY * armY));
}

void main() {
  vec2 uv = vPoint * 0.5 + 0.5;
  // Screen-space gradients are taken here, outside the branches below.
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  int kind = int(vShape.x + 0.5);
  vec3 colour;
  if (kind == KIND_BLUR) {
    colour = vColour * textureGrad(uBlur, uv, dx, dy).r;
  } else if (kind == KIND_FLASH) {
    colour = vColour * textureGrad(uFlash, uv, dx, dy).r;
  } else if (kind == KIND_RING) {
    colour = vColour * ring(vPoint, vShape.y, vShape.z);
  } else if (kind == KIND_RAYS) {
    colour = vColour * rays(vPoint, vShape.y, vShape.z);
  } else {
    colour = vColour * glint(vPoint, vShape.y);
  }
  // Alpha 1 under additive blending: the light's value reaches the tone map
  // unchanged (rule P).
  gl_FragColor = vec4(colour, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <logdepthbuf_fragment>
}
`;

function finiteVec(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/** `n` when it is a finite number, else 0 (a missing velocity component). */
function finiteOr0(n: number | undefined): number {
  return n !== undefined && Number.isFinite(n) ? n : 0;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

/** Fast at first, then settling: 0 at u = 0, 1 at u = 1. */
function easeOut(u: number): number {
  const rest = 1 - clamp01(u);
  return 1 - rest * rest * rest;
}

/** 1 at t = 0 falling to 0 at t = life; a higher power drops sooner. */
function fadeOut(t: number, life: number, power: number): number {
  return t >= life ? 0 : Math.pow(1 - t / life, power);
}

// Reused by `seedOf`: the float32 coordinates and their bits.
const seedFloats = new Float32Array(3);
const seedBits = new Uint32Array(seedFloats.buffer);

/**
 * A 32-bit FNV-1a hash of the position's three `Math.fround` coordinates,
 * byte by byte from the least significant (independent of the platform's
 * byte order).
 */
function seedOf(position: Vec3): number {
  seedFloats[0] = position.x;
  seedFloats[1] = position.y;
  seedFloats[2] = position.z;
  let h = 0x811c9dc5;
  for (let word = 0; word < 3; word += 1) {
    const bits = seedBits[word] ?? 0;
    for (let shift = 0; shift < 32; shift += 8) {
      h ^= (bits >>> shift) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h;
}

export function createCollapseLayer(
  loadTexture: CollapseTextureLoader,
  baseUrl: string,
): CollapseLayer {
  // Per slot (float64 where it is a world value or a time). NaN marks an empty slot.
  const origin = new Float64Array(COLLAPSE_POOL * 3);
  const velocity = new Float64Array(COLLAPSE_POOL * 3);
  const startTime = new Float64Array(COLLAPSE_POOL).fill(Number.NaN);
  const raySeed = new Float64Array(COLLAPSE_POOL);
  const motes = new Float64Array(COLLAPSE_POOL * COLLAPSE_MOTES * MOTE_FLOATS);
  // Where the next add starts to look for a slot: after the last one taken.
  let head = 0;
  let disposed = false;
  let texturesLoaded = false;

  // The unit quad (corners at +-0.5) every instance scales.
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const instanceAttributes: THREE.InstancedBufferAttribute[] = [];
  function instanced(name: string, itemSize: number): Float32Array {
    const array = new Float32Array(CAPACITY * itemSize);
    const attribute = new THREE.InstancedBufferAttribute(array, itemSize);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    instanceAttributes.push(attribute);
    return array;
  }
  const centres = instanced("iCentre", 3);
  const rights = instanced("iRight", 3);
  const ups = instanced("iUp", 3);
  const colours = instanced("iColour", 3);
  const shapes = instanced("iShape", 4);
  geometry.instanceCount = 0;

  const uniforms: Record<
    "uBlur" | "uFlash",
    THREE.IUniform<THREE.Texture | null>
  > = {
    uBlur: { value: null },
    uFlash: { value: null },
  };
  const material = new THREE.ShaderMaterial({
    name: "explosionCollapse",
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "explosionCollapse";
  // The instances are placed in the vertex shader: never cull by the quad.
  mesh.frustumCulled = false;
  mesh.visible = false;

  // The frame being written: the camera's axes, the collapse's
  // camera-relative centre and the sprites written so far.
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let count = 0;

  function loadOnce(file: string): THREE.Texture {
    const texture = loadTexture(`${baseUrl}textures/${file}`);
    // A coverage mask: the raw stored value, no colour-space decode.
    texture.colorSpace = THREE.NoColorSpace;
    return texture;
  }

  function hide(): void {
    count = 0;
    geometry.instanceCount = 0;
    mesh.visible = false;
  }

  /** Whether the slot draws `t` seconds after its start. */
  function draws(t: number): boolean {
    return t >= 0 && t < COLLAPSE_SECONDS;
  }

  /**
   * One camera-facing sprite at the offset (ox, oy, oz) from the collapse's
   * centre, `size` metres across, turned by `roll` about the view axis. A
   * colour below DARK is no sprite.
   */
  function sprite(
    kind: number,
    ox: number,
    oy: number,
    oz: number,
    size: number,
    roll: number,
    r: number,
    g: number,
    b: number,
    gain: Gain,
    p0: number,
    p1: number,
  ): void {
    if (Math.max(r, g, b) < DARK || count === CAPACITY) return;
    const half = size / 2;
    const cos = Math.cos(roll);
    const sin = Math.sin(roll);
    const at3 = count * 3;
    centres[at3] = cx + ox;
    centres[at3 + 1] = cy + oy;
    centres[at3 + 2] = cz + oz;
    rights[at3] = (right.x * cos + up.x * sin) * half;
    rights[at3 + 1] = (right.y * cos + up.y * sin) * half;
    rights[at3 + 2] = (right.z * cos + up.z * sin) * half;
    ups[at3] = (up.x * cos - right.x * sin) * half;
    ups[at3 + 1] = (up.y * cos - right.y * sin) * half;
    ups[at3 + 2] = (up.z * cos - right.z * sin) * half;
    colours[at3] = r * gain[0];
    colours[at3 + 1] = g * gain[1];
    colours[at3 + 2] = b * gain[2];
    const at4 = count * 4;
    shapes[at4] = kind;
    shapes[at4 + 1] = p0;
    shapes[at4 + 2] = p1;
    shapes[at4 + 3] = 0;
    count += 1;
  }

  /** A soft ring of the given radius; `width` a fraction of it, `fill` the bubble inside. */
  function ring(
    radius: number,
    width: number,
    fill: number,
    r: number,
    g: number,
    b: number,
    gain: Gain,
  ): void {
    sprite(
      KIND_RING,
      0,
      0,
      0,
      (2 * radius) / RING_RADIUS,
      0,
      r,
      g,
      b,
      gain,
      width,
      fill,
    );
  }

  /** The mockup's `createCollapse` emit for one slot, `t` seconds after the death. */
  function emit(slot: number, t: number): void {
    const R = COLLAPSE_RADIUS;
    if (t < PINCH) {
      const u = t / PINCH;
      // The pod turns to light and shrinks...
      const glow = 0.7 + 0.3 * u;
      sprite(
        KIND_BLUR,
        0,
        0,
        0,
        R * mix(4.8, 1.6, u * u),
        0,
        glow,
        glow,
        glow,
        GAIN_WHITE,
        0,
        0,
      );
      // ...while a ring falls in on it, brightening as it goes.
      const level = 0.2 + 0.7 * u;
      ring(
        R * mix(3.4, 0.5, u * u),
        0.07,
        0,
        0.75 * level,
        0.9 * level,
        level,
        GAIN_PINCH_RING,
      );
      return;
    }

    const s = t - PINCH; // seconds since the release

    // The pinch: a hard white point with a star of rays.
    if (s < 0.14) {
      const u = s / 0.14;
      const level = (1 - u) * (1 - u);
      sprite(
        KIND_FLASH,
        0,
        0,
        0,
        70 + 70 * easeOut(u),
        0,
        level,
        level,
        level,
        GAIN_WHITE,
        0,
        0,
      );
    }
    if (s < 0.2) {
      const level = fadeOut(s, 0.2, 1.5);
      sprite(
        KIND_BLUR,
        0,
        0,
        0,
        22 + 18 * easeOut(s / 0.2),
        0,
        level,
        level,
        level,
        GAIN_WHITE,
        0,
        0,
      );
    }
    if (s < 0.4) {
      const u = s / 0.4;
      const level = Math.pow(1 - u, 1.2);
      sprite(
        KIND_RAYS,
        0,
        0,
        0,
        R * 15,
        0.3 * u,
        mix(1, 0.55, u) * level,
        mix(1, 0.75, u) * level,
        level,
        GAIN_WHITE,
        mix(0.95, 0.3, easeOut(u)),
        raySeed[slot] ?? 0,
      );
    }

    // The shock bubble, and a fainter echo behind it.
    if (s < 0.5) {
      const u = s / 0.5;
      const level = Math.pow(1 - u, 1.5);
      ring(
        R * (0.5 + 6.5 * easeOut(u)),
        0.055 - 0.025 * u,
        0.16,
        mix(0.9, 0.35, u) * level,
        mix(0.97, 0.6, u) * level,
        level,
        GAIN_SHOCK,
      );
    }
    if (s > 0.06 && s < 0.7) {
      const u = (s - 0.06) / 0.64;
      const level = 0.4 * Math.pow(1 - u, 1.5);
      ring(
        R * (0.4 + 3.8 * easeOut(u)),
        0.07,
        0,
        0.4 * level,
        0.62 * level,
        level,
        GAIN_ECHO,
      );
    }

    // The afterglow, cooling from white-blue to deep blue.
    if (s < 1.0) {
      const u = s / 1.0;
      const level = 0.5 * Math.pow(1 - u, 2);
      sprite(
        KIND_BLUR,
        0,
        0,
        0,
        R * (5 + 5 * easeOut(u)),
        0,
        mix(0.6, 0.2, u) * level,
        mix(0.78, 0.4, u) * level,
        level,
        GAIN_AFTERGLOW,
        0,
        0,
      );
    }

    // Motes of cold light drift out, glinting, and wink off.
    for (let i = 0; i < COLLAPSE_MOTES; i += 1) {
      const at = (slot * COLLAPSE_MOTES + i) * MOTE_FLOATS;
      const life = motes[at + 4] ?? 0;
      if (s >= life) continue;
      const d = 4 + (motes[at + 3] ?? 0) * s;
      const wave = Math.sin((motes[at + 7] ?? 0) * s + (motes[at + 8] ?? 0));
      const level = clamp01(s / 0.15) * Math.min(1, (life - s) / 0.4);
      sprite(
        KIND_GLINT,
        (motes[at] ?? 0) * d,
        (motes[at + 1] ?? 0) * d,
        (motes[at + 2] ?? 0) * d,
        motes[at + 5] ?? 0,
        (motes[at + 6] ?? 0) * s,
        0.7 * level,
        0.85 * level,
        level,
        GAIN_MOTE,
        0.25 + 0.75 * Math.pow(wave * wave, 3),
        0,
      );
    }
  }

  /**
   * The first slot from `head` on that draws nothing at `flightTime`; with
   * none, the slot with the earliest start.
   */
  function takeSlot(flightTime: number): number {
    let earliest = head;
    for (let i = 0; i < COLLAPSE_POOL; i += 1) {
      const slot = (head + i) % COLLAPSE_POOL;
      const start = startTime[slot] ?? Number.NaN;
      if (!draws(flightTime - start)) return slot;
      if (start < (startTime[earliest] ?? Number.NaN)) earliest = slot;
    }
    return earliest;
  }

  return {
    mesh,
    add(position, flightTime, drift): void {
      if (disposed) return;
      if (!finiteVec(position) || !Number.isFinite(flightTime)) return;
      if (!texturesLoaded) {
        // The first collapse: both textures, once each.
        texturesLoaded = true;
        uniforms.uBlur.value = loadOnce(BLUR_TEXTURE);
        uniforms.uFlash.value = loadOnce(FLASH_TEXTURE);
      }
      const slot = takeSlot(flightTime);
      head = (slot + 1) % COLLAPSE_POOL;
      origin[slot * 3] = position.x;
      origin[slot * 3 + 1] = position.y;
      origin[slot * 3 + 2] = position.z;
      velocity[slot * 3] = finiteOr0(drift?.x);
      velocity[slot * 3 + 1] = finiteOr0(drift?.y);
      velocity[slot * 3 + 2] = finiteOr0(drift?.z);
      startTime[slot] = flightTime;

      // Render-only randomness: mulberry32 (the mockup's createRandom) seeded
      // from the event position, never a sim stream or an entity id. The draw
      // order is the mockup's: the ray seed, then per mote its direction (z,
      // then longitude), speed, life, size, spin, twinkle and phase.
      let state = seedOf(position);
      const next = (): number => {
        state = (state + 0x6d2b79f5) >>> 0;
        let z = state;
        z = Math.imul(z ^ (z >>> 15), z | 1);
        z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
        return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
      };
      const range = (low: number, high: number): number =>
        low + (high - low) * next();
      raySeed[slot] = next();
      for (let i = 0; i < COLLAPSE_MOTES; i += 1) {
        const at = (slot * COLLAPSE_MOTES + i) * MOTE_FLOATS;
        const z = 2 * next() - 1;
        const longitude = TAU * next();
        const around = Math.sqrt(1 - z * z);
        motes[at] = around * Math.cos(longitude);
        motes[at + 1] = around * Math.sin(longitude);
        motes[at + 2] = z;
        motes[at + 3] = range(9, 26); // speed, m/s
        motes[at + 4] = range(1.0, 1.6); // life after the pinch, s
        motes[at + 5] = range(5, 7.5); // size, m
        motes[at + 6] = range(-2, 2); // spin, rad/s
        motes[at + 7] = range(7, 14); // twinkle, rad/s
        motes[at + 8] = next() * TAU; // phase
      }
    },
    update(cameraWorld, cameraQuaternion, flightTime): void {
      if (disposed) return;
      if (!finiteVec(cameraWorld) || !Number.isFinite(flightTime)) {
        hide();
        return;
      }
      right.set(1, 0, 0).applyQuaternion(cameraQuaternion);
      up.set(0, 1, 0).applyQuaternion(cameraQuaternion);
      count = 0;
      for (let slot = 0; slot < COLLAPSE_POOL; slot += 1) {
        const start = startTime[slot] ?? Number.NaN;
        if (Number.isNaN(start)) continue;
        const t = flightTime - start;
        // Expired, or started in the future (a Load rewound the clock): the
        // slot is freed and never comes back.
        if (!draws(t)) {
          startTime[slot] = Number.NaN;
          continue;
        }
        // The float64 subtraction happens here, before any float32 write.
        cx =
          (origin[slot * 3] ?? 0) +
          (velocity[slot * 3] ?? 0) * t -
          cameraWorld.x;
        cy =
          (origin[slot * 3 + 1] ?? 0) +
          (velocity[slot * 3 + 1] ?? 0) * t -
          cameraWorld.y;
        cz =
          (origin[slot * 3 + 2] ?? 0) +
          (velocity[slot * 3 + 2] ?? 0) * t -
          cameraWorld.z;
        emit(slot, t);
      }
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      if (count > 0) {
        for (const attribute of instanceAttributes) {
          attribute.needsUpdate = true;
        }
      }
    },
    clear(): void {
      startTime.fill(Number.NaN);
      hide();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      hide();
      geometry.dispose();
      material.dispose();
    },
  };
}
