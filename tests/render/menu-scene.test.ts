// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The title screen's light (Phase 22.3 plan 10, E-236).
 *
 * Oolite lights its demo ship, with shaders, by the one sun light moved to
 * `DEMO_LIGHT_POSITION` (`Universe.h:160`, set for `VIEW_GUI_DISPLAY` at
 * `Universe.m:6103-6105`), coloured by the sun's diffuse and specular
 * (`lightForEntity:`, `Universe.m:4149-4159`, always lit for the demo ship,
 * `:4592`), and by the docked ambient `docked_light_ambient` 0.2
 * (`Universe.m:272-274`, set in the demo-ship branch at `:4513`). Wegolite
 * shows the title only at boot, before any system scene exists, so the light
 * is the start system's, Lave's. The values are pinned here in Node; the title
 * overlay covers the ship in the browser (owner decision 2026-11-30, todo
 * 2026-11-30-title-screen-ship-visible).
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import type { AssetCache } from "../../src/render/asset-cache.js";
import {
  DISPLAY_AMBIENT_INTENSITY,
  DISPLAY_SUN_INTENSITY,
} from "../../src/render/exposure.js";
import { isMesh, meshMaterials } from "../../src/render/mesh.js";
import {
  DOCKED_AMBIENT_LEVEL,
  TITLE_SUN_COLOR,
  createMenuScene,
} from "../../src/render/menu-scene.js";
import {
  SUN_SPECULAR_TINT,
  hasSpecularTintHook,
  setSunSpecularTint,
} from "../../src/render/specular-tint.js";

const compiledSystem = z.object({
  id: z.string(),
  name: z.string(),
  sun_color: z.array(z.number()),
});

/** The galaxy-0 record at index 7, Lave, the start system. */
function laveRecord(): z.infer<typeof compiledSystem> {
  const raw: unknown = JSON.parse(
    readFileSync(
      new URL("../../src/content/generated/systems/g0.json", import.meta.url),
      "utf8",
    ),
  );
  const record = z.array(compiledSystem).parse(raw)[7];
  if (record === undefined) throw new Error("no system 7 in g0");
  return record;
}

/** A one-mesh Cobra stand-in and the smallest cache that serves it. */
function stubAssets(): AssetCache {
  const material = new THREE.MeshStandardMaterial();
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
  const cobra = { scene } as unknown as GLTF;
  const refuse = (): never => {
    throw new Error("the menu scene needs only the Cobra");
  };
  return {
    loadCobra: () => Promise.resolve(cobra),
    loadStation: refuse,
    loadBuoy: refuse,
    loadNpcModel: refuse,
    cobra: () => cobra,
    station: refuse,
    buoy: refuse,
    preload: () => Promise.resolve(),
    loaded: () => true,
    dispose: refuse,
  };
}

function lightsOf(scene: THREE.Scene): THREE.Light[] {
  const lights: THREE.Light[] = [];
  scene.traverse((object) => {
    if (object instanceof THREE.Light) lights.push(object);
  });
  return lights;
}

function expectClose(
  actual: readonly number[],
  expected: readonly number[],
  tolerance: number,
): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, index) => {
    expect(Math.abs((actual[index] ?? Number.NaN) - value)).toBeLessThanOrEqual(
      tolerance,
    );
  });
}

afterEach(() => {
  setSunSpecularTint([1, 1, 1]);
});

describe("the title screen's light", () => {
  it("should be one directional light along Oolite's demo light, coloured by Lave's sun diffuse", () => {
    // Act
    const menu = createMenuScene(stubAssets());

    // Assert
    const directional = lightsOf(menu.scene).filter(
      (light) => light instanceof THREE.DirectionalLight,
    );
    expect(directional).toHaveLength(1);
    const [sun] = directional;
    if (!(sun instanceof THREE.DirectionalLight)) throw new Error("no sun");
    expect(sun.intensity).toBeCloseTo(DISPLAY_SUN_INTENSITY, 12);
    expectClose([sun.color.r, sun.color.g, sun.color.b], [1, 1, 1], 1e-12);
    // DEMO_LIGHT_POSITION (5000, 25000, -10000) with z negated by the lookAt
    // and scale of Universe.m:4456-4460, normalised (planner's arithmetic).
    const toward = sun.position
      .clone()
      .sub(sun.target.position)
      .normalize()
      .toArray();
    expectClose(toward, [0.18257, 0.91287, 0.36515], 1e-5);
    menu.dispose();
  });

  it("should be lit by Oolite's docked ambient 0.2 per channel", () => {
    // Act
    const menu = createMenuScene(stubAssets());

    // Assert
    const ambient = lightsOf(menu.scene).filter(
      (light) => light instanceof THREE.AmbientLight,
    );
    expect(ambient).toHaveLength(1);
    const [sky] = ambient;
    if (sky === undefined) throw new Error("no ambient light");
    expect(DOCKED_AMBIENT_LEVEL).toBe(0.2);
    expect(sky.intensity).toBeCloseTo(DISPLAY_AMBIENT_INTENSITY, 12);
    expectClose(
      [sky.color.r, sky.color.g, sky.color.b],
      [0.2, 0.2, 0.2],
      1e-12,
    );
    menu.dispose();
  });

  it("should hold no light but that sun and that ambient", () => {
    // Act
    const menu = createMenuScene(stubAssets());

    // Assert
    expect(lightsOf(menu.scene)).toHaveLength(2);
    menu.dispose();
  });

  it("should take the start system's sun colour, Lave's compiled sun_color", () => {
    // Arrange
    const lave = laveRecord();

    // Assert
    expect(lave.id).toBe("g0-s7");
    expect(lave.name).toBe("Lave");
    expect([...TITLE_SUN_COLOR]).toEqual(lave.sun_color.slice(0, 3));
  });

  it("should set the shared specular tint to Lave's white and hook the Cobra's clone", () => {
    // Arrange: a previous value, as a later system scene would leave it.
    setSunSpecularTint([0.61744, 0.90189, 0.93373]);

    // Act
    const menu = createMenuScene(stubAssets());

    // Assert
    expectClose(SUN_SPECULAR_TINT.value.toArray(), [1, 1, 1], 1e-12);
    const hulls: THREE.Material[] = [];
    menu.scene.traverse((object) => {
      if (isMesh(object)) hulls.push(...meshMaterials(object));
    });
    const standard = hulls.filter(
      (material) => material instanceof THREE.MeshStandardMaterial,
    );
    expect(standard.length).toBeGreaterThanOrEqual(1);
    for (const material of standard) {
      expect(hasSpecularTintHook(material)).toBe(true);
    }
    menu.dispose();
  });
});
