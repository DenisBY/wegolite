// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The title/menu scene (D-09, Pattern 3).
 *
 * A starfield and a slowly presented Cobra Mk III, built once and swapped in
 * through the same build -> swap -> dispose path as a system scene. It owns
 * only what it creates: the starfield geometry/material and the cloned Cobra
 * materials. The cached GLB geometry and textures stay with `AssetCache` —
 * `dispose()` never calls `AssetCache.dispose()`, and the cloned materials share
 * the cached textures, so the Cobra stays textured after a system swap.
 *
 * `SceneManager.enterMenu()` is this factory's single caller.
 */

import * as THREE from "three";
import type { AssetCache } from "./asset-cache.js";
import { cameraRelative } from "./camera-relative.js";
import { createShip } from "./bodies/ship.js";
import { disposeClonedMaterials } from "./bodies/station.js";
import { createSystemStarfield } from "./bodies/starfield.js";
import {
  DISPLAY_AMBIENT_INTENSITY,
  DISPLAY_SUN_INTENSITY,
} from "./exposure.js";
import { sunLightFor } from "./lighting.js";
import { setSunSpecularTint, sunSpecularTintFor } from "./specular-tint.js";
import { createDisposer } from "./system-scene.js";
import { CAMERA_FAR, CAMERA_NEAR } from "./system-scene.js";
import { viewFovYDegrees } from "./viewport.js";

/** Menu stars: far fewer than a system, because there is no scale cue. */
const MENU_STAR_COUNT = 1200;

/** Where the Cobra sits relative to the menu camera, in metres. */
const MENU_SHIP_WORLD = { x: 0, y: 0, z: -250 };

/**
 * Oolite's demo light position, `#define DEMO_LIGHT_POSITION 5000.0f,
 * 25000.0f, -10000.0f` (`Universe.h:160`): the point `VIEW_GUI_DISPLAY` moves
 * the main light to (`setMainLightPosition:`, `Universe.m:6103-6105`). It is
 * a camera-relative point in Oolite's convention. Oolite's camera frame is set
 * by `OOGLLookAt(kZeroVector, kBasisZVector, kBasisYVector)` and
 * `OOMatrixForScale(-1, 1, 1)` (`Universe.m:4456-4460`) before the light is
 * set (`:4517`), so a point (x, y, z) is (x, y, -z) in Three's -z-forward
 * camera frame; the `flipMatrix` at `:4489-4491` multiplies only the player
 * ship's view matrix and is not the reason. `VIEW_GUI_DISPLAY`'s forward
 * vector is `kBasisZVector` (`:4232-4239`), so the second `OOGLLookAt`
 * (`:4494`) adds no rotation. Oolite's demo light is positional (w = 1) at
 * that point; Wegolite draws it as directional along the same direction, a
 * difference well under a degree at the Cobra 250 m out.
 */
export const DEMO_LIGHT_POSITION = { x: 5000, y: 25000, z: -10000 } as const;

/**
 * Oolite's docked ambient level, `#define DOCKED_AMBIENT_LEVEL 0.2f`
 * (`Universe.m:272-274`): the demo-ship branch of the draw loop sets
 * `GL_LIGHT_MODEL_AMBIENT` to `docked_light_ambient` (`:4513`), the `else` of
 * the in-flight branch that sets `stars_ambient` (`:4503`), and the ship
 * shader reads it as `gl_LightModel.ambient`.
 */
export const DOCKED_AMBIENT_LEVEL = 0.2;

/**
 * The start system's `sun_color`, Lave's (galaxy 0, id 7): Wegolite shows the
 * title only at boot, before any system scene exists (`src/main.ts:134, 152`),
 * so the title takes the start system's light. With shaders Oolite lights the
 * demo ship with the sun's diffuse and specular colours on the same light
 * (`lightForEntity:`, `Universe.m:4149-4159`; always lit for the demo ship,
 * `:4592`). The menu test ties this literal to the compiled Lave record.
 */
export const TITLE_SUN_COLOR = [1, 1, 1] as const;

/** `DEMO_LIGHT_POSITION` as a unit vector in the menu camera's frame. */
function demoLightDirection(): THREE.Vector3 {
  return new THREE.Vector3(
    DEMO_LIGHT_POSITION.x,
    DEMO_LIGHT_POSITION.y,
    -DEMO_LIGHT_POSITION.z,
  ).normalize();
}

export interface MenuScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  dispose(): void;
}

export function createMenuScene(assets: AssetCache): MenuScene {
  const scene = new THREE.Scene();

  // Oolite draws the intro Cobra with `displayGUI = YES` (Universe.m:2987).
  const camera = new THREE.PerspectiveCamera(
    viewFovYDegrees(1, "gui"),
    1,
    CAMERA_NEAR,
    CAMERA_FAR,
  );
  camera.position.set(0, 0, 0);

  const starfield = createSystemStarfield(MENU_STAR_COUNT, "menu", [1, 1, 1]);

  const ship = createShip(assets.cobra());
  ship.visible = true;
  // The one world -> render conversion; the menu camera is at the origin.
  const relative = cameraRelative(MENU_SHIP_WORLD, { x: 0, y: 0, z: 0 });
  ship.position.set(relative.x, relative.y, relative.z);

  // Oolite's demo light (E-236): the sun light at DEMO_LIGHT_POSITION with the
  // start system's diffuse colour, and the docked ambient, both working-space
  // values at the contract's intensities, as the system scene's pair. The
  // title overlay covers the ship today (todo 2026-11-30-title-screen-ship-visible).
  const sunLight = sunLightFor(TITLE_SUN_COLOR);
  const light = new THREE.DirectionalLight(0xffffff, DISPLAY_SUN_INTENSITY);
  const [sunR, sunG, sunB] = sunLight.diffuse;
  light.color.setRGB(sunR, sunG, sunB, THREE.LinearSRGBColorSpace);
  light.position.copy(demoLightDirection().multiplyScalar(1_000));
  const ambient = new THREE.AmbientLight(0xffffff, DISPLAY_AMBIENT_INTENSITY);
  ambient.color.setRGB(
    DOCKED_AMBIENT_LEVEL,
    DOCKED_AMBIENT_LEVEL,
    DOCKED_AMBIENT_LEVEL,
    THREE.LinearSRGBColorSpace,
  );
  // The shared specular tint of the hooked hulls (S2, E-234): the title's sun.
  setSunSpecularTint(
    sunSpecularTintFor({
      sunDiffuse: sunLight.diffuse,
      sunSpecular: sunLight.specular,
      ambient: [
        DOCKED_AMBIENT_LEVEL,
        DOCKED_AMBIENT_LEVEL,
        DOCKED_AMBIENT_LEVEL,
      ],
    }),
  );

  scene.add(light, ambient, starfield, ship);

  // Explicit registry, mirroring `SystemScene`: only the starfield and the
  // clone's materials. The cached GLB (and its textures) is never touched.
  const disposer = createDisposer([
    {
      dispose(): void {
        starfield.geometry.dispose();
        starfield.material.dispose();
      },
    },
    {
      dispose(): void {
        disposeClonedMaterials(ship);
      },
    },
  ]);

  return {
    scene,
    camera,
    dispose(): void {
      disposer.dispose();
      scene.clear();
    },
  };
}
