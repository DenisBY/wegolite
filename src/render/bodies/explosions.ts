// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The drawn explosions (WORLD-17, success criterion 3; D16-08, D16-22; QUAL-14,
 * Phase 29).
 *
 * Two events add an explosion at their position. Every `shipDestroyed` event
 * adds Oolite's default ship explosion cloud (`oolite-default-ship-explosion`,
 * `OOExplosionCloudEntity.m:30-245` over `OOParticleSystem.m:40-150`) and its
 * white flash (`OOFlashEffectEntity.m:30-115`), the pair
 * `ShipEntity.m:7957-7964` adds for a ship with no `explosion_type`. Every
 * `wreckExploded` event, the burn-out of a wreck, adds the clouds its wreck
 * model lists in Oolite (`shipdata.plist:4232, 4564-4583`; Phase 32, D-08):
 * the wreckage cloud (`oolite-wreckage-explosion`: 10 particles over 4.5
 * seconds), the fragments (`oolite-fragment-explosion`) or the fragments b
 * (`oolite-fragment-explosion-b`), each with `flash: false`, as Oolite's
 * wreckage explosions have no flash (Phase 29, D-05). The layer is a set of
 * `THREE.InstancedMesh` objects sharing one unit quad, over a fixed pool of
 * `EXPLOSION_POOL` explosions: one cloud mesh per particle texture (D-07),
 * each with `EXPLOSION_MAX_PARTICLES` instances per explosion, and the flash
 * with one. A cloud mesh is made on the first add whose setting names its
 * texture and stays hidden, with count 0, while none of its explosions draws.
 * The compiled settings name three textures (the cloud, the fragments and the
 * fragments b), so with every texture live at once the layer draws six calls
 * with the capsule's collapse and the missile's bursts, typically one to
 * three, none with nothing live, however many ships die; and no per-particle or per-frame allocation in `add`
 * or `update` (a texture's buffers are allocated once, with its mesh). An add
 * takes a slot that no longer draws; only when all 16 still draw does it
 * replace the explosion that started first. The pool of 16 holds the player's
 * eight bursts beside the ordinary explosions of the same moments (Phase 20,
 * D-09).
 *
 * **Per-add options** (`ExplosionAddOptions`, Phase 20): a seed `variant`, so
 * several explosions at one position and radius draw different particles, a
 * `flash` flag, so an add can go without its flash, and a burst `kind`, Oolite's
 * small or big fragment burst of `becomeLargeExplosion:` (D-01a), which swaps
 * three of the cloud's parameters for Oolite's own: the speed range, the
 * lifetime and the start size with its growth. An add without options draws
 * exactly the Phase 16 explosion.
 *
 * **The cloud, from Oolite.**
 * - Particle count: `min(count, 10)`, Oolite's cap at a detail level up to
 *   `DETAIL_LEVEL_SHADERS` (`OOExplosionCloudEntity.m:60, 70-73`; D16-08).
 * - `size = radius * settings.size` (`:76`), `growthRate = settings.growthRate
 *   * size` (`:79`), the brightness clamped to at least 1 (`:82-83`).
 * - Each particle flies along a uniform random unit vector at a speed of
 *   `min + 0.5 (u + u)(max - min)` between `size * 0.8 * spread` and
 *   `size * 1.2 * spread` (`:107`, `OOParticleSystem.m:67-68`); its size starts
 *   at that speed (`OOParticleSystem.m:77`) and grows by `growthRate` per
 *   second (`:219`).
 * - Colours: three draws ordered `c1 >= c2 >= c3` and assigned by
 *   `color_order` (`white`: one grey draw), times the brightness (`:108-157`).
 * - Alpha `alpha * (1 - t / duration)` (`:186`), and the sequential channel
 *   fade at `fadeRate = count * brightness / 25` (`:182`): the tertiary
 *   channel at half the rate, then the secondary at the rate, then the primary
 *   at twice the rate (`:218-240`).
 *
 * **The flash, from Oolite** (D16-22: no plist entry exists, so the C
 * constants of `OOFlashEffectEntity.m:34-38` are restated here). White, its
 * size starting at the ship's collision radius (`:76`, `:86`) and growing by
 * `max(150 * radius, 600)` per second (`:58`, `:89`, `:104`), its alpha
 * `0.5 * t / tf` for `t < tf = 0.667 * 0.4 s` and `0.5 * (0.4 - t) / (0.4 -
 * tf)` after (`:100-108`), removed after 0.4 s (`:111-112`). Oolite draws it
 * from `-size` to `+size` too (`OOLightParticleEntity.m:179-191`). The
 * distance attenuation by `no_draw_distance` (`:157-159`) is not reproduced.
 *
 * `update` evaluates every particle and flash as a closed function of
 * `t = flightTime - start` rather than integrating per frame, so a frame-rate
 * change does not change the cloud and a slot needs no per-frame state.
 *
 * **Drawing.** Oolite draws a particle as a quad from `-size` to `+size`
 * (`OOParticleSystem.m:124-134` `DrawQuadForView`), so the unit quad is scaled
 * by `2 * size`. Every quad takes the camera's orientation (Oolite's shared
 * billboard, `OOParticleSystem.m:176-193`). Blending is additive with source
 * alpha, Oolite's `glBlendFunc(GL_SRC_ALPHA, GL_ONE)` (`:148`), into Oolite's
 * HDR frame, which its final pass tone-maps once. The greyscale cloud texture
 * is a coverage mask (`kOOTextureAlphaMask`, `OOExplosionCloudEntity.m:90-94`)
 * that Oolite multiplies into the alpha, so the light added is colour x alpha
 * x mask. The fragment sprites are colour sprites, RGB (the fragments) and
 * RGBA (the fragments b), on which the mask option has no effect
 * (`OOTexture.h:60`): Oolite adds colour x alpha x texel RGB, times the texel
 * alpha for the RGBA one. Here that product reaches the tone map in RGB (rule
 * P, `exposure.ts`): the instance colour carries Oolite's raw `c * alpha`, the
 * sprite is the material's `map` (sampled as raw texel values,
 * `NoColorSpace`), which multiplies the RGB and supplies the alpha the
 * additive blend multiplies by (1 for the greyscale cloud and the RGB
 * fragments, which have no alpha channel), and the materials are tone-mapped.
 * The colour keeps Oolite's values above 1, which its `brightness` multiplier
 * leaves unclamped (`OOExplosionCloudEntity.m:151-153`); a non-finite or
 * negative component becomes 0. The product is exact for fully opaque mask
 * texels; a partly transparent texel attenuates the colour in linear light,
 * where Oolite attenuates it in display space.
 *
 * Camera-relative like every body (`sync.ts`, `npc-ships.ts`): the explosion's
 * world origin is kept in float64 and the camera is subtracted in float64
 * before the float32 matrix write.
 *
 * **Presentation only.** The particles' random values come from a PRNG seeded
 * with `fnv1a32` of the event's position and radius, never from a sim stream,
 * so the world hash cannot depend on this layer. The layer stores positions,
 * times and colours only: no entity id, no killer. The system scene owns and
 * disposes it, so a jump or a Load clears it; docking keeps the scene, so the
 * app empties the layer then (`clear`). Oolite's explosions drift with
 * the dead ship's velocity (D-02): the cloud at the whole velocity, cut to
 * 1000 m/s (`OOExplosionCloudEntity.m:62, 102-105`), a small burst at 1x
 * (`OOParticleSystem.m:274`) and a big burst at 0.85x (`:324`), each moving
 * its centre by velocity x factor x age on this layer's clock. The flash too:
 * `explosionFlashFromEntity` hands it `[entity velocity]`
 * (`OOFlashEffectEntity.m:74-76`) and `Entity -update:` integrates it
 * (`Entity.m:869`, `applyVelocity:` at `:878-881`; no effect class overrides
 * either), so it moves at 1x. The velocity is a copy in the event; an add
 * without one stays where the ship died.
 *
 * **Textures.** A setting's particle texture is requested on the first `add`
 * that names it, and `oolite-particle-flash.png` (Oolite's flash texture,
 * `OOFlashEffectEntity.m:125`) on the first `add` of all, never on a cold
 * start, and a setting's only after its name matches
 * `oolite-particle-<name>.png`. Each texture draws in its own cloud mesh
 * (D-07), so a setting naming another file draws with that file. `dispose`
 * frees the shared quad, every mesh and material and every texture it loaded.
 *
 * **The escape capsule's collapse** (Phase 32, D-06 amended, D-06b): the layer
 * owns one collapse layer (`./collapse.ts`), whose one instanced sprite mesh
 * sits under `root` beside the cloud and the flash; `addCollapse` adds one,
 * and `update`, `clear` and `dispose` drive it with the rest. Its two
 * textures come through this layer's loader, shared by URL, so the flash
 * texture is requested once for both and freed here.
 *
 * **The missile's explosion** (CBT-22, Phase 35 D-06 to D-08): the layer owns
 * one burst layer (`./missile-burst.ts`) in the same way, whose one instanced
 * sprite mesh draws every missile's detonation and break-up.
 * `addMissileBurst` adds one, which stays where the missile ended (D-06a), and
 * `loadMissileBurst` requests its three textures ahead of the first burst,
 * shared by URL with the clouds, the flash and the collapse.
 */

import * as THREE from "three";
import { fnv1a32 } from "../../sim/hash.js";
import { createCollapseLayer } from "./collapse.js";
import { createMissileBurstLayer } from "./missile-burst.js";
import type { MissileBurstCounts, MissileBurstLook } from "./missile-burst.js";
import { createSeededRandom } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";

/**
 * One explosion setting: structurally the compiled `ExplosionRecord` minus its
 * key (`src/content/schemas/explosion.ts`). The render may not import the
 * content module itself, so the shape is restated here.
 */
export interface ExplosionSettings {
  readonly alpha: number;
  readonly colorOrder: string;
  readonly count: number;
  readonly duration: number;
  readonly growthRate: number;
  readonly size: number;
  readonly spread: number;
  readonly brightness: number;
  readonly texture: string;
}

/**
 * Explosions drawn at once; a further explosion overwrites the oldest. 16, so
 * the player's eight bursts (Phase 20, D-01) and an NPC explosion of the same
 * tick (D-09) are live together.
 */
export const EXPLOSION_POOL = 16;

/**
 * Cloud particles per explosion (D16-08): Oolite's count at a detail level up
 * to `DETAIL_LEVEL_SHADERS` (`OOExplosionCloudEntity.m:60`), not the authored
 * 25.
 */
export const EXPLOSION_MAX_PARTICLES = 10;

/** The flash's lifetime in seconds (`kExplosionFlashDuration`, `OOFlashEffectEntity.m:35`). */
export const FLASH_DURATION = 0.4;

/** The flash's peak alpha (`kExplosionFlashAlpha`, `OOFlashEffectEntity.m:38`). */
export const FLASH_ALPHA = 0.5;

/** Flash growth per metre of radius per second (`kGrowthRateFactor`, `OOFlashEffectEntity.m:36`). */
export const FLASH_GROWTH_FACTOR = 150;

/** The least flash growth per second (`kMinExplosionGrowth`, `OOFlashEffectEntity.m:37`). */
export const FLASH_MIN_GROWTH = 600;

/** The fraction of the flash's life spent fading in (`OOFlashEffectEntity.m:100`). */
const FLASH_FADE_IN = 0.667;

/** Oolite's flash texture (`OOFlashEffectEntity.m:125`). */
const FLASH_TEXTURE = "oolite-particle-flash.png";

/** The particle texture names this layer will build a URL from. */
const PARTICLE_TEXTURE = /^oolite-particle-[a-z0-9-]+\.png$/;

/** Load one texture by URL; tests inject a recording double. */
export type ExplosionTextureLoader = (url: string) => THREE.Texture;

/**
 * The fragment-burst constants of `becomeLargeExplosion:`'s two burst kinds
 * (`src/Core/Entities/ShipEntity.m:8308-8320`), copied from
 * `src/Core/Entities/OOParticleSystem.m` at the pin `7437f22` and never tuned
 * (D-01a). Small, `OOSmallFragmentBurstEntity` (`:244-296`).
 */

/** Small burst: the least speed in m/s, `kMinSpeed` (`src/Core/Entities/OOParticleSystem.m:249`). */
export const SMALL_BURST_MIN_SPEED = 100;

/** Small burst: the top speed in m/s, `kMaxSpeed` (`src/Core/Entities/OOParticleSystem.m:250`). */
export const SMALL_BURST_MAX_SPEED = 400;

/** Small burst: the lifetime in seconds, `duration:1.5` (`src/Core/Entities/OOParticleSystem.m:262`). */
export const SMALL_BURST_DURATION = 1.5;

/**
 * Small burst: the start size is `32 * SMALL_BURST_MIN_SPEED / speed` metres
 * (`src/Core/Entities/OOParticleSystem.m:265`); it never grows (the update at
 * `:277-294` changes alpha only).
 */
export const SMALL_BURST_SIZE_FACTOR = 32;

/**
 * Big burst, `OOBigFragmentBurstEntity` (`src/Core/Entities/OOParticleSystem.m:
 * 298-353`): the least speed is `BIG_BURST_MIN_SPEED_BASE +
 * BIG_BURST_MIN_SPEED_PER_RADIUS * radius`, `minSpeed = 1.0f + size * 0.5f`
 * (`src/Core/Entities/OOParticleSystem.m:302`).
 */
export const BIG_BURST_MIN_SPEED_BASE = 1;

/** Big burst: the least speed's share of the radius (`src/Core/Entities/OOParticleSystem.m:302`). */
export const BIG_BURST_MIN_SPEED_PER_RADIUS = 0.5;

/** Big burst: the top speed is this many times the least, `minSpeed * 4.0f` (`src/Core/Entities/OOParticleSystem.m:303`). */
export const BIG_BURST_SPEED_SPAN = 4;

/**
 * Big burst: every particle starts at `BIG_BURST_SIZE_FACTOR * radius`, `size
 * *= 2.0f` (`src/Core/Entities/OOParticleSystem.m:310`, `:315`), and the size
 * is `(1 + t) * 2r` (`src/Core/Entities/OOParticleSystem.m:342`).
 */
export const BIG_BURST_SIZE_FACTOR = 2;

/** Big burst: the lifetime in seconds, `duration:1.0` (`src/Core/Entities/OOParticleSystem.m:311`). */
export const BIG_BURST_DURATION = 1;

/**
 * Small burst: the fraction of the dying ship's velocity the burst's centre
 * moves at, 1 (`velocity:[entity velocity]`, `src/Core/Entities/OOParticleSystem.m:274`).
 */
export const SMALL_BURST_DRIFT_FACTOR = 1;

/**
 * Big burst: the fraction of the dying ship's velocity, 0.85
 * (`vector_multiply_scalar([entity velocity], 0.85)`, `src/Core/Entities/OOParticleSystem.m:324`).
 */
export const BIG_BURST_DRIFT_FACTOR = 0.85;

/**
 * The ordinary ship-explosion cloud moves with the whole velocity too
 * (`Vector vel = [entity velocity]`, `src/Core/Entities/OOExplosionCloudEntity.m:62`),
 * but a velocity above `CLOUD_MAX_DRIFT_SPEED` is cut to that length at the
 * same heading (`:102-105`, "slow down rapidly translating explosions").
 */
export const CLOUD_DRIFT_FACTOR = 1;

/** The longest drift of an ordinary cloud in m/s (`OOExplosionCloudEntity.m:102-105`: a squared magnitude above 1000000 is cut to 1000). */
export const CLOUD_MAX_DRIFT_SPEED = 1000;

/** The fragment-burst kinds of `becomeLargeExplosion:` (D-01a). */
export type ExplosionBurstKind = "small" | "big";

/**
 * Per-add options of `ExplosionLayer.add`. With none, or with `variant` 0 and
 * `flash` true, an add draws exactly the Phase 16 explosion.
 */
export interface ExplosionAddOptions {
  /**
   * A non-negative integer, default 0, folded into the render-only seed so
   * several explosions at one position and radius draw different particles
   * (the player's death adds eight there, Phase 20 D-01). 0 keeps the seed
   * string of a plain add. A non-integer or negative variant is skipped.
   */
  readonly variant?: number;
  /**
   * Default true. False for an add whose Oolite counterpart adds no flash
   * entity, as each burst of `becomeLargeExplosion:` does
   * (`src/Core/Entities/ShipEntity.m:8308-8320`, against the ordinary cloud
   * and flash pair at `:7957-7964`): the add draws its cloud and never a
   * flash, so the player's whole explosion can carry exactly one (D-01b).
   */
  readonly flash?: boolean;
  /**
   * Absent for the Phase 16 cloud exactly as before. `"small"` or `"big"` for
   * Oolite's two fragment-burst kinds of `becomeLargeExplosion:`
   * (`src/Core/Entities/ShipEntity.m:8308-8320`: the small-burst loop at
   * 8311-8314, the big-burst loop at 8317-8320), `OOSmallFragmentBurstEntity`
   * and `OOBigFragmentBurstEntity` in `src/Core/Entities/OOParticleSystem.m`.
   * A kind replaces three of the cloud's parameters with Oolite's values
   * (D-01a): the speed range, the lifetime and the start size with its growth.
   * The count, the colours, the alpha, the channel fade and the texture still
   * come from the setting, and the random draws keep one order, so the
   * directions and initial colours are the same for every kind; the particle
   * form is the remaining divergence (DIV-2). Any other kind is skipped.
   */
  readonly kind?: ExplosionBurstKind;
  /**
   * The dying ship's total velocity in m/s (D-02, the event's `velocity`).
   * Each burst's centre moves by it times its kind's factor
   * (`SMALL_BURST_DRIFT_FACTOR`, `BIG_BURST_DRIFT_FACTOR`, `CLOUD_DRIFT_FACTOR`)
   * times the burst's age; the flash moves at the whole velocity. Absent, or
   * with a non-finite component (that component counts as 0), the explosion
   * stays where the ship died, as before.
   */
  readonly velocity?: Vec3;
}

/** The explosion layer of one system scene. */
export interface ExplosionLayer {
  /**
   * The group holding the layer's instanced draw objects: the flash, the
   * capsule's collapse, the missile's bursts and one cloud mesh per particle
   * texture added so far, named `explosionCloud:<texture file>`.
   */
  readonly root: THREE.Group;
  /**
   * Add an explosion at `position` (world space) for a ship of collision
   * radius `radius`, starting at `flightTime`. Non-finite input, a negative
   * radius, a non-integer or negative `options.variant`, an unknown
   * `options.kind` or a texture name outside `oolite-particle-<name>.png` is
   * skipped.
   */
  add(
    position: Vec3,
    radius: number,
    settings: ExplosionSettings,
    flightTime: number,
    options?: ExplosionAddOptions,
  ): void;
  /**
   * Add the escape capsule's collapse at `position` (world space), starting at
   * `flightTime` and drifting at `options.velocity` (D-06, `./collapse.ts`).
   * Non-finite input is skipped.
   */
  addCollapse(
    position: Vec3,
    flightTime: number,
    options?: { readonly velocity?: Vec3 },
  ): void;
  /**
   * Add a missile's explosion at `position` (world space), starting at
   * `flightTime`: the detonation or the break-up (D-07, `./missile-burst.ts`).
   * `forward` is the direction the missile was flying in. It takes no velocity
   * on purpose: the burst stays where the missile ended (D-06a). Non-finite
   * input and a zero direction are skipped.
   */
  addMissileBurst(
    position: Vec3,
    forward: Vec3,
    look: MissileBurstLook,
    flightTime: number,
  ): void;
  /**
   * Request the textures of the missile's explosion, once. Call it when a
   * missile is launched: the flash of a detonation lasts 0.16 s, too short to
   * wait for a file.
   */
  loadMissileBurst(): void;
  /**
   * The missile bursts of each look that were live at the last `update`. It
   * only reads; the browser measurement of a salvo counts by it.
   */
  missileBurstCounts(): MissileBurstCounts;
  /**
   * Rewrite the live particles camera-relative, facing the camera, and retire
   * the expired explosions. `flightTime` is the clock they were added with.
   */
  update(
    cameraWorld: Vec3,
    cameraQuaternion: THREE.Quaternion,
    flightTime: number,
  ): void;
  /**
   * Drop every explosion and hide the layer at once. The buffers, materials
   * and textures stay for the next `add`.
   */
  clear(): void;
  /**
   * Free every instanced mesh's instance buffers, the shared quad, every
   * material, the collapse layer, the missile's burst layer and every loaded
   * texture.
   */
  dispose(): void;
}

/** Channel indices for each `color_order` (`OOExplosionCloudEntity.m:189-213`). */
const CHANNEL_ORDER: Readonly<
  Record<string, readonly [number, number, number]>
> = {
  rgb: [0, 1, 2],
  rbg: [0, 2, 1],
  grb: [1, 0, 2],
  gbr: [1, 2, 0],
  brg: [2, 0, 1],
  bgr: [2, 1, 0],
};

/** Oolite's default for an unknown order (`:188`, `rgb`). */
const DEFAULT_ORDER: readonly [number, number, number] = [0, 1, 2];

const CLOUD_CAPACITY = EXPLOSION_POOL * EXPLOSION_MAX_PARTICLES;

/**
 * One particle texture's cloud mesh (D-07): its instances are the particles of
 * the slots whose setting names that texture.
 */
interface CloudMesh {
  readonly mesh: THREE.InstancedMesh;
  readonly material: THREE.MeshBasicMaterial;
  /** The mesh's instance colours, allocated once with it. */
  readonly colours: Float32Array;
  /** The instances written so far in the current `update`. */
  live: number;
}

function finiteVec(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/** `n` when it is a finite number, else 0 (a missing velocity component). */
function finiteOr0(n: number | undefined): number {
  return n !== undefined && Number.isFinite(n) ? n : 0;
}

/** `value` when it is finite and positive, else 0: Oolite's raw colour, guarded. */
function nonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function finiteSettings(s: ExplosionSettings): boolean {
  return (
    Number.isFinite(s.alpha) &&
    Number.isFinite(s.count) &&
    Number.isFinite(s.duration) &&
    s.duration > 0 &&
    Number.isFinite(s.growthRate) &&
    Number.isFinite(s.size) &&
    Number.isFinite(s.spread) &&
    Number.isFinite(s.brightness)
  );
}

function defaultLoader(): ExplosionTextureLoader {
  const loader = new THREE.TextureLoader();
  return (url) => loader.load(url);
}

/**
 * Oolite's sequential channel fade (`OOExplosionCloudEntity.m:218-240`) after
 * `t` seconds, as a closed form: the tertiary channel falls at half the rate
 * until it is zero, then the secondary at the rate, then the primary at twice
 * the rate. Writes the faded colour into `rgb` in place.
 */
function sequentialFade(
  rgb: Float64Array,
  primary: number,
  secondary: number,
  tertiary: number,
  rate: number,
  t: number,
): void {
  if (rate <= 0) return;
  let remaining = fadeOne(rgb, tertiary, 0.5 * rate, t);
  remaining = fadeOne(rgb, secondary, rate, remaining);
  fadeOne(rgb, primary, 2 * rate, remaining);
}

/**
 * Fade one channel for at most `remaining` seconds at `rate`; returns the
 * seconds left over once it reached zero (0 when it did not).
 */
function fadeOne(
  rgb: Float64Array,
  channel: number,
  rate: number,
  remaining: number,
): number {
  if (remaining <= 0) return 0;
  const value = rgb[channel] ?? 0;
  if (value <= 0) return remaining;
  const span = value / rate;
  if (remaining < span) {
    rgb[channel] = value - remaining * rate;
    return 0;
  }
  rgb[channel] = 0;
  return remaining - span;
}

export function createExplosionLayer(
  loadTexture: ExplosionTextureLoader = defaultLoader(),
  baseUrl: string = import.meta.env.BASE_URL,
): ExplosionLayer {
  // Per slot (float64 where it is a world value or a time).
  const origin = new Float64Array(EXPLOSION_POOL * 3);
  // The cloud's centre velocity (factor and cap applied) and the flash's own
  // (the whole velocity), both in m/s; zero for an add with no velocity.
  const cloudVelocity = new Float64Array(EXPLOSION_POOL * 3);
  const flashVelocity = new Float64Array(EXPLOSION_POOL * 3);
  // NaN marks an empty slot.
  const startTime = new Float64Array(EXPLOSION_POOL).fill(Number.NaN);
  const particleCount = new Uint8Array(EXPLOSION_POOL);
  const growthRate = new Float64Array(EXPLOSION_POOL);
  const duration = new Float64Array(EXPLOSION_POOL);
  const cloudAlpha = new Float64Array(EXPLOSION_POOL);
  const fadeRate = new Float64Array(EXPLOSION_POOL);
  // The flash: its starting size (the radius) and its growth per second.
  const flashSize = new Float64Array(EXPLOSION_POOL);
  const flashGrowth = new Float64Array(EXPLOSION_POOL);
  // 0 for an add made with `flash: false`: no flash instance over its life.
  const flashEnabled = new Uint8Array(EXPLOSION_POOL);
  // 1 for `color_order` "white": no channel fade.
  const white = new Uint8Array(EXPLOSION_POOL);
  // Primary, secondary, tertiary channel per slot.
  const order = new Uint8Array(EXPLOSION_POOL * 3);
  // The index in `clouds` of the slot's texture mesh. A catalogue holds at
  // most 16 settings (`MAX_EXPLOSION_RECORDS`), so at most 16 textures.
  const slotCloud = new Uint8Array(EXPLOSION_POOL);
  // Per particle: unit direction, speed and initial colour.
  const direction = new Float64Array(CLOUD_CAPACITY * 3);
  const speed = new Float64Array(CLOUD_CAPACITY);
  // Per particle: the quad's half-edge at t = 0 (the speed for the Phase 16
  // cloud; Oolite's start size for a burst kind).
  const startSize = new Float64Array(CLOUD_CAPACITY);
  const color = new Float64Array(CLOUD_CAPACITY * 3);
  // Where the next add starts to look for a slot: after the last one taken.
  let head = 0;
  let disposed = false;

  // The one unit quad every instance of both meshes scales.
  const geometry = new THREE.PlaneGeometry(1, 1);
  const textures: THREE.Texture[] = [];
  // Every texture loaded, by URL: the collapse shares the flash texture.
  const loaded = new Map<string, THREE.Texture>();
  // The cloud meshes in the order they were made, and each one's index by
  // its texture file.
  const clouds: CloudMesh[] = [];
  const cloudByTexture = new Map<string, number>();

  const flashMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    opacity: 1,
    depthWrite: false,
    toneMapped: true,
    fog: false,
  });
  const flash = new THREE.InstancedMesh(
    geometry,
    flashMaterial,
    EXPLOSION_POOL,
  );
  flash.name = "explosionFlash";
  flash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flash.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(EXPLOSION_POOL * 3),
    3,
  );
  flash.instanceColor.setUsage(THREE.DynamicDrawUsage);
  flash.frustumCulled = false;
  flash.count = 0;
  flash.visible = false;

  const collapse = createCollapseLayer(loadUrl, baseUrl);
  const missileBursts = createMissileBurstLayer(loadUrl, baseUrl);

  const root = new THREE.Group();
  root.name = "explosions";
  root.add(flash, collapse.mesh, missileBursts.mesh);

  // Reused for every instance: no allocation per particle.
  const place = new THREE.Vector3();
  const rgb = new Float64Array(3);
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();

  function loadUrl(url: string): THREE.Texture {
    const known = loaded.get(url);
    if (known !== undefined) return known;
    const texture = loadTexture(url);
    // A coverage mask: the raw stored value, no colour-space decode.
    texture.colorSpace = THREE.NoColorSpace;
    textures.push(texture);
    loaded.set(url, texture);
    return texture;
  }

  function loadOnce(file: string): THREE.Texture {
    return loadUrl(`${baseUrl}textures/${file}`);
  }

  /**
   * The index in `clouds` of the mesh for particle texture `file`, made on
   * the first call that names it (D-07): its texture loaded once, its
   * material the cloud material with that map, its instance buffers sized
   * for the whole pool, hidden until `update` gives it a particle.
   */
  function cloudFor(file: string): number {
    const known = cloudByTexture.get(file);
    if (known !== undefined) return known;
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: loadOnce(file),
      transparent: true,
      blending: THREE.AdditiveBlending,
      opacity: 1,
      depthWrite: false,
      toneMapped: true,
      fog: false,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, CLOUD_CAPACITY);
    mesh.name = `explosionCloud:${file}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const colours = new Float32Array(CLOUD_CAPACITY * 3);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colours, 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    // An InstancedMesh culls by its one source geometry's bounds: never cull.
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    root.add(mesh);
    clouds.push({ mesh, material, colours, live: 0 });
    const index = clouds.length - 1;
    cloudByTexture.set(file, index);
    return index;
  }

  function hide(): void {
    for (let c = 0; c < clouds.length; c += 1) {
      const entry = clouds[c];
      if (entry === undefined) continue;
      entry.mesh.count = 0;
      entry.mesh.visible = false;
    }
    flash.count = 0;
    flash.visible = false;
  }

  /** Whether the slot's cloud draws `t` seconds after its start. */
  function cloudDraws(slot: number, t: number): boolean {
    return t >= 0 && t < (duration[slot] ?? 0);
  }

  /** Whether the slot's flash draws `t` seconds after its start. */
  function flashDraws(slot: number, t: number): boolean {
    return t >= 0 && t <= FLASH_DURATION && flashEnabled[slot] === 1;
  }

  /**
   * The first slot from `head` on that draws nothing at `flightTime` (empty,
   * expired or started in the future); with none, the slot with the earliest
   * start, of equal starts the first from `head` on.
   */
  function takeSlot(flightTime: number): number {
    let earliest = head;
    for (let i = 0; i < EXPLOSION_POOL; i += 1) {
      const slot = (head + i) % EXPLOSION_POOL;
      const start = startTime[slot] ?? Number.NaN;
      const t = flightTime - start;
      if (!cloudDraws(slot, t) && !flashDraws(slot, t)) return slot;
      if (start < (startTime[earliest] ?? Number.NaN)) earliest = slot;
    }
    return earliest;
  }

  return {
    root,
    add(position, radius, settings, flightTime, options): void {
      if (disposed) return;
      const variant = options?.variant ?? 0;
      const kind = options?.kind;
      if (
        !finiteVec(position) ||
        !Number.isFinite(radius) ||
        radius < 0 ||
        !Number.isFinite(flightTime) ||
        !finiteSettings(settings) ||
        !Number.isInteger(variant) ||
        variant < 0 ||
        (kind !== undefined && kind !== "small" && kind !== "big")
      ) {
        return;
      }
      // T-16-23: the name becomes a URL only when it is a particle file.
      if (!PARTICLE_TEXTURE.test(settings.texture)) return;
      // The setting's texture mesh, made on the first add that names it.
      const cloudIndex = cloudFor(settings.texture);
      if (flashMaterial.map === null) {
        // The first explosion: the flash texture, once.
        flashMaterial.map = loadOnce(FLASH_TEXTURE);
        flashMaterial.needsUpdate = true;
      }

      const slot = takeSlot(flightTime);
      head = (slot + 1) % EXPLOSION_POOL;
      slotCloud[slot] = cloudIndex;
      const count = Math.min(
        Math.max(Math.trunc(settings.count), 0),
        EXPLOSION_MAX_PARTICLES,
      );
      const size = radius * settings.size;
      const brightness = Math.max(settings.brightness, 1);
      origin[slot * 3] = position.x;
      origin[slot * 3 + 1] = position.y;
      origin[slot * 3 + 2] = position.z;
      const vx = finiteOr0(options?.velocity?.x);
      const vy = finiteOr0(options?.velocity?.y);
      const vz = finiteOr0(options?.velocity?.z);
      flashVelocity[slot * 3] = vx;
      flashVelocity[slot * 3 + 1] = vy;
      flashVelocity[slot * 3 + 2] = vz;
      let cloudScale =
        kind === "small"
          ? SMALL_BURST_DRIFT_FACTOR
          : kind === "big"
            ? BIG_BURST_DRIFT_FACTOR
            : CLOUD_DRIFT_FACTOR;
      if (kind === undefined) {
        // OOExplosionCloudEntity.m:102-105: cut a fast drift to 1000 m/s.
        const speedNow = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (speedNow > CLOUD_MAX_DRIFT_SPEED) {
          cloudScale *= CLOUD_MAX_DRIFT_SPEED / speedNow;
        }
      }
      cloudVelocity[slot * 3] = vx * cloudScale;
      cloudVelocity[slot * 3 + 1] = vy * cloudScale;
      cloudVelocity[slot * 3 + 2] = vz * cloudScale;
      startTime[slot] = flightTime;
      particleCount[slot] = count;
      growthRate[slot] =
        kind === "small"
          ? 0
          : kind === "big"
            ? BIG_BURST_SIZE_FACTOR * radius
            : settings.growthRate * size;
      duration[slot] =
        kind === "small"
          ? SMALL_BURST_DURATION
          : kind === "big"
            ? BIG_BURST_DURATION
            : settings.duration;
      cloudAlpha[slot] = settings.alpha;
      fadeRate[slot] = (count * brightness) / 25;
      flashSize[slot] = radius;
      flashGrowth[slot] = Math.max(
        FLASH_GROWTH_FACTOR * radius,
        FLASH_MIN_GROWTH,
      );
      flashEnabled[slot] = options?.flash === false ? 0 : 1;
      const isWhite = settings.colorOrder === "white";
      white[slot] = isWhite ? 1 : 0;
      const channels = CHANNEL_ORDER[settings.colorOrder] ?? DEFAULT_ORDER;
      order[slot * 3] = channels[0];
      order[slot * 3 + 1] = channels[1];
      order[slot * 3 + 2] = channels[2];

      // Render-only randomness (T-16-24): seeded from the event, not a stream.
      // Variant 0 hashes today's string; another variant appends itself.
      const eventKey = `${String(position.x)},${String(position.y)},${String(position.z)},${String(radius)}`;
      const random = createSeededRandom(
        Number.parseInt(
          fnv1a32(variant === 0 ? eventKey : `${eventKey},${String(variant)}`),
          16,
        ),
      );
      const bigMinSpeed =
        BIG_BURST_MIN_SPEED_BASE + BIG_BURST_MIN_SPEED_PER_RADIUS * radius;
      const minSpeed =
        kind === "small"
          ? SMALL_BURST_MIN_SPEED
          : kind === "big"
            ? bigMinSpeed
            : size * 0.8 * settings.spread;
      const maxSpeed =
        kind === "small"
          ? SMALL_BURST_MAX_SPEED
          : kind === "big"
            ? BIG_BURST_SPEED_SPAN * bigMinSpeed
            : size * 1.2 * settings.spread;
      for (let i = 0; i < count; i += 1) {
        const p = slot * EXPLOSION_MAX_PARTICLES + i;
        speed[p] =
          minSpeed + 0.5 * (random() + random()) * (maxSpeed - minSpeed);
        const v = speed[p] ?? 0;
        startSize[p] =
          kind === "small"
            ? (SMALL_BURST_SIZE_FACTOR * SMALL_BURST_MIN_SPEED) / v
            : kind === "big"
              ? BIG_BURST_SIZE_FACTOR * radius
              : v;
        // A uniform unit vector: z uniform in [-1, 1], longitude uniform.
        const z = 2 * random() - 1;
        const longitude = 2 * Math.PI * random();
        const ring = Math.sqrt(Math.max(0, 1 - z * z));
        direction[p * 3] = ring * Math.cos(longitude);
        direction[p * 3 + 1] = ring * Math.sin(longitude);
        direction[p * 3 + 2] = z;
        if (isWhite) {
          const grey = random() * brightness;
          color[p * 3] = grey;
          color[p * 3 + 1] = grey;
          color[p * 3 + 2] = grey;
        } else {
          const c1 = random();
          const c2 = Math.min(random(), c1);
          const c3 = Math.min(random(), c2);
          color[p * 3 + channels[0]] = c1 * brightness;
          color[p * 3 + channels[1]] = c2 * brightness;
          color[p * 3 + channels[2]] = c3 * brightness;
        }
      }
    },
    addCollapse(position, flightTime, options): void {
      if (disposed) return;
      collapse.add(position, flightTime, options?.velocity);
    },
    addMissileBurst(position, forward, look, flightTime): void {
      if (disposed) return;
      missileBursts.add(position, forward, look, flightTime);
    },
    loadMissileBurst(): void {
      if (disposed) return;
      missileBursts.load();
    },
    missileBurstCounts(): MissileBurstCounts {
      return missileBursts.liveCounts();
    },
    update(cameraWorld, cameraQuaternion, flightTime): void {
      if (disposed) return;
      collapse.update(cameraWorld, cameraQuaternion, flightTime);
      missileBursts.update(cameraWorld, cameraQuaternion, flightTime);
      if (!finiteVec(cameraWorld) || !Number.isFinite(flightTime)) {
        hide();
        return;
      }
      const flashColours = (
        flash.instanceColor as THREE.InstancedBufferAttribute
      ).array as Float32Array;
      const fadeIn = FLASH_FADE_IN * FLASH_DURATION;
      for (let c = 0; c < clouds.length; c += 1) {
        const entry = clouds[c];
        if (entry !== undefined) entry.live = 0;
      }
      let flashLive = 0;
      for (let slot = 0; slot < EXPLOSION_POOL; slot += 1) {
        const start = startTime[slot] ?? Number.NaN;
        if (Number.isNaN(start)) continue;
        const t = flightTime - start;
        const life = duration[slot] ?? 0;
        const cloudOn = cloudDraws(slot, t);
        const flashOn = flashDraws(slot, t);
        // Expired, or started in the future (a Load rewound the clock): the
        // slot is freed and never comes back.
        if (!cloudOn && !flashOn) {
          startTime[slot] = Number.NaN;
          continue;
        }
        const ox = origin[slot * 3] ?? 0;
        const oy = origin[slot * 3 + 1] ?? 0;
        const oz = origin[slot * 3 + 2] ?? 0;

        if (flashOn) {
          // The float64 subtraction happens here, before any float32 write.
          place.set(
            ox + (flashVelocity[slot * 3] ?? 0) * t - cameraWorld.x,
            oy + (flashVelocity[slot * 3 + 1] ?? 0) * t - cameraWorld.y,
            oz + (flashVelocity[slot * 3 + 2] ?? 0) * t - cameraWorld.z,
          );
          const edge =
            2 * ((flashSize[slot] ?? 0) + (flashGrowth[slot] ?? 0) * t);
          scale.set(edge, edge, edge);
          matrix.compose(place, cameraQuaternion, scale);
          flash.setMatrixAt(flashLive, matrix);
          const flashAlpha =
            FLASH_ALPHA *
            (t < fadeIn
              ? t / fadeIn
              : (FLASH_DURATION - t) / (FLASH_DURATION - fadeIn));
          // Oolite's white (1, 1, 1) x alpha (`OOFlashEffectEntity.m:57, 90, 108`).
          const white = nonNegative(flashAlpha);
          flashColours[flashLive * 3] = white;
          flashColours[flashLive * 3 + 1] = white;
          flashColours[flashLive * 3 + 2] = white;
          flashLive += 1;
        }
        if (!cloudOn) continue;
        // The slot's particles go to its own texture's mesh.
        const cloud = clouds[slotCloud[slot] ?? 0];
        if (cloud === undefined) continue;
        const colours = cloud.colours;

        const alpha = (cloudAlpha[slot] ?? 0) * (1 - t / life);
        const growth = growthRate[slot] ?? 0;
        const rate = fadeRate[slot] ?? 0;
        const primary = order[slot * 3] ?? 0;
        const secondary = order[slot * 3 + 1] ?? 1;
        const tertiary = order[slot * 3 + 2] ?? 2;
        const count = particleCount[slot] ?? 0;
        // The burst's centre has moved by its velocity over its age.
        const cx = ox + (cloudVelocity[slot * 3] ?? 0) * t;
        const cy = oy + (cloudVelocity[slot * 3 + 1] ?? 0) * t;
        const cz = oz + (cloudVelocity[slot * 3 + 2] ?? 0) * t;
        for (let i = 0; i < count; i += 1) {
          const p = slot * EXPLOSION_MAX_PARTICLES + i;
          const v = speed[p] ?? 0;
          const travel = v * t;
          // The float64 subtraction happens here, before any float32 write.
          place.set(
            cx + (direction[p * 3] ?? 0) * travel - cameraWorld.x,
            cy + (direction[p * 3 + 1] ?? 0) * travel - cameraWorld.y,
            cz + (direction[p * 3 + 2] ?? 0) * travel - cameraWorld.z,
          );
          // Oolite's quad spans -size..+size.
          const edge = 2 * ((startSize[p] ?? 0) + growth * t);
          scale.set(edge, edge, edge);
          matrix.compose(place, cameraQuaternion, scale);
          cloud.mesh.setMatrixAt(cloud.live, matrix);

          rgb[0] = color[p * 3] ?? 0;
          rgb[1] = color[p * 3 + 1] ?? 0;
          rgb[2] = color[p * 3 + 2] ?? 0;
          if (white[slot] !== 1) {
            sequentialFade(rgb, primary, secondary, tertiary, rate, t);
          }
          const at = cloud.live * 3;
          colours[at] = nonNegative(rgb[0] ?? 0) * alpha;
          colours[at + 1] = nonNegative(rgb[1] ?? 0) * alpha;
          colours[at + 2] = nonNegative(rgb[2] ?? 0) * alpha;
          cloud.live += 1;
        }
      }
      for (let c = 0; c < clouds.length; c += 1) {
        const entry = clouds[c];
        if (entry === undefined) continue;
        const live = entry.live;
        entry.mesh.count = live;
        entry.mesh.visible = live > 0;
        if (live > 0) {
          entry.mesh.instanceMatrix.needsUpdate = true;
          (
            entry.mesh.instanceColor as THREE.InstancedBufferAttribute
          ).needsUpdate = true;
        }
      }
      flash.count = flashLive;
      flash.visible = flashLive > 0;
      if (flashLive > 0) {
        flash.instanceMatrix.needsUpdate = true;
        (flash.instanceColor as THREE.InstancedBufferAttribute).needsUpdate =
          true;
      }
    },
    clear(): void {
      startTime.fill(Number.NaN);
      hide();
      collapse.clear();
      missileBursts.clear();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      hide();
      // The instance matrix and colour buffers belong to the meshes, not the
      // geometry: only the mesh's own dispose frees them.
      for (const entry of clouds) {
        entry.mesh.dispose();
        entry.material.dispose();
      }
      clouds.length = 0;
      cloudByTexture.clear();
      flash.dispose();
      geometry.dispose();
      flashMaterial.dispose();
      collapse.dispose();
      missileBursts.dispose();
      for (const texture of textures) texture.dispose();
      textures.length = 0;
      loaded.clear();
      root.clear();
    },
  };
}
