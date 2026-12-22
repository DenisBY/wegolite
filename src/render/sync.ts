// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one world -> render path (WORLD-02, Pattern 1, T-3-03).
 *
 * The simulation keeps float64 world positions; the GPU takes float32. At Lave's
 * extent a float32 coordinate has a ~0.1 m ULP, so uploading absolute positions
 * would shimmer exactly when the player lines up the dock. Every body's
 * `position` is therefore written from `cameraRelative(bodyWorld, cameraWorld)`
 * — the subtraction happens in JS doubles before the upload — and the camera
 * object stays at `(0, 0, 0)` with orientation only.
 *
 * The camera world pose is derived from the *same* interpolated ship pose used
 * for the hull; mixing current and interpolated poses produces sub-metre
 * shimmer at speed. The launch view from inside the dock slot and the cockpit
 * views supply their world pose explicitly through the optional `camera`
 * argument, so they share this one transform path instead of placing a second
 * camera. The supplied pose
 * is a *world* pose: it is never written into `camera.position`, which stays at
 * `(0, 0, 0)`.
 */

import * as THREE from "three";
import type { FlightPose } from "../sim/flight/state.js";
import { add, nlerp, rotate, vec } from "../sim/math.js";
import type { Vec3 } from "../sim/math.js";
import type { SystemLayout } from "../sim/world/layout.js";
import { cameraRelative } from "./camera-relative.js";
import type { CameraPose } from "./launch-camera.js";
import type { SystemScene } from "./system-scene.js";

/** Oolite `view_position_forward = "0.0 7.25 31.0"` in +Z, converted to -Z. */
export const VIEW_OFFSET: Vec3 = vec(0, 7.25, -31);

/** Interpolate the ship pose once per rendered frame. */
export function interpolatePose(
  previous: FlightPose,
  current: FlightPose,
  alpha: number,
): FlightPose {
  return {
    position: {
      x:
        previous.position.x +
        (current.position.x - previous.position.x) * alpha,
      y:
        previous.position.y +
        (current.position.y - previous.position.y) * alpha,
      z:
        previous.position.z +
        (current.position.z - previous.position.z) * alpha,
    },
    orientation: nlerp(previous.orientation, current.orientation, alpha),
  };
}

/** Only the camera-relative subtraction is allowed to touch Object3D.position. */
function placeRelative(
  object: THREE.Object3D,
  world: Vec3,
  cameraWorld: Vec3,
): void {
  const relative = cameraRelative(world, cameraWorld);
  object.position.set(relative.x, relative.y, relative.z);
}

function setQuaternion(
  object: THREE.Object3D,
  quaternion: {
    readonly w: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  },
): void {
  object.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
}

/** Roll the station about its local +Z, on top of the base orientation. */
export function applyStationRoll(
  scene: SystemScene,
  stationAngle: number,
): void {
  scene.station.update(stationAngle);
}

/**
 * Place every body and orient the camera for one rendered frame.
 *
 * @param camera the launch view or cockpit world pose; `null` keeps the
 *   first-person pose derived from the interpolated ship pose.
 * @param elapsedSeconds the flight clock: the planet and the buoys' tumble (the
 *   pose the laser hit test reads).
 * @param flasherSeconds the clock of the station and buoy flashers and of the
 *   sun's corona, which keep moving where the flight clock stands still (the
 *   dead view, the launch pre-roll; code review IN-05); the flight clock when
 *   omitted.
 * @returns the camera world pose, so a camera-local effect (dust) can take its
 *   delta without re-deriving the transform.
 */
export function applyFrame(
  scene: SystemScene,
  previous: FlightPose,
  current: FlightPose,
  alpha: number,
  layout: SystemLayout,
  camera: CameraPose | null = null,
  elapsedSeconds = 0,
  flasherSeconds = elapsedSeconds,
): Vec3 {
  const pose = interpolatePose(previous, current, alpha);
  const cameraWorld =
    camera === null
      ? add(pose.position, rotate(pose.orientation, VIEW_OFFSET))
      : camera.position;

  scene.camera.position.set(0, 0, 0);
  setQuaternion(
    scene.camera,
    camera === null ? pose.orientation : camera.quaternion,
  );

  placeRelative(scene.planet.mesh, layout.planet.position, cameraWorld);
  scene.planet.update(elapsedSeconds);
  placeRelative(scene.sun.sun, layout.sun.position, cameraWorld);
  // Load-bearing order (D-08): update reads the position placed just above.
  // The corona runs on the flashers' clock because Oolite moves it on every
  // unpaused tick, dead or not (D-01).
  scene.sun.update(flasherSeconds, scene.camera);
  placeRelative(scene.station.root, layout.station.position, cameraWorld);
  placeRelative(scene.ship, pose.position, cameraWorld);
  setQuaternion(scene.ship, pose.orientation);
  placeRelative(scene.navBuoy, layout.navBuoy.position, cameraWorld);
  placeRelative(scene.witchpoint, layout.witchpoint.position, cameraWorld);
  for (const buoy of scene.buoys) buoy.update(elapsedSeconds, flasherSeconds);
  // The station root is camera-relative once placed, so its squared length is
  // the squared camera-to-station distance (the flashers' fade). The clocks
  // are read here, never advanced.
  scene.station.updateFlashers(
    flasherSeconds,
    scene.station.root.position.lengthSq(),
  );

  // The starfield is camera-locked: it stays at the origin, so its points never
  // leave the frustum however far the ship travels.
  scene.starfield.position.set(0, 0, 0);
  return cameraWorld;
}

/** One buoy as the frame draws it, read from the live world (plan 18-08). */
export interface BuoyViewState {
  /** Where the buoy is: its layout position plus its PD-02 offset. */
  readonly position: Vec3;
  /** Shot to zero energy (D-05): not drawn and not plotted. */
  readonly destroyed: boolean;
  /** False once the subentity is detached (PD-01): its mesh is hidden. */
  readonly subentityAttached: boolean;
}

/** Both buoys, named by their layout keys, never by an entity id. */
export interface BuoyViewStates {
  readonly witchpoint: BuoyViewState;
  readonly navBuoy: BuoyViewState;
}

/**
 * Draw the buoys as they are (plan 18-08, D-05, PD-01, PD-02): each buoy group
 * is placed camera-relative at its live position, hidden once destroyed, and
 * its subentity mesh hidden once detached. `applyFrame` places the groups at
 * the layout positions first; this runs after it in the same frame, so an
 * unmoved buoy lands exactly where `applyFrame` put it. The body of each group
 * is found by its root, so the order of `scene.buoys` does not matter.
 */
export function applyBuoyState(
  scene: SystemScene,
  buoys: BuoyViewStates,
  cameraWorld: Vec3,
): void {
  const groups = [
    [scene.witchpoint, buoys.witchpoint],
    [scene.navBuoy, buoys.navBuoy],
  ] as const;
  for (const [group, state] of groups) {
    placeRelative(group, state.position, cameraWorld);
    group.visible = !state.destroyed;
    const body = scene.buoys.find((candidate) => candidate.root === group);
    body?.setSubentityVisible(state.subentityAttached);
  }
}

/**
 * The largest absolute `Object3D.position` component in the scene. The probe
 * publishes it so a regression that writes a world coordinate into a body is
 * caught numerically rather than by eye (WORLD-02).
 */
export function maxRelativeMagnitude(scene: SystemScene): number {
  let maximum = 0;
  scene.scene.traverse((object) => {
    maximum = Math.max(
      maximum,
      Math.abs(object.position.x),
      Math.abs(object.position.y),
      Math.abs(object.position.z),
    );
  });
  return maximum;
}
