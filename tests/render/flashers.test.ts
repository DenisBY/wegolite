// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shared flasher reader (Phase 22.3, WORLD-26).
 *
 * The committed station GLBs are read as the runtime sees them: their scene
 * extras become the `userData` of a stand-in for the loaded model, as
 * `GLTFLoader` puts them there, and the reader must return the lights the
 * content build compiled from `shipdata.plist`.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";

import {
  createFlasherBatch,
  flasherBrightness,
  flasherDistanceFade,
  hasFlasherList,
  readFlasherList,
} from "../../src/render/bodies/flashers.js";
import type { FlasherLight } from "../../src/render/bodies/flashers.js";

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK_TYPE = 0x4e4f534a;

/**
 * The scene extras of a committed GLB: the 12-byte header, then chunk 0, which
 * must be the JSON chunk.
 */
function committedSceneExtras(path: string): unknown {
  const bytes = readFileSync(path);
  expect(bytes.readUInt32LE(0)).toBe(GLB_MAGIC);
  const jsonLength = bytes.readUInt32LE(12);
  expect(bytes.readUInt32LE(16)).toBe(JSON_CHUNK_TYPE);
  const json: unknown = JSON.parse(
    bytes.subarray(20, 20 + jsonLength).toString("utf8"),
  );
  const scenes =
    typeof json === "object" && json !== null && "scenes" in json
      ? json.scenes
      : undefined;
  const scene: unknown = Array.isArray(scenes) ? scenes[0] : undefined;
  return typeof scene === "object" && scene !== null && "extras" in scene
    ? scene.extras
    : undefined;
}

/** A stand-in for the loaded model: a scene whose userData is the extras. */
function gltfWithExtras(extras: unknown): GLTF {
  const scene = new THREE.Group();
  scene.userData = typeof extras === "object" && extras !== null ? extras : {};
  return { scene } as unknown as GLTF;
}

describe("readFlasherList on the committed station models", () => {
  it("reads the Coriolis station's 14 lights through the scene extras", () => {
    const gltf = gltfWithExtras(
      committedSceneExtras("public/models/coriolis.glb"),
    );
    const lights = readFlasherList(
      gltf,
      "coriolis-station",
      "coriolis station model",
    );
    expect(lights).toHaveLength(14);
    // The first flasher of `oolite_template_coriolis-station` in
    // shipdata.plist: position "0 110 475", hue 60, frequency 1, phase -0.5,
    // size 10; z negated, HSB(60, 0.75, 1), Oolite's bright fraction 0.5.
    expect(lights[0]).toEqual({
      position: [0, 110, -475],
      size: 10,
      frequency: 1,
      phase: -0.5,
      brightFraction: 0.5,
      colors: [[1, 1, 0.25]],
    });
  });
});

const LABEL = "coriolis station model";
const KEY = "coriolis-station";

/** A light that passes every check, as the build writes one. */
const VALID_LIGHT = {
  position: [0, 110, -475],
  size: 10,
  frequency: 1,
  phase: -0.5,
  brightFraction: 0.5,
  colors: [[1, 1, 0.25]],
};

function gltfWithFlashers(flashers: unknown): GLTF {
  return gltfWithExtras({ oolite: { flashers } });
}

describe("readFlasherList refusals", () => {
  it.each([
    ["no oolite.flashers in the scene extras", gltfWithExtras({})],
    [
      "a list under another key only",
      gltfWithFlashers({ "dodecahedron-station": [VALID_LIGHT] }),
    ],
    ["an empty list", gltfWithFlashers({ [KEY]: [] })],
  ])("throws by name for %s", (_label, gltf) => {
    expect(() => readFlasherList(gltf, KEY, LABEL)).toThrow(
      new Error(
        'Wegolite: the coriolis station model carries no flasher lights for "coriolis-station".',
      ),
    );
  });

  it("throws by name for 33 lights, one more than MAX_FLASHERS", () => {
    const gltf = gltfWithFlashers({
      [KEY]: Array.from({ length: 33 }, () => VALID_LIGHT),
    });
    expect(() => readFlasherList(gltf, KEY, LABEL)).toThrow(
      new Error(
        'Wegolite: the coriolis station model carries 33 flasher lights for "coriolis-station", more than 32.',
      ),
    );
  });

  it("accepts exactly 32 valid lights", () => {
    const gltf = gltfWithFlashers({
      [KEY]: Array.from({ length: 32 }, () => VALID_LIGHT),
    });
    expect(readFlasherList(gltf, KEY, LABEL)).toHaveLength(32);
  });

  it.each([
    ["a size of 0", { size: 0 }],
    ["a NaN phase", { phase: Number.NaN }],
    ["a bright fraction of 0", { brightFraction: 0 }],
    ["a bright fraction of 1", { brightFraction: 1 }],
    ["an empty colour list", { colors: [] }],
    ["a colour of two components", { colors: [[1, 1]] }],
  ])("throws by name for %s", (_label, fields) => {
    const gltf = gltfWithFlashers({
      [KEY]: [VALID_LIGHT, { ...VALID_LIGHT, ...fields }],
    });
    expect(() => readFlasherList(gltf, KEY, LABEL)).toThrow(
      new Error(
        'Wegolite: flasher 1 of "coriolis-station" in the coriolis station model is malformed.',
      ),
    );
  });
});

describe("hasFlasherList", () => {
  it("is false for scene extras without the key", () => {
    expect(hasFlasherList(gltfWithExtras({}), KEY)).toBe(false);
    expect(
      hasFlasherList(gltfWithFlashers({ "dodecahedron-station": [] }), KEY),
    ).toBe(false);
  });

  it("is true for a present but malformed list, which the reader refuses", () => {
    const gltf = gltfWithFlashers({ [KEY]: [{ size: 0 }] });
    expect(hasFlasherList(gltf, KEY)).toBe(true);
    expect(() => readFlasherList(gltf, KEY, LABEL)).toThrow(/malformed/);
  });
});

/** The committed Coriolis GLB's 14 lights, as the runtime reads them. */
function coriolisLights(): FlasherLight[] {
  return readFlasherList(
    gltfWithExtras(committedSceneExtras("public/models/coriolis.glb")),
    KEY,
    LABEL,
  );
}

/** A steady-colour light whose wave peaks at t = 0.25 (phase 0). */
const PEAK_AT_QUARTER: FlasherLight = {
  position: [0, 0, 0],
  size: 10,
  frequency: 1,
  phase: 0,
  brightFraction: 0.5,
  colors: [[1, 1, 0.25]],
};

function tintOf(
  batch: ReturnType<typeof createFlasherBatch>,
  index: number,
): [number, number, number] {
  const tint = batch.mesh.geometry.getAttribute("aTint");
  return [tint.getX(index), tint.getY(index), tint.getZ(index)];
}

describe("flasherDistanceFade (OOLightParticleEntity.m)", () => {
  it("is 1 at the station, about 0 at the size-10 no-draw distance and 0.728 at 10 km", () => {
    expect(flasherDistanceFade(10, 0)).toBe(1);
    // no_draw_distance = 5^sqrt2 x 1024^2 x 36 = 3.6765e8 m^2 (19.17 km).
    expect(flasherDistanceFade(10, 3.67e8)).toBeGreaterThanOrEqual(0);
    expect(flasherDistanceFade(10, 3.67e8)).toBeLessThan(0.01);
    const tenKm = flasherDistanceFade(10, 1e8);
    expect(tenKm).toBeGreaterThan(0.72);
    expect(tenKm).toBeLessThan(0.74);
    expect(flasherDistanceFade(10, 4e8)).toBe(0);
  });
});

describe("createFlasherBatch (Phase 22.3, WORLD-26)", () => {
  it("writes Oolite's raw colour times brightness into each instance's tint", () => {
    const fractional: FlasherLight = { ...PEAK_AT_QUARTER, phase: 0.1 };
    const batch = createFlasherBatch([PEAK_AT_QUARTER, fractional], "test");
    batch.update(0.25, 0);
    // Full brightness, no fade: the colour itself, no sRGB step.
    expect(tintOf(batch, 0)).toEqual([1, 1, 0.25]);
    // A brightness between 0 and 1 scales every channel; the attribute holds
    // 32-bit floats.
    const brightness = flasherBrightness(fractional, 0.25);
    expect(brightness).toBeGreaterThan(0.1);
    expect(brightness).toBeLessThan(0.99);
    const [red, green, blue] = tintOf(batch, 1);
    expect(red).toBeCloseTo(Math.fround(1 * brightness), 9);
    expect(green).toBeCloseTo(Math.fround(1 * brightness), 9);
    expect(blue).toBeCloseTo(Math.fround(0.25 * brightness), 9);
    batch.dispose();
  });

  it("is tone-mapped with both output chunks, additive and without depth writes", () => {
    const batch = createFlasherBatch([PEAK_AT_QUARTER], "test");
    const material = batch.mesh.material;
    expect(material.toneMapped).toBe(true);
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.depthWrite).toBe(false);
    expect(material.depthTest).toBe(true);
    // Without both chunks `toneMapped` does nothing on a ShaderMaterial.
    expect(material.fragmentShader).toContain(
      "#include <tonemapping_fragment>",
    );
    expect(material.fragmentShader).toContain("#include <colorspace_fragment>");
    batch.dispose();
  });

  it("uploads nothing when the time and the distance are unchanged", () => {
    const batch = createFlasherBatch([PEAK_AT_QUARTER], "test");
    const tint = batch.mesh.geometry.getAttribute("aTint");
    if (!(tint instanceof THREE.BufferAttribute)) {
      throw new Error("aTint is not a buffer attribute");
    }
    batch.update(0.25, 0);
    const version = tint.version;
    batch.update(0.25, 0);
    expect(tint.version).toBe(version);
    batch.update(0.3, 0);
    expect(tint.version).toBeGreaterThan(version);
    batch.dispose();
  });

  it("draws each quad half its size towards the viewer along the view axis", () => {
    // Three's camera looks along -z: a light of size 10 at view-space
    // (0, 0, -100) is drawn at (0, 0, -95), nearer the camera. The statement
    // below encodes that; a shader with the opposite sign fails this case.
    const batch = createFlasherBatch([PEAK_AT_QUARTER], "test");
    const shader = batch.mesh.material.vertexShader;
    expect(shader).toContain("#define FLASHER_VIEW_OFFSET_FACTOR 0.5");
    expect(shader).toContain("centre.z += aSize * FLASHER_VIEW_OFFSET_FACTOR;");
    batch.dispose();
  });

  it("hides the batch past the no-draw distance and shows it inside", () => {
    const batch = createFlasherBatch(coriolisLights(), "test");
    batch.update(0, 4e8);
    expect(batch.mesh.visible).toBe(false);
    batch.update(0, 1e8);
    expect(batch.mesh.visible).toBe(true);
    batch.dispose();
  });

  it("keeps every instance and zeroes only the faded tints when some lights fade out", () => {
    // Every other light of the Coriolis list at size 40, whose no-draw
    // distance is far beyond 20 km; the size-10 lights fade out there.
    const lights = coriolisLights().map((light, index) =>
      index % 2 === 1 ? { ...light, size: 40 } : light,
    );
    const batch = createFlasherBatch(lights, "test");
    batch.update(0, 4e8);
    expect(batch.mesh.visible).toBe(true);
    expect(batch.mesh.geometry.instanceCount).toBe(14);
    let lit = 0;
    for (const index of lights.keys()) {
      const tint = tintOf(batch, index);
      if (index % 2 === 0) expect(tint).toEqual([0, 0, 0]);
      else lit += tint[0] + tint[1] + tint[2];
    }
    expect(lit).toBeGreaterThan(0);
    batch.dispose();
  });

  it("bounds the Coriolis batch by its farthest light plus twice its size", () => {
    const batch = createFlasherBatch(coriolisLights(), "test");
    // |(0, 110, -475)| + 2 x 10 = 487.57 + 20, worked by hand.
    expect(batch.mesh.geometry.boundingSphere?.radius).toBeCloseTo(507.57, 2);
    expect(batch.mesh.geometry.boundingSphere?.center.toArray()).toEqual([
      0, 0, 0,
    ]);
    batch.dispose();
  });

  it("stays in view while the station centre is outside the frustum and an outer light inside", () => {
    const batch = createFlasherBatch(coriolisLights(), "test");
    expect(batch.mesh).not.toBeInstanceOf(THREE.InstancedMesh);
    const camera = new THREE.PerspectiveCamera(60, 1, 1, 1e6);
    camera.updateMatrixWorld();
    // The station 1 km ahead and 700 m to the right: outside the 30-degree
    // half-angle (577 m at that depth). The light at (0, 110, -475) lies at
    // depth 1475 m, where the half-width is 851 m, so it is inside.
    batch.mesh.position.set(700, 0, -1000);
    batch.mesh.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    expect(frustum.containsPoint(new THREE.Vector3(700, 0, -1000))).toBe(false);
    expect(frustum.containsPoint(new THREE.Vector3(700, 110, -1475))).toBe(
      true,
    );
    expect(frustum.intersectsObject(batch.mesh)).toBe(true);
    batch.dispose();
  });

  it("frees its geometry and material", () => {
    const batch = createFlasherBatch([PEAK_AT_QUARTER], "test");
    let geometryFreed = 0;
    let materialFreed = 0;
    batch.mesh.geometry.addEventListener("dispose", () => {
      geometryFreed += 1;
    });
    batch.mesh.material.addEventListener("dispose", () => {
      materialFreed += 1;
    });
    batch.dispose();
    expect(geometryFreed).toBe(1);
    expect(materialFreed).toBe(1);
  });
});
