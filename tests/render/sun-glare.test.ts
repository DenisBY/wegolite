// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's direct-vision sun glare (Phase 22.3 plan 16, WORLD-28): the pure
 * alpha of `drawDirectVisionSunGlare` and `lookingAtSunWithThresholdAngleCos`
 * (`OOSunEntity.m:550-582`, `PlayerEntity.m:2267-2351`), the full-screen
 * overlay that draws it, and the sun body that owns the overlay. The draw order
 * of a built scene is held here at both ends: the glares last, the stars first.
 *
 * Every expected alpha is a literal from the formula at filter 0.97 and exact
 * angles (seven significant digits), worked by hand from the plan's numbers:
 * centred at 10 sun radii the cubed ramp is 1, so the alpha is
 * `0.03 x 0.0085` = 2.550000e-4; at 15 degrees off axis the ramp
 * `(cos 15 - t) / (1 - t)` with `t = cos(3 atan(0.1) + pi / 16)` (a cone of
 * 28.38178 degrees) is cubed to 0.3678644, so 9.380542e-5. None is computed
 * by the code under test.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { SystemSchema } from "../../src/content/schemas/system.js";
import { stationRecord } from "../../src/content/stations.js";
import type { System } from "../../src/content/types.js";
import type { AssetCache } from "../../src/render/asset-cache.js";
import { createNebulae } from "../../src/render/bodies/nebulae.js";
import { STAR_GLARE_RENDER_ORDER } from "../../src/render/bodies/star-glare.js";
import { STARFIELD_SHELL_RADIUS } from "../../src/render/bodies/starfield.js";
import {
  PLAYER_SUN_GLARE_FILTER,
  SUN_GLARE_RENDER_ORDER,
  createSunGlareOverlay,
  insideAtmosphereFraction,
  sunGlareAlpha,
} from "../../src/render/bodies/sun-glare.js";
import { createSun, sunDiscColour } from "../../src/render/bodies/sun.js";
import { createSystemScene } from "../../src/render/system-scene.js";
import {
  add,
  cross,
  length,
  normalizeVec,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { deriveSystemLayout } from "../../src/sim/world/layout.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { laveFixture } from "../helpers/lave.js";
import { stationSpecOf } from "../helpers/stations.js";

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

/**
 * A unit vector from the sun perpendicular to the planet's direction: a line
 * on which no body shades the eye at any distance, for the distance cases (the
 * sun-to-planet line beyond the planet lies in its shadow).
 */
const CLEAR = normalizeVec(cross(OUTWARD, SIDE));

/**
 * A point `radii` sun radii from the sun's centre, on the sun-to-planet line
 * (the owner's measurement, the planet behind the eye) or on the clear line.
 */
function onLine(radii: number, line: "planet" | "clear"): Vec3 {
  return add(SUN, scale(line === "planet" ? OUTWARD : CLEAR, radii * R));
}

/** The view axis from `eye`, turned `degrees` off the eye-to-sun line. */
function viewOffAxis(eye: Vec3, degrees: number): Vec3 {
  const toSun = normalizeVec(sub(SUN, eye));
  const side = normalizeVec(cross(toSun, vec(0, 1, 0)));
  const a = (degrees * Math.PI) / 180;
  return add(scale(toSun, Math.cos(a)), scale(side, Math.sin(a)));
}

interface Pose {
  readonly eyeRadii?: number;
  readonly shipRadii?: number;
  readonly degrees?: number;
  readonly filter?: number;
  readonly line?: "planet" | "clear";
}

function glare(pose: Pose = {}): number {
  const line = pose.line ?? "planet";
  const eye = onLine(pose.eyeRadii ?? 10, line);
  return sunGlareAlpha({
    viewpoint: eye,
    viewForward: viewOffAxis(eye, pose.degrees ?? 0),
    shipPosition: onLine(pose.shipRadii ?? pose.eyeRadii ?? 10, line),
    layout,
    filter: pose.filter ?? PLAYER_SUN_GLARE_FILTER,
    stationBox: undefined,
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
    const clear = { line: "clear" } as const;
    expectRelative(
      glare({ ...clear, eyeRadii: 20, shipRadii: 20 }),
      TWENTY_RADII,
    );
    expectRelative(
      glare({ ...clear, eyeRadii: 10, shipRadii: 20 }),
      TWENTY_RADII,
    );
    expectRelative(glare({ ...clear, eyeRadii: 20, shipRadii: 10 }), CENTRED);
  });

  it("clamps the distance factor to 1 inside the reference distance", () => {
    expectRelative(glare({ line: "clear", eyeRadii: 13 }), CENTRED);
  });

  it("enters the filter as 1 - filter", () => {
    expect(glare({ filter: 1 })).toBe(0);
    expectRelative(glare({ filter: 0 }), FILTER_ZERO);
  });

  it("gives 0, never NaN, for a non-finite viewpoint, view axis or ship position", () => {
    const eye = onLine(10, "planet");
    const base = {
      viewpoint: eye,
      viewForward: viewOffAxis(eye, 0),
      shipPosition: eye,
      layout,
      filter: PLAYER_SUN_GLARE_FILTER,
      stationBox: undefined,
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

describe("the two glares' draw order in a built system scene", () => {
  it("draws the star glare after the direct-vision glare, and that after every other object", () => {
    const built = builtScene(system, layout);
    const { scene } = built;
    const glares = new Set(["sun-glare", "star-glare"]);
    const orderOf = (name: string): number => {
      const object = scene.getObjectByName(name);
      if (object === undefined) throw new Error(`the scene has no ${name}`);
      return object.renderOrder;
    };
    const others: THREE.Object3D[] = [];
    scene.traverse((object) => {
      if (!glares.has(object.name)) others.push(object);
    });

    // Positive control: the walk reaches the station's own ordered nodes.
    expect(orderOf("dock")).toBeGreaterThan(0);
    for (const object of others) {
      expect(object.renderOrder, object.name).toBeLessThan(
        orderOf("sun-glare"),
      );
    }
    expect(orderOf("sun-glare")).toBe(SUN_GLARE_RENDER_ORDER);
    expect(orderOf("star-glare")).toBe(STAR_GLARE_RENDER_ORDER);
    expect(STAR_GLARE_RENDER_ORDER).toBeGreaterThan(SUN_GLARE_RENDER_ORDER);

    // Three sorts by a group's order before an object's, so no group may hold
    // one, and the glares must lie in the scene itself.
    for (const object of others) {
      if (object instanceof THREE.Group) expect(object.renderOrder).toBe(0);
    }
    for (const name of glares) {
      expect(scene.getObjectByName(name)?.parent, name).toBe(scene);
    }
    built.dispose();
  });
});

describe("the stars' draw order in a built system scene", () => {
  it("draws them before every other opaque body, the sun beyond their shell included, and writes no depth", () => {
    // Anlama's sun is farther from the witchpoint than the stars are, so the
    // depth test alone would let the stars through its disc.
    const anlama = systemOf("g0-s163");
    const anlamaLayout = deriveSystemLayout(
      anlama,
      stationSpecOf(anlama.station),
    );
    const toSun = sub(
      anlamaLayout.sun.position,
      anlamaLayout.witchpoint.position,
    );
    expect(length(toSun)).toBeGreaterThan(STARFIELD_SHELL_RADIUS);
    const built = builtScene(anlama, anlamaLayout);

    const drawn = opaqueDrawOrder(built.scene);

    expect(drawn.map(({ name }) => name)).toContain("sun");
    expect(drawn[0]?.name).toBe("starfield");
    expect(drawn[0]?.depthWrite).toBe(false);
    built.dispose();
  });
});

describe("sunGlareAlpha: the shadows of the planet and the sunlit main station", () => {
  // The hand spheres scaled by 10,000: the sun of radius 1e5 m at the origin,
  // a station of radius 2e4 at (1e6, 0, 0), the viewpoint at (1.03e6, -1e4, 0)
  // looking at the sun. The eye is 10.3 sun radii out and far from the planet,
  // so the distance and atmosphere factors are 1 and the lit value is the
  // centred one.
  const eye = vec(1.03e6, -1e4, 0);
  function scaledLayout(planetPosition: Vec3) {
    return {
      ...layout,
      sun: { position: vec(0, 0, 0), radius: 1e5 },
      station: { position: vec(1e6, 0, 0), radius: 2e4 },
      planet: { position: planetPosition, radius: 3e4 },
    };
  }
  function scaledGlare(planetPosition: Vec3): number {
    return sunGlareAlpha({
      viewpoint: eye,
      viewForward: normalizeVec(sub(vec(0, 0, 0), eye)),
      shipPosition: eye,
      layout: scaledLayout(planetPosition),
      filter: PLAYER_SUN_GLARE_FILTER,
      stationBox: undefined,
    });
  }

  it("ignores the station while the planet shades it, and is shaded by it while it is sunlit", () => {
    // The planet at (9e5, 1.5e4, 0) shades the station's centre (phi 8.5
    // degrees inside theta_diff 11.5) but not the viewpoint, so the station
    // is not an occluder and the glare is drawn.
    expectRelative(scaledGlare(vec(9e5, 1.5e4, 0)), CENTRED);
    // With the planet out of the way the station is sunlit, and the viewpoint
    // sits in its shadow (phi 17.9 degrees inside theta_diff 29.1).
    expect(scaledGlare(vec(9e5, 4e5, 0))).toBe(0);
  });

  // The Lave planet, and a unit vector across its sun line.
  const planetCentre = layout.planet.position;
  const PR = layout.planet.radius;
  const away = normalizeVec(sub(planetCentre, SUN));
  const across = normalizeVec(cross(away, vec(0, 1, 0)));

  function laveGlareAt(viewpoint: Vec3): number {
    return sunGlareAlpha({
      viewpoint,
      viewForward: normalizeVec(sub(SUN, viewpoint)),
      shipPosition: viewpoint,
      layout,
      filter: PLAYER_SUN_GLARE_FILTER,
      stationBox: undefined,
    });
  }

  it("is 0 behind the Lave planet and drawn when moved 3 planet radii sideways", () => {
    // 1.5 planet radii from the centre on the far side, turned off the
    // sun-to-planet line by 0.2 x the planet's angular radius seen from there,
    // so no rounding on the exact line decides it.
    const angular = Math.asin(1 / 1.5);
    const delta = 0.2 * angular;
    const behind = add(
      planetCentre,
      scale(
        add(scale(away, Math.cos(delta)), scale(across, Math.sin(delta))),
        1.5 * PR,
      ),
    );
    expect(laveGlareAt(behind)).toBe(0);
    expect(laveGlareAt(add(behind, scale(across, 3 * PR)))).toBeGreaterThan(0);
  });

  it("is 0 behind the sunlit Lave station and drawn beside it; the planet shades neither pose (the browser spec's poses)", () => {
    // 3 station radii behind the station, turned by 0.2 x the angular radius
    // of its 0.9 r disc seen from there; the control 3 station radii across.
    const station = layout.station;
    const stationAway = normalizeVec(sub(station.position, SUN));
    const stationAcross = normalizeVec(cross(stationAway, vec(0, 1, 0)));
    const turn = 0.2 * Math.asin(0.9 / 3);
    const shadow = add(
      station.position,
      scale(
        add(
          scale(stationAway, Math.cos(turn)),
          scale(stationAcross, Math.sin(turn)),
        ),
        3 * station.radius,
      ),
    );
    const control = add(shadow, scale(stationAcross, 3 * station.radius));
    // The station sunlit against the planet and shading the viewpoint.
    expect(laveGlareAt(shadow)).toBe(0);
    expect(laveGlareAt(control)).toBeGreaterThan(0);
    // Without the station (a 1 mm body, which cannot shade a 1 m viewer) the
    // same pose is lit: the planet does not shade it.
    const noStation = {
      ...layout,
      station: { position: station.position, radius: 1e-3 },
    };
    expect(
      sunGlareAlpha({
        viewpoint: shadow,
        viewForward: normalizeVec(sub(SUN, shadow)),
        shipPosition: shadow,
        layout: noStation,
        filter: PLAYER_SUN_GLARE_FILTER,
        stationBox: undefined,
      }),
    ).toBeGreaterThan(0);
  });
});

describe("insideAtmosphereFraction: Oolite's chain from geometry (OOPlanetEntity.m:513-568, PlayerEntity.m:2342-2351)", () => {
  // The ship and the viewpoint on the planet's sunward side at altitude h:
  // the fraction is 1 - h / 5000 while the air resistance 1 - h / 5000 is
  // above 0.01 and the viewpoint is inside the 5000 m mesosphere.
  const towardSun = normalizeVec(sub(SUN, layout.planet.position));
  function at(altitude: number): Vec3 {
    return add(
      layout.planet.position,
      scale(towardSun, layout.planet.radius + altitude),
    );
  }
  function fraction(altitude: number): number {
    const point = at(altitude);
    return insideAtmosphereFraction({
      viewpoint: point,
      shipPosition: point,
      layout,
    });
  }

  it("is 1 - h / 5000 inside the mesosphere", () => {
    expect(fraction(1000)).toBeCloseTo(0.8, 9);
    expect(fraction(4900)).toBeCloseTo(0.02, 9);
  });

  it("is 0 where the air resistance is not above 0.01 or the viewpoint is outside 5000 m", () => {
    expect(fraction(4960)).toBe(0);
    expect(fraction(6000)).toBe(0);
  });

  it("is 1 inside the planet, so no glare is drawn there", () => {
    expect(fraction(-100)).toBe(1);
    const inside = at(-100);
    expect(
      sunGlareAlpha({
        viewpoint: inside,
        viewForward: normalizeVec(sub(SUN, inside)),
        shipPosition: inside,
        layout,
        filter: PLAYER_SUN_GLARE_FILTER,
        stationBox: undefined,
      }),
    ).toBe(0);
  });

  it("leaves 0.2 of the glare 1000 m above the sunward surface", () => {
    // 0.2 x 0.03 x 0.0085, with the sun centred and the distance factor 1.
    const point = at(1000);
    expectRelative(
      sunGlareAlpha({
        viewpoint: point,
        viewForward: normalizeVec(sub(SUN, point)),
        shipPosition: point,
        layout,
        filter: PLAYER_SUN_GLARE_FILTER,
        stationBox: undefined,
      }),
      5.1e-5,
    );
  });
});

// Helpers

const LIGHT = {
  position: [0, 0, 1],
  size: 1,
  frequency: 0.5,
  phase: 0,
  brightFraction: 0.5,
  colors: [[1, 1, 1]],
};

/** A model with one box mesh per name and `flashers` in its scene extras. */
function model(names: readonly string[], flashers: object = {}): GLTF {
  const scene = new THREE.Group();
  scene.userData = { oolite: { flashers } };
  for (const name of names) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial(),
    );
    mesh.name = name;
    scene.add(mesh);
  }
  return { scene } as unknown as GLTF;
}

/**
 * The scene's opaque draws, first to last: Three sorts them by `renderOrder`
 * and then by material id (`painterSortStable`, `WebGLRenderLists.js`). A
 * group's own order, which Three compares first, is 0 throughout (the glares'
 * draw-order test above).
 */
function opaqueDrawOrder(
  scene: THREE.Scene,
): { readonly name: string; readonly depthWrite: boolean }[] {
  const draws: {
    readonly name: string;
    readonly renderOrder: number;
    readonly materialId: number;
    readonly depthWrite: boolean;
  }[] = [];
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) {
      return;
    }
    const materials: unknown[] = [object.material].flat();
    for (const material of materials) {
      if (!(material instanceof THREE.Material) || material.transparent) {
        continue;
      }
      draws.push({
        name: object.name,
        renderOrder: object.renderOrder,
        materialId: material.id,
        depthWrite: material.depthWrite,
      });
    }
  });
  return draws.sort(
    (a, b) => a.renderOrder - b.renderOrder || a.materialId - b.materialId,
  );
}

/** The compiled galaxy-0 system with that id. */
function systemOf(id: string): System {
  const found = z
    .array(SystemSchema)
    .parse(
      JSON.parse(
        readFileSync(
          new URL(
            "../../src/content/generated/systems/g0.json",
            import.meta.url,
          ),
          "utf8",
        ),
      ),
    )
    .find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`no system ${id} in galaxy 0`);
  return found;
}

/** A system's scene at High from the real bodies, over synthetic models. */
function builtScene(system: System, layout: SystemLayout) {
  const record = stationRecord(system.station);
  const station = model(
    record.nodes.map((node) => node.name),
    { [record.shipKey]: [LIGHT] },
  );
  const cobra = model(["cobra-hull"]);
  const buoy = model(["hull", "core"], {
    buoy: [LIGHT],
    "buoy-witchpoint": [LIGHT],
  });
  const assets: Pick<AssetCache, "station" | "cobra" | "buoy"> = {
    station: () => station,
    cobra: () => cobra,
    buoy: () => buoy,
  };
  return createSystemScene(
    layout,
    assets as AssetCache,
    system,
    {
      nebulae: (count, seed) =>
        createNebulae(count, seed, "/", () => new THREE.Texture()),
    },
    "high",
  );
}
