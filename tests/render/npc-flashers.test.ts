// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The police Vipers' flashers (plan 25-17, AI-05; FIDELITY E-225).
 *
 * Node only, no WebGL context: the layer is one `THREE.Mesh` over an
 * `InstancedBufferGeometry`, and what the GPU would draw is the geometry's
 * instance count and its per-instance attributes (`aOffset`, the light's
 * camera-relative centre; `aSize`; `aTint`, colour x brightness x fade). The
 * rows prove what the browser spec relies on: one mesh for every lit ship,
 * lights only for a ship whose contact says its lamps are lit, each light at
 * its place on the hull, and Oolite's blink and colour from the shared
 * functions of `flashers.ts`.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";

import {
  flasherBrightness,
  flasherColourIndex,
  flasherDistanceFade,
  readFlasherList,
} from "../../src/render/bodies/flashers.js";
import type { FlasherLight } from "../../src/render/bodies/flashers.js";
import {
  createNpcFlashers,
  NPC_FLASHER_CAPACITY,
} from "../../src/render/bodies/npc-flashers.js";
import type { Vec3 } from "../../src/sim/math.js";
import type { NpcContact } from "../../src/sim/world/contacts.js";

/** The scene extras of a committed GLB (header, then the JSON chunk). */
function committedSceneExtras(path: string): unknown {
  const bytes = readFileSync(path);
  const length = bytes.readUInt32LE(12);
  const json: unknown = JSON.parse(
    bytes.subarray(20, 20 + length).toString("utf8"),
  );
  const scenes: unknown =
    typeof json === "object" && json !== null
      ? Reflect.get(json, "scenes")
      : undefined;
  const scene: unknown = Array.isArray(scenes) ? scenes[0] : undefined;
  return typeof scene === "object" && scene !== null
    ? Reflect.get(scene, "extras")
    : undefined;
}

/** A stand-in for a loaded model: a scene whose userData is the extras. */
function gltfWithExtras(extras: unknown): GLTF {
  const scene = new THREE.Group();
  scene.userData = typeof extras === "object" && extras !== null ? extras : {};
  return { scene } as unknown as GLTF;
}

/** The committed Viper model as `GLTFLoader` would hand it over. */
const VIPER = gltfWithExtras(committedSceneExtras("public/models/viper.glb"));
const VIPER_LIGHTS = readFlasherList(VIPER, "viper", "viper model");

/** A hull with no light list (a trader). */
const ADDER = gltfWithExtras({});

const IDENTITY = { w: 1, x: 0, y: 0, z: 0 };
/** A quarter turn about +y: (x, y, z) goes to (z, y, -x). */
const QUARTER_Y = { w: Math.SQRT1_2, x: 0, y: Math.SQRT1_2, z: 0 };

function contact(
  position: Vec3,
  options: {
    readonly specKey?: string;
    readonly orientation?: NpcContact["orientation"];
    readonly lights?: boolean;
  } = {},
): NpcContact {
  return {
    position,
    orientation: options.orientation ?? IDENTITY,
    radius: 30,
    specKey: options.specKey ?? "viper",
    kind: "police",
    ...(options.lights === false ? {} : { lights: true as const }),
  };
}

const MODELS: ReadonlyMap<string, GLTF> = new Map([
  ["viper", VIPER],
  ["adder", ADDER],
]);

const ORIGIN = { x: 0, y: 0, z: 0 };

/** Instance `index` of a per-instance attribute, as a plain triple. */
function triple(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  index: number,
): [number, number, number] {
  return [attribute.getX(index), attribute.getY(index), attribute.getZ(index)];
}

/** The light's centre on a hull at `position` turned by `orientation`, camera-relative. */
function expectedCentre(
  light: FlasherLight,
  position: Vec3,
  orientation: NpcContact["orientation"],
  camera: Vec3,
): [number, number, number] {
  const local = new THREE.Vector3(...light.position).applyQuaternion(
    new THREE.Quaternion(
      orientation.x,
      orientation.y,
      orientation.z,
      orientation.w,
    ),
  );
  return [
    position.x - camera.x + local.x,
    position.y - camera.y + local.y,
    position.z - camera.z + local.z,
  ];
}

describe("createNpcFlashers (plan 25-17)", () => {
  it("reads eight lights from the committed Viper model", () => {
    expect(VIPER_LIGHTS).toHaveLength(8);
  });

  it("starts hidden with nothing drawn", () => {
    const layer = createNpcFlashers();
    expect(layer.count).toBe(0);
    expect(layer.mesh.visible).toBe(false);
    expect(layer.mesh.geometry.instanceCount).toBe(0);
  });

  it("draws a lit Viper's eight lights at their places on the hull, camera-relative", () => {
    const layer = createNpcFlashers();
    const position = { x: 500, y: -200, z: 1_000 };
    const camera = { x: 100, y: 50, z: -300 };
    layer.update(
      [contact(position, { orientation: QUARTER_Y })],
      camera,
      MODELS,
      0,
    );

    expect(layer.count).toBe(8);
    expect(layer.mesh.visible).toBe(true);
    expect(layer.mesh.geometry.instanceCount).toBe(8);
    const offsets = layer.mesh.geometry.getAttribute("aOffset");
    const sizes = layer.mesh.geometry.getAttribute("aSize");
    VIPER_LIGHTS.forEach((light, index) => {
      const centre = expectedCentre(light, position, QUARTER_Y, camera);
      const drawn = triple(offsets, index);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(drawn[axis]).toBeCloseTo(centre[axis] ?? Number.NaN, 3);
      }
      expect(sizes.getX(index)).toBe(6);
    });
    // The quarter turn takes the first light, (-21.88, 0, 20.63) on the hull,
    // to (20.63, 0, 21.88) from the ship.
    const first = triple(offsets, 0);
    expect(first[0]).toBeCloseTo(400 + 20.63, 3);
    expect(first[2]).toBeCloseTo(1_300 + 21.88, 3);
  });

  it("draws nothing for a Viper whose lamps are dark", () => {
    const layer = createNpcFlashers();
    layer.update(
      [contact({ x: 100, y: 0, z: 0 }, { lights: false })],
      ORIGIN,
      MODELS,
      0,
    );
    expect(layer.count).toBe(0);
    expect(layer.mesh.visible).toBe(false);
    expect(layer.mesh.geometry.instanceCount).toBe(0);
  });

  it("puts the lights out when the ship's lamps go dark", () => {
    const layer = createNpcFlashers();
    const at = { x: 100, y: 0, z: 0 };
    layer.update([contact(at)], ORIGIN, MODELS, 0);
    expect(layer.count).toBe(8);
    layer.update([contact(at, { lights: false })], ORIGIN, MODELS, 0.1);
    expect(layer.count).toBe(0);
    expect(layer.mesh.visible).toBe(false);
  });

  it("draws nothing for a lit ship whose model has no list or has not arrived", () => {
    const layer = createNpcFlashers();
    layer.update(
      [
        contact({ x: 100, y: 0, z: 0 }, { specKey: "adder" }),
        contact({ x: 200, y: 0, z: 0 }, { specKey: "viper-pursuit" }),
      ],
      ORIGIN,
      MODELS,
      0,
    );
    expect(layer.count).toBe(0);
    expect(layer.mesh.visible).toBe(false);
  });

  it("draws a model's lights once it arrives", () => {
    const layer = createNpcFlashers();
    const lit = [contact({ x: 100, y: 0, z: 0 })];
    layer.update(lit, ORIGIN, new Map(), 0);
    expect(layer.count).toBe(0);
    layer.update(lit, ORIGIN, MODELS, 0);
    expect(layer.count).toBe(8);
  });

  it.each([0, 0.13, 0.37, 1.9, 12.345])(
    "tints each light at %f s with the shared blink, colour and fade",
    (seconds) => {
      const layer = createNpcFlashers();
      const position = { x: 3_000, y: 400, z: -2_000 };
      layer.update([contact(position)], ORIGIN, MODELS, seconds);
      const tint = layer.mesh.geometry.getAttribute("aTint");
      const distanceSquared =
        position.x * position.x +
        position.y * position.y +
        position.z * position.z;
      VIPER_LIGHTS.forEach((light, index) => {
        const colour = light.colors[
          flasherColourIndex(light, seconds, light.colors.length)
        ] ?? [0, 0, 0];
        const gain =
          Math.min(Math.max(flasherBrightness(light, seconds), 0), 1) *
          flasherDistanceFade(light.size, distanceSquared);
        const drawn = triple(tint, index);
        for (let axis = 0; axis < 3; axis += 1) {
          expect(drawn[axis]).toBeCloseTo((colour[axis] ?? 0) * gain, 6);
        }
      });
    },
  );

  it("draws the lights of every lit ship in the one mesh", () => {
    const layer = createNpcFlashers();
    layer.update(
      [
        contact({ x: 100, y: 0, z: 0 }),
        contact({ x: 200, y: 0, z: 0 }, { lights: false }),
        contact({ x: 300, y: 0, z: 0 }),
      ],
      ORIGIN,
      MODELS,
      0,
    );
    expect(layer.count).toBe(16);
    expect(layer.mesh.geometry.instanceCount).toBe(16);
  });
});

describe("createNpcFlashers at scale and distance (plan 25-17)", () => {
  it("should draw twenty lit Vipers as 160 lights of the one mesh", () => {
    // Arrange
    const layer = createNpcFlashers();
    const mesh = layer.mesh;
    const fleet = Array.from({ length: 20 }, (_, index) =>
      contact({ x: 100 * (index + 1), y: 0, z: 0 }),
    );

    // Act
    layer.update(fleet, ORIGIN, MODELS, 0);

    // Assert
    expect(layer.mesh).toBe(mesh);
    expect(layer.count).toBe(160);
    expect(mesh.geometry.instanceCount).toBe(160);
  });

  it("should cap the lights at the capacity and drop the farthest ships, never throwing", () => {
    // Arrange: 300 lit Vipers listed farthest first, 10 m apart.
    const layer = createNpcFlashers();
    const fleet = Array.from({ length: 300 }, (_, index) =>
      contact({ x: 10 * (300 - index), y: 0, z: 0 }),
    );

    // Act
    layer.update(fleet, ORIGIN, MODELS, 0);

    // Assert: the 256 nearest ships, 2,048 lights, and no light of the 44
    // farthest (from 2,570 m out, whose lamps reach at most 2,548 m).
    expect(NPC_FLASHER_CAPACITY).toBe(256 * 8);
    expect(layer.count).toBe(NPC_FLASHER_CAPACITY);
    const offsets = layer.mesh.geometry.getAttribute("aOffset");
    let farthest = 0;
    for (let index = 0; index < layer.count; index += 1) {
      farthest = Math.max(farthest, offsets.getX(index));
    }
    expect(farthest).toBeLessThan(2_560 + 25);
    expect(farthest).toBeGreaterThan(2_560 - 25);
  });

  it("should keep every light within a millimetre of its place on the hull 1,000 km from the origin", () => {
    fc.assert(
      fc.property(
        unitVector(),
        unitVector(),
        fc.double({ min: 20, max: 100, noNaN: true }),
        unitQuaternion(),
        fc.double({ min: 0, max: 100, noNaN: true }),
        (direction, away, gap, orientation, seconds) => {
          // Arrange: the ship 1,000 km out, the camera up to 100 m from it.
          const layer = createNpcFlashers();
          const position = {
            x: direction.x * 1_000_000,
            y: direction.y * 1_000_000,
            z: direction.z * 1_000_000,
          };
          const camera = {
            x: position.x + away.x * gap,
            y: position.y + away.y * gap,
            z: position.z + away.z * gap,
          };

          // Act
          layer.update(
            [contact(position, { orientation })],
            camera,
            MODELS,
            seconds,
          );

          // Assert
          const offsets = layer.mesh.geometry.getAttribute("aOffset");
          VIPER_LIGHTS.forEach((light, index) => {
            const centre = expectedCentre(light, position, orientation, camera);
            const drawn = triple(offsets, index);
            const error = Math.hypot(
              drawn[0] - centre[0],
              drawn[1] - centre[1],
              drawn[2] - centre[2],
            );
            expect(error).toBeLessThan(0.001);
          });
        },
      ),
      { numRuns: 200 },
    );
  });

  it("should put out a size-6 light 13.5 km away and hide the mesh when no light is left", () => {
    // Arrange
    const layer = createNpcFlashers();
    const far = contact({ x: 13_500, y: 0, z: 0 });

    // Act
    layer.update([far], ORIGIN, MODELS, 0);

    // Assert
    expect(flasherDistanceFade(6, 13_500 * 13_500)).toBe(0);
    expect(layer.count).toBe(0);
    expect(layer.mesh.visible).toBe(false);
  });

  it("should fade each ship by its own distance", () => {
    // Arrange
    const layer = createNpcFlashers();
    const near = { x: 0, y: 0, z: 2_000 };

    // Act
    layer.update(
      [contact({ x: 13_500, y: 0, z: 0 }), contact(near)],
      ORIGIN,
      MODELS,
      0,
    );

    // Assert: only the near Viper's eight, faded by its own 2 km.
    expect(layer.count).toBe(8);
    const offsets = layer.mesh.geometry.getAttribute("aOffset");
    for (let index = 0; index < 8; index += 1) {
      expect(offsets.getZ(index)).toBeGreaterThan(1_900);
    }
    const tint = layer.mesh.geometry.getAttribute("aTint");
    const light = VIPER_LIGHTS[0];
    if (light === undefined) throw new Error("no light");
    const gain =
      Math.min(Math.max(flasherBrightness(light, 0), 0), 1) *
      flasherDistanceFade(6, 2_000 * 2_000);
    expect(tint.getX(0)).toBeCloseTo((light.colors[0]?.[0] ?? 0) * gain, 6);
  });

  it("should refuse a malformed light list by name once and draw that hull without lights", () => {
    // Arrange
    const errors = vi.spyOn(console, "error").mockImplementation(() => {
      // The refusal is the subject; keep the run's output clean.
    });
    const broken = gltfWithExtras({
      oolite: { flashers: { viper: [{ position: [0, 0, 0], size: -1 }] } },
    });
    const layer = createNpcFlashers();
    const models = new Map([["viper", broken]]);

    try {
      // Act
      layer.update([contact({ x: 100, y: 0, z: 0 })], ORIGIN, models, 0);
      layer.update([contact({ x: 100, y: 0, z: 0 })], ORIGIN, models, 0.1);

      // Assert
      expect(layer.count).toBe(0);
      expect(errors).toHaveBeenCalledTimes(1);
      expect(String(errors.mock.calls[0]?.[1])).toMatch(/"viper"/);
    } finally {
      errors.mockRestore();
    }
  });

  it("should free its geometry and material once, and draw nothing after", () => {
    // Arrange
    const layer = createNpcFlashers();
    let geometries = 0;
    let materials = 0;
    layer.mesh.geometry.addEventListener("dispose", () => {
      geometries += 1;
    });
    layer.mesh.material.addEventListener("dispose", () => {
      materials += 1;
    });

    // Act
    layer.dispose();
    layer.dispose();
    layer.update([contact({ x: 100, y: 0, z: 0 })], ORIGIN, MODELS, 0);

    // Assert
    expect(geometries).toBe(1);
    expect(materials).toBe(1);
    expect(layer.count).toBe(0);
  });
});

// Helpers

/** A unit vector, from three normal-ish components. */
function unitVector(): fc.Arbitrary<Vec3> {
  return fc
    .tuple(
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
    )
    .filter(([x, y, z]) => Math.hypot(x, y, z) > 0.1)
    .map(([x, y, z]) => {
      const length = Math.hypot(x, y, z);
      return { x: x / length, y: y / length, z: z / length };
    });
}

/** A unit quaternion. */
function unitQuaternion(): fc.Arbitrary<NpcContact["orientation"]> {
  return fc
    .tuple(
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
    )
    .filter(([w, x, y, z]) => Math.hypot(w, x, y, z) > 0.1)
    .map(([w, x, y, z]) => {
      const length = Math.hypot(w, x, y, z);
      return { w: w / length, x: x / length, y: y / length, z: z / length };
    });
}
