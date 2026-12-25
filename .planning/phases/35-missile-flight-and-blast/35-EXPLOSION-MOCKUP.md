# Phase 35: missile explosion mockup (reference source)

**What the owner chose (35-CONTEXT.md D-06, 2026-12-24):** "Fireball" (shown as "Огненный шар"), both looks: `createFireballDetonation` and `createFireballBreakup`, seed 3501. It was picked from eight candidates on two comparison pages, built separately by Opus 5.6 and Fable 5.2 from one brief; this one is from the Opus page.

**Source:** claude.ai artifact `60bce577-65bd-47fd-b94d-a21880f0638f` (Opus) and `75d485ca-2915-44f6-b423-22020931807a` (Fable: Lance, Sphere, Cluster, Vector), both private to the owner. The drawing code of the chosen design is below, verbatim, so the plans do not depend on the pages. Cut: the three other designs, the page, its scene and its controls. `createOoliteDetonation` and `createOoliteBuiltins` are the reference for Oolite's own look.

| Look | When | Peak sprites | Length | Screens painted at 150 m |
|---|---|---|---|---|
| Detonation | the warhead goes off | 39 (at most 40 by construction) | 2.3 s | 3.2 (Oolite's: 12.2) |
| Break-up | any end without a blast | 16 | 1.6 s | 0.3 (Oolite's: 1.9) |

The numbers were measured by the page for one burst; "screens painted" is a rough estimate from quad areas.

**The look.** Detonation: a hard white flash (0.16 s) and core (0.22 s), nine torn puffs of fire that cool from white to red and lean the way the missile flew, six burning shards with trails, fourteen short sparks, eight glinting flakes. Break-up: a small dull puff, three small fires, six smouldering scraps and six flakes that go on forward.

**How to read it.** A design is built once from its seed and the flight direction, `create(rng, forward)`, and is then a pure function of the time since the event: `emit(list, t)`. Nothing is integrated. Every sprite is one camera-facing additive quad of one instanced `ShaderMaterial`. Sizes are metres.

**Porting notes for the planner.**
- The burst's centre stays where the missile ended (D-06a). The explosion layer drifts every explosion with the dead ship's velocity, so the missile must opt out.
- Both looks need the flight direction. The renderer must also know which look to draw.
- Beside what `src/render/bodies/collapse.ts` already draws, the design uses the fire and streak shapes and the cloud texture (`oolite-particle-cloud2.png`, already vendored). `KIND_FIRE` samples only the middle half of that texture, which saves overdraw. Only blur, flash, fire, streak and glint are used by the design; the other shapes need no port.
- Colours are display values without the game's tone map: they need gains, as the collapse has.
- The page keeps every sprite at least `MIN_SPRITE_PIXELS` wide; the game's collapse layer has no such floor. The Opus agent reported that the two looks stay distinct at 3,000 m without it. Check it in the game.
- Checked only in a software renderer. Frame time, a salvo of four included, is measured on the remote.

```js
// Based on the drawing code of the escape capsule's comparison (Phase 32):
// the same sprite list, seeded randomness and instanced quad mesh. A design is
// built once from its seed and is then a pure function of the time since the
// event: emit(list, t). Nothing is integrated frame by frame.
//
// Everything is in metres and seconds. The burst is at the origin (or at
// SpriteList.setOrigin) and does not move; `forward` is the unit direction the
// missile was flying in.

const MISSILE_RADIUS = 10.5; // the missile's collision radius
const BLAST_RADIUS = 32.5; // full damage out to here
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

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Three unit vectors square to each other; the first is `forward`. */
function basisAlong(forward) {
  const f = normalise(forward);
  const s = normalise(cross(Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], f));
  return [f, s, cross(f, s)];
}

/** The direction `angle` radians off the basis' first vector, `around` radians about it. */
function coneDirection(basis, angle, around) {
  const [f, s, u] = basis;
  const c = Math.cos(angle);
  const a = Math.sin(angle) * Math.cos(around);
  const b = Math.sin(angle) * Math.sin(around);
  return [c * f[0] + a * s[0] + b * u[0], c * f[1] + a * s[1] + b * u[1], c * f[2] + a * s[2] + b * u[2]];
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

/** The colour of something cooling, as display values: 1 white, then yellow, orange, deep red, 0 black. */
const HEAT_STOPS = [
  [0.0, 0.0, 0.0],
  [0.62, 0.14, 0.03],
  [1.0, 0.42, 0.08],
  [1.0, 0.72, 0.26],
  [1.0, 0.93, 0.62],
  [1.0, 1.0, 1.0],
];

/** The Shock disc's plasma: white, cream, coral, crimson, deep violet, black. */
const PLASMA_STOPS = [
  [0.0, 0.0, 0.0],
  [0.26, 0.03, 0.36],
  [0.84, 0.08, 0.42],
  [1.0, 0.36, 0.34],
  [1.0, 0.82, 0.66],
  [1.0, 1.0, 1.0],
];

const ramped = [0, 0, 0]; // one shared result, so a frame allocates nothing
function rampColour(stops, h, level) {
  const position = clamp01(h) * (stops.length - 1);
  const index = Math.min(Math.floor(position), stops.length - 2);
  const u = position - index;
  for (let channel = 0; channel < 3; channel++) {
    ramped[channel] = level * mix(stops[index][channel], stops[index + 1][channel], u);
  }
  return ramped;
}
const heatColour = (h, level = 1) => rampColour(HEAT_STOPS, h, level);
const plasmaColour = (h, level = 1) => rampColour(PLASMA_STOPS, h, level);

// ---------------------------------------------------------------------------
// The sprite list: what a design hands to the renderer each frame
// ---------------------------------------------------------------------------

// 0 to 8 keep the numbers of the capsule's mockup (2 and 7 are not used here).
const KIND_BLUR = 0; // oolite-particle-blur.png, the soft blob
const KIND_FLASH = 1; // oolite-particle-flash.png, a core with a halo and rays
const KIND_FIRE = 3; // oolite-particle-cloud2.png without its empty margin, burnt away by noise
const KIND_STREAK = 4; // a spark stretched along its flight path
const KIND_RING = 5; // a thin soft ring
const KIND_RAYS = 6; // an uneven star of rays
const KIND_GLINT = 8; // a tumbling flake: a point with a four-armed glint
const KIND_CLOUD = 9; // oolite-particle-cloud2.png as Oolite draws it
const KIND_DISC = 10; // a flat torn disc lying square to its axis
const KIND_OUTLINE = 11; // the outline of a regular polygon
const KIND_BLOCK = 12; // a solid rectangle: a line segment or a square dot

const MAX_SPRITES = 192; // a salvo of four at 48 each
const SPRITE_FLOATS = 17;
// Offsets of one sprite's values in SpriteList.data.
const S_KIND = 0;
const S_CENTRE = 1; // x, y, z in metres
const S_AXIS = 4; // the unit direction a streak or line lies along, or a disc's normal; zero for a plain billboard
const S_LENGTH = 7; // metres along the axis (or the billboard's first edge)
const S_WIDTH = 8; // metres across
const S_ROLL = 9; // radians about the view axis, plain billboards only
const S_COLOUR = 10; // r, g, b display values, already multiplied by the sprite's alpha
const S_PARAMS = 13; // three numbers a shader shape reads
const S_LIFT = 16; // metres to move the sprite toward the camera

/** Colours below this are not worth a sprite. */
const DARK = 1 / 512;

/** No sprite is drawn narrower than this many pixels, so a spark stays a spark at long range. */
const MIN_SPRITE_PIXELS = 2.4;

/** Where the ring sits inside its quad, as a fraction of the half edge (the shader uses the same number). */
const RING_RADIUS = 0.75;

/** A disc seen edge-on keeps this share of its height, so it never vanishes. */
const DISC_MIN_TILT = 0.12;

class SpriteList {
  constructor() {
    this.data = new Float32Array(MAX_SPRITES * SPRITE_FLOATS);
    this.count = 0;
    this.ox = 0;
    this.oy = 0;
    this.oz = 0;
  }

  clear() {
    this.count = 0;
  }

  /** Where the burst that is emitted next sits. */
  setOrigin(x, y, z) {
    this.ox = x;
    this.oy = y;
    this.oz = z;
  }

  add(kind, x, y, z, ax, ay, az, length, width, roll, r, g, b, p0, p1, p2, lift) {
    if (Math.max(r, g, b) < DARK || this.count === MAX_SPRITES) return;
    const data = this.data;
    const at = this.count * SPRITE_FLOATS;
    data[at + S_KIND] = kind;
    data[at + S_CENTRE] = this.ox + x;
    data[at + S_CENTRE + 1] = this.oy + y;
    data[at + S_CENTRE + 2] = this.oz + z;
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
    this.add(KIND_STREAK, x - dir[0] * half, y - dir[1] * half, z - dir[2] * half,
      dir[0], dir[1], dir[2], length, width, 0, r, g, b, 0, 0, 0, 0);
  }

  /** A soft ring of the given radius. `width` is a fraction of the radius, `fill` the bubble inside. */
  ring(x, y, z, radius, width, fill, r, g, b) {
    const size = (2 * radius) / RING_RADIUS;
    this.add(KIND_RING, x, y, z, 0, 0, 0, size, size, 0, r, g, b, width, fill, 0, 0);
  }

  /** A puff of fire about `size` across. `erosion` runs from below 0 (whole) to 1 (burnt away), `heatLevel` from above 1 to 0. */
  fire(x, y, z, size, roll, erosion, heatLevel, seed, level) {
    this.add(KIND_FIRE, x, y, z, 0, 0, 0, size, size, roll, level, level, level, erosion, heatLevel, seed, 0);
  }

  /** A tumbling flake. `flash` runs from 0 (dull) to 1 (a face catches the light and the glint shows). */
  glint(x, y, z, size, roll, flash, r, g, b) {
    this.add(KIND_GLINT, x, y, z, 0, 0, 0, size, size, roll, r, g, b, flash, 0, 0, 0);
  }

  /** A star of rays. `reach` is how far the rays extend, as a fraction of the quad's half edge. */
  rays(x, y, z, size, roll, reach, seed, r, g, b) {
    this.add(KIND_RAYS, x, y, z, 0, 0, 0, size, size, roll, r, g, b, reach, seed, 0, 0);
  }

  /**
   * A flat torn disc square to `normal`. `hollow` (0 to 1) is how far the
   * inside has emptied, `erosion` runs from below 0 (whole) to 1 (gone).
   */
  disc(x, y, z, normal, radius, hollow, erosion, seed, r, g, b) {
    this.add(KIND_DISC, x, y, z, normal[0], normal[1], normal[2], 2 * radius, 2 * radius, 0,
      r, g, b, hollow, erosion, seed, 0);
  }

  /** The outline of a regular polygon, `line` metres thick. `squash` (0 to 1) turns it about an axis; `filled` paints it solid. */
  outline(x, y, z, radius, sides, line, roll, squash, filled, r, g, b) {
    this.add(KIND_OUTLINE, x, y, z, 0, 0, 0, 2 * radius, 2 * radius * Math.max(0.25, squash), roll,
      r, g, b, sides, line / radius, filled ? 1 : 0, 0);
  }

  /** A straight line segment, centred on (x, y, z), of even brightness. */
  line(x, y, z, dir, length, width, r, g, b) {
    this.add(KIND_BLOCK, x, y, z, dir[0], dir[1], dir[2], length, width, 0, r, g, b, 0, 0, 0, 0);
  }

  /** A square dot. */
  block(x, y, z, size, r, g, b) {
    this.add(KIND_BLOCK, x, y, z, 0, 0, 0, size, size, 0, r, g, b, 0, 0, 0, 0);
  }
}

// ---------------------------------------------------------------------------
// 0. Oolite as it is (the reference)
// ---------------------------------------------------------------------------

/** The three builtin bursts of a missile's explosion_type, sized from its collision radius. */
function createOoliteBuiltins(rng) {
  const radius = MISSILE_RADIUS;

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

  // Slow clouds: 3 of them, 6 to 25 m/s, pale yellow.
  const slowSpeed = 1 + radius * 0.5;
  const slowCount = Math.min(Math.floor(0.2 * radius) | 3, 16);
  const slow = particles(slowCount, slowSpeed, slowSpeed * 4, [1, 1, 0.5]);

  // Fast sparks: 12 of them, 100 to 400 m/s, one hue between orange-yellow and
  // green-yellow for the whole burst (HSV hue 0.12 to 0.20, full saturation).
  const fastCount = Math.min(Math.floor(0.4 * radius) | 12, 64);
  const hue = (0.12 + 0.08 * rng()) * 6;
  const fast = particles(fastCount, 100, 400, hue < 1 ? [1, hue, 0] : [2 - hue, 1, 0]);

  return function emit(list, t) {
    // Flash: white, 0.4 s, growing by max(150 x radius, 600) m/s, alpha up to
    // 0.5 at two thirds of its life; the quad spans twice the "diameter".
    if (t < 0.4) {
      const diameter = radius + Math.max(150 * radius, 600) * t;
      const rise = 0.4 * 0.667;
      const alpha = 0.5 * (t < rise ? t / rise : (0.4 - t) / (0.4 - rise));
      list.textured(KIND_FLASH, 0, 0, 0, 2 * diameter, alpha, alpha, alpha);
    }
    // Slow clouds: 1 s, the quads growing from 4 to 8 radii.
    if (t < 1.0) {
      const size = 2 * (1 + t) * 2 * radius;
      for (let i = 0; i < slow.length; i++) {
        const p = slow[i];
        const alpha = clamp01(1 - t / (0.5 + i / (slowCount - 1)));
        const d = p.speed * t;
        list.textured(KIND_BLUR, p.dir[0] * d, p.dir[1] * d, p.dir[2] * d, size,
          p.colour[0] * alpha, p.colour[1] * alpha, p.colour[2] * alpha);
      }
    }
    // Fast sparks: 1.5 s, the quad's half edge is 3200 / speed (8 to 32 m).
    if (t < 1.5) {
      for (let i = 0; i < fast.length; i++) {
        const p = fast[i];
        const alpha = clamp01(1 - t / (0.5 + (32 - i) / 32));
        const d = p.speed * t;
        list.textured(KIND_BLUR, p.dir[0] * d, p.dir[1] * d, p.dir[2] * d, 2 * (3200 / p.speed),
          p.colour[0] * alpha, p.colour[1] * alpha, p.colour[2] * alpha);
      }
    }
  };
}

/** A detonation: one oolite-default-ship-explosion cloud of size 97.5 m on top of the three builtins. */
function createOoliteDetonation(rng) {
  const size = BLAST_RADIUS * 3;
  const DURATION = 1.5;
  const ALPHA = 0.85;
  const COUNT = 10; // min(25, 10), Oolite's cap up to its "shaders" detail level
  const fadeRate = COUNT / 25;
  const cloud = [];
  for (let i = 0; i < COUNT; i++) {
    const c1 = rng();
    const c2 = Math.min(c1, rng());
    const c3 = Math.min(c2, rng());
    cloud.push({
      dir: randomUnitVector(rng),
      speed: size * (0.8 + 0.2 * (rng() + rng())),
      r: c1, g: c2, b: c3,
      blueGone: c3 / (0.5 * fadeRate),
      greenGone: c2 / fadeRate,
    });
  }
  const builtins = createOoliteBuiltins(rng);

  return function emit(list, t) {
    if (t < DURATION) {
      const alpha = ALPHA * (1 - t / DURATION);
      for (const p of cloud) {
        // Blue fades first, then green, then red.
        const blue = Math.max(0, p.b - 0.5 * fadeRate * t);
        const afterBlue = Math.max(0, t - p.blueGone);
        const green = Math.max(0, p.g - fadeRate * afterBlue);
        const afterGreen = Math.max(0, afterBlue - p.greenGone);
        const red = Math.max(0, p.r - 2 * fadeRate * afterGreen);
        const d = p.speed * t;
        // The half edge starts at the particle's speed and grows by 1.5 x size a second.
        const edge = 2 * (p.speed + 1.5 * size * t);
        list.textured(KIND_CLOUD, p.dir[0] * d, p.dir[1] * d, p.dir[2] * d, edge, red * alpha, green * alpha, blue * alpha);
      }
    }
    builtins(list, t);
  };
}

// ---------------------------------------------------------------------------
// 1. Fireball: a volume of burning fuel
// ---------------------------------------------------------------------------

/** The capsule mockup's Fireball, scaled to the warhead: torn puffs of fire, burning shards, sparks, glinting plating. */
function createFireballDetonation(rng, forward) {
  const basis = basisAlong(forward);
  const [f] = basis;
  const puffs = [];
  for (let i = 0; i < 9; i++) {
    puffs.push({
      dir: randomUnitVector(rng),
      reach: i === 0 ? 0 : range(rng, 18, 33),
      size: i === 0 ? 46 : range(rng, 28, 41),
      growth: range(rng, 0.55, 0.95),
      life: range(rng, 0.85, 1.5),
      roll: rng() * TAU,
      spin: range(rng, -0.6, 0.6),
      seed: rng(),
    });
  }
  const shards = [];
  for (let i = 0; i < 6; i++) {
    shards.push({
      dir: randomUnitVector(rng),
      speed: range(rng, 62, 98),
      life: range(rng, 1.1, 1.9),
      width: range(rng, 6, 8.5),
      rate: range(rng, 9, 15),
      phase: rng() * TAU,
    });
  }
  const sparks = [];
  for (let i = 0; i < 14; i++) {
    sparks.push({ dir: randomUnitVector(rng), speed: range(rng, 260, 460), life: range(rng, 0.35, 0.65) });
  }
  const flakes = [];
  for (let i = 0; i < 8; i++) {
    flakes.push({
      dir: randomUnitVector(rng),
      speed: range(rng, 18, 42),
      life: range(rng, 1.4, 2.3),
      size: range(rng, 8, 12),
      spin: range(rng, -2.5, 2.5),
      rate: range(rng, 5, 11),
      phase: rng() * TAU,
    });
  }

  return function emit(list, t) {
    if (t < 0.16) {
      const u = t / 0.16;
      const level = (1 - u) * (1 - u);
      list.textured(KIND_FLASH, 0, 0, 0, 190 + 110 * easeOut(u), level, level, 0.94 * level);
    }
    if (t < 0.22) {
      const level = fadeOut(t, 0.22, 1.5);
      list.textured(KIND_BLUR, 0, 0, 0, 64 + 36 * easeOut(t / 0.22), level, level, 0.9 * level);
    }
    // The fire's own light, filling the gaps between the tatters.
    if (t < 1.0) {
      const c = heatColour(0.42, 0.42 * fadeOut(t, 1.0, 1.4));
      list.textured(KIND_BLUR, 0, 0, 0, 92 + 26 * easeOut(t), c[0], c[1], c[2]);
    }
    for (const puff of puffs) {
      if (t >= puff.life) continue;
      const u = t / puff.life;
      const d = puff.reach * (1 - Math.exp(-t / 0.16));
      const along = 7 * easeOut(t / 0.6); // the whole fire leans the way the missile flew
      list.fire(puff.dir[0] * d + f[0] * along, puff.dir[1] * d + f[1] * along, puff.dir[2] * d + f[2] * along,
        puff.size * (0.75 + puff.growth * easeOut(u)), puff.roll + puff.spin * t,
        -0.05 + 1.0 * Math.pow(u, 1.3), 1.1 * Math.pow(1 - u, 0.9), puff.seed, 0.72);
    }
    // Shards: the trail each left over the last 0.35 s, burning at its head.
    for (const shard of shards) {
      if (t >= shard.life) continue;
      const u = t / shard.life;
      const d = 6 + shard.speed * t;
      const sputter = 0.75 + 0.25 * Math.sin(shard.rate * TAU * t + shard.phase);
      const c = heatColour(0.74 - 0.34 * u, sputter * Math.min(1, (1 - u) / 0.3));
      list.streak(shard.dir[0] * d, shard.dir[1] * d, shard.dir[2] * d, shard.dir,
        Math.min(d, shard.speed * 0.42), shard.width, c[0], c[1], c[2]);
    }
    for (const s of sparks) {
      if (t >= s.life) continue;
      const u = t / s.life;
      const travelled = dragDistance(s.speed, 4.6, t);
      const d = 6 + travelled;
      const c = heatColour(0.95 - 0.5 * u, Math.pow(1 - u, 0.7));
      list.streak(s.dir[0] * d, s.dir[1] * d, s.dir[2] * d, s.dir,
        Math.max(3.4, Math.min(travelled + 3.4, s.speed * Math.exp(-4.6 * t) * 0.12)), 3.4, c[0], c[1], c[2]);
    }
    for (const flake of flakes) {
      if (t >= flake.life) continue;
      const d = 8 + flake.speed * t;
      const wave = Math.sin(flake.rate * t + flake.phase);
      const level = clamp01((t - 0.2) / 0.3) * Math.min(1, (flake.life - t) / 0.4);
      const cool = clamp01(t / 0.9);
      list.glint(flake.dir[0] * d, flake.dir[1] * d, flake.dir[2] * d, flake.size, flake.spin * t,
        Math.pow(wave * wave, 4), level, mix(0.8, 0.92, cool) * level, mix(0.5, 0.85, cool) * level);
    }
  };
}

/** Fireball's break-up: the motor chokes: a small dull puff, and burning scraps that keep flying forward. */
function createFireballBreakup(rng, forward) {
  const basis = basisAlong(forward);
  const [f] = basis;
  const puffs = [];
  for (let i = 0; i < 3; i++) {
    puffs.push({
      size: range(rng, 17, 23), drift: 8 + 16 * i, life: range(rng, 0.6, 0.9),
      roll: rng() * TAU, seed: rng(), side: coneDirection(basis, Math.PI / 2, rng() * TAU),
    });
  }
  const scraps = [];
  for (let i = 0; i < 6; i++) {
    scraps.push({
      dir: coneDirection(basis, range(rng, 0.12, 0.62), (i + 0.6 * rng()) * (TAU / 6)),
      speed: range(rng, 34, 74), life: range(rng, 0.8, 1.4), width: range(rng, 4.5, 6.5),
      rate: range(rng, 7, 12), phase: rng() * TAU,
    });
  }
  const flakes = [];
  for (let i = 0; i < 6; i++) {
    flakes.push({
      dir: coneDirection(basis, range(rng, 0.2, 1.3), rng() * TAU),
      speed: range(rng, 12, 34), life: range(rng, 1.2, 1.8), size: range(rng, 7, 10),
      spin: range(rng, -2.5, 2.5), rate: range(rng, 5, 10), phase: rng() * TAU,
    });
  }

  return function emit(list, t) {
    if (t < 0.4) {
      const c = heatColour(0.5, 0.8 * fadeOut(t, 0.4, 1.4));
      list.textured(KIND_BLUR, 0, 0, 0, 24 + 10 * easeOut(t / 0.4), c[0], c[1], c[2]);
    }
    for (const puff of puffs) {
      if (t >= puff.life) continue;
      const u = t / puff.life;
      const d = puff.drift * easeOut(u);
      list.fire(f[0] * d + puff.side[0] * 4 * u, f[1] * d + puff.side[1] * 4 * u, f[2] * d + puff.side[2] * 4 * u,
        puff.size * (0.8 + 0.8 * u), puff.roll, -0.05 + u, 0.85 * (1 - u), puff.seed, 0.9);
    }
    for (const s of scraps) {
      if (t >= s.life) continue;
      const u = t / s.life;
      const d = 2 + s.speed * t;
      const sputter = 0.7 + 0.3 * Math.sin(s.rate * TAU * t + s.phase);
      const c = heatColour(0.6 - 0.28 * u, sputter * Math.min(1, (1 - u) / 0.4));
      list.streak(s.dir[0] * d, s.dir[1] * d, s.dir[2] * d, s.dir, Math.min(d, s.speed * 0.28), s.width, c[0], c[1], c[2]);
    }
    for (const p of flakes) {
      if (t >= p.life) continue;
      const d = 3 + p.speed * t;
      const wave = Math.sin(p.rate * t + p.phase);
      const level = 0.8 * clamp01(t / 0.12) * Math.min(1, (p.life - t) / 0.4);
      list.glint(p.dir[0] * d, p.dir[1] * d, p.dir[2] * d, p.size, p.spin * t, Math.pow(wave * wave, 4),
        level, 0.9 * level, 0.78 * level);
    }
  };
}

// [Cut here: the designs that were not chosen, Lance, Shock disc and Vector.]

/** Each design: a seed and one builder per look, called as create(createRandom(seed), forward). */
const DESIGNS = {
  oolite: { seed: 3500, detonation: createOoliteDetonation, breakup: createOoliteBuiltins },
  fireball: { seed: 3501, detonation: createFireballDetonation, breakup: createFireballBreakup },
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

  // Value noise on an integer hash.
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
    vec2 q = p * 2.4 + seed * 61.0;
    float noise = 0.6 * valueNoise(q) + 0.4 * valueNoise(q * 2.13 + 7.7);
    float left = smoothstep(erosion, erosion + 0.3, noise);
    float temperature = heatLevel * (0.3 + 1.6 * cloud) * (0.55 + 0.45 * noise);
    return heatRamp(temperature) * left * smoothstep(0.0, 0.22, cloud) * smoothstep(1.0, 0.8, length(p));
  }

  // A disc with a ragged bright rim and torn filaments running in from it.
  // Returns the brightness; the rim's hottest part is mixed toward white in main.
  float disc(vec2 p, float hollow, float erosion, float seed) {
    float r = length(p);
    vec2 dir = p / max(r, 0.001);
    float coarse = valueNoise(dir * 3.0 + seed * 53.0);
    float fine = valueNoise(dir * 26.0 + seed * 29.0 + r * 2.0);
    float torn = 0.5 * coarse + 0.5 * valueNoise(p * 6.0 + seed * 41.0);
    float front = 0.96 - 0.05 * coarse - 0.03 * fine;
    float outside = 1.0 - smoothstep(front - 0.02, front + 0.03, r);
    float rim = smoothstep(front - 0.13, front - 0.02, r);
    float body = smoothstep(hollow - 0.35, front, r) * (0.3 + 0.7 * fine * coarse);
    float left = smoothstep(erosion, erosion + 0.25, torn);
    return outside * left * min(1.0, rim * rim * (0.65 + 0.35 * fine) + 0.75 * body);
  }

  // The outline of a regular polygon whose corners touch the quad's edge.
  float outline(vec2 p, float sides, float line, float filled) {
    float wedge = 6.283185 / sides;
    float a = atan(p.y, p.x);
    float d = cos(floor(0.5 + a / wedge) * wedge - a) * length(p); // distance along the nearest side's normal
    float side = 0.98 * cos(3.141593 / sides);
    float px = max(fwidth(d), 0.0001);
    px = min(px, 0.2); // the wedges' seams jump
    float width = max(line, 1.3 * px);
    float outer = 1.0 - smoothstep(side - px, side, d);
    float inner = smoothstep(side - width - px, side - width, d);
    return outer * max(inner, filled);
  }

  // A tumbling flake of hull: a small point, and a four-armed glint that
  // "flash" (0 to 1) lights up when a face catches the light.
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
    if (kind == ${KIND_BLUR}) {
      colour = vColour * textureGrad(uBlur, uv, dx, dy).r;
    } else if (kind == ${KIND_FLASH}) {
      colour = vColour * textureGrad(uFlash, uv, dx, dy).r;
    } else if (kind == ${KIND_FIRE}) {
      // Only the middle half of the texture holds the cloud: a quarter of the pixels to paint.
      colour = vColour * fire(vPoint, textureGrad(uCloud, vPoint * 0.24 + 0.5, dx * 0.48, dy * 0.48).r, vShape.y, vShape.z, vShape.w);
    } else if (kind == ${KIND_STREAK}) {
      colour = vColour * streak(vPoint, vShape.y);
    } else if (kind == ${KIND_RING}) {
      colour = vColour * ring(vPoint, vShape.y, vShape.z);
    } else if (kind == ${KIND_RAYS}) {
      colour = vColour * rays(vPoint, vShape.y, vShape.z);
    } else if (kind == ${KIND_CLOUD}) {
      colour = vColour * textureGrad(uCloud, uv, dx, dy).r;
    } else if (kind == ${KIND_DISC}) {
      float light = disc(vPoint, vShape.y, vShape.z, vShape.w);
      colour = mix(vColour, vec3(max(vColour.r, max(vColour.g, vColour.b))), 0.45 * light * light) * light;
    } else if (kind == ${KIND_OUTLINE}) {
      colour = vColour * outline(vPoint, vShape.y, vShape.z, vShape.w);
    } else if (kind == ${KIND_BLOCK}) {
      colour = vColour;
    } else {
      colour = vColour * glint(vPoint, vShape.y);
    }
    gl_FragColor = vec4(colour, 1.0);
  }
`;

/** Loads Oolite's particle textures as plain coverage masks: stored values, no colour-space decode. */
async function loadTextures(files) {
  const loader = new THREE.TextureLoader();
  const uniforms = {};
  await Promise.all(Object.entries(files).map(async ([name, file]) => {
    const texture = await loader.loadAsync(file);
    texture.colorSpace = THREE.NoColorSpace;
    uniforms[name] = { value: texture };
  }));
  return uniforms;
}

/** The mesh that draws a SpriteList: one quad per sprite, additive, one draw call. */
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
 * up axes orient every quad (Oolite's shared billboard); a streak or a line is
 * turned to lie along its axis as the camera sees it, and foreshortened with
 * it; a disc is squashed into the ellipse the camera sees.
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
    const lift = data[at + S_LIFT];
    // Keep the sprite at least MIN_SPRITE_PIXELS wide where it is drawn.
    const depth = (cx - x) * bx + (cy - y) * by + (cz - z) * bz - lift;
    const narrowest = Math.max(0, depth) * pixelSlope * (MIN_SPRITE_PIXELS / 2);
    let halfWidth = Math.max(data[at + S_WIDTH] / 2, narrowest);
    let halfLength = Math.max(data[at + S_LENGTH] / 2, narrowest);
    let p0 = data[at + S_PARAMS];
    let cos, sin;
    if (ax === 0 && ay === 0 && az === 0) {
      cos = Math.cos(data[at + S_ROLL]);
      sin = Math.sin(data[at + S_ROLL]);
    } else {
      // The axis as the camera sees it.
      const alongRight = ax * rx + ay * ry + az * rz;
      const alongUp = ax * ux + ay * uy + az * uz;
      const seen = Math.hypot(alongRight, alongUp);
      cos = seen > 1e-4 ? alongRight / seen : 1;
      sin = seen > 1e-4 ? alongUp / seen : 0;
      if (data[at + S_KIND] === KIND_DISC) {
        // The axis is the disc's normal: the ellipse is short along it.
        halfLength = Math.max(narrowest, halfLength * Math.max(DISC_MIN_TILT, Math.abs(ax * bx + ay * by + az * bz)));
      } else {
        halfLength = Math.max(halfWidth, halfLength * seen);
        p0 = halfLength / halfWidth; // the "stretch" the streak shape reads
      }
    }
    centre.setXYZ(i, x + bx * lift, y + by * lift, z + bz * lift);
    right.setXYZ(i, (rx * cos + ux * sin) * halfLength, (ry * cos + uy * sin) * halfLength, (rz * cos + uz * sin) * halfLength);
    up.setXYZ(i, (ux * cos - rx * sin) * halfWidth, (uy * cos - ry * sin) * halfWidth, (uz * cos - rz * sin) * halfWidth);
    colour.setXYZ(i, data[at + S_COLOUR], data[at + S_COLOUR + 1], data[at + S_COLOUR + 2]);
    shape.setXYZW(i, data[at + S_KIND], p0, data[at + S_PARAMS + 1], data[at + S_PARAMS + 2]);
  }

  centre.needsUpdate = right.needsUpdate = up.needsUpdate = colour.needsUpdate = shape.needsUpdate = true;
  sprites.geometry.instanceCount = list.count;
  sprites.mesh.visible = list.count > 0;
}
```
