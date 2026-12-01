// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The calibration card: a flat target of known albedo for scratch browser
 * readings (Phase 22.3, plan 22.3-14; review round 1: early browser evidence on
 * a flat target).
 *
 * It is a measuring instrument reached only through the `?test=1` hook
 * (`showCalibrationCard`), never shipped content. The card is Wegolite's twin
 * of the Oolite probe's card (plan 22.3-01): the same eight tile bytes in the
 * same 4 x 2 layout, top row the greys 30, 87, 150, 220 and bottom row red,
 * green, blue and white.
 *
 * **Why Lambert.** The card is a `MeshLambertMaterial` over a 4 x 2 sRGB
 * `DataTexture` with nearest filtering and no mipmaps, so every tile is one
 * exact albedo decoded by the same sRGB curve as every hull texture, and the
 * lit value has no Fresnel or specular term. Three r187's Lambert (read in the
 * container, `lights_lambert_pars_fragment.glsl.js` and `common.glsl.js`):
 *
 * - direct: `saturate(dot(N, L)) * lightColour * BRDF_Lambert(albedo)`, with
 *   `BRDF_Lambert(albedo) = RECIPROCAL_PI * albedo`;
 * - ambient: `ambientLightColor * BRDF_Lambert(albedo)`.
 *
 * So a tile's scene value is `albedo * (sunIntensity * NdotL +
 * ambientIntensity) / pi`, and Oolite's output contract (`exposure.ts`: its
 * ACESFilm with highlightsFixLMT, then `pow(1/2.2)`) shows it at
 * `ooliteLevelOfHdr(value)` (`oolite-output.ts`), not at a plain
 * `linearToSrgb` of it. The level the Oolite probe's card shows is
 * `ooliteDisplayedLevel(point)`: the same curve over Oolite's own lighting of
 * the tile (Oren-Nayar diffuse, the 3.75 radiance and 2.484 pre-exposure
 * factors).
 *
 * **Ownership.** The card owns its geometry, material and texture outright
 * (nothing comes from `asset-cache.ts`), and `dispose()` frees each once.
 *
 * **Placement.** The system camera sits at the origin with orientation only and
 * is not a child of the scene (`system-scene.ts`), so `place` puts the card
 * once, in render space, from the camera's quaternion at call time. It stays
 * where it was put until the next call.
 */

import * as THREE from "three";

/** One tile's 8-bit sRGB albedo. */
export type TileBytes = readonly [r: number, g: number, b: number];

/**
 * The eight tiles in the probe card's 4 x 2 order: the top row left to right,
 * then the bottom row left to right.
 */
export const CALIBRATION_TILE_BYTES: readonly TileBytes[] = [
  [30, 30, 30],
  [87, 87, 87],
  [150, 150, 150],
  [220, 220, 220],
  [200, 60, 60],
  [60, 200, 60],
  [60, 60, 200],
  [255, 255, 255],
];

/** Tiles per row and rows of the card. */
const COLUMNS = 4;
const ROWS = 2;

/** Each tile spans this fraction of the camera's vertical field of view. */
const TILE_FRACTION_OF_VIEW = 1 / 12;

export interface CalibrationCard {
  readonly mesh: THREE.Mesh;
  /**
   * Put the card `distance` metres ahead of `camera` on its current view axis,
   * its face toward the camera, each tile 1/12 of the vertical field of view.
   */
  place(camera: THREE.PerspectiveCamera, distance: number): void;
  /** Free the geometry, the material and the texture; a second call frees nothing. */
  dispose(): void;
}

/**
 * The RGBA texel bytes of the card. A `DataTexture` keeps `flipY` false, so the
 * first texel row is the bottom of the plane (v = 0): the bottom tile row goes
 * first.
 */
function tileTexels(): Uint8Array {
  const data = new Uint8Array(COLUMNS * ROWS * 4);
  for (let row = 0; row < ROWS; row += 1) {
    // Texel row 0 is the card's bottom row, the table's second row.
    const tableRow = ROWS - 1 - row;
    for (let column = 0; column < COLUMNS; column += 1) {
      const tile = CALIBRATION_TILE_BYTES[tableRow * COLUMNS + column];
      if (tile === undefined) throw new Error("calibration card: missing tile");
      const offset = (row * COLUMNS + column) * 4;
      data[offset] = tile[0];
      data[offset + 1] = tile[1];
      data[offset + 2] = tile[2];
      data[offset + 3] = 255;
    }
  }
  return data;
}

export function createCalibrationCard(): CalibrationCard {
  const texture = new THREE.DataTexture(tileTexels(), COLUMNS, ROWS);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  // A unit tile: the plane is COLUMNS x ROWS units, scaled to the tile size.
  const geometry = new THREE.PlaneGeometry(COLUMNS, ROWS);
  const material = new THREE.MeshLambertMaterial({ map: texture });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "calibration-card";
  mesh.frustumCulled = false;

  const forward = new THREE.Vector3();
  let disposed = false;

  return {
    mesh,
    place(camera, distance) {
      // The camera looks along its local -Z; the plane's normal is local +Z,
      // so the camera's own quaternion turns the face toward the camera.
      forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      mesh.position.copy(camera.position).addScaledVector(forward, distance);
      mesh.quaternion.copy(camera.quaternion);
      const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
      const tileSide = 2 * distance * Math.tan(halfFov) * TILE_FRACTION_OF_VIEW;
      mesh.scale.set(tileSide, tileSide, 1);
      mesh.updateMatrixWorld(true);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
