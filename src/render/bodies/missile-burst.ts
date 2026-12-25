// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's explosion, the owner's "Fireball" in two looks (CBT-22,
 * Phase 35 D-06, D-06a, D-07, D-08; a recorded FIDELITY divergence from
 * Oolite's cloud and `explosion_type` bursts).
 *
 * The look is the approved mockup, `35-EXPLOSION-MOCKUP.md`, ported number by
 * number. **Detonation** (`createFireballDetonation`, the warhead goes off): a
 * hard white flash (0.16 s) and core (0.22 s), the fire's own light (1 s),
 * nine torn puffs of fire that cool from white to red and lean the way the
 * missile flew, six burning shards with trails, fourteen short sparks and
 * eight glinting flakes; at most `MISSILE_BURST_MAX_SPRITES` (40) sprites,
 * nothing after `DETONATION_LIFE_S`. **Break-up** (`createFireballBreakup`,
 * any end without a blast): a small dull light (0.4 s), three small fires, six
 * smouldering scraps and six flakes that go on forward; at most 16 sprites,
 * nothing after `BREAKUP_LIFE_S`. The mockup's table says 1.6 s for the
 * break-up, its code lets a flake live up to 1.8 s; the code is the look.
 *
 * **The burst stays where it was added** (D-06a): `add` takes no velocity on
 * purpose. Oolite lets the explosion fly on with the missile, about 750 m/s,
 * past the target. Only the direction of flight shapes the picture.
 *
 * Departures from the mockup's drawing, none in its look: only the five
 * shapes the design uses are ported (blur, flash, fire, streak, glint); the
 * depth test is on, because a missile ends near hulls and a fire 100 m wide
 * must not shine through one (the mockup has no hulls); and the mockup's
 * `MIN_SPRITE_PIXELS` floor is applied in the vertex shader
 * (`uMinHalfExtentPx`, as in `laser-shots.ts`), because the explosion layer's
 * `update` gets no camera projection. The floor is needed: without it a spark,
 * 3.4 m wide, is thinner than a pixel at 3,000 m, and plan 35-15 saw sparks
 * light up and go out from one frame to the next there.
 *
 * **Drawing.** The capsule's collapse (`collapse.ts`) is the pattern: one
 * `THREE.Mesh` over an `InstancedBufferGeometry` quad and one
 * `ShaderMaterial`, over a fixed pool of `MISSILE_BURST_POOL` bursts of
 * `MISSILE_BURST_MAX_SPRITES` instances each. It is a mesh of its own, because
 * a salvo of four detonations needs up to 160 sprites and the collapse's mesh
 * holds 144 (D-08 as read in 35-CONTEXT.md): one draw call while any burst is
 * live, however many missiles end, and none otherwise but for the one frame of
 * the warm-up (see Textures). An add takes a slot that no
 * longer draws; only when every slot still draws does it replace the burst
 * that started first. The buffers are allocated once; `update` writes them in
 * place, with no allocation per frame. The material blends additively without
 * depth writes, and because the game's depth buffer is logarithmic
 * (`src/app/boot.ts`) and the depth test is on, both shader stages carry
 * three.js's log-depth chunks. The fragment shader ends in the tone mapping
 * and colour space chunks: a sprite's colour, already multiplied by its alpha,
 * reaches the tone map in RGB with alpha 1 (rule P, `src/render/exposure.ts`).
 *
 * **Colours after the tone map.** The mockup's colours are display values: its
 * fragment shader writes them straight to the screen. The game sends every
 * sprite through Oolite's `ACESFilm` and `pow(1/2.2)` encode, so the inputs
 * here were solved on the CPU twin of that curve
 * (`src/render/oolite-output.ts`), as the collapse's gains were, a full
 * channel on 0.95. A segment of one colour is multiplied by one gain triple
 * (`GAIN_*`); a detonation's flake mixes between two inputs
 * (`INPUT_FLAKE_*`); fire and streaks cool through a range of heats that no
 * single gain fits, so they read a heat table of tone map inputs
 * (`MISSILE_HEAT_INPUT`), in TypeScript and in GLSL. A level multiplies the
 * input and not the shown value, so every level, a sprite's fade as well as
 * the coverage a texture or a shape gives a pixel, is raised to `FADE_POWER`;
 * without it the tails would hang on, and the flash's faint halo would show as
 * a hard white disc.
 * `tests/render/missile-burst-tone.test.ts` holds every segment within 10% of
 * the mockup, except the blue of heat 0.2 and 0.4, where the curve mixes red
 * into blue (0.06). Between two stops of the table the worst error is 0.12, at
 * heat 0.86. All this touches colours only: the sizes, times and shapes are
 * the mockup's, and the `DARK` cut-off reads the mockup's colour before it.
 *
 * **Presentation only.** The random values come from mulberry32 (the mockup's
 * `createRandom`, drawn in its order) seeded with a 32-bit FNV-1a hash of the
 * event position's three `Math.fround` coordinates, never from a sim stream or
 * an entity id. `update` evaluates every sprite as a closed function of the
 * time since the start, so a frame-rate change does not change the picture.
 * Camera-relative like the rest of the layer: the centre is kept in float64
 * and the camera subtracted before the float32 write.
 *
 * **Textures.** `oolite-particle-blur.png`, `oolite-particle-flash.png` and
 * `oolite-particle-cloud2.png` are requested through `loadTexture` by `load()`
 * or the first `add`, never at a cold start, as raw coverage masks
 * (`NoColorSpace`). `load()` exists because the flash lasts 0.16 s: a caller
 * that knows a missile flies asks for the files before the first burst. They
 * belong to whoever supplies the loader; `dispose` here frees the geometry and
 * the material.
 *
 * **Warm-up.** Three.js compiles a shader and uploads a texture at the first
 * draw that needs them. At the first burst of a session that made one frame of
 * about 0.1 s on a desktop GPU, at the moment of the flash
 * (`docs/PERFORMANCE.md`, "Frame time of a salvo"). So the first `update` after
 * the three textures have arrived draws one sprite of size zero, which covers
 * no pixel, and the long frame falls into the missile's flight.
 */

import * as THREE from "three";
import type { Vec3 } from "../../sim/math.js";

/** A missile's end: the warhead goes off, or any end without a blast (D-07). */
export type MissileBurstLook = "detonation" | "breakup";

/** Bursts drawn at once; a further one replaces the one that started first. */
export const MISSILE_BURST_POOL = 8;

/** The most sprites one burst draws at once: a detonation's 3 shapes, 9 puffs, 6 shards, 14 sparks and 8 flakes. */
export const MISSILE_BURST_MAX_SPRITES = 40;

/** Seconds after the start by which a detonation draws nothing. */
export const DETONATION_LIFE_S = 2.3;

/** Seconds after the start by which a break-up draws nothing (its flakes' longest life). */
export const BREAKUP_LIFE_S = 1.8;

/**
 * The smallest half extent of a sprite on screen, in device pixels: half the
 * mockup's `MIN_SPRITE_PIXELS` of 2.4.
 */
export const MISSILE_BURST_MIN_HALF_EXTENT_PX = 1.2;

/** Load one texture by URL; the explosion layer passes its shared loader. */
export type MissileBurstTextureLoader = (url: string) => THREE.Texture;

/** How many bursts of each look are live. */
export type MissileBurstCounts = Readonly<Record<MissileBurstLook, number>>;

/** The missile bursts of the explosion layer. */
export interface MissileBurstLayer {
  /** The one draw object, hidden while no burst is live. */
  readonly mesh: THREE.Mesh;
  /** Request the three textures, once; a later call does nothing. */
  load(): void;
  /**
   * Add a burst at `position` (world space), where it stays (D-06a), starting
   * at `flightTime`. `forward` is the direction the missile was flying in, of
   * any length. A non-finite position, direction or time and a zero direction
   * are skipped.
   */
  add(
    position: Vec3,
    forward: Vec3,
    look: MissileBurstLook,
    flightTime: number,
  ): void;
  /**
   * Rewrite the live sprites camera-relative, facing the camera, and retire
   * the expired bursts. `flightTime` is the clock they were added with.
   */
  update(
    cameraWorld: Vec3,
    cameraQuaternion: THREE.Quaternion,
    flightTime: number,
  ): void;
  /** The bursts of each look that were live at the last `update`. */
  liveCounts(): MissileBurstCounts;
  /** Drop every burst and hide the mesh; the buffers stay for the next add. */
  clear(): void;
  /** Free the geometry, its instance buffers and the material. */
  dispose(): void;
}

// The sprite kinds the fragment shader draws (the mockup's numbers).
const KIND_BLUR = 0;
const KIND_FLASH = 1;
const KIND_FIRE = 3;
const KIND_STREAK = 4;
const KIND_GLINT = 8;

/**
 * Colours below this are not worth a sprite (the mockup's `DARK`), compared
 * with the mockup's own colour before any gain, so the gains move no segment's
 * end.
 */
const DARK = 1 / 512;

const TAU = Math.PI * 2;

const BLUR_TEXTURE = "oolite-particle-blur.png";
const FLASH_TEXTURE = "oolite-particle-flash.png";
const CLOUD_TEXTURE = "oolite-particle-cloud2.png";

const CAPACITY = MISSILE_BURST_POOL * MISSILE_BURST_MAX_SPRITES;

// Sprites per burst. A break-up uses the first of a detonation's slots: its
// scraps are the streaks beside the shards.
const DETONATION_PUFFS = 9;
const BREAKUP_PUFFS = 3;
const STREAKS = 6;
const SPARKS = 14;
const DETONATION_FLAKES = 8;
const BREAKUP_FLAKES = 6;

// Per puff: direction (3), reach, size, growth, life, roll, spin, seed.
const PUFF_FLOATS = 10;
// Per shard or scrap: direction (3), speed, life, width, sputter rate, phase.
const STREAK_FLOATS = 8;
// Per spark: direction (3), speed, life.
const SPARK_FLOATS = 5;
// Per flake: direction (3), speed, life, size, spin, twinkle rate, phase.
const FLAKE_FLOATS = 9;

/** A colour or one gain per channel (red, green, blue). */
type Rgb = readonly [number, number, number];

/** How quickly a spark is slowed, per second. */
const SPARK_DRAG = 4.6;

/**
 * The colour of something cooling at heat 0, 0.2, 0.4, 0.6, 0.8 and 1, as the
 * mockup's display values (`HEAT_STOPS`): black, deep red, orange, yellow,
 * cream, white. Red is the brightest channel at every heat.
 */
const HEAT_STOPS: readonly Rgb[] = [
  [0, 0, 0],
  [0.62, 0.14, 0.03],
  [1, 0.42, 0.08],
  [1, 0.72, 0.26],
  [1, 0.93, 0.62],
  [1, 1, 1],
];

/** The tone map inputs that show the colours of `HEAT_STOPS`, row by row. */
export const MISSILE_HEAT_INPUT: readonly Rgb[] = [
  [0, 0, 0],
  [0.5297, 0.0605, 0],
  [1.6738, 0.1981, 0],
  [2.1494, 0.7249, 0],
  [2.9735, 3.0334, 0.0304],
  [3.4899, 3.4899, 3.4902],
];

/** The heat tables' intervals. */
const HEAT_STEPS = HEAT_STOPS.length - 1;

/**
 * The power that a level is raised to before it multiplies a tone map input,
 * so that it dims the shown value about as the mockup's level does (0.25 shows
 * 0.21 of red at heat 0.6 and 0.34 of white, 0.72 shows 0.83 of red).
 */
const FADE_POWER = 2.2;

// The mockup's colours of the segments of one colour, at their peak (the two
// lights' follow `heatColour`).
const FLASH_COLOUR: Rgb = [1, 1, 0.94];
const CORE_COLOUR: Rgb = [1, 1, 0.9];
const BREAKUP_FLAKE_COLOUR: Rgb = [0.8, 0.72, 0.624];

/** The tone gain of the detonation's flash. */
const GAIN_DETONATION_FLASH: Rgb = [3.496, 3.594, 3.098];
/** The tone gain of the detonation's core. */
const GAIN_DETONATION_CORE: Rgb = [3.441, 3.821, 1.802];
/** The tone gain of the detonation's light. */
const GAIN_DETONATION_LIGHT: Rgb = [0.634, 0.444, 0.047];
/** The tone gain of the break-up's light. */
const GAIN_BREAKUP_LIGHT: Rgb = [1.163, 0.615, 0.094];
/** The tone gain of a break-up's flake. */
const GAIN_BREAKUP_FLAKE: Rgb = [1.244, 0.992, 0.693];

/** The tone map input of a detonation's flake at the start, the mockup's 1, 0.80, 0.50. */
const INPUT_FLAKE_YOUNG: Rgb = [2.472, 1.05, 0.152];
/** The tone map input of a detonation's flake from 0.9 s on, the mockup's 1, 0.92, 0.85. */
const INPUT_FLAKE_COOL: Rgb = [3.385, 2.503, 1.095];
/**
 * The power of the mix between the two inputs. The mockup mixes the shown
 * colours evenly; an even mix of the inputs shows up to 14% too much blue on
 * the way, this one at most 4%.
 */
const FLAKE_COOLING_POWER = 1.7;

/** A stop of `MISSILE_HEAT_INPUT` as a GLSL constant. */
function heatStopGlsl(stop: number): string {
  const input = MISSILE_HEAT_INPUT[stop] ?? [0, 0, 0];
  return `vec3(${input.map((value) => value.toFixed(4)).join(", ")})`;
}

/**
 * The numbers the fragment shader shares with this module, so that each stands
 * once. They are the material's defines and not parts of the shader's text:
 * `tests/guards/tone-map-coverage.test.ts` reads that text and must find it
 * plain.
 */
const FRAGMENT_DEFINES = {
  KIND_BLUR,
  KIND_FLASH,
  KIND_FIRE,
  KIND_STREAK,
  FADE_POWER,
  HEAT_0: heatStopGlsl(0),
  HEAT_1: heatStopGlsl(1),
  HEAT_2: heatStopGlsl(2),
  HEAT_3: heatStopGlsl(3),
  HEAT_4: heatStopGlsl(4),
  HEAT_5: heatStopGlsl(5),
};

const VERTEX_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute vec3 iCentre; // the sprite's centre, camera-relative
attribute vec3 iRight;  // half the quad's first edge
attribute vec3 iUp;     // half the quad's second edge
attribute vec3 iColour; // already multiplied by alpha
attribute vec4 iShape;  // kind and three parameters

uniform float uMinHalfExtentPx;
uniform float uViewportHeight;

varying vec2 vPoint;    // -1..1 across the quad
varying vec3 vColour;
varying vec4 vShape;

void main() {
  vPoint = position.xy * 2.0;
  vColour = iColour;
  vShape = iShape;

  // Keep the sprite at least uMinHalfExtentPx in each half extent, as the
  // mockup does: a thinner one lights up and goes out as it crosses pixels.
  float depth = max(-(modelViewMatrix * vec4(iCentre, 1.0)).z, 0.0);
  float narrowest = uMinHalfExtentPx * 2.0 * depth /
    (projectionMatrix[1][1] * max(uViewportHeight, 1.0));
  float halfLength = max(length(iRight), 1e-6);
  float halfWidth = max(length(iUp), 1e-6);
  float longer = max(halfLength, narrowest) / halfLength;
  float wider = max(halfWidth, narrowest) / halfWidth;
  // A streak's first parameter is its length over its width on screen.
  if (int(iShape.x + 0.5) == KIND_STREAK) vShape.y *= longer / wider;

  vec3 world =
    iCentre + iRight * longer * vPoint.x + iUp * wider * vPoint.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);

  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uBlur;
uniform sampler2D uFlash;
uniform sampler2D uCloud;

varying vec2 vPoint;
varying vec3 vColour;
varying vec4 vShape;

// A spark: a round head at x = +1 and a tail that thins and dims behind it, to
// x = -1. "stretch" is its length over its width on screen; at 1 it is a round
// point. The middle is hot, the edge soft.
float streak(vec2 p, float stretch) {
  vec2 q = vec2(p.x * stretch, p.y); // in half widths; the head's centre is at x = stretch - 1
  float behind = stretch - 1.0 - q.x; // distance behind the head's centre; below 0 inside the head
  float tail = 1.0 - clamp(behind / max(2.0 * stretch - 1.0, 0.001), 0.0, 1.0); // 1 at the head, 0 at the tail's end
  float d = behind > 0.0 ? abs(q.y) / mix(0.3, 1.0, tail) : length(vec2(behind, q.y));
  float line = max(0.0, 1.0 - d);
  float point = max(0.0, 1.0 - length(p));
  return mix(point * point, line * line * tail * tail, clamp(stretch - 1.0, 0.0, 1.0));
}

// The tone map inputs of something cooling, 1 white to 0 black.
vec3 heatRamp(float h) {
  float x = h * 5.0; // the six stops are evenly spaced
  vec3 c = mix(HEAT_0, HEAT_1, clamp(x, 0.0, 1.0));
  c = mix(c, HEAT_2, clamp(x - 1.0, 0.0, 1.0));
  c = mix(c, HEAT_3, clamp(x - 2.0, 0.0, 1.0));
  c = mix(c, HEAT_4, clamp(x - 3.0, 0.0, 1.0));
  return mix(c, HEAT_5, clamp(x - 4.0, 0.0, 1.0));
}

// Value noise on an integer hash.
float cellHash(vec2 cell) {
  uvec2 q = uvec2(ivec2(cell)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return float(n) * (1.0 / 4294967295.0);
}

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(cellHash(cell), cellHash(cell + vec2(1.0, 0.0)), u.x),
    mix(cellHash(cell + vec2(0.0, 1.0)), cellHash(cell + vec2(1.0, 1.0)), u.x),
    u.y);
}

// Fire: Oolite's cloud texture gives the shape and the veins; noise decides
// which parts have already burnt away; brightness times heat picks the colour.
// Returns the colour and, in the fourth component, the level.
vec4 fire(vec2 p, float cloud, float erosion, float heatLevel, float seed) {
  vec2 q = p * 2.4 + seed * 61.0;
  float noise = 0.6 * valueNoise(q) + 0.4 * valueNoise(q * 2.13 + 7.7);
  float left = smoothstep(erosion, erosion + 0.3, noise);
  float temperature = heatLevel * (0.3 + 1.6 * cloud) * (0.55 + 0.45 * noise);
  float edge = 1.0 - smoothstep(0.8, 1.0, length(p));
  float level = left * smoothstep(0.0, 0.22, cloud) * edge;
  return vec4(heatRamp(temperature), level);
}

// A tumbling flake of hull: a small point, and a four-armed glint that "flash"
// (0 to 1) lights up when a face catches the light.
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
  vec3 tint = vec3(1.0);
  float level; // how much of the sprite's light this pixel shows, 0 to 1
  if (kind == KIND_BLUR) {
    level = textureGrad(uBlur, uv, dx, dy).r;
  } else if (kind == KIND_FLASH) {
    level = textureGrad(uFlash, uv, dx, dy).r;
  } else if (kind == KIND_FIRE) {
    // Only the middle half of the texture holds the cloud: a quarter of the pixels to paint.
    float cloud = textureGrad(uCloud, vPoint * 0.24 + 0.5, dx * 0.48, dy * 0.48).r;
    vec4 burning = fire(vPoint, cloud, vShape.y, vShape.z, vShape.w);
    tint = burning.rgb;
    level = burning.a;
  } else if (kind == KIND_STREAK) {
    level = streak(vPoint, vShape.y);
  } else {
    level = glint(vPoint, vShape.y);
  }
  // Alpha 1 under additive blending: the light's value reaches the tone map
  // unchanged (rule P).
  gl_FragColor = vec4(vColour * tint * pow(level, FADE_POWER), 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <logdepthbuf_fragment>
}
`;

function finiteVec(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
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

/** One channel of a heat table at heat `h`. */
function heatChannel(
  table: readonly Rgb[],
  h: number,
  channel: 0 | 1 | 2,
): number {
  const position = clamp01(h) * HEAT_STEPS;
  const index = Math.min(Math.floor(position), HEAT_STEPS - 1);
  return mix(
    table[index]?.[channel] ?? 0,
    table[index + 1]?.[channel] ?? 0,
    position - index,
  );
}

/** The mockup's display colour of something of heat `h` at `level` (its `heatColour`). */
function heatColour(h: number, level: number): Rgb {
  return [
    heatChannel(HEAT_STOPS, h, 0) * level,
    heatChannel(HEAT_STOPS, h, 1) * level,
    heatChannel(HEAT_STOPS, h, 2) * level,
  ];
}

/** The colour of the fire's own light in a detonation. */
const DETONATION_LIGHT_COLOUR = heatColour(0.42, 0.42);
/** The colour of a break-up's light. */
const BREAKUP_LIGHT_COLOUR = heatColour(0.5, 0.8);

/**
 * The tone map input, on one channel, of a streak of heat `h` that the mockup
 * draws at `level`.
 */
export function missileHeatLight(
  h: number,
  level: number,
  channel: 0 | 1 | 2,
): number {
  return (
    heatChannel(MISSILE_HEAT_INPUT, h, channel) * Math.pow(level, FADE_POWER)
  );
}

// Reused by `seedOf`: the float32 coordinates and their bits.
const seedFloats = new Float32Array(3);
const seedBits = new Uint32Array(seedFloats.buffer);

/**
 * A 32-bit FNV-1a hash of the position's three `Math.fround` coordinates,
 * byte by byte from the least significant (as `seedOf` in `collapse.ts`,
 * which this phase must not edit).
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

/**
 * The missile bursts' sprite mesh. `seed` maps a burst's position to the seed
 * of its random values; a test passes a constant one.
 */
export function createMissileBurstLayer(
  loadTexture: MissileBurstTextureLoader,
  baseUrl: string,
  seed: (position: Vec3) => number = seedOf,
): MissileBurstLayer {
  // Per slot (float64 where it is a world value or a time). NaN marks an empty slot.
  const origin = new Float64Array(MISSILE_BURST_POOL * 3);
  const heading = new Float64Array(MISSILE_BURST_POOL * 3);
  const startTime = new Float64Array(MISSILE_BURST_POOL).fill(Number.NaN);
  const isBreakup = new Uint8Array(MISSILE_BURST_POOL);
  const puffs = new Float64Array(
    MISSILE_BURST_POOL * DETONATION_PUFFS * PUFF_FLOATS,
  );
  const streaks = new Float64Array(
    MISSILE_BURST_POOL * STREAKS * STREAK_FLOATS,
  );
  const sparks = new Float64Array(MISSILE_BURST_POOL * SPARKS * SPARK_FLOATS);
  const flakes = new Float64Array(
    MISSILE_BURST_POOL * DETONATION_FLAKES * FLAKE_FLOATS,
  );
  // Where the next add starts to look for a slot: after the last one taken.
  let head = 0;
  let liveDetonations = 0;
  let liveBreakups = 0;
  let disposed = false;
  let texturesLoaded = false;
  let warmedUp = false;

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
    "uBlur" | "uFlash" | "uCloud",
    THREE.IUniform<THREE.Texture | null>
  > &
    Record<"uMinHalfExtentPx" | "uViewportHeight", THREE.IUniform<number>> = {
    uBlur: { value: null },
    uFlash: { value: null },
    uCloud: { value: null },
    uMinHalfExtentPx: { value: MISSILE_BURST_MIN_HALF_EXTENT_PX },
    uViewportHeight: { value: 1080 },
  };
  const material = new THREE.ShaderMaterial({
    name: "explosionMissileBurst",
    defines: { ...FRAGMENT_DEFINES },
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "explosionMissileBurst";
  // The instances are placed in the vertex shader: never cull by the quad.
  mesh.frustumCulled = false;
  mesh.visible = false;
  // The drawing buffer's height turns the smallest extent into metres; a
  // hidden or minimised canvas reports 0 and keeps the last value.
  const bufferSize = new THREE.Vector2();
  mesh.onBeforeRender = (renderer): void => {
    const height = renderer.getDrawingBufferSize(bufferSize).y;
    if (height > 0) uniforms.uViewportHeight.value = height;
  };

  // The frame being written: the camera's axes, the burst's camera-relative
  // centre and the sprites written so far.
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let count = 0;

  // The burst being added: its flight direction, two directions square to it,
  // and the state of its random generator.
  const ahead = new THREE.Vector3();
  const side = new THREE.Vector3();
  const above = new THREE.Vector3();
  let randomState = 0;

  function loadOnce(file: string): THREE.Texture {
    const texture = loadTexture(`${baseUrl}textures/${file}`);
    // A coverage mask: the raw stored value, no colour-space decode.
    texture.colorSpace = THREE.NoColorSpace;
    return texture;
  }

  function load(): void {
    if (disposed || texturesLoaded) return;
    texturesLoaded = true;
    uniforms.uBlur.value = loadOnce(BLUR_TEXTURE);
    uniforms.uFlash.value = loadOnce(FLASH_TEXTURE);
    uniforms.uCloud.value = loadOnce(CLOUD_TEXTURE);
  }

  /** Whether the image has arrived: Three's loader then raises the version. */
  function hasImage(uniform: THREE.IUniform<THREE.Texture | null>): boolean {
    return uniform.value !== null && uniform.value.version > 0;
  }

  function hide(): void {
    count = 0;
    liveDetonations = 0;
    liveBreakups = 0;
    geometry.instanceCount = 0;
    mesh.visible = false;
  }

  /** mulberry32, the mockup's `createRandom`: uniform in [0, 1). */
  function next(): number {
    randomState = (randomState + 0x6d2b79f5) >>> 0;
    let z = randomState;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  }

  function range(low: number, high: number): number {
    return low + (high - low) * next();
  }

  /** A uniformly distributed unit vector: z uniform in [-1, 1], then the longitude. */
  function drawDirection(into: Float64Array, at: number): void {
    const z = 2 * next() - 1;
    const longitude = TAU * next();
    const around = Math.sqrt(1 - z * z);
    into[at] = around * Math.cos(longitude);
    into[at + 1] = around * Math.sin(longitude);
    into[at + 2] = z;
  }

  /** The direction `angle` radians off the flight direction, `around` radians about it. */
  function coneDirection(
    into: Float64Array,
    at: number,
    angle: number,
    around: number,
  ): void {
    const c = Math.cos(angle);
    const a = Math.sin(angle) * Math.cos(around);
    const b = Math.sin(angle) * Math.sin(around);
    into[at] = c * ahead.x + a * side.x + b * above.x;
    into[at + 1] = c * ahead.y + a * side.y + b * above.y;
    into[at + 2] = c * ahead.z + a * side.z + b * above.z;
  }

  /** The mockup's `createFireballDetonation`: its random values, in its draw order. */
  function drawDetonation(slot: number): void {
    for (let i = 0; i < DETONATION_PUFFS; i += 1) {
      const at = (slot * DETONATION_PUFFS + i) * PUFF_FLOATS;
      drawDirection(puffs, at);
      puffs[at + 3] = i === 0 ? 0 : range(18, 33); // reach, m
      puffs[at + 4] = i === 0 ? 46 : range(28, 41); // size, m
      puffs[at + 5] = range(0.55, 0.95); // growth
      puffs[at + 6] = range(0.85, 1.5); // life, s
      puffs[at + 7] = next() * TAU; // roll
      puffs[at + 8] = range(-0.6, 0.6); // spin, rad/s
      puffs[at + 9] = next(); // the noise's seed
    }
    for (let i = 0; i < STREAKS; i += 1) {
      const at = (slot * STREAKS + i) * STREAK_FLOATS;
      drawDirection(streaks, at);
      streaks[at + 3] = range(62, 98); // speed, m/s
      streaks[at + 4] = range(1.1, 1.9); // life, s
      streaks[at + 5] = range(6, 8.5); // width, m
      streaks[at + 6] = range(9, 15); // sputter, Hz
      streaks[at + 7] = next() * TAU; // phase
    }
    for (let i = 0; i < SPARKS; i += 1) {
      const at = (slot * SPARKS + i) * SPARK_FLOATS;
      drawDirection(sparks, at);
      sparks[at + 3] = range(260, 460); // speed, m/s
      sparks[at + 4] = range(0.35, 0.65); // life, s
    }
    for (let i = 0; i < DETONATION_FLAKES; i += 1) {
      const at = (slot * DETONATION_FLAKES + i) * FLAKE_FLOATS;
      drawDirection(flakes, at);
      flakes[at + 3] = range(18, 42); // speed, m/s
      flakes[at + 4] = range(1.4, 2.3); // life, s
      flakes[at + 5] = range(8, 12); // size, m
      flakes[at + 6] = range(-2.5, 2.5); // spin, rad/s
      flakes[at + 7] = range(5, 11); // twinkle, rad/s
      flakes[at + 8] = next() * TAU; // phase
    }
  }

  /** The mockup's `createFireballBreakup`: its random values, in its draw order. */
  function drawBreakup(slot: number): void {
    for (let i = 0; i < BREAKUP_PUFFS; i += 1) {
      const at = (slot * DETONATION_PUFFS + i) * PUFF_FLOATS;
      puffs[at + 3] = 8 + 16 * i; // drift ahead, m
      puffs[at + 4] = range(17, 23); // size, m
      puffs[at + 5] = 0.8; // growth
      puffs[at + 6] = range(0.6, 0.9); // life, s
      puffs[at + 7] = next() * TAU; // roll
      puffs[at + 8] = 0; // spin
      puffs[at + 9] = next(); // the noise's seed
      coneDirection(puffs, at, Math.PI / 2, next() * TAU); // the sideways drift
    }
    for (let i = 0; i < STREAKS; i += 1) {
      const at = (slot * STREAKS + i) * STREAK_FLOATS;
      const angle = range(0.12, 0.62);
      coneDirection(streaks, at, angle, (i + 0.6 * next()) * (TAU / STREAKS));
      streaks[at + 3] = range(34, 74);
      streaks[at + 4] = range(0.8, 1.4);
      streaks[at + 5] = range(4.5, 6.5);
      streaks[at + 6] = range(7, 12);
      streaks[at + 7] = next() * TAU;
    }
    for (let i = 0; i < BREAKUP_FLAKES; i += 1) {
      const at = (slot * DETONATION_FLAKES + i) * FLAKE_FLOATS;
      const angle = range(0.2, 1.3);
      coneDirection(flakes, at, angle, next() * TAU);
      flakes[at + 3] = range(12, 34);
      flakes[at + 4] = range(1.2, 1.8);
      flakes[at + 5] = range(7, 10);
      flakes[at + 6] = range(-2.5, 2.5);
      flakes[at + 7] = range(5, 10);
      flakes[at + 8] = next() * TAU;
    }
  }

  /** Whether the slot still draws `t` seconds after its start. */
  function draws(slot: number, t: number): boolean {
    const life = isBreakup[slot] === 1 ? BREAKUP_LIFE_S : DETONATION_LIFE_S;
    return t >= 0 && t < life;
  }

  /**
   * Write one quad at the offset (ox, oy, oz) from the burst's centre, its
   * first edge along (cos, sin) of the camera's right and up axes.
   */
  function quad(
    kind: number,
    ox: number,
    oy: number,
    oz: number,
    halfLength: number,
    halfWidth: number,
    cos: number,
    sin: number,
    r: number,
    g: number,
    b: number,
    p0: number,
    p1: number,
    p2: number,
  ): void {
    if (count === CAPACITY) return;
    const at3 = count * 3;
    centres[at3] = cx + ox;
    centres[at3 + 1] = cy + oy;
    centres[at3 + 2] = cz + oz;
    rights[at3] = (right.x * cos + up.x * sin) * halfLength;
    rights[at3 + 1] = (right.y * cos + up.y * sin) * halfLength;
    rights[at3 + 2] = (right.z * cos + up.z * sin) * halfLength;
    ups[at3] = (up.x * cos - right.x * sin) * halfWidth;
    ups[at3 + 1] = (up.y * cos - right.y * sin) * halfWidth;
    ups[at3 + 2] = (up.z * cos - right.z * sin) * halfWidth;
    colours[at3] = r;
    colours[at3 + 1] = g;
    colours[at3 + 2] = b;
    const at4 = count * 4;
    shapes[at4] = kind;
    shapes[at4 + 1] = p0;
    shapes[at4 + 2] = p1;
    shapes[at4 + 3] = p2;
    count += 1;
  }

  /**
   * A camera-facing square on the burst's centre, sampling one texture, of the
   * mockup's peak `colour` faded to `fade` (1 to 0); below DARK it is no
   * sprite.
   */
  function glow(
    kind: number,
    size: number,
    fade: number,
    colour: Rgb,
    gain: Rgb,
  ): void {
    if (fade * Math.max(colour[0], colour[1], colour[2]) < DARK) return;
    const light = Math.pow(fade, FADE_POWER);
    quad(
      kind,
      0,
      0,
      0,
      size / 2,
      size / 2,
      1,
      0,
      colour[0] * gain[0] * light,
      colour[1] * gain[1] * light,
      colour[2] * gain[2] * light,
      0,
      0,
      0,
    );
  }

  /**
   * A puff of fire `size` metres across. `erosion` runs from below 0 (whole)
   * to 1 (burnt away), `heat` from above 1 to 0.
   */
  function fire(
    ox: number,
    oy: number,
    oz: number,
    size: number,
    roll: number,
    erosion: number,
    heat: number,
    noiseSeed: number,
    level: number,
  ): void {
    const light = Math.pow(level, FADE_POWER);
    quad(
      KIND_FIRE,
      ox,
      oy,
      oz,
      size / 2,
      size / 2,
      Math.cos(roll),
      Math.sin(roll),
      light,
      light,
      light,
      erosion,
      heat,
      noiseSeed,
    );
  }

  /**
   * A burning streak with its head `distance` metres out along the unit
   * direction (dx, dy, dz) and its tail `length` metres behind. It is turned
   * to lie along its path as the camera sees it, and foreshortened with it.
   */
  function streak(
    dx: number,
    dy: number,
    dz: number,
    distance: number,
    length: number,
    width: number,
    heat: number,
    level: number,
  ): void {
    if (level * heatChannel(HEAT_STOPS, heat, 0) < DARK) return;
    const middle = distance - length / 2;
    const alongRight = dx * right.x + dy * right.y + dz * right.z;
    const alongUp = dx * up.x + dy * up.y + dz * up.z;
    const seen = Math.hypot(alongRight, alongUp);
    const halfWidth = width / 2;
    const halfLength = Math.max(halfWidth, (length / 2) * seen);
    quad(
      KIND_STREAK,
      dx * middle,
      dy * middle,
      dz * middle,
      halfLength,
      halfWidth,
      seen > 1e-4 ? alongRight / seen : 1,
      seen > 1e-4 ? alongUp / seen : 0,
      missileHeatLight(heat, level, 0),
      missileHeatLight(heat, level, 1),
      missileHeatLight(heat, level, 2),
      halfLength / halfWidth, // the "stretch" the shader's streak reads
      0,
      0,
    );
  }

  /**
   * The flake at `at`, `distance` metres out, t seconds old, faded to `fade`
   * (0 to 1). (r, g, b) is its tone map input at the peak, `peak` the mockup's
   * brightest channel there, which DARK reads.
   */
  function flake(
    at: number,
    distance: number,
    t: number,
    fade: number,
    peak: number,
    r: number,
    g: number,
    b: number,
  ): void {
    if (fade * peak < DARK) return;
    const light = Math.pow(fade, FADE_POWER);
    const half = (flakes[at + 5] ?? 0) / 2;
    const roll = (flakes[at + 6] ?? 0) * t;
    const wave = Math.sin((flakes[at + 7] ?? 0) * t + (flakes[at + 8] ?? 0));
    quad(
      KIND_GLINT,
      (flakes[at] ?? 0) * distance,
      (flakes[at + 1] ?? 0) * distance,
      (flakes[at + 2] ?? 0) * distance,
      half,
      half,
      Math.cos(roll),
      Math.sin(roll),
      r * light,
      g * light,
      b * light,
      Math.pow(wave * wave, 4),
      0,
      0,
    );
  }

  /** The mockup's detonation `emit` for one slot, `t` seconds after the start. */
  function emitDetonation(slot: number, t: number): void {
    if (t < 0.16) {
      const u = t / 0.16;
      glow(
        KIND_FLASH,
        190 + 110 * easeOut(u),
        (1 - u) * (1 - u),
        FLASH_COLOUR,
        GAIN_DETONATION_FLASH,
      );
    }
    if (t < 0.22) {
      glow(
        KIND_BLUR,
        64 + 36 * easeOut(t / 0.22),
        fadeOut(t, 0.22, 1.5),
        CORE_COLOUR,
        GAIN_DETONATION_CORE,
      );
    }
    // The fire's own light, filling the gaps between the tatters.
    if (t < 1) {
      glow(
        KIND_BLUR,
        92 + 26 * easeOut(t),
        fadeOut(t, 1, 1.4),
        DETONATION_LIGHT_COLOUR,
        GAIN_DETONATION_LIGHT,
      );
    }
    // The whole fire leans the way the missile flew.
    const along = 7 * easeOut(t / 0.6);
    const leanX = (heading[slot * 3] ?? 0) * along;
    const leanY = (heading[slot * 3 + 1] ?? 0) * along;
    const leanZ = (heading[slot * 3 + 2] ?? 0) * along;
    for (let i = 0; i < DETONATION_PUFFS; i += 1) {
      const at = (slot * DETONATION_PUFFS + i) * PUFF_FLOATS;
      const life = puffs[at + 6] ?? 0;
      if (t >= life) continue;
      const u = t / life;
      const d = (puffs[at + 3] ?? 0) * (1 - Math.exp(-t / 0.16));
      fire(
        (puffs[at] ?? 0) * d + leanX,
        (puffs[at + 1] ?? 0) * d + leanY,
        (puffs[at + 2] ?? 0) * d + leanZ,
        (puffs[at + 4] ?? 0) * (0.75 + (puffs[at + 5] ?? 0) * easeOut(u)),
        (puffs[at + 7] ?? 0) + (puffs[at + 8] ?? 0) * t,
        -0.05 + Math.pow(u, 1.3),
        1.1 * Math.pow(1 - u, 0.9),
        puffs[at + 9] ?? 0,
        0.72,
      );
    }
    // Shards: the trail each left over the last 0.42 s, burning at its head.
    for (let i = 0; i < STREAKS; i += 1) {
      const at = (slot * STREAKS + i) * STREAK_FLOATS;
      const life = streaks[at + 4] ?? 0;
      if (t >= life) continue;
      const u = t / life;
      const speed = streaks[at + 3] ?? 0;
      const d = 6 + speed * t;
      const sputter =
        0.75 +
        0.25 *
          Math.sin((streaks[at + 6] ?? 0) * TAU * t + (streaks[at + 7] ?? 0));
      streak(
        streaks[at] ?? 0,
        streaks[at + 1] ?? 0,
        streaks[at + 2] ?? 0,
        d,
        Math.min(d, speed * 0.42),
        streaks[at + 5] ?? 0,
        0.74 - 0.34 * u,
        sputter * Math.min(1, (1 - u) / 0.3),
      );
    }
    for (let i = 0; i < SPARKS; i += 1) {
      const at = (slot * SPARKS + i) * SPARK_FLOATS;
      const life = sparks[at + 4] ?? 0;
      if (t >= life) continue;
      const u = t / life;
      const speed = sparks[at + 3] ?? 0;
      const slowed = Math.exp(-SPARK_DRAG * t);
      const travelled = (speed / SPARK_DRAG) * (1 - slowed);
      streak(
        sparks[at] ?? 0,
        sparks[at + 1] ?? 0,
        sparks[at + 2] ?? 0,
        6 + travelled,
        Math.max(3.4, Math.min(travelled + 3.4, speed * slowed * 0.12)),
        3.4,
        0.95 - 0.5 * u,
        Math.pow(1 - u, 0.7),
      );
    }
    const cool = Math.pow(clamp01(t / 0.9), FLAKE_COOLING_POWER);
    for (let i = 0; i < DETONATION_FLAKES; i += 1) {
      const at = (slot * DETONATION_FLAKES + i) * FLAKE_FLOATS;
      const life = flakes[at + 4] ?? 0;
      if (t >= life) continue;
      flake(
        at,
        8 + (flakes[at + 3] ?? 0) * t,
        t,
        clamp01((t - 0.2) / 0.3) * Math.min(1, (life - t) / 0.4),
        1,
        mix(INPUT_FLAKE_YOUNG[0], INPUT_FLAKE_COOL[0], cool),
        mix(INPUT_FLAKE_YOUNG[1], INPUT_FLAKE_COOL[1], cool),
        mix(INPUT_FLAKE_YOUNG[2], INPUT_FLAKE_COOL[2], cool),
      );
    }
  }

  /** The mockup's break-up `emit` for one slot, `t` seconds after the start. */
  function emitBreakup(slot: number, t: number): void {
    if (t < 0.4) {
      glow(
        KIND_BLUR,
        24 + 10 * easeOut(t / 0.4),
        fadeOut(t, 0.4, 1.4),
        BREAKUP_LIGHT_COLOUR,
        GAIN_BREAKUP_LIGHT,
      );
    }
    for (let i = 0; i < BREAKUP_PUFFS; i += 1) {
      const at = (slot * DETONATION_PUFFS + i) * PUFF_FLOATS;
      const life = puffs[at + 6] ?? 0;
      if (t >= life) continue;
      const u = t / life;
      const d = (puffs[at + 3] ?? 0) * easeOut(u);
      fire(
        (heading[slot * 3] ?? 0) * d + (puffs[at] ?? 0) * 4 * u,
        (heading[slot * 3 + 1] ?? 0) * d + (puffs[at + 1] ?? 0) * 4 * u,
        (heading[slot * 3 + 2] ?? 0) * d + (puffs[at + 2] ?? 0) * 4 * u,
        (puffs[at + 4] ?? 0) * (0.8 + (puffs[at + 5] ?? 0) * u),
        puffs[at + 7] ?? 0,
        -0.05 + u,
        0.85 * (1 - u),
        puffs[at + 9] ?? 0,
        0.9,
      );
    }
    // Scraps: smouldering, and still flying forward.
    for (let i = 0; i < STREAKS; i += 1) {
      const at = (slot * STREAKS + i) * STREAK_FLOATS;
      const life = streaks[at + 4] ?? 0;
      if (t >= life) continue;
      const u = t / life;
      const speed = streaks[at + 3] ?? 0;
      const d = 2 + speed * t;
      const sputter =
        0.7 +
        0.3 *
          Math.sin((streaks[at + 6] ?? 0) * TAU * t + (streaks[at + 7] ?? 0));
      streak(
        streaks[at] ?? 0,
        streaks[at + 1] ?? 0,
        streaks[at + 2] ?? 0,
        d,
        Math.min(d, speed * 0.28),
        streaks[at + 5] ?? 0,
        0.6 - 0.28 * u,
        sputter * Math.min(1, (1 - u) / 0.4),
      );
    }
    for (let i = 0; i < BREAKUP_FLAKES; i += 1) {
      const at = (slot * DETONATION_FLAKES + i) * FLAKE_FLOATS;
      const life = flakes[at + 4] ?? 0;
      if (t >= life) continue;
      flake(
        at,
        3 + (flakes[at + 3] ?? 0) * t,
        t,
        clamp01(t / 0.12) * Math.min(1, (life - t) / 0.4),
        BREAKUP_FLAKE_COLOUR[0],
        BREAKUP_FLAKE_COLOUR[0] * GAIN_BREAKUP_FLAKE[0],
        BREAKUP_FLAKE_COLOUR[1] * GAIN_BREAKUP_FLAKE[1],
        BREAKUP_FLAKE_COLOUR[2] * GAIN_BREAKUP_FLAKE[2],
      );
    }
  }

  /**
   * The first slot from `head` on that draws nothing at `flightTime`; with
   * none, the slot with the earliest start.
   */
  function takeSlot(flightTime: number): number {
    let earliest = head;
    for (let i = 0; i < MISSILE_BURST_POOL; i += 1) {
      const slot = (head + i) % MISSILE_BURST_POOL;
      const start = startTime[slot] ?? Number.NaN;
      if (!draws(slot, flightTime - start)) return slot;
      if (start < (startTime[earliest] ?? Number.NaN)) earliest = slot;
    }
    return earliest;
  }

  return {
    mesh,
    load,
    add(position, forward, look, flightTime): void {
      if (disposed) return;
      if (!finiteVec(position) || !Number.isFinite(flightTime)) return;
      const speed = Math.hypot(forward.x, forward.y, forward.z);
      // Also refuses a non-finite direction: its length is no finite number.
      if (!(speed > 0) || !Number.isFinite(speed)) return;
      load();
      const slot = takeSlot(flightTime);
      head = (slot + 1) % MISSILE_BURST_POOL;
      ahead.set(forward.x / speed, forward.y / speed, forward.z / speed);
      // Two directions square to the flight direction (the mockup's `basisAlong`).
      if (Math.abs(ahead.y) < 0.9) side.set(0, 1, 0);
      else side.set(1, 0, 0);
      side.cross(ahead).normalize();
      above.crossVectors(ahead, side);
      origin[slot * 3] = position.x;
      origin[slot * 3 + 1] = position.y;
      origin[slot * 3 + 2] = position.z;
      heading[slot * 3] = ahead.x;
      heading[slot * 3 + 1] = ahead.y;
      heading[slot * 3 + 2] = ahead.z;
      startTime[slot] = flightTime;
      randomState = seed(position) >>> 0;
      if (look === "detonation") {
        isBreakup[slot] = 0;
        drawDetonation(slot);
      } else {
        isBreakup[slot] = 1;
        drawBreakup(slot);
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
      liveDetonations = 0;
      liveBreakups = 0;
      for (let slot = 0; slot < MISSILE_BURST_POOL; slot += 1) {
        const start = startTime[slot] ?? Number.NaN;
        if (Number.isNaN(start)) continue;
        const t = flightTime - start;
        // Expired, or started in the future (a Load rewound the clock): the
        // slot is freed and never comes back.
        if (!draws(slot, t)) {
          startTime[slot] = Number.NaN;
          continue;
        }
        // The float64 subtraction happens here, before any float32 write.
        cx = (origin[slot * 3] ?? 0) - cameraWorld.x;
        cy = (origin[slot * 3 + 1] ?? 0) - cameraWorld.y;
        cz = (origin[slot * 3 + 2] ?? 0) - cameraWorld.z;
        if (isBreakup[slot] === 1) {
          liveBreakups += 1;
          emitBreakup(slot, t);
        } else {
          liveDetonations += 1;
          emitDetonation(slot, t);
        }
      }
      if (
        !warmedUp &&
        hasImage(uniforms.uBlur) &&
        hasImage(uniforms.uFlash) &&
        hasImage(uniforms.uCloud)
      ) {
        warmedUp = true;
        // A live burst compiles and uploads by itself.
        if (count === 0) {
          cx = cy = cz = 0;
          quad(KIND_BLUR, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0);
        }
      }
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      if (count > 0) {
        for (let i = 0; i < instanceAttributes.length; i += 1) {
          const attribute = instanceAttributes[i];
          if (attribute !== undefined) attribute.needsUpdate = true;
        }
      }
    },
    liveCounts(): MissileBurstCounts {
      return { detonation: liveDetonations, breakup: liveBreakups };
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
