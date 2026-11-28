// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * One station kind's test scene (Phase 22.2): its layout, hull table and dock
 * geometry, and the app's step options over them. Shared by the station
 * collider tests (`tests/sim/combat/collision-station.test.ts`) and the player's
 * contact-path tests (`tests/sim/dock-octree-path.test.ts`).
 */

import type { StationKind } from "../../src/content/stations.js";
import type { HullTable } from "../../src/sim/combat/hit.js";
import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import type { DockGeometry } from "../../src/sim/dock/geometry.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import { stepFlight } from "../../src/sim/flight/step.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { identity } from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import { DT } from "../../src/sim/time.js";
import { deriveSystemLayout } from "../../src/sim/world/layout.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { debrisFixtureWithBoxes } from "./debris-fixture.js";
import { laveDockGeometry } from "./dock-pose.js";
import { stationHullTable } from "./hull-table.js";
import { laveFixture } from "./lave.js";
import { realNpcFlightTable } from "./npc-flight.js";
import { dockGeometryOf, stationSpecOf } from "./stations.js";

const fixture = laveFixture();

/** The Lave flight configuration every station scene flies with. */
export const SCENE_CONFIG = fixture.config;

const NPC_FLIGHT = realNpcFlightTable();
const DEBRIS = debrisFixtureWithBoxes();

/** One station kind's scene: its layout, hull table and dock geometry. */
export interface Scene {
  readonly kind: StationKind;
  readonly layout: SystemLayout;
  readonly hulls: HullTable;
  readonly dock: DockGeometry;
}

export function sceneOf(kind: StationKind): Scene {
  return {
    kind,
    layout:
      kind === "coriolis"
        ? fixture.layout
        : deriveSystemLayout(
            { ...fixture.system, station: kind },
            stationSpecOf(kind),
          ),
    hulls: stationHullTable(kind),
    dock: kind === "coriolis" ? laveDockGeometry() : dockGeometryOf(kind),
  };
}

export const SCENES: Record<StationKind, Scene> = {
  coriolis: sceneOf("coriolis"),
  dodecahedron: sceneOf("dodecahedron"),
  icosahedron: sceneOf("icosahedron"),
};

/**
 * The app's options: hulls with the station (or `hulls`), the flight table,
 * debris, collisions on and, with `withDock`, the dock geometry.
 */
export function sceneOptions(
  scene: Scene,
  withDock = true,
  hulls: HullTable = scene.hulls,
): StepOptions {
  return {
    npcFlight: NPC_FLIGHT,
    ...(withDock ? { dock: scene.dock } : {}),
    combat: {
      mounts: DEFAULT_LASER_MOUNTS,
      hulls,
      debris: DEBRIS,
      collisions: true,
    },
  };
}

/** A player launched, skipped to flight, at `position` at rest, facing -Z. */
export function playerInFlight(
  scene: Scene,
  position: Vec3,
  orientation: Quat = identity(),
): FlightState {
  const state = initFlightState(scene.layout);
  stepFlight(
    state,
    scene.layout,
    SCENE_CONFIG,
    ZERO_INTENT,
    [{ kind: "launch" }],
    DT,
  );
  stepFlight(
    state,
    scene.layout,
    SCENE_CONFIG,
    ZERO_INTENT,
    [{ kind: "skipLaunch" }],
    DT,
  );
  state.position = position;
  state.orientation = orientation;
  state.speed = 0;
  return state;
}
