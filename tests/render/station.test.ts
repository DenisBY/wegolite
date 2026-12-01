// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Coriolis assembly contract (WORLD-02, Pitfall 2, T-3-06).
 *
 * Two independent readers:
 *
 * - the committed GLB's own JSON chunk, read in Node, proves the asset still
 *   carries the four node names, the dock translation at local `-500.2561` and
 *   the 500 m x/y half-extent. The z extent (which includes the dock tunnel) is
 *   deliberately **not** the collision radius;
 * - a synthetic four-node graph proves the factory's assembly rules — the dock
 *   transform is untouched, the hull carries polygonOffset 1/1, renderOrder is
 *   hull -> faceplate -> tris -> dock, and every node keeps depth writes.
 *
 * The source scan pins the two rules that a behaviour test cannot see on a
 * clone: `polygonOffset` must be present and `lookAt(` must be absent (it aims
 * local +Z at the target and would put the dock on the far side).
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it, vi } from "vitest";

import { STATION_KINDS, stationRecord } from "../../src/content/stations.js";
import type { StationKind } from "../../src/content/stations.js";
import type { System } from "../../src/content/types.js";
import { createAssetCache } from "../../src/render/asset-cache.js";
import {
  cloneMaterials,
  createStation,
} from "../../src/render/bodies/station.js";
import type { StationBody } from "../../src/render/bodies/station.js";
import { isMesh, meshMaterials } from "../../src/render/mesh.js";
import {
  applySpecularTintHook,
  hasSpecularTintHook,
} from "../../src/render/specular-tint.js";
import { axisAngle, mul } from "../../src/sim/math.js";
import { deriveSystemLayout } from "../../src/sim/world/layout.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { laveFixture } from "../helpers/lave.js";
import { stationSpecOf } from "../helpers/stations.js";

const { layout } = laveFixture();

const stationSource = readFileSync(
  new URL("../../src/render/bodies/station.ts", import.meta.url),
  "utf8",
);

interface GlbAccessor {
  readonly count: number;
  readonly min?: readonly number[];
  readonly max?: readonly number[];
}

interface GlbPrimitive {
  readonly attributes: { readonly POSITION?: number };
  readonly material?: number;
}

interface GlbMaterialExtras {
  readonly oolite?: {
    readonly emissionModulateColorNormalized?: readonly number[];
  };
}

interface GlbMaterial {
  readonly name?: string;
  readonly extras?: GlbMaterialExtras;
}

interface GlbMesh {
  readonly primitives: readonly GlbPrimitive[];
}

interface GlbNode {
  readonly name?: string;
  readonly mesh?: number;
  readonly translation?: readonly number[];
}

interface GlbJson {
  readonly scenes?: readonly { readonly extras?: Record<string, unknown> }[];
  readonly nodes: readonly GlbNode[];
  readonly meshes: readonly GlbMesh[];
  readonly accessors: readonly GlbAccessor[];
  readonly materials?: readonly GlbMaterial[];
}

function readGlbJson(file = "coriolis.glb"): GlbJson {
  const bytes = readFileSync(
    new URL(`../../public/models/${file}`, import.meta.url),
  );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const text = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength));
  return JSON.parse(text.replace(/ +$/, "")) as GlbJson;
}

function positionAccessor(
  json: GlbJson,
  meshIndex: number,
): GlbAccessor | undefined {
  const primitive = json.meshes[meshIndex]?.primitives[0];
  const accessorIndex = primitive?.attributes.POSITION;
  if (accessorIndex === undefined) return undefined;
  return json.accessors[accessorIndex];
}

function syntheticCoriolis(
  emissive: ReadonlyMap<string, readonly number[]> = new Map(),
): GLTF {
  const scene = new THREE.Group();
  for (const name of ["hull", "faceplate", "tris", "dock"]) {
    const material = new THREE.MeshStandardMaterial();
    const triple = emissive.get(name);
    if (triple !== undefined) {
      // Production's path: GLTFLoader copies the GLB `extras` object straight
      // onto `material.userData`, and `Material.clone()` deep-copies it, so
      // setting it on the bare material is exactly what `cloneMaterials` reads.
      material.userData.oolite = {
        emissionModulateColorNormalized: [...triple],
      };
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    mesh.name = name;
    scene.add(mesh);
  }
  return { scene } as unknown as GLTF;
}

/**
 * The synthetic Coriolis as the asset cache hands it to a body: GLTFLoader's
 * shape for the Coriolis (each material has its emission map and
 * `emissiveFactor (1, 1, 1)`), loaded through the cache's one load path, which
 * applies the emission contract. Production builds a station only from a
 * cached model (code review WR-05).
 */
async function cachedCoriolis(
  emissive: ReadonlyMap<string, readonly number[]> = new Map(),
): Promise<GLTF> {
  const model = syntheticCoriolis(emissive);
  model.scene.traverse((object) => {
    if (!isMesh(object)) return;
    const material = object.material as THREE.MeshStandardMaterial;
    material.emissive.setRGB(1, 1, 1);
    material.emissiveMap = new THREE.Texture();
  });
  const cache = createAssetCache("/base/", (url) =>
    url.endsWith("coriolis.glb")
      ? Promise.resolve(model)
      : Promise.reject(new Error(url)),
  );
  return cache.loadStation("coriolis");
}

/** The assembled station's materials, keyed by node name. */
function assembledMaterials(
  station: ReturnType<typeof createStation>,
): Map<string, THREE.MeshStandardMaterial> {
  const byName = new Map<string, THREE.MeshStandardMaterial>();
  station.root.traverse((object) => {
    if (!isMesh(object)) return;
    byName.set(object.name, object.material as THREE.MeshStandardMaterial);
  });
  return byName;
}

/**
 * Resolve a node-name -> authored emissive triple map from the committed GLB by
 * following `node.name -> node.mesh -> mesh.primitives[0].material ->
 * material.extras`, the same chain GLTFLoader walks.
 */
function authoredEmissiveByNode(
  json: GlbJson,
): Map<string, readonly [number, number, number]> {
  const triples = new Map<string, readonly [number, number, number]>();

  for (const node of json.nodes) {
    if (node.name === undefined || node.mesh === undefined) continue;
    const materialIndex = json.meshes[node.mesh]?.primitives[0]?.material;
    if (materialIndex === undefined) continue;
    const triple =
      json.materials?.[materialIndex]?.extras?.oolite
        ?.emissionModulateColorNormalized;
    if (triple === undefined) continue;
    const [red, green, blue] = triple;
    if (red === undefined || green === undefined || blue === undefined)
      continue;
    triples.set(node.name, [red, green, blue]);
  }

  return triples;
}

describe("the committed Coriolis GLB", () => {
  it("keeps the four pinned node names and the dock translation", () => {
    const json = readGlbJson();

    expect(json.nodes.map((node) => node.name)).toEqual([
      "hull",
      "faceplate",
      "tris",
      "dock",
    ]);
    expect(json.nodes[3]?.translation).toEqual([0, 0, -500.2561]);
  });

  it("has a 500 m x/y half-extent", () => {
    const json = readGlbJson();
    const hull = positionAccessor(json, 0);
    if (hull?.min === undefined || hull.max === undefined) {
      throw new Error("the Coriolis hull has no POSITION bounds");
    }

    const halfX = ((hull.max[0] ?? 0) - (hull.min[0] ?? 0)) / 2;
    const halfY = ((hull.max[1] ?? 0) - (hull.min[1] ?? 0)) / 2;

    expect(halfX).toBeCloseTo(500, 2);
    expect(halfY).toBeCloseTo(500, 2);
    // The collision radius is Oolite's (it includes the dock subentity), not
    // the hull half-extent (quick task 261117-k1l).
    expect(layout.station.radius).toBe(779.3702392578125);
  });

  it("has a z extent that includes the dock tunnel and is not the radius", () => {
    const json = readGlbJson();
    const zValues: number[] = [];

    for (const index of json.meshes.keys()) {
      const accessor = positionAccessor(json, index);
      if (accessor?.min === undefined || accessor.max === undefined) continue;
      const node = json.nodes.find((candidate) => candidate.mesh === index);
      const translationZ = node?.translation?.[2] ?? 0;
      zValues.push(
        (accessor.min[2] ?? 0) + translationZ,
        (accessor.max[2] ?? 0) + translationZ,
      );
    }

    const halfZ = (Math.max(...zValues) - Math.min(...zValues)) / 2;
    expect(halfZ).toBeGreaterThan(500.01);
    expect(halfZ).toBeCloseTo(517.15, 2);
  });
});

describe.each(STATION_KINDS)("the committed %s GLB", (kind) => {
  it("holds every record node as a glTF node with exactly one primitive", () => {
    // The render layer settings are applied to one Mesh per record node, which
    // is what GLTFLoader builds for a one-primitive glTF mesh.
    const json = readGlbJson(stationRecord(kind).glb.replace("models/", ""));
    for (const { name } of stationRecord(kind).nodes) {
      const node = json.nodes.find((candidate) => candidate.name === name);
      expect(node, `${name} node`).toBeDefined();
      const mesh =
        node?.mesh === undefined ? undefined : json.meshes[node.mesh];
      expect(mesh?.primitives, `${name} primitives`).toHaveLength(1);
    }
  });
});

describe("the authored Coriolis emissive", () => {
  const BLOCK = [26.474321568627452, 26.59201176470588, 12.866205490196078];
  const DOCK = [0.952, 0.963, 0.8824];
  // Phase 22.3 (E-241): Oolite multiplies the whole fragment, emission
  // included, by its pre-exposure 2.484 (`oolite-default-shader.fragment:509`),
  // so every emissive product below is the authored value times 2.484.
  const PREEXPOSURE = 2.484;

  it("reads the per-material emission modulate triple from the GLB extras", () => {
    const triples = authoredEmissiveByNode(readGlbJson());

    expect(triples.size).toBe(4);
    for (const name of ["hull", "faceplate", "tris"]) {
      const triple = triples.get(name);
      expect(triple, name).toBeDefined();
      for (const [index, expected] of BLOCK.entries()) {
        expect(triple?.[index], `${name}[${String(index)}]`).toBeCloseTo(
          expected ?? 0,
          12,
        );
      }
    }
    const dock = triples.get("dock");
    expect(dock).toBeDefined();
    for (const [index, expected] of DOCK.entries()) {
      expect(dock?.[index], `dock[${String(index)}]`).toBeCloseTo(
        expected ?? 0,
        12,
      );
    }
  });

  it("applies the authored triple per channel on the assembled materials", async () => {
    const triples = authoredEmissiveByNode(readGlbJson());
    const materials = assembledMaterials(
      createStation(layout, await cachedCoriolis(triples)),
    );

    for (const name of ["hull", "faceplate", "tris", "dock"]) {
      const authored = triples.get(name);
      const material = materials.get(name);
      expect(authored, name).toBeDefined();
      expect(material, name).toBeDefined();
      if (authored === undefined || material === undefined) continue;

      const products = [
        material.emissive.r * material.emissiveIntensity,
        material.emissive.g * material.emissiveIntensity,
        material.emissive.b * material.emissiveIntensity,
      ];
      for (const [index, product] of products.entries()) {
        expect(product, `${name}[${String(index)}]`).toBeCloseTo(
          (authored[index] ?? 0) * PREEXPOSURE,
          6,
        );
      }
    }

    // The dock's authored gain is below 1, so it must not bloom; the hull
    // layers carry the ~26x bloom the shipdata authoring intends.
    expect(materials.get("dock")?.emissiveIntensity).toBeCloseTo(
      0.963 * 2.484,
      12,
    );
    expect(materials.get("hull")?.emissiveIntensity).toBeCloseTo(
      (BLOCK[1] ?? 0) * PREEXPOSURE,
      9,
    );
    expect(materials.get("faceplate")?.emissiveIntensity).toBeCloseTo(
      (BLOCK[1] ?? 0) * PREEXPOSURE,
      9,
    );
    expect(materials.get("tris")?.emissiveIntensity).toBeCloseTo(
      (BLOCK[1] ?? 0) * PREEXPOSURE,
      9,
    );
  });

  it("proves the fixture's extras actually reach the material", async () => {
    // A fabricated triple the asset does not author: if the fixture's extras
    // were dropped, this would read the neutral fallback instead.
    const fabricated = new Map<string, readonly number[]>([
      ["hull", [3, 4, 5]],
    ]);
    const materials = assembledMaterials(
      createStation(layout, await cachedCoriolis(fabricated)),
    );
    const hull = materials.get("hull");

    expect(hull?.emissiveIntensity).toBeCloseTo(5 * 2.484, 12);
    expect(
      (hull?.emissive.r ?? 0) * (hull?.emissiveIntensity ?? 0),
    ).toBeCloseTo(3 * 2.484, 12);
    expect(
      (hull?.emissive.g ?? 0) * (hull?.emissiveIntensity ?? 0),
    ).toBeCloseTo(4 * 2.484, 12);
    expect(
      (hull?.emissive.b ?? 0) * (hull?.emissiveIntensity ?? 0),
    ).toBeCloseTo(5 * 2.484, 12);
  });

  it("falls back to a neutral emissive when extras are missing", async () => {
    const materials = assembledMaterials(
      createStation(layout, await cachedCoriolis()),
    );

    expect(materials.size).toBe(4);
    for (const [name, material] of materials) {
      // The neutral branch is the map at its own level, times the pre-exposure.
      expect(material.emissiveIntensity, name).toBe(2.484);
      expect(Number.isFinite(material.emissive.r), name).toBe(true);
      expect(Number.isFinite(material.emissive.g), name).toBe(true);
      expect(Number.isFinite(material.emissive.b), name).toBe(true);
    }
  });

  it("falls back instead of emitting NaN when a component is not finite", async () => {
    const malformed = new Map<string, readonly number[]>([
      ["hull", [Number.NaN, 1, 1]],
      ["dock", [0, 0, 0]],
    ]);
    const materials = assembledMaterials(
      createStation(layout, await cachedCoriolis(malformed)),
    );

    for (const name of ["hull", "dock"]) {
      const material = materials.get(name);
      expect(material?.emissiveIntensity, name).toBe(2.484);
      expect(Number.isFinite(material?.emissive.r), name).toBe(true);
      expect(Number.isFinite(material?.emissive.g), name).toBe(true);
      expect(Number.isFinite(material?.emissive.b), name).toBe(true);
      expect(Number.isFinite(material?.emissiveIntensity), name).toBe(true);
    }
  });

  it("keeps the cache's emission on the station's clones, scaled once", async () => {
    // The cache applies the contract once and the station only clones (code
    // review WR-05); a second application, or a `*=` slip, would show here as
    // the authored triple times 2.484 squared.
    const triples = authoredEmissiveByNode(readGlbJson());
    const cached = await cachedCoriolis(triples);
    const materials = assembledMaterials(createStation(layout, cached));

    // The station draws clones, not the cache's own materials.
    for (const [name, material] of materials) {
      const node = cached.scene.getObjectByName(name);
      if (node === undefined || !isMesh(node)) throw new Error(name);
      expect(material, name).not.toBe(node.material);
    }
    const dock = materials.get("dock");
    expect(dock?.emissiveIntensity).toBeCloseTo(0.963 * 2.484, 12);
    expect(
      (dock?.emissive.g ?? 0) * (dock?.emissiveIntensity ?? 0),
    ).toBeCloseTo(0.963 * 2.484, 9);
    for (const name of ["hull", "faceplate", "tris", "dock"]) {
      const authored = triples.get(name);
      const material = materials.get(name);
      if (authored === undefined || material === undefined) {
        throw new Error(name);
      }
      expect(
        material.emissive.r * material.emissiveIntensity,
        `${name} red`,
      ).toBeCloseTo((authored[0] ?? 0) * 2.484, 6);
      expect(
        material.emissive.b * material.emissiveIntensity,
        `${name} blue`,
      ).toBeCloseTo((authored[2] ?? 0) * 2.484, 6);
    }
  });
});

describe("cloneMaterials and the specular tint hook (Phase 22.3, S2)", () => {
  it("re-hooks a clone of a hooked material, which r187's Material.copy leaves unhooked", () => {
    // Arrange: a hooked source, the state the asset cache leaves a hull in.
    // `Material.copy` copies `userData` but not `onBeforeCompile`, so a skip
    // keyed on a copied flag would leave this clone untinted.
    const source = new THREE.MeshStandardMaterial();
    applySpecularTintHook(source);
    source.userData.hooked = true;
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), source));

    // Act
    cloneMaterials(root);

    // Assert
    const [mesh] = root.children;
    if (mesh === undefined || !isMesh(mesh)) throw new Error("no mesh");
    const [clone] = meshMaterials(mesh);
    expect(clone).not.toBe(source);
    expect(clone?.userData.hooked).toBe(true);
    expect(clone !== undefined && hasSpecularTintHook(clone)).toBe(true);
    expect(clone?.customProgramCacheKey()).toBe("wegolite-specular-tint-v1");
  });
});

describe("createStation", () => {
  it("leaves the dock transform alone and orders the coplanar layers", () => {
    const station = createStation(layout, syntheticCoriolis());
    const byName = new Map<string, THREE.Mesh>();
    station.root.traverse((object) => {
      if (isMesh(object)) byName.set(object.name, object);
    });

    expect(byName.get("hull")?.renderOrder).toBe(0);
    expect(byName.get("faceplate")?.renderOrder).toBe(1);
    expect(byName.get("tris")?.renderOrder).toBe(2);
    expect(byName.get("dock")?.renderOrder).toBe(3);
    expect(station.dock.name).toBe("dock");
    expect(station.dock.position.toArray()).toEqual([0, 0, 0]);

    for (const mesh of byName.values()) {
      const material = mesh.material as THREE.MeshStandardMaterial;
      expect(material.depthWrite).toBe(true);
    }

    const dockMaterial = byName.get("dock")?.material as THREE.Material;
    expect(dockMaterial.depthTest).toBe(true);

    const hullMaterial = byName.get("hull")?.material as THREE.Material;
    expect(hullMaterial.polygonOffset).toBe(true);
    expect(hullMaterial.polygonOffsetFactor).toBe(1);
    expect(hullMaterial.polygonOffsetUnits).toBe(1);
  });

  it("rolls about local +Z on top of the base orientation", () => {
    const station = createStation(layout, syntheticCoriolis());

    const base = layout.stationBaseQuat;
    expect(station.root.quaternion.w).toBeCloseTo(base.w, 12);

    station.update(0.5);
    const expected = mul(layout.stationBaseQuat, axisAngle(0, 0, 1, 0.5));
    expect(station.root.quaternion.x).toBeCloseTo(expected.x, 12);
    expect(station.root.quaternion.y).toBeCloseTo(expected.y, 12);
    expect(station.root.quaternion.z).toBeCloseTo(expected.z, 12);
    expect(station.root.quaternion.w).toBeCloseTo(expected.w, 12);
  });

  it("throws a named error when the dock node is missing", () => {
    const scene = new THREE.Group();
    for (const name of ["hull", "faceplate", "tris"]) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial(),
      );
      mesh.name = name;
      scene.add(mesh);
    }

    expect(() => createStation(layout, { scene } as unknown as GLTF)).toThrow(
      /missing its "dock" node/,
    );
  });

  it("never uses lookAt and always applies polygonOffset", () => {
    // The module doc explains why lookAt is absent, so only executable source
    // may be scanned for the call.
    const code = stationSource
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");

    expect(code).toContain("polygonOffset");
    expect(code).toContain("renderOrder");
    expect(code).not.toContain("lookAt(");
  });
});

const galaxy = JSON.parse(
  readFileSync(
    new URL("../../src/content/generated/systems/g0.json", import.meta.url),
    "utf8",
  ),
) as System[];

/** The layout of the first galaxy-0 system whose own station is this kind. */
function layoutOf(kind: StationKind): SystemLayout {
  const system = galaxy.find((entry) => entry.station === kind);
  if (system === undefined) throw new Error(`no ${kind} system in galaxy 0`);
  return deriveSystemLayout(system, stationSpecOf(kind));
}

/** HSB(60, 0.75, 1) and its neighbours, as Oolite's `setUpColors` builds them. */
const HUE_60 = [1, 1, 0.25] as const;
const HUE_75 = [0.8125, 1, 0.25] as const;
const HUE_90 = [0.625, 1, 0.25] as const;
const HUE_105 = [0.4375, 1, 0.25] as const;
const HUE_120 = [0.25, 1, 0.25] as const;

/** One stock station light: size 10, frequency 1, bright fraction 0.5. */
function stationLight(
  position: readonly [number, number, number],
  phase: number,
  colour: readonly [number, number, number],
) {
  return {
    position,
    size: 10,
    frequency: 1,
    phase,
    brightFraction: 0.5,
    colors: [colour],
  };
}

/**
 * Each kind's flasher list for the synthetic models: its template's 14 lights,
 * transcribed by hand from `third_party/oolite/Config/shipdata.plist` (z
 * negated; plan 22.3-03's `glb.test.ts` tables): the Coriolis at lines
 * 1763-1874, the Dodecahedron at 1937-2048, the Icosahedron at 2394-2505.
 */
const SYNTHETIC_FLASHERS: Readonly<
  Record<StationKind, readonly ReturnType<typeof stationLight>[]>
> = {
  coriolis: [
    stationLight([0, 110, -475], -0.5, HUE_60),
    stationLight([0, 110, -425], -0.6, HUE_75),
    stationLight([0, 110, -375], -0.7, HUE_90),
    stationLight([0, 110, -325], -0.8, HUE_105),
    stationLight([0, 110, -275], -0.9, HUE_120),
    stationLight([0, -110, -475], -0.5, HUE_60),
    stationLight([0, -110, -425], -0.6, HUE_75),
    stationLight([0, -110, -375], -0.7, HUE_90),
    stationLight([0, -110, -325], -0.8, HUE_105),
    stationLight([0, -110, -275], -0.9, HUE_120),
    stationLight([0, -16, -252], 0.5, HUE_60),
    stationLight([0, 16, -252], 0.5, HUE_60),
    stationLight([-16, 0, -252], 0, HUE_60),
    stationLight([16, 0, -252], 0, HUE_60),
  ],
  dodecahedron: [
    stationLight([101, 0, -535], -0.5, HUE_60),
    stationLight([101, 0, -485], -0.6, HUE_75),
    stationLight([101, 0, -435], -0.7, HUE_90),
    stationLight([101, 0, -385], -0.8, HUE_105),
    stationLight([101, 0, -335], -0.9, HUE_120),
    stationLight([-101, 0, -535], -0.5, HUE_60),
    stationLight([-101, 0, -485], -0.6, HUE_75),
    stationLight([-101, 0, -435], -0.7, HUE_90),
    stationLight([-101, 0, -385], -0.8, HUE_105),
    stationLight([-101, 0, -335], -0.9, HUE_120),
    stationLight([0, -16, -319], 0.5, HUE_60),
    stationLight([0, 16, -319], 0.5, HUE_60),
    stationLight([-16, 0, -319], 0, HUE_60),
    stationLight([16, 0, -319], 0, HUE_60),
  ],
  icosahedron: [
    stationLight([0, 110, -615], -0.5, HUE_60),
    stationLight([0, 110, -565], -0.6, HUE_75),
    stationLight([0, 110, -515], -0.7, HUE_90),
    stationLight([0, 110, -465], -0.8, HUE_105),
    stationLight([0, 110, -415], -0.9, HUE_120),
    stationLight([0, -110, -615], -0.5, HUE_60),
    stationLight([0, -110, -565], -0.6, HUE_75),
    stationLight([0, -110, -515], -0.7, HUE_90),
    stationLight([0, -110, -465], -0.8, HUE_105),
    stationLight([0, -110, -415], -0.9, HUE_120),
    stationLight([0, -16, -400], 0.5, HUE_60),
    stationLight([0, 16, -400], 0.5, HUE_60),
    stationLight([-16, 0, -400], 0, HUE_60),
    stationLight([16, 0, -400], 0, HUE_60),
  ],
};

/** A synthetic model of `kind` whose scene extras carry `flashers` for it. */
function syntheticStationWithFlashers(
  kind: StationKind,
  flashers: unknown,
): GLTF {
  const model = syntheticStation(kind);
  model.scene.userData = {
    oolite: { flashers: { [stationRecord(kind).shipKey]: flashers } },
  };
  return model;
}

/**
 * A synthetic model with one mesh per node of the kind's record, in the
 * record's order, optionally leaving one node out. Its scene extras carry the
 * kind's flasher list under the kind's ship key, where `GLTFLoader` puts a
 * GLB's scene extras.
 */
function syntheticStation(kind: StationKind, omit?: string): GLTF {
  const scene = new THREE.Group();
  scene.userData = {
    oolite: {
      flashers: { [stationRecord(kind).shipKey]: SYNTHETIC_FLASHERS[kind] },
    },
  };
  for (const node of stationRecord(kind).nodes) {
    if (node.name === omit) continue;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial(),
    );
    mesh.name = node.name;
    scene.add(mesh);
  }
  return { scene } as unknown as GLTF;
}

interface NodeExpectation {
  readonly renderOrder: number;
  readonly polygonOffset: boolean;
}

/**
 * The render settings each kind's nodes must carry, written from the plan (a
 * body node first with the offset, the detail nodes next, the dock last), not
 * read from the record under test.
 */
const EXPECTED_NODES: Readonly<
  Record<StationKind, Readonly<Record<string, NodeExpectation>>>
> = {
  coriolis: {
    hull: { renderOrder: 0, polygonOffset: true },
    faceplate: { renderOrder: 1, polygonOffset: false },
    tris: { renderOrder: 2, polygonOffset: false },
    dock: { renderOrder: 3, polygonOffset: false },
  },
  dodecahedron: {
    hull: { renderOrder: 0, polygonOffset: true },
    faceplate: { renderOrder: 1, polygonOffset: false },
    dock: { renderOrder: 2, polygonOffset: false },
  },
  icosahedron: {
    mainhull: { renderOrder: 0, polygonOffset: true },
    hull: { renderOrder: 1, polygonOffset: false },
    dock: { renderOrder: 2, polygonOffset: false },
  },
};

function meshesByName(station: StationBody): Map<string, THREE.Mesh> {
  const byName = new Map<string, THREE.Mesh>();
  station.root.traverse((object) => {
    if (isMesh(object)) byName.set(object.name, object);
  });
  return byName;
}

describe.each(STATION_KINDS)("createStation for the %s kind", (kind) => {
  const kindLayout = layoutOf(kind);
  const expected = EXPECTED_NODES[kind];

  it("builds from exactly that kind's nodes and draws each with its layer's settings", () => {
    const station = createStation(kindLayout, syntheticStation(kind));
    const byName = meshesByName(station);

    // The record's nodes plus the one flasher batch.
    expect([...byName.keys()].sort()).toEqual(
      [...Object.keys(expected), "station-flashers"].sort(),
    );
    for (const [name, want] of Object.entries(expected)) {
      const mesh = byName.get(name);
      const material = mesh?.material as THREE.MeshStandardMaterial | undefined;
      expect(mesh?.renderOrder, `${name} renderOrder`).toBe(want.renderOrder);
      expect(material?.depthWrite, `${name} depthWrite`).toBe(true);
      expect(material?.polygonOffset, `${name} polygonOffset`).toBe(
        want.polygonOffset,
      );
      if (want.polygonOffset) {
        expect(material?.polygonOffsetFactor).toBe(1);
        expect(material?.polygonOffsetUnits).toBe(1);
      }
    }
    expect(
      (byName.get("dock")?.material as THREE.Material | undefined)?.depthTest,
    ).toBe(true);
  });

  it("publishes the attached model's kind and finds its dock node", () => {
    const station = createStation(kindLayout, syntheticStation(kind));
    expect(station.modelKind).toBe(kind);
    expect(station.dock.name).toBe("dock");
    expect(station.root.getObjectByName("dock")).toBe(station.dock);
  });

  it.each(stationRecord(kind).nodes.map((node) => node.name))(
    "throws an error naming the kind and the node when the %s node is a group of meshes, not one mesh",
    (name) => {
      // What GLTFLoader returns for a node whose glTF mesh has two primitives:
      // a Group named after the node, over Meshes named after the glTF mesh.
      const model = syntheticStation(kind);
      const single = model.scene.getObjectByName(name);
      if (single === undefined) throw new Error(`no ${name} node`);
      const group = new THREE.Group();
      group.name = name;
      for (const part of ["a", "b"]) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshStandardMaterial(),
        );
        mesh.name = `mesh_${part}`;
        group.add(mesh);
      }
      model.scene.remove(single);
      model.scene.add(group);

      expect(() => createStation(kindLayout, model)).toThrow(
        new RegExp(`the ${kind} station node "${name}" is not a single mesh`),
      );
    },
  );

  it.each(stationRecord(kind).nodes.map((node) => node.name))(
    "throws an error naming the kind and the node when the %s node is missing",
    (name) => {
      expect(() =>
        createStation(kindLayout, syntheticStation(kind, name)),
      ).toThrow(
        new RegExp(`the ${kind} station model is missing its "${name}" node`),
      );
    },
  );
});

/** Every object under the station root named `station-flashers`. */
function flasherMeshes(station: StationBody): THREE.Object3D[] {
  const found: THREE.Object3D[] = [];
  station.root.traverse((object) => {
    if (object.name === "station-flashers") found.push(object);
  });
  return found;
}

/** Whether `object`'s parent chain reaches `ancestor`. */
function descendsFrom(
  object: THREE.Object3D,
  ancestor: THREE.Object3D,
): boolean {
  for (let node = object.parent; node !== null; node = node.parent) {
    if (node === ancestor) return true;
  }
  return false;
}

describe("the Coriolis station's flashers (Phase 22.3, WORLD-26)", () => {
  const kindLayout = layoutOf("coriolis");

  it("draws its 14 flashers as one instanced batch under the station root", () => {
    const station = createStation(kindLayout, syntheticStation("coriolis"));
    const batches = flasherMeshes(station);
    expect(batches).toHaveLength(1);
    const batch = batches[0];
    if (batch === undefined || !isMesh(batch)) {
      throw new Error("the flasher batch is not a mesh");
    }
    expect(batch.geometry).toBeInstanceOf(THREE.InstancedBufferGeometry);
    expect(
      (batch.geometry as THREE.InstancedBufferGeometry).instanceCount,
    ).toBe(14);
    expect(descendsFrom(batch, station.root)).toBe(true);
    expect(station.flasherCount).toBe(14);
    // The record's nodes plus the one batch: no mesh per light.
    expect(meshesByName(station).size).toBe(
      stationRecord("coriolis").nodes.length + 1,
    );
  });

  it("rolls the batch with the station", () => {
    const station = createStation(kindLayout, syntheticStation("coriolis"));
    const batch = flasherMeshes(station)[0];
    if (batch === undefined) throw new Error("no flasher batch");
    station.update(0);
    station.root.updateMatrixWorld(true);
    const atZero = batch.getWorldQuaternion(new THREE.Quaternion());
    station.update(0.5);
    station.root.updateMatrixWorld(true);
    const rolled = batch.getWorldQuaternion(new THREE.Quaternion());
    // Half a radian of roll: the angle between the two is 0.5.
    expect(atZero.angleTo(rolled)).toBeCloseTo(0.5, 9);
  });

  it("draws 14 flashers from the committed coriolis.glb's own scene extras under the content record's ship key", () => {
    const extras = readGlbJson("coriolis.glb").scenes?.[0]?.extras;
    const model = syntheticStation("coriolis");
    // The real scene extras, where GLTFLoader puts them.
    model.scene.userData = extras ?? {};
    const station = createStation(kindLayout, model);
    expect(station.flasherCount).toBe(14);
  });
});

/** The one flasher batch of `station`, as a mesh. */
function flasherBatchOf(station: StationBody): THREE.Mesh {
  const batches = flasherMeshes(station);
  expect(batches).toHaveLength(1);
  const batch = batches[0];
  if (batch === undefined || !isMesh(batch)) {
    throw new Error("the flasher batch is not a mesh");
  }
  return batch;
}

/** Record every `clone()` of the model's scene and of its node materials. */
function spyOnClones(model: GLTF): () => number {
  const counts: (() => number)[] = [];
  const sceneSpy = vi.spyOn(model.scene, "clone");
  counts.push(() => sceneSpy.mock.calls.length);
  model.scene.traverse((object) => {
    if (isMesh(object) && !Array.isArray(object.material)) {
      const materialSpy = vi.spyOn(object.material, "clone");
      counts.push(() => materialSpy.mock.calls.length);
    }
  });
  return () => counts.reduce((sum, count) => sum + count(), 0);
}

describe.each(STATION_KINDS)(
  "the %s station's flashers (Phase 22.3, WORLD-26)",
  (kind) => {
    const kindLayout = layoutOf(kind);
    const label = `${kind} station model`;

    it("draws 14 flashers from the committed GLB's own scene extras under the content record's ship key", () => {
      const file = stationRecord(kind).glb.split("/").pop() ?? "";
      const extras = readGlbJson(file).scenes?.[0]?.extras;
      const model = syntheticStation(kind);
      model.scene.userData = extras ?? {};
      const station = createStation(kindLayout, model);
      expect(station.flasherCount).toBe(14);
    });

    it("attaches one 14-instance batch and reports 14 flashers", () => {
      const station = createStation(kindLayout, syntheticStation(kind));
      const batch = flasherBatchOf(station);
      expect(
        (batch.geometry as THREE.InstancedBufferGeometry).instanceCount,
      ).toBe(14);
      expect(station.flasherCount).toBe(14);
    });

    it("gains the batch on a late attach, exactly once", () => {
      const station = createStation(kindLayout);
      expect(station.flasherCount).toBe(0);
      expect(flasherMeshes(station)).toHaveLength(0);

      station.attachModel(syntheticStation(kind));
      expect(flasherBatchOf(station)).toBeDefined();
      expect(station.flasherCount).toBe(14);

      // A second attach adds no second batch.
      station.attachModel(syntheticStation(kind));
      expect(flasherMeshes(station)).toHaveLength(1);
      expect(station.flasherCount).toBe(14);
    });

    it("draws the hull without flashers from a GLB with no list for the kind (a stale cached file)", () => {
      const model = syntheticStation(kind);
      model.scene.userData = {};
      const station = createStation(kindLayout, model);
      expect(station.modelKind).toBe(kind);
      expect(flasherMeshes(station)).toHaveLength(0);
      expect(station.flasherCount).toBe(0);
      expect(meshesByName(station).size).toBe(stationRecord(kind).nodes.length);
      expect(() => {
        station.updateFlashers(1.5, 1e6);
      }).not.toThrow();
      expect(flasherMeshes(station)).toHaveLength(0);
    });

    it.each([
      [
        "33 lights",
        Array.from({ length: 33 }, () => SYNTHETIC_FLASHERS[kind][0]),
        new RegExp(`the ${label} carries 33 flasher lights`),
      ],
      [
        "a malformed light",
        [SYNTHETIC_FLASHERS[kind][0], { size: 0 }],
        new RegExp(`flasher 1 of ".*" in the ${label} is malformed`),
      ],
    ])(
      "refuses %s by name before cloning anything and stays meshless",
      (_case, flashers, message) => {
        // The late-attach path.
        const station = createStation(kindLayout);
        const model = syntheticStationWithFlashers(kind, flashers);
        const clones = spyOnClones(model);
        expect(() => {
          station.attachModel(model);
        }).toThrow(message);
        expect(clones()).toBe(0);
        expect(station.modelKind).toBeUndefined();
        expect(station.flasherCount).toBe(0);
        expect(flasherMeshes(station)).toHaveLength(0);
        expect(meshesByName(station).size).toBe(0);

        // The build-time path refuses it the same way.
        expect(() =>
          createStation(
            kindLayout,
            syntheticStationWithFlashers(kind, flashers),
          ),
        ).toThrow(message);
      },
    );

    it("frees the batch's geometry and material exactly once on dispose", () => {
      const station = createStation(kindLayout, syntheticStation(kind));
      const batch = flasherBatchOf(station);
      let geometryFreed = 0;
      let materialFreed = 0;
      batch.geometry.addEventListener("dispose", () => {
        geometryFreed += 1;
      });
      (batch.material as THREE.Material).addEventListener("dispose", () => {
        materialFreed += 1;
      });
      // The node materials the station cloned are freed too.
      let nodeMaterialsFreed = 0;
      station.root.traverse((object) => {
        if (!isMesh(object) || object === batch) return;
        (object.material as THREE.Material).addEventListener("dispose", () => {
          nodeMaterialsFreed += 1;
        });
      });

      station.dispose();
      expect(geometryFreed).toBe(1);
      expect(materialFreed).toBe(1);
      expect(nodeMaterialsFreed).toBe(stationRecord(kind).nodes.length);
      expect(station.flasherCount).toBe(0);
      expect(() => {
        station.updateFlashers(2, 0);
      }).not.toThrow();
      expect(geometryFreed).toBe(1);
      expect(materialFreed).toBe(1);
    });

    it("does nothing on updateFlashers while meshless", () => {
      const station = createStation(kindLayout);
      expect(() => {
        station.updateFlashers(2, 0);
      }).not.toThrow();
      expect(station.flasherCount).toBe(0);
      expect(station.root.children).toHaveLength(1);
    });
  },
);

describe("createStation without a model", () => {
  it("builds the pose, the roll and an empty dock node, with no mesh and no model kind", () => {
    const kindLayout = layoutOf("icosahedron");
    const station = createStation(kindLayout);

    expect(station.modelKind).toBeUndefined();
    expect(meshesByName(station).size).toBe(0);
    expect(station.dock.name).toBe("dock");
    expect(station.dock.type).toBe("Object3D");
    expect(station.dock.position.toArray()).toEqual([
      0,
      0,
      -kindLayout.dockOffset,
    ]);
    expect(station.root.quaternion.w).toBeCloseTo(
      kindLayout.stationBaseQuat.w,
      12,
    );
    station.update(0.5);
    const rolled = mul(kindLayout.stationBaseQuat, axisAngle(0, 0, 1, 0.5));
    expect(station.root.quaternion.x).toBeCloseTo(rolled.x, 12);
    expect(station.root.quaternion.w).toBeCloseTo(rolled.w, 12);
  });

  it("attaches its own kind's model exactly once and then reports that kind", () => {
    const kindLayout = layoutOf("dodecahedron");
    const station = createStation(kindLayout);
    const gltf = syntheticStation("dodecahedron");
    station.attachModel(gltf);

    expect(station.modelKind).toBe("dodecahedron");
    // Three nodes plus the flasher batch.
    expect(meshesByName(station).size).toBe(4);
    expect(station.dock.name).toBe("dock");
    expect(station.dock.type).toBe("Mesh");
    // The placeholder is gone: exactly one dock node under the root.
    const docks: THREE.Object3D[] = [];
    station.root.traverse((object) => {
      if (object.name === "dock") docks.push(object);
    });
    expect(docks).toHaveLength(1);

    // A second attach adds nothing.
    station.attachModel(syntheticStation("dodecahedron"));
    // Still three nodes and one flasher batch.
    expect(meshesByName(station).size).toBe(4);
    expect(station.root.children).toHaveLength(1);
  });

  it("clones nothing and allocates no material when attached after dispose()", () => {
    const station = createStation(layoutOf("icosahedron"));
    station.dispose();
    station.attachModel(syntheticStation("icosahedron"));

    expect(station.modelKind).toBeUndefined();
    expect(meshesByName(station).size).toBe(0);
  });

  it("refuses a model that lacks a node of its kind and stays meshless", () => {
    const station = createStation(layoutOf("icosahedron"));
    expect(() => {
      station.attachModel(syntheticStation("icosahedron", "mainhull"));
    }).toThrow(/icosahedron station model is missing its "mainhull" node/);
    expect(station.modelKind).toBeUndefined();
    expect(station.dock.type).toBe("Object3D");
  });
});
