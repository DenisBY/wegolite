// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The abandoned ship's explosion as the player sees it (Phase 31, DEATH-02,
 * D-01, D-04).
 *
 * The real simulation is stepped from the eject to the rescue with the
 * `cobra3-player` row (traffic on, D-02). Every tick's events go through the
 * real router with its real dock-feedback and world-lifecycle subscribers,
 * over the real explosion layer, and one layer frame is drawn per tick on the
 * flight clock. Oolite's doppelganger explodes when the sequence's 10 s end
 * (`PlayerEntity.m:2717`), with the ordinary ship explosion (research top-up
 * T1); the rescue docks on the last tick of the cloud's fade (D-01), and the docking
 * empties the layer.
 *
 * Tick counting (plan 31-03): E is the eject tick; the explosion is on tick
 * E+1200 and the rescue on tick E+1380.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createDockFeedbackFlow,
  createEventRouter,
} from "../../../src/app/session/event-router.js";
import { ExplosionCatalogueSchema } from "../../../src/content/schemas/explosion.js";
import { createExplosionLayer } from "../../../src/render/bodies/explosions.js";
import { createLaserShotLayer } from "../../../src/render/bodies/laser-shots.js";
import type { SystemScene } from "../../../src/render/system-scene.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { createWorld } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { system, layout, config } = laveFixture();

const SETTINGS = ExplosionCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/explosions.json", "utf8")),
);
const SHIP_SETTING = SETTINGS.find(
  (record) => record.key === "oolite-default-ship-explosion",
);
const WRECKAGE_SETTING = SETTINGS.find(
  (record) => record.key === "oolite-wreckage-explosion",
);

/** Far from the station, the planet and the sun. */
const FAR = vec(1e7, 0, 0);
/** The abandoned ship explodes on tick E+1200 (Oolite's 10.0 s). */
const EXPLOSION_TICK = 1200;
/** The rescue docks the pod on tick E+1380 (the 1.5 s tail, D-01). */
const RESCUE_TICK = 1380;

const EJECT: Command = { kind: "ejectEscapePod" };

/** Traffic on: the flight table holds the `cobra3-player` row (D-02). */
const OPTIONS: StepOptions = {
  dock: laveDockGeometry(),
  npcFlight: realNpcFlightTable(),
  combat: { mounts: DEFAULT_LASER_MOUNTS },
  escapePod: "working",
};

interface Ride {
  readonly ctx: SessionState;
  readonly player: FlightState;
  readonly world: World;
  /** One `stepSim` tick; its events are dispatched through the router. */
  readonly step: (commands?: readonly Command[]) => SimEvent[];
  /** One frame of the real explosion layer on the flight clock: meshes shown. */
  readonly shown: () => number;
}

/** A player in flight at `FAR`, at 200 m/s, over the real router and layer. */
function ride(): Ride {
  const ctx = createSessionState({
    system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const player = initFlightState(layout);
  const world = createWorld(0x31070001);
  const combat = createPlayerCombatState();
  ctx.core.state = player;
  ctx.core.npcTraffic = {
    explosion: SHIP_SETTING,
    wreckageExplosion: WRECKAGE_SETTING,
  } as unknown as SessionState["core"]["npcTraffic"];
  const explosions = createExplosionLayer(() => new THREE.Texture(), "/");
  const shots = createLaserShotLayer();
  ctx.core.scene = { explosions, shots } as unknown as SystemScene;
  const noop = (): undefined => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: noop,
    damageFlow: noop,
    hudMessages: noop,
    dockFeedback: createDockFeedbackFlow(ctx, { messages: { enqueue: noop } }),
    hyperspaceFlow: noop,
  });
  const step = (commands: readonly Command[] = []): SimEvent[] => {
    const events = stepSim(
      player,
      world,
      layout,
      config,
      ZERO_INTENT,
      commands,
      DT,
      OPTIONS,
      combat,
    );
    for (const event of events) router.dispatch(event);
    return events;
  };
  step([{ kind: "launch" }]);
  step([{ kind: "skipLaunch" }]);
  player.position = FAR;
  player.orientation = identity();
  player.speed = 0;
  for (let tick = 0; tick < 5; tick += 1) step();
  player.speed = 200;
  return {
    ctx,
    player,
    world,
    step,
    shown: () => {
      explosions.update(
        vec(0, 0, 0),
        new THREE.Quaternion(),
        player.flightTime,
      );
      return explosions.root.children.filter((mesh) => mesh.visible).length;
    },
  };
}

describe("the abandoned ship's explosion through the router into the real layer (DEATH-02, D-01)", () => {
  it("should show nothing before tick E+1200, the cloud from tick E+1200 to E+1379, and nothing after the rescue", () => {
    // Arrange
    expect(SHIP_SETTING).toBeDefined();
    const run = ride();
    const shownAt: number[] = [];
    let destroyed: SimEvent[] = [];
    let abandonedAt: Vec3 | undefined;
    let abandonedId = 0;

    // Act: ticks E to E+1380, one layer frame per tick.
    for (let k = 0; k <= RESCUE_TICK; k += 1) {
      if (k === EXPLOSION_TICK) {
        abandonedAt = run.world.store.get(abandonedId)?.position;
      }
      const events = run.step(k === 0 ? [EJECT] : []);
      if (k === 0) abandonedId = run.player.doppelgangerId;
      if (k === EXPLOSION_TICK) {
        destroyed = events.filter((event) => event.kind === "shipDestroyed");
      }
      shownAt.push(run.shown());
    }

    // Assert
    expect(run.player.mode).toBe("docked");
    expect(shownAt.slice(0, EXPLOSION_TICK).every((count) => count === 0)).toBe(
      true,
    );
    // The abandoned ship's own shipDestroyed, where it stood, on tick E+1200.
    expect(abandonedAt).toBeDefined();
    expect(destroyed).toHaveLength(1);
    expect(destroyed[0]).toMatchObject({
      kind: "shipDestroyed",
      id: abandonedId,
      specKey: "cobra3-player",
      position: abandonedAt,
    });
    expect(shownAt[EXPLOSION_TICK]).toBeGreaterThanOrEqual(1);
    // The cloud is still drawn on the frame of tick E+1379, the end of the tail.
    expect(shownAt[RESCUE_TICK - 1]).toBeGreaterThanOrEqual(1);
    // The rescue's docked event empties the layer.
    expect(shownAt[RESCUE_TICK]).toBe(0);
  });
});
