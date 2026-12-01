// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Lazy NPC model loading in the shared asset cache (DATA-13, D-07, T-09-21,
 * T-09-24).
 *
 * Node only, no WebGL: the loader is injected and the models are synthetic
 * GLTFs whose geometry, material and texture each record their `dispose`
 * events. The tests prove that `loadNpcModel` fetches only when called, is
 * memoised per path, refuses any path outside `models/<name>.glb` before the
 * loader runs, forgets a failed load, frees every cached NPC resource exactly
 * once on `dispose()`, and does not cache a load that settles after `dispose()`.
 */

import { readdirSync, readFileSync } from "node:fs";

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";

import { createAssetCache } from "../../src/render/asset-cache.js";
import type { ModelLoader } from "../../src/render/asset-cache.js";
import { applyAuthoredEmissive } from "../../src/render/emissive.js";

const records = JSON.parse(
  readFileSync("src/content/generated/ships-npc.json", "utf8"),
) as readonly { readonly key: string; readonly glb: string }[];
const glbs = records.map((record) => record.glb);

/** Count the `dispose` events a Three resource emits from now on. */
function countDisposals(resource: { dispose(): void }): () => number {
  let count = 0;
  const dispatcher = resource as unknown as {
    addEventListener(type: string, listener: () => void): void;
  };
  dispatcher.addEventListener("dispose", () => {
    count += 1;
  });
  return () => count;
}

interface SyntheticModel {
  readonly gltf: GLTF;
  readonly counts: readonly (() => number)[];
}

/** A one-mesh model with its own geometry, material and texture. */
function syntheticNpc(): SyntheticModel {
  const texture = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map: texture });
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(geometry, material));
  return {
    gltf: { scene } as unknown as GLTF,
    counts: [
      countDisposals(geometry),
      countDisposals(material),
      countDisposals(texture),
    ],
  };
}

/** A loader that records every URL and resolves a fresh synthetic model. */
function recordingLoader(): {
  readonly loader: ModelLoader;
  readonly urls: string[];
  readonly models: SyntheticModel[];
} {
  const urls: string[] = [];
  const models: SyntheticModel[] = [];
  const loader: ModelLoader = (url) => {
    urls.push(url);
    const model = syntheticNpc();
    models.push(model);
    return Promise.resolve(model.gltf);
  };
  return { loader, urls, models };
}

function viperGlb(): string {
  const viper = records.find((record) => record.key === "viper");
  if (viper === undefined) throw new Error("the viper record is missing");
  return viper.glb;
}

describe("AssetCache.loadNpcModel", () => {
  it("has one distinct GLB per compiled record to load (vacuity guard)", () => {
    // Plan 21-08: 29 records, each owning its GLB; the count follows the records.
    expect(glbs.length).toBeGreaterThan(0);
    expect(glbs).toHaveLength(records.length);
    expect(new Set(glbs).size).toBe(records.length);
  });

  it("preload() requests exactly the three first-load models and no NPC path", async () => {
    const { loader, urls } = recordingLoader();
    const cache = createAssetCache("/base/", loader);
    await cache.preload();
    expect([...urls].sort()).toEqual([
      "/base/models/buoy.glb",
      "/base/models/cobra3.glb",
      "/base/models/coriolis.glb",
    ]);
  });

  it("fetches lazily, memoises one promise per path and loads one distinct model per record", async () => {
    const { loader, urls } = recordingLoader();
    const cache = createAssetCache("/base/", loader);
    expect(urls).toEqual([]);

    const first = cache.loadNpcModel(viperGlb());
    const second = cache.loadNpcModel(viperGlb());
    expect(second).toBe(first);
    await first;
    expect(urls).toEqual(["/base/models/viper.glb"]);

    await Promise.all(glbs.map((glb) => cache.loadNpcModel(glb)));
    expect(urls).toHaveLength(records.length);
    expect(new Set(urls).size).toBe(records.length);
  });

  it.each([
    "../models/viper.glb",
    "models/../index.html",
    "/models/viper.glb",
    "https://example.invalid/models/viper.glb",
    "models/viper.GLB",
    "models/viper.glb?x=1",
    "",
  ])("refuses %j without calling the loader", async (path) => {
    const { loader, urls } = recordingLoader();
    const cache = createAssetCache("/base/", loader);
    await expect(cache.loadNpcModel(path)).rejects.toThrow(
      /refused to load the NPC model/,
    );
    expect(urls).toHaveLength(0);
  });

  it("names the path in a failed load and forgets it so a later call fetches again", async () => {
    const cause = new Error("network down");
    let calls = 0;
    const loader: ModelLoader = () => {
      calls += 1;
      return calls === 1
        ? Promise.reject(cause)
        : Promise.resolve(syntheticNpc().gltf);
    };
    const cache = createAssetCache("/base/", loader);

    const failure = await cache.loadNpcModel(viperGlb()).then(
      () => undefined,
      (error: unknown) => error as Error,
    );
    expect(failure).toBeInstanceOf(Error);
    expect(failure?.message).toMatch(
      /failed to load the model at models\/viper\.glb/,
    );
    expect(failure?.cause).toBe(cause);
    expect(calls).toBe(1);

    await cache.loadNpcModel(viperGlb());
    expect(calls).toBe(2);
  });

  it("frees every cached NPC resource exactly once on dispose and reloads afterwards", async () => {
    const { loader, urls, models } = recordingLoader();
    const cache = createAssetCache("/base/", loader);
    await cache.loadNpcModel(glbs[0] as string);
    await cache.loadNpcModel(glbs[1] as string);
    expect(models).toHaveLength(2);

    cache.dispose();
    for (const model of models) {
      expect(model.counts.map((count) => count())).toEqual([1, 1, 1]);
    }
    cache.dispose();
    for (const model of models) {
      expect(model.counts.map((count) => count())).toEqual([1, 1, 1]);
    }

    await cache.loadNpcModel(glbs[0] as string);
    expect(urls).toHaveLength(3);
  });

  it("does not cache a load that settles after dispose", async () => {
    const model = syntheticNpc();
    let resolveLoad: (gltf: GLTF) => void = () => undefined;
    const loader: ModelLoader = () =>
      new Promise<GLTF>((resolve) => {
        resolveLoad = resolve;
      });
    const cache = createAssetCache("/base/", loader);

    const pending = cache.loadNpcModel(viperGlb());
    cache.dispose();
    resolveLoad(model.gltf);
    await expect(pending).resolves.toBe(model.gltf);

    cache.dispose();
    expect(model.counts.map((count) => count())).toEqual([0, 0, 0]);
  });
});

/** A one-mesh model whose material is built by `make`. */
function modelWith(material: THREE.Material): GLTF {
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
  return { scene } as unknown as GLTF;
}

/** GLTFLoader's shape for an emissive hull: `emissiveFactor (1, 1, 1)` and a map. */
function emissiveHull(oolite?: unknown): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    emissive: new THREE.Color(1, 1, 1),
    emissiveMap: new THREE.Texture(),
  });
  if (oolite !== undefined) material.userData.oolite = oolite;
  return material;
}

/** A cache whose loader hands out one fixed model per URL. */
function cacheOf(models: Readonly<Record<string, GLTF>>) {
  const loader: ModelLoader = (url) => {
    const path = url.replace("/base/", "");
    const model = models[path];
    return model === undefined
      ? Promise.reject(new Error(`no stub for ${path}`))
      : Promise.resolve(model);
  };
  return createAssetCache("/base/", loader);
}

/** The first material of a loaded model. */
function firstMaterial(gltf: GLTF): THREE.MeshStandardMaterial {
  let found: THREE.MeshStandardMaterial | undefined;
  gltf.scene.traverse((object) => {
    if (
      found === undefined &&
      object instanceof THREE.Mesh &&
      object.material instanceof THREE.MeshStandardMaterial
    ) {
      found = object.material;
    }
  });
  if (found === undefined) throw new Error("no MeshStandardMaterial");
  return found;
}

/** The JSON chunk of a committed GLB (12-byte header, then the chunk header). */
function glbJson(path: string): unknown {
  const bytes = readFileSync(path);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString("utf8"));
}

interface GlbMaterialJson {
  readonly name?: string;
  readonly emissiveTexture?: { readonly index: number };
  readonly extras?: { readonly oolite?: Record<string, unknown> };
}

interface GlbJson {
  readonly materials?: readonly GlbMaterialJson[];
  readonly textures?: readonly { readonly source: number }[];
  readonly images?: readonly { readonly uri: string }[];
}

describe("the emissive contract on every loaded material (Phase 22.3, E-241)", () => {
  it("puts an NPC hull without an authored triple at Oolite's pre-exposure once, re-request and clone included", async () => {
    const cache = cacheOf({ "models/viper.glb": modelWith(emissiveHull()) });
    const gltf = await cache.loadNpcModel("models/viper.glb");
    const material = firstMaterial(gltf);

    expect(material.emissive.getHex()).toBe(0xffffff);
    expect(material.emissiveIntensity).toBeCloseTo(2.484, 12);

    // The material an InstancedMesh draws is this one, shared: a second
    // request returns the same object, unchanged.
    const again = await cache.loadNpcModel("models/viper.glb");
    expect(firstMaterial(again)).toBe(material);
    expect(material.emissiveIntensity).toBeCloseTo(2.484, 12);

    // A clone copies the intensity and the extras, so a body that clones
    // the cached material inherits the contract (code review WR-05).
    const clone = material.clone();
    expect(clone.emissiveIntensity).toBeCloseTo(2.484, 12);
    expect(clone.userData).toEqual(material.userData);
  });

  it("puts the Cobra's material at Oolite's pre-exposure", async () => {
    const cache = cacheOf({ "models/cobra3.glb": modelWith(emissiveHull()) });
    const material = firstMaterial(await cache.loadCobra());
    expect(material.emissiveIntensity).toBeCloseTo(2.484, 12);
  });

  it("applies an NPC alloy's emission tint (0.9926, 0.2686, 0.0325) and the pre-exposure", async () => {
    const cache = cacheOf({
      "models/alloy.glb": modelWith(
        emissiveHull({
          emissionModulateColorNormalized: [0.9926, 0.2686, 0.0325],
        }),
      ),
    });
    const material = firstMaterial(
      await cache.loadNpcModel("models/alloy.glb"),
    );

    // Peak-normalised: 0.2686 / 0.9926 and 0.0325 / 0.9926, written unrounded.
    expect(material.emissive.r).toBeCloseTo(1, 5);
    expect(Math.abs(material.emissive.g - 0.270602)).toBeLessThan(1e-5);
    expect(Math.abs(material.emissive.b - 0.032742)).toBeLessThan(1e-5);
    // 0.9926 x 2.484, worked by hand.
    expect(Math.abs(material.emissiveIntensity - 2.46562)).toBeLessThan(1e-5);
    const products = [
      material.emissive.r * material.emissiveIntensity,
      material.emissive.g * material.emissiveIntensity,
      material.emissive.b * material.emissiveIntensity,
    ];
    expect(products[0]).toBeCloseTo(0.9926 * 2.484, 9);
    expect(products[1]).toBeCloseTo(0.2686 * 2.484, 9);
    expect(products[2]).toBeCloseTo(0.0325 * 2.484, 9);
  });

  it("keeps a material without an emission map black, at the scale", async () => {
    const plain = new THREE.MeshStandardMaterial();
    plain.userData.oolite = {
      emissionModulateColorNormalized: [0.9926, 0.2686, 0.0325],
    };
    const cache = cacheOf({ "models/asp.glb": modelWith(plain) });
    const material = firstMaterial(await cache.loadNpcModel("models/asp.glb"));
    expect(material.emissive.getHex()).toBe(0x000000);
    expect(material.emissiveIntensity).toBeCloseTo(2.484, 12);
  });

  it("keeps a map-less material black in applyAuthoredEmissive itself, whatever its triple (WR-05)", () => {
    // The map guard lives in the helper, so no caller can light a material
    // that has a tint triple but no emission map as a flat glow.
    const plain = new THREE.MeshStandardMaterial();
    plain.userData.oolite = {
      emissionModulateColorNormalized: [0.9926, 0.2686, 0.0325],
    };
    applyAuthoredEmissive(plain);
    expect(plain.emissive.getHex()).toBe(0x000000);
    expect(plain.emissiveIntensity).toBeCloseTo(2.484, 12);
  });

  it("gives the real merged extras of viper.glb the neutral white at the scale (the tints are in the atlas)", async () => {
    const json = glbJson("public/models/viper.glb") as GlbJson;
    const oolite = json.materials?.[0]?.extras?.oolite;
    const merged = oolite?.["merged"];
    expect(Array.isArray(merged)).toBe(true);
    const tints = new Set(
      (merged as readonly { emissionModulateColorNormalized: number[] }[]).map(
        (source) => source.emissionModulateColorNormalized.join(","),
      ),
    );
    expect(tints.size).toBe(2);

    const cache = cacheOf({
      "models/viper.glb": modelWith(emissiveHull(oolite)),
    });
    const material = firstMaterial(
      await cache.loadNpcModel("models/viper.glb"),
    );
    expect(material.emissive.getHex()).toBe(0xffffff);
    expect(material.emissiveIntensity).toBeCloseTo(2.484, 12);
  });

  it("leaves no committed hull's emission untinted: a top-level triple or a tinted RGBA merged atlas", () => {
    let checked = 0;
    for (const file of readdirSync("public/models")) {
      if (!file.endsWith(".glb")) continue;
      const json = glbJson(`public/models/${file}`) as GlbJson;
      for (const material of json.materials ?? []) {
        if (material.emissiveTexture === undefined) continue;
        checked += 1;
        const oolite = material.extras?.oolite;
        const triple = oolite?.["emissionModulateColorNormalized"];
        if (Array.isArray(triple)) {
          expect(triple, `${file} ${material.name ?? ""}`).toHaveLength(3);
          for (const value of triple) {
            expect(
              Number.isFinite(value),
              `${file} ${material.name ?? ""}`,
            ).toBe(true);
          }
          continue;
        }
        expect(Array.isArray(oolite?.["merged"]), `${file} has neither`).toBe(
          true,
        );
        const texture = json.textures?.[material.emissiveTexture.index];
        const uri =
          texture === undefined
            ? undefined
            : json.images?.[texture.source]?.uri;
        expect(uri, file).toMatch(/_emissive_atlas_[0-9a-f]{12}\.png$/);
        const png = readFileSync(
          `public/textures/${(uri ?? "").replace("../textures/", "")}`,
        );
        // IHDR colour type at byte 25: 6 is RGBA, the tinted bake (2 would be
        // RGB, 0 the old greyscale mask).
        expect(png[25], `${file} ${uri ?? ""}`).toBe(6);
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("refuses by name a loaded material with an emissive colour that is not a MeshStandardMaterial", async () => {
    const phong = new THREE.MeshPhongMaterial({ name: "hull-phong" });
    const cache = cacheOf({ "models/gecko.glb": modelWith(phong) });
    await expect(cache.loadNpcModel("models/gecko.glb")).rejects.toThrow(
      /"hull-phong" has an emissive colour but is not a MeshStandardMaterial/,
    );
  });

  it("names the GLB when a post-load hook refuses the model, keeping the hook's error as the cause (code review IN-15)", async () => {
    const phong = new THREE.MeshPhongMaterial({ name: "hull-phong" });
    const cache = cacheOf({ "models/gecko.glb": modelWith(phong) });
    const error: unknown = await cache.loadNpcModel("models/gecko.glb").then(
      () => undefined,
      (rejection: unknown) => rejection,
    );
    expect(error).toBeInstanceOf(Error);
    if (!(error instanceof Error)) return;
    expect(error.message).toContain("models/gecko.glb");
    expect(error.cause).toBeInstanceOf(Error);
    expect(error.cause instanceof Error ? error.cause.message : "").toMatch(
      /"hull-phong"/,
    );
  });

  it("leaves an unlit material without emission as it is", async () => {
    const unlit = new THREE.MeshBasicMaterial({ name: "unlit" });
    const cache = cacheOf({ "models/boa.glb": modelWith(unlit) });
    await cache.loadNpcModel("models/boa.glb");
    expect("emissive" in unlit).toBe(false);
    expect(unlit.userData).toEqual({});
  });
});
