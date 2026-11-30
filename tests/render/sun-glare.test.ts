// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's direct-vision sun glare (Phase 22.3 plan 16, WORLD-28): the pure
 * alpha of `drawDirectVisionSunGlare` and `lookingAtSunWithThresholdAngleCos`
 * (`OOSunEntity.m:550-582`, `PlayerEntity.m:2267-2351`), the full-screen
 * overlay that draws it, and the sun body that owns the overlay.
 *
 * Every expected alpha is a literal from the formula at filter 0.97 and exact
 * angles (seven significant digits), worked by hand from the plan's numbers:
 * centred at 10 sun radii the cubed ramp is 1, so the alpha is
 * `0.03 x 0.0085` = 2.550000e-4; at 15 degrees off axis the ramp
 * `(cos 15 - t) / (1 - t)` with `t = cos(3 atan(0.1) + pi / 16)` (a cone of
 * 28.38178 degrees) is cubed to 0.3678644, so 9.380542e-5. None is computed
 * by the code under test.
 */

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  PLAYER_SUN_GLARE_FILTER,
  createSunGlareOverlay,
  sunGlareAlpha,
} from "../../src/render/bodies/sun-glare.js";
import { createSun, sunDiscColour } from "../../src/render/bodies/sun.js";
import {
  add,
  cross,
  normalizeVec,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { laveFixture } from "../helpers/lave.js";

const { system, layout } = laveFixture();
const R = layout.sun.radius;
const SUN = layout.sun.position;
/** Unit vector from the sun toward the planet: the eye sits on this line. */
const OUTWARD = normalizeVec(sub(layout.planet.position, SUN));
/** Unit vector from the eye toward the sun. */
const TO_SUN = scale(OUTWARD, -1);
/** A unit vector perpendicular to the sun line, the axis the view turns in. */
const SIDE = normalizeVec(cross(TO_SUN, vec(0, 1, 0)));

const CENTRED = 2.55e-4;
const FIFTEEN_DEGREES = 9.380542e-5;
const TWENTY_RADII = 1.16025e-4;
const FILTER_ZERO = 8.5e-3;

/** A point `radii` sun radii from the sun's centre on the sun-to-planet line. */
function onSunLine(radii: number): Vec3 {
  return add(SUN, scale(OUTWARD, radii * R));
}

/** The view axis turned `degrees` off the eye-to-sun line. */
function viewOffAxis(degrees: number): Vec3 {
  const a = (degrees * Math.PI) / 180;
  return add(scale(TO_SUN, Math.cos(a)), scale(SIDE, Math.sin(a)));
}

interface Pose {
  readonly eyeRadii?: number;
  readonly shipRadii?: number;
  readonly degrees?: number;
  readonly filter?: number;
}

function glare(pose: Pose = {}): number {
  const eye = onSunLine(pose.eyeRadii ?? 10);
  return sunGlareAlpha({
    viewpoint: eye,
    viewForward: viewOffAxis(pose.degrees ?? 0),
    shipPosition: onSunLine(pose.shipRadii ?? pose.eyeRadii ?? 10),
    layout,
    filter: pose.filter ?? PLAYER_SUN_GLARE_FILTER,
  });
}

function expectRelative(actual: number, expected: number, relative = 1e-6) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(
    Math.abs(expected) * relative,
  );
}

function countDisposals(resource: THREE.EventDispatcher<{ dispose: object }>) {
  let count = 0;
  resource.addEventListener("dispose", () => {
    count += 1;
  });
  return () => count;
}

describe("sunGlareAlpha: Oolite's cone, cubed ramp, distance and filter", () => {
  it("is 0.03 x 0.0085 with the view axis on the sun at 10 sun radii", () => {
    expectRelative(glare(), CENTRED);
  });

  it("follows the cubed ramp 15 degrees off the axis", () => {
    expectRelative(glare({ degrees: 15 }), FIFTEEN_DEGREES);
  });

  it("is 0 with the sun 120 degrees off the axis", () => {
    expect(glare({ degrees: 120 })).toBe(0);
  });

  it("is 0 looking straight away from the sun (the ramp reads the signed cosine)", () => {
    expect(glare({ degrees: 180 })).toBe(0);
  });

  it("takes the distance factor from the ship, not the eye", () => {
    expectRelative(glare({ eyeRadii: 20, shipRadii: 20 }), TWENTY_RADII);
    expectRelative(glare({ eyeRadii: 10, shipRadii: 20 }), TWENTY_RADII);
    expectRelative(glare({ eyeRadii: 20, shipRadii: 10 }), CENTRED);
  });

  it("clamps the distance factor to 1 inside the reference distance", () => {
    expectRelative(glare({ eyeRadii: 13 }), CENTRED);
  });

  it("enters the filter as 1 - filter", () => {
    expect(glare({ filter: 1 })).toBe(0);
    expectRelative(glare({ filter: 0 }), FILTER_ZERO);
  });

  it("gives 0, never NaN, for a non-finite viewpoint, view axis or ship position", () => {
    const base = {
      viewpoint: onSunLine(10),
      viewForward: viewOffAxis(0),
      shipPosition: onSunLine(10),
      layout,
      filter: PLAYER_SUN_GLARE_FILTER,
    };
    const bad = vec(Number.NaN, 0, 0);
    const infinite = vec(Number.POSITIVE_INFINITY, 0, 0);
    expect(sunGlareAlpha({ ...base, viewpoint: bad })).toBe(0);
    expect(sunGlareAlpha({ ...base, viewForward: bad })).toBe(0);
    expect(sunGlareAlpha({ ...base, shipPosition: bad })).toBe(0);
    expect(sunGlareAlpha({ ...base, viewpoint: infinite })).toBe(0);
    expect(sunGlareAlpha({ ...base, shipPosition: infinite })).toBe(0);
  });
});

/** Whether the clip-space point (x, y) lies inside the triangle's x, y. */
function insideTriangle(
  positions: ArrayLike<number>,
  x: number,
  y: number,
): boolean {
  const ax = positions[0] ?? 0;
  const ay = positions[1] ?? 0;
  const bx = positions[3] ?? 0;
  const by = positions[4] ?? 0;
  const cx = positions[6] ?? 0;
  const cy = positions[7] ?? 0;
  const side = (px: number, py: number, qx: number, qy: number) =>
    (qx - px) * (y - py) - (qy - py) * (x - px);
  const d1 = side(ax, ay, bx, by);
  const d2 = side(bx, by, cx, cy);
  const d3 = side(cx, cy, ax, ay);
  return (d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0);
}

describe("createSunGlareOverlay: one full-screen triangle in Oolite's overlay state", () => {
  it("is one triangle that covers clip space, never frustum-culled", () => {
    const overlay = createSunGlareOverlay([80, 80, 80]);
    const position = overlay.mesh.geometry.getAttribute("position");
    expect(position.count).toBe(3);
    expect(overlay.mesh.geometry.getIndex()).toBeNull();
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      expect(insideTriangle(position.array, x, y), `${x}, ${y}`).toBe(true);
    }
    expect(overlay.mesh.frustumCulled).toBe(false);
    overlay.dispose();
  });

  it("blends as Oolite's overlay in premultiplied form, both faces in one pass, depth off", () => {
    const overlay = createSunGlareOverlay([80, 80, 80]);
    const material = overlay.mesh.material;
    expect(material).toBeInstanceOf(THREE.ShaderMaterial);
    if (!(material instanceof THREE.ShaderMaterial)) return;
    expect(material.transparent).toBe(true);
    expect(material.blending).toBe(THREE.NormalBlending);
    expect(material.premultipliedAlpha).toBe(true);
    expect(material.side).toBe(THREE.DoubleSide);
    expect(material.forceSinglePass).toBe(true);
    expect(material.depthTest).toBe(false);
    expect(material.depthWrite).toBe(false);
    expect(material.toneMapped).toBe(true);
    overlay.dispose();
  });

  it("is drawn after every other object of the scene", () => {
    const overlay = createSunGlareOverlay([80, 80, 80]);
    expect(overlay.mesh.renderOrder).toBe(Number.MAX_SAFE_INTEGER);
    overlay.dispose();
  });

  it("writes the disc colour times alpha with alpha, then the tone map and colour space, in order", () => {
    const overlay = createSunGlareOverlay([80, 80, 80]);
    const material = overlay.mesh.material;
    if (!(material instanceof THREE.ShaderMaterial)) {
      throw new Error("the overlay is not a ShaderMaterial");
    }
    const colour: unknown = material.uniforms["uColour"]?.value;
    expect(colour).toBeInstanceOf(THREE.Vector3);
    if (colour instanceof THREE.Vector3) {
      expect(colour.toArray()).toEqual([80, 80, 80]);
    }
    const fragment = material.fragmentShader;
    const write = fragment.indexOf("vec4(uColour * uAlpha, uAlpha)");
    const toneMap = fragment.indexOf("#include <tonemapping_fragment>");
    const colourSpace = fragment.indexOf("#include <colorspace_fragment>");
    expect(write).toBeGreaterThan(-1);
    expect(toneMap).toBeGreaterThan(write);
    expect(colourSpace).toBeGreaterThan(toneMap);
    overlay.dispose();
  });

  it("shows a positive alpha and hides a zero, negative or non-finite one at 0", () => {
    const overlay = createSunGlareOverlay([80, 80, 80]);
    expect(overlay.mesh.visible).toBe(false);
    expect(overlay.alpha).toBe(0);

    overlay.set(2.55e-4);
    expect(overlay.mesh.visible).toBe(true);
    expect(overlay.alpha).toBe(2.55e-4);
    const material = overlay.mesh.material;
    if (material instanceof THREE.ShaderMaterial) {
      expect(material.uniforms["uAlpha"]?.value).toBe(2.55e-4);
    }

    for (const hidden of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      overlay.set(2.55e-4);
      overlay.set(hidden);
      expect(overlay.mesh.visible, String(hidden)).toBe(false);
      expect(overlay.alpha, String(hidden)).toBe(0);
    }

    overlay.set(2);
    expect(overlay.alpha).toBe(1);
    expect(overlay.mesh.visible).toBe(true);
    overlay.dispose();
  });

  it("frees its geometry and material once each", () => {
    const overlay = createSunGlareOverlay([80, 80, 80]);
    const geometry = countDisposals(overlay.mesh.geometry);
    const material = overlay.mesh.material;
    if (!(material instanceof THREE.Material)) {
      throw new Error("the overlay has more than one material");
    }
    const materialDisposals = countDisposals(material);
    overlay.dispose();
    overlay.dispose();
    expect(geometry()).toBe(1);
    expect(materialDisposals()).toBe(1);
  });
});

describe("createSun: the sun body owns the glare overlay", () => {
  it("carries the overlay in the sun's disc colour, with its alpha read back", () => {
    const sun = createSun(system, R, system.sun_color);
    const material = sun.glare.material;
    if (!(material instanceof THREE.ShaderMaterial)) {
      throw new Error("the glare is not a ShaderMaterial");
    }
    const colour: unknown = material.uniforms["uColour"]?.value;
    if (!(colour instanceof THREE.Vector3)) {
      throw new Error("uColour is not a Vector3");
    }
    expect(colour.toArray()).toEqual(sunDiscColour(system.sun_color));
    expect(sun.glareAlpha).toBe(0);
    expect(sun.glare.visible).toBe(false);

    sun.setGlare(2.55e-4);
    expect(sun.glareAlpha).toBe(2.55e-4);
    expect(sun.glare.visible).toBe(true);

    sun.setGlare(0);
    expect(sun.glareAlpha).toBe(0);
    expect(sun.glare.visible).toBe(false);
    sun.dispose();
  });

  it("frees the overlay once when the body is disposed", () => {
    const sun = createSun(system, R, system.sun_color);
    const geometry = countDisposals(sun.glare.geometry);
    const material = sun.glare.material;
    if (!(material instanceof THREE.Material)) {
      throw new Error("the glare has more than one material");
    }
    const materialDisposals = countDisposals(material);
    sun.dispose();
    expect(geometry()).toBe(1);
    expect(materialDisposals()).toBe(1);
  });
});
