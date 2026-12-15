// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's star glare (Phase 28 plan 04, WORLD-29): the pure alpha of
 * `drawStarGlare` (`OOSunEntity.m:584-614`), the overlay that draws it and the
 * sun body that owns the overlay.
 *
 * The expected alphas are literals worked by hand from 0.005 x
 * (1 - altitude / (16 x corona_flare))^2, with the altitude in sun radii. The
 * draw order is pinned in `sun-glare.test.ts`, the captured Oolite levels in
 * `sun-close.oolite.test.ts`.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import type { System } from "../../src/content/types.js";
import {
  STAR_GLARE_RENDER_ORDER,
  createStarGlareOverlay,
  starGlareAlpha,
} from "../../src/render/bodies/star-glare.js";
import {
  SUN_GLARE_RENDER_ORDER,
  createSunGlareOverlay,
} from "../../src/render/bodies/sun-glare.js";
import { createSun, sunDiscColour } from "../../src/render/bodies/sun.js";
import { laveFixture } from "../helpers/lave.js";

const { system, layout } = laveFixture();
const R = layout.sun.radius;

/** Four systems' glare altitudes in sun radii, 16 x corona_flare, and the alpha at 1.2 R. */
const SYSTEMS = [
  { name: "Lave", altitude: 0.456448, at12: 1.578287e-3 },
  { name: "Oresri", altitude: 1.079536, at12: 3.318967e-3 },
  { name: "Isence", altitude: 0.587008, at12: 2.173311e-3 },
  { name: "Biramabi", altitude: 0.420944, at12: 1.377482e-3 },
] as const;

describe("starGlareAlpha", () => {
  it.each(SYSTEMS)(
    "should follow Oolite's squared ramp below $name's glare altitude",
    ({ name, altitude, at12 }) => {
      const alphaAt = (radii: number) => alphaOf(flareOf(name), radii);

      expect(alphaAt(1)).toBe(0.005);
      expectRelative(alphaAt(1.2), at12);
      expectRelative(alphaAt(1 + altitude / 4), 2.8125e-3);
      expectRelative(alphaAt(1 + altitude / 2), 1.25e-3);
    },
  );

  it.each(SYSTEMS)(
    "should be 0 from $name's glare altitude up, and positive just below it",
    ({ name, altitude }) => {
      const alphaAt = (radii: number) => alphaOf(flareOf(name), radii);

      expect(alphaAt(1 + altitude - 1e-4)).toBeGreaterThan(0);
      expect(alphaAt(1 + altitude + 1e-9)).toBe(0);
      expect(alphaAt(3)).toBe(0);
    },
  );

  it("should be 0 exactly at the glare altitude", () => {
    // A flare of 0.0625 puts it at exactly 1 sun radius, with no rounding.
    expect(alphaOf(0.0625, 2)).toBe(0);
  });

  it("should raise a flare below 0.01 to 0.01, as Oolite does", () => {
    // 0.16 sun radii: half way up, at 1.08 R, the alpha is a quarter.
    expectRelative(alphaOf(0, 1.08), 1.25e-3);
    expect(alphaOf(0, 1.17)).toBe(0);
  });

  it("should be 0 with the eye inside the sun", () => {
    for (const radii of [0, 0.5, 0.999999]) {
      expect(alphaOf(system.corona_flare, radii), String(radii)).toBe(0);
    }
  });

  it("should be 0, never NaN, for a non-finite distance", () => {
    for (const cameraDistance of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        starGlareAlpha({
          cameraDistance,
          sunRadius: R,
          coronaFlare: system.corona_flare,
        }),
        String(cameraDistance),
      ).toBe(0);
    }
  });

  it("should always stay finite and in [0, 0.005] for an eye from the sun's centre to 50 radii", () => {
    fc.assert(
      fc.property(eyeRadii(0, 50), sunRadius(), flare(), (radii, radius, f) => {
        const alpha = alphaOf(f, radii, radius);

        expect(Number.isFinite(alpha)).toBe(true);
        expect(alpha).toBeGreaterThanOrEqual(0);
        expect(alpha).toBeLessThanOrEqual(0.005);
      }),
    );
  });

  it("should never increase with the distance from the surface outward", () => {
    fc.assert(
      fc.property(
        eyeRadii(1, 50),
        eyeRadii(1, 50),
        sunRadius(),
        flare(),
        (a, b, radius, f) => {
          const near = alphaOf(f, Math.min(a, b), radius);
          const far = alphaOf(f, Math.max(a, b), radius);

          expect(far).toBeLessThanOrEqual(near);
        },
      ),
    );
  });

  it("should always be 0 below the surface", () => {
    fc.assert(
      fc.property(eyeRadii(0, 1), sunRadius(), flare(), (radii, radius, f) => {
        fc.pre(radii * radius < radius);

        expect(alphaOf(f, radii, radius)).toBe(0);
      }),
    );
  });
});

describe("createStarGlareOverlay", () => {
  it("should share the direct-vision overlay's material and shape", () => {
    const star = createStarGlareOverlay([80, 70, 60]);
    const direct = createSunGlareOverlay([80, 70, 60]);

    expect(drawStateOf(star.mesh)).toEqual(drawStateOf(direct.mesh));

    star.dispose();
    direct.dispose();
  });

  it("should blend premultiplied over the frame with depth off, through both output chunks", () => {
    const overlay = createStarGlareOverlay([80, 80, 80]);
    const material = overlayMaterial(overlay.mesh);

    expect(material.transparent).toBe(true);
    expect(material.blending).toBe(THREE.NormalBlending);
    expect(material.premultipliedAlpha).toBe(true);
    expect(material.depthTest).toBe(false);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(THREE.DoubleSide);
    expect(material.forceSinglePass).toBe(true);
    expect(material.toneMapped).toBe(true);
    const write = material.fragmentShader.indexOf(
      "vec4(uColour * uAlpha, uAlpha)",
    );
    const toneMap = material.fragmentShader.indexOf(
      "#include <tonemapping_fragment>",
    );
    const colourSpace = material.fragmentShader.indexOf(
      "#include <colorspace_fragment>",
    );
    expect(write).toBeGreaterThan(-1);
    expect(toneMap).toBeGreaterThan(write);
    expect(colourSpace).toBeGreaterThan(toneMap);

    overlay.dispose();
  });

  it("should differ from it in name and render order", () => {
    const star = createStarGlareOverlay([80, 80, 80]);
    const direct = createSunGlareOverlay([80, 80, 80]);

    expect([star.mesh.name, star.mesh.renderOrder]).toEqual([
      "star-glare",
      STAR_GLARE_RENDER_ORDER,
    ]);
    expect([direct.mesh.name, direct.mesh.renderOrder]).toEqual([
      "sun-glare",
      SUN_GLARE_RENDER_ORDER,
    ]);

    star.dispose();
    direct.dispose();
  });
});

describe("createSun: the sun body owns the star glare", () => {
  it("should draw the set alpha in the system's disc colour as one full-screen triangle", () => {
    const sun = createSun(system, R, system.sun_color);
    const { uniforms } = overlayMaterial(sun.starGlare);

    expect(sun.starGlare.visible).toBe(false);
    for (const alpha of [1e-6, 3.049157e-3, 0.005]) {
      sun.setStarGlare(alpha);

      expect(sun.starGlare.visible).toBe(true);
      expect(uniforms["uAlpha"]?.value).toBe(alpha);
      expect(sun.starGlareAlpha).toBe(alpha);
    }
    expect(uniforms["uColour"]?.value).toEqual(
      new THREE.Vector3(...sunDiscColour(system.sun_color)),
    );
    expect(sun.starGlare.geometry.getAttribute("position").count).toBe(3);
    expect(sun.starGlare.frustumCulled).toBe(false);
    expect(sun.starGlare.renderOrder).toBe(STAR_GLARE_RENDER_ORDER);

    sun.dispose();
  });

  it("should take the colour of a tinted sun", () => {
    const oresri = systemNamed("Oresri");
    const sun = createSun(oresri, R, oresri.sun_color);
    const colour: unknown = overlayMaterial(sun.starGlare).uniforms["uColour"]
      ?.value;

    expect(colour).toEqual(
      new THREE.Vector3(...sunDiscColour(oresri.sun_color)),
    );
    expect(colour).not.toEqual(new THREE.Vector3(80, 80, 80));

    sun.dispose();
  });

  it("should draw nothing at 0 or at a non-finite alpha", () => {
    const sun = createSun(system, R, system.sun_color);

    for (const hidden of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
      sun.setStarGlare(0.003);
      sun.setStarGlare(hidden);

      expect(sun.starGlare.visible, String(hidden)).toBe(false);
      expect(sun.starGlareAlpha, String(hidden)).toBe(0);
    }

    sun.dispose();
  });

  it("should set the two glares apart from each other", () => {
    const sun = createSun(system, R, system.sun_color);

    sun.setStarGlare(0.003);
    expect([sun.glareAlpha, sun.starGlareAlpha]).toEqual([0, 0.003]);
    sun.setGlare(0.001);
    sun.setStarGlare(0);
    expect([sun.glareAlpha, sun.starGlareAlpha]).toEqual([0.001, 0]);

    sun.dispose();
  });

  it("should carry the system's corona flare", () => {
    const sun = createSun(system, R, system.sun_color);

    expect(sun.coronaFlare).toBe(system.corona_flare);

    sun.dispose();
  });

  it("should free the overlay's geometry and material once when disposed", () => {
    const sun = createSun(system, R, system.sun_color);
    let geometries = 0;
    let materials = 0;
    sun.starGlare.geometry.addEventListener("dispose", () => {
      geometries += 1;
    });
    overlayMaterial(sun.starGlare).addEventListener("dispose", () => {
      materials += 1;
    });

    sun.dispose();

    expect([geometries, materials]).toEqual([1, 1]);
  });
});

// Helpers

function systemNamed(name: string): System {
  const systems = JSON.parse(
    readFileSync(
      new URL("../../src/content/generated/systems/g0.json", import.meta.url),
      "utf8",
    ),
  ) as System[];
  const record = systems.find((candidate) => candidate.name === name);
  if (record === undefined) throw new Error(`no system ${name} in galaxy 0`);
  return record;
}

function flareOf(name: string): number {
  return systemNamed(name).corona_flare;
}

/** The alpha with the eye `radii` sun radii from the sun's centre. */
function alphaOf(coronaFlare: number, radii: number, radius = 1): number {
  return starGlareAlpha({
    cameraDistance: radii * radius,
    sunRadius: radius,
    coronaFlare,
  });
}

function expectRelative(actual: number, expected: number, relative = 1e-6) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(expected * relative);
}

function eyeRadii(min: number, max: number) {
  return fc.double({ min, max, noNaN: true });
}

/** A sun's radius in metres, from 1 m to well beyond any compiled one. */
function sunRadius() {
  return fc.double({ min: 1, max: 1e7, noNaN: true });
}

function flare() {
  return fc.double({ min: 0, max: 0.2, noNaN: true });
}

function overlayMaterial(mesh: THREE.Mesh): THREE.ShaderMaterial {
  const { material } = mesh;
  if (!(material instanceof THREE.ShaderMaterial)) {
    throw new Error(`${mesh.name} is not drawn by one ShaderMaterial`);
  }
  return material;
}

/** Everything that decides how an overlay is drawn, but its name and order. */
function drawStateOf(mesh: THREE.Mesh) {
  const material = overlayMaterial(mesh);
  return {
    positions: [...mesh.geometry.getAttribute("position").array],
    frustumCulled: mesh.frustumCulled,
    visible: mesh.visible,
    vertexShader: material.vertexShader,
    fragmentShader: material.fragmentShader,
    uniforms: material.uniforms,
    transparent: material.transparent,
    blending: material.blending,
    premultipliedAlpha: material.premultipliedAlpha,
    side: material.side,
    forceSinglePass: material.forceSinglePass,
    depthTest: material.depthTest,
    depthWrite: material.depthWrite,
    toneMapped: material.toneMapped,
  };
}
