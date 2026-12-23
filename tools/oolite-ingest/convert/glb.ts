// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Deterministic GLB writer for the Cobra Mk III and the three station
 * composites (DATA-04, DATA-07, DATA-08, D-05, D-07, D-08, D-09, D-20, T-02-04,
 * T-02-18; Phase 22.1 plan 10 for the Dodecahedron and Icosahedron).
 *
 * The container is ours. The writer builds `{ asset, scenes, nodes, meshes,
 * materials, textures, images, accessors, bufferViews, buffers }` in a fixed
 * insertion order, concatenates `header(12) | JSON chunk | BIN chunk`, pads the
 * JSON chunk with `0x20` and the BIN chunk with `0x00` to a 4-byte boundary,
 * and fixes `asset.generator` at `wegolite-oolite-ingest/1`. Nothing here reads
 * a clock, a locale, a random source or the host architecture, and no library
 * version string reaches the bytes: two runs over the same input are
 * byte-identical, which is what `assets:check` compares.
 *
 * Coordinate conversion (RESEARCH §P5.2), applied once, at the boundary:
 *
 *     position' = (x, y, -z)      normal' = (x, y, -z)      corners = c0, c1, c2
 *
 * Negating Z is a reflection (`det = -1`) and Oolite's stored normal is the
 * negation of the authored-order right-hand normal, so `cross(M(v1-v0),
 * M(v2-v0)) = M * ooliteFaceNormal`. The **authored** corner order is therefore
 * already glTF counter-clockwise; reversing it would make every face a back
 * face. The tests assert `dot > 0` on every emitted triangle, which is `+1` on
 * all 1,076 Cobra and all 2,226 Coriolis faces and would be `-1` if the corners
 * were reversed.
 *
 * Vertex layout mirrors Oolite's own `setUpVertexArrays`: materials first,
 * faces second, corners third, one vertex per corner and no deduplication, so
 * the index buffer is simply `0, 1, 2, …` and the draw order is Oolite's.
 *
 * The material model is approximate metallic-roughness (D-08): `metalness` is
 * fixed at 0, `roughness` is `clamp(1 - gloss, 0.04, 1)`, textures are separate
 * files referenced by a relative URI under `../textures/` (which resolves from
 * `public/models/<name>.glb` to `public/textures/`): the re-encoded
 * `<file>.webp` through `EXT_texture_webp` for a vendored texture, and the
 * baked `<file>_emissive.png` for an emission mask (`encodedTextureFile`). Every
 * authored Oolite value is preserved under `extras.oolite` so a later phase can
 * refine the look without re-extracting the snapshot. The Coriolis alpha
 * channel is an emission mask, not opacity: no `alphaMode` is ever emitted.
 *
 * Handedness handoff (plan 07, resolved): the emitted `(u, v)` pair is the
 * authored one, divided only by the declared `max_x`/`max_y` — on all five
 * vendored models that divisor is 1.0, and the PNG's pixel dimensions are never
 * used. The committed 8x8 asymmetric fixture confirms identity: `v = 0` is the
 * image's top row and the emitted UV `(0, 0)` is the geometry's top-left corner,
 * so no V flip is applied and the authored pair is kept. If a future fixture
 * disagrees, the flip belongs in exactly one place, the UV copy in
 * `convertMesh`.
 */

import { contentError } from "../content-error.js";
import { NPC_GLB_PATH_PATTERN } from "../../../src/content/npc-glb-path.js";
import { MAX_FLASHERS } from "../../../src/content/flasher-limit.js";
import type { ContentErrorOptions } from "../content-error.js";
import { mergeHullPrimitives } from "./atlas.js";
import type {
  AtlasImage,
  MergeOutcome,
  MergeRefusal,
  TextureLookup,
} from "./atlas.js";
import {
  resolveCornerNormals,
  selectNormalMode,
  repairWinding,
} from "./dat.js";
import type { MeshBounds, NormalMode, ParsedMesh, Vec3 } from "./dat.js";
import type { ShipDef } from "../../../src/content/schemas/ship.js";
import { STATION_BUILDS } from "./stations.js";

export type Coordinates = "oolite" | "gltf";

/** The fixed `asset.generator` string; changing it re-baselines every GLB. */
export const GLB_GENERATOR = "wegolite-oolite-ingest/1";

/** Where the emitted binaries live, relative to the repository root. */
export const EMITTED_MODELS_DIR = "public/models";

/** The single shipdata input every GLB's `extras.oolite` names. */
export const SHIPDATA_SOURCE_FILE = "third_party/oolite/Config/shipdata.plist";

/** The station GLB rows, from `STATION_BUILDS`: one owner per node, in order. */
const STATION_OWNER_ROWS: ReadonlyMap<string, readonly string[]> = new Map(
  STATION_BUILDS.map((build) => [
    build.glbFile,
    build.parts.map((part) => part.owner),
  ]),
);

/** The station GLB rows: the `.dat` of each node, in the same order. */
const STATION_SOURCE_ROWS: ReadonlyMap<string, readonly string[]> = new Map(
  STATION_BUILDS.map((build) => [
    build.glbFile,
    build.parts.map((part) => part.model),
  ]),
);

/**
 * The listed rows plus the station rows, in code-unit key order (the order the
 * literal tables were written in), so a station is never declared twice and the
 * iteration order of every derived list stays the alphabetical one.
 */
function withStationRows(
  stationRows: ReadonlyMap<string, readonly string[]>,
  rows: Readonly<Record<string, readonly string[]>>,
): Readonly<Record<string, readonly string[]>> {
  const merged = new Map<string, readonly string[]>(Object.entries(rows));
  for (const [file, row] of stationRows) {
    if (merged.has(file)) {
      throw new Error(
        `Wegolite: "${file}" is declared by hand and as a station`,
      );
    }
    merged.set(file, row);
  }
  return Object.fromEntries(
    [...merged].sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    ),
  );
}

/**
 * The one declaration of which shipdata entry owns each emitted mesh. Plan 07's
 * texture closure imports this constant rather than restating it, so a mesh can
 * never be retextured by an entry that does not own it.
 */
export const EMITTED_ENTRIES: Readonly<Record<string, readonly string[]>> =
  withStationRows(STATION_OWNER_ROWS, {
    "adder.glb": ["adder"],
    "alloy.glb": ["alloy"],
    "anaconda-pirate.glb": ["anaconda-pirate"],
    "anaconda.glb": ["anaconda"],
    "asp.glb": ["asp"],
    "barrel.glb": ["barrel"],
    "boa-mk2-pirate.glb": ["boa-mk2-pirate"],
    "boa-mk2.glb": ["boa-mk2"],
    "boa-pirate.glb": ["boa-pirate"],
    "boa.glb": ["boa"],
    "buoy.glb": ["buoy", "oolite_buoy_subentity"],
    "cobra3-alternate.glb": ["cobra3-alternate"],
    "cobra3-pirate.glb": ["cobra3-pirate"],
    // The doppelganger record (D-09, plan 27-08) gets its own GLB rather than
    // sharing `cobra3.glb`: each row has one owner list, and `compileNpcShips`
    // requires `EMITTED_ENTRIES[npcGlbFile(key)]` to be exactly `[key]`, while
    // `cobra3.glb` is the player's unmerged `buildCobraGlb` build, which stays
    // byte-identical on the first-load path. Like every NPC GLB it is merged
    // onto the content-hashed atlas (`MERGED_NPC_GLBS`), so it shares
    // cobra3-trader's atlas images and adds one small merged mesh to the
    // background prefetch, not to the first load.
    "cobra3-player.glb": ["cobra3-player"],
    "cobra3-trader.glb": ["cobra3-trader"],
    "cobra3.glb": ["cobra3-player"],
    "cobramk1-alt.glb": ["cobramk1-alt"],
    "cobramk1.glb": ["cobramk1"],
    "ecm-proof-missile.glb": ["ecm-proof-missile"],
    "escape-capsule.glb": ["escape-capsule"],
    "ferdelance.glb": ["ferdelance"],
    "gecko.glb": ["gecko"],
    "krait.glb": ["krait"],
    "mamba-escort.glb": ["mamba-escort"],
    "mamba.glb": ["mamba"],
    "missile.glb": ["missile"],
    "moray.glb": ["moray"],
    "moraymed.glb": ["morayMED"],
    "python-blackdog.glb": ["python-blackdog"],
    "python-trader.glb": ["python-trader"],
    "python.glb": ["python"],
    "shuttle.glb": ["shuttle"],
    "sidewinder-escort.glb": ["sidewinder-escort"],
    "sidewinder.glb": ["sidewinder"],
    "viper-interceptor.glb": ["viper-interceptor"],
    "viper-pursuit.glb": ["viper-pursuit"],
    "viper.glb": ["viper"],
    "wreck1.glb": ["wreckage-component"],
    "wreck2.glb": ["more-wreckage2"],
    "wreck3.glb": ["more-wreckage3"],
    "wreck4.glb": ["more-wreckage4"],
    "wreck5.glb": ["more-wreckage5"],
  });

/** The vendored `.dat` files each emitted GLB is built from, in node order. */
export const MODEL_SOURCE_FILES: Readonly<Record<string, readonly string[]>> =
  withStationRows(STATION_SOURCE_ROWS, {
    "adder.glb": ["oolite_adder.dat"],
    "alloy.glb": ["oolite_alloy.dat"],
    "anaconda-pirate.glb": ["oolite_anaconda.dat"],
    "anaconda.glb": ["oolite_anaconda.dat"],
    "asp.glb": ["oolite_asp.dat"],
    "barrel.glb": ["oolite_barrel.dat"],
    "boa-mk2-pirate.glb": ["oolite_boa-mk2.dat"],
    "boa-mk2.glb": ["oolite_boa-mk2.dat"],
    "boa-pirate.glb": ["oolite_boa.dat"],
    "boa.glb": ["oolite_boa.dat"],
    "buoy.glb": ["oolite_buoy.dat", "oolite_buoy_subents.dat"],
    "cobra3-alternate.glb": ["oolite_cobra3.dat"],
    "cobra3-pirate.glb": ["oolite_cobra3.dat"],
    "cobra3-player.glb": ["oolite_cobra3.dat"],
    "cobra3-trader.glb": ["oolite_cobra3.dat"],
    "cobra3.glb": ["oolite_cobra3.dat"],
    "cobramk1-alt.glb": ["oolite_cobramk1.dat"],
    "cobramk1.glb": ["oolite_cobramk1.dat"],
    "ecm-proof-missile.glb": ["oolite_missile_hardhead.dat"],
    "escape-capsule.glb": ["oolite_escape_capsule.dat"],
    "ferdelance.glb": ["oolite_ferdelance.dat"],
    "gecko.glb": ["oolite_gecko.dat"],
    "krait.glb": ["oolite_krait.dat"],
    "mamba-escort.glb": ["oolite_mamba.dat"],
    "mamba.glb": ["oolite_mamba.dat"],
    "missile.glb": ["oolite_missile.dat"],
    "moray.glb": ["oolite_moray.dat"],
    "moraymed.glb": ["oolite_moray.dat"],
    "python-blackdog.glb": ["oolite_python.dat"],
    "python-trader.glb": ["oolite_python_trader.dat"],
    "python.glb": ["oolite_python.dat"],
    "shuttle.glb": ["oolite_shuttle.dat"],
    "sidewinder-escort.glb": ["oolite_sidewinder_escort.dat"],
    "sidewinder.glb": ["oolite_sidewinder.dat"],
    "viper-interceptor.glb": ["oolite_viper_interceptor.dat"],
    "viper-pursuit.glb": ["oolite_viper.dat"],
    "viper.glb": ["oolite_viper.dat"],
    "wreck1.glb": ["wreck1.dat"],
    "wreck2.glb": ["wreck2.dat"],
    "wreck3.glb": ["wreck3.dat"],
    "wreck4.glb": ["wreck4.dat"],
    "wreck5.glb": ["wreck5.dat"],
  });

/**
 * The single-mesh NPC role ships, each built by `buildShipGlb` from one `.dat`
 * and owned by one shipdata entry. Code-unit sorted; the row set is mirrored by
 * `EMITTED_ENTRIES` and `MODEL_SOURCE_FILES`, never inferred from the catalogue.
 */
export const NPC_SHIP_GLBS: readonly string[] = [
  "adder.glb",
  "anaconda-pirate.glb",
  "anaconda.glb",
  "asp.glb",
  "boa-mk2-pirate.glb",
  "boa-mk2.glb",
  "boa-pirate.glb",
  "boa.glb",
  "cobra3-alternate.glb",
  "cobra3-pirate.glb",
  "cobra3-player.glb",
  "cobra3-trader.glb",
  "cobramk1-alt.glb",
  "cobramk1.glb",
  "escape-capsule.glb",
  "ferdelance.glb",
  "gecko.glb",
  "krait.glb",
  "mamba-escort.glb",
  "mamba.glb",
  "moray.glb",
  "moraymed.glb",
  "python-blackdog.glb",
  "python-trader.glb",
  "python.glb",
  "shuttle.glb",
  "sidewinder-escort.glb",
  "sidewinder.glb",
  "viper-interceptor.glb",
  "viper-pursuit.glb",
  "viper.glb",
];

/**
 * The model-name rule: `oolite_<name>.dat` with `<name>` made of lower-case
 * letters, digits, `_` and `-`. The hyphen is the stock `oolite_boa-mk2.dat`
 * (the schema's model pattern allows it too, plan 21-05); the pattern is
 * anchored, so a name outside it still fails the build.
 */
const SHIP_MODEL_PATTERN = /^oolite_([a-z0-9_-]+)\.dat$/;

/**
 * The naming rule of the debris GLBs: `oolite_<name>.dat` becomes `<name>.glb`
 * (`oolite_barrel.dat` is `barrel.glb`). Any other model name fails the build.
 * The NPC GLBs are named after their record, see {@link npcGlbFile}.
 */
export function shipGlbFile(model: string): string {
  const match = SHIP_MODEL_PATTERN.exec(model);
  if (match === null || match[1] === undefined) {
    return glbFailure(
      "models",
      `model "${model}" does not follow the oolite_<name>.dat naming rule`,
    );
  }
  return `${match[1]}.glb`;
}

/**
 * The naming rule of the NPC GLBs (DATA-18, plan 21-08): one GLB per record,
 * named after the record key in lower case (`viper` is `viper.glb`, `morayMED`
 * is `moraymed.glb`, `boa-mk2-pirate` is `boa-mk2-pirate.glb`), so records that
 * share a model still own their own variant textures. The name must pass the
 * client's anchored `NPC_GLB_PATH_PATTERN` (lower case only, so the client
 * pattern stays unedited); a key that would not fails the build.
 */
export function npcGlbFile(key: string): string {
  const file = `${key.toLowerCase()}.glb`;
  if (!NPC_GLB_PATH_PATTERN.test(`models/${file}`)) {
    return glbFailure(
      "models",
      `record key "${key}" would be emitted as "${file}", outside the NPC GLB path pattern`,
    );
  }
  return file;
}

/**
 * The single-mesh debris models (DATA-16, D16-07, D16-16): the cargo barrel,
 * the alloy plate and the five wrecks, each built by `buildShipGlb` from one
 * `.dat` and owned by one shipdata entry, like `NPC_SHIP_GLBS`. Code-unit
 * sorted and disjoint from `NPC_SHIP_GLBS`; the row set is mirrored by
 * `EMITTED_ENTRIES` and `MODEL_SOURCE_FILES`. `tools/oolite-ingest/convert/
 * debris.ts` compiles the catalogue record of each.
 */
export const DEBRIS_GLBS: readonly string[] = [
  "alloy.glb",
  "barrel.glb",
  "wreck1.glb",
  "wreck2.glb",
  "wreck3.glb",
  "wreck4.glb",
  "wreck5.glb",
];

/**
 * The two missile models (DATA-19, D-11), each built by `buildShipGlb` from one
 * `.dat` and owned by one shipdata entry, like `DEBRIS_GLBS`, but named after
 * the record key by `npcGlbFile`. Code-unit sorted and disjoint from the other
 * row sets. `tools/oolite-ingest/convert/missiles.ts` compiles the record of
 * each.
 */
export const MISSILE_GLBS: readonly string[] = [
  "ecm-proof-missile.glb",
  "missile.glb",
];

/**
 * The legacy-textured entries (DATA-16): the five wreck meshes `wreck1.dat` ..
 * `wreck5.dat` carry a legacy `TEXTURES` section naming `wreck.png` and no
 * `NAMES` block, and their shipdata entries author no `materials` dictionary.
 * Oolite then draws each face with its default material: the named texture as
 * the diffuse map, gloss 0, and no normal, specular or emission map. Each key
 * maps to the texture names its mesh may use. `materialFor` projects an empty
 * material dictionary for a listed `.png` name the entry does not author, and
 * the texture closure adds each listed name as a diffuse reference; every other
 * missing material still fails the build (D-21).
 */
export const LEGACY_TEXTURED_ENTRIES: Readonly<
  Record<string, readonly string[]>
> = {
  "wreckage-component": ["wreck.png"],
  "more-wreckage2": ["wreck.png"],
  "more-wreckage3": ["wreck.png"],
  "more-wreckage4": ["wreck.png"],
  "more-wreckage5": ["wreck.png"],
};

/** The legacy texture list of an entry, or undefined for every other entry. */
function legacyTextures(shipKey: string): readonly string[] | undefined {
  return Object.hasOwn(LEGACY_TEXTURED_ENTRIES, shipKey)
    ? LEGACY_TEXTURED_ENTRIES[shipKey]
    : undefined;
}

const WRECK_MODEL_PATTERN = /^wreck([1-9])\.dat$/;

/**
 * The naming rule of the debris models: `oolite_<name>.dat` follows
 * `shipGlbFile` (`oolite_barrel.dat` is `barrel.glb`), and the legacy wreck
 * meshes `wreck<1-9>.dat` keep their own name (`wreck3.dat` is `wreck3.glb`).
 * Any other model name fails the build.
 */
export function debrisGlbFile(model: string): string {
  if (SHIP_MODEL_PATTERN.test(model)) return shipGlbFile(model);
  const wreck = WRECK_MODEL_PATTERN.exec(model);
  if (wreck === null || wreck[1] === undefined) {
    return glbFailure(
      "models",
      `debris model "${model}" follows neither the oolite_<name>.dat nor the wreck<1-9>.dat naming rule`,
    );
  }
  return `wreck${wreck[1]}.glb`;
}

/** The shipdata keys of the two buoys that share `buoy.glb`. */
export const BUOY_STATION_ROLE = "buoy";
export const BUOY_WITCHPOINT_ROLE = "buoy-witchpoint";

const GLB_MAGIC = 0x46546c67;
const GLB_VERSION = 2;
const JSON_CHUNK_TYPE = 0x4e4f534a;
const BIN_CHUNK_TYPE = 0x004e4942;
const JSON_CHUNK_FILL = 0x20;
const BIN_CHUNK_FILL = 0x00;

const COMPONENT_FLOAT = 5126;
const COMPONENT_UNSIGNED_INT = 5125;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const TRIANGLES = 4;

const TEXTURE_URI_PREFIX = "../textures/";
const EMISSIVE_SUFFIX = "_emissive.png";
/**
 * The emissive atlas of a per-hull merge: a baked RGBA PNG (each source's mask
 * times its emission tint, `atlas.ts`), never encoded to WebP, like the
 * per-map emissive bakes.
 */
const EMISSIVE_ATLAS_PATTERN = /_emissive_atlas_[0-9a-f]{12}\.png$/;
const WEBP_SUFFIX = ".webp";
const WEBP_EXTENSION = "EXT_texture_webp";

export interface GlbBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

export interface GlbPrimitive extends GlbBounds {
  /** The Oolite material key this primitive draws (first-appearance order). */
  readonly materialName: string;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
}

export interface GlbMesh {
  readonly name: string;
  readonly primitives: readonly GlbPrimitive[];
}

export interface GlbNode {
  readonly name: string;
  readonly translation?: readonly [number, number, number];
  readonly mesh: GlbMesh;
}

export type EmissionModulateColor =
  readonly number[] | Readonly<Record<string, number>> | null;

export interface OoliteExtras {
  readonly sourceFile: string;
  readonly shipKey: string;
  readonly materialKey: string;
  readonly gloss: number;
  readonly shininess: number | null;
  readonly specular_color: readonly number[] | null;
  /** Exactly as authored: an array, or Oolite's `{red, green, blue}` dictionary. */
  readonly emission_modulate_color: EmissionModulateColor;
  /** The `/255` triple consumers should use (Oolite rescales above 1.0). */
  readonly emissionModulateColorNormalized: readonly [number, number, number];
  readonly emission_extract_channel: string | null;
  readonly diffuse_map: string | null;
  readonly normal_map: string | null;
  readonly specular_map: string | null;
  readonly emission_map: string | null;
}

/**
 * The extras of a merged hull material (plan 21-17): every source primitive's
 * authored values, in the authored material order.
 */
export interface MergedOoliteExtras {
  readonly merged: readonly OoliteExtras[];
}

export interface GlbMaterial {
  readonly name: string;
  readonly baseColorTexture: string | null;
  readonly normalTexture: string | null;
  readonly specularTexture: string | null;
  readonly emissiveTexture: string | null;
  /** A per-hull roughness atlas (G = roughness); `roughnessFactor` is then 1. */
  readonly metallicRoughnessTexture?: string | null;
  readonly roughnessFactor: number;
  readonly extrasOolite: OoliteExtras | MergedOoliteExtras | null;
}

export interface GlbScene {
  readonly nodes: readonly GlbNode[];
  readonly materials: readonly GlbMaterial[];
  /** Written as the glTF scene's `extras`; the loader exposes it as userData. */
  readonly extras?: Readonly<Record<string, unknown>>;
}

/**
 * One Oolite `flasher` subentity, resolved at build time.
 *
 * The client draws it as an additive billboard and animates it with the
 * formula of `OOFlasherEntity.m`; nothing here is a mesh.
 */
export interface FlasherLight {
  /** glTF coordinates: Oolite's position with Z negated. */
  readonly position: readonly [number, number, number];
  /** Oolite's `size`: the billboard spans twice this on each axis. */
  readonly size: number;
  /** Oolite's `frequency` as authored; the wave runs at twice this. */
  readonly frequency: number;
  readonly phase: number;
  readonly brightFraction: number;
  /**
   * Oolite's raw colour components, one entry per colour of the cycle: the
   * HSB value with the saturation scaled by 0.75, as `setUpColors` builds it.
   * The client draws them as they are, in the working space, through the tone
   * map; no reader converts them a second time.
   */
  readonly colors: readonly (readonly [number, number, number])[];
}

/** Oolite's flasher colours are desaturated by this factor (`setUpColors`). */
const FLASHER_SATURATION_FACTOR = 0.75;

/** Oolite's registry default for a flasher's `size` (`OOShipRegistry.m:1366`). */
const FLASHER_DEFAULT_SIZE = 8.0;

/** Oolite's registry default for a flasher's `frequency` (`OOShipRegistry.m:1379`). */
const FLASHER_DEFAULT_FREQUENCY = 2.0;

function hsbToRgb(
  hueDegrees: number,
  saturation: number,
  brightness: number,
): [number, number, number] {
  const hue = (((hueDegrees % 360) + 360) % 360) / 60;
  const s = Math.min(Math.max(saturation, 0), 1);
  const v = Math.min(Math.max(brightness, 0), 1);
  const sector = Math.floor(hue);
  const f = hue - sector;
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const t = v * (1 - s * (1 - f));
  switch (sector) {
    case 0:
      return [v, t, p];
    case 1:
      return [q, v, p];
    case 2:
      return [p, v, t];
    case 3:
      return [p, q, v];
    case 4:
      return [t, p, v];
    default:
      return [v, p, q];
  }
}

function flasherColour(
  specifier: unknown,
  shipKey: string,
): [number, number, number] {
  const record =
    typeof specifier === "object" && specifier !== null
      ? (specifier as Record<string, unknown>)
      : null;
  const hue = record === null ? null : asNumber(record["hue"]);
  if (hue === null) {
    // Oolite also accepts named and RGB colours; the buoys author HSB only.
    glbFailure(
      `${SHIPDATA_SOURCE_FILE} subentities`,
      `"${shipKey}" has a flasher colour that is not an HSB dictionary`,
    );
  }
  return hsbToRgb(
    hue,
    (asNumber(record?.["saturation"]) ?? 1) * FLASHER_SATURATION_FACTOR,
    asNumber(record?.["brightness"]) ?? asNumber(record?.["value"]) ?? 1,
  );
}

/**
 * A flasher's numeric key: the registry default when it is absent, a build
 * failure when it is present but not a finite number.
 */
function flasherNumber(
  record: Readonly<Record<string, unknown>>,
  key: string,
  fallback: number,
  shipKey: string,
): number {
  const value = record[key];
  if (value === undefined) return fallback;
  const parsed = asNumber(value);
  if (parsed === null) {
    glbFailure(
      `${SHIPDATA_SOURCE_FILE} subentities`,
      `"${shipKey}" has a flasher whose ${key} is not a finite number`,
    );
  }
  return parsed;
}

/**
 * Resolve the `flasher` subentities of one shipdata entry.
 *
 * Defaults are Oolite's registry values: every shipdata flasher passes through
 * `validateNewStyleFlasherDeclaration` before `OOFlasherEntity` reads it, which
 * fills a missing size with 8.0 (`OOShipRegistry.m:1366`), a missing frequency
 * with 2.0 (`OOShipRegistry.m:1379`), a missing phase with 0 and a missing
 * bright fraction with 0.5. The 1 and 1 of `OOFlasherEntity.m:49-52` are
 * never reached. A single `color` is a one-entry cycle.
 *
 * The build fails by name for a list the client's reader would refuse: a
 * present size, frequency, phase or bright fraction that is not a finite
 * number, a non-positive size, a bright fraction outside (0, 1), no colour, or
 * more than `MAX_FLASHERS` lights (code review IN-07).
 */
export function flasherLights(entry: ShipEntry): FlasherLight[] {
  const lights: FlasherLight[] = [];
  for (const subentity of entry.shipDef.subentities) {
    if (subentity.type !== "flasher") continue;
    const record = subentity as Record<string, unknown>;
    const position = subentity.position ?? [0, 0, 0];
    const specifiers = Array.isArray(record["colors"])
      ? (record["colors"] as unknown[])
      : record["color"] === undefined
        ? []
        : [record["color"]];
    if (specifiers.length === 0) {
      glbFailure(
        `${SHIPDATA_SOURCE_FILE} subentities`,
        `"${entry.key}" has a flasher with no colour`,
      );
    }
    const size = flasherNumber(record, "size", FLASHER_DEFAULT_SIZE, entry.key);
    if (size <= 0) {
      // Oolite drops such a light at load (`OOShipRegistry.m:1368-1371`); the
      // client's reader refuses it, so it must never reach a committed asset.
      glbFailure(
        `${SHIPDATA_SOURCE_FILE} subentities`,
        `"${entry.key}" has a flasher of non-positive size ${String(size)}`,
      );
    }
    const brightFraction = flasherNumber(
      record,
      "bright_fraction",
      0.5,
      entry.key,
    );
    if (brightFraction <= 0 || brightFraction >= 1) {
      // Oolite drops a fraction outside [0, 1] (`OOShipRegistry.m:1374-1377`)
      // and accepts 0 and 1, which no stock light uses; the client's reader
      // refuses both ends, so the build does too.
      glbFailure(
        `${SHIPDATA_SOURCE_FILE} subentities`,
        `"${entry.key}" has a flasher with bright fraction ${String(brightFraction)} outside (0, 1)`,
      );
    }
    lights.push({
      position: [position[0], position[1], -position[2]],
      size,
      frequency: flasherNumber(
        record,
        "frequency",
        FLASHER_DEFAULT_FREQUENCY,
        entry.key,
      ),
      phase: flasherNumber(record, "phase", 0, entry.key),
      brightFraction,
      colors: specifiers.map((specifier) =>
        flasherColour(specifier, entry.key),
      ),
    });
  }
  if (lights.length > MAX_FLASHERS) {
    // The client's reader refuses a longer list and the station is then drawn
    // without its model, so a committed asset must never carry one.
    glbFailure(
      `${SHIPDATA_SOURCE_FILE} subentities`,
      `"${entry.key}" has ${String(lights.length)} flashers, more than ${String(MAX_FLASHERS)}`,
    );
  }
  return lights;
}

export interface ShipEntry {
  readonly key: string;
  readonly shipDef: ShipDef;
}

/** One node of a station composite: its mesh and the entry that textures it. */
export interface StationGlbPart {
  /** The glTF node name. */
  readonly node: string;
  /** The `.dat` file name; the mesh is named after it, without the suffix. */
  readonly model: string;
  readonly mesh: ParsedMesh;
  /** The part's **own** shipdata entry, whose `materials` texture the mesh. */
  readonly entry: ShipEntry;
}

export interface EmittedModel {
  readonly path: string;
  readonly bytes: Uint8Array;
}

function glbFailure(construct: string, detail: string): never {
  const options: ContentErrorOptions = { excerpt: detail };
  throw contentError("SCHEMA", "glb", construct, options);
}

function align4(bytes: Uint8Array, fill: number): Uint8Array {
  const remainder = bytes.length % 4;
  if (remainder === 0) return bytes;
  const padded = new Uint8Array(bytes.length + (4 - remainder));
  padded.fill(fill);
  padded.set(bytes, 0);
  return padded;
}

function float32Bytes(values: Float32Array): Uint8Array {
  // Explicit little-endian writes. A `new Uint8Array(values.buffer)` view would
  // inherit the host's byte order, which is the one thing a committed binary
  // must not depend on.
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < values.length; index++) {
    view.setFloat32(index * 4, values[index] ?? 0, true);
  }
  return bytes;
}

function uint32Bytes(values: Uint32Array): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < values.length; index++) {
    view.setUint32(index * 4, values[index] ?? 0, true);
  }
  return bytes;
}

interface BufferViewJson {
  readonly buffer: number;
  readonly byteOffset: number;
  readonly byteLength: number;
  readonly target: number;
}

interface AccessorJson {
  readonly bufferView: number;
  readonly componentType: number;
  readonly count: number;
  readonly type: string;
  readonly min?: readonly number[];
  readonly max?: readonly number[];
}

interface PrimitiveJson {
  readonly attributes: {
    readonly POSITION: number;
    readonly NORMAL: number;
    readonly TEXCOORD_0: number;
  };
  readonly indices: number;
  readonly material: number;
  readonly mode: number;
}

/** A texture names its image directly (PNG) or through the WebP extension. */
type TextureJson =
  | { readonly source: number }
  | {
      readonly extensions: {
        readonly EXT_texture_webp: { readonly source: number };
      };
    };

interface MaterialJson {
  readonly name: string;
  readonly pbrMetallicRoughness: {
    readonly baseColorFactor: readonly number[];
    readonly metallicFactor: number;
    readonly roughnessFactor: number;
    readonly baseColorTexture?: { readonly index: number };
    readonly metallicRoughnessTexture?: { readonly index: number };
  };
  readonly normalTexture?: { readonly index: number };
  readonly emissiveTexture?: { readonly index: number };
  readonly emissiveFactor?: readonly number[];
  readonly extensions?: {
    readonly KHR_materials_specular: {
      readonly specularFactor: number;
      readonly specularTexture: { readonly index: number };
      readonly specularColorFactor: readonly number[];
      readonly specularColorTexture: { readonly index: number };
    };
  };
  readonly extras?: { readonly oolite: OoliteExtras | MergedOoliteExtras };
}

/** Serialise a scene into GLB bytes. The one place the container is assembled. */
export function writeGlb(scene: GlbScene): Uint8Array {
  const bufferViews: BufferViewJson[] = [];
  const blocks: Uint8Array[] = [];
  let binLength = 0;

  const addView = (bytes: Uint8Array, target: number): number => {
    const padded = align4(bytes, BIN_CHUNK_FILL);
    bufferViews.push({
      buffer: 0,
      byteOffset: binLength,
      byteLength: padded.length,
      target,
    });
    blocks.push(padded);
    binLength += padded.length;
    return bufferViews.length - 1;
  };

  const accessors: AccessorJson[] = [];
  const addAccessor = (accessor: AccessorJson): number => {
    accessors.push(accessor);
    return accessors.length - 1;
  };

  const images: { readonly uri: string }[] = [];
  const textures: TextureJson[] = [];
  const imageIndex = new Map<string, number>();
  let usesWebpExtension = false;
  const textureRef = (file: string): number => {
    const existing = imageIndex.get(file);
    if (existing !== undefined) return existing;
    const created = images.length;
    const served = encodedTextureFile(file);
    images.push({ uri: `${TEXTURE_URI_PREFIX}${served}` });
    if (served.endsWith(WEBP_SUFFIX)) {
      // Core glTF allows PNG and JPEG only. A WebP image is named through the
      // extension, with no core `source`: there is no PNG fallback to offer,
      // so the extension is also listed as required.
      usesWebpExtension = true;
      textures.push({ extensions: { [WEBP_EXTENSION]: { source: created } } });
    } else {
      textures.push({ source: created });
    }
    imageIndex.set(file, created);
    return created;
  };

  const materialIndex = new Map<string, number>();
  scene.materials.forEach((material, index) => {
    if (materialIndex.has(material.name)) {
      glbFailure("materials", `duplicate material name "${material.name}"`);
    }
    materialIndex.set(material.name, index);
  });
  const materialIndexOrFail = (name: string): number => {
    const index = materialIndex.get(name);
    if (index === undefined) {
      glbFailure("materials", `primitive names unknown material "${name}"`);
    }
    return index;
  };

  let usesSpecularExtension = false;
  const materials: MaterialJson[] = scene.materials.map((material) => {
    const materialJson: MaterialJson = {
      name: material.name,
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 0,
        roughnessFactor: material.roughnessFactor,
        ...(material.baseColorTexture === null
          ? {}
          : {
              baseColorTexture: {
                index: textureRef(material.baseColorTexture),
              },
            }),
        ...(material.metallicRoughnessTexture === undefined ||
        material.metallicRoughnessTexture === null
          ? {}
          : {
              metallicRoughnessTexture: {
                index: textureRef(material.metallicRoughnessTexture),
              },
            }),
      },
      ...(material.normalTexture === null
        ? {}
        : { normalTexture: { index: textureRef(material.normalTexture) } }),
      ...(material.emissiveTexture === null
        ? {}
        : {
            emissiveTexture: { index: textureRef(material.emissiveTexture) },
            emissiveFactor: [1, 1, 1],
          }),
      ...(material.specularTexture === null
        ? {}
        : {
            // Core glTF has no specular slot; the standard extension carries it
            // and `extras.oolite.specular_map` keeps the authored name beside it.
            // One image feeds both slots, as in Oolite's shader
            // (`oolite-default-shader.fragment:419-451`): `specularColorTexture`
            // reads its RGB, which Oolite multiplies into the specular colour,
            // and `specularTexture` reads its alpha. Oolite uses that alpha as
            // gloss; reading it as strength is the D-08 approximation.
            extensions: {
              KHR_materials_specular: {
                specularFactor: 1,
                specularTexture: {
                  index: textureRef(material.specularTexture),
                },
                specularColorFactor: [1, 1, 1],
                specularColorTexture: {
                  index: textureRef(material.specularTexture),
                },
              },
            },
          }),
      ...(material.extrasOolite === null
        ? {}
        : { extras: { oolite: material.extrasOolite } }),
    };
    if (material.specularTexture !== null) usesSpecularExtension = true;
    return materialJson;
  });

  const meshes: { name: string; primitives: PrimitiveJson[] }[] = [];
  const nodes: {
    name: string;
    translation?: readonly [number, number, number];
    mesh: number;
  }[] = [];

  for (const node of scene.nodes) {
    const primitives: PrimitiveJson[] = node.mesh.primitives.map(
      (primitive) => {
        const position = addAccessor({
          bufferView: addView(float32Bytes(primitive.positions), ARRAY_BUFFER),
          componentType: COMPONENT_FLOAT,
          count: primitive.positions.length / 3,
          type: "VEC3",
          min: primitive.min,
          max: primitive.max,
        });
        const normal = addAccessor({
          bufferView: addView(float32Bytes(primitive.normals), ARRAY_BUFFER),
          componentType: COMPONENT_FLOAT,
          count: primitive.normals.length / 3,
          type: "VEC3",
        });
        const uv = addAccessor({
          bufferView: addView(float32Bytes(primitive.uvs), ARRAY_BUFFER),
          componentType: COMPONENT_FLOAT,
          count: primitive.uvs.length / 2,
          type: "VEC2",
        });
        const indices = addAccessor({
          bufferView: addView(
            uint32Bytes(primitive.indices),
            ELEMENT_ARRAY_BUFFER,
          ),
          componentType: COMPONENT_UNSIGNED_INT,
          count: primitive.indices.length,
          type: "SCALAR",
        });
        return {
          attributes: { POSITION: position, NORMAL: normal, TEXCOORD_0: uv },
          indices,
          material: materialIndexOrFail(primitive.materialName),
          mode: TRIANGLES,
        };
      },
    );

    meshes.push({ name: node.mesh.name, primitives });
    nodes.push({
      name: node.name,
      ...(node.translation === undefined
        ? {}
        : { translation: node.translation }),
      mesh: meshes.length - 1,
    });
  }

  const bin = new Uint8Array(binLength);
  let binOffset = 0;
  for (const block of blocks) {
    bin.set(block, binOffset);
    binOffset += block.length;
  }

  // A plain record in insertion order: the JSON key order is part of the
  // reviewed byte layout, so nothing here is sorted after the fact.
  const jsonDocument: Record<string, unknown> = {
    asset: { version: "2.0", generator: GLB_GENERATOR },
    scene: 0,
    scenes: [
      {
        nodes: nodes.map((_node, index) => index),
        ...(scene.extras === undefined ? {} : { extras: scene.extras }),
      },
    ],
    nodes,
    meshes,
    materials,
    ...(images.length > 0 ? { textures, images } : {}),
    ...(usesSpecularExtension || usesWebpExtension
      ? {
          extensionsUsed: [
            ...(usesSpecularExtension ? ["KHR_materials_specular"] : []),
            ...(usesWebpExtension ? [WEBP_EXTENSION] : []),
          ],
        }
      : {}),
    ...(usesWebpExtension ? { extensionsRequired: [WEBP_EXTENSION] } : {}),
    accessors,
    bufferViews,
    buffers: [{ byteLength: binLength }],
  };

  const json = align4(
    new TextEncoder().encode(JSON.stringify(jsonDocument)),
    JSON_CHUNK_FILL,
  );
  const binChunk = align4(bin, BIN_CHUNK_FILL);

  const totalLength = 12 + 8 + json.length + 8 + binChunk.length;
  const bytes = new Uint8Array(totalLength);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, GLB_MAGIC >>> 0, true);
  view.setUint32(4, GLB_VERSION, true);
  view.setUint32(8, totalLength, true);

  view.setUint32(12, json.length, true);
  view.setUint32(16, JSON_CHUNK_TYPE >>> 0, true);
  bytes.set(json, 20);

  const binStart = 20 + json.length;
  view.setUint32(binStart, binChunk.length, true);
  view.setUint32(binStart + 4, BIN_CHUNK_TYPE >>> 0, true);
  bytes.set(binChunk, binStart + 8);

  return bytes;
}

/**
 * Negate Z once, and normalise `-0` to `0` on the way out: the two are
 * numerically identical but differ in a float32 buffer's bytes, and a `-0`
 * bound would not compare equal to the `0` the accessor's JSON records.
 */
function negate(value: number): number {
  return value === 0 ? 0 : -value;
}

function convertPoint(point: Vec3, coordinates: Coordinates): Vec3 {
  return coordinates === "gltf"
    ? { x: point.x, y: point.y, z: negate(point.z) }
    : { x: point.x, y: point.y, z: point.z };
}

function boundsOf(positions: Float32Array): GlbBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < positions.length; index += 3) {
    const x = positions[index] ?? 0;
    const y = positions[index + 1] ?? 0;
    const z = positions[index + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    minZ = 0;
    maxX = 0;
    maxY = 0;
    maxZ = 0;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

/**
 * One primitive per Oolite material, in the mesh's material order, then faces in
 * file order, then corners `0, 1, 2` in the **authored** order. No dedup, no
 * second winding repair: the repair belongs to the legacy normal modes and runs
 * before this function.
 *
 * `min`/`max` are read back from the float32 buffer that is written, so an
 * accessor bound is a property of the bytes rather than of a parallel
 * computation that could drift from them.
 */
export function convertMesh(
  mesh: ParsedMesh,
  mode: NormalMode,
  coordinates: Coordinates,
): GlbPrimitive[] {
  const cornerNormals = resolveCornerNormals(mesh, mode);
  const primitives: GlbPrimitive[] = [];

  for (const material of mesh.materials) {
    const faceIndexes: number[] = [];
    for (let index = 0; index < mesh.faces.length; index++) {
      const face = mesh.faces[index];
      if (face !== undefined && face.materialIndex === material.index) {
        faceIndexes.push(index);
      }
    }

    const vertexCount = faceIndexes.length * 3;
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const indices = new Uint32Array(vertexCount);

    for (let slot = 0; slot < faceIndexes.length; slot++) {
      const faceIndex = faceIndexes[slot] ?? 0;
      const face = mesh.faces[faceIndex];
      if (face === undefined) continue;
      const corners = cornerNormals[faceIndex] ?? [];
      for (let corner = 0; corner < 3; corner++) {
        const vertexIndex = face.vertices[corner] ?? 0;
        const vertex = mesh.vertices[vertexIndex];
        if (vertex === undefined) {
          glbFailure(
            `${material.name} face ${String(faceIndex)}`,
            `vertex index ${String(vertexIndex)} is out of range`,
          );
        }
        const position = convertPoint(vertex, coordinates);
        const normal = convertPoint(
          corners[corner] ?? { x: 0, y: 0, z: 1 },
          coordinates,
        );
        const uv = face.uv[corner] ?? [0, 0];
        const out = (slot * 3 + corner) * 3;
        positions[out] = position.x;
        positions[out + 1] = position.y;
        positions[out + 2] = position.z;
        normals[out] = normal.x;
        normals[out + 1] = normal.y;
        normals[out + 2] = normal.z;
        uvs[(slot * 3 + corner) * 2] = uv[0];
        uvs[(slot * 3 + corner) * 2 + 1] = uv[1];
        indices[slot * 3 + corner] = slot * 3 + corner;
      }
    }

    const { min, max } = boundsOf(positions);
    primitives.push({
      materialName: material.name,
      positions,
      normals,
      uvs,
      indices,
      min,
      max,
    });
  }

  return primitives;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asNumberArray(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const out: number[] = [];
  for (const item of value) {
    const parsed = asNumber(item);
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
}

function rawColour(value: unknown): EmissionModulateColor {
  const array = asNumberArray(value);
  if (array !== null) return array;
  if (typeof value !== "object" || value === null) return null;
  const out: { [channel: string]: number } = {};
  for (const [channel, component] of Object.entries(value)) {
    const parsed = asNumber(component);
    if (parsed === null) return null;
    out[channel] = parsed;
  }
  return out;
}

/**
 * Oolite divides the whole colour by 255 when any component exceeds 1.0, and
 * otherwise uses it unchanged. The triple consumers should read is this one.
 */
function normalizedColour(
  colour: EmissionModulateColor,
): readonly [number, number, number] {
  if (colour === null) return [1, 1, 1];
  let red: number;
  let green: number;
  let blue: number;
  if (Array.isArray(colour)) {
    const values = colour as readonly number[];
    red = values[0] ?? 0;
    green = values[1] ?? 0;
    blue = values[2] ?? 0;
  } else {
    const components = colour as Readonly<Record<string, number>>;
    red = components.red ?? 0;
    green = components.green ?? 0;
    blue = components.blue ?? 0;
  }
  const divisor = Math.max(red, green, blue) > 1 ? 255 : 1;
  return [red / divisor, green / divisor, blue / divisor];
}

/**
 * `<source-basename>_emissive.png` — the single naming rule the GLB material and
 * the alpha bake share, so an emitted URI and a written file cannot drift apart.
 */
export function emissiveFile(name: string): string {
  return `${name.endsWith(".png") ? name.slice(0, -".png".length) : name}${EMISSIVE_SUFFIX}`;
}

/**
 * The file a material's authored texture name is served as.
 *
 * A vendored texture is re-encoded to `<basename>.webp` by
 * `convert/texture-encode.ts`; a baked emissive map stays the PNG the bake
 * writes. This is the single naming rule the GLB image URI and the encoder
 * share, so an emitted URI and a written file cannot drift apart.
 */
export function encodedTextureFile(name: string): string {
  if (
    name.endsWith(EMISSIVE_SUFFIX) ||
    EMISSIVE_ATLAS_PATTERN.test(name) ||
    !name.endsWith(".png")
  ) {
    return name;
  }
  return `${name.slice(0, -".png".length)}${WEBP_SUFFIX}`;
}

function clampRoughness(value: number): number {
  if (value < 0.04) return 0.04;
  if (value > 1) return 1;
  return value;
}

/**
 * Project one Oolite material dictionary onto a glTF material.
 *
 * The diffuse falls back to the material key when it ends in `.png`: that is
 * Oolite's own convention, and the Coriolis hull and all three part materials
 * are authored that way. A key with neither `diffuse_map` nor a `.png` suffix is
 * a build error, never a silent stand-in texture (D-21).
 *
 * The one exception is an entry of `LEGACY_TEXTURED_ENTRIES`: a `.png` key in
 * its list that the entry does not author projects an empty dictionary, which
 * every branch below turns into Oolite's default material (the texture as the
 * diffuse, gloss 0, no normal, specular or emission map).
 */
export function materialFor(
  materialKey: string,
  shipDef: ShipDef,
  shipKey: string,
): GlbMaterial & { readonly extrasOolite: OoliteExtras } {
  const config = Object.hasOwn(shipDef.materials, materialKey)
    ? shipDef.materials[materialKey]
    : materialKey.endsWith(".png") &&
        legacyTextures(shipKey)?.includes(materialKey) === true
      ? {}
      : undefined;
  if (config === undefined) {
    glbFailure(
      `materials.${materialKey}`,
      `ship "${shipKey}" has no material "${materialKey}"`,
    );
  }

  const authoredDiffuse = asString(config.diffuse_map);
  const baseColorTexture =
    authoredDiffuse ?? (materialKey.endsWith(".png") ? materialKey : null);
  if (baseColorTexture === null) {
    glbFailure(
      `materials.${materialKey}`,
      `ship "${shipKey}" declares neither diffuse_map nor a .png material key`,
    );
  }

  const emissionMap = config.emission_map;
  const emissionName =
    typeof emissionMap === "object" && emissionMap !== null
      ? asString((emissionMap as Record<string, unknown>).name)
      : null;
  // A bare file name is an RGB illumination map: the image itself is the
  // emitted light, not a mask held in another map's alpha channel (the buoy).
  const illuminationName = asString(emissionMap);
  const emissionChannel =
    typeof emissionMap === "object" && emissionMap !== null
      ? asString((emissionMap as Record<string, unknown>).extract_channel)
      : null;

  const gloss = asNumber(config.gloss) ?? 0;
  const emissionColour = rawColour(config.emission_modulate_color);

  return {
    name: materialKey,
    baseColorTexture,
    normalTexture: asString(config.normal_map),
    specularTexture: asString(config.specular_map),
    emissiveTexture:
      emissionName !== null ? emissiveFile(emissionName) : illuminationName,
    roughnessFactor: clampRoughness(1 - gloss),
    extrasOolite: {
      sourceFile: SHIPDATA_SOURCE_FILE,
      shipKey,
      materialKey,
      gloss,
      shininess: asNumber(config.shininess),
      specular_color: asNumberArray(config.specular_color),
      emission_modulate_color: emissionColour,
      emissionModulateColorNormalized: normalizedColour(emissionColour),
      emission_extract_channel: emissionChannel,
      diffuse_map: authoredDiffuse,
      normal_map: asString(config.normal_map),
      specular_map: asString(config.specular_map),
      emission_map: emissionName ?? illuminationName,
    },
  };
}

/** Bounds of the emitted buffer data for a whole mesh. */
function meshBounds(primitives: readonly GlbPrimitive[]): GlbBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const primitive of primitives) {
    if (primitive.min[0] < minX) minX = primitive.min[0];
    if (primitive.min[1] < minY) minY = primitive.min[1];
    if (primitive.min[2] < minZ) minZ = primitive.min[2];
    if (primitive.max[0] > maxX) maxX = primitive.max[0];
    if (primitive.max[1] > maxY) maxY = primitive.max[1];
    if (primitive.max[2] > maxZ) maxZ = primitive.max[2];
  }
  if (!Number.isFinite(minX)) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

/**
 * Assert the emitted geometry survives the reflection: X and Y are unchanged and
 * Z is the negated range. A dropped vertex or a mis-mapped corner changes an
 * extent, which is a `MESH_BOUNDS` failure naming the file and the axis rather
 * than a silently distorted model (T-02-04).
 */
export function assertConvertedBounds(
  source: MeshBounds,
  converted: GlbBounds,
  file: string,
): void {
  const tolerance = 1e-4;
  const axes: readonly [string, number, number][] = [
    ["x", converted.min[0], source.min.x],
    ["x", converted.max[0], source.max.x],
    ["y", converted.min[1], source.min.y],
    ["y", converted.max[1], source.max.y],
    ["z", converted.min[2], -source.max.z],
    ["z", converted.max[2], -source.min.z],
  ];
  for (const [axis, actual, wanted] of axes) {
    const allowed = tolerance * Math.max(1, Math.abs(wanted));
    if (Math.abs(actual - wanted) > allowed) {
      const options: ContentErrorOptions = {
        excerpt: `expected ${String(wanted)}, emitted ${String(actual)}`,
      };
      throw contentError(
        "MESH_BOUNDS",
        file,
        `converted bounding box ${axis}`,
        options,
      );
    }
  }
}

function prepareMesh(mesh: ParsedMesh, shipDef: ShipDef): NormalMode {
  // Read → repair (legacy modes only) → negate Z → write. The repair never runs
  // again after the conversion; running it twice would double-flip a repaired
  // face (RESEARCH §P5.2). `mesh` must be the caller's private copy: the repair
  // swaps corners in place, and `buildNodeMesh` hands it a clone so a shared
  // parsed mesh is never repaired at all (TOOLS-WR-02).
  const mode = selectNormalMode(mesh, { smooth: shipDef.smooth });
  repairWinding(mesh, mode);
  return mode;
}

function sourceBounds(mesh: ParsedMesh): MeshBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const vertex of mesh.vertices) {
    if (vertex.x < minX) minX = vertex.x;
    if (vertex.y < minY) minY = vertex.y;
    if (vertex.z < minZ) minZ = vertex.z;
    if (vertex.x > maxX) maxX = vertex.x;
    if (vertex.y > maxY) maxY = vertex.y;
    if (vertex.z > maxZ) maxZ = vertex.z;
  }
  if (!Number.isFinite(minX)) {
    return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
  }
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

/**
 * Convert one parsed mesh into a GLB mesh. The parsed mesh is read only: the
 * winding repair runs on a private clone, so the same parsed mesh can feed
 * several builds (`planHullMerges` and then `emitModels`, or the texture
 * variants of one model) and each build repairs it exactly once (TOOLS-WR-02).
 */
function buildNodeMesh(
  meshName: string,
  source: ParsedMesh,
  entry: ShipEntry,
): GlbMesh {
  const mesh = structuredClone(source);
  const mode = prepareMesh(mesh, entry.shipDef);
  const primitives = convertMesh(mesh, mode, "gltf");
  if (primitives.length === 0) {
    glbFailure(meshName, `mesh "${meshName}" has no material to emit`);
  }
  assertConvertedBounds(
    sourceBounds(mesh),
    meshBounds(primitives),
    entry.shipDef.model ?? meshName,
  );
  return { name: meshName, primitives };
}

/**
 * One ship hull: one node, one mesh, one primitive per authored material. The
 * generic builder behind the Cobra and every single-mesh NPC ship; sub-entities
 * are not compiled.
 */
export function buildShipGlb(
  nodeName: string,
  meshName: string,
  mesh: ParsedMesh,
  entry: ShipEntry,
  extras?: Readonly<Record<string, unknown>>,
): Uint8Array {
  const built = buildNodeMesh(meshName, mesh, entry);
  const legacy = legacyTextures(entry.key);
  if (legacy !== undefined) {
    for (const primitive of built.primitives) {
      if (!legacy.includes(primitive.materialName)) {
        glbFailure(
          meshName,
          `legacy-textured "${entry.key}" names material "${primitive.materialName}" outside its textures ${JSON.stringify(legacy)}`,
        );
      }
    }
  }
  return writeGlb({
    nodes: [{ name: nodeName, mesh: built }],
    materials: built.primitives.map((primitive) =>
      materialFor(primitive.materialName, entry.shipDef, entry.key),
    ),
    ...(extras === undefined ? {} : { extras }),
  });
}

/** The Cobra Mk III: one node, one mesh, one primitive per authored material. */
export function buildCobraGlb(mesh: ParsedMesh, entry: ShipEntry): Uint8Array {
  return buildShipGlb("cobra3", "oolite_cobra3", mesh, entry);
}

function subentityTranslation(
  hullEntry: ShipEntry,
  partKey: string,
  meshName: string,
): readonly [number, number, number] {
  for (const subentity of hullEntry.shipDef.subentities) {
    if (subentity.subentity_key !== partKey) continue;
    const position = subentity.position;
    return position === undefined
      ? [0, 0, 0]
      : [position[0], position[1], -position[2]];
  }
  glbFailure(
    `${SHIPDATA_SOURCE_FILE} subentities`,
    `"${hullEntry.key}" has no subentity "${partKey}" for node "${meshName}"`,
  );
}

/**
 * A station composite: one node and mesh per part, each with its own local
 * transform and its **own** owning shipdata entry's materials. The first part is
 * the root (the station's own mesh, translation zero); every other part keeps
 * the transform its subentity declares in the root's entry, converted and never
 * tidied (D-07). Most parts carry their material set on their own entry, so a
 * single `shipDef` would silently texture only the root.
 *
 * One builder serves the Coriolis (four parts), the Dodecahedron and the
 * Icosahedron (three each); the part lists come from `STATION_BUILDS`.
 */
export function buildStationGlb(parts: readonly StationGlbPart[]): Uint8Array {
  const root = parts[0];
  if (root === undefined) {
    return glbFailure("models", "a station composite needs at least one part");
  }

  const materials: GlbMaterial[] = [];
  const nodes: GlbNode[] = [];
  for (const part of parts) {
    const meshName = part.model.slice(0, -".dat".length);
    const built = buildNodeMesh(meshName, part.mesh, part.entry);
    for (const primitive of built.primitives) {
      materials.push(
        materialFor(primitive.materialName, part.entry.shipDef, part.entry.key),
      );
    }
    const translation: readonly [number, number, number] =
      part === root
        ? [0, 0, 0]
        : subentityTranslation(root.entry, part.entry.key, meshName);
    nodes.push({ name: part.node, translation, mesh: built });
  }

  // The root entry's flasher subentities travel in the scene extras under its
  // ship key, as the buoy's do. A station without flashers (a rock hermit is a
  // station in Oolite) writes none; `emitModels` requires them for the three
  // main stations.
  const flashers = flasherLights(root.entry);
  if (flashers.length === 0) return writeGlb({ nodes, materials });
  return writeGlb({
    nodes,
    materials,
    extras: { oolite: { flashers: { [root.entry.key]: flashers } } },
  });
}

/**
 * The navigation buoy: the hull and its one mesh subentity, each textured by
 * its own shipdata entry, as in the Coriolis composite. The flasher
 * subentities are lights, not meshes: they travel in the scene `extras`, one
 * list per buoy role, because the station buoy and the witchpoint beacon share
 * this model and differ only in their lights.
 */
export function buildBuoyGlb(
  meshes: { readonly hull: ParsedMesh; readonly core: ParsedMesh },
  entries: {
    readonly hull: ShipEntry;
    readonly core: ShipEntry;
    readonly witchpoint: ShipEntry;
  },
): Uint8Array {
  const parts: readonly [string, ParsedMesh, ShipEntry, string][] = [
    ["hull", meshes.hull, entries.hull, "oolite_buoy"],
    ["core", meshes.core, entries.core, "oolite_buoy_subents"],
  ];

  const materials: GlbMaterial[] = [];
  const nodes: GlbNode[] = [];
  for (const [name, mesh, entry, meshName] of parts) {
    const built = buildNodeMesh(meshName, mesh, entry);
    for (const primitive of built.primitives) {
      materials.push(
        materialFor(primitive.materialName, entry.shipDef, entry.key),
      );
    }
    const translation: readonly [number, number, number] =
      name === "hull"
        ? [0, 0, 0]
        : subentityTranslation(entries.hull, entry.key, meshName);
    nodes.push({ name, translation, mesh: built });
  }

  return writeGlb({
    nodes,
    materials,
    extras: {
      oolite: {
        flashers: {
          [BUOY_STATION_ROLE]: flasherLights(entries.hull),
          [BUOY_WITCHPOINT_ROLE]: flasherLights(entries.witchpoint),
        },
      },
    },
  });
}

function requireModel(
  models: Readonly<Record<string, ParsedMesh>>,
  filename: string,
): ParsedMesh {
  const model = models[filename];
  if (model === undefined) {
    glbFailure("models", `no parsed mesh for "${filename}"`);
  }
  return model;
}

function requireEntry(
  entries: Readonly<Record<string, ShipEntry>>,
  key: string,
): ShipEntry {
  const entry = entries[key];
  if (entry === undefined) {
    glbFailure("entries", `no resolved shipdata entry "${key}"`);
  }
  return entry;
}

/**
 * The NPC GLBs whose primitives are merged into one through a per-hull atlas
 * (D-05 fix (1), plan 21-17). Every NPC hull is a candidate; the player's Cobra
 * Mk III, the station, the buoy and the debris models are never merged.
 */
export const MERGED_NPC_GLBS: readonly string[] = NPC_SHIP_GLBS;

/** `oolite_boa-mk2.dat` is the model `boa-mk2`: the name the atlas files carry. */
function modelName(source: string): string {
  const match = SHIP_MODEL_PATTERN.exec(source);
  if (match === null || match[1] === undefined) {
    return glbFailure(
      "models",
      `model "${source}" does not follow the oolite_<name>.dat naming rule`,
    );
  }
  return match[1];
}

interface SingleMeshHull {
  readonly source: string;
  readonly entry: ShipEntry;
  readonly mesh: ParsedMesh;
}

/** Resolve one NPC GLB row to its source mesh and owning entry. */
function npcHull(
  file: string,
  models: Readonly<Record<string, ParsedMesh>>,
  entries: Readonly<Record<string, ShipEntry>>,
): SingleMeshHull {
  const source = (MODEL_SOURCE_FILES[file] ?? [])[0];
  const owner = (EMITTED_ENTRIES[file] ?? [])[0];
  if (source === undefined || owner === undefined) {
    return glbFailure(file, "an NPC ship needs one source mesh and one owner");
  }
  return {
    source,
    entry: requireEntry(entries, owner),
    mesh: requireModel(models, source),
  };
}

/**
 * The vendored texture names the atlas builder reads for `files`: the maps of
 * every material the hulls' meshes use, and the sources of their emission
 * masks. The generator decodes exactly these.
 */
export function hullTextureNames(
  models: Readonly<Record<string, ParsedMesh>>,
  entries: Readonly<Record<string, ShipEntry>>,
  files: readonly string[] = MERGED_NPC_GLBS,
): string[] {
  const names = new Set<string>();
  for (const file of files) {
    const { entry, mesh } = npcHull(file, models, entries);
    for (const meshMaterial of mesh.materials) {
      const material = materialFor(meshMaterial.name, entry.shipDef, entry.key);
      for (const name of [
        material.baseColorTexture,
        material.normalTexture,
        material.specularTexture,
      ]) {
        if (name !== null) names.add(name);
      }
      const extras = material.extrasOolite;
      if (
        material.emissiveTexture?.endsWith(EMISSIVE_SUFFIX) === true &&
        extras !== null &&
        "emission_map" in extras &&
        extras.emission_map !== null
      ) {
        names.add(extras.emission_map);
      }
    }
  }
  return [...names].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
}

/**
 * Decide the merge of every hull in `files` (D-05 fix (1)): the outcome per GLB
 * file is a merged primitive with its atlas images, a refusal naming the failed
 * validity condition, or `single` for a hull of one primitive. The mesh is
 * converted exactly as `buildShipGlb` converts it, so a merged hull and an
 * unmerged one come from the same geometry.
 */
export function planHullMerges(
  models: Readonly<Record<string, ParsedMesh>>,
  entries: Readonly<Record<string, ShipEntry>>,
  textures: TextureLookup,
  files: readonly string[] = MERGED_NPC_GLBS,
): Map<string, MergeOutcome> {
  const outcomes = new Map<string, MergeOutcome>();
  for (const file of files) {
    const { source, entry, mesh } = npcHull(file, models, entries);
    const built = buildNodeMesh(source.slice(0, -".dat".length), mesh, entry);
    outcomes.set(
      file,
      mergeHullPrimitives({
        model: modelName(source),
        primitives: built.primitives,
        materials: built.primitives.map((primitive) =>
          materialFor(primitive.materialName, entry.shipDef, entry.key),
        ),
        textures,
      }),
    );
  }
  return outcomes;
}

function sortedUnion(
  left: readonly string[],
  right: readonly string[],
): string[] {
  return [...new Set([...left, ...right])].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

/**
 * Every atlas image of a merge plan, once per content-addressed name.
 *
 * Two hulls may produce the same file from different vendored inputs: the
 * texture variants of one model recolour the hull but keep its alpha, so their
 * emissive atlases are pixel-identical where every region carries the same
 * mask and the same emission tint (the Cobra Mk III, Mamba and Python
 * variants; since the tint bake of Phase 22.3 the Moray and Viper variants,
 * whose tints differ, have atlases of their own). The kept image then names the union of every
 * producer's inputs, so no provenance is dropped. Two images that share a name
 * but differ in slot, size, channels or pixels cannot be one file, and fail
 * the build (TOOLS-IN-03).
 */
export function atlasImagesOf(
  outcomes: ReadonlyMap<string, MergeOutcome>,
): AtlasImage[] {
  const images = new Map<string, AtlasImage>();
  for (const [file, outcome] of outcomes) {
    if (outcome.kind !== "merged") continue;
    for (const image of outcome.images) {
      const kept = images.get(image.name);
      if (kept === undefined) {
        images.set(image.name, image);
        continue;
      }
      if (
        kept.slot !== image.slot ||
        kept.side !== image.side ||
        kept.channels !== image.channels ||
        !sameBytes(kept.data, image.data)
      ) {
        glbFailure(
          file,
          `atlas "${image.name}" is produced twice with different content`,
        );
      }
      images.set(image.name, {
        ...kept,
        inputTextures: sortedUnion(kept.inputTextures, image.inputTextures),
        inputConfig: sortedUnion(kept.inputConfig, image.inputConfig),
      });
    }
  }
  return [...images.values()].sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
}

/** The scene `extras` a refused hull carries: the condition that failed. */
function refusalExtras(refusal: MergeRefusal): Record<string, unknown> {
  return {
    wegolite: {
      mergeRefusal: { condition: refusal.condition, detail: refusal.detail },
    },
  };
}

/**
 * The scene `extras` of a single-mesh hull, or none: the owner's flasher
 * lights under its ship key, as the stations and the buoy carry theirs, and the
 * merge refusal of a refused hull beside them. Only the three police Vipers
 * declare flashers among the NPC ships (`shipdata.plist:3889-3961`,
 * `4028-4100`, and `like_ship` for the Viper Pursuit at `4109-4111`); the
 * client draws them while the ship's lamps are lit (plan 25-17).
 */
function singleMeshExtras(
  entry: ShipEntry,
  refusal: MergeRefusal | undefined,
): Record<string, unknown> | undefined {
  const flashers = flasherLights(entry);
  const extras: Record<string, unknown> = {
    ...(flashers.length === 0
      ? {}
      : { oolite: { flashers: { [entry.key]: flashers } } }),
    ...(refusal === undefined ? {} : refusalExtras(refusal)),
  };
  return Object.keys(extras).length === 0 ? undefined : extras;
}

/**
 * The texture file names (`../textures/` stripped) that `emitted` GLBs
 * reference: the set the texture emitters write, in both directions.
 */
export function referencedTextureFiles(
  emitted: readonly EmittedModel[],
): Set<string> {
  const files = new Set<string>();
  for (const model of emitted) {
    const view = new DataView(
      model.bytes.buffer,
      model.bytes.byteOffset,
      model.bytes.byteLength,
    );
    const json = JSON.parse(
      new TextDecoder().decode(
        model.bytes.subarray(20, 20 + view.getUint32(12, true)),
      ),
    ) as { readonly images?: readonly { readonly uri: string }[] };
    for (const image of json.images ?? []) {
      if (!image.uri.startsWith(TEXTURE_URI_PREFIX)) {
        glbFailure(
          model.path,
          `image uri "${image.uri}" is outside ${TEXTURE_URI_PREFIX}`,
        );
      }
      files.add(image.uri.slice(TEXTURE_URI_PREFIX.length));
    }
  }
  return files;
}

/**
 * The single-mesh GLBs of one row set (`NPC_SHIP_GLBS`, `DEBRIS_GLBS` or
 * `MISSILE_GLBS`): one source, one owner, the naming rule closes the loop, and
 * the owner's resolved model is the source.
 */
function emitSingleMeshGlbs(
  files: readonly string[],
  nameRule: (model: string, owner: string) => string,
  kind: string,
  models: Readonly<Record<string, ParsedMesh>>,
  entries: Readonly<Record<string, ShipEntry>>,
  merges?: ReadonlyMap<string, MergeOutcome>,
): EmittedModel[] {
  const emitted: EmittedModel[] = [];
  for (const file of files) {
    const sources = MODEL_SOURCE_FILES[file] ?? [];
    const owners = EMITTED_ENTRIES[file] ?? [];
    const source = sources[0];
    const owner = owners[0];
    if (
      sources.length !== 1 ||
      owners.length !== 1 ||
      source === undefined ||
      owner === undefined
    ) {
      glbFailure(file, `${kind} needs exactly one source mesh and one owner`);
    }
    if (nameRule(source, owner) !== file) {
      glbFailure(
        file,
        `source "${source}" owned by "${owner}" would be emitted as "${nameRule(source, owner)}"`,
      );
    }
    const entry = requireEntry(entries, owner);
    if (entry.shipDef.model !== source) {
      glbFailure(
        file,
        `owner "${owner}" resolves model "${entry.shipDef.model ?? "none"}", expected "${source}"`,
      );
    }
    const nodeName = file.slice(0, -".glb".length);
    const meshName = source.slice(0, -".dat".length);
    const outcome = merges?.get(file);
    const extras = singleMeshExtras(
      entry,
      outcome?.kind === "refused" ? outcome.refusal : undefined,
    );
    emitted.push({
      path: `${EMITTED_MODELS_DIR}/${file}`,
      bytes:
        outcome?.kind === "merged"
          ? writeGlb({
              nodes: [
                {
                  name: nodeName,
                  mesh: { name: meshName, primitives: [outcome.primitive] },
                },
              ],
              materials: [outcome.material],
              ...(extras === undefined ? {} : { extras }),
            })
          : buildShipGlb(
              nodeName,
              meshName,
              requireModel(models, source),
              entry,
              extras,
            ),
    });
  }
  return emitted;
}

/**
 * Emit every binary, driven by `EMITTED_ENTRIES` and `MODEL_SOURCE_FILES` — the
 * single declaration of which shipdata entry owns each mesh and which `.dat`
 * files it is built from, so the texture closure reads the same constants
 * instead of restating them.
 */
export function emitModels(
  models: Readonly<Record<string, ParsedMesh>>,
  entries: Readonly<Record<string, ShipEntry>>,
  merges?: ReadonlyMap<string, MergeOutcome>,
): EmittedModel[] {
  const emitted: EmittedModel[] = [];

  const cobraFiles = MODEL_SOURCE_FILES["cobra3.glb"] ?? [];
  const cobraOwners = EMITTED_ENTRIES["cobra3.glb"] ?? [];
  const cobraFile = cobraFiles[0];
  const cobraOwner = cobraOwners[0];
  if (cobraFile === undefined || cobraOwner === undefined) {
    glbFailure("cobra3.glb", "the Cobra needs one source mesh and one owner");
  }
  emitted.push({
    path: `${EMITTED_MODELS_DIR}/cobra3.glb`,
    bytes: buildCobraGlb(
      requireModel(models, cobraFile),
      requireEntry(entries, cobraOwner),
    ),
  });

  for (const build of STATION_BUILDS) {
    const parts = build.parts.map((part): StationGlbPart => {
      const entry = requireEntry(entries, part.owner);
      if (entry.shipDef.model !== part.model) {
        glbFailure(
          build.glbFile,
          `owner "${part.owner}" resolves model "${entry.shipDef.model ?? "none"}", expected "${part.model}"`,
        );
      }
      return {
        node: part.node,
        model: part.model,
        mesh: requireModel(models, part.model),
        entry,
      };
    });
    // Every main station template declares 14 flashers; a build that lost
    // them would ship a dark station silently.
    const root = parts[0];
    if (root !== undefined && flasherLights(root.entry).length === 0) {
      glbFailure(
        build.glbFile,
        `main station entry "${root.entry.key}" carries no flasher subentity`,
      );
    }
    emitted.push({
      path: `${EMITTED_MODELS_DIR}/${build.glbFile}`,
      bytes: buildStationGlb(parts),
    });
  }

  const buoyFiles = MODEL_SOURCE_FILES["buoy.glb"] ?? [];
  const buoyOwners = EMITTED_ENTRIES["buoy.glb"] ?? [];
  const [buoyHullFile, buoyCoreFile] = buoyFiles;
  const [buoyHullOwner, buoyCoreOwner] = buoyOwners;
  if (
    buoyHullFile === undefined ||
    buoyCoreFile === undefined ||
    buoyHullOwner === undefined ||
    buoyCoreOwner === undefined
  ) {
    glbFailure("buoy.glb", "the buoy needs two source meshes and two owners");
  }
  emitted.push({
    path: `${EMITTED_MODELS_DIR}/buoy.glb`,
    bytes: buildBuoyGlb(
      {
        hull: requireModel(models, buoyHullFile),
        core: requireModel(models, buoyCoreFile),
      },
      {
        hull: requireEntry(entries, buoyHullOwner),
        core: requireEntry(entries, buoyCoreOwner),
        witchpoint: requireEntry(entries, BUOY_WITCHPOINT_ROLE),
      },
    ),
  });

  emitted.push(
    ...emitSingleMeshGlbs(
      NPC_SHIP_GLBS,
      (_model, owner) => npcGlbFile(owner),
      "an NPC ship",
      models,
      entries,
      merges,
    ),
    ...emitSingleMeshGlbs(
      DEBRIS_GLBS,
      (model) => debrisGlbFile(model),
      "a debris model",
      models,
      entries,
    ),
    ...emitSingleMeshGlbs(
      MISSILE_GLBS,
      (_model, owner) => npcGlbFile(owner),
      "a missile",
      models,
      entries,
    ),
  );

  return emitted.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
}
