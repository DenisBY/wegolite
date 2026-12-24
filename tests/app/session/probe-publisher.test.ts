// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The probe publisher against a fake session context (Phase 8, D-12 step 2,
 * G-8).
 *
 * Node only, no DOM, no WebGL: a real `SessionState` from `createSessionState`,
 * a plain probe object, a renderer double that exposes the counters the
 * publisher reads, and the real redraw gate and message queue. The publisher
 * must read every live field through `ctx` at each call and must keep the
 * `?test=1` hook pointed at the live flight state.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

import { buildHudModel } from "../../../src/app/hud-model.js";
import { createRedrawGate } from "../../../src/app/redraw-gate.js";
import type { RedrawGate } from "../../../src/app/redraw-gate.js";
import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import { createEventRouter } from "../../../src/app/session/event-router.js";
import { createProbePublisher } from "../../../src/app/session/probe-publisher.js";
import {
  drawFrame,
  prepareFrameCounters,
} from "../../../src/render/frame-counters.js";
import type { ProbePublisher } from "../../../src/app/session/probe-publisher.js";
import type {
  WegoliteMissileLaunch,
  WegoliteProbe,
  WegoliteSaveProbe,
} from "../../../src/app/probe.js";
import { trafficContent } from "../../../src/app/session/traffic.js";
import { parseEquipment } from "../../../src/content/equipment.js";
import type { NpcShip } from "../../../src/content/types.js";
import {
  ANARCHY_RING_AHEAD_M,
  ANARCHY_RING_RADIUS_M,
  TEST_ATTACKER_DISTANCE,
  TEST_FLYER_DISTANCE,
} from "../../../src/sim/ai/test-spawn.js";
import {
  MAIN_STATION_ID,
  MAX_ENTITIES,
  NO_ENTITY,
  STATION_NAV_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import { spawnDoppelganger } from "../../../src/sim/world/doppelganger.js";
import { killShip } from "../../../src/sim/world/kill.js";
import type { ExplosionLayer } from "../../../src/render/bodies/explosions.js";
import type { Hud } from "../../../src/render/hud/hud.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import type { MessageQueue } from "../../../src/render/hud/messages.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import type { WorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import {
  add,
  identity,
  length,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { debrisFixture, FIXTURE_POD } from "../../helpers/debris-fixture.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { missileWarheads } from "../../helpers/missile-scenario.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { spawnShip } from "../../sim/npc/world-support.js";

const { system, layout, config } = laveFixture();

interface Harness {
  readonly ctx: SessionState;
  readonly probe: WegoliteProbe;
  readonly saveProbe: WegoliteSaveProbe;
  readonly gate: RedrawGate;
  readonly messages: MessageQueue;
  readonly publisher: ProbePublisher;
  readonly renderer: THREE.WebGLRenderer;
}

function harness(
  commit: (ctx: SessionState, next: PlayerProfile) => boolean = () => false,
): Harness {
  const ctx = createSessionState({
    system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  // The publisher assigns probe fields and reads only `test`; a plain object
  // stands in for the page's probe.
  const probe = {} as WegoliteProbe;
  const saveProbe = {
    status: "absent",
    attempts: 0,
    writes: 0,
    committed: 0,
    revision: 0,
    lastClock: null,
    continueVisible: false,
    skipReason: "",
    unavailable: false,
  } satisfies WegoliteSaveProbe;
  // Three's counters as `drawFrame` drives them: `render` advances the frame
  // number and adds one frame's draws (3 calls, 12 triangles); `reset` zeroes
  // the draws but not the frame number (`WebGLInfo.js:52-59`).
  const info = {
    autoReset: true,
    render: { calls: 0, triangles: 0, frame: 0 },
    memory: { geometries: 4, textures: 5 },
    programs: [{}, {}],
    reset() {
      info.render.calls = 0;
      info.render.triangles = 0;
    },
  };
  const renderer = {
    info,
    render() {
      info.render.frame += 1;
      info.render.calls += 3;
      info.render.triangles += 12;
    },
  } as unknown as THREE.WebGLRenderer;
  prepareFrameCounters(renderer);
  const gate = createRedrawGate();
  const messages = createMessageQueue();
  const publisher = createProbePublisher(ctx, {
    probe,
    renderer,
    scenes: { quality: () => "standard" },
    saveProbe,
    redrawGate: gate,
    messages,
    commitProfile: (next) => commit(ctx, next),
    swapSystem: () => Promise.resolve(),
    disposeSystem: () => undefined,
    showCalibrationCard: () => undefined,
    advanceTicks: () => 0,
    launchSequence: preRoll,
  });
  return { ctx, probe, saveProbe, gate, messages, publisher, renderer };
}

/** The launch pre-roll the publisher reads (quick 261118-os8); reset per test. */
const preRoll = { preRolling: false, preRollElapsed: 0 };

describe("launch pre-roll fields (quick 261118-os8)", () => {
  it("publishes preRolling and preRollElapsed, false and 0 when idle, with the sim mode unchanged", () => {
    preRoll.preRolling = false;
    preRoll.preRollElapsed = 0;
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);
    publisher.updateProbe();
    expect(probe.launch.preRolling).toBe(false);
    expect(probe.launch.preRollElapsed).toBe(0);
    preRoll.preRolling = true;
    preRoll.preRollElapsed = 0.75;
    publisher.updateProbe();
    expect(probe.launch.preRolling).toBe(true);
    expect(probe.launch.preRollElapsed).toBe(0.75);
    expect(probe.mode).toBe("docked");
    preRoll.preRolling = false;
    preRoll.preRollElapsed = 0;
  });
});

describe("probe.sim.aiFaults (quick 261212-dnv)", () => {
  it("publishes 0 when no AI fault was reported", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);

    publisher.updateProbe();

    expect(probe.sim?.aiFaults).toBe(0);
  });

  it("counts the AI-fault warnings the session printed, not the repeats", () => {
    // Arrange
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const { ctx, probe, publisher } = harness();
      ctx.core.layout = layout;
      ctx.core.state = initFlightState(layout);
      const lifecycle = createWorldLifecycle({ traffic: false });
      lifecycle.begin(12_345);
      ctx.core.worldLifecycle = lifecycle;
      const world = lifecycle.world;
      if (world === undefined) throw new Error("no world");
      const spawned = spawnEntity(
        world,
        {
          kind: "ship",
          specKey: "viper",
          role: "police",
          scanClass: "CLASS_POLICE",
          position: vec(0, 0, 20_000),
          orientation: identity(),
          radius: 50,
        },
        0,
      );
      if (!spawned.ok) throw new Error(`spawn refused: ${spawned.reason}`);
      const none = (): void => undefined;
      const router = createEventRouter(ctx, {
        stationFlow: none,
        damageFlow: none,
        hudMessages: none,
        dockFeedback: none,
        hyperspaceFlow: none,
      });

      // Act: one ship faults twice, the main station once.
      const id = spawned.entity.id;
      router.dispatch({ kind: "aiFaulted", id, site: "think" });
      router.dispatch({ kind: "aiFaulted", id, site: "idleFallback" });
      router.dispatch({
        kind: "aiFaulted",
        id: MAIN_STATION_ID,
        site: "event",
      });
      publisher.updateProbe();

      // Assert
      expect(probe.sim?.aiFaults).toBe(2);
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("probe.sim.doppelganger (Phase 31, DEATH-02)", () => {
  /** A session with a world; `riding` names a live abandoned ship in it. */
  function session() {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = { ...initFlightState(layout), mode: "inFlight" };
    const lifecycle = createWorldLifecycle({ traffic: false });
    lifecycle.begin(12_345);
    ctx.core.worldLifecycle = lifecycle;
    const world = lifecycle.world;
    if (world === undefined) throw new Error("no world");
    return { ctx, probe, publisher, world };
  }

  it("should publish false with no world", () => {
    // Arrange
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);

    // Act
    publisher.updateProbe();

    // Assert
    expect(probe.sim?.doppelganger).toBe(false);
  });

  it("should publish false in flight, where no abandoned ship is named", () => {
    // Arrange
    const { probe, publisher } = session();

    // Act
    publisher.updateProbe();

    // Assert
    expect(probe.sim?.doppelganger).toBe(false);
  });

  it("should publish true while the named abandoned ship lives, and false once it is destroyed", () => {
    // Arrange
    const { ctx, probe, publisher, world } = session();
    const state = ctx.core.state;
    if (state === undefined) throw new Error("no state");
    const id = spawnDoppelganger(
      world,
      { position: vec(0, 0, 20_000), orientation: identity() },
      vec(0, 0, -200),
      createPlayerCombatState().cabinTemp,
      state.tick,
    );
    expect(id).not.toBe(NO_ENTITY);
    state.mode = "escapePod";
    state.doppelgangerId = id;

    // Act
    publisher.updateProbe();
    const alive = probe.sim?.doppelganger;
    killShip(world, id, NO_ENTITY, []);
    publisher.updateProbe();

    // Assert
    expect(alive).toBe(true);
    expect(probe.sim?.doppelganger).toBe(false);
  });
});

/**
 * A scene as far as the world probe reads it: names, the station body's
 * attached model and a root whose traverse visits one object at the origin.
 */
function sceneWithStationModel(
  modelKind: "coriolis" | "dodecahedron" | "icosahedron" | undefined,
  glareAlpha = 0,
  npcLights = 0,
  starGlareAlpha = 0,
): SessionState["core"]["scene"] {
  const named = (name: string): { name: string; visible: boolean } => ({
    name,
    visible: true,
  });
  return {
    scene: {
      traverse: (
        visit: (object: { position: Record<string, number> }) => void,
      ) => {
        visit({ position: { x: 0, y: 0, z: 0 } });
      },
    },
    planet: { mesh: named("planet") },
    // The two overlays' current alphas (plans 22.3-16 and 28-08), read back by
    // the probe.
    sun: { sun: named("sun"), glareAlpha, starGlareAlpha },
    starfield: named("starfield"),
    // The police lights the last frame drew (plan 25-17).
    npcFlashers: { count: npcLights },
    // A body with a model carries its 14 flashers; a meshless one none.
    station: {
      root: named("station"),
      modelKind,
      flasherCount: modelKind === undefined ? 0 : 14,
    },
    ship: named("ship"),
    navBuoy: named("navBuoy"),
    witchpoint: named("witchpoint"),
    dust: { active: false, count: 0 },
  } as unknown as SessionState["core"]["scene"];
}

describe("probe.world station facts (plan 22.1-12)", () => {
  it("publishes the live system's kind and the render's attached model, null while meshless", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);

    ctx.core.scene = sceneWithStationModel(undefined);
    publisher.updateProbe();
    expect(probe.world?.stationKind).toBe("coriolis");
    expect(probe.world?.stationModel).toBeNull();
    expect(probe.world?.stationFlashers).toBe(0);

    ctx.core.scene = sceneWithStationModel("coriolis");
    publisher.updateProbe();
    expect(probe.world?.stationModel).toBe("coriolis");
    expect(probe.world?.stationFlashers).toBe(14);
  });

  it("publishes the scene sun body's glare alpha as world.sunGlare (plan 22.3-16)", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);

    ctx.core.scene = sceneWithStationModel("coriolis", 2.55e-4);
    publisher.updateProbe();
    expect(probe.world?.sunGlare).toBe(2.55e-4);

    ctx.core.scene = sceneWithStationModel("coriolis", 0);
    publisher.updateProbe();
    expect(probe.world?.sunGlare).toBe(0);
  });

  it("publishes the scene sun body's star-glare alpha as world.starGlare, apart from world.sunGlare (plan 28-08)", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);

    ctx.core.scene = sceneWithStationModel("coriolis", 2.55e-4, 0, 3.05e-3);
    publisher.updateProbe();
    expect(probe.world?.starGlare).toBe(3.05e-3);
    expect(probe.world?.sunGlare).toBe(2.55e-4);

    ctx.core.scene = sceneWithStationModel("coriolis", 2.55e-4, 0, 0);
    publisher.updateProbe();
    expect(probe.world?.starGlare).toBe(0);
  });

  it("publishes the number of police lights the last frame drew as world.npcFlashers, 0 with none lit (plan 25-17)", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);

    ctx.core.scene = sceneWithStationModel("coriolis", 0, 0);
    publisher.updateProbe();
    expect(probe.world?.npcFlashers).toBe(0);

    ctx.core.scene = sceneWithStationModel("coriolis", 0, 16);
    publisher.updateProbe();
    expect(probe.world?.npcFlashers).toBe(16);
  });

  it("reads the model from the scene, not the layout: another kind's model is reported as that kind", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);
    ctx.core.scene = sceneWithStationModel("icosahedron");

    publisher.updateProbe();

    expect(probe.world?.stationKind).toBe("coriolis");
    expect(probe.world?.stationModel).toBe("icosahedron");
  });

  it("publishes the station's base orientation at angle 0 and a rolled one at a later angle", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    const state = initFlightState(layout);
    ctx.core.state = state;
    ctx.core.scene = sceneWithStationModel("coriolis");

    publisher.updateProbe();
    const base = probe.world?.stationOrientation;
    const expectedBase = [
      layout.stationBaseQuat.w,
      layout.stationBaseQuat.x,
      layout.stationBaseQuat.y,
      layout.stationBaseQuat.z,
    ];
    expect(base).toHaveLength(4);
    // Component-wise: the product with the identity roll may print -0 for 0.
    expectedBase.forEach((part, index) => {
      expect(base?.[index]).toBeCloseTo(part, 12);
    });

    state.stationAngle = Math.PI / 2;
    publisher.updateProbe();
    const rolled = probe.world?.stationOrientation;
    expect(rolled).toHaveLength(4);
    expect(rolled).not.toEqual(base);
    // A unit quaternion, however the roll composes.
    const norm = (rolled ?? []).reduce((sum, part) => sum + part * part, 0);
    expect(norm).toBeCloseTo(1, 9);
  });
});

describe("updateProbe", () => {
  it("publishes paused, the system id, the chart camera and the message depth", () => {
    const { ctx, probe, messages, publisher, renderer } = harness();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    for (let frame = 0; frame < 7; frame += 1) {
      drawFrame(renderer, scene, camera);
    }
    ctx.runtime.paused = true;
    ctx.chart.chartOpen = true;
    const spanX = 56;
    ctx.chart.chartCamera = { centre: { x: 12, y: 34 }, spanX };
    messages.enqueue("first", 4);
    messages.enqueue("second", 4);

    publisher.updateProbe();

    expect(probe.paused).toBe(true);
    expect(probe.systemId).toBe(system.id);
    expect(probe.quality).toBe("standard");
    expect(probe.chart?.open).toBe(true);
    expect(probe.chart?.camera.centre).toEqual({ x: 12, y: 34 });
    expect(probe.chart?.camera.spanX).toBe(spanX);
    expect(probe.chart?.camera.spanY).toBe(2 * spanX);
    expect(probe.messages).toBe(2);
    expect(probe.calls).toBe(3);
    expect(probe.triangles).toBe(12);
    expect(probe.renders).toBe(7);
    expect(probe.memory).toEqual({ geometries: 4, textures: 5, programs: 2 });
  });

  it("reads the live context at every call, never a copy from construction", () => {
    const { ctx, probe, messages, publisher } = harness();
    publisher.updateProbe();
    expect(probe.paused).toBe(false);
    expect(probe.messages).toBe(0);
    expect(probe.chart?.targetId).toBeUndefined();

    ctx.runtime.paused = true;
    ctx.core.system = { ...system, id: "g0-s9" };
    ctx.core.hyperspaceTargetId = "g0-s3";
    ctx.core.state = initFlightState(layout);
    messages.enqueue("late", 4);
    publisher.updateProbe();

    expect(probe.paused).toBe(true);
    expect(probe.systemId).toBe("g0-s9");
    expect(probe.chart?.targetId).toBe("g0-s3");
    expect(probe.hyperspace?.targetId).toBe("g0-s3");
    expect(probe.mode).toBe("docked");
    expect(probe.messages).toBe(1);
  });

  it("withdrawProbe removes the hook, save and Save/Load screen probes", () => {
    const { probe, publisher, saveProbe } = harness();
    probe.save = saveProbe;
    publisher.updateProbe();
    publisher.bindTestHook(initFlightState(layout));
    expect(probe.test).toBeDefined();
    expect(probe.saveScreen).toBeDefined();

    publisher.withdrawProbe();

    expect(probe.test).toBeUndefined();
    expect(probe.save).toBeUndefined();
    expect(probe.saveScreen).toBeUndefined();
  });
});

describe("bindTestHook", () => {
  it("a hook rebound to a replaced FlightState mutates only the new object and taints", () => {
    const { ctx, probe, gate, publisher } = harness();
    const stateA = initFlightState(layout);
    const stateB = initFlightState(layout);
    const speedBefore = stateA.speed;
    expect(stateB.speed).toBe(speedBefore);

    publisher.bindTestHook(stateA);
    publisher.bindTestHook(stateB);
    expect(ctx.runtime.testTainted).toBe(false);

    // Let the gate settle, then prove the mutate callback asks for a redraw.
    const keys = [stateB];
    while (gate.next(true, keys)) gate.drawn(keys);
    expect(gate.next(true, keys)).toBe(false);

    probe.test?.setSpeed(42);

    expect(stateB.speed).toBe(42);
    expect(stateA.speed).toBe(speedBefore);
    expect(ctx.runtime.testTainted).toBe(true);
    expect(probe.test?.tainted).toBe(true);
    expect(gate.next(true, keys)).toBe(true);
  });

  it("updateProbe mirrors the session taint onto the hook", () => {
    const { ctx, probe, publisher } = harness();
    publisher.bindTestHook(initFlightState(layout));
    expect(probe.test?.tainted).toBe(false);

    ctx.runtime.testTainted = true;
    publisher.updateProbe();

    expect(probe.test?.tainted).toBe(true);
  });

  it("a rejected mutation changes nothing and does not taint", () => {
    const { ctx, probe, publisher } = harness();
    const state = initFlightState(layout);
    const speedBefore = state.speed;
    publisher.bindTestHook(state);

    probe.test?.setSpeed(Number.NaN);

    expect(state.speed).toBe(speedBefore);
    expect(ctx.runtime.testTainted).toBe(false);
    expect(probe.test?.tainted).toBe(false);
  });

  it("renderFrames reads the live drawn frames and three's frame number, without a probe update (WR-03)", () => {
    // The harness renderer is a one-render-per-frame double (no output pass),
    // so each drawn frame advances three's frame number by exactly 1.
    const { ctx, probe, publisher, renderer } = harness();
    publisher.bindTestHook(initFlightState(layout));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    drawFrame(renderer, scene, camera);
    drawFrame(renderer, scene, camera);

    expect(probe.test?.renderFrames()).toEqual({ drawn: 2, threeFrames: 2 });

    drawFrame(renderer, scene, camera);

    expect(probe.test?.renderFrames()).toEqual({ drawn: 3, threeFrames: 3 });
    expect(ctx.runtime.testTainted).toBe(false);
  });
});

describe("the ?test=1 grantEquipment seam (Phase 19, D-03, Pitfall 13)", () => {
  const equipmentCatalogue = parseEquipment(
    JSON.parse(
      readFileSync(
        new URL(
          "../../../src/content/generated/equipment.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ) as unknown,
  );

  /** A harness whose commit stores the profile, with the real catalogue loaded. */
  function grantHarness(profile: PlayerProfile = newProfile()) {
    const committed: PlayerProfile[] = [];
    const h = harness((ctx, next) => {
      ctx.core.profile = next;
      committed.push(next);
      return true;
    });
    h.ctx.core.equipmentCatalogue = equipmentCatalogue;
    h.ctx.core.profile = profile;
    h.publisher.bindTestHook(initFlightState(layout));
    const grant = (key: string): boolean =>
      h.probe.test?.grantEquipment(key) ?? false;
    return { ...h, committed, grant };
  }

  it("grants an undamaged F3 key and taints the session", () => {
    const { ctx, committed, grant } = grantHarness();
    expect(grant("EQ_DOCK_COMP")).toBe(true);
    expect(ctx.core.profile.equipment).toEqual(["EQ_DOCK_COMP"]);
    expect(committed).toHaveLength(1);
    expect(ctx.runtime.testTainted).toBe(true);
  });

  it("refuses a key that is currently damaged and commits nothing", () => {
    const { ctx, committed, grant } = grantHarness({
      ...newProfile(),
      damagedEquipment: ["EQ_DOCK_COMP"],
    });
    expect(grant("EQ_DOCK_COMP")).toBe(false);
    expect(committed).toEqual([]);
    expect(ctx.core.profile.equipment).toEqual([]);
    expect(ctx.runtime.testTainted).toBe(false);
  });

  it("refuses a catalogue key outside the F3 set: a laser, ECM and fuel", () => {
    for (const key of ["EQ_WEAPON_PULSE_LASER", "EQ_ECM", "EQ_FUEL"]) {
      expect(
        equipmentCatalogue.some((item) => item.key === key),
        `${key} is a catalogue key`,
      ).toBe(true);
      const { ctx, committed, grant } = grantHarness();
      expect(grant(key)).toBe(false);
      expect(committed).toEqual([]);
      expect(ctx.core.profile.equipment).toEqual([]);
    }
  });

  it("refuses a key the catalogue does not know and a second grant of the same key", () => {
    const { committed, grant } = grantHarness();
    expect(grant("EQ_NOT_IN_CATALOGUE")).toBe(false);
    expect(grant("EQ_DOCK_COMP")).toBe(true);
    expect(grant("EQ_DOCK_COMP")).toBe(false);
    expect(committed).toHaveLength(1);
  });

  it("counts installed and damaged keys together against the 64-key bound", () => {
    const filler = (prefix: string, count: number): string[] =>
      Array.from({ length: count }, (_, index) => `${prefix}${String(index)}`);
    const full = grantHarness({
      ...newProfile(),
      equipment: filler("EQ_FILL_A", 60),
      damagedEquipment: filler("EQ_FILL_B", 4),
    });
    expect(full.grant("EQ_ADVANCED_COMPASS")).toBe(false);
    expect(full.committed).toEqual([]);

    const room = grantHarness({
      ...newProfile(),
      equipment: filler("EQ_FILL_A", 60),
      damagedEquipment: filler("EQ_FILL_B", 3),
    });
    expect(room.grant("EQ_ADVANCED_COMPASS")).toBe(true);
    expect(room.ctx.core.profile.equipment).toHaveLength(61);
  });
});

describe("syncSaveProbe", () => {
  it("publishes the committed revision, never the requested one", () => {
    const { ctx, saveProbe, publisher } = harness();
    ctx.save.saveRevision = 9;
    ctx.save.saveCommittedRevision = 4;
    ctx.save.saveAttempts = 5;
    ctx.save.saveWrites = 3;
    ctx.save.saveCommitted = 2;
    ctx.save.saveScreenNotice = "Saved";

    publisher.syncSaveProbe();

    expect(saveProbe.revision).toBe(4);
    expect(saveProbe.attempts).toBe(5);
    expect(saveProbe.writes).toBe(3);
    expect(saveProbe.committed).toBe(2);
    expect(saveProbe.notice).toBe("Saved");
  });
});

describe("syncEconomyProbe", () => {
  it("publishes nothing until a market and its seed exist", () => {
    const { probe, publisher } = harness();
    publisher.syncEconomyProbe();
    expect(probe.economy).toBeUndefined();
    expect(probe.station).toBeUndefined();
  });

  it("publishes the damaged equipment as a fresh copy of the profile's list (Phase 19, T-19-14)", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.marketSeed = marketSeedForSystem(system.id);
    ctx.core.market = generateMarket(
      system,
      commoditiesFixture(),
      ctx.core.marketSeed,
    );
    ctx.core.profile = {
      ...ctx.core.profile,
      damagedEquipment: ["EQ_DOCK_COMP", "EQ_GAL_DRIVE"],
    };
    publisher.syncEconomyProbe();
    const published = probe.economy?.damagedEquipment;
    expect(published).toEqual(["EQ_DOCK_COMP", "EQ_GAL_DRIVE"]);
    expect(published).not.toBe(ctx.core.profile.damagedEquipment);

    // Mutating the probe's array leaves the profile's list untouched.
    published?.push("EQ_FORGED");
    published?.shift();
    expect(ctx.core.profile.damagedEquipment).toEqual([
      "EQ_DOCK_COMP",
      "EQ_GAL_DRIVE",
    ]);

    // An undamaged profile publishes an empty list, again a fresh array.
    ctx.core.profile = { ...ctx.core.profile, damagedEquipment: [] };
    publisher.syncEconomyProbe();
    expect(probe.economy?.damagedEquipment).toEqual([]);
    expect(probe.economy?.damagedEquipment).not.toBe(
      ctx.core.profile.damagedEquipment,
    );
  });
});

/**
 * The economy probe in flight (Phase 24, D-01; review round 1 finding 3,
 * round 4 R4-3, round 5 R5-12): the manifest keeps only the safe and the rest
 * rides in the combat state's stored hold, which changes without a profile
 * commit, so `updateProbe` re-publishes the economy whenever the hold differs.
 */
describe("the economy probe and the stored hold (D-01)", () => {
  /** A session in flight at Lave with a market, 400 kg of gold and three held pods. */
  function inFlight(): Harness {
    const built = harness();
    const { ctx } = built;
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);
    ctx.core.state.mode = "inFlight";
    ctx.core.commodities = commoditiesFixture();
    ctx.core.commodityUnits = new Map(
      commoditiesFixture().map((record) => [record.key, record.unit]),
    );
    ctx.core.marketSeed = marketSeedForSystem(system.id);
    ctx.core.market = generateMarket(
      system,
      commoditiesFixture(),
      ctx.core.marketSeed,
    );
    ctx.core.profile = { ...newProfile(), cargo: { gold: 400 } };
    const combat = createPlayerCombatState();
    combat.hold = [
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 1000 },
      { commodity: "furs", amount: 1 },
    ];
    ctx.core.combat = combat;
    return built;
  }

  it("publishes the merged manifest, the pods the hold occupies and an ordered copy of the hold", () => {
    const { ctx, probe, publisher } = inFlight();

    publisher.syncEconomyProbe();

    expect(probe.economy?.cargo).toEqual({ gold: 1400, food: 1, furs: 1 });
    expect(probe.economy?.holdPods).toBe(3);
    expect(probe.economy?.pods).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 1000 },
      { commodity: "furs", amount: 1 },
    ]);
    // A copy, never an alias (T-24-29): the page cannot reach the sim's hold.
    probe.economy?.pods.pop();
    const first = probe.economy?.pods[0];
    if (first !== undefined) first.amount = 99;
    expect(ctx.core.combat?.hold).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 1000 },
      { commodity: "furs", amount: 1 },
    ]);
  });

  it("publishes an empty pod list and the manifest as it is while docked", () => {
    const { ctx, probe, publisher } = inFlight();
    if (ctx.core.state !== undefined) ctx.core.state.mode = "docked";
    if (ctx.core.combat !== undefined) ctx.core.combat.hold = [];

    publisher.syncEconomyProbe();

    expect(probe.economy?.cargo).toEqual({ gold: 400 });
    expect(probe.economy?.holdPods).toBe(0);
    expect(probe.economy?.pods).toEqual([]);
  });

  it("re-publishes on the next frame after a pod leaves the hold: one pod shorter, one pod lower", () => {
    const { ctx, probe, publisher } = inFlight();
    publisher.syncEconomyProbe();

    ctx.core.combat?.hold.splice(1, 1);
    publisher.updateProbe();

    expect(probe.economy?.pods).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "furs", amount: 1 },
    ]);
    expect(probe.economy?.holdPods).toBe(2);
    expect(probe.economy?.cargo).toEqual({ gold: 400, food: 1, furs: 1 });
  });

  it("re-publishes the new order after two pods swap places", () => {
    const { ctx, probe, publisher } = inFlight();
    publisher.syncEconomyProbe();

    const combat = ctx.core.combat;
    if (combat === undefined) throw new Error("no combat state");
    combat.hold = [
      { commodity: "gold", amount: 1000 },
      { commodity: "food", amount: 1 },
      { commodity: "furs", amount: 1 },
    ];
    publisher.updateProbe();

    expect(probe.economy?.pods).toEqual([
      { commodity: "gold", amount: 1000 },
      { commodity: "food", amount: 1 },
      { commodity: "furs", amount: 1 },
    ]);
  });

  it("leaves the published economy object as it is while the hold is unchanged", () => {
    const { probe, publisher } = inFlight();
    publisher.syncEconomyProbe();
    const published = probe.economy;

    publisher.updateProbe();
    publisher.updateProbe();

    expect(probe.economy).toBe(published);
  });

  it("publishes no economy from the frame while none has been published yet", () => {
    const { probe, publisher } = inFlight();

    publisher.updateProbe();

    expect(probe.economy).toBeUndefined();
  });
});

describe("worldHash and the combat state (plan 13-11)", () => {
  it("hashes the live combat state when it is not pristine, and as the flight hash while it is", () => {
    const { ctx, probe, publisher } = harness();
    const state = initFlightState(layout);
    ctx.core.state = state;
    publisher.bindTestHook(state);
    const hook = probe.test;
    if (hook === undefined) throw new Error("no hook");

    // No combat state yet, then a pristine one: both are the flight hash.
    expect(hook.worldHash()).toBe(hashWorld(state, undefined));
    ctx.core.combat = createPlayerCombatState();
    expect(hook.worldHash()).toBe(hashWorld(state, undefined));
    expect(hook.worldHash()).toBe(hashWorld(state, undefined, undefined));

    // A shot shield changes the hash, read live (nothing captured).
    ctx.core.combat.fwdShield = 100;
    const damaged = hook.worldHash();
    expect(damaged).toBe(hashWorld(state, undefined, ctx.core.combat));
    expect(damaged).not.toBe(hashWorld(state, undefined));
    expect(ctx.runtime.testTainted).toBe(false);

    // A Load installs a fresh state: the hook follows the live one.
    ctx.core.combat = createPlayerCombatState();
    expect(hook.worldHash()).toBe(hashWorld(state, undefined));
  });
});

/** A launched, parked player in flight (the hook works only in flight). */
function flyingState(): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  state.position = vec(1e7, 0, 0);
  state.orientation = identity();
  state.speed = 0;
  return state;
}

/** The live lifecycle as far as the publisher reads it: its world. */
function lifecycleOf(world: World): WorldLifecycle {
  return { world, epoch: 1 } as unknown as WorldLifecycle;
}

const VIPER_RECORD = {
  key: "viper",
  roles: ["police"],
  scanClass: "CLASS_POLICE",
  radius: 30,
  maxEnergy: 100,
  energyRechargeRate: 2,
};

/** The traffic content as far as the hook reads it: the populator records. */
function trafficOf(
  records: readonly (typeof VIPER_RECORD)[],
): SessionState["core"]["npcTraffic"] {
  return {
    catalogue: [],
    records,
    populationRecords: [],
    masses: [],
    flight: [],
    weapons: new Map(),
    laserColors: new Map(),
  };
}

describe("probe.combat (plan 13-14)", () => {
  it("publishes the view, the banks and the current facing's laser temperature as values", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.state = initFlightState(layout);
    const combat = createPlayerCombatState();
    combat.view = "aft";
    combat.fwdShield = 100;
    combat.aftShield = 90;
    combat.energy = 200;
    combat.cabinTemp = 70;
    combat.laserTemp.fore = 3;
    combat.laserTemp.aft = 9;
    ctx.core.combat = combat;

    publisher.updateProbe();

    expect(probe.combat).toEqual({
      view: "aft",
      fwdShield: 100,
      aftShield: 90,
      energy: 200,
      laserTemp: 9,
      cabinTemp: 70,
      identLocked: false,
    });
  });

  it("reads the live combat state at every call and is absent without one", () => {
    const { ctx, probe, publisher } = harness();
    publisher.updateProbe();
    expect(probe.combat).toBeUndefined();

    ctx.core.combat = createPlayerCombatState();
    publisher.updateProbe();
    expect(probe.combat?.fwdShield).toBe(128);

    ctx.core.combat.fwdShield = 64;
    publisher.updateProbe();
    expect(probe.combat?.fwdShield).toBe(64);

    ctx.core.combat = undefined;
    publisher.updateProbe();
    expect(probe.combat).toBeUndefined();
  });

  it("flags a live lock without ever publishing the locked entity's id", () => {
    const { ctx, probe, publisher } = harness();
    // The snapshot reads the layout (plan 18-06: a static lock's live pose).
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);
    const world = createWorld(7);
    const spawned = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "viper",
        scanClass: "CLASS_POLICE",
        position: vec(0, 0, -1_000),
        orientation: identity(),
        radius: 30,
      },
      0,
    );
    if (!spawned.ok) throw new Error("spawn refused");
    ctx.core.worldLifecycle = lifecycleOf(world);
    const combat = createPlayerCombatState();
    combat.identTarget = spawned.entity.id;
    ctx.core.combat = combat;

    publisher.updateProbe();

    expect(probe.combat?.identLocked).toBe(true);
    expect(Object.keys(probe.combat ?? {}).sort()).toEqual([
      "aftShield",
      "cabinTemp",
      "energy",
      "fwdShield",
      "identLocked",
      "laserTemp",
      "view",
    ]);
    expect(JSON.stringify(probe.combat)).not.toContain(
      String(spawned.entity.id),
    );

    // A lock on a ship that is gone is no lock.
    spawned.entity.dead = true;
    publisher.updateProbe();
    expect(probe.combat?.identLocked).toBe(false);
  });

  it("flags a static lock (plan 18-06) and publishes no lock without a layout or once the buoy is destroyed", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);
    const world = createWorld(7);
    ctx.core.worldLifecycle = lifecycleOf(world);
    const combat = createPlayerCombatState();
    combat.identTarget = STATION_NAV_BUOY_ID;
    ctx.core.combat = combat;

    publisher.updateProbe();
    expect(probe.combat?.identLocked).toBe(true);
    expect(JSON.stringify(probe.combat)).not.toContain(
      `"${STATION_NAV_BUOY_ID}"`,
    );

    ctx.core.layout = undefined;
    publisher.updateProbe();
    expect(probe.combat?.identLocked).toBe(false);

    ctx.core.layout = layout;
    world.staticHealth.navBuoy = 0;
    publisher.updateProbe();
    expect(probe.combat?.identLocked).toBe(false);
  });

  it("withdrawProbe removes it with the rest of the test surface", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.combat = createPlayerCombatState();
    publisher.updateProbe();
    expect(probe.combat).toBeDefined();

    publisher.withdrawProbe();

    expect(probe.combat).toBeUndefined();
  });
});

describe("the spawnTestShooter hook (plan 13-14, T-13-27)", () => {
  function inFlightHarness() {
    const h = harness();
    const state = flyingState();
    const world = createWorld(7);
    h.ctx.core.state = state;
    h.ctx.core.worldLifecycle = lifecycleOf(world);
    h.ctx.core.npcTraffic = trafficOf([VIPER_RECORD]);
    h.publisher.bindTestHook(state);
    const hook = h.probe.test;
    if (hook === undefined) throw new Error("no hook");
    return { ...h, state, world, hook };
  }

  it("spawns one Viper 1,500 m ahead facing the player and taints the session", () => {
    const { ctx, state, world, hook } = inFlightHarness();
    expect(ctx.runtime.testTainted).toBe(false);

    expect(hook.spawnTestShooter()).toBe(true);

    expect(ctx.runtime.testTainted).toBe(true);
    expect(hook.tainted).toBe(true);
    expect(world.store.live).toHaveLength(1);
    const shooter = world.store.live[0];
    expect(shooter?.specKey).toBe("viper");
    expect(
      length(sub(shooter?.position ?? state.position, state.position)),
    ).toBeCloseTo(1_500, 6);
    const nose = rotate(shooter?.orientation ?? identity(), vec(0, 0, -1));
    expect(nose.z).toBeCloseTo(1, 9);
  });

  it("asks the redraw gate for a frame, as every other hook mutation does", () => {
    const { gate, state, hook } = inFlightHarness();
    const keys = [state];
    while (gate.next(true, keys)) gate.drawn(keys);
    expect(gate.next(true, keys)).toBe(false);

    hook.spawnTestShooter();

    expect(gate.next(true, keys)).toBe(true);
  });

  it("refuses without touching anything outside flight, a world, traffic content or a viper record", () => {
    const refusals: [
      string,
      (h: ReturnType<typeof inFlightHarness>) => void,
    ][] = [
      ["docked", (h) => void (h.state.mode = "docked")],
      ["launching", (h) => void (h.state.mode = "launching")],
      ["no world", (h) => void (h.ctx.core.worldLifecycle = undefined)],
      ["no traffic content", (h) => void (h.ctx.core.npcTraffic = undefined)],
      [
        "no viper record",
        (h) =>
          void (h.ctx.core.npcTraffic = trafficOf([
            { ...VIPER_RECORD, key: "adder" },
          ])),
      ],
      ["disposed", (h) => void (h.ctx.runtime.disposed = true)],
    ];
    for (const [name, arrange] of refusals) {
      const h = inFlightHarness();
      arrange(h);

      expect(h.hook.spawnTestShooter(), name).toBe(false);

      expect(h.ctx.runtime.testTainted, name).toBe(false);
      expect(h.hook.tainted, name).toBe(false);
      expect(h.world.store.live, name).toHaveLength(0);
    }
  });

  it("is refused once the session state is gone", () => {
    const { ctx, hook, world } = inFlightHarness();
    ctx.core.state = undefined;

    expect(hook.spawnTestShooter()).toBe(false);
    expect(world.store.live).toHaveLength(0);
  });
});

describe("the spawnTestFlyers hook (plan 14-18, T-14-29)", () => {
  const FLYER_CATALOGUE = JSON.parse(
    readFileSync("src/content/generated/ships-npc.json", "utf8"),
  ) as NpcShip[];

  function flyersHarness(catalogue: readonly NpcShip[] = FLYER_CATALOGUE) {
    const h = harness();
    const state = flyingState();
    const world = createWorld(7);
    h.ctx.core.state = state;
    h.ctx.core.layout = layout;
    h.ctx.core.worldLifecycle = lifecycleOf(world);
    h.ctx.core.npcTraffic = trafficContent(catalogue);
    h.publisher.bindTestHook(state);
    const hook = h.probe.test;
    if (hook === undefined) throw new Error("no hook");
    return { ...h, state, world, hook };
  }

  it("spawns the Shuttle, the Viper and the Adder with flight-script AIs, taints the session first and returns true", () => {
    const { ctx, state, world, hook } = flyersHarness();
    expect(ctx.runtime.testTainted).toBe(false);

    expect(hook.spawnTestFlyers()).toBe(true);

    expect(ctx.runtime.testTainted).toBe(true);
    expect(hook.tainted).toBe(true);
    expect(world.store.live.map((entity) => entity.specKey)).toEqual([
      "shuttle",
      "viper",
      "adder",
    ]);
    expect(
      world.store.live.map((entity) => entity.ai?.params["script"]),
    ).toEqual(["station", "intercept", "flee"]);
    for (const flyer of world.store.live) {
      expect(flyer.ai?.aiKey).toBe("flight-script");
      expect(length(sub(flyer.position, state.position))).toBeCloseTo(
        TEST_FLYER_DISTANCE,
        6,
      );
    }
  });

  it("hands the content's flight table to the spawner: each flyer starts at its compiled maximum speed", () => {
    const { world, hook } = flyersHarness();

    hook.spawnTestFlyers();

    const speeds = world.store.live.map((entity) => entity.speed);
    const compiled = ["shuttle", "viper", "adder"].map(
      (key) => FLYER_CATALOGUE.find((ship) => ship.key === key)?.maxFlightSpeed,
    );
    expect(speeds).toEqual(compiled);
  });

  it("points the station flyer's nose at the station centre of the live layout", () => {
    const { world, hook } = flyersHarness();

    hook.spawnTestFlyers();

    const shuttle = world.store.live[0];
    if (shuttle === undefined) throw new Error("no shuttle");
    const nose = rotate(shuttle.orientation, vec(0, 0, -1));
    const toStation = sub(layout.station.position, shuttle.position);
    const along = length(toStation);
    expect(
      nose.x * toStation.x + nose.y * toStation.y + nose.z * toStation.z,
    ).toBeCloseTo(along, 3);
  });

  it("asks the redraw gate for a frame, as every other hook mutation does", () => {
    const { gate, state, hook } = flyersHarness();
    const keys = [state];
    while (gate.next(true, keys)) gate.drawn(keys);
    expect(gate.next(true, keys)).toBe(false);

    hook.spawnTestFlyers();

    expect(gate.next(true, keys)).toBe(true);
  });

  it("refuses without touching anything outside flight, a world, a layout, traffic content, the three hulls or while disposed", () => {
    const refusals: [string, (h: ReturnType<typeof flyersHarness>) => void][] =
      [
        ["docked", (h) => void (h.state.mode = "docked")],
        ["launching", (h) => void (h.state.mode = "launching")],
        ["no world", (h) => void (h.ctx.core.worldLifecycle = undefined)],
        ["no layout", (h) => void (h.ctx.core.layout = undefined)],
        ["no traffic content", (h) => void (h.ctx.core.npcTraffic = undefined)],
        [
          "no adder record",
          (h) =>
            void (h.ctx.core.npcTraffic = trafficContent(
              FLYER_CATALOGUE.filter((ship) => ship.key !== "adder"),
            )),
        ],
        ["disposed", (h) => void (h.ctx.runtime.disposed = true)],
      ];
    for (const [name, arrange] of refusals) {
      const h = flyersHarness();
      arrange(h);

      expect(h.hook.spawnTestFlyers(), name).toBe(false);

      expect(h.ctx.runtime.testTainted, name).toBe(false);
      expect(h.hook.tainted, name).toBe(false);
      expect(h.world.store.live, name).toHaveLength(0);
    }
  });

  it("is refused once the session state is gone", () => {
    const { ctx, hook, world } = flyersHarness();
    ctx.core.state = undefined;

    expect(hook.spawnTestFlyers()).toBe(false);
    expect(world.store.live).toHaveLength(0);
  });

  it("returns false and leaves the session tainted when the world has no room for three, spawning nothing", () => {
    const h = flyersHarness();
    for (let i = 0; i < MAX_ENTITIES - 2; i += 1) {
      const filler = spawnEntity(
        h.world,
        {
          kind: "ship",
          specKey: "viper",
          scanClass: "CLASS_NEUTRAL",
          position: vec(0, 0, 0),
          orientation: identity(),
          radius: 30,
          maxEnergy: 100,
        },
        0,
      );
      if (!filler.ok) throw new Error(`filler refused: ${filler.reason}`);
    }
    const before = h.world.store.live.length;

    expect(h.hook.spawnTestFlyers()).toBe(false);

    expect(h.world.store.live).toHaveLength(before);
    expect(h.ctx.runtime.testTainted).toBe(true);
  });

  it("returns false after a partial spawn, keeps the earlier ship and leaves the session tainted (T-14-29)", () => {
    const broken = FLYER_CATALOGUE.map((ship) =>
      ship.key === "viper" ? { ...ship, maxEnergy: Number.NaN } : ship,
    );
    const h = flyersHarness(broken);

    expect(h.hook.spawnTestFlyers()).toBe(false);

    // The Shuttle spawned before the Viper was refused: a tainted state.
    expect(h.world.store.live.map((entity) => entity.specKey)).toEqual([
      "shuttle",
    ]);
    expect(h.ctx.runtime.testTainted).toBe(true);
    h.publisher.updateProbe();
    expect(h.hook.tainted).toBe(true);
  });

  it("publishes no entity id: the probe and the hook's return are values only", () => {
    const h = flyersHarness();

    const result = h.hook.spawnTestFlyers();
    h.publisher.updateProbe();

    expect(typeof result).toBe("boolean");
    expect(JSON.stringify(h.probe)).not.toMatch(/"(entityId|ids?)"\s*:/);
  });
});

describe("the spawnTestAttacker hook (plan 17-10, D-02, T-17-24)", () => {
  function attackerHarness() {
    const h = harness();
    const state = flyingState();
    const world = createWorld(7);
    h.ctx.core.state = state;
    h.ctx.core.worldLifecycle = lifecycleOf(world);
    h.ctx.core.npcTraffic = trafficOf([VIPER_RECORD]);
    h.publisher.bindTestHook(state);
    const hook = h.probe.test;
    if (hook === undefined) throw new Error("no hook");
    return { ...h, state, world, hook };
  }

  it("spawns one Viper 3,000 m ahead with the attack AI and the fire opt-in, taints the session and returns true", () => {
    const { ctx, state, world, hook } = attackerHarness();
    expect(ctx.runtime.testTainted).toBe(false);

    expect(hook.spawnTestAttacker()).toBe(true);

    expect(ctx.runtime.testTainted).toBe(true);
    expect(hook.tainted).toBe(true);
    expect(world.store.live).toHaveLength(1);
    const attacker = world.store.live[0];
    expect(attacker?.specKey).toBe("viper");
    expect(
      length(sub(attacker?.position ?? state.position, state.position)),
    ).toBeCloseTo(TEST_ATTACKER_DISTANCE, 6);
    expect(attacker?.ai?.aiKey).toBe("flight-script");
    expect(attacker?.ai?.params["script"]).toBe("attack");
    expect(attacker?.ai?.params["fire"]).toBe(true);
    const nose = rotate(attacker?.orientation ?? identity(), vec(0, 0, -1));
    expect(nose.z).toBeCloseTo(1, 9);
  });

  it("taints before it touches the world", () => {
    const { ctx, world, hook } = attackerHarness();
    let taintedAtSpawn: boolean | undefined;
    const original = world.store.live;
    Object.defineProperty(world.store, "live", {
      get() {
        taintedAtSpawn ??= ctx.runtime.testTainted;
        return original;
      },
    });

    hook.spawnTestAttacker();

    // The first read of the live list during the call sees the taint already set.
    expect(taintedAtSpawn).toBe(true);
  });

  it("asks the redraw gate for a frame, as every other hook mutation does", () => {
    const { gate, state, hook } = attackerHarness();
    const keys = [state];
    while (gate.next(true, keys)) gate.drawn(keys);
    expect(gate.next(true, keys)).toBe(false);

    hook.spawnTestAttacker();

    expect(gate.next(true, keys)).toBe(true);
  });

  it("refuses without touching anything outside flight, a world, traffic content or a viper record", () => {
    const refusals: [
      string,
      (h: ReturnType<typeof attackerHarness>) => void,
    ][] = [
      ["docked", (h) => void (h.state.mode = "docked")],
      ["launching", (h) => void (h.state.mode = "launching")],
      ["no world", (h) => void (h.ctx.core.worldLifecycle = undefined)],
      ["no traffic content", (h) => void (h.ctx.core.npcTraffic = undefined)],
      [
        "no viper record",
        (h) =>
          void (h.ctx.core.npcTraffic = trafficOf([
            { ...VIPER_RECORD, key: "adder" },
          ])),
      ],
      ["disposed", (h) => void (h.ctx.runtime.disposed = true)],
    ];
    for (const [name, arrange] of refusals) {
      const h = attackerHarness();
      arrange(h);

      expect(h.hook.spawnTestAttacker(), name).toBe(false);

      expect(h.ctx.runtime.testTainted, name).toBe(false);
      expect(h.hook.tainted, name).toBe(false);
      expect(h.world.store.live, name).toHaveLength(0);
    }
  });

  it("is refused once the session state is gone", () => {
    const { ctx, hook, world } = attackerHarness();
    ctx.core.state = undefined;

    expect(hook.spawnTestAttacker()).toBe(false);
    expect(world.store.live).toHaveLength(0);
  });

  it("publishes no entity id: the probe and the hook's return are values only", () => {
    const h = attackerHarness();

    const result = h.hook.spawnTestAttacker();
    h.publisher.updateProbe();

    expect(typeof result).toBe("boolean");
    expect(JSON.stringify(h.probe)).not.toMatch(/"(entityId|ids?)"\s*:/);
  });

  it("the hook-spawned attacker fires through the gate: its laser shots are at least a beam period (13 ticks) apart and the player's shield falls", () => {
    const { state, world, hook } = attackerHarness();
    const combat = createPlayerCombatState();
    expect(hook.spawnTestAttacker()).toBe(true);
    const attacker = world.store.live[0];
    if (attacker === undefined) throw new Error("no attacker");
    const options = {
      npcFlight: realNpcFlightTable(),
      combat: {
        mounts: DEFAULT_LASER_MOUNTS,
        hulls: fullHullTable(),
        npcWeapons: realNpcWeapons(),
      },
    };

    const shotTicks: number[] = [];
    let shieldFell = false;
    for (let i = 0; i < 3_600; i += 1) {
      const events = stepSim(
        state,
        world,
        layout,
        config,
        ZERO_INTENT,
        [],
        DT,
        options,
        combat,
      );
      for (const event of events) {
        if (event.kind === "laserFired" && event.shooter === attacker.id) {
          shotTicks.push(state.tick);
        }
      }
      if (combat.fwdShield < 128 || combat.aftShield < 128) shieldFell = true;
    }

    expect(shotTicks.length).toBeGreaterThan(1);
    for (let i = 1; i < shotTicks.length; i += 1) {
      expect(
        (shotTicks[i] as number) - (shotTicks[i - 1] as number),
      ).toBeGreaterThanOrEqual(13); // the literal beam period (D-07 revised)
    }
    expect(shieldFell).toBe(true);
  });
});

describe("the spawnTestAnarchy hook (plan 21-16, QUAL-09 staged, T-21-30)", () => {
  const ANARCHY_CATALOGUE = JSON.parse(
    readFileSync("src/content/generated/ships-npc.json", "utf8"),
  ) as NpcShip[];

  function anarchyHarness() {
    const h = harness();
    const state = flyingState();
    const world = createWorld(7);
    h.ctx.core.state = state;
    h.ctx.core.layout = layout;
    h.ctx.core.worldLifecycle = lifecycleOf(world);
    h.ctx.core.npcTraffic = trafficContent(ANARCHY_CATALOGUE);
    h.publisher.bindTestHook(state);
    const hook = h.probe.test;
    if (hook === undefined) throw new Error("no hook");
    return { ...h, state, world, hook };
  }

  it("spawns one inert ship of every catalogue key on the ring, taints the session and returns true", () => {
    const { ctx, state, world, hook } = anarchyHarness();
    expect(ctx.runtime.testTainted).toBe(false);

    expect(hook.spawnTestAnarchy()).toBe(true);

    expect(ctx.runtime.testTainted).toBe(true);
    expect(hook.tainted).toBe(true);
    expect(ANARCHY_CATALOGUE).toHaveLength(31);
    expect(world.store.live.map((entity) => entity.specKey)).toEqual(
      ANARCHY_CATALOGUE.map((ship) => ship.key),
    );
    const slant = Math.hypot(ANARCHY_RING_AHEAD_M, ANARCHY_RING_RADIUS_M);
    for (const ship of world.store.live) {
      // No AI: no fire decision exists, whatever hull it is (the aft tripwire).
      expect(ship.ai, ship.specKey).toBeNull();
      expect(ship.speed, ship.specKey).toBe(0);
      expect(length(sub(ship.position, state.position))).toBeCloseTo(slant, 6);
    }
  });

  it("taints before it touches the world", () => {
    const { ctx, world, hook } = anarchyHarness();
    let taintedAtSpawn: boolean | undefined;
    const original = world.store.live;
    Object.defineProperty(world.store, "live", {
      get() {
        taintedAtSpawn ??= ctx.runtime.testTainted;
        return original;
      },
    });

    hook.spawnTestAnarchy();

    expect(taintedAtSpawn).toBe(true);
  });

  it("asks the redraw gate for a frame, as every other hook mutation does", () => {
    const { gate, state, hook } = anarchyHarness();
    const keys = [state];
    while (gate.next(true, keys)) gate.drawn(keys);
    expect(gate.next(true, keys)).toBe(false);

    hook.spawnTestAnarchy();

    expect(gate.next(true, keys)).toBe(true);
  });

  it("refuses without touching anything outside flight, a world, traffic content or while disposed", () => {
    const refusals: [string, (h: ReturnType<typeof anarchyHarness>) => void][] =
      [
        ["docked", (h) => void (h.state.mode = "docked")],
        ["launching", (h) => void (h.state.mode = "launching")],
        ["no world", (h) => void (h.ctx.core.worldLifecycle = undefined)],
        ["no traffic content", (h) => void (h.ctx.core.npcTraffic = undefined)],
        ["disposed", (h) => void (h.ctx.runtime.disposed = true)],
      ];
    for (const [name, arrange] of refusals) {
      const h = anarchyHarness();
      arrange(h);

      expect(h.hook.spawnTestAnarchy(), name).toBe(false);

      expect(h.ctx.runtime.testTainted, name).toBe(false);
      expect(h.hook.tainted, name).toBe(false);
      expect(h.world.store.live, name).toHaveLength(0);
    }
  });

  it("is refused once the session state is gone", () => {
    const { ctx, hook, world } = anarchyHarness();
    ctx.core.state = undefined;

    expect(hook.spawnTestAnarchy()).toBe(false);
    expect(world.store.live).toHaveLength(0);
  });

  it("returns false, spawns nothing and leaves the session tainted when the world lacks room for the whole roster", () => {
    const h = anarchyHarness();
    const room = ANARCHY_CATALOGUE.length - 1;
    for (let i = 0; i < MAX_ENTITIES - room; i += 1) {
      const filler = spawnEntity(
        h.world,
        {
          kind: "ship",
          specKey: "viper",
          scanClass: "CLASS_NEUTRAL",
          position: vec(0, 0, 0),
          orientation: identity(),
          radius: 30,
          maxEnergy: 100,
        },
        0,
      );
      if (!filler.ok) throw new Error(`filler refused: ${filler.reason}`);
    }
    const before = h.world.store.live.length;
    const nextId = h.world.store.nextId;

    expect(h.hook.spawnTestAnarchy()).toBe(false);

    expect(h.world.store.live).toHaveLength(before);
    expect(h.world.store.nextId).toBe(nextId);
    expect(h.ctx.runtime.testTainted).toBe(true);
  });

  it("publishes no entity id: the probe and the hook's return are values only", () => {
    const h = anarchyHarness();

    const result = h.hook.spawnTestAnarchy();
    h.publisher.updateProbe();

    expect(typeof result).toBe("boolean");
    expect(JSON.stringify(h.probe)).not.toMatch(/"(entityId|ids?)"\s*:/);
  });
});

describe("the spawnTestPods hook (plan 24-17, CBT-11, T-24-28)", () => {
  function podsHarness() {
    const h = harness();
    const state = flyingState();
    const world = createWorld(7);
    h.ctx.core.state = state;
    h.ctx.core.worldLifecycle = lifecycleOf(world);
    h.ctx.core.npcTraffic = { ...trafficContent([]), debris: debrisFixture() };
    h.publisher.bindTestHook(state);
    const hook = h.probe.test;
    if (hook === undefined) throw new Error("no hook");
    return { ...h, state, world, hook };
  }

  it("places the asked number of pods, one by default, and taints the session", () => {
    const { ctx, world, hook } = podsHarness();
    expect(ctx.runtime.testTainted).toBe(false);

    expect(hook.spawnTestPods()).toBe(true);
    expect(world.store.live).toHaveLength(1);
    expect(ctx.runtime.testTainted).toBe(true);
    expect(hook.tainted).toBe(true);

    expect(hook.spawnTestPods(10)).toBe(true);
    expect(world.store.live).toHaveLength(11);
    for (const pod of world.store.live) {
      expect(pod.specKey).toBe(FIXTURE_POD.key);
    }
  });

  it("taints before it touches the world", () => {
    const { ctx, world, hook } = podsHarness();
    let taintedAtSpawn: boolean | undefined;
    const original = world.store.live;
    Object.defineProperty(world.store, "live", {
      get() {
        taintedAtSpawn ??= ctx.runtime.testTainted;
        return original;
      },
    });

    hook.spawnTestPods();

    expect(taintedAtSpawn).toBe(true);
  });

  it("asks the redraw gate for a frame, as every other hook mutation does", () => {
    const { gate, state, hook } = podsHarness();
    const keys = [state];
    while (gate.next(true, keys)) gate.drawn(keys);
    expect(gate.next(true, keys)).toBe(false);

    hook.spawnTestPods();

    expect(gate.next(true, keys)).toBe(true);
  });

  it("refuses without touching anything outside flight, a session, a world, the pod model or while disposed", () => {
    const refusals: [string, (h: ReturnType<typeof podsHarness>) => void][] = [
      ["docked", (h) => void (h.state.mode = "docked")],
      ["launching", (h) => void (h.state.mode = "launching")],
      ["dead", (h) => void (h.state.mode = "dead")],
      ["no state", (h) => void (h.ctx.core.state = undefined)],
      ["no world", (h) => void (h.ctx.core.worldLifecycle = undefined)],
      ["no traffic content", (h) => void (h.ctx.core.npcTraffic = undefined)],
      [
        "no pod model",
        (h) => void (h.ctx.core.npcTraffic = trafficContent([])),
      ],
      ["disposed", (h) => void (h.ctx.runtime.disposed = true)],
    ];
    for (const [name, arrange] of refusals) {
      const h = podsHarness();
      arrange(h);

      expect(h.hook.spawnTestPods(), name).toBe(false);

      expect(h.ctx.runtime.testTainted, name).toBe(false);
      expect(h.hook.tainted, name).toBe(false);
      expect(h.world.store.live, name).toHaveLength(0);
    }
  });

  it("spawns nothing for a count the page must not pass", () => {
    for (const count of [0, 11, 1.5, "3", null, {}]) {
      const { world, hook } = podsHarness();

      expect(hook.spawnTestPods(count as number), JSON.stringify(count)).toBe(
        false,
      );

      expect(world.store.live).toHaveLength(0);
    }
  });

  it("publishes no entity id: the probe and the hook's return are values only", () => {
    const h = podsHarness();

    const result = h.hook.spawnTestPods(2);
    h.publisher.updateProbe();

    expect(typeof result).toBe("boolean");
    expect(JSON.stringify(h.probe)).not.toMatch(/"(entityId|ids?)"\s*:/);
  });
});

describe("the launchTestMissile hook (plan 35-08, AI-06, T-35-23 to T-35-26)", () => {
  const REQUEST: WegoliteMissileLaunch = {
    launcher: 0,
    target: 1,
    missile: "standard",
  };

  function launchHarness() {
    const h = harness();
    const state = flyingState();
    const world = createWorld(7);
    for (const x of [2_000, 4_000]) {
      spawnShip(world, {
        specKey: "viper",
        position: add(state.position, vec(x, 0, 0)),
        radius: 30,
      });
    }
    h.ctx.core.state = state;
    h.ctx.core.worldLifecycle = lifecycleOf(world);
    h.ctx.core.npcTraffic = {
      ...trafficContent([]),
      warheads: missileWarheads(),
    };
    h.publisher.bindTestHook(state);
    const hook = h.probe.test;
    if (hook === undefined) throw new Error("no hook");
    const launch = (request: WegoliteMissileLaunch) =>
      hook.launchTestMissile?.(request);
    return { ...h, state, world, hook, launch };
  }

  it("queues one launch from the first ship at the second and taints the session", () => {
    const { ctx, world, hook, launch } = launchHarness();
    expect(ctx.runtime.testTainted).toBe(false);

    expect(launch(REQUEST)).toBe(true);

    const [first, second] = world.store.live;
    expect(world.missileLaunches).toEqual([
      {
        launcherId: first?.id,
        targetId: second?.id,
        missileKey: "EQ_MISSILE",
      },
    ]);
    expect(ctx.runtime.testTainted).toBe(true);
    expect(hook.tainted).toBe(true);
  });

  it("taints before it touches the world", () => {
    const { ctx, world, launch } = launchHarness();
    let taintedAtRead: boolean | undefined;
    const original = world.store.live;
    Object.defineProperty(world.store, "live", {
      get() {
        taintedAtRead ??= ctx.runtime.testTainted;
        return original;
      },
    });

    launch(REQUEST);

    expect(taintedAtRead).toBe(true);
  });

  it("refuses without touching anything outside flight, a session, a world, the warheads or while disposed", () => {
    const refusals: [string, (h: ReturnType<typeof launchHarness>) => void][] =
      [
        ["docked", (h) => void (h.state.mode = "docked")],
        ["launching", (h) => void (h.state.mode = "launching")],
        ["dead", (h) => void (h.state.mode = "dead")],
        ["in the pod", (h) => void (h.state.mode = "escapePod")],
        ["no state", (h) => void (h.ctx.core.state = undefined)],
        ["no world", (h) => void (h.ctx.core.worldLifecycle = undefined)],
        ["no traffic content", (h) => void (h.ctx.core.npcTraffic = undefined)],
        [
          "no warheads",
          (h) => void (h.ctx.core.npcTraffic = trafficContent([])),
        ],
        ["disposed", (h) => void (h.ctx.runtime.disposed = true)],
      ];
    for (const [name, arrange] of refusals) {
      const h = launchHarness();
      arrange(h);

      expect(h.launch(REQUEST), name).toBe(false);

      expect(h.ctx.runtime.testTainted, name).toBe(false);
      expect(h.hook.tainted, name).toBe(false);
      expect(h.world.missileLaunches, name).toEqual([]);
    }
  });

  it("queues nothing for a request the page must not make", () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue(undefined);
    for (const request of [undefined, {}, { ...REQUEST, target: 2 }]) {
      const { world, launch } = launchHarness();

      expect(
        launch(request as WegoliteMissileLaunch),
        JSON.stringify(request),
      ).toBe(false);

      expect(world.missileLaunches).toEqual([]);
    }
    warn.mockRestore();
  });

  it("publishes no entity id: the probe and the hook's return are values only", () => {
    const h = launchHarness();

    const result = h.launch(REQUEST);
    h.publisher.updateProbe();

    expect(typeof result).toBe("boolean");
    expect(JSON.stringify(h.probe)).not.toMatch(/"(entityId|ids?)"\s*:/);
  });
});

describe("the stageTestBursts and missileCounts hooks (plan 35-22, T-35-61 to T-35-63)", () => {
  /** In flight, with a world and a scene whose layers record or answer. */
  function burstHarness() {
    const h = harness();
    const state = flyingState();
    const world = createWorld(7);
    const explosions = {
      addMissileBurst: vi.fn<ExplosionLayer["addMissileBurst"]>(),
      loadMissileBurst: vi.fn<ExplosionLayer["loadMissileBurst"]>(),
      missileBurstCounts: () => ({ detonation: 4, breakup: 1 }),
    };
    h.ctx.core.state = state;
    h.ctx.core.worldLifecycle = lifecycleOf(world);
    h.ctx.core.scene = {
      explosions,
      npcs: { drawnCount: (key: string) => (key === "missile" ? 2 : 3) },
    } as unknown as SessionState["core"]["scene"];
    h.publisher.bindTestHook(state);
    const hook = h.probe.test;
    if (hook === undefined) throw new Error("no hook");
    return { ...h, state, world, hook, explosions };
  }
  type BurstHarness = ReturnType<typeof burstHarness>;

  const GONE: readonly [string, (h: BurstHarness) => void][] = [
    ["no world", (h) => void (h.ctx.core.worldLifecycle = undefined)],
    ["no scene", (h) => void (h.ctx.core.scene = undefined)],
    ["disposed", (h) => void (h.ctx.runtime.disposed = true)],
  ];

  it("stages a burst at the present flight time and place, tainted first, and leaves the world as it was", () => {
    const { ctx, gate, state, hook, explosions } = burstHarness();
    state.flightTime = 42;
    state.position = add(state.position, vec(500, 0, 0));
    const before = hook.worldHash();
    const keys = [state];
    while (gate.next(true, keys)) gate.drawn(keys);
    let taintedAtAdd: boolean | undefined;
    explosions.addMissileBurst.mockImplementation(() => {
      taintedAtAdd = ctx.runtime.testTainted;
    });

    expect(hook.stageTestBursts?.("detonation", [[0, 0, 150]])).toBe(true);

    const nose = rotate(state.orientation, vec(0, 0, -1));
    const [call, ...others] = explosions.addMissileBurst.mock.calls;
    if (call === undefined) throw new Error("nothing was staged");
    const [position, forward, look, flightTime] = call;
    expect(others).toEqual([]);
    expect(
      length(sub(position, add(state.position, scale(nose, 150)))),
    ).toBeLessThan(1e-6);
    expect(length(sub(forward, nose))).toBeLessThan(1e-12);
    expect([look, flightTime]).toEqual(["detonation", 42]);
    expect(taintedAtAdd).toBe(true);
    expect(hook.tainted).toBe(true);
    expect(hook.worldHash()).toBe(before);
    expect(gate.next(true, keys), "asks for a frame").toBe(true);
  });

  it("stages nothing and taints nothing outside flight, without a session, a world or a scene, or while disposed", () => {
    const refusals: readonly [string, (h: BurstHarness) => void][] = [
      ["docked", (h) => void (h.state.mode = "docked")],
      ["launching", (h) => void (h.state.mode = "launching")],
      ["dead", (h) => void (h.state.mode = "dead")],
      ["in the pod", (h) => void (h.state.mode = "escapePod")],
      ["no state", (h) => void (h.ctx.core.state = undefined)],
      ...GONE,
    ];
    for (const [name, arrange] of refusals) {
      const h = burstHarness();
      arrange(h);

      expect(h.hook.stageTestBursts?.("breakup", []), name).toBe(false);

      expect(h.explosions.loadMissileBurst, name).not.toHaveBeenCalled();
      expect(h.ctx.runtime.testTainted, name).toBe(false);
      expect(h.hook.tainted, name).toBe(false);
    }
  });

  it("returns false for arguments the page must not pass", () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue(undefined);
    const { hook, explosions } = burstHarness();
    const before = hook.worldHash();

    expect(hook.stageTestBursts?.("detonation", [[0, 0, Infinity]])).toBe(
      false,
    );

    expect(explosions.addMissileBurst).not.toHaveBeenCalled();
    expect(hook.worldHash()).toBe(before);
    warn.mockRestore();
  });

  it("answers five counts, no id, and taints nothing", () => {
    const { ctx, hook } = burstHarness();

    expect(hook.missileCounts?.()).toEqual({
      live: 0,
      standardHulls: 2,
      hardenedHulls: 3,
      detonations: 4,
      breakups: 1,
    });

    expect(ctx.runtime.testTainted).toBe(false);
    expect(hook.tainted).toBe(false);
  });

  it("answers null without a world or a scene, or once disposed", () => {
    for (const [name, arrange] of GONE) {
      const h = burstHarness();
      arrange(h);

      expect(h.hook.missileCounts?.(), name).toBeNull();
    }
  });
});

describe("the HUD gauge values (G-17-4)", () => {
  /** A HUD double with only what the probe's hud block reads. */
  const stubHud = {
    drawn: true,
    elements: [],
    designScale: 1,
    letterbox: [0, 0],
    lift: 0,
    bounds: {},
  } as unknown as Hud;

  it("publishes the drawn model's shield bars and energy banks, in the model's order", () => {
    const { ctx, probe, publisher } = harness();
    const combat = createPlayerCombatState();
    combat.fwdShield = 64;
    combat.aftShield = 128;
    combat.energy = 200;
    const model = buildHudModel(
      initFlightState(layout),
      layout,
      config,
      "",
      70,
      0,
      "",
      [],
      { combat },
    );
    ctx.runtime.hud = stubHud;
    ctx.core.lastModel = model;

    publisher.updateProbe();

    expect(probe.hud.shieldFwd).toBe(0.5);
    expect(probe.hud.shieldAft).toBe(1);
    // 200 / 256 of four banks: the bottom three full, the top one 0.125.
    expect(probe.hud.energyBanks).toEqual([0.125, 1, 1, 1]);
    expect(probe.hud.shieldFwd).toBe(model.bars.shieldFwd);
    expect(probe.hud.shieldAft).toBe(model.bars.shieldAft);
    expect(probe.hud.energyBanks).toEqual([...model.bars.energyBanks]);
  });

  it("copies the banks into a new array, never the model's own", () => {
    const { ctx, probe, publisher } = harness();
    const model = buildHudModel(
      initFlightState(layout),
      layout,
      config,
      "",
      70,
    );
    ctx.runtime.hud = stubHud;
    ctx.core.lastModel = model;

    publisher.updateProbe();

    expect(probe.hud.energyBanks).not.toBe(model.bars.energyBanks);
    const published = [...probe.hud.energyBanks];
    (model.bars.energyBanks as unknown as number[])[0] = 0;
    expect(probe.hud.energyBanks).toEqual(published);
  });

  it("reads the live drawn model at every call", () => {
    const { ctx, probe, publisher } = harness();
    ctx.runtime.hud = stubHud;
    const combat = createPlayerCombatState();
    ctx.core.lastModel = buildHudModel(
      initFlightState(layout),
      layout,
      config,
      "",
      70,
      0,
      "",
      [],
      { combat },
    );
    publisher.updateProbe();
    expect(probe.hud.shieldFwd).toBe(1);

    combat.fwdShield = 32;
    ctx.core.lastModel = buildHudModel(
      initFlightState(layout),
      layout,
      config,
      "",
      70,
      0,
      "",
      [],
      { combat },
    );
    publisher.updateProbe();
    expect(probe.hud.shieldFwd).toBe(0.25);
  });

  it("publishes 0, 0 and four zeros before the HUD has drawn a frame", () => {
    const { ctx, probe, publisher } = harness();
    ctx.runtime.hud = stubHud;
    expect(ctx.core.lastModel).toBeUndefined();

    publisher.updateProbe();

    expect(probe.hud.shieldFwd).toBe(0);
    expect(probe.hud.shieldAft).toBe(0);
    expect(probe.hud.energyBanks).toEqual([0, 0, 0, 0]);
  });

  it("publishes the scoop indicator's state: none before a HUD frame, then the drawn model's", () => {
    const { ctx, probe, publisher } = harness();
    ctx.runtime.hud = stubHud;

    publisher.updateProbe();
    expect(probe.hud.scoop).toBe("none");

    for (const status of ["ready", "active", "full", "none"] as const) {
      ctx.core.lastModel = {
        ...buildHudModel(initFlightState(layout), layout, config, "", 70),
        scoop: { status, time: 0 },
      };
      publisher.updateProbe();
      expect(probe.hud.scoop).toBe(status);
    }
  });
});

describe("the death key (Phase 20, DEATH-01, D-01)", () => {
  it("publishes the cause while the session is latched game over, with mode dead", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = { ...initFlightState(layout), mode: "dead" };
    ctx.runtime.gameOver = true;
    ctx.runtime.gameOverCause = { damage: "scrape", culprit: "buoy" };

    publisher.updateProbe();

    expect(probe.death).toEqual({
      dead: true,
      cause: { damage: "scrape", culprit: "buoy" },
    });
    expect(probe.mode).toBe("dead");
    expect(probe.paused).toBe(false);
  });

  it("copies the cause and omits an absent culprit", () => {
    const { ctx, probe, publisher } = harness();
    const cause = { damage: "laser" as const };
    ctx.runtime.gameOver = true;
    ctx.runtime.gameOverCause = cause;

    publisher.updateProbe();

    expect(probe.death).toEqual({ dead: true, cause: { damage: "laser" } });
    expect(probe.death?.cause).not.toBe(cause);
    expect(Object.keys(probe.death?.cause ?? {})).toEqual(["damage"]);
  });

  it.each(["own", "other"] as const)(
    "publishes the %s side of a missile's death and no further key (D-09)",
    (missile) => {
      const { ctx, probe, publisher } = harness();
      ctx.runtime.gameOver = true;
      ctx.runtime.gameOverCause = { damage: "blast", missile };

      publisher.updateProbe();

      expect(probe.death).toStrictEqual({
        dead: true,
        cause: { damage: "blast", missile },
      });
    },
  );

  it("leaves the key absent, not undefined, while not latched", () => {
    const { ctx, probe, publisher } = harness();
    ctx.core.layout = layout;
    ctx.core.state = initFlightState(layout);

    publisher.updateProbe();

    expect("death" in probe).toBe(false);
  });

  it("removes the key once a latched session is replaced by a fresh state", () => {
    const { ctx, probe, publisher } = harness();
    ctx.runtime.gameOver = true;
    ctx.runtime.gameOverCause = { damage: "scrape", culprit: "buoy" };
    publisher.updateProbe();
    expect(probe.death?.dead).toBe(true);

    ctx.runtime.gameOver = false;
    ctx.runtime.gameOverCause = undefined;
    publisher.updateProbe();

    expect("death" in probe).toBe(false);
  });
});
