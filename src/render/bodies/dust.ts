// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's space dust (D-04, FLGT-04, Phase 22.3 WORLD-27, FIDELITY E-224).
 *
 * The field is Oolite's `DustEntity`: 600 motes (`DUST_N_PARTICLES`) in a box
 * of 2000 m (`DUST_SCALE`, `DustEntity.h`) that follows the camera. Each frame
 * the camera's world delta is subtracted from every mote and each axis is
 * wrapped into the box, which is what `oolite-dust.vertex:55`'s `mod` does for
 * any delta, so the cloud follows the ship however far or fast it travels.
 *
 * Each vertex fades by the length of its own clip-space position, as
 * `oolite-dust.vertex:63, 73-74` computes it: `alpha = clamp(2 - |clip| x
 * 0.002, 0, 1)` times the draw's intensity (`dustFadeFor`). The colour is
 * written premultiplied (rule P: RGB = colour x alpha, blended ONE,
 * ONE_MINUS_SRC_ALPHA), which is Oolite's shader-mode alpha blend
 * (`GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA`, the `OPENGL_STATE_OPAQUE` blend the
 * draw enters) without applying the alpha after the output transform.
 *
 * Colour (`DustEntity.m:304-307`, FIDELITY E-240): Oolite draws the dust in
 * the system's pale sun colour (`dustSunlitColourFor`, set by `-setUpSpace`)
 * while the player is sunlit and in the ambient colour `stars_ambient` while
 * it is not (`dustColourFor`). `Dust.setColour` stores the base colour; the
 * next `update` writes it premultiplied into every vertex. The field starts
 * white until the first `setColour`.
 *
 * Form (`DustEntity.m:270-295`): points of `ceil(width / 800)` drawing-buffer
 * pixels in ordinary flight, lines from each mote to the mote minus velocity /
 * hyperspeed factor above the ship's maximum flight speed. The motion of a line
 * comes from the velocity, never from the camera delta, so a paused frame is
 * still.
 *
 * Resource bound (T-3-17, T-22.3-08): preallocated typed arrays, a count capped
 * at `DUST_MAX_COUNT`, no per-frame allocation, and every non-finite input
 * replaced before it reaches a buffer.
 */

import * as THREE from "three";
import { createSeededRandom } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";
import type { Rgb } from "../lighting.js";

/** Oolite's `DUST_N_PARTICLES` (`DustEntity.h`): the drawn field. */
export const DUST_DEFAULT_COUNT = 600;
/**
 * The hard cap: a tampered count cannot allocate an unbounded buffer. A
 * sanitising bound and test affordance only; the drawn field is Oolite's 600.
 */
export const DUST_MAX_COUNT = 1_200;
/** Oolite's `DUST_SCALE` (`DustEntity.h`): the box edge in metres. */
export const DUST_DEFAULT_BOX = 2_000;
/** A fixed seed: dust is presentation only and must be replayable. */
export const DUST_SEED = 0x9e37_79b9;
/** `oolite-dust.vertex`'s `OODUST_SCALE_MAX`. */
export const DUST_FADE_SCALE_MAX = 2;
/** `oolite-dust.vertex`'s `OODUST_SCALE_FACTOR`. */
export const DUST_FADE_SCALE_FACTOR = 0.002;

/** Oolite's `idealDustSize` divisor: one point pixel per 800 view pixels. */
const DUST_VIEW_WIDTH_PER_PIXEL = 800;
/** `blendedColorWithFraction:0.5 ofColor:[OOColor whiteColor]` (`Universe.m:1420`). */
const DUST_WHITE_BLEND = 0.5;

/** One authored colour component, guarded as `sunLightFor` guards it. */
function colourComponent(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 1;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * The dust's sunlit colour for a system: Oolite's `pale_bgcolor`, the
 * system's `sun_color` blended half-way to white (`Universe.m:1413-1428`,
 * `OOColor.m:309-318`: `OOLerp(c, 1, 0.5)`), so `0.5 c + 0.5` per channel.
 * Linear working-space values, as Oolite hands `color_fv` to `glColor4f`
 * before its tone map. A non-finite component counts as 1 and every component
 * is clamped to [0, 1] first (T-22.3-30). Alpha is ignored.
 */
export function dustSunlitColourFor(sunColor: readonly number[]): Rgb {
  const channel = (index: 0 | 1 | 2): number =>
    (1 - DUST_WHITE_BLEND) * colourComponent(sunColor[index]) +
    DUST_WHITE_BLEND;
  return [channel(0), channel(1), channel(2)];
}

/**
 * The dust's draw colour (`DustEntity.m:304-307`): the sunlit colour while
 * the player is sunlit, else Oolite's ambient colour `stars_ambient`
 * (`sceneLightingFor(...).ambient`).
 */
export function dustColourFor(
  sunlit: boolean,
  sunlitColour: Rgb,
  ambient: Rgb,
): Rgb {
  return sunlit ? sunlitColour : ambient;
}

function sanitizeBox(box: number): number {
  return Number.isFinite(box) && box > 0 ? box : DUST_DEFAULT_BOX;
}

function sanitizeCount(count: number): number {
  if (!Number.isFinite(count)) return 0;
  return Math.min(Math.max(Math.trunc(count), 0), DUST_MAX_COUNT);
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Wrap one camera-local coordinate into `[-box/2, box/2)`.
 *
 * The double modulo handles negative values and any delta, however large; the
 * `+ half` shift makes the box centred on the camera rather than on the origin.
 */
export function wrapDustCoordinate(value: number, box: number): number {
  const size = sanitizeBox(box);
  const half = size / 2;
  const wrapped = ((((value + half) % size) + size) % size) - half;
  // A value exactly on the upper edge wraps to the lower edge, so the interval
  // is half-open and a repeated wrap never drifts out of range.
  return wrapped === half ? -half : wrapped;
}

/** The fade of a clip-space length; a non-finite length is fully faded. */
function fadeForClipLength(clipLength: number): number {
  if (!Number.isFinite(clipLength)) return 0;
  return Math.min(
    Math.max(DUST_FADE_SCALE_MAX - clipLength * DUST_FADE_SCALE_FACTOR, 0),
    1,
  );
}

/**
 * The fade of one dust vertex from its clip-space position
 * (`oolite-dust.vertex:63, 73`): `clamp(2 - length(clip) x 0.002, 0, 1)`, the
 * length of the whole vec4, as the shader takes it.
 */
export function dustFadeFor(
  clip: readonly [number, number, number, number],
): number {
  const [x, y, z, w] = clip;
  return fadeForClipLength(Math.sqrt(x * x + y * y + z * z + w * w));
}

/** Oolite's point size and intensity for one view width. */
export interface DustPointSize {
  /** Drawing-buffer pixels per point. */
  readonly size: number;
  /** The alpha scale that keeps the brightness of the ideal size. */
  readonly intensity: number;
}

/**
 * Oolite's point rule in the pixels GL draws (`DustEntity.m:282-286`, with
 * `sDisplayScaleFactor` 1, `OOOpenGL.m:36, 212-216, 223-226`):
 * `size = max(1, ceil(width / 800))`, `intensity = clamp(width / 800 / size)`.
 * A non-finite or non-positive width is an ideal size of 0: size 1, intensity 0.
 */
export function dustPointSize(drawingBufferWidthPx: number): DustPointSize {
  if (!Number.isFinite(drawingBufferWidthPx) || drawingBufferWidthPx <= 0) {
    return { size: 1, intensity: 0 };
  }
  const ideal = drawingBufferWidthPx / DUST_VIEW_WIDTH_PER_PIXEL;
  const size = Math.max(1, Math.ceil(ideal));
  // `width / (800 x size)` is `ideal / size` without a second rounding.
  const intensity = drawingBufferWidthPx / (DUST_VIEW_WIDTH_PER_PIXEL * size);
  return { size, intensity: Math.min(Math.max(intensity, 0), 1) };
}

/**
 * Oolite's line rule carried by one pixel (`DustEntity.m:289-294`): Oolite
 * draws `ceil(ideal x 0.5)` pixels at `ideal x 0.5 / ceil(ideal x 0.5)`, and
 * WebGL draws every line one pixel wide, so the one pixel carries Oolite's width
 * times intensity, `ideal x 0.5`, clamped at 1 (FIDELITY E-224). A non-finite or
 * non-positive width gives 0.
 */
export function dustLineIntensity(drawingBufferWidthPx: number): number {
  if (!Number.isFinite(drawingBufferWidthPx) || drawingBufferWidthPx <= 0) {
    return 0;
  }
  return Math.min(1, (drawingBufferWidthPx / DUST_VIEW_WIDTH_PER_PIXEL) * 0.5);
}

/** What one frame tells the dust besides the camera delta. */
export interface DustFrame {
  /** The player's world velocity in m/s (Oolite's `[PLAYER velocity]`). */
  readonly velocity: Vec3;
  /** Above the ship's maximum flight speed (Oolite's `atHyperspeed`). */
  readonly atHyperspeed: boolean;
  /** The live hyperspeed factor the warp lines divide the velocity by. */
  readonly hyperspeedFactor: number;
  /**
   * The render camera's projection times its view matrix, for the frame being
   * drawn; applied to each vertex's render-space position.
   */
  readonly viewProjection: THREE.Matrix4;
  /** The renderer's drawing-buffer width in pixels. */
  readonly drawingBufferWidthPx: number;
  /** The renderer's pixel ratio (Three multiplies the point size by it). */
  readonly pixelRatio: number;
}

export interface Dust {
  /** The field, one group with exactly one visible child per frame. */
  readonly object: THREE.Group;
  /** The point form, drawn in ordinary flight. */
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  /** The line form, drawn above maximum flight speed. */
  readonly lines: THREE.LineSegments<
    THREE.BufferGeometry,
    THREE.LineBasicMaterial
  >;
  /** Camera-local mote heads, `count * 3` floats. Reused, never reallocated. */
  readonly positions: Float32Array;
  readonly count: number;
  readonly box: number;
  readonly active: boolean;
  /**
   * Set the base colour (linear working space) the next `update` writes,
   * premultiplied by each vertex's alpha (rule P). Equal to the stored colour,
   * it does nothing; it never writes the colour attribute itself, so a paused
   * field keeps its colour until play resumes.
   */
  setColour(rgb: Rgb): void;
  /**
   * Advance the field: subtract the camera world delta, wrap, and write the
   * form, fade and colour the frame calls for.
   */
  update(cameraDelta: Vec3, frame: DustFrame): void;
  /** Deterministically re-scatter the field (the initial build). */
  reseed(seed?: number): void;
  dispose(): void;
}

/** The identity frame the field is built with: still, no draw intensity. */
function initialFrame(): DustFrame {
  return {
    velocity: { x: 0, y: 0, z: 0 },
    atHyperspeed: false,
    hyperspeedFactor: 1,
    viewProjection: new THREE.Matrix4(),
    drawingBufferWidthPx: 0,
    pixelRatio: 1,
  };
}

export function createDust(
  count = DUST_DEFAULT_COUNT,
  box = DUST_DEFAULT_BOX,
): Dust {
  const size = sanitizeBox(box);
  const motes = sanitizeCount(count);
  const heads = new Float32Array(motes * 3);
  const pointColours = new Float32Array(motes * 4);
  const linePositions = new Float32Array(motes * 2 * 3);
  const lineColours = new Float32Array(motes * 2 * 4);
  let seed = DUST_SEED;

  // The base colour in the working (linear) space; white until `setColour`.
  const colour = { r: 1, g: 1, b: 1 };

  const pointGeometry = new THREE.BufferGeometry();
  const pointPositionAttribute = new THREE.BufferAttribute(heads, 3);
  const pointColourAttribute = new THREE.BufferAttribute(pointColours, 4);
  pointGeometry.setAttribute("position", pointPositionAttribute);
  pointGeometry.setAttribute("color", pointColourAttribute);
  pointGeometry.setDrawRange(0, motes);

  const lineGeometry = new THREE.BufferGeometry();
  const linePositionAttribute = new THREE.BufferAttribute(linePositions, 3);
  const lineColourAttribute = new THREE.BufferAttribute(lineColours, 4);
  lineGeometry.setAttribute("position", linePositionAttribute);
  lineGeometry.setAttribute("color", lineColourAttribute);
  lineGeometry.setDrawRange(0, motes * 2);

  // Rule P: premultiplied colour in the attribute, ONE / ONE_MINUS_SRC_ALPHA,
  // no depth write; the shader-mode draw samples no texture
  // (`oolite-dust.fragment:30`), so a flat square point is the faithful form.
  const blend = {
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    premultipliedAlpha: false,
  } as const;
  const pointMaterial = new THREE.PointsMaterial({
    ...blend,
    size: 1,
    sizeAttenuation: false,
  });
  const lineMaterial = new THREE.LineBasicMaterial({ ...blend });

  const points = new THREE.Points(pointGeometry, pointMaterial);
  points.name = "dust-points";
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  lines.name = "dust-lines";
  // Positions are camera-local, so the geometry's bounding sphere is not the
  // world-space one; culling it would drop the field on a turn.
  points.frustumCulled = false;
  lines.frustumCulled = false;
  lines.visible = false;

  const object = new THREE.Group();
  object.name = "dust";
  object.add(points, lines);

  function reseed(next: number = seed): void {
    seed = next >>> 0;
    const random = createSeededRandom(seed);
    for (let index = 0; index < motes * 3; index += 1) {
      heads[index] = (random() - 0.5) * size;
    }
    pointPositionAttribute.needsUpdate = true;
  }

  /**
   * Write one vertex's premultiplied colour: the fade of its clip-space
   * position (`vp` applied to `(x, y, z, 1)`) times the draw intensity.
   */
  function writeColour(
    target: Float32Array,
    offset: number,
    vp: ArrayLike<number>,
    x: number,
    y: number,
    z: number,
    intensity: number,
  ): void {
    const cx =
      (vp[0] ?? 0) * x + (vp[4] ?? 0) * y + (vp[8] ?? 0) * z + (vp[12] ?? 0);
    const cy =
      (vp[1] ?? 0) * x + (vp[5] ?? 0) * y + (vp[9] ?? 0) * z + (vp[13] ?? 0);
    const cz =
      (vp[2] ?? 0) * x + (vp[6] ?? 0) * y + (vp[10] ?? 0) * z + (vp[14] ?? 0);
    const cw =
      (vp[3] ?? 0) * x + (vp[7] ?? 0) * y + (vp[11] ?? 0) * z + (vp[15] ?? 0);
    const alpha =
      fadeForClipLength(Math.sqrt(cx * cx + cy * cy + cz * cz + cw * cw)) *
      intensity;
    target[offset] = colour.r * alpha;
    target[offset + 1] = colour.g * alpha;
    target[offset + 2] = colour.b * alpha;
    target[offset + 3] = alpha;
  }

  function writePoints(frame: DustFrame): void {
    const { size: pointSize, intensity } = dustPointSize(
      frame.drawingBufferWidthPx,
    );
    const ratio = frame.pixelRatio;
    // Three draws `size x pixelRatio` drawing-buffer pixels.
    pointMaterial.size =
      pointSize / (Number.isFinite(ratio) && ratio > 0 ? ratio : 1);
    const vp = frame.viewProjection.elements;
    for (let index = 0; index < motes; index += 1) {
      const head = index * 3;
      writeColour(
        pointColours,
        index * 4,
        vp,
        heads[head] ?? 0,
        heads[head + 1] ?? 0,
        heads[head + 2] ?? 0,
        intensity,
      );
    }
    pointColourAttribute.needsUpdate = true;
    points.visible = true;
    lines.visible = false;
  }

  /**
   * The warp lines (`DustEntity.m:288-294`, `-warpVector` at `:246-249`): two
   * vertices per mote, the head and the head minus velocity / hyperspeed
   * factor, each faded by its own clip position (`oolite-dust.vertex:56, 73`).
   * A factor below 1 or non-finite counts as 1, a non-finite velocity
   * component as 0.
   */
  function writeLines(frame: DustFrame): void {
    const intensity = dustLineIntensity(frame.drawingBufferWidthPx);
    const factor =
      Number.isFinite(frame.hyperspeedFactor) && frame.hyperspeedFactor >= 1
        ? frame.hyperspeedFactor
        : 1;
    const warpX = finiteOr(frame.velocity.x, 0) / factor;
    const warpY = finiteOr(frame.velocity.y, 0) / factor;
    const warpZ = finiteOr(frame.velocity.z, 0) / factor;
    const vp = frame.viewProjection.elements;
    for (let index = 0; index < motes; index += 1) {
      const head = index * 3;
      const target = index * 6;
      const x = heads[head] ?? 0;
      const y = heads[head + 1] ?? 0;
      const z = heads[head + 2] ?? 0;
      const tailX = x - warpX;
      const tailY = y - warpY;
      const tailZ = z - warpZ;
      linePositions[target] = x;
      linePositions[target + 1] = y;
      linePositions[target + 2] = z;
      linePositions[target + 3] = tailX;
      linePositions[target + 4] = tailY;
      linePositions[target + 5] = tailZ;
      writeColour(lineColours, index * 8, vp, x, y, z, intensity);
      writeColour(
        lineColours,
        index * 8 + 4,
        vp,
        tailX,
        tailY,
        tailZ,
        intensity,
      );
    }
    linePositionAttribute.needsUpdate = true;
    lineColourAttribute.needsUpdate = true;
    lines.visible = true;
    points.visible = false;
  }

  function update(cameraDelta: Vec3, frame: DustFrame): void {
    const dx = finiteOr(cameraDelta.x, 0);
    const dy = finiteOr(cameraDelta.y, 0);
    const dz = finiteOr(cameraDelta.z, 0);
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      for (let index = 0; index < motes; index += 1) {
        const offset = index * 3;
        heads[offset] = wrapDustCoordinate((heads[offset] ?? 0) - dx, size);
        heads[offset + 1] = wrapDustCoordinate(
          (heads[offset + 1] ?? 0) - dy,
          size,
        );
        heads[offset + 2] = wrapDustCoordinate(
          (heads[offset + 2] ?? 0) - dz,
          size,
        );
      }
      pointPositionAttribute.needsUpdate = true;
    }
    if (frame.atHyperspeed) writeLines(frame);
    else writePoints(frame);
  }

  reseed(DUST_SEED);
  update({ x: 0, y: 0, z: 0 }, initialFrame());

  return {
    object,
    points,
    lines,
    positions: heads,
    count: motes,
    box: size,
    get active(): boolean {
      return object.visible && motes > 0;
    },
    update,
    setColour(rgb: Rgb): void {
      const [r, g, b] = rgb;
      if (r === colour.r && g === colour.g && b === colour.b) return;
      colour.r = r;
      colour.g = g;
      colour.b = b;
    },
    reseed,
    dispose(): void {
      pointGeometry.dispose();
      pointMaterial.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
    },
  };
}
