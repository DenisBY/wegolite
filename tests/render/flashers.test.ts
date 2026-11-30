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

import { readFlasherList } from "../../src/render/bodies/flashers.js";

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
