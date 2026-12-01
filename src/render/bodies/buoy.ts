// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The navigation buoys (PROJECT.md Key Decisions, revising Phase 3 D-04).
 *
 * Oolite puts one buoy 10 km in front of the main station's dock and one at
 * the witchpoint (`oolite-populator.js`). Both are the `oolite_buoy` model with
 * its `oolite_buoy_subents` core; they differ only in their flasher lights.
 * Phase 3 drew a procedural octahedron in their place.
 *
 * The model comes from the shared `buoy.glb`. As with the station, this scene
 * clones the model and owns only the clone's materials; geometries and textures
 * stay with the asset cache.
 *
 * The flashers are Oolite `flasher` subentities, resolved at build time into
 * the GLB scene's `extras` (`tools/oolite-ingest/convert/glb.ts`). Each is an
 * additive billboard whose brightness follows `OOFlasherEntity.m`:
 *
 *   wave = sin(2 * frequency * pi * (time + phase))
 *
 * mapped so the light rests at `brightFraction` and swings to 1 and to 0. A
 * flasher with several colours steps to the next one at the bottom of each
 * wave. Oolite keeps a running state for that step; here it is computed from
 * the time alone, so a paused, reloaded or replayed scene shows the same light.
 *
 * The light's colour is Oolite's working-space value, not a display value:
 * colour x brightness goes into the sprite's RGB as linear values (rule P in
 * `src/render/exposure.ts`; the blob keeps its falloff in RGB with alpha 1)
 * and is added into the frame, which reaches the screen through Oolite's tone
 * map, as Oolite draws its flashers additively into the HDR frame
 * (`OOFlasherEntity.m:141-166`) and tone-maps the frame once
 * (`oolite-final.fragment:756-848`). Unlike the station batch
 * (`./flashers.ts`), the buoy sprites have no distance fade and no view offset
 * yet (FIDELITY E-214).
 *
 * The buoy tumbles as Oolite's does (`performBuoyTumble`: roll 0.10 and pitch
 * 0.15 radians per second). The body's orientation is the simulation's
 * `buoyOrientation(time)` (`src/sim/world/statics.ts`), the same function the
 * laser hit test poses the buoy with (Phase 18, PITFALLS 11), so a buoy is hit
 * where it is drawn. The root carries no rotation of its own (the scene sync
 * only places it), so the body's world orientation is exactly the sim's. Oolite
 * integrates the two rates step by step; the closed form is a recorded
 * divergence (FIDELITY).
 *
 * The tumble's time is the flight clock, which does not advance while docked or
 * paused, so a quiet scene has nothing to redraw (`src/app/redraw-gate.ts`).
 * The lights have their own clock, the effect clock the render driver hands
 * over, so they keep flashing in the dead view and the launch pre-roll as
 * Oolite's do (code review IN-05) while the hit-test pose stays on the flight
 * clock.
 */

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import {
  BUOY_PITCH_RATE,
  BUOY_ROLL_RATE,
  buoyOrientation,
} from "../../sim/world/statics.js";
import {
  flasherBrightness,
  flasherColourIndex,
  readFlasherList,
} from "./flashers.js";
import type { FlasherLight } from "./flashers.js";
import { cloneMaterials, disposeClonedMaterials } from "./station.js";

/** The shipdata keys the build files the two light sets under. */
export type BuoyRole = "buoy" | "buoy-witchpoint";

/** Oolite's `performBuoyTumble` rates, radians per second (owned by the sim). */
export { BUOY_PITCH_RATE, BUOY_ROLL_RATE };

/** The flasher model and wave, shared with the stations (`./flashers.ts`). */
export { flasherBrightness, flasherColourIndex };
export type { FlasherLight };

export interface BuoyBody {
  readonly root: THREE.Group;
  /** The number of flasher lights, for the tests. */
  readonly lightCount: number;
  /**
   * Tumble the body to `tumbleSeconds` of the flight clock (the hit-test pose)
   * and bring the lights to `flasherSeconds` (the effect clock; the flight
   * clock when omitted).
   */
  update(tumbleSeconds: number, flasherSeconds?: number): void;
  /**
   * Show or hide the subentity's mesh, the model's `core` node (the
   * `oolite_buoy_subents` model). A detached subentity is hidden; the hull and
   * the flashers stay (Phase 18, PD-01), as Oolite removes a detached
   * subentity from the ship. Wegolite draws no explosion for it, a recorded
   * divergence (FIDELITY.md, PD-01 rows).
   */
  setSubentityVisible(visible: boolean): void;
  dispose(): void;
}

const NODE_NAMES = ["hull", "core"] as const;
/** The node of `NODE_NAMES` that holds the subentity (`oolite_buoy_subents`). */
const SUBENTITY_NODE = "core" satisfies (typeof NODE_NAMES)[number];
const BLOB_SIZE = 32;

/**
 * Read one role's flashers from the GLB scene `extras`, through the reader the
 * stations share.
 *
 * @throws {Error} when the list is missing or malformed: a buoy with no lights
 *   would be a silent asset change, like a station with no dock node.
 */
export function readFlashers(gltf: GLTF, role: BuoyRole): FlasherLight[] {
  return readFlasherList(gltf, role, "buoy model");
}

/** A soft round blob, standing in for Oolite's `oolite-particle-blur.png`. */
function createBlobTexture(): THREE.DataTexture {
  const data = new Uint8Array(BLOB_SIZE * BLOB_SIZE * 4);
  const centre = (BLOB_SIZE - 1) / 2;
  for (let y = 0; y < BLOB_SIZE; y += 1) {
    for (let x = 0; x < BLOB_SIZE; x += 1) {
      const distance = Math.hypot(x - centre, y - centre) / centre;
      const falloff = Math.max(0, 1 - distance);
      const value = Math.round(255 * falloff * falloff);
      const offset = (y * BLOB_SIZE + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, BLOB_SIZE, BLOB_SIZE);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Build one buoy from the shared model.
 *
 * @throws {Error} when the model lacks its `hull` or `core` node or the lights
 *   for `role`.
 */
export function createBuoy(gltf: GLTF, role: BuoyRole): BuoyBody {
  const root = new THREE.Group();
  const lights = readFlashers(gltf, role);

  const model = gltf.scene.clone(true);
  for (const name of NODE_NAMES) {
    if (model.getObjectByName(name) === undefined) {
      throw new Error(
        `Wegolite: the buoy model is missing its "${name}" node.`,
      );
    }
  }
  // Checked just above, so the lookup cannot miss.
  const subentity = model.getObjectByName(SUBENTITY_NODE) as THREE.Object3D;
  // The clones carry the cache's emission contract (code review WR-05).
  cloneMaterials(model);

  // The lights ride on the tumbling body, as Oolite's subentities do.
  const body = new THREE.Group();
  body.name = "buoy-body";
  body.add(model);

  const blob = createBlobTexture();
  const sprites: THREE.Sprite[] = [];
  for (const [index, light] of lights.entries()) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: blob,
        color: 0x000000,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        transparent: true,
        toneMapped: true,
      }),
    );
    sprite.name = `buoy-light-${String(index)}`;
    sprite.position.set(
      light.position[0],
      light.position[1],
      light.position[2],
    );
    // Oolite's quad runs from -size to +size on each axis.
    sprite.scale.set(light.size * 2, light.size * 2, 1);
    sprites.push(sprite);
    body.add(sprite);
  }
  root.add(body);

  function update(
    tumbleSeconds: number,
    flasherSeconds: number = tumbleSeconds,
  ): void {
    const tumble = Number.isFinite(tumbleSeconds) ? tumbleSeconds : 0;
    const q = buoyOrientation(tumble);
    body.quaternion.set(q.x, q.y, q.z, q.w);

    const time = Number.isFinite(flasherSeconds) ? flasherSeconds : 0;
    for (const [index, light] of lights.entries()) {
      const sprite = sprites[index];
      if (sprite === undefined) continue;
      const colour =
        light.colors[flasherColourIndex(light, time, light.colors.length)];
      if (colour === undefined) continue;
      const brightness = Math.min(
        Math.max(flasherBrightness(light, time), 0),
        1,
      );
      // Additive blending: Oolite's colour scaled by brightness, in the
      // working space, is the light added before the tone map.
      sprite.material.color.setRGB(
        colour[0] * brightness,
        colour[1] * brightness,
        colour[2] * brightness,
        THREE.LinearSRGBColorSpace,
      );
    }
  }

  update(0);

  return {
    root,
    lightCount: lights.length,
    update,
    setSubentityVisible(visible: boolean): void {
      subentity.visible = visible;
    },
    dispose(): void {
      disposeClonedMaterials(model);
      for (const sprite of sprites) sprite.material.dispose();
      blob.dispose();
      root.clear();
    },
  };
}
