// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The police Vipers' flashers (plan 25-17, AI-05; FIDELITY E-225).
 *
 * Oolite gives the Viper, the Viper Interceptor and the Viper Pursuit eight
 * `flasher` subentities each, all `initially_on = no`
 * (`shipdata.plist:3889-3961`, `4028-4100`, `like_ship` at `4109-4111`). The
 * police script lights them in a fight and puts them out while it fines or
 * patrols (`oolite-policeAI.js:68, 100`, `oolite-priorityai.js:4835-4844`),
 * which sets `_lightsActive` and turns every flasher of the ship on or off
 * (`ShipEntity.m:11857-11886`); an inactive flasher draws nothing
 * (`OOFlasherEntity.m:59, 173-185`). The content build compiles each hull's
 * lights into its GLB scene extras under the ship key; the contact's `lights`
 * flag is the ship's switch.
 *
 * One mesh for the lights of every lit ship: one `THREE.Mesh` over an
 * `InstancedBufferGeometry` with the shaders of `flashers.ts`, so a fight with
 * eight police costs one draw call and a scene with none lit costs none (the
 * mesh is hidden). The todo asked for a batch per ship; the research weighed
 * that against eight calls in such a fight (plan 25-17, "Assumptions").
 *
 * Camera-relative like the NPC layer (`npc-ships.ts`): each light's centre is
 * the ship's position minus the camera, plus the light's hull position turned
 * by the ship's orientation, all in float64 before the float32 write, so a
 * light far from the origin stays on its hull. The mesh sits at the origin
 * with no rotation, so the shader's `modelViewMatrix` is the camera's view
 * alone. No frustum culling: the lights move every frame and the geometry's
 * one bounding sphere would not follow them.
 *
 * The layer is index-addressed and id-free, like the NPC layer: it reads the
 * frame's contacts and holds no entity id. A model's list is read once per
 * ship key through `readFlasherList`, the boundary check of the extras; a hull
 * with no list draws no lights. The system scene owns and disposes the layer,
 * so a jump or a context loss rebuilds it.
 */

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { Vec3 } from "../../sim/math.js";
import type { NpcContact } from "../../sim/world/contacts.js";
import {
  FLASHER_FRAGMENT_SHADER,
  FLASHER_VERTEX_SHADER,
  flasherBrightness,
  flasherColourIndex,
  flasherDistanceFade,
  hasFlasherList,
  readFlasherList,
} from "./flashers.js";
import type { FlasherLight } from "./flashers.js";
import { NPC_INSTANCE_CAPACITY } from "./npc-ships.js";

/** The lights of one police hull (every Viper template lists eight). */
export const NPC_FLASHERS_PER_SHIP = 8;

/**
 * Instances allocated: a light for each of eight lamps on every ship the NPC
 * layer can draw.
 */
export const NPC_FLASHER_CAPACITY =
  NPC_INSTANCE_CAPACITY * NPC_FLASHERS_PER_SHIP;

/** The flashers of every lit NPC ship in one system scene. */
export interface NpcFlasherLayer {
  readonly mesh: THREE.Mesh<
    THREE.InstancedBufferGeometry,
    THREE.ShaderMaterial
  >;
  /** The number of lights the last update drew. */
  readonly count: number;
  /**
   * Draw the lights of every contact whose lamps are lit and whose model has
   * arrived with a light list, at `elapsedSeconds` on the flasher clock.
   */
  update(
    contacts: readonly NpcContact[],
    cameraWorld: Vec3,
    models: ReadonlyMap<string, GLTF>,
    elapsedSeconds: number,
  ): void;
  /** Free the geometry and the material. */
  dispose(): void;
}

export function createNpcFlashers(): NpcFlasherLayer {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const offsets = new THREE.InstancedBufferAttribute(
    new Float32Array(NPC_FLASHER_CAPACITY * 3),
    3,
  );
  const sizes = new THREE.InstancedBufferAttribute(
    new Float32Array(NPC_FLASHER_CAPACITY),
    1,
  );
  const tints = new THREE.InstancedBufferAttribute(
    new Float32Array(NPC_FLASHER_CAPACITY * 3),
    3,
  );
  for (const attribute of [offsets, sizes, tints]) {
    attribute.setUsage(THREE.DynamicDrawUsage);
  }
  geometry.setAttribute("aOffset", offsets);
  geometry.setAttribute("aSize", sizes);
  geometry.setAttribute("aTint", tints);
  geometry.instanceCount = 0;

  const material = new THREE.ShaderMaterial({
    name: "npc-flashers",
    vertexShader: FLASHER_VERTEX_SHADER,
    fragmentShader: FLASHER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "npc-flashers";
  mesh.frustumCulled = false;
  mesh.visible = false;

  /** Each ship key's lights, read once; null for a hull without a list. */
  const listByKey = new Map<string, readonly FlasherLight[] | null>();
  let count = 0;
  let disposed = false;

  function lightsOf(
    key: string,
    models: ReadonlyMap<string, GLTF>,
  ): readonly FlasherLight[] | null {
    const known = listByKey.get(key);
    if (known !== undefined) return known;
    const model = models.get(key);
    // Not arrived yet: nothing is remembered, so it is read once it loads.
    if (model === undefined) return null;
    const lights = hasFlasherList(model, key)
      ? readFlasherList(model, key, `${key} model`)
      : null;
    listByKey.set(key, lights);
    return lights;
  }

  return {
    mesh,
    get count(): number {
      return count;
    },
    update(contacts, cameraWorld, models, elapsedSeconds): void {
      if (disposed) return;
      const time = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
      let drawn = 0;
      for (const contact of contacts) {
        if (contact.lights !== true) continue;
        const lights = lightsOf(contact.specKey, models);
        if (lights === null) continue;
        if (drawn + lights.length > NPC_FLASHER_CAPACITY) break;
        // The float64 subtraction happens here, before any float32 write.
        const dx = contact.position.x - cameraWorld.x;
        const dy = contact.position.y - cameraWorld.y;
        const dz = contact.position.z - cameraWorld.z;
        const distanceSquared = dx * dx + dy * dy + dz * dz;
        const { w, x: qx, y: qy, z: qz } = contact.orientation;
        for (const light of lights) {
          // v' = v + 2w (q x v) + 2 q x (q x v), the unit quaternion's turn.
          const [vx, vy, vz] = light.position;
          const cx = qy * vz - qz * vy;
          const cy = qz * vx - qx * vz;
          const cz = qx * vy - qy * vx;
          const rx = vx + 2 * (w * cx + qy * cz - qz * cy);
          const ry = vy + 2 * (w * cy + qz * cx - qx * cz);
          const rz = vz + 2 * (w * cz + qx * cy - qy * cx);
          offsets.setXYZ(drawn, dx + rx, dy + ry, dz + rz);
          sizes.setX(drawn, light.size);
          const colour =
            light.colors[flasherColourIndex(light, time, light.colors.length)];
          const gain =
            Math.min(Math.max(flasherBrightness(light, time), 0), 1) *
            flasherDistanceFade(light.size, distanceSquared);
          tints.setXYZ(
            drawn,
            (colour?.[0] ?? 0) * gain,
            (colour?.[1] ?? 0) * gain,
            (colour?.[2] ?? 0) * gain,
          );
          drawn += 1;
        }
      }
      count = drawn;
      geometry.instanceCount = drawn;
      mesh.visible = drawn > 0;
      if (drawn > 0) {
        offsets.needsUpdate = true;
        sizes.needsUpdate = true;
        tints.needsUpdate = true;
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      geometry.dispose();
      material.dispose();
    },
  };
}
