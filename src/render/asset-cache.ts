// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shared GLB cache (Pattern 3, T-3-02, T-3-24).
 *
 * **Ownership rule.** This module is the single owner of the two shared GLB
 * scenes: their geometries, materials and textures. A `SystemScene` or a
 * `MenuScene` clones the model and owns only the clone's *materials*; it must
 * never dispose a cached geometry, material or texture. Disposing a cloned
 * material does not dispose its `map` (Three does not cascade), which is what
 * keeps the menu Cobra textured after a system swap. Only `dispose()` below
 * frees the cached resources, and only on app teardown.
 *
 * `loadCobra()`/`loadBuoy()` are memoised: repeated calls return the same
 * promise, so a boot-time warm-up and the session's own `preload()` share one
 * download. A failed load rejects with a named error that includes the model
 * path; the caller must not start the render loop on that rejection, because an
 * empty scene over a live canvas is exactly the blank-canvas failure T-3-02
 * forbids.
 *
 * **Station models (Phase 22.1, WORLD-20).** Each system draws its own main
 * station, so the station GLB is loaded per kind, on demand, through
 * `loadStation(kind)`; the path comes from the station record. `preload()`
 * loads only the default kind (Oolite's default station), so a cold start at
 * the default system fetches no other station model. The other kinds load when
 * a hyperspace countdown toward such a system starts, at the boot of a session
 * that starts in one, or when a scene for that kind is built before its model
 * is in the cache (the scene then attaches the model late). Nothing fetches
 * every kind in the background.
 *
 * **Emission (Phase 22.3, WORLD-22; E-241).** Because the cache is the only
 * owner of the loaded materials, Oolite's emission contract lives here:
 * `applyEmissiveContract` runs once per resolved load in the one `load` path
 * every GLB takes, so the station, the Cobra, the buoys and every NPC and
 * debris model carry Oolite's tint and pre-exposure, including the materials
 * `npc-ships.ts` and `debris.ts` draw shared and uncloned.
 *
 * **Specular tint (Phase 22.3 plan 10, S2; E-234).** The same load path hooks
 * every loaded `MeshStandardMaterial` with `applySpecularTintHooks`
 * (`src/render/specular-tint.ts`), so the shared NPC and debris materials
 * carry Oolite's sun specular colour too; `cloneMaterials` hooks every clone
 * again, because `Material.copy` does not copy `onBeforeCompile`.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { NPC_GLB_PATH_PATTERN } from "../content/npc-glb-path.js";
import { DEFAULT_STATION_KIND, STATION_RECORDS } from "../content/stations.js";
import type { StationKind, StationRecord } from "../content/stations.js";
import { applyAuthoredEmissive } from "./emissive.js";
import { DISPLAY_EMISSIVE_SCALE } from "./exposure.js";
import { isMesh, meshMaterials } from "./mesh.js";
import { applySpecularTintHooks } from "./specular-tint.js";

const COBRA_PATH = "models/cobra3.glb";
const BUOY_PATH = "models/buoy.glb";

/** The one seam the Node disposal test injects; production uses `GLTFLoader`. */
export type ModelLoader = (url: string) => Promise<GLTF>;

export interface AssetCache {
  /** Memoised Cobra load; the promise rejects with a path-named error. */
  loadCobra(): Promise<GLTF>;
  /** Memoised buoy load; the promise rejects with a path-named error. */
  loadBuoy(): Promise<GLTF>;
  /**
   * Load one NPC ship model on demand (DATA-13, D-07). Memoised per path and
   * never called by `preload()`. A path outside `models/<name>.glb` is rejected
   * without a fetch; a failed load is forgotten so a later call fetches again;
   * a load that settles after `dispose()` is handed to its caller and not
   * cached, so the cache never owns a model it can no longer free.
   */
  loadNpcModel(glb: string): Promise<GLTF>;
  /**
   * Load the model of one station kind on demand (Phase 22.1, O3). Memoised
   * per kind; the path is the station record's, checked against the anchored
   * `models/<name>.glb` pattern before any fetch. A failed load is forgotten so
   * a later call fetches again; a load that settles after `dispose()` is handed
   * to its caller and not cached, so the cache never owns a model it can no
   * longer free.
   */
  loadStation(kind: StationKind): Promise<GLTF>;
  /** The loaded model of one station kind, or undefined while it is not loaded. */
  station(kind: StationKind): GLTF | undefined;
  /** The navigation buoy model; throws when called before the load resolved. */
  buoy(): GLTF;
  /** The Cobra model; throws when called before the load resolved. */
  cobra(): GLTF;
  /**
   * Load the Cobra, the buoy and the default station kind's model; resolves
   * once, and is safe to call repeatedly. No other station kind is loaded.
   */
  preload(): Promise<void>;
  /**
   * True once the preload set (the Cobra, the buoy and the default station
   * kind) is loaded and `cobra()`/`buoy()` are safe. Another station kind that
   * happens to be loaded does not count, and a kind that is not loaded does not
   * hold it back.
   *
   * The scene manager uses this to decide whether the title scene can be built
   * yet: the menu needs the shared Cobra, and a swap must not throw merely
   * because the cache is still loading.
   */
  loaded(): boolean;
  /** Free every loaded model exactly once. Idempotent; never called by a scene. */
  dispose(): void;
}

function defaultLoader(): ModelLoader {
  const loader = new GLTFLoader();
  return (url) => loader.loadAsync(url);
}

/** Collect every texture a material references (map, normalMap, emissiveMap…). */
function collectTextures(
  material: THREE.Material,
  into: Set<THREE.Texture<unknown>>,
): void {
  const record = material as unknown as Record<string, unknown>;
  for (const value of Object.values(record)) {
    if (value instanceof THREE.Texture) {
      // `instanceof` narrows to `Texture<any, any>`; the set is the safe form.
      into.add(value as THREE.Texture<unknown>);
    }
  }
}

/** Whether a loaded material already carries the emissive contract. */
function isEmissiveScaled(material: THREE.Material): boolean {
  return (
    (material.userData as { wegoliteEmissiveScaled?: unknown })
      .wegoliteEmissiveScaled === true
  );
}

/** Oolite's emission on one loaded material, once (see `applyEmissiveContract`). */
function applyMaterialEmission(material: THREE.Material): void {
  if (isEmissiveScaled(material)) return;
  if (!(material instanceof THREE.MeshStandardMaterial)) {
    if ("emissive" in material) {
      throw new Error(
        `Wegolite: the loaded material "${material.name}" has an emissive colour but is not a MeshStandardMaterial; the emissive contract cannot be applied to it.`,
      );
    }
    // No emission at all (an unlit MeshBasicMaterial): nothing to scale.
    return;
  }
  if (material.emissiveMap !== null) {
    applyAuthoredEmissive(material);
  } else {
    // Black emissive: invisible, kept on the contract like every material.
    material.emissiveIntensity = DISPLAY_EMISSIVE_SCALE;
  }
  material.userData.wegoliteEmissiveScaled = true;
}

/**
 * Apply Oolite's emission to every material under a loaded model, exactly once.
 *
 * A `MeshStandardMaterial` (a `MeshPhysicalMaterial` too, by inheritance) with
 * an emission map takes its authored tint and `peak x DISPLAY_EMISSIVE_SCALE`
 * through `applyAuthoredEmissive` (a merged hull's tints are baked into its
 * atlas, so it takes the neutral white at the scale); one without a map keeps
 * its black emissive at the scale. Both are assignments, and a material marked
 * `userData.wegoliteEmissiveScaled` is skipped; `Material.clone()` copies both
 * the intensity and `userData`, so a clone never takes it again. A loaded
 * material with an emissive colour that is not a `MeshStandardMaterial` throws
 * by name, so the scale cannot be skipped silently; a material without
 * emission is left as it is.
 */
export function applyEmissiveContract(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!isMesh(object)) return;
    for (const material of meshMaterials(object)) {
      applyMaterialEmission(material);
    }
  });
}

/**
 * The station records' model paths: the one seam a test injects to prove a
 * path outside the anchored pattern is refused (production reads the record).
 */
export type StationModelPaths = Readonly<
  Record<StationKind, Pick<StationRecord, "glb">>
>;

export function createAssetCache(
  baseUrl: string = import.meta.env.BASE_URL,
  loadModel: ModelLoader = defaultLoader(),
  stationPaths: StationModelPaths = STATION_RECORDS,
): AssetCache {
  let cobraModel: GLTF | undefined;
  let buoyModel: GLTF | undefined;
  let buoyPromise: Promise<GLTF> | undefined;
  let cobraPromise: Promise<GLTF> | undefined;
  let pending: Promise<void> | undefined;
  const npcPromises = new Map<string, Promise<GLTF>>();
  const npcModels = new Map<string, GLTF>();
  const stationPromises = new Map<StationKind, Promise<GLTF>>();
  const stationModels = new Map<StationKind, GLTF>();

  // The one load path every GLB takes; the emissive contract is applied once
  // per resolved load (the callers memoise the promise per URL).
  const load = (path: string): Promise<GLTF> =>
    loadModel(`${baseUrl}${path}`)
      .catch((cause: unknown) => {
        throw new Error(`Wegolite: failed to load the model at ${path}.`, {
          cause,
        });
      })
      .then((gltf) => {
        applyEmissiveContract(gltf.scene);
        applySpecularTintHooks(gltf.scene);
        return gltf;
      });

  function loadCobra(): Promise<GLTF> {
    cobraPromise ??= load(COBRA_PATH).then((gltf) => {
      cobraModel = gltf;
      return gltf;
    });
    return cobraPromise;
  }

  function loadStation(kind: StationKind): Promise<GLTF> {
    const path = stationPaths[kind].glb;
    if (!NPC_GLB_PATH_PATTERN.test(path)) {
      return Promise.reject(
        new Error(
          `Wegolite: refused to load the ${kind} station model at ${path}; expected models/<name>.glb.`,
        ),
      );
    }
    const existing = stationPromises.get(kind);
    if (existing !== undefined) return existing;
    const promise: Promise<GLTF> = load(path).then(
      (gltf) => {
        // A dispose() that ran while the load was in flight cleared the map, so
        // the entry no longer holds this promise and the model stays uncached.
        if (stationPromises.get(kind) === promise) {
          stationModels.set(kind, gltf);
        }
        return gltf;
      },
      (error: unknown) => {
        if (stationPromises.get(kind) === promise) {
          stationPromises.delete(kind);
        }
        throw error;
      },
    );
    stationPromises.set(kind, promise);
    return promise;
  }

  function loadBuoy(): Promise<GLTF> {
    buoyPromise ??= load(BUOY_PATH).then((gltf) => {
      buoyModel = gltf;
      return gltf;
    });
    return buoyPromise;
  }

  function loadNpcModel(glb: string): Promise<GLTF> {
    if (!NPC_GLB_PATH_PATTERN.test(glb)) {
      return Promise.reject(
        new Error(
          `Wegolite: refused to load the NPC model at ${glb}; expected models/<name>.glb.`,
        ),
      );
    }
    const existing = npcPromises.get(glb);
    if (existing !== undefined) return existing;
    const promise: Promise<GLTF> = load(glb).then(
      (gltf) => {
        // A dispose() that ran while the load was in flight cleared the map, so
        // the entry no longer holds this promise and the model stays uncached.
        if (npcPromises.get(glb) === promise) npcModels.set(glb, gltf);
        return gltf;
      },
      (error: unknown) => {
        if (npcPromises.get(glb) === promise) npcPromises.delete(glb);
        throw error;
      },
    );
    npcPromises.set(glb, promise);
    return promise;
  }

  return {
    loadCobra,
    loadBuoy,
    loadNpcModel,
    loadStation,
    station(kind: StationKind): GLTF | undefined {
      return stationModels.get(kind);
    },
    preload(): Promise<void> {
      pending ??= Promise.all([
        loadCobra(),
        loadStation(DEFAULT_STATION_KIND),
        loadBuoy(),
      ]).then(() => undefined);
      return pending;
    },
    buoy(): GLTF {
      if (buoyModel === undefined) {
        throw new Error(
          "Wegolite: the buoy model was requested before AssetCache.preload() resolved.",
        );
      }
      return buoyModel;
    },
    cobra(): GLTF {
      if (cobraModel === undefined) {
        throw new Error(
          "Wegolite: the Cobra model was requested before AssetCache.preload() resolved.",
        );
      }
      return cobraModel;
    },
    loaded(): boolean {
      return (
        cobraModel !== undefined &&
        stationModels.has(DEFAULT_STATION_KIND) &&
        buoyModel !== undefined
      );
    },
    dispose(): void {
      // Dedupe by identity: the GLBs share one material across many meshes, and
      // a texture can hang off several materials. Disposing a resource twice is
      // not an error in Three, but it is a double-free in the proof.
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture<unknown>>();

      for (const model of [
        cobraModel,
        buoyModel,
        ...stationModels.values(),
        ...npcModels.values(),
      ]) {
        if (model === undefined) continue;
        model.scene.traverse((object) => {
          if (!isMesh(object)) return;
          geometries.add(object.geometry);
          for (const material of meshMaterials(object)) {
            materials.add(material);
            collectTextures(material, textures);
          }
        });
      }

      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();

      // Clearing the models is what makes a second call a no-op; a later
      // `preload()` re-loads from scratch.
      cobraModel = undefined;
      buoyModel = undefined;
      buoyPromise = undefined;
      cobraPromise = undefined;
      pending = undefined;
      npcModels.clear();
      npcPromises.clear();
      stationModels.clear();
      stationPromises.clear();
    },
  };
}
