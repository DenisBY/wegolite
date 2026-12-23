// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The deterministic GLB writer (DATA-04, DATA-07, D-05, D-07, D-08, D-09, D-20).
 *
 * The writer is ours and this file is the only place the independent reader is
 * imported: `NodeIO.readBinary` must accept the bytes we produce, so the
 * validator cannot share a bug with the producer. Every geometric assertion is
 * made on the same doubles the writer serialises, and every byte-level
 * assertion is made on the committed output.
 */

import { existsSync, readFileSync } from "node:fs";

import { NodeIO } from "@gltf-transform/core";
import type { Document, GLTF } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";

import { sha256Hex } from "../canonical/hash.js";
import { ContentError } from "../content-error.js";
import { parseOpenStep } from "../openstep/parser.js";
import {
  MODEL_BOUNDS,
  boundingBox,
  parseDat,
  repairWinding,
  selectNormalMode,
} from "./dat.js";
import type { ParsedMesh, Vec3 } from "./dat.js";
import { NPC_GLB_PATH_PATTERN } from "../../../src/content/npc-glb-path.js";
import { NPC_SHIP_KEYS } from "./npc-ships.js";
import {
  DEBRIS_GLBS,
  EMITTED_ENTRIES,
  LEGACY_TEXTURED_ENTRIES,
  MODEL_SOURCE_FILES,
  MERGED_NPC_GLBS,
  MISSILE_GLBS,
  NPC_SHIP_GLBS,
  buildCobraGlb,
  buildStationGlb,
  buildShipGlb,
  convertMesh,
  debrisGlbFile,
  emissiveFile,
  emitModels,
  encodedTextureFile,
  flasherLights,
  hullTextureNames,
  materialFor,
  npcGlbFile,
  planHullMerges,
  shipGlbFile,
  writeGlb,
} from "./glb.js";
import type {
  GlbPrimitive,
  GlbScene,
  ShipEntry,
  StationGlbPart,
} from "./glb.js";
import { STATION_BUILDS } from "./stations.js";
import { STATION_RECORDS } from "../../../src/content/stations.js";
import type { MergeOutcome } from "./atlas.js";
import { compileShips } from "./ships.js";
import { loadTextureImages, resolveReferencedTextures } from "./textures.js";

const SHIPDATA = "third_party/oolite/Config/shipdata.plist";
const OVERRIDES = "third_party/oolite/Config/shipdata-overrides.plist";
const MODELS = "third_party/oolite/Models";

interface BoundsRecord {
  readonly min: readonly number[];
  readonly max: readonly number[];
}

interface UvSignsRecord {
  readonly positive: number;
  readonly negative: number;
  readonly zeroArea: number;
}

interface CoriolisNodeGolden {
  readonly source: string;
  readonly translation: readonly number[];
  readonly sourceBounds: BoundsRecord;
  readonly converted: BoundsRecord;
  readonly uvSigns?: UvSignsRecord;
  readonly mouthFaces?: number;
}

interface ShipBoundsGolden {
  readonly version: number;
  readonly uvBasis: string;
  readonly cobra3: {
    readonly source: string;
    readonly sourceBounds: BoundsRecord;
    readonly converted: BoundsRecord;
    readonly cornerNormalDots: readonly (readonly [number, number])[];
    readonly uvSigns: UvSignsRecord;
  };
  readonly coriolis: {
    readonly hull: CoriolisNodeGolden;
    readonly faceplate: CoriolisNodeGolden;
    readonly tris: CoriolisNodeGolden;
    readonly dock: CoriolisNodeGolden;
  };
}

const golden = JSON.parse(
  readFileSync(
    new URL("../../../tests/golden/content/ship-bounds.json", import.meta.url),
    "utf8",
  ),
) as ShipBoundsGolden;

function readRepo(relative: string): string {
  return readFileSync(new URL(`../../../${relative}`, import.meta.url), "utf8");
}

function loadMesh(filename: string): ParsedMesh {
  const file = `${MODELS}/${filename}`;
  return parseDat(readRepo(file), file);
}

function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) {
    throw new Error(
      `missing element ${String(index)} of ${String(list.length)}`,
    );
  }
  return value;
}

const catalogue = compileShips(
  parseOpenStep(readRepo(SHIPDATA), SHIPDATA),
  parseOpenStep(readRepo(OVERRIDES), OVERRIDES),
);

function shipEntry(key: string): ShipEntry {
  for (const entry of catalogue.entries) {
    if (entry.key === key) return { key: entry.key, shipDef: entry.shipDef };
  }
  throw new Error(`shipdata entry "${key}" is missing`);
}

interface GlbJson {
  asset: { version: string; generator: string };
  scene: number;
  scenes: {
    nodes: number[];
    extras?: { oolite?: { flashers?: Record<string, unknown> } };
  }[];
  nodes: { name: string; translation?: number[]; mesh: number }[];
  meshes: {
    name: string;
    primitives: {
      attributes: { POSITION: number; NORMAL: number; TEXCOORD_0: number };
      indices: number;
      material: number;
      mode: number;
    }[];
  }[];
  materials: {
    name: string;
    pbrMetallicRoughness: {
      metallicFactor: number;
      roughnessFactor: number;
      baseColorTexture?: { index: number };
    };
    normalTexture?: { index: number };
    emissiveTexture?: { index: number };
    extensions?: {
      KHR_materials_specular?: {
        specularTexture?: { index: number };
        specularColorFactor?: number[];
        specularColorTexture?: { index: number };
      };
    };
    extras?: { oolite?: Record<string, unknown> };
    alphaMode?: string;
  }[];
  images: { uri: string }[];
  textures: {
    source?: number;
    extensions?: { EXT_texture_webp?: { source: number } };
  }[];
  accessors: {
    componentType: number;
    count: number;
    type: string;
    min?: number[];
    max?: number[];
  }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  buffers: { byteLength: number }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

interface GlbChunks {
  readonly json: GlbJson;
  /** The JSON chunk's length including its 4-byte padding. */
  readonly jsonChunkLength: number;
  readonly jsonPadding: number;
  /** The BIN chunk's length including its 4-byte padding. */
  readonly binChunkLength: number;
  readonly bin: Uint8Array;
}

const JSON_CHUNK_TYPE = 0x4e4f534a;
const BIN_CHUNK_TYPE = 0x004e4942;

function readChunks(bytes: Uint8Array): GlbChunks {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(view.getUint32(0, true)).toBe(0x46546c67);
  expect(view.getUint32(4, true)).toBe(2);
  expect(view.getUint32(8, true)).toBe(bytes.byteLength);

  const jsonChunkLength = view.getUint32(12, true);
  expect(view.getUint32(16, true)).toBe(JSON_CHUNK_TYPE);
  const jsonText = new TextDecoder().decode(
    bytes.subarray(20, 20 + jsonChunkLength),
  );
  const trimmed = jsonText.replace(/ +$/, "");

  const binStart = 20 + jsonChunkLength;
  const binChunkLength = view.getUint32(binStart, true);
  expect(view.getUint32(binStart + 4, true)).toBe(BIN_CHUNK_TYPE);
  const bin = bytes.subarray(binStart + 8, binStart + 8 + binChunkLength);

  return {
    json: JSON.parse(trimmed) as GlbJson,
    jsonChunkLength,
    jsonPadding: jsonText.length - trimmed.length,
    binChunkLength,
    bin,
  };
}

function imageUri(json: GlbJson, textureIndex: number | undefined): string {
  if (textureIndex === undefined) throw new Error("expected a texture index");
  const texture = at(json.textures, textureIndex);
  const source = texture.source ?? texture.extensions?.EXT_texture_webp?.source;
  if (source === undefined) throw new Error("the texture names no image");
  return at(json.images, source).uri;
}

/**
 * Feed our own JSON and BIN chunks to the independent reader.
 *
 * `NodeIO.readBinary` cannot be used for these files: it refuses any GLB whose
 * images are external URIs by design ("Cannot resolve external images with
 * binaryToJSON()"), and D-20 deliberately keeps the textures as separate files
 * rather than embedding them. The reader therefore receives the same JSON and
 * the same BIN chunk the file carries — nothing is re-serialised by us — plus
 * an empty payload per image URI so the material graph binds; the committed
 * bytes still name the real files, and plan 07 vendors and byte-asserts them.
 * The material test also pins the `readBinary` refusal, so external references
 * cannot silently become embedded ones.
 *
 * The files name their WebP images through `EXT_texture_webp` and list it as
 * required. The reader here is the core package, which has no implementation
 * of that extension and refuses a required one it does not know. The copy it
 * receives therefore has each extension source moved to the core `source` and
 * the extension dropped from both lists. That is a change to the reader's
 * input only; the WebP references themselves are asserted on the raw JSON.
 */
async function readWithReader(bytes: Uint8Array): Promise<Document> {
  const chunks = readChunks(bytes);
  const json = structuredClone(chunks.json) as unknown as GLTF.IGLTF;
  const resources: { [uri: string]: Uint8Array<ArrayBuffer> } = {
    bin: new Uint8Array(chunks.bin),
  };
  json.buffers = (json.buffers ?? []).map((buffer) => ({
    ...buffer,
    uri: "bin",
  }));
  for (const image of json.images ?? []) {
    if (image.uri !== undefined) resources[image.uri] = new Uint8Array(0);
  }
  json.textures = (json.textures ?? []).map((texture) => {
    const webp = (
      texture.extensions as
        { EXT_texture_webp?: { source: number } } | undefined
    )?.EXT_texture_webp;
    return webp === undefined ? texture : { source: webp.source };
  });
  const withoutWebp = (names: string[] | undefined): string[] =>
    (names ?? []).filter((name) => name !== "EXT_texture_webp");
  json.extensionsUsed = withoutWebp(json.extensionsUsed);
  const required = withoutWebp(json.extensionsRequired);
  if (required.length > 0) json.extensionsRequired = required;
  else delete json.extensionsRequired;
  return new NodeIO().readJSON({ json, resources });
}

function subtract(left: Vec3, right: Vec3): Vec3 {
  return {
    x: left.x - right.x,
    y: left.y - right.y,
    z: left.z - right.z,
  };
}

function cross(left: Vec3, right: Vec3): Vec3 {
  return {
    x: left.y * right.z - left.z * right.y,
    y: left.z * right.x - left.x * right.z,
    z: left.x * right.y - left.y * right.x,
  };
}

function length(vector: Vec3): number {
  return Math.sqrt(
    vector.x * vector.x + vector.y * vector.y + vector.z * vector.z,
  );
}

function unit(vector: Vec3): Vec3 {
  const size = length(vector);
  return { x: vector.x / size, y: vector.y / size, z: vector.z / size };
}

function dot(left: Vec3, right: Vec3): number {
  return left.x * right.x + left.y * right.y + left.z * right.z;
}

/** `M * -normalize(cross(v1-v0, v2-v0))` with `M = diag(1, 1, -1)`. */
function convertedOoliteNormal(v0: Vec3, v1: Vec3, v2: Vec3): Vec3 {
  const surface = cross(subtract(v1, v0), subtract(v2, v0));
  const size = length(surface);
  return {
    x: -surface.x / size,
    y: -surface.y / size,
    z: surface.z / size,
  };
}

function positionAt(primitive: GlbPrimitive, index: number): Vec3 {
  return {
    x: primitive.positions[index * 3] ?? 0,
    y: primitive.positions[index * 3 + 1] ?? 0,
    z: primitive.positions[index * 3 + 2] ?? 0,
  };
}

function normalAt(primitive: GlbPrimitive, index: number): Vec3 {
  return {
    x: primitive.normals[index * 3] ?? 0,
    y: primitive.normals[index * 3 + 1] ?? 0,
    z: primitive.normals[index * 3 + 2] ?? 0,
  };
}

function uvAt(
  primitive: GlbPrimitive,
  index: number,
): readonly [number, number] {
  return [primitive.uvs[index * 2] ?? 0, primitive.uvs[index * 2 + 1] ?? 0];
}

/**
 * `convertMesh` emits one primitive per material in `mesh.materials` order, so
 * a face's material index is also its primitive index and the per-material
 * cursor recovers the face's slot inside that primitive.
 */
function faceCorners(
  mesh: ParsedMesh,
  primitives: readonly GlbPrimitive[],
  faceIndex: number,
  cursors: number[],
): {
  positions: [Vec3, Vec3, Vec3];
  normals: [Vec3, Vec3, Vec3];
  uvs: [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
  faceNormalZ: number;
} {
  const face = at(mesh.faces, faceIndex);
  const primitive = at(primitives, face.materialIndex);
  const slot = cursors[face.materialIndex] ?? 0;
  cursors[face.materialIndex] = slot + 1;
  const base = slot * 3;
  const positions: [Vec3, Vec3, Vec3] = [
    positionAt(primitive, base),
    positionAt(primitive, base + 1),
    positionAt(primitive, base + 2),
  ];
  const [p0, p1, p2] = positions;
  return {
    positions,
    normals: [
      normalAt(primitive, base),
      normalAt(primitive, base + 1),
      normalAt(primitive, base + 2),
    ],
    uvs: [
      uvAt(primitive, base),
      uvAt(primitive, base + 1),
      uvAt(primitive, base + 2),
    ],
    // The converted normal's Z, taken from the emitted corners: it is
    // `M * -normalize(cross(v1-v0, v2-v0))`, and its sign is what identifies
    // the station's -Z-facing mouth faces.
    faceNormalZ: unit(cross(subtract(p1, p0), subtract(p2, p0))).z,
  };
}

const UV_AREA_EPSILON = 1e-6;

/** Shoelace double-area of one emitted face in the pinned UV basis. */
function uvSignedArea(uvs: readonly (readonly [number, number])[]): number {
  const [first, second, third] = [at(uvs, 0), at(uvs, 1), at(uvs, 2)];
  return (
    (second[0] - first[0]) * (third[1] - first[1]) -
    (third[0] - first[0]) * (second[1] - first[1])
  );
}

function countUvSigns(
  mesh: ParsedMesh,
  primitives: readonly GlbPrimitive[],
): UvSignsRecord {
  const cursors = mesh.materials.map(() => 0);
  let positive = 0;
  let negative = 0;
  let zeroArea = 0;
  for (let faceIndex = 0; faceIndex < mesh.faces.length; faceIndex++) {
    const area = uvSignedArea(
      faceCorners(mesh, primitives, faceIndex, cursors).uvs,
    );
    if (Math.abs(area) <= UV_AREA_EPSILON) zeroArea += 1;
    else if (area > 0) positive += 1;
    else negative += 1;
  }
  return { positive, negative, zeroArea };
}

/** Faces whose emitted normal points down the station's -Z axis. */
function mouthFaceAreas(
  mesh: ParsedMesh,
  primitives: readonly GlbPrimitive[],
): number[] {
  const cursors = mesh.materials.map(() => 0);
  const areas: number[] = [];
  for (let faceIndex = 0; faceIndex < mesh.faces.length; faceIndex++) {
    const corners = faceCorners(mesh, primitives, faceIndex, cursors);
    if (corners.faceNormalZ < -0.999) areas.push(uvSignedArea(corners.uvs));
  }
  return areas;
}

/**
 * The `max_x`/`max_y` each `TEXTURES` line declares. A value above 1 would mean
 * the converter divided by a pixel dimension instead of the declared scale.
 */
function textureScales(source: string): { maxX: string; maxY: string }[] {
  const lines = source.split("\n").map((line) => line.replace(/\/\/.*$/, ""));
  const start = lines.findIndex((line) => line.trim() === "TEXTURES");
  if (start === -1) throw new Error("no TEXTURES section");
  const scales: { maxX: string; maxY: string }[] = [];
  for (let index = start + 1; index < lines.length; index++) {
    const line = (lines[index] ?? "").trim();
    if (
      line === "" ||
      line === "END" ||
      line.startsWith("NAMES") ||
      line.startsWith("NORMALS") ||
      line.startsWith("TANGENTS")
    ) {
      break;
    }
    const tokens = line.split(/[,\s]+/).filter(Boolean);
    scales.push({ maxX: tokens[1] ?? "", maxY: tokens[2] ?? "" });
  }
  return scales;
}

const cobraEntry = shipEntry("cobra3-player");
const cobraMesh = loadMesh("oolite_cobra3.dat");
const cobraMode = selectNormalMode(cobraMesh, {
  smooth: cobraEntry.shipDef.smooth,
});

const CORIOLIS_FILES = {
  hull: "oolite_coriolis.dat",
  faceplate: "oolite_coriolis_faceplate.dat",
  tris: "oolite_coriolis_tris.dat",
  dock: "oolite_coriolis_dock.dat",
} as const;

/** The parts of one station kind's GLB, read from the vendored inputs. */
function stationParts(kind: "coriolis" | "dodecahedron" | "icosahedron") {
  const build = STATION_BUILDS.find((candidate) => candidate.kind === kind);
  if (build === undefined) throw new Error(`no station build for "${kind}"`);
  return build.parts.map((part): StationGlbPart => ({
    node: part.node,
    model: part.model,
    mesh: loadMesh(part.model),
    entry: shipEntry(part.owner),
  }));
}

/** The four Coriolis parts, written out by hand, in the committed node order. */
function coriolisParts(): readonly StationGlbPart[] {
  return [
    {
      node: "hull",
      model: CORIOLIS_FILES.hull,
      mesh: loadMesh(CORIOLIS_FILES.hull),
      entry: shipEntry("coriolis-station"),
    },
    {
      node: "faceplate",
      model: CORIOLIS_FILES.faceplate,
      mesh: loadMesh(CORIOLIS_FILES.faceplate),
      entry: shipEntry("oolite_coriolis_faceplate"),
    },
    {
      node: "tris",
      model: CORIOLIS_FILES.tris,
      mesh: loadMesh(CORIOLIS_FILES.tris),
      entry: shipEntry("oolite_coriolis_tris"),
    },
    {
      node: "dock",
      model: CORIOLIS_FILES.dock,
      mesh: loadMesh(CORIOLIS_FILES.dock),
      entry: shipEntry("oolite_coriolis_dock"),
    },
  ];
}

function coriolisMeshes(): Record<
  "hull" | "faceplate" | "tris" | "dock",
  ParsedMesh
> {
  return {
    hull: loadMesh(CORIOLIS_FILES.hull),
    faceplate: loadMesh(CORIOLIS_FILES.faceplate),
    tris: loadMesh(CORIOLIS_FILES.tris),
    dock: loadMesh(CORIOLIS_FILES.dock),
  };
}

/** Every emitted triangle must front `M * -normalize(cross(v1-v0, v2-v0))`. */
function assertFrontFaces(mesh: ParsedMesh, smooth: boolean): number {
  const mode = selectNormalMode(mesh, { smooth });
  repairWinding(mesh, mode);
  const primitives = convertMesh(mesh, mode, "gltf");
  const cursors = mesh.materials.map(() => 0);

  let checked = 0;
  for (let faceIndex = 0; faceIndex < mesh.faces.length; faceIndex++) {
    const face = at(mesh.faces, faceIndex);
    const corners = faceCorners(mesh, primitives, faceIndex, cursors);
    const oolite = convertedOoliteNormal(
      at(mesh.vertices, face.vertices[0]),
      at(mesh.vertices, face.vertices[1]),
      at(mesh.vertices, face.vertices[2]),
    );
    const [p0, p1, p2] = corners.positions;
    const front = dot(unit(cross(subtract(p1, p0), subtract(p2, p0))), oolite);
    expect(front, `face ${String(faceIndex)} front-face dot`).toBeGreaterThan(
      0,
    );
    checked += 1;
  }
  return checked;
}

describe("GLB container", () => {
  it("writes the glTF header, the two 4-byte aligned chunks and their padding", () => {
    const primitive: GlbPrimitive = {
      materialName: "Test",
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      min: [0, 0, 0],
      max: [1, 1, 0],
    };
    const scene: GlbScene = {
      nodes: [
        {
          name: "triangle",
          mesh: { name: "triangle", primitives: [primitive] },
        },
      ],
      materials: [
        {
          name: "Test",
          baseColorTexture: null,
          normalTexture: null,
          specularTexture: null,
          emissiveTexture: null,
          roughnessFactor: 1,
          extrasOolite: null,
        },
      ],
    };

    const bytes = writeGlb(scene);
    const chunks = readChunks(bytes);

    expect(chunks.json.asset.version).toBe("2.0");
    expect(chunks.json.asset.generator).toBe("wegolite-oolite-ingest/1");
    // The padding is what 4-byte alignment requires, and the JSON chunk pads
    // with spaces (0x20) — a NUL there would survive the trim and fail this.
    const rawLength = chunks.jsonChunkLength - chunks.jsonPadding;
    expect(chunks.jsonPadding).toBe((4 - (rawLength % 4)) % 4);
    expect(chunks.jsonChunkLength % 4).toBe(0);
    expect(chunks.binChunkLength % 4).toBe(0);
    expect(chunks.binChunkLength).toBeGreaterThanOrEqual(
      at(chunks.json.buffers, 0).byteLength,
    );
    // BIN padding is zero-filled.
    for (
      let index = at(chunks.json.buffers, 0).byteLength;
      index < chunks.binChunkLength;
      index++
    ) {
      expect(chunks.bin[index]).toBe(0);
    }
    // Nothing follows the BIN chunk: the declared length is the file's length.
    expect(20 + chunks.jsonChunkLength + 8 + chunks.binChunkLength).toBe(
      bytes.byteLength,
    );
  });

  it("emits the same bytes twice, and the same SHA-256", () => {
    const first = buildCobraGlb(cobraMesh, cobraEntry);
    const second = buildCobraGlb(cobraMesh, cobraEntry);

    expect(second).toEqual(first);
    expect(sha256Hex(second)).toBe(sha256Hex(first));
    expect(first.byteLength).toBeGreaterThan(0);

    // The golden pins both frames: the authored extents before the conversion,
    // and the extents of the doubles actually written.
    const source = boundingBox(cobraMesh);
    expect([
      source.min.x,
      source.min.y,
      source.min.z,
      source.max.x,
      source.max.y,
      source.max.z,
    ]).toEqual([
      ...golden.cobra3.sourceBounds.min,
      ...golden.cobra3.sourceBounds.max,
    ]);
    const converted = convertMesh(cobraMesh, cobraMode, "gltf");
    const min = [
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
    ];
    const max = [
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];
    for (const primitive of converted) {
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis] ?? 0, primitive.min[axis] ?? 0);
        max[axis] = Math.max(max[axis] ?? 0, primitive.max[axis] ?? 0);
      }
    }
    expect([...min, ...max]).toEqual([
      ...golden.cobra3.converted.min,
      ...golden.cobra3.converted.max,
    ]);
  });

  it("round-trips through the independent reader with one mesh and two primitives", async () => {
    const bytes = buildCobraGlb(cobraMesh, cobraEntry);
    const document = await readWithReader(bytes);
    const meshes = document.getRoot().listMeshes();

    expect(meshes).toHaveLength(1);
    const mesh = at(meshes, 0);
    expect(mesh.getName()).toBe("oolite_cobra3");
    const primitives = mesh.listPrimitives();
    expect(primitives).toHaveLength(2);
    expect(
      primitives.map((primitive) => primitive.getMaterial()?.getName()),
    ).toEqual(["Gun", "Hull"]);

    const emitted = convertMesh(cobraMesh, cobraMode, "gltf");
    for (let index = 0; index < primitives.length; index++) {
      const primitive = at(primitives, index);
      const expected = at(emitted, index);
      const position = primitive.getAttribute("POSITION");
      expect(position, expected.materialName).not.toBeNull();
      if (position === null) continue;
      expect(position.getCount()).toBe(expected.indices.length);
      expect(position.getMin([])).toEqual([...expected.min]);
      expect(position.getMax([])).toEqual([...expected.max]);
    }
  });

  it("emits one vertex per face corner, with a sequential index buffer", () => {
    const emitted = convertMesh(cobraMesh, cobraMode, "gltf");
    const faceCounts = [0, 0];
    for (const face of cobraMesh.faces) {
      faceCounts[face.materialIndex] =
        (faceCounts[face.materialIndex] ?? 0) + 1;
    }

    expect(emitted.map((primitive) => primitive.materialName)).toEqual([
      "Gun",
      "Hull",
    ]);
    for (let index = 0; index < emitted.length; index++) {
      const primitive = at(emitted, index);
      const faces = at(faceCounts, index);
      expect(primitive.indices.length).toBe(faces * 3);
      expect(primitive.positions.length).toBe(faces * 3 * 3);
      expect(primitive.uvs.length).toBe(faces * 3 * 2);
      expect([...primitive.indices]).toEqual(
        Array.from({ length: faces * 3 }, (_unused, slot) => slot),
      );
    }
    expect(faceCounts.reduce((sum, count) => sum + count, 0)).toBe(1076);
  });

  it("keeps the authored corner order so every face fronts Oolite's converted normal", () => {
    expect(golden.version).toBe(1);
    expect(golden.cobra3.source).toBe(
      "third_party/oolite/Models/oolite_cobra3.dat",
    );
    const emitted = convertMesh(cobraMesh, cobraMode, "gltf");
    const cursors = [0, 0];
    const baseline = new Map<number, number>(
      golden.cobra3.cornerNormalDots.map(([face, value]) => [face, value]),
    );

    let worst = Number.POSITIVE_INFINITY;
    let positive = 0;
    for (let faceIndex = 0; faceIndex < cobraMesh.faces.length; faceIndex++) {
      const face = at(cobraMesh.faces, faceIndex);
      const corners = faceCorners(cobraMesh, emitted, faceIndex, cursors);
      const v0 = at(cobraMesh.vertices, face.vertices[0]);
      const v1 = at(cobraMesh.vertices, face.vertices[1]);
      const v2 = at(cobraMesh.vertices, face.vertices[2]);
      const oolite = convertedOoliteNormal(v0, v1, v2);
      const [p0, p1, p2] = corners.positions;
      const front = dot(
        unit(cross(subtract(p1, p0), subtract(p2, p0))),
        oolite,
      );

      // The reflection alone yields glTF counter-clockwise: reversing the
      // corners turns every one of these into -1.
      expect(front, `face ${String(faceIndex)} front-face dot`).toBeGreaterThan(
        0,
      );
      expect(front).toBeCloseTo(1, 6);
      worst = Math.min(worst, front);

      let minimum = Number.POSITIVE_INFINITY;
      for (const normal of corners.normals) {
        const size = length(normal);
        expect(
          size,
          `face ${String(faceIndex)} corner normal length`,
        ).toBeGreaterThan(0);
        expect(Math.abs(size - 1)).toBeLessThanOrEqual(1e-5);
        minimum = Math.min(minimum, dot(unit(normal), oolite));
      }

      // 1,064 faces are positive on every corner; the 12 recorded faces carry an
      // authored explicit normal that sits a little past perpendicular, so their
      // minimum corner dot is the committed negative baseline, not a tolerance.
      const recorded = baseline.get(faceIndex);
      if (recorded === undefined) {
        positive += 1;
        expect(
          minimum,
          `face ${String(faceIndex)} minimum corner dot`,
        ).toBeGreaterThan(0);
      } else {
        expect(
          Math.abs(minimum - recorded),
          `face ${String(faceIndex)} minimum corner dot ${String(minimum)} vs recorded ${String(recorded)}`,
        ).toBeLessThanOrEqual(1e-4);
      }
    }
    expect(worst).toBeCloseTo(1, 6);
    expect(positive).toBe(1064);
    expect(baseline.size).toBe(12);
  });

  it("resolves every Cobra material texture against the measured map names", async () => {
    const hull = materialFor("Hull", cobraEntry.shipDef, cobraEntry.key);
    const gun = materialFor("Gun", cobraEntry.shipDef, cobraEntry.key);

    expect(hull.baseColorTexture).toBe("oolite_cobra3_diffuse.png");
    expect(hull.normalTexture).toBe("oolite_cobra3_normal.png");
    expect(hull.specularTexture).toBe("oolite_cobra3_specular.png");
    // The baked greyscale alpha mask, never the RGBA diffuse.
    expect(hull.emissiveTexture).toBe("oolite_cobra3_diffuse_emissive.png");
    expect(gun.baseColorTexture).toBe("oolite_cobra3_subents.png");
    expect(gun.normalTexture).toBe("oolite_cobra3_subents_normal.png");
    expect(gun.specularTexture).toBeNull();
    expect(gun.emissiveTexture).toBeNull();

    expect(hull.roughnessFactor).toBeCloseTo(0.2, 9);
    expect(gun.roughnessFactor).toBeCloseTo(0.378, 9);
    expect(hull.extrasOolite?.materialKey).toBe("Hull");
    expect(hull.extrasOolite?.shipKey).toBe("cobra3-player");
    expect(hull.extrasOolite?.gloss).toBe(0.8);
    expect(hull.extrasOolite?.shininess).toBe(42);
    expect(hull.extrasOolite?.specular_color).toEqual([0.25, 0.25, 0.25]);

    const bytes = buildCobraGlb(cobraMesh, cobraEntry);
    const { json } = readChunks(bytes);
    const document = await readWithReader(bytes);
    const materials = document.getRoot().listMaterials();
    const hullMaterial = materials.find(
      (material) => material.getName() === "Hull",
    );
    const gunMaterial = materials.find(
      (material) => material.getName() === "Gun",
    );
    if (hullMaterial === undefined || gunMaterial === undefined) {
      throw new Error("the reader lost a Cobra material");
    }

    expect(hullMaterial.getBaseColorTexture()?.getURI()).toBe(
      "../textures/oolite_cobra3_diffuse.webp",
    );
    expect(hullMaterial.getNormalTexture()?.getURI()).toBe(
      "../textures/oolite_cobra3_normal.webp",
    );
    expect(hullMaterial.getEmissiveTexture()?.getURI()).toBe(
      "../textures/oolite_cobra3_diffuse_emissive.png",
    );
    expect(gunMaterial.getEmissiveTexture()).toBeNull();

    const hullJson = json.materials.find(
      (material) => material.name === "Hull",
    );
    const gunJson = json.materials.find((material) => material.name === "Gun");
    if (hullJson === undefined || gunJson === undefined) {
      throw new Error("the GLB JSON lost a Cobra material");
    }
    expect(hullJson.pbrMetallicRoughness.metallicFactor).toBe(0);
    expect(hullJson.pbrMetallicRoughness.roughnessFactor).toBeCloseTo(0.2, 9);
    expect(imageUri(json, hullJson.normalTexture?.index)).toBe(
      "../textures/oolite_cobra3_normal.webp",
    );
    expect(
      imageUri(
        json,
        hullJson.extensions?.KHR_materials_specular?.specularTexture?.index,
      ),
    ).toBe("../textures/oolite_cobra3_specular.webp");
    // The same image drives the specular colour (RGB) and strength (alpha).
    const hullSpecular = hullJson.extensions?.KHR_materials_specular;
    expect(hullSpecular?.specularColorTexture?.index).toBe(
      hullSpecular?.specularTexture?.index,
    );
    expect(hullSpecular?.specularColorFactor).toEqual([1, 1, 1]);
    expect(gunJson.extensions?.KHR_materials_specular).toBeUndefined();
    expect(json.extensionsUsed).toEqual([
      "KHR_materials_specular",
      "EXT_texture_webp",
    ]);
    // There is no PNG fallback, so a loader without WebP support must refuse
    // the file instead of drawing untextured.
    expect(json.extensionsRequired).toEqual(["EXT_texture_webp"]);
    for (const texture of json.textures) {
      const webp = texture.extensions?.EXT_texture_webp;
      const index = texture.source ?? webp?.source;
      if (index === undefined) throw new Error("a texture names no image");
      const uri = at(json.images, index).uri;
      if (uri.endsWith(".webp")) {
        // Core glTF images are PNG or JPEG: a WebP has no core `source`.
        expect(texture.source, uri).toBeUndefined();
        expect(webp, uri).toBeDefined();
      } else {
        expect(uri).toMatch(/_emissive\.png$/);
        expect(texture.source, uri).toBeDefined();
        expect(webp, uri).toBeUndefined();
      }
    }

    // D-20 keeps the textures out of the container. The reader refuses a GLB
    // with external images, which is exactly the proof that they stayed
    // external rather than being silently embedded.
    await expect(new NodeIO().readBinary(bytes)).rejects.toThrow(
      "Cannot resolve external images with binaryToJSON()",
    );
  });

  it("emits the four-part Coriolis composite with its own local transforms", async () => {
    const bytes = buildStationGlb(coriolisParts());
    const { json } = readChunks(bytes);
    const document = await readWithReader(bytes);

    expect(json.nodes.map((node) => node.name)).toEqual([
      "hull",
      "faceplate",
      "tris",
      "dock",
    ]);
    expect(json.meshes).toHaveLength(4);
    expect(json.materials).toHaveLength(4);
    expect(document.getRoot().listNodes()).toHaveLength(4);
    expect(document.getRoot().listMeshes()).toHaveLength(4);

    // The dock's authored +500.2561 is negated by the conversion, and the value
    // is copied from the resolved subentity exactly: no re-typing, no tidying.
    expect(json.nodes.map((node) => node.translation)).toEqual([
      golden.coriolis.hull.translation,
      golden.coriolis.faceplate.translation,
      golden.coriolis.tris.translation,
      golden.coriolis.dock.translation,
    ]);
    expect(at(json.nodes, 3).translation).toEqual([0, 0, -500.2561]);

    const hullPrimitive = at(json.meshes, 0).primitives[0];
    const hullPosition = at(
      json.accessors,
      hullPrimitive?.attributes.POSITION ?? 0,
    );
    // Source z was [-500, 495.918]; the reflection swaps and negates it.
    expect(hullPosition.min?.[2]).toBeCloseTo(-495.918, 3);
    expect(hullPosition.max?.[2]).toBeCloseTo(500, 3);

    const dockPrimitive = at(json.meshes, 3).primitives[0];
    const dockPosition = at(
      json.accessors,
      dockPrimitive?.attributes.POSITION ?? 0,
    );
    // Source z was [-250, 0], so the converted local range is [0, 250].
    expect(dockPosition.min?.[2]).toBe(0);
    expect(dockPosition.max?.[2]).toBe(250);
  });

  it("pins every Coriolis node's converted bounds against the golden", async () => {
    expect(golden.version).toBe(1);
    const bytes = buildStationGlb(coriolisParts());
    const document = await readWithReader(bytes);

    const expected: readonly (readonly [string, CoriolisNodeGolden])[] = [
      ["hull", golden.coriolis.hull],
      ["faceplate", golden.coriolis.faceplate],
      ["tris", golden.coriolis.tris],
      ["dock", golden.coriolis.dock],
    ];

    for (const [name, record] of expected) {
      const node = document
        .getRoot()
        .listNodes()
        .find((candidate) => candidate.getName() === name);
      if (node === undefined) throw new Error(`the reader lost node "${name}"`);
      expect(node.getTranslation()).toEqual([...record.translation]);

      const mesh = node.getMesh();
      if (mesh === null) throw new Error(`node "${name}" has no mesh`);
      const primitives = mesh.listPrimitives();
      expect(primitives, name).toHaveLength(1);
      const position = at(primitives, 0).getAttribute("POSITION");
      if (position === null) throw new Error(`node "${name}" has no POSITION`);
      expect(position.getMin([]), `${name} min`).toEqual([
        ...record.converted.min,
      ]);
      expect(position.getMax([]), `${name} max`).toEqual([
        ...record.converted.max,
      ]);
    }
  });

  it("fronts Oolite's converted normal on all 2,226 Coriolis faces", () => {
    const meshes = coriolisMeshes();
    let total = 0;
    for (const name of ["hull", "faceplate", "tris", "dock"] as const) {
      total += assertFrontFaces(meshes[name], false);
    }
    expect(total).toBe(2226);
  });

  it("draws each Coriolis part's material set from its own owning entry", async () => {
    const bytes = buildStationGlb(coriolisParts());
    const { json } = readChunks(bytes);
    const document = await readWithReader(bytes);

    const expected: readonly (readonly [string, readonly string[]])[] = [
      [
        "hull",
        [
          "oolite_coriolis_diffuse.png",
          "oolite_coriolis_normal.png",
          "oolite_coriolis_specular.png",
          "oolite_coriolis_diffuse_emissive.png",
        ],
      ],
      [
        "faceplate",
        [
          "oolite_coriolis_faceplate_diffuse.png",
          "oolite_coriolis_faceplate_normal.png",
          "oolite_coriolis_faceplate_specular.png",
          "oolite_coriolis_faceplate_diffuse_emissive.png",
        ],
      ],
      [
        "tris",
        [
          "oolite_coriolis_tris_diffuse.png",
          "oolite_coriolis_tris_normal.png",
          "oolite_coriolis_tris_specular.png",
          "oolite_coriolis_tris_diffuse_emissive.png",
        ],
      ],
      [
        "dock",
        [
          "oolite_coriolis_dock_diffuse.png",
          "oolite_coriolis_dock_normal.png",
          "oolite_coriolis_dock_diffuse_emissive.png",
        ],
      ],
    ];

    for (const [name, maps] of expected) {
      const jsonMaterial = json.materials.find(
        (candidate) => candidate.name === at(maps, 0),
      );
      if (jsonMaterial === undefined) {
        throw new Error(`no material for the "${name}" diffuse`);
      }
      expect(
        imageUri(
          json,
          jsonMaterial.pbrMetallicRoughness.baseColorTexture?.index,
        ),
      ).toBe(`../textures/${encodedTextureFile(at(maps, 0))}`);
      expect(imageUri(json, jsonMaterial.normalTexture?.index)).toBe(
        `../textures/${encodedTextureFile(at(maps, 1))}`,
      );
      if (maps.length === 4) {
        expect(imageUri(json, jsonMaterial.emissiveTexture?.index)).toBe(
          `../textures/${encodedTextureFile(at(maps, 3))}`,
        );
        expect(
          imageUri(
            json,
            jsonMaterial.extensions?.KHR_materials_specular?.specularTexture
              ?.index,
          ),
        ).toBe(`../textures/${encodedTextureFile(at(maps, 2))}`);
      } else {
        // The dock authors no specular map at all.
        expect(jsonMaterial.extensions?.KHR_materials_specular).toBeUndefined();
        expect(imageUri(json, jsonMaterial.emissiveTexture?.index)).toBe(
          `../textures/${encodedTextureFile(at(maps, 2))}`,
        );
      }
      // The alpha channel is an emission mask, never opacity.
      expect(jsonMaterial.alphaMode).toBeUndefined();
    }

    // A single shipDef for all four meshes would texture only the hull, so three
    // of these four base colours would vanish. Assert the distinct set instead.
    const baseColours = json.materials.map((material) =>
      imageUri(json, material.pbrMetallicRoughness.baseColorTexture?.index),
    );
    expect(baseColours).toEqual([
      "../textures/oolite_coriolis_diffuse.webp",
      "../textures/oolite_coriolis_faceplate_diffuse.webp",
      "../textures/oolite_coriolis_tris_diffuse.webp",
      "../textures/oolite_coriolis_dock_diffuse.webp",
    ]);

    const hullMaterial = document
      .getRoot()
      .listMaterials()
      .find(
        (candidate) => candidate.getName() === "oolite_coriolis_diffuse.png",
      );
    if (hullMaterial === undefined)
      throw new Error("the hull material is missing");
    expect(hullMaterial.getBaseColorTexture()?.getURI()).toBe(
      "../textures/oolite_coriolis_diffuse.webp",
    );

    const hull = json.materials.find(
      (candidate) => candidate.name === "oolite_coriolis_diffuse.png",
    );
    if (hull === undefined) throw new Error("the hull material is missing");
    expect(hull.pbrMetallicRoughness.metallicFactor).toBe(0);
    // gloss 1.0 clamps to the 0.04 floor.
    expect(hull.pbrMetallicRoughness.roughnessFactor).toBe(0.04);
    expect(hull.extras?.oolite?.emission_modulate_color).toEqual({
      red: 6750.952,
      green: 6780.963,
      blue: 3280.8824,
    });
    const normalized = hull.extras?.oolite?.emissionModulateColorNormalized as
      readonly number[] | undefined;
    if (normalized === undefined)
      throw new Error("no normalized emission colour");
    expect(normalized).toHaveLength(3);
    expect(at(normalized, 0)).toBeCloseTo(26.474, 3);
    expect(at(normalized, 1)).toBeCloseTo(26.592, 3);
    expect(at(normalized, 2)).toBeCloseTo(12.866, 3);
    expect(hull.extras?.oolite?.gloss).toBe(1);
    expect(hull.extras?.oolite?.shipKey).toBe("coriolis-station");
  });

  it("pins the emitted UV handedness in glTF texture space", () => {
    expect(golden.uvBasis).toContain("u right, v down");

    const cobraPrimitives = convertMesh(cobraMesh, cobraMode, "gltf");
    expect(countUvSigns(cobraMesh, cobraPrimitives)).toEqual(
      golden.cobra3.uvSigns,
    );

    const dockMesh = loadMesh(CORIOLIS_FILES.dock);
    const dockMode = selectNormalMode(dockMesh, { smooth: false });
    repairWinding(dockMesh, dockMode);
    const dockPrimitives = convertMesh(dockMesh, dockMode, "gltf");
    expect(countUvSigns(dockMesh, dockPrimitives)).toEqual(
      golden.coriolis.dock.uvSigns,
    );

    // The 14 faces that open down the station's -Z axis all share the recorded
    // sign, which is what the visual letterbox check confirms by eye.
    const mouth = mouthFaceAreas(dockMesh, dockPrimitives);
    expect(mouth).toHaveLength(golden.coriolis.dock.mouthFaces ?? 0);
    for (const area of mouth) expect(area).toBeLessThan(0);

    // The geometry signed area is taken against the converted face normal and
    // is positive by construction, so it is not compared with the UV sign.
    const dockFront = assertFrontFaces(loadMesh(CORIOLIS_FILES.dock), false);
    expect(dockFront).toBe(330);
  });

  it("keeps every UV inside the unit square and divides only by the declared scale", () => {
    const models: readonly (readonly [string, boolean])[] = [
      ["oolite_cobra3.dat", false],
      ["oolite_coriolis.dat", false],
      ["oolite_coriolis_faceplate.dat", false],
      ["oolite_coriolis_tris.dat", false],
      ["oolite_coriolis_dock.dat", false],
    ];

    for (const [filename, smooth] of models) {
      const mesh = loadMesh(filename);
      const source = readRepo(`${MODELS}/${filename}`);
      const scales = textureScales(source);
      expect(scales, filename).toHaveLength(mesh.nfaces);
      for (const scale of scales) {
        // All five vendored models declare 1.0 1.0, so no UV was divided by a
        // PNG's pixel size.
        expect(scale.maxX, filename).toBe("1.0");
        expect(scale.maxY, filename).toBe("1.0");
      }

      const mode = selectNormalMode(mesh, { smooth });
      repairWinding(mesh, mode);
      const primitives = convertMesh(mesh, mode, "gltf");
      const cursors = mesh.materials.map(() => 0);
      let emitted = 0;
      for (let faceIndex = 0; faceIndex < mesh.faces.length; faceIndex++) {
        const corners = faceCorners(mesh, primitives, faceIndex, cursors);
        const face = at(mesh.faces, faceIndex);
        for (let corner = 0; corner < 3; corner++) {
          const uv = at(corners.uvs, corner);
          expect(
            uv[0],
            `${filename} face ${String(faceIndex)} u`,
          ).toBeGreaterThanOrEqual(0);
          expect(
            uv[0],
            `${filename} face ${String(faceIndex)} u`,
          ).toBeLessThanOrEqual(1);
          expect(
            uv[1],
            `${filename} face ${String(faceIndex)} v`,
          ).toBeGreaterThanOrEqual(0);
          expect(
            uv[1],
            `${filename} face ${String(faceIndex)} v`,
          ).toBeLessThanOrEqual(1);
          // Unchanged from ParsedMesh within float32 storage: the converter
          // applies no flip and no extra scale.
          const authored = at(face.uv, corner);
          expect(uv[0]).toBeCloseTo(authored[0], 6);
          expect(uv[1]).toBeCloseTo(authored[1], 6);
          emitted += 1;
        }
      }
      expect(emitted).toBe(mesh.faces.length * 3);
    }
  });
});

function readRepoBytes(relative: string): Uint8Array {
  return new Uint8Array(
    readFileSync(new URL(`../../../${relative}`, import.meta.url)),
  );
}

function stem(file: string, suffix: string): string {
  expect(file.endsWith(suffix), `${file} ends with ${suffix}`).toBe(true);
  return file.slice(0, -suffix.length);
}

function soleElement(list: readonly string[] | undefined): string {
  expect(list).toHaveLength(1);
  return at(list ?? [], 0);
}

interface Rebuilt {
  readonly emitted: ReadonlyMap<string, Uint8Array>;
  readonly outcomes: ReadonlyMap<string, MergeOutcome>;
  readonly models: Readonly<Record<string, ParsedMesh>>;
  readonly entries: Readonly<Record<string, ShipEntry>>;
}

let rebuiltOnce: Promise<Rebuilt> | undefined;

/**
 * The generator's own GLB emission, run once over the vendored inputs: the merge
 * plan of every NPC hull and every emitted binary. The committed bytes are
 * compared against this, so the expectation comes from the converter and its
 * refusal function, never from a hand-written list of hulls.
 */
function rebuildAll(): Promise<Rebuilt> {
  rebuiltOnce ??= (async (): Promise<Rebuilt> => {
    const models: Record<string, ParsedMesh> = {};
    for (const files of Object.values(MODEL_SOURCE_FILES)) {
      for (const file of files) models[file] ??= loadMesh(file);
    }
    const entries: Record<string, ShipEntry> = {};
    for (const entry of catalogue.entries) {
      entries[entry.key] = { key: entry.key, shipDef: entry.shipDef };
    }
    const outcomes = planHullMerges(
      models,
      entries,
      await loadTextureImages(
        process.cwd(),
        hullTextureNames(models, entries, MERGED_NPC_GLBS),
      ),
      MERGED_NPC_GLBS,
    );
    const emitted = new Map<string, Uint8Array>();
    for (const model of emitModels(models, entries, outcomes)) {
      emitted.set(model.path.replace("public/models/", ""), model.bytes);
    }
    return { emitted, outcomes, models, entries };
  })();
  return rebuiltOnce;
}

/**
 * The single-mesh GLB checks shared by the NPC ships and the debris models:
 * rows, committed bytes, materials, texture closure, the independent reader,
 * winding and bounds.
 */
async function assertSingleMeshGlb(
  file: string,
  nameRule: (model: string, owner: string) => string,
): Promise<void> {
  const source = soleElement(MODEL_SOURCE_FILES[file]);
  const owner = soleElement(EMITTED_ENTRIES[file]);
  const entry = shipEntry(owner);

  // (a) one owner, one source, and the naming rule closes the loop.
  expect(nameRule(source, owner)).toBe(file);
  expect(entry.shipDef.model).toBe(source);

  // (b) the committed bytes are a fresh build of the row.
  const committed = readRepoBytes(`public/models/${file}`);
  const mesh = loadMesh(source);
  const { emitted, outcomes } = await rebuildAll();
  const rebuilt = emitted.get(file);
  if (rebuilt === undefined) throw new Error(`${file} was not emitted`);
  expect(sha256Hex(committed)).toBe(sha256Hex(rebuilt));
  // A hull the merge refused is still built from its own primitives. Its
  // scene extras hold the owner's flasher lights (the police Vipers, plan
  // 25-17) beside the refusal record.
  const outcome = outcomes.get(file);
  if (outcome?.kind !== "merged") {
    const lights = flasherLights(entry);
    const extras = {
      ...(lights.length === 0
        ? {}
        : { oolite: { flashers: { [owner]: lights } } }),
      ...(outcome?.kind === "refused"
        ? {
            wegolite: {
              mergeRefusal: {
                condition: outcome.refusal.condition,
                detail: outcome.refusal.detail,
              },
            },
          }
        : {}),
    };
    expect(sha256Hex(committed)).toBe(
      sha256Hex(
        buildShipGlb(
          stem(file, ".glb"),
          stem(source, ".dat"),
          loadMesh(source),
          entry,
          Object.keys(extras).length === 0 ? undefined : extras,
        ),
      ),
    );
  }

  // (c) one node (the hull), one mesh, one primitive and material per authored
  // material, every name a key of the owner's material table or, for a
  // legacy-textured wreck, a name of its legacy texture list.
  const { json } = readChunks(committed);
  expect(json.nodes).toHaveLength(1);
  expect(at(json.nodes, 0).name).toBe(stem(file, ".glb"));
  expect(json.meshes).toHaveLength(1);
  const jsonMesh = at(json.meshes, 0);
  expect(jsonMesh.name).toBe(stem(source, ".dat"));
  if (outcome?.kind === "merged") {
    // One primitive and one material, built from every authored primitive.
    expect(jsonMesh.primitives).toHaveLength(1);
    expect(json.materials).toHaveLength(1);
  } else {
    expect(jsonMesh.primitives).toHaveLength(mesh.materials.length);
    expect(json.materials).toHaveLength(mesh.materials.length);
    for (const material of json.materials) {
      expect([
        ...Object.keys(entry.shipDef.materials),
        ...(LEGACY_TEXTURED_ENTRIES[owner] ?? []),
      ]).toContain(material.name);
    }
  }
  // A refusal is recorded in the GLB; a merged or single hull carries none.
  const refusalRecord = (
    json as {
      scenes?: { extras?: { wegolite?: { mergeRefusal?: unknown } } }[];
    }
  ).scenes?.[0]?.extras?.wegolite?.mergeRefusal;
  if (outcome?.kind === "refused") {
    expect(refusalRecord).toEqual({
      condition: outcome.refusal.condition,
      detail: outcome.refusal.detail,
    });
    expect(["a", "b", "c", "d", "e"]).toContain(outcome.refusal.condition);
  } else {
    expect(refusalRecord).toBeUndefined();
  }

  // (d) every image is an existing sibling texture and the set is exactly the
  // owner's closure: emissive PNG for an emission map, the WebP otherwise.
  const uris = json.images.map((image) => image.uri);
  for (const uri of uris) {
    expect(uri.startsWith("../textures/"), uri).toBe(true);
    expect(
      existsSync(
        new URL(
          `../../../public/textures/${uri.slice("../textures/".length)}`,
          import.meta.url,
        ),
      ),
      uri,
    ).toBe(true);
  }
  expect(uris.some((uri) => uri.endsWith(".webp"))).toBe(true);
  const expectedUris = new Set<string>();
  if (outcome?.kind === "merged") {
    // The atlas images of the merge, content-addressed.
    for (const image of outcome.images) {
      expectedUris.add(`../textures/${encodedTextureFile(image.name)}`);
      expect(image.name, "content address").toMatch(
        /_atlas_[0-9a-f]{12}\.png$/,
      );
    }
  } else {
    for (const [name, references] of resolveReferencedTextures(
      catalogue.entries,
    )) {
      for (const reference of references) {
        if (reference.shipKey !== owner) continue;
        expectedUris.add(
          `../textures/${
            reference.mapKind === "emission"
              ? emissiveFile(name)
              : encodedTextureFile(name)
          }`,
        );
      }
    }
  }
  expect([...new Set(uris)].sort()).toEqual([...expectedUris].sort());

  // (e) the independent reader accepts the committed bytes.
  await expect(readWithReader(committed)).resolves.toBeDefined();

  // (f) every face fronts Oolite's converted normal.
  const checked = assertFrontFaces(loadMesh(source), entry.shipDef.smooth);
  expect(checked).toBe(mesh.faces.length);
  expect(checked).toBeGreaterThan(0);

  // (g) the converted span equals the recorded MODEL_BOUNDS span per axis (the
  // axis conversion only mirrors z, so spans are unchanged).
  const recorded = MODEL_BOUNDS[source];
  if (recorded === undefined) {
    throw new Error(`no MODEL_BOUNDS for ${source}`);
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const primitive of jsonMesh.primitives) {
    const accessor = at(json.accessors, primitive.attributes.POSITION);
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(at(min, axis), at(accessor.min ?? [], axis));
      max[axis] = Math.max(at(max, axis), at(accessor.max ?? [], axis));
    }
  }
  [recorded.x, recorded.y, recorded.z].forEach((target, axis) => {
    const measured = at(max, axis) - at(min, axis);
    expect(
      Math.abs(measured - target) / target,
      `axis ${String(axis)}`,
    ).toBeLessThan(1e-3);
  });
}

describe("NPC ship GLBs", () => {
  it.each([...NPC_SHIP_GLBS])(
    "%s is pinned by rows, bytes and geometry",
    async (file) => {
      await assertSingleMeshGlb(file, (_model, owner) => npcGlbFile(owner));
    },
    // The first case plans the merge of every NPC hull (the vendored maps are
    // decoded and the atlases built); the others reuse it.
    300_000,
  );
});

/** HSB(hue, 0.75, 1) as Oolite's `setUpColors` builds it, worked by hand. */
const HUE_260 = [0.5, 0.25, 1] as const;
const HUE_310 = [1, 0.25, 0.875] as const;

interface ViperLight {
  readonly position: readonly [number, number, number];
  readonly size: number;
  readonly frequency: number;
  readonly phase: number;
  readonly brightFraction: number;
  readonly colors: readonly (readonly [number, number, number])[];
}

/**
 * One police Viper light: every one sets `size = 6` and `bright_fraction =
 * 0.3` and no frequency, so it blinks at the registry's 2.0.
 */
function viperLight(
  position: readonly [number, number, number],
  phase: number,
  colour: readonly [number, number, number],
): ViperLight {
  return {
    position,
    size: 6,
    frequency: 2,
    phase,
    brightFraction: 0.3,
    colors: [colour],
  };
}

/**
 * The eight flashers of `oolite_template_viper`, transcribed by hand from
 * `third_party/oolite/Config/shipdata.plist` lines 3889-3961 (the interceptor
 * lists the same eight at 4028-4100, and `oolite_template_viper-pursuit` is
 * `like_ship` of the Viper), z negated: four at negative x with hue 260, four
 * at positive x with hue 310 (todo `2026-11-29-police-viper-flashers`).
 */
const VIPER_FLASHERS: readonly ViperLight[] = [
  viperLight([-21.88, 0, 20.63], 0.6, HUE_260),
  viperLight([-18.75, 0, 13.75], 0.7, HUE_260),
  viperLight([-15.63, 0, 6.88], 0.8, HUE_260),
  viperLight([-12.5, 0, 0], 0.9, HUE_260),
  viperLight([21.88, 0, 20.63], 0.6, HUE_310),
  viperLight([18.75, 0, 13.75], 0.7, HUE_310),
  viperLight([15.63, 0, 6.88], 0.8, HUE_310),
  viperLight([12.5, 0, 0], 0.9, HUE_310),
];

const VIPER_FILES = [
  ["viper.glb", "viper"],
  ["viper-interceptor.glb", "viper-interceptor"],
  ["viper-pursuit.glb", "viper-pursuit"],
] as const;

/** The committed GLB's scene flasher map, if any. */
function committedFlashers(file: string): Record<string, unknown> | undefined {
  const { json } = readChunks(readRepoBytes(`public/models/${file}`));
  return json.scenes[0]?.extras?.oolite?.flashers;
}

/** `light` equals `expected`, the colour components to 12 decimals. */
function expectViperLight(
  light: unknown,
  expected: ViperLight,
  label: string,
): void {
  const { colors, ...rest } = expected;
  expect(light, label).toMatchObject(rest);
  const actual: unknown =
    typeof light === "object" && light !== null
      ? Reflect.get(light, "colors")
      : undefined;
  const list: readonly unknown[] = Array.isArray(actual) ? actual : [];
  expect(list, label).toHaveLength(colors.length);
  colors.forEach((colour, index) => {
    const read: unknown = list[index];
    colour.forEach((component, axis) => {
      const value: unknown = Array.isArray(read) ? read[axis] : undefined;
      expect(
        typeof value === "number" ? value : Number.NaN,
        `${label} colour ${String(index)}.${String(axis)}`,
      ).toBeCloseTo(component, 12);
    });
  });
}

/** The GLB's JSON with `extras.oolite` dropped from its scenes, and its BIN hash. */
function withoutLights(bytes: Uint8Array): { json: unknown; bin: string } {
  const { json, bin } = readChunks(bytes);
  const scenes = json.scenes.map((scene) => {
    const { extras, ...plain } = scene;
    if (extras === undefined) return plain;
    const others = Object.fromEntries(
      Object.entries(extras).filter(([key]) => key !== "oolite"),
    );
    return Object.keys(others).length === 0
      ? plain
      : { ...plain, extras: others };
  });
  return { json: { ...json, scenes }, bin: sha256Hex(bin) };
}

/** `record[key]` when `record` is an object, else undefined. */
function field(record: unknown, key: string): unknown {
  return typeof record === "object" && record !== null
    ? Reflect.get(record, key)
    : undefined;
}

describe("the police Viper flashers (plan 25-17)", () => {
  it.each(VIPER_FILES)(
    "the committed %s carries the Viper template's eight lights under %s, light by light",
    (file, shipKey) => {
      const flashers = committedFlashers(file);
      expect(Object.keys(flashers ?? {})).toEqual([shipKey]);
      const raw = flashers?.[shipKey];
      const list: readonly unknown[] = Array.isArray(raw) ? raw : [];
      expect(list).toHaveLength(8);
      VIPER_FLASHERS.forEach((light, index) => {
        expectViperLight(
          list[index],
          light,
          `${file} flasher ${String(index)}`,
        );
      });
    },
  );

  it("leaves every other NPC ship, debris and missile GLB without a flasher list", () => {
    const vipers = new Set<string>(VIPER_FILES.map(([file]) => file));
    const others = [...NPC_SHIP_GLBS, ...DEBRIS_GLBS, ...MISSILE_GLBS].filter(
      (file) => !vipers.has(file),
    );
    expect(others.length).toBeGreaterThanOrEqual(20);
    for (const file of others) {
      expect(committedFlashers(file), file).toBeUndefined();
    }
  });

  it("changes only the scene extras of the three Vipers: their mesh and textures equal a build without lights", async () => {
    const { emitted, outcomes, models, entries } = await rebuildAll();
    const dark: Record<string, ShipEntry> = { ...entries };
    for (const [, shipKey] of VIPER_FILES) {
      const entry = entries[shipKey];
      if (entry === undefined) throw new Error(`no entry ${shipKey}`);
      dark[shipKey] = withoutFlashers(entry);
    }
    const darkBuild = new Map(
      emitModels(models, dark, outcomes).map((model) => [
        model.path.replace("public/models/", ""),
        model.bytes,
      ]),
    );
    for (const [file] of VIPER_FILES) {
      const lit = emitted.get(file);
      const unlit = darkBuild.get(file);
      if (lit === undefined || unlit === undefined) {
        throw new Error(`${file} was not emitted`);
      }
      expect(committedFlashers(file), file).toBeDefined();
      expect(sha256Hex(lit), file).not.toBe(sha256Hex(unlit));
      expect(withoutLights(lit), file).toEqual(withoutLights(unlit));
    }
  }, 300_000);

  it("keeps a refused Viper hull's refusal record beside its lights", async () => {
    const { outcomes, models, entries } = await rebuildAll();
    const refused = new Map(outcomes);
    refused.set("viper.glb", {
      kind: "refused",
      refusal: { condition: "a", detail: "test refusal" },
    });
    const model = emitModels(models, entries, refused).find(
      (item) => item.path === "public/models/viper.glb",
    );
    if (model === undefined) throw new Error("viper.glb was not emitted");
    const extras: unknown = readChunks(model.bytes).json.scenes[0]?.extras;
    expect(extras).toMatchObject({
      wegolite: { mergeRefusal: { condition: "a", detail: "test refusal" } },
    });
    const raw = field(field(field(extras, "oolite"), "flashers"), "viper");
    expect(Array.isArray(raw) ? raw : []).toHaveLength(8);
  }, 300_000);
});

describe("the winding repair runs once per build (TOOLS-WR-02)", () => {
  // A legacy NPC hull (no NORMALS block) with one face whose stored normal
  // agrees with the computed one on two components and disagrees on the third.
  // One repair swaps it; a second repair swaps it back, so a build that
  // repaired a shared parsed mesh twice would emit the face reversed.
  const SOURCE = "oolite_krait.dat";
  const FILE = "krait.glb";

  function fixture(): ParsedMesh {
    const mesh = loadMesh(SOURCE);
    const face = mesh.faces.find(
      (candidate) =>
        Math.abs(candidate.normal.x) > 0.05 &&
        Math.abs(candidate.normal.y) > 0.05 &&
        Math.abs(candidate.normal.z) > 0.05,
    );
    if (face === undefined) throw new Error(`${SOURCE}: no oblique face`);
    face.normal = { ...face.normal, z: -face.normal.z };
    return mesh;
  }

  it("repairs a shared legacy mesh once through planHullMerges and emitModels", () => {
    expect(MODEL_SOURCE_FILES[FILE]).toEqual([SOURCE]);
    const owner = soleElement(EMITTED_ENTRIES[FILE]);
    const entry = shipEntry(owner);
    const mode = selectNormalMode(fixture(), { smooth: entry.shipDef.smooth });
    expect(mode).not.toBe("explicit");

    // The fixture is sensitive: a second repair undoes the first.
    const probe = fixture();
    expect(repairWinding(probe, mode)).toBe(1);
    expect(repairWinding(probe, mode)).toBe(1);

    const models: Record<string, ParsedMesh> = {};
    for (const files of Object.values(MODEL_SOURCE_FILES)) {
      for (const file of files) models[file] ??= loadMesh(file);
    }
    models[SOURCE] = fixture();
    const entries: Record<string, ShipEntry> = {};
    for (const compiled of catalogue.entries) {
      entries[compiled.key] = { key: compiled.key, shipDef: compiled.shipDef };
    }
    const merges = planHullMerges(
      models,
      entries,
      () => {
        throw new Error("a single-primitive hull reads no texture");
      },
      [FILE],
    );
    expect(merges.get(FILE)?.kind).toBe("single");
    // The plan leaves the shared parsed mesh as it was read.
    expect(models[SOURCE]).toEqual(fixture());

    const emitted = emitModels(models, entries, merges).find((model) =>
      model.path.endsWith(`/${FILE}`),
    );
    const once = buildShipGlb(
      FILE.slice(0, -".glb".length),
      SOURCE.slice(0, -".dat".length),
      fixture(),
      entry,
    );
    expect(emitted?.bytes).toEqual(once);
    expect(models[SOURCE]).toEqual(fixture());

    // A double repair would emit different bytes: build a mesh that has been
    // repaired once already, so the build's own repair is the second one.
    const repairedTwice = fixture();
    repairWinding(repairedTwice, mode);
    const doubled = buildShipGlb(
      FILE.slice(0, -".glb".length),
      SOURCE.slice(0, -".dat".length),
      repairedTwice,
      entry,
    );
    expect(Buffer.from(once).equals(Buffer.from(doubled))).toBe(false);
  }, 120_000);
});

describe("debris GLBs", () => {
  it.each([...DEBRIS_GLBS])(
    "%s is pinned by rows, bytes and geometry",
    async (file) => {
      await assertSingleMeshGlb(file, debrisGlbFile);
    },
  );
});

describe("missile GLBs (plan 34-11)", () => {
  it.each([...MISSILE_GLBS])(
    "%s is pinned by rows, bytes and geometry",
    async (file) => {
      await assertSingleMeshGlb(file, (_model, owner) => npcGlbFile(owner));
    },
    // Alone, the first case plans the merge of every NPC hull (rebuildAll).
    300_000,
  );

  // The triangle counts are the NFACES of the two .dat files.
  it.each([
    ["missile.glb", 190, "oolite_missile_diffuse"],
    ["ecm-proof-missile.glb", 358, "oolite_missile_hardhead_diffuse"],
  ])(
    "%s draws %i triangles with one glowing hull material",
    (file, triangles, texture) => {
      const { json } = readChunks(readRepoBytes(`public/models/${file}`));
      expect(json.materials.map((material) => material.name)).toEqual(["Hull"]);
      const hull = at(json.materials, 0);
      expect(
        imageUri(json, hull.pbrMetallicRoughness.baseColorTexture?.index),
      ).toBe(`../textures/${texture}.webp`);
      expect(imageUri(json, hull.emissiveTexture?.index)).toBe(
        `../textures/${texture}_emissive.png`,
      );
      const primitive = at(at(json.meshes, 0).primitives, 0);
      expect(at(json.accessors, primitive.indices).count).toBe(triangles * 3);
    },
  );
});

describe("the legacy texture rule (DATA-16, T-16-10)", () => {
  const wreck = shipEntry("wreckage-component");

  function refusal(run: () => unknown): ContentError {
    let caught: unknown;
    try {
      run();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ContentError);
    return caught as ContentError;
  }

  it("lists exactly the five wrecks, each with wreck.png", () => {
    expect(LEGACY_TEXTURED_ENTRIES).toEqual({
      "wreckage-component": ["wreck.png"],
      "more-wreckage2": ["wreck.png"],
      "more-wreckage3": ["wreck.png"],
      "more-wreckage4": ["wreck.png"],
      "more-wreckage5": ["wreck.png"],
    });
    expect(Object.keys(wreck.shipDef.materials)).toEqual([]);
  });

  it("projects Oolite's default material for a listed texture", () => {
    const material = materialFor("wreck.png", wreck.shipDef, wreck.key);
    expect(material.baseColorTexture).toBe("wreck.png");
    expect(material.roughnessFactor).toBe(1);
    expect(material.normalTexture).toBeNull();
    expect(material.specularTexture).toBeNull();
    expect(material.emissiveTexture).toBeNull();
  });

  it("still fails the same key for an entry outside the list", () => {
    const viper = shipEntry("viper");
    expect(
      refusal(() => materialFor("wreck.png", viper.shipDef, viper.key)).code,
    ).toBe("SCHEMA");
    expect(
      refusal(() => materialFor("wreck.png", wreck.shipDef, "wreckage-chunk"))
        .code,
    ).toBe("SCHEMA");
  });

  it("still fails a non-listed or non-.png key for a legacy entry", () => {
    for (const key of ["Hull", "wreck", "other.png"]) {
      expect(
        refusal(() => materialFor(key, wreck.shipDef, wreck.key)).code,
      ).toBe("SCHEMA");
    }
  });

  it("fails a wreck mesh naming a material outside its listed textures", () => {
    const mesh = loadMesh("wreck1.dat");
    const renamed: ParsedMesh = {
      ...mesh,
      materials: mesh.materials.map((material) => ({
        ...material,
        name: "Hull",
      })),
    };
    // The authored material keeps materialFor from failing first, so the
    // rejection is the legacy list check itself.
    const authored: ShipEntry = {
      key: wreck.key,
      shipDef: { ...wreck.shipDef, materials: { Hull: {} } },
    };
    const error = refusal(() =>
      buildShipGlb("wreck1", "wreck1", renamed, authored),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.message).toContain("Hull");
  });
});

describe("the NPC GLB naming rule", () => {
  it("maps oolite_<name>.dat to <name>.glb", () => {
    expect(shipGlbFile("oolite_viper.dat")).toBe("viper.glb");
    expect(shipGlbFile("oolite_cobramk1.dat")).toBe("cobramk1.glb");
  });

  it("accepts the hyphen of oolite_boa-mk2.dat (plan 21-08)", () => {
    expect(shipGlbFile("oolite_boa-mk2.dat")).toBe("boa-mk2.glb");
  });

  it("names each NPC GLB after its record key in lower case, passing NPC_GLB_PATH_PATTERN", () => {
    expect(npcGlbFile("viper")).toBe("viper.glb");
    expect(npcGlbFile("morayMED")).toBe("moraymed.glb");
    expect(npcGlbFile("boa-mk2-pirate")).toBe("boa-mk2-pirate.glb");
    for (const file of NPC_SHIP_GLBS) {
      expect(NPC_GLB_PATH_PATTERN.test(`models/${file}`), file).toBe(true);
    }
    // One row per key, lower-cased: no two keys collapse to the same file.
    expect(new Set(NPC_SHIP_KEYS.map(npcGlbFile)).size).toBe(
      NPC_SHIP_KEYS.length,
    );
    expect(NPC_SHIP_KEYS.map(npcGlbFile).sort()).toEqual([...NPC_SHIP_GLBS]);
  });

  it.each(["", "Bad Key", "../viper", "_viper", "viper.v2", "vip\u00e9r"])(
    "refuses the record key %j as a content error",
    (key) => {
      let caught: unknown;
      try {
        npcGlbFile(key);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ContentError);
      expect((caught as ContentError).code).toBe("SCHEMA");
    },
  );

  it.each([
    "viper.dat",
    "oolite_viper.obj",
    "../oolite_viper.dat",
    "oolite_Viper.dat",
    "oolite_.dat",
    "oolite_boa mk2.dat",
    "oolite_boa.mk2.dat",
    "oolite_boa-mk2.dat\n",
    "oolite_boa+mk2.dat",
  ])("refuses %s as a content error", (model) => {
    let caught: unknown;
    try {
      shipGlbFile(model);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ContentError);
    expect((caught as ContentError).code).toBe("SCHEMA");
  });

  it("keeps the row sets consistent in both directions", () => {
    const composites = [
      "buoy.glb",
      "cobra3.glb",
      "coriolis.glb",
      "dodecahedron.glb",
      "icosahedron.glb",
    ];
    for (const rows of [NPC_SHIP_GLBS, DEBRIS_GLBS, MISSILE_GLBS]) {
      expect([...rows]).toEqual(
        [...rows].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      );
      expect(new Set(rows).size).toBe(rows.length);
      for (const composite of composites) {
        expect(rows).not.toContain(composite);
      }
    }
    for (const debris of DEBRIS_GLBS) {
      expect(NPC_SHIP_GLBS).not.toContain(debris);
    }
    for (const missile of MISSILE_GLBS) {
      expect([...NPC_SHIP_GLBS, ...DEBRIS_GLBS]).not.toContain(missile);
    }
    const expected = [
      ...composites,
      ...NPC_SHIP_GLBS,
      ...DEBRIS_GLBS,
      ...MISSILE_GLBS,
    ].sort();
    expect(Object.keys(EMITTED_ENTRIES).sort()).toEqual(expected);
    expect(Object.keys(MODEL_SOURCE_FILES).sort()).toEqual(expected);
  });
});

/**
 * The three station composites come out of one builder (`buildStationGlb`),
 * driven by `STATION_BUILDS`. The Coriolis bytes are the byte-identity contract
 * of Phase 22.1 (ROADMAP Success Criterion 1); the two new stations are checked
 * from the file itself, not by eye: node names in the record's order, each
 * node's materials from its own part's entry, and every image a served file.
 */
describe("the station composites (Phase 22.1)", () => {
  const LAYERS = {
    coriolis: [
      ["hull", "body"],
      ["faceplate", "detail"],
      ["tris", "detail"],
      ["dock", "dock"],
    ],
    dodecahedron: [
      ["hull", "body"],
      ["faceplate", "detail"],
      ["dock", "dock"],
    ],
    icosahedron: [
      ["hull", "detail"],
      ["mainhull", "body"],
      ["dock", "dock"],
    ],
  } as const;

  it("rebuilds the committed Coriolis GLB byte for byte from its four parts", () => {
    const committed = readRepoBytes("public/models/coriolis.glb");

    const fromBuilds = buildStationGlb(stationParts("coriolis"));
    const byHand = buildStationGlb(coriolisParts());

    expect(sha256Hex(byHand)).toBe(sha256Hex(committed));
    expect(sha256Hex(fromBuilds)).toBe(sha256Hex(committed));
  });

  it("refuses a station with no parts", () => {
    expect(() => buildStationGlb([])).toThrow(ContentError);
  });

  describe.each(STATION_BUILDS.map((build) => [build.kind, build] as const))(
    "the %s model",
    (kind, build) => {
      const record = STATION_RECORDS[kind];
      const file = record.glb.slice("models/".length);

      it("is an anchored models path naming a file under public/models", () => {
        expect(NPC_GLB_PATH_PATTERN.test(record.glb)).toBe(true);
        expect(
          existsSync(new URL(`../../../public/${record.glb}`, import.meta.url)),
        ).toBe(true);
        expect(MODEL_SOURCE_FILES[file]).toEqual(
          build.parts.map((p) => p.model),
        );
        expect(EMITTED_ENTRIES[file]).toEqual(build.parts.map((p) => p.owner));
      });

      it("records one render layer per node, one body and one dock", () => {
        expect(record.nodes.map((node) => [node.name, node.layer])).toEqual(
          LAYERS[kind],
        );
        expect(
          record.nodes.filter((node) => node.layer === "body"),
        ).toHaveLength(1);
        expect(
          record.nodes.filter((node) => node.layer === "dock"),
        ).toHaveLength(1);
      });

      it("is a fresh build of the committed bytes", async () => {
        const committed = readRepoBytes(`public/${record.glb}`);
        const { emitted } = await rebuildAll();
        const rebuilt = emitted.get(file);
        if (rebuilt === undefined) throw new Error(`${file} was not emitted`);
        expect(sha256Hex(committed)).toBe(sha256Hex(rebuilt));
      });

      it("has the record's nodes in order, each textured by its own part's entry", () => {
        const { json } = readChunks(readRepoBytes(`public/${record.glb}`));
        expect(json.nodes.map((node) => node.name)).toEqual(
          record.nodes.map((node) => node.name),
        );

        build.parts.forEach((part, index) => {
          const node = at(json.nodes, index);
          const mesh = at(json.meshes, node.mesh);
          const own = Object.keys(shipEntry(part.owner).shipDef.materials);
          expect(own.length, `${part.owner} authors materials`).toBeGreaterThan(
            0,
          );

          const names = mesh.primitives.map(
            (primitive) => at(json.materials, primitive.material).name,
          );
          expect(names.length, `${part.node} primitives`).toBeGreaterThan(0);
          for (const name of names) {
            expect(own, `${part.node} material ${name}`).toContain(name);
          }
          // The part's diffuse image is the re-encoded file of its own entry.
          for (const primitive of mesh.primitives) {
            const material = at(json.materials, primitive.material);
            expect(
              imageUri(
                json,
                material.pbrMetallicRoughness.baseColorTexture?.index,
              ),
            ).toBe(`../textures/${encodedTextureFile(material.name)}`);
          }
        });
      });

      it("references only images the content build serves under public/textures", () => {
        const { json } = readChunks(readRepoBytes(`public/${record.glb}`));
        expect(json.images.length).toBeGreaterThan(0);
        const missing = json.images
          .map((image) => image.uri)
          .filter(
            (uri) =>
              !existsSync(
                new URL(`../../../public/models/${uri}`, import.meta.url),
              ),
          );
        expect(missing).toEqual([]);
      });
    },
  );
});

/** HSB(hue, 0.75, 1) as Oolite's `setUpColors` builds it, worked by hand. */
const HUE_60 = [1, 1, 0.25] as const;
const HUE_75 = [0.8125, 1, 0.25] as const;
const HUE_90 = [0.625, 1, 0.25] as const;
const HUE_105 = [0.4375, 1, 0.25] as const;
const HUE_120 = [0.25, 1, 0.25] as const;

/** One station light: every stock station flasher has size 10, frequency 1. */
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
 * The Coriolis template's 14 flashers, transcribed by hand from
 * `third_party/oolite/Config/shipdata.plist` lines 1763-1874
 * (`oolite_template_coriolis-station`), z negated. No key sets
 * `bright_fraction`, so each light rests at Oolite's 0.5.
 */
const CORIOLIS_FLASHERS = [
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
];

/**
 * The Dodecahedron template's 14 flashers, transcribed by hand from
 * `third_party/oolite/Config/shipdata.plist` lines 1937-2048
 * (`oolite_template_dodecahedron-station`), z negated.
 */
const DODECAHEDRON_FLASHERS = [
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
];

/**
 * The Icosahedron template's 14 flashers, transcribed by hand from
 * `third_party/oolite/Config/shipdata.plist` lines 2394-2505
 * (`oolite_template_icosahedron-station`), z negated.
 */
const ICOSAHEDRON_FLASHERS = [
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
];

/** Each committed station GLB, its ship key and its hand table. */
const STATION_FLASHER_TABLES = [
  ["coriolis.glb", "coriolis-station", CORIOLIS_FLASHERS],
  ["dodecahedron.glb", "dodecahedron-station", DODECAHEDRON_FLASHERS],
  ["icosahedron.glb", "icosahedron-station", ICOSAHEDRON_FLASHERS],
] as const;

/** A one-flasher entry built on the buoy's record, with `fields` authored. */
function oneFlasherEntry(fields: Readonly<Record<string, unknown>>): ShipEntry {
  const buoy = shipEntry("buoy");
  return {
    key: "test-flasher",
    shipDef: {
      ...buoy.shipDef,
      subentities: [
        {
          type: "flasher",
          position: [1, 2, 3],
          color: { hue: 240 },
          ...fields,
        },
      ],
    },
  };
}

/** The entry with its flasher subentities removed. */
function withoutFlashers(entry: ShipEntry): ShipEntry {
  return {
    key: entry.key,
    shipDef: {
      ...entry.shipDef,
      subentities: entry.shipDef.subentities.filter(
        (subentity) => subentity.type !== "flasher",
      ),
    },
  };
}

describe("the station flasher tables (Phase 22.3, WORLD-26)", () => {
  it.each(STATION_FLASHER_TABLES)(
    "the committed %s carries its template's 14 flashers under %s, light by light",
    (file, shipKey, table) => {
      const { json } = readChunks(readRepoBytes(`public/models/${file}`));
      const flashers = json.scenes[0]?.extras?.oolite?.flashers;
      expect(Object.keys(flashers ?? {})).toEqual([shipKey]);
      expect(table).toHaveLength(14);
      const list = flashers?.[shipKey];
      expect(Array.isArray(list) ? list : []).toHaveLength(14);
      table.forEach((light, index) => {
        expect(
          Array.isArray(list) ? list[index] : undefined,
          `${file} flasher ${String(index)}`,
        ).toEqual(light);
      });
    },
  );
});

describe("the converter's flasher refusals (Phase 22.3)", () => {
  it.each([
    ["a zero size", { size: 0 }],
    ["a negative size", { size: -4 }],
    ["a non-finite size", { size: Number.POSITIVE_INFINITY }],
    ["a bright fraction of 0", { bright_fraction: 0 }],
    ["a bright fraction of 1", { bright_fraction: 1 }],
    ["a bright fraction above 1", { bright_fraction: 1.5 }],
    ["a non-finite bright fraction", { bright_fraction: Number.NaN }],
    // Code review IN-07: a present but malformed frequency or phase used to
    // become the default silently.
    ["a non-finite frequency", { frequency: Number.NaN }],
    ["a frequency that is not a number", { frequency: "fast" }],
    ["a non-finite phase", { phase: Number.POSITIVE_INFINITY }],
    ["a phase that is not a number", { phase: "0.5" }],
  ])("fails the build by name for %s", (_label, fields) => {
    expect(() => flasherLights(oneFlasherEntry(fields))).toThrow(ContentError);
    expect(() => flasherLights(oneFlasherEntry(fields))).toThrow(
      /"test-flasher"/,
    );
  });

  it("accepts an authored size and a bright fraction inside (0, 1)", () => {
    const [light] = flasherLights(
      oneFlasherEntry({ size: 0.5, bright_fraction: 0.3 }),
    );
    expect(light?.size).toBe(0.5);
    expect(light?.brightFraction).toBe(0.3);
  });

  it("keeps an authored frequency and phase", () => {
    const [light] = flasherLights(
      oneFlasherEntry({ frequency: 1.5, phase: 0.25 }),
    );
    expect(light?.frequency).toBe(1.5);
    expect(light?.phase).toBe(0.25);
  });

  /** An entry carrying `count` valid flashers. */
  function flasherEntry(count: number): ShipEntry {
    const entry = oneFlasherEntry({});
    const [light] = entry.shipDef.subentities;
    if (light === undefined) throw new Error("expected one flasher");
    return {
      key: entry.key,
      shipDef: {
        ...entry.shipDef,
        subentities: Array.from({ length: count }, () => light),
      },
    };
  }

  it("fails the build by name above the client reader's cap of 32 lights (code review IN-07)", () => {
    expect(flasherLights(flasherEntry(32))).toHaveLength(32);
    expect(() => flasherLights(flasherEntry(33))).toThrow(ContentError);
    expect(() => flasherLights(flasherEntry(33))).toThrow(/"test-flasher"/);
  });
});

describe("the main-station flasher rule (Phase 22.3)", () => {
  /** Every mesh the Cobra and the three station builds read. */
  function stationModels(): Record<string, ParsedMesh> {
    const models: Record<string, ParsedMesh> = {};
    const files = [
      ...(MODEL_SOURCE_FILES["cobra3.glb"] ?? []),
      ...STATION_BUILDS.flatMap((build) =>
        build.parts.map((part) => part.model),
      ),
    ];
    for (const file of files) models[file] = loadMesh(file);
    return models;
  }

  it.each(STATION_BUILDS.map((build) => [build.shipKey, build] as const))(
    "emitModels refuses %s when its root carries no flasher, naming the entry",
    (shipKey, build) => {
      const entries: Record<string, ShipEntry> = {};
      for (const entry of catalogue.entries) {
        entries[entry.key] = { key: entry.key, shipDef: entry.shipDef };
      }
      const root = build.parts[0];
      if (root === undefined) throw new Error(`${shipKey} has no root part`);
      entries[root.owner] = withoutFlashers(shipEntry(root.owner));

      const run = () => emitModels(stationModels(), entries);
      expect(run).toThrow(ContentError);
      expect(run).toThrow(new RegExp(`"${shipKey}" carries no flasher`));
    },
  );

  it("lets buildStationGlb write no flasher extras for a station without flashers", () => {
    const parts = stationParts("coriolis").map((part, index) =>
      index === 0 ? { ...part, entry: withoutFlashers(part.entry) } : part,
    );
    const { json } = readChunks(buildStationGlb(parts));
    expect(json.scenes[0]?.extras).toBeUndefined();
  });
});

describe("the station flashers (Phase 22.3, WORLD-26)", () => {
  it("compiles the Coriolis template's 14 flashers into the committed GLB's scene extras", () => {
    const { json } = readChunks(readRepoBytes("public/models/coriolis.glb"));
    const flashers = json.scenes[0]?.extras?.oolite?.flashers;
    expect(Object.keys(flashers ?? {})).toEqual(["coriolis-station"]);
    expect(CORIOLIS_FLASHERS).toHaveLength(14);
    expect(flashers?.["coriolis-station"]).toEqual(CORIOLIS_FLASHERS);
  });

  it("fills a flasher's missing size and frequency with Oolite's registry defaults, 8 and 2", () => {
    const buoy = shipEntry("buoy");
    const lights = flasherLights({
      key: "test-flasher",
      shipDef: {
        ...buoy.shipDef,
        subentities: [
          { type: "flasher", position: [1, 2, 3], color: { hue: 240 } },
        ],
      },
    });
    expect(lights).toEqual([
      {
        position: [1, 2, -3],
        size: 8,
        frequency: 2,
        phase: 0,
        brightFraction: 0.5,
        colors: [[0.25, 0.25, 1]],
      },
    ]);
  });
});
