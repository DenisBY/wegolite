// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The collapse after the game's tone map (Phase 32, D-06b): the approved
 * mockup's colours are display values (its fragment shader writes them
 * straight to the screen, `32-EXPLOSION-MOCKUP.md`), while the game sends
 * every sprite through Oolite's `ACESFilm` and its `pow(1/2.2)` encode
 * (`src/render/exposure.ts`; the CPU twin is `ooliteAcesFilm` and
 * `ooliteEncode` in `src/render/oolite-output.ts`, which the HDR route's
 * output pass reproduces: `CustomToneMapping` returns the sRGB decode of the
 * encoded value and the output pass encodes it again).
 *
 * Each segment's peak colour, read from the layer's instance buffer and taken
 * through that curve, must land within 10% (per channel, relative, with a
 * floor of 2/255) of the mockup's display value at the same moment. The
 * expected values are the mockup's `createCollapse` formulas at the peak.
 */

import { describe, expect, it } from "vitest";
import * as THREE from "three";

import {
  PINCH,
  createCollapseLayer,
} from "../../src/render/bodies/collapse.js";
import type { CollapseLayer } from "../../src/render/bodies/collapse.js";
import {
  ooliteAcesFilm,
  ooliteEncode,
} from "../../src/render/oolite-output.js";
import { vec } from "../../src/sim/math.js";

type Rgb = readonly [number, number, number];

const BLUR = 0;
const FLASH = 1;
const RING = 5;
const RAYS = 6;
const GLINT = 8;

const T0 = 3;
/** A moment just after the release, where the release's segments peak. */
const RELEASE = T0 + PINCH + 1e-9;

interface Sprite {
  readonly kind: number;
  readonly colour: Rgb;
}

function layerAt(time: number): CollapseLayer {
  const layer = createCollapseLayer(() => new THREE.Texture(), "/base/");
  layer.add(vec(0, 0, 0), T0);
  layer.update(vec(0, 0, 0), new THREE.Quaternion(), time);
  return layer;
}

function arrayOf(layer: CollapseLayer, name: string): Float32Array {
  const attribute = layer.mesh.geometry.getAttribute(name);
  if (!(attribute instanceof THREE.InstancedBufferAttribute)) {
    throw new Error(`no ${name} attribute`);
  }
  return attribute.array as Float32Array;
}

/** The drawn sprites in emit order. */
function sprites(layer: CollapseLayer): Sprite[] {
  const geometry = layer.mesh.geometry;
  if (!(geometry instanceof THREE.InstancedBufferGeometry)) {
    throw new Error("not an instanced geometry");
  }
  const colours = arrayOf(layer, "iColour");
  const shapes = arrayOf(layer, "iShape");
  const out: Sprite[] = [];
  for (let i = 0; i < geometry.instanceCount; i += 1) {
    out.push({
      kind: shapes[i * 4] ?? -1,
      colour: [
        colours[i * 3] ?? 0,
        colours[i * 3 + 1] ?? 0,
        colours[i * 3 + 2] ?? 0,
      ],
    });
  }
  return out;
}

/** The sprites of one kind, in emit order. */
function ofKind(time: number, kind: number): Sprite[] {
  return sprites(layerAt(time)).filter((sprite) => sprite.kind === kind);
}

/** The game's display value of a sprite colour: the tone map and the encode. */
function display(colour: Rgb): Rgb {
  const mapped = ooliteAcesFilm(colour);
  return [
    ooliteEncode(mapped[0]),
    ooliteEncode(mapped[1]),
    ooliteEncode(mapped[2]),
  ];
}

/** Within 10% per channel, relative, with a floor of 2/255. */
function expectDisplayed(sprite: Sprite | undefined, mockup: Rgb): void {
  expect(sprite).toBeDefined();
  const shown = display((sprite as Sprite).colour);
  shown.forEach((value, channel) => {
    const target = mockup[channel] ?? Number.NaN;
    expect(
      Math.abs(value - target),
      `channel ${String(channel)}: shown ${String(value)}, mockup ${String(target)}`,
    ).toBeLessThanOrEqual(Math.max(0.1 * target, 2 / 255));
  });
}

describe("the collapse after the game's tone map", () => {
  it("shows the flash's peak as the mockup's white", () => {
    expectDisplayed(ofKind(RELEASE, FLASH)[0], [1, 1, 1]);
  });

  it("shows the shock ring's peak as the mockup's 0.9, 0.97, 1", () => {
    expectDisplayed(ofKind(RELEASE, RING)[0], [0.9, 0.97, 1]);
  });

  it("shows the afterglow's peak as the mockup's 0.3, 0.39, 0.5", () => {
    // The release's second blur sprite, after the white blur.
    expectDisplayed(ofKind(RELEASE, BLUR)[1], [0.3, 0.39, 0.5]);
  });

  it("shows the release blur's and the rays' peaks as the mockup's white", () => {
    expectDisplayed(ofKind(RELEASE, BLUR)[0], [1, 1, 1]);
    expectDisplayed(ofKind(RELEASE, RAYS)[0], [1, 1, 1]);
  });

  it("shows the pinch's glow and falling ring at their peak as the mockup's", () => {
    const end = T0 + PINCH - 1e-9;
    expectDisplayed(ofKind(end, BLUR)[0], [1, 1, 1]);
    expectDisplayed(ofKind(end, RING)[0], [0.675, 0.81, 0.9]);
  });

  it("shows the echo ring's and a mote's peaks as the mockup's", () => {
    // The echo starts at 0.4 x its colour, 0.06 s after the release.
    const echo = ofKind(T0 + PINCH + 0.06 + 1e-9, RING)[1];
    expectDisplayed(echo, [0.16, 0.248, 0.4]);
    // A mote is at full level from 0.15 s until 0.4 s before its end (life 1.0 s or more).
    expectDisplayed(ofKind(T0 + PINCH + 0.3, GLINT)[0], [0.7, 0.85, 1]);
  });
});
