// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The calibration card (plan 22.3-14): the tile bytes the browser reads, the
 * material the Node model assumes, the placement ahead of the camera and the
 * card's own disposal.
 */

import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

import {
  CALIBRATION_TILE_BYTES,
  createCalibrationCard,
} from "../../src/render/calibration-card.js";

function cameraAtOrigin(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 1e7);
  camera.position.set(0, 0, 0);
  return camera;
}

function cardMaterial(mesh: THREE.Mesh): THREE.MeshLambertMaterial {
  const material = mesh.material;
  if (!(material instanceof THREE.MeshLambertMaterial)) {
    throw new Error("the card's material is not a MeshLambertMaterial");
  }
  return material;
}

function cardMap(mesh: THREE.Mesh): THREE.DataTexture {
  const map = cardMaterial(mesh).map;
  if (!(map instanceof THREE.DataTexture)) {
    throw new Error("the card's map is not a DataTexture");
  }
  return map;
}

describe("the calibration card's tiles", () => {
  it("carries the Oolite probe card's eight tiles, top row grey, bottom row colour", () => {
    expect(CALIBRATION_TILE_BYTES).toEqual([
      [30, 30, 30],
      [87, 87, 87],
      [150, 150, 150],
      [220, 220, 220],
      [200, 60, 60],
      [60, 200, 60],
      [60, 60, 200],
      [255, 255, 255],
    ]);
  });

  it("uploads the tiles as a 4 x 2 RGBA texture whose first texel row is the plane's bottom", () => {
    const card = createCalibrationCard();
    const map = cardMap(card.mesh);
    expect(map.image.width).toBe(4);
    expect(map.image.height).toBe(2);
    // `flipY` is false, so texel row 0 sits at v = 0, the bottom of the plane.
    expect(map.flipY).toBe(false);
    expect(Array.from(map.image.data as Uint8Array)).toEqual([
      200, 60, 60, 255, 60, 200, 60, 255, 60, 60, 200, 255, 255, 255, 255, 255,
      30, 30, 30, 255, 87, 87, 87, 255, 150, 150, 150, 255, 220, 220, 220, 255,
    ]);
    card.dispose();
  });

  it("is a white, non-emissive Lambert surface over an sRGB map with nearest filtering and no mipmaps", () => {
    const card = createCalibrationCard();
    const material = cardMaterial(card.mesh);
    const map = cardMap(card.mesh);
    expect(material.type).toBe("MeshLambertMaterial");
    expect(material.color.getHex()).toBe(0xffffff);
    expect(material.emissive.getHex()).toBe(0x000000);
    expect(map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(map.magFilter).toBe(THREE.NearestFilter);
    expect(map.minFilter).toBe(THREE.NearestFilter);
    expect(map.generateMipmaps).toBe(false);
    expect(card.mesh.name).toBe("calibration-card");
    expect(card.mesh.frustumCulled).toBe(false);
    card.dispose();
  });
});

describe("placing the card", () => {
  it("puts it 300 m ahead on the view axis, facing the camera, each tile 1/12 of the vertical view", () => {
    const card = createCalibrationCard();
    const camera = cameraAtOrigin();
    card.place(camera, 300);

    const centre = card.mesh.getWorldPosition(new THREE.Vector3());
    expect(centre.x).toBeCloseTo(0, 6);
    expect(centre.y).toBeCloseTo(0, 6);
    expect(centre.z).toBeCloseTo(-300, 6);

    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(
      card.mesh.getWorldQuaternion(new THREE.Quaternion()),
    );
    expect(normal.x).toBeCloseTo(0, 6);
    expect(normal.y).toBeCloseTo(0, 6);
    expect(normal.z).toBeCloseTo(1, 6);

    // A tile spans 1/12 of the view: 2 x 300 x tan(30 degrees) / 12 m. The card
    // is four tiles wide and two tall.
    const tile = 28.8675;
    const box = new THREE.Box3().setFromObject(card.mesh);
    const size = box.getSize(new THREE.Vector3());
    expect(Math.abs(size.x / 4 - tile)).toBeLessThan(1e-4);
    expect(Math.abs(size.y / 2 - tile)).toBeLessThan(1e-4);
    card.dispose();
  });

  it("follows the view axis when the camera turns", () => {
    const card = createCalibrationCard();
    const camera = cameraAtOrigin();
    // Turned 90 degrees about +y, the camera looks along -x.
    camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    card.place(camera, 300);

    const centre = card.mesh.getWorldPosition(new THREE.Vector3());
    expect(centre.x).toBeCloseTo(-300, 6);
    expect(centre.y).toBeCloseTo(0, 6);
    expect(centre.z).toBeCloseTo(0, 6);

    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(
      card.mesh.getWorldQuaternion(new THREE.Quaternion()),
    );
    // Toward the camera: +x.
    expect(normal.x).toBeCloseTo(1, 6);
    card.dispose();
  });
});

describe("disposing the card", () => {
  it("frees the geometry, the material and the texture exactly once", () => {
    const card = createCalibrationCard();
    const geometry = vi.spyOn(card.mesh.geometry, "dispose");
    const material = vi.spyOn(cardMaterial(card.mesh), "dispose");
    const texture = vi.spyOn(cardMap(card.mesh), "dispose");

    card.dispose();
    expect(geometry).toHaveBeenCalledTimes(1);
    expect(material).toHaveBeenCalledTimes(1);
    expect(texture).toHaveBeenCalledTimes(1);

    card.dispose();
    expect(geometry).toHaveBeenCalledTimes(1);
    expect(material).toHaveBeenCalledTimes(1);
    expect(texture).toHaveBeenCalledTimes(1);
  });
});
