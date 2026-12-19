# Phase 32: capsule explosion mockup (reference source)

**Source:** the "blind" Fable 5.2 comparison page built during the Phase 32 discussion (2026-12-19), claude.ai artifact
`bb7fb1ef-35e4-4fee-bbce-e2d70ae91ead` (private to the owner). This file keeps the page's drawing code verbatim, so the plans do not
depend on the artifact or on a scratch directory. The page's HTML, its captions (in Russian) and the bloom demo's
EffectComposer wiring are left out.

**What the owner chose (32-CONTEXT.md D-06):** design 5, `createCollapse` (seed 3206, duration 1.7 s). Designs 3 `createFireball`
(also shown with bloom as panel "3+") and 4 `createDecompression` are kept for later explosion work (todo
`2026-12-19-explosion-designs-for-later`). `createOolite` is the faithful reference.

**How to read it.** A design is built once from its seed and is a pure function of the time since the capsule died:
`emit(list, t)` fills a `SpriteList`; nothing is integrated frame by frame. Every sprite is one camera-facing additive quad drawn by
one instanced `ShaderMaterial` (`VERTEX_SHADER`, `FRAGMENT_SHADER`); `kind` picks a texture (blur, flash, fragments, cloud) or a
shape the fragment shader computes (streak, ring, rays, glitter, glint). Colours are display values already multiplied by alpha.
`CAPSULE_RADIUS` is 5.9 m (compiled: 5.8928). The mockup was checked with `node --check`, by stepping in Node and in headless
Chromium (SwiftShader); never on a real GPU.

**Porting notes for the planner.** This is mockup code, not project code: it uses `uint` hashes and `textureGrad` (WebGL2 only,
which the project already requires), allocates nothing per frame, and caps a page at 128 sprites. The collapse uses only the blur
and flash textures and the ring, rays and glint shapes, at most 18 sprites at once. Port it into the explosion layer
(`src/render/bodies/explosions.ts`) following the project's own render rules; the numbers here are the look the owner approved.

```js
// ---------------------------------------------------------------------------
// The scene every panel shares
// ---------------------------------------------------------------------------

const CAPSULE_RADIUS = 5.9; // metres, the capsule's collision radius
const CAPSULE_BOX = [7.2, 4.4, 7.3]; // metres
const LOOP_SECONDS = 4.0;
const DETONATION_TIME = 0.8; // seconds into the loop
const SLOW_MOTION = 0.25;
// Oolite's field of view: 57.2 degrees across the width on a 4:3 or wider screen.
const FOV_TANGENT = Math.tan((57.2 / 2) * (Math.PI / 180));
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Seeded randomness and small maths helpers
// ---------------------------------------------------------------------------

/** mulberry32: a small seeded generator, so every replay draws the same picture. */
function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

const range = (rng, low, high) => low + (high - low) * rng();

/** A uniformly distributed unit vector: z uniform in [-1, 1], longitude uniform. */
function randomUnitVector(rng) {
  const z = 2 * rng() - 1;
  const longitude = TAU * rng();
  const ring = Math.sqrt(1 - z * z);
  return [ring * Math.cos(longitude), ring * Math.sin(longitude), z];
}

function normalise(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, u) => a + (b - a) * u;

/** Fast at first, then settling: 0 at u = 0, 1 at u = 1. */
function easeOut(u) {
  const rest = 1 - clamp01(u);
  return 1 - rest * rest * rest;
}

/** 1 at t = 0 falling to 0 at t = life; a higher power drops sooner. */
function fadeOut(t, life, power = 1) {
  return t >= life ? 0 : Math.pow(1 - t / life, power);
}

/** Distance covered after t seconds by something launched at `speed` and slowed by `drag` per second. */
const dragDistance = (speed, drag, t) => (speed / drag) * (1 - Math.exp(-drag * t));

/**
 * The colour of something cooling down, as display values. 1 is white-hot,
 * then yellow, orange, deep red and, at 0, black: the order in which Oolite's
 * own explosion cloud loses blue, then green, then red.
 * The fire shader carries the same ramp (heatRamp in FRAGMENT_SHADER).
 */
const HEAT_STOPS = [
  [0.0, 0.0, 0.0],
  [0.62, 0.14, 0.03],
  [1.0, 0.42, 0.08],
  [1.0, 0.72, 0.26],
  [1.0, 0.93, 0.62],
  [1.0, 1.0, 1.0],
];
const heat = [0, 0, 0];
function heatColour(h, level = 1) {
  const position = clamp01(h) * (HEAT_STOPS.length - 1);
  const index = Math.min(Math.floor(position), HEAT_STOPS.length - 2);
  const u = position - index;
  for (let channel = 0; channel < 3; channel++) {
    heat[channel] = level * mix(HEAT_STOPS[index][channel], HEAT_STOPS[index + 1][channel], u);
  }
  return heat;
}

// ---------------------------------------------------------------------------
// The sprite list: what a design hands to the renderer each frame
// ---------------------------------------------------------------------------

// What a sprite draws. Blur, flash and fragments are Oolite's textures as they
// are; fire is a texture worked on by the fragment shader; the rest are shapes
// the fragment shader computes.
const KIND_BLUR = 0; // oolite-particle-blur.png, the soft blob
const KIND_FLASH = 1; // oolite-particle-flash.png, a core with a halo and rays
const KIND_FRAGMENTS = 2; // oolite-particle-fragments.png, sixteen fragments painted flying apart
const KIND_FIRE = 3; // oolite-particle-cloud2.png, burnt away by noise
const KIND_STREAK = 4; // a spark stretched along its flight path
const KIND_RING = 5; // a thin soft ring with a faint bubble inside
const KIND_RAYS = 6; // an uneven star of rays
const KIND_GLITTER = 7; // a cone of tiny twinkling points
const KIND_GLINT = 8; // a tumbling flake: a point with a four-armed glint

const MAX_SPRITES = 128;
const SPRITE_FLOATS = 17;
// Offsets of one sprite's values in SpriteList.data.
const S_KIND = 0;
const S_CENTRE = 1; // x, y, z in metres; the capsule is at the origin
const S_AXIS = 4; // the unit direction a streak or a glitter cone lies along; zero for a plain billboard
const S_LENGTH = 7; // metres along the axis (or the billboard's edge)
const S_WIDTH = 8; // metres across
const S_ROLL = 9; // radians about the view axis, plain billboards only
const S_COLOUR = 10; // r, g, b display values, already multiplied by the sprite's alpha
const S_PARAMS = 13; // three numbers a shader shape reads
const S_LIFT = 16; // metres to move the sprite toward the camera

/** Colours below this are not worth a sprite. */
const DARK = 1 / 512;

/** No sprite is drawn narrower than this many pixels, so a spark stays a spark at long range. */
const MIN_SPRITE_PIXELS = 2.4;

class SpriteList {
  constructor() {
    this.data = new Float32Array(MAX_SPRITES * SPRITE_FLOATS);
    this.count = 0;
  }

  clear() {
    this.count = 0;
  }

  add(kind, x, y, z, ax, ay, az, length, width, roll, r, g, b, p0, p1, p2, lift) {
    if (Math.max(r, g, b) < DARK || this.count === MAX_SPRITES) return;
    const data = this.data;
    const at = this.count * SPRITE_FLOATS;
    data[at + S_KIND] = kind;
    data[at + S_CENTRE] = x;
    data[at + S_CENTRE + 1] = y;
    data[at + S_CENTRE + 2] = z;
    data[at + S_AXIS] = ax;
    data[at + S_AXIS + 1] = ay;
    data[at + S_AXIS + 2] = az;
    data[at + S_LENGTH] = length;
    data[at + S_WIDTH] = width;
    data[at + S_ROLL] = roll;
    data[at + S_COLOUR] = r;
    data[at + S_COLOUR + 1] = g;
    data[at + S_COLOUR + 2] = b;
    data[at + S_PARAMS] = p0;
    data[at + S_PARAMS + 1] = p1;
    data[at + S_PARAMS + 2] = p2;
    data[at + S_LIFT] = lift;
    this.count += 1;
  }

  /** A camera-facing square that samples one of Oolite's textures. `size` is the quad's edge. */
  textured(kind, x, y, z, size, r, g, b, roll = 0, lift = 0) {
    this.add(kind, x, y, z, 0, 0, 0, size, size, roll, r, g, b, 0, 0, 0, lift);
  }

  /** A spark with its head at (x, y, z), its tail `length` metres behind along `dir`. */
  streak(x, y, z, dir, length, width, r, g, b) {
    const half = length / 2;
    this.add(
      KIND_STREAK,
      x - dir[0] * half, y - dir[1] * half, z - dir[2] * half,
      dir[0], dir[1], dir[2],
      length, width, 0, r, g, b, 0, 0, 0, 0,
    );
  }

  /** A soft ring of the given radius. `width` is a fraction of the radius, `fill` the bubble inside. */
  ring(x, y, z, radius, width, fill, r, g, b) {
    const size = (2 * radius) / RING_RADIUS;
    this.add(KIND_RING, x, y, z, 0, 0, 0, size, size, 0, r, g, b, width, fill, 0, 0);
  }

  /** A puff of fire. `erosion` runs from below 0 (whole) to 1 (burnt away), `heatLevel` from above 1 down to 0. */
  fire(x, y, z, size, roll, erosion, heatLevel, seed, level) {
    this.add(KIND_FIRE, x, y, z, 0, 0, 0, size, size, roll, level, level, level, erosion, heatLevel, seed, 0);
  }

  /**
   * A cone of glittering points, its wide end at (x, y, z) and its narrow end
   * `length` metres back along `dir`. `time` turns the crystals.
   */
  glitter(x, y, z, dir, length, width, time, seed, r, g, b) {
    const half = length / 2;
    this.add(
      KIND_GLITTER,
      x - dir[0] * half, y - dir[1] * half, z - dir[2] * half,
      dir[0], dir[1], dir[2],
      length, width, 0, r, g, b, 0, time, seed, 0,
    );
  }

  /** A tumbling flake. `flash` runs from 0 (dull) to 1 (a face catches the light and the glint shows). */
  glint(x, y, z, size, roll, flash, r, g, b) {
    this.add(KIND_GLINT, x, y, z, 0, 0, 0, size, size, roll, r, g, b, flash, 0, 0, 0);
  }

  /** A star of rays. `reach` is how far the rays extend, as a fraction of the quad's half edge. */
  rays(x, y, z, size, roll, reach, seed, r, g, b) {
    this.add(KIND_RAYS, x, y, z, 0, 0, 0, size, size, roll, r, g, b, reach, seed, 0, 0);
  }
}

/** Where the ring sits inside its quad, as a fraction of the half edge (the shader uses the same number). */
const RING_RADIUS = 0.75;

// ---------------------------------------------------------------------------
// Designs
//
// A design is built once from its seed and is then a pure function of the time
// since the capsule was destroyed: emit(list, t). Nothing is integrated frame
// by frame, so slow motion and replay cannot change the picture.
// ---------------------------------------------------------------------------

/**
 * Oolite as it is. The escape capsule's explosion_type is
 * ("oolite-builtin-slowcloud", "oolite-builtin-fastspark", "oolite-builtin-flash"):
 * OOBigFragmentBurstEntity, OOSmallFragmentBurstEntity and OOFlashEffectEntity,
 * each sized from the collision radius of 5.9 m.
 */
function createOolite(rng) {
  const radius = CAPSULE_RADIUS;

  // OOParticleSystem -initWithPosition:...: speeds lean to the middle of their
  // range; the colour is the base with a 5 % jitter, scaled to unit length.
  function particles(count, minSpeed, maxSpeed, base) {
    const list = [];
    for (let i = 0; i < count; i++) {
      const speed = minSpeed + 0.5 * (rng() + rng()) * (maxSpeed - minSpeed);
      const dir = randomUnitVector(rng);
      const colour = normalise(base.map((channel) => channel * 0.1 * (9.5 + rng())));
      list.push({ dir, speed, colour });
    }
    return list;
  }

  // Slow clouds: 3 of them, 4 to 16 m/s, pale yellow.
  const slowSpeed = 1 + radius * 0.5;
  const slowCount = Math.min(Math.floor(0.2 * radius) | 3, 16);
  const slow = particles(slowCount, slowSpeed, slowSpeed * 4, [1, 1, 0.5]);

  // Fast sparks: 14 of them, 100 to 400 m/s, one hue from orange-yellow to
  // green-yellow for the whole burst (HSV hue 0.12 to 0.20, full saturation).
  const fastCount = Math.min(Math.floor(0.4 * radius) | 12, 64);
  const hue = (0.12 + 0.08 * rng()) * 6;
  const fastBase = hue < 1 ? [1, hue, 0] : [2 - hue, 1, 0];
  const fast = particles(fastCount, 100, 400, fastBase);

  return function emit(list, t) {
    // Flash: white, 0.4 s, growing by max(150 x radius, 600) m/s, alpha up to
    // 0.5 at two thirds of its life. The quad spans twice the "diameter" and is
    // drawn half a diameter nearer the camera.
    if (t < 0.4) {
      const diameter = radius + Math.max(150 * radius, 600) * t;
      const rise = 0.4 * 0.667;
      const alpha = 0.5 * (t < rise ? t / rise : (0.4 - t) / (0.4 - rise));
      list.textured(KIND_FLASH, 0, 0, 0, 2 * diameter, alpha, alpha, alpha, 0, diameter / 2);
    }

    // Slow clouds: 1 s, each quad growing from 4 to 8 radii, the three fading
    // over 0.5, 1 and 1.5 s.
    if (t < 1.0) {
      const size = 2 * (1 + t) * 2 * radius;
      slow.forEach((p, i) => {
        const alpha = clamp01(1 - t / (0.5 + i / (slowCount - 1)));
        const d = p.speed * t;
        list.textured(KIND_BLUR, p.dir[0] * d, p.dir[1] * d, p.dir[2] * d, size,
          p.colour[0] * alpha, p.colour[1] * alpha, p.colour[2] * alpha);
      });
    }

    // Fast sparks: 1.5 s, the quad's half edge is 3200 / speed (8 to 32 m).
    if (t < 1.5) {
      fast.forEach((p, i) => {
        const alpha = clamp01(1 - t / (0.5 + (32 - i) / 32));
        const d = p.speed * t;
        list.textured(KIND_BLUR, p.dir[0] * d, p.dir[1] * d, p.dir[2] * d, 2 * (3200 / p.speed),
          p.colour[0] * alpha, p.colour[1] * alpha, p.colour[2] * alpha);
      });
    }
  };
}

/**
 * 1. Pop. Oolite's three ingredients (white flash, slow glowing clouds, fast
 * sparks) with sizes and timing fitted to a 6 m pod, plus Oolite's fragment
 * texture, grown as its "oolite-fragment-explosion" grows it, and a tail of
 * embers. Oolite's textures only; no shader shape.
 */
function createPop(rng) {
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({
      dir: randomUnitVector(rng),
      reach: range(rng, 5, 13),
      life: 0.6 + 0.09 * i,
      size: range(rng, 13, 20),
    });
  }

  const sparks = [];
  for (let i = 0; i < 22; i++) {
    const u = 0.5 * (rng() + rng()); // Oolite's rule: speeds lean to the middle
    sparks.push({
      dir: randomUnitVector(rng),
      speed: 35 + 70 * u,
      life: 0.85 - 0.48 * u, // and the fast ones are smaller and die sooner
      size: 5.5 - 2.5 * u,
    });
  }

  // Three layers of the fragment texture, each turned and growing at its own rate.
  const fragments = [];
  for (let i = 0; i < 3; i++) {
    fragments.push({
      size: range(rng, 10, 14),
      growth: range(rng, 4.5, 7.5), // start sizes per second
      life: range(rng, 0.65, 0.95),
      roll: rng() * TAU,
      spin: range(rng, -0.3, 0.3),
    });
  }

  const embers = [];
  for (let i = 0; i < 8; i++) {
    embers.push({
      dir: randomUnitVector(rng),
      speed: range(rng, 6, 15),
      life: range(rng, 1.2, 2.2),
      rate: range(rng, 5, 9),
      phase: rng() * TAU,
    });
  }

  return function emit(list, t) {
    // The flash is at full strength on the first frame and gone in 0.2 s.
    if (t < 0.2) {
      const u = t / 0.2;
      const level = (1 - u) * (1 - u);
      list.textured(KIND_FLASH, 0, 0, 0, 90 + 110 * easeOut(u), level, level, level);
    }
    // A white-hot core the size of the capsule.
    if (t < 0.3) {
      const level = fadeOut(t, 0.3, 1.5);
      list.textured(KIND_BLUR, 0, 0, 0, 32 + 28 * easeOut(t / 0.3), level, level, level);
    }
    // A warm glow that outlives the flash.
    if (t < 0.8) {
      const level = 0.5 * fadeOut(t, 0.8, 2);
      list.textured(KIND_BLUR, 0, 0, 0, 60 + 40 * easeOut(t / 0.8), level, 0.55 * level, 0.18 * level);
    }

    // Slow clouds push out, stall and cool from pale yellow to red.
    for (const cloud of clouds) {
      if (t >= cloud.life) continue;
      const u = t / cloud.life;
      const d = cloud.reach * (1 - Math.exp(-t / 0.3));
      const c = heatColour(0.85 * Math.pow(1 - u, 0.8), Math.min(1, (1 - u) / 0.35));
      list.textured(KIND_BLUR, cloud.dir[0] * d, cloud.dir[1] * d, cloud.dir[2] * d,
        cloud.size * (1 + 0.9 * u), c[0], c[1], c[2]);
    }

    // Fragments: the quad grows, so the fragments painted on it fly outward.
    for (const burst of fragments) {
      if (t >= burst.life) continue;
      const u = t / burst.life;
      const c = heatColour(0.88 - 0.6 * u, 0.75 * Math.pow(1 - u, 1.3));
      list.textured(KIND_FRAGMENTS, 0, 0, 0, burst.size * (1 + burst.growth * t), c[0], c[1], c[2],
        burst.roll + burst.spin * t);
    }

    // Sparks fly straight at constant speed, as in Oolite.
    for (const spark of sparks) {
      if (t >= spark.life) continue;
      const u = t / spark.life;
      const d = 3 + spark.speed * t;
      const c = heatColour(0.9 - 0.5 * u, Math.pow(1 - u, 0.7));
      list.textured(KIND_BLUR, spark.dir[0] * d, spark.dir[1] * d, spark.dir[2] * d, spark.size, c[0], c[1], c[2]);
    }

    // Embers drift, flicker and go out one by one: the tail that says "gone".
    for (const ember of embers) {
      if (t >= ember.life) continue;
      const d = 4 + ember.speed * t;
      const flicker = 0.75 + 0.25 * Math.sin(ember.rate * TAU * t + ember.phase);
      const c = heatColour(0.6, flicker * clamp01(t / 0.15) * fadeOut(t, ember.life, 0.7));
      list.textured(KIND_BLUR, ember.dir[0] * d, ember.dir[1] * d, ember.dir[2] * d, 4.5, c[0], c[1], c[2]);
    }
  };
}

/**
 * 2. Spark burst. A crown of sparks drawn as streaks along their flight paths.
 * They leave in uneven clumps, brake hard, shorten into points and hang for a
 * moment; each flares once and goes out.
 */
function createSparkBurst(rng) {
  const lobes = [];
  for (let i = 0; i < 6; i++) lobes.push(randomUnitVector(rng));

  const streaks = [];
  for (let i = 0; i < 56; i++) {
    // Seven in ten sparks leave in one of six clumps; the rest go anywhere.
    const stray = randomUnitVector(rng);
    const lobe = lobes[i % lobes.length];
    const dir = i % 10 < 7
      ? normalise([lobe[0] + 0.5 * stray[0], lobe[1] + 0.5 * stray[1], lobe[2] + 0.5 * stray[2]])
      : stray;
    const u = 0.5 * (rng() + rng());
    const linger = rng();
    streaks.push({
      dir,
      speed: 70 + 150 * u,
      drag: range(rng, 4.4, 5.8),
      life: 0.5 + 0.9 * linger * linger, // most are gone within a second, a few hang on
      width: range(rng, 0.9, 1.5),
    });
  }

  return function emit(list, t) {
    if (t < 0.15) {
      const u = t / 0.15;
      const level = (1 - u) * (1 - u);
      list.textured(KIND_FLASH, 0, 0, 0, 80 + 90 * easeOut(u), level, level, level);
    }
    if (t < 0.22) {
      const level = fadeOut(t, 0.22, 1.5);
      list.textured(KIND_BLUR, 0, 0, 0, 28 + 22 * easeOut(t / 0.22), level, level, level);
    }
    // A warm glow holds the centre while the sparks fly.
    if (t < 0.7) {
      const c = heatColour(0.55, 0.55 * fadeOut(t, 0.7, 1.6));
      list.textured(KIND_BLUR, 0, 0, 0, 40 + 26 * easeOut(t / 0.7), c[0], c[1], c[2]);
    }

    // The shock front: a thin ring that runs just ahead of the fastest sparks.
    if (t < 0.26) {
      const u = t / 0.26;
      const level = 0.55 * Math.pow(1 - u, 1.4);
      list.ring(0, 0, 0, 4 + dragDistance(250, 5, t), 0.045 - 0.02 * u, 0, level, 0.95 * level, 0.85 * level);
    }

    for (const s of streaks) {
      if (t >= s.life) continue;
      const u = t / s.life;
      const travelled = dragDistance(s.speed, s.drag, t);
      const d = 2.5 + travelled;
      const slowed = 1 - Math.exp(-s.drag * t); // 0 at launch, 1 once it hangs
      const speedNow = s.speed * (1 - slowed);
      // Each spark cools slowly, flares once near its end and is gone.
      const flare = Math.exp(-Math.pow((u - 0.86) / 0.06, 2));
      // A needle while it flies; a hanging spark swells into an ember, and its last flare swells it again.
      const width = s.width * (1 + 0.8 * slowed + 0.8 * flare);
      // A 0.12 s exposure, but never longer than the path flown so far.
      const length = Math.max(width, Math.min(travelled + width, speedNow * 0.12));
      const c = heatColour(Math.min(0.9, 0.9 - 0.4 * u + 0.3 * flare), Math.min(1, (1 - u) / 0.12));
      list.streak(s.dir[0] * d, s.dir[1] * d, s.dir[2] * d, s.dir, length, width, c[0], c[1], c[2]);
    }
  };
}

/**
 * 3. Fireball. Oolite's fire cloud texture, but each puff burns away in
 * tatters (noise erosion in the shader) and is coloured by its temperature
 * pixel by pixel. Five burning shards fly out, leave trails and outlive the
 * fire; flakes of hull plating glint as they tumble away.
 */
function createFireball(rng) {
  const puffs = [];
  for (let i = 0; i < 9; i++) {
    puffs.push({
      dir: randomUnitVector(rng),
      reach: range(rng, 4, 12),
      size: range(rng, 20, 27),
      growth: range(rng, 0.7, 1.2),
      life: range(rng, 0.7, 1.2),
      roll: rng() * TAU,
      spin: range(rng, -0.7, 0.7),
      seed: rng(),
    });
  }

  const shards = [];
  for (let i = 0; i < 5; i++) {
    shards.push({
      dir: randomUnitVector(rng),
      speed: range(rng, 22, 40),
      life: range(rng, 1.2, 1.9),
      width: range(rng, 2.0, 2.8),
      rate: range(rng, 9, 15),
      phase: rng() * TAU,
    });
  }

  const sparks = [];
  for (let i = 0; i < 12; i++) {
    sparks.push({ dir: randomUnitVector(rng), speed: range(rng, 80, 170), drag: 4.6, life: range(rng, 0.35, 0.65) });
  }

  const flakes = [];
  for (let i = 0; i < 8; i++) {
    flakes.push({
      dir: randomUnitVector(rng),
      speed: range(rng, 10, 26),
      life: range(rng, 1.3, 2.3),
      size: range(rng, 4, 6),
      spin: range(rng, -2.5, 2.5),
      rate: range(rng, 5, 11),
      phase: rng() * TAU,
    });
  }

  return function emit(list, t) {
    if (t < 0.16) {
      const u = t / 0.16;
      const level = (1 - u) * (1 - u);
      list.textured(KIND_FLASH, 0, 0, 0, 80 + 80 * easeOut(u), level, level, level);
    }
    if (t < 0.2) {
      const level = fadeOut(t, 0.2, 1.5);
      list.textured(KIND_BLUR, 0, 0, 0, 26 + 16 * easeOut(t / 0.2), level, level, level);
    }
    // The fire's own light, filling the gaps between the tatters.
    if (t < 0.9) {
      const c = heatColour(0.45, 0.4 * fadeOut(t, 0.9, 1.5));
      list.textured(KIND_BLUR, 0, 0, 0, 44 + 30 * easeOut(t / 0.9), c[0], c[1], c[2]);
    }

    for (const puff of puffs) {
      if (t >= puff.life) continue;
      const u = t / puff.life;
      const d = puff.reach * (1 - Math.exp(-t / 0.22));
      list.fire(puff.dir[0] * d, puff.dir[1] * d, puff.dir[2] * d,
        puff.size * (1 + puff.growth * easeOut(u)),
        puff.roll + puff.spin * t,
        -0.05 + 1.0 * Math.pow(u, 1.3),
        1.15 * Math.pow(1 - u, 0.9),
        puff.seed, 0.8);
    }

    // Shards: a glowing head and the trail it has left over the last 0.35 s.
    for (const shard of shards) {
      if (t >= shard.life) continue;
      const u = t / shard.life;
      const d = 3 + shard.speed * t;
      const sputter = 0.7 + 0.3 * Math.sin(shard.rate * TAU * t + shard.phase);
      const glow = sputter * Math.min(1, (1 - u) / 0.3);
      const x = shard.dir[0] * d, y = shard.dir[1] * d, z = shard.dir[2] * d;
      const trail = heatColour(0.5 - 0.15 * u, glow);
      list.streak(x, y, z, shard.dir, Math.min(d, shard.speed * 0.35), shard.width, trail[0], trail[1], trail[2]);
      const head = heatColour(0.72 - 0.25 * u, glow);
      list.textured(KIND_BLUR, x, y, z, 5, head[0], head[1], head[2]);
    }

    for (const s of sparks) {
      if (t >= s.life) continue;
      const u = t / s.life;
      const travelled = dragDistance(s.speed, s.drag, t);
      const d = 3 + travelled;
      const c = heatColour(0.95 - 0.5 * u, Math.pow(1 - u, 0.7));
      list.streak(s.dir[0] * d, s.dir[1] * d, s.dir[2] * d, s.dir,
        Math.max(1.1, Math.min(travelled + 1.1, s.speed * Math.exp(-s.drag * t) * 0.1)), 1.1, c[0], c[1], c[2]);
    }

    // Flakes of hull plating tumble away and glint: lit by the fire at first,
    // by the sun once it is out.
    for (const flake of flakes) {
      if (t >= flake.life) continue;
      const d = 4 + flake.speed * t;
      const wave = Math.sin(flake.rate * t + flake.phase);
      const level = clamp01((t - 0.1) / 0.2) * Math.min(1, (flake.life - t) / 0.4);
      const cool = clamp01(t / 0.9);
      list.glint(flake.dir[0] * d, flake.dir[1] * d, flake.dir[2] * d, flake.size, flake.spin * t,
        Math.pow(wave * wave, 4),
        level, mix(0.8, 0.95, cool) * level, mix(0.5, 0.95, cool) * level);
    }
  };
}

/**
 * 4. Decompression. A life pod carries air, not fuel: the hull splits and the
 * air leaves as two opposed jets along a seeded axis, freezing into ice dust
 * that glitters and larger crystals that glint as they tumble. Cold palette,
 * a small warm spot where the hull broke.
 */
function createDecompression(rng) {
  const axis = normalise([range(rng, 0.6, 1), range(rng, -0.6, 0.6), range(rng, -0.45, 0.45)]);
  const reverse = [-axis[0], -axis[1], -axis[2]];
  // Two unit vectors square to the axis, to spread each jet into a cone.
  const side = normalise([-axis[1], axis[0], 0]);
  const up = [
    axis[1] * side[2] - axis[2] * side[1],
    axis[2] * side[0] - axis[0] * side[2],
    axis[0] * side[1] - axis[1] * side[0],
  ];
  const CONE = 0.36; // tangent of the jet's half angle, 20 degrees
  const DRAG = 3.3;

  // The first rush of each jet, drawn as streaks.
  const rush = [];
  for (let i = 0; i < 26; i++) {
    const sign = i % 2 === 0 ? 1 : -1;
    const off = CONE * Math.sqrt(rng());
    const around = rng() * TAU;
    const sx = off * Math.cos(around), sy = off * Math.sin(around);
    rush.push({
      dir: normalise([
        sign * axis[0] + sx * side[0] + sy * up[0],
        sign * axis[1] + sx * side[1] + sy * up[1],
        sign * axis[2] + sx * side[2] + sy * up[2],
      ]),
      speed: range(rng, 40, 155),
      life: range(rng, 0.35, 0.7),
      width: range(rng, 0.8, 1.3),
    });
  }

  const mist = [];
  for (let i = 0; i < 8; i++) {
    mist.push({ sign: i % 2 === 0 ? 1 : -1, speed: 25 + 24 * Math.floor(i / 2), life: range(rng, 0.6, 1.0) });
  }

  // The ice dust: two layers per jet, one reaching further than the other.
  const ice = [];
  for (let i = 0; i < 4; i++) {
    ice.push({ dir: i % 2 === 0 ? axis : reverse, scale: i < 2 ? 1 : 0.72, seed: rng() });
  }

  // Larger crystals, five per jet, that glint as they tumble.
  const crystals = [];
  for (let i = 0; i < 10; i++) {
    const sign = i % 2 === 0 ? 1 : -1;
    const off = CONE * Math.sqrt(rng());
    const around = rng() * TAU;
    const sx = off * Math.cos(around), sy = off * Math.sin(around);
    crystals.push({
      dir: normalise([
        sign * axis[0] + sx * side[0] + sy * up[0],
        sign * axis[1] + sx * side[1] + sy * up[1],
        sign * axis[2] + sx * side[2] + sy * up[2],
      ]),
      speed: range(rng, 35, 135),
      life: range(rng, 1.3, 2.1),
      size: range(rng, 4, 6),
      spin: range(rng, -2, 2),
      rate: range(rng, 5, 10),
      phase: rng() * TAU,
    });
  }

  const sparks = [];
  for (let i = 0; i < 6; i++) {
    sparks.push({ dir: randomUnitVector(rng), speed: range(rng, 40, 90), life: range(rng, 0.25, 0.5) });
  }

  return function emit(list, t) {
    // A small, cold-white flash.
    if (t < 0.15) {
      const u = t / 0.15;
      const level = (1 - u) * (1 - u);
      list.textured(KIND_FLASH, 0, 0, 0, 60 + 60 * easeOut(u), 0.85 * level, 0.92 * level, level);
    }
    if (t < 0.2) {
      const level = fadeOut(t, 0.2, 1.5);
      list.textured(KIND_BLUR, 0, 0, 0, 22 + 12 * easeOut(t / 0.2), level, level, level);
    }
    // The warm spot where the hull broke.
    if (t < 0.7) {
      const c = heatColour(0.5, 0.6 * fadeOut(t, 0.7, 2));
      list.textured(KIND_BLUR, 0, 0, 0, 18, c[0], c[1], c[2]);
    }

    // Mist: the soft body of each jet.
    for (const puff of mist) {
      if (t >= puff.life) continue;
      const u = t / puff.life;
      const d = puff.sign * (2 + dragDistance(puff.speed, DRAG, t));
      const level = 0.42 * Math.pow(1 - u, 1.2);
      list.textured(KIND_BLUR, axis[0] * d, axis[1] * d, axis[2] * d, 14 + 30 * easeOut(u),
        0.5 * level, 0.64 * level, 0.85 * level);
    }

    for (const p of rush) {
      if (t >= p.life) continue;
      const u = t / p.life;
      const travelled = dragDistance(p.speed, DRAG, t);
      const d = 2 + travelled;
      const speedNow = p.speed * Math.exp(-DRAG * t);
      const level = Math.min(1, (1 - u) / 0.4);
      list.streak(p.dir[0] * d, p.dir[1] * d, p.dir[2] * d, p.dir,
        Math.max(p.width, Math.min(travelled + p.width, speedNow * 0.09)), p.width,
        0.85 * level, 0.93 * level, level);
    }

    // Ice: each cone reaches from the slowest crystals to the fastest and
    // widens with them; it twinkles for two seconds.
    if (t < 2.1) {
      const front = 3 + dragDistance(150, DRAG, t);
      const back = dragDistance(22, DRAG, t);
      const level = clamp01(t / 0.12) * Math.min(1, (2.1 - t) / 0.8);
      for (const cone of ice) {
        const reach = front * cone.scale;
        list.glitter(cone.dir[0] * reach, cone.dir[1] * reach, cone.dir[2] * reach, cone.dir,
          reach - back, 2 * CONE * reach * 1.15, t, cone.seed,
          0.8 * level, 0.9 * level, level);
      }
    }

    for (const crystal of crystals) {
      if (t >= crystal.life) continue;
      const d = 2 + dragDistance(crystal.speed, DRAG, t);
      const wave = Math.sin(crystal.rate * t + crystal.phase);
      const level = clamp01((t - 0.08) / 0.15) * Math.min(1, (crystal.life - t) / 0.4);
      list.glint(crystal.dir[0] * d, crystal.dir[1] * d, crystal.dir[2] * d, crystal.size, crystal.spin * t,
        Math.pow(wave * wave, 3),
        0.8 * level, 0.9 * level, level);
    }

    // A few hot sparks from the torn hull.
    for (const s of sparks) {
      if (t >= s.life) continue;
      const u = t / s.life;
      const travelled = dragDistance(s.speed, 4, t);
      const d = 2 + travelled;
      const c = heatColour(0.75 - 0.3 * u, 1 - u);
      list.streak(s.dir[0] * d, s.dir[1] * d, s.dir[2] * d, s.dir,
        Math.max(0.8, Math.min(travelled + 0.8, s.speed * Math.exp(-4 * t) * 0.08)), 0.8, c[0], c[1], c[2]);
    }
  };
}

/**
 * 5. Collapse. Anticipation first: for 85 ms the pod's glow and a ring shrink
 * into a point, then a shock bubble and a star of rays burst out. Cold white
 * cooling to blue; almost everything is drawn by the shader.
 */
function createCollapse(rng) {
  const PINCH = 0.085; // seconds of implosion before the release
  const raySeed = rng();
  const motes = [];
  for (let i = 0; i < 12; i++) {
    motes.push({
      dir: randomUnitVector(rng),
      speed: range(rng, 9, 26),
      life: range(rng, 1.0, 1.6),
      size: range(rng, 5, 7.5),
      spin: range(rng, -2, 2),
      twinkle: range(rng, 7, 14),
      phase: rng() * TAU,
    });
  }

  return function emit(list, t) {
    if (t < PINCH) {
      const u = t / PINCH;
      // The pod turns to light and shrinks...
      const glow = 0.7 + 0.3 * u;
      list.textured(KIND_BLUR, 0, 0, 0, CAPSULE_RADIUS * mix(4.8, 1.6, u * u), glow, glow, glow);
      // ...while a ring falls in on it, brightening as it goes.
      const level = 0.2 + 0.7 * u;
      list.ring(0, 0, 0, CAPSULE_RADIUS * mix(3.4, 0.5, u * u), 0.07, 0, 0.75 * level, 0.9 * level, level);
      return;
    }

    const s = t - PINCH; // seconds since the release

    // The pinch: a hard white point with a star of rays.
    if (s < 0.14) {
      const u = s / 0.14;
      const level = (1 - u) * (1 - u);
      list.textured(KIND_FLASH, 0, 0, 0, 70 + 70 * easeOut(u), level, level, level);
    }
    if (s < 0.2) {
      const level = fadeOut(s, 0.2, 1.5);
      list.textured(KIND_BLUR, 0, 0, 0, 22 + 18 * easeOut(s / 0.2), level, level, level);
    }
    if (s < 0.4) {
      const u = s / 0.4;
      const level = Math.pow(1 - u, 1.2);
      list.rays(0, 0, 0, CAPSULE_RADIUS * 15, 0.3 * u, mix(0.95, 0.3, easeOut(u)), raySeed,
        mix(1, 0.55, u) * level, mix(1, 0.75, u) * level, level);
    }

    // The shock bubble, and a fainter echo behind it.
    if (s < 0.5) {
      const u = s / 0.5;
      const level = Math.pow(1 - u, 1.5);
      list.ring(0, 0, 0, CAPSULE_RADIUS * (0.5 + 6.5 * easeOut(u)), 0.055 - 0.025 * u, 0.16,
        mix(0.9, 0.35, u) * level, mix(0.97, 0.6, u) * level, level);
    }
    if (s > 0.06 && s < 0.7) {
      const u = (s - 0.06) / 0.64;
      const level = 0.4 * Math.pow(1 - u, 1.5);
      list.ring(0, 0, 0, CAPSULE_RADIUS * (0.4 + 3.8 * easeOut(u)), 0.07, 0,
        0.4 * level, 0.62 * level, level);
    }

    // The afterglow, cooling from white-blue to deep blue.
    if (s < 1.0) {
      const u = s / 1.0;
      const level = 0.5 * Math.pow(1 - u, 2);
      list.textured(KIND_BLUR, 0, 0, 0, CAPSULE_RADIUS * (5 + 5 * easeOut(u)),
        mix(0.6, 0.2, u) * level, mix(0.78, 0.4, u) * level, level);
    }

    // Motes of cold light drift out, glinting, and wink off.
    for (const mote of motes) {
      if (s >= mote.life) continue;
      const d = 4 + mote.speed * s;
      const wave = Math.sin(mote.twinkle * s + mote.phase);
      const level = clamp01(s / 0.15) * Math.min(1, (mote.life - s) / 0.4);
      list.glint(mote.dir[0] * d, mote.dir[1] * d, mote.dir[2] * d, mote.size, mote.spin * s,
        0.25 + 0.75 * Math.pow(wave * wave, 3),
        0.7 * level, 0.85 * level, level);
    }
  };
}

/** `duration`: seconds after the capsule is destroyed by which the design draws nothing. */
const DESIGNS = {
  oolite: { seed: 3201, duration: 1.5, create: createOolite },
  pop: { seed: 3202, duration: 2.2, create: createPop },
  sparks: { seed: 3203, duration: 1.4, create: createSparkBurst },
  fireball: { seed: 3204, duration: 2.3, create: createFireball },
  decompression: { seed: 3205, duration: 2.1, create: createDecompression },
  collapse: { seed: 3206, duration: 1.7, create: createCollapse },
};

// ---------------------------------------------------------------------------
// Drawing: one instanced quad mesh and one material for every sprite
// ---------------------------------------------------------------------------

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 iCentre; // the sprite's centre, world space
  attribute vec3 iRight;  // half the quad's first edge, world space
  attribute vec3 iUp;     // half the quad's second edge, world space
  attribute vec3 iColour;
  attribute vec4 iShape;  // kind and three parameters

  varying vec2 vPoint;    // -1..1 across the quad
  varying vec3 vColour;
  varying vec4 vShape;

  void main() {
    vPoint = position.xy * 2.0;
    vColour = iColour;
    vShape = iShape;
    vec3 world = iCentre + iRight * vPoint.x + iUp * vPoint.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uBlur;
  uniform sampler2D uFlash;
  uniform sampler2D uFragments;
  uniform sampler2D uCloud;

  varying vec2 vPoint;
  varying vec3 vColour;
  varying vec4 vShape;

  // A spark: a round head at x = +1 and a tail that thins and dims behind it,
  // to x = -1. "stretch" is its length over its width on screen; at 1 it is a
  // round point. The middle is hot, the edge soft.
  float streak(vec2 p, float stretch) {
    vec2 q = vec2(p.x * stretch, p.y); // in half widths; the head's centre is at x = stretch - 1
    float behind = stretch - 1.0 - q.x; // distance behind the head's centre; below 0 inside the head
    float tail = 1.0 - clamp(behind / max(2.0 * stretch - 1.0, 0.001), 0.0, 1.0); // 1 at the head, 0 at the tail's end
    float d = behind > 0.0 ? abs(q.y) / mix(0.3, 1.0, tail) : length(vec2(behind, q.y));
    float line = max(0.0, 1.0 - d);
    float point = max(0.0, 1.0 - length(p));
    return mix(point * point, line * line * tail * tail, clamp(stretch - 1.0, 0.0, 1.0));
  }

  // A soft ring at ${RING_RADIUS} of the quad's half edge; "width" is a fraction of
  // that radius. "fill" adds the faint inside of a bubble, brighter at the rim.
  float ring(vec2 p, float width, float fill) {
    float r = length(p) / ${RING_RADIUS};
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

  // The colours of something cooling: HEAT_STOPS in the script above.
  vec3 heatRamp(float h) {
    vec3 c = mix(vec3(0.0), vec3(0.62, 0.14, 0.03), clamp(h * 5.0, 0.0, 1.0));
    c = mix(c, vec3(1.0, 0.42, 0.08), clamp(h * 5.0 - 1.0, 0.0, 1.0));
    c = mix(c, vec3(1.0, 0.72, 0.26), clamp(h * 5.0 - 2.0, 0.0, 1.0));
    c = mix(c, vec3(1.0, 0.93, 0.62), clamp(h * 5.0 - 3.0, 0.0, 1.0));
    return mix(c, vec3(1.0), clamp(h * 5.0 - 4.0, 0.0, 1.0));
  }

  // Value noise on an integer hash: two octaves are enough to tear a puff apart.
  float hash(vec2 cell) {
    uvec2 q = uvec2(ivec2(cell)) * uvec2(1597334673u, 3812015801u);
    uint n = (q.x ^ q.y) * 1597334673u;
    return float(n) * (1.0 / 4294967295.0);
  }

  float valueNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(cell), hash(cell + vec2(1.0, 0.0)), u.x),
      mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), u.x),
      u.y);
  }

  // Fire: Oolite's cloud texture gives the shape and the veins; noise decides
  // which parts have already burnt away; brightness times heat picks the colour.
  vec3 fire(vec2 p, float cloud, float erosion, float heatLevel, float seed) {
    vec2 q = p * 4.0 + seed * 61.0;
    float noise = 0.6 * valueNoise(q) + 0.4 * valueNoise(q * 2.13 + 7.7);
    float left = smoothstep(erosion, erosion + 0.3, noise);
    float temperature = heatLevel * (0.3 + 1.6 * cloud) * (0.55 + 0.45 * noise);
    return heatRamp(temperature) * left * smoothstep(0.0, 0.22, cloud);
  }

  // Ice glitter: a cone, narrow at x = -1 and wide at x = +1, of tiny points
  // that flash as they turn. One crystal in about half of the cells of a grid;
  // "stretch" keeps the cells square on a quad that is longer than wide, and
  // "pixel" (the size of a pixel in the quad's own units) keeps a crystal from
  // shrinking below about a pixel.
  float glitter(vec2 p, float stretch, float time, float seed, float pixel) {
    const float CELLS = 10.0; // across half the quad's width
    float along = p.x * 0.5 + 0.5;
    float side = abs(p.y) / mix(0.3, 1.0, along);
    float cone = (1.0 - smoothstep(0.5, 1.0, side)) * smoothstep(0.0, 0.15, along) * (1.0 - smoothstep(0.75, 1.0, along));
    vec2 q = vec2(p.x * stretch, p.y) * CELLS + seed * 37.0;
    vec2 cell = floor(q);
    float a = hash(cell);
    float b = hash(cell + 19.0);
    float radius = clamp(1.3 * pixel * CELLS, 0.24, 0.45);
    // A crystal sits anywhere in its cell that keeps it whole.
    vec2 offset = fract(q) - 0.5 - (vec2(a, b) - 0.5) * 2.0 * (0.5 - radius);
    float point = max(0.0, 1.0 - length(offset) / radius);
    float wave = sin(time * (5.0 + 13.0 * a) + b * 6.2832);
    float flash = 0.12 + 0.88 * wave * wave * wave * wave;
    return point * point * step(0.45, b) * flash * cone;
  }

  // A tumbling flake of hull or ice: a small point, and a four-armed glint
  // that "flash" (0 to 1) lights up when a face catches the light.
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
    float pixel = fwidth(vPoint.y);
    int kind = int(vShape.x + 0.5);
    vec3 colour;
    if (kind == ${KIND_BLUR}) {
      colour = vColour * textureGrad(uBlur, uv, dx, dy).r;
    } else if (kind == ${KIND_FLASH}) {
      colour = vColour * textureGrad(uFlash, uv, dx, dy).r;
    } else if (kind == ${KIND_FRAGMENTS}) {
      colour = vColour * textureGrad(uFragments, uv, dx, dy).r;
    } else if (kind == ${KIND_FIRE}) {
      colour = vColour * fire(vPoint, textureGrad(uCloud, uv, dx, dy).r, vShape.y, vShape.z, vShape.w);
    } else if (kind == ${KIND_STREAK}) {
      colour = vColour * streak(vPoint, vShape.y);
    } else if (kind == ${KIND_RING}) {
      colour = vColour * ring(vPoint, vShape.y, vShape.z);
    } else if (kind == ${KIND_RAYS}) {
      colour = vColour * rays(vPoint, vShape.y, vShape.z);
    } else if (kind == ${KIND_GLITTER}) {
      colour = vColour * glitter(vPoint, vShape.y, vShape.z, vShape.w, pixel);
    } else {
      colour = vColour * glint(vPoint, vShape.y);
    }
    gl_FragColor = vec4(colour, 1.0);
  }
`;

const TEXTURE_FILES = {
  uBlur: "oolite-particle-blur.png",
  uFlash: "oolite-particle-flash.png",
  uFragments: "oolite-particle-fragments.png",
  uCloud: "oolite-particle-cloud2.png",
};

/** Loads Oolite's particle textures as plain coverage masks: stored values, no colour-space decode. */
async function loadTextures() {
  const loader = new THREE.TextureLoader();
  const uniforms = {};
  await Promise.all(Object.entries(TEXTURE_FILES).map(async ([name, file]) => {
    const texture = await loader.loadAsync(file);
    texture.colorSpace = THREE.NoColorSpace;
    uniforms[name] = { value: texture };
  }));
  return uniforms;
}

/** The mesh that draws a SpriteList: one quad per sprite, additive. */
function createSpriteMesh(uniforms) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.getAttribute("position"));

  const instanced = (name, itemSize) => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPRITES * itemSize), itemSize);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const attributes = {
    centre: instanced("iCentre", 3),
    right: instanced("iRight", 3),
    up: instanced("iUp", 3),
    colour: instanced("iColour", 3),
    shape: instanced("iShape", 4),
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, geometry, attributes };
}

/**
 * Copies a SpriteList into the instance attributes. The camera's own right and
 * up axes orient every quad (Oolite's shared billboard); a streak is turned to
 * lie along its flight path as the camera sees it, and foreshortened with it.
 * `pixelSlope` is the size of one pixel, in metres, one metre from the camera.
 */
function uploadSprites(list, sprites, camera, pixelSlope) {
  const e = camera.matrixWorld.elements;
  const rx = e[0], ry = e[1], rz = e[2]; // camera right
  const ux = e[4], uy = e[5], uz = e[6]; // camera up
  const bx = e[8], by = e[9], bz = e[10]; // from the scene toward the camera
  const cx = e[12], cy = e[13], cz = e[14]; // where the camera is
  const { centre, right, up, colour, shape } = sprites.attributes;
  const data = list.data;

  for (let i = 0; i < list.count; i++) {
    const at = i * SPRITE_FLOATS;
    const ax = data[at + S_AXIS], ay = data[at + S_AXIS + 1], az = data[at + S_AXIS + 2];
    const x = data[at + S_CENTRE], y = data[at + S_CENTRE + 1], z = data[at + S_CENTRE + 2];
    // Keep the sprite at least MIN_SPRITE_PIXELS wide where it is drawn.
    const depth = (cx - x) * bx + (cy - y) * by + (cz - z) * bz - data[at + S_LIFT];
    const narrowest = Math.max(0, depth) * pixelSlope * (MIN_SPRITE_PIXELS / 2);
    const halfWidth = Math.max(data[at + S_WIDTH] / 2, narrowest);
    let halfLength = Math.max(data[at + S_LENGTH] / 2, narrowest);
    let p0 = data[at + S_PARAMS];
    let cos, sin;
    if (ax === 0 && ay === 0 && az === 0) {
      cos = Math.cos(data[at + S_ROLL]);
      sin = Math.sin(data[at + S_ROLL]);
    } else {
      // The flight direction as the camera sees it.
      const alongRight = ax * rx + ay * ry + az * rz;
      const alongUp = ax * ux + ay * uy + az * uz;
      const seen = Math.hypot(alongRight, alongUp);
      cos = seen > 1e-4 ? alongRight / seen : 1;
      sin = seen > 1e-4 ? alongUp / seen : 0;
      halfLength = Math.max(halfWidth, halfLength * seen);
      p0 = halfLength / halfWidth; // the "stretch" the streak and glitter shapes read
    }
    const lift = data[at + S_LIFT];
    centre.setXYZ(i, x + bx * lift, y + by * lift, z + bz * lift);
    right.setXYZ(i, (rx * cos + ux * sin) * halfLength, (ry * cos + uy * sin) * halfLength, (rz * cos + uz * sin) * halfLength);
    up.setXYZ(i, (ux * cos - rx * sin) * halfWidth, (uy * cos - ry * sin) * halfWidth, (uz * cos - rz * sin) * halfWidth);
    colour.setXYZ(i, data[at + S_COLOUR], data[at + S_COLOUR + 1], data[at + S_COLOUR + 2]);
    shape.setXYZW(i, data[at + S_KIND], p0, data[at + S_PARAMS + 1], data[at + S_PARAMS + 2]);
  }

  for (const attribute of Object.values(sprites.attributes)) attribute.needsUpdate = true;
  sprites.geometry.instanceCount = list.count;
  sprites.mesh.visible = list.count > 0;
}

/** The capsule: a grey box, each face its own grey as a stand-in for lighting. */
function createCapsule() {
  const greys = [0.36, 0.2, 0.46, 0.13, 0.29, 0.17];
  const materials = greys.map((grey) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(grey, grey, grey) }));
  return new THREE.Mesh(new THREE.BoxGeometry(...CAPSULE_BOX), materials);
}

/** A few stars, fixed to the camera so the sky is the same at every distance. */
function createStars(rng) {
  const count = 110;
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = range(rng, -1, 1) * 4500;
    positions[i * 3 + 1] = range(rng, -1, 1) * 2600;
    positions[i * 3 + 2] = -8000;
    const level = 0.12 + 0.6 * Math.pow(rng(), 3);
    const warmth = range(rng, -0.12, 0.12);
    colours[i * 3] = level * (1 + warmth);
    colours[i * 3 + 1] = level;
    colours[i * 3 + 2] = level * (1 - warmth);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  const material = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true });
  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  return stars;
}

// Bloom for the one demo panel: Unreal bloom over the same picture.
```
